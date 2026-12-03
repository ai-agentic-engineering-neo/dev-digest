import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { capOutput } from '../domain/format.js';
import { redact } from '../domain/redact.js';

export interface ToolResults {
  /** A successful result: text only (the untrusted-data wrapper lives in the text). */
  toolText(text: string): CallToolResult;
  /** A domain error the agent can act on: `isError: true` + the next step. */
  toolError(message: string, nextStep?: string): CallToolResult;
}

/**
 * The only place the MCP result shape is built. Every outgoing text is redacted
 * (home dir, `.devdigest` paths) and capped (cap → redact → cap), so no tool can bypass either.
 */
export function makeResults(opts: { homeDir: string }): ToolResults {
  // Cap first so redact never scans unbounded input; cap again because the
  // placeholders can be longer than the paths they replace (marker survives).
  const clean = (text: string) => capOutput(redact(capOutput(text), opts.homeDir));
  return {
    toolText(text) {
      return { content: [{ type: 'text', text: clean(text) }] };
    },
    toolError(message, nextStep) {
      const text = nextStep ? `${message} ${nextStep}` : message;
      return { isError: true, content: [{ type: 'text', text: clean(text) }] };
    },
  };
}
