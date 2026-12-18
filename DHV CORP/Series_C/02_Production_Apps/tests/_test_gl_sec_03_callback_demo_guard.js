'use strict';
/**
 * GL-SEC-03 regression: callback demo abuse protection (rate limit + number verification).
 *   node Series_C/02_Production_Apps/tests/_test_gl_sec_03_callback_demo_guard.js  -> exit 0/1
 */
const assert = require('assert');
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');

// Zero-spend tripwire: any outbound socket/HTTP attempt fails the suite.
let outbound = 0;
const trip = (orig) => function () { outbound += 1; return orig.apply(this, arguments); };
http.request = trip(http.request); https.request = trip(https.request); net.connect = trip(net.connect);

const { createCallbackDemoGuard, parseE164 } = require(path.join(__dirname, '..', 'angel-voice-server', 'callback_demo_guard.js'));

let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed += 1; console.log(`  PASS ${name}`); }

let clock = 1_800_000_000_000;
const sent = [];
const mk = (o = {}) => createCallbackDemoGuard(Object.assign({ now: () => clock, sendOtp: (n, c) => sent.push({ n, c }) }, o));
const lastCode = () => sent[sent.length - 1].c;

// 1. Number validation / IRSF + premium range blocking
ok('valid NANP normalizes', parseE164('+1 (214) 867-5309', ['1']).e164 === '+12148675309');
ok('rejects non-E.164', parseE164('2148675309', ['1']).error === 'ERR_NUMBER_INVALID');
ok('rejects disallowed country (+882 IRSF)', parseE164('+88216123456', ['1']).error === 'ERR_COUNTRY_NOT_ALLOWED');
ok('blocks 900 premium', parseE164('+19005551234', ['1']).error === 'ERR_NUMBER_BLOCKED_RANGE');
ok('blocks toll-free 888', parseE164('+18882345678', ['1']).error === 'ERR_NUMBER_BLOCKED_RANGE');
ok('blocks N11 exchange', parseE164('+12149111234', ['1']).error === 'ERR_NUMBER_BLOCKED_RANGE');
ok('rejects invalid area code 0xx', parseE164('+10148675309', ['1']).error === 'ERR_NUMBER_INVALID');
ok('rejects non-string', parseE164(12148675309, ['1']).error === 'ERR_NUMBER_INVALID');

// 2. Verification flow: no dial without OTP; OTP single-use; dial single-use
let g = mk();
ok('dial without verification 403', g.authorizeDial({ phone: '+12148675309' }).error === 'ERR_NUMBER_NOT_VERIFIED');
let r = g.requestCallback({ phone: '+12148675309', ip: '10.0.0.1' });
ok('request 202 + verificationRequired', r.status === 202 && r.verificationRequired === true);
ok('OTP stored hashed, never plaintext', !JSON.stringify([...g._state.pending.values()].map((p) => ({ ...p, hash: p.hash.toString('hex') }))).includes(lastCode()));
ok('wrong OTP 401', g.verifyNumber({ phone: '+12148675309', code: lastCode() === '000000' ? '000001' : '000000' }).status === 401);
ok('correct OTP 200', g.verifyNumber({ phone: '+12148675309', code: lastCode() }).verified === true);
ok('OTP replay rejected', g.verifyNumber({ phone: '+12148675309', code: lastCode() }).error === 'ERR_NO_PENDING_VERIFICATION');
ok('verified dial authorized', g.authorizeDial({ phone: '+12148675309' }).authorized === true);
ok('second dial on same verification 403', g.authorizeDial({ phone: '+12148675309' }).error === 'ERR_NUMBER_NOT_VERIFIED');

// 3. OTP brute force + expiry
g = mk();
g.requestCallback({ phone: '+12148675309', ip: '10.0.0.2' });
const good = lastCode();
const bad = good === '111111' ? '222222' : '111111';
g.verifyNumber({ phone: '+12148675309', code: bad });
g.verifyNumber({ phone: '+12148675309', code: bad });
const third = g.verifyNumber({ phone: '+12148675309', code: bad });
ok('3rd bad attempt -> 0 left', third.attemptsLeft === 0);
ok('pending wiped after max attempts (correct code now useless)', g.verifyNumber({ phone: '+12148675309', code: good }).error === 'ERR_NO_PENDING_VERIFICATION');
g = mk();
g.requestCallback({ phone: '+12148675309', ip: '10.0.0.3' });
clock += 5 * 60 * 1000 + 1;
ok('expired OTP 410', g.verifyNumber({ phone: '+12148675309', code: lastCode() }).error === 'ERR_OTP_EXPIRED');

// 4. Rate limits: per number, per IP, global, window recovery
g = mk();
g.requestCallback({ phone: '+12148675309', ip: '1.1.1.1' });
g.requestCallback({ phone: '+12148675309', ip: '1.1.1.2' });
r = g.requestCallback({ phone: '+12148675309', ip: '1.1.1.3' });
ok('per-number limit 429 across rotating IPs', r.status === 429 && r.error === 'ERR_RATE_LIMIT_NUMBER' && r.retryAfterMs > 0);
g = mk();
['+12148675301', '+12148675302', '+12148675303'].forEach((p) => g.requestCallback({ phone: p, ip: '6.6.6.6' }));
r = g.requestCallback({ phone: '+12148675304', ip: '6.6.6.6' });
ok('per-IP limit 429 across rotating numbers', r.status === 429 && r.error === 'ERR_RATE_LIMIT_IP');
clock += 60 * 60 * 1000;
ok('IP window recovers after 1h', g.requestCallback({ phone: '+12148675304', ip: '6.6.6.6' }).status === 202);
g = mk({ globalDailyMax: 1 });
g.requestCallback({ phone: '+12148675309', ip: '2.2.2.2' });
g.verifyNumber({ phone: '+12148675309', code: lastCode() });
ok('global cap: first dial ok', g.authorizeDial({ phone: '+12148675309' }).authorized === true);
r = g.requestCallback({ phone: '+13125551234'.replace('555', '867'), ip: '3.3.3.3' });
ok('global daily cap 429 blocks new requests', r.status === 429 && r.error === 'ERR_GLOBAL_DAILY_CAP');
r = g.requestCallback({ phone: '+12149999999', ip: '9.9.9.9' });
ok('rejected requests issue no OTP', r.status === 429 && sent.filter((s) => s.n === '+12149999999').length === 0);

// 5. Latency regression: guard decisions must not add audible delay to the callback path
g = mk({ ipLimit: { max: 1e9, windowMs: 1000 }, numberLimit: { max: 1e9, windowMs: 1000 }, globalDailyMax: 1e9 });
const N = 2000;
const t0 = process.hrtime.bigint();
for (let i = 0; i < N; i++) {
  const phone = '+1214' + String(2000000 + i);
  g.requestCallback({ phone, ip: '4.4.4.' + (i % 250) });
  g.verifyNumber({ phone, code: lastCode() });
  g.authorizeDial({ phone });
}
const perFlowUs = Number(process.hrtime.bigint() - t0) / 1000 / N;
console.log(`  INFO full request->verify->dial flow: ${perFlowUs.toFixed(1)} us avg over ${N}`);
ok('full guard flow < 2ms avg (latency budget)', perFlowUs < 2000);

// 6. Zero spend
ok('zero outbound network calls (zero spend)', outbound === 0);

console.log(`GL-SEC-03 callback demo guard: ${passed}/${passed} PASS`);
