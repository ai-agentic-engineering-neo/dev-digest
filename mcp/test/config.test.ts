import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { ToolError, toToolResult } from '../src/errors.js';

describe('loadConfig', () => {
  it('applies defaults when nothing is set', () => {
    expect(loadConfig({})).toEqual({
      apiUrl: 'http://127.0.0.1:3001',
      maxWaitMs: 600_000,
      pollMs: 3_000,
      httpTimeoutMs: 30_000,
    });
  });

  it('parses every override', () => {
    expect(
      loadConfig({
        DEVDIGEST_API_URL: 'http://127.0.0.1:4000/',
        DEVDIGEST_MCP_MAX_WAIT_MS: '120000',
        DEVDIGEST_MCP_POLL_MS: '1000',
        DEVDIGEST_MCP_HTTP_TIMEOUT_MS: '5000',
      }),
    ).toEqual({ apiUrl: 'http://127.0.0.1:4000', maxWaitMs: 120_000, pollMs: 1_000, httpTimeoutMs: 5_000 });
  });

  it.each(['http://localhost:3001', 'http://[::1]:3001', 'https://127.0.0.1:3001'])('accepts loopback %s', (url) => {
    expect(loadConfig({ DEVDIGEST_API_URL: url }).apiUrl).toBe(url);
  });

  it.each(['http://example.com:3001', 'http://10.0.0.5:3001', 'http://127.0.0.1.example.com:3001'])(
    'rejects non-loopback %s',
    (url) => {
      expect(() => loadConfig({ DEVDIGEST_API_URL: url })).toThrow(/DEVDIGEST_API_URL[\s\S]*loopback/);
    },
  );

  it.each(['ftp://127.0.0.1:3001', 'not a url'])('rejects non-http URL %s', (url) => {
    expect(() => loadConfig({ DEVDIGEST_API_URL: url })).toThrow(/DEVDIGEST_API_URL/);
  });

  it('rejects POLL_MS below 1000', () => {
    expect(() => loadConfig({ DEVDIGEST_MCP_POLL_MS: '999' })).toThrow(/DEVDIGEST_MCP_POLL_MS[\s\S]*>= 1000/);
  });

  it('rejects non-numeric and non-positive values, listing every bad variable', () => {
    let message = '';
    try {
      loadConfig({ DEVDIGEST_MCP_MAX_WAIT_MS: 'soon', DEVDIGEST_MCP_HTTP_TIMEOUT_MS: '0' });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toMatch(/DEVDIGEST_MCP_MAX_WAIT_MS/);
    expect(message).toMatch(/DEVDIGEST_MCP_HTTP_TIMEOUT_MS/);
  });

  it('rejects non-integer values', () => {
    expect(() => loadConfig({ DEVDIGEST_MCP_POLL_MS: '1500.5' })).toThrow(/DEVDIGEST_MCP_POLL_MS/);
  });
});

describe('toToolResult', () => {
  it('returns an isError result with error and next in one text block', () => {
    const error = 'Agent x not found.';
    const next = 'Call list_agents for valid names or ids.';
    expect(toToolResult(new ToolError(error, next))).toEqual({
      isError: true,
      content: [{ type: 'text', text: JSON.stringify({ error, next }) }],
    });
  });
});
