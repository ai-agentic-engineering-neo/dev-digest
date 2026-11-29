/** Which files go to the model, and how much of each. */

export const SAMPLE_INPUT_LIMITS = {
  samples: 12,
  fileChars: 8_000,
  totalChars: 60_000,
} as const;

/** Root config files to try; the ones that do not exist are skipped by the reader. */
export const CONFIG_FILES: readonly string[] = [
  '.eslintrc',
  ...['js', 'cjs', 'json', 'yml', 'yaml'].map((ext) => `.eslintrc.${ext}`),
  ...['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map((ext) => `eslint.config.${ext}`),
  'tsconfig.json',
  'tsconfig.base.json',
  '.prettierrc',
  ...['json', 'json5', 'yml', 'yaml', 'toml', 'js', 'mjs', 'cjs'].map((ext) => `.prettierrc.${ext}`),
  ...['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map((ext) => `prettier.config.${ext}`),
];

/**
 * Quotes, angle brackets, control characters and line breaks. A path is written into the prompt
 * label and the skill body, so a file with such a name is not sent.
 */
const UNSAFE_PATH = /["'`<>\p{Cc}\p{Zl}\p{Zp}]/u;

export type InputKind = 'sample' | 'config';

export interface InputCandidate {
  path: string;
  kind: InputKind;
}

export interface ReadCandidate extends InputCandidate {
  /** null when the file is missing or unreadable. */
  content: string | null;
}

/** A file as it is sent to the model. Evidence is verified against exactly this text. */
export interface SourceFile {
  path: string;
  content: string;
}

export interface SampleInput {
  files: SourceFile[];
  /** Samples included, configs excluded. Zero means there is nothing to analyse. */
  sampleCount: number;
}

/**
 * The paths to read, in the order they spend the total budget: configs first (small, and
 * otherwise crowded out by large samples), then the top ranked samples.
 */
export function inputCandidates(rankedSamples: readonly string[]): InputCandidate[] {
  const configs = new Set(CONFIG_FILES);
  const samples = [...new Set(rankedSamples)]
    .filter((path) => !UNSAFE_PATH.test(path))
    .slice(0, SAMPLE_INPUT_LIMITS.samples)
    .filter((path) => !configs.has(path));
  return [
    ...CONFIG_FILES.map((path) => ({ path, kind: 'config' as const })),
    ...samples.map((path) => ({ path, kind: 'sample' as const })),
  ];
}

/** Skips missing, binary and empty files and applies the per-file and total limits. */
export function buildSampleInput(read: readonly ReadCandidate[]): SampleInput {
  const files: SourceFile[] = [];
  let sampleCount = 0;
  let used = 0;
  for (const { path, kind, content } of read) {
    if (content === null || content.includes('\0')) continue;
    const limit = Math.min(SAMPLE_INPUT_LIMITS.fileChars, SAMPLE_INPUT_LIMITS.totalChars - used);
    const text = cutAtLine(content, limit);
    if (text.trim() === '') continue;
    files.push({ path, content: text });
    used += text.length;
    if (kind === 'sample') sampleCount += 1;
  }
  return { files, sampleCount };
}

/** Whole lines only: a first line longer than the limit leaves nothing. */
function cutAtLine(content: string, limit: number): string {
  if (content.length <= limit) return content;
  const end = content.lastIndexOf('\n', limit);
  return end > 0 ? content.slice(0, end) : '';
}
