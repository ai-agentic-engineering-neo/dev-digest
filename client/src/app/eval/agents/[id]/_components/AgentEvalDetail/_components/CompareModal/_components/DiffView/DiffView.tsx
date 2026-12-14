/* DiffView — a line diff as plain text (text children only, never HTML), wrapped and scrolled
   inside a fixed-height box. */
import type { DiffLine } from "../../helpers";

const COLORS: Record<DiffLine["type"], string> = { same: "transparent", add: "var(--ok-bg, #052e1c)", del: "var(--crit-bg, #2e0a0a)" };
const PREFIX: Record<DiffLine["type"], string> = { same: "  ", add: "+ ", del: "- " };

export function DiffView({ lines, label }: { lines: DiffLine[]; label?: string }) {
  return (
    <pre
      className="mono"
      aria-label={label}
      style={{ margin: 0, padding: 10, maxHeight: 260, overflow: "auto", fontSize: 12, border: "1px solid var(--border)", borderRadius: 7 }}
    >
      {lines.map((l, i) => (
        <div key={i} data-diff={l.type} style={{ background: COLORS[l.type], whiteSpace: "pre-wrap" }}>
          {PREFIX[l.type]}
          {l.text}
        </div>
      ))}
    </pre>
  );
}
