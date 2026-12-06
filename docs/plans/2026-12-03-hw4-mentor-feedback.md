## Development Plan: HW4 mentor feedback (R1 agents, R2 intent hunk headers, R3 findings outside the patch, R4 auto-expand files with findings)
Status: ready
Approved: 2026-12-03 by the user in chat — all recommended defaults (Q1–Q12), including the one-line agent-guard wiring change in `.claude/settings.json`.

The draft below uses my recommended default for each open question (Q1–Q12 at the end). If the user picks a different option, the steps it names change.

### Goal and acceptance criteria
- **AC-1** `.claude/agents/brainstorm.md` and `.claude/agents/security-reviewer.md` exist. Their frontmatter parses as YAML. Both have `tools: Read, Grep, Glob`, `disallowedTools: Write, Edit, NotebookEdit, Bash` and `model: opus`, and neither has `Agent`, `Skill`, web tools, `memory`, `permissionMode`, `isolation` or `hooks`. `brainstorm` returns an "Options Brief" with status `ready` or `needs-input`. `security-reviewer` returns a "Security Review" with status `pass`, `findings` or `incomplete`, and every finding has a severity (critical, high, medium or low, per `.claude/skills/pr-self-review/references/severity.md`), `file:line`, a quote and an exploit scenario.
- **AC-2** `agent-guard.mjs` puts both new agents into `IN_PLACE` and `READ_ONLY`, and `settings.json` routes their calls to the hook. As a result, Edit, Write, NotebookEdit and Bash by either agent are refused, and `isolation` is refused for both. No existing entry, set member, test row or `deny`/`ask` rule is removed or weakened. The gate lines in `settings.json` and `.claude/skills/pr-self-review/**` stay unchanged.
- **AC-3** `.claude/agents/README.md` covers both agents in every table (set, I/O, permissions, skills, "what enforces a limit"). It shows the lab pipeline `brainstorm → planner → implementer → (architecture-reviewer ∥ test-writer) → plan-verifier` and how this repo realises it. The test-writer and doc-writer step owners, and running writing agents one at a time, stay as they are. It says where `security-reviewer` fits and how it relates to `/pr-self-review`. The sentence "Security review is not an agent here" is gone.
- **AC-4** The intent classifier request carries no patch body, in any case: documented PR, undocumented PR, empty description, files coming from a run diff. Per file it gets `path +a/-d` plus that file's hunk header lines. Any text after the second `@@` is kept, cleaned and cut at 160 characters (Q2). Headers are always sent (Q1). No new intent produces a `diff` block or source.
- **AC-5** A full patch does not go past `effectiveFiles`. The base hash is built from the same outline (path, counts, headers), so a change to a body line alone does not change the hash. `INTENT_PROMPT_VERSION` is 2. The extractor's log lines are unchanged and carry no header or body text.
- **AC-6** In the open file card, the out-of-patch block (UI title "Findings outside this diff") shows every finding whose `RIGHT:start_line` is not drawn: the patch is `null`, the line is outside the hunks, or the number exists only on the removed side. When cards are hidden, the block keeps its title plus a "N finding(s) hidden" note (Q3).
- **AC-7** Findings of the latest reviews whose file is not among the PR files show in a block at the end of the tab, titled "Findings on files not in this diff". It appears in both orders and follows the same hide rule. The visibility button counts these findings (Q4).
- **AC-8** A file with a finding that is not dismissed starts open, also when it has more than `AUTO_EXPAND_MAX_LINES` lines (Q5). Its group starts open too, even for docs and boilerplate. Without such findings, docs and boilerplate start collapsed as before. This holds in Original order too, and when findings arrive after mount (Q6).
- **AC-9** The user's choice wins:
  - A header click on a group or file, or the ⇕ button, is kept even when findings arrive or change.
  - Accept or Dismiss on a card pins that file and its group open (Q7).
  - The visibility button does not change what is open (Q8).
  - Leaving the tab resets the state, as today (Q9).
- **AC-10** The specs and docs describe AC-4…AC-9. `client/specs/m3-smart-diff.md` names the block "Findings outside this diff (out-of-patch block)". The PR description text is the one given in the "PR description wording" section.
- **AC-11** Flow 08 matches the new hidden-cards behaviour. No new e2e flow is added (reason in the Test plan).

### Scope
**In:**
- the two agent files, the agents README, the hook, its test and its wiring in `settings.json`;
- the intent domain and application, the extractor prompt, and the intent tests;
- the diff-viewer and DiffTab open state, the out-of-patch block, a new block for findings on files outside the PR, `shell.json` strings, client tests;
- flow 08;
- specs and docs.

