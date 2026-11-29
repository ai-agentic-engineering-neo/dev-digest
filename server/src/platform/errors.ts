/**
 * Domain error taxonomy + structured API error envelope. The UX taxonomy
 * (toast/inline/full-screen) is the frontend's concern; the API returns a
 * stable structured body (ApiErrorBody): { error: { code, message, details } }.
 */

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found', details?: unknown) {
    super('not_found', message, 404, details);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details?: unknown) {
    super('validation_error', message, 422, details);
  }
}

export class ExternalServiceError extends AppError {
  constructor(message: string, details?: unknown) {
    super('external_service_error', message, 502, details);
  }
}

export class ConfigError extends AppError {
  constructor(message: string, details?: unknown) {
    super('config_error', message, 500, details);
  }
}

/**
 * HTTP status per error `code`, for errors thrown as `new AppError(code, message)`
 * without a status. The error handler applies it, so application code names the
 * failure and never picks a status itself.
 */
const STATUS_BY_CODE: Readonly<Record<string, number>> = {
  repo_not_indexed: 422,
  no_accepted_conventions: 422,
  extraction_running: 409,
};

/** The status the API returns for `err`: the code's mapped status, else the error's own. */
export function httpStatusOf(err: AppError): number {
  return STATUS_BY_CODE[err.code] ?? err.statusCode;
}
