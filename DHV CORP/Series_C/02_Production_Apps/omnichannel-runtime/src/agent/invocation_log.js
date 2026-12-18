'use strict';

/**
 * Model-invocation logger.
 *
 * Wraps an LlmPort so that every `generate` call records:
 *   - one `model_invocations` document (via repos.modelInvocations)
 *   - one `model.invoked` event (via events.emit)
 *
 * The wrapper is transparent: it returns the original result on success and
 * re-throws the original error instance on failure.
 */

const DEFAULT_COST_TABLE = Object.freeze({});

function nowMs(clock) {
  if (clock && typeof clock.now === 'function') {
    const v = clock.now();
    return typeof v === 'number' ? v : new Date(v).getTime();
  }
  if (clock && typeof clock.nowMs === 'function') {
    return clock.nowMs();
  }
  return Date.now();
}

function resolveCost(costTable, provider, model, promptTokens, completionTokens) {
  const table = costTable || DEFAULT_COST_TABLE;
  const providerEntry = table[provider];
  if (!providerEntry) return 0;
  const modelEntry = providerEntry[model];
  if (!modelEntry) return 0;

  let inputPer1k = 0;
  let outputPer1k = 0;

  if (typeof modelEntry === 'number') {
    inputPer1k = modelEntry;
    outputPer1k = modelEntry;
  } else if (modelEntry && typeof modelEntry === 'object') {
    inputPer1k = Number(modelEntry.input) || 0;
    outputPer1k = Number(modelEntry.output) || 0;
  } else {
    return 0;
  }

  const inTokens = Number(promptTokens) || 0;
  const outTokens = Number(completionTokens) || 0;

  const cost = (inTokens / 1000) * inputPer1k + (outTokens / 1000) * outputPer1k;
  return Number.isFinite(cost) ? cost : 0;
}

function extractUsage(result) {
  if (!result || typeof result !== 'object') {
    return { promptTokens: 0, completionTokens: 0 };
  }
  const usage = result.usage || result.usageMetadata || {};
  const promptTokens =
    Number(usage.prompt_tokens ?? usage.promptTokens ?? usage.input_tokens ?? usage.inputTokens) || 0;
  const completionTokens =
    Number(usage.completion_tokens ?? usage.completionTokens ?? usage.output_tokens ?? usage.outputTokens) || 0;
  return { promptTokens, completionTokens };
}

function classifyError(err) {
  if (!err) return 'ERROR';
  const name = String(err.name || '').toLowerCase();
  const code = String(err.code || '').toLowerCase();
  const message = String(err.message || '').toLowerCase();
  if (
    name.includes('timeout') ||
    code.includes('timeout') ||
    code === 'etimedout' ||
    message.includes('timed out') ||
    message.includes('timeout')
  ) {
    return 'TIMEOUT';
  }
  return 'ERROR';
}

function makeInvocationId(ids) {
  if (ids && typeof ids.newId === 'function') {
    return ids.newId();
  }
  if (ids && typeof ids.uuid === 'function') {
    return ids.uuid();
  }
  if (ids && typeof ids.next === 'function') {
    return ids.next();
  }
  return `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function wrapLlmWithLogging(llm, options) {
  const opts = options || {};
  const repos = opts.repos || {};
  const events = opts.events || null;
  const clock = opts.clock || null;
  const ids = opts.ids || null;
  const costTable = opts.costTable || DEFAULT_COST_TABLE;

  const invocationRepo =
    repos.modelInvocations ||
    repos.model_invocations ||
    repos.invocations ||
    null;

  async function persist(doc) {
    if (!invocationRepo) return;
    if (typeof invocationRepo.insert === 'function') {
      await invocationRepo.insert(doc);
    } else if (typeof invocationRepo.create === 'function') {
      await invocationRepo.create(doc);
    } else if (typeof invocationRepo.save === 'function') {
      await invocationRepo.save(doc);
    } else if (typeof invocationRepo.add === 'function') {
      await invocationRepo.add(doc);
    }
  }

  async function emitEvent(event) {
    if (!events) return;
    if (typeof events.emit === 'function') {
      await events.emit(event);
    } else if (typeof events.publish === 'function') {
      await events.publish(event);
    } else if (typeof events.append === 'function') {
      await events.append(event);
    }
  }

  async function generate(request) {
    const invocationId = makeInvocationId(ids);
    const startedAt = nowMs(clock);

    const provider = (request && (request.provider || request.model_provider)) || llm.provider || 'unknown';
    const model = (request && (request.model || request.model_name)) || llm.model || 'unknown';

    let outcome = 'OK';
    let result = null;
    let error = null;

    try {
      result = await llm.generate(request);
      return result;
    } catch (err) {
      error = err;
      outcome = classifyError(err);
      throw err;
    } finally {
      const endedAt = nowMs(clock);
      const latencyMs = endedAt - startedAt;

      const usage = extractUsage(result);
      const cost = resolveCost(costTable, provider, model, usage.promptTokens, usage.completionTokens);

      const doc = {
        invocation_id: invocationId,
        provider,
        model,
        outcome,
        latency_ms: latencyMs,
        cost,
        prompt_tokens: usage.promptTokens,
        completion_tokens: usage.completionTokens,
        created_at: new Date(endedAt).toISOString(),
      };

      if (error) {
        doc.error = {
          name: error.name || 'Error',
          message: error.message || String(error),
          code: error.code || null,
        };
      }

      try {
        await persist(doc);
      } catch (_persistErr) {
        // Logging must never mask the original result/error.
      }

      try {
        await emitEvent({
          type: 'model.invoked',
          name: 'model.invoked',
          payload: {
            invocation_id: invocationId,
            provider,
            model,
            outcome,
            latency_ms: latencyMs,
            cost,
          },
          created_at: doc.created_at,
        });
      } catch (_emitErr) {
        // Logging must never mask the original result/error.
      }
    }
  }

  const wrapped = Object.create(llm);
  wrapped.generate = generate;
  return wrapped;
}

module.exports = {
  wrapLlmWithLogging,
};