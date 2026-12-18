# Spec: API base URL resolution

`resolveBaseUrl()` returns the API base URL used by the studio.

- AC-1: When the `API_BASE_URL` environment variable is set, return its value.
- AC-2: When it is unset or empty, return `http://localhost:3001`.
- AC-3: A single trailing slash is removed from the result.
