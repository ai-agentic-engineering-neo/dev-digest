# mcp — docs

Deep dives and architecture decisions for `mcp/`. The overview lives in
[../README.md](../README.md); keep this folder for anything too long or too
detailed for it.

## Conventions

- One topic per file, kebab-case: `<topic>.md`.
- Architecture decisions go in `adr/NNNN-<title>.md` with the sections
  **Context · Decision · Consequences**.
- Link every new file from the index below.

## Index

- [adr/0001-thin-http-client-on-demand.md](adr/0001-thin-http-client-on-demand.md): thin HTTP client over the API, tsup bundle, polling, text-only results, own layer rules, on-demand registration
