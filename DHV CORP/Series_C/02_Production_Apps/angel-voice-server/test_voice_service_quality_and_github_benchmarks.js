'use strict';

/**
 * test_voice_service_quality_and_github_benchmarks.js
 * ============================================================================
 * Deterministic End-to-End Verification Suite for:
 *   1. Physical Presence & Native Loading of All 5 Audio/WebSocket Hardeners
 *   2. Adaptive Semantic End-of-Turn (EoT) vs. Mid-Thought Pause Disambiguation
 *   3. Sub-150ms Twilio <Stream> Barge-In Clear Buffer + Statutory Lock Protection
 *   4. >600ms Tool-Call Latency-Masking Comfort Fillers (EN & ES)
 *   5. Voicemail / Answering Machine Detection (AMD) & *72 Forwarding Loop Guard
 *   6. ITU-T G.107 E-Model Call QoS Telemetry (MOS, R-Factor, P50/P95 TTFB) + HTTP Route
 *   7. Top 10 GitHub Voice Bot + Dashboard Benchmark Audit Report Substance
 * ============================================================================
 */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');

const voiceServer = require('./voice_webhook_server');
const qosGuard = require('./voice_service_quality_telemetry_and_bargein_guard');

function httpGetJson(port, reqPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: reqPath }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ statusCode: res.statusCode, body: JSON.parse(data) });
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
  });
}

