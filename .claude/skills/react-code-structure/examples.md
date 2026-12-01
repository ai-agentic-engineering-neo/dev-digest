# React & Next.js Code Structure — Examples

Concrete folder trees, before/after migrations, and config snippets referenced by [SKILL.md](SKILL.md).

---

## 1. Feature-Based React App (Bulletproof React style)

Reference layout for a Vite + React SPA. Works as-is for medium teams and 10-30 features.

```
src/
├── app/                        # App composition — providers, routing, root layout
│   ├── router.tsx
│   ├── providers.tsx
│   └── index.tsx
├── components/                 # Cross-feature app-level shared components
│   ├── ui/                     # Design-system primitives (shadcn/ui lives here)
│   │   ├── button.tsx
│   │   ├── dialog.tsx
│   │   └── input.tsx
│   ├── page-header.tsx
│   ├── error-boundary.tsx
│   └── data-table.tsx
├── config/
│   └── env.ts                  # Typed env with @t3-oss/env-core
├── features/
│   ├── auth/
│   │   ├── api/
│   │   │   ├── login.ts
│   │   │   └── get-current-user.ts
│   │   ├── components/
│   │   │   ├── login-form.tsx
│   │   │   └── login-form.test.tsx    # colocated
│   │   ├── hooks/
│   │   │   └── use-current-user.ts
│   │   ├── stores/
│   │   │   └── auth-store.ts
│   │   ├── types.ts
│   │   ├── utils.ts
│   │   └── index.ts                   # narrow public API
│   ├── billing/
│   │   └── ...same shape
│   └── dashboard/
│       └── ...same shape
├── hooks/                      # Truly cross-feature hooks
│   ├── use-debounce.ts
│   └── use-media-query.ts
├── lib/                        # External integrations (opinionated wrappers)
│   ├── api-client.ts
│   ├── react-query.ts
│   └── analytics.ts
├── stores/                     # Cross-feature global stores (rare)
├── types/                      # Cross-feature DTOs only — not a dumping ground
├── utils/                      # Pure stateless helpers
│   ├── format-date.ts
│   └── cn.ts
└── main.tsx
```

Key rules this layout encodes:
- `features/billing` never imports from `features/auth/*` directly — only from `features/auth` (the public `index.ts`)
- `components/ui/` has zero business logic
- `types/`, `utils/`, `hooks/` at `src/` root are tiny — most of the mass is inside features

---

## 2. Feature-Sliced Design (FSD) Layering

Escalation path for large teams or complex domains. Layer imports are enforced by ESLint — upper layers import from lower only, never sideways.

```
src/
├── app/           # App init: providers, router, global styles
├── pages/         # Route-level composition (one folder per page)
├── widgets/       # Reusable page sections (Header, Sidebar, UserProfileCard)
├── features/      # Business-value interactions (LoginButton, LikePost)
├── entities/      # Domain nouns + their widgets (User, Post, Comment)
└── shared/        # Framework-agnostic primitives (ui/, lib/, config/, api/)
```

Inside any slice (e.g. `entities/user/`):

```
user/
├── ui/            # Dumb components
├── model/         # Store, selectors, hooks
├── api/           # Data access
├── lib/           # Internal helpers
└── index.ts       # Public API (the ONLY thing other slices can import)
```

Import rule (enforce via `eslint-plugin-boundaries`):
- `shared` → nothing
- `entities` → `shared`
- `features` → `entities`, `shared`
- `widgets` → `features`, `entities`, `shared`
- `pages` → `widgets`, `features`, `entities`, `shared`
- `app` → everything

---

## 3. Next.js App Router with Features Alongside

The dominant 2025-26 pattern. `app/` is thin; feature code lives outside it.

```
repo-root/
├── next.config.ts
├── tsconfig.json
├── tailwind.config.ts
├── package.json
├── middleware.ts               # (or proxy.ts on Next 16+)
└── src/
    ├── app/                    # Routing layer only
    │   ├── layout.tsx          # Root layout — providers, fonts
    │   ├── page.tsx            # Home
    │   ├── (marketing)/        # Route group — shares marketing layout
    │   │   ├── layout.tsx
    │   │   ├── pricing/
    │   │   │   └── page.tsx
    │   │   └── about/
    │   │       └── page.tsx
    │   ├── (app)/              # Route group — authenticated app
    │   │   ├── layout.tsx
    │   │   ├── dashboard/
    │   │   │   ├── page.tsx
    │   │   │   ├── loading.tsx
    │   │   │   ├── error.tsx
    │   │   │   └── _components/        # Private — single-route details
    │   │   │       └── dashboard-filters.tsx
    │   │   └── billing/
    │   │       ├── page.tsx
    │   │       └── invoices/
    │   │           └── [id]/
    │   │               └── page.tsx
    │   └── api/                        # Route handlers (webhooks, OG, etc.)
    │       ├── webhooks/stripe/route.ts
    │       └── og/route.tsx
    ├── components/
    │   ├── ui/                         # shadcn/ui primitives
    │   └── (shared cross-feature components)
    ├── features/
    │   ├── billing/
    │   │   ├── actions/                # Server Actions, 'use server'
    │   │   │   ├── create-invoice.ts
    │   │   │   └── mark-paid.ts
    │   │   ├── components/
    │   │   │   ├── invoice-table.tsx           # Server component (default)
    │   │   │   └── invoice-filter.tsx          # 'use client' leaf
    │   │   ├── server/                 # Server-only domain functions
    │   │   │   └── get-invoices.ts
    │   │   ├── schemas.ts              # Zod schemas (shared client/server)
    │   │   ├── types.ts
    │   │   └── index.ts
    │   └── auth/
    │       └── ...
    ├── lib/                            # Integrations
    │   ├── db.ts                       # Drizzle client
    │   ├── auth.ts
    │   └── stripe.ts
    ├── utils/
    │   ├── cn.ts
    │   └── format-money.ts
    ├── env.ts                          # @t3-oss/env-nextjs
    └── middleware/                     # Composed from middleware.ts
        ├── auth.ts
        └── i18n.ts
```

