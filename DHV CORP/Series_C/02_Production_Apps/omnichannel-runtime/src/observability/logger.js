'use strict';

const LEVELS = Object.freeze({
  info: 30,
  warn: 40,
  error: 50,
});

const DEFAULT_PROFILE = 'production';
const MAX_SERIALIZE_DEPTH = 24;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function serializeError(error, profile, depth) {
  const out = {
    name: typeof error.name === 'string' ? error.name : 'Error',
    message: typeof error.message === 'string' ? error.message : String(error),
  };
  if (error.code !== undefined) {
    out.code = error.code;
  }
  if (error.status !== undefined) {
    out.status = error.status;
  }
  if (error.statusCode !== undefined) {
    out.statusCode = error.statusCode;
  }
  if (profile !== 'production' && typeof error.stack === 'string') {
    out.stack = error.stack;
  }
  if (error.cause !== undefined) {
    out.cause = serializeValue(error.cause, profile, new WeakSet(), depth + 1);
  }
  return out;
}

// Multi-turn adversarial callers can hand numeric fields (price objections,
// mid-sentence digit corrections) as BigInt or non-finite Number. Both break
// JSON.stringify or silently collapse to null, which erodes observability
// exactly when it matters most, so they are tagged instead of dropped.
function serializeValue(value, profile, seen, depth) {
  const level = depth || 0;
  if (value === null || value === undefined) {
    return value;
  }
  if (level > MAX_SERIALIZE_DEPTH) {
    return '[MaxDepth]';
  }
  const type = typeof value;
  if (type === 'number') {
    if (Number.isNaN(value)) {
      return '[NaN]';
    }
    if (!Number.isFinite(value)) {
      return value > 0 ? '[Infinity]' : '[-Infinity]';
    }
    return value;
  }
  if (type === 'bigint') {
    return `${value.toString()}n`;
  }
  if (type === 'string' || type === 'boolean') {
    return value;
  }
  if (type === 'function') {
    return `[Function ${value.name || 'anonymous'}]`;
  }
  if (type === 'symbol') {
    return value.toString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '[InvalidDate]' : value.toISOString();
  }
  if (value instanceof Error) {
    return serializeError(value, profile, level);
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => serializeValue(item, profile, seen, level + 1));
    }
    if (value instanceof Map) {
      const obj = {};
      for (const [key, val] of value.entries()) {
        obj[String(key)] = serializeValue(val, profile, seen, level + 1);
      }
      return obj;
    }
    if (value instanceof Set) {
      return Array.from(value.values()).map((item) => serializeValue(item, profile, seen, level + 1));
    }
    if (isPlainObject(value)) {
      const obj = {};
      for (const key of Object.keys(value)) {
        obj[key] = serializeValue(value[key], profile, seen, level + 1);
      }
      return obj;
    }
    if (typeof value.toJSON === 'function') {
      return serializeValue(value.toJSON(), profile, seen, level + 1);
    }
    return String(value);
  } finally {
    seen.delete(value);
  }
}

function defaultRedact(value) {
  return value;
}

// A persona-driven caller can supply a custom redact() that throws (e.g. a
// regex blowing up on noisy roadside audio transcripts with EN/ES
// code-switched text). A throwing redactor must never take down the logger.
function applyRedaction(redact, value) {
  if (typeof redact !== 'function') {
    return value;
  }
  try {
    return redact(value);
  } catch (err) {
    return { redactionError: err && err.message ? err.message : String(err), original: '[RedactionFailed]' };
  }
}

function normalizeBindings(bindings) {
  if (bindings === null || bindings === undefined) {
    return {};
  }
  if (!isPlainObject(bindings)) {
    return { value: bindings };
  }
  return bindings;
}

function createLogger(options) {
  const opts = options || {};
  const sink = typeof opts.sink === 'function' ? opts.sink : (line) => process.stdout.write(`${line}\n`);
  const clock = typeof opts.clock === 'function' ? opts.clock : () => new Date();
  const redact = typeof opts.redact === 'function' ? opts.redact : defaultRedact;
  const profile = typeof opts.profile === 'string' && opts.profile.length > 0 ? opts.profile : DEFAULT_PROFILE;
  const baseBindings = normalizeBindings(opts.bindings);

  function emit(level, msg, fields, bindings) {
    // A single malformed turn in a long adversarial multi-turn session
    // (interrupted speech, corrupt digit-correction payloads, a flaky sink
    // during a dropped roadside call) must never throw out of the logger
    // and abort the caller's workflow/journey seam.
    try {
      const record = Object.assign({}, bindings, fields);
      record.ts = clock().toISOString();
      record.level = level;
      record.msg = typeof msg === 'string' ? msg : String(msg);
      const serialized = serializeValue(record, profile, new WeakSet(), 0);
      const redacted = applyRedaction(redact, serialized);
      const line = JSON.stringify(redacted);
      sink(typeof line === 'string' ? line : JSON.stringify({ level, msg: record.msg, ts: record.ts }));
    } catch (err) {
      try {
        sink(JSON.stringify({
          level: 'error',
          msg: 'logger_emit_failed',
          originalLevel: level,
          error: err && err.message ? err.message : String(err),
          ts: clock().toISOString(),
        }));
      } catch (_fallbackErr) {
        // Sink itself is broken; swallow rather than crash the caller.
      }
    }
  }

  function makeLogger(bindings) {
    const logger = {
      info(msg, fields) {
        emit('info', msg, fields, bindings);
      },
      warn(msg, fields) {
        emit('warn', msg, fields, bindings);
      },
      error(msg, fields) {
        emit('error', msg, fields, bindings);
      },
      child(childBindings) {
        const merged = Object.assign({}, bindings, normalizeBindings(childBindings));
        return makeLogger(merged);
      },
    };
    return logger;
  }

  return makeLogger(baseBindings);
}

module.exports = {
  createLogger,
  LEVELS,
};
