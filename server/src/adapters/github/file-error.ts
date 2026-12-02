/** Largest file `getFileAtRef` returns, in raw bytes. */
export const MAX_FILE_BYTES = 200_000;

/**
 * A path that exists but cannot be returned as text. Kept free of the Octokit
 * import so the mocks (also used by reviewer-core tests) can throw it.
 */
export class GitHubFileError extends Error {
  constructor(public readonly fileProblem: 'too_large' | 'unsupported') {
    super(`GitHub file is ${fileProblem}`);
    this.name = 'GitHubFileError';
  }
}
