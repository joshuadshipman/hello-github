'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');

const faults = require('./faults');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const RECEIPT_DIR = path.join(ROOT, 'data', 'orchestrator', 'receipts');
const DEAD_LETTER_DIR = path.join(ROOT, 'data', 'orchestrator', 'dead-letter');

function loadRuntime() {
  const candidates = [
    path.join(ROOT, 'RT', 'src', 'runtime', 'index.js'),
    path.join(ROOT, 'RT', 'src', 'runtime.js'),
    path.join(ROOT, 'RT', 'src', 'index.js'),
    path.join(ROOT, 'src', 'runtime', 'index.js'),
    path.join(ROOT, 'src', 'runtime.js'),
    path.join(ROOT, 'src', 'index.js')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return require(candidate);
    }
  }
  throw new Error('Unable to locate runtime module for reliability tests');
}

function loadOrchestrator() {
  const candidates = [
    path.join(ROOT, 'RT', 'src', 'orchestrator', 'index.js'),
    path.join(ROOT, 'RT', 'src', 'orchestrator.js'),
    path.join(ROOT, 'src', 'orchestrator', 'index.js'),
    path.join(ROOT, 'src', 'orchestrator.js')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return require(candidate);
    }
  }
  return null;
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  if (!raw.trim()) {
    return null;
  }
  return JSON.parse(raw);
}

function listDeadLetterEntries() {
  if (!fs.existsSync(DEAD_LETTER_DIR)) {
    return [];
  }
  return fs
    .readdirSync(DEAD_LETTER_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => readJsonIfExists(path.join(DEAD_LETTER_DIR, name)))
    .filter(Boolean);
}

function normalizeFaults(input) {
  if (Array.isArray(input)) {
    return input;
  }
  if (input && Array.isArray(input.faults)) {
    return input.faults;
  }
  if (input && typeof input === 'object') {
    return Object.keys(input).map((key) => {
      const value = input[key];
      if (value && typeof value === 'object') {
        return Object.assign({ id: key }, value);
      }
      return { id: key, value };
    });
  }
  return [];
}

function getFaultId(fault, index) {
  return fault.id || fault.name || fault.code || `fault-${index}`;
}

function getFaultProvider(fault) {
  return fault.provider || fault.providerId || fault.primaryProvider || 'primary';
}

function getFaultFallback(fault) {
  return fault.fallbackProvider || fault.fallback || fault.expectedFallback || 'fallback';
}

function getFaultRetryCount(fault) {
  if (typeof fault.retryCount === 'number') {
    return fault.retryCount;
  }
  if (typeof fault.retries === 'number') {
    return fault.retries;
  }
  if (typeof fault.expectedRetryCount === 'number') {
    return fault.expectedRetryCount;
  }
  return 1;
}

function getFaultApology(fault) {
  return (
    fault.apologyUtterance ||
    fault.apology ||
    fault.expectedApology ||
    'I am sorry, but I could not complete that request right now.'
  );
}

function getFaultEscalation(fault) {
  return (
    fault.escalation ||
    fault.expectedEscalation ||
    fault.escalationReason ||
    'provider-failure'
  );
}

function getFaultDeadLetter(fault) {
  return fault.deadLetter || fault.expectedDeadLetter || fault.deadLetterEntry || null;
}

function getFaultCompletionPhrase(fault) {
  return (
    fault.completionPhrase ||
    fault.successPhrase ||
    fault.expectedCompletionPhrase ||
    'Task completed successfully.'
  );
}

function getFaultSuccessReceipt(fault) {
  return fault.successReceipt || fault.expectedSuccessReceipt || null;
}

function buildFaultInput(fault) {
  return {
    faultId: getFaultId(fault, 0),
    provider: getFaultProvider(fault),
    fallbackProvider: getFaultFallback(fault),
    retryCount: getFaultRetryCount(fault),
    apologyUtterance: getFaultApology(fault),
    escalation: getFaultEscalation(fault),
    deadLetter: getFaultDeadLetter(fault),
    completionPhrase: getFaultCompletionPhrase(fault),
    successReceipt: getFaultSuccessReceipt(fault),
    raw: fault
  };
}

async function invokeRuntime(runtime, faultInput) {
  if (runtime && typeof runtime.handleProviderFailure === 'function') {
    return runtime.handleProviderFailure(faultInput);
  }
  if (runtime && typeof runtime.handleFault === 'function') {
    return runtime.handleFault(faultInput);
  }
  if (runtime && typeof runtime.process === 'function') {
    return runtime.process(faultInput);
  }
  if (runtime && typeof runtime.run === 'function') {
    return runtime.run(faultInput);
  }
  if (runtime && typeof runtime.execute === 'function') {
    return runtime.execute(faultInput);
  }
  if (runtime && typeof runtime.default === 'function') {
    return runtime.default(faultInput);
  }
  if (runtime && runtime.default && typeof runtime.default.handleProviderFailure === 'function') {
    return runtime.default.handleProviderFailure(faultInput);
  }
  throw new Error('Runtime does not expose a supported provider-failure entry point');
}

function assertFallbackUsed(result, faultInput) {
  const fallback = faultInput.fallbackProvider;
  const used =
    result.fallbackUsed === true ||
    result.usedFallback === true ||
    result.provider === fallback ||
    result.providerId === fallback ||
    result.activeProvider === fallback ||
    (Array.isArray(result.providersUsed) && result.providersUsed.includes(fallback));
  assert.ok(used, `Expected fallback provider "${fallback}" to be used for fault "${faultInput.faultId}"`);
}

