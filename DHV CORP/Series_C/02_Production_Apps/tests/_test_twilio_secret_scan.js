/**
 * GL-SEC-01 self-test: Twilio secrets-scan hardening (keyword: twilio).
 *
 * Sourced from ingested video brief GL-SEC-01.md. Guards the voice/SMS agent core
 * (sms_inbound_engine.js, specialist_engines.js) against hardcoded Twilio Account
 * SID / Auth Token literals — credentials must always be read from process.env.
 * Also regression-tests that the scan itself stays fast: a secrets scan that adds
 * meaningful latency to the voice/SMS webhook request path would be worse than no
 * scan at all, so this asserts a hard time budget.
 */
'use strict';

const assert = require('assert');
const path = require('path');
const { scanSource, scanFiles } = require('../security_secret_scan');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
  console.log('  PASS: ' + msg);
}

console.log('=== GL-SEC-01: Twilio Secrets Scan Test Suite ===\n');

// 1. Negative control — a hardcoded Account SID literal must be caught.
console.log('[Test 1] Scanner detects a hardcoded Twilio Account SID literal');
{
  const bad = "const sid = 'AC1234567890abcdef1234567890abcdef';";
  const findings = scanSource(bad, 'synthetic.js');
  ok(findings.length === 1, 'hardcoded Account SID literal flagged exactly once');
  ok(findings[0].reason.includes('Account SID'), 'finding reason names the Account SID');
}

// 2. Negative control — a hardcoded Auth Token literal assigned to a twilio-looking var.
console.log('\n[Test 2] Scanner detects a hardcoded Twilio Auth Token literal');
{
  const bad = "const twilioAuthToken = 'deadbeefdeadbeefdeadbeefdeadbeef';";
  const findings = scanSource(bad, 'synthetic.js');
  ok(findings.length === 1, 'hardcoded Auth Token literal flagged exactly once');
  ok(findings[0].reason.includes('Auth Token'), 'finding reason names the Auth Token');
}

// 3. Positive control — env-sourced credentials must NOT be flagged.
console.log('\n[Test 3] Scanner does not flag env-sourced Twilio credentials');
{
  const good = "const auth = process.env.TWILIO_ACCOUNT_SID + ':' + process.env.TWILIO_AUTH_TOKEN;";
  const findings = scanSource(good, 'synthetic.js');
  ok(findings.length === 0, 'process.env-sourced credentials produce zero findings');
}

// 4. Positive control — an unrelated 32-hex value (e.g. a sha256 prefix) is not a false positive.
console.log('\n[Test 4] Scanner ignores unrelated 32-hex literals (no twilio-credential variable name)');
{
  const good = "const sha256Prefix = 'deadbeefdeadbeefdeadbeefdeadbeef';";
  const findings = scanSource(good, 'synthetic.js');
  ok(findings.length === 0, 'non-credential 32-hex literal produces zero findings');
}

// 5. Real agent-core files: zero hardcoded Twilio secrets, and the scan is fast.
console.log('\n[Test 5] Agent-core voice/SMS files have zero hardcoded Twilio secrets');
{
  const root = path.join(__dirname, '..');
  const targets = [
    path.join(root, 'sms_inbound_engine.js'),
    path.join(root, 'specialist_engines.js'),
  ];
  const { findings, filesScanned, elapsedMs } = scanFiles(targets);
  ok(filesScanned === 2, 'both agent-core target files were found and scanned');
  ok(findings.length === 0, 'zero hardcoded Twilio secrets in agent-core files: ' + JSON.stringify(findings));
  ok(elapsedMs < 250, 'secrets scan completes within latency budget (250ms): took ' + elapsedMs + 'ms');
}

console.log('\n=== ' + pass + ' assertions passed. GL-SEC-01 Twilio secrets scan: PASS ===');
