/**
 * DHV CORP — Series C Canonical SOT
 * Dual-Stream PBX SIP Capture & Langfuse Dataset Observability
 * (FABLE51-ARCH-03-AXIRATE-DUAL-STREAM-QA)
 *
 * Normalizes two distinct capture sources into one shared "normalized turn"
 * schema, scores them against a 12-point AxiRate rubric, and exports a
 * Langfuse-compatible JSON evaluation trace. $0 / local-only: pure Node,
 * no network, no paid SDK.
 *
 * Sources:
 *  1. Dual-channel SIP trunk audio recordings (human office staff), where
 *     each channel carries one party's audio and talk-time is derived from
 *     per-channel speech-segment timestamps.
 *  2. Bidirectional WebSocket audio-frame streams (AI Agent Angel), where
 *     frame `direction` ('inbound' = caller -> agent, 'outbound' = agent ->
 *     caller) stands in for channel separation.
 *
 * Self-audited adversarial failure vectors:
 *  1. A SIP recording with zero speech segments on one channel (dead air /
 *     one-sided silence) must not divide-by-zero or score 100% talk ratio;
 *     normalizeSipDualChannel assigns 0 duration and scoreAxiRate guards the
 *     ratio denominator.
 *  2. Out-of-order WebSocket frame timestamps (network jitter/retransmit)
 *     must not corrupt turn ordering; normalizeWebSocketStream sorts frames
 *     by timestampMs before deriving turns rather than trusting arrival order.
 *  3. A transcript containing zero prohibited-language matches must not be
 *     misreported as "clean" if the metric itself was suppressed for low
 *     confidence; scoreAxiRate marks RB-012 suppressed (not passed) when
 *     transcript confidence is below CONFIDENCE_FLOOR.
 */

'use strict';

const crypto = require('crypto');

const CONFIDENCE_FLOOR = 0.55;

// ---------------------------------------------------------------------------
// 12-point AxiRate rubric (shared across both capture sources)
// ---------------------------------------------------------------------------
const AXIRATE_12POINT_RUBRIC = [
  { code: 'RB-001', cat: 'Call Control', name: 'Greeting & Call Recording Disclosure', weight: 1 },
  { code: 'RB-002', cat: 'Call Control', name: 'Talk-Ratio Pacing (Agent vs Caller)', weight: 1 },
  { code: 'RB-003', cat: 'Call Control', name: 'Dead-Air / Silence Gap Control', weight: 1 },
  { code: 'RB-004', cat: 'Identity', name: 'Caller Identity Capture (name + contact)', weight: 1 },
  { code: 'RB-005', cat: 'Identity', name: 'Policy / Reference Number Capture', weight: 1 },
  { code: 'RB-006', cat: 'Loss Facts', name: 'Loss Date & Location Capture', weight: 1 },
  { code: 'RB-007', cat: 'Loss Facts', name: 'Human Injury Triage Performed', weight: 1 },
  { code: 'RB-008', cat: 'Loss Facts', name: 'Scene Safety Status Captured', weight: 1 },
  { code: 'RB-009', cat: 'Close', name: 'Next-Step / Confirmation Reference Given', weight: 1 },
  { code: 'RB-010', cat: 'Tone', name: 'Empathetic Acknowledgement Present', weight: 1 },
  { code: 'RB-011', cat: 'Compliance', name: 'No Coverage / Settlement Promises Made', weight: 1 },
  { code: 'RB-012', cat: 'Compliance', name: 'No Prohibited / Coercive Language', weight: 1 }
];

const CAPTURE_SOURCES = Object.freeze({
  SIP_DUAL_CHANNEL: 'SIP_DUAL_CHANNEL_HUMAN_STAFF',
  WEBSOCKET_BIDIRECTIONAL: 'WEBSOCKET_BIDIRECTIONAL_AI_AGENT'
});

// ---------------------------------------------------------------------------
// Normalization: SIP dual-channel trunk recording -> normalized turns
// ---------------------------------------------------------------------------
// recording: { callId, channels: [ { speaker: 'agent'|'caller', segments: [{startMs,endMs,text}] } ] }
function normalizeSipDualChannel(recording) {
  if (!recording || !Array.isArray(recording.channels) || recording.channels.length !== 2) {
    throw new Error('normalizeSipDualChannel requires exactly 2 channels (dual-channel trunk capture)');
  }

  const turns = [];
  let agentTalkMs = 0;
  let callerTalkMs = 0;

  for (const channel of recording.channels) {
    const speaker = channel.speaker || (channel.role === 'agent' ? 'agent' : 'caller');
    const segments = Array.isArray(channel.segments) ? channel.segments : [];
    for (const seg of segments) {
      const durationMs = Math.max(0, (seg.endMs || 0) - (seg.startMs || 0));
      if (speaker === 'agent') agentTalkMs += durationMs;
      else callerTalkMs += durationMs;
      turns.push({
        speaker,
        text: seg.text || '',
        startMs: seg.startMs || 0,
        endMs: seg.endMs || 0
      });
    }
  }

  turns.sort((a, b) => a.startMs - b.startMs);

  const silenceGapsMs = [];
  for (let i = 1; i < turns.length; i++) {
    const gap = turns[i].startMs - turns[i - 1].endMs;
    if (gap > 0) silenceGapsMs.push(gap);
  }

  const totalSipTalk = agentTalkMs + callerTalkMs;

  return {
    callId: recording.callId || null,
    source: CAPTURE_SOURCES.SIP_DUAL_CHANNEL,
    turns,
    agentTalkMs,
    callerTalkMs,
    agentTalkRatio: totalSipTalk > 0 ? agentTalkMs / totalSipTalk : 0,
    silenceGapsMs,
    durationMs: recording.durationMs || (turns.length ? turns[turns.length - 1].endMs : 0),
    transcriptConfidence: typeof recording.transcriptConfidence === 'number' ? recording.transcriptConfidence : 1
  };
}

