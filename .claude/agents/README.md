# Agents

A map of the project subagents. The behaviour of each one lives in its own file; if this page and a file
disagree, the file wins.

## The set

| Agent | Responsibility | Not its job | Model |
|---|---|---|---|
| [researcher](researcher.md) | Answers one question from the repository, external sources or both, with evidence | Changing files, running commands, implementing | `sonnet` |
| [brainstorm](brainstorm.md) | Compares implementation options before planning and recommends one | Plan steps, code, web research, any write or command | `opus` |
| [planner](planner.md) | Turns a feature or multi-file change into a Development Plan | Changing files, running commands, reviews | `opus` |
| [implementer](implementer.md) | Executes an approved plan and verifies its own changes | Architecture and security review, commit, push | `sonnet` |
| [test-writer](test-writer.md) | Writes tests for the four packages and proves each new test can fail | Product code, configs, dependencies | `sonnet` |
| [architecture-reviewer](architecture-reviewer.md) | Checks a change against the written boundary rules, with evidence | Style, security, correctness, any write or command | `opus` |
| [security-reviewer](security-reviewer.md) | Looks for exploitable problems in a change and rates their severity | Style, architecture, correctness, the push/PR gate, any write or command | `opus` |
| [plan-verifier](plan-verifier.md) | Checks the finished work against every item of the plan and requirements | Advice, quality or architecture review, any write or command | `opus` |
| [doc-writer](doc-writer.md) | Documents implemented features and turns plans or notes into docs with diagrams | Code, `CLAUDE.md`, `insights.md`, agent prompts | `sonnet` |

`security-reviewer` runs whenever the diff touches an attack surface listed in its file. Its result is
advisory: it does not replace `/pr-self-review` (which still applies the `security` skill) and does not satisfy
the push/PR gate.

## Flow

The lab pipeline is `brainstorm → planner → implementer → (architecture-reviewer ∥ test-writer) → plan-verifier`.
This repository realises it like this:

```text
question ──> researcher ──> research report

task ──> brainstorm  (optional, only when real options exist) ──> Options Brief
                        │  user picks an option
                        v
           planner ──> Development Plan (reply)
                        │  main session saves docs/plans/<date>-<slug>.md, user approves
                        v
           implementer  (+ test-writer and doc-writer for steps with that owner, one at a time)
                        │  main session collects .claude/agent-runs/<slug>/evidence.md
                        v
           architecture-reviewer  ∥  security-reviewer  ∥  plan-verifier     (read-only, fresh context)
                        │  fix loop: main session relays gaps and findings to implementer, then verifies again
                        v
           doc-writer ──> user runs /pr-self-review
```

In the lab, `test-writer` runs beside the architecture review; here it writes into the shared tree, so it runs before the evidence pack, and `security-reviewer` joins only when the diff touches an attack surface.

- `researcher` is independent: no other agent calls it, and no agent can start another.
- Subagents cannot ask the user. The main session relays questions and sends the answers to the same agent.
- `brainstorm`, `planner`, `implementer`, `test-writer`, `doc-writer`, `architecture-reviewer`,
  `security-reviewer` and `plan-verifier` run in the current tree: a hook refuses `isolation`. Run the writing
  agents one at a time when their files can overlap, and do not switch branches while they work.
- `brainstorm` and the reviewers do not save files. The main session saves their replies as
  `.claude/agent-runs/<slug>/<agent>.md`. The folder is git-ignored.
- Use this flow for medium and large tasks, not for one-line fixes.

### Evidence pack

The reviewers cannot run commands, so the main session writes `.claude/agent-runs/<slug>/evidence.md`:

- base ref, merge-base, HEAD and branch;
- `git status --short --untracked-files=all`, `git diff --stat <base>`, and `git diff <base>` saved as
  `diff.patch` (untracked files are not in the diff: list them);
- for `architecture-reviewer`, each with exit code and output:
  - `node .claude/skills/onion-architecture/scripts/check-layers.mjs --base <base>` (repo root)
  - `pnpm arch:check` (`server`)
  - `pnpm test src/lib/architecture.test.ts src/lib/shared-imports.test.ts` (`client`)
  - `git diff --stat <base> -- server/src/vendor/shared client/src/vendor/shared`
- for `security-reviewer`: the base, status, stat and diff above are its input; no extra command is required;
- for `plan-verifier`: the output and exit code of every step `verify` and of the package checks, plus the
  git log, so that rules such as "no commit" can be decided.

Run server tests for the pack with
`DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest`: building the app writes to its database.
Put no secrets in the pack.

## Input and output

