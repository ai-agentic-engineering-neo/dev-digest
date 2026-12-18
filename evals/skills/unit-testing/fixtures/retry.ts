export interface RetryOptions {
  retries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  shouldRetry?: (error: unknown) => boolean;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export async function retryWithBackoff<T>(
  task: () => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await task();
    } catch (error) {
      const retryable = options.shouldRetry ? options.shouldRetry(error) : true;
      if (!retryable || attempt >= options.retries) throw error;
      const delayMs = Math.min(options.baseDelayMs * 2 ** attempt, options.maxDelayMs);
      attempt += 1;
      options.onRetry?.(attempt, delayMs, error);
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
