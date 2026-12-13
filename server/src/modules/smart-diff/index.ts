/**
 * Public surface of the smart-diff module (M3). `classifyFile` is pure: it can
 * be imported with no HTTP or DB (a later lesson uses it as a filter before
 * prompt assembly).
 */
export { classifyFile, latestReviewPerAgent } from './domain.js';