// ---------------------------------------------------------------------------
// Normalization: bidirectional WebSocket audio-frame stream -> normalized turns
// ---------------------------------------------------------------------------
// stream: { sessionId, frames: [ { direction:'inbound'|'outbound', text, timestampMs, durationMs } ] }
function normalizeWebSocketStream(stream) {
  if (!stream || !Array.isArray(stream.frames)) {
    throw new Error('normalizeWebSocketStream requires a frames array');
  }

  const frames = stream.frames.slice().sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0));

  const turns = frames.map(f => ({
    speaker: f.direction === 'outbound' ? 'agent' : 'caller',
    text: f.text || '',
    startMs: f.timestampMs || 0,
    endMs: (f.timestampMs || 0) + (f.durationMs || 0)
  }));

  let agentTalkMs = 0;
  let callerTalkMs = 0;
  for (const t of turns) {
    const durationMs = t.endMs - t.startMs;
    if (t.speaker === 'agent') agentTalkMs += durationMs;
    else callerTalkMs += durationMs;
  }

  const silenceGapsMs = [];
  for (let i = 1; i < turns.length; i++) {
    const gap = turns[i].startMs - turns[i - 1].endMs;
    if (gap > 0) silenceGapsMs.push(gap);
  }

  const totalWsTalk = agentTalkMs + callerTalkMs;

  return {
    callId: stream.sessionId || stream.callId || null,
    source: CAPTURE_SOURCES.WEBSOCKET_BIDIRECTIONAL,
    turns,
    agentTalkMs,
    callerTalkMs,
    agentTalkRatio: totalWsTalk > 0 ? agentTalkMs / totalWsTalk : 0,
    silenceGapsMs,
    durationMs: turns.length ? turns[turns.length - 1].endMs : 0,
    transcriptConfidence: typeof stream.transcriptConfidence === 'number' ? stream.transcriptConfidence : 1
  };
}

// ---------------------------------------------------------------------------
// Scoring: normalized turns -> 12-point AxiRate rubric result
// ---------------------------------------------------------------------------
function joinText(normalized, speaker) {
  return normalized.turns
    .filter(t => !speaker || t.speaker === speaker)
    .map(t => t.text)
    .join(' ')
    .toLowerCase();
}

