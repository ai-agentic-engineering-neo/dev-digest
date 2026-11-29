# e2e insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Mistake] `npm run e2e:hermetic` breaks a running dev web on :3000.** `scripts/e2e.sh` starts a second `next dev` in the same `client/` folder, so both servers share `client/.next` and the :3000 app starts calling the hermetic API on :3101 ("Could not load agents/skills", while `curl :3001` works) → after a hermetic run, `touch client/src/lib/api.ts` (or restart `pnpm dev`) so :3000 recompiles with its own `NEXT_PUBLIC_API_BASE`; check the page's real fetch URL before debugging CORS. (2026-11-29, scripts/e2e.sh)
  - 2026-11-29 contradicted: `touch` only fixed pages already reopened; pages the hermetic server compiled last (agents, skills, settings, repos/…/pulls) kept `localhost:3101` even after a second touch and a reload. Stop `dev.sh`, `rm -rf client/.next`, restart; check with `grep -rl localhost:3101 client/.next`.
  - 2026-11-29 stale: fixed at the source. `scripts/e2e.sh` sets `NEXT_DIST_DIR=.next-e2e` (read by `client/next.config.mjs`), so the hermetic web no longer writes into `client/.next`; verified over three runs with zero `:3101` files in `client/.next`.
- **[Pattern] Click a list row only after `wait --text` for it.** Flows 04 and 05 do `wait --url /pulls` then `find text <PR title> click`, which fails intermittently while the list is still loading (one run 6/8, rerun 8/8); flow 02 waits for the text first and never failed → put `wait --text "<row text>"` before every `find text … click` on fetched data. (2026-11-29, specs/04-pr-findings.flow.json)
  - 2026-11-29 confirmed: once the hermetic web got its own `.next-e2e` (no pages pre-compiled by the dev server), 04 and 05 failed 2 of 2 runs; adding `wait --text` to both made them pass 2 of 2.
- **[Context] `agent-browser install` can time out on the 191 MB Chrome download and leave no browser.** Retries failed the same way → point it at the installed Chrome instead: `AGENT_BROWSER_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run e2e:hermetic`. (2026-11-29, scripts/e2e.sh)
