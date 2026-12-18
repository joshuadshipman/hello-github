'use strict';

/**
 * Campaign Scheduler with Retry, Pause and Concurrency Capping (OMNI-CMP-003)
 * ===========================================================================
 * Tick-driven campaign scheduler that dispatches recipients through gated
 * call and SMS senders inside calling windows with retry, pause, and a
 * per-campaign concurrency cap, making at most one provider call per
 * (campaign, recipient, attempt).
 *
 * States: DRAFT | RUNNING | PAUSED | COMPLETED
 */

const crypto = require('crypto');

let OmniError;
let ERROR_CODES;
try {
  ({ OmniError, ERROR_CODES } = require('../contracts/errors'));
} catch (_) {
  try {
    ({ OmniError, ERROR_CODES } = require('../../src/contracts/errors'));
  } catch (_) {
    try {
      ({ OmniError, ERROR_CODES } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/contracts/errors'));
    } catch (_) {
      ERROR_CODES = Object.freeze({
        CONSENT_REQUIRED: 'CONSENT_REQUIRED',
        VALIDATION_FAILED: 'VALIDATION_FAILED'
      });
      OmniError = class OmniError extends Error {
        constructor(code, message, details = {}) {
          super(message || code);
          this.code = code;
          this.details = details;
        }
      };
    }
  }
}

let systemClock;
let fixedClock;
try {
  ({ systemClock, fixedClock } = require('../contracts/clock'));
} catch (_) {
  try {
    ({ systemClock, fixedClock } = require('../../src/contracts/clock'));
  } catch (_) {
    try {
      ({ systemClock, fixedClock } = require('../../../DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/contracts/clock'));
    } catch (_) {
      systemClock = {
        now: () => new Date(),
        iso: () => new Date().toISOString()
      };
      fixedClock = (iso) => {
        let ms = new Date(iso).getTime();
        return {
          now: () => new Date(ms),
          iso: () => new Date(ms).toISOString(),
          advance: (amt) => { ms += amt; return new Date(ms).toISOString(); }
        };
      };
    }
  }
}

const CAMPAIGN_STATES = Object.freeze({
  DRAFT: 'DRAFT',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  COMPLETED: 'COMPLETED'
});

const RECIPIENT_STATES = Object.freeze({
  PENDING: 'PENDING',
  DISPATCHING: 'DISPATCHING',
  COMPLETED: 'COMPLETED',
  SKIPPED: 'SKIPPED',
  FAILED: 'FAILED'
});

/**
 * Checks whether a given Date falls within the campaign's allowed calling window.
 *
 * @param {Date} date
 * @param {Object|Function|null} windowConfig
 * @returns {boolean}
 */
function isInsideCallingWindow(date, windowConfig) {
  if (!windowConfig) return true;
  if (typeof windowConfig === 'function') {
    return Boolean(windowConfig(date));
  }

  const d = date instanceof Date ? date : new Date(date);

  // Format 1: { start_hour: 8, end_hour: 20, timezone?: 'America/Chicago' }
  if (typeof windowConfig.start_hour === 'number' && typeof windowConfig.end_hour === 'number') {
    let hour;
    if (windowConfig.timezone) {
      try {
        const str = d.toLocaleString('en-US', {
          timeZone: windowConfig.timezone,
          hour12: false,
          hour: 'numeric'
        });
        hour = parseInt(str, 10);
      } catch (_) {
        hour = d.getUTCHours();
      }
    } else {
      hour = d.getUTCHours();
    }
    return hour >= windowConfig.start_hour && hour < windowConfig.end_hour;
  }

  // Format 2: { start: '08:00', end: '20:00' }
  if (typeof windowConfig.start === 'string' && typeof windowConfig.end === 'string') {
    const [startH, startM] = windowConfig.start.split(':').map(Number);
    const [endH, endM] = windowConfig.end.split(':').map(Number);
    let currentMins;
    if (windowConfig.timezone) {
      try {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: windowConfig.timezone,
          hour: 'numeric',
          minute: 'numeric',
          hour12: false
        }).formatToParts(d);
        const h = parseInt(parts.find((p) => p.type === 'hour').value, 10);
        const m = parseInt(parts.find((p) => p.type === 'minute').value, 10);
        currentMins = h * 60 + m;
      } catch (_) {
        currentMins = d.getUTCHours() * 60 + d.getUTCMinutes();
      }
    } else {
      currentMins = d.getUTCHours() * 60 + d.getUTCMinutes();
    }
    const startMins = startH * 60 + (startM || 0);
    const endMins = endH * 60 + (endM || 0);
    return currentMins >= startMins && currentMins < endMins;
  }

  return true;
}

