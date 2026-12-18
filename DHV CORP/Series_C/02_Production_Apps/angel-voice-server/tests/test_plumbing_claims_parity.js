'use strict';
// Claims-to-Specialist parity test (2026-12-02). Drives the real specialist_engines.evaluateTurn; no network, no I/O.
// SPEC_DIR=<dir> selects which copy to test (default: angel-voice-server; deploy script prefers the 02_Production_Apps root copy).
// Tests must never spawn the reviewer or write queue rows / transcripts (CAparity rows polluted AI_FIX_QUEUE.md 12-03).
process.env.UAT_SIDE_EFFECTS = 'off'; process.env.SKIP_ARCHIVE_DISK_IO = 'true';
const assert = require('assert');
const path = require('path');
const dir = process.env.SPEC_DIR ? path.resolve(process.env.SPEC_DIR) : path.join(__dirname, '..');
const m = require(path.join(dir, 'specialist_engines'));
const g = m.parityGuards;
let pass = 0; const fails = [];
const check = (n, fn) => { try { fn(); pass++; console.log('PASS ' + n); } catch (e) { fails.push(n); console.log('FAIL ' + n + ' :: ' + e.message); } };
const mk = (sp) => { const s = m.createSession(sp || 'plumbing', 'CAparity' + Math.random(), '+17545551234', {}); m.evaluateTurn(s, '', { language: 'en' }); return s; };
const say = (s, t, o) => m.evaluateTurn(s, t, Object.assign({ language: 'en' }, o || {}));
const spoken = r => (r.speechChunks || []).map(c => c.text).join(' ');
const upTo = (sp, name, addr) => { const s = mk(sp); say(s, name || 'Maria Lopez'); say(s, addr || '123 Main St, Dallas'); return s; };

// ---- 1 issue-type lock-in (holdout permutations), all three trades -------------------------------------------
const lockCases = [
  ['BURST_PIPE_ACTIVE_LEAK', 'tune-up maintenance', 'BURST_PIPE_ACTIVE_LEAK'],
  ['WATER_HEATER_REPAIR_REPLACE', 'also the faucet drips', 'WATER_HEATER_REPAIR_REPLACE'],
  ['DRAIN_TOILET_CLOG', 'my hose bib too', 'DRAIN_TOILET_CLOG'],
  ['DRAIN_TOILET_CLOG', 'actually it is a water heater problem', 'WATER_HEATER_REPAIR_REPLACE'],
  ['FIXTURE_FAUCET_DISPOSAL', 'i smell gas', 'GAS_WATER_HEATER_HAZARD'],
  [null, 'my toilet is clogged', 'DRAIN_TOILET_CLOG'],
];
lockCases.forEach(([ex, u, want], i) => check('plumbing lock-in case ' + i, () =>
  assert.strictEqual(m.lockPlumbingCategory(ex, m.classifyPlumbingCategory(u, ex), u), want)));
check('hvac lock-in: no-heat not swapped by thermostat mention, upgraded by gas/CO', () => {
  let c = g.classifyHvacCategory('my furnace is not working'); assert.strictEqual(c, 'NO_HEAT');
  c = g.lockCategory('hvac', c, g.classifyHvacCategory('the thermostat screen is blank', c), 'the thermostat screen is blank'); assert.strictEqual(c, 'NO_HEAT');
  c = g.lockCategory('hvac', c, g.classifyHvacCategory('i smell gas near the furnace', c), 'i smell gas near the furnace'); assert.strictEqual(c, 'GAS_CO_HAZARD');
});
check('hvac explicit correction replaces category', () => assert.strictEqual(g.lockCategory('hvac', 'NO_HEAT', 'NO_COOL', 'sorry I meant the AC is not cooling'), 'NO_COOL'));
check('roofing lock-in: active leak not swapped by gutter mention, upgraded by tree', () => {
  let c = g.classifyRoofingCategory('water is dripping through the ceiling'); assert.strictEqual(c, 'ACTIVE_LEAK');
  c = g.lockCategory('roofing', c, g.classifyRoofingCategory('also the gutter is loose', c), 'also the gutter is loose'); assert.strictEqual(c, 'ACTIVE_LEAK');
  c = g.lockCategory('roofing', c, g.classifyRoofingCategory('a tree fell on the roof', c), 'a tree fell on the roof'); assert.strictEqual(c, 'STRUCTURAL_OR_TREE');
});
check('plumbing lock-in end-to-end: later passing mention does not swap category', () => {
  const s = mk(); say(s, 'Maria Lopez yes you can text me');
  say(s, 'my water heater is leaking'); const first = s.ticket.plumbingCategory;
  say(s, 'oh and the faucet in the kitchen drips a little');
  assert.ok(first); assert.strictEqual(s.ticket.plumbingCategory, first);
});
['hvac', 'roofing'].forEach(sp => check(sp + ' lock-in end-to-end sets ticket.issueCategory and keeps it', () => {
  const s = mk(sp); say(s, 'Maria Lopez yes text me'); say(s, '123 Main St Dallas');
  say(s, sp === 'hvac' ? 'my furnace is not working' : 'water is dripping through the ceiling');
  const first = s.ticket.issueCategory; assert.ok(first);
  say(s, sp === 'hvac' ? 'also the thermostat is blank' : 'also the gutter is loose');
  assert.strictEqual(s.ticket.issueCategory, first);
}));

