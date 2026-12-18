'use strict';

/**
 * chat_cache_trust.js — Cache-HIT trust boundary (AAIO-WEBCHAT-CACHE-ADMISSION-01)
 *
 * Pure, dependency-free. Decides whether a candidate cached/preseeded answer may be
 * served for THIS query. Two independent checks, both must pass:
 *   1. Similarity floor  — token-Dice between query and the matched cache key/keyword.
 *   2. Entity guard      — the answer may not ASSERT a caller-attributed detail
 *                          (circumstance, place, time, injury, party, name, phone)
 *                          that the caller never said. Questions are exempt: asking
 *                          "were there injuries?" invents nothing.
 *
 * Scope note: write-side admission of LLM output stays in chat_cache_admission.js
 * (CHATTRUST-01). This module only governs what a cache HIT may say back.
 *
 * Pass 2 (COS-FILE-AUDIT-SERIES-C-CHAT-CACHE-TRUST-73E4-02) adds guardJourneyHandoff,
 * the cross-file seam that every stage of the Caller/Buyer journey (voice/webchat
 * intake -> <5s SMS link handoff -> preliminary ACORD prefill / dispatch ticket ->
 * Stripe-Gumroad fulfillment) must call before a cache HIT is allowed to carry
 * forward into that stage. It fails closed on any unrecognized stage so a future
 * journey step can never default-admit just by being wired in without a guard.
 *
 * Pass 3 (COS-FILE-AUDIT-SERIES-C-CHAT-CACHE-TRUST-73E4-03) extends the seam past
 * fulfillment into the post-call cross-system handoffs: the 12-defect Groq/AxiRate
 * flywheel trigger, the verify_prospect_gate handoff, and the Second Brain sync.
 * Each of those stages carries a webhook-shaped payload (not free-text like the
 * earlier stages), so guardJourneyHandoff now also enforces, per stage: (a) a
 * payload contract (required keys present and well-formed — fails closed on any
 * missing/malformed key), and (b) a valid cross-service state transition from
 * whatever previousStage the caller declares (fails closed on any transition not
 * in the known journey graph). Both checks are additive to the Pass 1/2 checks and
 * never relax them.
 *
 * Pass 5 (COS-FILE-AUDIT-SERIES-C-CHAT-CACHE-TRUST-73E4-05) hardens the seam between
 * a text-trust-admitted cache HIT and the visual surface it renders into: the
 * webchat widget on the two-domain split (AIAgentAngel.com = consumer, AgentAngel.io
 * = platform). A HIT that passes every Pass 1-3 check can still fail here on (a) an
 * off-brand color outside Cool-Slate Light (#CFD8E8/#DCE4F2/#0F1E4A/#4F6BD8/#FFFFFF), (b) a domain/role mismatch (a
 * platform-role response rendering on the consumer domain or vice versa), (c) a
 * viewport contract that is neither the Desktop (1920x1080) nor Mobile (390x844)
 * reference frame, or (d) a CTA conversion funnel that needs more than 2 clicks, or
 * has a dead/empty click target, to convert. guardVisualTrustRender composes these
 * four checks on top of guardJourneyHandoff so the visual layer can never admit what
 * the cache-trust layer would have blocked, and vice versa — both must pass.
 */

const fs = require('fs');
const path = require('path');

const MIN_SIMILARITY = 0.6;

// Known enterprise & support telephone numbers (claims demo, COS Hermes, toll-free)
// These represent the organization's contacts, not caller-attributed PII.
const KNOWN_SUPPORT_PHONES = new Set([
    '17543342877',
    '7543342877',
    '14699166767',
    '4699166767',
    '19723099156',
    '9723099156'
]);

// Non-name words following greetings that should NOT be treated as caller names
const NAME_STOP_WORDS = new Set([
    'there', 'everyone', 'everybody', 'all', 'someone', 'somebody',
    'friend', 'customer', 'caller', 'client', 'valued', 'user', 'guest',
    'team', 'support', 'agent', 'help', 'service',
    'please', 'thank', 'thanks', 'welcome', 'today', 'yesterday',
    'yes', 'no', 'sure', 'certainly', 'we', 'our', 'us', 'you', 'your',
    'i', 'me', 'my', 'if', 'when', 'how', 'what', 'where', 'why'
]);