| Agent | Input | Output | Statuses |
|---|---|---|---|
| researcher | A concrete question | Repository or external research report, or a round of questions | none |
| brainstorm | A task, its constraints, optionally a researcher report | `Options Brief`: criteria, 2 to 4 options, comparison, recommendation, or a round of questions | `ready`, `needs-input` |
| planner | A task with its goal and limits | `Development Plan`: acceptance criteria, scope, constraints, steps (with optional `owner`), test plan, notes for reviewers | `ready`, `needs-input` |
| implementer | A plan file path or the plan text | Changes in the tree, `insights.md` entries, `Implementation Report` | `done`, `partial`, `blocked` |
| test-writer | A requirement or its ids, and target files or behaviour | Test files, `Test Report` with red and green evidence | `done`, `partial`, `blocked`, `needs-input` |
| architecture-reviewer | Evidence pack | `Architecture Review`: tool results, findings with rule id and `file:line`, unknowns | `pass`, `findings`, `incomplete` |
| security-reviewer | Evidence pack | `Security Review`: attack surfaces, findings with severity, `file:line`, quote and exploit scenario, items for manual check | `pass`, `findings`, `incomplete` |
| plan-verifier | Plan, task, evidence pack, optionally the reports | `Plan Verification`: one row per item, unplanned changes, unbacked claims | `complete`, `gaps`, `incomplete` |
| doc-writer | Source material and what to document | Documentation files, `Documentation Report` with claims and evidence | `done`, `partial`, `blocked`, `needs-input` |

The templates are at the end of each agent file. Only `implementer` records `insights.md` entries. The others
return candidate or possible lessons, or nothing, and the main session records them through
`engineering-insights`.

## Permissions

| Agent | `tools` | `disallowedTools` | Writes | Bash |
|---|---|---|---|---|
| researcher | `Read, Grep, Glob, WebSearch, WebFetch` | `Write, Edit, NotebookEdit` | no | no |
| brainstorm | `Read, Grep, Glob` | `Write, Edit, NotebookEdit, Bash` | no | no |
| planner | `Read, Grep, Glob` | none | no | no |
| implementer | `Read, Grep, Glob, Edit, Write, Bash, Skill` | none | yes | guarded |
| test-writer | `Read, Grep, Glob, Edit, Write, Bash, Skill` | none | test paths and scratchpad | guarded, stricter |
| architecture-reviewer | `Read, Grep, Glob` | `Write, Edit, NotebookEdit, Bash` | no | no |
| security-reviewer | `Read, Grep, Glob` | `Write, Edit, NotebookEdit, Bash` | no | no |
| plan-verifier | `Read, Grep, Glob` | `Write, Edit, NotebookEdit, Bash` | no | no |
| doc-writer | `Read, Grep, Glob, Edit, Write` | `NotebookEdit, Bash` | documentation paths | no |

Only `researcher` has web access. No agent can start subagents or sets `permissionMode`, `memory`, `isolation`
or frontmatter `hooks`. Agents with Bash search through it (see the root `insights.md`).

### Skills

| Agent | Preloaded | On demand |
|---|---|---|
| brainstorm | `onion-architecture`, `frontend-architecture` | none |
| planner | `onion-architecture`, `frontend-architecture`, `fastify-best-practices`, `drizzle-orm-patterns`, `zod`, `react-best-practices`, `next-best-practices` | `postgresql-table-design`, `react-testing-library`, `typescript-expert` (read as files) |
| implementer | same list as planner | the same three through Skill, plus `engineering-insights` |
| test-writer | `react-testing-library`, `onion-architecture`, `frontend-architecture` | `fastify-best-practices`, `drizzle-orm-patterns`, `zod`, `next-best-practices`, `react-best-practices`, `typescript-expert` |
| architecture-reviewer | `onion-architecture`, `frontend-architecture` | none |
| security-reviewer | `security` | none |
| plan-verifier | none | reads the rule a plan item names |
| doc-writer | `mermaid-diagram` | none |

Keep the planner and implementer preload lists identical, so the plan and the code follow the same rules.

### What actually enforces a limit

