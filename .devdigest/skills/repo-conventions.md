# repo-conventions

House conventions detected in this repo. Flag changes that violate any rule below and cite the offending `file:line`.

## api layer
apiFetch returns undefined for HTTP 204 to signal no content.
Detected in `client/src/lib/api.ts:61-61`.

## styling
Co-locate style objects using 'satisfies CSSProperties' in TS, enabling type safety.
Detected in `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/styles.ts:6-12`.

## structure
Use camelCase field names in TypeScript models (e.g., createdAt).
Detected in `server/src/db/schema/core.ts:10-10`.