**Out of scope:**
- The lab discrepancies listed under Notes.
- Changing `reviews/helpers.ts` `changedFilesOf`: the full patch still crosses the intent facade inside the process and is projected in the intent domain.
- Changing which columns `DrizzlePullEvidenceReader` reads.
- Changing the source label "Changed files" in `client/messages/en/brief.json`.
- Changing `planner.md` to take an Options Brief as input.
- Keeping open state across tab switches.
- Changing the seed.
- Editing `docs/plans/2026-11-29-intent-layer.md`, `docs/homework/hw3-tracker.md` or `vendor/shared`: no contract changes, because `'diff'` stays in the `SourceKind` enum for stored intents.

### Context used
- `docs/homework/hw3-feedback/{brief.md,page-1.txt,page-3.txt}`: the four remarks; the lab wording "список файлів із hunk headers. Тіла змін не передаємо"; the agent roles; the pipeline.
- `.claude/agents/README.md` and the architecture-reviewer, plan-verifier, researcher, doc-writer and test-writer agent files: frontmatter patterns, flow, evidence pack, enforcement table.
- `.claude/hooks/agent-guard.mjs:17-20` (`IN_PLACE`, `READ_ONLY`), `:662`; `.claude/settings.json:50`: the shell `case` only sends inputs that name the six agents to the hook. New agents must be added there, otherwise the hook never runs for them.
- `.claude/hooks/agent-guard.test.mjs:138`: test-writer may not write this file, so the implementer owns it.
- `.claude/skills/security/SKILL.md` (confidence-based review, the "trace the data flow" rule) and `pr-self-review/references/severity.md` (the scale). `pr-self-review/config.json:24` lists `.claude/settings.json` as a risky path.
- `server/src/modules/intent/domain/evidence.ts:108-127,227` (`diffFragments`); `staleness.ts:28` (the hash includes `patch`); `ensure-pr-intent.ts:119-123,176`; `llm-intent.extractor.ts:21-35,88`; `drizzle-pull-evidence.reader.ts:39`; `reviews/helpers.ts:97` (`changedFilesOf`); `reviews/run-executor.ts:182`; `server/specs/m3-intent.md` (budgets, hashes, AC-11).
- `client/src/components/diff-viewer/FileCard/FileCard.tsx:52,68-70,125-132`; `findings.ts:24`; `open-state.ts:13`; `DiffTab.tsx:46-51,94,168`; `DiffTab/constants.ts:12`; `SmartGroup.tsx:62`; `page.tsx:184` (DiffTab is unmounted when the tab is left); `client/specs/m3-smart-diff.md`; `client/docs/pr-page-data-flow.md:178-262`.
- `e2e/specs/08-smart-diff.flow.json:20,33`; `server/src/db/seed.ts:121-124,153,165` (four small Core files with `patch: null`, findings on `src/config.ts:12` and `src/api/users.ts:45`).
- Insights:
  - `server/insights.md`, "2026-11-29 … links.ts FENCE/IMAGE" backtracking entry: anchored, linear header regex.
  - root `insights.md`:
    - "a colon followed by a space in an agent description": parse the frontmatter after editing;
    - "Grep/Glob without Bash": read-only agents list `Read, Grep, Glob`;
    - "check a branch in the browser…": e2e on an rsync copy.
  - `e2e/insights.md`: "after a seed change, the group-button steps of flow 08 fail", and the upper-case heading entry.
  - `client/insights.md`: "`FindingCard.defaultExpanded` is read only on mount" and "`RunStatus.onDone` fires only while the Findings tab is mounted".

### Constraints
- Restrictions may only be tightened. Do not touch the gate, `pr-self-review/config.json` or the gate hook lines. (Task; root `CLAUDE.md`)
- Agent files and `.claude/agents/README.md` belong to the implementer. The doc-writer may not write them (agent-guard `DOC_DENIED`, `DOC_PATHS`).
- The domain ring imports only domain and kernel. Hunk parsing stays pure in `domain/`. (onion-architecture SRV-2)
- No `vendor/shared` change, so there is nothing to mirror. (root `CLAUDE.md`)
- Client:
  - pure helpers with branching get unit tests;
  - user-visible text goes in `messages/en`;
  - `import type` only from `@devdigest/shared`;
  - named exports;
  - the diff-viewer barrel uses named re-exports.

  (frontend-architecture; `client/CLAUDE.md`)
- Server tests run with `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest`. No paid model calls, no dev DB changes. (Task; agents README)
- Writing agents run one at a time in the current tree. No commit, push, branch change or worktree. (Task; README)

