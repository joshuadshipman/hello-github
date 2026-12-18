'use strict';

/**
 * Fault-injecting provider fakes for the omnichannel runtime.
 *
 * applyFaults(runtime, faults[]) installs deterministic fault behavior onto a
 * runtime object whose providers expose the standard fake surface:
 *
 *   runtime.llm.complete(messages, opts) -> Promise<{ text }>
 *   runtime.tts.synthesize(text, opts)   -> Promise<{ audio }>
 *   runtime.stt.transcribe(audio, opts)  -> Promise<{ text }>
 *   runtime.twilio.send(payload)         -> Promise<{ sid }>
 *   runtime.sor.get(key)                 -> Promise<value>
 *   runtime.sor.put(key, value)          -> Promise<void>
 *   runtime.ws.send(frame)               -> Promise<void>
 *   runtime.webhook.receive(payload)     -> Promise<{ id }>
 *   runtime.transfer.dial(target)        -> Promise<{ status }>
 *
 * Each fault toggles the corresponding fake so tests can assert the runtime
 * reacts correctly. Faults are idempotent and composable.
 */

const FAULT_TYPES = Object.freeze([
  'llm_timeout',
  'llm_error',
  'tts_timeout',
  'stt_error',
  'twilio_send_fail',
  'sor_outage',
  'sor_slow',
  'ws_drop',
  'duplicate_webhook',
  'transfer_no_answer',
]);

function assertRuntime(runtime) {
  if (!runtime || typeof runtime !== 'object') {
    throw new TypeError('applyFaults: runtime must be an object');
  }
}

function assertFaults(faults) {
  if (!Array.isArray(faults)) {
    throw new TypeError('applyFaults: faults must be an array');
  }
}

function requireProvider(runtime, name) {
  const provider = runtime[name];
  if (!provider || typeof provider !== 'object') {
    throw new Error(`applyFaults: runtime.${name} provider is required`);
  }
  return provider;
}

function makeTimeoutError(label) {
  const err = new Error(`${label} timed out`);
  err.code = 'ETIMEDOUT';
  err.fault = label;
  return err;
}

