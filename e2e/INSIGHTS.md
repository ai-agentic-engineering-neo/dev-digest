# e2e insights

Lessons that cost time. One entry per lesson, newest first: what happened → what to do.
Promote repeat offenders to "Gotchas" in [CLAUDE.md](CLAUDE.md).

- **[Context] `agent-browser install` can time out on the 191 MB Chrome download and leave no browser.** Retries failed the same way → point it at the installed Chrome instead: `AGENT_BROWSER_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run e2e:hermetic`. (2026-11-29, scripts/e2e.sh)
