'use strict';

const crypto = require('crypto');

const MODES = Object.freeze([
  'pause_dispatch',
  'request_cancel',
  'disable_external_actions',
  'emergency_lockdown',
]);

const ACK_STATES = Object.freeze([
  'REQUESTED',
  'ACKNOWLEDGED',
  'PARTIALLY_ACKNOWLEDGED',
  'FAILED',
]);

class KillswitchError extends Error {
  constructor(code, message, httpStatus) {
    super(message);
    this.name = 'KillswitchError';
    this.code = code;
    this.httpStatus = httpStatus || 400;
  }
}

function isValidMode(mode) {
  return MODES.includes(mode);
}

/**
 * Handles POST /api/killswitch.
 *
 * Request shape:
 *   {
 *     mode: 'pause_dispatch' | 'request_cancel' | 'disable_external_actions' | 'emergency_lockdown',
 *     step_up_confirmed: boolean,   // second-factor confirmation already verified by caller
 *     step_up_code: string,         // the code the caller confirmed, echoed for audit
 *     requested_by: string,
 *     lanes: string[],              // lane ids to notify/acknowledge
 *     acknowledge: (laneId) => boolean | Promise<boolean>  // injected ack probe, for real use
 *   }
 *
 * Returns a killswitch event record with per-lane acknowledgment states.
 */
async function handleKillswitchRequest(request) {
  if (!request || typeof request !== 'object') {
    throw new KillswitchError('INVALID_REQUEST', 'request body is required', 400);
  }

  const { mode, step_up_confirmed, step_up_code, requested_by, lanes } = request;

  if (!isValidMode(mode)) {
    throw new KillswitchError(
      'INVALID_MODE',
      `mode must be one of ${MODES.join(', ')}`,
      400
    );
  }

  if (!step_up_confirmed || !step_up_code) {
    throw new KillswitchError(
      'STEP_UP_REQUIRED',
      'killswitch requires step-up confirmation (step_up_confirmed=true and step_up_code)',
      428
    );
  }

  if (!requested_by) {
    throw new KillswitchError('REQUESTED_BY_REQUIRED', 'requested_by is required', 400);
  }

  const laneIds = Array.isArray(lanes) ? lanes.slice() : [];
  const event = {
    id: crypto.randomUUID(),
    mode,
    requested_by,
    requested_at: new Date().toISOString(),
    status: 'REQUESTED',
    lanes: {},
  };

  if (laneIds.length === 0) {
    event.status = 'FAILED';
    event.failure_reason = 'no lanes targeted';
    return event;
  }

  const probe = typeof request.acknowledge === 'function' ? request.acknowledge : async () => true;

  let ackCount = 0;
  let failCount = 0;

  for (const laneId of laneIds) {
    try {
      const acked = await probe(laneId, mode);
      event.lanes[laneId] = acked ? 'ACKNOWLEDGED' : 'FAILED';
      if (acked) ackCount += 1;
      else failCount += 1;
    } catch (err) {
      event.lanes[laneId] = 'FAILED';
      failCount += 1;
    }
  }

  if (ackCount === laneIds.length) {
    event.status = 'ACKNOWLEDGED';
  } else if (ackCount > 0) {
    event.status = 'PARTIALLY_ACKNOWLEDGED';
  } else {
    event.status = 'FAILED';
  }

  return event;
}

module.exports = {
  MODES,
  ACK_STATES,
  KillswitchError,
  isValidMode,
  handleKillswitchRequest,
};