// ---- 2 slot sanitation, PII redaction ---------------------------------------------------------------------------
check('sanitizeSlotValue strips markup/newlines', () => assert.strictEqual(m.sanitizeSlotValue('<b>12 Oak St</b>\n\tMiami'), '12 Oak St Miami'));
check('redactPII card/ssn/routing', () => {
  const o = m.redactPII('card 4111 1111 1111 1111 ssn 123-45-6789 routing number 021000021');
  assert.ok(!/4111|123-45|021000021/.test(o)); assert.ok(/REDACTED-CARD/.test(o) && /REDACTED-SSN/.test(o) && /REDACTED-ROUTING/.test(o));
});
check('slot sanitization end-to-end (markup stripped from stored address)', () => {
  const s = mk(); say(s, 'Maria Lopez yes text me'); say(s, '<script>x</script>55 Elm St Miami');
  assert.ok(!/[<>]/.test(s.ticket.serviceAddress || ''));
});

// ---- 3 bounded re-ask ladder, all three trades, EN + ES -----------------------------------------------------------
['plumbing', 'hvac', 'roofing'].forEach(sp => check(sp + ' low-confidence ladder bounded (varied wording, pivot by 4th, trade noun)', () => {
  const s = mk(sp); say(s, 'Maria Lopez yes text me'); say(s, '123 Main St Dallas'); assert.ok(s.step > 1);
  const outs = []; for (let i = 0; i < 4; i++) outs.push(spoken(say(s, 'mumble', { isLowConfidence: true })));
  assert.ok(outs[0] !== outs[1]); assert.ok(/text you a secure link|call you back/i.test(outs[3])); assert.strictEqual(s.pivotedToSms, true);
  assert.ok(outs[3].toLowerCase().includes(m.SPECIALISTS[sp].tradeNoun.en)); assert.strictEqual(s.ticket.asrTroubleCallbackRequested, true);
}));
check('usable speech resets ladder', () => {
  const s = mk(); say(s, 'Maria Lopez yes text me'); say(s, '', { isSilenceTimeout: true }); assert.strictEqual(s.consecutiveReasks, 1);
  say(s, 'my water heater is leaking'); assert.strictEqual(s.consecutiveReasks, 0);
});
check('ladder bounded in Spanish too', () => {
  const s = mk(); say(s, 'Maria Lopez si', { language: 'es' }); let o = '';
  for (let i = 0; i < 4; i++) o = spoken(say(s, 'xx', { language: 'es', isLowConfidence: true }));
  assert.ok(/enlace seguro/i.test(o));
});

// ---- 4 link-not-received interceptor ---------------------------------------------------------------------------
['I never got the link', "I haven't received the text", 'please resend the link', 'send the link again'].forEach(u =>
  check('link-not-received (plumbing): ' + u, () => {
    const s = mk(); say(s, 'Maria Lopez yes text me'); const step = s.step; const r = say(s, u);
    assert.strictEqual(r.resendSms, true); assert.strictEqual(r.smsConsent, true); assert.strictEqual(s.step, step);
  }));
['hvac', 'roofing'].forEach(sp => check('link-not-received (' + sp + ') uses trade noun', () => {
  const s = mk(sp); say(s, 'Maria Lopez yes text me'); const step = s.step; const r = say(s, "I never got the text");
  assert.strictEqual(r.resendSms, true); assert.strictEqual(s.step, step); assert.ok(spoken(r).toLowerCase().includes(m.SPECIALISTS[sp].tradeNoun.en));
}));
check('link-not-received ES', () => { const s = mk(); say(s, 'Maria si'); const r = say(s, 'no recibí el enlace', { language: 'es' }); assert.strictEqual(r.resendSms, true); });

