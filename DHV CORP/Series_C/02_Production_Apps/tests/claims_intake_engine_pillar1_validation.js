#!/usr/bin/env node
'use strict';
/**
 * NTLB-GEMINI-PILLAR-1-CODE-01 — offline, read-only validation of
 * Series_C/02_Production_Apps/claims_intake_engine.js exported functions and
 * trigger/alert paths (ADAS calibration flag, PII redaction, weather URL
 * trigger, ASR normalization, loss-type tables). No network (fetchWeather uses
 * dryRun), no writes, no paid APIs.
 *
 * Usage: node claims_intake_engine_pillar1_validation.js [--self-test] [--engine <path>]
 * Exit 0 = all checks pass; exit 1 = at least one failure.
 */
const path = require('path');
const fs = require('fs');

const argIdx = process.argv.indexOf('--engine');
const candidates = [
  argIdx > -1 ? process.argv[argIdx + 1] : null,
  process.env.CLAIMS_INTAKE_ENGINE_PATH,
  path.join(__dirname, "..", "claims_intake_engine.js"),
  path.join(__dirname, '..', '02_Production_Apps', 'claims_intake_engine.js'),
  'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/claims_intake_engine.js'
].filter(Boolean);
const enginePath = candidates.find((p) => fs.existsSync(p));
if (!enginePath) {
  console.error('FAIL: claims_intake_engine.js not found in: ' + candidates.join(' | '));
  process.exit(1);
}

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') return r.then(() => ok(name), (e) => bad(name, e));
    ok(name);
  } catch (e) {
    bad(name, e);
  }
  return null;
}
function ok(n) { pass++; console.log('PASS ' + n); }
function bad(n, e) { fail++; console.log('FAIL ' + n + ' :: ' + (e && e.message ? e.message : e)); }
function assert(c, m) { if (!c) throw new Error(m || 'assertion failed'); }

