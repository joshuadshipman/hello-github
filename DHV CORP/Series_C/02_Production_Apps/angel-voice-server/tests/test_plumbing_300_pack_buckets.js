'use strict';
// Item 7: plumbing_300_validator.js was 240/300. Failure buckets and fixes (re-run on every test run):
//   (A) engine gaps fixed earlier today (see readiness JSON);
//   (B) ENGINE bug: a street number in an address ("I am at 708 Main Street") was read as a time window ("at 70") -> 10 garbled-ASR calls;
//   (C) GRADER/HARNESS bug (proven with PLB-300-113): the fixed script never answered the engine's issue clarifier questions
//       (qIssue_*), so the scripted replies landed one question early and the call ended with the summary recited but not confirmed.
// The validator is run in a child process with PLUMBING_300_OUT_DIR redirected to a scratch dir (committed report files untouched).
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert'), os = require('os'), cp = require('child_process');
const E = require('./_plumb_env');
const { ck, done } = E.runner('plumbing_300_pack');
const queueUntouched = E.guardQueue();
const VALIDATOR = E.path.join(E.APP_DIR, 'plumbing_300_call_pack', 'plumbing_300_validator.js');
const tpg = require(E.path.join(E.SPEC_DIR, 'trade_parity_guards.js'));
const m = E.engines();

ck('engine: a street number after "at" is NOT a time window ("I am at 708 Main Street")', () => {
  for (const u of ['I am at 708 Main Street in Broken Bow', 'pipe burst, I am at 840 West Main Street', 'estoy a 84 Calle Principal']) {
    const r = tpg.extractWindowPhrase(u);
    assert.ok(!r || !r.hasTime, 'address digits read as a time: ' + u + ' => ' + JSON.stringify(r));
  }
  assert.ok(tpg.extractWindowPhrase('tomorrow at 9 a.m.').hasTime, 'real time lost');
  assert.ok(tpg.extractWindowPhrase('around 3:30 pm').hasTime, 'real time lost');
});
ck('engine: garbled-ASR call with the address embedded never stores "at <digits>" as the window', () => {
  const { s } = E.plumbingSession(m, 'CA_300_ADDR');
  for (const u of ['Raymond Bishop, I am at 708 Main Street in Broken Bow, OK 74728 and yes text me', 'a pipe burst under my kitchen sink pouring water everywhere']) m.evaluateTurn(s, u, { language: 'en' });
  const w = (s.ticket && s.ticket.preferredWindow) || '';
  assert.ok(!/^at\s+\d+$/i.test(w), 'window=' + w);
});
ck('grader bug proof PLB-300-113: sewer call WITHOUT answering the clarifiers ends unconfirmed; WITH an adaptive answer it confirms', () => {
  const run = (adaptive) => {
    const { s } = E.plumbingSession(m, 'CA_113_' + adaptive);
    const script = ['Hi, I am Craig Dixon, yes this is my mobile phone.', '1240 Buffalo Gap Road, Abilene, TX 79605', 'The sewer cleanout in the yard is overflowing and drains inside are gurgling and backing up', 'Today between 2 PM and 4 PM', 'Yes, please text me the photo link.', 'Yes, that is accurate.'];
    const pending = () => { const f = s.dynamicFlow; const a = Array.isArray(f) ? f[s.step - 1] : null; return a && /^qIssue_/.test(String(a.q || '')) && !s.ticket[a.field]; };
    let asked = 0;
    for (const u of script) { while (adaptive && pending() && asked < 6) { asked++; m.evaluateTurn(s, 'It is coming up from the main floor drain inside the house and we stopped using the water.', { language: 'en' }); } m.evaluateTurn(s, u, { language: 'en' }); }
    return { s, asked };
  };
  const fixed = run(false);
  assert.ok(/qIssue_/.test(JSON.stringify(fixed.s.dynamicFlow || [])), 'engine did not insert clarifier steps for a sewer backup (premise of the proof)');
  assert.ok(!(fixed.s.ticket.summaryConfirmed && fixed.s.intakeComplete), 'fixed script unexpectedly confirmed: engine is fine, grader premise differs');
  const adaptive = run(true);
  assert.ok(adaptive.asked >= 1, 'no clarifier was pending');
  assert.ok(adaptive.s.ticket.summaryConfirmed === true && adaptive.s.intakeComplete === true, 'engine did not complete when the clarifiers were answered: ' + JSON.stringify({ c: adaptive.s.ticket.summaryConfirmed, i: adaptive.s.intakeComplete }));
});
ck('300-call pack: validator child process reports 300/300 with zero P0/P1 review findings', () => {
  const out = E.fs.mkdtempSync(E.path.join(os.tmpdir(), 'p300-'));
  const r = cp.spawnSync(process.execPath, [VALIDATOR], { env: Object.assign({}, process.env, { PLUMBING_300_OUT_DIR: out, UAT_SIDE_EFFECTS: 'off', SKIP_ARCHIVE_DISK_IO: 'true' }), encoding: 'utf8', timeout: 240000, maxBuffer: 1 << 28 });
  const rep = JSON.parse(E.fs.readFileSync(E.path.join(out, 'validation_report.json'), 'utf8'));
  assert.strictEqual(rep.totalCalls, 300);
  assert.strictEqual(rep.passedCalls, 300, 'passed ' + rep.passedCalls + '/300; failed ids: ' + (rep.failedCalls || []).map(f => f.id).join(','));
  assert.strictEqual(rep.callReviewZeroDefectCount, 300, 'review findings on ' + (300 - rep.callReviewZeroDefectCount) + ' calls');
  console.log('  300-pack: ' + rep.passedCalls + '/' + rep.totalCalls + ', exit=' + r.status + ', avg Axi ' + rep.averageAxiScore);
});
ck('300-call pack: acknowledgements never use the DR-21 banned filler ("Got it -")', () => {
  const g = E.fs.readFileSync(E.path.join(E.SPEC_DIR, 'trade_parity_guards.js'), 'utf8');
  assert.ok(!/'Got it \\u2014 '/.test(g), 'ack still emits the banned "Got it —" filler');
  for (const a of tpg.ACK_POOL.en) assert.ok(!/got\s+it\s*[—–-]|got\s+it,\s+understood|ok,?\s*got/i.test(a), a);
});
ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
done(); process.exit(process.exitCode || 0);
