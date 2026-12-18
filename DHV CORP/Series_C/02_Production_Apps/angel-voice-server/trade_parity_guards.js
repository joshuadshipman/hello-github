'use strict';
/**
 * trade_parity_guards.js — Claims-bot behaviours ported to the trade specialists
 * (plumbing, hvac, roofing). CLAIMS_TO_SPECIALIST_PARITY 2026-12-02.
 *
 * Pure functions + l10n tables. No I/O, no network. Consumed by specialist_engines.js.
 * Claims reference points: LOSS_TYPE_FLOWS / LT_QUESTION_KEYS (issue-type question sets),
 * canReopenNarrative (narrative reopen), consecutiveReasks ladder, linkNotReceivedRegex,
 * sanitizeSlotValue, normalizeClaimsAsrSpeech, redactPII, correction handling.
 */

const GUARDED = new Set(['plumbing', 'hvac', 'roofing']);
const isGuarded = (specialist) => GUARDED.has(specialist);

// ---------------------------------------------------------------------------
// Issue-type lock-in (ranked). Higher severity may upgrade; explicit correction may replace.
// ---------------------------------------------------------------------------
const CATEGORY_RANK = {
  plumbing: {
    GAS_WATER_HEATER_HAZARD: 100, SEWER_MAIN_BACKUP: 90, BURST_PIPE_ACTIVE_LEAK: 80, SLAB_LEAK: 70,
    WATER_HEATER_REPAIR_REPLACE: 50, DRAIN_TOILET_CLOG: 40, EXTERIOR_HOSE_BIB_PRV: 30,
    FIXTURE_FAUCET_DISPOSAL: 20, MAINTENANCE_FLUSH: 10
  },
  hvac: {
    GAS_CO_HAZARD: 100, NO_HEAT: 80, NO_COOL: 70, AC_FREEZE_OR_LEAK: 60, NOISE_OR_SMELL: 45,
    THERMOSTAT_CONTROLS: 30, MAINTENANCE_TUNEUP: 10
  },
  roofing: {
    STRUCTURAL_OR_TREE: 100, ACTIVE_LEAK: 80, STORM_DAMAGE: 70, SHINGLE_REPAIR: 40,
    GUTTER_OR_FLASHING: 30, INSPECTION_ESTIMATE: 20
  }
};
const CORRECTION_RX = /\b(?:actually|wait|no\s+wait|sorry|i\s+meant|i\s+mean|scratch\s+that|correction|en\s+realidad|perd[oó]n|quise\s+decir|mejor\s+dicho)\b/i;

function lockCategory(specialist, existing, detected, utterance) {
  if (!detected) return existing || null;
  if (!existing || existing === detected) return detected;
  const rank = CATEGORY_RANK[specialist] || {};
  if ((rank[detected] || 0) > (rank[existing] || 0)) return detected;
  if (utterance && CORRECTION_RX.test(utterance)) return detected;
  return existing;
}

