# Glossary

Domain terms for DevDigest specs. Use these words for the `<system>` and the objects
in EARS criteria, so every spec names the same thing the same way. Values in
`code` come from `@devdigest/shared` contracts. A new term is added here (one row,
alphabetical within its group) in the same change as the spec that needs it.

## Actors and systems (the `<system>` in EARS)

| Term | Meaning |
|---|---|
| the API | The local Fastify server (`server/`) as seen through its HTTP routes. |
| the run executor | The server part that executes one agent run: loads the diff and context, calls the review engine, stores the result. |
| the review engine | `reviewer-core`: turns a diff and context into a prompt, calls the model, returns grounded findings. |
| the MCP server | `devdigest-mcp`: the local stdio server that exposes DevDigest to coding agents as tools. |
| the `<page>` / the `<card>` | A named UI surface of the web client, e.g. the PR page, the Blast radius card, the INTENT card. |
| the Project Context page | The repo-scoped studio page that lists the repo's Markdown files, previews one read-only and attaches it to agents or skills. |
| the Onboarding Tour page | The repo-scoped studio page (`/repos/:repoId/tour`) that shows, generates and copies the repo's onboarding tour; not the add-repo wizard at `/onboarding`. |
| the repo-intel indexer | The server part that builds the repo-intel index from the clone on index and Resync, including repo-level facts. |
| the tour generator | The server part that builds an onboarding tour from the repo-intel index with at most one model call. |
| the brief generator | The server part that assembles the brief inputs of a PR, makes exactly one `risk_brief` model call and grounds its output into a PR brief. |
| the conventions extractor | The server part that runs a convention scan: picks files by code, makes one `conventions` model call and grounds the evidence of each convention candidate. |
| the Conventions page | The repo-scoped studio page (`/repos/:repoId/conventions`) that runs convention scans, shows convention candidates and creates skills from accepted ones. |
| the PR Brief block | The block at the top of the PR page Overview tab that generates, shows and regenerates the PR brief. |
| the eval runner | The server part that executes one eval run in the background: calls the review engine for each case of the run's snapshot with the run config and stores case results. |
| the eval scorer | The server part that scores one case result by code only (same file, overlapping lines); never calls a model. |
| the Evals tab | The agent editor tab (`?tab=evals`) with the agent's eval cases, metric cards, run action, run history and Compare. |
| the eval case modal | The modal that previews, edits and saves an eval case from a finding, and edits a stored case. |
| the Compare view | The modal that compares two `done` eval runs of one agent: metric deltas, fixed and regressed cases, config and system prompt diff. |
| the Eval Dashboard | The workspace page (`/eval`, SKILLS LAB) with every agent's latest eval run and the recent eval runs of all agents. |
| reviewer | The human who reviews a PR in DevDigest. |
| workspace user | Any user of the workspace who configures agents, skills and settings. |
| coding agent | An MCP client (for example Claude Code) that calls the MCP server. |

## Domain objects

