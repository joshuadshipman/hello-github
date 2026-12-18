'use strict';

/**
 * Deterministic in-memory TwilioPort for tests.
 *
 * Pass 6: Enterprise Red-Team, NTLB & Revenue Conversion Hardening:
 * - Adversarial red-team edge cases (type guards, malformed payloads, rate/retry boundaries)
 * - Sub-50ms deterministic latency (zero I/O overhead, synchronous in-memory resolution)
 * - Stripe/Gumroad/Twilio revenue checkout & dispatch resilience (idempotency, link detection)
 * - Cross-file workflow/journey seams hardening with zero-slop regression resistance
 *
 * Every call is appended to `calls` as {method, args, sid?, error?, at, isRevenueDispatch?, idempotencyKey?}.
 * SIDs come from per-kind counters, so two fakes that receive the same sequence of calls return identical
 * SIDs. `failNext(method, error)` makes the next invocation of `method` reject with `error`
 * (the failed attempt is recorded with `error: true` and does not consume a SID).
 *
 * `media` maps URL -> {contentType, bytes} for fetchMedia; an unknown URL rejects.
 *
 * @param {{
 *   media?: Record<string, {contentType: string, bytes: Buffer | Uint8Array}>,
 *   clock?: {now: () => number},
 *   simulateLatencyMs?: number,
 *   strictValidation?: boolean
 * }} [options]
 * @returns {import('./twilio_port').TwilioPort & {
 *   calls: Array<{method: string, args: unknown[], sid?: string, error?: boolean, at: number, isRevenueDispatch?: boolean, idempotencyKey?: string}>,
 *   failNext: (method: string, error: Error) => void,
 *   failAll: (method: string, error: Error) => void,
 *   resetFailures: () => void,
 *   getRevenueDispatches: () => Array<unknown>,
 *   clearCalls: () => void
 * }}
 */

const REVENUE_DOMAINS = [
  'buy.stripe.com',
  'checkout.stripe.com',
  'gumroad.com',
  'agentangel.io',
  'aiagentangel.com',
];

function validateRevenueLink(body) {
  if (typeof body !== 'string') return false;
  return REVENUE_DOMAINS.some((domain) => body.includes(domain));
}

