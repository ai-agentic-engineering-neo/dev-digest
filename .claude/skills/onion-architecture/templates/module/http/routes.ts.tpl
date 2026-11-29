// Http ring: parse (route schema) -> command -> exactly one use case -> toDto.
// MUST NOT import drizzle-orm, db/**, infrastructure/**, Container, or use container.db.
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { AuthProvider } from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import { asWidgetId } from '../domain/widget.js';
import type { RenameWidget } from '../application/rename-widget.js';
import { RenameWidgetBody, WidgetResponse } from './schemas.js';
import { toWidgetDto } from './widget.dto.js';

export interface WidgetsHttpDeps {
  auth: AuthProvider; // request context comes from the port, not from Container
  renameWidget: RenameWidget;
}

export function widgetsRoutes(deps: WidgetsHttpDeps): FastifyPluginAsync {
  return async (appBase) => {
    const app = appBase.withTypeProvider<ZodTypeProvider>();

    app.patch(
      '/widgets/:id',
      { schema: { params: IdParams, body: RenameWidgetBody, response: { 200: WidgetResponse } } },
      async (req) => {
        const { workspaceId } = await getContext(deps.auth, req);
        const widget = await deps.renameWidget.execute({
          workspaceId,
          widgetId: asWidgetId(req.params.id),
          name: req.body.name,
        });
        return toWidgetDto(widget);
      },
    );
  };
}
