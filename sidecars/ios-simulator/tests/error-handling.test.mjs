import assert from "node:assert/strict";
import test from "node:test";
import {
  AppError,
  ConflictError,
  ErrorCollector,
  ExternalToolError,
  normalizeHttpError,
  NotFoundError,
  ServiceUnavailableError,
  TimeoutError,
  UnauthorizedError,
  ValidationError,
} from "../lib/errors.mjs";
import { CircuitBreaker, CircuitState, Err, Ok, retryAsync, tryResult, withFallback } from "../lib/resilience.mjs";

test("AppError subclasses expose consistent HTTP status, code, and hint", () => {
  const valErr = new ValidationError("Invalid UDID", { details: { udid: "bad" }, hint: "Provide a valid UUID" });
  assert.equal(valErr.statusCode, 400);
  assert.equal(valErr.code, "VALIDATION_ERROR");
  assert.deepEqual(valErr.toJSON(), {
    ok: false,
    error: "Invalid UDID",
    code: "VALIDATION_ERROR",
    recoverable: true,
    hint: "Provide a valid UUID",
    details: { udid: "bad" },
  });

  assert.equal(new UnauthorizedError().statusCode, 401);
  assert.equal(new NotFoundError("Recording", "123").statusCode, 404);
  assert.equal(new ConflictError("Already recording").statusCode, 409);
  assert.equal(new ServiceUnavailableError("Unavailable", { service: "simctl" }).statusCode, 503);
  assert.equal(new TimeoutError("Timed out", { service: "sim-bridge", timeoutMs: 8000 }).statusCode, 504);

  const toolTimeout = new ExternalToolError("simctl timed out", { service: "xcrun", timedOut: true });
  assert.equal(toolTimeout.statusCode, 504);
  assert.equal(toolTimeout.code, "TOOL_TIMEOUT");

  const toolErr = new ExternalToolError("simctl exited 1", { service: "xcrun", exitCode: 1 });
  assert.equal(toolErr.statusCode, 502);
  assert.equal(toolErr.code, "EXTERNAL_TOOL_ERROR");
});

test("ErrorCollector aggregates multiple validation errors", () => {
  const collector = new ErrorCollector();
  collector.throwIfAny(); // no-op when empty

  collector.add(new ValidationError("Missing UDID"));
  collector.add(new ValidationError("Missing action"));
  assert.equal(collector.hasErrors(), true);
  assert.throws(
    () => collector.throwIfAny("Request invalid"),
    (err) => err instanceof ValidationError && err.details?.count === 2
  );
});

test("normalizeHttpError maps known AppError vs unexpected Error cleanly", () => {
  const known = normalizeHttpError(new NotFoundError("Simulator", "abc"));
  assert.equal(known.status, 404);
  assert.equal(known.body.code, "NOT_FOUND");

  const unknown = normalizeHttpError(new Error("boom"), { method: "GET", pathname: "/api/test" });
  assert.equal(unknown.status, 500);
  assert.equal(unknown.body.code, "INTERNAL_ERROR");
  assert.equal(unknown.body.error, "boom");
});

test("Result helpers Ok / Err / tryResult capture values and rejections", async () => {
  assert.deepEqual(Ok(42), { ok: true, value: 42 });
  assert.equal(Err(new Error("fail")).ok, false);

  const okRes = await tryResult(async () => "hello");
  assert.deepEqual(okRes, { ok: true, value: "hello" });

  const errRes = await tryResult(async () => {
    throw new Error("bad");
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.error.message, "bad");
});

test("retryAsync retries transient failures and stops on non-retryable errors", async () => {
  let attempts = 0;
  const val = await retryAsync(
    async () => {
      attempts += 1;
      if (attempts < 3) throw new Error("transient");
      return "recovered";
    },
    { maxAttempts: 3, baseDelayMs: 5 }
  );
  assert.equal(val, "recovered");
  assert.equal(attempts, 3);

  let nonRetryAttempts = 0;
  await assert.rejects(
    () =>
      retryAsync(
        async () => {
          nonRetryAttempts += 1;
          throw new ValidationError("bad input");
        },
        { maxAttempts: 3, baseDelayMs: 5, shouldRetry: (err) => !(err instanceof ValidationError) }
      ),
    ValidationError
  );
  assert.equal(nonRetryAttempts, 1);
});

test("withFallback degrades gracefully when primary fails", async () => {
  const out = await withFallback(
    async () => {
      throw new Error("primary unavailable");
    },
    async () => "fallback-value",
    { label: "test-op", logError: false }
  );
  assert.equal(out, "fallback-value");
});

test("CircuitBreaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED and supports reset()", async () => {
  const breaker = new CircuitBreaker({
    name: "simctl",
    failureThreshold: 2,
    resetTimeoutMs: 30,
    successThreshold: 1,
  });

  assert.equal(breaker.state, CircuitState.CLOSED);

  for (let i = 0; i < 2; i++) {
    await assert.rejects(() =>
      breaker.call(async () => {
        throw new Error("timeout");
      })
    );
  }
  assert.equal(breaker.state, CircuitState.OPEN);

  // Immediately fails fast with ServiceUnavailableError while OPEN
  await assert.rejects(() => breaker.call(async () => "should-not-run"), ServiceUnavailableError);

  // After reset timeout, transitions through HALF_OPEN to CLOSED on success
  await new Promise((r) => setTimeout(r, 40));
  const recovered = await breaker.call(async () => "ok");
  assert.equal(recovered, "ok");
  assert.equal(breaker.state, CircuitState.CLOSED);

  // Manual reset clears open state immediately
  breaker.onFailure();
  breaker.onFailure();
  assert.equal(breaker.state, CircuitState.OPEN);
  breaker.reset();
  assert.equal(breaker.state, CircuitState.CLOSED);
  assert.equal(breaker.failureCount, 0);
});
