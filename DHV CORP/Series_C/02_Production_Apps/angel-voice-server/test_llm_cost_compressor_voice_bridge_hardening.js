/**
 * Regression test: INGEST-VOICE-DEMO-DOD-06
 * Verifies voice synthesis hardening (crash guards, latency bound) and
 * LLM token-efficiency compression on the Series C voice/cost-compressor bridge.
 * Run: node test_llm_cost_compressor_voice_bridge_hardening.js
 */

const assert = require('assert');
const { HeadroomContextCompressor, VoxCPMVoiceBridge, routeSignal } = require('./llm_cost_compressor_voice_bridge.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('=== INGEST-VOICE-DEMO-DOD-06 regression suite ===');

// --- Token efficiency (HeadroomContextCompressor) ---
const compressor = new HeadroomContextCompressor();
const noisyLog = [
  '2026-10-27T00:00:00Z [INFO] Call started for POL-55021',
  ...Array(30).fill('2026-10-27T00:00:01Z [DEBUG] Audio buffer streaming chunk received size=4096 bytes duration=20ms'),
  '2026-10-27T00:00:05Z [SUCCESS] Intake finalized with EXIT=0'
].join('\n');

const { metrics } = compressor.compressContext(noisyLog);

check('token efficiency: reduces tokens by at least 50%', () => {
  assert.ok(metrics.charReductionPercent >= 50, `expected >=50% reduction, got ${metrics.charReductionPercent}%`);
  assert.ok(metrics.tokensSaved > 0, 'expected tokensSaved > 0');
});

check('token efficiency: preserves critical entity (POL-55021) through compression', () => {
  assert.strictEqual(metrics.entityRetentionRate, 100.0);
  assert.deepStrictEqual(metrics.missingCriticalTokens, []);
});

// --- Voice synthesis hardening ---
const bridge = new VoxCPMVoiceBridge();

check('hardening: non-string text no longer crashes Buffer.alloc (previously RangeError)', () => {
  const result = bridge.synthesizeSpeech({ text: 12345, voiceId: 'clara-claims-adjuster' });
  assert.strictEqual(result.status, 'success');
  assert.strictEqual(result.characterCount, '12345'.length);
});

check('hardening: null text degrades to empty string rather than throwing', () => {
  const result = bridge.synthesizeSpeech({ text: null });
  assert.strictEqual(result.status, 'success');
  assert.strictEqual(result.characterCount, 0);
});

check('hardening: oversized text is rejected instead of allocating unbounded buffer', () => {
  const hugeText = 'a'.repeat(5000);
  const result = bridge.synthesizeSpeech({ text: hugeText });
  assert.strictEqual(result.status, 'error');
  assert.ok(/exceeds max synthesizable length/.test(result.error));
});

check('hardening: out-of-range sampleRate falls back to a safe default instead of corrupting WAV header', () => {
  const result = bridge.synthesizeSpeech({ text: 'hello', sampleRate: -1 });
  assert.strictEqual(result.status, 'success');
  assert.strictEqual(result.sampleRate, 24000);
});

// --- Audio latency ---
check('audio latency: max-length synthesis completes well under 500ms (local, zero-spend)', () => {
  const text = 'a'.repeat(400); // VOICE_MAX_TEXT_CHARS ceiling
  const start = Date.now();
  const result = bridge.synthesizeSpeech({ text, voiceId: 'marcus-hvac-dispatcher' });
  const elapsedMs = Date.now() - start;
  assert.strictEqual(result.status, 'success');
  assert.ok(elapsedMs < 500, `synthesis took ${elapsedMs}ms, expected <500ms`);
});

// --- Streaming hardening (INGEST-VOICE-RESCUE-REVIEW-01) ---
check('hardening: mismatched stream/synth length caps reject instead of crashing on audioBuffer', () => {
  const text = 'a'.repeat(2500); // over the synth default (2000) but under a raised stream cap
  const result = bridge.synthesizeSpeechStream({ text, maxStreamableChars: 3000 });
  assert.strictEqual(result.status, 'rejected');
  assert.strictEqual(result.chunkCount, 0);
  assert.strictEqual(result.firstChunkLatencyMs, null);
  assert.ok(/exceeds max synthesizable length/.test(result.reason));
});

check('audio latency: a normal streamable turn still synthesizes and chunks successfully', () => {
  const result = bridge.synthesizeSpeechStream({ text: 'a'.repeat(400), voiceId: 'clara-claims-adjuster' });
  assert.strictEqual(result.status, 'success');
  assert.ok(result.chunkCount > 0);
  assert.ok(result.firstChunkLatencyMs < 500, `expected <500ms first-chunk latency, got ${result.firstChunkLatencyMs}ms`);
});

// --- Streaming hardening (INGEST-VOICE-3D-R3-1-CUSHION-01) ---
// Both maxStreamableChars and maxSynthesizableChars are caller-supplied. A
// caller raising both in lockstep must not be able to push the effective
// cap past the absolute ceiling and force a multi-megabyte+ single-turn
// WAV allocation on the agent core's streaming path.
check('hardening: raising both stream and synth caps together is still clamped to the absolute ceiling', () => {
  const hugeText = 'a'.repeat(50000);
  const start = Date.now();
  const result = bridge.synthesizeSpeechStream({
    text: hugeText,
    maxStreamableChars: 1e7,
    maxSynthesizableChars: 1e7
  });
  const elapsedMs = Date.now() - start;
  assert.strictEqual(result.status, 'rejected');
  assert.strictEqual(result.chunkCount, 0);
  assert.strictEqual(result.firstChunkLatencyMs, null);
  assert.ok(/exceeds max streamable length \(5000 chars\)/.test(result.reason), `unexpected reason: ${result.reason}`);
  assert.ok(elapsedMs < 500, `rejection took ${elapsedMs}ms, expected a fast fail, not an allocation attempt`);
});

check('hardening: a turn right at the absolute streaming ceiling still synthesizes with bounded latency', () => {
  const text = 'a'.repeat(5000);
  const start = Date.now();
  const result = bridge.synthesizeSpeechStream({
    text,
    maxStreamableChars: 1e7,
    maxSynthesizableChars: 1e7
  });
  const elapsedMs = Date.now() - start;
  assert.strictEqual(result.status, 'success');
  assert.ok(result.chunkCount > 0);
  assert.ok(result.firstChunkLatencyMs < 500, `expected <500ms first-chunk latency, got ${result.firstChunkLatencyMs}ms`);
  assert.ok(elapsedMs < 500, `ceiling-sized synthesis took ${elapsedMs}ms, expected <500ms`);
});

// --- Zero spend verification ---
check('zero spend: synthesis reports $0.00 actual spend and spend-gate compliance', () => {
  const result = bridge.synthesizeSpeech({ text: 'Thank you for calling Agent Angel Claims.' });
  assert.strictEqual(result.spendUSD, 0.00);
  assert.strictEqual(result.isSpendGateCompliant, true);
  assert.strictEqual(result.provider, 'voxcpm-local');
});

// --- Voice/SMS signal routing language detection (INGEST-VOICE-VOICE-SMS-ROUTE-01) ---
// routeSignal() is the shared, zero-spend deterministic router consumed by
// both the voice-transcript leg and the SMS-inbound leg of the agent core.
// A false-positive Spanish detection here misroutes an English caller/texter
// to a Spanish-only voice persona or SMS template.
check('routing: plain English turn with short word-collision substrings stays en', () => {
  assert.strictEqual(routeSignal('Yes, I have a leak in the kitchen').language, 'en');
  assert.strictEqual(routeSignal('Under the sink there is water').language, 'en');
  assert.strictEqual(routeSignal('My policy number is POL-1234').language, 'en');
});

check('routing: genuine Spanish turns still route to es', () => {
  assert.strictEqual(routeSignal('Hola, tengo una fuga de agua').language, 'es');
  assert.strictEqual(routeSignal('Necesito un plomero urgente').language, 'es');
  assert.strictEqual(routeSignal('¿Dónde está mi técnico?').language, 'es');
});

console.log(`\n=== ${passed} / ${passed} checks passed ===`);
process.exit(0);
