'use strict';
// Replays the caller turns of JD's 4 REAL calls to the 754 plumbing line against the local canonical engine.
// Source: C:/Users/17549/data/call_reviews/AUDIT_<CallSid>.json (record.transcript). Local only. No network.
// Output: PLUMBING_REAL_REPLAY_OUT=<dir>/real_calls_replay.json
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..', '..');
const m = require(path.join(APP, 'specialist_engines'));
const dash = require(path.join(APP, 'post_call_dashboard'));
const web = fs.readFileSync(path.join(APP, 'voice_webhook_server.js'), 'utf8');
const sp = r => (r.speechChunks || []).map(c => c.text).join(' ');
const DIR = process.env.REAL_CALLS_DIR || 'C:/Users/17549/data/call_reviews';
const CALLS = { CA712d524c201b84a856d5bfb6a9316461: 'sep18_demo_water_heater', CA279ad8f75581b035e5f9550e9054587b: 'sep14_broken_faucet', CA8bdb681a5e7af035d7eac0c847957e41: 'sep14_9am_estimate', CAda7583e7d8cc3f1e2613c84fd11f8225: 'sep13_water_heater_quote' };
const out = {};
function t(call, id, desc, fn) { const k = call + '/' + id; try { fn(); out[k] = { defect: desc, pass: true }; console.log('PASS ' + k); } catch (e) { out[k] = { defect: desc, pass: false, detail: e.message }; console.log('FAIL ' + k + ' :: ' + e.message); } }
function callerTurns(sid) {
  const f = path.join(DIR, 'AUDIT_' + sid + '.json');
  if (!fs.existsSync(f)) throw new Error('missing real-call file ' + f);
  const tr = JSON.parse(fs.readFileSync(f, 'utf8')).record.transcript;
  return tr.split('\n').filter(l => /^Caller:/.test(l)).map(l => l.replace(/^Caller:\s*/, '').trim());
}
function replay(turns, from) {
  const s = m.createSession('plumbing', 'CA_REAL_' + Math.random(), from || '+17549990710', {});
  const bot = [sp(m.evaluateTurn(s, '', { language: 'en' }))];
  for (const u of turns) { const r = m.evaluateTurn(s, u, { language: 'en' }); bot.push(sp(r)); if (r.isFinal) break; }
  return { s, bot, all: bot.join('\n'), tr: s.transcript };
}
const dup = (arr) => { const seen = new Set(); for (const b of arr) for (const q of (b.match(/[^.?!]*\?/g) || [])) { const k = q.toLowerCase().replace(/[^a-z ]/g, '').replace(/\bthank you\b/g, '').replace(/\s+/g, ' ').trim(); if (k.split(' ').length < 4) continue; if (seen.has(k)) return k; seen.add(k); } return null; };

