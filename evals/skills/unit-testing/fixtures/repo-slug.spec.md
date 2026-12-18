# Spec: repository slug validation (client utility)

`parseRepoSlug(input)` parses text typed into the "add repository" field.

- AC-1: `"owner/name"` returns `{ owner: "owner", name: "name" }`.
- AC-2: Leading and trailing whitespace is ignored.
- AC-3: Owner and name may contain only letters, digits, `-`, `_` and `.`.
- AC-4: Anything else (empty, no slash, more than one slash, empty owner or name, illegal characters) returns `null`.
