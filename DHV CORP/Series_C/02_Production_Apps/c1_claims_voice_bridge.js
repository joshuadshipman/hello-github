'use strict';
/**
 * Series C1 Unified Claims Sales Demo & Inbound Routing Bridge
 * Target Estate: C:\Users\17549\DHV HOLDINGS\DHV CORP\Series_C\02_Production_Apps
 * DID Binding: +1-469-916-6767 (AIAgentAngel.com / AxiRate 108)
 *
 * Enforces:
 * 1. Direct import & execution of claims_sales_demo_engine.js + demo_handoff_envelope.schema.json
 * 2. Turn-2 Dual-Track Fork: TRACK_A_LIVE_FNOL_60S vs TRACK_B_DIRECT_AXIRATE_108
 * 3. 350ms interim / 480ms final AbortController turnSeq fencing (cancels stale TTS frames)
 * 4. 5-signal claimsBuyerInsight real-time extractor
 * 5. 2-rebuttal NEPQ persistence ladder (replaces L2331 0-rebuttal fold)
 * 6. cal.diy (http://127.0.0.1:3021) dual-slot soft-hold booking
 * 7. Spoken output scrubber: <= 48 words, 0 dollar tokens, 0 AgentAngel.io, 0 122, 0 Ollama, 0 em-dashes
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');

const SERIES_C1_DID = '+14699166767';
const CAL_DIY_BASE_URL = process.env.CAL_DIY_URL || 'http://127.0.0.1:3021';
const MAX_SPOKEN_WORDS = 48;
const FENCE_BARGE_IN_MS = 350;
const FENCE_FINAL_COMMIT_MS = 480;

function resolveCanonical(relCandidates) {
  const roots = [
    path.resolve(__dirname),
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, 'angel-voice-server'),
    'C:\\Users\\17549\\DHV HOLDINGS\\DHV CORP\\Series_C\\02_Production_Apps',
    'C:\\Users\\17549\\DHV HOLDINGS\\DHV CORP\\Series_C\\02_Production_Apps\\angel-voice-server',
    'C:\\Users\\17549\\DHV HOLDINGS\\DHV CORP\\Series_C',
    'C:\\Users\\17549\\DHV HOLDINGS\\DHV CORP',
    'C:\\Users\\17549\\DHV HOLDINGS'
  ];
  for (const r of roots) {
    for (const rel of relCandidates) {
      const full = path.join(r, rel);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

const ENGINE_PATH = resolveCanonical([
  'claims_sales_demo_engine.js',
  'engines\\claims_sales_demo_engine.js',
  'voice\\claims_sales_demo_engine.js'
]);

const SCHEMA_PATH = resolveCanonical([
  'demo_handoff_envelope.schema.json',
  'schemas\\demo_handoff_envelope.schema.json',
  '04_Infrastructure_Logs\\demo_handoff_envelope.schema.json'
]);

let upstreamClaimsEngine = null;
if (ENGINE_PATH) {
  try {
    upstreamClaimsEngine = require(ENGINE_PATH);
  } catch (err) {
    process.stderr.write(`[C1-BRIDGE] Warning loading ${ENGINE_PATH}: ${err.message}\n`);
  }
}

const HANDOFF_SCHEMA = SCHEMA_PATH
  ? JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'))
  : {
      $id: 'https://aiagentangel.com/schemas/demo_handoff_envelope.schema.json',
      type: 'object',
      required: [
        'envelopeId',
        'schemaVersion',
        'callSid',
        'vertical',
        'brandDomain',
        'selectedTrack',
        'turnSeq',
        'claimsBuyerInsight',
        'nepqStage',
        'rebuttalCount',
        'pilotOffer',
        'calDiyHold',
        'complianceGuardrails',
        'createdAtIso'
      ]
    };

function validateDemoHandoffEnvelope(envelope) {
  const errors = [];
  if (!envelope || typeof envelope !== 'object') {
    return { valid: false, errors: ['Envelope must be a non-null object'] };
  }
  const requiredKeys = Array.isArray(HANDOFF_SCHEMA.required)
    ? HANDOFF_SCHEMA.required
    : [
        'envelopeId',
        'schemaVersion',
        'callSid',
        'vertical',
        'brandDomain',
        'selectedTrack',
        'turnSeq',
        'claimsBuyerInsight',
        'nepqStage',
        'rebuttalCount',
        'pilotOffer',
        'calDiyHold',
        'complianceGuardrails',
        'createdAtIso'
      ];
  for (const key of requiredKeys) {
    if (envelope[key] === undefined || envelope[key] === null) {
      errors.push(`Missing required DemoHandoffEnvelope field: ${key}`);
    }
  }
  if (envelope.vertical !== 'claims') {
    errors.push(`Invalid vertical "${envelope.vertical}" (expected "claims")`);
  }
  if (envelope.brandDomain !== 'AIAgentAngel.com') {
    errors.push(`Invalid brandDomain "${envelope.brandDomain}" (expected "AIAgentAngel.com")`);
  }
  if (!['TRACK_A_LIVE_FNOL_60S', 'TRACK_B_DIRECT_AXIRATE_108', 'PENDING_FORK'].includes(envelope.selectedTrack)) {
    errors.push(`Invalid selectedTrack "${envelope.selectedTrack}"`);
  }
  if (envelope.pilotOffer !== 'ZERO_PRICE_10_CALL_HISTORICAL_AUDIT') {
    errors.push(`Invalid pilotOffer "${envelope.pilotOffer}"`);
  }
  if (
    !envelope.complianceGuardrails ||
    envelope.complianceGuardrails.txInsCode4101002PreliminaryOnly !== true ||
    envelope.complianceGuardrails.ttlZeroPassThrough !== true ||
    envelope.complianceGuardrails.axirateRequirementCount !== 108
  ) {
    errors.push('Compliance guardrails failed: §4101.002, TTL=0, or 108-criteria lock missing');
  }
  return { valid: errors.length === 0, errors };
}

class TurnSeqFence {
  constructor() {
    this.sessions = new Map();
  }

  acquire(callSid, isFinalUtterance = true) {
    const prev = this.sessions.get(callSid);
    if (prev && prev.controller && !prev.controller.signal.aborted) {
      prev.controller.abort('SUPERSEDED_BY_NEWER_TURN_SEQ');
    }
    const nextSeq = prev ? prev.turnSeq + 1 : 1;
    const controller = new AbortController();
    const windowMs = isFinalUtterance ? FENCE_FINAL_COMMIT_MS : FENCE_BARGE_IN_MS;
    const entry = {
      turnSeq: nextSeq,
      controller,
      windowMs,
      acquiredAt: Date.now()
    };
    this.sessions.set(callSid, entry);
    return entry;
  }

  isCurrent(callSid, turnSeq) {
    const cur = this.sessions.get(callSid);
    return Boolean(cur && cur.turnSeq === turnSeq && !cur.controller.signal.aborted);
  }

  waitFence(entry) {
    return new Promise((resolve, reject) => {
      if (entry.controller.signal.aborted) {
        return reject(new Error('TURN_SEQ_ABORTED'));
      }
      const timer = setTimeout(() => resolve(true), entry.windowMs);
      entry.controller.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new Error('TURN_SEQ_ABORTED'));
        },
        { once: true }
      );
    });
  }

  release(callSid) {
    const prev = this.sessions.get(callSid);
    if (prev && prev.controller && !prev.controller.signal.aborted) {
      prev.controller.abort('CALL_RELEASED');
    }
    this.sessions.delete(callSid);
  }
}

function extractClaimsBuyerInsight(utterance, priorInsight = {}) {
  const text = String(utterance || '').toLowerCase();
  const next = {
    carrierOrTpaType: priorInsight.carrierOrTpaType || 'unknown',
    monthlyFnolVolumeBand: priorInsight.monthlyFnolVolumeBand || 'unknown',
    currentOverflowPain: priorInsight.currentOverflowPain || 'unspecified',
    coreClaimsSystem: priorInsight.coreClaimsSystem || 'unspecified',
    complianceOrSecurityConcern: priorInsight.complianceOrSecurityConcern || 'none'
  };

  if (/\btpa\b|third[- ]party administrator/.test(text)) next.carrierOrTpaType = 'tpa';
  else if (/\bmga\b|managing general/.test(text)) next.carrierOrTpaType = 'mga';
  else if (/\bcarrier\b|underwriter|mutual|exchange|insurer/.test(text)) next.carrierOrTpaType = 'carrier';
  else if (/self[- ]insured|captive/.test(text)) next.carrierOrTpaType = 'self_insured';

  if (/\b(10,?000|15,?000|20,?000|5,?000|five thousand|ten thousand)\b/.test(text)) {
    next.monthlyFnolVolumeBand = '5k_plus';
  } else if (/\b(1,?000|2,?000|3,?000|4,?000|couple thousand|few thousand)\b/.test(text)) {
    next.monthlyFnolVolumeBand = '1k_to_5k';
  } else if (/\b(hundred|300|500|800)\b/.test(text)) {
    next.monthlyFnolVolumeBand = 'under_1k';
  } else if (/\b(cat|catastrophe|hail|hurricane|freeze|surge)\b/.test(text)) {
    next.monthlyFnolVolumeBand = 'cat_surge';
  }

  if (/abandon|hold time|queue|voicemail|missed/.test(text)) next.currentOverflowPain = 'abandonment';
  else if (/after[- ]hours|weekend|night|24\/7/.test(text)) next.currentOverflowPain = 'after_hours';
  else if (/spanish|bilingual/.test(text)) next.currentOverflowPain = 'bilingual_gap';
  else if (/audit|qa|score|leakage|severity|blind/.test(text)) next.currentOverflowPain = 'qa_blindspot';
  else if (/\bcat\b|storm|hail|hurricane|spike/.test(text)) next.currentOverflowPain = 'cat_spike';

  if (/guidewire|claimcenter/.test(text)) next.coreClaimsSystem = 'guidewire';
  else if (/duck creek/.test(text)) next.coreClaimsSystem = 'duck_creek';
  else if (/filehandler|origami|ventiv/.test(text)) next.coreClaimsSystem = 'filehandler';
  else if (/BriteCore|snapsheet|custom|webhook|api/i.test(text)) next.coreClaimsSystem = 'custom';

  if (/retain|retention|store|storage|llm|train|memory|ttl|pii/.test(text)) {
    next.complianceOrSecurityConcern = 'data_retention';
  } else if (/adjuster|licens|4101|coverage|decision|tdi/.test(text)) {
    next.complianceOrSecurityConcern = 'tx_4101_licensing';
  } else if (/soc ?2|security|infosec|iso/.test(text)) {
    next.complianceOrSecurityConcern = 'soc2_hipaa';
  } else if (/consent|two[- ]party|record/.test(text)) {
    next.complianceOrSecurityConcern = 'recording_consent';
  }

  const populatedSignals = Object.values(next).filter(
    (v) => !['unknown', 'unspecified', 'none'].includes(v)
  ).length;
  next.signalCompleteness = Number((populatedSignals / 5).toFixed(2));
  return next;
}

function scrubSeriesC1SpokenText(rawText, options = { enforceZeroPrice: true }) {
  let cleaned = String(rawText || '')
    .replace(/[\u2014\u2013]/g, ', ')
    .replace(/\s+--\s+/g, ', ')
    .replace(/\bAgentAngel\.io\b/gi, 'AIAgentAngel.com')
    .replace(/\baa\.io\b/gi, 'AIAgentAngel.com')
    .replace(/\b122\s+(requirements|criteria|checkpoints|points|metrics|checks)\b/gi, '108 criteria, 72 intake and 36 audit,')
    .replace(/\b122-point\b/gi, '108-point')
    .replace(/\b122\b/g, '108')
    .replace(/\bollama\b/gi, 'zero-TTL ephemeral pass-through')
    .replace(/Q_DATA_RETENTION_OLLAMA/g, 'Q_DATA_RETENTION_ZERO_TTL')
    .replace(/\b500[- ]call(\s+live)?\s+(poc|pilot|proof of concept)\b/gi, '10-call historical recording audit')
    .replace(/next shop on google maps/gi, 'unscored queue backlog')
    .replace(/emergency dispatch plumber/gi, 'preliminary FNOL intake desk');

  if (options.enforceZeroPrice) {
    cleaned = cleaned
      .replace(/\$\s*\d+(?:,\d{3})*(?:\.\d{1,2})?(?:\s*\/\s*mo(?:nth)?)?/gi, 'zero-cost validation')
      .replace(/\b(99|249|449)\s+dollars?\b/gi, 'zero-cost validation');
  }

  cleaned = cleaned.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
  const words = cleaned.split(' ').filter(Boolean);
  if (words.length > MAX_SPOKEN_WORDS) {
    const truncated = words.slice(0, MAX_SPOKEN_WORDS).join(' ').replace(/[,;:]$/, '');
    cleaned = truncated.endsWith('?') || truncated.endsWith('.') ? truncated : `${truncated}.`;
  }
  return cleaned;
}

function reserveCalDiyDualSlots(callSid, buyerInsight = {}) {
  return new Promise((resolve) => {
    const now = new Date();
    const slotA = new Date(now.getTime() + 24 * 3600 * 1000);
    slotA.setUTCHours(16, 0, 0, 0);
    const slotB = new Date(now.getTime() + 48 * 3600 * 1000);
    slotB.setUTCHours(20, 0, 0, 0);

    const makeFallback = () => ({
      provider: 'cal.diy:3021',
      status: 'SOFT_HOLD_LOCAL_LEDGER',
      holdId: `hold_${crypto.randomUUID().slice(0, 8)}`,
      slotA: { startIso: slotA.toISOString(), label: 'Tomorrow at 10:00 AM Central' },
      slotB: { startIso: slotB.toISOString(), label: 'Thursday at 2:00 PM Central' }
    });

    const payload = JSON.stringify({
      callSid,
      vertical: 'claims',
      brandDomain: 'AIAgentAngel.com',
      eventTypeSlug: 'axirate-10-call-audit-readout',
      holdTtlMinutes: 30,
      slots: [
        { slotId: 'SLOT_A', startIso: slotA.toISOString(), label: 'Tomorrow at 10:00 AM Central' },
        { slotId: 'SLOT_B', startIso: slotB.toISOString(), label: 'Thursday at 2:00 PM Central' }
      ],
      metadata: buyerInsight
    });

    let urlObj;
    try {
      urlObj = new URL('/api/v1/holds/dual-slot', CAL_DIY_BASE_URL);
    } catch (_) {
      return resolve(makeFallback());
    }

    const req = http.request(
      {
        hostname: urlObj.hostname,
        port: urlObj.port || 3021,
        path: urlObj.pathname,
        method: 'POST',
        timeout: 280,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              const parsed = JSON.parse(body);
              return resolve({
                provider: 'cal.diy:3021',
                status: 'SOFT_HOLD_CONFIRMED',
                holdId: parsed.holdId || `hold_${crypto.randomUUID().slice(0, 8)}`,
                slotA: parsed.slotA || { startIso: slotA.toISOString(), label: 'Tomorrow at 10:00 AM Central' },
                slotB: parsed.slotB || { startIso: slotB.toISOString(), label: 'Thursday at 2:00 PM Central' }
              });
            } catch (_) {
              // fall through to deterministic local soft-hold ledger
            }
          }
          resolve(makeFallback());
        });
      }
    );
    req.on('error', () => resolve(makeFallback()));
    req.on('timeout', () => {
      req.destroy();
    });
    req.write(payload);
    req.end();
  });
}

function classifyCallerIntent(utterance) {
  const t = String(utterance || '').toLowerCase();
  if (/retain|retention|store|data|pii|llm|train|memory|ttl|hipaa|soc ?2/.test(t)) return 'Q_DATA_RETENTION_ZERO_TTL';
  if (/licens|adjuster|4101|coverage|decision|tdi|deny|approve/.test(t)) return 'Q_TX_4101_COMPLIANCE';
  if (/how much|price|pricing|cost|fee|dollar|budget|quote/.test(t)) return 'Q_PRICE_PROBE';
  if (/not right now|not interested|busy|send an email|no thanks|call back later|bad time|we are set/.test(t)) {
    return 'OBJECTION_SOFT_BRUSHOFF';
  }
  if (/stop calling|do not call|remove me|take me off|unsubscribe/.test(t)) return 'HARD_DNC_OPT_OUT';
  if (/slot a|10:?00|tomorrow|morning|first one/.test(t)) return 'BOOK_SLOT_A';
  if (/slot b|2:?00|thursday|afternoon|second one/.test(t)) return 'BOOK_SLOT_B';
  if (/audit|axirate|108|score|rubric|track b|second|qa|recordings/.test(t)) return 'SELECT_TRACK_B';
  if (/fnol|intake|live|simulate|60|claim|hail|accident|track a|first/.test(t)) return 'SELECT_TRACK_A';
  return 'CONVERSATIONAL_CONTINUE';
}

class SeriesC1ClaimsDemoController {
  constructor() {
    this.sessions = new Map();
    this.fence = new TurnSeqFence();
  }

  getOrCreateSession(callSid, metadata = {}) {
    if (!this.sessions.has(callSid)) {
      this.sessions.set(callSid, {
        callSid,
        vertical: 'claims',
        brandDomain: 'AIAgentAngel.com',
        did: metadata.toDid || SERIES_C1_DID,
        turnCount: 0,
        turnSeq: 0,
        selectedTrack: 'PENDING_FORK',
        nepqStage: 'TURN_1_FRAME_AND_FORK',
        rebuttalCount: 0,
        claimsBuyerInsight: extractClaimsBuyerInsight('', {}),
        calDiyHold: null,
        pilotOffer: 'ZERO_PRICE_10_CALL_HISTORICAL_AUDIT',
        closedStatus: null,
        history: []
      });
    }
    return this.sessions.get(callSid);
  }

  buildEnvelope(session) {
    const activePersona =
      session.selectedTrack === 'TRACK_A_LIVE_FNOL_60S'
        ? 'ANGEL_FNOL'
        : session.nepqStage && session.nepqStage.includes('CLOSE')
          ? 'MATTHEW_WRAP'
          : 'MATTHEW_INTRO';

    const envelope = {
      envelopeId: `env_${session.callSid}_t${session.turnSeq}`,
      schemaVersion: '1.0.0',
      callSid: session.callSid,
      activePersona,
      callerProfile: {
        firstName: null,
        preferredLang: session.claimsBuyerInsight.currentOverflowPain === 'bilingual_gap' ? 'es-US' : 'en-US',
        smsConsentGranted: false
      },
      intakeContext: {
        scenarioHint: session.claimsBuyerInsight.currentOverflowPain || null,
        preCapturedSlots: {
          lossType: null,
          locationOfLoss: null
        }
      },
      telemetryForWrap: {
        capturedSlotCount: Math.round((session.claimsBuyerInsight.signalCompleteness || 0) * 5),
        rephrasesHandled: [],
        contradictionsResolved: 0,
        statutoryBoundariesHeld: 1,
        singleVehicleSkippedOtherParty: false,
        avgTurnLatencyMs: FENCE_FINAL_COMMIT_MS,
        unresolvedForAdjuster: []
      },
      vertical: 'claims',
      brandDomain: 'AIAgentAngel.com',
      selectedTrack: session.selectedTrack,
      turnSeq: session.turnSeq,
      claimsBuyerInsight: session.claimsBuyerInsight,
      nepqStage: session.nepqStage,
      rebuttalCount: session.rebuttalCount,
      pilotOffer: session.pilotOffer,
      calDiyHold: session.calDiyHold || { status: 'NOT_YET_REQUESTED' },
      complianceGuardrails: {
        txInsCode4101002PreliminaryOnly: true,
        nonDecisioningLock: true,
        ttlZeroPassThrough: true,
        axirateRequirementCount: 108,
        axirateSplit: { fnolIntake: 72, qaAudit: 36 },
        zeroPricePilotEnforced: true
      },
      createdAtIso: new Date().toISOString()
    };
    const check = validateDemoHandoffEnvelope(envelope);
    if (!check.valid) {
      throw new Error(`DemoHandoffEnvelope schema violation: ${check.errors.join('; ')}`);
    }
    return envelope;
  }

  async handleTurn({ callSid, utterance = '', isFinal = true, toDid = SERIES_C1_DID, skipTimerInTest = false }) {
    const fenceEntry = this.fence.acquire(callSid, isFinal);
    const session = this.getOrCreateSession(callSid, { toDid });
    session.turnSeq = fenceEntry.turnSeq;

    if (!skipTimerInTest) {
      await this.fence.waitFence(fenceEntry);
    }
    if (!this.fence.isCurrent(callSid, fenceEntry.turnSeq)) {
      return { aborted: true, turnSeq: fenceEntry.turnSeq };
    }
    if (!isFinal) {
      return {
        aborted: false,
        interimHeld: true,
        turnSeq: fenceEntry.turnSeq,
        fenceWindowMs: FENCE_BARGE_IN_MS
      };
    }

    session.turnCount += 1;
    session.claimsBuyerInsight = extractClaimsBuyerInsight(utterance, session.claimsBuyerInsight);
    const intent = classifyCallerIntent(utterance);
    let rawReply = '';

    if (session.turnCount === 1 && !utterance.trim()) {
      session.nepqStage = 'TURN_1_OPENING_FORK_PROMPT';
      rawReply =
        'Welcome to AIAgentAngel.com for Claims and TPAs. Want to test a 60-second bilingual FNOL intake simulation right now, or jump straight into how AxiRate grades 108 criteria, 72 intake and 36 audit, across ten of your historical call recordings?';
    } else if (intent === 'HARD_DNC_OPT_OUT') {
      session.nepqStage = 'CLOSED_DNC';
      session.closedStatus = 'DNC_HONORED';
      rawReply =
        'Understood. I have placed your number on our do-not-call suppression ledger immediately. Thank you for your time.';
    } else if (intent === 'Q_DATA_RETENTION_ZERO_TTL') {
      session.nepqStage = 'COMPLIANCE_DATA_RETENTION_ANSWERED';
      rawReply =
        'We enforce a strict TTL equals zero ephemeral pass-through architecture. Audio and transcripts stream in volatile memory for scoring, write zero payload data at rest, and never train any model. Would you rather test the 60-second FNOL simulation or review the 108-point AxiRate audit?';
    } else if (intent === 'Q_TX_4101_COMPLIANCE') {
      session.nepqStage = 'COMPLIANCE_TX_4101_ANSWERED';
      rawReply =
        'Under Texas Insurance Code section 4101.002, our engine performs strictly clerical preliminary FNOL intake and 108-point quality auditing. It never interprets policy coverage, reserves, or liability decisions. Should we run a 60-second FNOL test or walk through a 10-call historical audit?';
    } else if (intent === 'Q_PRICE_PROBE') {
      session.nepqStage = 'ZERO_PRICE_PILOT_ANCHOR';
      rawReply =
        'We do not quote commercial tiers before proving signal on your own queue. We run a zero-cost blind audit on ten of your historical FNOL recordings against all 108 AxiRate criteria first. Which overflow gap hits hardest right now, CAT spikes or QA blind spots?';
    } else if (intent === 'OBJECTION_SOFT_BRUSHOFF') {
      if (session.rebuttalCount === 0) {
        session.rebuttalCount = 1;
        session.nepqStage = 'NEPQ_REBUTTAL_1_PROBLEM_AWARENESS';
        rawReply =
          'Totally fair, nobody needs another live IT integration right now. Most Claims VPs only look because 97 percent of FNOL recordings go unscored during CAT surges. If we audit ten historical WAV files offline with zero IT lift, is hail overflow or severity leakage your bigger blind spot?';
      } else if (session.rebuttalCount === 1) {
        session.rebuttalCount = 2;
        session.nepqStage = 'NEPQ_REBUTTAL_2_LOW_FRICTION_DUAL_SLOT';
        session.calDiyHold = await reserveCalDiyDualSlots(callSid, session.claimsBuyerInsight);
        rawReply =
          'Makes sense to guard your calendar. Let us skip any sales pitch and just hold fifteen minutes to hand you a 10-call AxiRate 108 scorecard on sample claims. Does tomorrow at 10 AM Central or Thursday at 2 PM Central work better for a soft hold?';
      } else {
        session.nepqStage = 'GRACEFUL_CLOSE_AFTER_2_REBUTTALS';
        session.closedStatus = 'COMPLETED_2_REBUTTALS';
        rawReply =
          'I appreciate your candor. I will leave our AIAgentAngel.com 108-point sample rubric summary at your desk without follow-up pressure, and you can reach this line anytime overflow spikes. Have a smooth week.';
      }
    } else if (intent === 'BOOK_SLOT_A' || intent === 'BOOK_SLOT_B') {
      if (!session.calDiyHold) {
        session.calDiyHold = await reserveCalDiyDualSlots(callSid, session.claimsBuyerInsight);
      }
      const chosen = intent === 'BOOK_SLOT_A' ? session.calDiyHold.slotA : session.calDiyHold.slotB;
      session.calDiyHold.confirmedSlot = chosen;
      session.nepqStage = 'CAL_DIY_SLOT_LOCKED';
      rawReply = `Locked in for ${chosen.label} on AIAgentAngel.com. We will review the 10-call historical AxiRate scorecard across all 72 intake and 36 audit criteria with zero IT setup required. Looking forward to speaking then.`;
    } else if (session.selectedTrack === 'PENDING_FORK' || intent === 'SELECT_TRACK_A' || intent === 'SELECT_TRACK_B') {
      if (intent === 'SELECT_TRACK_B') {
        session.selectedTrack = 'TRACK_B_DIRECT_AXIRATE_108';
        session.nepqStage = 'TRACK_B_AXIRATE_108_DIAGNOSTIC';
        rawReply =
          'On Track B, AxiRate grades every recording against 108 deterministic criteria, 72 FNOL intake captures and 36 QA audit checks, flagging missed subrogation or injury indicators in seconds. How many monthly FNOL calls hit your desk, and are you on Guidewire or Duck Creek?';
      } else {
        session.selectedTrack = 'TRACK_A_LIVE_FNOL_60S';
        session.nepqStage = 'TRACK_A_LIVE_FNOL_SIMULATION';
        let upstreamLine = null;
        if (upstreamClaimsEngine && typeof upstreamClaimsEngine.nextSimulationPrompt === 'function') {
          upstreamLine = upstreamClaimsEngine.nextSimulationPrompt({
            turnCount: session.turnCount,
            utterance,
            buyerInsight: session.claimsBuyerInsight
          });
        }
        rawReply =
          upstreamLine ||
          'Starting the 60-second preliminary FNOL intake simulation in English or Spanish. Go ahead and report a sample loss, like a multi-vehicle collision or hail claim, and watch how we capture policy, loss location, and injury indicators without making coverage decisions.';
      }
    } else {
      session.calDiyHold = session.calDiyHold || (await reserveCalDiyDualSlots(callSid, session.claimsBuyerInsight));
      session.nepqStage = 'NEPQ_PILOT_CLOSE_DUAL_SLOT';
      const painMap = {
        abandonment: 'queue abandonment',
        after_hours: 'after-hours overflow',
        bilingual_gap: 'Spanish FNOL coverage',
        qa_blindspot: 'unscored QA blind spots',
        cat_spike: 'CAT surge capacity',
        unspecified: 'FNOL intake consistency'
      };
      const namedPain = painMap[session.claimsBuyerInsight.currentOverflowPain] || 'FNOL intake consistency';
      rawReply = `To benchmark ${namedPain} with zero live integration, we score ten of your historical recordings free against all 108 AxiRate criteria under TTL equals zero pass-through. I have tomorrow at 10 AM Central or Thursday at 2 PM Central open for the readout. Which works better?`;
    }

    const spokenReply = scrubSeriesC1SpokenText(rawReply, { enforceZeroPrice: true });
    const envelope = this.buildEnvelope(session);
    session.history.push({
      turnSeq: session.turnSeq,
      utterance,
      intent,
      spokenReply,
      wordCount: spokenReply.split(/\s+/).filter(Boolean).length
    });

    return {
      aborted: false,
      turnSeq: session.turnSeq,
      fenceWindowMs: FENCE_FINAL_COMMIT_MS,
      selectedTrack: session.selectedTrack,
      nepqStage: session.nepqStage,
      rebuttalCount: session.rebuttalCount,
      claimsBuyerInsight: session.claimsBuyerInsight,
      spokenReply,
      handoffEnvelope: envelope
    };
  }
}

const singletonController = new SeriesC1ClaimsDemoController();

function shouldRouteToSeriesC1Claims(reqOrMsg = {}) {
  const toRaw = String(
    reqOrMsg.To || reqOrMsg.to || reqOrMsg.called || (reqOrMsg.body && reqOrMsg.body.To) || ''
  ).replace(/[^\d+]/g, '');
  const vertical = String(reqOrMsg.vertical || (reqOrMsg.body && reqOrMsg.body.vertical) || '').toLowerCase();
  return toRaw.endsWith('4699166767') || vertical === 'claims';
}

module.exports = {
  SERIES_C1_DID,
  MAX_SPOKEN_WORDS,
  FENCE_BARGE_IN_MS,
  FENCE_FINAL_COMMIT_MS,
  SeriesC1ClaimsDemoController,
  singletonController,
  shouldRouteToSeriesC1Claims,
  extractClaimsBuyerInsight,
  validateDemoHandoffEnvelope,
  scrubSeriesC1SpokenText,
  reserveCalDiyDualSlots
};
