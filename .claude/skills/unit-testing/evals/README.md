# unit-testing skill evals

Test cases that check whether the `unit-testing` skill changes how an agent writes `*.test.ts`
files. Each case is run twice — with the skill and without it — and the two results are compared.

The layout is the one skill-creator and `claude plugin eval` read, so the same cases run both ways.

## Layout

```
evals/
├── README.md
├── harness.py                     # prepare / grade / timing — shared by every case
└── <case-name>/                   # one folder per case, lowercase-with-hyphens
    ├── prompt.md                  # settings block + the task, exactly as a user types it
    ├── case.yaml                  # name + what a good result looks like
    ├── place-files.sh             # copies files/ into the run dir (used by `claude plugin eval`)
    ├── files/                     # the source under test — no hint comments
    └── graders/NN-<check-id>.md   # one assertion per file
```

Run results live outside the skill, in `.claude/skills/unit-testing-workspace/` (git-ignored):

```
unit-testing-workspace/iteration-N/<case-name>/
├── eval_metadata.json
├── with_skill/{outputs/, grading.json, timing.json}
└── without_skill/{outputs/, grading.json, timing.json}
```

## Cases

| Case | Source | What it probes |
|------|--------|----------------|
| `session-expiry-clock` | `session.ts` | fixed clock, deterministic ids, expiry boundary |
| `repo-stars-fetch-retry` | `repo-stars.ts` | mock only `fetch`, fake timers for backoff, no retry on 404 |
| `review-summary-fake-llm` | `review-summary.ts`, `llm.ts` | fake `LLMProvider`, structure assertions, no snapshots |
| `stale-review-clock` | `stale-review.ts` | fixed clock, real timers restored in `afterEach`, unit not mocked, contract comments |

Every case carries `tests-pass` and `contract-comments`; the first three also carry `cleanup` and
`no-dynamic-snapshots` (`stale-review-clock` checks cleanup with the stricter `real-timers-after-each`).

## Graders

Graders use the `claude plugin eval` format, and `harness.py grade` reads the same files, so a case
scores the same both ways.

- **`type: regex`** — anything code can check. Frontmatter: a `# description` comment line,
  `target: {source: file, path: <name>.test.ts}`, `match: contains | not_contains | count:N`,
  optional `flags` (JS flags; `m`, `s`, `i` matter). The body is the pattern.
- **`type: llm`** — anything that needs judgement. The body is the claim the judge checks.
  The judge is **Haiku** everywhere: `harness.py grade` calls `claude -p --model haiku` (majority of 3 PASS/FAIL
  votes — a single Haiku vote flipped on identical input), and CI runs `claude plugin eval` with `--judge-model haiku`. Locally the judge
  sees the run's test files plus a fresh vitest run, because subagent traces are not saved.
  Write criteria for a weak judge: say explicitly what passes and what fails — Haiku reads loose
  wording literally (it failed `toContain(diff)` as "exact prompt text" until the criterion allowed it).

Patterns must work as both JS and Python regexes: stick to `[\s\S]`, `\w`, `(?:...)`, `(?=...)`, `(?!...)`.

| Check | Type | Cases |
|-------|------|-------|
| `tests-pass` | llm | all |
| `contract-comments` | regex `not_contains` | all |
| `cleanup` | regex | session, repo-stars, review-summary |
| `no-dynamic-snapshots` | regex `not_contains` | session, repo-stars, review-summary |
| `fixed-clock` | regex | session, stale-review |
| `no-raw-clock` | regex `not_contains` | session, review-summary |
| `ids-pinned-or-loose` | regex | session |
| `no-real-uuid-uniqueness` | regex `not_contains` | session |
| `expiry-boundary` | llm | session |
| `fake-timers-for-backoff` | regex | repo-stars |
| `io-only-mocks` | regex `not_contains` | repo-stars |
| `no-retry-on-404` | regex | repo-stars |
| `fake-llm-provider` | regex | review-summary |
| `no-module-mock` | regex `not_contains` | review-summary |
| `structure-assertions` | llm | review-summary |
| `fixed-or-loose-time` | regex | review-summary |
| `real-timers-after-each` | regex | stale-review |
| `unit-not-mocked` | regex `not_contains` | stale-review |

## Add a case

1. Copy an existing case folder and rename it (folder name = `name` in `case.yaml`).
2. Put the source under test in `files/`. Keep it small and free of comments that hint at the rules.
3. Write the task in `prompt.md`; end it with `Input files: <names>`.
4. Copy the four common graders (fix the file name in `target`), then add case-specific ones:
   `regex` when code can decide, `llm` when it needs judgement. `harness.py` needs no change.

## Run an iteration

From the repo root, with `S=.claude/skills/unit-testing` and `W=$S-workspace/iteration-N`:

```bash
python3 $S/evals/harness.py prepare $W     # outputs/ with fixtures + vitest symlink, eval_metadata.json
```

Then, in Claude Code, spawn two subagents per case in one turn (Sonnet is enough):

- **with_skill** — "read `$S/SKILL.md` and follow it", work in `$W/<case>/with_skill/outputs`;
- **without_skill** — same task, work in `$W/<case>/without_skill/outputs`, told not to use the
  Skill tool or read `.claude/`.

Run the tests with `./node_modules/.bin/vitest run` from the outputs folder. As each run finishes, save
its tokens and time from the task notification:

```bash
python3 $S/evals/harness.py timing $W/<case>/with_skill <total_tokens> <duration_ms>
```

Grade (regex + Haiku judge, all runs in parallel, ~1 min), then aggregate and open the viewer (skill-creator scripts):

```bash
python3 $S/evals/harness.py grade $W
cd <skill-creator> && python -m scripts.aggregate_benchmark $W --skill-name unit-testing
python <skill-creator>/eval-viewer/generate_review.py $W --skill-name unit-testing --benchmark $W/benchmark.json
```

For iteration 2+ add `--previous-workspace <workspace>/iteration-<N-1>` to the viewer.

Alternative without subagents, and the CI command (Claude Code ≥ 2.1.269, billed model runs):
`cd $S && claude plugin eval . --judge-model haiku --allow-tools Write,Edit,Bash --scaffold`.
