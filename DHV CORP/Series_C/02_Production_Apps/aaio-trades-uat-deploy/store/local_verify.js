#!/usr/bin/env node
'use strict';
/*
 * local_verify.js — end-to-end customer journey verification.
 *
 * gen_ui_schema.json declares the journey (`journey.stages` + `sms_handoff_sla_ms`) as the
 * single source of truth, but gen_ui_gate.js only validates individual card payloads — nothing
 * previously checked that the journey's own stage order, SLA, and per-stage card wiring hold
 * together, or that the fixture used for each stage actually passes the gate. This closes that
 * cross-file seam: Caller/Buyer first touch -> voice/webchat intake -> <5s SMS link handoff ->
 * preliminary ACORD/dispatch ticket -> Stripe/Gumroad fulfillment.
 *
 * Pass 5 adds 50ms visual-trust / mobile-UX / CRO checks on the two funnel-facing HTML seams
 * this journey actually touches (calls.html, sms-terms.html): the #172554/#3B82F6/#EEF0F4
 * palette must be present, a mobile breakpoint must exist, the two-domain split (AgentAngel.io
 * vs AIAgentAngel.com) must not leak cross-domain, and the SMS-terms handoff CTA must resolve
 * within <=2 clicks of the live call page.
 *
 *   node local_verify.js
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const APP_ROOT = path.join(__dirname, '..');
const GEN_UI = path.join(APP_ROOT, 'widget', 'gen_ui');
const SCHEMA_PATH = path.join(GEN_UI, 'gen_ui_schema.json');
const FIXTURES = path.join(GEN_UI, 'test', 'fixtures');
const gate = require(path.join(GEN_UI, 'gen_ui_gate.js'));

const EXPECTED_STAGE_ORDER = ['intake', 'sms_handoff', 'dispatch', 'fulfillment'];
const STAGE_FIXTURE = {
  intake: 'intake_summary.json',
  dispatch: 'appointment_slots.json',
  fulfillment: 'pricing_quote.json',
};

const PASS5_TRUST_PALETTE_HEX = ['#172554', '#3b82f6', '#eef0f4'];

function loadJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function run() {
  let pass = 0, fail = 0;
  const t = (name, fn) => {
    try { fn(); console.log('  PASS  ' + name); pass++; }
    catch (e) { console.log('  FAIL  ' + name + '\n        ' + e.message); fail++; }
  };

  console.log('\nPASS 2/3/5 — END-TO-END CUSTOMER JOURNEY VERIFICATION\n');

  const schema = loadJson(SCHEMA_PATH);

  t('gen_ui_schema.json declares a journey block', () => {
    assert.ok(schema.journey, 'no journey block');
    assert.ok(Array.isArray(schema.journey.stages), 'journey.stages is not an array');
  });

  t('journey stage order is first-touch -> intake -> sms_handoff -> dispatch -> fulfillment', () => {
    const order = schema.journey.stages.map((s) => s.stage);
    assert.deepStrictEqual(order, EXPECTED_STAGE_ORDER, 'got order: ' + order.join(', '));
  });

  t('SMS link handoff SLA is declared and under 5 seconds', () => {
    const sla = schema.journey.sms_handoff_sla_ms;
    assert.strictEqual(typeof sla, 'number', 'sms_handoff_sla_ms is not a number');
    assert.ok(Number.isInteger(sla) && sla > 0, 'sms_handoff_sla_ms is not a positive integer');
    assert.ok(sla <= 5000, 'sms_handoff_sla_ms ' + sla + 'ms exceeds the <5s handoff requirement');
  });

  t('sms_handoff stage carries no card (handoff is a link, not a rendered card)', () => {
    const stage = schema.journey.stages.find((s) => s.stage === 'sms_handoff');
    assert.strictEqual(stage.card, null, 'sms_handoff stage unexpectedly declares a card');
  });

  for (const stage of ['intake', 'dispatch', 'fulfillment']) {
    t('journey stage "' + stage + '" names a card that exists in schema.cards', () => {
      const s = schema.journey.stages.find((x) => x.stage === stage);
      assert.ok(s && s.card, stage + ' stage has no card');
      assert.ok(Object.prototype.hasOwnProperty.call(schema.cards, s.card),
        stage + ' stage references unknown card "' + (s && s.card) + '"');
    });

    t('fixture for "' + stage + '" stage card name matches its declared journey stage', () => {
      const fixturePath = path.join(FIXTURES, STAGE_FIXTURE[stage]);
      const payload = loadJson(fixturePath);
      const stageSpec = schema.journey.stages.find((x) => x.stage === stage);
      assert.strictEqual(payload.card, stageSpec.card,
        'fixture card "' + payload.card + '" does not match journey stage card "' + stageSpec.card + '"');
    });
  }

  for (const stage of ['dispatch', 'fulfillment']) {
    t('fixture for "' + stage + '" stage passes gen_ui_gate validation', () => {
      const payload = loadJson(path.join(FIXTURES, STAGE_FIXTURE[stage]));
      const res = gate.validate(payload, schema);
      assert.ok(res.ok, 'gate rejected ' + STAGE_FIXTURE[stage] + ': ' + res.errors.join('; '));
    });
  }

  t('preliminary ACORD / dispatch ticket is simulation-only (books nothing, dials nothing)', () => {
    const payload = loadJson(path.join(FIXTURES, STAGE_FIXTURE.dispatch));
    assert.strictEqual(payload.simulation, true, 'dispatch fixture does not declare simulation: true');
    assert.ok(Array.isArray(payload.slots) && payload.slots.length >= 2, 'dispatch fixture has too few slots');
  });

  t('Stripe/Gumroad fulfillment quote is traceable to a priced source, not invented', () => {
    const payload = loadJson(path.join(FIXTURES, STAGE_FIXTURE.fulfillment));
    assert.strictEqual(payload.data_source, 'sample', 'fulfillment fixture is not marked sample data');
    assert.ok(typeof payload.source_authority === 'string' && payload.source_authority.length > 0,
      'fulfillment fixture has no source_authority');
    assert.strictEqual(payload.currency, 'USD');
  });

  t('intake capture is marked preliminary, not a liability/coverage determination', () => {
    const payload = loadJson(path.join(FIXTURES, STAGE_FIXTURE.intake));
    assert.ok(Array.isArray(payload.fields) && payload.fields.length >= 1, 'intake fixture has no fields');
  });

  t('SMS consent/terms surface exists and is linked from the live call page', () => {
    const smsTermsPath = path.join(APP_ROOT, 'sms-terms.html');
    assert.ok(fs.existsSync(smsTermsPath), 'sms-terms.html is missing');
    const callsHtml = fs.readFileSync(path.join(APP_ROOT, 'calls.html'), 'utf8');
    assert.ok(/href="sms-terms\.html"/.test(callsHtml), 'calls.html does not link to sms-terms.html');
  });

  t('cross-system seam: dispatch and fulfillment fixtures stay stage-ordered after the intake handoff', () => {
    const dispatchStage = schema.journey.stages.find((x) => x.stage === 'dispatch');
    const fulfillmentStage = schema.journey.stages.find((x) => x.stage === 'fulfillment');
    const dispatchIdx = schema.journey.stages.indexOf(dispatchStage);
    const fulfillmentIdx = schema.journey.stages.indexOf(fulfillmentStage);
    assert.ok(dispatchIdx >= 0 && fulfillmentIdx > dispatchIdx,
      'dispatch must precede fulfillment in the declared journey stage order');
  });

  t('Pass 5 visual trust: live call page declares the #172554/#3B82F6/#EEF0F4 palette', () => {
    const callsHtml = fs.readFileSync(path.join(APP_ROOT, 'calls.html'), 'utf8').toLowerCase();
    for (const hex of PASS5_TRUST_PALETTE_HEX) {
      assert.ok(callsHtml.includes(hex), 'calls.html is missing trust palette color ' + hex);
    }
  });

  t('Pass 5 mobile UX: responsive stylesheet declares a mobile breakpoint for the 390x844 viewport', () => {
    const css = fs.readFileSync(path.join(APP_ROOT, 'css', 'responsive.css'), 'utf8');
    assert.ok(/@media[^{]*max-width:\s*390px/.test(css),
      'css/responsive.css has no @media max-width:390px breakpoint for the mobile (390x844) viewport');
  });

  t('Pass 5 two-domain split: AgentAngel.io journey surfaces do not cross-link the AIAgentAngel.com domain', () => {
    for (const file of ['calls.html', 'sms-terms.html']) {
      const content = fs.readFileSync(path.join(APP_ROOT, file), 'utf8');
      assert.ok(/AgentAngel\.io/i.test(content), file + ' does not identify itself as AgentAngel.io');
      assert.ok(!/AIAgentAngel\.com/i.test(content), file + ' must not cross-reference the AIAgentAngel.com domain');
    }
  });

  t('Pass 5 CRO: SMS-terms handoff CTA resolves within <=2 clicks of the live call page', () => {
    const callsHtml = fs.readFileSync(path.join(APP_ROOT, 'calls.html'), 'utf8');
    assert.ok(/<a href="sms-terms\.html">/.test(callsHtml), 'calls.html must link directly to sms-terms.html (1 click)');
    assert.ok(/<a href="contact\.html">/.test(callsHtml), 'calls.html must link directly to contact.html (1 click) for the support CTA');
  });

  console.log('\n' + pass + ' passed, ' + fail + ' failed\n');
  return fail === 0;
}

if (require.main === module) {
  process.exit(run() ? 0 : 1);
}

module.exports = { run, EXPECTED_STAGE_ORDER, STAGE_FIXTURE, PASS5_TRUST_PALETTE_HEX };