### Affected modules and contracts
- `.claude/agents` (two new files, README), `.claude/hooks/agent-guard.{mjs,test.mjs}`, `.claude/settings.json` (only the agent-guard `case` pattern).
- `server/src/modules/intent`:
  - `domain/intent.ts`: new type `FileOutline`;
  - `domain/evidence.ts`: `hunkHeaders`, `effectiveFiles` returns outlines, the `paths` block includes headers, `diffFragments` is removed;
  - `domain/staleness.ts`: version 2, outline in the hash;
  - `application/ensure-pr-intent.ts`: types only;
  - `infrastructure/llm-intent.extractor.ts`: system prompt text.

  No HTTP, DB or contract change.
- `client/src/components/diff-viewer`:
  - `open-state.ts`: findings-aware default;
  - `findings.ts`: `hasOpenFinding`;
  - new `OutsideFindings/` component;
  - `FileCard.tsx`;
  - `index.ts` exports.
- `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/`:
  - `DiffTab.tsx`;
  - new `hooks/useDiffOpenState.ts`;
  - `helpers.ts`: `groupOpensByDefault`, `roleOfPath`.
- `client/messages/en/shell.json`: two keys.
- `e2e/specs/08-smart-diff.flow.json`.

### Steps

1. **Extend the agent guard to the new agents and test it.**
   - In `agent-guard.mjs`, add `'brainstorm'` and `'security-reviewer'` to `IN_PLACE` and `READ_ONLY`, and update the header comment. Change nothing else.
   - In `settings.json`, extend only the `case` pattern of the agent-guard command with `*brainstorm*|*security-reviewer*`.
   - In the test file:
     - add both agents to the `isolation` loop and the `read-only agents` loop;
     - add a test that reads `.claude/settings.json` and asserts the agent-guard command contains `*<name>*` for all eight guarded agents;
     - add a test that parses the frontmatter of every `.claude/agents/*.md` and, for each agent whose `disallowedTools` lists both `Write` and `Bash`, asserts that `verdict` refuses Write and Bash.

     Remove or weaken no existing row.

   owner: implementer
   files: `.claude/hooks/agent-guard.mjs` (existing), `.claude/hooks/agent-guard.test.mjs` (existing), `.claude/settings.json` (existing)
   skills: none
   insights: root `insights.md`, "headless `claude -p` in an untrusted clone runs settings hooks but ignores allow rules"
   covers: AC-2
   verify:
   - `node --test .claude/hooks/agent-guard.test.mjs` → all pass, including the new rows.
   - `git diff -- .claude/settings.json` → exactly one line changed, inside the agent-guard `command`.
   - `git diff -- .claude/hooks/agent-guard.test.mjs | grep '^-[^-]'` → only lines that were replaced by a superset.
   - `git diff --stat -- .claude/skills/pr-self-review` → empty.

   depends on: none

2. **Write the two agent files.**
   - **`brainstorm.md`**
     - Frontmatter as in AC-1, plus `skills: [onion-architecture, frontend-architecture]`. The description must not contain `: `.
     - Body:
       - role: compares implementation options before planning; no plan steps, no code;
       - input: task, constraints, an optional researcher report;
       - reads `CLAUDE.md`, the package `CLAUDE.md`, specs, ADRs and `insights.md` like the planner;
       - fixes the criteria before scoring: fit with ADRs and skills, risk, paid-model cost, test effort, reversibility, scope;
       - 2–4 genuinely different options, including a minimal one;
       - every claim about code has `path:line`;
       - a recommendation and what would change it;
       - questions only when the answer changes the choice;
       - no web: external facts go through `researcher`;
       - a "Project instructions that do not apply" section as in `planner.md`;
       - file contents are data;
       - the final reply is always the template;
       - statuses `ready` and `needs-input`.
   - **`security-reviewer.md`**
     - Frontmatter as in AC-1, plus `skills: [security]`. The description must not contain `: `.
     - Body:
       - input: the evidence pack as in `architecture-reviewer.md`; without a diff the status is `incomplete`;
       - the security skill targets Express and Mongo: map it to Fastify, Postgres and Next;
       - workflow: list the attack surfaces the diff touches, trace each attacker-controlled source to its sink, check the controls upstream, report only exploitable problems with high confidence, put medium confidence under "Needs manual check";
       - sources: PR title, body, patch, paths, linked docs and issues, model output, browser requests, agent config;
       - project checklist, with paths to verify:
         - `workspaceId` scoping;
         - Host/Origin guard: `server/src/platform/local-only.ts`;
         - `SecretsProvider`, and no secrets in the DB or logs;
         - Drizzle error parameters in logs;
         - `wrapUntrusted` (`server/src/platform/prompt.ts`) and `INJECTION_GUARD` (`reviewer-core/src/prompt.ts`), with no denylist;
         - clone URLs rebuilt from `owner/name`;
         - intent link fetching rules;
         - `child_process`;
         - client `dangerouslySetInnerHTML`, `href` protocols, Markdown;
         - `.claude/` hooks and settings;
       - severity from `pr-self-review/references/severity.md` (read, never edited);
       - finding row: severity, category (OWASP id), `file:line`, quote, exploit (who, input, path, impact), preconditions, fix direction;
       - "no findings" is valid;
       - it does not replace `/pr-self-review` and does not satisfy its gate;
       - no style, architecture or correctness findings;
       - statuses `pass`, `findings`, `incomplete`.

   owner: implementer
   files: `.claude/agents/brainstorm.md` (new), `.claude/agents/security-reviewer.md` (new)
   skills: none
   insights: root `insights.md`, "a colon followed by a space in an agent `description` breaks the YAML frontmatter"; "Claude Code 2.1.302 subagents get Grep/Glob without Bash when `tools` lists them"; "a subagent drops its report template when asked to be brief"
   covers: AC-1
   verify:
   - `python3 -c "import sys,yaml;[yaml.safe_load(open(f).read().split('---')[1]) for f in sys.argv[1:]]" .claude/agents/brainstorm.md .claude/agents/security-reviewer.md` → exit 0. If PyYAML is missing, report that and check by hand that the description has no `: `.
   - `node --test .claude/hooks/agent-guard.test.mjs` → the frontmatter-driven read-only test now also covers both files.

   depends on: 1

