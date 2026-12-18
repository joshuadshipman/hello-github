'use strict';
// Item 3 (JD: the single "Thank you." every turn): rotating acknowledgements that reflect what the caller said;
// never the same acknowledgement on consecutive turns. Local only.
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert');
const E = require('./_plumb_env');
const { ck, done } = E.runner('ack_rotation');
const queueUntouched = E.guardQueue();
const m = E.engines();
const tpg = require(E.path.join(E.SPEC_DIR, 'trade_parity_guards.js'));
const lead = t => (String(t).match(/^[^.?!—]*[.?!—]?/) || [''])[0].trim().toLowerCase();

ck('unit: pickAck never returns the previous acknowledgement (200 draws)', () => {
  assert.strictEqual(typeof tpg.pickAck, 'function', 'pickAck missing');
  let last = '';
  for (let i = 0; i < 200; i++) {
    const a = tpg.pickAck({ lang: 'en', field: 'serviceAddress', value: '42 Oak Lane', lastAck: last, baseAck: 'Thank you.', turn: i });
    assert.ok(a && a !== last, 'repeat at draw ' + i + ': ' + a); last = a;
  }
});
ck('unit: the acknowledgement reflects the caller content for the service address', () => {
  const a = tpg.pickAck({ lang: 'en', field: 'serviceAddress', value: '3955 Buena Vista', lastAck: '', baseAck: 'Thank you.', turn: 0 });
  assert.ok(/3955 Buena Vista/.test(a), 'address not reflected: ' + a);
});
ck('engine: a full intake never opens two consecutive bot turns with the same acknowledgement', () => {
  const { s, g } = E.plumbingSession(m);
  const answers = [[/first and last name/, 'Dana Whitfield, yes you can text me'], [/service address/, '42 Oak Lane, Plano, Texas'],
    [/what plumbing issue/, 'my kitchen faucet drips'], [/emergency that needs|schedule a visit/, 'it is not urgent'], [/what day and time|time window/, 'tomorrow between 9 and 11'],
    [/link right now|upload photos/, 'no thanks'], [/accurate|confirm/, 'yes that is correct']];
  const bot = [g]; let last = g;
  for (let i = 0; i < 12; i++) {
    const hit = answers.find(([re]) => re.test(last.toLowerCase()));
    const r = m.evaluateTurn(s, hit ? hit[1] : 'yes', { language: 'en' }); last = E.sp(r); bot.push(last); if (r.isFinal) break;
  }
  assert.ok(bot.length >= 6, 'call too short: ' + bot.length);
  for (let i = 2; i < bot.length; i++) {
    const a = lead(bot[i - 1]), b = lead(bot[i]);
    if (a.length > 3 && /^(thank you|thanks|got it|perfect|sounds good|okay|understood|noted)/.test(a)) assert.notStrictEqual(a, b, 'identical consecutive acknowledgement: "' + a + '"');
  }
  const leads = bot.slice(1).map(lead).filter(l => /^(thank you|thanks|got it|perfect|sounds good|okay|understood|noted)/.test(l));
  const thankYouOnly = leads.filter(l => /^thank you[.,]?$/.test(l));
  assert.ok(thankYouOnly.length < 2, 'bare "Thank you." used ' + thankYouOnly.length + ' times: ' + leads.join(' | '));
  assert.ok(new Set(leads).size >= 3, 'acknowledgement variety too low: ' + leads.join(' | '));
});
ck('engine: the acknowledgement after the address reflects the street', () => {
  const { s } = E.plumbingSession(m);
  m.evaluateTurn(s, 'Dana Whitfield, yes you can text me', { language: 'en' });
  const t = E.sp(m.evaluateTurn(s, '3955 Buena Vista, Dallas', { language: 'en' }));
  assert.ok(/Buena Vista/i.test(t), 'address ack does not reflect the caller content: ' + t);
});
ck('no queue rows written by the test run', () => assert.ok(queueUntouched(), 'AI_FIX_QUEUE.md changed'));
done(); process.exit(process.exitCode || 0);
