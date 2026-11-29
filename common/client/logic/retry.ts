// Decides whether a failed request is worth sending again.
import type { ErrorCode } from '../../shared/api.ts';

/**
 * Retryable: no response arrived (network failure or timeout, `status` null), a 5xx, 408 or 429,
 * or the server said `retry`. Everything else is final.
 */
export const isRetryableFailure = (
  status: number | null,
  code: ErrorCode | null
): boolean =>
  status === null ||
  status >= 500 ||
  status === 408 ||
  status === 429 ||
  code === 'retry';