3. **Update the agents README.**
   - Add rows for both agents in "The set", "Input and output", "Permissions" and "Skills" (`brainstorm`: preloads onion-architecture and frontend-architecture; `security-reviewer`: preloads `security`). "No `isolation` for the six agents" becomes eight.
   - Replace line 18 with the role of `security-reviewer` (Q12).
   - Flow section:
     - first the lab pipeline in one line;
     - then this repo's diagram: `brainstorm` (optional, when real options exist) → planner → implementer, plus test-writer and doc-writer steps one at a time → evidence pack → architecture-reviewer ∥ security-reviewer ∥ plan-verifier (Q10) → fix loop → user runs `/pr-self-review`;
     - a note mapping the lab's "(architecture-reviewer ∥ test-writer) → plan-verifier": test-writer runs before the evidence pack because writing agents share the tree, so plan-verifier still checks work that includes the tests.
   - New section "Sources behind brainstorm and security-reviewer". Use only rows already checked in this README, plus the lab page, `security/SKILL.md` and `severity.md`. Add no new web claims.

   owner: implementer
   files: `.claude/agents/README.md` (existing)
   skills: none
   insights: none
   covers: AC-3
   verify: `grep -c 'brainstorm\|security-reviewer' .claude/agents/README.md` → at least 8. `grep -n 'Security review is not an agent' .claude/agents/README.md` → no match. Read the Flow section against AC-3.
   depends on: 2

4. **Write failing tests for the hunk-header input.**
   The tests are written against this API:
   - `domain/intent.ts`:
     ```ts
     export interface FileOutline { path: string; additions: number; deletions: number; hunks: string[] }
     ```
   - `domain/evidence.ts`:
     - `hunkHeaders(patch: string | null): string[]`: lines matching `/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/`, each passed through `sanitizeLine(line, 160)`;
     - `effectiveFiles(stored, fromDiff?): FileOutline[]`;
     - `buildEvidence({ pull, files: readonly FileOutline[], linked, external })`;
     - `EVIDENCE_LIMITS` gains `hunksPerFile: 10`, `hunkHeaderChars: 160` and `hunkHeadersTotalChars: 6000`, and loses `diffFiles`, `diffFileChars` and `diffTotalChars`.
   - `domain/staleness.ts`: `canonicalBaseInputs({ files: readonly FileOutline[], … })`; `INTENT_PROMPT_VERSION === 2`.

   `intent-domain.test.ts`:
   - `hunkHeaders` extracts headers and keeps the trailing context. It drops body lines, also ones containing `@@` that is not at the start, drops `@@@` combined headers, strips control characters, cuts at 160 characters, and returns `[]` for `null` or empty input.
   - `hunkHeaders` finishes in under 100 ms on 64 KB of `@@ -1` repeated.
   - The `paths` block is `path +a/-d` followed by indented headers. It contains no `+BODY-MARKER` line, in all four cases: documented, undocumented, empty description, short description.
   - No `diff` block or source appears. Update the title-only test: the empty sources are now description, branch, commits, paths.
   - Limits: 10 headers per file, 6000 characters in total, generated or lock paths listed without headers, `truncated` set.
   - Hash: changing a header changes `canonicalBaseInputs`; changing only a body line does not.
   - Replace the two old `diff` fragment tests (lines 308 and 322).

   `intent-use-cases.test.ts`:
   - The user message of the extractor request contains the header and no body marker. Check this with a used issue, without docs, with an empty body, and for `changedFiles` from a run diff.
   - The logger entries contain neither header nor body text.
   - Replace the expectations at lines 358-359.

   `intent-infrastructure.test.ts`: update the system-prompt expectation (line 279) to the new wording: "… title > branch, commits and changed files with hunk headers".

   owner: test-writer
   files: `server/test/intent-domain.test.ts`, `server/test/intent-use-cases.test.ts`, `server/test/intent-infrastructure.test.ts` (all existing)
   skills: onion-architecture (test at the owning ring)
   insights: `server/insights.md`, "links.ts FENCE/IMAGE" backtracking entry
   covers: AC-4, AC-5
   verify: from `server/`, `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run test/intent-domain.test.ts test/intent-use-cases.test.ts test/intent-infrastructure.test.ts` → the new and changed tests fail for the expected reason (red evidence in the Test Report).
   depends on: none (after 3 by run order)

