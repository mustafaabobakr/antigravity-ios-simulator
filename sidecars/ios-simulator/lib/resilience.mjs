/**
 * Resilience utilities following error-handling-patterns:
 * - Result type (Ok / Err / tryResult)
 * - Exponential backoff retry with jitter (retryAsync)
 * - Circuit Breaker (CLOSED / OPEN / HALF_OPEN) to prevent cascading simctl hangs
 * - Graceful Degradation helper (withFallback)
 */
import { ServiceUnavailableError } from "./errors.mjs";

export function Ok(value) {
  return { ok: true, value };
}

export function Err(error) {
  return { ok: false, error };
}

export async function tryResult(fn) {
  try {
    return Ok(await fn());
  } catch (err) {
    return Err(err instanceof Error ? err : new Error(String(err)));
  }
}

/**
 * Retries an async operation with exponential backoff and small jitter.
 */
export async function retryAsync(
  fn,
  {
    maxAttempts = 3,
    baseDelayMs = 200,
    backoffFactor = 2,
    maxDelayMs = 3000,
    shouldRetry = () => true,
    onRetry = null,
  } = {}
) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 60);
      const delayMs = Math.min(maxDelayMs, Math.round(baseDelayMs * Math.pow(backoffFactor, attempt - 1)) + jitter);
      if (typeof onRetry === "function") {
        await onRetry(err, attempt, delayMs);
      }
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

/**
 * Graceful degradation: tries primary operation and falls back cleanly on failure.
 */
export async function withFallback(primary, fallback, { label = "operation", logError = true } = {}) {
  try {
    return await primary();
  } catch (err) {
    if (logError) {
      console.error(`[fallback] ${label} primary failed (${err?.message || err}); using fallback`);
    }
    return await fallback(err);
  }
}

export const CircuitState = Object.freeze({
  CLOSED: "closed",
  OPEN: "open",
  HALF_OPEN: "half_open",
});

/**
 * Circuit breaker that prevents repeated hangs against an unresponsive local service
 * (such as a wedged macOS CoreDeviceService / CoreSimulator XPC daemon).
 */
export class CircuitBreaker {
  constructor({
    name = "service",
    failureThreshold = 3,
    resetTimeoutMs = 15000,
    successThreshold = 1,
    hint = "Service temporarily unresponsive. Click Repair Services to reset CoreDeviceService.",
  } = {}) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.successThreshold = successThreshold;
    this.hint = hint;
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureAt = 0;
  }

  async call(fn, { countsAsFailure = () => true } = {}) {
    if (this.state === CircuitState.OPEN) {
      const elapsed = Date.now() - this.lastFailureAt;
      if (elapsed >= this.resetTimeoutMs) {
        this.state = CircuitState.HALF_OPEN;
        this.successCount = 0;
      } else {
        const retryInSec = Math.max(1, Math.ceil((this.resetTimeoutMs - elapsed) / 1000));
        throw new ServiceUnavailableError(
          `${this.name} temporarily paused after repeated failures (retrying in ${retryInSec}s)`,
          { service: this.name, hint: this.hint, details: { circuitState: this.state, retryInSec } }
        );
      }
    }

    try {
      const value = await fn();
      this.onSuccess();
      return value;
    } catch (err) {
      if (countsAsFailure(err)) {
        this.onFailure();
      }
      throw err;
    }
  }

  onSuccess() {
    this.failureCount = 0;
    if (this.state === CircuitState.HALF_OPEN) {
      this.successCount += 1;
      if (this.successCount >= this.successThreshold) {
        this.state = CircuitState.CLOSED;
        this.successCount = 0;
      }
    }
  }

  onFailure() {
    this.failureCount += 1;
    this.lastFailureAt = Date.now();
    if (this.state === CircuitState.HALF_OPEN || this.failureCount >= this.failureThreshold) {
      this.state = CircuitState.OPEN;
      this.successCount = 0;
    }
  }

  reset() {
    this.state = CircuitState.CLOSED;
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureAt = 0;
  }

  snapshot() {
    return {
      name: this.name,
      state: this.state,
      failureCount: this.failureCount,
    };
  }
}