class CampaignScheduler {
  constructor(options = {}) {
    this.campaign = options.campaign || {};
    this.campaignId = this.campaign.id || this.campaign.campaign_id || 'campaign_default';
    this.tenantId = this.campaign.tenant_id || this.campaign.tenantId || 'tenant_default';
    this.channel = (this.campaign.channel || options.channel || 'VOICE').toUpperCase();

    // Lifecycle state (DRAFT | RUNNING | PAUSED | COMPLETED)
    this.state = this.campaign.status || options.status || CAMPAIGN_STATES.RUNNING;

    // Per-campaign concurrency cap
    this.concurrencyCap = options.concurrency_cap ?? options.concurrencyCap ??
      this.campaign.concurrency_cap ?? this.campaign.concurrencyCap ?? 5;

    // Calling window configuration
    this.callingWindow = options.calling_window || options.callingWindow ||
      this.campaign.calling_window || this.campaign.callingWindow || null;

    // Retry configuration
    const retryConf = options.retry || this.campaign.retry || {};
    this.retry = {
      max_attempts: retryConf.max_attempts ?? retryConf.maxAttempts ?? 3,
      spacing_minutes: retryConf.spacing_minutes ?? retryConf.spacingMinutes ?? 60
    };

    // Dispatch provider senders
    this.placeCall = options.placeCall || options.callSender || null;
    this.smsSender = options.smsSender || options.SmsSender || null;

    // Clock
    this.clock = options.clock || systemClock;

    // Concurrency and idempotency tracking
    this.inFlight = new Set();
    this.dispatchedKeys = new Set();

    // Recipient records
    this.recipients = [];
    if (Array.isArray(options.recipients)) {
      for (const r of options.recipients) {
        this.addRecipient(r);
      }
    }

    this.auditLogger = options.auditLogger || options.auditLog || null;
  }

  get status() {
    return this.state;
  }

  start() {
    if (this.state === CAMPAIGN_STATES.DRAFT || this.state === CAMPAIGN_STATES.PAUSED) {
      this.state = CAMPAIGN_STATES.RUNNING;
    }
    return this.state;
  }

  pause() {
    if (this.state === CAMPAIGN_STATES.RUNNING) {
      this.state = CAMPAIGN_STATES.PAUSED;
    }
    return this.state;
  }

  resume() {
    if (this.state === CAMPAIGN_STATES.PAUSED) {
      this.state = CAMPAIGN_STATES.RUNNING;
    }
    return this.state;
  }

  addRecipient(recipientData) {
    if (!recipientData || typeof recipientData !== 'object') return null;

    const id = String(recipientData.id || recipientData.recipient_id || `rec_${crypto.randomUUID()}`);
    const phone = recipientData.phone || recipientData.did_e164 || recipientData.to || '';

    const rec = {
      id,
      recipient_id: id,
      phone,
      to: phone,
      name: recipientData.name || '',
      vars: recipientData.vars || {},
      status: recipientData.status || RECIPIENT_STATES.PENDING,
      attempts_count: recipientData.attempts_count || recipientData.attempts || 0,
      attempts: Array.isArray(recipientData.attempt_history) ? recipientData.attempt_history.slice() : [],
      next_attempt_at: recipientData.next_attempt_at || null,
      last_attempt_at: recipientData.last_attempt_at || null,
      skip_reason: recipientData.skip_reason || null
    };

    this.recipients.push(rec);
    return rec;
  }

  getRecipients() {
    return this.recipients;
  }

  /**
   * Main scheduling execution tick.
   *
   * @param {Date|string} [nowInput] - Optional clock time override
   * @returns {Promise<{dispatched: number, in_flight: number, state: string, reason?: string}>}
   */
  async tick(nowInput) {
    const now = nowInput
      ? (nowInput instanceof Date ? nowInput : new Date(nowInput))
      : (this.clock && typeof this.clock.now === 'function' ? this.clock.now() : new Date());

    // 1. If not in RUNNING state (DRAFT, PAUSED, COMPLETED), dispatch 0 provider calls
    if (this.state !== CAMPAIGN_STATES.RUNNING) {
      return {
        dispatched: 0,
        in_flight: this.inFlight.size,
        state: this.state,
        reason: 'not_running'
      };
    }

    // 2. Check calling window
    if (!isInsideCallingWindow(now, this.callingWindow)) {
      return {
        dispatched: 0,
        in_flight: this.inFlight.size,
        state: this.state,
        reason: 'outside_window'
      };
    }

    // 3. Check concurrency cap
    const availableSlots = this.concurrencyCap - this.inFlight.size;
    if (availableSlots <= 0) {
      return {
        dispatched: 0,
        in_flight: this.inFlight.size,
        state: this.state,
        reason: 'concurrency_capped'
      };
    }

    // 4. Find eligible recipients and reserve concurrency slots synchronously
    const eligible = [];
    for (const r of this.recipients) {
      if (r.status !== RECIPIENT_STATES.PENDING) continue;
      if (this.inFlight.has(r.id)) continue;

      if (r.next_attempt_at) {
        const nextTime = new Date(r.next_attempt_at).getTime();
        if (now.getTime() < nextTime) continue;
      }

      // Synchronously mark as in-flight so concurrent ticks at the same instant cannot double-dispatch
      this.inFlight.add(r.id);
      eligible.push(r);

      if (eligible.length >= availableSlots) break;
    }

    if (eligible.length === 0) {
      this._checkCompletion();
      return {
        dispatched: 0,
        in_flight: this.inFlight.size,
        state: this.state,
        reason: 'no_eligible'
      };
    }

    // 5. Dispatch selected recipients
    const dispatchPromises = eligible.map((r) => this._dispatchRecipient(r, now));
    const results = await Promise.all(dispatchPromises);
    const dispatchedCount = results.filter(Boolean).length;

    this._checkCompletion();

    return {
      dispatched: dispatchedCount,
      in_flight: this.inFlight.size,
      state: this.state
    };
  }

