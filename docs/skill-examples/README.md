# Skill examples

Fixtures for the skill **import** path (M2, see `server/specs/M2-skills.md`).

`flaky-test-patterns/` is a skill in the common `SKILL.md` folder layout:

```
flaky-test-patterns/
  SKILL.md                    # frontmatter (name, description, metadata.type) + body → imported
  references/replacements.md  # appended to the body → imported
  scripts/detect-flaky.sh     # executable → listed as skipped, never read or run
```

Import it in the studio: **Skills → Add skill → Import file or archive**, pick
`flaky-test-patterns.zip` (build it with the command below), review the preview,
then save. Imported skills start **disabled**: enable it, then link it to the
Test Quality Reviewer in the agent's **Skills** tab.

```sh
cd docs/skill-examples && zip -r flaky-test-patterns.zip flaky-test-patterns
```

You can also import `flaky-test-patterns/SKILL.md` on its own (no references).

Trust: an imported skill is someone else's instructions inside your agent's
prompt. Read the preview before saving and before enabling it.
