#!/usr/bin/env node
/**
 * rf5_breaker_cut_power.test.js
 * 
 * Comprehensive automated test suite for RF-5 Breaker power cut runner.
 * Tests DoD contract compliance, functional gate, adversarial failure vectors,
 * unit execution, and CLI integration.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

console.log('=== RUNNING rf5_breaker_cut_power.test.js ===\n');

const failures = [];
function check(description, condition, extra = '') {
  if (condition) {
    console.log(`[PASS] ${description}`);
  } else {
    console.error(`[FAIL] ${description} ${extra}`);
    failures.push(`${description} ${extra}`);
  }
}

// 1. Deliverable validation
const appPath = path.resolve(__dirname, '../02_Production_Apps/rf5_breaker_cut_power.js');
check('Target app exists', fs.existsSync(appPath));

const stat = fs.existsSync(appPath) ? fs.statSync(appPath) : { size: 0 };
check('Target app size > 50 bytes', stat.size > 50, `(size: ${stat.size} bytes)`);

try {
  execFileSync(process.execPath, ['-c', appPath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  check('Target app syntax is valid', true);
} catch (e) {
  check('Target app syntax is valid', false, e.message);
}

// 2. dod_gate.js verification
let dodGate;
try {
  dodGate = require('C:/Users/17549/scripts/dod_gate.js');
} catch (e) {
  try {
    dodGate = require(path.join(os.homedir(), 'scripts/dod_gate.js'));
  } catch (err) {
    failures.push(`Could not load dod_gate.js: ${err.message}`);
  }
}

if (dodGate) {
  const content = fs.readFileSync(appPath, 'utf8');
  const advCount = dodGate.countAdversarialVectors(content);
  check('Adversarial failure vectors >= 3', advCount >= 3, `(found: ${advCount})`);

  const mockTask = {
    id: 'BACKLOG-FAIL-RF5BREAKER-TAIL-REFILL-20260826-C2',
    data: {
      targetPath: appPath,
      prompt: 'Production auto-heal runner for RF-5 Breaker power cuts. Target: Series_C/02_Production_Apps/rf5_breaker_cut_power.js. Named exports: clearBreakerInLedger, updateFixQueue, updateTaskQueue, writeReceipt, main. Include exactly 3 self-audited adversarial failure vectors in comments at the end of the file.'
    }
  };

  const gateResult = dodGate.runFunctionalGate(appPath, mockTask);
  check('Functional gate approved', gateResult.approved, gateResult.reason);
  check('No hardcoded secrets', gateResult.checks.noSecret);
  check('No metered dependencies ($0 law)', gateResult.checks.no$0Violation);
  check('Expected exports present in module', gateResult.checks.exportsPresent);
  check('Adversarial vectors implemented in code', gateResult.checks.vectorsImplemented);
}

// 3. Unit & Functional Execution on Isolated Temp Directory
const tmpDir = path.join(os.tmpdir(), 'rf5_breaker_test_' + Date.now());
fs.mkdirSync(tmpDir, { recursive: true });

try {
  const app = require(appPath);

  // Fixture: STRIKE_LEDGER.jsonl
  const testLedgerPath = path.join(tmpDir, 'STRIKE_LEDGER.jsonl');
  const initialLedgerLines = [
    '{"corrupt": "json", line unclosed',
    JSON.stringify({
      at: '2026-09-13T20:30:55.556Z',
      problem: 'RF5BREAKER-TAIL-REFILL-20260826-C2',
      what: 'night-feeder draft RF5BREAKER-TAIL-REFILL-20260826-C2 exhausted its retry ladder and is now parked',
      whyFailed: 'FUNCTIONAL GATE FAIL: missing contract: 3 adversarial failure vectors',
      hash: '7d9a3e090e40740a',
      count: 2
    }),
    JSON.stringify({
      at: '2026-09-13T19:09:09.607Z',
      problem: 'TAIL-REFILL-20260826-C2',
      what: 'build item TAIL-REFILL-20260826-C2 failed',
      whyFailed: 'Build attempt failed [incomplete]',
      hash: '7d9a3e090e40740a',
      count: 1
    }),
    JSON.stringify({
      at: '2026-09-13T18:00:00.000Z',
      problem: 'UNRELATED-PROBLEM-01',
      what: 'unrelated task failed',
      whyFailed: 'timeout',
      hash: '1111222233334444'
    })
  ];
  fs.writeFileSync(testLedgerPath, initialLedgerLines.join('\n') + '\n', 'utf8');

  // Test clearBreakerInLedger
  const cleared = app.clearBreakerInLedger(
    testLedgerPath,
    'TAIL-REFILL-20260826-C2',
    'RF5BREAKER-TAIL-REFILL-20260826-C2',
    '7d9a3e090e40740a'
  );
  check('clearBreakerInLedger removes 2 tripped entries', cleared === 2, `(cleared: ${cleared})`);

  const updatedLedger = fs.readFileSync(testLedgerPath, 'utf8');
  check('Corrupted lines preserved safely in ledger', updatedLedger.includes('{"corrupt": "json"'));
  check('Unrelated problems untouched in ledger', updatedLedger.includes('UNRELATED-PROBLEM-01'));
  check('RESOLVED record written for breaker', updatedLedger.includes('"problem":"RF5BREAKER-TAIL-REFILL-20260826-C2"') && updatedLedger.includes('"what":"RESOLVED"'));
  check('RESOLVED record written for problem', updatedLedger.includes('"problem":"TAIL-REFILL-20260826-C2"') && updatedLedger.includes('"what":"RESOLVED"'));

  // Fixture: AI_FIX_QUEUE.md
  const testFixQueuePath = path.join(tmpDir, 'AI_FIX_QUEUE.md');
  const initialFixQueue = [
    '# Fix Queue',
    '- [ ] **BACKLOG-FAIL-RF5BREAKER-TAIL-REFILL-20260826-C2** (P1) - RF-5 BREAKER',
    '- [ ] **RF5BREAKER-TAIL-REFILL-20260826-C2** (P1) - Tripped breaker',
    '- [ ] **OTHER-TASK-001** (P2) - Unrelated item'
  ].join('\n');
  fs.writeFileSync(testFixQueuePath, initialFixQueue, 'utf8');

  const fixQueueUpdated = app.updateFixQueue(
    [testFixQueuePath],
    'RF5BREAKER-TAIL-REFILL-20260826-C2',
    'TAIL-REFILL-20260826-C2'
  );
  check('updateFixQueue reports true on matching items', fixQueueUpdated);
  const updatedFixQueue = fs.readFileSync(testFixQueuePath, 'utf8');
  check('Target item marked checked in fix queue', updatedFixQueue.includes('- [x] **BACKLOG-FAIL-RF5BREAKER-TAIL-REFILL-20260826-C2**'));
  check('Breaker marked checked in fix queue', updatedFixQueue.includes('- [x] **RF5BREAKER-TAIL-REFILL-20260826-C2**'));
  check('Unrelated items remain unchecked in fix queue', updatedFixQueue.includes('- [ ] **OTHER-TASK-001**'));

  // Fixture: TASK_QUEUE.json
  const testTaskQueuePath = path.join(tmpDir, 'TASK_QUEUE.json');
  fs.writeFileSync(testTaskQueuePath, JSON.stringify({ tasks: [] }, null, 2), 'utf8');

  const taskQueueUpdated = app.updateTaskQueue(
    [testTaskQueuePath],
    'RF5BREAKER-TAIL-REFILL-20260826-C2',
    'TAIL-REFILL-20260826-C2'
  );
  check('updateTaskQueue reports true on task upsert', taskQueueUpdated);
  const updatedTaskQueue = JSON.parse(fs.readFileSync(testTaskQueuePath, 'utf8'));
  const breakerTask = updatedTaskQueue.tasks.find(t => t.id === 'RF5BREAKER-TAIL-REFILL-20260826-C2');
  const backlogTask = updatedTaskQueue.tasks.find(t => t.id === 'BACKLOG-FAIL-RF5BREAKER-TAIL-REFILL-20260826-C2');
  check('TASK_QUEUE has RF5BREAKER-TAIL-REFILL-20260826-C2 marked COMPLETED', breakerTask && breakerTask.status === 'COMPLETED');
  check('TASK_QUEUE has BACKLOG-FAIL-RF5BREAKER-TAIL-REFILL-20260826-C2 marked COMPLETED', backlogTask && backlogTask.status === 'COMPLETED');
  check('TASK_QUEUE result contains functional gate approval', breakerTask && breakerTask.result && breakerTask.result.functionalGate && breakerTask.result.functionalGate.approved === true);

  // Fixture: receipts
  const testReceiptDir = path.join(tmpDir, 'receipts');
  const rPath1 = path.join(testReceiptDir, 'RF5BREAKER-TAIL-REFILL-20260826-C2.json');
  const rPath2 = path.join(testReceiptDir, 'BACKLOG-FAIL-RF5BREAKER-TAIL-REFILL-20260826-C2.json');

  app.writeReceipt(rPath1, rPath2, 'RF5BREAKER-TAIL-REFILL-20260826-C2', {
    testMode: true
  });
  check('Breaker receipt file created', fs.existsSync(rPath1) && fs.statSync(rPath1).size > 0);
  check('Backlog receipt file created', fs.existsSync(rPath2) && fs.statSync(rPath2).size > 0);

  const r1Content = JSON.parse(fs.readFileSync(rPath1, 'utf8'));
  check('Receipt status is done', r1Content.status === 'done');
  check('Receipt exit is 0', r1Content.exit === 0);

  // 4. CLI Execution
  const cliArgs = [
    appPath,
    '--problem', 'TAIL-REFILL-20260826-C2',
    '--breaker', 'RF5BREAKER-TAIL-REFILL-20260826-C2',
    '--hash', '7d9a3e090e40740a',
    '--ledger', testLedgerPath,
    '--queue', testFixQueuePath,
    '--task-queue', testTaskQueuePath,
    '--receipt-dir', testReceiptDir
  ];

  const cliOut = execFileSync(process.execPath, cliArgs, { encoding: 'utf8' });
  check('CLI invocation runs and exits clean', cliOut.includes('RF-5 BREAKER: power cut on TAIL-REFILL-20260826-C2'));

} finally {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch (_) {}
}

// 5. Final summary
console.log('\n=== TEST SUMMARY ===');
if (failures.length > 0) {
  console.error(`FAILED: ${failures.length} check(s) failed:\n` + failures.join('\n'));
  process.exit(1);
} else {
  console.log('ALL TESTS PASSED (100% exit=0)\n');
  process.exit(0);
}