// ---- 5 ASR/filler normalization ------------------------------------------------------------------------------------
check('plumbing ASR: "water healer" + filler -> water heater category', () => {
  const s = mk(); say(s, 'Maria Lopez yes text me'); say(s, '123 Main St Dallas'); say(s, 'uh um my water healer is leaking');
  assert.strictEqual(s.ticket.plumbingCategory, 'WATER_HEATER_REPAIR_REPLACE');
});
check('hvac ASR: "furnish" + "age vac" normalized', () => assert.strictEqual(g.normalizeTradeSpeech('hvac', 'uh my furnish is out, the age vac guy'), 'my furnace is out, the HVAC guy'));
check('roofing ASR: "roof lick" normalized and classified', () => {
  const t = g.normalizeTradeSpeech('roofing', 'we have a roof lick'); assert.strictEqual(t, 'we have a roof leak');
});

// ---- 6 per-issue-type question sets (Claims LOSS_TYPE_FLOWS model) --------------------------------------------------
const issueCases = [
  ['leak/burst', 'my pipe burst in the wall', 'BURST_PIPE_ACTIVE_LEAK', /still running/i],
  ['water heater', 'my water heater is making noises', 'WATER_HEATER_REPAIR_REPLACE', /gas or electric/i],
  ['drain/clog', 'the kitchen drain is clogged', 'DRAIN_TOILET_CLOG', /one fixture or several/i],
  ['sewer backup', 'sewage is backing up in the house', 'SEWER_MAIN_BACKUP', /which drain or tub/i],
  ['no hot water', 'we have no hot water', 'NO_HOT_WATER', /gas or electric/i],
];
issueCases.forEach(([name, utt, cat, rx]) => check('issue-type set: ' + name + ' asks its own question', () => {
  const s = upTo('plumbing'); const r = say(s, utt);
  assert.ok(rx.test(spoken(r)), 'expected ' + rx + ' in: ' + spoken(r));
  assert.strictEqual(s.ticket.issueKey, cat === 'NO_HOT_WATER' ? 'NO_HOT_WATER' : cat);
  const r2 = say(s, 'it is a gas tank unit, one fixture, in the kitchen, yes still running');
  assert.ok(s.ticket.issueKey); assert.ok(r2.speechChunks.length > 0);
}));
check('issue-type set: answers are stored per field and flow proceeds to urgency', () => {
  const s = upTo('plumbing'); say(s, 'my water heater is making noises');
  say(s, 'it is electric and tank'); assert.strictEqual(s.ticket.heaterFuelType, 'it is electric and tank');
  say(s, 'it is leaking from the bottom'); assert.ok(s.ticket.heaterSymptom);
  const idx = s.dynamicFlow.findIndex(f => f.field === 'urgency'); assert.ok(s.step > idx - 0);
});
check('issue-type set: never re-asks what the caller already said (skipIf)', () => {
  const s = upTo('plumbing'); const r = say(s, 'my electric tankless water heater is leaking from the unit');
  assert.ok(!/gas or electric/i.test(spoken(r)) && !/leaking from the unit, or/i.test(spoken(r)));
});
check('issue-type set: does NOT ask flood/clog questions for a water heater (loss-type retention)', () => {
  const s = upTo('plumbing'); say(s, 'my water heater is making noises');
  const all = s.dynamicFlow.map(f => f.field).join(',');
  assert.ok(!/clogScope|sewerLocation|waterStillRunning/.test(all));
});
check('gas smell: life-safety, zero extra questions, human escalation', () => {
  const s = upTo('plumbing'); const r = say(s, 'i smell gas by the water heater');
  assert.strictEqual(s.ticket.humanEscalationReady, true);
  assert.ok(!(s.dynamicFlow || []).some(f => /^(heater|clog|sewer|water|affected|fixtures|noHot)/.test(f.field)));
  assert.ok(/evacuate|911/i.test(spoken(r)));
});
check('issue-type question text exists in ES', () => {
  const l = m.SPECIALISTS.plumbing.l10n.es; ['heaterFuelType', 'clogScope', 'sewerLocation', 'waterStillRunning'].forEach(k => assert.ok(l['qIssue_' + k] && l['qIssue_' + k].length > 10));
});