| Limit | Enforced by | Strength |
|---|---|---|
| Which tools an agent has | `tools` and `disallowedTools` in its frontmatter | hard |
| `brainstorm`, `architecture-reviewer`, `security-reviewer` and `plan-verifier` cannot edit, write or run commands | frontmatter, then [agent-guard.mjs](../hooks/agent-guard.mjs) | hard, with a second line |
| No `isolation` for the eight agents that work in the current tree | `agent-guard.mjs` | hook |
| `doc-writer` writes only documentation; an existing ADR is not overwritten | `agent-guard.mjs`, resolved real path | hook |
| `test-writer` Edit and Write stay on test paths; not the two client architecture tests | `agent-guard.mjs`, resolved real path | hook |
| `implementer` only reads git state; no `gh`, dev-DB migrate or seed, `docker compose down` | `agent-guard.mjs` | hook on command text |
| `test-writer` Bash: the above, no dependency changes, baselines, snapshot updates, in-place edits or shell writes outside its paths | `agent-guard.mjs` | hook on command text, bypassable |
| Secrets files, force push, `down -v` and other `deny` rules | [settings.json](../settings.json), all sessions | permission rule on tool call patterns |
| Not weakening tests on allowed paths; no tests against the dev DB; review boundaries; no plan or code from `brainstorm`; `.claude/` config | agent prompt | instruction only |

This is not a sandbox. The hook reads command text: it does not follow `cd`, expand variables or see what a
script, `node -e` or a test run writes. Wrappers such as `stdbuf` or `setsid` and tools such as `patch`, `tar`
or `curl -o` are not covered. Check the diff after `test-writer` runs. Commands without an `allow` rule in
`settings.json` ask for approval.

## Sources behind `planner` and `implementer`

Checked on 2026-11-29. **Text**: the wording was found on the page. **Summary**: confirmed only from an
automatic summary of part of a long page.

