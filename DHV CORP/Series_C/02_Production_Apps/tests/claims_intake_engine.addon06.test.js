'use strict';

/**
 * Test suite for SC-ADDON-AUDIT-P0-06 (ADDON-06, claims_intake_engine.js):
 * 1. Historical date weather query URL construction (archive-api.open-meteo.com).
 * 2. ADAS calibration flag trigger on 2022 model year + front bumper impact.
 * 3. SSN / payment card PII redaction.
 */

const assert = require('assert');
const { fetchWeather, flagADASCalibration, redactPII } = require('./claims_intake_engine');

async function run() {
  // 1. Historical weather query uses archive-api with start_date/end_date, labeled Historical
  const pastDate = '2024-03-14T15:00:00Z';
  const calls = [];
  const fakeFetchHistorical = async (url) => {
    calls.push(url);
    return {
      ok: true,
      json: async () => ({
        hourly: {
          time: ['2024-03-14T15:00'],
          temperature_2m: [41.2],
          precipitation: [0.3],
          weathercode: [61],
          windspeed_10m: [12],
        },
      }),
    };
  };
  const histResult = await fetchWeather(pastDate, 40.7128, -74.006, fakeFetchHistorical);
  assert.strictEqual(calls.length, 1, 'expected exactly one fetch call for historical weather');
  assert.ok(calls[0].startsWith('https://archive-api.open-meteo.com/v1/archive?'), `historical URL must hit archive-api: ${calls[0]}`);
  assert.ok(calls[0].includes('start_date=2024-03-14'), `historical URL must include start_date: ${calls[0]}`);
  assert.ok(calls[0].includes('end_date=2024-03-14'), `historical URL must include end_date: ${calls[0]}`);
  assert.strictEqual(histResult.label, 'Historical (Date of Loss)', 'historical weather must be labeled as Date of Loss, not current observation');
  assert.strictEqual(histResult.temperature, 41.2);
  console.log('PASS: historical weather query URL construction + labeling');

  // 1b. No date of loss (or future/current) falls back to current_weather, labeled Current Observation
  const fakeFetchCurrent = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ current_weather: { temperature: 55, weathercode: 1, windspeed: 5 } }) };
  };
  const curResult = await fetchWeather(null, 40.7128, -74.006, fakeFetchCurrent);
  assert.ok(calls[calls.length - 1].includes('current_weather=true'), 'no-date case must use current_weather=true');
  assert.strictEqual(curResult.label, 'Current Observation');
  console.log('PASS: fallback current-observation query + labeling');

  // 2. ADAS flag triggers on 2022 model year + front bumper impact
  const adasHit = flagADASCalibration(2022, 'front bumper');
  assert.strictEqual(adasHit.flagged, true, 'expected 2022 + front bumper to trigger ADAS flag');
  assert.ok(/calibration/i.test(adasHit.reason));
  console.log('PASS: ADAS flag triggers on 2022 front-bumper impact');

  // 2b. ADAS flag does NOT trigger on pre-2018 model year
  const adasMiss = flagADASCalibration(2015, 'front bumper');
  assert.strictEqual(adasMiss.flagged, false, 'expected pre-2018 vehicle to NOT trigger ADAS flag');
  console.log('PASS: ADAS flag does not trigger on pre-2018 model year');

  // 2c. ADAS flag triggers on windshield + side mirror/blind-spot zones too
  assert.strictEqual(flagADASCalibration(2020, 'windshield').flagged, true, 'windshield should trigger ADAS flag');
  assert.strictEqual(flagADASCalibration(2019, 'side mirror / blind-spot camera').flagged, true, 'side mirror/blind-spot camera should trigger ADAS flag');
  assert.strictEqual(flagADASCalibration(2023, 'rear bumper').flagged, false, 'rear bumper (non-ADAS zone) should not trigger');
  console.log('PASS: ADAS flag zone coverage (windshield, side mirror/blind-spot, non-qualifying zone)');

  // 3. SSN redaction
  const ssnText = 'Caller SSN is 123-45-6789, please confirm.';
  const ssnRedacted = redactPII(ssnText);
  assert.ok(!ssnRedacted.includes('123-45-6789'), 'SSN must be redacted');
  assert.ok(ssnRedacted.includes('[REDACTED-SSN]'), 'SSN redaction marker must be present');
  console.log('PASS: SSN redaction');

  // 3b. Payment card redaction
  const cardText = 'Card number on file: 4111 1111 1111 1111 exp 09/27';
  const cardRedacted = redactPII(cardText);
  assert.ok(!cardRedacted.includes('4111 1111 1111 1111'), 'card number must be redacted');
  assert.ok(cardRedacted.includes('[REDACTED-CARD]'), 'card redaction marker must be present');
  console.log('PASS: payment card redaction');

  // 3c. Routing number + driver's license redaction (keyword-anchored)
  const mixedText = "Routing number 021000021 and driver's license number A1234567 on file.";
  const mixedRedacted = redactPII(mixedText);
  assert.ok(!mixedRedacted.includes('021000021'), 'routing number must be redacted');
  assert.ok(!mixedRedacted.includes('A1234567'), 'driver license number must be redacted');
  assert.ok(mixedRedacted.includes('[REDACTED-ROUTING]'));
  assert.ok(mixedRedacted.includes('[REDACTED-DL]'));
  console.log('PASS: routing number + driver license redaction');

  console.log('\nALL TESTS PASSED (7 assertions groups) for SC-ADDON-AUDIT-P0-06');
}

run().catch((err) => {
  console.error('FAIL:', err.message);
  process.exit(1);
});
