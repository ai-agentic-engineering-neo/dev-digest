import { z } from 'zod';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const ApiUrl = z
  .url({ protocol: /^https?$/, error: 'must be an http(s) URL', abort: true })
  .refine((value) => URL.canParse(value) && LOOPBACK_HOSTS.has(new URL(value).hostname), {
    error: 'host must be loopback (127.0.0.1, localhost or [::1]); devdigest-mcp only talks to a local DevDigest API',
  })
  .transform((value) => value.replace(/\/+$/, ''));

const intFromEnv = (fallback: number, min: number) =>
  z.coerce
    .number({ error: 'must be an integer' })
    .int({ error: 'must be an integer' })
    .min(min, { error: `must be >= ${min}` })
    .default(fallback);

const McpConfigSchema = z
  .object({
    DEVDIGEST_API_URL: ApiUrl.default('http://127.0.0.1:3001'),
    DEVDIGEST_MCP_MAX_WAIT_MS: intFromEnv(600_000, 1),
    DEVDIGEST_MCP_POLL_MS: intFromEnv(3_000, 1_000),
    DEVDIGEST_MCP_HTTP_TIMEOUT_MS: intFromEnv(30_000, 1),
  })
  .transform((env) => ({
    apiUrl: env.DEVDIGEST_API_URL,
    maxWaitMs: env.DEVDIGEST_MCP_MAX_WAIT_MS,
    pollMs: env.DEVDIGEST_MCP_POLL_MS,
    httpTimeoutMs: env.DEVDIGEST_MCP_HTTP_TIMEOUT_MS,
  }));

export type McpConfig = z.output<typeof McpConfigSchema>;

/** Parses devdigest-mcp settings from the environment. Throws one Error listing every invalid variable. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  const result = McpConfigSchema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `- ${issue.path.join('.') || 'env'}: ${issue.message}`);
    throw new Error(`Invalid devdigest-mcp configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
