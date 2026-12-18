'use strict';
// OPP-SC-018: Voice AI Router (MVP) — local, $0, no outbound calls.
// Routes a voice-AI task (STT/TTS/LLM-voice-agent) to the best-fit provider
// adapter based on declared capability + cost-tier + latency-tier, like
// "OpenRouter for Voice AI". Adapters here are local stubs (no network I/O);
// swapping in real SDKs later only touches the adapter layer, not the router.

const PROVIDERS = Object.freeze([
  Object.freeze({ id: 'local-whisper', kind: 'stt', costTier: 'free', latencyTier: 'medium', capabilities: Object.freeze(['transcribe']) }),
  Object.freeze({ id: 'local-piper', kind: 'tts', costTier: 'free', latencyTier: 'fast', capabilities: Object.freeze(['synthesize']) }),
  Object.freeze({ id: 'local-llm-agent', kind: 'voice-agent', costTier: 'free', latencyTier: 'medium', capabilities: Object.freeze(['converse', 'transcribe', 'synthesize']) }),
  Object.freeze({ id: 'cloud-premium-stt', kind: 'stt', costTier: 'paid', latencyTier: 'fast', capabilities: Object.freeze(['transcribe']) }),
  Object.freeze({ id: 'cloud-premium-voice-agent', kind: 'voice-agent', costTier: 'paid', latencyTier: 'fast', capabilities: Object.freeze(['converse', 'transcribe', 'synthesize']) }),
]);

const KNOWN_COST_TIERS = Object.freeze(['free', 'paid']);
const KNOWN_LATENCY_TIERS = Object.freeze(['fast', 'medium', 'slow']);

/**
 * @param {{task:string, maxCostTier?:string, preferLatency?:string}} request
 * @returns {{provider:string, kind:string, costTier:string, latencyTier:string}}
 */
function route(request) {
  if (!request || typeof request.task !== 'string' || !request.task.trim()) {
    throw new Error('route() requires { task: string }');
  }

  // Hardening: reject unrecognized costTier/latencyTier instead of silently
  // falling back, so a typo'd request can never be mis-routed to a paid
  // provider or an unintended latency tier (JD gate: SPEND).
  if (request.maxCostTier !== undefined && !KNOWN_COST_TIERS.includes(request.maxCostTier)) {
    throw new Error(`route() received unknown maxCostTier="${request.maxCostTier}"`);
  }
  if (request.preferLatency !== undefined && !KNOWN_LATENCY_TIERS.includes(request.preferLatency)) {
    throw new Error(`route() received unknown preferLatency="${request.preferLatency}"`);
  }

  const maxCostTier = request.maxCostTier || 'free'; // $0-only default per JD gate: SPEND
  const allowedCost = maxCostTier === 'paid' ? ['free', 'paid'] : ['free'];

  const candidates = PROVIDERS.filter(
    (p) => p.capabilities.includes(request.task) && allowedCost.includes(p.costTier)
  );

  if (candidates.length === 0) {
    throw new Error(`no provider available for task="${request.task}" within costTier<=${maxCostTier}`);
  }

  const preferLatency = request.preferLatency || 'fast';
  candidates.sort((a, b) => {
    const aMatch = a.latencyTier === preferLatency ? 0 : 1;
    const bMatch = b.latencyTier === preferLatency ? 0 : 1;
    if (aMatch !== bMatch) return aMatch - bMatch;
    // Hardening: this comparator must be symmetric (compare(a,b) === -compare(b,a))
    // or Array#sort's TimSort can produce non-deterministic ordering. The prior
    // `a.costTier === 'free' ? -1 : 1` ignored b entirely and broke that invariant.
    const aFree = a.costTier === 'free' ? 0 : 1;
    const bFree = b.costTier === 'free' ? 0 : 1;
    return aFree - bFree;
  });

  const chosen = candidates[0];
  return Object.freeze({
    provider: chosen.id,
    kind: chosen.kind,
    costTier: chosen.costTier,
    latencyTier: chosen.latencyTier,
  });
}

function listProviders() {
  return PROVIDERS.map((p) => ({ ...p, capabilities: [...p.capabilities] }));
}

module.exports = { route, listProviders, PROVIDERS };
