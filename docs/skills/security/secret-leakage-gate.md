---
name: secret-leakage-gate
description: Flag the diff when it adds a credential, token or private key to code, config, tests or logs, or exposes a server secret to the browser.
type: security
---

## What to check
- Literal secrets: `sk_live_`, `sk-`, `ghp_`, `xox[bp]-`, `AKIA…`, `-----BEGIN … PRIVATE KEY-----`, JWTs, DB URLs with a password.
- Server secrets reaching the client: `NEXT_PUBLIC_*` / `VITE_*` holding a secret, a secret passed into a client component or a JSON response.
- Secrets written to logs, errors, traces or analytics (`console.log(config)`, `logger.info({ headers })`).
- `.env*`, `secrets.json` or key files added to the repo.

## How to decide
- A placeholder (`<your-key>`, `xxx`, `changeme`) or an obvious test fixture is not a leak — unless the value is a real-looking provider key.
- Prefer one finding per secret, citing the exact `file:line`. Never repeat the secret value in the finding; describe it ("Stripe live key").

## Example
```ts
// Bad: shipped to every browser
export const stripe = new Stripe(process.env.NEXT_PUBLIC_STRIPE_SECRET!);
```
Good: read `STRIPE_SECRET` only in server code; the client gets a publishable key.

## Severity
- **CRITICAL**: a real-looking live credential or private key committed, or a server secret exposed to the client.
- **WARNING**: secrets logged or returned in an error payload; a test/sandbox key committed.
- **SUGGESTION**: a secret read in a way that makes future leaks likely (e.g. whole `process.env` passed around).

## Do not flag
- Env var *names*, secret-manager lookups, or `SecretsProvider` calls.
- Lock files, hashes, UUIDs and public keys.