// ---- Sep 18 demo (CA712d52) -------------------------------------------------------------------------------------
const C1 = 'CA712d524c201b84a856d5bfb6a9316461';
t(C1, 'host_overview_is_plumbing', 'Matthew described the CLAIMS product (FNOL, vehicle details, coverage, SIU, ACORD) on the plumbing demo line', () => {
  const mm = web.match(/Q_OVERVIEW_PLUMBING:\s*"([^"]+)"/g) || [];
  assert.strictEqual(mm.length, 2, 'EN+ES plumbing overview copy missing');
  for (const x of mm) { assert.ok(!/First Notice|FNOL|vehicle|coverage|SIU|ACORD|claim|Primer Aviso|veh[ií]culo|cobertura|reclamo/i.test(x), 'claims term in plumbing host copy: ' + x.slice(0, 120)); assert.ok(x.split(/[.?!]\s/).length <= 3, 'not 1-2 sentences'); }
  assert.ok(/pack\[intent \+ '_PLUMBING'\]/.test(web), 'plumbing variant selector missing');
});
t(C1, 'host_pricing_ladder_only', 'Host pricing quoted retired trial / $99 figures', () => {
  const mm = web.match(/Q_PRICING_PLUMBING:\s*"([^"]+)"/g) || [];
  assert.strictEqual(mm.length, 2);
  for (const x of mm) { assert.ok(!/14-day|14 días|\$99|\$199|\$299|\$499|5[- ]job|5 trabajos/i.test(x), 'retired pricing claim: ' + x.slice(0, 160)); assert.ok(/\$249/.test(x) && /\$449/.test(x), 'ladder missing'); }
});
const r1 = replay(callerTurns(C1).slice(3)); // turns after the host layer hands off
t(C1, 'bare_yes_then_name_not_reasked_with_apology', '"Yes." to combined name+consent question triggered "I didn\'t catch your name" and a re-ask loop', () => {
  assert.ok(!/didn't catch your name/i.test(r1.bot[1]), 'apology re-ask on bare yes: ' + r1.bot[1]);
  assert.strictEqual(r1.s.ticket.smsConsent, true, 'consent not captured');
  assert.ok(/shipman/i.test(r1.s.ticket.callerName || ''), 'name not captured: ' + r1.s.ticket.callerName);
});
t(C1, 'no_filler_ack_and_no_verbatim_reask', '"Got it, understood — thank you." on every turn / repeated prompts', () => {
  assert.strictEqual(dup(r1.bot), null, 'repeated question: ' + dup(r1.bot));
  const acks = r1.bot.map(b => (b.match(/^(Thank you|Got it|Understood)[^.?!]*[.!]/) || [''])[0]).filter(Boolean);
  assert.ok(!/Got it, understood/i.test(acks.join(' ')), 'old filler ack');
});
t(C1, 'availability_question_answered', '"when do you have someone available? what\'s on the calendar?" ignored and window question repeated', () => {
  const s = m.createSession('plumbing', 'CA_AV', '+17549990710', {}); m.evaluateTurn(s, '', { language: 'en' });
  for (const u of ['Yes.', 'JD Shipman', '3955 Buena Vista, Dallas', 'I have a busted water heater', 'gas tank', 'no hot water at all']) m.evaluateTurn(s, u, { language: 'en' });
  const a = sp(m.evaluateTurn(s, "I told you today. And when do you have someone available? What's on the calendar? What options do I have?", { language: 'en' }));
  assert.ok(/dispatcher confirms the exact arrival/i.test(a), 'availability not answered: ' + a.slice(0, 200));
  assert.ok(/sorry/i.test(a), 'no frustration recovery');
});
t(C1, 'today_if_possible_fills_window', '"Today, if possible." still got "What day and time window"', () => {
  const s = m.createSession('plumbing', 'CA_TD', '+17549990710', {}); m.evaluateTurn(s, '', { language: 'en' });
  for (const u of ['Yes.', 'JD Shipman', '3955 Buena Vista, Dallas', 'my toilet is overflowing']) m.evaluateTurn(s, u, { language: 'en' });
  const x = sp(m.evaluateTurn(s, 'Today, if possible.', { language: 'en' }));
  assert.ok(!/what day and time window/i.test(x), 'window re-asked after "today": ' + x.slice(0, 160));
});
t(C1, 'water_heater_safety_guidance', 'No shut-off guidance for a busted water heater', () => {
  const s = m.createSession('plumbing', 'CA_WH', '+17549990710', {}); m.evaluateTurn(s, '', { language: 'en' });
  const x = sp(m.evaluateTurn(s, 'My water heater burst and water is everywhere', { language: 'en' }));
  assert.ok(/cold water supply valve|shut off/i.test(x) && /gas|breaker/i.test(x), 'no heater/gas/power guidance: ' + x.slice(0, 200));
});
t(C1, 'no_mock_claims_data_in_plumbing_record', 'P0: plumbing record carried GraceInsurance / PA-8849201-TX / Chase lienholder / Marcus Vance / $500 deductible', () => {
  const rec = { claimRef: 'SVC-PLB-34505', specialist: 'plumbing', transcript: r1.tr, fnol: { callerName: 'JD Shipman' } };
  const out2 = dash.enrichDemoCallRecord(rec, r1.s) || rec;
  const blob = JSON.stringify(out2);
  assert.ok(!/GraceInsurance|National Personal Auto|PA-8849201|Marcus Vance|Chase|lienholder|deductible|Demo Carrier|Demo Policyholder/i.test(blob), 'seeded mock data present: ' + blob.slice(0, 200));
  assert.ok(!/policyNumber|lienholder|deductible/i.test(JSON.stringify(r1.s.ticket)), 'claims fields on plumbing ticket');
});

// ---- Sep 14 faucet (CA279ad8) ----------------------------------------------------------------------------------
const C2 = 'CA279ad8f75581b035e5f9550e9054587b';
const r2 = replay(callerTurns(C2));
t(C2, 'slots_clean', 'numeric name accepted, address punctuation, filler window, raw read-back', () => {
  assert.ok(!/\b55\b/.test(String(r2.s.ticket.callerName || '')));
  assert.ok(!/\.\s|\.$/.test(r2.s.ticket.serviceAddress || ''), 'addr=' + r2.s.ticket.serviceAddress);
  assert.ok(!/dude|possible/i.test(r2.s.ticket.preferredWindow || ''), 'window=' + r2.s.ticket.preferredWindow);
  assert.strictEqual(dup(r2.bot), null);
});

// ---- Sep 14 9am estimate (CA8bdb68) ------------------------------------------------------------------------------
const C3 = 'CA8bdb681a5e7af035d7eac0c847957e41';
const r3 = replay(callerTurns(C3));
t(C3, 'estimate_and_open_slots_answered', '"What do you have open?", "Price quote.", "does someone have to come out ... estimate?" unanswered', () => {
  assert.ok(/dispatcher confirms the exact arrival/i.test(r3.all), 'availability unanswered');
  assert.ok(/upfront quote on-site/i.test(r3.all), 'estimate unanswered');
  assert.ok(!/^\s*3955\.?\s*$/.test(r3.s.ticket.problemDescription || ''), '3955 stored as the issue: ' + r3.s.ticket.problemDescription);
});

// ---- Sep 13 quote (CAda7583) ------------------------------------------------------------------------------------
const C4 = 'CAda7583e7d8cc3f1e2613c84fd11f8225';
const r4 = replay(['Yes, you did.', '3955 Buena Vista, Dallas Texas 75204', 'I need a water heater quote.', 'Much today, that would be good.', 'We just said today. So why would you ask what? b****.']);
t(C4, 'address_not_lost_quote_not_reasked_frustration_recovered', 'address spoken into name slot lost; issue re-asked after "water heater quote"; no frustration recovery', () => {
  assert.ok(/3955 Buena Vista/.test(r4.s.ticket.serviceAddress || ''), 'address lost: ' + r4.s.ticket.serviceAddress);
  assert.ok(/sorry about that/i.test(r4.all), 'no apology on frustration');
  assert.ok(/upfront|on-site|estimate/i.test(r4.all), 'quote request unanswered');
  assert.strictEqual(dup(r4.bot), null, 'repeated: ' + dup(r4.bot));
});

const pass = Object.values(out).filter(x => x.pass).length;
const f = path.join(process.env.PLUMBING_REAL_REPLAY_OUT || os.tmpdir(), 'real_calls_replay.json');
fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(out, null, 2));
console.log('\n' + pass + '/' + Object.keys(out).length + ' real-call replay checks pass. ' + f);
process.exit(pass === Object.keys(out).length ? 0 : 1);
