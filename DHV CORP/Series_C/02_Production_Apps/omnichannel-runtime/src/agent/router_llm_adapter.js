'use strict';

const { OmniError } = require('../errors/omni_error');

const AGENT = 'omnichannel-runtime';
const SERIES = 'C';
const ROLE_LABEL = { user: 'Caller', assistant: 'Agent' };
const TIMEOUT_CODES = new Set(['TIMEOUT', 'ETIMEDOUT', 'ESOCKETTIMEDOUT']);

/**
 * Flatten chat messages into a prompt transcript ending with the agent cue.
 * @param {Array<{role: string, content: string}>} messages
 * @returns {string}
 */
function toPrompt(messages) {
  const lines = messages.map((m) => {
    const label = ROLE_LABEL[m.role];
    if (!label) throw new OmniError('PROVIDER_UNAVAILABLE', `unsupported message role: ${m.role}`);
    return `${label}: ${m.content}`;
  });
  lines.push('Agent:');
  return lines.join('\n');
}

/**
 * Map a router failure onto a typed OmniError.
 * @param {unknown} err
 * @returns {OmniError}
 */
function toOmniError(err) {
  if (err instanceof OmniError) return err;
  const code = err && err.code;
  const message = (err && err.message) || String(err);
  if (TIMEOUT_CODES.has(code) || /timed? ?out/i.test(message)) {
    return new OmniError('TIMEOUT', message, { cause: err });
  }
  return new OmniError('PROVIDER_UNAVAILABLE', message, { cause: err });
}

/**
 * LlmPort adapter over an injected shared LLM router.
 * The router is injected; this module never loads SHARED/llm_router.js itself.
 * @param {{router: {generate: Function}}} deps
 * @returns {{generate: (messages: Array<{role: string, content: string}>, opts?: {system?: string, maxTokens?: number, temperature?: number, allowPaid?: boolean}) => Promise<string>}}
 */
function createRouterLlm({ router } = {}) {
  if (!router || typeof router.generate !== 'function') {
    throw new Error('createRouterLlm requires router.generate');
  }
  return {
    async generate(messages, opts = {}) {
      const request = {
        system: opts.system ?? '',
        prompt: toPrompt(messages),
        maxTokens: opts.maxTokens,
        temperature: opts.temperature,
        allowPaid: opts.allowPaid ?? false,
        agent: AGENT,
        series: SERIES
      };
      try {
        const result = await router.generate(request);
        return typeof result === 'string' ? result : result.text;
      } catch (err) {
        throw toOmniError(err);
      }
    }
  };
}

module.exports = { createRouterLlm, toPrompt, AGENT, SERIES };
