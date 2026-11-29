# Skill examples

Files for trying the skill import (Skills → Add Skill → Import file…).

| Path | What |
|---|---|
| `flaky-test-patterns/SKILL.md` | A skill with `name` / `description` / `type` frontmatter and a markdown body. Not seeded: import it and link it to **Test Quality Reviewer** |
| `flaky-test-patterns/scripts/detect.sh` | Included on purpose. Import takes markdown only, so this file must appear under **Ignored files** and is never extracted or executed |
| `flaky-test-patterns.zip` | The folder above, packed. Both the `.zip` and the `SKILL.md` file can be imported |

The import rules are in `server/specs/m2-skills.md`.

After editing the folder, rebuild the archive (run from `docs/skill-examples/`):

```sh
rm -f flaky-test-patterns.zip
zip -r -X -D flaky-test-patterns.zip flaky-test-patterns
```
