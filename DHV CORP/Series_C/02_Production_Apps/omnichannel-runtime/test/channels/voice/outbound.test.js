'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  placeCall,
  PURPOSES,
  buildIdempotencyKey,
  clearIdempotencyStore
} = require('../../../src/channels/voice/outbound');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { fixedClock } = require('../../../src/contracts/clock');

test.beforeEach(() => {
  clearIdempotencyStore();
});

test('outbound: Gate 1 failure (Consent) - throws CONSENT_REQUIRED and records zero createCall', async () => {
  const fakeTwilio = createFakeTwilio();
  let dncCalled = false;
  let quietHoursCalled = false;

  const consentService = {
    state: async () => 'REVOKED'
  };

  const dncCheck = async () => {
    dncCalled = true;
    return true;
  };

  const quietHoursCheck = async () => {
    quietHoursCalled = true;
    return true;
  };

  await assert.rejects(
    async () => {
      await placeCall({
        tenantId: 'tenant_gate1_test',
        toNumber: '+15551112222',
        purpose: 'MARKETING',
        conversationId: 'cnv_gate1_001',
        twilio: fakeTwilio,
        consentService,
        dncCheck,
        quietHoursCheck
      });
    },
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, ERROR_CODES.CONSENT_REQUIRED);
      return true;
    }
  );

  // DoD: fake Twilio records zero createCall
  assert.equal(fakeTwilio.calls.length, 0);

  // Sequential order: Later gates must not have been evaluated
  assert.equal(dncCalled, false, 'DNC check must not be called when consent fails');
  assert.equal(quietHoursCalled, false, 'Quiet hours check must not be called when consent fails');
});

test('outbound: Gate 2 failure (DNC) - throws PERMISSION_DENIED and records zero createCall', async () => {
  const fakeTwilio = createFakeTwilio();
  let quietHoursCalled = false;

  const consentService = {
    state: async () => 'GRANTED'
  };

  const dncCheck = async () => false; // Blocked by DNC

  const quietHoursCheck = async () => {
    quietHoursCalled = true;
    return true;
  };

  await assert.rejects(
    async () => {
      await placeCall({
        tenantId: 'tenant_gate2_test',
        toNumber: '+15553334444',
        purpose: 'TRANSACTIONAL',
        conversationId: 'cnv_gate2_001',
        twilio: fakeTwilio,
        consentService,
        dncCheck,
        quietHoursCheck
      });
    },
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
      assert.ok(err.message.includes('Do-Not-Contact'));
      return true;
    }
  );

  // DoD: fake Twilio records zero createCall
  assert.equal(fakeTwilio.calls.length, 0);
  assert.equal(quietHoursCalled, false, 'Quiet hours check must not be called when DNC fails');
});

test('outbound: Gate 3 failure (Quiet Hours) - throws PERMISSION_DENIED and records zero createCall', async () => {
  const fakeTwilio = createFakeTwilio();

  const consentService = {
    state: async () => 'GRANTED'
  };

  const dncCheck = async () => true;

  const quietHoursCheck = async () => ({ allowed: false, inQuietHours: true });

  await assert.rejects(
    async () => {
      await placeCall({
        tenantId: 'tenant_gate3_test',
        toNumber: '+15555556666',
        purpose: 'MARKETING',
        conversationId: 'cnv_gate3_001',
        twilio: fakeTwilio,
        consentService,
        dncCheck,
        quietHoursCheck
      });
    },
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, ERROR_CODES.PERMISSION_DENIED);
      assert.ok(err.message.includes('quiet hours'));
      return true;
    }
  );

  // DoD: fake Twilio records zero createCall
  assert.equal(fakeTwilio.calls.length, 0);
});

