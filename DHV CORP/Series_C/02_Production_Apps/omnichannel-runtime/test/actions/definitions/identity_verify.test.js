'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const {
  identityVerifyDef,
  createIdentityVerifyHandler,
  createInMemoryVerificationStore,
  maskTarget,
  EXPIRY_MS,
  MAX_ATTEMPTS,
  LOCK_DURATION_MS
} = require('../../../src/actions/definitions/identity_verify');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { createFakeSystemOfRecord } = require('../../../src/actions/connectors/fake_sor');
const { assertValid } = require('../../../src/contracts/validate');
const { fixedClock } = require('../../../src/contracts/clock');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: identity.verify (OMNI-ACT-011)', () => {
  const tenantCtx = {
    tenantId: 'ten_verify_test',
    roles: ['agent']
  };

  function createTestSender() {
    const sentMessages = [];
    return {
      sentMessages,
      async send(payload) {
        sentMessages.push({ ...payload });
      }
    };
  }

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', identityVerifyDef);
      assert.equal(identityVerifyDef.name, 'identity.verify');
      assert.equal(identityVerifyDef.version, '1.0.0');
      assert.equal(identityVerifyDef.risk, 'LOW');
      assert.equal(identityVerifyDef.confirmation_policy, 'NONE');
      assert.equal(identityVerifyDef.required_permission, 'identity:verify');
      assert.equal(identityVerifyDef.human_approval_required, false);
      assert.deepEqual(identityVerifyDef.audit_fields, ['action', 'channel', 'status', 'verified']);
    });

    it('masks target phone numbers and email addresses properly', () => {
      assert.equal(maskTarget('+15551234567'), '+155***67');
      assert.equal(maskTarget('customer@example.com'), 'c***r@example.com');
      assert.equal(maskTarget(null), null);
    });
  });

  describe('One-Time Code Generation and Delivery', () => {
    it('generates a 6-digit numeric OTP and delivers via injected sender', async () => {
      const sender = createTestSender();
      const store = createInMemoryVerificationStore();
      const handler = createIdentityVerifyHandler({ store, sender });

      const ctx = { tenantCtx, evidence: {} };
      const res = await handler(
        {
          action: 'start',
          channel: 'SMS',
          target: '+15551234567',
          customerId: 'cus_alice_99'
        },
        ctx
      );

      assert.equal(res.status, 'PENDING');
      assert.equal(res.channel, 'SMS');
      assert.equal(res.attempts_remaining, 3);
      assert.ok(res.expires_at);

      // Verifies sender received 6-digit code
      assert.equal(sender.sentMessages.length, 1);
      const msg = sender.sentMessages[0];
      assert.equal(msg.channel, 'SMS');
      assert.equal(msg.target, '+15551234567');
      assert.equal(msg.customerId, 'cus_alice_99');
      assert.match(msg.code, /^\d{6}$/);

      // Invariant: Plaintext code is NEVER stored in verification record
      const stored = store.get('ten_verify_test', 'cus_alice_99', '+15551234567');
      assert.ok(stored);
      assert.equal(stored.code, undefined);
      assert.ok(stored.salt);
      assert.ok(stored.hash);

      // Verify hash integrity: SHA-256(salt + ':' + code)
      const expectedHash = crypto
        .createHash('sha256')
        .update(`${stored.salt}:${msg.code}`)
        .digest('hex');
      assert.equal(stored.hash, expectedHash);

      // Invariant: Plaintext code is NEVER in ctx.evidence
      assert.equal(ctx.evidence.code, undefined);
      assert.equal(ctx.evidence.status, 'PENDING');
      assert.equal(ctx.evidence.channel, 'SMS');
    });

    it('rejects unsupported channels', async () => {
      const handler = createIdentityVerifyHandler();
      await assert.rejects(
        () => handler({ action: 'start', channel: 'PAGER' }),
        (err) => {
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.match(err.message, /SMS or EMAIL/);
          return true;
        }
      );
    });
  });

  describe('Verification Check and Customer State Transitions', () => {
    it('sets customer.verification_state = VERIFIED and identifier.verified = true on correct code', async () => {
      const sender = createTestSender();
      const store = createInMemoryVerificationStore();
      const fakeSor = createFakeSystemOfRecord({
        defaultTenant: 'ten_verify_test',
        seedData: {
          ten_verify_test: {
            customers: [
              {
                id: 'cus_bob_10',
                name: 'Bob Jones',
                phone: '+15559876543',
                verification_state: 'UNVERIFIED',
                identifier: { verified: false }
              }
            ]
          }
        }
      });

      const handler = createIdentityVerifyHandler({
        store,
        sender,
        connector: fakeSor
      });

      // 1. Start challenge
      await handler(
        {
          action: 'start',
          channel: 'SMS',
          target: '+15559876543',
          customerId: 'cus_bob_10'
        },
        { tenantCtx }
      );

      const sentCode = sender.sentMessages[0].code;

      // 2. Check challenge
      const customerObj = {
        id: 'cus_bob_10',
        verification_state: 'UNVERIFIED',
        identifier: { verified: false }
      };
      const checkCtx = {
        tenantCtx,
        customer: customerObj,
        connector: fakeSor,
        evidence: {}
      };

      const checkRes = await handler(
        {
          action: 'check',
          code: sentCode,
          customerId: 'cus_bob_10'
        },
        checkCtx
      );

      assert.equal(checkRes.status, 'VERIFIED');
      assert.equal(checkRes.verified, true);
      assert.equal(checkRes.customer_id, 'cus_bob_10');

      // Verify customer state updates on context object
      assert.equal(customerObj.verification_state, 'VERIFIED');
      assert.equal(customerObj.identifier.verified, true);

      // Verify customer state update in connector SOR
      const sorLookup = await fakeSor.findCustomer({ id: 'cus_bob_10' }, tenantCtx);
      assert.equal(sorLookup.data.customer.verification_state, 'VERIFIED');
      assert.equal(sorLookup.data.customer.identifier.verified, true);

      // Evidence invariant: No code, status is VERIFIED
      assert.equal(checkCtx.evidence.code, undefined);
      assert.equal(checkCtx.evidence.status, 'VERIFIED');
      assert.equal(checkCtx.evidence.verified, true);
    });

    it('returns NO_CHALLENGE when checking without prior start', async () => {
      const handler = createIdentityVerifyHandler();
      const res = await handler({ action: 'check', code: '123456' });
      assert.equal(res.status, 'NO_CHALLENGE');
      assert.equal(res.verified, false);
    });
  });

  describe('Attempt Limit and Lockout Enforcement', () => {
    it('tracks failed attempts and enforces 30-minute lockout on the 3rd wrong code', async () => {
      const sender = createTestSender();
      const store = createInMemoryVerificationStore();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const handler = createIdentityVerifyHandler({ store, sender, clock });

      await handler(
        {
          action: 'start',
          channel: 'EMAIL',
          target: 'alice@example.com',
          customerId: 'cus_lock_01'
        },
        { tenantCtx }
      );

      // Attempt 1: Wrong code
      const r1 = await handler(
        { action: 'check', code: '000000', customerId: 'cus_lock_01' },
        { tenantCtx }
      );
      assert.equal(r1.status, 'FAILED');
      assert.equal(r1.verified, false);
      assert.equal(r1.locked, false);
      assert.equal(r1.attempts_remaining, 2);

      // Attempt 2: Wrong code
      const r2 = await handler(
        { action: 'check', code: '000001', customerId: 'cus_lock_01' },
        { tenantCtx }
      );
      assert.equal(r2.status, 'FAILED');
      assert.equal(r2.verified, false);
      assert.equal(r2.locked, false);
      assert.equal(r2.attempts_remaining, 1);

      // Attempt 3: Wrong code -> triggers 30-minute lock
      const r3 = await handler(
        { action: 'check', code: '000002', customerId: 'cus_lock_01' },
        { tenantCtx }
      );
      assert.equal(r3.status, 'LOCKED');
      assert.equal(r3.verified, false);
      assert.equal(r3.locked, true);
      assert.equal(r3.attempts_remaining, 0);
      assert.equal(r3.lock_expires_at, '2026-10-02T12:30:00.000Z');

      // Attempt 4: Even with the CORRECT code, while locked it remains locked
      const realCode = sender.sentMessages[0].code;
      const r4 = await handler(
        { action: 'check', code: realCode, customerId: 'cus_lock_01' },
        { tenantCtx }
      );
      assert.equal(r4.status, 'LOCKED');
      assert.equal(r4.locked, true);

      // Starting new verification while locked is rejected with LOCKED status
      const rStart = await handler(
        { action: 'start', channel: 'EMAIL', target: 'alice@example.com', customerId: 'cus_lock_01' },
        { tenantCtx }
      );
      assert.equal(rStart.status, 'LOCKED');
      assert.equal(rStart.locked, true);
    });

    it('releases lock after 30 minutes have elapsed on fixedClock', async () => {
      const sender = createTestSender();
      const store = createInMemoryVerificationStore();
      const clock = fixedClock('2026-10-02T12:00:00.000Z');
      const handler = createIdentityVerifyHandler({ store, sender, clock });

      await handler(
        { action: 'start', channel: 'SMS', target: '+15551112222', customerId: 'cus_lock_02' },
        { tenantCtx }
      );

      // Trigger 3 failures
      await handler({ action: 'check', code: '111111', customerId: 'cus_lock_02' }, { tenantCtx });
      await handler({ action: 'check', code: '222222', customerId: 'cus_lock_02' }, { tenantCtx });
      const rLock = await handler({ action: 'check', code: '333333', customerId: 'cus_lock_02' }, { tenantCtx });
      assert.equal(rLock.locked, true);

      // Advance clock 31 minutes
      clock.advance(31 * 60 * 1000);

      // Start new verification can now proceed
      const rNewStart = await handler(
        { action: 'start', channel: 'SMS', target: '+15551112222', customerId: 'cus_lock_02' },
        { tenantCtx }
      );
      assert.equal(rNewStart.status, 'PENDING');
      assert.equal(rNewStart.attempts_remaining, 3);
    });
  });

  describe('10-Minute Expiration Window Enforcement', () => {
    it('expires code after 10 minutes on fixedClock', async () => {
      const sender = createTestSender();
      const store = createInMemoryVerificationStore();
      const clock = fixedClock('2026-10-02T10:00:00.000Z');
      const handler = createIdentityVerifyHandler({ store, sender, clock });

      await handler(
        { action: 'start', channel: 'SMS', target: '+15554445555', customerId: 'cus_exp_01' },
        { tenantCtx }
      );

      const code = sender.sentMessages[0].code;

      // At 5 minutes: check succeeds
      clock.advance(5 * 60 * 1000);
      // Create new challenge to test expiry
      await handler(
        { action: 'start', channel: 'SMS', target: '+15554445555', customerId: 'cus_exp_01' },
        { tenantCtx }
      );
      const code2 = sender.sentMessages[1].code;

      // Advance clock past 10 minutes (advance 10 min 1 sec)
      clock.advance(10 * 60 * 1000 + 1000);

      const res = await handler(
        { action: 'check', code: code2, customerId: 'cus_exp_01' },
        { tenantCtx }
      );

      assert.equal(res.status, 'EXPIRED');
      assert.equal(res.expired, true);
      assert.equal(res.verified, false);
    });
  });

  describe('Executor Integration', () => {
    it('executes identity.verify start and check through createActionExecutor', async () => {
      const sender = createTestSender();
      const store = createInMemoryVerificationStore();
      const handler = createIdentityVerifyHandler({ store, sender });

      const registry = createActionRegistry();
      registry.register(identityVerifyDef, handler);

      const executor = createActionExecutor({ registry });

      // 1. Execute start
      const startRes = await executor.execute(tenantCtx, {
        name: 'identity.verify',
        input: {
          action: 'start',
          channel: 'SMS',
          target: '+15558889999',
          customerId: 'cus_exec_01'
        }
      });

      assert.equal(startRes.ok, true);
      assert.equal(startRes.output.status, 'PENDING');
      assert.equal(sender.sentMessages.length, 1);
      const sentCode = sender.sentMessages[0].code;

      // 2. Execute check
      const checkRes = await executor.execute(tenantCtx, {
        name: 'identity.verify',
        input: {
          action: 'check',
          code: sentCode,
          customerId: 'cus_exec_01'
        }
      });

      assert.equal(checkRes.ok, true);
      assert.equal(checkRes.output.status, 'VERIFIED');
      assert.equal(checkRes.output.verified, true);

      // Verify audit fields and receipt evidence
      assert.ok(checkRes.receipt);
      assert.equal(checkRes.receipt.outcome, 'SUCCESS');
      // Invariant: Plaintext code NEVER in receipt
      const receiptJson = JSON.stringify(checkRes.receipt);
      assert.equal(receiptJson.includes(sentCode), false);
    });
  });
});
