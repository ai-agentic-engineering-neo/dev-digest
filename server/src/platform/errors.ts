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

/**
 * A request the caller got wrong, with its own stable `code`. Use this from
 * services and domain rules instead of `new AppError(code, message, 400)`, so
 * HTTP status numbers stay in this file.
 */
export class BadRequestError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, 400, details);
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
 * A capability the caller asked for needs setup first (missing API key or
 * token, feature switched off). A 4xx the user can act on, not a server fault.
 */
export class NotConfiguredError extends AppError {
  constructor(message: string, details?: unknown) {
    super('not_configured', message, 409, details);
  }
}

/** The request conflicts with the current state of the resource (a stable code tells which). */
export class ConflictError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, 409, details);
  }
}

/** The request is well formed but cannot be processed (e.g. nothing to analyse). */
export class UnprocessableError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, 422, details);
  }
}

/** An upstream dependency (model provider) failed. */
export class UpstreamError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, 502, details);
  }
}