A thin `page.tsx` under this layout:

```tsx
// src/app/(app)/billing/page.tsx
import { InvoiceTable } from '@/features/billing/components/invoice-table';
import { getInvoices } from '@/features/billing/server/get-invoices';

export default async function BillingPage() {
  const invoices = await getInvoices();
  return <InvoiceTable invoices={invoices} />;
}
```

A thin route handler:

```ts
// src/app/api/webhooks/stripe/route.ts
import { handleStripeWebhook } from '@/features/billing/server/stripe-webhook';

export async function POST(req: Request) {
  return handleStripeWebhook(req);
}
```

---

## 4. Turborepo Monorepo (when you have ≥2 apps)

Only reach for this when there is a real second consumer — not speculatively.

```
repo-root/
├── turbo.json
├── pnpm-workspace.yaml
├── apps/
│   ├── web/                    # Next.js (customer-facing)
│   ├── admin/                  # Next.js (internal tool)
│   └── docs/                   # Nextra or similar
└── packages/
    ├── ui/                     # Shared design system (shadcn-based)
    │   ├── src/
    │   │   ├── button.tsx
    │   │   └── dialog.tsx
    │   └── package.json        # { "name": "@acme/ui" }
    ├── db/                     # Drizzle schema + client
    ├── env/                    # Shared env validation
    └── config/
        ├── eslint/
        ├── tsconfig/
        └── tailwind/
```

`apps/web/package.json`:
```json
{
  "dependencies": {
    "@acme/ui": "workspace:*",
    "@acme/db": "workspace:*"
  }
}
```

Next 15+ auto-transpiles workspace packages — no `transpilePackages` needed in `next.config.ts`.

---

## 5. Before/After: Type-Based → Feature-Based

The most common refactor. Type-based works for a tutorial; it collapses at ~20+ components.

### Before (type-based — hard to scale)

```
src/
├── components/
│   ├── LoginForm.tsx
│   ├── LoginButton.tsx
│   ├── InvoiceTable.tsx
│   ├── InvoiceRow.tsx
│   ├── DashboardStats.tsx
│   └── UserMenu.tsx
├── hooks/
│   ├── useAuth.ts
│   ├── useInvoices.ts
│   └── useDashboardStats.ts
├── api/
│   ├── auth.ts
│   ├── invoices.ts
│   └── stats.ts
└── utils/
    ├── format-date.ts
    ├── auth-helpers.ts
    └── invoice-helpers.ts
```

Problems: deleting the `billing` feature means hunting across 4 folders. Two devs editing different features touch the same `hooks/` folder. ESLint cannot enforce boundaries.

### After (feature-based — scales to 50+ features)

```
src/
├── components/
│   └── ui/
├── features/
│   ├── auth/
│   │   ├── api/auth.ts
│   │   ├── components/login-form.tsx
│   │   ├── components/login-button.tsx
│   │   ├── hooks/use-auth.ts
│   │   ├── utils.ts
│   │   └── index.ts
│   ├── billing/
│   │   ├── api/invoices.ts
│   │   ├── components/invoice-table.tsx
│   │   ├── components/invoice-row.tsx
│   │   ├── hooks/use-invoices.ts
│   │   ├── utils.ts
│   │   └── index.ts
│   └── dashboard/
│       └── ...
└── utils/
    └── format-date.ts   # Truly cross-feature only
```

Deleting `features/billing/` is one `rm -rf`. Done.

---

## 6. Before/After: Removing Barrel File Bloat

Based on TkDodo's measured case (11k → 3.5k modules after removing internal barrels).

### Before (barrels everywhere — slow dev, poor tree-shaking)

```
src/
├── components/
│   ├── index.ts              # Re-exports ALL components
│   ├── button/
│   │   ├── index.ts          # Re-exports button + variants
│   │   ├── button.tsx
│   │   └── button.types.ts
│   └── table/
│       ├── index.ts
│       ├── table.tsx
│       ├── table-row.tsx
│       └── table-header.tsx
```

