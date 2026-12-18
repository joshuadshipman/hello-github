// RT/src/agent/tool_loop.js
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_TOOL_CALLS_PER_TURN = 3;

function nowIso() {
  return new Date().toISOString();
}

function safeJsonParse(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value);
  } catch (err) {
    return null;
  }
}

function extractJsonObject(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const direct = safeJsonParse(trimmed);
  if (direct && typeof direct === 'object') return direct;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    const parsed = safeJsonParse(fenced[1].trim());
    if (parsed && typeof parsed === 'object') return parsed;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const parsed = safeJsonParse(trimmed.slice(firstBrace, lastBrace + 1));
    if (parsed && typeof parsed === 'object') return parsed;
  }

  return null;
}

function normalizeToolDescriptor(descriptor) {
  if (!descriptor || typeof descriptor !== 'object') return null;
  const name = descriptor.name || descriptor.tool || descriptor.id;
  if (!name || typeof name !== 'string') return null;
  return {
    name,
    description: descriptor.description || '',
    inputSchema: descriptor.inputSchema || descriptor.input_schema || descriptor.schema || null,
    enabled: descriptor.enabled !== false,
    raw: descriptor,
  };
}

function buildToolRegistry(hooks) {
  const registry = new Map();
  const tools = hooks && hooks.tools;

  if (Array.isArray(tools)) {
    for (const entry of tools) {
      const normalized = normalizeToolDescriptor(entry);
      if (normalized) registry.set(normalized.name, normalized);
    }
    return registry;
  }

  if (tools && typeof tools === 'object') {
    for (const key of Object.keys(tools)) {
      const entry = tools[key];
      const normalized = normalizeToolDescriptor(
        entry && typeof entry === 'object' ? Object.assign({ name: key }, entry) : { name: key }
      );
      if (normalized) registry.set(normalized.name, normalized);
    }
  }

  return registry;
}

