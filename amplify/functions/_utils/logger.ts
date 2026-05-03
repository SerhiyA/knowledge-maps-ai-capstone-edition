/**
 * Thin logging wrapper. Today every level just delegates to `console.*`, which Lambda
 * already wraps with timestamps + request IDs in CloudWatch. The wrapper exists so we
 * have a single switch point if we later want structured JSON, a different sink
 * (DataDog etc.), or a global verbosity gate — without sweeping every call site.
 *
 * Call shape matches `console.*`:  `log.info(message, ...rest)`. Any extra args are
 * passed through unchanged so existing patterns like `log.error('Failed:', err)` work.
 */

const isDebugEnabled = process.env.DEBUG === '1' || process.env.DEBUG === 'true';

export const log = {
  debug: (...args: unknown[]): void => {
    if (isDebugEnabled) console.debug(...args);
  },
  info: (...args: unknown[]): void => {
    console.log(...args);
  },
  warn: (...args: unknown[]): void => {
    console.warn(...args);
  },
  error: (...args: unknown[]): void => {
    console.error(...args);
  },
};
