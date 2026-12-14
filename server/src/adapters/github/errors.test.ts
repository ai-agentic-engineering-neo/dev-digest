import { describe, it, expect } from 'vitest';
import { toWriteError } from './errors.js';

describe('toWriteError', () => {
  it('maps a refused workflow-file push to workflow_scope', () => {
    const err = toWriteError({
      status: 404,
      message: 'refusing to allow a Personal Access Token to create or update workflow',
    });
    // The workflow message wins over the generic 404 → no_access mapping.
    expect(err.kind).toBe('workflow_scope');
  });

  it.each([401, 403, 404])('maps %i to no_access', (status) => {
    // Auth failures mean the token cannot write.
    expect(toWriteError({ status, message: 'Resource not accessible' }).kind).toBe('no_access');
  });

  it('maps 5xx and timeouts to transient', () => {
    // Retryable failures are classified as transient.
    expect(toWriteError({ status: 502, message: 'bad gateway' }).kind).toBe('transient');
    expect(toWriteError({ name: 'TimeoutError', message: 'slow' }).kind).toBe('transient');
  });

  it('maps other failures to permanent', () => {
    // A 422 is not retryable.
    expect(toWriteError({ status: 422, message: 'Validation Failed' }).kind).toBe('permanent');
  });
});
