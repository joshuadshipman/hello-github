'use strict';
// YTAPP-261101-932 — self-test for missed_call_coverage.js (node, no deps).
const assert = require('assert');
const path = require('path');
const m = require(path.join(__dirname, '..', 'angel-voice-server', 'missed_call_coverage.js'));

const hours = { days: [1, 2, 3, 4, 5], open: '08:00', close: '17:00' };
const wedNoon = new Date(2026, 10, 4, 12, 0);   // Wed
const wedNight = new Date(2026, 10, 4, 22, 30); // Wed after close
const sunNoon = new Date(2026, 10, 1, 12, 0);   // Sun

let pass = 0;
const T = (name, fn) => { fn(); pass++; console.log(`ok - ${name}`); };

T('open during weekday hours', () => assert.strictEqual(m.isOpen(wedNoon, hours), true));
T('closed at night and on Sunday', () => {
  assert.strictEqual(m.isOpen(wedNight, hours), false);
  assert.strictEqual(m.isOpen(sunNoon, hours), false);
});
T('after hours -> ai_agent', () => assert.deepStrictEqual(m.routeCall({ at: wedNight, hours, staffAvailable: 3 }), { handler: 'ai_agent', reason: 'after_hours' }));
T('staff busy -> ai_agent', () => assert.strictEqual(m.routeCall({ at: wedNoon, hours, staffAvailable: 0 }).reason, 'staff_busy'));
T('ring timeout -> ai_agent', () => assert.strictEqual(m.routeCall({ at: wedNoon, hours, staffAvailable: 1, rangSec: 25 }).reason, 'ring_timeout'));
T('staff available -> human', () => assert.strictEqual(m.routeCall({ at: wedNoon, hours, staffAvailable: 1, rangSec: 5 }).handler, 'human'));
T('never routes to voicemail', () => {
  for (const at of [wedNoon, wedNight, sunNoon]) for (const s of [0, 1]) for (const r of [0, 30]) {
    assert.ok(['human', 'ai_agent'].includes(m.routeCall({ at, hours, staffAvailable: s, rangSec: r }).handler));
  }
});
T('invalid date throws', () => assert.throws(() => m.routeCall({ at: new Date('x'), hours })));
T('phone normalization', () => {
  assert.strictEqual(m.normalizePhone('(754) 555-0101'), '+17545550101');
  assert.strictEqual(m.normalizePhone('1-754-555-0101'), '+17545550101');
  assert.strictEqual(m.normalizePhone('555'), null);
});
T('complete lead, after hours -> P2 callback', () => {
  const route = m.routeCall({ at: wedNight, hours });
  const r = m.buildCallRecord({ callId: 'c1', at: wedNight, route, slots: { name: 'Dana', callback_number: '7545550101', service_needed: 'water heater quote' } });
  assert.strictEqual(r.complete, true);
  assert.strictEqual(r.followup.priority, 'P2');
  assert.strictEqual(r.followup.action, 'callback');
  assert.strictEqual(r.lead.callback_number, '+17545550101');
});
T('caller ID backfills missing number; missing name reported', () => {
  const r = m.buildCallRecord({ callId: 'c2', at: wedNoon, route: { handler: 'ai_agent', reason: 'staff_busy' }, slots: { service_needed: 'drain clog' }, callerId: '+1 754 555 0199' });
  assert.strictEqual(r.lead.callback_number, '+17545550199');
  assert.deepStrictEqual(r.missing_fields, ['name']);
  assert.strictEqual(r.followup.priority, 'P1');
});
T('emergency escalates P0 within 15 min', () => {
  const r = m.buildCallRecord({ callId: 'c3', at: wedNight, route: { handler: 'ai_agent', reason: 'after_hours' }, slots: { name: 'Lee', callback_number: '7545550123', service_needed: 'burst pipe in kitchen' }, transcript: 'there is water everywhere' });
  assert.strictEqual(r.emergency, true);
  assert.strictEqual(r.followup.action, 'escalate_to_on_call');
  assert.strictEqual(new Date(r.followup.due_by) - wedNight, 15 * 60000);
  assert.ok(/EMERGENCY/.test(r.followup.summary));
});
T('callId required', () => assert.throws(() => m.buildCallRecord({ at: wedNoon })));

console.log(`\n${pass}/13 passed`);
if (pass !== 13) process.exit(1);
