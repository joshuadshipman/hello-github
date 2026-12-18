/**
 * DHV CORP — Series C Tests
 * Unit Test Suite for Revenue Tracker Middleware (YT-SERIES-C-F7D922D4)
 *
 * Tests:
 *  1. recordCallRevenue writes a ledger line + daily rollup with the correct
 *     priced SKU amount for a known specialist.
 *  2. Multiple calls across specialists in the same day sum correctly in the
 *     daily rollup (totalCalls, grossRevenue, bySpecialist).
 *  3. Idempotency: re-recording the same session (same callSid) does not
 *     double-count.
 *  4. Unknown specialist logs at $0 and is flagged pricedSku:false, never a
 *     silently fabricated price.
 *  5. getDailyReport reads back the correct rollup for a given date.
 */

'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { recordCallRevenue, getDailyReport, DEFAULT_PRICE_BY_SPECIALIST } = require('../02_Production_Apps/revenue_tracker');

console.log('=== Running revenue_tracker test suite (YT-SERIES-C-F7D922D4) ===');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'revenue_tracker_test_'));
let passed = 0;

function mkSession(specialist, callSid) {
  return {
    callSid: callSid,
    specialist: specialist,
    fromNumber: '+15551234567',
    language: 'en',
    startTimestamp: Date.now() - 45000,
  };
}

// Test 1: known specialist priced correctly, ledger + rollup written
{
  const s = mkSession('claims', 'CA-TEST-001');
  const result = recordCallRevenue(s, { transcriptDir: tmpDir });
  assert.strictEqual(result.skipped, false, 'Test 1: expected not skipped');
  assert.strictEqual(result.entry.grossRevenue, DEFAULT_PRICE_BY_SPECIALIST.claims, 'Test 1: gross revenue should match claims SKU price');
  assert.strictEqual(result.entry.pricedSku, true, 'Test 1: claims is a known SKU');

  const ledgerPath = path.join(tmpDir, 'revenue_ledger.jsonl');
  assert.ok(fs.existsSync(ledgerPath), 'Test 1: ledger file should exist');
  const lines = fs.readFileSync(ledgerPath, 'utf8').trim().split('\n');
  assert.strictEqual(lines.length, 1, 'Test 1: ledger should have exactly 1 line');
  const parsed = JSON.parse(lines[0]);
  assert.strictEqual(parsed.callSid, 'CA-TEST-001', 'Test 1: ledger entry callSid mismatch');

  const rollupPath = path.join(tmpDir, 'revenue_daily_rollup.json');
  assert.ok(fs.existsSync(rollupPath), 'Test 1: rollup file should exist');
  console.log('PASS Test 1: known-specialist call priced + persisted correctly ($' + parsed.grossRevenue + ')');
  passed++;
}

// Test 2: multiple calls across specialists sum correctly
{
  recordCallRevenue(mkSession('plumbing', 'CA-TEST-002'), { transcriptDir: tmpDir });
  recordCallRevenue(mkSession('plumbing', 'CA-TEST-003'), { transcriptDir: tmpDir });
  recordCallRevenue(mkSession('hvac', 'CA-TEST-004'), { transcriptDir: tmpDir });

  const today = new Date().toISOString().slice(0, 10);
  const report = getDailyReport(tmpDir, today);
  const expectedTotal = DEFAULT_PRICE_BY_SPECIALIST.claims
    + (DEFAULT_PRICE_BY_SPECIALIST.plumbing * 2)
    + DEFAULT_PRICE_BY_SPECIALIST.hvac;
  assert.strictEqual(report.totalCalls, 4, 'Test 2: expected 4 total calls today');
  assert.strictEqual(report.grossRevenue, expectedTotal, 'Test 2: expected summed gross revenue to match');
  assert.strictEqual(report.bySpecialist.plumbing.calls, 2, 'Test 2: expected 2 plumbing calls');
  assert.strictEqual(report.bySpecialist.plumbing.grossRevenue, DEFAULT_PRICE_BY_SPECIALIST.plumbing * 2, 'Test 2: plumbing revenue mismatch');
  console.log('PASS Test 2: cross-specialist daily rollup sums correctly (total=$' + report.grossRevenue + ' across ' + report.totalCalls + ' calls)');
  passed++;
}

// Test 3: idempotency — re-recording the same session does not double-count
{
  const s = mkSession('roofing', 'CA-TEST-005');
  const first = recordCallRevenue(s, { transcriptDir: tmpDir });
  const second = recordCallRevenue(s, { transcriptDir: tmpDir });
  assert.strictEqual(first.skipped, false, 'Test 3: first record should not be skipped');
  assert.strictEqual(second.skipped, true, 'Test 3: second record of same session should be skipped');
  assert.strictEqual(second.reason, 'already_logged', 'Test 3: skip reason should be already_logged');

  const today = new Date().toISOString().slice(0, 10);
  const report = getDailyReport(tmpDir, today);
  assert.strictEqual(report.bySpecialist.roofing.calls, 1, 'Test 3: roofing should only be counted once');
  console.log('PASS Test 3: idempotent re-archive does not double-count revenue');
  passed++;
}

// Test 4: unknown specialist prices at $0, flagged pricedSku:false
{
  const s = mkSession('unknown_future_sku', 'CA-TEST-006');
  const result = recordCallRevenue(s, { transcriptDir: tmpDir });
  assert.strictEqual(result.entry.grossRevenue, 0, 'Test 4: unknown SKU should price at $0');
  assert.strictEqual(result.entry.pricedSku, false, 'Test 4: unknown SKU should be flagged pricedSku:false');
  console.log('PASS Test 4: unknown specialist SKU logs $0 with pricedSku:false (never fabricated)');
  passed++;
}

// Test 5: getDailyReport returns empty shape for a date with no calls
{
  const report = getDailyReport(tmpDir, '2000-01-01');
  assert.strictEqual(report.totalCalls, 0, 'Test 5: expected 0 calls for a date with no activity');
  assert.strictEqual(report.grossRevenue, 0, 'Test 5: expected $0 revenue for a date with no activity');
  console.log('PASS Test 5: getDailyReport returns clean empty shape for an unused date');
  passed++;
}

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('=== ' + passed + '/5 revenue_tracker tests passed ===');
if (passed !== 5) {
  process.exit(1);
}
