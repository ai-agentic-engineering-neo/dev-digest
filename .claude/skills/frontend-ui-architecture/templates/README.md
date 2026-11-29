# Templates

Copy-paste starting points that already satisfy the rules. Copy the files, rename them, replace the placeholders, then delete whatever the component doesn't need (`constants.ts`, `helpers.ts` are optional).

| Placeholder | Replace with | Example |
|---|---|---|
| `__Name__` | Component name, PascalCase | `BlastRadiusCard` |
| `__Route__` | Route view name, PascalCase | `PrBlast` → `PrBlastView` |
| `__domain__` | API domain, camelCase (file name in kebab-case) | `blast` → `lib/hooks/blast.ts`, `blastKeys` |
| `__Entity__` | Contract type from `@devdigest/shared` | `BlastReport` |
| `__ns__` | next-intl namespace = `messages/en/<ns>.json` | `blast` |
| `__endpoint__` | Fastify path | `/pulls/${id}/blast` |

| Template | Copy to | Rules it encodes |
|---|---|---|
| `component/__Name__/*` | `src/app/<route>/_components/__Name__/` (or `src/components/<kebab-name>/` once shared) | P2, P4, C1, C2, S1, S3 |
| `route/page.tsx` + `route/_components/__Route__View/*` | `src/app/<route>/` | P1, N1, D5, S3 |
| `data-hooks/__domain__.ts` | `src/lib/hooks/<domain>.ts` | D1, D2, D3 |
| `messages/__ns__.json` | `client/messages/en/<ns>.json` | S3 |

Test files import messages with a relative path to `client/messages/en/…`. Adjust the number of `../` to the folder depth: test files are excluded from FUA-I1.

After copying, run `pnpm typecheck && pnpm test && pnpm arch` inside `client/`.
