import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ApiHttpError, ApiShapeError, ApiUnreachableError } from '../api/client.js';
import type { ToolResults } from './result.js';

export interface ErrorContext {
  apiUrl: string;
  results: ToolResults;
  /** What a 404 means for this call, with the next step. */
  notFound?: { message: string; nextStep: string };
}

/** Map an API-layer error to an `isError` tool result that names the next step. */
export function mapApiError(err: unknown, ctx: ErrorContext): CallToolResult {
  const { results } = ctx;
  if (err instanceof ApiUnreachableError) {
    return results.toolError(
      `DevDigest API is not reachable at ${ctx.apiUrl}.`,
      'Start it with ./scripts/dev.sh (or `pnpm dev` in server/), or set DEVDIGEST_API_URL.',
    );
  }
  if (err instanceof ApiHttpError) {
    if (err.status === 429) {
      return results.toolError(
        'DevDigest rate limit hit (review runs: 10/min).',
        'Wait ~60 s and retry, or call get_findings(run_id) for an existing run.',
      );
    }
    if (err.status === 403 && err.code === 'forbidden_host') {
      return results.toolError('API rejected host.', 'Add it to API_ALLOWED_HOSTS or use 127.0.0.1.');
    }
    if (err.status === 404 && ctx.notFound) {
      return results.toolError(ctx.notFound.message, ctx.notFound.nextStep);
    }
    if (err.status >= 500) {
      return results.toolError(
        `DevDigest API error ${err.code}: ${err.message}.`,
        'Check the API logs and retry once.',
      );
    }
    return results.toolError(
      `DevDigest API rejected the request (${err.code}): ${err.message}.`,
      'Check the arguments and retry.',
    );
  }
  if (err instanceof ApiShapeError) {
    return results.toolError(
      `Unexpected response from DevDigest API (${err.path}).`,
      'Rebuild the MCP server (cd mcp && npm run build) to match the API version.',
    );
  }
  const message = err instanceof Error ? err.message : 'unknown error';
  return results.toolError(`devdigest-mcp failed: ${message}.`, 'Retry once; if it persists, check the MCP server stderr.');
}
