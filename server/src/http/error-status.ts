import type { ErrorCode } from '../kernel/errors.js';

/**
 * The ONE place an error code becomes an HTTP status. Used by the global error
 * handler in `app.ts`. `Record<ErrorCode, number>` makes a new code without a
 * status a compile error.
 */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  not_found: 404,
  validation_error: 422,
  external_service_error: 502,
  config_error: 500,
  invalid_repo_url: 400,
  invalid_run_request: 400,
  invalid_action: 400,
  github_unavailable: 400,
  github_comment_failed: 400,
  skill_not_found: 404,
  skill_name_taken: 409,
  skill_import_invalid: 400,
  skill_import_no_markdown: 400,
  skill_import_too_large: 400,
};

/** Status for an `AppError` code; an unmapped code falls back to 400. */
export function statusForErrorCode(code: string): number {
  return Object.hasOwn(ERROR_STATUS, code) ? ERROR_STATUS[code as ErrorCode] : 400;
}
