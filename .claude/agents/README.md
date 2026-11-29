# Agents

A map of the project subagents. The behaviour of each one lives in its own file; if this page and a file
disagree, the file wins.

## The set

| Agent | Responsibility | Not its job | Model |
|---|---|---|---|
| [researcher](researcher.md) | Answers one question from the repository, external sources or both, with evidence | Changing files, running commands, implementing | `sonnet` |
| [planner](planner.md) | Turns a feature or multi-file change into a Development Plan | Changing files, running commands, reviews | `opus` |
| [implementer](implementer.md) | Executes an approved plan and verifies its own changes | Architecture and security review, commit, push | `sonnet` |

Architecture review and security review are meant for separate agents. They are not in this folder yet.

## Flow

```text
question ──> researcher ──> research report

task ──> planner ──> Development Plan (reply)
                        │  main session saves docs/plans/<date>-<slug>.md, user approves
                        v
                   implementer ──> code changes + Implementation Report ──> reviewers
```

- `researcher` is independent: neither of the other two calls it.
- Subagents cannot ask the user. The main session relays questions and sends the answers to the same agent.
- `implementer` shares the working tree and branch with the main session. Run one at a time, without
  worktree isolation, and do not switch branches while it works.
- Use the planner and implementer pair for medium and large tasks, not for one-line fixes.

## Input and output

| Agent | Input | Output | Statuses |
|---|---|---|---|
| researcher | A concrete question | Repository or external research report, or a round of questions | none |
| planner | A task with its goal and limits | `Development Plan`: acceptance criteria, scope, constraints, steps with files, skills, insights and checks, test plan, notes for reviewers | `ready`, `needs-input` |
| implementer | A plan file path or the plan text | Changes in the working tree, new `insights.md` entries when there is a lesson, `Implementation Report` with branch, evidence per criterion, checks and reviewer handoff | `done`, `partial`, `blocked` |

The templates are at the end of each agent file.

## Permissions

| | researcher | planner | implementer |
|---|---|---|---|
| Read and search files | yes | yes | yes (searches through Bash, see below) |
| Edit and write files | no | no | yes |
| Bash | no | no | yes, guarded |
| Skill tool | no | no | yes |
| Web search and fetch | yes | no | no |
| Start subagents | no | no | no |
| `tools` | `Read, Grep, Glob, WebSearch, WebFetch` | `Read, Grep, Glob` | `Read, Grep, Glob, Edit, Write, Bash, Skill` |

`researcher` also lists `Write, Edit, NotebookEdit` in `disallowedTools`. No agent sets `permissionMode`,
`memory` or `isolation`.

### Skills

| Skills | planner | implementer |
|---|---|---|
| `onion-architecture`, `frontend-architecture`, `fastify-best-practices`, `drizzle-orm-patterns`, `zod`, `react-best-practices`, `next-best-practices` | preloaded | preloaded |
| `postgresql-table-design`, `react-testing-library`, `typescript-expert` | read as a file when needed | loaded through Skill when needed |
| `engineering-insights` | not used, reads `insights.md` directly | called at start and end |
| `security`, `pr-self-review`, review skills | not planned | forbidden by prompt |

Keep both preload lists identical, so the plan and the code follow the same rules.

### What actually enforces a limit

| Limit | Enforced by | Strength |
|---|---|---|
| Which tools an agent has | `tools` in its frontmatter | hard |
| No `isolation` for `planner` and `implementer` | [agent-guard.mjs](../hooks/agent-guard.mjs) | hook |
| `implementer` only reads git state; no `gh`, dev-DB migrate or seed, `docker compose down` | [agent-guard.mjs](../hooks/agent-guard.mjs) | hook on command text |
| Secrets files, force push, `down -v` and other `deny` rules | [settings.json](../settings.json), all sessions | permission rule on tool call patterns |
| No review work, no edits to applied migrations, `.claude/` config or `server/clones/**` | agent prompt | instruction only |

This is not a sandbox. The hook cannot see what a script runs, and Bash can reach files in ways the
permission patterns do not match. Commands without an `allow` rule in `settings.json` ask for approval.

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

## Changing the set

- Parse the frontmatter after editing; an unquoted `: ` inside `description` breaks the YAML.
- A trial run should list the agent's tools: on native builds an agent with `Bash` does not get `Grep` and `Glob`.
- A new project skill goes into the `skills` lists here if the agents need it, and into
  [routing.json](../skills/pr-self-review/references/routing.json) for review.
- After changing `agent-guard.mjs`, check both refused and allowed commands.
- Update this map when a responsibility, tool, model or artifact changes.
