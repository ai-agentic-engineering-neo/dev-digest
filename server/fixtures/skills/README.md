# Skill import fixtures

Sample skills for the M3 import flow (`/skills` → Add Skill → Import from file),
see [docs/specs/M3-review-agent-skills.md](../../../docs/specs/M3-review-agent-skills.md).

- `flaky-test-patterns/` — a skill in the Claude skill format: `SKILL.md` with
  frontmatter, `references/examples.md` and `scripts/check-flaky.sh`.
- `flaky-test-patterns.skill` — the same folder as an uploadable zip archive.

What the import preview should show:

- name `flaky-test-patterns`, type `custom`, the description from the frontmatter;
- a warning that `allowed-tools` was ignored (it does not apply to review agents);
- `references/examples.md` as a reference (preview only, not merged into the body);
- `scripts/check-flaky.sh` as **skipped** (`executable`): never decompressed, never run.

The saved skill starts disabled. Enable it and attach it to Test Quality Reviewer
as its fourth skill.

## Rebuild the archive

After editing the folder, rebuild the `.skill` file (a zip with the folder as its
single top-level directory, deflate, no `__MACOSX` or `.DS_Store`):

```sh
cd server/fixtures/skills
rm -f flaky-test-patterns.skill
zip -r -X flaky-test-patterns.skill flaky-test-patterns -x '*.DS_Store'
unzip -l flaky-test-patterns.skill   # check the entries
```
