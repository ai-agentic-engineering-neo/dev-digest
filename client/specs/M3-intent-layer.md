# M3 — Intent layer (UI)

Status: draft

## Goal

Show the PR's derived intent on the PR page so a reviewer sees what the PR is meant
to do, what it deliberately leaves out, which risk areas it touches, how sure we are
and which sources it was built from. Server contracts:
[server/specs/M3-intent-layer.md](../../server/specs/M3-intent-layer.md).

## Scope

| Place | What |
|---|---|
| PR page `?tab=overview` | "PR Brief" section above the description. Two-column grid; the INTENT card is the first column (Blast Radius joins in M4). |
| INTENT card | Italic quoted one-sentence intent; "✓ In scope" and "✕ Out of scope" bullet columns; "Risk areas" chips (icon by kind + label); confidence badge (high / medium / low); "Inferred from code changes" note when inferred; "Out of date" badge when stale; "Derived with {model} · {cost}"; collapsible "Sources (n)" list (kind · ref · status · note); Re-derive button. |
| Empty / error states | Not derived yet → explanation + "Derive intent" button. Load error → message + Retry. Derive error → inline message. |
| Run trace drawer | "Intent" block in Prompt assembly with confidence · model · cached/computed meta. |
| Settings → Models | Existing "PR Review · Intent" row; default now `gpt-4.1-mini`. |

Data: `src/lib/hooks/intent.ts` (`intentKeys`, `usePrIntent`, `useDeriveIntent`).
Copy: `messages/en/brief.json` (`prBrief`, `intent.*`), `messages/en/runs.json`
(`trace.prompt.intent*`).

## Acceptance criteria

- [ ] With a stored intent the card renders the quote, both scope lists, risk chips with icons and the confidence badge.
- [ ] `inferred: true` shows the inferred note; `stale: true` shows the out-of-date badge.
- [ ] Sources list shows every source with its status.
- [ ] `intent: null` shows the empty state; clicking "Derive intent" calls `POST /pulls/:id/intent` and renders the result.
- [ ] Trace drawer shows the Intent block with its meta when `prompt_assembly.intent` is set.

## Out of scope

Blast Radius card, editing the intent by hand, per-locale copy beyond `en`.