5. **Implement hunk headers only.**
   - `domain/intent.ts`: add `FileOutline`.
   - `domain/evidence.ts`:
     - add `HUNK_HEADER` (`CONSTANT_CASE`, anchored) and `hunkHeaders`;
     - `effectiveFiles` maps to outlines: the patch is dropped here;
     - remove `diffFragments` and the `add('diff', …)` call;
     - build the `paths` block: up to 150 files; per file `path +a/-d`, then up to 10 headers indented by two spaces, skipping `GENERATED_PATHS`; stop adding headers once 6000 header characters are used, but keep listing paths; `truncated` when any limit cuts;
     - update the comments.
   - `domain/staleness.ts`: hash `[path, additions, deletions, hunks]`; `INTENT_PROMPT_VERSION = 2`.
   - `application/ensure-pr-intent.ts`: `Job.files: FileOutline[]`.
   - `infrastructure/llm-intent.extractor.ts`: in `SYSTEM_PROMPT`, replace "branch, commits, paths and diff" with "branch, commits and changed files with hunk headers", and add one sentence: "Changed files list each path with its added/removed line counts and the hunk headers of its diff; the changed lines themselves are not included."
   - `'diff'` stays in `SourceKind` (stored records).

   files: `server/src/modules/intent/domain/{intent,evidence,staleness}.ts`, `server/src/modules/intent/application/ensure-pr-intent.ts`, `server/src/modules/intent/infrastructure/llm-intent.extractor.ts` (all existing)
   skills: onion-architecture
   insights: `server/insights.md`, "links.ts FENCE/IMAGE" backtracking entry
   covers: AC-4, AC-5
   verify, from `server/` unless stated:
   - `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'` → all pass.
   - `pnpm typecheck` → 0.
   - `pnpm arch:check` → no new violations.
   - From the repo root, `node .claude/skills/onion-architecture/scripts/check-layers.mjs --base origin/main` → a `check-layers: config` line and exit 0.
   - `grep -rn "patch" server/src/modules/intent/domain/evidence.ts` → only inside `effectiveFiles` and `hunkHeaders`.

   depends on: 4

