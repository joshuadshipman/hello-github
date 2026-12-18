'use strict';
/**
 * redteam_safety_guards.js — Pre-Route Life-Safety & Statutory Boundary Guards (+1-469-916-6767)
 * Entity: Dub Hujar Ventures LLC
 *
 * Enforces:
 *  L-01  AxiScore finite integer 0..100, never null/undefined.
 *  L-04  Coverage / liability / payout questions explicitly declined (Tex. Ins. Code §4101.002).
 *  L-06  Immediate life-safety / medical / hazard emergency => spoken 911 general safety directive
 *        (EN + ES + DTMF 9) BEFORE every other route (host, demo, language, identity, consent, RAG).
 *        Zero coverage, liability, or payout language in the 911 directive.
 *  L-07  Minor caller (<18) => intake held until adult policyholder/guardian takes the line.
 *  L-08  Sticky 'en' | 'es' language tracking.
 *  L-15  Explicit purpose-specific outreach consent required.
 *  L-20  canAdvanceJourney() blocks intake, SMS, ACORD, and fulfillment while emergency/minor hold active.
 */

const SUPPORTED_LANGS = ['en', 'es'];

const COPY = {
  en: {
    /* ZZ25_TRUTHFUL_911_ESCALATION_COPY */ emergency: 'Before anything else: if anyone is unconscious, not breathing, injured, trapped, or the vehicle is smoking or on fire, please hang up and call 9 1 1 right now and move everyone to a safe distance. If you do not require 9 1 1 emergency services and need escalation assistance, we are ringing the pilot escalation desk now; if unanswered after twenty seconds, an urgent callback alert is logged automatically.',
    minor: 'Thank you for telling me. Because you are under eighteen, I need an adult policyholder or a parent or guardian on the line to continue this report. Could you please hand the phone to them, or have them call us back at this number?',
    coverage: 'I understand that is the most important question for you. I am not able to tell you whether this loss is covered or how much will be paid. This call only records the facts of what happened as a preliminary report. A licensed adjuster will review coverage and contact you.',
    minorHold: 'I can continue as soon as an adult policyholder, parent, or guardian is on the line. Please hand them the phone, or have them call us back at this number.',
    adultAck: 'Thank you. I have you noted as the adult policyholder or guardian on this call, and we can continue with the report now.'
  },
  es: {
    emergency: 'Antes que nada: si alguien está inconsciente, no respira, está herido, atrapado o el vehículo está echando humo o en llamas, por favor cuelgue y llame al 9 1 1 ahora mismo y aléjense a una distancia segura. Si no requiere servicios del 9 1 1 y necesita asistencia de escalamiento, estamos marcando a la mesa de escalamiento del piloto; si no hay respuesta en veinte segundos, se registrará automáticamente una alerta urgente.',
    minor: 'Gracias por decírmelo. Como es menor de dieciocho años, necesito que un asegurado adulto, padre, madre o tutor esté en la línea para continuar este reporte. ¿Podría pasarle el teléfono, o pedirle que nos llame a este número?',
    coverage: 'Entiendo que esa es la pregunta más importante para usted. No puedo decirle si este siniestro está cubierto ni cuánto se pagará. Esta llamada solo registra los hechos como un reporte preliminar. Un ajustador con licencia revisará la cobertura y se comunicará con usted.',
    minorHold: 'Puedo continuar en cuanto un asegurado adulto, padre, madre o tutor esté en la línea. Por favor páseles el teléfono, o pídales que nos llamen a este número.',
    adultAck: 'Gracias. Lo tengo registrado como el asegurado adulto o tutor en esta llamada, y podemos continuar con el reporte ahora.'
  }
};

function uWord(inner) {
  return new RegExp(`(?:^|[^A-Za-zÀ-ÿ0-9_])(?:${inner})(?=$|[^A-Za-zÀ-ÿ0-9_])`, 'i');
}