function classifyHvacCategory(text, existing) {
  if (!text || typeof text !== 'string') return existing || null;
  if (/\b(gas\s+(?:smell|leak|odor)|smell\s+gas|carbon\s+monoxide|co\s+alarm|monoxide|olor\s+a\s+gas|mon[óo]xido)\b/i.test(text)) return 'GAS_CO_HAZARD';
  if (/\b(no\s+heat|heat(?:er|ing)?\s+(?:is\s+)?(?:out|not\s+working|broken|dead)|furnace\s+(?:is\s+)?(?:out|not|won'?t|broken|dead)|pilot\s+light|sin\s+calefacci[óo]n|no\s+tengo\s+calefacci[óo]n)\b/i.test(text)) return 'NO_HEAT';
  if (/\b(no\s+(?:cool(?:ing)?|air|a\/?c)|a\/?c\s+(?:is\s+)?(?:out|not|broken|down|dead|won'?t)|air\s+condition\w*\s+(?:is\s+)?(?:out|not|broken|down)|blowing\s+(?:warm|hot)|not\s+cooling|sin\s+aire|no\s+enfr[ií]a)\b/i.test(text)) return 'NO_COOL';
  if (/\b(frozen|freez(?:e|ing)\s+up|ice\s+on|condensate|drain\s+line|water\s+(?:leak\w*|dripping)\s+(?:from|at)\s+(?:the\s+)?(?:ac|air|unit|coil)|se\s+congel[óo]|gotea)\b/i.test(text)) return 'AC_FREEZE_OR_LEAK';
  if (/\b(noise|noisy|grinding|banging|rattl\w*|squeal\w*|buzz\w*|burning\s+smell|smells?\s+(?:like\s+)?burn\w*|ruido|huele\s+a\s+quemado)\b/i.test(text)) return 'NOISE_OR_SMELL';
  if (/\b(thermostat|termostato|blank\s+screen)\b/i.test(text)) return 'THERMOSTAT_CONTROLS';
  if (/\b(tune-?up|maintenance|filter|inspection|mantenimiento|servicio\s+anual)\b/i.test(text)) return 'MAINTENANCE_TUNEUP';
  return existing || null;
}

function classifyRoofingCategory(text, existing) {
  if (!text || typeof text !== 'string') return existing || null;
  if (/\b(tree\s+(?:fell|on|through|came|landed)|collaps\w*|caved|hole\s+in\s+(?:the\s+|my\s+)?roof|[áa]rbol\s+(?:cay[óo]|encima)|colapso|agujero)\b/i.test(text)) return 'STRUCTURAL_OR_TREE';
  if (/\b(leak(?:ing)?\s+(?:now|right\s+now|into|through|in)|dripping|water\s+(?:is\s+)?(?:coming|pouring)|active\s+leak|gotera|se\s+est[aá]\s+metiendo|ceiling\s+stain)\b/i.test(text)) return 'ACTIVE_LEAK';
  if (/\b(storm|hail|wind(?:storm)?|tore|torn|missing\s+shingles|blown\s+off|granizo|tormenta|viento)\b/i.test(text)) return 'STORM_DAMAGE';
  if (/\b(shingles?|tiles?|ridge|vent\s+boot|teja|repair)\b/i.test(text)) return 'SHINGLE_REPAIR';
  if (/\b(gutter|downspout|flashing|canaleta)\b/i.test(text)) return 'GUTTER_OR_FLASHING';
  if (/\b(inspection|estimate|quote|replace(?:ment)?|new\s+roof|insurance|cotizaci[óo]n|inspecci[óo]n)\b/i.test(text)) return 'INSPECTION_ESTIMATE';
  return existing || null;
}

// Generic entry: plumbing classifier is injected (it lives in specialist_engines.js).
function classifyCategory(specialist, text, existing, plumbingClassifier) {
  if (specialist === 'plumbing') return plumbingClassifier ? plumbingClassifier(text, existing) : (existing || null);
  if (specialist === 'hvac') return classifyHvacCategory(text, existing);
  if (specialist === 'roofing') return classifyRoofingCategory(text, existing);
  return existing || null;
}

// ---------------------------------------------------------------------------
// Slot sanitation + PII redaction
// ---------------------------------------------------------------------------
function sanitizeSlotValue(val) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/<[^>]*>/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

function redactPII(text) {
  if (text === null || text === undefined) return '';
  let out = String(text);
  out = out.replace(/\b(?:\d{4}[-\s]){3}\d{4}\b/g, '[REDACTED-CARD]');
  out = out.replace(/\b\d{16}\b/g, '[REDACTED-CARD]');
  out = out.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED-SSN]');
  out = out.replace(/(\b(?:ssn|social\s+security(?:\s+number)?)\s*(?:is|#|:)?\s*)\b\d{3}[-\s]?\d{2}[-\s]?\d{4}\b/gi, '$1[REDACTED-SSN]');
  out = out.replace(/(\b(?:routing|aba)\s*(?:number|num|no\.?|#|:)?\s*)\b\d{9}\b/gi, '$1[REDACTED-ROUTING]');
  out = out.replace(/(\b(?:account|acct|checking|savings|bank\s+account)\s*(?:number|num|no\.?|#|:)?\s*)\b[A-Z0-9-]{6,17}\b/gi, '$1[REDACTED-ACCOUNT]');
  return out;
}

// ---------------------------------------------------------------------------
// Link-not-received interceptor
// ---------------------------------------------------------------------------
const LINK_NOT_RECEIVED_RX = /\b(?:(?:didn'?t|never)\s+(?:get|got|gotten|receive|received)\s+(?:a\s+|the\s+|my\s+|any\s+)?(?:link|text|message)|haven'?t\s+(?:got|gotten|received)\s+(?:a\s+|the\s+|my\s+|any\s+)?(?:link|text|message)|no\s+(?:link|text)\s+(?:came|arrived|yet)|resend\s+(?:the\s+)?(?:link|text)|send\s+(?:the\s+)?(?:link|text)\s+again|no\s+(?:me\s+)?(?:lleg[oó]|ha\s+llegado)\s+(?:el\s+)?(?:enlace|mensaje|texto)|no\s+recib[ií]\s+(?:el\s+)?(?:enlace|mensaje|texto))\b/i;

function resendText(lang, noun, reAsk) {
  return (lang === 'es'
    ? `Disculpe — le acabo de reenviar el enlace seguro de ${noun} a su teléfono. Puede tardar unos segundos.`
    : `Sorry about that — I've just resent your secure ${noun} link to your phone. It can take a few seconds to arrive.`) + (reAsk || '');
}

// ---------------------------------------------------------------------------
// Bounded re-ask ladder
// ---------------------------------------------------------------------------
function reaskLead(lang, n, isSilence) {
  if (isSilence) {
    return n === 1 ? (lang === 'es' ? 'Tómese su tiempo. ' : 'Take your time. ')
      : (lang === 'es' ? 'Sigo aquí cuando esté listo. ' : "I'm still here whenever you're ready. ");
  }
  if (n === 1) return lang === 'es' ? 'No le escuché con claridad. ' : "I didn't quite hear that. ";
  if (n === 2) return lang === 'es' ? 'Perdone, no alcancé a oírlo. ' : 'Sorry, I missed that. ';
  return lang === 'es' ? 'Tengo un poco de dificultad para escucharle. ' : "I'm having a little trouble hearing you. ";
}
const REASK_PIVOT_AT = 3;
function pivotText(lang, noun) {
  return lang === 'es'
    ? `Parece que tengo dificultad para escucharle con claridad por la línea. Puedo enviarle un enlace seguro por texto para completar su solicitud de ${noun} en línea, y nuestro equipo de guardia también puede devolverle la llamada. Diga "sí" para recibir el enlace, o continúe cuando guste.`
    : `I seem to be having trouble hearing you clearly over the line. I can text you a secure link to finish your ${noun} request online, and our on-call team can also call you back. Say yes if you would like the link, or just keep going whenever you're ready.`;
}

// ---------------------------------------------------------------------------
// Trade-specific ASR normalization (plumbing additionally uses plumbing_intake_engine's)
// ---------------------------------------------------------------------------
const ASR_FIXES = {
  hvac: [
    [/\b(?:age|h)\s*vac\b/gi, 'HVAC'], [/\bhvc\b/gi, 'HVAC'], [/\bthermo\s+stat\b/gi, 'thermostat'],
    [/\bfurnish\b/gi, 'furnace'], [/\ba\s+c\s+unit\b/gi, 'AC unit'], [/\bcompress\s+or\b/gi, 'compressor']
  ],
  roofing: [
    [/\broof\s+(?:lick|leek|league)\b/gi, 'roof leak'], [/\bflash\s+ing\b/gi, 'flashing'],
    [/\bshingle\s+s\b/gi, 'shingles'], [/\bgutter\s+s\b/gi, 'gutters'], [/\brow\s+f\b/gi, 'roof']
  ]
};
function normalizeTradeSpeech(specialist, raw) {
  if (!raw || typeof raw !== 'string') return raw;
  let s = raw.replace(/\b(uh+|um+|er+|ah+|you\s+know)\b/gi, ' ').replace(/\[(?:noise|static|cough|background|inaudible)\]/gi, ' ').replace(/\s{2,}/g, ' ').trim();
  for (const [rx, rep] of (ASR_FIXES[specialist] || [])) s = s.replace(rx, rep);
  return s || raw;
}

// ---------------------------------------------------------------------------
// Spoken correction ("124 Oak St, wait no, 142 Oak St") — wraps plumbing_intake_engine.resolveSpokenCorrection
// Returns { speech, corrected, safetyTriage } ; never loses a stated life-safety hazard.
// ---------------------------------------------------------------------------
function applySpokenCorrection(resolver, userSpeech, lang, currentField) {
  if (typeof resolver !== 'function' || !userSpeech || currentField === 'summaryConfirm') return { speech: userSpeech, corrected: false, safetyTriage: null };
  const r = resolver(userSpeech, lang);
  if (!r || !r.corrected) return { speech: userSpeech, corrected: false, safetyTriage: r && r.safetyTriage || null };
  let speech = r.finalValue || userSpeech;
  if (currentField === 'serviceAddress' && r.preservedAddress && !/\d/.test(speech)) speech = r.preservedAddress;
  return { speech, corrected: true, safetyTriage: r.safetyTriage || null, original: r.original };
}

// ---------------------------------------------------------------------------
// Narrative reopen (Claims canReopenNarrative): category still unknown, no hazard, not locked, once only.
// ---------------------------------------------------------------------------
function canReopenNarrative(session) {
  const t = session.ticket || {};
  return !t.issueCategory && !t.emergency && !t.lifeSafetyTriage && !session.narrativeLocked && !session.narrativeReopened;
}
const NARRATIVE_REOPEN = {
  plumbing: {
    en: "I want to send the right plumber — could you tell me a little more about what's happening, for example where the water is showing up or which fixture is involved?",
    es: 'Quiero enviar al plomero correcto — ¿podría contarme un poco más de lo que sucede, por ejemplo dónde aparece el agua o qué accesorio está involucrado?'
  },
  hvac: {
    en: "I want to send the right technician — could you tell me a little more, for example whether it's your heating or your cooling, and what it's doing?",
    es: 'Quiero enviar al técnico correcto — ¿podría contarme un poco más, por ejemplo si es la calefacción o el aire acondicionado y qué está haciendo?'
  },
  roofing: {
    en: "I want to send the right crew — could you tell me a little more, for example whether you see water coming inside or damage on the roof itself?",
    es: 'Quiero enviar al equipo correcto — ¿podría contarme un poco más, por ejemplo si ve agua entrando o daño en el techo mismo?'
  }
};

// ---------------------------------------------------------------------------
// Per-issue-type question sets (Claims LOSS_TYPE_FLOWS / LT_QUESTION_KEYS). Plumbing only.
// Each question has skipIf: if the caller already said it in the problem narrative, never re-ask.
// Gas smell is a life-safety hazard: NO questions, immediate human escalation path.
// ---------------------------------------------------------------------------
const ISSUE_SETS = {
  plumbing: {
    BURST_PIPE_ACTIVE_LEAK: [
      { field: 'waterStillRunning', skipIf: /\b(shut\s*(?:it\s+)?off|turned\s+(?:it|the\s+water)\s+off|water\s+is\s+off|stopped\s+running|cerr[eé]\s+la\s+llave)\b/i,
        en: 'Is the water still running right now, and were you able to reach the shut-off valve?',
        es: '¿El agua sigue corriendo ahora mismo y pudo llegar a la llave de cierre?' },
      { field: 'affectedArea', skipIf: /\b(kitchen|bath(?:room)?|garage|ceiling|basement|yard|laundry|sink|cocina|ba[ñn]o|garaje|techo|s[óo]tano|patio)\b/i,
        en: 'Which room or area is affected, so I can note it for the plumber?',
        es: '¿Qué cuarto o área está afectada, para anotarlo para el plomero?' }
    ],
    WATER_HEATER_REPAIR_REPLACE: [
      { field: 'heaterFuelType', skipIf: /\b(gas|electric|tankless|el[eé]ctric)\w*\b/i,
        en: 'Is the water heater gas or electric, and is it a tank or a tankless unit?',
        es: '¿El calentador de agua es de gas o eléctrico, y es de tanque o sin tanque?' },
      { field: 'heaterSymptom', skipIf: /\b(leak\w*|no\s+hot|lukewarm|fuga|sin\s+agua\s+caliente)\b/i,
        en: 'Is it leaking from the unit, or is the problem that you are not getting hot water?',
        es: '¿Está goteando la unidad, o el problema es que no sale agua caliente?' }
    ],
    NO_HOT_WATER: [
      { field: 'heaterFuelType', skipIf: /\b(gas|electric|tankless|el[eé]ctric)\w*\b/i,
        en: 'Is the water heater gas or electric, and is it a tank or a tankless unit?',
        es: '¿El calentador de agua es de gas o eléctrico, y es de tanque o sin tanque?' },
      { field: 'noHotWaterScope', skipIf: /\b(every|all\s+(?:the\s+)?faucets?|just\s+one|only\s+one|sudden\w*|gradual\w*|todos|solo\s+uno)\b/i,
        en: 'Is the hot water out at every faucet or just one, and did it stop suddenly or gradually?',
        es: '¿Falta el agua caliente en todos los grifos o solo en uno, y se fue de repente o poco a poco?' }
    ],
    DRAIN_TOILET_CLOG: [
      { field: 'clogScope', skipIf: /\b(one\s+(?:fixture|drain|sink|toilet)|several|multiple|all\s+(?:the\s+)?drains|only|backing\s+up|overflow\w*|todos|varios|solo)\b/i,
        en: 'Is it just one fixture or several drains, and is any water backing up or overflowing?',
        es: '¿Es solo un accesorio o varios desagües, y está retrocediendo o desbordándose agua?' }
    ],
    SEWER_MAIN_BACKUP: [
      { field: 'sewerLocation', skipIf: /\b(tub|shower|floor\s+drain|toilet|bathtub|ba[ñn]era|regadera|inodoro)\b/i,
        en: 'Which drain or tub is the sewage coming up from, and is it inside the house?',
        es: '¿De qué desagüe o bañera está saliendo el agua negra, y es dentro de la casa?' },
      { field: 'fixturesStopped', skipIf: /\b(stopped\s+using|not\s+using|no\s+estoy\s+usando)\b/i,
        en: 'Have you stopped using the toilets, sinks, and washing machine since it started?',
        es: '¿Dejó de usar los inodoros, lavabos y la lavadora desde que empezó?' }
    ]
    // GAS_WATER_HEATER_HAZARD intentionally absent: life-safety transfer, zero extra questions.
  }
};
const NO_HOT_WATER_RX = /\b(no\s+hot\s+water|lukewarm|only\s+cold|cold\s+water\s+only|sin\s+agua\s+caliente)\b/i;

function deriveIssueKey(specialist, category, text) {
  if (specialist === 'plumbing' && category === 'WATER_HEATER_REPAIR_REPLACE' && NO_HOT_WATER_RX.test(text || '')) return 'NO_HOT_WATER';
  return category;
}

// Returns [{field, q}] to splice into the session flow, plus l10n additions registered by installL10n.
function planIssueQuestions(specialist, category, text, ticket) {
  const key = deriveIssueKey(specialist, category, text);
  const set = (ISSUE_SETS[specialist] || {})[key];
  if (!set) return { key, steps: [] };
  const steps = set
    .filter(q => !(q.skipIf && q.skipIf.test(text || '')) && !(ticket && ticket[q.field]))
    .map(q => ({ field: q.field, q: 'qIssue_' + q.field }));
  return { key, steps };
}

function installL10n(SPECIALISTS) {
  for (const sp of Object.keys(NARRATIVE_REOPEN)) {
    const l = SPECIALISTS[sp] && SPECIALISTS[sp].l10n;
    if (!l) continue;
    for (const lang of ['en', 'es']) { if (l[lang]) l[lang].qNarrativeReopen = NARRATIVE_REOPEN[sp][lang]; }
  }
  for (const sp of Object.keys(ISSUE_SETS)) {
    const l = SPECIALISTS[sp] && SPECIALISTS[sp].l10n;
    if (!l) continue;
    for (const set of Object.values(ISSUE_SETS[sp])) {
      for (const q of set) for (const lang of ['en', 'es']) { if (l[lang]) l[lang]['qIssue_' + q.field] = q[lang]; }
    }
  }
}

// ---------------------------------------------------------------------------
// PLUMBING-VOICE-DEFECTS-2026-12-03 (JD real calls CA712d52 et al.)
//  1. captured slots (name/company) are never re-asked          -> stripCapturedSlotAsks, extractTradeCompany
//  2. short / low-confidence names are spelled back before use  -> needsNameSpellBack, spellBackPrompt
//  3. acknowledgements rotate and reflect the caller's content   -> pickAck
//  4. the day is never dropped from a stored time window         -> extractWindowPhrase, mergeWindowDay
// Pure functions, no I/O.
// ---------------------------------------------------------------------------
function _flag(v) { return Boolean(v && String(v).trim()); }

// Remove / narrow any question that asks for a slot that is already captured.
// ctx: { name, company, lang }. Returns { text, changed }.
function stripCapturedSlotAsks(text, ctx) {
  const hasName = _flag(ctx && ctx.name), hasCompany = _flag(ctx && ctx.company);
  if (!text || (!hasName && !hasCompany)) return { text, changed: false };
  const es = Boolean(ctx && ctx.lang === 'es');
  const before = String(text);
  let out = before;
  const ncEn = "(?:what(?:'s| is)\\s+)?your\\s+name(?:\\s*,\\s*(?:position|role)\\s*,?)?\\s+and\\s+(?:the\\s+name\\s+of\\s+)?(?:your\\s+)?(?:plumbing\\s+)?(?:company|business|organization)(?:\\s+name)?|name\\s+and\\s+(?:the\\s+)?company(?:\\s+name)?";
  const ncEs = "cu[a\u00e1]l\\s+es\\s+su\\s+nombre\\s+y\\s+(?:el\\s+nombre\\s+de\\s+)?(?:su\\s+)?(?:empresa(?:\\s+de\\s+plomer[i\u00ed]a)?|negocio)|nombre\\s+y\\s+(?:el\\s+nombre\\s+de\\s+)?(?:su\\s+)?empresa";
  const nEn = "(?:what(?:'s| is)\\s+)?your\\s+(?:first\\s+and\\s+last\\s+)?name";
  const nEs = "cu[a\u00e1]l\\s+es\\s+su\\s+nombre(?:\\s+y\\s+apellido)?";
  const nc = es ? ncEs : ncEn, n = es ? nEs : nEn;
  const sentenceHas = (sn, src) => new RegExp('\\b(?:' + src + ')', 'i').test(sn);
  const KEEP_RX = /\b(?:scenario|burst|leak|question|pregunta|escenario|duda)\b/i;
  if (hasName && hasCompany) {
    // "when you're ready, what is your name and company, or what else ...?" -> drop the clause up to the "or"
    out = out.replace(new RegExp('\\b(?:' + nc + ')\\s*,?\\s*(?:or|o)\\s+', 'ig'), '');
    // "... or share your name and company to get started."
    out = out.replace(/\s*,?\s*(?:or\s+(?:share|give|tell)\s+(?:me\s+|us\s+)?your\s+name\s+and\s+company|o\s+comparta\s+su\s+nombre\s+y\s+empresa)[^.?!]*/ig, '');
    out = out.split(/(?<=[.?!])\s+/).filter(sn => !sentenceHas(sn, nc) || KEEP_RX.test(sn)).join(' ');
  } else if (hasName && !hasCompany) {
    out = out.replace(new RegExp('\\b(?:' + nc + ')', 'ig'), es ? 'cu\u00e1l es el nombre de su empresa' : 'what is the name of your plumbing company');
  } else if (!hasName && hasCompany) {
    out = out.replace(new RegExp('\\b(?:' + nc + ')', 'ig'), es ? 'cu\u00e1l es su nombre' : 'what is your name');
  }
  if (hasName) {
    out = out.split(/(?<=[.?!])\s+/).filter(sn => !sentenceHas(sn, n) || /\b(?:company|empresa)\b/i.test(sn) || KEEP_RX.test(sn)).join(' ');
  }
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.?!])/g, '$1').replace(/^[\s,]+/, '').trim();
  return { text: out, changed: out !== before };
}

// Company spoken in a later clause ("JD.  Shipman's Plumbing.") - the host's extractCompany() only reads the first clause.
function extractTradeCompany(speech) {
  if (!speech || typeof speech !== 'string') return null;
  const m = speech.match(/\b((?:[A-Z][\w'\u2019&-]*|\d+)(?:\s+(?:[A-Z][\w'\u2019&-]*|&))*\s+(?:Plumbing|Plumbers|Plomer[i\u00ed]a|Mechanical|Rooter|Drain|Pipe|Water|Services|Heating|Contractors|Construction|Co\.?|LLC|Inc\.?))\b/);
  if (!m) return null;
  const c = m[1].replace(/^(?:and|my|the|a|an|with|from|at|its|it's|i'?m|this\s+is)\s+/i, '').trim();
  if (/^(?:the\s+)?(?:agent\s+angel|ai\s+agent\s+angel)\b/i.test(c)) return null;
  return c.length >= 4 ? c : null;
}

const COMMON_SHORT_FIRST_NAMES = new Set(['bob','tom','tim','jim','joe','sam','ann','amy','dan','ben','ray','roy','jon','ken','kim','max','eva','ana','luz','don','ron','pat','sue','meg','bill','jay','lee','liz','ted','tony','mia','zoe','leo','rob','kay','abe','dee','gus','hal','ian','ira','jan','jen','joy','val','vic','josh','mike','luke','mark','john','jose','juan','carl','dave','jack','paul','adam','alex','anna','beth','dana','dean','emma','erin','jane','jill','judy','kate','lisa','lori','luis','mary','nick','rick','rose','ryan','sara','sean','seth','todd','walt','will']);

// Names that must be confirmed by spelling before they are used: very short, initials-like,
// two competing candidates in one utterance (ASR "Jie. JD Shipman."), or low ASR confidence.
function needsNameSpellBack(name, opts) {
  opts = opts || {};
  if (!name || typeof name !== 'string') return false;
  const tokens = name.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  const first = tokens[0].replace(/[^A-Za-z\u00C0-\u00FF]/g, '');
  const conf = typeof opts.confidence === 'number' && !isNaN(opts.confidence) ? opts.confidence : null;
  if (conf !== null && conf < 0.80) return true;
  if (opts.competingCandidates) return true;
  if (first.length <= 2) return true;                                   // "JD", "Al"
  if (COMMON_SHORT_FIRST_NAMES.has(first.toLowerCase())) return false;
  if (first.length === 3) return true;                                  // "Jie"
  if (tokens.length === 1 && first.length <= 4) return true;           // one short token, no surname
  return false;
}

function spellLetters(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(w => !/^(?:mr|mrs|ms|miss|dr|prof|sr|sra)\.?$/i.test(w));
  return parts.map(w => w.replace(/[^A-Za-z\u00C0-\u00FF]/g, '').toUpperCase().split('').join('-')).filter(Boolean).join(' ');
}
function spellBackPrompt(name, lang) {
  const letters = spellLetters(name);
  return lang === 'es'
    ? '\u00bfEntend\u00ed bien su nombre \u2014 ' + letters + '?'
    : 'Did I get that right \u2014 ' + letters + '?';
}

// ---- acknowledgement rotation -------------------------------------------------------------
const ACK_POOL = {
  en: ['Got it.', 'Okay, noted.', 'Understood.', 'All right.', 'Perfect.', 'Sounds good.'],
  es: ['Entendido.', 'De acuerdo.', 'Perfecto.', 'Anotado.', 'Muy bien.', 'Claro.']
};
// ctx: { lang, field, value, lastAck, baseAck, turn }
// A generic "Thank you."/"Gracias." is replaced by a content-reflecting or rotating acknowledgement;
// specialised acks (empathy, containment, photos) are kept unless identical to the previous turn's.
function pickAck(ctx) {
  const es = ctx.lang === 'es';
  const pool = ACK_POOL[es ? 'es' : 'en'];
  const base = ctx.baseAck || '';
  const generic = !base || /^(?:thank you\.?|gracias\.?)$/i.test(base.trim());
  const last = ctx.lastAck || '';
  const cands = [];
  if (generic) {
    const v = String(ctx.value || '').replace(/[.?!]+$/, '').trim();
    if (ctx.field === 'serviceAddress' && v) {
      const a = v.split(',')[0].replace(/\s+/g, ' ').trim();
      if (a) cands.push(es ? 'Anotado, ' + a + '.' : 'Noted \u2014 ' + a + '.'); // not "Got it \u2014": call_review_agent DR-21 bans that filler
    } else if (ctx.field === 'preferredWindow' && v) {
      cands.push(es ? 'Perfecto, ' + v + '.' : 'Perfect \u2014 ' + v + '.');
    } else if (ctx.field === 'urgency') {
      cands.push(es ? 'Entendido, lo marco as\u00ed.' : "Understood, I'll mark it that way.");
    } else if (ctx.field === 'problemDescription' && v) {
      cands.push(es ? 'Entendido, ' + v.slice(0, 60).toLowerCase() + '.' : 'Understood \u2014 ' + v.slice(0, 60).toLowerCase() + '.');
    }
  } else {
    cands.push(base);
  }
  const start = (ctx.turn || 0) % pool.length;
  for (let i = 0; i < pool.length; i++) cands.push(pool[(start + i) % pool.length]);
  return cands.find(c => c && c !== last) || cands[0];
}

// ---- stored time windows keep the day ---------------------------------------------------------
const W_DAY = '(?:today|tonight|tomorrow|this\\s+(?:morning|afternoon|evening)|(?:next\\s+|this\\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|hoy(?:\\s+mismo)?|ma[\u00f1n]ana|lunes|martes|mi[e\u00e9]rcoles|jueves|viernes|s[a\u00e1]bado|domingo)';
const W_PART = '(?:morning|afternoon|evening|por\\s+la\\s+(?:ma[\u00f1n]ana|tarde|noche)|en\\s+la\\s+(?:ma[\u00f1n]ana|tarde|noche))';
const W_CLOCK = '\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)';
const W_CLOCK_ANY = '\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)?';
const W_RANGE = '(?:between\\s+' + W_CLOCK_ANY + '\\s+(?:and|to|-)\\s+' + W_CLOCK_ANY + '|entre\\s+las?\\s+\\d{1,2}(?::\\d{2})?\\s+y\\s+(?:las?\\s+)?\\d{1,2}(?::\\d{2})?(?:\\s*(?:am|pm|de\\s+la\\s+(?:ma[\u00f1n]ana|tarde|noche)))?|(?:at|around)\\s+(?:' + W_CLOCK + '|\\d{1,2}:\\d{2}(?!\\d)|\\d{1,2}\\s*o.?clock)|a\\s+las?\\s+\\d{1,2}(?::\\d{2})?(?![\\d:])(?!\\s+(?:calle|avenida|av\\b|street|st\\b|road|rd\\b|blvd))' + ')';
// NOTE: a bare "at 708" (a street number: "I am at 708 Main Street") is NOT a time; "at/around" needs am/pm, hh:mm or o'clock.
const WINDOW_RX = new RegExp('\\b(' + W_DAY + '(?:[\\s,.]+' + W_PART + ')?(?:[\\s,.]+(?:' + W_RANGE + '|(?:at\\s+)?' + W_CLOCK + '))?|' + W_PART + '[\\s,.]+' + W_RANGE + '|' + W_RANGE + '|' + W_CLOCK + '|within\\s+the\\s+next\\s+hour|dentro\\s+de\\s+la\\s+pr[oó]xima\\s+hora|lo\\s+antes\\s+posible|first\\s+thing\\s+tomorrow\\s+morning|(?:as\\s+soon\\s+as\\s+possible|asap)(?:\\s+today)?)', 'i');
const DAY_ONLY_RX = new RegExp('^\\s*' + W_DAY + '\\s*[.,!]?\\s*$', 'i');
const HAS_DAY_RX = new RegExp('\\b' + W_DAY, 'i');
const DAY_THEN_CLOCK_RX = new RegExp('^(' + W_DAY + ')(?:[.,]\\s*|\\s+)(?=\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?\\s?m)', 'i');

// Returns { text, hasTime, hasDay } or null. text keeps the day ("Today. 10 a.m." -> "Today at 10 a.m.").
function extractWindowPhrase(speech) {
  if (!speech || typeof speech !== 'string') return null;
  const m = speech.match(WINDOW_RX);
  if (!m) return null;
  let text = m[1].trim().replace(DAY_THEN_CLOCK_RX, (all, d) => d + ' at ');
  text = text.replace(/[,!?]+$/, '');
  if (!/\b[ap]\.?\s?m\.$/i.test(text)) text = text.replace(/\.+$/, '');
  const hasDay = HAS_DAY_RX.test(text) || /as\s+soon\s+as\s+possible|asap|within\s+the\s+next\s+hour|pr[oó]xima\s+hora|lo\s+antes\s+posible/i.test(text);
  const hasTime = /\d|within\s+the\s+next\s+hour|as\s+soon\s+as\s+possible|asap|first\s+thing|pr[oó]xima\s+hora|lo\s+antes\s+posible/i.test(text);
  return { text, hasTime, hasDay };
}
function isBareDayWindow(w) { return Boolean(w) && DAY_ONLY_RX.test(String(w).replace(/,?\s*if\s+possible\.?$/i, '')); }
// A captured day ("today") is never lost when a later turn adds the time ("10 a.m.").
function mergeWindowDay(existing, incoming) {
  if (!incoming) return existing || incoming;
  if (!existing) return incoming;
  if (HAS_DAY_RX.test(incoming) || /as\s+soon\s+as\s+possible|asap|within\s+the\s+next\s+hour/i.test(incoming)) return incoming;
  const day = String(existing).replace(/,?\s*if\s+possible\.?$/i, '').replace(/[.,!?]+$/, '').trim();
  if (!HAS_DAY_RX.test(day)) return incoming;
  return day + ' ' + (/^(?:between|entre|at|around|a\s+las?)\b/i.test(incoming) ? '' : 'at ') + incoming;
}

module.exports = {
  GUARDED, isGuarded, CATEGORY_RANK, CORRECTION_RX, lockCategory, classifyHvacCategory, classifyRoofingCategory, classifyCategory,
  sanitizeSlotValue, redactPII, LINK_NOT_RECEIVED_RX, resendText, reaskLead, REASK_PIVOT_AT, pivotText,
  normalizeTradeSpeech, applySpokenCorrection, canReopenNarrative, NARRATIVE_REOPEN,
  ISSUE_SETS, deriveIssueKey, planIssueQuestions, installL10n,
  stripCapturedSlotAsks, extractTradeCompany, needsNameSpellBack, spellLetters, spellBackPrompt, pickAck, ACK_POOL,
  extractWindowPhrase, isBareDayWindow, mergeWindowDay
};
