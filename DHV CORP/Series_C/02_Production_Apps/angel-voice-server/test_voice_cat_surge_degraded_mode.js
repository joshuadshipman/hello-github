/**
 * Regression test: INGEST-VOICE-REDTEAM-CAT-SURGE-DEGRADED-MODE-01
 * Verifies the voice bridge sheds load into a deterministic degraded mode
 * once active-call surge count crosses the catastrophe-surge threshold,
 * keeping per-turn audio latency bounded and token/audio footprint smaller
 * without ever leaving the $0 spend lane.
 * Run: node test_voice_cat_surge_degraded_mode.js
 */

const assert = require('assert');
const { VoxCPMVoiceBridge } = require('./llm_cost_compressor_voice_bridge.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('=== INGEST-VOICE-REDTEAM-CAT-SURGE-DEGRADED-MODE-01 regression suite ===');

const bridge = new VoxCPMVoiceBridge();

check('below surge threshold: synthesis stays at full fidelity (24kHz, degradedMode=false)', () => {
  const result = bridge.synthesizeSpeech({
    text: 'Thank you for calling Agent Angel Claims.',
    activeCallSurgeCount: 5,
    surgeDegradedModeThreshold: 50
  });
  assert.strictEqual(result.status, 'success');
  assert.strictEqual(result.degradedMode, false);
  assert.strictEqual(result.sampleRate, 24000);
});

check('at/above surge threshold: bridge enters degraded mode and drops to telephony-grade 8kHz', () => {
  const result = bridge.synthesizeSpeech({
    text: 'Thank you for calling Agent Angel Claims.',
    activeCallSurgeCount: 50,
    surgeDegradedModeThreshold: 50
  });
  assert.strictEqual(result.status, 'success');
  assert.strictEqual(result.degradedMode, true);
  assert.strictEqual(result.degradedModeReason, 'cat_surge_threshold_exceeded');
  assert.strictEqual(result.sampleRate, 8000);
});

check('degraded mode: turns longer than the degraded cap are rejected (not queued unbounded)', () => {
  const hugeText = 'a'.repeat(601); // over degradedMaxSynthesizableChars (600)
  const result = bridge.synthesizeSpeech({
    text: hugeText,
    activeCallSurgeCount: 999,
    surgeDegradedModeThreshold: 50
  });
  assert.strictEqual(result.status, 'error');
  assert.ok(/exceeds max synthesizable length \(600\)/.test(result.error));
  assert.strictEqual(result.degradedMode, true);
});

check('audio latency: degraded-mode synthesis at the degraded cap completes well under 500ms', () => {
  const text = 'a'.repeat(600);
  const start = Date.now();
  const result = bridge.synthesizeSpeech({
    text,
    activeCallSurgeCount: 200,
    surgeDegradedModeThreshold: 50
  });
  const elapsedMs = Date.now() - start;
  assert.strictEqual(result.status, 'success');
  assert.ok(elapsedMs < 500, `synthesis took ${elapsedMs}ms, expected <500ms`);
});

check('token/audio efficiency: degraded-mode WAV buffer is smaller than full-fidelity for the same text', () => {
  const text = 'Caller reports a burst pipe and needs urgent dispatch today.';
  const normal = bridge.synthesizeSpeech({ text, activeCallSurgeCount: 0, surgeDegradedModeThreshold: 50 });
  const degraded = bridge.synthesizeSpeech({ text, activeCallSurgeCount: 100, surgeDegradedModeThreshold: 50 });
  assert.strictEqual(normal.degradedMode, false);
  assert.strictEqual(degraded.degradedMode, true);
  assert.ok(degraded.bufferSizeBytes < normal.bufferSizeBytes,
    `expected degraded buffer (${degraded.bufferSizeBytes}) < normal buffer (${normal.bufferSizeBytes})`);
});

check('zero spend preserved in degraded mode', () => {
  const result = bridge.synthesizeSpeech({
    text: 'Dispatch confirmed.',
    activeCallSurgeCount: 1000,
    surgeDegradedModeThreshold: 50
  });
  assert.strictEqual(result.spendUSD, 0.00);
  assert.strictEqual(result.isSpendGateCompliant, true);
  assert.strictEqual(result.provider, 'voxcpm-local');
});

check('streaming variant inherits degraded mode from active-call surge count', () => {
  const result = bridge.synthesizeSpeechStream({
    text: 'Short confirmation.',
    activeCallSurgeCount: 75,
    surgeDegradedModeThreshold: 50
  });
  assert.strictEqual(result.status, 'success');
  assert.strictEqual(result.sampleRate, 8000);
});

console.log(`\n=== ${passed} / ${passed} checks passed ===`);
process.exit(0);
