'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_RATES_PATH = path.resolve(__dirname, '..', '..', 'config', 'cost_rates.example.json');

const DEFAULT_RATES = {
  version: 'EXAMPLE',
  currency: 'USD',
  voice: {
    per_minute_usd: 0.013
  },
  sms: {
    per_segment_usd: 0.0079
  },
  llm: {
    per_1k_tokens_usd: {
      default: 0.002,
      'gpt-4o': 0.005,
      'gpt-4o-mini': 0.00015,
      'claude-3-5-sonnet': 0.003,
      'deepseek-chat': 0.00027,
      'llama-3.1-70b': 0.00059
    }
  },
  tts: {
    per_character_usd: 0.000015
  },
  stt: {
    per_minute_usd: 0.006
  }
};

let cachedRates = null;
let cachedRatesPath = null;

function loadRates(ratesPath) {
  const resolved = ratesPath ? path.resolve(ratesPath) : DEFAULT_RATES_PATH;
  if (cachedRates && cachedRatesPath === resolved) {
    return cachedRates;
  }
  let rates = DEFAULT_RATES;
  try {
    if (fs.existsSync(resolved)) {
      const raw = fs.readFileSync(resolved, 'utf8');
      const parsed = JSON.parse(raw);
      rates = mergeRates(DEFAULT_RATES, parsed);
    }
  } catch (err) {
    rates = DEFAULT_RATES;
  }
  cachedRates = rates;
  cachedRatesPath = resolved;
  return rates;
}