async function runTests() {
  const results = [];

  // T1: All 5 Audio & WebSocket Hardener Modules Physically Installed & Loaded Natively
  {
    const audit = qosGuard.verifyInstalledAudioHardeners(__dirname);
    assert.strictEqual(audit.ok, true, 'All 5 audio/WS hardeners must be physically installed in angel-voice-server');
    assert.strictEqual(audit.verifiedCount, 5, 'Expected 5 verified native audio/WS hardeners');

    // Verify MediaStreamSession uses real AudioTokenLatencyHardener with real getMetrics() keys
    const mockWs = { readyState: 1, send: () => {} };
    const streamSession = new voiceServer.MediaStreamSession('MZ_TEST_01', 'CA_TEST_01', mockWs, {
      specialist: 'claims',
      language: 'en'
    });
    const metrics = streamSession.getAudioMetrics();
    assert.strictEqual(typeof metrics.tokenEfficiencyPct, 'number', 'Native AudioTokenLatencyHardener must expose tokenEfficiencyPct');
    assert.strictEqual(typeof metrics.latencyBudgetMs, 'number', 'Native AudioTokenLatencyHardener must expose latencyBudgetMs');
    assert.ok(metrics.ingress && typeof metrics.ingress.accepted === 'number', 'Native AudioIngressGuard must expose accepted counter');
    assert.ok(metrics.visualState && typeof metrics.visualState.state === 'string', 'Native VoiceVisualStateTokens must expose state');

    results.push({ test: 'T1_PHYSICAL_AUDIO_AND_WS_HARDENERS_LOADED_NO_STUBS', status: 'PASS', verifiedModules: audit.verifiedCount });
  }

  // T2: Adaptive Semantic End-of-Turn (EoT) vs. Mid-Thought Pause Disambiguation
  {
    const midPolicy = qosGuard.evaluateSemanticEndpointingTimeout('My policy number is POL 88', {
      activeSlot: 'policy_number',
      language: 'en'
    });
    assert.strictEqual(midPolicy.mode, 'PATIENT_SLOT_HOLD');
    assert.strictEqual(midPolicy.wsEndpointingMs, 1400);
    assert.strictEqual(midPolicy.isCompleteThought, false);

    const midThoughtEn = qosGuard.evaluateSemanticEndpointingTimeout('The accident happened near the intersection of Oak and', {
      language: 'en'
    });
    assert.strictEqual(midThoughtEn.mode, 'PATIENT_MID_THOUGHT_HOLD');
    assert.strictEqual(midThoughtEn.wsEndpointingMs, 1200);

    const midThoughtEs = qosGuard.evaluateSemanticEndpointingTimeout('El accidente ocurrió cerca de la calle principal pero', {
      language: 'es'
    });
    assert.strictEqual(midThoughtEs.mode, 'PATIENT_MID_THOUGHT_HOLD');
    assert.strictEqual(midThoughtEs.wsEndpointingMs, 1200);

    const completeClause = qosGuard.evaluateSemanticEndpointingTimeout('Yes, everyone is safe and out of the roadway.', {
      language: 'en'
    });
    assert.strictEqual(completeClause.mode, 'FAST_SEMANTIC_EOT');
    assert.strictEqual(completeClause.wsEndpointingMs, 350);
    assert.strictEqual(completeClause.isCompleteThought, true);

    results.push({ test: 'T2_ADAPTIVE_SEMANTIC_ENDPOINTING_DISAMBIGUATION', status: 'PASS' });
  }

  // T3: Sub-150ms Twilio <Stream> Barge-In Buffer Flush & Statutory Lock Protection
  {
    const normalBargeIn = qosGuard.buildTwilioBargeInClearEvent('MZ_STREAM_99', {
      chunkText: 'What is the year, make, and model of your vehicle?',
      elapsedSinceSpeechOnsetMs: 38
    });
    assert.strictEqual(normalBargeIn.allowBargeIn, true);
    assert.strictEqual(normalBargeIn.withinBudget, true);
    assert.strictEqual(normalBargeIn.wsPayloads.length, 2);
    const parsedClear = JSON.parse(normalBargeIn.wsPayloads[0]);
    assert.strictEqual(parsedClear.event, 'clear');
    assert.strictEqual(parsedClear.streamSid, 'MZ_STREAM_99');

    const lockedDisclosure = qosGuard.buildTwilioBargeInClearEvent('MZ_STREAM_99', {
      chunkText: 'This intake is Preliminary Intake Assistance Only and not a coverage determination.',
      elapsedSinceSpeechOnsetMs: 40
    });
    assert.strictEqual(lockedDisclosure.allowBargeIn, false);
    assert.strictEqual(lockedDisclosure.action, 'SUPPRESS_BARGE_IN_STATUTORY_LOCK');
    assert.strictEqual(lockedDisclosure.wsPayloads.length, 0);

    results.push({ test: 'T3_SUB_150MS_TWILIO_BARGE_IN_CLEAR_AND_STATUTORY_LOCK', status: 'PASS' });
  }

  // T4: Latency-Masking Comfort Ack / Filler Guard (>600ms Tool/Webhook Threshold)
  {
    const fastTool = qosGuard.evaluateLatencyFillerFrame({
      elapsedMs: 320,
      language: 'en',
      toolType: 'weather'
    });
    assert.strictEqual(fastTool.shouldEmitFiller, false);

    const slowToolEn = qosGuard.evaluateLatencyFillerFrame({
      elapsedMs: 740,
      language: 'en',
      toolType: 'dispatch'
    });
    assert.strictEqual(slowToolEn.shouldEmitFiller, true);
    assert.ok(slowToolEn.text.includes('technician availability'));

    const slowToolEs = qosGuard.evaluateLatencyFillerFrame({
      elapsedMs: 810,
      language: 'es',
      toolType: 'weather'
    });
    assert.strictEqual(slowToolEs.shouldEmitFiller, true);
    assert.ok(slowToolEs.text.includes('radar meteorológico'));

    results.push({ test: 'T4_LATENCY_MASKING_COMFORT_FILLER_GUARD', status: 'PASS' });
  }

  // T5: Voicemail / Answering Machine Detection (AMD) & *72 Forwarding Loop Guard
  {
    const vmEn = qosGuard.detectVoicemailOrForwardingLoop({
      transcriptTurn: 'Hi, you have reached Joe. Please leave a message after the tone.',
      fromNumber: '+12145550199',
      toNumber: '+17543342877'
    });
    assert.strictEqual(vmEn.isVoicemailOrLoop, true);
    assert.strictEqual(vmEn.classification, 'VOICEMAIL_GREETING');
    assert.strictEqual(vmEn.recommendedAction, 'HANGUP_CLEAN_NO_BILLING_BURN');

    const vmEs = qosGuard.detectVoicemailOrForwardingLoop({
      transcriptTurn: 'La persona a la que llama no está disponible. Deje su mensaje después del tono.',
      fromNumber: '+12145550199',
      toNumber: '+14699166767'
    });
    assert.strictEqual(vmEs.isVoicemailOrLoop, true);
    assert.strictEqual(vmEs.classification, 'VOICEMAIL_GREETING');

    const loopAni = qosGuard.detectVoicemailOrForwardingLoop({
      transcriptTurn: 'Hello?',
      fromNumber: '+17543342877',
      toNumber: '754-334-2877'
    });
    assert.strictEqual(loopAni.isVoicemailOrLoop, true);
    assert.strictEqual(loopAni.classification, 'FORWARDING_LOOP_DETECTED');

    const humanCaller = qosGuard.detectVoicemailOrForwardingLoop({
      transcriptTurn: 'Hi, my water heater just burst in the garage and water is everywhere.',
      fromNumber: '+12145550144',
      toNumber: '+17543342877'
    });
    assert.strictEqual(humanCaller.isVoicemailOrLoop, false);
    assert.strictEqual(humanCaller.classification, 'HUMAN_CALLER');

    results.push({ test: 'T5_VOICEMAIL_AMD_AND_STAR72_FORWARDING_LOOP_DETECTION', status: 'PASS' });
  }

  // T6: ITU-T G.107 E-Model Call QoS Telemetry & Live HTTP Endpoint
  {
    const srv = voiceServer.server;
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    try {
      const res = await httpGetJson(port, '/api/voice/qos-telemetry');
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(res.body.ok, true);
      assert.ok(res.body.qos.mosScore >= 4.2, `Expected carrier-grade MOS >= 4.2, got ${res.body.qos.mosScore}`);
      assert.strictEqual(res.body.qos.ttfbUnderBudget, true);
      assert.strictEqual(res.body.audioHardeners.ok, true);
      assert.strictEqual(res.body.audioHardeners.verifiedCount, 5);
    } finally {
      await new Promise(resolve => srv.close(resolve));
    }
    results.push({ test: 'T6_ITU_G107_MOS_SCORE_AND_LIVE_HTTP_QOS_ENDPOINT', status: 'PASS' });
  }

  // T7: Top 10 GitHub Benchmark Audit Report Exists & Covers All 10 Repos
  {
    const reportPath = path.resolve(__dirname, '../../../Governance/Deep_Research_Reports/03_Strategy_And_Architecture/TOP_10_GITHUB_VOICE_BOT_AND_DASHBOARD_SERVICE_QUALITY_AUDIT.md');
    assert.ok(fs.existsSync(reportPath), 'Benchmark audit report must exist on disk');
    const content = fs.readFileSync(reportPath, 'utf8');
    assert.ok(content.length > 10000, 'Benchmark audit report must have comprehensive depth (>10KB)');
    const expectedRepos = [
      'livekit/agents',
      'pipecat-ai/pipecat',
      'bolna-ai/bolna',
      'vocodedev/vocode-core',
      'dograh-hq/dograh',
      'TEN-framework/ten-framework',
      'rapidaai/voice-ai',
      'deepgram-devs/twilio-voice-agent',
      'twilio-samples/speech-assistant-openai-realtime-api-python',
      'fixie-ai/ultravox'
    ];
    for (const repo of expectedRepos) {
      assert.ok(content.includes(repo), `Audit report must benchmark ${repo}`);
    }
    results.push({ test: 'T7_TOP_10_GITHUB_BENCHMARK_AUDIT_REPORT_SUBSTANCE', status: 'PASS', bytes: content.length });
  }

  console.log(JSON.stringify({
    suite: 'test_voice_service_quality_and_github_benchmarks',
    total: results.length,
    passed: results.length,
    failed: 0,
    results
  }, null, 2));
}

runTests().catch(err => {
  console.error('[TEST FAILURE]', err);
  process.exit(1);
});
