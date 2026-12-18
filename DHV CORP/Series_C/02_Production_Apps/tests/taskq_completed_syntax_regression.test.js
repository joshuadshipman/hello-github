// TASKQ-COMPLETED-SYNTAX-REGRESSION-01: queue audit must count 'done'/'completed' as COMPLETED.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { normalizeStatus, auditTailRefillQueue } = require('../task_tail_refill_runner.js');

assert.strictEqual(normalizeStatus('COMPLETED'), 'COMPLETED');
assert.strictEqual(normalizeStatus('done'), 'COMPLETED');
assert.strictEqual(normalizeStatus(' completed '), 'COMPLETED');
assert.strictEqual(normalizeStatus('pending'), 'PENDING');
assert.strictEqual(normalizeStatus(undefined), '');
assert.strictEqual(normalizeStatus(42), '');

const q = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'TASK_QUEUE.json'), 'utf8'));
const expected = q.tasks.filter(t => ['COMPLETED', 'DONE', 'COMPLETE'].includes(String(t.status).toUpperCase())).length;
const audit = auditTailRefillQueue();
assert.ok(audit.ok, 'audit ok');
assert.strictEqual(audit.completedCount, expected, 'completedCount includes legacy done syntax');
console.log(`PASS taskq_completed_syntax_regression: completed=${audit.completedCount}/${audit.taskCount} pending=${audit.pendingCount}`);
