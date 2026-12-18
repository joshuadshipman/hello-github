'use strict';

/**
 * _test_claimscore_db_schema.js
 * Verification suite for BACKLOG-FAIL-P6b-002: claimscore_db_schema.js
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');

const ClaimScoreDB = require('./claimscore_db_schema.js');

async function runTests() {
  console.log('Running claimscore_db_schema test suite...');

  // Test 1: File substance and $0 compliance
  const targetPath = path.resolve(__dirname, 'claimscore_db_schema.js');
  assert.ok(fs.existsSync(targetPath), 'claimscore_db_schema.js must physically exist');
  const stat = fs.statSync(targetPath);
  assert.ok(stat.size > 50, `File must be >50 bytes (actual: ${stat.size})`);
  const content = fs.readFileSync(targetPath, 'utf8');
  assert.ok(!content.includes('mongodb'), 'Must not require external metered databases');
  assert.ok(!content.includes('aws-sdk'), 'Must not require AWS SDK');
  console.log('✔ Test 1: File substance and $0 compliance verified');

  // Test 2: Static schema constants
  assert.strictEqual(ClaimScoreDB.TABLE_NAME, 'claim_scores');
  assert.ok(ClaimScoreDB.CREATE_TABLE_SQL.includes('CREATE TABLE IF NOT EXISTS claim_scores'));
  assert.ok(ClaimScoreDB.CREATE_TRIGGER_SQL.includes('CREATE TRIGGER IF NOT EXISTS'));
  assert.ok(ClaimScoreDB.CREATE_INDEX_SQL.includes('CREATE INDEX IF NOT EXISTS'));
  assert.ok(typeof ClaimScoreDB.COLUMNS === 'object' && ClaimScoreDB.COLUMNS !== null, 'COLUMNS must be an object');
  assert.ok('claim_id' in ClaimScoreDB.COLUMNS);
  assert.ok('score' in ClaimScoreDB.COLUMNS);
  assert.ok('liability_clarity' in ClaimScoreDB.COLUMNS);
  console.log('✔ Test 2: Static DDL and schema metadata verified');

  // Test 3: In-Memory / SQLite Database instantiation
  const db = new ClaimScoreDB({ inMemory: true });
  assert.ok(db, 'ClaimScoreDB instance must be created');
  assert.ok(db.backend === 'node:sqlite' || db.backend === 'in-memory-fallback');
  console.log(`✔ Test 3: Database initialized with backend: ${db.backend}`);

  // Test 4: Record insertion via addScore (object input)
  const scoreData1 = {
    claim_id: 'CLM-2026-TX-001',
    score: 91.5,
    scorer: 'agent-claims-evaluator',
    liability_clarity: 0.95,
    severity_index: 0.85,
    documentation_completeness: 0.90,
    fraud_flags: ['UNUSUAL_LOSS_TIME'],
    scoring_metrics: { turnaround_sec: 14, confidence: 0.98 }
  };
  const inserted1 = db.addScore(scoreData1);
  assert.ok(inserted1.id >= 1, 'Inserted ID must be >= 1');
  assert.strictEqual(inserted1.claim_id, 'CLM-2026-TX-001');
  assert.strictEqual(inserted1.score, 91.5);
  console.log('✔ Test 4: Record insertion via addScore verified');

  // Test 5: Record insertion via insertScore alias
  const scoreData2 = {
    claim_id: 'CLM-2026-TX-002',
    score: 87.0,
    scorer: 'agent-claims-evaluator',
    liability_clarity: 0.80,
    severity_index: 0.70,
    documentation_completeness: 0.85,
    fraud_flags: [],
    scoring_metrics: { turnaround_sec: 11, confidence: 0.92 }
  };
  const inserted2 = db.insertScore(scoreData2);
  assert.ok(inserted2.id >= 2, 'Inserted ID must be >= 2');
  assert.strictEqual(inserted2.claim_id, 'CLM-2026-TX-002');
  console.log('✔ Test 5: Record insertion via insertScore alias verified');

  // Test 6: Record retrieval by claim_id
  const retrieved1 = db.getScoreByClaimId('CLM-2026-TX-001');
  assert.ok(retrieved1, 'Must retrieve record');
  assert.strictEqual(retrieved1.claim_id, 'CLM-2026-TX-001');
  assert.strictEqual(retrieved1.score, 91.5);
  assert.strictEqual(retrieved1.scorer, 'agent-claims-evaluator');
  console.log('✔ Test 6: Record retrieval by claim_id verified');

  // Test 7: Record update
  const updateResult = db.updateScore('CLM-2026-TX-001', {
    score: 95.0,
    liability_clarity: 1.0
  });
  assert.strictEqual(updateResult.changes, 1, 'Must update exactly 1 record');
  const retrievedUpdated = db.getScoreByClaimId('CLM-2026-TX-001');
  assert.strictEqual(retrievedUpdated.score, 95.0);
  assert.strictEqual(retrievedUpdated.liability_clarity, 1.0);
  console.log('✔ Test 7: Record update verified');

  // Test 8: All records retrieval
  const allRecords = db.getAllScores();
  assert.strictEqual(allRecords.length, 2, 'Must have 2 total records');
  console.log('✔ Test 8: getAllScores verified');

  // Test 9: Record deletion
  const deleteResult = db.deleteScore('CLM-2026-TX-002');
  assert.strictEqual(deleteResult.changes, 1, 'Must delete exactly 1 record');
  const deletedCheck = db.getScoreByClaimId('CLM-2026-TX-002');
  assert.strictEqual(deletedCheck, null, 'Deleted record must return null');
  console.log('✔ Test 9: Record deletion verified');

  // Test 10: Input validation & error handling
  assert.throws(() => {
    db.addScore({ claim_id: '', score: 90 });
  }, /claim_id must be a non-empty string/, 'Must reject empty claim_id');

  assert.throws(() => {
    db.addScore({ claim_id: 'CLM-003', score: NaN });
  }, /score must be a finite number/, 'Must reject NaN score');

  console.log('✔ Test 10: Input validation and rejection of invalid data verified');

  db.close();
  console.log('\nAll 10 tests in _test_claimscore_db_schema.js PASSED successfully.');
}

runTests().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