| Term | Meaning |
|---|---|
| repo | A GitHub repository connected to the workspace, optionally cloned and indexed. |
| PR | A pull request of a connected repo, synced from GitHub; `PrStatus`: `needs_review`, `reviewed`, `stale`, `open`, `closed`, `merged`. |
| agent | A configured reviewer: prompt, model, linked skills, enabled flag. |
| skill | A reusable, text-only block of review instructions linked to agents; `SkillType`: `rubric`, `convention`, `security`, `custom`. Trusted, never executed. |
| run | One agent reviewing one PR once; status `running`, `done`, `failed` or `cancelled`. |
| round | All runs created by one review request on a PR; shares one `round_id`. |
| review | The result of a run: `Verdict` (`approve`, `request_changes`, `comment`), score, summary and findings. |
| finding | One issue a review reports: `Severity` (`CRITICAL`, `WARNING`, `SUGGESTION`), file and line, title, rationale, suggestion. A reviewer may accept or dismiss it. |
| blocker | An unaccepted `CRITICAL` finding. |
| trace | The recorded inside of a run: prompt assembly, tool calls, stats (tokens, cost), intent call. |
| intent | The derived purpose of a PR (motivation, scope, risk areas) with `IntentConfidence` `high` / `medium` / `low`, sources and an inferred flag. |
| repo-intel index | The persistent per-repo index of symbols, references and facts (endpoints, crons) built from the clone. |
| blast radius | What a PR's changed symbols can affect: callers (direct and indirect), endpoints and crons, from the repo-intel index. |
| degraded | A result built from incomplete data, shown with its reason (for blast radius: `BlastDegradedReason`). |
| smart diff | The PR's files grouped by `SmartDiffRole` (`core`, `tests`, `wiring`, `docs`, `boilerplate`) with finding lines. |
| context document | A git-tracked `.md` file of a repo clone, identified by its repo-relative path. Untrusted data, never rules. |
| context attachment | A stored link from a context document (repo + path) to an agent or a skill; creates no agent or skill version. |
| project context | The context documents included in one run's prompt (direct attachments and those through linked, enabled skills, PR repo only), inside the untrusted block; a document that cannot be used is skipped with a reason. |
| conventions | Repo rules a coding agent should follow: index samples, convention files from the clone, enabled skills. |
| convention candidate | One rule proposed by a convention scan with a category, grounded evidence (repo-relative path, start and end line, real snippet), confidence, a status `pending` / `accepted` / `rejected` and the skill it went into, if any. |
| convention scan | One run of the conventions extractor over a repo: status `running` / `done` / `failed`, scanned SHA, sampled files, kept and dropped counts by reason, cost. |
| repo-level facts | Facts about a whole repo recorded in the repo-intel index: package manager, root scripts, Docker Compose services, `.env.example` key names, Makefile targets, languages, README excerpt. |
| onboarding tour | A per-repo guide for a developer new to the codebase with five fixed sections (`architecture_overview`, `critical_paths`, `how_to_run`, `guided_reading`, `first_tasks`) and a status `full`, `partial` or `skeleton`; the latest one is stored per repo. |
| skeleton tour | An onboarding tour built only from deterministic facts, with no model text and no first tasks, shown with its reason when the index, the API key or the model call fails. |
| reading path | The guided reading section: the top 10 ranked, non-test, non-config files of a repo in rank order, each with a reason. |
| critical path | A file of the tour's critical paths section: up to 6 ranked files that declare endpoints or crons or are entry points. |
| PR brief | The latest stored brief of a PR: a summary (what and why), risk areas and review focus items, with the status of each brief input and the head SHA it was built for. |
| brief input | One fact source of a PR brief (`title`, `description`, `files`, `intent`, `blast`, `linked_issue`, `specs`) with its status `used`, `used_stale`, `truncated` or `missing` and a reason. |
| risk area | One risk of a PR brief: `kind` (`IntentRiskKind`), title, explanation, `severity` `high` / `medium` / `low` and at least one grounded file. |
| eval case | A frozen test for one agent: input diff, PR title and body captured at save time, 1–20 expectations, name, notes and the source finding, if any. |
| expectation | One labelled location of an eval case: `must_find` (the agent must report a finding there) or `must_not_flag` (a finding there is a false positive), with file and line range. |
| dataset version | A per-agent integer that grows by 1 on every create, update or delete of one of its eval cases. |
| eval run | One run of an agent on a frozen snapshot of its eval cases and its config; status `queued`, `running`, `done` or `failed`; holds metrics, cost and the snapshot hash. |
| case result | The outcome of one eval case in an eval run: `scored` or `errored`, passed, found, false positives, unlabelled findings, invalid citations, cost. |
| invalid citation | A finding the review engine dropped because its lines do not intersect the diff. |
| unlabelled finding | A grounded finding in an eval run that matches no expectation; it changes neither recall nor precision. |
| review focus | The ordered "read these first" list of a PR brief: items of `file:line` and a reason, each on a new-side diff line of a PR file. |

## Spec vocabulary

| Term | Meaning |
|---|---|
| untrusted input | Text the product did not write and must treat as data: PR text, diff, repo files, model output, third-party API text, uploads. |
| model call | A request to an LLM provider; specs state when a feature makes none. |
| hermetic test | A test with no real LLM, GitHub or network call. |
