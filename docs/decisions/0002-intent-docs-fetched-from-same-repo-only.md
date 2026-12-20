# 0002. Documents linked from a PR are read only from the same repository

- Status: Accepted
- Date: 2026-11-29
- Evidence: [plan](../plans/m3-intent-layer.md) (decision 6, constraint
  "SSRF", risk "Private repos / token scopes"),
  [server spec](../../server/specs/M3-intent-layer.md)

## Context

A PR description can link plans, specs and other documents that explain the
change. The author controls that text, and the server holds a GitHub token. A
fetcher that follows URLs from a PR body would let an author make the server
request internal addresses (SSRF) or send the token to another host, and it
would feed arbitrary pages to the model.

## Decision

The intent step never passes a URL from a PR to an HTTP client.

- `parseDocLinks` (`server/src/modules/intent/domain.ts`) accepts a relative
  path, or a `https://github.com/<owner>/<repo>/blob/<ref>/<path>` link whose
  owner and repo match the PR's repository. It validates the path
  (`validateDocPath`): no `..`, leading `/`, `\`, percent-encoding or NUL, and
  only `.md`, `.mdx` and `.txt`.
- The file is read through the GitHub contents API
  (`OctokitGitHubClient.getFileContent`) at the PR head SHA or the linked ref.
  Host, owner and repo come from the database; path and ref are Octokit
  parameters. Files over `MAX_DOC_BYTES` are refused before decoding.
- With no GitHub token, the file is read from the local clone with
  `readContainedFile` (default branch, not the PR head).
- Every other link (Notion, Google Docs, other repositories) is recorded as an
  `external_link` source with `fetched: false` and is never sent to the model.
  Issue references to any other repository, including another repository of
  the same owner (which may be private), are recorded the same way: the
  author controls the PR body, so only the PR's own repository is read.

## Consequences

- No outbound request depends on author-supplied hosts.
- A private repository works with the configured token; a 403 or 404 shows as
  an unfetched source.
- Documentation hosted outside the repository does not inform the intent. This
  was accepted in plan decision 6.
- The clone fallback can read a different version than the PR head; the source
  records `ref: clone` and a note.
- Fetched text is still untrusted: it is fenced with `wrapUntrusted` in the
  classification prompt.

## Alternatives considered

- **Fetch any URL with an allow-list of hosts.** Rejected: an allow-list needs
  per-host parsing and redirect handling, and the SSRF guidance prefers not
  accepting user-supplied URLs at all
  ([OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)).
- **Pass external links to the model as text only.** Rejected: it adds
  untrusted, unverifiable content
  ([OWASP LLM01](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)).
- **Clone read only.** Rejected: the clone holds the default branch, so a plan
  added in the PR itself would not be found.
