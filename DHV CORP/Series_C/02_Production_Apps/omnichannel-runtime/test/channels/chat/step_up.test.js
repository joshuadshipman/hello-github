'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  createStepUp,
  LOCKED_TEXT,
  SUBMITTED_MARKER,
  VERIFIED_TEXT
} = require('../../../RT/src/channels/chat/step_up');

const CORRECT_CODE = '482913';
const WRONG_CODE = '111111';

/**
 * Fake identity.verify action. Records every call, accepts CORRECT_CODE, and locks
 * on the third wrong code with the same shape identity.verify returns.
 */
function createFakeAction() {
  const calls = [];
  let wrong = 0;

  async function action(input, ctx) {
    calls.push({ action: input.action });
    if (input.action === 'start') {
      return {
        status: 'PENDING',
        channel: input.channel,
        attempts_remaining: 3,
        expires_at: '2026-10-04T12:10:00.000Z'
      };
    }
    if (input.code === CORRECT_CODE) {
      ctx.customer.verification_state = 'VERIFIED';
      return { status: 'VERIFIED', verified: true, customer_id: ctx.customer.id };
    }
    wrong += 1;
    if (wrong >= 3) {
      return {
        status: 'LOCKED',
        verified: false,
        locked: true,
        attempts_remaining: 0,
        lock_expires_at: '2026-10-04T12:30:00.000Z'
      };
    }
    return { status: 'FAILED', verified: false, locked: false, attempts_remaining: 3 - wrong };
  }

  return {
    action,
    startCount: () => calls.filter((c) => c.action === 'start').length,
    checkCount: () => calls.filter((c) => c.action === 'check').length
  };
}

function createCtx() {
  return {
    customer: { id: 'cus_chat_1', phone: '+15551234567', verification_state: 'UNVERIFIED' },
    session: {},
    transcript: []
  };
}

const PROTECTED_STEP = {
  id: 'collect_policy_number',
  fields: [{ name: 'policy_number', protected: true }]
};

describe('Chat step-up gate (OMNI-CHAT-016)', () => {
  it('returns the prompt for an UNVERIFIED customer and starts exactly once', async () => {
    const fake = createFakeAction();
    const gate = createStepUp({ action: fake.action });
    const ctx = createCtx();

    const first = await gate.gateStep(ctx, PROTECTED_STEP);
    assert.equal(first.status, 'PENDING');
    assert.equal(first.type, 'VERIFICATION_PROMPT');
    assert.equal(fake.startCount(), 1);

    const second = await gate.requireVerified(ctx, 'VERIFIED');
    assert.deepEqual(second, first);
    assert.equal(fake.startCount(), 1, 'a second message must not start a new challenge');
  });

  it('records a 6-digit reply while pending as the marker and never leaks the code', async () => {
    const fake = createFakeAction();
    const gate = createStepUp({ action: fake.action });
    const ctx = createCtx();

    const prompt = await gate.gateStep(ctx, PROTECTED_STEP);
    const outcome = await gate.handleInbound(ctx, WRONG_CODE);

    assert.equal(outcome.recorded, SUBMITTED_MARKER);
    assert.equal(fake.checkCount(), 1);
    assert.equal(fake.startCount(), 1);

    const everything = JSON.stringify({ prompt, outcome, transcript: ctx.transcript });
    assert.equal(everything.includes(WRONG_CODE), false, 'code must not appear in returned or recorded text');
    assert.equal(everything.includes(CORRECT_CODE), false);
    assert.deepEqual(ctx.transcript, [{ role: 'customer', text: SUBMITTED_MARKER }]);
  });

  it('does not submit non-code text while pending', async () => {
    const fake = createFakeAction();
    const gate = createStepUp({ action: fake.action });
    const ctx = createCtx();

    await gate.gateStep(ctx, PROTECTED_STEP);
    const outcome = await gate.handleInbound(ctx, 'can you hurry up');

    assert.equal(fake.checkCount(), 0);
    assert.equal(outcome.recorded, 'can you hurry up');
    assert.equal(outcome.reply, null);
  });

  it('returns null once the fake action verifies the customer', async () => {
    const fake = createFakeAction();
    const gate = createStepUp({ action: fake.action });
    const ctx = createCtx();

    await gate.gateStep(ctx, PROTECTED_STEP);
    const outcome = await gate.handleInbound(ctx, CORRECT_CODE);

    assert.equal(outcome.status, 'VERIFIED');
    assert.equal(outcome.reply, VERIFIED_TEXT);
    assert.equal(ctx.customer.verification_state, 'VERIFIED');
    assert.equal(await gate.gateStep(ctx, PROTECTED_STEP), null);
    assert.equal(fake.startCount(), 1);
  });

  it('returns the locked text and clears pending state after three wrong codes', async () => {
    const fake = createFakeAction();
    const gate = createStepUp({ action: fake.action });
    const ctx = createCtx();

    await gate.gateStep(ctx, PROTECTED_STEP);
    await gate.handleInbound(ctx, WRONG_CODE);
    await gate.handleInbound(ctx, WRONG_CODE);
    const locked = await gate.handleInbound(ctx, WRONG_CODE);

    assert.equal(locked.locked, true);
    assert.equal(locked.status, 'LOCKED');
    assert.equal(locked.reply, LOCKED_TEXT);
    assert.equal(ctx.session.stepUp.pending, null);
    assert.equal(ctx.customer.verification_state, 'UNVERIFIED');
  });

  it('reports remaining attempts after a wrong code without revealing the code', async () => {
    const fake = createFakeAction();
    const gate = createStepUp({ action: fake.action });
    const ctx = createCtx();

    await gate.gateStep(ctx, PROTECTED_STEP);
    const outcome = await gate.handleInbound(ctx, WRONG_CODE);

    assert.equal(outcome.status, 'FAILED');
    assert.equal(outcome.locked, false);
    assert.match(outcome.reply, /2 attempts remaining/);
    assert.equal(outcome.reply.includes(WRONG_CODE), false);
  });

  it('lets a step without protected fields run with no verification and no start', async () => {
    const fake = createFakeAction();
    const gate = createStepUp({ action: fake.action });
    const ctx = createCtx();

    const plainStep = { id: 'collect_nickname', fields: [{ name: 'nickname', protected: false }] };
    assert.equal(await gate.gateStep(ctx, plainStep), null);
    assert.equal(fake.startCount(), 0);
  });

  it('rejects an unknown verification level', async () => {
    const gate = createStepUp({ action: createFakeAction().action });
    await assert.rejects(() => gate.requireVerified(createCtx(), 'SUPERUSER'), /Unknown verification level/);
  });

  it('requires an action handler', () => {
    assert.throws(() => createStepUp({}), /requires an action handler/);
  });
});
