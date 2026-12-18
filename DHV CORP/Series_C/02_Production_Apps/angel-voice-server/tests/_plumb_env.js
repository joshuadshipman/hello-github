'use strict';
// Shared helpers for the 2026-12-03 plumbing voice-defect tests.
// SPEC_DIR (optional) points at an alternate angel-voice-server dir (e.g. a pre-fix copy) so a test can be shown failing BEFORE the fix.
// Local only: no network, no Twilio, no queue writes. Every test asserts AI_FIX_QUEUE.md is untouched via guardQueue().
const fs = require('fs'), path = require('path');
const SPEC_DIR = process.env.SPEC_DIR ? path.resolve(process.env.SPEC_DIR) : path.join(__dirname, '..');
const APP_DIR = path.resolve(SPEC_DIR, '..');
const QUEUE = 'C:/Users/17549/antigravity/AI_FIX_QUEUE.md';
function guardQueue() {
  const before = fs.existsSync(QUEUE) ? fs.statSync(QUEUE).mtimeMs : 0;
  return () => (fs.existsSync(QUEUE) ? fs.statSync(QUEUE).mtimeMs : 0) === before;
}
function runner(label) {
  let pass = 0, fail = 0;
  const ck = (name, fn) => {
    try { fn(); pass++; console.log('PASS ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + String(e && e.message).slice(0, 300)); process.exitCode = 1; }
  };
  const ckAsync = async (name, fn) => {
    try { await fn(); pass++; console.log('PASS ' + name); }
    catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + String(e && e.message).slice(0, 300)); process.exitCode = 1; }
  };
  const done = () => { console.log('\n' + label + ': ' + pass + ' passed, ' + fail + ' failed'); };
  return { ck, ckAsync, done };
}
const sp = r => (r && r.speechChunks || []).map(c => c.text).join(' ');
function engines() { return require(path.join(SPEC_DIR, 'specialist_engines')); }
function plumbingSession(m, sid) {
  const s = m.createSession('plumbing', sid || ('CA_T_' + Math.random().toString(36).slice(2)), '+17545551234', {});
  const g = sp(m.evaluateTurn(s, '', { language: 'en' }));
  return { s, g };
}
module.exports = { SPEC_DIR, APP_DIR, guardQueue, runner, sp, engines, plumbingSession, fs, path };
