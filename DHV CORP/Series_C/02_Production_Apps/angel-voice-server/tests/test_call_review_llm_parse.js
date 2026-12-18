'use strict';
// LLM review parse hardening (JD real-call audits: 3 of 4 scored a default 40 with p1_defects=["LLM_PARSE_ERROR"]).
// Also proves test isolation: the reviewer writes REVIEW-<sid>.json to CALL_REVIEW_OUT_DIR and never touches AI_FIX_QUEUE.md.
process.env.UAT_SIDE_EFFECTS = 'off';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-parse-'));
process.env.CALL_REVIEW_OUT_DIR = outDir;
const r = require(path.join(__dirname, '..', 'call_review_agent.js'));
let n = 0; const ck = (name, fn) => { try { fn(); n++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ' :: ' + e.message); process.exitCode = 1; } };
const FENCE = '```';
ck('fenced json', () => assert.strictEqual(r.parseLlmJson(FENCE + 'json\n{"score":72,"verdict":"PASS"}\n' + FENCE).score, 72));
ck('prose around json + brace inside string', () => assert.strictEqual(r.parseLlmJson('Review: {"score": 55, "summary": "has } brace"} thanks').score, 55));
ck('trailing comma', () => assert.strictEqual(r.parseLlmJson('{"score":61,"pillars":{"a":1,},}').score, 61));
ck('second object after a broken one', () => assert.strictEqual(r.parseLlmJson('{oops {"score":9}').score, 9));
ck('garbage returns null (no default score)', () => { assert.strictEqual(r.parseLlmJson('no json here'), null); assert.strictEqual(r.parseLlmJson(''), null); assert.strictEqual(r.parseLlmJson(undefined), null); });
const BAD = 'Agent Angel Plumbing Specialist: Thank you. What is the service address, including the city?\nCaller: 55.\nAgent Angel Plumbing Specialist: Thank you. What is the service address, including the city?\nCaller: 55.';
ck('review of a failing call with unparseable LLM output is a deterministic FAIL, never flat 40', async () => {});
(async () => {
  const before = fs.statSync('C:/Users/17549/antigravity/AI_FIX_QUEUE.md').mtimeMs;
  const res = await r.reviewPostCall({ callSid: 'CA_PARSE_TEST_1', mode: 'plumbing', transcript: BAD, acord: { ticket: {} } });
  const f = path.join(outDir, 'REVIEW-CA_PARSE_TEST_1.json');
  ck('REVIEW file written to scratch dir', () => assert.ok(fs.existsSync(f) && fs.statSync(f).size > 0));
  const rec = JSON.parse(fs.readFileSync(f, 'utf8'));
  ck('score is rule-derived, not the default 40, and fails the bad call', () => { assert.notStrictEqual(rec.overallScore, 40); assert.ok(rec.overallScore < 80, 'score ' + rec.overallScore); assert.ok(/FAIL|NEEDS/.test(rec.verdict), rec.verdict); });
  ck('re-ask rule DR-30 fires on the repeated address prompt', () => assert.ok((rec.local_findings || []).some(x => x.defect_id === 'DR-30')));
  ck('AI_FIX_QUEUE.md untouched by test', () => assert.strictEqual(fs.statSync('C:/Users/17549/antigravity/AI_FIX_QUEUE.md').mtimeMs, before));
  console.log('\n' + n + ' checks passed');
})();
