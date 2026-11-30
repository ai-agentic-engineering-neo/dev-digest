# Examples (new code)

## 1. New module "widgets" — good

```ts
// modules/widgets/ports.ts
export interface WidgetRecord { id: string; workspaceId: string; name: string }
export interface WidgetStore {
  get(workspaceId: string, id: string): Promise<WidgetRecord | null>;
  insert(input: { workspaceId: string; name: string }): Promise<WidgetRecord>;
}

// modules/widgets/service.ts   — no drizzle, no fastify, no adapters
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import type { WidgetStore } from './ports.js';
import { normalizeName } from './helpers.js';        // pure rule

export class WidgetsService {
  constructor(private container: Container) {}
  private get store(): WidgetStore { return this.container.widgetRepo; }   // typed as the PORT
  async create(workspaceId: string, rawName: string) {
    return this.store.insert({ workspaceId, name: normalizeName(rawName) });
  }
  async get(workspaceId: string, id: string) {
    const w = await this.store.get(workspaceId, id);
    if (!w) throw new NotFoundError('widget');
    return w;
  }
}

// modules/widgets/repository.ts — the only Drizzle importer
export class WidgetRepository implements WidgetStore { /* see drizzle-postgres.md */ }

// modules/widgets/routes.ts — thin
const service = new WidgetsService(app.container);
```

Wiring (existing pattern, see `container.agentsRepo`): add a lazy getter in `platform/container.ts`, `get widgetRepo(): WidgetStore { return (this._widgetRepo ??= new WidgetRepository(this.db)); }`, so only the container constructs repositories. Register the route in `modules/index.ts`.

## 2. Bad → good: business logic and SQL in a route

```ts
// BAD (routes.ts)
import { and, eq } from 'drizzle-orm';
import * as t from '../../db/schema.js';
app.get('/widgets/:id', async (req) => {
  const [row] = await app.container.db.select().from(t.widgets).where(eq(t.widgets.id, req.params.id));
  return row.archived ? { ...row, name: row.name + ' (archived)' } : row;   // rule + SQL + row leak
});

// GOOD
app.get('/widgets/:id', { schema: { params: IdParams } }, async (req) => {
  const { workspaceId } = await getContext(app.container, req);
  return service.get(workspaceId, req.params.id);   // rule in helpers.ts, SQL in repository
});
```

## 3. Bad → good: service constructing an adapter

```ts
// BAD
const llm = new OpenAIProvider(process.env.OPENAI_API_KEY!);

// GOOD (adapter resolved via container; secrets via container.secrets)
const llm = await this.container.llm('openai');   // use the container's existing accessor
```

## 4. Bad → good: adapter reaching into a module

```ts
// BAD  adapters/astgrep/index.ts
import { MAX_FILE_BYTES } from '../../modules/repo-intel/constants.js';

// GOOD: constant owned by the adapter (or @devdigest/shared); the module imports it from there
```

## 5. Test without Docker

```ts
const store: WidgetStore = new InMemoryWidgetStore();       // fake of the same port
const svc = new WidgetsService({ widgetRepo: store } as unknown as Container);   // or a test Container with overrides
await expect(svc.get('ws', 'missing')).rejects.toThrow(NotFoundError);
```
