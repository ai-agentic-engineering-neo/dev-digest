import { describe, it, expect } from 'vitest';
import { isPublicAddress } from '../src/adapters/http/ssrf-guard.js';

describe('isPublicAddress IPv4 documentation ranges', () => {
  it.each([
    '192.0.2.1', '198.51.100.1', '198.51.100.254', '203.0.113.1', '203.0.113.254',
    '::ffff:198.51.100.7', '::ffff:203.0.113.7', '64:ff9b::cb00:7101', // NAT64 of 203.0.113.1
  ])('%s is not public', (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it.each(['198.51.99.1', '198.51.101.1', '203.0.112.1', '203.0.114.1', '8.8.8.8', '1.1.1.1'])(
    '%s (neighbouring / ordinary) stays public',
    (ip) => {
      expect(isPublicAddress(ip)).toBe(true);
    },
  );

  it.each(['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1'])(
    '%s stays blocked',
    (ip) => {
      expect(isPublicAddress(ip)).toBe(false);
    },
  );
});
