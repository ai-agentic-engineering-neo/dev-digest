# M2 — Skill blocks (reviewer-core)

Server side: [`server/specs/M2-skills.md`](../../server/specs/M2-skills.md).

## Goal
Replace the opaque `skills?: string[]` prompt slot with structured skill blocks, so
each linked skill reaches the model as its own named, ordered block, and the trace
shows exactly that text.

## Scope / Non-goals
**In scope**
- `SkillBlock` type and `renderSkillBlock()` in `src/prompt.ts`, exported from `src/index.ts`.
- `PromptParts.skills` and `ReviewInput.skills` become `SkillBlock[]`.
- `assemblePrompt` renders the `## Skills / rules` section from the blocks.

**Non-goals**
- Resolving, filtering or ordering skills (the server passes only enabled skills, in
  the agent's order).
- Token counting per skill (the server does it with its tokenizer for the trace).
- Any wrapping, sanitizing or keyword filtering of skill text.

## API / contract changes
```ts
export interface SkillBlock {
  name: string;
  description?: string; // the skill's directive interface, "Flag … when …"
  body: string;
}
export function renderSkillBlock(skill: SkillBlock): string;
```
Structurally compatible with what the server builds from a `Skill` row, so no shared
contract is needed. `PromptAssembly` is unchanged here (`assembly.skills` is still a
string); `skills_detail` / `skills_tokens` are filled by the server.

**Rendering.** One block per skill, description and body trimmed:
```
### Skill: <name>
> <description>

<body>
```
The `> ` line is omitted when the description is missing or blank. Blocks are joined
with a blank line, in the given order, under `## Skills / rules`. The section sits after
`## PR description` and before `## Relevant memory` / `## Diff to review`. `undefined`
or `[]` → no section, `assembly.skills = null` (no behaviour change for agents without skills).

**Trust.** Skills are **instructions**, like the system prompt, so they are **not**
wrapped with `wrapUntrusted`: fencing them as data would tell the model to ignore them.
Trust is established upstream: an imported skill is shown in a preview, saved disabled
("needs vetting") and reaches a prompt only after a user enables it. reviewer-core stays
pure and does not judge skill content; `INJECTION_GUARD` still covers all untrusted
sections.

## Acceptance criteria
1. Each skill renders as its own `### Skill: <name>` block, in input order.
2. The description renders as a `> ` line and is omitted when empty.
3. No `<untrusted>` wrapper around skills.
4. `assembly.skills` equals the rendered section body exactly (what the trace shows is
   what the model got).
5. Empty / undefined skills → no section.
6. `reviewPullRequest` forwards `skills` into the user message.
7. Tests: `test/prompt.test.ts` ("renderSkillBlock …", "## Skills / rules"),
   `test/run.test.ts` ("M2 skills …"). `npm test` and `npm run typecheck` pass.
