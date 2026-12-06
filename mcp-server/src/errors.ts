import { ApiError, ApiUnavailableError } from './api.js';

/** An error whose message is already a user-facing text with the next step. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

/** Maps any thrown value to the text returned to the model with isError: true. */
export function toToolError(err: unknown): ToolError {
  if (err instanceof ToolError) return err;
  if (err instanceof ApiUnavailableError) {
    return new ToolError(
      `DevDigest API is not reachable at ${err.baseUrl}. Start it with ./scripts/dev.sh (or cd server && pnpm dev), then retry.`,
    );
  }
  if (err instanceof ApiError) {
    if (err.status === 403 && err.code === 'forbidden_host') {
      return new ToolError(
        'The API rejected the Host header; set DEVDIGEST_API_URL to http://localhost:3001.',
      );
    }
    if (err.status === 429) {
      return new ToolError(
        'DevDigest allows 10 review runs per minute; wait about a minute and retry.',
      );
    }
    return new ToolError(`DevDigest API error ${err.status} ${err.code}: ${err.message}.`);
  }
  const message = err instanceof Error ? err.message : String(err);
  return new ToolError(`Unexpected error in devdigest-mcp: ${message}.`);
}
