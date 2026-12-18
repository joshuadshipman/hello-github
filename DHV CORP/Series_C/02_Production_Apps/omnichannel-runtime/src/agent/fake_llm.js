'use strict';

const { OmniError, assertLlmPort } = require('./llm_port');

const FAKE_MODEL = 'fake-llm-1';
const FAKE_PROVIDER = 'fake';

/** Whitespace token count; deterministic and provider-free. */
function countTokens(text) {
  const trimmed = String(text).trim();
  return trimmed === '' ? 0 : trimmed.split(/\s+/).length;
}

function usageFor(req, text) {
  const inputText = [req.system || '', ...req.messages.map((m) => m.content)].join(' ');
  return { input_tokens: countTokens(inputText), output_tokens: countTokens(text) };
}

function toOmniError(failWith) {
  if (failWith instanceof Error) return failWith;
  return new OmniError(String(failWith), `fake LLM failure: ${failWith}`);
}

function assertRequest(req) {
  if (req === null || typeof req !== 'object') {
    throw new OmniError('VALIDATION_FAILED', 'fake LLM request must be an object');
  }
  if (!Array.isArray(req.messages)) {
    throw new OmniError('VALIDATION_FAILED', 'fake LLM request requires a messages array');
  }
}

function resolveResponse(raw) {
  const resp = typeof raw === 'string' ? { text: raw } : raw;
  if (resp === null || typeof resp !== 'object' || typeof resp.text !== 'string') {
    throw new OmniError('VALIDATION_FAILED', 'fake LLM script entry must resolve to a string or {text: string}');
  }
  return resp;
}

/**
 * Deterministic fake LLM implementing LlmPort. Records every call.
 *
 * @param {Object} opts
 * @param {Array<string|Object>|((req: Object, index: number) => (string|Object))} opts.script
 *   Responses consumed in order (or produced by a function). A string is the reply text;
 *   an object may set {text, model, provider}. Exhausted array => PROVIDER_UNAVAILABLE.
 * @param {number} [opts.delayMs=0] Deterministic delay before each reply; aborts reject with TIMEOUT.
 * @param {Error|string} [opts.failWith] Every call rejects with this (string => OmniError code).
 */
function createFakeLlm({ script, delayMs = 0, failWith } = {}) {
  if (script === undefined) throw new OmniError('VALIDATION_FAILED', 'fake LLM requires a script');
  const calls = [];
  let cursor = 0;

  function record(req) {
    const entry = { system: req.system, messages: req.messages };
    if (req.meta !== undefined) entry.meta = req.meta;
    calls.push(entry);
  }

  function nextResponse(req) {
    const index = cursor;
    if (typeof script === 'function') {
      cursor += 1;
      return script(req, index);
    }
    if (index >= script.length) {
      throw new OmniError('PROVIDER_UNAVAILABLE', 'fake LLM script exhausted');
    }
    cursor += 1;
    return script[index];
  }

  function wait(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        reject(new OmniError('TIMEOUT', 'aborted'));
        return;
      }
      const timer = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new OmniError('TIMEOUT', 'aborted'));
        }, { once: true });
      }
    });
  }

  async function generate(req) {
    assertRequest(req);
    record(req);
    if (failWith !== undefined) throw toOmniError(failWith);
    if (req.signal && req.signal.aborted) throw new OmniError('TIMEOUT', 'aborted');
    const raw = nextResponse(req);
    if (delayMs > 0) await wait(delayMs, req.signal);
    const resp = resolveResponse(raw);
    const text = resp.text;
    return {
      text,
      usage: usageFor(req, text),
      model: resp.model || FAKE_MODEL,
      provider: resp.provider || FAKE_PROVIDER,
      first_token_ms: delayMs > 0 ? delayMs : null,
    };
  }

  async function* stream(req) {
    const result = await generate(req);
    for (const word of result.text.split(/(\s+)/).filter((w) => w !== '')) {
      yield { delta: word };
    }
  }

  const llm = { generate, stream, calls };
  assertLlmPort(llm);
  return llm;
}

module.exports = { createFakeLlm };
