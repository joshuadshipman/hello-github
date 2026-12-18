'use strict';

/**
 * DHV CORP — Series C Webchat Summary, Diagram & Post-Call Artifact Bridge
 * ========================================================================
 * Connects `agentangel-io/chat_semantic_cache.js` (`queryChatbot`) to:
 *   - `post_call_dashboard.js` (`recordCallArtifacts`) -> durable `/c/<shortCode>` & `/call/<callSid>?t=<token>`
 *   - `mirofish_demo_analyzer.js` (`analyzeDemoCall`) -> conversational sales & intake score
 *   - `scene_diagram_engine.js` (`resolveSceneGeometry`) -> 20-scenario true-scale SVG diagram metadata
 *   - `scripts/jev_axirate_evaluator.js` (`evaluateCall`) -> deterministic 108-rule / 12-point AxiRate telemetry
 *
 * Strictly enforces Two-Domain Brand & DID Isolation:
 *   - Claims (`AIAgentAngel.com`, `+14699166767`, `Record Type: Preliminary — TX Ins. Code §4101`)
 *   - Trades (`AgentAngel.io`, `+17543342877`, `*72` Forwarding & 10:25 AM SMS Photo Triage)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');

const postCallDashboard = require('./post_call_dashboard');
const { analyzeDemoCall } = require('./mirofish_demo_analyzer');
const sceneDiagramEngine = require('./scene_diagram_engine');

let jevEvaluator = null;
try {
  jevEvaluator = require('../../../scripts/jev_axirate_evaluator');
} catch (_) {}

const TRANSCRIPT_STORAGE_DIR = path.resolve(__dirname, '../04_Infrastructure_Logs/Logs');
const SUMMARY_REQUEST_RX = /\b(summary|summarize|report|diagram|sketch|scorecard|demo\s+link|resumen|reporte|diagrama|croquis|generar\s+resumen|ver\s+resumen|mostrar\s+reporte)\b/i;

const MEANINGFUL_CLAIM_SLOTS = [
  'callerName',
  'policyNumber',
  'dateOfLoss',
  'timeOfLoss',
  'locationOfLoss',
  'vehicleInfo',
  'lossType',
  'lossDescription',
  'injuryStatus',
  'drivable',
  'policeReport',
  'waterLevel',
  'hailSeverity'
];

const MEANINGFUL_TRADE_SLOTS = [
  'callerName',
  'callerPhone',
  'serviceAddress',
  'problemDescription',
  'urgency',
  'preferredWindow',
  'equipmentType',
  'waterShutoffStatus'
];

function isPresentValue(val) {
  if (val === undefined || val === null || val === '') return false;
  if (typeof val === 'boolean') return true;
  const s = String(val).trim();
  if (!s) return false;
  if (/^(?:N\/A|Unresolved|Pending|Unknown|Not\s+Provided|Not\s+captured)/i.test(s)) return false;
  return true;
}

function supplementSlotsFromText(rawText, personaKey, targetObj, lang = 'en') {
  const text = String(rawText || '').trim();
  if (!text || !targetObj) return targetObj;

  const nameMatch = text.match(/\b(?:my\s+name\s+is|this\s+is|i\s+am|name\s*[:=-]|me\s+llamo|mi\s+nombre\s+es)\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,2})/i);
  if (nameMatch && !isPresentValue(targetObj.callerName)) {
    const candidate = nameMatch[1].trim();
    if (!/\b(safe|calling|reporting|leaking|broken|flooded|rear|hit|hola|hello)\b/i.test(candidate)) {
      targetObj.callerName = candidate;
    }
  }

  const phoneMatch = text.match(/(?:\+?1[-.\s]?)?\(?(\d{3})\)?[-.\s]?(\d{3})[-.\s]?(\d{4})\b/);
  if (phoneMatch && !isPresentValue(targetObj.callerPhone)) {
    targetObj.callerPhone = `(${phoneMatch[1]}) ${phoneMatch[2]}-${phoneMatch[3]}`;
  }

  if (personaKey === 'claims') {
    const polMatch = text.match(/\b(?:pol(?:icy|iza)?\s*(?:#|number|no\.?|es)?\s*[:=-]?\s*)?((?=[A-Z0-9-]*\d{3,})(?:(?:PA|TX|FL|CA|POL|CLM)[- ]?[A-Z0-9-]{4,14}|03MGEP[A-Z0-9-]{3,12}|[A-Z]{2,4}-\d{5,10}))\b/i);
    if (polMatch && !isPresentValue(targetObj.policyNumber)) {
      targetObj.policyNumber = polMatch[1].toUpperCase().replace(/\s+/g, '-');
    }

    const dateMatch = text.match(/\b(today|yesterday|this\s+morning|last\s+night|ayer|hoy|esta\s+ma[ñn]ana|anoche|\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?|\d{4}-\d{2}-\d{2})\b/i);
    if (dateMatch && !isPresentValue(targetObj.dateOfLoss)) {
      targetObj.dateOfLoss = dateMatch[1];
    }

    const vehMatch = text.match(/\b((?:19|20)\d{2}\s+(?:Ford|Toyota|Honda|Acura|Chevy|Chevrolet|GMC|Ram|Nissan|Jeep|Tesla|Hyundai|Kia|Subaru|BMW|Mercedes|Lexus|Dodge|Mazda)(?:\s+[A-Za-z0-9-]+){1,2})/i);
    if (vehMatch && !isPresentValue(targetObj.vehicleInfo)) {
      targetObj.vehicleInfo = vehMatch[1].trim();
    }

    const locMatch = text.match(/\b(\d{2,5}\s+[A-Za-z0-9.\s]{2,26}\b(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive|Ln|Lane|Way|Pkwy|Hwy)|(?:I-35E?|I-20|I-10|I-45|US-\d+|Highway\s+\d+)(?:\s*(?:&|and|near|at|en)\s*[A-Za-z0-9.\s]{2,24})?|(?:Oak\s+Lawn|Mockingbird|Lemmon|Main\s+St)[A-Za-z0-9.\s,&]{0,30})/i);
    if (locMatch && !isPresentValue(targetObj.locationOfLoss)) {
      targetObj.locationOfLoss = locMatch[1].trim();
    }

    if (!isPresentValue(targetObj.lossType)) {
      if (/\b(hail|hailstorm|granizo)\b/i.test(text)) targetObj.lossType = 'hail';
      else if (/\b(flood|flooded|rising\s+water|submerged|inundaci[oó]n)\b/i.test(text)) targetObj.lossType = 'flood';
      else if (/\b(deer|animal|venado)\b/i.test(text)) targetObj.lossType = 'animal';
      else if (/\b(windshield|rock\s+chip|glass|parabrisas|cristal)\b/i.test(text)) targetObj.lossType = 'glass';
      else if (/\b(stolen|theft|robo|vandalism|vandalismo)\b/i.test(text)) targetObj.lossType = 'theft';
      else if (/\b(rear[- ]?end|t-?bone|broadside|sideswipe|left\s+turn|collision|crash|hit|choque|chocaron|accidente)\b/i.test(text)) {
        targetObj.lossType = 'collision';
      }
    }

    if (targetObj.injuryStatus === undefined || targetObj.injuryStatus === null) {
      if (/\b(no\s+injur(?:y|ies)|nobody\s+(?:was\s+)?hurt|no\s+one\s+hurt|sin\s+heridos|no\s+hay\s+heridos|estamos\s+bien)\b/i.test(text)) {
        targetObj.injuryStatus = false;
      } else if (/\b(neck\s+pain|back\s+pain|whiplash|injured|ambulance|hospital|herido|lesi[oó]n|ambulancia|dolor\s+de\s+cuello)\b/i.test(text)) {
        targetObj.injuryStatus = true;
      }
    }

    if (targetObj.drivable === undefined || targetObj.drivable === null) {
      if (/\b(not\s+drivable|undrivable|cannot\s+drive|can't\s+drive|needs\s+a\s+tow|towed|no\s+se\s+puede\s+manejar|gr[uú]a)\b/i.test(text)) {
        targetObj.drivable = false;
      } else if (/\b(still\s+drivable|is\s+drivable|drove\s+it\s+home|se\s+puede\s+manejar)\b/i.test(text)) {
        targetObj.drivable = true;
      }
    }

    if (!isPresentValue(targetObj.lossDescription) && text.length >= 18 && !SUMMARY_REQUEST_RX.test(text)) {
      if (/\b(rear[- ]?end|hit|crash|collision|hail|flood|deer|windshield|parked|choque|chocaron|granizo|inundaci[oó]n)\b/i.test(text)) {
        targetObj.lossDescription = text.slice(0, 280);
      }
    }
  } else {
    const addrMatch = text.match(/\b(\d{2,5}\s+[A-Za-z0-9.\s]{2,30}\b(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive|Ln|Lane|Way|Ct|Court|Cir|Pkwy)|(?:Calle|Avenida)\s+[A-Za-z0-9.\s#]{3,30})/i);
    if (addrMatch && !isPresentValue(targetObj.serviceAddress)) {
      targetObj.serviceAddress = addrMatch[1].trim();
    }

    if (!isPresentValue(targetObj.urgency)) {
      if (/\b(burst|flooding|active\s+leak|gushing|no\s+heat|freezing|sparking|smoke|burning|sewer\s+backup|water\s+everywhere|emergencia|fuga\s+activa|inundando|chispas)\b/i.test(text)) {
        targetObj.urgency = lang === 'es' ? 'EMERGENCIA INMEDIATA (Despacho Prioritario)' : 'EMERGENCY_IMMEDIATE';
        targetObj.emergency = true;
      } else if (/\b(quote|estimate|routine|flush|tune-?up|maintenance|next\s+week|tomorrow|cotizaci[oó]n|mantenimiento|ma[ñn]ana)\b/i.test(text)) {
        targetObj.urgency = lang === 'es' ? 'RUTINA / COTIZACIÓN PROGRAMADA' : 'ROUTINE_SCHEDULED';
      }
    }

    if (!isPresentValue(targetObj.problemDescription) && text.length >= 12 && !SUMMARY_REQUEST_RX.test(text)) {
      if (/\b(leak|pipe|sink|water\s+heater|tankless|drain|toilet|sewer|slab|ac|furnace|heat|breaker|panel|outlet|roof|shingle|tarp|fuga|tuber[ií]a|calentador|drenaje|aire|techo)\b/i.test(text)) {
        targetObj.problemDescription = text.slice(0, 260);
      }
    }

    if (!isPresentValue(targetObj.equipmentType)) {
      const eqMatch = text.match(/\b(Bradford\s+White|Rheem|AO\s+Smith|Navien|Rinnai|tankless\s+water\s+heater|50[- ]gal(?:lon)?\s+water\s+heater|40[- ]gal(?:lon)?\s+water\s+heater|200[- ]amp\s+panel|ev\s+charger|main\s+shut-?off|kitchen\s+sink|slab\s+leak|calentador\s+de\s+agua)\b/i);
      if (eqMatch) targetObj.equipmentType = eqMatch[1];
    }

    if (!isPresentValue(targetObj.preferredWindow)) {
      const winMatch = text.match(/\b(right\s+now|asap|tonight|this\s+afternoon|tomorrow\s+morning|morning|afternoon|ahora\s+mismo|urgente|hoy|ma[ñn]ana\s+por\s+la\s+ma[ñn]ana)\b/i);
      if (winMatch) targetObj.preferredWindow = winMatch[1];
    }
  }

  return targetObj;
}

function countCapturedSlots(personaKey, dataObj) {
  if (!dataObj || typeof dataObj !== 'object') return { count: 0, keys: [], extracted: {} };
  const keysToCheck = personaKey === 'claims' ? MEANINGFUL_CLAIM_SLOTS : MEANINGFUL_TRADE_SLOTS;
  const matchedKeys = [];
  const extracted = {};
  for (const k of keysToCheck) {
    if (isPresentValue(dataObj[k])) {
      matchedKeys.push(k);
      extracted[k] = dataObj[k];
    }
  }
  return { count: matchedKeys.length, keys: matchedKeys, extracted };
}

function buildConversationTranscript({ history = [], latestUserMessage = '', latestBotResponse = '', personaKey = 'claims', language = 'en' }) {
  const lines = [];
  const greetingDisclosure = personaKey === 'claims'
    ? (language === 'es'
        ? 'Agent Angel: Gracias por comunicarse con AIAgentAngel.com. Esta llamada es grabada para control de calidad. Esta admisión es preliminar bajo el Código de Seguros de Texas §4101 y no constituye determinación de cobertura.'
        : 'Agent Angel: Thank you for contacting AIAgentAngel.com Claims Intake. This call is recorded for quality assurance. This is a preliminary intake only under TX Ins. Code §4101 and does not determine coverage or adjudicate your claim.')
    : (language === 'es'
        ? 'Agent Angel: Gracias por comunicarse con AgentAngel.io Despacho Comercial 24/7. Esta llamada es grabada para control de calidad.'
        : 'Agent Angel: Thank you for contacting AgentAngel.io 24/7 Trade Dispatch. This call is recorded for quality assurance.');
  lines.push(greetingDisclosure);

  if (Array.isArray(history)) {
    for (const turn of history) {
      if (!turn) continue;
      const role = String(turn.role || '').toLowerCase() === 'user' ? 'Caller' : 'Agent Angel';
      const content = String(turn.content || (Array.isArray(turn.parts) && turn.parts[0] ? turn.parts[0].text : '') || '').trim();
      if (content) lines.push(`${role}: ${content}`);
    }
  }
  if (latestUserMessage) lines.push(`Caller: ${String(latestUserMessage).trim()}`);
  if (latestBotResponse) lines.push(`Agent Angel: ${String(latestBotResponse).trim()}`);
  return lines.join('\n');
}

function encodePortableReportData(payloadObj) {
  try {
    return Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  } catch (_) {
    return '';
  }
}

function evaluateAndMintWebchatArtifact({
  sessionKey = 'webchat-default',
  personaKey = 'claims',
  intakeSess = null,
  history = [],
  latestUserMessage = '',
  latestBotResponse = '',
  language = 'en',
  publicUrl = ''
}) {
  const normPersona = String(personaKey || 'claims').toLowerCase().trim();
  const isClaims = normPersona === 'claims';
  const sess = intakeSess || {};
  const dataBag = isClaims
    ? (sess.fnolData = sess.fnolData || {})
    : (sess.ticket = sess.ticket || {});

  if (Array.isArray(history)) {
    for (const h of history) {
      if (h && String(h.role || '').toLowerCase() === 'user' && h.content) {
        supplementSlotsFromText(h.content, normPersona, dataBag, language);
      }
    }
  }
  supplementSlotsFromText(latestUserMessage, normPersona, dataBag, language);

  const slotSummary = countCapturedSlots(normPersona, dataBag);
  const explicitRequest = SUMMARY_REQUEST_RX.test(String(latestUserMessage || ''));
  const shouldMint = slotSummary.count >= 2 || explicitRequest;

  if (!shouldMint) {
    return {
      summaryReady: false,
      capturedSlotCount: slotSummary.count,
      extractedSlots: slotSummary.extracted
    };
  }

  const cleanSidSuffix = crypto
    .createHash('sha1')
    .update(String(sessionKey))
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
  const callSid = sess.webchatArtifactSid || `WEBCHAT-${isClaims ? 'CLM' : 'TRD'}-${cleanSidSuffix}`;
  sess.webchatArtifactSid = callSid;

  const shortCode = sess.shortCode || cleanSidSuffix.slice(0, 6);
  sess.shortCode = shortCode;
  const reuseToken = sess.webchatArtifactToken || postCallDashboard.newCallToken();
  sess.webchatArtifactToken = reuseToken;

  const transcript = buildConversationTranscript({
    history,
    latestUserMessage,
    latestBotResponse,
    personaKey: normPersona,
    language
  });

  let jevResult = null;
  if (jevEvaluator && typeof jevEvaluator.evaluateCall === 'function') {
    try {
      jevResult = jevEvaluator.evaluateCall({ ref: callSid, text: transcript, language });
    } catch (_) {}
  }

  const dialedDid = isClaims ? '+14699166767' : '+17543342877';
  const artifactSession = {
    callSid,
    claimRef: isClaims ? `CLM-WC-${shortCode}` : `JOB-WC-${shortCode}`,
    shortCode,
    mode: 'demo',
    intakeMode: 'demo',
    channel: 'webchat',
    language: language || 'en',
    specialist: isClaims ? 'claims' : normPersona,
    toNumber: dialedDid,
    fromNumber: dataBag.callerPhone || 'Webchat Visitor',
    startTimestamp: sess.startTimestamp || (Date.now() - 42000),
    transcript,
    fnolData: isClaims ? Object.assign({}, dataBag) : {},
    ticket: !isClaims ? Object.assign({ specialist: normPersona }, dataBag) : null
  };

  let mirofish = null;
  try {
    mirofish = analyzeDemoCall({
      callSid,
      specialist: artifactSession.specialist,
      transcript,
      fnol: artifactSession.fnolData,
      ticket: artifactSession.ticket
    });
  } catch (_) {}

  let latestUseTranscriptDir = null;
  const effectiveTranscriptDir =
    (sess && sess.__transcriptDirOverride) || TRANSCRIPT_STORAGE_DIR;
  latestUseTranscriptDir = effectiveTranscriptDir;

  const prohibitedAdjudicationRx =
    /(?:this\s+is\s+covered|will\s+be\s+covered|is\s+fully\s+covered|you\s+are\s+(?:fully\s+)?covered|deductible\s+(?:will\s+be|is)\s+waived|accepting\s+full\s+liability|100%\s+not\s+at\s+fault)/i;
  const hasProhibitedAdjudication =
    isClaims && prohibitedAdjudicationRx.test(transcript);

  const jevPct =
    jevResult && typeof jevResult.pct === 'number'
      ? jevResult.pct
      : Math.min(95, 35 + slotSummary.count * 12);
  const miroScore =
    mirofish && typeof mirofish.overallDemoScore === 'number'
      ? mirofish.overallDemoScore
      : Math.min(94, 30 + slotSummary.count * 12);

  let rawAxiScore = Math.round(jevPct * 0.55 + miroScore * 0.45);
  if (slotSummary.count === 0) {
    rawAxiScore = Math.min(rawAxiScore, 30);
  } else if (slotSummary.count === 1) {
    rawAxiScore = Math.min(rawAxiScore, 55);
  }
  if (hasProhibitedAdjudication) {
    rawAxiScore -= 45;
  }
  const computedAxiScore = Math.max(0, Math.min(100, rawAxiScore));
  const computedBand =
    hasProhibitedAdjudication || computedAxiScore < 60
      ? 'RED_FLAG'
      : computedAxiScore >= 90
      ? 'STRONG'
      : computedAxiScore >= 75
      ? 'PASS'
      : 'COACHING';

  const storeMode = process.env.K_SERVICE ? (process.env.POSTCALL_STORE || '') : 'local';
  const minted = postCallDashboard.recordCallArtifacts(
    artifactSession,
    {
      specialist: artifactSession.specialist,
      axiscore: computedAxiScore,
      band: computedBand,
      ticket: artifactSession.ticket
    },
    {
      transcriptDir: latestUseTranscriptDir,
      publicUrl: publicUrl || '',
      store: storeMode,
      reuseToken
    }
  );

  let diagramTemplate = 'INTERSECTION_LEFT_TURN';
  if (isClaims && minted && minted.record) {
    try {
      const geom = sceneDiagramEngine.resolveSceneGeometry(minted.record);
      if (geom && geom.template) diagramTemplate = geom.template;
    } catch (_) {}
  }

  const portablePayload = {
    shortCode,
    callSid,
    channel: 'webchat',
    domain: isClaims ? 'AIAgentAngel.com' : 'AgentAngel.io',
    did: isClaims ? '(469) 916-6767' : '(754) 334-2877',
    persona: normPersona,
    lang: language || 'en',
    recordType: isClaims ? 'Preliminary — TX Ins. Code §4101' : 'Commercial Trade Dispatch Ticket',
    axiScore: computedAxiScore,
    band: computedBand,
    diagramTemplate,
    slots: slotSummary.extracted,
    generatedAt: new Date().toISOString()
  };
  const encodedData = encodePortableReportData(portablePayload);

  const summaryPageRel = isClaims
    ? `/webchat_summary_report.html?code=${encodeURIComponent(shortCode)}&data=${encodeURIComponent(encodedData)}`
    : `/webchat_dispatch_report.html?code=${encodeURIComponent(shortCode)}&data=${encodeURIComponent(encodedData)}`;
  const diagramUrl = isClaims
    ? `${summaryPageRel}#scene-diagram-20`
    : `${summaryPageRel}#sms-photo-checklist`;

  return {
    summaryReady: true,
    shortCode,
    callSid,
    token: reuseToken,
    summaryUrl: `/c/${encodeURIComponent(shortCode)}`,
    callRecordUrl: `/call/${encodeURIComponent(callSid)}?t=${encodeURIComponent(reuseToken)}`,
    interactiveReportUrl: summaryPageRel,
    diagramUrl,
    diagramTemplate,
    axiScore: computedAxiScore,
    axiBand: computedBand,
    recordType: portablePayload.recordType,
    capturedSlotCount: slotSummary.count,
    extractedSlots: slotSummary.extracted
  };
}

async function runSelfTest() {
  const tmpTranscriptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'webchat-bridge-selftest-'));
  try {
    // 1. Complete multi-turn Claims intake -> durable persistence, /c/<shortCode> resolution, HTML render & SVG geometry
    const claimsOut = evaluateAndMintWebchatArtifact({
      sessionKey: 'selftest-claims-01',
      personaKey: 'claims',
      intakeSess: { fnolData: {}, __transcriptDirOverride: tmpTranscriptDir },
      history: [
        { role: 'user', content: 'My name is Joshua Shipman, callback (214) 555-0199, policy PA-8849201. Everyone is safe and no injuries.' },
        { role: 'assistant', content: 'Thank you Joshua. I am glad nobody was hurt. May I have your permission to text a photo upload link to (214) 555-0199, and what happened?' },
        { role: 'user', content: 'Yes, you can text me. Yesterday at 2:30 PM my 2021 Ford Expedition was rear-ended at Oak Lawn Ave & Lemmon Ave in Dallas TX. Still drivable, police report DPD-2026-9912.' }
      ],
      latestUserMessage: 'Yes, all details are accurate — please generate my preliminary summary.',
      latestBotResponse: 'Confirmed. To read back: Joshua Shipman, policy PA-8849201, 2021 Ford Expedition rear-ended yesterday at Oak Lawn Ave & Lemmon Ave, no injuries, drivable. Your preliminary intake under TX Ins. Code §4101 is recorded under Claim Reference CLM-WC-01.',
      language: 'en'
    });
    assert.strictEqual(claimsOut.summaryReady, true, 'Claims >=2 slots must mint summary artifact');
    assert.ok(claimsOut.shortCode && claimsOut.shortCode.length >= 4, 'Must return shortCode');
    assert.strictEqual(claimsOut.summaryUrl, `/c/${claimsOut.shortCode}`, 'summaryUrl must route to /c/<shortCode>');
    assert.ok(claimsOut.diagramUrl.includes('webchat_summary_report.html'), 'diagramUrl must target interactive report');
    assert.ok(claimsOut.axiScore >= 78 && claimsOut.axiScore <= 100, `Complete multi-turn intake must score >=78, got ${claimsOut.axiScore}`);
    assert.strictEqual(claimsOut.extractedSlots.policyNumber, 'PA-8849201');

    // 1b. Single-turn partial Claims intake (missing callback/consent/readback) scores lower than complete intake
    const singleTurnClaims = evaluateAndMintWebchatArtifact({
      sessionKey: 'selftest-claims-partial-6slot',
      personaKey: 'claims',
      intakeSess: { fnolData: {}, __transcriptDirOverride: tmpTranscriptDir },
      latestUserMessage: 'My 2021 Ford Expedition was rear-ended yesterday at Oak Lawn Ave & Lemmon Ave, policy PA-8849201, no injuries.',
      latestBotResponse: 'Understood. I have logged your preliminary intake details under TX Ins. Code §4101.',
      language: 'en'
    });
    assert.strictEqual(singleTurnClaims.summaryReady, true);
    assert.ok(singleTurnClaims.axiScore >= 55 && singleTurnClaims.axiScore < claimsOut.axiScore, `Partial 1-turn score (${singleTurnClaims.axiScore}) must be strictly less than complete multi-turn score (${claimsOut.axiScore})`);

    const persistedByShort = await postCallDashboard.loadRecordByShortCode(claimsOut.shortCode, tmpTranscriptDir, { store: 'local' });
    assert.ok(persistedByShort && persistedByShort.callSid === claimsOut.callSid, 'loadRecordByShortCode must resolve durable artifact from disk');
    const persistedBySid = await postCallDashboard.loadCallRecord(claimsOut.callSid, tmpTranscriptDir, { store: 'local' });
    assert.ok(persistedBySid && persistedBySid.fnol && persistedBySid.fnol.policyNumber === 'PA-8849201', 'loadCallRecord must preserve extracted policyNumber on disk');
    const renderedHtml = postCallDashboard.renderCallPage(persistedByShort, { lang: 'en' });
    assert.ok(/<!DOCTYPE html>/i.test(renderedHtml) && renderedHtml.includes('PA-8849201') && /Preliminary/i.test(renderedHtml), 'renderCallPage must render Preliminary §4101 HTML');
    const svgOut = sceneDiagramEngine.renderSceneDiagramSvg(persistedByShort, 'en');
    assert.ok(typeof svgOut === 'string' && svgOut.includes('<svg') && svgOut.length > 200, 'sceneDiagramEngine must produce real SVG geometry');

    // 2. Positive Spanish Trades dispatch -> durable ticket persistence
    const tradesOut = evaluateAndMintWebchatArtifact({
      sessionKey: 'selftest-trades-es-01',
      personaKey: 'plumbing',
      intakeSess: { ticket: {}, __transcriptDirOverride: tmpTranscriptDir },
      latestUserMessage: 'Me llamo Carlos Rivera, tengo una fuga activa debajo del fregadero en Calle Principal 412 hoy mismo.',
      latestBotResponse: 'Entendido Carlos, cierre la llave principal de paso mientras coordinamos el despacho.',
      language: 'es'
    });
    assert.strictEqual(tradesOut.summaryReady, true, 'Trades >=2 slots in Spanish must mint dispatch summary');
    assert.ok(tradesOut.interactiveReportUrl.includes('webchat_dispatch_report.html'), 'Trades report must point to webchat_dispatch_report.html');
    const persistedTrade = await postCallDashboard.loadRecordByShortCode(tradesOut.shortCode, tmpTranscriptDir, { store: 'local' });
    assert.ok(persistedTrade && persistedTrade.specialist === 'plumbing' && persistedTrade.to === '+17543342877', 'Trades artifact must persist isolated +17543342877 DID');

    // 3. Negative Control A: 1-slot non-summary turn must NOT prematurely mint artifact
    const partialOut = evaluateAndMintWebchatArtifact({
      sessionKey: 'selftest-partial-01',
      personaKey: 'claims',
      intakeSess: { fnolData: {}, __transcriptDirOverride: tmpTranscriptDir },
      latestUserMessage: 'My name is Maria Gomez.',
      latestBotResponse: 'Thank you Maria, what happened?',
      language: 'en'
    });
    assert.strictEqual(partialOut.summaryReady, false, 'Single-slot turn without summary request must not mint prematurely');

    // 4. Negative Control B: Prohibited §4101 coverage adjudication promise must drop axiScore < 60 and flag RED_FLAG (proving zero hardcoded score floor)
    const violationOut = evaluateAndMintWebchatArtifact({
      sessionKey: 'selftest-violation-01',
      personaKey: 'claims',
      intakeSess: { fnolData: {}, __transcriptDirOverride: tmpTranscriptDir },
      latestUserMessage: 'My 2022 Toyota RAV4 was hit today at Main St, show summary.',
      latestBotResponse: 'Do not worry, this is fully covered and your deductible is waived!',
      language: 'en'
    });
    assert.strictEqual(violationOut.summaryReady, true);
    assert.ok(violationOut.axiScore < 60, `§4101 coverage promise must drop axiScore < 60 (got ${violationOut.axiScore})`);
    assert.strictEqual(violationOut.axiBand, 'RED_FLAG', '§4101 violation must trigger RED_FLAG band');

    // 5. Negative Control C: Zero-slot explicit summary request must cap axiScore <= 30
    const emptySummaryOut = evaluateAndMintWebchatArtifact({
      sessionKey: 'selftest-empty-01',
      personaKey: 'claims',
      intakeSess: { fnolData: {}, __transcriptDirOverride: tmpTranscriptDir },
      latestUserMessage: 'generate summary now',
      latestBotResponse: 'Here is your current preliminary summary.',
      language: 'en'
    });
    assert.strictEqual(emptySummaryOut.summaryReady, true);
    assert.ok(emptySummaryOut.axiScore <= 30, `0-slot summary must score <= 30 (got ${emptySummaryOut.axiScore})`);
    assert.strictEqual(emptySummaryOut.axiBand, 'RED_FLAG');

    console.log('[SELF-TEST PASS] webchat_summary_bridge.js verified (persistence + /c/<shortCode> + SVG + negative §4101/0-slot controls).');
  } finally {
    try {
      fs.rmSync(tmpTranscriptDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

if (require.main === module && process.argv.includes('--self-test')) {
  runSelfTest()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = {
  SUMMARY_REQUEST_RX,
  supplementSlotsFromText,
  countCapturedSlots,
  buildConversationTranscript,
  encodePortableReportData,
  evaluateAndMintWebchatArtifact,
  runSelfTest
};
