# test-skill eval runbook

`test-skill` is an eval-only skill: its body lives here (`SKILL.md`), never under `.claude/skills/`.
The nine case files in `cases/` are the same files the app imports (Skill > Evals > Import cases).

## Files

- `SKILL.md`: rubric R1-R5, "How to report", severity. Each rule is one `##` section.
- `cases/*.case.json`: shared cases (owned by the contract track, do not edit casually).
- `test-skill.cases.ts` / `test-skill.eval.ts`: one test per case. The prompt comes from the diff,
  each expectation becomes one deterministic check, an output-parse gate runs first, and the judge
  runs only for cases that list `practices`.

## Step 20: sync the product skill (manual)

1. Skills page > `test-skill` > Config tab. Paste the `description` and the body (everything below
   the frontmatter) of `SKILL.md`; save (the version bumps).
2. Compare `GET /skills/7831b4a4-f96c-424d-b420-f69679b5f3c7`: `name`, `description` and `body`
   equal the file (frontmatter stripped).

## Step 21: regression demo (local, Haiku)

Rule: the working tree must be clean for every labelled series. A record with `dirty: true` is
rejected; rerun that series.

```sh
cd evals
git status --short                      # must print nothing
pnpm eval:repeat skills/test-skill -n 5 --label green

# temporary commit: delete ONLY the "## R3 Rethrow drops the cause" section from SKILL.md
git commit -am "tmp: remove R3 from test-skill"
pnpm eval:repeat skills/test-skill -n 5 --label broken

git revert --no-edit HEAD               # restores SKILL.md byte-for-byte
pnpm eval:repeat skills/test-skill -n 5 --label restored

pnpm eval:delta green broken
pnpm eval:delta broken restored
```

Thresholds: `green` and `restored` pass every case in at least 4 of 5 trials; the R3 check
(`must_find src/modules/accounts/account-loader.ts:12-12`) drops at least 40 points from `green`
to `broken`; `git diff <green-sha> <restored-sha> -- evals/skills/test-skill/SKILL.md` is empty.
If the drop is under 40 points, record "no regression shown" and retry with R2 removed.

## PR section template

```
### Skill eval: test-skill
Model: <model>   Trials: 5
| label | sha | pass rate per case | R3 check |
|---|---|---|---|
| green | <sha> | ... | ... |
| broken | <sha> | ... | ... |
| restored | <sha> | ... | ... |

eval:delta green broken:    <paste>
eval:delta broken restored: <paste>
Result: <regression shown | no regression shown>
```
