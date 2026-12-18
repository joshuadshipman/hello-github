'use strict';

/**
 * OMNI-ACT-024 — human.transfer action
 *
 * Builds the handoff package first (OMNI-HND-001), then performs the
 * channel-specific transfer:
 *   - voice: coldTransfer via an injected function
 *   - chat/SMS: enqueue onto the appropriate queue
 *
 * A SUCCESS receipt is written ONLY when a transfer-result callback or a
 * queue acceptance exists. A "requested" state is NOT success.
 *
 * Depends on: OMNI-ACT-002, OMNI-VOX-021, OMNI-HND-001, OMNI-HND-005
 */

const path = require('path');
const fs = require('fs');

const RECEIPT_DIR = path.resolve(
  process.env.OMNI_RECEIPT_DIR ||
    path.join(process.cwd(), 'data', 'orchestrator', 'receipts')
);
const RECEIPT_FILE = path.join(RECEIPT_DIR, 'OMNI-ACT-024.json');

const SUPPORTED_CHANNELS = Object.freeze(['voice', 'chat', 'sms']);

const TRANSFER_STATE = Object.freeze({
  REQUESTED: 'requested',
  ACCEPTED: 'accepted',
  SUCCESS: 'success',
  FAILED: 'failed',
});

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function normalizeChannel(channel) {
  if (!isNonEmptyString(channel)) {
    return null;
  }
  const normalized = channel.trim().toLowerCase();
  return SUPPORTED_CHANNELS.includes(normalized) ? normalized : null;
}

function ensureReceiptDir() {
  if (!fs.existsSync(RECEIPT_DIR)) {
    fs.mkdirSync(RECEIPT_DIR, { recursive: true });
  }
}

function writeReceipt(receipt) {
  ensureReceiptDir();
  const payload = JSON.stringify(receipt, null, 2);
  fs.writeFileSync(RECEIPT_FILE, payload, 'utf8');
  return receipt;
}

function buildReceiptBase(action, channel, extra) {
  return Object.assign(
    {
      action,
      channel,
      timestamp: new Date().toISOString(),
      receipt: RECEIPT_FILE,
    },
    extra || {}
  );
}

/**
 * Builds the handoff package (OMNI-HND-001).
 * The builder is injected so this module stays decoupled from the
 * concrete handoff implementation.
 */
async function buildHandoffPackage(deps, context) {
  const builder =
    deps && typeof deps.buildHandoffPackage === 'function'
      ? deps.buildHandoffPackage
      : null;

  if (!builder) {
    throw new Error(
      'human.transfer: buildHandoffPackage dependency is required (OMNI-HND-001)'
    );
  }

  const handoff = await builder(context);

  if (!isPlainObject(handoff)) {
    throw new Error(
      'human.transfer: buildHandoffPackage must return a handoff package object'
    );
  }

  if (!isNonEmptyString(handoff.id)) {
    throw new Error(
      'human.transfer: handoff package is missing a valid id (OMNI-HND-001)'
    );
  }

  return handoff;
}

/**
 * Voice transfer path — coldTransfer via an injected function (OMNI-VOX-021).
 * Returns a transfer result object; "requested" alone is not success.
 */
async function performVoiceTransfer(deps, context, handoff) {
  const coldTransfer =
    deps && typeof deps.coldTransfer === 'function' ? deps.coldTransfer : null;

  if (!coldTransfer) {
    throw new Error(
      'human.transfer: coldTransfer dependency is required for voice transfers (OMNI-VOX-021)'
    );
  }

  const result = await coldTransfer({
    handoff,
    context,
    channel: 'voice',
  });

  if (!isPlainObject(result)) {
    throw new Error(
      'human.transfer: coldTransfer must return a transfer result object'
    );
  }

  const state = isNonEmptyString(result.state)
    ? result.state.trim().toLowerCase()
    : TRANSFER_STATE.REQUESTED;

  const accepted =
    result.accepted === true ||
    state === TRANSFER_STATE.ACCEPTED ||
    state === TRANSFER_STATE.SUCCESS;

  const hasCallback =
    isNonEmptyString(result.callbackId) ||
    isNonEmptyString(result.transferId) ||
    isNonEmptyString(result.receiptId);

  return {
    channel: 'voice',
    state,
    accepted,
    hasCallback,
    success: accepted && hasCallback,
    raw: result,
  };
}

