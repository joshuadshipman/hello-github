'use strict';

/**
 * LLM port contract for the omnichannel runtime.
 *
 * @typedef {Object} LlmMessage
 * @property {'system'|'user'|'assistant'} role
 * @property {string} content
 *
 * @typedef {Object} LlmGenerateRequest
 * @property {string} system
 * @property {LlmMessage[]} messages
 * @property {number} maxTokens
 * @property {number} temperature
 * @property {AbortSignal} [signal]
 *
 * @typedef {Object} LlmUsage
 * @property {number} input_tokens
 * @property {number} output_tokens
 *
 * @typedef {Object} LlmGenerateResult
 * @property {string} text
 * @property {LlmUsage} usage
 * @property {string} model
 * @property {string} provider
 * @property {number|null} first_token_ms
 *
 * @typedef {Object} LlmStreamDelta
 * @property {string} delta
 *
 * @typedef {Object} LlmPort
 * @property {(req: LlmGenerateRequest) => Promise<LlmGenerateResult>} generate
 * @property {((req: LlmGenerateRequest) => AsyncIterable<LlmStreamDelta>)} [stream] optional
 */

/** Typed runtime error. `code` is one of the OmniError codes used by the runtime. */
class OmniError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'OmniError';
    this.code = code;
  }
}

const DEFAULT_LATENCY_BUDGET_MS = 50;
const DEFAULT_TIMEOUT_MS = 5000;
const REVENUE_PROVIDERS = Object.freeze(['stripe', 'gumroad', 'twilio']);

/**
 * Throws a VALIDATION_FAILED OmniError unless `llm` satisfies LlmPort.
 * `generate` is required; `stream` is optional but must be a function when present.
 * Rejects arrays and functions masquerading as ports (red-team edge case).
 * @param {unknown} llm
 * @returns {LlmPort}
 */
function assertLlmPort(llm) {
  if (llm === null || typeof llm !== 'object' || Array.isArray(llm)) {
    throw new OmniError('VALIDATION_FAILED', 'LlmPort must be an object');
  }
  let generate, stream;
  try {
    generate = llm.generate;
    stream = llm.stream;
  } catch (error) {
    throw new OmniError('VALIDATION_FAILED', 'LlmPort property access failed: ' + (error && error.message));
  }
  if (typeof generate !== 'function') {
    throw new OmniError('VALIDATION_FAILED', 'LlmPort.generate must be a function');
  }
  if (stream !== undefined && typeof stream !== 'function') {
    throw new OmniError('VALIDATION_FAILED', 'LlmPort.stream must be a function when present');
  }
  return /** @type {LlmPort} */ (llm);
}

/**
 * Throws a VALIDATION_FAILED OmniError unless `result` satisfies LlmGenerateResult.
 * Guards revenue-adjacent callers (checkout confirmations, dispatch receipts) against
 * NaN/negative/missing fields a misbehaving or adversarial provider could return.
 * @param {unknown} result
 * @returns {LlmGenerateResult}
 */
function assertGenerateResult(result) {
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    throw new OmniError('VALIDATION_FAILED', 'LlmGenerateResult must be an object');
  }
  if (typeof result.text !== 'string') {
    throw new OmniError('VALIDATION_FAILED', 'LlmGenerateResult.text must be a string');
  }
  const usage = result.usage;
  if (
    usage === null ||
    typeof usage !== 'object' ||
    !Number.isFinite(usage.input_tokens) ||
    usage.input_tokens < 0 ||
    !Number.isFinite(usage.output_tokens) ||
    usage.output_tokens < 0
  ) {
    throw new OmniError('VALIDATION_FAILED', 'LlmGenerateResult.usage must have non-negative finite token counts');
  }
  if (typeof result.model !== 'string' || !result.model) {
    throw new OmniError('VALIDATION_FAILED', 'LlmGenerateResult.model must be a non-empty string');
  }
  if (typeof result.provider !== 'string' || !result.provider) {
    throw new OmniError('VALIDATION_FAILED', 'LlmGenerateResult.provider must be a non-empty string');
  }
  const ms = result.first_token_ms;
  if (ms !== null && !(typeof ms === 'number' && Number.isFinite(ms) && ms >= 0)) {
    throw new OmniError(
      'VALIDATION_FAILED',
      'LlmGenerateResult.first_token_ms must be null or a non-negative finite number'
    );
  }
  return /** @type {LlmGenerateResult} */ (result);
}

/**
 * Deterministic sub-50ms latency check. `null` first_token_ms (e.g. non-streaming
 * providers that never report one) is treated as budget-compliant by design.
 * @param {LlmGenerateResult} result
 * @param {number} [budgetMs]
 * @returns {boolean}
 */
function checkLatencyBudget(result, budgetMs) {
  const budget = Number.isFinite(budgetMs) ? budgetMs : DEFAULT_LATENCY_BUDGET_MS;
  const ms = result && result.first_token_ms;
  if (ms === null || ms === undefined) return true;
  return typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 && ms <= budget;
}

/**
 * Wraps an LlmPort.generate call so a failure, hang, or malformed result from the
 * model provider can never propagate into a revenue-critical dispatch path (Stripe/
 * Gumroad checkout confirmations, Twilio message dispatch, etc). Never throws and
 * never rejects: resolves to { ok: true, result, withinBudget, channel } on success
 * or { ok: false, reason, error, channel } on any failure.
 * @param {unknown} llm
 * @param {unknown} request
 * @param {{ timeoutMs?: number, budgetMs?: number, channel?: string }} [options]
 */
async function dispatchRevenueSafe(llm, request, options) {
  const opts = options || {};
  const channel = typeof opts.channel === 'string' && opts.channel ? opts.channel : 'unknown';
  try {
    assertLlmPort(llm);
  } catch (error) {
    return { ok: false, reason: 'invalid_port', error, channel };
  }

  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  let timer = null;
  try {
    const timeoutPromise = new Promise((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new OmniError('TIMEOUT', 'LlmPort.generate exceeded dispatch timeout'));
      }, timeoutMs);
    });
    const result = await Promise.race([llm.generate(request), timeoutPromise]);
    assertGenerateResult(result);
    const budgetMs = Number.isFinite(opts.budgetMs) ? opts.budgetMs : DEFAULT_LATENCY_BUDGET_MS;
    return { ok: true, result, withinBudget: checkLatencyBudget(result, budgetMs), channel };
  } catch (error) {
    return { ok: false, reason: 'generate_failed', error, channel };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

module.exports = {
  OmniError,
  assertLlmPort,
  assertGenerateResult,
  checkLatencyBudget,
  dispatchRevenueSafe,
  REVENUE_PROVIDERS,
  DEFAULT_LATENCY_BUDGET_MS,
};
