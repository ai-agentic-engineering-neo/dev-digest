export interface GitClient {
  getDiff(repo: string, prNumber: number): Promise<string>;
}

export interface LLMProvider {
  complete(prompt: string): Promise<string>;
}

export type Severity = "critical" | "warning" | "suggestion";

export interface Finding {
  file: string;
  line: number;
  severity: Severity;
  message: string;
}

export interface ReviewInput {
  repo: string;
  prNumber: number;
  maxFindings?: number;
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warning: 1, suggestion: 2 };

function isFinding(value: unknown): value is Finding {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.file === "string" &&
    v.file.length > 0 &&
    typeof v.line === "number" &&
    Number.isInteger(v.line) &&
    v.line >= 1 &&
    typeof v.severity === "string" &&
    v.severity in SEVERITY_RANK &&
    typeof v.message === "string" &&
    v.message.trim().length > 0
  );
}

export async function reviewPullRequest(
  deps: { git: GitClient; llm: LLMProvider },
  input: ReviewInput,
): Promise<Finding[]> {
  const diff = await deps.git.getDiff(input.repo, input.prNumber);
  if (diff.trim() === "") return [];

  const raw = await deps.llm.complete(
    `Review this diff and answer with a JSON array of findings.\n\n${diff}`,
  );

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("LLM returned invalid JSON");
  }
  if (!Array.isArray(parsed)) throw new Error("LLM returned invalid JSON");

  const seen = new Set<string>();
  const findings: Finding[] = [];
  for (const item of parsed) {
    if (!isFinding(item)) continue;
    const key = `${item.file}:${item.line}:${item.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push(item);
  }

  findings.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  );
  return findings.slice(0, input.maxFindings ?? 20);
}