/**
 * Chat/SMS transfer path — enqueue onto the channel queue (OMNI-HND-005).
 * Queue acceptance is required for success.
 */
async function performQueueTransfer(deps, context, handoff, channel) {
  const enqueue =
    deps && typeof deps.enqueue === 'function' ? deps.enqueue : null;

  if (!enqueue) {
    throw new Error(
      'human.transfer: enqueue dependency is required for chat/sms transfers (OMNI-HND-005)'
    );
  }

  const queueName =
    (deps && isNonEmptyString(deps.queueName) && deps.queueName) ||
    (isNonEmptyString(context && context.queueName) && context.queueName) ||
    `${channel}-handoff`;

  const result = await enqueue({
    queue: queueName,
    handoff,
    context,
    channel,
  });

  if (!isPlainObject(result)) {
    throw new Error(
      'human.transfer: enqueue must return a queue result object'
    );
  }

  const state = isNonEmptyString(result.state)
    ? result.state.trim().toLowerCase()
    : TRANSFER_STATE.REQUESTED;

  const accepted =
    result.accepted === true ||
    state === TRANSFER_STATE.ACCEPTED ||
    state === TRANSFER_STATE.SUCCESS;

  const hasAcceptance =
    isNonEmptyString(result.queueId) ||
    isNonEmptyString(result.enqueueId) ||
    isNonEmptyString(result.ticketId) ||
    result.accepted === true;

  return {
    channel,
    queue: queueName,
    state,
    accepted,
    hasAcceptance,
    success: accepted && hasAcceptance,
    raw: result,
  };
}

/**
 * Main action entrypoint.
 *
 * @param {object} context  Action context (channel, conversation, etc.)
 * @param {object} deps     Injected dependencies:
 *                            - buildHandoffPackage (OMNI-HND-001)
 *                            - coldTransfer        (OMNI-VOX-021, voice only)
 *                            - enqueue             (OMNI-HND-005, chat/sms)
 * @returns {Promise<object>} Receipt describing the transfer outcome.
 */
async function humanTransfer(context, deps) {
  const ctx = isPlainObject(context) ? context : {};
  const dependencies = isPlainObject(deps) ? deps : {};

  const channel = normalizeChannel(ctx.channel);

  if (!channel) {
    const receipt = buildReceiptBase('human.transfer', ctx.channel || null, {
      status: TRANSFER_STATE.FAILED,
      success: false,
      error: `unsupported channel: ${String(ctx.channel)}`,
      supportedChannels: SUPPORTED_CHANNELS.slice(),
    });
    writeReceipt(receipt);
    return receipt;
  }

  let handoff;
  try {
    handoff = await buildHandoffPackage(dependencies, ctx);
  } catch (err) {
    const receipt = buildReceiptBase('human.transfer', channel, {
      status: TRANSFER_STATE.FAILED,
      success: false,
      error: `handoff package build failed: ${err.message}`,
    });
    writeReceipt(receipt);
    return receipt;
  }

  let transferResult;
  try {
    if (channel === 'voice') {
      transferResult = await performVoiceTransfer(dependencies, ctx, handoff);
    } else {
      transferResult = await performQueueTransfer(
        dependencies,
        ctx,
        handoff,
        channel
      );
    }
  } catch (err) {
    const receipt = buildReceiptBase('human.transfer', channel, {
      status: TRANSFER_STATE.FAILED,
      success: false,
      handoffId: handoff.id,
      error: `transfer failed: ${err.message}`,
    });
    writeReceipt(receipt);
    return receipt;
  }

  const success = transferResult.success === true;

  const receipt = buildReceiptBase('human.transfer', channel, {
    status: success ? TRANSFER_STATE.SUCCESS : TRANSFER_STATE.REQUESTED,
    success,
    handoffId: handoff.id,
    transfer: {
      channel: transferResult.channel,
      state: transferResult.state,
      accepted: transferResult.accepted,
      queue: transferResult.queue || null,
      hasCallback: transferResult.hasCallback === true,
      hasAcceptance: transferResult.hasAcceptance === true,
    },
    result: transferResult.raw,
  });

  writeReceipt(receipt);
  return receipt;
}

module.exports = humanTransfer;
module.exports.humanTransfer = humanTransfer;
module.exports.SUPPORTED_CHANNELS = SUPPORTED_CHANNELS;
module.exports.TRANSFER_STATE = TRANSFER_STATE;
module.exports.RECEIPT_FILE = RECEIPT_FILE;