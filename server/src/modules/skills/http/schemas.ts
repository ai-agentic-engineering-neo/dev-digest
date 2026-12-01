import { z } from 'zod';
import { SkillImportPreviewInput } from '@devdigest/shared';

/** `/skills/:id/versions/:version/restore`. */
export const VersionParams = z.object({
  id: z.string().uuid(),
  version: z.coerce.number().int().positive().max(2_147_483_647),
});

/** The shared preview body, with the base64 payload checked at the edge. */
export const ImportPreviewBody = SkillImportPreviewInput.extend({
  content_base64: z
    .string()
    .min(1)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'content_base64 must be base64'),
});

export const OkResponse = z.object({ ok: z.literal(true) });

/** 2 MB archive ≈ 2.7 MB of base64 plus the JSON envelope. */
export const IMPORT_BODY_LIMIT = 3 * 1024 * 1024;
