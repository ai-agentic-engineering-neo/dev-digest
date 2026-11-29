// Http ring: domain -> DTO. Return type is z.infer of the response schema, so drift breaks tsc.
import type { Widget } from '../domain/widget.js';
import type { WidgetDto } from './schemas.js';

export function toWidgetDto(w: Widget): WidgetDto {
  return { id: w.id, name: w.name, updated_at: w.updatedAt.toISOString() };
}
