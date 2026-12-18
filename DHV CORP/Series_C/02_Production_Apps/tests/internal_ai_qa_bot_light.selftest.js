'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildIndex, answer, tokenize } = require('./internal_ai_qa_bot_light.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-bot-selftest-'));
fs.writeFileSync(path.join(tmp, 'pto.md'), '# PTO Policy\nEmployees accrue 15 days of paid time off per year. Submit PTO requests via the HR portal.');
fs.writeFileSync(path.join(tmp, 'expenses.md'), '# Expense Policy\nAll expenses over $100 require manager approval before reimbursement.');

assert.deepStrictEqual(tokenize('What is the PTO policy?'), ['pto', 'policy']);

const index = buildIndex(tmp);
assert.strictEqual(index.N, 2, 'should index 2 docs');

const r1 = answer(index, 'How many days of PTO do employees get?');
assert.ok(r1.results.length > 0, 'should return a result for PTO question');
assert.ok(r1.results[0].file.endsWith('pto.md'), 'top result should be pto.md, got ' + r1.results[0].file);
assert.ok(/15 days/.test(r1.results[0].snippet), 'snippet should mention 15 days');

const r2 = answer(index, 'What expense amount needs manager approval?');
assert.ok(r2.results[0].file.endsWith('expenses.md'), 'top result should be expenses.md, got ' + r2.results[0].file);
assert.ok(/\$100/.test(r2.results[0].snippet), 'snippet should mention $100');

const r3 = answer(index, 'completely unrelated query xyzzy');
assert.strictEqual(r3.results.length, 0, 'no match should return empty results');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('SELFTEST PASS: internal_ai_qa_bot_light');
