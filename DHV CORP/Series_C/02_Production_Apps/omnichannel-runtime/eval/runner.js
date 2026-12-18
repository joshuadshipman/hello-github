'use strict';

const fs = require('fs');
const path = require('path');

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepClone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(deepClone);
  const out = {};
  for (const key of Object.keys(value)) out[key] = deepClone(value[key]);
  return out;
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

function createFixedClock(startIso) {
  let current = startIso ? new Date(startIso).getTime() : Date.parse('2026-01-01T00:00:00.000Z');
  if (!Number.isFinite(current)) current = Date.parse('2026-01-01T00:00:00.000Z');
  return {
    now() {
      return new Date(current);
    },
    nowIso() {
      return new Date(current).toISOString();
    },
    advance(ms) {
      current += Number(ms) || 0;
      return new Date(current);
    },
    set(iso) {
      const t = new Date(iso).getTime();
      if (Number.isFinite(t)) current = t;
      return new Date(current);
    },
  };
}

function createMemoryRepo(seed) {
  const store = new Map();
  if (seed && typeof seed === 'object') {
    for (const key of Object.keys(seed)) store.set(key, deepClone(seed[key]));
  }
  return {
    async get(id) {
      return store.has(id) ? deepClone(store.get(id)) : null;
    },
    async put(id, value) {
      store.set(id, deepClone(value));
      return deepClone(value);
    },
    async delete(id) {
      return store.delete(id);
    },
    async list() {
      return Array.from(store.keys()).sort();
    },
    async all() {
      const out = {};
      for (const key of Array.from(store.keys()).sort()) out[key] = deepClone(store.get(key));
      return out;
    },
    _raw() {
      return store;
    },
  };
}

function createFakeLlm(llmScript) {
  const script = Array.isArray(llmScript) ? llmScript.slice() : [];
  let index = 0;
  return {
    async complete(input) {
      if (index < script.length) {
        const entry = script[index++];
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object') return deepClone(entry);
        return String(entry);
      }
      return '';
    },
    async generate(input) {
      return this.complete(input);
    },
    async chat(input) {
      return this.complete(input);
    },
    _remaining() {
      return script.length - index;
    },
  };
}

function createFakeTwilio() {
  const sent = [];
  return {
    async send(to, body, options) {
      const message = { to, body, options: options ? deepClone(options) : undefined };
      sent.push(message);
      return { sid: 'SM' + String(sent.length).padStart(6, '0'), status: 'queued', ...message };
    },
    async messagesCreate(params) {
      return this.send(params && params.to, params && params.body, params && params.options);
    },
    sent() {
      return sent.map(deepClone);
    },
  };
}

function createFakeSor(seed) {
  const records = new Map();
  if (seed && typeof seed === 'object') {
    for (const key of Object.keys(seed)) records.set(key, deepClone(seed[key]));
  }
  return {
    async lookup(id) {
      return records.has(id) ? deepClone(records.get(id)) : null;
    },
    async upsert(id, value) {
      records.set(id, deepClone(value));
      return deepClone(value);
    },
    async query(criteria) {
      const out = [];
      for (const key of Array.from(records.keys()).sort()) {
        const value = records.get(key);
        if (!criteria || typeof criteria !== 'object') {
          out.push(deepClone(value));
          continue;
        }
        let match = true;
        for (const ck of Object.keys(criteria)) {
          if (!value || value[ck] !== criteria[ck]) {
            match = false;
            break;
          }
        }
        if (match) out.push(deepClone(value));
      }
      return out;
    },
    all() {
      const out = {};
      for (const key of Array.from(records.keys()).sort()) out[key] = deepClone(records.get(key));
      return out;
    },
  };
}

function normalizeTurns(scenario) {
  if (!scenario || typeof scenario !== 'object') return [];
  if (Array.isArray(scenario.turns)) return scenario.turns.slice();
  if (Array.isArray(scenario.messages)) return scenario.messages.slice();
  if (Array.isArray(scenario.inputs)) return scenario.inputs.slice();
  return [];
}

function normalizeChannel(turn, scenario) {
  if (turn && typeof turn === 'object' && typeof turn.channel === 'string') return turn.channel;
  if (scenario && typeof scenario.channel === 'string') return scenario.channel;
  return 'sms';
}

function normalizeText(turn) {
  if (typeof turn === 'string') return turn;
  if (turn && typeof turn === 'object') {
    if (typeof turn.text === 'string') return turn.text;
    if (typeof turn.body === 'string') return turn.body;
    if (typeof turn.message === 'string') return turn.message;
  }
  return '';
}

function normalizeFrom(turn, scenario) {
  if (turn && typeof turn === 'object' && typeof turn.from === 'string') return turn.from;
  if (scenario && typeof scenario.from === 'string') return scenario.from;
  return '+15550000000';
}

