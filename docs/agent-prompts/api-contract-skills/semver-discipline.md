---
name: semver-discipline
description: Flag a release declaration (version bump, changeset, changelog entry, API version) when the diff contains an incompatible public contract change but declares patch or minor or declares nothing, so consumers would receive the break as a safe upgrade.
type: rubric
---

#### Rule
The version tells consumers whether upgrading is safe. Under semantic versioning,
after `1.0.0`:

| Change to the public contract | Release |
|---|---|
| Incompatible: removal, rename, new required input, narrower input, changed return shape, changed default behaviour, dropped runtime or platform support | **major** |
| Compatible addition, or marking something deprecated | minor |
| Bug fix that keeps the documented contract | patch |

The public contract includes HTTP routes and their request and response shapes,
and a library's exported API and entry points. For an HTTP API, "major" means a
new API version (for example a `/v2` path) while the old one keeps working.

Below `1.0.0` an incompatible change needs at least a minor bump and a note that
says it is breaking.

#### Procedure
1. Decide from the code, not from the title or description, whether the diff
   contains an incompatible change.
2. Look for the release declaration in the diff: `version` in a manifest, a
   changeset file, a changelog entry, a version segment in route paths.
3. Compare the declared level with the required one.

#### Flag
- An incompatible change declared as patch or minor, or described as a fix,
  refactor or feature with no breaking-change note.
- An incompatible change in a diff that adds no release declaration.
- A supported runtime range or peer dependency range narrowed without a major.
- An HTTP contract changed in place under the same API version.

#### Bad
```md
---
'my-lib': patch
---
refactor: `connect()` now takes an options object instead of `(host, port)`
```

#### Good
```md
---
'my-lib': major
---
BREAKING: `connect(host, port)` is now `connect({ host, port })`.
Migration: pass both values as properties of one object.
```

#### Do not flag
- Additive or internal changes, whatever level they declare above the minimum.
- A missing manifest version bump when the repository's release tooling sets it.
- A change that keeps the old usage working next to the new one.

#### Severity
- `CRITICAL`: an incompatible change declared as a safe upgrade (patch or minor at
  `1.0.0` or later), which version ranges install automatically.
- `WARNING`: no release declaration visible in the diff (it may live elsewhere),
  or a missing breaking-change note below `1.0.0`.

#### In the finding
Cite the declaration line (or the incompatible line if there is none), name the
change, and state the required level and the migration note to add. This rule
reports the release level only; the break itself is a separate finding.
