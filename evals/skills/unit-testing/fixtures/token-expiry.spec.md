# Spec: session token expiry

- AC-1: `isExpired(token, now)` is true when `now` is at or after `token.expiresAt`.
- AC-2: `isExpired(token, now)` is false when `now` is before `token.expiresAt`.
- `now` is passed in by the caller; the function never reads the system clock.