| Rule | Applied in | Source | Checked |
|---|---|---|---|
| Claude picks a subagent by its `description` | both `description` fields | [Subagents](https://code.claude.com/docs/en/sub-agents) | text |
| Limit an agent to the tools it needs; omitting `tools` inherits all | `tools` | [Subagents](https://code.claude.com/docs/en/sub-agents) | text |
| `skills` injects full skill text; other skills stay reachable through the Skill tool | `skills`, on-demand skills | [Subagents](https://code.claude.com/docs/en/sub-agents) | text |
| `model` takes a model name | `model` | [Subagents](https://code.claude.com/docs/en/sub-agents) | text |
| A subagent loads CLAUDE.md | planner's section on instructions that do not apply to it | [Subagents](https://code.claude.com/docs/en/sub-agents) | text |
| A subagent does not see the conversation | plan must stand alone; implementer takes a plan | [Subagents](https://code.claude.com/docs/en/sub-agents) | summary |
| A subagent cannot ask the user | `needs-input`, `blocked` | [Subagents](https://code.claude.com/docs/en/sub-agents) | summary |
| `memory` enables Read, Write and Edit; a parent in auto mode overrides `permissionMode`; without `Agent` no nested agents | those fields and tools are absent | [Subagents](https://code.claude.com/docs/en/sub-agents) | summary |
| Load skill content only when it is relevant | three skills not preloaded | [Skill authoring](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | text |
| A description says what and when (written for skills, applied here by analogy) | both `description` fields | [Skill authoring](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | text |
| A plan names the files, the order and the tests, and works without the conversation | planner's Steps and Test plan | [Plan mode, AI-native SDLC playbook](https://academy.claude.com/courses/ai-native-sdlc-playbook/plan-mode) | text |
| Build from a written spec in a clean context (the source uses a new session; here a subagent and a plan file) | implementer's Input | [Best practices](https://code.claude.com/docs/en/best-practices) | text |
| Give a pass or fail check and show evidence | `verify`, Checks and Acceptance tables | [Best practices](https://code.claude.com/docs/en/best-practices) | text |
| Review in a fresh context | review left to other agents, handoff sections | [Best practices](https://code.claude.com/docs/en/best-practices) | text |
| Must-happen rules belong in hooks, not only in instructions | `agent-guard.mjs` | [Best practices](https://code.claude.com/docs/en/best-practices) | text |
| Deny, then ask, then allow; Bash argument patterns are fragile and no security boundary | `deny` rules, the "not a sandbox" note | [Permissions](https://code.claude.com/docs/en/permissions) | text |
| Hook input carries `agent_type`; `onFailure: "block"` | hook wiring | [Hooks](https://code.claude.com/docs/en/hooks) | text |
| `PreToolUse` exit code 2 blocks the call | `agent-guard.mjs` | [Hooks](https://code.claude.com/docs/en/hooks) | summary, and seen in a trial run |
| A `Bash(...)` entry in `tools` grants all of Bash | not used; a hook instead | [claude-code#95002](https://github.com/anthropics/claude-code/issues/95002), open user bug report on 2.1.270 | text |

**Where a source argues against this design.** Anthropic writes that
[splitting agents by type of work](https://claude.com/blog/building-multi-agent-systems-when-and-how-to-use-them)
adds coordination overhead. The pair is kept on purpose; the cost is reduced by passing the whole plan as a
file and by not using it for small changes.

**Project decisions without an external source:** model choice, preload list, reading `insights.md` by area,
read-only git and current-branch work, baseline test run before editing, report statuses, and the check
commands (taken from each package's `CLAUDE.md`).

## Sources behind `test-writer`, `architecture-reviewer`, `plan-verifier` and `doc-writer`

Checked on 2026-11-29. `text`: the wording was seen in the page text. `summary`: confirmed only from the fetch
tool's summary of the page. Rules are quoted from the plan in its language.

| Rule | Agent / mechanism | URL | Checked |
|---|---|---|---|
| name и description обязательны; `tools` задаёт allowlist, без него наследуется всё; неизвестные поля молча игнорируются | все 4, frontmatter | https://code.claude.com/docs/en/sub-agents | text |
| `disallowedTools` применяется первым; спецификатор `Bash(...)` убирает инструмент целиком, поэтому указывать только простые имена | architecture-reviewer, plan-verifier, doc-writer | https://code.claude.com/docs/en/sub-agents | text |
| Агент с Bash «can still change files through Bash»; без `Agent` делегирование невозможно | у ревьюеров нет Bash; ни у кого нет `Agent` | https://code.claude.com/docs/en/sub-agents | text |
| `memory` сам включает Read/Write/Edit; `permissionMode` игнорируется у родителя в auto/acceptEdits/bypass | эти поля не задаются | https://code.claude.com/docs/en/sub-agents | text |
| Паттерны Bash не граница безопасности; правила не покрывают файлы, которые открывают подпроцессы | Bash-guard test-writer только best-effort, это прописано в README | https://code.claude.com/docs/en/permissions | text |
| Поля frontmatter для путей нет; нужен PreToolUse-хук на Edit/Write/NotebookEdit по `agent_type` и реальному пути (`file_path`, `notebook_path`), с учётом symlink | `agent-guard.mjs` (path guard) | https://code.claude.com/docs/en/hooks | summary |
| Хуки по умолчанию fail-open; `onFailure: "block"`, exit 2 | `settings.json`, хук | https://code.claude.com/docs/en/hooks | summary |
| Frontmatter-хуки пропускаются в недоверенной папке и при `-p` | хук в settings.json, а не во frontmatter | https://github.com/anthropics/claude-code/issues/95650 | summary |
| Sandbox общий для сессии, не на отдельного субагента | sandbox не используется для ограничений агента | https://code.claude.com/docs/en/sandboxing.md | text |
| Тестировать поведение; сначала `getByRole`, `findBy` для async, `queryBy` только для проверки отсутствия | test-writer (client) | https://testing-library.com/docs/guiding-principles , https://testing-library.com/docs/queries/about | summary |
| `userEvent.setup()` до render, только если пакет установлен | test-writer: здесь `fireEvent`, зависимость не добавляется | https://testing-library.com/docs/user-event/intro | summary |
| Vitest не поддерживает async Server Components, их покрывает e2e | test-writer | https://nextjs.org/docs/app/guides/testing/vitest | text |
| AI-тесты склонны к over-mocking, слабым assert и одному happy path; запускать без watch | test-writer, чек-лист | https://vitest.dev/guide/learn/writing-tests-with-ai | summary |
| API моков и конфига сверять с v2 | test-writer | https://v2.vitest.dev/config/ | summary |
| Fastify: собрать app, `inject`, `close` | test-writer (server http) | https://fastify.dev/docs/latest/Guides/Testing/ | summary |
| Давать pass/fail-проверку, показывать команду и вывод; жёсткие правила держать в хуках | test-writer (отчёт), хук | https://code.claude.com/docs/en/best-practices | text |
| Не подгонять код под тесты, не удалять и не ослаблять тесты, сообщать о неверном тесте | test-writer | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices | text |
| Агенты меняют тесты и читят; строгий промпт и явный выход «передать человеку» снижают это | test-writer, статус `blocked` | https://arxiv.org/html/2510.20270v1 | summary |
| LLM-оракулы фиксируют фактическое поведение, а не требуемое, поэтому ожидания берутся из требования | test-writer | https://arxiv.org/abs/2410.21136 | summary |
| Свежий контекст; «every requirement is implemented…, report gaps that affect correctness and skip style»; ревьюер с `tools: Read, Grep, Glob` | plan-verifier, architecture-reviewer | https://code.claude.com/docs/en/best-practices | text |
| Ревьюер, которого просят искать проблемы, всегда что-то найдёт | статус `pass`/`complete` разрешён, проверка на чистом случае | https://code.claude.com/docs/en/best-practices | text |
| Сначала найти всё, фильтровать отдельным проходом | architecture-reviewer | https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-4-8 | text |
| Поведенческие утверждения требуют `file:line`; то, что уже проверяет CI, исключается | оба ревьюера | https://code.claude.com/docs/en/code-review-customize | text |
| Цитировать нарушенное правило; при неуверенности не флагать | architecture-reviewer | https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/plugins/code-review/commands/code-review.md | summary |
| Дать выход «Unknown»; предпочитать детерминированные проверки; тестировать положительные и отрицательные случаи | оба ревьюера, пробные запуски | https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents | summary |
| У dependency-cruiser severity по умолчанию warn; `--ignore-known`, exclude и type-only импорты дают ложный pass | architecture-reviewer | https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md , https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/options-reference.md | summary |
| LLM-судьи часто отвергают верный код; просьба объяснить и починить это усиливает | plan-verifier без советов, проверка на чистом случае | https://arxiv.org/abs/2603.00539 | summary |
| Матрица требований: у каждого обязательного требования уникальный id | plan-verifier | https://www.nasa.gov/reference/system-engineering-handbook-appendix/ | summary |
| Один документ — один тип (Diátaxis); не создавать пустые структуры | doc-writer | https://diataxis.fr/compass/ , https://diataxis.fr/how-to-use-diataxis/ | summary |
| Принятый ADR не переписывается, новый его заменяет, номера не переиспользуются | doc-writer, хук (Write поверх ADR) | https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions | summary |
| C4: только полезные уровни; у диаграммы заголовок, подписанные связи, легенда | doc-writer | https://c4model.com/diagrams , https://c4model.com/diagrams/notation | summary |
| Документация меняется вместе с кодом, мёртвая удаляется | doc-writer | https://google.github.io/styleguide/docguide/best_practices.html | summary |
| GitHub рендерит ```mermaid, версия проверяется блоком `info` | doc-writer | https://raw.githubusercontent.com/github/docs/main/content/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams.md | text |
| Mermaid C4 и architecture незрелые, лучше flowchart/sequence/state/ER | doc-writer | https://mermaid.js.org/syntax/c4.html | summary |
| Каждое утверждение подтверждать кодом, иначе убрать | doc-writer | https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations.md | summary |
| Frontmatter hooks are skipped until the folder is trusted, also with `-p` | hook wired in settings.json | https://code.claude.com/docs/en/sub-agents | text |

**Project decisions without an external standard:** model choice and preload lists; the red proof in a scratch
copy; the verdicts `Implemented`, `Partial`, `Missing`, `Not verifiable` and the rule that rows equal items;
the `implemented` / `planned` / `unverified` labels; refusing worktree isolation; the evidence pack.

## Sources behind `brainstorm` and `security-reviewer`

The course page (read from a saved copy) and the two project files were checked on 2026-12-03. Other rules these
agents use are in the tables above. `text` means the wording was found in the source.

| Rule | Applied in | Source | Checked |
|---|---|---|---|
| `brainstorm` compares options before implementation; `security-reviewer` looks for exploitable problems and rates severity; the pipeline order | both agents, Flow | [Course lab, Intent Layer](https://www.edu.goit.global/uk/learn/54741856/53167848/53167993/training?blockId=53197535) (needs a course login) | text |
| Trace the data flow, confirm that the attacker controls the input, report only high confidence, note medium for manual checks | security-reviewer's workflow | [security skill](../skills/security/SKILL.md) | text |
| The four-level severity scale and the conditions for `critical` | security-reviewer's findings | [severity.md](../skills/pr-self-review/references/severity.md) | text |

**Project decisions without an external source:** model and preload choice, the criteria and templates of
`brainstorm`, no web access for it, the project checklist of `security-reviewer`, when it runs and that its
result is advisory.

## Changing the set

- Parse the frontmatter after editing; an unquoted `: ` inside `description` breaks the YAML.
- A trial run should list the agent's tools: on native builds an agent with `Bash` does not get `Grep` and `Glob`.
- A new project skill goes into the `skills` lists here if the agents need it, and into
  [routing.json](../skills/pr-self-review/references/routing.json) for review.
- A new guarded agent goes into `IN_PLACE` (and `READ_ONLY` when it must not write) in the hook and into the
  agent-guard `case` pattern in `settings.json`; without the pattern the hook never runs for it.
- After changing `agent-guard.mjs`, run `node --test .claude/hooks/agent-guard.test.mjs` and check both refused
  and allowed calls.
- A new test or documentation location goes into `TEST_PATHS` or `DOC_PATHS` in the hook and into the agent file.
- Update this map when a responsibility, tool, model or artifact changes.
