// Application ring: one use case. Narrow deps, never Container. No fastify, drizzle-orm, db/**, platform/**.
import { NotFoundError } from '../../../kernel/errors.js';
import type { Clock } from '../../../kernel/ports.js';
import { rename, type Widget, type WidgetId } from '../domain/widget.js';
import type { WidgetsUnitOfWork } from './ports.js';

export interface RenameWidgetCommand {
  workspaceId: string;
  widgetId: WidgetId;
  name: string;
}

export interface RenameWidgetDeps {
  uow: WidgetsUnitOfWork;
  clock: Clock;
}

export class RenameWidget {
  constructor(private readonly deps: RenameWidgetDeps) {}

  async execute(cmd: RenameWidgetCommand): Promise<Widget> {
    return this.deps.uow.run(async ({ widgets }) => {
      const widget = await widgets.findById(cmd.workspaceId, cmd.widgetId);
      if (!widget) throw new NotFoundError('Widget not found'); // code only; status in src/http/error-status.ts
      const renamed = rename(widget, cmd.name, this.deps.clock.now());
      await widgets.save(cmd.workspaceId, renamed);
      return renamed;
    });
  }
}