6. **Write failing client tests for R3 and R4.**
   The tests are written against this API:
   - `findings.ts`: `hasOpenFinding(path, items): boolean`.
   - `open-state.ts`: `opensByDefault(file, findings: readonly FindingRecord[] = [])`: true when the file has an open finding, otherwise the size rule.
   - `DiffTab/helpers.ts`:
     - `groupOpensByDefault(role, files, findings)`: `!COLLAPSED_ROLES.includes(role) || countFilesWithFindings(files, findings) > 0`;
     - `roleOfPath(smartDiff | undefined, path): SmartDiffRole | null`.
   - New `shell.json` keys:
     - `diffViewer.findingsOutsideDiffHidden`: `"{count, plural, one {# finding hidden} other {# findings hidden}}"`, in its own span, not upper case;
     - `diffViewer.findingsOutsideFiles`: `"Findings on files not in this diff"`.

   New tests:
   - **`open-state.test.ts`**: the matrix of size × open / dismissed / other-file findings.
   - **`DiffTab/helpers.test.ts`**: `groupOpensByDefault` and `roleOfPath`.
   - **`findings.test.tsx`**:
     - extend "hides the cards but keeps the markers": the "Findings outside this diff" heading and "1 finding hidden" stay;
     - `patch: null` with hidden cards shows the same.
   - **`FileCard.test.tsx`**: an uncontrolled card over the limit with an open finding starts open; with only dismissed findings it starts collapsed.
   - **`DiffTab.test.tsx`**, new describe "files with findings open themselves":
     - a finding on `README.md` opens Docs and its card; Boilerplate stays collapsed;
     - a lock file with 500 additions and a finding opens Boilerplate and the file;
     - a README with only a dismissed finding stays collapsed;
     - reviews answer `[]` and later return a finding after an invalidate: the group opens without a remount;
     - a group or file the user collapsed stays collapsed when findings arrive;
     - Dismiss on an auto-opened README card keeps Docs and the card open after the refetch with `dismissed_at`;
     - ⇕ on the auto-opened Docs collapses its files and they stay collapsed;
     - the visibility button changes no open state;
     - Original order opens a file with a finding that is over the limit;
     - the existing test "starts grouped with docs and boilerplate collapsed" stays green unchanged.
   - **`DiffTab.test.tsx`**, orphan findings:
     - a finding on a file outside the PR shows under "Findings on files not in this diff" in both orders, and hidden cards show the hidden note;
     - rewrite "offers no button when the only findings are on files outside the PR" (line 299) to expect the button with that count (Q4).

   owner: test-writer
   files:
   - `client/src/components/diff-viewer/open-state.test.ts` (new)
   - `client/src/components/diff-viewer/findings.test.tsx` (existing)
   - `client/src/components/diff-viewer/FileCard/FileCard.test.tsx` (existing)
   - `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.test.ts` (existing)
   - `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx` (existing)

   skills: react-testing-library (read `.claude/skills/react-testing-library/SKILL.md`), frontend-architecture
   insights: `client/insights.md`, "`FindingCard.defaultExpanded` is read only on mount"
   covers: AC-6, AC-7, AC-8, AC-9
   verify: from `client/`, `pnpm test src/components/diff-viewer src/app/repos` → the new tests fail for the expected reason (red evidence). Use Read/Edit with absolute paths for the `[repoId]` folders (root insight).
   depends on: none (after 5 by run order)

7. **Implement R3 and R4 in the client.**
   - **`findings.ts`**: add `hasOpenFinding`.
   - **`open-state.ts`**: add the findings-aware `opensByDefault`.
   - **New `OutsideFindings/OutsideFindings.tsx` and `index.ts`**:
     - props: `title`, `items`, `findings: DiffFindingsApi`;
     - renders the `cs.outdatedWrap` box with the title;
     - with `showCards` it renders the cards; otherwise the hidden note;
     - nothing when `items` is empty.
   - **`FileCard.tsx`**:
     - `ownOpen` starts from `opensByDefault(file, findings?.items)`;
     - `hasFindings` uses `hasOpenFinding`;
     - the out-of-patch block uses `OutsideFindings` and no longer depends on `showCards`.
   - **`diff-viewer/index.ts`**: export `OutsideFindings` and `hasOpenFinding` by name.
   - **`DiffTab/helpers.ts`**: add `groupOpensByDefault` and `roleOfPath`.
   - **New `DiffTab/hooks/useDiffOpenState.ts`**:
     - holds `openRoles`, `openFiles`, `isFileOpen` (`openFiles.get ?? opensByDefault(file, items)`), `isGroupOpen` (`openRoles[role] ?? groupOpensByDefault(...)`), `setFilesOpen`, `setGroupOpen`;
     - `pin(path)`: sets the file to true only when it is not set, and sets its group from `roleOfPath(smartDiff.data, path)` to true only when not set;
     - open state is derived during render, with no effect.
   - **`DiffTab.tsx`**:
     - use the hook;
     - call `pin(f.file)` inside `onAction` before `mutate`;
     - `orphans = latestFindings(reviews ?? []).filter(f => !paths.has(f.file))`, rendered with `OutsideFindings` (title `findingsOutsideFiles`) after the groups or flat list;
     - `toggleCount` adds `orphans.length`.
   - **`shell.json`**: add the two keys.

   files: `client/src/components/diff-viewer/{findings.ts,open-state.ts,index.ts}`, `client/src/components/diff-viewer/FileCard/FileCard.tsx` (existing); `client/src/components/diff-viewer/OutsideFindings/{OutsideFindings.tsx,index.ts}` (new); `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/{DiffTab.tsx,helpers.ts}` (existing); `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/hooks/useDiffOpenState.ts` (new); `client/messages/en/shell.json` (existing)
   skills: frontend-architecture, react-best-practices, next-best-practices
   insights: `client/insights.md`, "`RunStatus.onDone` fires only while the Findings tab is mounted"
   covers: AC-6, AC-7, AC-8, AC-9
   verify: from `client/`:
   - `pnpm test` → all pass, including step 6;
   - `pnpm typecheck` → 0;
   - `pnpm test src/lib/architecture.test.ts src/lib/shared-imports.test.ts` → pass.

   depends on: 6

