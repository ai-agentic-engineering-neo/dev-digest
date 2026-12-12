# Eval Pipeline (L06)

Pointer for the L06 homework. The Eval Pipeline spec follows the repo convention
(`specs/<module>/M<N>-<feature>.md`, see [README.md](README.md)) and is split by module:

- **SPEC-21 · server** — [server/M6-eval-pipeline.md](server/M6-eval-pipeline.md): eval cases from
  findings, dataset version, `POST /agents/:id/eval-runs` with a frozen snapshot, mechanical scoring
  (same file + overlapping line range) and its limitations, metrics, compare, dashboard API,
  `pnpm verify:l06`.
- **SPEC-22 · client** — [client/M6-eval-pipeline.md](client/M6-eval-pipeline.md): "Turn into eval
  case" on FindingCard with preview, Evals tab in AgentEditor (cases, run, history, compare),
  Eval Dashboard in the sidebar.
