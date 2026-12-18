'use strict';
/**
 * voice_negative_path_guard.js - GL-FUNC-01 negative-path hardening for the AA.IO voice flow.
 * Rejects malformed/adversarial voice-turn payloads (empty transcript, oversized transcript
 * that would blow the token budget, negative/zero audio duration, negative latency) before
 * they reach the dispatch/coaching pipeline, and reports token-efficiency + audio-latency
 * metrics for every accepted turn so cost and responsiveness regressions are caught.
 *
 * Dependency-free: no network, no spend. Pure local validation + arithmetic.
 */

const MAX_TRANSCRIPT_CHARS = 8000; // ~2000 tokens @ 4 chars/token guard rail
const CHARS_PER_TOKEN = 4;
const SLOW_LATENCY_RATIO = 1.5; // latencyMs > 1.5x audioDurationMs => flagged slow

function estimateTokens(transcript) {
  return Math.ceil(transcript.length / CHARS_PER_TOKEN);
}

/**
 * Validates one voice turn { transcript, audioDurationMs, latencyMs }.
 * Returns { ok: true, metrics } or { ok: false, error }.
 */
function validateVoiceTurn(turn) {
  if (!turn || typeof turn !== 'object') {
    return { ok: false, error: 'ERR_VOICE_TURN_MISSING' };
  }
  const { transcript, audioDurationMs, latencyMs } = turn;

  if (typeof transcript !== 'string' || transcript.trim().length === 0) {
    return { ok: false, error: 'ERR_VOICE_TRANSCRIPT_EMPTY' };
  }
  if (transcript.length > MAX_TRANSCRIPT_CHARS) {
    return { ok: false, error: 'ERR_VOICE_TRANSCRIPT_TOO_LONG' };
  }
  if (typeof audioDurationMs !== 'number' || !Number.isFinite(audioDurationMs) || audioDurationMs < 0) {
    return { ok: false, error: 'ERR_VOICE_DURATION_INVALID' };
  }
  if (audioDurationMs === 0) {
    return { ok: false, error: 'ERR_VOICE_DURATION_ZERO' };
  }
  if (typeof latencyMs !== 'number' || !Number.isFinite(latencyMs) || latencyMs < 0) {
    return { ok: false, error: 'ERR_VOICE_LATENCY_NEGATIVE' };
  }

  const tokenEstimate = estimateTokens(transcript);
  const tokensPerSecond = tokenEstimate / (audioDurationMs / 1000);
  const latencyRatio = latencyMs / audioDurationMs;
  const slow = latencyRatio > SLOW_LATENCY_RATIO;

  return {
    ok: true,
    metrics: {
      tokenEstimate,
      tokensPerSecond: Number(tokensPerSecond.toFixed(3)),
      latencyRatio: Number(latencyRatio.toFixed(3)),
      slow
    }
  };
}

// ---------------------------------------------------------------------------
// Pass 3: Cross-System Workflows & Handoff Seams
// Cross-service state transitions, webhook payload contracts, post-call
// 12-defect Groq/AxiRate flywheel triggers, verify_prospect_gate handoffs,
// and Second Brain sync. All pure/local: no network, no spend.
// ---------------------------------------------------------------------------

// Each negative-path error maps to exactly one of the 12 post-call defect
// codes the Groq/AxiRate flywheel polls for. Keeping this map here (instead
// of letting callers invent ad-hoc strings) is the seam contract: whatever
// error this guard returns, the flywheel trigger below can resolve it.
const FLYWHEEL_DEFECT_CODES = Object.freeze({
  ERR_VOICE_TURN_MISSING: 'DEFECT-VOICE-01-MISSING-TURN',
  ERR_VOICE_TRANSCRIPT_EMPTY: 'DEFECT-VOICE-02-EMPTY-TRANSCRIPT',
  ERR_VOICE_TRANSCRIPT_TOO_LONG: 'DEFECT-VOICE-03-TRANSCRIPT-OVERFLOW',
  ERR_VOICE_DURATION_INVALID: 'DEFECT-VOICE-04-DURATION-INVALID',
  ERR_VOICE_DURATION_ZERO: 'DEFECT-VOICE-05-DURATION-ZERO',
  ERR_VOICE_LATENCY_NEGATIVE: 'DEFECT-VOICE-06-LATENCY-INVALID'
});

/**
 * Post-call 12-defect Groq/AxiRate flywheel trigger seam.
 * Resolves a validateVoiceTurn() result to a deterministic flywheel signal
 * so the flywheel can act mechanically (never by scraping console text).
 * Returns { trigger: boolean, defectCode: string|null }.
 */
function resolveFlywheelTrigger(validationResult) {
  if (!validationResult || typeof validationResult !== 'object') {
    return { trigger: true, defectCode: FLYWHEEL_DEFECT_CODES.ERR_VOICE_TURN_MISSING };
  }
  if (validationResult.ok) {
    return { trigger: false, defectCode: null };
  }
  const defectCode = FLYWHEEL_DEFECT_CODES[validationResult.error] || null;
  return { trigger: defectCode !== null, defectCode };
}

/**
 * Webhook payload contract seam: downstream services (Groq/AxiRate webhooks)
 * must receive a stable, versioned shape regardless of accept/reject path.
 */
function buildWebhookPayload(turnId, validationResult) {
  if (typeof turnId !== 'string' || turnId.trim().length === 0) {
    throw new TypeError('buildWebhookPayload requires a non-empty string turnId');
  }
  const base = {
    contractVersion: 1,
    turnId,
    ok: Boolean(validationResult && validationResult.ok),
    error: (validationResult && !validationResult.ok) ? validationResult.error : null,
    metrics: (validationResult && validationResult.ok) ? validationResult.metrics : null
  };
  return base;
}

/**
 * verify_prospect_gate handoff seam: only a clean, non-slow turn is allowed
 * to proceed to the prospect-verification gate. Rejected or slow turns must
 * be held back so the gate never sees a malformed/degraded handoff.
 */
function evaluateProspectGateHandoff(validationResult) {
  if (!validationResult || typeof validationResult !== 'object' || !validationResult.ok) {
    return { proceedToGate: false, reason: (validationResult && validationResult.error) || 'ERR_VOICE_TURN_MISSING' };
  }
  if (validationResult.metrics && validationResult.metrics.slow) {
    return { proceedToGate: false, reason: 'ERR_VOICE_LATENCY_SLOW' };
  }
  return { proceedToGate: true, reason: null };
}

/**
 * Second Brain sync seam: builds the durable record handed to the Second
 * Brain store. Pure/no I/O here so the contract stays deterministically
 * testable; the caller owns the actual persistence/network step.
 */
function buildSecondBrainRecord(turnId, turn, validationResult) {
  if (typeof turnId !== 'string' || turnId.trim().length === 0) {
    throw new TypeError('buildSecondBrainRecord requires a non-empty string turnId');
  }
  const flywheel = resolveFlywheelTrigger(validationResult);
  return {
    turnId,
    transcriptChars: turn && typeof turn.transcript === 'string' ? turn.transcript.length : 0,
    ok: Boolean(validationResult && validationResult.ok),
    defectCode: flywheel.defectCode,
    metrics: (validationResult && validationResult.ok) ? validationResult.metrics : null
  };
}

module.exports = {
  validateVoiceTurn,
  estimateTokens,
  MAX_TRANSCRIPT_CHARS,
  CHARS_PER_TOKEN,
  SLOW_LATENCY_RATIO,
  FLYWHEEL_DEFECT_CODES,
  resolveFlywheelTrigger,
  buildWebhookPayload,
  evaluateProspectGateHandoff,
  buildSecondBrainRecord
};