Consumer code:
```tsx
import { Button } from '@/components';          // Pulls graph of ALL components
```

### After (narrow public APIs only)

```
src/
├── components/
│   ├── button.tsx            # Named export
│   └── table/
│       ├── table.tsx
│       ├── table-row.tsx
│       ├── table-header.tsx
│       └── index.ts          # Narrow: exports only Table (public compound)
```

Consumer code:
```tsx
import { Button } from '@/components/button';
import { Table } from '@/components/table';     // Compound component root
```

Result: bundler walks only what's imported. Dev-server startup time drops. Tree-shaking actually works.

---

## 7. Feature Anatomy — `features/billing/`

What a single feature's internal shape looks like under the recommended convention.

```
features/billing/
├── api/
│   ├── get-invoices.ts            # React Query hook: useInvoices()
│   ├── create-invoice.ts          # useMutation
│   └── mark-paid.ts
├── actions/                       # Next.js only — Server Actions
│   ├── create-invoice.ts          # 'use server'
│   └── mark-paid.ts
├── components/
│   ├── invoice-table.tsx
│   ├── invoice-table.test.tsx     # colocated test
│   ├── invoice-row.tsx
│   ├── invoice-filter.tsx         # 'use client' (Next)
│   └── invoice-detail/            # Sub-folder when a component grows
│       ├── invoice-detail.tsx
│       ├── invoice-line-items.tsx
│       └── index.ts
├── hooks/
│   └── use-invoice-filters.ts     # URL-sync + derived state
├── server/                        # Next.js only — server-only domain functions
│   ├── get-invoices.ts
│   └── stripe-webhook.ts
├── stores/
│   └── invoice-store.ts           # Zustand (only if truly cross-component)
├── schemas.ts                     # Zod — shared client/server validation
├── types.ts                       # DTOs, discriminated unions
├── utils.ts                       # Pure helpers
├── constants.ts                   # Feature-owned constants
└── index.ts                       # Narrow public API
```

A good `index.ts` (narrow public API):

```ts
// features/billing/index.ts
export { InvoiceTable } from './components/invoice-table';
export { useInvoices } from './api/get-invoices';
export type { Invoice, InvoiceStatus } from './types';
// DO NOT re-export internals, utils, or private components
```

---

## 8. Import Order (ESLint `import/order`)

Config:

```js
// eslint.config.js
import importPlugin from 'eslint-plugin-import';

export default [
  importPlugin.flatConfigs.recommended,
  {
    rules: {
      'import/order': ['error', {
        groups: [
          'builtin',
          'external',
          'internal',
          ['parent', 'sibling'],
          'index',
          'type',
        ],
        pathGroups: [
          { pattern: '@/**', group: 'internal', position: 'after' },
        ],
        'newlines-between': 'always',
        alphabetize: { order: 'asc', caseInsensitive: true },
      }],
    },
  },
];
```

Correct ordering in a component file:

```tsx
import { useState } from 'react';                           // external
import { useRouter } from 'next/navigation';                // external

import { Button } from '@/components/ui/button';            // internal
import { useInvoices } from '@/features/billing/api/get-invoices';

import { InvoiceRow } from './invoice-row';                 // sibling
import { formatInvoice } from './utils';

import type { Invoice } from './types';                     // type
```

---

## 9. Feature Boundary Enforcement

Prevent feature-to-feature imports with ESLint. This is the enforcement that makes the architecture real, not aspirational.

```js
// eslint.config.js
{
  rules: {
    'import/no-restricted-paths': ['error', {
      zones: [
        {
          target: './src/features/billing',
          from: './src/features',
          except: ['./billing'],
          message: 'features/billing may not import from other features. Compose at the app layer.',
        },
        {
          target: './src/features/auth',
          from: './src/features',
          except: ['./auth'],
          message: 'features/auth may not import from other features.',
        },
        // ...one zone per feature
      ],
    }],
  },
}
```

Prefer `eslint-plugin-boundaries` for FSD-style enforcement with layer rules declared once.

---

## 10. File Naming Comparison

Two valid camps — enforce one project-wide.

| Element | kebab-case files (modern 2025-26) | PascalCase files (traditional) |
|---------|------------------------------------|---------------------------------|
| Component | `user-card.tsx` → `export function UserCard` | `UserCard.tsx` → `export function UserCard` |
| Hook | `use-current-user.ts` → `export function useCurrentUser` | `useCurrentUser.ts` → same |
| Util | `format-date.ts` → `export function formatDate` | `formatDate.ts` → same |
| Type file | `invoice-types.ts` | `InvoiceTypes.ts` or `types.ts` |
| Test | `user-card.test.tsx` | `UserCard.test.tsx` |
| Folder | always `kebab-case` | always `kebab-case` (even here) |
| Used by | shadcn/ui, Bulletproof React, Next.js official templates | Airbnb style guide, older React projects |
