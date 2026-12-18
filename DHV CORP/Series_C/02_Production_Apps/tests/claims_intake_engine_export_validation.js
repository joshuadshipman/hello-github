'use strict';
// NTLB-GEMINI-PILLAR-1-CODE-01 — offline export/trigger validation for claims_intake_engine.js.
// No network, no spend. Exit 0 = all assertions pass.
const assert = require('assert');
const path = require('path');
const eng = require(path.join(__dirname, '..', 'claims_intake_engine.js'));

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok - ' + name); }
(async () => {
  t('engine instance methods present', () => {
    for (const m of ['createSession', 'detectLossType', 'validateSlotValue', 'evaluateTurn',
      'evaluateMobilitySafety', 'calculateAxiScore', 'redactPII', 'evaluateAdasCalibrationFlag',
      'buildWeatherQueryUrl', 'fetchWeather']) assert.strictEqual(typeof eng[m], 'function', m);
  });
  t('data exports present', () => {
    for (const k of ['L10N', 'LOSS_TYPES', 'LOSS_TYPE_FLOWS', 'GENERIC_FLOW', 'LT_QUESTION_KEYS', 'LT_LABEL_KEYS'])
      assert.ok(eng[k] && typeof eng[k] === 'object', k);
  });
  t('redactPII masks SSN + card, null-safe', () => {
    const r = eng.redactPII('SSN 123-45-6789 card 4111 1111 1111 1111');
    assert.ok(r.includes('[REDACTED-SSN]') && r.includes('[REDACTED-CARD]'));
    assert.ok(!/123-45-6789|4111/.test(r));
    assert.strictEqual(eng.redactPII(null), '');
    assert.strictEqual(eng.redactPII(undefined), '');
  });
  t('ADAS trigger: modern vehicle + sensor zone => required', () => {
    assert.strictEqual(eng.evaluateAdasCalibrationFlag(2022, 'front bumper').ADAS_CALIBRATION_REQUIRED, true);
    assert.strictEqual(eng.evaluateAdasCalibrationFlag('2021 Honda', 'Windshield').ADAS_CALIBRATION_REQUIRED, true);
  });
  t('ADAS trigger: old vehicle or non-sensor zone => not required', () => {
    assert.strictEqual(eng.evaluateAdasCalibrationFlag(2010, 'windshield').ADAS_CALIBRATION_REQUIRED, false);
    assert.strictEqual(eng.evaluateAdasCalibrationFlag(2022, 'rear door').ADAS_CALIBRATION_REQUIRED, false);
    assert.strictEqual(eng.evaluateAdasCalibrationFlag(undefined, undefined).ADAS_CALIBRATION_REQUIRED, false);
  });
  t('buildWeatherQueryUrl: live vs historical, finite coords always', () => {
    assert.ok(eng.buildWeatherQueryUrl(26.1, -80.1).includes('api.open-meteo.com/v1/forecast?latitude=26.1&longitude=-80.1'));
    assert.ok(eng.buildWeatherQueryUrl(26.1, -80.1, '2020-01-15').includes('archive-api.open-meteo.com'));
    for (const bad of [[NaN, NaN], ['abc', 'xyz'], [999, 999], [{}, []]]) {
      const u = eng.buildWeatherQueryUrl(bad[0], bad[1]);
      assert.ok(!/NaN|Infinity/.test(u), 'malformed url: ' + u);
    }
  });
  t('fetchWeather dryRun is offline and object-arg tolerant', () => {});
  const w = await eng.fetchWeather({ lat: 26.1, lon: -80.1 }, undefined, undefined, { dryRun: true });
  assert.strictEqual(w.isHistorical, false);
  assert.ok(!/NaN/.test(w.url));
  const wh = await eng.fetchWeather(26.1, -80.1, '2020-01-15', { dryRun: true });
  assert.strictEqual(wh.isHistorical, true);
  assert.strictEqual(wh.lossDate, '2020-01-15');
  console.log('ok - fetchWeather dryRun live+historical');
  n++;
  t('createSession + detectLossType + evaluateTurn smoke', () => {
    const s = eng.createSession('CAtest', '+15555550100', 'TestCarrier', 'en');
    assert.ok(s && typeof s === 'object');
    assert.strictEqual(typeof eng.detectLossType('my car was hit by another car on the highway'), 'string');
    const turn = eng.evaluateTurn(s, 'Hi, my name is John Smith and I was in a car accident yesterday');
    assert.ok(turn && typeof turn === 'object');
    assert.strictEqual(typeof eng.calculateAxiScore(s), 'object');
  });
  console.log('PASS ' + n + ' groups');
})().catch((e) => { console.error('FAIL', e && e.stack || e); process.exit(1); });
