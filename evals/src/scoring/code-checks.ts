/**
 * Deterministic scorer — no model. Regex checks run against the CODE in a reply (fenced blocks
 * only; the whole text when there are none), so prose such as "I avoided toMatchSnapshot" cannot
 * trip a `forbid` check or satisfy a `require` one. Use it for rules a pattern can settle; leave
 * the rest to the judge.
 */

export interface CodeCheck {
  /** Shown in the failure message, e.g. "no snapshot assertions". */
  name: string;
  pattern: RegExp;
  /** `require`: the pattern must occur in the code. `forbid`: it must not. */
  mode: "require" | "forbid";
}

/** Concatenated contents of all fenced code blocks, or the whole text when there are none. */
export function codeOf(text: string): string {
  const blocks = [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]);
  return blocks.length ? blocks.join("\n") : text;
}

export const require_ = (name: string, pattern: RegExp): CodeCheck => ({ name, pattern, mode: "require" });
export const forbid = (name: string, pattern: RegExp): CodeCheck => ({ name, pattern, mode: "forbid" });

/** Names of the checks that failed (empty = all passed). */
export function failedChecks(text: string, checks: CodeCheck[]): string[] {
  const code = codeOf(text);
  return checks
    .filter((c) => {
      const hit = new RegExp(c.pattern.source, c.pattern.flags.replace(/[gy]/g, "")).test(code);
      return c.mode === "require" ? !hit : hit;
    })
    .map((c) => `${c.mode} ${c.name}`);
}
