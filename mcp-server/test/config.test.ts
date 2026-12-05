import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('uses the local API and a 120 s run timeout by default', () => {
    expect(loadConfig({})).toEqual({
      apiUrl: 'http://127.0.0.1:3001',
      runTimeoutMs: 120_000,
      pollIntervalMs: 2000,
      requestTimeoutMs: 30_000,
    });
  });

  it('rejects a non-loopback API URL, naming the variable', () => {
    expect(() => loadConfig({ DEVDIGEST_API_URL: 'http://example.com:3001' })).toThrow(
      /DEVDIGEST_API_URL/,
    );
  });

  it('names the variable for a malformed API URL', () => {
    expect(() => loadConfig({ DEVDIGEST_API_URL: 'not a url' })).toThrow(/DEVDIGEST_API_URL/);
  });

  it('rejects an API URL with a query string, which would break every request path', () => {
    expect(() => loadConfig({ DEVDIGEST_API_URL: 'http://127.0.0.1:3001/?debug=1' })).toThrow(/DEVDIGEST_API_URL/);
  });
});
