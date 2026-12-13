## Summary

Describe each change in its own bullet: start with a bold title, then explain what changed and why.

## Checklist

Tick each item once it's done. Items that don't apply to your change can stay unticked.

- [ ] Typecheck + tests pass in changed packages (`reviewer-core` change → also `server`)
- [ ] New behaviour has tests
- [ ] No secrets, `.env` or `server/clones/` committed
- [ ] UI text → in `messages/en/*.json`, not hardcoded
- [ ] Docs / `INSIGHTS.md` updated if needed
- [ ] Schema change → new migration via `pnpm db:generate`, old ones untouched
- [ ] `@devdigest/shared` change → made in both copies

## References

Optional: add screenshots, screencasts or links that help reviewers understand the change.
