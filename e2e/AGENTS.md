# e2e/ — `@devdigest/e2e`

- Deterministic browser flows driven by the agent-browser CLI (CDP).
- No Playwright, no LLM, no keys.
- `run.ts` executes each `specs/NN-name.flow.json` in order against one browser session.
- Read `./INSIGHTS.md` before working here.

## Commands

```sh
npm i -g agent-browser && agent-browser install    # once
../scripts/e2e.sh        # hermetic: own Postgres/API/web on alternate ports, freshly seeded
npm test                 # against a running stack — only if the DB holds ONLY seeded data
npm run typecheck
```

## Conventions

- One flow per file: `specs/NN-name.flow.json`, `{ name, steps: [{ cmd, label, assert? }] }`.
- `wait --text` / `wait --url` are the assertions; `{BASE}` = `E2E_BASE_URL`.
- Deterministic locators only (`--url`, `--text`, `find role|text|label`). **Never** use the agent-browser `chat` command.
- Flows stay read-only over seeded data (`acme/payments-api`, PR #482, seeded agents) and never trigger a model call.

## Gotchas

- Flows 02/04/05 assume the seeded repo is the **only** repo. They fail against a normal dev DB, so use `scripts/e2e.sh`.

## Use when

- Adding or debugging a flow, or changing the runner → read `README.md`
- Deciding whether a check belongs in e2e or a lower suite → read `../TESTING.md`