function normalizeTo(turn, scenario) {
  if (turn && typeof turn === 'object' && typeof turn.to === 'string') return turn.to;
  if (scenario && typeof scenario.to === 'string') return scenario.to;
  return '+15551111111';
}

function resolveAdapter(registry, channel) {
  if (!registry) return null;
  if (typeof registry.get === 'function') {
    const found = registry.get(channel);
    if (found) return found;
  }
  if (typeof registry === 'object' && registry[channel]) return registry[channel];
  return null;
}

function collectOutboundTexts(events, receipts) {
  const texts = [];
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    if (event.type === 'outbound' || event.type === 'outbound_message' || event.type === 'message_out') {
      if (typeof event.text === 'string') texts.push(event.text);
      else if (typeof event.body === 'string') texts.push(event.body);
    }
  }
  for (const receipt of receipts) {
    if (!receipt || typeof receipt !== 'object') continue;
    if (typeof receipt.outbound_text === 'string') texts.push(receipt.outbound_text);
    if (Array.isArray(receipt.outbound_texts)) {
      for (const t of receipt.outbound_texts) if (typeof t === 'string') texts.push(t);
    }
  }
  return texts;
}

function buildIsolatedRuntime(scenario, buildRuntime) {
  const fixedClock = createFixedClock(scenario && scenario.clock_start);
  const memoryRepo = createMemoryRepo(scenario && scenario.memory_seed);
  const fakeLlm = createFakeLlm(scenario && scenario.llm_script);
  const fakeTwilio = createFakeTwilio();
  const fakeSor = createFakeSor(scenario && scenario.sor_seed);

  const deps = {
    clock: fixedClock,
    fixedClock,
    memory: memoryRepo,
    memoryRepo,
    llm: fakeLlm,
    fakeLlm,
    twilio: fakeTwilio,
    fakeTwilio,
    sor: fakeSor,
    fakeSor,
    network: false,
    deterministic: true,
  };

  let runtime = null;
  if (typeof buildRuntime === 'function') {
    runtime = buildRuntime(deps);
  } else if (buildRuntime && typeof buildRuntime === 'object') {
    runtime = buildRuntime;
  }

  return { runtime, deps, fixedClock, memoryRepo, fakeLlm, fakeTwilio, fakeSor };
}

function extractEvents(result) {
  if (!result) return [];
  if (Array.isArray(result)) return result;
  if (Array.isArray(result.events)) return result.events;
  return [];
}

function extractReceipts(result) {
  if (!result || Array.isArray(result)) return [];
  if (Array.isArray(result.receipts)) return result.receipts;
  return [];
}

async function extractFinalState(result, deps) {
  if (result && typeof result === 'object' && result.final_state !== undefined) {
    return deepClone(result.final_state);
  }
  if (result && typeof result === 'object' && result.state !== undefined) {
    return deepClone(result.state);
  }
  return {
    memory: await deps.memoryRepo.all(),
    sor: deps.fakeSor.all(),
  };
}

const PROSPECT_GATE_EVENT_TYPES = ['verify_prospect_gate', 'prospect_gate_handoff'];
const FLYWHEEL_TRIGGER_EVENT_TYPES = ['post_call_defect_trigger', 'defect_flywheel_trigger'];
const SECOND_BRAIN_SYNC_EVENT_TYPES = ['second_brain_sync', 'second_brain_sync_request'];

function isSeamEvent(event, types) {
  return !!event && typeof event === 'object' && types.includes(event.type);
}

function extractGateHandoffs(events) {
  return (events || []).filter((event) => isSeamEvent(event, PROSPECT_GATE_EVENT_TYPES)).map(deepClone);
}

function extractFlywheelTriggers(events) {
  return (events || []).filter((event) => isSeamEvent(event, FLYWHEEL_TRIGGER_EVENT_TYPES)).map(deepClone);
}

function extractSecondBrainSyncs(events) {
  return (events || []).filter((event) => isSeamEvent(event, SECOND_BRAIN_SYNC_EVENT_TYPES)).map(deepClone);
}

function validateWebhookPayloadContract(event) {
  const violations = [];
  if (!event || typeof event !== 'object') {
    return ['event_not_object'];
  }
  if (typeof event.type !== 'string' || event.type.length === 0) {
    violations.push('missing_type');
  }
  if (isSeamEvent(event, FLYWHEEL_TRIGGER_EVENT_TYPES)) {
    if (typeof event.defect_count !== 'number' || event.defect_count < 0 || event.defect_count > 12) {
      violations.push('defect_count_out_of_range');
    }
  }
  if (isSeamEvent(event, PROSPECT_GATE_EVENT_TYPES)) {
    if (typeof event.prospect_id !== 'string' || event.prospect_id.length === 0) {
      violations.push('missing_prospect_id');
    }
    if (typeof event.decision !== 'string' || !['pass', 'fail', 'hold'].includes(event.decision)) {
      violations.push('invalid_gate_decision');
    }
  }
  if (isSeamEvent(event, SECOND_BRAIN_SYNC_EVENT_TYPES)) {
    if (typeof event.sync_target !== 'string' || event.sync_target.length === 0) {
      violations.push('missing_sync_target');
    }
    if (event.payload === undefined) {
      violations.push('missing_payload');
    }
  }
  return violations;
}

