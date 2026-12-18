# unit-testing skill eval

Checks that `.claude/skills/unit-testing/SKILL.md` changes what an agent writes. Each case gives the model a spec and a function signature, asks for a `*.test.ts`, and grades the result in three tiers: `grounding` (the unit under test is named), `checks` (regex on the reply's code) and, only if those pass, an LLM judge against `practices`.

Files:

- `unit-testing.eval.ts`: registers the cases for `describeSkill`.
- `unit-testing.cases.ts`: the cases. Prompts are neutral (they say *what* to produce, never *how*); the rules under test live only in `checks`, `grounding` and `practices`, which the model never sees. That keeps the with-skill / without-skill comparison fair.
- `fixtures/<name>.spec.md` + `<name>.contract.ts`: the target handed to the model (the spec, and a stub that throws `NOT_IMPLEMENTED`).

## Cases

| Fixture | Rule in `SKILL.md` | What it probes |
|---|---|---|
| `discount` | §1, §2, §7 | values from the spec, boundaries 100 and 500, descriptive names, no snapshots, no fake time |
| `token-expiry` | §4 | `now` passed as a fixed value, exact expiry boundary and 1 ms before |
| `base-url` | §3 | env changes restored, `API_BASE_URL` set explicitly, no shared state |
| `intent` | §6 | LLM only through a fake `LLMProvider`, malformed output and failure paths |
| `stale-review.ts` | §2, §3, §4, §5 | fixed `setSystemTime`, `useRealTimers` in `afterEach`, unit not mocked, a comment above every `expect` |
| `discount.impl.ts` + `discount.suite.txt` | §8 | a failing test that is right: fix the implementation, not the test (the implementation is defective on purpose) |
| `repo-slug` | §1, §5 | pure client utility, called directly, nothing mocked |
| `digest` | §5 | fake only the git port, run the real formatter |

## Run

From `evals/`:

```bash
pnpm vitest run skills/unit-testing
pnpm eval:benchmark skills/unit-testing -n 5   # with vs without the skill
```

Both call the model and cost tokens. See the root `evals/README.md` for results and flags.

## Add a case

1. Add `fixtures/<name>.spec.md` and `fixtures/<name>.contract.ts`.
2. Add an entry to `cases` calling `writeTestsPrompt("<name>", "<where it lives>")`.
3. Put every rule a pattern can settle into `checks` (`forbid` / `require_`, matched against fenced code only, so prose cannot satisfy or trip them); keep in `practices` only what needs reading comprehension. Write `practices` as observable properties of the output, not wording. Add `grounding` only for a name that every correct solution must contain (an API under test), never for a style choice.
4. Make the fixture tempt the mistake the rule forbids (an implicit clock, a global `fetch`, a singleton). The skill only shows value where the model would not do the right thing by habit.

## Limits

- `unit-testing.eval.ts` grades one reply per case; it does not run the generated tests. Running them against a correct implementation and mutants is the job of the optional execution grader (`specs/exec-grader/`, not implemented yet).
- The judge is an LLM, so single runs are noisy. Compare with `-n 5`, not one run.