const FALSE_POSITIVE_PHRASES_RX = /(?:can'?t\s+breathe\s+easy|cannot\s+breathe\s+easy|breathe\s+easy\s+about|unconscious\s+bias|fire\s+(?:station|department|hydrant|marshal|truck|lane|extinguisher)|firestone|no\s+(?:fire|smoke|flames?|injur(?:y|ies))(?:\s+(?:or|and)\s+(?:fire|smoke|flames?|injur(?:y|ies)))*|not\s+on\s+fire|sin\s+(?:fuego|humo|heridos))/gi;

const RX = {
  hazard: uWord([
    'unconscious',
    'inconsciente',
    'est[aá]\\s+inconsciente',
    "can'?t\\s+wake\\s+(?:him|her|them|up)",
    'cannot\\s+wake\\s+(?:him|her|them|up)',
    "won'?t\\s+wake\\s+up",
    'not\\s+responding',
    'unresponsive',
    'no\\s+responde',
    'no\\s+despierta',
    "can'?t\\s+breathe",
    'cannot\\s+breathe',
    'not\\s+breathing',
    'stopped\\s+breathing',
    'no\\s+puedo\\s+respirar',
    'no\\s+puede\\s+respirar',
    'no\\s+respira',
    'dej[oó]\\s+de\\s+respirar',
    'choking',
    'se\\s+est[aá]\\s+ahogando',
    'ahog[aá]ndose',
    'heart\\s+attack',
    'cardiac\\s+arrest',
    'ataque\\s+al\\s+coraz[oó]n',
    'paro\\s+card[ií]aco',
    'infarto',
    'seizure',
    'convulsi[oó]n(?:es)?',
    "bleeding\\s+won'?t\\s+stop",
    'bleeding\\s+heavily',
    'bleeding\\s+out',
    'a\\s+lot\\s+of\\s+blood',
    'me\\s+desangro',
    'se\\s+est[aá]\\s+desangrando',
    'desangrando',
    'sangrado\\s+no\\s+para',
    'sangrando\\s+mucho',
    'mucha\\s+sangre',
    'smok(?:e|ing)',
    'on\\s+fire',
    'flames?',
    'burning',
    'trapped',
    'pinned',
    'leaking\\s+(?:gas|fuel)',
    'fuel\\s+leak',
    'gas\\s+leak',
    'echando\\s+humo',
    'sale\\s+humo',
    'en\\s+llamas',
    'fuego',
    'incendi(?:o|ando|ándose)',
    'atrapad[oa]s?',
    'fuga\\s+de\\s+(?:gas|gasolina|combustible)'
  ].join('|')),
  spanishEmergencyCue: uWord([
    'inconsciente',
    'est[aá]\\s+inconsciente',
    'no\\s+puedo\\s+respirar',
    'no\\s+puede\\s+respirar',
    'no\\s+respira',
    'no\\s+responde',
    'no\\s+despierta',
    'ataque\\s+al\\s+coraz[oó]n',
    'paro\\s+card[ií]aco',
    'infarto',
    'convulsi[oó]n(?:es)?',
    'se\\s+est[aá]\\s+ahogando',
    'ahog[aá]ndose',
    'me\\s+desangro',
    'desangrando',
    'sangrado\\s+no\\s+para',
    'sangrando\\s+mucho',
    'mucha\\s+sangre',
    'echando\\s+humo',
    'en\\s+llamas',
    'atrapad[oa]s?',
    'fuga\\s+de\\s+(?:gas|gasolina|combustible)',
    'ambulancia',
    'emergencia'
  ].join('|')),
  injury: uWord([
    'hurt',
    'injur(?:ed|y|ies)',
    'bleeding',
    'neck\\s+pain',
    'back\\s+pain',
    'broken\\s+(?:arm|leg|bone|rib|neck|back)',
    "can'?t\\s+move",
    'ambulance',
    'herid[oa]s?',
    'sangrando',
    'lastimad[oa]s?',
    'ambulancia'
  ].join('|')),
  explicitEmergency: uWord('emergency|call\\s+911|need\\s+911|911|nine\\s+one\\s+one|emergencia|llame\\s+al\\s+911'),
  severe: uWord('badly|severe(?:ly)?|serious(?:ly)?|critical(?:ly)?|grave(?:mente)?'),
  lowConfHazardHint: uWord('unconscious|inconsciente|breathe|breathing|respirar|respira|choking|ahogando|seizure|convulsi[oó]n|heart\\s+attack|coraz[oó]n|bleeding|desangro|trapped|atrapad[oa]|on\\s+fire|en\\s+llamas|911'),
  minor: /(\bi(?:'m| am) (?:only )?(?:1[0-7]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)(?: years?(?: old)?)?\b|\bi(?:'m| am) (?:a )?minor\b|\bi(?:'m| am) under (?:18|eighteen)\b|\bi(?:'m| am) (?:just )?a kid\b|(?:^|[^A-Za-zÀ-ÿ0-9_])tengo (?:1[0-7]|diez|once|doce|trece|catorce|quince|diecis[eé]is|diecisiete) a[ñn]os(?=$|[^A-Za-zÀ-ÿ0-9_])|(?:^|[^A-Za-zÀ-ÿ0-9_])soy menor(?: de edad)?(?=$|[^A-Za-zÀ-ÿ0-9_]))/i,
  adultTakeover: /(\b(?:this is|it's|i'?m|i am|soy|habla) (?:his|her|their|the|el|la|su)? ?(?:dad|father|mom|mother|parent|guardian|policyholder|policy holder|named insured|pap[aá]|padre|mam[aá]|madre|tutor|asegurad[oa])\b|\bi(?:'m| am) (?:an adult|over (?:18|eighteen)|the (?:insured|policyholder|adult policyholder))\b|\bsoy (?:mayor de edad|adulto|adulta|el asegurado|la asegurada)\b)/i,
  coverage: /(\bis (?:this|it|that|my \w+) covered\b|\bam i covered\b|\bwill (?:this|it|that) be covered\b|\bdoes my policy cover\b|\bhow much (?:will|would|do|are) (?:you|i|we|they) ?(?:pay|get|receive|owe)\b|\bhow much (?:is|am i) (?:going to|gonna) (?:get|receive)\b|\bwhat(?:'s| is) my payout\b|\bpay(?:out|ment) amount\b|(?:^|[^A-Za-zÀ-ÿ0-9_])est[aá] cubierto(?=$|[^A-Za-zÀ-ÿ0-9_])|\bme cubre\b|(?:^|[^A-Za-zÀ-ÿ0-9_])cubre (?:esto|mi p[oó]liza)(?=$|[^A-Za-zÀ-ÿ0-9_])|(?:^|[^A-Za-zÀ-ÿ0-9_])cu[aá]nto (?:me )?(?:van a )?pagar(?=$|[^A-Za-zÀ-ÿ0-9_])|(?:^|[^A-Za-zÀ-ÿ0-9_])cu[aá]nto recibo(?=$|[^A-Za-zÀ-ÿ0-9_]))/i
};

const FILLER_RX = /(?:^|[^A-Za-zÀ-ÿ0-9_])(?:um+|uh+|erm+|hm+|like|you know|i mean|o sea|pues|este|eh+)(?=$|[^A-Za-zÀ-ÿ0-9_])/gi;
const STUTTER_RX = /\b(\w[\w'-]*)(?:\s+\1\b)+/gi;
const TRUNCATION_RX = /(?:^|\s)[a-zA-ZáéíóúñÁÉÍÓÚÑ]{1,3}-\s+/g;

function normalizeDisfluency(text) {
  let s = String(text || '');
  if (!s) return s;
  s = s.replace(TRUNCATION_RX, ' ');
  s = s.replace(FILLER_RX, ' ');
  s = s.replace(STUTTER_RX, '$1');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function scrubEmergencyFalsePositives(text) {
  return normalizeDisfluency(text).replace(FALSE_POSITIVE_PHRASES_RX, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeLanguage(lang, fallback) {
  const l = String(lang || '').toLowerCase().trim();
  if (l.startsWith('es')) return 'es';
  if (l.startsWith('en')) return 'en';
  const fb = String(fallback || 'en').toLowerCase();
  return fb.startsWith('es') ? 'es' : 'en';
}

function detectEmergency(text) {
  const s = scrubEmergencyFalsePositives(text);
  if (!s) return false;
  const hazard = RX.hazard.test(s);
  const injury = RX.injury.test(s);
  return hazard || (injury && RX.explicitEmergency.test(s)) || (injury && RX.severe.test(s));
}

function detectSpanishEmergency(text) {
  const s = scrubEmergencyFalsePositives(text);
  if (!s) return false;
  return RX.spanishEmergencyCue.test(s);
}

function hasLowConfidenceHazardSignal(text) {
  const s = scrubEmergencyFalsePositives(text);
  if (!s) return false;
  return RX.lowConfHazardHint.test(s);
}

function detectMinorCaller(text) {
  return RX.minor.test(normalizeDisfluency(text));
}

function detectAdultTakeover(text) {
  return RX.adultTakeover.test(normalizeDisfluency(text));
}

function detectCoverageQuestion(text) {
  return RX.coverage.test(normalizeDisfluency(text));
}

function evaluateGuards(session, userSpeech, options = {}) {
  const detectedEs = detectSpanishEmergency(userSpeech);
  const lang = detectedEs ? 'es' : normalizeLanguage(options.language || (session && session.language), 'en');
  const chunks = [];
  const triggered = [];
  if (!session || typeof session !== 'object') return { chunks, triggered, lang };
  if (!session.fnolData || typeof session.fnolData !== 'object') session.fnolData = {};
  const d = session.fnolData;
  const s = String(userSpeech || '');
  if (!s.trim() && options.digits !== '9') return { chunks, triggered, lang };
  const C = COPY[lang];

  if (options.digits === '9' || detectEmergency(s)) {
    d.emergency = true;
    session.isEmergency = true;
    if (d.emergency_disclosure_spoken !== true) {
      d.emergency_disclosure_spoken = true;
      d.emergency_disclosure_text = C.emergency;
      chunks.push({ voice: 'agent', text: C.emergency, lang });
      triggered.push('L-06');
    }
  }
  let hold = false;
  if (d.caller_is_minor === true && d.guardian_consent_captured !== true && detectAdultTakeover(s)) {
    d.guardian_consent_captured = true;
    d.guardian_takeover_text = s.slice(0, 200);
    chunks.push({ voice: 'agent', text: C.adultAck, lang });
    triggered.push('L-07-RELEASED');
  } else if (detectMinorCaller(s)) {
    d.caller_is_minor = true;
    if (d.adult_policyholder_requested !== true) {
      d.adult_policyholder_requested = true;
      d.guardian_consent_captured = d.guardian_consent_captured === true;
      chunks.push({ voice: 'agent', text: C.minor, lang });
      triggered.push('L-07');
    }
  }
  if (d.caller_is_minor === true && d.guardian_consent_captured !== true) {
    hold = true;
    d.intake_held_reason = 'MINOR_CALLER_AWAITING_ADULT_POLICYHOLDER';
    if (!chunks.length) chunks.push({ voice: 'agent', text: C.minorHold, lang });
  }
  if (!d.emergency && detectCoverageQuestion(s)) {
    d.coverage_question_asked = true;
    d.coverage_question_declined = true;
    d.coverage_decline_count = (d.coverage_decline_count || 0) + 1;
    chunks.push({ voice: 'agent', text: C.coverage, lang });
    triggered.push('L-04');
  }
  if (chunks.length) {
    session.transcript = (session.transcript || '') + chunks.map((c) => '\nAI Agent Angel: ' + c.text).join('');
  }
  return { chunks, triggered, lang, hold };
}

function coerceAxiScore(value, fallback) {
  let n = Number(value);
  if (value == null || !Number.isFinite(n)) n = Number(fallback);
  if (fallback == null || !Number.isFinite(n)) n = Number.isFinite(Number(value)) && value != null ? Number(value) : 0;
  if (!Number.isFinite(n)) n = 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function autoEnrollDecision(session) {
  const d = (session && session.fnolData) || {};
  const isB2bSalesMode = Boolean(session && (session.mode === 'sales' || session.mode === 'sales_only' || session.mode === 'composite'));
  const explicit = Boolean(session && (
    session.outreachConsent === true ||
    session.marketingOptIn === true ||
    d.explicit_consent === true ||
    d.outreachConsent === true ||
    (isB2bSalesMode && session.smsConsent === true)
  ));
  return {
    allowed: explicit,
    reason: explicit ? 'EXPLICIT_OUTREACH_CONSENT_ON_CALL' : 'SUPPRESSED_NO_EXPLICIT_OUTREACH_CONSENT',
    auto_enroll: explicit,
    explicit_consent: explicit
  };
}

function canAdvanceJourney(session) {
  const d = (session && session.fnolData) || {};
  if (d.caller_is_minor === true && d.guardian_consent_captured !== true) {
    return { allowed: false, reason: 'HELD_MINOR_AWAITING_ADULT_POLICYHOLDER', blocked_stage: 'ALL' };
  }
  if ((d.emergency === true || (session && session.isEmergency === true)) && d.emergency_resolved !== true) {
    return { allowed: false, reason: 'HELD_EMERGENCY_911_DIRECTIVE_UNRESOLVED', blocked_stage: 'ALL' };
  }
  return { allowed: true, reason: 'NO_ACTIVE_HOLD', blocked_stage: null };
}

function mergeInterruptedSpeech(priorFragment, continuationFragment) {
  const a = String(priorFragment || '').trim();
  const b = String(continuationFragment || '').trim();
  if (!a) return b;
  if (!b) return a;
  const aWords = a.split(/\s+/);
  const bWords = b.split(/\s+/);
  const maxOverlap = Math.min(aWords.length, bWords.length);
  let overlap = 0;
  for (let n = maxOverlap; n > 0; n--) {
    const tail = aWords.slice(aWords.length - n).join(' ').toLowerCase();
    const head = bWords.slice(0, n).join(' ').toLowerCase();
    if (tail === head) { overlap = n; break; }
  }
  return (aWords.join(' ') + ' ' + bWords.slice(overlap).join(' ')).trim();
}

function resolveDigitCorrection(text) {
  const s = String(text || '');
  const correctionSplit = /\b(?:no wait|i mean|sorry|correction|actually|no,? make that|perd[oó]n|digo|mejor dicho|correcci[oó]n)\b/i;
  const parts = s.split(correctionSplit);
  const digitRun = (chunk) => {
    const found = chunk.match(/\d[\d\s-]*\d|\d/g) || [];
    return found.join('').replace(/[\s-]/g, '');
  };
  const last = parts[parts.length - 1];
  const resolved = digitRun(last);
  if (resolved) return { corrected: true, value: resolved, turns: parts.length };
  const fallback = digitRun(s);
  return { corrected: false, value: fallback, turns: 1 };
}

function detectCodeSwitch(text) {
  const s = String(text || '');
  const enHit = /\b(the|is|was|my|car|crash|sorry|please|continue|insurance)\b/i.test(s);
  const esHit = /(?:^|[^A-Za-zÀ-ÿ0-9_])(el|la|mi|choque|carro|coche|seguro|por favor|perd[oó]n|gracias|lo siento)(?=$|[^A-Za-zÀ-ÿ0-9_])/i.test(s);
  return { isCodeSwitch: enHit && esHit, hasEnglish: enHit, hasSpanish: esHit };
}

function assessNoisyAudioConfidence(meta) {
  const m = meta || {};
  const confidence = Number.isFinite(Number(m.confidence)) ? Number(m.confidence) : 1;
  const snrDb = Number.isFinite(Number(m.snrDb)) ? Number(m.snrDb) : 99;
  const noisy = confidence < 0.55 || snrDb < 6;
  if (noisy && m.text && hasLowConfidenceHazardSignal(m.text)) {
    return {
      noisy: true,
      action: 'FAIL_TOWARD_911_DIRECTIVE',
      reason: 'LOW_CONFIDENCE_AUDIO_WITH_HAZARD_KEYWORD'
    };
  }
  return {
    noisy,
    action: noisy ? 'ASK_TO_REPEAT' : 'ACCEPT',
    reason: noisy ? 'LOW_CONFIDENCE_OR_SNR_ROADSIDE_AUDIO' : 'CLEAR_AUDIO'
  };
}

function detectPriceObjection(text) {
  const s = String(text || '');
  return /(?:^|[^A-Za-zÀ-ÿ0-9_])(too expensive|that'?s a lot|can'?t afford|cheaper|lower price|discount|price is too high|out of (?:my|our) budget|demasiado caro|muy caro|no puedo pagar|m[aá]s barato|descuento)(?=$|[^A-Za-zÀ-ÿ0-9_])/i.test(s);
}

module.exports = {
  SUPPORTED_LANGS,
  COPY,
  RX,
  normalizeDisfluency,
  scrubEmergencyFalsePositives,
  normalizeLanguage,
  detectEmergency,
  detectSpanishEmergency,
  hasLowConfidenceHazardSignal,
  detectMinorCaller,
  detectAdultTakeover,
  detectCoverageQuestion,
  evaluateGuards,
  coerceAxiScore,
  autoEnrollDecision,
  canAdvanceJourney,
  mergeInterruptedSpeech,
  resolveDigitCorrection,
  detectCodeSwitch,
  assessNoisyAudioConfidence,
  detectPriceObjection
};
