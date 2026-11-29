# server insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Context] `server/package.json` is not skip-worktree, despite the CI comment.** `.github/workflows/server-unit.yml` says the committed package.json "may not carry" local scripts because it is skip-worktree, but `git ls-files -v server/package.json` shows `H` (tracked normally) → new scripts such as `lint:arch` can be committed; CI still inlines commands, so add the raw command to the workflow too. (2026-11-29, server/package.json)
