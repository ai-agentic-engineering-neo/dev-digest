# Styling (Tailwind 4 tokens) & copy (next-intl)

## Tailwind setup in this repo

- `src/app/globals.css` imports `src/vendor/ui/styles.css`, which runs `@import "tailwindcss"` and maps the CSS variables to utilities in `@theme inline`.
- PostCSS uses the `@tailwindcss/postcss` plugin. There is no `tailwind.config.js`; Tailwind v4 is configured CSS-first.

## Token → utility map (S1)

| CSS variable | Utilities |
|---|---|
| `--bg-primary` / `--bg-surface` / `--bg-elevated` / `--bg-hover` | `bg-bg-primary`, `bg-bg-surface`, `bg-bg-elevated`, `bg-bg-hover` |
| `--border` / `--border-strong` | `border-border`, `border-border-strong` |
| `--text-primary` / `--text-secondary` / `--text-muted` | `text-text-primary`, `text-text-secondary`, `text-text-muted` |
| `--accent*` | `bg-accent`, `hover:bg-accent-hover`, `bg-accent-bg`, `text-accent-text` |
| severity `--crit` `--warn` `--sugg` `--info` `--ok` (+ `-bg`) | `text-crit`, `bg-crit-bg`, `text-warn`, `bg-warn-bg`, … |
| `--code-bg`, mono font | `bg-code-bg`, `font-mono` |

If a token is missing, add it to `vendor/ui/styles.css` (both the variable and its `@theme` mapping). Never hardcode a hex value in a component.

## Migrating a legacy `styles.ts` (S2)

```ts
// before: FindingsPanel/styles.ts
export const s = {
  toolbar: { display: "flex", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" },
  divider: { width: 1, height: 18, background: "var(--border)", margin: "0 2px" },
};
// <div style={s.toolbar}> … <span style={s.divider} />
```

```tsx
// after: classes inline, styles.ts deleted
<div className="mb-4 flex flex-wrap items-center gap-2.5">
  …
  <span className="mx-0.5 h-[18px] w-px bg-border" />
</div>
```

- Migrate the component you are changing, completely, then delete its `styles.ts`. Don't leave it half-migrated.
- `style={{ width: \`${pct}%\` }}` stays acceptable because the value is computed at runtime.
- Conditional classes use a template literal or a ternary. Ask before adding a dependency such as `clsx`.
- Existing global helper classes (`mono`, `tnum`) may stay.

## Copy & i18n (S3)

- Files: `client/messages/en/<namespace>.json`, one namespace per feature (`prReview`, `agents`, `settings`, `shell`…). Shared words (Retry, Cancel, cost tooltip) go in `common`.
- In components: `const t = useTranslations("prReview")`, then `t("panel.severity.CRITICAL", { count })`.
- Error, empty and loading text counts as copy too. ❌ `title="Couldn't load this pull request"` → ✅ `title={t("detail.loadError")}`.
- `window.confirm(...)` text also goes through `t()`.
- Tests: wrap the component in `NextIntlClientProvider` with **every** namespace the tree reads (for example `{ prReview, common }` when `RunCostBadge` renders; see client INSIGHTS).
