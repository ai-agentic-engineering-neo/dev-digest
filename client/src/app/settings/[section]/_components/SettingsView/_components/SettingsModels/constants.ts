/**
 * A batch model id ends in `:batch`. Batch models cannot serve a synchronous
 * feature (chat/completions); keep in step with `BATCH_MODEL_SUFFIX` in
 * server/src/modules/settings/domain.ts.
 */
export const BATCH_MODEL_SUFFIX = /:batch$/;