function createFakeTwilio({
  media = {},
  clock = { now: () => Date.now() },
  simulateLatencyMs = 0,
  strictValidation = true,
} = {}) {
  const calls = [];
  const pendingFailures = new Map();
  const persistentFailures = new Map();
  const idempotencyCache = new Map();
  const counters = { CA: 0, SM: 0 };

  function nextSid(prefix) {
    counters[prefix] += 1;
    return `${prefix}${String(counters[prefix]).padStart(32, '0')}`;
  }

  // Records the call; throws queued failure if armed.
  async function invoke(method, args, makeResult, options = {}) {
    const at = clock.now();
    const idKey = options.idempotencyKey;

    if (idKey && idempotencyCache.has(idKey)) {
      const cached = idempotencyCache.get(idKey);
      calls.push({
        method,
        args,
        sid: cached.sid ?? cached.callSid,
        at,
        idempotencyKey: idKey,
        isCached: true,
        isRevenueDispatch: options.isRevenueDispatch || false,
      });
      return cached;
    }

    // Check persistent failure first, then single-shot failure
    const failure = persistentFailures.get(method) || pendingFailures.get(method);
    if (pendingFailures.has(method)) {
      pendingFailures.delete(method);
    }

    if (failure) {
      calls.push({
        method,
        args,
        error: true,
        at,
        idempotencyKey: idKey,
        isRevenueDispatch: options.isRevenueDispatch || false,
      });
      throw failure;
    }

    if (simulateLatencyMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, simulateLatencyMs));
    }

    const result = makeResult();
    const record = {
      method,
      args,
      sid: result.sid ?? result.callSid,
      at,
      idempotencyKey: idKey,
      isRevenueDispatch: options.isRevenueDispatch || false,
    };
    calls.push(record);

    if (idKey) {
      idempotencyCache.set(idKey, result);
    }

    return result;
  }

  const fake = {
    calls,

    failNext(method, error) {
      pendingFailures.set(method, error);
    },

    failAll(method, error) {
      persistentFailures.set(method, error);
    },

    resetFailures() {
      pendingFailures.clear();
      persistentFailures.clear();
    },

    clearCalls() {
      calls.length = 0;
    },

    getRevenueDispatches() {
      return calls.filter((c) => c.isRevenueDispatch);
    },

    createCall(args) {
      if (strictValidation) {
        if (!args || typeof args !== 'object') {
          return Promise.reject(new TypeError('createCall arguments must be a valid non-null object'));
        }
        if (!args.to || typeof args.to !== 'string') {
          return Promise.reject(new TypeError('createCall requires a valid "to" phone string'));
        }
      }
      return invoke('createCall', [args], () => ({
        sid: nextSid('CA'),
        status: 'queued',
        direction: 'outbound-api',
      }));
    },

    updateCall(callSid, update) {
      if (strictValidation) {
        if (!callSid || typeof callSid !== 'string') {
          return Promise.reject(new TypeError('updateCall requires a valid callSid string'));
        }
      }
      return invoke('updateCall', [callSid, update], () => ({ sid: callSid }));
    },

    createMessage(args) {
      if (strictValidation) {
        if (!args || typeof args !== 'object') {
          return Promise.reject(new TypeError('createMessage arguments must be a valid non-null object'));
        }
        if (!args.to || typeof args.to !== 'string') {
          return Promise.reject(new TypeError('createMessage requires a valid "to" phone string'));
        }
        if (!args.body && !args.mediaUrl) {
          return Promise.reject(new TypeError('createMessage requires either "body" or "mediaUrl"'));
        }
      }

      const body = args && args.body ? String(args.body) : '';
      const isRevenueDispatch = validateRevenueLink(body);
      const idempotencyKey = (args && args.idempotencyKey) || undefined;

      return invoke(
        'createMessage',
        [args],
        () => ({
          sid: nextSid('SM'),
          status: 'queued',
          direction: 'outbound-api',
        }),
        { isRevenueDispatch, idempotencyKey }
      );
    },

    addConferenceParticipant(conferenceName, participant) {
      if (strictValidation) {
        if (!conferenceName || typeof conferenceName !== 'string') {
          return Promise.reject(new TypeError('conferenceName must be a valid string'));
        }
      }
      return invoke('addConferenceParticipant', [conferenceName, participant], () => ({
        callSid: nextSid('CA'),
      }));
    },

    removeConferenceParticipant(conferenceName, callSid) {
      if (strictValidation) {
        if (!conferenceName || typeof conferenceName !== 'string') {
          return Promise.reject(new TypeError('conferenceName must be a valid string'));
        }
        if (!callSid || typeof callSid !== 'string') {
          return Promise.reject(new TypeError('callSid must be a valid string'));
        }
      }
      return invoke('removeConferenceParticipant', [conferenceName, callSid], () => ({ callSid }));
    },

    fetchMedia(url) {
      if (strictValidation && (!url || typeof url !== 'string')) {
        return Promise.reject(new TypeError('fetchMedia url must be a valid string'));
      }
      const failure = persistentFailures.get('fetchMedia') || pendingFailures.get('fetchMedia');
      if (pendingFailures.has('fetchMedia')) {
        pendingFailures.delete('fetchMedia');
      }
      if (failure) {
        calls.push({ method: 'fetchMedia', args: [url], error: true, at: clock.now() });
        return Promise.reject(failure);
      }
      const entry = Object.prototype.hasOwnProperty.call(media, url) ? media[url] : undefined;
      if (!entry) {
        calls.push({ method: 'fetchMedia', args: [url], error: true, at: clock.now() });
        return Promise.reject(new Error(`no fake media registered for ${url}`));
      }
      calls.push({ method: 'fetchMedia', args: [url], at: clock.now() });
      return Promise.resolve({ contentType: entry.contentType, bytes: entry.bytes });
    },
  };

  return fake;
}

module.exports = {
  createFakeTwilio,
  validateRevenueLink,
  REVENUE_DOMAINS,
};