function validateAgainstSchema(input, schema) {
  if (!schema || typeof schema !== 'object') return { valid: true, errors: [] };

  const errors = [];
  const type = schema.type;

  if (type === 'object' || schema.properties) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      errors.push('input must be an object');
      return { valid: false, errors };
    }

    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) {
      if (!Object.prototype.hasOwnProperty.call(input, key)) {
        errors.push(`missing required property: ${key}`);
      }
    }

    const properties = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    for (const key of Object.keys(properties)) {
      if (!Object.prototype.hasOwnProperty.call(input, key)) continue;
      const propSchema = properties[key];
      if (!propSchema || typeof propSchema !== 'object') continue;
      const expected = propSchema.type;
      const value = input[key];
      if (expected === 'string' && typeof value !== 'string') {
        errors.push(`property ${key} must be a string`);
      } else if (expected === 'number' && typeof value !== 'number') {
        errors.push(`property ${key} must be a number`);
      } else if (expected === 'boolean' && typeof value !== 'boolean') {
        errors.push(`property ${key} must be a boolean`);
      } else if (expected === 'array' && !Array.isArray(value)) {
        errors.push(`property ${key} must be an array`);
      } else if (expected === 'object' && (value === null || typeof value !== 'object' || Array.isArray(value))) {
        errors.push(`property ${key} must be an object`);
      }
    }

    if (schema.additionalProperties === false) {
      for (const key of Object.keys(input)) {
        if (!Object.prototype.hasOwnProperty.call(properties, key)) {
          errors.push(`unexpected property: ${key}`);
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  if (type === 'string' && typeof input !== 'string') {
    errors.push('input must be a string');
  } else if (type === 'number' && typeof input !== 'number') {
    errors.push('input must be a number');
  } else if (type === 'boolean' && typeof input !== 'boolean') {
    errors.push('input must be a boolean');
  } else if (type === 'array' && !Array.isArray(input)) {
    errors.push('input must be an array');
  }

  return { valid: errors.length === 0, errors };
}

function summarizeReceipt(result) {
  if (!result || typeof result !== 'object') {
    return { outcome: 'unknown', external_ref: null };
  }

  const outcome =
    result.outcome ||
    result.status ||
    result.state ||
    (result.ok === true ? 'success' : result.ok === false ? 'failure' : 'unknown');

  const externalRef =
    result.external_ref ||
    result.externalRef ||
    result.reference ||
    result.ref ||
    (result.receipt && (result.receipt.external_ref || result.receipt.externalRef)) ||
    null;

  return {
    outcome: String(outcome),
    external_ref: externalRef === undefined ? null : externalRef,
  };
}

function isPendingOutcome(outcome) {
  if (!outcome) return false;
  const normalized = String(outcome).toUpperCase();
  return (
    normalized === 'APPROVAL' ||
    normalized === 'APPROVAL_PENDING' ||
    normalized === 'PENDING_APPROVAL' ||
    normalized === 'CONFIRM' ||
    normalized === 'CONFIRMATION' ||
    normalized === 'CONFIRM_PENDING' ||
    normalized === 'PENDING_CONFIRMATION' ||
    normalized === 'PENDING'
  );
}

function buildConfirmationPrompt(toolName, receipt) {
  const ref = receipt && receipt.external_ref ? ` (ref: ${receipt.external_ref})` : '';
  return `Action "${toolName}" requires confirmation before it can complete${ref}. Please confirm to proceed.`;
}

function makeFinding(code, message, details) {
  return {
    code,
    message,
    details: details || {},
    at: nowIso(),
  };
}

function writeReceipt(receiptPath, payload) {
  if (!receiptPath) return;
  try {
    const dir = path.dirname(receiptPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(receiptPath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    // Receipt persistence must never break the tool loop.
  }
}

function resolveExecutor(hooks) {
  if (!hooks) return null;
  if (typeof hooks.executeTool === 'function') return hooks.executeTool.bind(hooks);
  if (typeof hooks.execute === 'function') return hooks.execute.bind(hooks);
  if (hooks.executor && typeof hooks.executor.execute === 'function') {
    return hooks.executor.execute.bind(hooks.executor);
  }
  if (hooks.executor && typeof hooks.executor.run === 'function') {
    return hooks.executor.run.bind(hooks.executor);
  }
  return null;
}

function resolveGenerate(hooks) {
  if (!hooks) return null;
  if (typeof hooks.generate === 'function') return hooks.generate.bind(hooks);
  if (typeof hooks.llm === 'function') return hooks.llm.bind(hooks);
  if (hooks.llm && typeof hooks.llm.generate === 'function') {
    return hooks.llm.generate.bind(hooks.llm);
  }
  if (hooks.model && typeof hooks.model.generate === 'function') {
    return hooks.model.generate.bind(hooks.model);
  }
  return null;
}

async function runToolLoop(options) {
  const opts = options || {};
  const hooks = opts.hooks || {};
  const receiptPath =
    opts.receiptPath ||
    (hooks.receiptPath ? hooks.receiptPath : null) ||
    'data/orchestrator/receipts/OMNI-ACT-028.json';

  const registry = buildToolRegistry(hooks);
  const executor = resolveExecutor(hooks);
  const generate = resolveGenerate(hooks);

  const findings = [];
  const toolCalls = [];
  const messages = Array.isArray(opts.messages) ? opts.messages.slice() : [];
  const maxToolCalls =
    typeof opts.maxToolCalls === 'number' && opts.maxToolCalls > 0
      ? opts.maxToolCalls
      : MAX_TOOL_CALLS_PER_TURN;

  const runId = opts.runId || crypto.randomUUID();
  const startedAt = nowIso();

  let finalText = '';
  let confirmationPrompt = null;
  let toolCallCount = 0;
  let turn = 0;

  if (typeof generate !== 'function') {
    const finding = makeFinding('missing_generator', 'No LLM generate function was provided to the tool loop.');
    findings.push(finding);
    const receipt = {
      id: 'OMNI-ACT-028',
      run_id: runId,
      started_at: startedAt,
      finished_at: nowIso(),
      status: 'error',
      outcome: 'error',
      external_ref: null,
      tool_calls: toolCalls,
      findings,
      final_text: '',
      confirmation_prompt: null,
    };
    writeReceipt(receiptPath, receipt);
    return receipt;
  }

  while (toolCallCount < maxToolCalls) {
    turn += 1;

    let modelOutput;
    try {
      modelOutput = await generate({
        messages,
        tools: Array.from(registry.values()).map((entry) => ({
          name: entry.name,
          description: entry.description,
          input_schema: entry.inputSchema,
        })),
        turn,
        runId,
      });
    } catch (err) {
      findings.push(
        makeFinding('generation_error', 'The model generation call failed.', {
          error: err && err.message ? err.message : String(err),
        })
      );
      break;
    }

    const text =
      typeof modelOutput === 'string'
        ? modelOutput
        : modelOutput && typeof modelOutput.text === 'string'
        ? modelOutput.text
        : modelOutput && typeof modelOutput.content === 'string'
        ? modelOutput.content
        : '';

    const parsed = extractJsonObject(text);

    if (!parsed || !parsed.tool) {
      finalText = text;
      break;
    }

    const toolName = parsed.tool;
    const toolInput = parsed.input === undefined ? {} : parsed.input;

    const descriptor = registry.get(toolName);

    if (!descriptor) {
      findings.push(
        makeFinding('unknown_tool', `Model requested an unknown tool: ${toolName}`, {
          tool: toolName,
          input: toolInput,
        })
      );
      messages.push({ role: 'assistant', content: text });
      messages.push({
        role: 'system',
        content: `Tool "${toolName}" is not available. Choose from the enabled tools or produce a final answer.`,
      });
      continue;
    }

    if (descriptor.enabled === false) {
      findings.push(
        makeFinding('disabled_tool', `Model requested a disabled tool: ${toolName}`, {
          tool: toolName,
          input: toolInput,
        })
      );
      messages.push({ role: 'assistant', content: text });
      messages.push({
        role: 'system',
        content: `Tool "${toolName}" is disabled for this tenant. Choose another tool or produce a final answer.`,
      });
      continue;
    }

    const validation = validateAgainstSchema(toolInput, descriptor.inputSchema);
    if (!validation.valid) {
      findings.push(
        makeFinding('invalid_tool_input', `Tool "${toolName}" received invalid input.`, {
          tool: toolName,
          input: toolInput,
          errors: validation.errors,
        })
      );
      messages.push({ role: 'assistant', content: text });
      messages.push({
        role: 'system',
        content: `Tool "${toolName}" input failed schema validation: ${validation.errors.join('; ')}.`,
      });
      continue;
    }

    if (typeof executor !== 'function') {
      findings.push(
        makeFinding('missing_executor', 'No tool executor was provided to the tool loop.', {
          tool: toolName,
        })
      );
      break;
    }

    let executionResult;
    try {
      executionResult = await executor({
        tool: toolName,
        input: toolInput,
        descriptor: descriptor.raw,
        runId,
        turn,
      });
    } catch (err) {
      executionResult = {
        outcome: 'error',
        external_ref: null,
        error: err && err.message ? err.message : String(err),
      };
      findings.push(
        makeFinding('execution_error', `Tool "${toolName}" execution threw an error.`, {
          tool: toolName,
          error: executionResult.error,
        })
      );
    }

    const receiptSummary = summarizeReceipt(executionResult);
    toolCallCount += 1;

    toolCalls.push({
      tool: toolName,
      input: toolInput,
      outcome: receiptSummary.outcome,
      external_ref: receiptSummary.external_ref,
      at: nowIso(),
    });

    messages.push({ role: 'assistant', content: text });
    messages.push({
      role: 'tool',
      name: toolName,
      content: JSON.stringify({
        outcome: receiptSummary.outcome,
        external_ref: receiptSummary.external_ref,
      }),
    });

    if (isPendingOutcome(receiptSummary.outcome)) {
      confirmationPrompt = buildConfirmationPrompt(toolName, receiptSummary);
      finalText = confirmationPrompt;
      break;
    }
  }

  if (toolCallCount >= maxToolCalls && !finalText && !confirmationPrompt) {
    findings.push(
      makeFinding('max_tool_calls_reached', `Reached the maximum of ${maxToolCalls} tool calls for this turn.`, {
        max_tool_calls: maxToolCalls,
      })
    );
  }

  const status = confirmationPrompt ? 'pending_confirmation' : findings.some((f) => f.code === 'execution_error' || f.code === 'generation_error' || f.code === 'missing_generator' || f.code === 'missing_executor') ? 'error' : 'completed';

  const receipt = {
    id: 'OMNI-ACT-028',
    run_id: runId,
    started_at: startedAt,
    finished_at: nowIso(),
    status,
    outcome: confirmationPrompt ? 'pending_confirmation' : status,
    external_ref: toolCalls.length ? toolCalls[toolCalls.length - 1].external_ref : null,
    tool_calls: toolCalls,
    findings,
    final_text: finalText,
    confirmation_prompt: confirmationPrompt,
  };

  writeReceipt(receiptPath, receipt);

  return receipt;
}

module.exports = {
  runToolLoop,
  buildToolRegistry,
  validateAgainstSchema,
  summarizeReceipt,
  isPendingOutcome,
  buildConfirmationPrompt,
  extractJsonObject,
  MAX_TOOL_CALLS_PER_TURN,
};