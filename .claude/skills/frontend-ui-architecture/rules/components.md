# Components: when and how to split

## Split by responsibility, not by line count

react.dev: a component should ideally be concerned with one thing. If it grows, decompose it. Kent
C. Dodds names the four problems that justify a split: reuse, re-render scope, testability, and not
being able to tell which state belongs to which JSX. His rule is to split when you hit one of them,
"NOT BEFORE".

No React source sets a line limit. ESLint's `max-lines-per-function` (default 50) and
`react/no-multi-comp` are opt-in and off by default. Treat ~200 lines as a reason to *look*, not a
reason to *cut*.

Split when you can name the piece. Good split lines:

- **One visible state per branch.** Loading, error, empty and data are mutually exclusive. Use early
  returns, one per state the user can see (TkDodo), and move the shared frame into a `Layout`
  that takes `children`.
- **A region of the mockup with its own data.** Draw boxes around the design; each box that maps to
  one piece of the data model is a candidate (react.dev "Thinking in React").
- **An interactive island inside static content.** In Next.js, this is also where the `'use client'`
  boundary goes (see `nextjs.md`).

Don't split:

- Markup, styles and click logic of one control. Cohesion beats granularity (TkDodo).
- Code into a `FooContainer` / `FooView` pair by default. Dan Abramov retracted the pattern in 2019;
  a custom hook gives the same separation.
- Code that is duplicated twice. "Some duplication is fine" (react.dev). Prefer duplication over the
  wrong abstraction (AHA, Kent C. Dodds). Abstract at the third occurrence, and even then only if
  the copies change together.

## Where sub-components and helpers go

- **Never define a component inside another component.** It remounts on every render and loses
  state (react.dev). `eslint-plugin-react-hooks` `recommended` flags this (`static-components`).
- Pure helpers go at module level, outside the component body, so they're testable and don't get
  re-created on every render. Move them to `utils.ts` in the folder when the file gets crowded.
- A sub-component used by one parent can be a non-exported function in the parent file. When the
  file gets crowded, move it to `<Parent>/_components/<Sub>/`. At the second consumer, promote it
  (see `placement.md`).

## Logic goes into hooks, rules go into functions

The modern form of container/presentational: the component renders, a custom hook wires state and
effects, and plain functions hold the rules.

```tsx
// FindingsPanel.tsx — renders
const { visible, toggleLowConfidence } = useVisibleFindings(findings);

// use-visible-findings.ts — wires state to rules
export function useVisibleFindings(findings: Finding[]) {
  const [hideLow, setHideLow] = useState(true);
  const visible = useMemo(() => visibleFindings(findings, { hideLow }), [findings, hideLow]);
  return { visible, toggleLowConfidence: () => setHideLow((v) => !v) };
}

// utils.ts (or lib/findings.ts once shared) — the rule, no React
export function visibleFindings(findings: Finding[], o: { hideLow: boolean }) { … }
```

Before you extract a hook, apply the checks from react.dev ("Reusing Logic with Custom Hooks",
"You Might Not Need an Effect"):

- A value you can compute from props or state is computed during render. It isn't state and it
  doesn't need an effect.
- Logic caused by a user action goes in the event handler, not in an effect.
- An effect is only for syncing with an external system (SSE, DOM API, timer).
- A hook must call other hooks. If it doesn't, it's a function: `getSorted`, not `useSorted`.
- Don't wrap a single `useState` in a hook, and don't write lifecycle hooks (`useMount`).
- Name a hook after its purpose: `useRunEvents(runId)`, not `useData`. If you can't name it, it
  isn't ready to be extracted.
- Hooks share *stateful logic*, not state. Two callers of `useX` get two independent states.

## Composition before configuration

The order that react.dev gives for passing data:

1. **Props.** Even a dozen props through a dozen levels is explicit and fine.
2. **`children` / slots.** Pass JSX as `children` when intermediate components only forward props
   ("lift content up", Abramov "Before You memo()").
3. **Context.** Use it last, for values many distant components read: theme, current repo
   (`RepoProvider`), toasts.

Signals that a component's API needs redesign:

- **Two or more boolean mode props** (`isEditing`, `isThread`). Each boolean doubles the possible
  states (Vercel composition-patterns). Make separate explicit components that share parts:
  `<EditComposer/>` and `<ThreadComposer/>` built from shared `ComposerFrame` and `ComposerInput`.
- **Mutually exclusive props, or props the component only forwards.** Use `children` instead.
- **A props list that grows with each new call site.** Invert control: render less, and let the
  caller compose (Kent C. Dodds "Inversion of Control").
- **A `renderX` prop.** Prefer `children` unless the child needs data from the parent.

For multi-part widgets (tabs, menus, accordions), use **compound components** that share state
through context. Export the parts as named exports (`MenuItem`), not as static properties
(`Menu.Item`). Static properties come out `undefined` when a Server Component imports a client
compound component (Next.js "Server and Client Boundary" guide).

No source sets a maximum prop count. Judge by the signals above, not by a number.
