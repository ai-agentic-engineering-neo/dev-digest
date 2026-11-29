// Module composition root: the only file in the module that sees every ring. No business logic.
// Exports createXModule(deps) -> { routes, facade?, registerJobs? }. Called only by src/composition.ts.
import type { AuthProvider } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import type { Clock } from '../../kernel/ports.js';
import { RenameWidget } from './application/rename-widget.js';
import { DrizzleWidgetsUnitOfWork } from './infrastructure/drizzle-widget.repository.js';
import { widgetsRoutes } from './http/routes.js';

export interface WidgetsModuleDeps {
  db: Db;
  auth: AuthProvider;
  clock?: Clock;
  // other modules' facades arrive here as ports, passed in by src/composition.ts
}

/** What other modules may call. Export its type; never export inner-ring classes. */
export interface WidgetsFacade {}

export interface JobRegistry {
  register(kind: string, handler: (payload: unknown) => Promise<void>): void;
}

export function createWidgetsModule(deps: WidgetsModuleDeps) {
  const uow = new DrizzleWidgetsUnitOfWork(deps.db);
  const clock = deps.clock ?? { now: () => new Date() };

  const renameWidget = new RenameWidget({ uow, clock });
  const facade: WidgetsFacade = {};

  return {
    routes: widgetsRoutes({ auth: deps.auth, renameWidget }),
    facade,
    /** Called once by src/composition.ts at boot; never from routes. Delete if the module has no jobs. */
    registerJobs(_jobs: JobRegistry): void {
      // _jobs.register(WIDGET_JOB_KIND, (p) => someUseCase.execute(parseWidgetJob(p)));
    },
  };
}