  async _dispatchRecipient(recipient, now) {
    const attemptNumber = recipient.attempts_count + 1;
    const idempotencyKey = `${this.campaignId}:${recipient.id}:${attemptNumber}`;

    // Idempotency: at most one provider call per (campaign, recipient, attempt)
    if (this.dispatchedKeys.has(idempotencyKey)) {
      this.inFlight.delete(recipient.id);
      return false;
    }
    this.dispatchedKeys.add(idempotencyKey);

    recipient.last_attempt_at = now.toISOString();

    let senderFn = null;
    if (this.channel === 'SMS' && this.smsSender) {
      senderFn = typeof this.smsSender.send === 'function'
        ? (p) => this.smsSender.send(p)
        : (typeof this.smsSender === 'function' ? this.smsSender : null);
    } else if (this.placeCall) {
      if (typeof this.placeCall === 'function') {
        senderFn = this.placeCall;
      } else if (typeof this.placeCall.placeCall === 'function') {
        senderFn = (p) => this.placeCall.placeCall(p);
      } else if (typeof this.placeCall.callRecipient === 'function') {
        senderFn = (p) => this.placeCall.callRecipient(p);
      }
    } else if (this.smsSender) {
      senderFn = typeof this.smsSender.send === 'function'
        ? (p) => this.smsSender.send(p)
        : (typeof this.smsSender === 'function' ? this.smsSender : null);
    }

    if (!senderFn) {
      this.inFlight.delete(recipient.id);
      throw new Error(`No provider sender configured for channel: ${this.channel}`);
    }

    const payload = {
      campaign_id: this.campaignId,
      campaignId: this.campaignId,
      tenant_id: this.tenantId,
      tenantId: this.tenantId,
      recipient_id: recipient.id,
      recipientId: recipient.id,
      phone: recipient.phone,
      to: recipient.phone,
      name: recipient.name,
      vars: recipient.vars,
      attempt: attemptNumber,
      channel: this.channel,
      timestamp: now.toISOString()
    };

    try {
      const result = await senderFn(payload);
      recipient.attempts_count = attemptNumber;
      recipient.attempts.push({
        attempt: attemptNumber,
        at: now.toISOString(),
        status: 'SUCCESS',
        result
      });
      recipient.status = RECIPIENT_STATES.COMPLETED;
      return true;
    } catch (err) {
      recipient.attempts_count = attemptNumber;

      // Consent required check: leaves recipient SKIPPED with zero later attempts
      const isConsentRequired =
        (err && (err.code === 'CONSENT_REQUIRED' || (err.details && err.details.code === 'CONSENT_REQUIRED'))) ||
        (err && typeof err.message === 'string' && /consent[ _-]?required/i.test(err.message));

      if (isConsentRequired) {
        recipient.status = RECIPIENT_STATES.SKIPPED;
        recipient.skip_reason = 'CONSENT_REQUIRED';
        recipient.next_attempt_at = null;
        recipient.attempts.push({
          attempt: attemptNumber,
          at: now.toISOString(),
          status: 'SKIPPED',
          error: err.message
        });
        return true;
      }

      // Retryable failure
      recipient.attempts.push({
        attempt: attemptNumber,
        at: now.toISOString(),
        status: 'FAILED',
        error: err.message
      });

      if (recipient.attempts_count >= this.retry.max_attempts) {
        recipient.status = RECIPIENT_STATES.FAILED;
        recipient.next_attempt_at = null;
      } else {
        // Space next attempt by spacing_minutes
        const spacingMs = (this.retry.spacing_minutes || 60) * 60 * 1000;
        recipient.next_attempt_at = new Date(now.getTime() + spacingMs).toISOString();
        recipient.status = RECIPIENT_STATES.PENDING;
      }
      return true;
    } finally {
      this.inFlight.delete(recipient.id);
    }
  }

  _checkCompletion() {
    if (!this.recipients || this.recipients.length === 0) return;
    const allTerminal = this.recipients.every((r) =>
      r.status === RECIPIENT_STATES.COMPLETED ||
      r.status === RECIPIENT_STATES.FAILED ||
      r.status === RECIPIENT_STATES.SKIPPED
    );

    if (allTerminal && this.inFlight.size === 0 && this.state === CAMPAIGN_STATES.RUNNING) {
      this.state = CAMPAIGN_STATES.COMPLETED;
    }
  }
}

function createCampaignScheduler(options) {
  return new CampaignScheduler(options);
}

module.exports = {
  CampaignScheduler,
  createCampaignScheduler,
  CAMPAIGN_STATES,
  RECIPIENT_STATES,
  isInsideCallingWindow
};
