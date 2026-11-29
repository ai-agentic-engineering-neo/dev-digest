// Http ring: zod lives here (and in adapters/config), never in domain/application.
// Prefer re-exporting the contract from @devdigest/shared when one exists (mirror both vendor copies).
import { z } from 'zod';

export const RenameWidgetBody = z.object({ name: z.string().min(1).max(120) });

export const WidgetResponse = z.object({
  id: z.string(),
  name: z.string(),
  updated_at: z.string(),
});
export type WidgetDto = z.infer<typeof WidgetResponse>;
