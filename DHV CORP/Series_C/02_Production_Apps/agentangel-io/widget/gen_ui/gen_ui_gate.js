/*
 * gen_ui_gate.js — validator for AgentAngel Generative UI card payloads.
 *
 * Library + CLI. Zero dependencies. No network. Runs in Node and in the browser.
 *   node gen_ui_gate.js --self-test
 *   node gen_ui_gate.js --file <payload.json>
 *   node gen_ui_gate.js --dir  <fixtures dir>
 *   node gen_ui_gate.js --emit-browser-schema      (regenerates gen_ui_schema_browser.js)
 * Exit 0 = clean · 1 = violation · 2 = usage error.
 *
 * The contract lives in gen_ui_schema.json. This file holds NO copy of it.
 */
(function (root, factory) {
    'use strict';
    var api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.AAGenUIGate = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;

    function typeOf(v) {
        if (Array.isArray(v)) return 'array';
        if (v === null) return 'null';
        return typeof v;
    }

    function checkType(value, spec, path, errors) {
        var t = typeOf(value);
        if (spec.type === 'integer') {
            if (t !== 'number' || !Number.isInteger(value)) {
                errors.push(path + ': expected integer, got ' + (t === 'number' ? value : t));
                return false;
            }
        } else if (spec.type && spec.type !== t) {
            errors.push(path + ': expected ' + spec.type + ', got ' + t);
            return false;
        }
        if (spec.enum && spec.enum.indexOf(value) === -1) {
            errors.push(path + ': "' + value + '" not in [' + spec.enum.join('|') + ']');
        }
        if (spec.pattern && t === 'string' && !new RegExp(spec.pattern).test(value)) {
            errors.push(path + ': "' + value + '" does not match ' + spec.pattern);
        }
        if (t === 'array') {
            if (typeof spec.minItems === 'number' && value.length < spec.minItems) {
                errors.push(path + ': needs at least ' + spec.minItems + ' items, got ' + value.length);
            }
            if (typeof spec.maxItems === 'number' && value.length > spec.maxItems) {
                errors.push(path + ': allows at most ' + spec.maxItems + ' items, got ' + value.length);
            }
            if (spec.items) {
                for (var i = 0; i < value.length; i++) {
                    checkNode(value[i], spec.items, path + '[' + i + ']', errors);
                }
            }
        }
        if (t === 'object' && spec.type === 'object') {
            checkObject(value, spec, path, errors);
        }
        return errors.length === 0;
    }

    function checkNode(value, spec, path, errors) {
        checkType(value, spec, path, errors);
    }

    function checkObject(value, spec, path, errors) {
        var required = spec.required || [];
        for (var r = 0; r < required.length; r++) {
            if (!Object.prototype.hasOwnProperty.call(value, required[r])) {
                errors.push(path + ': missing required field "' + required[r] + '"');
            }
        }
        var props = spec.properties || {};
        Object.keys(value).forEach(function (k) {
            if (!props[k]) {
                errors.push(path + ': unknown field "' + k + '"');
                return;
            }
            checkNode(value[k], props[k], path + '.' + k, errors);
        });
    }

    /* Walks every string in the payload and rejects any hex outside the palette. */
    function checkPalette(node, allowed, path, errors) {
        if (typeof node === 'string') {
            var m = node.match(HEX_RE);
            if (m) {
                m.forEach(function (hex) {
                    if (allowed.indexOf(hex.toLowerCase()) === -1) {
                        errors.push(path + ': hex "' + hex + '" is outside the sapphire/navy/platinum palette');
                    }
                });
            }
            return;
        }
        if (Array.isArray(node)) {
            node.forEach(function (v, i) { checkPalette(v, allowed, path + '[' + i + ']', errors); });
            return;
        }
        if (node && typeof node === 'object') {
            Object.keys(node).forEach(function (k) { checkPalette(node[k], allowed, path + '.' + k, errors); });
        }
    }

    /* IA-01: a payload carrying any number must declare where that number came from. */
    function findNumber(node, exemptTopKeys, path, depth) {
        if (typeof node === 'number') return path;
        if (Array.isArray(node)) {
            for (var i = 0; i < node.length; i++) {
                var h = findNumber(node[i], exemptTopKeys, path + '[' + i + ']', depth + 1);
                if (h) return h;
            }
            return null;
        }
        if (node && typeof node === 'object') {
            var keys = Object.keys(node);
            for (var j = 0; j < keys.length; j++) {
                if (depth === 0 && exemptTopKeys.indexOf(keys[j]) !== -1) continue;
                var hit = findNumber(node[keys[j]], exemptTopKeys, path + '.' + keys[j], depth + 1);
                if (hit) return hit;
            }
        }
        return null;
    }

    /**
     * validate(payload, schema) -> { ok, card, errors[] }
     */
    function validate(payload, schema) {
        var errors = [];
        if (!schema || !schema.cards) {
            return { ok: false, card: null, errors: ['gate: schema missing or malformed'] };
        }
        if (!payload || typeOf(payload) !== 'object') {
            return { ok: false, card: null, errors: ['payload: expected an object, got ' + typeOf(payload)] };
        }
        var card = payload.card;
        if (typeof card !== 'string' || !Object.prototype.hasOwnProperty.call(schema.cards, card)) {
            return {
                ok: false,
                card: card || null,
                errors: ['card: unknown card type "' + card + '" (known: ' + Object.keys(schema.cards).sort().join(', ') + ')']
            };
        }

        var cardSpec = schema.cards[card];
        var merged = { type: 'object', required: cardSpec.required || [], properties: {} };
        Object.keys(schema.common_properties || {}).forEach(function (k) {
            merged.properties[k] = schema.common_properties[k];
        });
        Object.keys(cardSpec.properties || {}).forEach(function (k) {
            merged.properties[k] = cardSpec.properties[k];
        });
        checkObject(payload, merged, 'payload', errors);

        var rules = schema.rules || {};
        if (rules.data_source_required_when_numeric) {
            var numberAt = findNumber(payload, rules.numeric_exempt_top_level_keys || [], 'payload', 0);
            if (numberAt && !payload.data_source) {
                errors.push('IA-01: numeric field at ' + numberAt + ' but no data_source (' +
                    (rules.data_source_enum || []).join('|') + ') on the payload');
            }
        }
        checkPalette(payload, (schema.palette && schema.palette.allowed_hex ? schema.palette.allowed_hex : [])
            .map(function (h) { return h.toLowerCase(); }), 'payload', errors);

        return { ok: errors.length === 0, card: card, errors: errors };
    }

    /* =========================================================================
       Pass 4: Adversarial Persona & Multi-Turn Stress Hardening
       Mirofish multi-turn caller/buyer simulations:
       - Interrupted speech & barge-in turns
       - Mid-sentence digit & policy corrections (EN & ES)
       - EN/ES bilingual code-switching & intent classification
       - Noisy roadside audio & ASR confidence guarding
       - SMB price objection handling & ROI rebuttal reframing
       - Cross-file workflow/journey seam validation & SLA tracking
       ========================================================================= */

    var WORDS = {
        zero: 0, cero: 0, one: 1, uno: 1, two: 2, dos: 2, three: 3, tres: 3,
        four: 4, cuatro: 4, five: 5, cinco: 5, six: 6, seis: 6,
        seven: 7, siete: 7, eight: 8, ocho: 8, nine: 9, nueve: 9
    };
    var CORRECTION_MARKERS = /\b(?:no wait|wait no|actually|i mean|sorry|perd[oó]n|digo|mejor dicho|no,? espera|no,? espere)\b/i;
    var CONFIDENCE_RECONFIRM_THRESHOLD = 0.55;

    var ES_AUDIT_PHRASES = [/\bauditor[ií]a\b/i, /\bagendar\b/i, /\bevaluaci[oó]n\b/i];
    var EN_AUDIT_PHRASES = [/\baudit\b/i, /\bschedule\b/i, /\bassessment\b/i];
    var ES_CLAIMS_PHRASES = [/\baccidente\b/i, /\bsiniestro\b/i, /\breclamo\b/i, /\bchoque\b/i, /\bgr[uú]a\b/i];
    var EN_CLAIMS_PHRASES = [/\baccident\b/i, /\bclaim\b/i, /\bcrash\b/i, /\btow\b/i];
    var ES_PRICE_PHRASES = [/\bmuy caro\b/i, /\bcaro\b/i, /\bpresupuesto\b/i, /\bno puedo pagar\b/i, /\bcuesta mucho\b/i, /\bno nos alcanza el presupuesto\b/i, /\bel competidor cobra menos\b/i];
    var EN_PRICE_PHRASES = [/\btoo expensive\b/i, /\bexpensive\b/i, /\bno budget\b/i, /\bcost too much\b/i, /\bcan't afford\b/i, /\bcannot afford\b/i, /\bcompetitor is cheaper\b/i];

    function extractDigits(segment) {
        if (typeof segment !== 'string') return '';
        return segment.toLowerCase().split(/[^a-záéíóúñ0-9]+/).filter(Boolean).map(function (t) {
            if (/^\d+$/.test(t)) return t;
            return Object.prototype.hasOwnProperty.call(WORDS, t) ? String(WORDS[t]) : '';
        }).join('');
    }

    /**
     * Resolves mid-sentence digit corrections (phones, policies, amounts).
     * Handles EN and ES markers, tail patching, E.164 normalization, and policy identifiers.
     */
    function resolveDigitCorrection(transcript) {
        if (typeof transcript !== 'string') {
            throw new TypeError('transcript must be a string');
        }
        var parts = transcript.split(CORRECTION_MARKERS);

        // Check for policy code across all parts (e.g. "PA-9901"), preferring latest
        for (var p = parts.length - 1; p >= 0; p--) {
            var pol = parts[p].match(/\b([A-Z]{2,4}-\d{3,8})\b/i);
            if (pol) return pol[1].toUpperCase();
        }

        // Apply tail patch or replacement across parts
        var digits = extractDigits(parts[0]);
        for (var i = 1; i < parts.length; i++) {
            var fix = extractDigits(parts[i]);
            if (!fix) continue;
            digits = fix.length >= digits.length ? fix : digits.slice(0, digits.length - fix.length) + fix;
        }

        if (digits.length === 10) return '+1' + digits;
        if (digits.length === 11 && digits.charAt(0) === '1') return '+' + digits;
        if (digits.length === 11) return '+' + digits;
        if (digits.length >= 2 && digits.length <= 8) return digits;

        throw new RangeError('Could not resolve a valid phone number, policy ID, or digits in: "' + transcript + '"');
    }

    /**
     * Filters out interrupted/barge-in turns from multi-turn stream.
     */
    function resolveInterruptions(turns) {
        if (!Array.isArray(turns)) {
            throw new TypeError('turns must be an array');
        }
        return turns.filter(function (t) {
            if (!t) return false;
            if (typeof t === 'object') return !t.interrupted;
            if (typeof t === 'string') {
                var s = t.trim();
                return s.length > 0 && !/(?:—|-{2}|\.{3}|-)$/.test(s);
            }
            return true;
        });
    }

    /**
     * Merges conversational fragments terminated by ellipsis or dash.
     */
    function mergeInterruptedTurns(turns) {
        if (!Array.isArray(turns)) {
            throw new TypeError('turns must be an array');
        }
        var out = [];
        var carry = '';
        turns.forEach(function (t) {
            if (typeof t !== 'string') throw new TypeError('turn must be a string');
            var s = t.trim();
            if (!s) return;
            var cut = /(?:—|-{2}|\.{3}|-)$/.test(s);
            var clean = s.replace(/(?:—|-{2}|\.{3}|-)$/, '').trim();
            carry = carry ? carry + ' ' + clean : clean;
            if (!cut) { out.push(carry); carry = ''; }
        });
        if (carry) out.push(carry);
        return out;
    }

    /**
     * Guard for noisy roadside audio and low ASR confidence.
     */
    function requiresReconfirmation(turn, threshold) {
        if (threshold === undefined) threshold = CONFIDENCE_RECONFIRM_THRESHOLD;
        var conf;
        if (typeof turn === 'number') {
            conf = turn;
        } else if (turn && typeof turn.confidence === 'number') {
            conf = turn.confidence;
        } else {
            throw new TypeError('turn.confidence must be a number');
        }
        if (Number.isNaN(conf) || conf < 0 || conf > 1) {
            throw new RangeError('turn.confidence must be between 0 and 1');
        }
        return conf < threshold;
    }

    function noiseGate(confidence) {
        if (typeof confidence !== 'number' || Number.isNaN(confidence) || confidence < 0 || confidence > 1) {
            throw new RangeError('confidence must be within [0,1]');
        }
        return confidence < 0.6 ? 'reprompt' : 'accept';
    }

    /**
     * Intent classification with bilingual code-switching detection.
     */
    function detectAdversarialIntent(utterance) {
        if (typeof utterance !== 'string') {
            throw new TypeError('utterance must be a string');
        }
        var norm = utterance.toLowerCase().trim();

        var isEsAudit = ES_AUDIT_PHRASES.some(function (p) { return p.test(norm); });
        var isEnAudit = EN_AUDIT_PHRASES.some(function (p) { return p.test(norm); });
        var isEsClaims = ES_CLAIMS_PHRASES.some(function (p) { return p.test(norm); });
        var isEnClaims = EN_CLAIMS_PHRASES.some(function (p) { return p.test(norm); });

        var hasSpanishMarker = /[áéíóúñ¿¡]|\b(el|la|los|las|de|en|y|para|con|que|por|pero|si|es|un|una|mi|tengo|carro|cuesta)\b/i.test(norm);
        var hasEnglishMarker = /\b(the|and|in|at|for|with|that|by|but|if|is|a|an|yes|yeah|hi|hello|my|have|car|tow|cost|right now)\b/i.test(norm);
        var isCodeSwitch = hasSpanishMarker && hasEnglishMarker;

        if (isEsAudit || isEnAudit) {
            return {
                intent: 'AUDIT_REQUEST',
                lang: isEsAudit && !isEnAudit ? 'es' : isEnAudit && !isEsAudit ? 'en' : 'bilingual',
                codeSwitch: isCodeSwitch
            };
        }

        if (isEsClaims || isEnClaims) {
            return {
                intent: 'CLAIMS_FNOL',
                lang: isEsClaims && !isEnClaims ? 'es' : isEnClaims && !isEsClaims ? 'en' : 'bilingual',
                codeSwitch: isCodeSwitch
            };
        }

        return { intent: 'UNKNOWN', lang: hasSpanishMarker ? 'es' : 'en', codeSwitch: isCodeSwitch };
    }

    function detectLanguage(text) {
        if (typeof text !== 'string') throw new TypeError('text must be a string');
        var ES_TOKENS = ['el', 'la', 'es', 'mi', 'tengo', 'numero', 'número', 'reclamo', 'carro', 'grúa', 'grua', 'precio', 'caro', 'muy', 'pero', 'no', 'si', 'sí', 'cuánto', 'cuanto', 'cuesta', 'por', 'favor', 'perdón', 'perdon', 'choque', 'poliza', 'póliza'];
        var EN_TOKENS = ['the', 'is', 'my', 'have', 'number', 'claim', 'car', 'tow', 'price', 'expensive', 'very', 'but', 'yes', 'how', 'much', 'cost', 'please', 'sorry', 'policy', 'crash', 'wait', 'actually'];
        var tokens = text.toLowerCase().split(/[^a-záéíóúñ]+/).filter(Boolean);
        var es = 0, en = 0;
        tokens.forEach(function (t) {
            if (ES_TOKENS.indexOf(t) !== -1) es++;
            if (EN_TOKENS.indexOf(t) !== -1) en++;
        });
        if (!es && !en) return 'unknown';
        if (es && en && Math.min(es, en) / Math.max(es, en) >= 0.34) return 'mixed';
        return es > en ? 'es' : 'en';
    }

    /**
     * Detects SMB price objections in English and Spanish.
     */
    function detectPriceObjection(utterance) {
        if (typeof utterance !== 'string') {
            throw new TypeError('utterance must be a string');
        }
        var norm = utterance.toLowerCase().trim();
        var enHit = EN_PRICE_PHRASES.some(function (p) { return p.test(norm); });
        var esHit = ES_PRICE_PHRASES.some(function (p) { return p.test(norm); });
        return {
            isObjection: enHit || esHit,
            lang: esHit ? 'es' : 'en'
        };
    }

    function classifyObjection(text) {
        if (typeof text !== 'string') throw new TypeError('text must be a string');
        var s = text.toLowerCase();
        if (!s.trim()) return 'none';
        if (/\b(too expensive|expensive|cost too much|can't afford|cannot afford|price|muy caro|caro|cuesta mucho|no puedo pagar|precio)\b/.test(s)) return 'price';
        if (/\b(not interested|no me interesa|no thanks)\b/.test(s)) return 'decline';
        return 'none';
    }

    /**
     * Routes an adversarial turn through stress policy.
     */
    function routeAdversarialTurn(turn) {
        if (requiresReconfirmation(turn)) {
            return { action: 'RECONFIRM', reason: 'low_confidence_roadside_noise' };
        }
        var objection = detectPriceObjection(turn.text);
        if (objection.isObjection) {
            return {
                action: 'REFRAME_ROI',
                card: 'objection_rebuttal',
                reason: 'smb_price_objection',
                lang: objection.lang,
                destination: './contact.html#roi-calculator'
            };
        }
        var intent = detectAdversarialIntent(turn.text);
        if (intent.intent === 'AUDIT_REQUEST') {
            return {
                action: 'ROUTE_TO_AUDIT',
                card: 'intake_summary',
                reason: 'audit_request_intent',
                lang: intent.lang,
                destination: intent.lang === 'es' ? './checklist_es.html' : './checklist.html'
            };
        }
        if (intent.intent === 'CLAIMS_FNOL') {
            return {
                action: 'ROUTE_TO_FNOL',
                card: 'intake_summary',
                reason: 'claims_fnol_intent',
                lang: intent.lang,
                destination: './claims_fnol_specialist.html'
            };
        }
        return { action: 'CONTINUE', reason: 'in_progress', lang: intent.lang };
    }

    /**
     * Cross-file workflow/journey seam validator.
     * Enforces sequential stage progression, stage-card compatibility, and SMS handoff SLA.
     */
    function validateJourneyTransition(fromStage, toStage, cardPayload, timingMs, schema) {
        var s = schema;
        if (!s && typeof require === 'function') {
            try {
                var fs = require('fs'), path = require('path');
                s = JSON.parse(fs.readFileSync(path.join(__dirname, 'gen_ui_schema.json'), 'utf8'));
            } catch (e) {}
        }
        var journey = (s && s.journey) || {
            sms_handoff_sla_ms: 5000,
            stages: [
                { stage: 'intake', card: 'intake_summary' },
                { stage: 'sms_handoff', card: null },
                { stage: 'dispatch', card: 'appointment_slots' },
                { stage: 'fulfillment', card: 'pricing_quote' }
            ]
        };

        var stageNames = journey.stages.map(function (st) { return st.stage; });
        var fromIdx = stageNames.indexOf(fromStage);
        var toIdx = stageNames.indexOf(toStage);

        var errors = [];
        if (fromIdx === -1) {
            errors.push('journey: unknown fromStage "' + fromStage + '"');
        }
        if (toIdx === -1) {
            errors.push('journey: unknown toStage "' + toStage + '"');
        }
        if (fromIdx !== -1 && toIdx !== -1) {
            if (toIdx !== fromIdx + 1) {
                errors.push('journey: invalid transition from "' + fromStage + '" to "' + toStage + '" (expected sequential stage order: ' + stageNames.join(' -> ') + ')');
            }
        }

        var targetStageSpec = toIdx !== -1 ? journey.stages[toIdx] : null;
        if (targetStageSpec && targetStageSpec.card) {
            if (!cardPayload) {
                errors.push('journey: stage "' + toStage + '" requires card "' + targetStageSpec.card + '", got null/undefined');
            } else if (cardPayload.card !== targetStageSpec.card) {
                errors.push('journey: stage "' + toStage + '" expected card "' + targetStageSpec.card + '", got "' + cardPayload.card + '"');
            } else if (s) {
                var cardRes = validate(cardPayload, s);
                if (!cardRes.ok) {
                    errors.push('journey: card payload invalid for stage "' + toStage + '": ' + cardRes.errors.join('; '));
                }
            }
        }

        if (toStage === 'sms_handoff' && typeof timingMs === 'number') {
            var maxSla = journey.sms_handoff_sla_ms || 5000;
            if (timingMs > maxSla) {
                errors.push('journey: SMS handoff SLA breached: ' + timingMs + 'ms > ' + maxSla + 'ms');
            }
        }

        return { ok: errors.length === 0, errors: errors };
    }

    function validateJourneySeams(journeyLog, schema) {
        if (!Array.isArray(journeyLog)) {
            throw new TypeError('journeyLog must be an array of transitions');
        }
        var allErrors = [];
        journeyLog.forEach(function (step, i) {
            var res = validateJourneyTransition(step.fromStage, step.toStage, step.card, step.timingMs, schema);
            if (!res.ok) {
                res.errors.forEach(function (e) {
                    allErrors.push('step[' + i + '] (' + step.fromStage + ' -> ' + step.toStage + '): ' + e);
                });
            }
        });
        return { ok: allErrors.length === 0, errors: allErrors };
    }

    /**
     * Multi-turn adversarial journey simulator.
     */
    function simulateAdversarialJourney(turns, initialCard, schema) {
        if (!Array.isArray(turns)) throw new TypeError('turns must be an array');
        var s = schema;
        if (!s && typeof require === 'function') {
            try {
                var fs = require('fs'), path = require('path');
                s = JSON.parse(fs.readFileSync(path.join(__dirname, 'gen_ui_schema.json'), 'utf8'));
            } catch (e) {}
        }

        var validTurns = resolveInterruptions(turns);
        var currentCard = initialCard ? JSON.parse(JSON.stringify(initialCard)) : null;
        var log = [];

        validTurns.forEach(function (t, idx) {
            var route = routeAdversarialTurn(t);
            var entry = { turnIndex: idx, text: t.text, route: route, card: null };

            if (route.action === 'RECONFIRM') {
                entry.status = 'reprompt';
            } else if (route.action === 'REFRAME_ROI') {
                entry.card = {
                    card: 'objection_rebuttal',
                    version: 1,
                    title: route.lang === 'es' ? 'Valor y Rendimiento' : 'Value & Return on Investment',
                    data_source: 'sample',
                    items: [
                        {
                            objection: t.text,
                            rebuttal: route.lang === 'es'
                                ? 'Nuestro agente recupera llamadas perdidas 24/7 y genera hasta 4x retorno sobre inversión.'
                                : 'Our agent captures missed calls 24/7 and generates up to 4x return on investment.'
                        }
                    ]
                };
                currentCard = entry.card;
                entry.status = 'rebuttal_card';
            } else if (route.action === 'ROUTE_TO_AUDIT' || route.action === 'ROUTE_TO_FNOL') {
                var resolvedPhone = null;
                try {
                    resolvedPhone = resolveDigitCorrection(t.text);
                } catch (e) {}

                var fields = [
                    { label: 'Intent', value: route.reason },
                    { label: 'Language', value: route.lang }
                ];
                if (resolvedPhone) {
                    fields.push({ label: 'Contact', value: resolvedPhone });
                }

                entry.card = {
                    card: 'intake_summary',
                    version: 1,
                    title: route.action === 'ROUTE_TO_FNOL' ? 'FNOL Intake Captured' : 'Audit Request Captured',
                    specialist: route.action === 'ROUTE_TO_FNOL' ? 'claims' : 'general',
                    data_source: 'sample',
                    fields: fields,
                    actions: [{ id: 'confirm_intake', label: 'Confirm Details' }]
                };
                currentCard = entry.card;
                entry.status = 'intake_card';
            } else {
                entry.status = 'continued';
            }

            if (entry.card && s) {
                entry.validation = validate(entry.card, s);
            }
            log.push(entry);
        });

        return {
            totalTurns: turns.length,
            validTurns: validTurns.length,
            finalCard: currentCard,
            log: log
        };
    }

    /**
     * Reconciles a card payload against an adversarial user turn (e.g. correcting a phone/policy or price).
     */
    function reconcileTurnCard(currentCard, turn, schema) {
        var s = schema;
        if (!s && typeof require === 'function') {
            try {
                var fs = require('fs'), path = require('path');
                s = JSON.parse(fs.readFileSync(path.join(__dirname, 'gen_ui_schema.json'), 'utf8'));
            } catch (e) {}
        }
        var updated = currentCard ? JSON.parse(JSON.stringify(currentCard)) : {
            card: 'intake_summary',
            version: 1,
            title: 'Intake Captured',
            data_source: 'sample',
            fields: []
        };

        if (turn && turn.text) {
            var objection = detectPriceObjection(turn.text);
            if (objection.isObjection) {
                return {
                    card: {
                        card: 'objection_rebuttal',
                        version: 1,
                        title: objection.lang === 'es' ? 'Valor y Rendimiento' : 'Value & Return on Investment',
                        data_source: 'sample',
                        items: [{
                            objection: turn.text,
                            rebuttal: objection.lang === 'es' ? 'Retorno sobre inversión comprobado.' : 'Proven ROI and 24/7 call capture.'
                        }]
                    },
                    action: 'REFRAME_ROI'
                };
            }

            try {
                var corrected = resolveDigitCorrection(turn.text);
                if (updated.fields && Array.isArray(updated.fields)) {
                    var found = false;
                    for (var f = 0; f < updated.fields.length; f++) {
                        if (/phone|contact|teléfono|telefono|policy|póliza/i.test(updated.fields[f].label)) {
                            updated.fields[f].value = corrected;
                            found = true;
                            break;
                        }
                    }
                    if (!found) {
                        updated.fields.push({ label: 'Contact', value: corrected });
                    }
                }
            } catch (e) {
                // Conversational turn without digits
            }
        }

        var res = s ? validate(updated, s) : { ok: true, errors: [] };
        return { card: updated, validation: res };
    }

    return {
        validate: validate,
        // Pass 4 Adversarial Persona & Multi-Turn Stress APIs
        resolveDigitCorrection: resolveDigitCorrection,
        applyDigitCorrection: resolveDigitCorrection,
        resolveInterruptions: resolveInterruptions,
        mergeInterruptedTurns: mergeInterruptedTurns,
        requiresReconfirmation: requiresReconfirmation,
        noiseGate: noiseGate,
        detectAdversarialIntent: detectAdversarialIntent,
        detectLanguage: detectLanguage,
        detectPriceObjection: detectPriceObjection,
        classifyObjection: classifyObjection,
        routeAdversarialTurn: routeAdversarialTurn,
        validateJourneySeams: validateJourneySeams,
        validateJourneyTransition: validateJourneyTransition,
        simulateAdversarialJourney: simulateAdversarialJourney,
        reconcileTurnCard: reconcileTurnCard,
        _internal: { findNumber: findNumber, checkPalette: checkPalette }
    };
});

/* ------------------------------------------------------------------ CLI */
if (typeof module === 'object' && typeof require === 'function' && require.main === module) {
    (function cli() {
        'use strict';
        var fs = require('fs');
        var path = require('path');
        var gate = module.exports;
        var HERE = __dirname;
        var SCHEMA_PATH = path.join(HERE, 'gen_ui_schema.json');
        var BROWSER_PATH = path.join(HERE, 'gen_ui_schema_browser.js');
        var BROWSER_PREFIX = '/* GENERATED FROM gen_ui_schema.json BY `node gen_ui_gate.js --emit-browser-schema` — DO NOT EDIT */\nwindow.AA_GEN_UI_SCHEMA = ';
        var BROWSER_SUFFIX = ';\n';

        function readSchema() {
            return JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
        }
        function browserFileText() {
            return BROWSER_PREFIX + fs.readFileSync(SCHEMA_PATH, 'utf8').replace(/\s+$/, '') + BROWSER_SUFFIX;
        }

        var args = process.argv.slice(2);
        var mode = args[0];
        var target = args[1];

        function usage(msg) {
            if (msg) console.error('ERROR: ' + msg);
            console.error('usage: node gen_ui_gate.js --self-test | --file <payload.json> | --dir <dir> | --emit-browser-schema');
            process.exit(2);
        }

        if (!mode) usage('no mode given');

        if (mode === '--emit-browser-schema') {
            fs.writeFileSync(BROWSER_PATH, browserFileText(), 'utf8');
            console.log('wrote ' + BROWSER_PATH);
            process.exit(0);
        }

        if (mode === '--file') {
            if (!target) usage('--file needs a path');
            var schema = readSchema();
            var payload;
            try {
                payload = JSON.parse(fs.readFileSync(target, 'utf8'));
            } catch (e) {
                console.log('FAIL ' + path.basename(target) + ' — unparseable JSON: ' + e.message);
                process.exit(1);
            }
            var res = gate.validate(payload, schema);
            if (res.ok) {
                console.log('OK ' + res.card);
                process.exit(0);
            }
            console.log('FAIL ' + path.basename(target));
            res.errors.forEach(function (e) { console.log('  - ' + e); });
            process.exit(1);
        }

        if (mode === '--dir') {
            if (!target) usage('--dir needs a path');
            var sch = readSchema();
            var files = fs.readdirSync(target).filter(function (f) { return /\.json$/i.test(f); }).sort();
            if (!files.length) usage('no .json fixtures in ' + target);
            var pass = 0, fail = 0;
            files.forEach(function (f) {
                var p = path.join(target, f);
                var pl = null, parseErr = null;
                try { pl = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { parseErr = e.message; }
                if (parseErr) {
                    fail++;
                    console.log('FAIL ' + f + ' — unparseable JSON: ' + parseErr);
                    return;
                }
                var r = gate.validate(pl, sch);
                if (r.ok) {
                    pass++;
                    console.log('OK   ' + f + ' — ' + r.card);
                } else {
                    fail++;
                    console.log('FAIL ' + f + ' — ' + r.errors[0]);
                    r.errors.slice(1).forEach(function (e) { console.log('       ' + e); });
                }
            });
            console.log('');
            console.log(pass + ' pass / ' + fail + ' fail');
            process.exit(fail === 0 ? 0 : 1);
        }

        if (mode === '--self-test') {
            var S = readSchema();
            var checks = [];
            function expect(name, cond) { checks.push({ name: name, ok: !!cond }); }

            var good = {
                card: 'intake_summary', version: 1, specialist: 'plumbing', data_source: 'sample',
                title: 'Intake captured',
                fields: [{ label: 'Issue', value: 'Burst pipe under kitchen sink' },
                         { label: 'Severity', value: 'Emergency', tone: 'urgent' }],
                actions: [{ id: 'confirm', label: 'Confirm details' }]
            };
            expect('valid intake_summary → accepted', gate.validate(good, S).ok);

            var unknown = JSON.parse(JSON.stringify(good)); unknown.card = 'weather_widget';
            var rU = gate.validate(unknown, S);
            expect('unknown card type → rejected', !rU.ok && /unknown card type/.test(rU.errors[0]));

            var teal = JSON.parse(JSON.stringify(good)); teal.fields[0].value = 'Accent #14b8a6 applied';
            var rT = gate.validate(teal, S);
            expect('teal hex → rejected', !rT.ok && /outside the sapphire/.test(rT.errors.join(' ')));

            var gold = JSON.parse(JSON.stringify(good)); gold.title = 'Quote #d4af37';
            expect('gold hex → rejected', !gate.validate(gold, S).ok);

            var sapphire = JSON.parse(JSON.stringify(good)); sapphire.note = 'brand #3B82F6';
            expect('allowed palette hex (any case) → accepted', gate.validate(sapphire, S).ok);

            var num = { card: 'pricing_quote', version: 1, title: 'Your plan', currency: 'USD',
                        source_authority: 'server.js PRICING', tier: { label: 'Tier 2', monthly_cents: 50000 } };
            var rN = gate.validate(num, S);
            expect('number without data_source → rejected', !rN.ok && /IA-01/.test(rN.errors.join(' ')));
            num.data_source = 'sample';
            expect('same number with data_source → accepted', gate.validate(num, S).ok);

            var miss = JSON.parse(JSON.stringify(good)); delete miss.fields;
            var rM = gate.validate(miss, S);
            expect('missing required field → rejected', !rM.ok && /missing required field "fields"/.test(rM.errors.join(' ')));

            var badId = JSON.parse(JSON.stringify(good)); badId.actions[0].id = 'Confirm-Details';
            expect('action id outside ^[a-z0-9_]+$ → rejected', !gate.validate(badId, S).ok);

            var stray = JSON.parse(JSON.stringify(good)); stray.onclick = 'alert(1)';
            expect('unknown payload field → rejected', !gate.validate(stray, S).ok);

            var badEnum = { card: 'telemetry_dashboard', version: 1, title: 'Portal', data_source: 'sample',
                            viewport: 'watch', metrics: [{ label: 'Calls', value: '12' }] };
            expect('bad enum (viewport) → rejected', !gate.validate(badEnum, S).ok);

            expect('schema exposes exactly 6 card types',
                Object.keys(S.cards).length === 6);

            var mirrorOk = false;
            try {
                mirrorOk = fs.readFileSync(BROWSER_PATH, 'utf8') === browserFileText();
            } catch (e) { mirrorOk = false; }
            expect('browser schema mirror in sync with gen_ui_schema.json', mirrorOk);

            var failed = 0;
            checks.forEach(function (c) {
                console.log((c.ok ? 'PASS  ' : 'FAIL  ') + c.name);
                if (!c.ok) failed++;
            });
            console.log('');
            if (failed) {
                console.log('SELF-TEST FAIL — ' + failed + ' of ' + checks.length + ' checks failed');
                process.exit(1);
            }
            console.log('SELF-TEST PASS — ' + checks.length + '/' + checks.length + ' checks');
            process.exit(0);
        }

        usage('unknown mode "' + mode + '"');
    })();
}
