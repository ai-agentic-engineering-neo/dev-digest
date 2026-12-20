#!/usr/bin/env node
// Plans a self review, records its result, and checks it before a push or PR.
//
//   review-gate.mjs plan [--committed]   changed files, the skills they need, the snapshot id
//   review-gate.mjs record <snapshot>    saves the review given as JSON on stdin
//   review-gate.mjs dismiss <snapshot> <number> "<reason>"
//                                        for the user only: a critical finding is a false positive
//   review-gate.mjs pre-push             called by .githooks/pre-push: blocks on critical findings,
//                                        only reminds when there is no review
//   review-gate.mjs claude-hook          called by the PreToolUse hook in .claude/settings.json: blocks
//                                        `gh pr create` without a clean review
//
// A review belongs to a snapshot: the git tree of all files, committed or not. Committing the
// reviewed files keeps the snapshot, so the review stays valid. Any other change needs a new review.
// With --committed the snapshot holds only commits, for when unrelated local edits stay behind.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { SKILL_RULES, SKILLS_NOT_FOR_REVIEW } from './skill-map.mjs';

const SEVERITIES = ['critical', 'warning', 'suggestion'];
const BASE_BRANCHES = ['origin/main', 'main'];
const EMPTY_COMMIT = /^0+$/;
const BLOCKED_EXIT_CODE = 2;
// Only at the start of a command, so the same words inside a quoted text don't count.
const CREATE_PR_COMMAND = /(^|[\n;&|(])\s*(\w+=\S*\s+)*gh\s+pr\s+create\b/;
const SCRIPT_PATH = '.claude/skills/pr-self-review/scripts/review-gate.mjs';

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

function getCurrentBranch() {
  return runGit(['branch', '--show-current']);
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

function getSkillsForFile(file) {
  if (file.endsWith('.md')) {
    return [];
  }

  const skills = SKILL_RULES.filter((rule) => rule.files.test(file)).flatMap((rule) => rule.skills);

  return [...new Set(skills)];
}

function getRequiredSkills(files) {
  return [...new Set(files.flatMap(getSkillsForFile))].sort();
}

function listNewSkills() {
  const knownSkills = new Set([...SKILL_RULES.flatMap((rule) => rule.skills), ...Object.keys(SKILLS_NOT_FOR_REVIEW)]);

  return readdirSync('.claude/skills', { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !knownSkills.has(entry.name))
    .map((entry) => entry.name);
}

function getStorageDirectory() {
  return join(resolve(runGit(['rev-parse', '--git-common-dir'])), 'pr-self-review');
}

function getReviewPath(snapshot) {
  return join(getStorageDirectory(), 'reviews', `${snapshot}.json`);
}

function getPlanPath() {
  return join(getStorageDirectory(), 'plan.json');
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function readReview(snapshot) {
  return JSON.parse(readFileSync(getReviewPath(snapshot), 'utf8'));
}

function saveReview(review) {
  writeJson(getReviewPath(review.snapshot), review);
}

function listSavedReviews() {
  const directory = dirname(getReviewPath('any'));

  if (!existsSync(directory)) {
    return [];
  }

  return readdirSync(directory).map((fileName) => readReview(fileName.replace('.json', '')));
}

function isBlocking(finding) {
  return finding.severity === 'critical' && !finding.dismissedReason;
}

function formatFinding(finding) {
  return `${finding.file}:${finding.line} ${finding.title} (${finding.skill})`;
}

function formatBlockingFindings(review) {
  return review.findings
    .map((finding, index) => ({ finding, number: index + 1 }))
    .filter(({ finding }) => isBlocking(finding))
    .map(({ finding, number }) => `  ${number}. ${formatFinding(finding)}`)
    .join('\n');
}

function formatDismissCommand(snapshot) {
  return `False positive? Run this yourself in a terminal:\n  node ${SCRIPT_PATH} dismiss ${snapshot} <number> "<reason>"`;
}

function printPlan(option) {
  const base = findBase('HEAD');
  const workingSnapshot = getWorkingSnapshot();
  const snapshot = option === '--committed' ? getCommitSnapshot('HEAD') : workingSnapshot;
  const files = listChangedFiles(base, snapshot);
  const uncommittedFiles = listChangedFiles('HEAD', snapshot);
  const newSkills = listNewSkills();
  const dismissedFindings = listSavedReviews()
    .flatMap((review) => review.findings)
    .filter((finding) => finding.dismissedReason && files.includes(finding.file));

  writeJson(getPlanPath(), { snapshot, workingSnapshot });

  console.log(`Snapshot: ${snapshot}`);
  console.log(`Diff:     git diff ${base} ${snapshot}`);
  console.log(`\nChanged files (${files.length}), with the skills each one needs:`);

  for (const file of files) {
    const skills = getSkillsForFile(file);
    console.log(`  ${file}: ${skills.join(', ') || 'no skill'}`);
  }

  console.log(`\nRequired skills: ${getRequiredSkills(files).join(', ') || 'none'}`);

  if (uncommittedFiles.length > 0) {
    console.log(`\nNot committed yet, included in this review:\n  ${uncommittedFiles.join('\n  ')}`);
  }

  if (newSkills.length > 0) {
    console.log(`\nSkills missing from skill-map.mjs: ${newSkills.join(', ')}`);
  }

  if (dismissedFindings.length > 0) {
    console.log('\nDismissed by the user in earlier reviews:');

    for (const finding of dismissedFindings) {
      console.log(`  ${formatFinding(finding)}. Reason: ${finding.dismissedReason}`);
    }
  }
}

function validateReview(review, requiredSkills) {
  if (!Array.isArray(review.reviewedSkills) || !Array.isArray(review.findings)) {
    throw new Error('The review needs "reviewedSkills" and "findings" lists.');
  }

  const missingSkills = requiredSkills.filter((skill) => !review.reviewedSkills.includes(skill));

  if (missingSkills.length > 0) {
    throw new Error(`Not recorded. Apply these skills first: ${missingSkills.join(', ')}`);
  }

  for (const finding of review.findings) {
    const isComplete = finding.file && finding.line && finding.title && finding.skill;

    if (!isComplete || !SEVERITIES.includes(finding.severity)) {
      throw new Error(`A finding needs file, line, title, skill and severity (${SEVERITIES.join(', ')}): ${JSON.stringify(finding)}`);
    }

    if (finding.dismissedReason) {
      throw new Error('Only the user can dismiss a finding, with the "dismiss" command.');
    }
  }
}

function recordReview(expectedSnapshot) {
  const plan = existsSync(getPlanPath()) ? JSON.parse(readFileSync(getPlanPath(), 'utf8')) : null;

  if (!plan || plan.snapshot !== expectedSnapshot) {
    throw new Error('Not recorded. This is not the snapshot of the latest plan, so run "plan" again.');
  }

  if (plan.workingSnapshot !== getWorkingSnapshot()) {
    throw new Error('Not recorded. Files changed since the plan, so run "plan" again and review the new changes.');
  }

  const { snapshot } = plan;
  const review = JSON.parse(readStdin());
  validateReview(review, getRequiredSkills(listChangedFiles(findBase('HEAD'), snapshot)));
  saveReview({ ...review, snapshot, branch: getCurrentBranch(), reviewedAt: new Date().toISOString() });

  const criticalCount = review.findings.filter(isBlocking).length;

  if (criticalCount === 0) {
    console.log('PASSED: no critical findings');
    return;
  }

  console.log(`BLOCKED: ${criticalCount} critical\n${formatBlockingFindings(review)}\n${formatDismissCommand(snapshot)}`);
}

function dismissFinding(snapshot, number, reason) {
  if (!snapshot || !existsSync(getReviewPath(snapshot))) {
    throw new Error('No saved review for this snapshot.');
  }

  const review = readReview(snapshot);
  const finding = review.findings[Number(number) - 1];

  if (!finding || !isBlocking(finding)) {
    throw new Error(`Finding ${number} is not a blocking one.`);
  }

  if (!reason?.trim()) {
    throw new Error('Give a reason, in quotes.');
  }

  finding.dismissedReason = reason.trim();
  saveReview(review);
  console.log(`Dismissed: ${formatFinding(finding)}`);
}

function hasChanges(commit) {
  return listChangedFiles(findBase(commit), getCommitSnapshot(commit)).length > 0;
}

function getReviewForCommit(commit) {
  const snapshot = getCommitSnapshot(commit);

  return existsSync(getReviewPath(snapshot)) ? readReview(snapshot) : null;
}

function getLatestBranchReview(branch) {
  const reviews = listSavedReviews()
    .filter((review) => branch && review.branch === branch)
    .sort((first, second) => second.reviewedAt.localeCompare(first.reviewedAt));

  return reviews[0] ?? null;
}

function blockOnCriticalFindings(review) {
  const criticalCount = review.findings.filter(isBlocking).length;

  if (criticalCount > 0) {
    console.error(
      `PR self review: blocked.\nThe latest review found ${criticalCount} critical:\n${formatBlockingFindings(review)}\nFix them and run /pr-self-review again.\n${formatDismissCommand(review.snapshot)}`,
    );
    process.exit(BLOCKED_EXIT_CODE);
  }
}

// Unreviewed work may be pushed. After a critical finding, the branch stays blocked until a clean
// review, so an unreviewed change on top of it doesn't open the way.
function checkPushedBranch(branch, commit) {
  if (!hasChanges(commit)) {
    return;
  }

  const commitReview = getReviewForCommit(commit);
  const review = commitReview ?? getLatestBranchReview(branch);

  if (review) {
    blockOnCriticalFindings(review);
  }

  if (!commitReview) {
    console.error('PR self review: reminder. These changes are not reviewed yet. Run /pr-self-review in Claude Code before you open a PR.');
  }
}

// Git sends one line per pushed ref: <local ref> <local commit> <remote ref> <remote commit>
function checkPush() {
  for (const line of readStdin().split('\n').filter(Boolean)) {
    const [localRef, localCommit, remoteRef] = line.split(' ');
    const isFeatureBranch = remoteRef.startsWith('refs/heads/') && remoteRef !== 'refs/heads/main';

    if (isFeatureBranch && !EMPTY_COMMIT.test(localCommit)) {
      const branch = localRef === 'HEAD' ? getCurrentBranch() : localRef.replace('refs/heads/', '');
      checkPushedBranch(branch, localCommit);
    }
  }
}

// Opening a PR is stricter than a push: exactly these commits need a clean review.
function checkPullRequest() {
  if (!hasChanges('HEAD')) {
    return;
  }

  const review = getReviewForCommit('HEAD');

  if (!review) {
    console.error(
      'PR self review: blocked.\nThese commits have no self review. Ask the user to run /pr-self-review, then try again.\nAlready reviewed? Then the commits differ from what was reviewed. If local files were left out on purpose, the user can run /pr-self-review committed.',
    );
    process.exit(BLOCKED_EXIT_CODE);
  }

  blockOnCriticalFindings(review);
}

function checkClaudeCommand() {
  const { tool_input: toolInput } = JSON.parse(readStdin());

  if (CREATE_PR_COMMAND.test(toolInput?.command ?? '')) {
    checkPullRequest();
  }
}

const COMMANDS = {
  plan: printPlan,
  record: recordReview,
  dismiss: dismissFinding,
  'pre-push': checkPush,
  'claude-hook': checkClaudeCommand,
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
  process.exit(BLOCKED_EXIT_CODE);
}