function collectSeamViolations(events) {
  const violations = [];
  for (let i = 0; i < (events || []).length; i++) {
    const event = events[i];
    const isTrackedSeam =
      isSeamEvent(event, PROSPECT_GATE_EVENT_TYPES) ||
      isSeamEvent(event, FLYWHEEL_TRIGGER_EVENT_TYPES) ||
      isSeamEvent(event, SECOND_BRAIN_SYNC_EVENT_TYPES);
    if (!isTrackedSeam) continue;
    const eventViolations = validateWebhookPayloadContract(event);
    if (eventViolations.length > 0) {
      violations.push({ index: i, type: event.type, violations: eventViolations });
    }
  }
  return violations;
}

async function invokeAdapter(adapter, turn, context) {
  if (!adapter) return null;
  if (typeof adapter.handle === 'function') return adapter.handle(turn, context);
  if (typeof adapter.process === 'function') return adapter.process(turn, context);
  if (typeof adapter.onMessage === 'function') return adapter.onMessage(turn, context);
  if (typeof adapter.receive === 'function') return adapter.receive(turn, context);
  if (typeof adapter === 'function') return adapter(turn, context);
  return null;
}

async function runScenario(scenario, buildRuntime) {
  const turns = normalizeTurns(scenario);
  const events = [];
  const receipts = [];
  const skipped = [];

  const isolated = buildIsolatedRuntime(scenario, buildRuntime);
  const { runtime, deps } = isolated;

  const registry =
    (runtime && (runtime.adapters || runtime.channels || runtime.registry)) ||
    (scenario && scenario.adapters) ||
    null;

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const channel = normalizeChannel(turn, scenario);
    const adapter = resolveAdapter(registry, channel);

    if (!adapter) {
      skipped.push({ index: i, channel, reason: 'unregistered_channel' });
      events.push({
        type: 'scenario_turn_skipped',
        index: i,
        channel,
        reason: 'unregistered_channel',
      });
      continue;
    }

    const normalizedTurn = {
      index: i,
      channel,
      from: normalizeFrom(turn, scenario),
      to: normalizeTo(turn, scenario),
      text: normalizeText(turn),
      raw: deepClone(turn),
    };

    const context = {
      runtime,
      deps,
      clock: deps.clock,
      memory: deps.memoryRepo,
      llm: deps.fakeLlm,
      twilio: deps.fakeTwilio,
      sor: deps.fakeSor,
      scenario,
      turn: normalizedTurn,
    };

    let result = null;
    try {
      result = await invokeAdapter(adapter, normalizedTurn, context);
    } catch (err) {
      events.push({
        type: 'scenario_turn_error',
        index: i,
        channel,
        error: err && err.message ? err.message : String(err),
      });
      continue;
    }

    const turnEvents = extractEvents(result);
    for (const event of turnEvents) events.push(deepClone(event));

    const turnReceipts = extractReceipts(result);
    for (const receipt of turnReceipts) receipts.push(deepClone(receipt));
  }

  const outboundTexts = collectOutboundTexts(events, receipts);
  const finalState = await extractFinalState(runtime, deps);
  const seamViolations = collectSeamViolations(events);

  return {
    events,
    receipts,
    outbound_texts: outboundTexts,
    final_state: finalState,
    skipped,
    gate_handoffs: extractGateHandoffs(events),
    flywheel_triggers: extractFlywheelTriggers(events),
    second_brain_syncs: extractSecondBrainSyncs(events),
    seam_violations: seamViolations,
  };
}

function loadScenarioFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function listScenarioFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listScenarioFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.json')) {
      files.push(full);
    }
  }
  files.sort();
  return files;
}

async function runDirectory(dir, buildRuntime) {
  const files = listScenarioFiles(dir);
  const results = [];
  for (const file of files) {
    const scenario = loadScenarioFile(file);
    const result = await runScenario(scenario, buildRuntime);
    results.push({
      file: path.relative(dir, file).split(path.sep).join('/'),
      scenario_id: scenario && scenario.id ? scenario.id : null,
      result,
    });
  }
  return results;
}

module.exports = {
  runScenario,
  runDirectory,
  loadScenarioFile,
  listScenarioFiles,
  createFixedClock,
  createMemoryRepo,
  createFakeLlm,
  createFakeTwilio,
  createFakeSor,
  stableStringify,
  deepClone,
  extractGateHandoffs,
  extractFlywheelTriggers,
  extractSecondBrainSyncs,
  validateWebhookPayloadContract,
  collectSeamViolations,
};