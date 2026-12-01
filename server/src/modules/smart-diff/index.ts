/**
 * Public API of the smart-diff module for other modules (e.g. prompt-time file
 * filtering). Import from here, never from the module's internals.
 */
export { classifyFile } from './domain.js';
export { SMART_DIFF_ROLE_ORDER } from './constants.js';
export type { SmartDiffService } from './service.js';
