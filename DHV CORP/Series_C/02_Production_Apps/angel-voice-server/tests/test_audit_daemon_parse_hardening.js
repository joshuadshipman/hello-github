'use strict';
// Item 9: the script that wrote AUDIT_CA*.json with a flat score 40 / "LLM_PARSE_ERROR" is scripts/call_ingest_and_audit_daemon.js
// (runGroqAudit). Its parser must be hardened like call_review_agent.js: tolerant parse, retry next model, then a RULE-DERIVED
// score (never a flat default) with an explicit LLM_PARSE_ERROR finding. LLM calls are mocked; no network, no queue writes.
process.env.UAT_SIDE_EFFECTS = 'off';
const assert = require('assert');
const E = require('./_plumb_env');
const { ckAsync, ck, done } = E.runner('audit_daemon_parse');
const queueUntouched = E.guardQueue();
const D = require(process.env.DAEMON_FILE || 'C:/Users/17549/antigravity/scripts/call_ingest_and_audit_daemon.js');
const GOOD_T = 'Agent Angel Plumbing Specialist: May I start with your first and last name?\nCaller: Dana Whitfield\nAgent Angel Plumbing Specialist: Thank you, Dana. What is the service address?\nCaller: 42 Oak Lane, Plano\nAgent Angel Plumbing Specialist: What plumbing issue can we help you with?\nCaller: water heater not heating';
const BAD_T = 'Agent Angel Plumbing Specialist: What is your name?\nCaller: JD\nAgent Angel Plumbing Specialist: What is your name?\nCaller: I said JD\nAgent Angel Plumbing Specialist: What is your name?\nCaller: JD Shipman\nAgent Angel Plumbing Specialist: What is your name?\nCaller: hello?';
const META = { specialist: 'plumbing', from: '+15550001111', duration: 120 };
const garbage = async () => 'Sure! Here is my analysis: the call went OK <<<not json>>> {score: forty,';

(async () => {
  ck('parseLlmJson exists and tolerates fences / prose / trailing commas', () => {
    assert.strictEqual(typeof D.parseLlmJson, 'function', 'parseLlmJson not exported (parser not hardened)');
    assert.strictEqual(D.parseLlmJson('```json\n{"score": 81, "p0_defects": []}\n```').score, 81);
    assert.strictEqual(D.parseLlmJson('Here you go: {"score": 62, "band": "NEEDS_OPTIMIZATION",} thanks').score, 62);
    assert.strictEqual(D.parseLlmJson('not json at all'), null);
  });
  await ckAsync('garbage LLM output on every model -> rule-derived score with LLM_PARSE_ERROR (not flat 40 / 75)', async () => {
    assert.strictEqual(typeof D.runGroqAudit, 'function', 'runGroqAudit not exported');
    const a = await D.runGroqAudit('CA_T1', GOOD_T, META, { complete: garbage, models: ['m1', 'm2', 'm3'] });
    assert.ok(a.p1_defects.some(x => /LLM_PARSE_ERROR/.test(x)), 'LLM_PARSE_ERROR not surfaced: ' + JSON.stringify(a.p1_defects));
    assert.notStrictEqual(a.score, 40, 'flat default 40');
    assert.notStrictEqual(a.score, 75, 'flat default 75');
  });
  await ckAsync('two different bad calls do not get the same number (score is derived from the transcript, not a constant)', async () => {
    const a = await D.runGroqAudit('CA_T2', GOOD_T, META, { complete: garbage, models: ['m1'] });
    const b = await D.runGroqAudit('CA_T3', BAD_T, META, { complete: garbage, models: ['m1'] });
    assert.notStrictEqual(a.score, b.score, 'identical scores for different transcripts: ' + a.score);
    assert.ok(b.score < a.score, 'the re-asking transcript must score lower: good=' + a.score + ' bad=' + b.score);
  });
  await ckAsync('first model garbage, second model valid JSON in prose -> retried and the valid score is used', async () => {
    let n = 0;
    const complete = async () => (++n === 1 ? 'garbage' : 'Result:\n```json\n{"score": 88, "band": "ACCEPTABLE", "p0_defects": [], "p1_defects": [], "summary": "ok", "recommended_code_fixes": []}\n```');
    const a = await D.runGroqAudit('CA_T4', GOOD_T, META, { complete, models: ['m1', 'm2'] });
    assert.strictEqual(a.score, 88); assert.strictEqual(n, 2);
    assert.ok(!(a.p1_defects || []).some(x => /LLM_PARSE_ERROR/.test(x)));
  });
  await ckAsync('a thrown LLM error on all models still returns a rule-derived audit (no crash, no flat 40)', async () => {
    const a = await D.runGroqAudit('CA_T5', BAD_T, META, { complete: async () => { throw new Error('HTTP 429'); }, models: ['m1', 'm2'] });
    assert.ok(typeof a.score === 'number' && a.score !== 40 && a.score !== 75, 'score=' + a.score);
  });
  await ckAsync('score outside 0-100 from the model is clamped', async () => {
    const a = await D.runGroqAudit('CA_T6', GOOD_T, META, { complete: async () => '{"score": 250}', models: ['m1'] });
    assert.strictEqual(a.score, 100);
  });
  ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
  done(); process.exit(process.exitCode || 0);
})();
