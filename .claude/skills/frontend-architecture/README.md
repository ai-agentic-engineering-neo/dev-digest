# Frontend Architecture skill

**Version 1.1.0** (2026-12-20)

Keeps UI next to its page and logic in domains, with clear places and names for everything in `client/`.

- `SKILL.md`: the rules. Start here.
- `examples.md`: good and bad code. The complete files in it were type-checked against the client.

Moving existing code is planned in `client/docs/refactoring-backlog.md`.

## Sources

The main sources behind our rules. All the links are in [sources.md](sources.md). We don't follow every source: see "Why these choices" in `SKILL.md`.

### Structure

- [Next.js 15: project structure](https://nextjs.org/docs/15/app/getting-started/project-structure): Next.js prescribes no layout; `_folder` is optional.
- [Bulletproof React, Next.js sample](https://github.com/alan2207/bulletproof-react/tree/master/apps/nextjs-app): No hooks, constants or utils in `app/`.
- [Langfuse](https://github.com/langfuse/langfuse): One-line pages, with logic in features.
- [Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html): Split view and non-view code.
- [React Folder Structure](https://www.robinwieruch.de/react-folder-structure/): When shared code moves up. Prefers `features/` to route folders.
- [How to Build Reusable Architecture for Large Next.js Applications](https://www.freecodecamp.org/news/reusable-architecture-for-large-nextjs-applications/): Keep code next to its user, then at the nearest common parent.
- [Nx: folder structure](https://nx.dev/docs/concepts/decisions/folder-structure): Group by business domain, not by technical type.
- [Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files): Import from source files, not folder-wide indexes.
- [The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction): Duplication is cheaper than the wrong abstraction.

### Data and logic

- [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks): A function that calls no hook is not a hook.
- [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect): Calculate during render, act in event handlers.
- [The Query Options API](https://tkdodo.eu/blog/the-query-options-api): Keep a query key with its function.
- [Feature-Sliced Design: TanStack Query](https://feature-sliced.design/docs/guides/tech/with-react-query): Requests, queries and mutations in separate files.

### Names and types

- [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html): Against marking interfaces. We differ.
- [typescript-eslint: naming-convention](https://typescript-eslint.io/rules/naming-convention/): How to enforce naming rules.
- [Enums (Handbook)](https://www.typescriptlang.org/docs/handbook/enums.html): An `as const` object may be enough.
- [Angular coding style guide](https://angular.dev/style-guide): Against generic file names. We allow one `utils.ts` per domain.

### Forms

- [Bulletproof React, form example](https://github.com/alan2207/bulletproof-react/blob/master/apps/nextjs-app/src/features/discussions/components/create-discussion.tsx): Schema with the feature, form handling in the component.
- [React Hook Form: useForm](https://react-hook-form.com/docs/useform): Connecting Zod to React Hook Form.
- [Client-side form validation](https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Form_validation): The server must always validate too.

## Changelog

Change the version here and in `SKILL.md` together. Major: code that followed the skill no longer does. Minor: a new rule or example. Patch: wording and links.

- **1.1.0** (2026-12-20): when to split a component and extract a hook, a nesting limit, names for booleans and handlers, limits on route groups, Server Actions and Route Handlers. Ideas from the [frontend-architecture skill in ai-agentic-engineering-neo/dev-digest](https://github.com/ai-agentic-engineering-neo/dev-digest/tree/lesson-2-lab/skills/.claude/skills/frontend-architecture).
- **1.0.0** (2026-12-20): first version.
