/**
 * server AC-41: `brief/constants.ts` is ring 0 and cannot import the M3 intent or
 * repo-intel constants, so it mirrors them. This guard fails when they drift.
 */
import { describe, it, expect } from 'vitest';
import * as intent from '../src/modules/intent/index.js';
import { MAX_SIGNATURE_CHARS } from '../src/modules/repo-intel/index.js';
import * as c from '../src/modules/brief/constants.js';

describe('brief input caps', () => {
  it('server AC-41: the mirrored caps equal the M3 intent and repo-intel constants', () => {
    expect(c.M3_MAX_TITLE_CHARS).toBe(intent.MAX_TITLE_CHARS);
    expect(c.M3_MAX_INTENT_TEXT).toBe(intent.MAX_INTENT_TEXT);
    expect(c.M3_MAX_SCOPE_ITEMS).toBe(intent.MAX_SCOPE_ITEMS);
    expect(c.M3_MAX_SCOPE_ITEM_CHARS).toBe(intent.MAX_SCOPE_ITEM_CHARS);
    expect(c.M3_MAX_RISK_AREAS).toBe(intent.MAX_RISK_AREAS);
    expect(c.M3_MAX_RISK_LABEL_CHARS).toBe(intent.MAX_RISK_LABEL_CHARS);
    expect(c.M3_MAX_RISK_PATHS).toBe(intent.MAX_RISK_PATHS);
    expect(c.M3_MAX_RISK_PATH_RAW_CHARS).toBe(intent.MAX_RISK_PATH_RAW_CHARS);
    expect(c.M3_MAX_ISSUES).toBe(intent.MAX_ISSUES);
    expect(c.REPO_INTEL_MAX_SIGNATURE_CHARS).toBe(MAX_SIGNATURE_CHARS);
  });
});
