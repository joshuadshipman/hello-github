#!/usr/bin/env node
'use strict';
/**
 * NTLB-GEMINI-PILLAR-1-CODE-01 — runtime validation of voice_webhook_server.js exports + triggers.
 * Read-only: loads the module (no listen(), NODE_ENV=test, side effects off) and exercises pure
 * functions / trigger paths. Exit 0 = all checks pass.
 *   node voice_webhook_server_pillar1_validate.js [--target <path>]
 */
const fs = require('fs');
const path = require('path');

process.env.NODE_ENV = 'test';
process.env.UAT_SIDE_EFFECTS = 'off';
process.env.DRY_RUN = 'true';

const argIdx = process.argv.indexOf('--target');
const candidates = [
  argIdx > -1 ? process.argv[argIdx + 1] : null,
  path.join(__dirname, '..', 'voice_webhook_server.js'),
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/voice_webhook_server.js'
].filter(Boolean);
const target = candidates.find(p => fs.existsSync(p));
if (!target) { console.error('FAIL: target voice_webhook_server.js not found'); process.exit(2); }

let pass = 0; const fails = [];
function check(name, fn) {
  try { const r = fn(); if (r === false) throw new Error('returned false'); pass++; console.log('PASS  ' + name); }
  catch (e) { fails.push(name + ': ' + e.message); console.log('FAIL  ' + name + ' -> ' + e.message); }
}

const src = fs.readFileSync(target, 'utf8');
const m = require(target);

// 1. Every name in module.exports must be defined (no undefined/ReferenceError-by-export).
const exportsBlock = src.slice(src.lastIndexOf('module.exports'));
const names = exportsBlock.replace(/module\.exports\s*=\s*\{/, '').split('}')[0]
  .split(',').map(s => s.trim().split(':')[0].trim()).filter(Boolean);
check('export list parsed (>=40 names)', () => names.length >= 40);
for (const n of names) check('export defined: ' + n, () => m[n] !== undefined && m[n] !== null);

// 2. Exported functions are callable.
const fnNames = ['buildACORDPayload','resolveSpecialist','evaluateSalesTurn','evaluateHostTurn','classifyHostIntent',
  'archiveCall','affirmative','postToDashboard','decodeMulaw','encodeMulaw','buildMultiVoiceTXML','escapeXml',
  'sanitizeSpokenText','calculateDynamicAxiScore','isBargeInLockedChunk','isAxirateAuthorized','maskPhoneNumber',
  'maskPiiText','sanitizeCallForPublic','haversineMiles','parseBinaryExif','createCoachingLink','getCoachingLink',
  'submitCoachingQuiz','savePartialSession','getPartialSession','clearPartialSession','sendMissedCallRecoverySms',
  'extractNextStepStakeholderAndMeeting','evaluateVoiceJevInCallTurn'];
for (const n of fnNames) check('typeof function: ' + n, () => typeof m[n] === 'function');

// 3. Behavioural checks on pure functions / alert + trigger paths.
check('escapeXml escapes & < > " \'', () => {
  const o = m.escapeXml('a&b<c>"d\'e');
  return !/[<>"']/.test(o) && o.includes('&amp;');
});
check('mulaw encode/decode round-trip length+bounds', () => {
  const pcm = new Int16Array([0, 1000, -1000, 12000, -12000, 30000]);
  const enc = m.encodeMulaw(pcm);
  const dec = m.decodeMulaw(Buffer.from(enc));
  return dec.length === pcm.length && Array.from(dec).every((v, i) => Math.abs(v - pcm[i]) <= Math.max(600, Math.abs(pcm[i]) * 0.1));
});
check('haversineMiles ~ Dallas->Houston 225mi (+-15)', () => {
  const d = m.haversineMiles(32.7767, -96.7970, 29.7604, -95.3698);
  return d > 210 && d < 240;
});
check('haversineMiles identical points = 0', () => m.haversineMiles(10, 10, 10, 10) === 0);
check('maskPhoneNumber hides middle digits', () => {
  const o = String(m.maskPhoneNumber('+19723099156'));
  return o !== '+19723099156' && /9156$|\*/.test(o);
});
check('maskPiiText masks phone number in free text', () => !String(m.maskPiiText('call me at 972-309-9156 now')).includes('309-9156'));
check('affirmative detects yes / rejects no', () => m.affirmative('yes please', '') && !m.affirmative('no thanks', ''));
check('isAxirateAuthorized fail-closed without credentials', () => m.isAxirateAuthorized({ headers: {}, query: {}, url: '/axirate/calls' }) === false);
check('buildMultiVoiceTXML returns well-formed <Response>', () => {
  const x = m.buildMultiVoiceTXML([{ text: 'Hello there', voice: 'Polly.Joanna' }], '/voice/next', false, true, 'en');
  return typeof x === 'string' && /<Response>[\s\S]*<\/Response>/.test(x) && x.includes('<?xml');
});
check('buildMultiVoiceTXML endCall emits Hangup', () => /<Hangup\s*\/>/.test(m.buildMultiVoiceTXML([{ text: 'Bye', voice: 'Polly.Joanna' }], '/voice/next', true, false, 'en')));
check('sanitizeSpokenText expands FNOL (en) via SSML sub alias', () => m.sanitizeSpokenText('Start your FNOL', 'en').includes('alias="First Notice of Loss"'));
check('sanitizeSpokenText expands FNOL (es) to Spanish phrase', () => m.sanitizeSpokenText('FNOL', 'es') === 'Primer Aviso de Pérdida');
check('sanitizeSpokenText en: espanol -> Spanish, live -> IPA phoneme', () => {
  const o = m.sanitizeSpokenText('For español, we are live', 'en');
  return o.includes('Spanish') && !/español/i.test(o) && o.includes('ph="laɪv"');
});
check('sanitizeSpokenText empty/non-string -> empty string', () => m.sanitizeSpokenText(null) === '' && m.sanitizeSpokenText(42) === '');
check('resolveSpecialist handles unknown number without throwing', () => { m.resolveSpecialist('+10000000000', ''); return true; });
check('DID_MAP is a non-empty object', () => m.DID_MAP && typeof m.DID_MAP === 'object' && Object.keys(m.DID_MAP).length > 0);
check('classifyHostIntent returns a value for sample speech', () => m.classifyHostIntent('how much does it cost') != null);
check('getCoachingLink unknown token does not throw', () => { m.getCoachingLink('nonexistent-token-xyz'); return true; });
check('activeSessions is a Map/object, mediaStreamSessions present', () => m.activeSessions && m.mediaStreamSessions);

// 4. Trigger/alert path static audit: guards present in source.
check('server.listen guarded by require.main === module', () => /if \(require\.main === module\)\s*\{\s*server\.listen/.test(src));
check('session reaper interval present', () => /sessionReaperInterval\s*=\s*setInterval/.test(src));
check('Twilio signature validation fails closed in production', () => /NODE_ENV === 'production'[^\n]*K_SERVICE[^\n]*return false/.test(src));
check('side-effect kill switch (UAT_SIDE_EFFECTS/DRY_RUN) present', () => /UAT_SIDE_EFFECTS === 'off'/.test(src));

console.log(`\n${pass} passed, ${fails.length} failed  (target=${target})`);
if (fails.length) { console.log('FAILURES:\n' + fails.join('\n')); }
// server/wss/intervals from the module would keep the loop alive; exit explicitly.
process.exit(fails.length ? 1 : 0);