test('outbound: DoD assertion - Two identical placeCall invocations on the same fixed-clock day produce one recorded createCall and equal results; after advancing the clock by 24 hours a new call is created', async () => {
  const fakeTwilio = createFakeTwilio();
  const repos = createMemoryRepos();
  const tenantId = 'tenant_idempotency_test';
  const toNumber = '+15557778888';
  const conversationId = 'cnv_idem_001';
  const purpose = 'TRANSACTIONAL';

  // Fixed clock starting at 2026-10-05T12:00:00.000Z
  let currentEpoch = new Date('2026-10-05T12:00:00.000Z').getTime();
  const clock = {
    now: () => new Date(currentEpoch),
    iso: () => new Date(currentEpoch).toISOString()
  };

  const consentService = {
    state: async () => 'GRANTED'
  };
  const dncCheck = async () => true;
  const quietHoursCheck = async () => true;

  // Invocation 1: First call on Day 1
  const result1 = await placeCall({
    tenantId,
    toNumber,
    purpose,
    conversationId,
    twilio: fakeTwilio,
    consentService,
    dncCheck,
    quietHoursCheck,
    clock,
    repos,
    config: {
      publicBaseUrl: 'https://api.agentangel.io'
    }
  });

  assert.ok(result1.call_sid);
  assert.equal(fakeTwilio.calls.length, 1);

  // Invocation 2: Identical parameters on the same fixed-clock day
  const result2 = await placeCall({
    tenantId,
    toNumber,
    purpose,
    conversationId,
    twilio: fakeTwilio,
    consentService,
    dncCheck,
    quietHoursCheck,
    clock,
    repos,
    config: {
      publicBaseUrl: 'https://api.agentangel.io'
    }
  });

  // DoD: Two identical placeCall invocations on the same day produce one recorded createCall and equal results
  assert.deepEqual(result1, result2);
  assert.equal(fakeTwilio.calls.length, 1, 'Second invocation on same day must not create a new call');

  // Advance clock by 24 hours (86,400,000 ms) to 2026-10-06T12:00:00.000Z
  currentEpoch += 24 * 60 * 60 * 1000;

  // Invocation 3: Identical parameters after 24 hours
  const result3 = await placeCall({
    tenantId,
    toNumber,
    purpose,
    conversationId,
    twilio: fakeTwilio,
    consentService,
    dncCheck,
    quietHoursCheck,
    clock,
    repos,
    config: {
      publicBaseUrl: 'https://api.agentangel.io'
    }
  });

  // DoD: After advancing clock by 24 hours a new call is created
  assert.ok(result3.call_sid);
  assert.notEqual(result3.call_sid, result1.call_sid);
  assert.equal(fakeTwilio.calls.length, 2, 'New call must be created after 24 hours');
});

test('outbound: DoD assertion - Recorded createCall carries machineDetection: "DetectMessageEnd" and absolute https:// URLs', async () => {
  const fakeTwilio = createFakeTwilio();
  const consentService = { state: async () => 'GRANTED' };

  await placeCall({
    tenantId: 'tenant_urls_test',
    toNumber: '+15559990000',
    purpose: 'MARKETING',
    conversationId: 'cnv_urls_001',
    twilio: fakeTwilio,
    consentService,
    config: {
      publicBaseUrl: 'https://telephony.example.com',
      from: '+15550001111'
    }
  });

  assert.equal(fakeTwilio.calls.length, 1);
  const recorded = fakeTwilio.calls[0];
  assert.equal(recorded.method, 'createCall');

  const args = recorded.args[0];
  assert.equal(args.to, '+15559990000');
  assert.equal(args.from, '+15550001111');

  // DoD: machineDetection: 'DetectMessageEnd'
  assert.equal(args.machineDetection, 'DetectMessageEnd');

  // DoD: absolute https:// URLs
  assert.ok(args.url.startsWith('https://'), `url must be https://, got ${args.url}`);
  assert.ok(
    args.statusCallback.startsWith('https://'),
    `statusCallback must be https://, got ${args.statusCallback}`
  );
  assert.ok(args.url.includes('https://telephony.example.com'));
  assert.ok(args.statusCallback.includes('https://telephony.example.com'));
});

test('outbound: input validation', async () => {
  const fakeTwilio = createFakeTwilio();

  // Missing tenantId
  await assert.rejects(
    () =>
      placeCall({
        tenantId: '',
        toNumber: '+15551234567',
        purpose: 'TRANSACTIONAL',
        conversationId: 'c1',
        twilio: fakeTwilio
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Missing toNumber
  await assert.rejects(
    () =>
      placeCall({
        tenantId: 't1',
        toNumber: '',
        purpose: 'TRANSACTIONAL',
        conversationId: 'c1',
        twilio: fakeTwilio
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Invalid non-E.164 toNumber
  await assert.rejects(
    () =>
      placeCall({
        tenantId: 't1',
        toNumber: '5551234567',
        purpose: 'TRANSACTIONAL',
        conversationId: 'c1',
        twilio: fakeTwilio
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Invalid purpose
  await assert.rejects(
    () =>
      placeCall({
        tenantId: 't1',
        toNumber: '+15551234567',
        purpose: 'INVALID_PURPOSE',
        conversationId: 'c1',
        twilio: fakeTwilio
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Missing conversationId
  await assert.rejects(
    () =>
      placeCall({
        tenantId: 't1',
        toNumber: '+15551234567',
        purpose: 'TRANSACTIONAL',
        conversationId: '',
        twilio: fakeTwilio
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );

  // Missing twilio client
  await assert.rejects(
    () =>
      placeCall({
        tenantId: 't1',
        toNumber: '+15551234567',
        purpose: 'TRANSACTIONAL',
        conversationId: 'c1'
      }),
    { code: ERROR_CODES.VALIDATION_FAILED }
  );
});

test('outbound.js: clean room invariants - zero process.env and zero console.*', () => {
  const srcPath = path.resolve(__dirname, '../../../src/channels/voice/outbound.js');
  const code = fs.readFileSync(srcPath, 'utf8');

  assert.equal((code.match(/\bprocess\.env\b/g) || []).length, 0);
  assert.equal((code.match(/\bconsole\.(log|warn|error|info|debug)\b/g) || []).length, 0);
});