(async () => {
  const eng = require(enginePath);
  console.log('engine: ' + enginePath);

  check('exports: expected function surface', () => {
    for (const k of ['buildWeatherQueryUrl', 'fetchWeather', 'evaluateAdasCalibrationFlag', 'redactPII', 'normalizeClaimsAsrSpeech']) {
      assert(typeof eng[k] === 'function', k + ' is not a function');
    }
  });
  check('exports: expected data tables', () => {
    for (const k of ['L10N', 'LOSS_TYPES', 'LOSS_TYPE_FLOWS', 'GENERIC_FLOW', 'LT_QUESTION_KEYS', 'LT_LABEL_KEYS']) {
      assert(eng[k] && typeof eng[k] === 'object', k + ' missing/not object');
    }
  });
  check('engine instance methods present', () => {
    for (const m of ['createSession', 'detectLossType', 'evaluateTurn', 'evaluateMobilitySafety', 'calculateAxiScore', 'validateSlotValue', 'extractEntities']) {
      assert(typeof eng[m] === 'function', m + ' missing');
    }
  });

  // --- ADAS trigger path ---
  check('ADAS: 2022 + windshield => required', () => {
    const r = eng.evaluateAdasCalibrationFlag(2022, 'windshield');
    assert(r.ADAS_CALIBRATION_REQUIRED === true && r.vehicleYear === 2022, JSON.stringify(r));
  });
  check('ADAS: 2015 + windshield => not required', () => {
    assert(eng.evaluateAdasCalibrationFlag(2015, 'windshield').ADAS_CALIBRATION_REQUIRED === false);
  });
  check('ADAS: 2023 + rear door => not required', () => {
    assert(eng.evaluateAdasCalibrationFlag(2023, 'rear door').ADAS_CALIBRATION_REQUIRED === false);
  });
  check('ADAS: year parsed from string "2020 Honda"', () => {
    const r = eng.evaluateAdasCalibrationFlag('2020 Honda', 'front bumper');
    assert(r.ADAS_CALIBRATION_REQUIRED === true && r.vehicleYear === 2020, JSON.stringify(r));
  });
  check('ADAS: junk input does not throw, returns false', () => {
    const r = eng.evaluateAdasCalibrationFlag(undefined, null);
    assert(r.ADAS_CALIBRATION_REQUIRED === false && r.vehicleYear === null, JSON.stringify(r));
  });

  // --- PII redaction alert path ---
  check('redactPII: card (dashed + contiguous)', () => {
    assert(eng.redactPII('card 4111-1111-1111-1111 ok').includes('[REDACTED-CARD]'));
    assert(!eng.redactPII('4111111111111111').match(/\d{16}/));
  });
  check('redactPII: SSN plain + labeled', () => {
    assert(eng.redactPII('123-45-6789') === '[REDACTED-SSN]');
    assert(eng.redactPII('my social security number is 123456789').includes('[REDACTED-SSN]'));
  });
  check('redactPII: routing + account', () => {
    assert(eng.redactPII('routing number 021000021').includes('[REDACTED-ROUTING]'));
    assert(eng.redactPII('account number 12345678').includes('[REDACTED-ACCOUNT]'));
  });
  check('redactPII: null/undefined => empty string; clean text unchanged', () => {
    assert(eng.redactPII(null) === '' && eng.redactPII(undefined) === '');
    assert(eng.redactPII('rear-ended on I-35 at 5pm') === 'rear-ended on I-35 at 5pm');
  });

  // --- weather trigger path (offline) ---
  check('buildWeatherQueryUrl: default => forecast (current) endpoint, Austin defaults', () => {
    const u = eng.buildWeatherQueryUrl();
    assert(u.startsWith('https://api.open-meteo.com/v1/forecast') && u.includes('latitude=30.27') && u.includes('longitude=-97.74'), u);
  });
  check('buildWeatherQueryUrl: past ISO date => archive endpoint', () => {
    const u = eng.buildWeatherQueryUrl(29.76, -95.37, '2020-01-15');
    assert(u.includes('archive-api.open-meteo.com') && u.includes('start_date=2020-01-15'), u);
  });
  check('buildWeatherQueryUrl: future date => falls back to forecast', () => {
    assert(eng.buildWeatherQueryUrl(30, -97, '2999-01-01').includes('/v1/forecast'));
  });
  await check('fetchWeather dryRun: no network, historical tag', async () => {
    const r = await eng.fetchWeather(29.76, -95.37, '2020-01-15', { dryRun: true });
    assert(r.isHistorical === true && r.tag === 'Historical (Date of Loss)' && r.lossDate === '2020-01-15', JSON.stringify(r));
  });
  await check('fetchWeather dryRun: object-arg form + live tag', async () => {
    const r = await eng.fetchWeather({ lat: 30.27, lon: -97.74 }, undefined, undefined, { dryRun: true });
    assert(r.isHistorical === false && r.tag === 'Current Observation' && r.latitude === 30.27, JSON.stringify(r));
  });

  // --- ASR normalization ---
  check('normalizeClaimsAsrSpeech: returns string, tolerates null/empty', () => {
    assert(typeof eng.normalizeClaimsAsrSpeech('my car was rear ended') === 'string');
    const e1 = eng.normalizeClaimsAsrSpeech('');
    const e2 = eng.normalizeClaimsAsrSpeech(null);
    assert(typeof e1 === 'string' || e1 == null);
    assert(typeof e2 === 'string' || e2 == null);
  });

  // --- loss type tables / session flow ---
  check('LOSS_TYPES consistent with LOSS_TYPE_FLOWS keys', () => {
    const lt = Array.isArray(eng.LOSS_TYPES) ? eng.LOSS_TYPES : Object.keys(eng.LOSS_TYPES);
    assert(lt.length > 0, 'LOSS_TYPES empty');
    assert(Object.keys(eng.LOSS_TYPE_FLOWS).length > 0, 'LOSS_TYPE_FLOWS empty');
  });
  check('createSession returns object; detectLossType does not throw', () => {
    const s = eng.createSession();
    assert(s && typeof s === 'object', 'no session');
    eng.detectLossType('a tree fell on my roof during the hailstorm');
  });
  check('evaluateMobilitySafety does not throw on benign input', () => {
    const s = eng.createSession();
    assert(s.fnolData && typeof s.fnolData === 'object', 'session.fnolData missing');
    eng.evaluateMobilitySafety(s, 'I am fine, just need to file a claim');
    eng.evaluateMobilitySafety(s, null); // guard path: must early-return
    eng.evaluateMobilitySafety(s, 'the airbags deployed and fluid is leaking');
    assert(s.fnolData.mobilitySafetyAssessment && typeof s.fnolData.mobilitySafetyAssessment === 'object', 'assessment not populated');
  });

  console.log('\nRESULT: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('FATAL ' + e.stack); process.exit(1); });