function mergeRates(base, override) {
  if (!override || typeof override !== 'object') {
    return base;
  }
  const out = Object.assign({}, base);
  for (const key of Object.keys(override)) {
    const value = override[key];
    if (value && typeof value === 'object' && !Array.isArray(value) && base[key] && typeof base[key] === 'object') {
      out[key] = mergeRates(base[key], value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function resetRatesCache() {
  cachedRates = null;
  cachedRatesPath = null;
}

function toNumber(value, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeModel(model) {
  if (!model || typeof model !== 'string') {
    return 'default';
  }
  return model.trim().toLowerCase();
}

function llmRateForModel(rates, model) {
  const table = (rates.llm && rates.llm.per_1k_tokens_usd) || {};
  const key = normalizeModel(model);
  if (Object.prototype.hasOwnProperty.call(table, key)) {
    return toNumber(table[key], toNumber(table.default, 0));
  }
  for (const candidate of Object.keys(table)) {
    if (candidate !== 'default' && key.indexOf(candidate) !== -1) {
      return toNumber(table[candidate], toNumber(table.default, 0));
    }
  }
  return toNumber(table.default, 0);
}

function extractTokens(invocation) {
  if (!invocation || typeof invocation !== 'object') {
    return { input: 0, output: 0, total: 0 };
  }
  const usage = invocation.usage || invocation.tokens || {};
  const input = toNumber(
    usage.input_tokens != null ? usage.input_tokens : usage.prompt_tokens != null ? usage.prompt_tokens : usage.input,
    0
  );
  const output = toNumber(
    usage.output_tokens != null ? usage.output_tokens : usage.completion_tokens != null ? usage.completion_tokens : usage.output,
    0
  );
  const total = toNumber(usage.total_tokens != null ? usage.total_tokens : usage.total, input + output);
  return { input, output, total };
}

function extractDurationMinutes(event) {
  if (!event || typeof event !== 'object') {
    return 0;
  }
  if (event.duration_minutes != null) {
    return toNumber(event.duration_minutes, 0);
  }
  if (event.duration_seconds != null) {
    return toNumber(event.duration_seconds, 0) / 60;
  }
  if (event.duration_ms != null) {
    return toNumber(event.duration_ms, 0) / 60000;
  }
  if (event.started_at && event.ended_at) {
    const start = Date.parse(event.started_at);
    const end = Date.parse(event.ended_at);
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      return (end - start) / 60000;
    }
  }
  return 0;
}

function extractSegments(event) {
  if (!event || typeof event !== 'object') {
    return 0;
  }
  if (event.segments != null) {
    return toNumber(event.segments, 0);
  }
  if (event.segment_count != null) {
    return toNumber(event.segment_count, 0);
  }
  if (event.body != null) {
    const length = String(event.body).length;
    return Math.max(1, Math.ceil(length / 160));
  }
  return 0;
}

function extractCharacters(event) {
  if (!event || typeof event !== 'object') {
    return 0;
  }
  if (event.characters != null) {
    return toNumber(event.characters, 0);
  }
  if (event.character_count != null) {
    return toNumber(event.character_count, 0);
  }
  if (event.text != null) {
    return String(event.text).length;
  }
  return 0;
}

function classifyEvent(event) {
  if (!event || typeof event !== 'object') {
    return 'unknown';
  }
  const type = String(event.type || event.event_type || event.kind || '').toLowerCase();
  if (type.indexOf('model') !== -1 || type.indexOf('llm') !== -1 || type.indexOf('completion') !== -1) {
    return 'llm';
  }
  if (type.indexOf('sms') !== -1 || type.indexOf('message') !== -1) {
    return 'sms';
  }
  if (type.indexOf('tts') !== -1 || type.indexOf('speech_synthesis') !== -1) {
    return 'tts';
  }
  if (type.indexOf('stt') !== -1 || type.indexOf('transcription') !== -1 || type.indexOf('speech_recognition') !== -1) {
    return 'stt';
  }
  if (type.indexOf('voice') !== -1 || type.indexOf('call') !== -1 || type.indexOf('audio') !== -1) {
    return 'voice';
  }
  return 'unknown';
}

function costForEvent(event, rates) {
  const kind = classifyEvent(event);
  switch (kind) {
    case 'llm': {
      const tokens = extractTokens(event);
      const rate = llmRateForModel(rates, event.model || event.model_name);
      return (tokens.total / 1000) * rate;
    }
    case 'sms': {
      const segments = extractSegments(event);
      return segments * toNumber(rates.sms && rates.sms.per_segment_usd, 0);
    }
    case 'tts': {
      const characters = extractCharacters(event);
      return characters * toNumber(rates.tts && rates.tts.per_character_usd, 0);
    }
    case 'stt': {
      const minutes = extractDurationMinutes(event);
      return minutes * toNumber(rates.stt && rates.stt.per_minute_usd, 0);
    }
    case 'voice': {
      const minutes = extractDurationMinutes(event);
      return minutes * toNumber(rates.voice && rates.voice.per_minute_usd, 0);
    }
    default:
      return 0;
  }
}

function collectEvents(conversation) {
  if (!conversation || typeof conversation !== 'object') {
    return [];
  }
  const events = [];
  if (Array.isArray(conversation.events)) {
    for (const event of conversation.events) {
      events.push(event);
    }
  }
  if (Array.isArray(conversation.model_invocations)) {
    for (const invocation of conversation.model_invocations) {
      events.push(Object.assign({ type: 'model_invocation' }, invocation));
    }
  }
  if (Array.isArray(conversation.channel_usage)) {
    for (const usage of conversation.channel_usage) {
      events.push(usage);
    }
  }
  return events;
}

function costForConversation(tenantCtx, conversationId, options) {
  const opts = options || {};
  const rates = loadRates(opts.ratesPath || (tenantCtx && tenantCtx.ratesPath));
  const conversation = opts.conversation || (tenantCtx && tenantCtx.conversation) || null;
  const events = collectEvents(conversation);
  let total = 0;
  const breakdown = {
    llm: 0,
    sms: 0,
    tts: 0,
    stt: 0,
    voice: 0,
    unknown: 0
  };
  for (const event of events) {
    const kind = classifyEvent(event);
    const cost = costForEvent(event, rates);
    total += cost;
    if (Object.prototype.hasOwnProperty.call(breakdown, kind)) {
      breakdown[kind] += cost;
    } else {
      breakdown.unknown += cost;
    }
  }
  return {
    tenant_id: tenantCtx && tenantCtx.tenant_id ? tenantCtx.tenant_id : null,
    conversation_id: conversationId != null ? conversationId : conversation && conversation.id != null ? conversation.id : null,
    currency: rates.currency || 'USD',
    rates_version: rates.version || 'EXAMPLE',
    total_usd: total,
    breakdown_usd: breakdown,
    event_count: events.length
  };
}

function observeCostPerConversation(histogram, tenantCtx, conversationId, options) {
  const result = costForConversation(tenantCtx, conversationId, options);
  if (histogram && typeof histogram.observe === 'function') {
    histogram.observe(
      {
        tenant_id: result.tenant_id || 'unknown',
        currency: result.currency,
        rates_version: result.rates_version
      },
      result.total_usd
    );
  }
  return result;
}

module.exports = {
  DEFAULT_RATES,
  DEFAULT_RATES_PATH,
  loadRates,
  resetRatesCache,
  mergeRates,
  classifyEvent,
  costForEvent,
  costForConversation,
  observeCostPerConversation,
  llmRateForModel,
  extractTokens,
  extractDurationMinutes,
  extractSegments,
  extractCharacters
};