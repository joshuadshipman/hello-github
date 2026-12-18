'use strict';
// Item 4: the day was dropped from stored time windows ("Today. 10 a.m." stored as a bare time / lost). Local only.
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert');
const E = require('./_plumb_env');
const { ck, done } = E.runner('window_keeps_day');
const queueUntouched = E.guardQueue();
const m = E.engines();
const tpg = require(E.path.join(E.SPEC_DIR, 'trade_parity_guards.js'));

function runWindow(win, extraBefore) {
  const { s } = E.plumbingSession(m);
  for (const u of ['Dana Whitfield yes text me', '42 Oak Lane, Dallas', 'my kitchen faucet drips', 'it is the cold handle']) m.evaluateTurn(s, u, { language: 'en' });
  if (extraBefore) m.evaluateTurn(s, extraBefore, { language: 'en' });
  const t = E.sp(m.evaluateTurn(s, win, { language: 'en' }));
  return { s, t, w: (s.ticket && s.ticket.preferredWindow) || '' };
}
ck('unit: extractWindowPhrase keeps day + time for "Today.  10 a.m."', () => {
  assert.strictEqual(typeof tpg.extractWindowPhrase, 'function', 'extractWindowPhrase missing');
  const r = tpg.extractWindowPhrase('Today.  10 a.m.');
  assert.ok(/today/i.test(r.text) && /10\s?a\.?m/i.test(r.text), JSON.stringify(r));
  assert.ok(r.hasDay && r.hasTime, JSON.stringify(r));
});
ck('engine: "Today.  10 a.m." stores today AND 10 a.m.', () => {
  const { w, t } = runWindow('Today.  10 a.m.');
  assert.ok(/today/i.test(w) && /10\s?a\.?m/i.test(w), 'stored window lost the day or time: "' + w + '"');
  assert.ok(/today/i.test(t), 'confirmation does not repeat the day: ' + t);
});
ck('engine: "Thursday between 2 and 4" keeps Thursday', () => {
  const { w } = runWindow('Thursday between 2 and 4');
  assert.ok(/thursday/i.test(w) && /2/.test(w) && /4/.test(w), w);
});
ck('engine: "as soon as possible today" keeps today', () => {
  const { w } = runWindow('as soon as possible today');
  assert.ok(/today/i.test(w), w);
});
ck('engine: day given earlier ("today") and time given later ("10 a.m.") merge into one window', () => {
  const { s } = E.plumbingSession(m);
  for (const u of ['Dana Whitfield yes text me', '42 Oak Lane, Dallas', 'my kitchen faucet drips', 'Today, if possible']) m.evaluateTurn(s, u, { language: 'en' });
  m.evaluateTurn(s, '10 a.m.', { language: 'en' });
  const w = (s.ticket && s.ticket.preferredWindow) || '';
  assert.ok(/today/i.test(w) && /10/.test(w), 'merge failed: "' + w + '"');
});
ck('engine (ES): Spanish "hoy a las 10 de la mañana" keeps the day', () => {
  const r = tpg.extractWindowPhrase('Hoy a las 10 de la mañana');
  assert.ok(/hoy/i.test(r.text) && /10/.test(r.text), JSON.stringify(r));
});
ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
done(); process.exit(process.exitCode || 0);
