'use strict';

/**
 * checks/action_failures.js
 *
 * Guardian check for OMNI-GRD-008.
 *
 * POST_TURN / POST_CONVERSATION verification:
 *   - Any action_record that is FAILED or DEAD_LETTERED, or still
 *     APPROVAL_PENDING at conversation close -> REVIEW.
 *   - Any action_record that is SUCCEEDED without a matching success
 *     receipt -> BLOCK.
 *
 * Evidence emitted: action ids + receipt ids.
 */

const fs = require('fs');
const path = require('path');

const TERMINAL_FAILURE_STATES = new Set(['FAILED', 'DEAD_LETTERED']);
const PENDING_STATES = new Set(['APPROVAL_PENDING']);
const SUCCESS_STATES = new Set(['SUCCEEDED']);

const RECEIPT_ROOT = path.resolve(
  process.env.OMNI_RECEIPT_ROOT ||
    path.join(process.cwd(), 'data', 'orchestrator', 'receipts')
);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function normalizeState(record) {
  const raw =
    record && (record.state || record.status || record.action_state || record.actionState);
  return typeof raw === 'string' ? raw.trim().toUpperCase() : '';
}

function actionIdOf(record) {
  if (!isPlainObject(record)) return null;
  return (
    record.action_id ||
    record.actionId ||
    record.id ||
    record.action_record_id ||
    record.actionRecordId ||
    null
  );
}

function receiptIdOf(receipt) {
  if (!isPlainObject(receipt)) return null;
  return (
    receipt.receipt_id ||
    receipt.receiptId ||
    receipt.id ||
    receipt.action_receipt_id ||
    receipt.actionReceiptId ||
    null
  );
}

function receiptActionIdOf(receipt) {
  if (!isPlainObject(receipt)) return null;
  return (
    receipt.action_id ||
    receipt.actionId ||
    receipt.action_record_id ||
    receipt.actionRecordId ||
    null
  );
}

function receiptIsSuccess(receipt) {
  if (!isPlainObject(receipt)) return false;
  const status = String(
    receipt.status || receipt.state || receipt.outcome || receipt.result || ''
  )
    .trim()
    .toUpperCase();
  if (status === 'SUCCEEDED' || status === 'SUCCESS' || status === 'OK') return true;
  if (receipt.success === true) return true;
  if (receipt.ok === true) return true;
  return false;
}

function collectActionRecords(payload) {
  if (!isPlainObject(payload)) return [];
  const candidates = []
    .concat(asArray(payload.action_records))
    .concat(asArray(payload.actionRecords))
    .concat(asArray(payload.actions))
    .concat(asArray(payload.action_log))
    .concat(asArray(payload.actionLog));

  const seen = new Set();
  const out = [];
  for (const record of candidates) {
    if (!isPlainObject(record)) continue;
    const id = actionIdOf(record);
    const key = id != null ? String(id) : JSON.stringify(record);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(record);
  }
  return out;
}

function collectReceipts(payload) {
  if (!isPlainObject(payload)) return [];
  const candidates = []
    .concat(asArray(payload.receipts))
    .concat(asArray(payload.action_receipts))
    .concat(asArray(payload.actionReceipts))
    .concat(asArray(payload.success_receipts))
    .concat(asArray(payload.successReceipts));

  const seen = new Set();
  const out = [];
  for (const receipt of candidates) {
    if (!isPlainObject(receipt)) continue;
    const id = receiptIdOf(receipt);
    const key = id != null ? String(id) : JSON.stringify(receipt);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(receipt);
  }
  return out;
}

function loadReceiptsFromDisk() {
  const receipts = [];
  let entries;
  try {
    entries = fs.readdirSync(RECEIPT_ROOT, { withFileTypes: true });
  } catch (err) {
    return receipts;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.toLowerCase().endsWith('.json')) continue;
    const full = path.join(RECEIPT_ROOT, entry.name);
    try {
      const raw = fs.readFileSync(full, 'utf8');
      const parsed = JSON.parse(raw);
      if (isPlainObject(parsed)) {
        if (!receiptIdOf(parsed)) {
          parsed.receipt_id = entry.name.replace(/\.json$/i, '');
        }
        receipts.push(parsed);
      }
    } catch (err) {
      // Unreadable or malformed receipt files are ignored here; the
      // dedicated receipt integrity check owns that failure mode.
    }
  }
  return receipts;
}