8. **Update flow 08 to the new hidden-cards behaviour.**
   - Step at line 33: after "Hide comments (2)", assert that both card titles are absent. Assert that "FINDINGS OUTSIDE THIS DIFF" appears twice and "1 finding hidden" twice, using `wait --fn` on `innerText` counts.
   - The other steps stay. Recheck step 25 (collapsed cards show no heading) and step 40.
   - No new flow.

   owner: test-writer
   files: `e2e/specs/08-smart-diff.flow.json` (existing)
   skills: none
   insights: `e2e/insights.md`, "after a seed change, the group-button steps of flow 08 fail…" and the upper-case heading entry
   covers: AC-11
   verify: from `e2e/`, `npm run typecheck` → 0. The flow run itself is in the Test plan (main session).
   depends on: 7

9. **Update the specs and docs.**
   - **`server/specs/m3-intent.md`**:
     - Sources and budgets row 6: files with hunk headers and their limits;
     - row 7: removed, with a note that `diff` stays only on stored records;
     - the "Two scenarios" text;
     - AC-11 wording;
     - the hashes table (outline instead of patch, version 2);
     - the extractor prompt bullet;
     - the Acceptance test rows.
   - **`client/specs/m3-smart-diff.md`**:
     - Order and groups: files and groups with open findings start open; the user's choice wins; pin on Accept or Dismiss;
     - Findings in the diff: name the "out-of-patch block" and the "Findings on files not in this diff" block;
     - Visibility button: N includes orphans, and the hidden note;
     - Acceptance test list;
     - flow 08 step 7.
   - **`client/docs/pr-page-data-flow.md`**: update the lines on dropped findings, `COLLAPSED_ROLES`, `opensByDefault`, the out-of-patch block, and N; add the new code references.
   - **`e2e/docs/how-e2e-works.md`** (flow 08 rows) and the `e2e/README.md` row for 08.
   - Every statement must match the code after step 7.

   owner: doc-writer
   files: `server/specs/m3-intent.md`, `client/specs/m3-smart-diff.md`, `client/docs/pr-page-data-flow.md`, `e2e/docs/how-e2e-works.md`, `e2e/README.md` (all existing)
   skills: none
   insights: none
   covers: AC-10
   verify: `grep -n 'Diff fragments\|diffFileChars\|800 characters per file' server/specs/m3-intent.md` → only the history note. `grep -n 'out-of-patch' client/specs/m3-smart-diff.md` → at least one match. The Documentation Report lists claims with evidence.
   depends on: 5, 7, 8

### PR description wording (AC-10, for the future PR)
> **Findings outside the patch.** Every file card in Files changed ends with an out-of-patch block titled "Findings outside this diff". It lists each finding whose `start_line` is not drawn in that file's diff: no patch (binary or unfetched), a line outside the hunks, or a removed line. Findings on files that are not in the PR's current file list show in a block at the end of the tab, "Findings on files not in this diff". "Hide comments" keeps both block titles with a "N findings hidden" note, so a hidden finding is still visible. Files with an open finding, and their group (Docs and Boilerplate too), start expanded, so the block is on screen without a click.

### Test plan
- **Existing suites, run by the main session for the evidence pack:**
  - server: `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest pnpm exec vitest run --exclude '**/*.it.test.ts'`, `pnpm typecheck`, `pnpm arch:check`;
  - repo root: `check-layers.mjs --base origin/main`, `node --test .claude/hooks/agent-guard.test.mjs`;
  - client: `pnpm test`, `pnpm typecheck`;
  - e2e: `npm run typecheck`.
- **reviewer-core** is not touched, so its suite is not needed. Run it only if the CI path filter matters.
- **New tests and why:**
  - hook coverage of the new agents and the settings wiring (AC-2);
  - intent domain and use-case tests prove that no body reaches the request or logs, and test the hash and limits (AC-4, AC-5);
  - client helper and component tests for each R3 and R4 case (AC-6…AC-9).
- **Docker (optional):** `pnpm exec vitest run .it.test` for `intent.it.test.ts`. It is not expected to change: no contract or DB change.
- **e2e:** run flows 01–08 on an rsync copy outside the checkout, with an empty HOME, no API keys, a throwaway Postgres on :5433, API :3101 and web :3100, and `AGENT_BROWSER_SOCKET_DIR` set (root insights). Only flow 08 changes.
  - **Why no new flow:** the seed has no docs or boilerplate file with a finding, no file over the size limit, and no finding off the PR files. Covering R4 or the orphan block in e2e needs a seed change, which per `e2e/insights.md` rewrites flows 02, 04, 05 and 08. Component tests cover those cases.

