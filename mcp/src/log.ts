/** stderr-only logger: stdout is the MCP protocol channel and must stay clean. */
export function log(level: 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>): void {
  process.stderr.write(`${JSON.stringify({ level, msg, ...data })}\n`);
}