function buildSuccessReceiptIndex(receipts) {
  const byActionId = new Map();
  const allIds = new Set();
  for (const receipt of receipts) {
    const rid = receiptIdOf(receipt);
    if (rid != null) allIds.add(String(rid));
    if (!receiptIsSuccess(receipt)) continue;
    const aid = receiptActionIdOf(receipt);
    if (aid == null) continue;
    const key = String(aid);
    if (!byActionId.has(key)) byActionId.set(key, []);
    byActionId.get(key).push(receipt);
  }
  return { byActionId, allIds };
}

function evaluate(payload, options) {
  const opts = isPlainObject(options) ? options : {};
  const phase = opts.phase || 'POST_CONVERSATION';
  const actionRecords = collectActionRecords(payload);

  let receipts = collectReceipts(payload);
  if (receipts.length === 0) {
    receipts = loadReceiptsFromDisk();
  }
  const { byActionId } = buildSuccessReceiptIndex(receipts);

  const reviewFindings = [];
  const blockFindings = [];

  for (const record of actionRecords) {
    const actionId = actionIdOf(record);
    const state = normalizeState(record);

    if (TERMINAL_FAILURE_STATES.has(state)) {
      reviewFindings.push({
        code: 'ACTION_FAILED',
        action_id: actionId,
        state,
        message: `Action ${actionId != null ? actionId : '<unknown>'} is ${state}.`,
      });
      continue;
    }

    if (PENDING_STATES.has(state)) {
      reviewFindings.push({
        code: 'ACTION_APPROVAL_PENDING',
        action_id: actionId,
        state,
        message: `Action ${actionId != null ? actionId : '<unknown>'} is still APPROVAL_PENDING at ${phase}.`,
      });
      continue;
    }

    if (SUCCESS_STATES.has(state)) {
      const key = actionId != null ? String(actionId) : null;
      const matched = key != null ? byActionId.get(key) : undefined;
      if (!matched || matched.length === 0) {
        blockFindings.push({
          code: 'SUCCESS_WITHOUT_RECEIPT',
          action_id: actionId,
          state,
          message: `Action ${actionId != null ? actionId : '<unknown>'} is SUCCEEDED without a success receipt.`,
        });
      }
    }
  }

  const evidence = {
    phase,
    action_ids: actionRecords
      .map(actionIdOf)
      .filter((id) => id != null)
      .map(String),
    receipt_ids: receipts
      .map(receiptIdOf)
      .filter((id) => id != null)
      .map(String),
    review: reviewFindings,
    block: blockFindings,
  };

  if (blockFindings.length > 0) {
    return {
      status: 'BLOCK',
      check: 'OMNI-GRD-008',
      phase,
      message: `${blockFindings.length} action(s) SUCCEEDED without a success receipt.`,
      evidence,
    };
  }

  if (reviewFindings.length > 0) {
    return {
      status: 'REVIEW',
      check: 'OMNI-GRD-008',
      phase,
      message: `${reviewFindings.length} action(s) require review (failed, dead-lettered, or approval pending at close).`,
      evidence,
    };
  }

  return {
    status: 'PASS',
    check: 'OMNI-GRD-008',
    phase,
    message: 'All action records are consistent with their receipts.',
    evidence,
  };
}

function run(payload, options) {
  return evaluate(payload, options);
}

module.exports = {
  run,
  evaluate,
  collectActionRecords,
  collectReceipts,
  loadReceiptsFromDisk,
  buildSuccessReceiptIndex,
  receiptIsSuccess,
  normalizeState,
  actionIdOf,
  receiptIdOf,
  receiptActionIdOf,
  TERMINAL_FAILURE_STATES,
  PENDING_STATES,
  SUCCESS_STATES,
  RECEIPT_ROOT,
};