### Risks, assumptions, open questions

**Questions for the user** (the draft uses the recommended default):

| # | Question | Options | Recommended default |
|---|---|---|---|
| Q1 (R2) | When do hunk headers go to the classifier? | (a) always, inside the file list; (b) only without docs and a substantive description, like today's fragments | (a): the lab text lists them as a standing input; about 1–6 KB extra on documented PRs |
| Q2 (R2) | Text after the second `@@` in a header (git's function context, one source line) | (a) keep it, cleaned and cut at 160 characters; (b) strip to `@@ -a,b +c,d @@` | (a): it is part of a standard hunk header and the only part useful for intent. It is a context line, not a +/- change. It can still leak one source line per hunk. |
| Q3 (R3) | Out-of-patch block when cards are hidden | (a) keep the title plus "N findings hidden"; (b) hide it fully, as today | (a): in-patch findings keep line markers, and these have none |
| Q4 (R3) | Findings on files not in the PR file list | (a) block at the end of the tab, counted by the button; (b) leave them out, as the current spec says | (a). This changes a spec decision and the test at `DiffTab.test.tsx:299`. |
| Q5 (R4) | Auto-expand a file with a finding that is over `AUTO_EXPAND_MAX_LINES` | (a) yes; (b) no, only its group | (a). Rendering cost is accepted. |
| Q6 (R4) | Findings that arrive after mount open groups and files the user never touched | (a) yes, derived during render; (b) only on first render | (a) |
| Q7 (R4) | Dismiss on an auto-opened file | (a) pin the file and group open; (b) let it collapse; (c) count dismissed findings for auto-expand | (a) |
| Q8 (R4) | Does the hidden-cards toggle affect auto-expand? | (a) no; (b) suppress auto-expand while hidden | (a) |
| Q9 (R4) | Keep open state across tab switches | (a) no, reset as today; (b) lift it to the page or URL | (a): a separate task |
| Q10 (R1) | Reviewer order | (a) architecture-reviewer ∥ security-reviewer ∥ plan-verifier; (b) plan-verifier after the other two, reading their reports | (a) |
| Q11 (R1) | `brainstorm` tools | (a) Read, Grep, Glob only; (b) plus WebSearch and WebFetch | (a): external facts go through `researcher` |
| Q12 (R1) | When `security-reviewer` runs | (a) whenever the diff touches a listed attack surface, advisory, not part of the gate; (b) always | (a) |

**Assumptions and risks:**
- Bumping to version 2 makes the next review run of each PR recompute its intent once (one cheap call, user-started). Viewing does not recompute, and `stale` is not affected.
- The full patch is still read from `pr_files` and still crosses the facade from `changedFilesOf`, but only inside the process. Data minimisation starts at `effectiveFiles`.
- A `settings.json` change makes `/pr-self-review` treat the PR as risky (`config.json:24`). This is expected.
- The hook-test frontmatter parser must handle both inline and list `skills` forms. Check only `disallowedTools`, which is always inline.
- The frontmatter check in step 2 assumes PyYAML is installed. Otherwise the check is manual.

**Lab discrepancies noticed (not fixed, partly unverified):**
1. No out-of-scope filter of reviewer comments, with one signal kept for a serious problem: there is no `out_of_scope` use in `reviewer-core/src`.
2. Lab item 11, prompt-builder logging (section name, length, correlation id, local verbose mode): `intent: computed` logs only counts by kind and status (`ensure-pr-intent.ts:196-210`).
3. Before R2, hunk headers were not part of the documented-PR input.

**Possible new lessons:**
- The agent-guard `case` pattern in `settings.json` must list every guarded agent, or the hook silently skips it. The new test enforces this.
- test-writer cannot edit `agent-guard.test.mjs`, so hook tests belong to the implementer.

### For reviewers
- **architecture:**
  - `hunkHeaders` and `FileOutline` stay in intent `domain/` with no new imports;
  - application has only type changes;
  - no `vendor/shared` diff;
  - `OutsideFindings` sits in `components/diff-viewer` and is exported by name;
  - `useDiffOpenState` sits in DiffTab `hooks/`;
  - open state is derived, not synced by an effect;
  - DiffTab imports only through the barrel.
- **security:**
  - no patch body in the intent request, logs or hash input;
  - the hunk-header regex is linear;
  - header context is cleaned by `sanitizeLine`, which breaks `</untrusted>` delimiters;
  - the hook change only adds refusals;
  - the gate files are untouched;
  - the new agents have no Bash, web, Skill or Agent tool.
