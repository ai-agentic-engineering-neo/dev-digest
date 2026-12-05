/**
 * Logging for devdigest-mcp. stdout carries MCP frames only, so every log line
 * goes to stderr. Nothing in this package writes to stdout.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export function log(level: LogLevel, msg: string, data?: unknown): void {
  const suffix = data === undefined ? '' : ` ${safeJson(data)}`;
  process.stderr.write(`[devdigest-mcp] ${level}: ${msg}${suffix}\n`);
}

function safeJson(data: unknown): string {
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}