// ---- 7 narrative reopen -------------------------------------------------------------------------------------------
['plumbing', 'hvac', 'roofing'].forEach(sp => check(sp + ' narrative reopen: vague problem gets ONE clarifying question, then folds in', () => {
  const s = upTo(sp); const r = say(s, 'something is just wrong at the house');
  assert.ok(/tell me a little more/i.test(spoken(r)), spoken(r)); assert.strictEqual(s.narrativeReopened, true);
  const r2 = say(s, sp === 'plumbing' ? 'the toilet is clogged' : sp === 'hvac' ? 'the furnace is not working' : 'water is dripping through the ceiling');
  assert.ok(s.ticket.issueCategory, 'category learned from clarification');
  assert.ok(/clog|furnace|dripping/.test(s.ticket.problemDescription));
  assert.ok(!/tell me a little more/i.test(spoken(r2)));
}));
check('narrative reopen is once-only (second vague answer does not loop)', () => {
  const s = upTo('plumbing'); say(s, 'something is just wrong'); const r = say(s, 'i do not know really');
  assert.ok(!/tell me a little more/i.test(spoken(r)));
});
check('canReopenNarrative false once category known or hazard flagged', () => {
  assert.strictEqual(g.canReopenNarrative({ ticket: { issueCategory: 'NO_HEAT' } }), false);
  assert.strictEqual(g.canReopenNarrative({ ticket: { emergency: true } }), false);
  assert.strictEqual(g.canReopenNarrative({ ticket: {} }), true);
});

// ---- 8 spoken correction -------------------------------------------------------------------------------------------
check('spoken correction: address pivot keeps the corrected address', () => {
  const s = mk(); say(s, 'Maria Lopez yes text me'); say(s, '124 Oak Street Miami, wait no, 142 Oak Street Miami');
  assert.ok(/142 Oak/.test(s.ticket.serviceAddress || ''), s.ticket.serviceAddress); assert.ok(!/124 Oak/.test(s.ticket.serviceAddress || ''));
  assert.strictEqual(s.ticket.spokenCorrectionApplied, true);
});
check('spoken correction: hazard stated before the pivot is not lost', () => {
  const s = upTo('plumbing'); say(s, 'i smell gas, scratch that, actually no it is just the water heater pilot');
  assert.ok(s.ticket.lifeSafetyTriage && s.ticket.lifeSafetyTriage.hazardId === 'gas_leak');
});
check('spoken correction: summary rejection path is not hijacked', () => {
  assert.deepStrictEqual(g.applySpokenCorrection(() => ({ corrected: true, finalValue: 'x' }), 'actually no', 'en', 'summaryConfirm'), { speech: 'actually no', corrected: false, safetyTriage: null });
});

// ---- 9 safety + bilingual intact ---------------------------------------------------------------------------------
check('gas hazard still escalates', () => { const s = mk(); say(s, 'Maria Lopez yes text me'); say(s, 'i smell gas by my water heater'); assert.strictEqual(s.ticket.humanEscalationReady, true); });
check('ES language switch (DTMF 2) intact', () => { const s = mk(); say(s, 'Maria Lopez yes'); const r = say(s, '', { digits: '2' }); assert.strictEqual(r.speechChunks[0].lang, 'es'); });
check('sign-up flow unchanged: base fields before and after the inserted issue questions are identical', () => {
  ['plumbing', 'hvac', 'roofing'].forEach(sp => {
    const s = upTo(sp); say(s, sp === 'plumbing' ? 'my water heater is making noises' : sp === 'hvac' ? 'my furnace is not working' : 'water is dripping through the ceiling');
    if (sp !== 'plumbing') { assert.strictEqual(s.dynamicFlow, undefined); return; }
    const f = s.dynamicFlow.map(x => x.field);
    assert.deepStrictEqual(f.slice(0, 3), ['callerName', 'serviceAddress', 'problemDescription']);
    assert.deepStrictEqual(f.slice(-4), ['urgency', 'preferredWindow', 'photoRequest', 'summaryConfirm']);
  });
});
check('PII redaction applied to transcript text (archive path uses redactPII)', () => {
  assert.ok(!/4111/.test(m.redactPII('Caller: my card is 4111 1111 1111 1111')));
});



console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log('FAILED: ' + fails.join('; ')); process.exit(1); }
process.exit(0);
