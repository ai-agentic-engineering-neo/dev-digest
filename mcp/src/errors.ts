import type { CallToolResult } from '@modelcontextprotocol/server';

/** A tool failure worded for the model: what failed (`message`) and what to do next (`next`). */
export class ToolError extends Error {
  readonly next: string;

  constructor(message: string, next: string) {
    super(message);
    this.name = 'ToolError';
    this.next = next;
  }
}

export function toToolResult(err: ToolError): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify({ error: err.message, next: err.next }) }],
  };
}
