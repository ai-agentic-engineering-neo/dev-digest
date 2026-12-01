import { AppError } from '../../../kernel/errors.js';

export function repoNotCloned(message = 'The repository is not cloned yet'): AppError {
  return new AppError('repo_not_cloned', message);
}

export function noSamples(message = 'No readable source samples in the repository'): AppError {
  return new AppError('conventions_no_samples', message);
}

export function noneVerified(
  message = 'No proposed convention is backed by code from the repository',
): AppError {
  return new AppError('conventions_none_verified', message);
}

export function extractionFailed(
  message = 'Convention extraction failed',
  details?: unknown,
): AppError {
  return new AppError('conventions_extraction_failed', message, details);
}

export function noneAccepted(message = 'No accepted conventions'): AppError {
  return new AppError('conventions_none_accepted', message);
}

export function conventionNotFound(message = 'Convention not found'): AppError {
  return new AppError('convention_not_found', message);
}
