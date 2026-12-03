# server — docs

Deep dives and architecture decisions for `server/`. The overview lives in
[../README.md](../README.md); keep this folder for anything too long or too
detailed for it.

## Conventions

- One topic per file, kebab-case: `<topic>.md`.
- Architecture decisions go in `adr/NNNN-<title>.md` with the sections
  **Context · Decision · Consequences**.
- Link every new file from the index below.

## Index

- [adr/0001-onion-architecture.md](adr/0001-onion-architecture.md): onion (ports & adapters) layering, enforced by dependency-cruiser
- [adr/0002-smart-diff-classifier-rule-order.md](adr/0002-smart-diff-classifier-rule-order.md): Smart Diff classifier as an ordered, deterministic rule list (snapshots before tests, `.claude/**` and `e2e/` before docs)
- [adr/0003-blast-radius-persistent-index-bfs.md](adr/0003-blast-radius-persistent-index-bfs.md): blast radius reads only the persistent repo-intel index, breadth-first to `BFS_DEPTH`, per-symbol cap across depths, Resync-only healing of an incomplete index
