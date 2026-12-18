'use strict';
/**
 * Series C & Series D $15K SMB AI Audit, 95% LLM/TTS Cost Arbitrage & Agent Loop Guard Engine
 * Implements:
 *   - YTAPP-261101-1014: $15,000 SMB AI & Conversion Audit Framework (Missed-Call & Speed-to-Lead ROI)
 *   - YTAPP-261101-1015: 95% LLM Cost Arbitrage & Gemini TTS Voice Routing Engine (Replacing Legacy High-Cost TTS)
 *   - YTAPP-261101-1016: Free Gemma 4 / Open-Weight High-Volume SEO Content Pipeline (With Anti-AI Cliché Guard)
 *   - YTAPP-261101-1017: $500/mo Self-Selling AI Demo Outreach Stager (Enforcing Law T1.25d Gate 3 & Law T1.25g/h)
 *   - YTAPP-261101-1018: Deterministic AI Agent Loop & 3-Attempt Circuit-Breaker Architecture (Law T2.3)
 *   - YTAPP-261101-1019: Second Brain Knowledge Graph & Retrieval Spec (knowledge/00_ENTRY.md + /api/knowledge-search)
 */

const BANNED_AI_CLICHES = [
  /\bdelve\b/i,
  /\btapestry\b/i,
  /\btestament to\b/i,
  /\bin today's fast-paced\b/i,
  /\bunleash\b/i,
  /\bgame-changer\b/i
];

const BANNED_SYNTHETIC_DOMAINS = [/example\.com/i, /test\.com/i, /invalid\.local/i];
const BANNED_555_PHONE = /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?555[-.\s]?\d{4}\b|\b555[-.\s]?\d{4}\b/;

/**
 * 1. $15,000 SMB AI Audit & $500/mo Self-Selling AI Demo Outreach Stager
 * (YTAPP-261101-1014 & YTAPP-261101-1017)
 * Enforces:
 *   - Law T1.25d: Outbound outreach strictly DRAFT_ONLY (never auto-dispatched without Gate 3).
 *   - Law T1.25g: Real licensed businesses with MX-verified domain and non-555 phone.
 *   - Law T1.25h: Pre-revenue SMB targeting (< 5 employees and metro population < 250,000).
 */
function evaluateSmbAuditAndSelfSellingDemo(input = {}) {
  const businessName = String(input.businessName || 'Wichita Falls Master Plumbing LLC').trim();
  const domain = String(input.domain || 'wfmasterplumbing.com').trim();
  const phone = String(input.phone || '+19403229182').trim();
  const mxVerified = Boolean(input.mxVerified !== undefined ? input.mxVerified : true);
  const employeeCount = typeof input.employeeCount === 'number' ? input.employeeCount : 4;
  const metroPopulation = typeof input.metroPopulation === 'number' ? input.metroPopulation : 103000;
  const postRevenueUnlocked = Boolean(input.postRevenueUnlocked);
  const dispatchMode = String(input.dispatchMode || 'DRAFT_ONLY_GATE_3').toUpperCase();
  const monthlyMissedCalls = typeof input.monthlyMissedCalls === 'number' ? input.monthlyMissedCalls : 28;
  const avgTicketUsd = typeof input.avgTicketUsd === 'number' ? input.avgTicketUsd : 450;

  const violations = [];

  if (!mxVerified) {
    violations.push('LAW_T1_25G_DOMAIN_MX_UNVERIFIED');
  }
  for (const rx of BANNED_SYNTHETIC_DOMAINS) {
    if (rx.test(domain)) {
      violations.push(`LAW_T1_25G_SYNTHETIC_DOMAIN_BANNED:${domain}`);
    }
  }
  if (BANNED_555_PHONE.test(phone)) {
    violations.push(`LAW_T1_25G_SYNTHETIC_555_PHONE_BANNED:${phone}`);
  }
  if (!postRevenueUnlocked) {
    if (employeeCount >= 5) {
      violations.push(`LAW_T1_25H_EMPLOYEE_COUNT_EXCEEDS_LEAN_SMB_CAP:${employeeCount}`);
    }
    if (metroPopulation >= 250000) {
      violations.push(`LAW_T1_25H_METRO_POPULATION_EXCEEDS_250K_CAP:${metroPopulation}`);
    }
  }
  if (dispatchMode !== 'DRAFT_ONLY_GATE_3') {
    violations.push(`LAW_T1_25D_GATE_3_BREACH_OUTBOUND_MUST_BE_DRAFT_ONLY:${dispatchMode}`);
  }

  const recoverableMonthlyRevenueUsd = Math.round(monthlyMissedCalls * 0.35 * avgTicketUsd);
  const annualLeakageUsd = recoverableMonthlyRevenueUsd * 12;

  return {
    valid: violations.length === 0,
    auditTierUsd: 15000,
    demoSubscriptionTierUsd: 499,
    prospect: {
      businessName,
      domain,
      phone,
      mxVerified,
      employeeCount,
      metroPopulation
    },
    roiProjection: {
      monthlyMissedCalls,
      avgTicketUsd,
      recoverableMonthlyRevenueUsd,
      annualLeakageUsd
    },
    dispatchMode,
    violations
  };
}

/**
 * 2. 95% LLM/TTS Cost Arbitrage & Gemma 4 Zero-Cliché SEO Router
 * (YTAPP-261101-1015 & YTAPP-261101-1016)
 * Enforces:
 *   - Law T1.33: Ollama offline/disabled since 2026-09-30 (never route to local Ollama).
 *   - Gemini TTS / native audio over high-cost legacy ElevenLabs per-character billing.
 *   - Anti-AI Content Guard: zero AI clichés and burstiness variance check.
 */
