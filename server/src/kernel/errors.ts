/**
 * Kernel error taxonomy. Errors carry a stable `code` only — never an HTTP
 * status. The code → status map lives in `src/http/error-status.ts`, and the
 * global handler in `app.ts` builds the `{ error: { code, message, details } }`
 * envelope. Adding a code: extend `ErrorCode` AND `ERROR_STATUS` in one change.
 */

export type ErrorCode =
  | 'not_found'
  | 'validation_error'
  | 'bad_request'
  | 'payload_too_large'
  | 'rate_limited'
  | 'external_service_error'
  | 'config_error'
  | 'invalid_repo_url'
  | 'invalid_run_request'
  | 'invalid_action'
  | 'github_unavailable'
  | 'github_comment_failed'
  | 'skill_not_found'
  | 'skill_name_taken'
  | 'skill_import_invalid'
  | 'skill_import_no_markdown'
  | 'skill_import_too_large'
  | 'repo_not_cloned'
  | 'conventions_no_samples'
  | 'conventions_none_verified'
  | 'conventions_extraction_failed'
  | 'conventions_none_accepted'
  | 'convention_not_found'
  | 'intent_extraction_failed';

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found', details?: unknown) {
    super('not_found', message, details);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super('validation_error', message, details);
  }
}

export class ExternalServiceError extends AppError {
  constructor(message: string, details?: unknown) {
    super('external_service_error', message, details);
  }
}

export class ConfigError extends AppError {
  constructor(message: string, details?: unknown) {
    super('config_error', message, details);
  }
}
