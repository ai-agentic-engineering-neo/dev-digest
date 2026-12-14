import type { CiFile } from '@devdigest/shared';
import { AGENTS_DIR, MEMORY_PATH, RUNNER_PATH, SKILLS_DIR, WORKFLOW_PATH } from './constants.js';
import { slugify } from './manifest.js';

export interface SkillSource {
  name: string;
  body: string;
}

export interface SkillFile {
  slug: string;
  body: string;
}

/** One slug per skill, deduplicated with `-2`, `-3`, … in order. */
export function uniqueSkillSlugs(skills: SkillSource[]): SkillFile[] {
  const used = new Set<string>();
  return skills.map((s) => {
    const base = slugify(s.name);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return { slug, body: s.body };
  });
}

export interface MemoryEntry {
  scope: string;
  kind: string;
  content: string;
  repo: string | null;
}

/** One JSON object per line; empty string when there are no entries. */
export function renderMemoryJsonl(entries: MemoryEntry[]): string {
  if (entries.length === 0) return '';
  return entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
}

export interface BuildCiFilesInput {
  manifestSlug: string;
  manifestYaml: string;
  skills: SkillFile[];
  memoryJsonl: string;
  runnerBundle: string;
  workflow: string;
}

/** The exact file set, in preview order. Only the workflow is editable. */
export function buildCiFiles(input: BuildCiFilesInput): CiFile[] {
  const ro = (path: string, contents: string): CiFile => ({ path, contents, editable: false });
  return [
    ro(`${AGENTS_DIR}/${input.manifestSlug}.yaml`, input.manifestYaml),
    ...input.skills.map((s) => ro(`${SKILLS_DIR}/${s.slug}.md`, s.body)),
    ro(MEMORY_PATH, input.memoryJsonl),
    ro(RUNNER_PATH, input.runnerBundle),
    { path: WORKFLOW_PATH, contents: input.workflow, editable: true },
  ];
}

export function replaceWorkflow(files: CiFile[], contents: string): CiFile[] {
  return files.map((f) => (f.path === WORKFLOW_PATH ? { ...f, contents } : f));
}

export function withoutWorkflow(files: CiFile[]): CiFile[] {
  return files.filter((f) => f.path !== WORKFLOW_PATH);
}