function makeFaultError(label, code) {
  const err = new Error(`${label} fault injected`);
  err.code = code || 'EFAULT';
  err.fault = label;
  return err;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function installLlmTimeout(runtime) {
  const llm = requireProvider(runtime, 'llm');
  const original = llm.complete.bind(llm);
  llm.complete = function completeWithTimeout() {
    return Promise.reject(makeTimeoutError('llm_timeout'));
  };
  llm.__faultRestore = () => {
    llm.complete = original;
  };
}

function installLlmError(runtime) {
  const llm = requireProvider(runtime, 'llm');
  const original = llm.complete.bind(llm);
  llm.complete = function completeWithError() {
    return Promise.reject(makeFaultError('llm_error', 'ELLMFAULT'));
  };
  llm.__faultRestore = () => {
    llm.complete = original;
  };
}

function installTtsTimeout(runtime) {
  const tts = requireProvider(runtime, 'tts');
  const original = tts.synthesize.bind(tts);
  tts.synthesize = function synthesizeWithTimeout() {
    return Promise.reject(makeTimeoutError('tts_timeout'));
  };
  tts.__faultRestore = () => {
    tts.synthesize = original;
  };
}

function installSttError(runtime) {
  const stt = requireProvider(runtime, 'stt');
  const original = stt.transcribe.bind(stt);
  stt.transcribe = function transcribeWithError() {
    return Promise.reject(makeFaultError('stt_error', 'ESTTFAULT'));
  };
  stt.__faultRestore = () => {
    stt.transcribe = original;
  };
}

function installTwilioSendFail(runtime, code) {
  const twilio = requireProvider(runtime, 'twilio');
  const original = twilio.send.bind(twilio);
  const failCode = code == null ? 500 : code;
  twilio.send = function sendWithFailure() {
    const err = makeFaultError('twilio_send_fail', 'ETWILIO');
    err.status = failCode;
    err.twilioCode = failCode;
    return Promise.reject(err);
  };
  twilio.__faultRestore = () => {
    twilio.send = original;
  };
}

function installSorOutage(runtime) {
  const sor = requireProvider(runtime, 'sor');
  const originalGet = sor.get.bind(sor);
  const originalPut = sor.put.bind(sor);
  sor.get = function getWithOutage() {
    return Promise.reject(makeFaultError('sor_outage', 'ESOROUTAGE'));
  };
  sor.put = function putWithOutage() {
    return Promise.reject(makeFaultError('sor_outage', 'ESOROUTAGE'));
  };
  sor.__faultRestore = () => {
    sor.get = originalGet;
    sor.put = originalPut;
  };
}

function installSorSlow(runtime, ms) {
  const sor = requireProvider(runtime, 'sor');
  const originalGet = sor.get.bind(sor);
  const originalPut = sor.put.bind(sor);
  const slowMs = Number.isFinite(ms) && ms >= 0 ? ms : 1000;
  sor.get = async function getWithSlow(...args) {
    await delay(slowMs);
    return originalGet(...args);
  };
  sor.put = async function putWithSlow(...args) {
    await delay(slowMs);
    return originalPut(...args);
  };
  sor.__faultRestore = () => {
    sor.get = originalGet;
    sor.put = originalPut;
  };
}

function installWsDrop(runtime, atTurn) {
  const ws = requireProvider(runtime, 'ws');
  const original = ws.send.bind(ws);
  const dropTurn = atTurn == null ? 0 : atTurn;
  let turn = 0;
  ws.send = function sendWithDrop(frame) {
    const current = turn;
    turn += 1;
    if (current === dropTurn) {
      const err = makeFaultError('ws_drop', 'EWSDROP');
      err.atTurn = dropTurn;
      return Promise.reject(err);
    }
    return original(frame);
  };
  ws.__faultRestore = () => {
    ws.send = original;
  };
}

function installDuplicateWebhook(runtime, n) {
  const webhook = requireProvider(runtime, 'webhook');
  const original = webhook.receive.bind(webhook);
  const duplicates = Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
  webhook.receive = async function receiveWithDuplicates(payload) {
    const first = await original(payload);
    for (let i = 0; i < duplicates; i += 1) {
      await original(payload);
    }
    return first;
  };
  webhook.__faultRestore = () => {
    webhook.receive = original;
  };
}

function installTransferNoAnswer(runtime) {
  const transfer = requireProvider(runtime, 'transfer');
  const original = transfer.dial.bind(transfer);
  transfer.dial = function dialWithNoAnswer() {
    return Promise.resolve({ status: 'no-answer', answered: false });
  };
  transfer.__faultRestore = () => {
    transfer.dial = original;
  };
}

function applyFault(runtime, fault) {
  if (!fault || typeof fault !== 'object') {
    throw new TypeError('applyFaults: each fault must be an object');
  }
  const type = fault.type;
  if (!FAULT_TYPES.includes(type)) {
    throw new Error(`applyFaults: unknown fault type "${type}"`);
  }

  switch (type) {
    case 'llm_timeout':
      installLlmTimeout(runtime);
      break;
    case 'llm_error':
      installLlmError(runtime);
      break;
    case 'tts_timeout':
      installTtsTimeout(runtime);
      break;
    case 'stt_error':
      installSttError(runtime);
      break;
    case 'twilio_send_fail':
      installTwilioSendFail(runtime, fault.code);
      break;
    case 'sor_outage':
      installSorOutage(runtime);
      break;
    case 'sor_slow':
      installSorSlow(runtime, fault.ms);
      break;
    case 'ws_drop':
      installWsDrop(runtime, fault.at_turn);
      break;
    case 'duplicate_webhook':
      installDuplicateWebhook(runtime, fault.n);
      break;
    case 'transfer_no_answer':
      installTransferNoAnswer(runtime);
      break;
    default:
      throw new Error(`applyFaults: unhandled fault type "${type}"`);
  }
}

function applyFaults(runtime, faults) {
  assertRuntime(runtime);
  assertFaults(faults);

  const applied = [];
  for (const fault of faults) {
    applyFault(runtime, fault);
    applied.push(fault.type);
  }

  return {
    applied,
    restore() {
      for (const name of ['llm', 'tts', 'stt', 'twilio', 'sor', 'ws', 'webhook', 'transfer']) {
        const provider = runtime[name];
        if (provider && typeof provider.__faultRestore === 'function') {
          provider.__faultRestore();
          delete provider.__faultRestore;
        }
      }
    },
  };
}

module.exports = {
  applyFaults,
  FAULT_TYPES,
};