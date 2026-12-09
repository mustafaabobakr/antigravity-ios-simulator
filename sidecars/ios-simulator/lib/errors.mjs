/**
 * Typed application error hierarchy following error-handling-patterns:
 * - Fail fast with ValidationError (400)
 * - Preserve context (code, statusCode, details, hint, cause, timestamp)
 * - Distinguish recoverable vs unexpected errors for clean HTTP mapping
 */

export class AppError extends Error {
  constructor(
    message,
    {
      code = "INTERNAL_ERROR",
      statusCode = 500,
      details = undefined,
      hint = undefined,
      recoverable = false,
      cause = undefined,
    } = {}
  ) {
    super(message, cause ? { cause } : undefined);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.hint = hint;
    this.recoverable = recoverable;
    this.timestamp = new Date().toISOString();
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  toJSON() {
    const payload = {
      ok: false,
      error: this.message,
      code: this.code,
      recoverable: this.recoverable,
    };
    if (this.hint) payload.hint = this.hint;
    if (this.details && Object.keys(this.details).length > 0) payload.details = this.details;
    return payload;
  }
}

export class ValidationError extends AppError {
  constructor(message, { details, hint } = {}) {
    super(message, {
      code: "VALIDATION_ERROR",
      statusCode: 400,
      details,
      hint,
      recoverable: true,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized request") {
    super(message, {
      code: "UNAUTHORIZED",
      statusCode: 401,
      recoverable: false,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(resource, id = undefined) {
    super(id ? `${resource} not found` : `${resource} not found`, {
      code: "NOT_FOUND",
      statusCode: 404,
      details: id ? { resource, id } : { resource },
      recoverable: true,
    });
  }
}

export class ConflictError extends AppError {
  constructor(message, { details, hint } = {}) {
    super(message, {
      code: "CONFLICT",
      statusCode: 409,
      details,
      hint,
      recoverable: true,
    });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message, { service, hint, details, cause } = {}) {
    super(message, {
      code: "SERVICE_UNAVAILABLE",
      statusCode: 503,
      details: service ? { service, ...(details || {}) } : details,
      hint,
      recoverable: true,
      cause,
    });
  }
}

export class TimeoutError extends AppError {
  constructor(message, { service, timeoutMs, hint, cause } = {}) {
    super(message, {
      code: "TIMEOUT",
      statusCode: 504,
      details: {
        ...(service ? { service } : {}),
        ...(timeoutMs ? { timeoutMs } : {}),
      },
      hint: hint || "Try clicking Repair Services if CoreDeviceService is unresponsive.",
      recoverable: true,
      cause,
    });
  }
}

export class ExternalToolError extends AppError {
  constructor(message, { service, exitCode, timedOut = false, hint, details, cause } = {}) {
    super(message, {
      code: timedOut ? "TOOL_TIMEOUT" : "EXTERNAL_TOOL_ERROR",
      statusCode: timedOut ? 504 : 502,
      details: {
        ...(service ? { service } : {}),
        ...(exitCode !== undefined && exitCode !== null ? { exitCode } : {}),
        ...(timedOut ? { timedOut: true } : {}),
        ...(details || {}),
      },
      hint,
      recoverable: true,
      cause,
    });
    this.service = service;
    this.exitCode = exitCode;
    this.timedOut = timedOut;
  }
}

/**
 * Aggregates multiple validation/setup errors instead of failing on the first one.
 */
export class ErrorCollector {
  constructor() {
    this.errors = [];
  }

  add(error) {
    this.errors.push(error instanceof Error ? error : new Error(String(error)));
    return this;
  }

  hasErrors() {
    return this.errors.length > 0;
  }

  getErrors() {
    return [...this.errors];
  }

  throwIfAny(summary = "Validation failed") {
    if (this.errors.length === 0) return;
    if (this.errors.length === 1) throw this.errors[0];
    throw new ValidationError(summary, {
      details: {
        count: this.errors.length,
        errors: this.errors.map((e) => e.message),
      },
    });
  }
}

/**
 * Converts any thrown error into a consistent HTTP status + JSON body,
 * logging unexpected (5xx / non-AppError) errors with full context.
 */
export function normalizeHttpError(err, context = {}) {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      console.error(`[error] ${err.code} (${context.method || ""} ${context.pathname || ""}): ${err.message}`, err.details || "");
    }
    return { status: err.statusCode, body: err.toJSON() };
  }
  const msg = err?.message || "Internal server error";
  console.error(`[error] UNHANDLED (${context.method || ""} ${context.pathname || ""}):`, err);
  return {
    status: 500,
    body: {
      ok: false,
      error: msg,
      code: "INTERNAL_ERROR",
      recoverable: false,
    },
  };
}