function assertApologyUtterance(result, faultInput) {
  const apology = faultInput.apologyUtterance;
  const utterance =
    result.apologyUtterance ||
    result.apology ||
    result.utterance ||
    (result.response && (result.response.apologyUtterance || result.response.apology || result.response.utterance));
  assert.ok(utterance, `Expected an apology utterance for fault "${faultInput.faultId}"`);
  assert.strictEqual(
    utterance,
    apology,
    `Expected apology utterance "${apology}" for fault "${faultInput.faultId}"`
  );
}

function assertRetryCount(result, faultInput) {
  const retryCount =
    typeof result.retryCount === 'number'
      ? result.retryCount
      : typeof result.retries === 'number'
        ? result.retries
        : result.attempts;
  assert.strictEqual(
    retryCount,
    faultInput.retryCount,
    `Expected retry count ${faultInput.retryCount} for fault "${faultInput.faultId}"`
  );
}

function assertDeadLetterEntry(result, faultInput) {
  const expected = faultInput.deadLetter;
  const entry =
    result.deadLetter ||
    result.deadLetterEntry ||
    (Array.isArray(result.deadLetters) && result.deadLetters[0]) ||
    null;
  assert.ok(entry, `Expected a dead-letter entry for fault "${faultInput.faultId}"`);
  if (expected && typeof expected === 'object') {
    for (const key of Object.keys(expected)) {
      assert.deepStrictEqual(
        entry[key],
        expected[key],
        `Expected dead-letter entry field "${key}" for fault "${faultInput.faultId}"`
      );
    }
  }
  if (typeof expected === 'string') {
    assert.strictEqual(
      entry.id || entry.faultId || entry.reason,
      expected,
      `Expected dead-letter entry identifier "${expected}" for fault "${faultInput.faultId}"`
    );
  }
}

function assertEscalationRaised(result, faultInput) {
  const escalation =
    result.escalation ||
    result.escalationReason ||
    (result.escalations && result.escalations[0]) ||
    null;
  assert.ok(escalation, `Expected escalation to be raised for fault "${faultInput.faultId}"`);
  if (typeof escalation === 'string') {
    assert.strictEqual(
      escalation,
      faultInput.escalation,
      `Expected escalation "${faultInput.escalation}" for fault "${faultInput.faultId}"`
    );
  } else {
    assert.strictEqual(
      escalation.reason || escalation.type || escalation.id,
      faultInput.escalation,
      `Expected escalation reason "${faultInput.escalation}" for fault "${faultInput.faultId}"`
    );
  }
}

function assertNoSuccessReceipt(result, faultInput) {
  const receipt =
    result.successReceipt ||
    result.receipt ||
    (result.receipts && result.receipts.success) ||
    null;
  assert.ok(!receipt, `Expected no success receipt for fault "${faultInput.faultId}"`);
  if (faultInput.successReceipt) {
    assert.notStrictEqual(
      receipt,
      faultInput.successReceipt,
      `Expected success receipt to be absent for fault "${faultInput.faultId}"`
    );
  }
}

function assertNoCompletionPhrase(result, faultInput) {
  const phrase =
    result.completionPhrase ||
    result.successPhrase ||
    result.message ||
    (result.response && (result.response.completionPhrase || result.response.successPhrase || result.response.message)) ||
    null;
  assert.notStrictEqual(
    phrase,
    faultInput.completionPhrase,
    `Expected no completion phrase for fault "${faultInput.faultId}"`
  );
}

function assertReceiptWritten(faultInput) {
  const receiptPath = path.join(RECEIPT_DIR, `${faultInput.faultId}.json`);
  const receipt = readJsonIfExists(receiptPath);
  assert.ok(receipt, `Expected receipt file for fault "${faultInput.faultId}" at ${receiptPath}`);
  assert.strictEqual(
    receipt.faultId,
    faultInput.faultId,
    `Expected receipt faultId "${faultInput.faultId}"`
  );
  assert.strictEqual(
    receipt.status,
    'degraded',
    `Expected degraded receipt status for fault "${faultInput.faultId}"`
  );
}

function assertDeadLetterPersisted(faultInput) {
  const entries = listDeadLetterEntries();
  const match = entries.find(
    (entry) =>
      entry.faultId === faultInput.faultId ||
      entry.id === faultInput.faultId ||
      entry.reason === faultInput.faultId
  );
  assert.ok(match, `Expected persisted dead-letter entry for fault "${faultInput.faultId}"`);
}

describe('provider failure reliability', function () {
  this.timeout(30000);

  const runtime = loadRuntime();
  const orchestrator = loadOrchestrator();
  const faultList = normalizeFaults(faults);

  before(function () {
    assert.ok(faultList.length > 0, 'faults.js must export at least one fault definition');
    if (!fs.existsSync(RECEIPT_DIR)) {
      fs.mkdirSync(RECEIPT_DIR, { recursive: true });
    }
    if (!fs.existsSync(DEAD_LETTER_DIR)) {
      fs.mkdirSync(DEAD_LETTER_DIR, { recursive: true });
    }
  });

  faultList.forEach(function (fault, index) {
    const faultInput = buildFaultInput(fault);
    faultInput.faultId = getFaultId(fault, index);

    it(`handles fault "${faultInput.faultId}" with documented degraded behaviour`, async function () {
      const result = await invokeRuntime(runtime, faultInput);

      assertFallbackUsed(result, faultInput);
      assertApologyUtterance(result, faultInput);
      assertRetryCount(result, faultInput);
      assertDeadLetterEntry(result, faultInput);
      assertEscalationRaised(result, faultInput);
      assertNoSuccessReceipt(result, faultInput);
      assertNoCompletionPhrase(result, faultInput);

      if (orchestrator && typeof orchestrator.recordFault === 'function') {
        await orchestrator.recordFault(faultInput, result);
      }

      assertReceiptWritten(faultInput);
      assertDeadLetterPersisted(faultInput);
    });
  });
});