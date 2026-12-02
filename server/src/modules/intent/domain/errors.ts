import { AppError } from '../../../kernel/errors.js';

/** The model call failed or its answer did not match the schema. */
export function intentExtractionFailed(): AppError {
  return new AppError('intent_extraction_failed', 'Could not derive the PR intent. Try again.');
}
