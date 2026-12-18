'use strict';
// Item 2 (JD heard as "Jie"): a short / low-confidence name is confirmed by spelling it back before use. Local only.
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert');
const E = require('./_plumb_env');
const { ck, done } = E.runner('name_spellback');
const queueUntouched = E.guardQueue();
const m = E.engines();
const tpg = require(E.path.join(E.SPEC_DIR, 'trade_parity_guards.js'));
const SPELL_RX = /(did i get that right|is that right|spell|¿entend[ií] bien)[^?]*\b[A-Z](?:-[A-Z])+/i;

ck('unit: needsNameSpellBack flags short / low-confidence names, not a clear long name', () => {
  assert.strictEqual(typeof tpg.needsNameSpellBack, 'function', 'needsNameSpellBack missing');
  assert.ok(tpg.needsNameSpellBack('Jie', {}), 'Jie');
  assert.ok(tpg.needsNameSpellBack('JD', {}), 'JD');
  assert.ok(tpg.needsNameSpellBack('Dana Whitfield', { confidence: 0.5 }), 'low confidence');
  assert.ok(!tpg.needsNameSpellBack('Dana Whitfield', { confidence: 0.95 }), 'clear name must not be spelled back');
});
ck('unit: spellBackPrompt spells the letters ("J-D")', () => {
  const p = tpg.spellBackPrompt('JD Shipman', 'en');
  assert.ok(/J-D/.test(p) && /S-H-I-P-M-A-N/.test(p) && /\?/.test(p), p);
});
ck('engine: "Jie.  JD Shipman." at low confidence gets a spell-back, not a silent accept', () => {
  const { s } = E.plumbingSession(m);
  const t = E.sp(m.evaluateTurn(s, 'Jie.  JD Shipman.', { language: 'en', speechConfidence: 0.6 }));
  assert.ok(SPELL_RX.test(t), 'no spell-back confirmation: ' + t);
  assert.ok(!/service address/i.test(t), 'moved on without confirming: ' + t);
});
ck('engine: after "Yes" the confirmed name is stored and the flow advances to the address', () => {
  const { s } = E.plumbingSession(m);
  m.evaluateTurn(s, 'Jie.  JD Shipman.', { language: 'en', speechConfidence: 0.6 });
  const t = E.sp(m.evaluateTurn(s, 'Yes', { language: 'en' }));
  assert.ok(/service address/i.test(t), 'did not advance: ' + t);
  assert.strictEqual((s.ticket && s.ticket.callerName) || (s.fnolData && s.fnolData.callerName), 'JD Shipman');
});
ck('engine: "No, it is J D" corrects the name instead of looping', () => {
  const { s } = E.plumbingSession(m);
  m.evaluateTurn(s, 'Jie.  JD Shipman.', { language: 'en', speechConfidence: 0.6 });
  const t = E.sp(m.evaluateTurn(s, 'No, it is J D', { language: 'en' }));
  assert.ok(/service address/i.test(t) || SPELL_RX.test(t), 'stuck: ' + t);
  const t2 = E.sp(m.evaluateTurn(s, 'yes', { language: 'en' }));
  const nm = (s.ticket && s.ticket.callerName) || (s.fnolData && s.fnolData.callerName) || '';
  assert.ok(/^J\.?\s?D/i.test(nm), 'name after correction: ' + nm + ' | ' + t2);
  assert.ok(!/jie/i.test(nm), 'misheard "Jie" persisted: ' + nm);
});
ck('engine: a caller who ignores the spell-back and gives the address is NOT swallowed (name accepted, address captured, flow advances)', () => {
  const { s } = E.plumbingSession(m);
  m.evaluateTurn(s, 'Yes.', { language: 'en' }); // as on the real call: consent first, then the name
  m.evaluateTurn(s, 'Jie.  JD Shipman.', { language: 'en', speechConfidence: 0.6 });
  const t = E.sp(m.evaluateTurn(s, '3955 Buena Vista.  75204.', { language: 'en' }));
  assert.ok(/what plumbing issue/i.test(t), 'address answer was swallowed / address re-asked: ' + t);
  assert.ok(/Buena Vista/.test((s.ticket && s.ticket.serviceAddress) || ''), 'address not stored: ' + (s.ticket && s.ticket.serviceAddress));
  assert.strictEqual((s.ticket && s.ticket.callerName) || (s.fnolData && s.fnolData.callerName), 'JD Shipman');
});
ck('engine: a clear high-confidence long name is NOT spelled back (no friction)', () => {
  const { s } = E.plumbingSession(m);
  const t = E.sp(m.evaluateTurn(s, 'Dana Whitfield, yes you can text me', { language: 'en', speechConfidence: 0.97 }));
  assert.ok(!SPELL_RX.test(t), 'unneeded spell-back: ' + t);
  assert.ok(/service address/i.test(t), t);
});
ck('engine (ES): spell-back prompt is Spanish for a Spanish caller', () => {
  const p = tpg.spellBackPrompt('JD Shipman', 'es');
  assert.ok(/entend[ií]/i.test(p) && /J-D/.test(p), p);
});
ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
done(); process.exit(process.exitCode || 0);
