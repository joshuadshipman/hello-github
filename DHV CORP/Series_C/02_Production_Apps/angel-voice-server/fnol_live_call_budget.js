/**
 * fnol_live_call_budget.js
 *
 * Active call budgeting and state tracking for FNOL Voice Bridge.
 * Summarizes call outcomes and writes directly to `call_logs.jsonl`
 * with strict cost checks.
 *
 * Dependencies: Node.js built‑in `fs` and `path`.
 *
 * Author: AgentAngel.io / DHV CORP
 * License: MIT
 */

const fs = require('fs');
const path = require('path');

/**
 * Path to the JSON Lines log file.
 * The file is opened in append mode; each line is a valid JSON object.
 */
const LOG_FILE_PATH = path.resolve(__dirname, 'call_logs.jsonl');

/**
 * Ensure the log file exists.
 */
if (!fs.existsSync(LOG_FILE_PATH)) {
  fs.writeFileSync(LOG_FILE_PATH, '', { encoding: 'utf8' });
}

/**
 * Utility: safely append a JSON object as a line to the log file.
 *
 * @param {Object} entry - The log entry to write.
 */
function appendLog(entry) {
  const line = JSON.stringify(entry) + '\n';
  // Synchronous write guarantees ordering even under high concurrency.
  fs.appendFileSync(LOG_FILE_PATH, line, { encoding: 'utf8' });
}

/**
 * CallBudgetManager
 *
 * Tracks active calls, enforces per‑call budgets, and records final
 * outcomes. All monetary values are stored as integers representing
 * cents to avoid floating‑point rounding errors.
 */
class CallBudgetManager {
  constructor() {
    /** @type {Map<string, {
     *   budgetCents: number,
     *   costCents: number,
     *   startTime: number,
     *   state: 'active'|'ended',
     *   outcome?: string
     * }>} */
    this.activeCalls = new Map();
  }

  /**
   * Starts a new call with a given budget.
   *
   * @param {string} callId - Unique identifier for the call.
   * @param {number} budgetDollars - Budget in dollars (e.g., 12.34).
   * @throws {Error} If the callId already exists.
   */
  startCall(callId, budgetDollars) {
    if (this.activeCalls.has(callId)) {
      throw new Error(`Call with ID "${callId}" is already active.`);
    }
    const budgetCents = Math.round(budgetDollars * 100);
    this.activeCalls.set(callId, {
      budgetCents,
      costCents: 0,
      startTime: Date.now(),
      state: 'active',
    });
  }

  /**
   * Adds cost to an active call.
   *
   * @param {string} callId - Identifier of the call.
   * @param {number} amountDollars - Cost to add (in dollars).
   * @throws {Error} If the call is not active or budget would be exceeded.
   */
  addCost(callId, amountDollars) {
    const call = this.activeCalls.get(callId);
    if (!call || call.state !== 'active') {
      throw new Error(`Cannot add cost: Call "${callId}" is not active.`);
    }
    const amountCents = Math.round(amountDollars * 100);
    const projectedCost = call.costCents + amountCents;
    if (projectedCost > call.budgetCents) {
      throw new Error(
        `Budget exceeded for call "${callId}". ` +
        `Budget: $${(call.budgetCents / 100).toFixed(2)}, ` +
        `Attempted cost: $${(projectedCost / 100).toFixed(2)}.`
      );
    }
    call.costCents = projectedCost;
  }

  /**
   * Ends a call, records its outcome, and writes a summary line to the log.
   *
   * @param {string} callId - Identifier of the call.
   * @param {string} outcome - Human‑readable outcome description.
   * @returns {Object} Summary of the call.
   * @throws {Error} If the call is not active.
   */
  endCall(callId, outcome) {
    const call = this.activeCalls.get(callId);
    if (!call || call.state !== 'active') {
      throw new Error(`Cannot end call: Call "${callId}" is not active.`);
    }
    const endTime = Date.now();
    const durationMs = endTime - call.startTime;
    const summary = {
      callId,
      outcome,
      budget: (call.budgetCents / 100).toFixed(2),
      cost: (call.costCents / 100).toFixed(2),
      durationMs,
      timestamp: new Date(endTime).toISOString(),
    };
    // Mark as ended before logging to avoid race conditions.
    call.state = 'ended';
    call.outcome = outcome;
    // Persist the summary.
    appendLog(summary);
    // Clean up the map to free memory.
    this.activeCalls.delete(callId);
    return summary;
  }

  /**
   * Retrieves the current state of an active call (for monitoring purposes).
   *
   * @param {string} callId - Identifier of the call.
   * @returns {Object|null} Current call data or null if not found.
   */
  getCallState(callId) {
    const call = this.activeCalls.get(callId);
    if (!call) return null;
    return {
      callId,
      budget: (call.budgetCents / 100).toFixed(2),
      cost: (call.costCents / 100).toFixed(2),
      elapsedMs: Date.now() - call.startTime,
      state: call.state,
    };
  }
}

/**
 * Export a singleton instance for application‑wide use.
 */
const callBudgetManager = new CallBudgetManager();
module.exports = callBudgetManager;

/* -------------------------------------------------------------------------
 * Self‑audited Adversarial Failure Vectors (3)
 *
 * 1️⃣ Race Condition on Concurrent Cost Updates:
 *    If `addCost` is invoked concurrently for the same `callId`, the
 *    intermediate `call.costCents` read/write sequence may interleave,
 *    potentially allowing the budget to be exceeded before the check.
 *
 * 2️⃣ Log File Write Failure:
 *    `appendLog` uses `fs.appendFileSync`. Should the underlying filesystem
 *    become unavailable (e.g., disk full, permission change) an exception
 *    will be thrown, causing the call termination to abort and the summary
 *    to be lost, breaking auditability.
 *
 * 3️⃣ Floating‑Point Precision Edge Cases:
 *    Although costs are stored as integer cents, the initial conversion
 *    (`Math.round(dollars * 100)`) can still suffer from binary floating‑point
 *    representation errors for certain inputs (e.g., 0.105). This may cause
 *    a marginal budget overrun that is not detected until the final `endCall`.
 * ------------------------------------------------------------------------- */