#!/usr/bin/env node
// Plans a self review, and checks at the end that it is complete.
//
//   review.mjs plan [--committed]   changed files, the skills they need, the snapshot id
//   review.mjs finish <snapshot>    checks the review given as JSON on stdin: READY or NOT READY
//
// A snapshot is the git tree of all files, committed or not. With --committed it holds only commits,
// for when unrelated local edits stay behind. "finish" compares it, to prove that no file changed.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  GENERATED_FILES,
  KNOWN_VIOLATIONS_FILE,
  MIGRATION_FILES,
  SECRET_FILES,
  SHARED_COPIES,
  SKILL_RULES,
  SKILLS_NOT_FOR_REVIEW,
} from './skill-map.mjs';

const SEVERITIES = ['critical', 'warning', 'suggestion'];
const BASE_BRANCHES = ['origin/main', 'main'];
const SOURCE_FILE = /\/src\/.*\.tsx?$/;
const REPO_RULES = 'repo-rules';
// A finding may also point to the lines right next to a change.
const NEARBY_LINES = 3;

function runGit(args, env = {}) {
  const output = execFileSync('git', args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  return output.trim();
}

function readStdin() {
  return readFileSync(0, 'utf8');
}

function findBase(commit) {
  for (const branch of BASE_BRANCHES) {
    try {
      return runGit(['merge-base', branch, commit]);
    } catch {
      // Try the next branch name.
    }
  }

  throw new Error(`No common commit with ${BASE_BRANCHES.join(' or ')}. Run "git fetch origin main" first.`);
}

function getCommitSnapshot(commit) {
  return runGit(['rev-parse', `${commit}^{tree}`]);
}

// Builds the tree in a temporary index, so the user's staged files don't change.
function getWorkingSnapshot() {
  const directory = mkdtempSync(join(tmpdir(), 'pr-self-review-'));
  const temporaryIndex = join(directory, 'index');
  const env = { GIT_INDEX_FILE: temporaryIndex };

  try {
    copyFileSync(resolve(runGit(['rev-parse', '--git-path', 'index'])), temporaryIndex);
    runGit(['add', '--all', '.'], env);

    return runGit(['write-tree'], env);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function listChangedFiles(base, snapshot) {
  const output = runGit(['diff', '--no-renames', '--name-only', '-z', base, snapshot]);

  return output.split('\0').filter(Boolean);
}

function readFileAt(snapshot, file) {
  try {
    return runGit(['show', `${snapshot}:${file}`]);
  } catch {
    // The file doesn't exist in this snapshot.
    return null;
  }
}

function getSkillsForFile(file, snapshot) {
  if (file.endsWith('.md') || GENERATED_FILES.test(file)) {
    return [];
  }

  const source = SOURCE_FILE.test(file) ? readFileAt(snapshot, file) : null;
  const skills = SKILL_RULES.filter((rule) => rule.files.test(file) || rule.imports?.test(source ?? '')).flatMap((rule) => rule.skills);

  return [...new Set(skills)];
}

function getRequiredSkills(files, snapshot) {
  return [...new Set(files.flatMap((file) => getSkillsForFile(file, snapshot)))].sort();
}

function getFileId(snapshot, file) {
  try {
    return runGit(['rev-parse', '--verify', '--quiet', `${snapshot}:${file}`]);
  } catch {
    // The file doesn't exist in this snapshot.
    return null;
  }
}

// ":(literal)" keeps git from reading the brackets in a path such as app/agents/[id] as a pattern.
function getFileDiff(base, snapshot, file, contextLines) {
  const options = [`--unified=${contextLines}`, '--no-renames', '--no-ext-diff', '--no-color'];

  return runGit(['diff', ...options, base, snapshot, '--', `:(literal)${file}`]);
}

function getChangedLines(base, snapshot, file) {
  return getFileDiff(base, snapshot, file, 0)
    .split('\n')
    .filter((line) => /^[-+](?![-+]{2} )/.test(line))
    .join('\n');
}

// The line ranges a finding may point to. Empty when the file has no lines, e.g. because it was deleted.
function listChangedRanges(base, snapshot, file) {
  const headers = getFileDiff(base, snapshot, file, NEARBY_LINES).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm);

  return [...headers]
    .map(([, start, count = '1']) => ({ first: Number(start), last: Number(start) + Number(count) - 1 }))
    .filter((range) => range.last >= range.first);
}

// The two copies already differ in places, so this compares what changed, not the whole files.
function listSharedCopyProblems(files, base, snapshot) {
  const sharedPaths = files.flatMap((file) =>
    SHARED_COPIES.filter((folder) => file.startsWith(folder)).map((folder) => file.slice(folder.length)),
  );

  return [...new Set(sharedPaths)].flatMap((path) => {
    const copies = SHARED_COPIES.map((folder) => folder + path);
    const [firstId, secondId] = copies.map((file) => getFileId(snapshot, file));

    if (firstId === secondId) {
      return [];
    }

    const unchangedCopy = copies.find((file) => !files.includes(file));

    if (unchangedCopy) {
      return [`${path}: changed in only one copy, not in ${unchangedCopy}`];
    }

    const [firstLines, secondLines] = copies.map((file) => getChangedLines(base, snapshot, file));

    return firstLines === secondLines ? [] : [`${path}: changed differently in the two copies`];
  });
}

function countKnownViolations(snapshot) {
  const list = readFileAt(snapshot, KNOWN_VIOLATIONS_FILE);

  return list === null ? null : JSON.parse(list).length;
}

function describeKnownViolations(base, snapshot) {
  const countBefore = countKnownViolations(base);
  const countNow = countKnownViolations(snapshot);

  if (countBefore === null) {
    return `new list, ${countNow} entries`;
  }

  return `${countBefore} entries before, ${countNow ?? 'deleted'} now`;
}

function formatDiffCommand(base, snapshot, filesToLeaveOut) {
  const exclusions = filesToLeaveOut.map((file) => ` ':!${file}'`).join('');

  return `git diff ${base} ${snapshot}${exclusions && ` -- .${exclusions}`}`;
}

function listProjectSkills() {
  return readdirSync('.claude/skills', { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function listNewSkills() {
  const knownSkills = new Set([...SKILL_RULES.flatMap((rule) => rule.skills), ...Object.keys(SKILLS_NOT_FOR_REVIEW)]);

  return listProjectSkills().filter((skill) => !knownSkills.has(skill));
}

function getPlanPath() {
  return join(runGit(['rev-parse', '--absolute-git-dir']), 'pr-self-review-plan.json');
}

function readPlan() {
  return existsSync(getPlanPath()) ? JSON.parse(readFileSync(getPlanPath(), 'utf8')) : null;
}

function printPlan(option) {
  const base = findBase('HEAD');
  const workingSnapshot = getWorkingSnapshot();
  const snapshot = option === '--committed' ? getCommitSnapshot('HEAD') : workingSnapshot;
  const files = listChangedFiles(base, snapshot);
  const uncommittedFiles = listChangedFiles('HEAD', snapshot);
  const leftOutFiles = listChangedFiles(snapshot, workingSnapshot);
  const filesToLeaveOut = files.filter((file) => GENERATED_FILES.test(file) || SECRET_FILES.test(file));
  const secretFiles = files.filter((file) => SECRET_FILES.test(file) && getFileId(snapshot, file));
  const sharedCopyProblems = listSharedCopyProblems(files, base, snapshot);
  const editedMigrations = files.filter((file) => MIGRATION_FILES.test(file) && getFileId(base, file));
  const newSkills = listNewSkills();

  writeFileSync(getPlanPath(), JSON.stringify({ snapshot, workingSnapshot }));

  console.log(`Snapshot: ${snapshot}`);
  console.log(`Diff:     ${formatDiffCommand(base, snapshot, filesToLeaveOut)}`);
  console.log(`\nChanged files (${files.length}), with the skills each one needs:`);

  for (const file of files) {
    const skills = getSkillsForFile(file, snapshot);
    const emptyLabel = GENERATED_FILES.test(file) ? 'generated, skip' : 'no skill';
    console.log(`  ${file}: ${skills.join(', ') || emptyLabel}`);
  }

  console.log(`\nRequired skills: ${getRequiredSkills(files, snapshot).join(', ') || 'none'}`);

  if (secretFiles.length > 0) {
    console.log(`\nSecret files that must not be committed, don't open them:\n  ${secretFiles.join('\n  ')}`);
  }

  if (sharedCopyProblems.length > 0) {
    console.log(`\n@devdigest/shared copies that don't match:\n  ${sharedCopyProblems.join('\n  ')}`);
  }

  if (editedMigrations.length > 0) {
    console.log(`\nMigrations already on main, changed or deleted here:\n  ${editedMigrations.join('\n  ')}`);
  }

  if (files.includes(KNOWN_VIOLATIONS_FILE)) {
    console.log(`\nKnown layer violations: ${describeKnownViolations(base, snapshot)}`);
  }

  if (uncommittedFiles.length > 0) {
    console.log(`\nNot committed yet, included in this review:\n  ${uncommittedFiles.join('\n  ')}`);
  }

  if (leftOutFiles.length > 0) {
    console.log(`\nLocal edits left out of this review, but the checks still run with them:\n  ${leftOutFiles.join('\n  ')}`);
  }

  if (newSkills.length > 0) {
    console.log(`\nSkills missing from skill-map.mjs: ${newSkills.join(', ')}`);
  }
}

function validateFinding(finding, changedFiles) {
  const description = JSON.stringify(finding);
  const isComplete = finding.title && Number.isInteger(finding.line) && finding.line > 0;

  if (!isComplete || !SEVERITIES.includes(finding.severity)) {
    throw new Error(`A finding needs a title, a line number and a severity (${SEVERITIES.join(', ')}): ${description}`);
  }

  if (!changedFiles.includes(finding.file)) {
    throw new Error(`A finding must point to a changed file: ${description}`);
  }

  if (finding.skill !== REPO_RULES && !listProjectSkills().includes(finding.skill)) {
    throw new Error(`A finding needs a project skill, or "${REPO_RULES}": ${description}`);
  }
}

function validateFindingLine(finding, base, snapshot) {
  const ranges = listChangedRanges(base, snapshot, finding.file);
  const isNearChange = ranges.some((range) => finding.line >= range.first && finding.line <= range.last);

  if (ranges.length > 0 && !isNearChange) {
    const allowedLines = ranges.map((range) => `${range.first}-${range.last}`).join(', ');

    throw new Error(`A finding must point to a changed line or one next to it (${allowedLines}): ${JSON.stringify(finding)}`);
  }
}

function validateReview(review, base, snapshot) {
  const changedFiles = listChangedFiles(base, snapshot);
  const requiredSkills = getRequiredSkills(changedFiles, snapshot);

  if (!Array.isArray(review.reviewedSkills) || !Array.isArray(review.findings)) {
    throw new Error('The review needs "reviewedSkills" and "findings" lists.');
  }

  const missingSkills = requiredSkills.filter((skill) => !review.reviewedSkills.includes(skill));

  if (missingSkills.length > 0) {
    throw new Error(`Not finished. Apply these skills first: ${missingSkills.join(', ')}`);
  }

  for (const finding of review.findings) {
    validateFinding(finding, changedFiles);
    validateFindingLine(finding, base, snapshot);
  }
}

function finishReview(expectedSnapshot) {
  const plan = readPlan();

  if (!plan || plan.snapshot !== expectedSnapshot) {
    throw new Error('Not finished. This is not the snapshot of the latest plan, so run "plan" again.');
  }

  if (plan.workingSnapshot !== getWorkingSnapshot()) {
    throw new Error('Not finished. Files changed since the plan, so run "plan" again and review the new changes.');
  }

  const review = JSON.parse(readStdin());
  validateReview(review, findBase('HEAD'), plan.snapshot);

  const criticalCount = review.findings.filter((finding) => finding.severity === 'critical').length;
  console.log(criticalCount > 0 ? `NOT READY: ${criticalCount} critical` : 'READY: no critical findings');
}

const COMMANDS = {
  plan: printPlan,
  finish: finishReview,
};

try {
  const [commandName, ...commandArguments] = process.argv.slice(2);
  const runCommand = COMMANDS[commandName];

  if (!runCommand) {
    throw new Error(`Use one of: ${Object.keys(COMMANDS).join(', ')}`);
  }

  process.chdir(runGit(['rev-parse', '--show-toplevel']));
  runCommand(...commandArguments);
} catch (error) {
  console.error(`PR self review: ${error.message}`);
  process.exit(1);
}