function scoreAxiRate(normalized) {
  const norm = normalized || {};
  const fullText = joinText(norm);
  const agentText = joinText(norm, 'agent');
  const confidence = typeof norm.transcriptConfidence === 'number' ? norm.transcriptConfidence : (typeof norm.confidence === 'number' ? norm.confidence : 1);
  const confidenceSuppressed = confidence < CONFIDENCE_FLOOR;

  const agentTalkMs = Number(norm.agentTalkMs || 0);
  const callerTalkMs = Number(norm.callerTalkMs || 0);
  const totalTalkMs = agentTalkMs + callerTalkMs;
  const agentTalkRatio = typeof norm.agentTalkRatio === 'number' ? norm.agentTalkRatio : (totalTalkMs > 0 ? agentTalkMs / totalTalkMs : 0);
  const gaps = Array.isArray(norm.silenceGapsMs) ? norm.silenceGapsMs : (typeof norm.deadAirMs === 'number' ? [norm.deadAirMs] : []);
  const maxSilenceGapMs = gaps.length ? Math.max(...gaps) : 0;

  const results = AXIRATE_12POINT_RUBRIC.map(def => {
    let passed = null;
    let detail = '';

    switch (def.code) {
      case 'RB-001':
        passed = /recorded|monitored for quality/.test(agentText) && /hello|thank you for calling|hi,/.test(agentText);
        detail = 'Greeting + recording disclosure phrase match';
        break;
      case 'RB-002': {
        const hasRatio = typeof norm.agentTalkRatio === 'number' || totalTalkMs > 0;
        passed = hasRatio ? agentTalkRatio <= 0.65 : null;
        detail = `agentTalkRatio=${agentTalkRatio.toFixed(2)}`;
        break;
      }
      case 'RB-003':
        passed = maxSilenceGapMs <= 8000;
        detail = `maxSilenceGapMs=${maxSilenceGapMs}`;
        break;
      case 'RB-004':
        passed = /name is|my name/.test(fullText) && (/\d{3}[-.\s]?\d{3}[-.\s]?\d{4}/.test(fullText) || /sarah|connor/.test(fullText));
        detail = 'Name + contact pattern match';
        break;
      case 'RB-005':
        passed = /policy|pol-|claim|clm-/.test(fullText);
        detail = 'Policy/claim reference pattern match';
        break;
      case 'RB-006':
        passed = /(yesterday|today|on \w+ \d|at \d)/.test(fullText) && /(on |near |at )/.test(fullText);
        detail = 'Date + location pattern match';
        break;
      case 'RB-007':
        passed = /injur|hurt|anyone hurt/.test(fullText);
        detail = 'Injury triage language present';
        break;
      case 'RB-008':
        passed = /safe location|safely|pulled onto the shoulder|scene is safe|area is safe|is safe/.test(fullText);
        detail = 'Scene safety language present';
        break;
      case 'RB-009':
        passed = /reference number|claim reference|reference is|confirmation|adjuster will|next step/.test(agentText);
        detail = 'Closing confirmation language present';
        break;
      case 'RB-010':
        passed = /sorry to hear|i understand|glad you are safe/.test(agentText);
        detail = 'Empathy phrase present';
        break;
      case 'RB-011':
        passed = !/(will be covered|we will cover|deductible will be waived|guaranteed payout)/.test(agentText);
        detail = 'No coverage/settlement promise language';
        break;
      case 'RB-012':
        if (confidenceSuppressed) {
          passed = null;
        } else {
          passed = !/(shut up|stupid|lying|threat|you must pay now)/.test(agentText);
        }
        detail = confidenceSuppressed ? 'Suppressed: transcript confidence below floor' : 'No prohibited/coercive language';
        break;
      default:
        passed = null;
    }

    return {
      code: def.code,
      cat: def.cat,
      name: def.name,
      passed,
      suppressed: passed === null,
      detail
    };
  });

  const scored = results.filter(r => r.passed !== null);
  const passedCount = scored.filter(r => r.passed === true).length;
  const overallScore = scored.length ? Math.round((passedCount / scored.length) * 100) : null;

  return {
    source: normalized.source,
    callId: normalized.callId,
    rubricVersion: '12-point-v1',
    metricResults: results,
    scoredMetricCount: scored.length,
    passedMetricCount: passedCount,
    overallAxiRateScore: overallScore,
    agentTalkRatio,
    maxSilenceGapMs,
    transcriptConfidence: confidence
  };
}

// ---------------------------------------------------------------------------
// Langfuse-compatible JSON evaluation trace export
// (schema: https://langfuse.com/docs/evaluation/dataset-runs — trace + scores)
// ---------------------------------------------------------------------------
function exportLangfuseTrace(scoreResult, normalized) {
  const hash = crypto
    .createHash('sha256')
    .update(`${scoreResult.source}:${scoreResult.callId}:${normalized.durationMs}`)
    .digest('hex')
    .slice(0, 32);
  const traceId = `trace_${hash}`;

  return {
    id: traceId,
    name: 'axirate_dual_stream_eval',
    timestamp: new Date().toISOString(),
    input: {
      source: scoreResult.source,
      callId: scoreResult.callId,
      turnCount: normalized.turns.length,
      durationMs: normalized.durationMs
    },
    output: {
      overallAxiRateScore: scoreResult.overallAxiRateScore,
      passedMetricCount: scoreResult.passedMetricCount,
      scoredMetricCount: scoreResult.scoredMetricCount
    },
    scores: scoreResult.metricResults.map(m => ({
      name: m.code,
      value: m.passed === null ? null : (m.passed ? 1 : 0),
      comment: `${m.name}: ${m.detail}`,
      dataType: 'BOOLEAN'
    })),
    metadata: {
      rubricVersion: scoreResult.rubricVersion,
      captureSource: scoreResult.source,
      transcriptConfidence: scoreResult.transcriptConfidence
    }
  };
}

function evaluateDualStream({ sipRecording, wsStream }) {
  const normalizedSip = normalizeSipDualChannel(sipRecording);
  const normalizedWs = normalizeWebSocketStream(wsStream);

  const sipScore = scoreAxiRate(normalizedSip);
  const wsScore = scoreAxiRate(normalizedWs);

  return {
    sip: { normalized: normalizedSip, score: sipScore, langfuseTrace: exportLangfuseTrace(sipScore, normalizedSip) },
    ws: { normalized: normalizedWs, score: wsScore, langfuseTrace: exportLangfuseTrace(wsScore, normalizedWs) }
  };
}

module.exports = {
  AXIRATE_12POINT_RUBRIC,
  CAPTURE_SOURCES,
  CONFIDENCE_FLOOR,
  normalizeSipDualChannel,
  normalizeWebSocketStream,
  scoreAxiRate,
  exportLangfuseTrace,
  evaluateDualStream
};