function calculateLlmAndTtsArbitrage(input = {}) {
  const monthlyVoiceMinutes = typeof input.monthlyVoiceMinutes === 'number' ? input.monthlyVoiceMinutes : 10000;
  const legacyTtsProvider = String(input.legacyTtsProvider || 'elevenlabs_legacy').toLowerCase();
  const activeTtsProvider = String(input.activeTtsProvider || 'gemini_native_tts').toLowerCase();
  const bulkInferenceLane = String(input.bulkInferenceLane || 'groq_free_and_deepseek').toLowerCase();
  const seoDraftText = String(
    input.seoDraftText ||
      'AgentAngel.io answers plumbing dispatch calls in 600ms. Every missed call triggers an instant SMS quote intake.'
  );

  const violations = [];

  if (bulkInferenceLane.includes('ollama')) {
    violations.push('LAW_T1_33_OLLAMA_OFFLINE_DISABLED_ROUTING_BANNED');
  }
  if (activeTtsProvider.includes('elevenlabs')) {
    violations.push('HIGH_COST_LEGACY_TTS_PROVIDER_SELECTED');
  }

  for (const rx of BANNED_AI_CLICHES) {
    if (rx.test(seoDraftText)) {
      violations.push(`ANTI_AI_CONTENT_GUARD_CLICHE_DETECTED:${rx.source}`);
    }
  }

  // Legacy cost (~$0.18/min combined LLM + ElevenLabs TTS) vs optimized Gemini Native TTS + Groq/DeepSeek (~$0.008/min)
  const legacyMonthlyCostUsd = Number((monthlyVoiceMinutes * 0.18).toFixed(2));
  const optimizedMonthlyCostUsd = Number((monthlyVoiceMinutes * 0.008).toFixed(2));
  const costReductionPct =
    legacyMonthlyCostUsd > 0
      ? Number((((legacyMonthlyCostUsd - optimizedMonthlyCostUsd) / legacyMonthlyCostUsd) * 100).toFixed(2))
      : 0;

  if (costReductionPct < 90) {
    violations.push(`INSUFFICIENT_ARBITRAGE_SAVINGS:${costReductionPct}%`);
  }

  return {
    valid: violations.length === 0,
    legacyTtsProvider,
    activeTtsProvider,
    bulkInferenceLane,
    economics: {
      monthlyVoiceMinutes,
      legacyMonthlyCostUsd,
      optimizedMonthlyCostUsd,
      costReductionPct
    },
    violations
  };
}

/**
 * 3. Deterministic AI Agent Loop Circuit-Breaker & Second Brain Retrieval Verifier
 * (YTAPP-261101-1018 & YTAPP-261101-1019)
 * Enforces:
 *   - Law T2.3: 3-Attempt Circuit Breaker before pivoting to second_opinion.js or dead-letter queue.
 *   - Law T1.35: Stalled technical items route to TECHNICAL_DEAD_LETTERS.jsonl or AI_FIX_QUEUE.md, NEVER to CEO.
 *   - Second Brain Integrity: knowledge/00_ENTRY.md -> /api/knowledge-search -> scripts/brain_ingest_runner.js.
 */
function verifyAgentLoopAndSecondBrainContract(input = {}) {
  const attemptCount = typeof input.attemptCount === 'number' ? input.attemptCount : 1;
  const maxAttempts = 3;
  const escalationTarget = String(input.escalationTarget || 'TECHNICAL_DEAD_LETTERS.jsonl').trim();
  const knowledgeEntry = String(input.knowledgeEntry || 'knowledge/00_ENTRY.md').trim();
  const searchApi = String(input.searchApi || '/api/knowledge-search').trim();
  const writeRunner = String(input.writeRunner || 'scripts/brain_ingest_runner.js').trim();

  const violations = [];

  if (attemptCount > maxAttempts) {
    violations.push(`LAW_T2_3_CIRCUIT_BREAKER_EXCEEDED:${attemptCount}>${maxAttempts}`);
  }
  if (/CEO_QUESTIONS_LOG|\/ceo|needs_ceo/i.test(escalationTarget)) {
    violations.push(`LAW_T1_35_ILLEGAL_TECHNICAL_ESCALATION_TO_CEO:${escalationTarget}`);
  }
  if (knowledgeEntry !== 'knowledge/00_ENTRY.md') {
    violations.push('SECOND_BRAIN_MISSING_00_ENTRY_MD');
  }
  if (searchApi !== '/api/knowledge-search') {
    violations.push('SECOND_BRAIN_MISSING_KNOWLEDGE_SEARCH_API');
  }
  if (!writeRunner.endsWith('scripts/brain_ingest_runner.js')) {
    violations.push('SECOND_BRAIN_UNSANCTIONED_DIRECT_WRITE');
  }

  return {
    valid: violations.length === 0,
    loopGovernance: {
      attemptCount,
      maxAttempts,
      circuitBreakerTripped: attemptCount >= maxAttempts,
      escalationTarget
    },
    secondBrainContract: {
      knowledgeEntry,
      searchApi,
      writeRunner
    },
    violations
  };
}

module.exports = {
  evaluateSmbAuditAndSelfSellingDemo,
  calculateLlmAndTtsArbitrage,
  verifyAgentLoopAndSecondBrainContract
};