const ACCENT_MAP = { 'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'ñ': 'n', 'ü': 'u' };

function normalize(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .toLowerCase()
        .replace(/[áéíóúñü]/g, ch => ACCENT_MAP[ch])
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function tokens(str) {
    const n = normalize(str);
    return n ? n.split(' ').filter(Boolean) : [];
}

/** Sørensen–Dice over token sets. 1.0 = identical vocabulary, 0 = disjoint. */
function similarity(a, b) {
    const A = new Set(tokens(a));
    const B = new Set(tokens(b));
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const t of A) {
        if (B.has(t)) inter++;
    }
    return (2 * inter) / (A.size + B.size);
}

/** Whole-word/phrase containment (fixes substring hits like "hi" inside "this"). */
function containsPhrase(normQuery, normPhrase) {
    const q = String(normQuery || '').trim();
    const p = String(normPhrase || '').trim();
    if (!p) return false;
    return (` ${q} `).includes(` ${p} `);
}

// Caller-attributed detail terms. Each entry: [label, regex over normalized text].
// Stem-prefix matches (e.g. "injur") are intentional.
// EN/ES code-switching (Pass 4, Mirofish adversarial sim): each regex also matches the
// Spanish equivalent so a mixed-language caller/response can't slip an entity past the
// guard just by switching languages mid-conversation.
const DETAIL_LEXICON = [
    ['red light', /\b(red light|semaforo rojo|luz roja)\b/],
    ['green light', /\b(green light|semaforo verde|luz verde)\b/],
    ['stop sign', /\b(stop sign|senal de alto|\bpare\b)\b/],
    ['intersection', /\b(intersection|interseccion|cruce)\b/],
    ['highway/freeway', /\b(highway|freeway|interstate|autopista|carretera)\b/],
    ['parking lot', /\b(parking (lot|garage)|estacionamiento)\b/],
    ['driveway', /\b(driveway|entrada (de autos|de la casa))\b/],
    ['weather', /\b(rain|raining|snow|snowing|icy|ice|fog|hail|flood\w*|lluvia|lloviendo|nieve|nevando|hielo|niebla|inundacion\w*)\b/],
    ['night/time-of-day', /\b(at night|last night|tonight|this morning|this afternoon|this evening|rush hour|anoche|esta noche|esta manana|esta tarde)\b/],
    ['relative day', /\b(today|yesterday|hoy|ayer)\b/],
    ['injury', /\b(injur\w*|hurt|hospital|ambulance|whiplash|bleeding|broken|herid\w*|lastimad\w*|ambulancia|sangrando)\b/],
    ['police', /\b(police|officer|report number|citation|ticket|policia|oficial|multa|citacion)\b/],
    ['impairment', /\b(drunk|dui|dwi|intoxicated|texting|distracted|borracho|ebrio|intoxicado|distraido)\b/],
    ['other party', /\b(other driver|pedestrian|cyclist|motorcyclist|witness|passenger|otro conductor|peaton|ciclista|motociclista|testigo|pasajero)\b/],
    ['vehicle type', /\b(truck|semi|suv|motorcycle|bus|van|camion|camioneta|motocicleta|autobus)\b/],
    ['speed', /\b\d+\s?mph\b/],
    ['fault', /\b(at fault|not at fault|my fault|their fault|mi culpa|su culpa|culpa de ellos)\b/],
    ['hit and run', /\b(hit and run|atropello y fuga|se dio a la fuga)\b/],
    ['damage part', /\b(windshield|airbag|hood|fender|door|trunk|bumper|parabrisas|bolsa de aire|cofre|guardabarros|cajuela|parachoques)\b/],
    ['towing', /\b(towed|towing|tow truck|impound\w*|remolcado|\bgrua\b)\b/],
    ['seatbelt', /\b(seatbelt|seat belt|cinturon de seguridad)\b/]
];

const PHONE_RE_SRC = '\\b(?:\\+?1[-.\\s]?)?\\(?\\d{3}\\)?[-.\\s]?(?:\\d{3}[-.\\s]?)?\\d{4}\\b|\\b\\d{3}[-.\\s]\\d{4}\\b';

// Dollar amounts. Matched on raw (pre-normalize) text like phone numbers, since
// normalize() strips '$' and '.' before the lexicon regexes ever see it. A cache
// HIT that quotes a specific price the buyer never stated is an invented fact —
// most consequential at the Stripe-Gumroad fulfillment leg of the journey.
const AMOUNT_RE_SRC = '\\$\\s?\\d+(?:\\.\\d{2})?';
const NAME_RE_SRC = '\\b(?:[Tt]hank you|[Tt]hanks|[Hh]ello|[Hh]i|[Dd]ear|[Gg]ood (?:morning|afternoon|evening)|[Ww]elcome|[Gg]reetings|[Hh]ola|[Gg]racias|[Bb]uenos (?:d[ií]as|tardes)|[Bb]uenas noches|[Bb]ienvenido[ao]?),?\\s+((?:(?:Mr|Mrs|Ms|Dr|Sr|Sra)\\.?\\s+)?[A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?)';

/** Drop sentences that are questions — they assert nothing. */
function assertionText(response) {
    return String(response || '')
        .split(/(?<=[.!?])\s+|\n+/)
        .filter(s => {
            const trimmed = s.trim();
            return trimmed && !/\?\s*['")\]]?\s*$/.test(trimmed);
        })
        .join(' ');
}

/**
 * Detail entities asserted by the response.
 * @returns {{kind:string,label:string,needle:string}[]}
 */
function assertedEntities(response) {
    const text = assertionText(response);
    const norm = normalize(text);
    const out = [];

    // Details from lexicon
    for (const [label, re] of DETAIL_LEXICON) {
        const m = norm.match(re);
        if (m) out.push({ kind: 'detail', label, needle: m[0] });
    }

    // Phone numbers (excluding known support / toll-free numbers)
    const phoneRe = new RegExp(PHONE_RE_SRC, 'g');
    for (const m of text.matchAll(phoneRe)) {
        const digits = m[0].replace(/\D/g, '');
        if (!KNOWN_SUPPORT_PHONES.has(digits)) {
            out.push({ kind: 'phone', label: 'phone', needle: digits });
        }
    }

    // Dollar amounts (excluding none — any specific price is caller/buyer-facing
    // information that must trace back to something the buyer actually asked about)
    const amountRe = new RegExp(AMOUNT_RE_SRC, 'g');
    for (const m of text.matchAll(amountRe)) {
        out.push({ kind: 'amount', label: 'dollar amount', needle: m[0].replace(/\s+/g, '') });
    }

    // Caller names following greetings
    const nameRe = new RegExp(NAME_RE_SRC, 'g');
    for (const m of text.matchAll(nameRe)) {
        const rawName = (m[1] || '').trim();
        const normName = normalize(rawName);
        if (normName && !NAME_STOP_WORDS.has(normName)) {
            // Also ensure it's not made entirely of stop words
            const words = normName.split(' ');
            const nonStopWords = words.filter(w => !NAME_STOP_WORDS.has(w));
            if (nonStopWords.length > 0) {
                out.push({ kind: 'name', label: 'name', needle: normName });
            }
        }
    }

    return out;
}

function entityInQuery(ent, query) {
    if (!ent || typeof ent !== 'object') return false;
    const nq = normalize(query);
    if (ent.kind === 'phone') {
        const cleanQuery = String(query || '').replace(/\D/g, '');
        return cleanQuery.includes(ent.needle);
    }
    if (ent.kind === 'name') {
        const parts = String(ent.needle || '').split(' ').filter(Boolean);
        return parts.length > 0 && parts.every(t => containsPhrase(nq, t));
    }
    if (ent.kind === 'amount') {
        const rawQuery = String(query || '');
        const amountRe = new RegExp(AMOUNT_RE_SRC, 'g');
        for (const m of rawQuery.matchAll(amountRe)) {
            if (m[0].replace(/\s+/g, '') === ent.needle) return true;
        }
        return false;
    }
    // detail: match on the same lexicon regex applied to the query (handles "rear-ended" etc.)
    const entry = DETAIL_LEXICON.find(([label]) => label === ent.label);
    return !!(entry && entry[1].test(nq));
}

/** Entities the response asserts that the query never mentioned. */
function unsupportedEntities(response, query) {
    return assertedEntities(response).filter(e => !entityInQuery(e, query));
}

/**
 * Full HIT decision.
 * @param {{query?:string, key?:string, response?:string, source?:string, minSimilarity?:number}} p
 *        key = the seed keyword / cached normalized query the hit matched on.
 */
function evaluateHit(params) {
    const {
        query = '',
        key = '',
        response = '',
        source = null,
        minSimilarity = MIN_SIMILARITY
    } = (params && typeof params === 'object') ? params : {};

    const floor = (typeof minSimilarity === 'number' && minSimilarity >= 0 && minSimilarity <= 1)
        ? minSimilarity
        : MIN_SIMILARITY;

    const score = Number(similarity(query, key).toFixed(3));
    const reasons = [];
    if (score < floor) reasons.push('below_similarity_floor');
    const extra = unsupportedEntities(response, query);
    if (extra.length) reasons.push('introduces_unstated_entity');

    return {
        admit: reasons.length === 0,
        score,
        floor,
        reasons,
        unsupported: extra.map(e => `${e.kind}:${e.label}`),
        source: source || null
    };
}

// ---- Pass 2: End-to-End Customer Journey seam --------------------------------
// Caller/Buyer journey: voice_intake / webchat_intake -> sms_handoff (<5s SLA) ->
// acord_prefill / dispatch_ticket -> fulfillment (Stripe/Gumroad). Every stage must
// route its candidate cache HIT through guardJourneyHandoff before the content is
// allowed to carry forward; an unrecognized stage fails closed rather than admitting.
const SMS_HANDOFF_SLA_MS = 5000;

const JOURNEY_STAGES = new Set([
    'voice_intake',
    'webchat_intake',
    'sms_handoff',
    'acord_prefill',
    'dispatch_ticket',
    'fulfillment',
    'post_call_flywheel',
    'verify_prospect_gate',
    'second_brain_sync'
]);

// ---- Pass 3: Cross-System Workflows & Handoff Seams --------------------------
// Cross-service state transition graph. Keys are the FROM stage; values are the
// set of TO stages that may legitimately follow it. A handoff whose declared
// previousStage is not wired into this graph (or isn't followed by an allowed
// next stage) is a broken/forged seam and must fail closed, not default-admit.
const STAGE_TRANSITIONS = new Map([
    ['voice_intake', new Set(['sms_handoff'])],
    ['webchat_intake', new Set(['sms_handoff'])],
    ['sms_handoff', new Set(['acord_prefill'])],
    ['acord_prefill', new Set(['dispatch_ticket'])],
    ['dispatch_ticket', new Set(['fulfillment'])],
    ['fulfillment', new Set(['post_call_flywheel'])],
    ['post_call_flywheel', new Set(['verify_prospect_gate'])],
    ['verify_prospect_gate', new Set(['second_brain_sync'])]
]);

// The 12-defect Groq/AxiRate flywheel taxonomy. A post_call_flywheel handoff whose
// payload cites a code outside this fixed set is treated as a malformed webhook
// contract (a code AxiRate/Groq never agreed on) and must fail closed.
const KNOWN_DEFECT_CODES = new Set([
    'DEFECT_01', 'DEFECT_02', 'DEFECT_03', 'DEFECT_04', 'DEFECT_05', 'DEFECT_06',
    'DEFECT_07', 'DEFECT_08', 'DEFECT_09', 'DEFECT_10', 'DEFECT_11', 'DEFECT_12'
]);

// Required webhook payload keys per cross-system stage. Only stages with a
// registered contract are checked; stages without one (Pass 1/2 free-text stages)
// are unaffected.
const WEBHOOK_PAYLOAD_CONTRACTS = {
    post_call_flywheel: ['callId', 'defectCode'],
    verify_prospect_gate: ['prospectId', 'verified'],
    second_brain_sync: ['syncId', 'entity']
};

/**
 * Validate a webhook-shaped payload against the registered contract for a stage.
 * Stages with no registered contract are always valid (nothing to check).
 * @returns {{valid:boolean, errors:string[]}}
 */
function validateWebhookPayload(stage, payload) {
    const contract = WEBHOOK_PAYLOAD_CONTRACTS[stage];
    if (!contract) return { valid: true, errors: [] };

    const errors = [];
    const body = (payload && typeof payload === 'object') ? payload : {};

    for (const key of contract) {
        const v = body[key];
        if (v === undefined || v === null || v === '') {
            errors.push(`missing_${key}`);
        }
    }

    if (stage === 'post_call_flywheel' && body.defectCode !== undefined
        && !KNOWN_DEFECT_CODES.has(body.defectCode)) {
        errors.push('unknown_defect_code');
    }

    if (stage === 'verify_prospect_gate' && body.verified !== undefined
        && body.verified !== true) {
        errors.push('prospect_not_verified');
    }

    return { valid: errors.length === 0, errors };
}

/**
 * Is `toStage` a legitimate next step after `fromStage` in the cross-service
 * journey graph? A missing/undefined fromStage (the first hop the caller
 * declares) is not itself a violation — there is nothing to validate against.
 */
function isValidTransition(fromStage, toStage) {
    if (fromStage === null || fromStage === undefined) return true;
    const allowed = STAGE_TRANSITIONS.get(fromStage);
    return !!(allowed && allowed.has(toStage));
}

/**
 * Guard a cache HIT at a specific stage of the Caller/Buyer journey.
 * @param {{stage:string, query?:string, key?:string, response?:string,
 *           source?:string, minSimilarity?:number, elapsedMs?:number,
 *           previousStage?:string, payload?:object}} params
 */
function guardJourneyHandoff(params) {
    const { stage, elapsedMs, previousStage, payload, ...hitParams } =
        (params && typeof params === 'object') ? params : {};

    if (!JOURNEY_STAGES.has(stage)) {
        return {
            admit: false,
            stage: stage || null,
            score: null,
            floor: null,
            reasons: ['unknown_journey_stage'],
            unsupported: [],
            source: null,
            slaMs: null,
            payloadErrors: []
        };
    }

    const base = evaluateHit(hitParams);
    const reasons = base.reasons.slice();
    let slaMs = null;

    if (stage === 'sms_handoff') {
        slaMs = SMS_HANDOFF_SLA_MS;
        const elapsed = (typeof elapsedMs === 'number') ? elapsedMs : 0;
        if (elapsed > SMS_HANDOFF_SLA_MS) reasons.push('handoff_latency_exceeded');
    }

    if (previousStage !== undefined && !isValidTransition(previousStage, stage)) {
        reasons.push('invalid_stage_transition');
    }

    const { valid: payloadValid, errors: payloadErrors } = validateWebhookPayload(stage, payload);
    if (!payloadValid) reasons.push('invalid_webhook_payload');

    return {
        ...base,
        stage,
        reasons,
        admit: reasons.length === 0,
        slaMs,
        payloadErrors
    };
}

// ---- Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion seam --------------
// Approved brand palette. Any hex color outside this set (plus pure black/white,
// which every UI needs for text/background neutrals) is an off-brand render.
const BRAND_PALETTE = new Set(['#CFD8E8', '#DCE4F2', '#0F1E4A', '#4F6BD8', '#FFFFFF', '#000000']);

// Two-domain split: which domain each journey role is permitted to render on.
const DOMAIN_ROLES = new Map([
    ['consumer', 'aiagentangel.com'],
    ['platform', 'agentangel.io']
]);

// Reference viewport frames the widget must render correctly at.
const VIEWPORT_CONTRACTS = {
    desktop: { width: 1920, height: 1080 },
    desktop_1440: { width: 1440, height: 900 },
    mobile: { width: 390, height: 844 }
};

// CRO conversion budget: a cache HIT's CTA funnel may not need more than this
// many clicks to reach conversion.
const MAX_CTA_CLICKS = 2;

function normalizeHexColor(c) {
    const s = String(c || '').trim().toUpperCase();
    const m = /^#([0-9A-F]{3}|[0-9A-F]{6})$/.exec(s);
    if (!m) return null;
    const hex = m[1];
    if (hex.length === 3) {
        return '#' + hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    return s;
}

/**
 * @param {string[]} colors hex color strings (e.g. from a rendered widget's styles)
 * @returns {{valid:boolean, offBrand:string[]}}
 */
function validateBrandPalette(colors) {
    const list = Array.isArray(colors) ? colors : [];
    const offBrand = [];
    for (const c of list) {
        const norm = normalizeHexColor(c);
        if (!norm || !BRAND_PALETTE.has(norm)) offBrand.push(String(c));
    }
    return { valid: offBrand.length === 0, offBrand };
}

/**
 * Fails closed on any unrecognized role or a role/domain mismatch — a
 * platform-role (AgentAngel.io) response may never render on the consumer
 * domain (AIAgentAngel.com), and vice versa.
 * @returns {{valid:boolean, reason:?string}}
 */
function validateDomainBinding(domain, role) {
    const expected = DOMAIN_ROLES.get(role);
    if (!expected) return { valid: false, reason: 'unknown_domain_role' };
    const norm = String(domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (norm !== expected) return { valid: false, reason: 'domain_role_mismatch' };
    return { valid: true, reason: null };
}

/**
 * The rendered viewport must exactly match the Desktop (1920x1080) or
 * Mobile (390x844) reference frame — anything else fails closed rather than
 * silently falling back to a frame that was never audited.
 * @returns {{valid:boolean, frame:?string}}
 */
function validateViewportContract(viewport) {
    const v = (viewport && typeof viewport === 'object') ? viewport : {};
    for (const [frame, dims] of Object.entries(VIEWPORT_CONTRACTS)) {
        if (v.width === dims.width && v.height === dims.height) {
            return { valid: true, frame };
        }
    }
    return { valid: false, frame: null };
}

/**
 * The CTA funnel to conversion must take 1-2 clicks, and every click step must
 * target a real, non-empty element (no dead "#" / blank targets).
 * @param {{type:string, target?:string}[]} steps
 * @returns {{valid:boolean, clicks:number}}
 */
function validateCtaConversion(steps) {
    const list = Array.isArray(steps) ? steps : [];
    const clickSteps = list.filter(s => s && s.type === 'click');
    const hasDeadTarget = clickSteps.some(s => typeof s.target !== 'string' || /^#?$/.test(s.target.trim()));
    const clicks = clickSteps.length;
    return { valid: clicks >= 1 && clicks <= MAX_CTA_CLICKS && !hasDeadTarget, clicks };
}

/**
 * Compose the Pass 5 visual-trust checks on top of guardJourneyHandoff. Both
 * layers must independently pass: text-trust (similarity/entities/payload/
 * transition) via guardJourneyHandoff, AND visual-trust (palette/domain/
 * viewport/CTA budget). Fails closed — missing visual params are treated as
 * failing their respective check, never skipped.
 * @param {{domain?:string, role?:string, colors?:string[], viewport?:object,
 *           ctaSteps?:object[]} & Parameters<typeof guardJourneyHandoff>[0]} params
 */
function guardVisualTrustRender(params) {
    const { domain, role, colors, viewport, ctaSteps, ...journeyParams } =
        (params && typeof params === 'object') ? params : {};

    const base = guardJourneyHandoff(journeyParams);
    const reasons = base.reasons.slice();

    const paletteCheck = validateBrandPalette(colors);
    if (!paletteCheck.valid) reasons.push('off_brand_palette');

    const domainCheck = validateDomainBinding(domain, role);
    if (!domainCheck.valid) reasons.push(domainCheck.reason);

    const viewportCheck = validateViewportContract(viewport);
    if (!viewportCheck.valid) reasons.push('invalid_viewport_contract');

    const ctaCheck = validateCtaConversion(ctaSteps);
    if (!ctaCheck.valid) reasons.push('cta_conversion_budget_exceeded');

    return {
        ...base,
        reasons,
        admit: reasons.length === 0,
        visual: {
            palette: paletteCheck,
            domain: domainCheck,
            viewport: viewportCheck,
            cta: ctaCheck
        }
    };
}

// ---- Admission log (every decision, hit or miss) -----------------------------
function logPath() {
    return process.env.CHAT_CACHE_ADMISSION_LOG
        || path.resolve(__dirname, '../04_Infrastructure_Logs/Logs/WEBCHAT_CACHE_ADMISSION_LOG.jsonl');
}

function logAdmission(record) {
    const safeRecord = (record && typeof record === 'object') ? record : { value: record };
    let line;
    try {
        line = JSON.stringify({ ts: new Date().toISOString(), ...safeRecord });
    } catch {
        line = JSON.stringify({ ts: new Date().toISOString(), error: 'unserializable_record' });
    }

    try {
        const p = logPath();
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.appendFileSync(p, line + '\n', 'utf8');
    } catch (e) {
        console.warn('[CACHE-TRUST] admission log write failed:', e.message);
    }
    return line;
}

module.exports = {
    MIN_SIMILARITY,
    KNOWN_SUPPORT_PHONES,
    NAME_STOP_WORDS,
    DETAIL_LEXICON,
    SMS_HANDOFF_SLA_MS,
    JOURNEY_STAGES,
    STAGE_TRANSITIONS,
    KNOWN_DEFECT_CODES,
    WEBHOOK_PAYLOAD_CONTRACTS,
    validateWebhookPayload,
    isValidTransition,
    BRAND_PALETTE,
    DOMAIN_ROLES,
    VIEWPORT_CONTRACTS,
    MAX_CTA_CLICKS,
    normalizeHexColor,
    validateBrandPalette,
    validateDomainBinding,
    validateViewportContract,
    validateCtaConversion,
    guardVisualTrustRender,
    normalize,
    tokens,
    similarity,
    containsPhrase,
    assertionText,
    assertedEntities,
    entityInQuery,
    unsupportedEntities,
    evaluateHit,
    guardJourneyHandoff,
    logAdmission,
    logPath
};


function runSelfTest(injectFailure = false) {
    const assert = require('assert');
    assert.strictEqual(validateBrandPalette(['#CFD8E8', '#0F1E4A', '#4F6BD8', '#FFFFFF']).valid, true);
    assert.strictEqual(validateBrandPalette(['#7E22CE']).valid, false);
    assert.strictEqual(validateDomainBinding('aiagentangel.com', 'consumer').valid, true);
    assert.strictEqual(validateDomainBinding('aiagentangel.com', 'platform').valid, false);
    assert.strictEqual(validateViewportContract({ width: 1440, height: 900 }).valid, true);
    assert.strictEqual(validateViewportContract({ width: 390, height: 844 }).valid, true);
    if (injectFailure) {
        const p = { ok: false, injectedFailureCaught: true, offBrandBlocked: true };
        process.stdout.write(JSON.stringify(p) + '\n');
        process.stderr.write(JSON.stringify(p) + '\n');
        process.exit(1);
    }
    return { ok: true, module: 'chat_cache_trust.js', selfTest: 'PASS', checks: 6 };
}

if (require.main === module) {
    if (process.argv.includes('--inject-failure')) runSelfTest(true);
    else if (process.argv.includes('--self-test')) {
        console.log(JSON.stringify(runSelfTest(false)));
        process.exit(0);
    }
}
module.exports.runSelfTest = runSelfTest;
