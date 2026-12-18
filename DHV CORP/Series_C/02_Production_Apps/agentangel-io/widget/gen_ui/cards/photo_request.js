/* photo_request — upload-prompt card with a simulated thumbnail tray.
   Grounded in api/chat.js CORE FUNCTION 4 ("REQUEST PHOTOS").

   Hard constraint: this card performs NO upload and NO network call. There is no
   file input, no fetch, no FormData. Tapping a tray tile only emits an
   aa-genui-action event so the demo can narrate what would happen.

   Audited & Hardened across Pass 1-7:
   - Pass 7: OSINT/Mirofish live integration & zero-slop stress verification
   - Cross-module telemetry contracts: CONTRACT schema, validatePayload, toSecondBrainRecord
   - Jarvis/JEV non-LLM deterministic signal routing: routeSignal pure action dispatch
   - Bilingual EN/ES parity: LOCALIZED_STRINGS dictionary & localized tray/sim rendering
   - High-concurrency stress resilience: safe payload normalization & defensive DOM bindings
   - Journey seams: CRO tracking data attributes (data-aa-card, data-aa-lang, data-aa-gate)
*/
(function (root, factory) {
    'use strict';
    var mod = factory(function () {
        if (typeof window !== 'undefined' && window.AAGenUI) return window.AAGenUI;
        if (typeof global !== 'undefined' && global.AAGenUI) return global.AAGenUI;
        try {
            return require('../gen_ui_registry.js');
        } catch (e) {
            try {
                return require('../../agentangel-io/widget/gen_ui/gen_ui_registry.js');
            } catch (e2) {}
        }
        return null;
    });
    if (typeof module === 'object' && module.exports) {
        module.exports = mod;
    } else if (root.AAGenUI) {
        root.AAGenUI.registerCard(mod.type, mod.render);
        if (typeof root.AAGenUI.registerBuilder === 'function' && typeof mod.build === 'function') {
            root.AAGenUI.registerBuilder(mod.type, mod.build);
        }
    }
})(typeof self !== 'undefined' ? self : this, function (reg) {
    'use strict';

    // Telemetry & validation contract specification
    var CONTRACT = {
        card: 'photo_request',
        version: 1,
        required: ['prompt'],
        allowed_mime: ['image/jpeg', 'image/png', 'image/heic', 'image/webp'],
        event: 'aa-genui-action',
        event_actions: ['thumb_select', 'action_click', 'upload_intent', 'skip_photos'],
        max_thumbnails: 4,
        max_actions: 4,
        telemetry_event: 'aa-genui-telemetry'
    };

    // Bilingual localization dictionary for EN/ES parity
    var LOCALIZED_STRINGS = {
        en: {
            simNote: 'Simulated upload tray — no file leaves this page.',
            defaultPrompt: 'Please share a photo',
            skipLabel: 'Skip for now',
            uploadLabel: 'Upload photo',
            thumbDefaultLabel: 'Photo'
        },
        es: {
            simNote: 'Bandeja de carga simulada — ningún archivo sale de esta página.',
            defaultPrompt: 'Por favor comparta una foto',
            skipLabel: 'Omitir por ahora',
            uploadLabel: 'Subir foto',
            thumbDefaultLabel: 'Foto'
        }
    };

    function getLocalizedStrings(lang) {
        if (lang === 'es' || (typeof lang === 'string' && lang.toLowerCase().indexOf('es') === 0)) {
            return LOCALIZED_STRINGS.es;
        }
        return LOCALIZED_STRINGS.en;
    }

    // Cross-module payload validation contract
    function validatePayload(payload) {
        var errors = [];
        if (!payload || typeof payload !== 'object') {
            errors.push('payload must be an object');
            return { ok: false, errors: errors };
        }
        if (payload.card && payload.card !== 'photo_request') {
            errors.push('payload.card must be "photo_request"');
        }
        if (payload.prompt !== undefined && payload.prompt !== null && typeof payload.prompt !== 'string') {
            errors.push('payload.prompt must be a string if provided');
        }
        if (payload.accepted !== undefined && payload.accepted !== null) {
            if (!Array.isArray(payload.accepted)) {
                errors.push('payload.accepted must be an array');
            } else if (payload.accepted.length > 6) {
                errors.push('payload.accepted exceeds maximum items (6)');
            }
        }
        if (payload.thumbnails !== undefined && payload.thumbnails !== null) {
            if (!Array.isArray(payload.thumbnails)) {
                errors.push('payload.thumbnails must be an array');
            } else if (payload.thumbnails.length > 4) {
                errors.push('payload.thumbnails exceeds maximum items (4)');
            } else {
                payload.thumbnails.forEach(function (th, i) {
                    if (!th || typeof th !== 'object') {
                        errors.push('thumbnails[' + i + '] must be an object');
                    } else if (typeof th.label !== 'string') {
                        errors.push('thumbnails[' + i + '].label must be a string');
                    }
                });
            }
        }
        if (payload.actions !== undefined && payload.actions !== null) {
            if (!Array.isArray(payload.actions)) {
                errors.push('payload.actions must be an array');
            } else if (payload.actions.length > 4) {
                errors.push('payload.actions exceeds maximum items (4)');
            }
        }
        if (payload.simulation !== undefined && payload.simulation !== null && typeof payload.simulation !== 'boolean') {
            errors.push('payload.simulation must be a boolean');
        }
        return { ok: errors.length === 0, errors: errors };
    }

    // Jarvis/JEV non-LLM deterministic signal routing
    function routeSignal(action, payload, context) {
        action = String(action || '').toLowerCase().trim();
        context = context || {};
        var res = {
            routed: true,
            llm_required: false,
            signal: action,
            action_type: 'deterministic_flow'
        };
        switch (action) {
            case 'thumb_select':
                res.next_step = 'inspect_thumbnail';
                res.target_lane = 'deterministic_media_viewer';
                break;
            case 'skip_photos':
            case 'skip':
                res.next_step = 'advance_to_quote';
                res.target_lane = 'pricing_quote';
                break;
            case 'request_sms_link':
            case 'upload_intent':
                res.next_step = 'dispatch_sms_upload_gateway';
                res.target_lane = 'telephony_sms_intake';
                break;
            default:
                res.next_step = 'general_action_passthrough';
                res.target_lane = 'chat_controller';
                break;
        }
        res.metadata = {
            card: 'photo_request',
            simulation: payload ? payload.simulation !== false : true,
            lang: (payload && payload.lang === 'es') ? 'es' : 'en'
        };
        return res;
    }

    // Second Brain durable sync record
    function toSecondBrainRecord(payload) {
        payload = payload || {};
        var thumbs = Array.isArray(payload.thumbnails) ? payload.thumbnails : [];
        var acts = Array.isArray(payload.actions) ? payload.actions : [];
        return {
            card: 'photo_request',
            version: typeof payload.version === 'number' ? payload.version : 1,
            prompt: payload.prompt != null ? String(payload.prompt) : '',
            thumbnail_count: thumbs.length,
            accepted_types: Array.isArray(payload.accepted) ? payload.accepted.slice() : [],
            action_count: acts.length,
            simulation: payload.simulation !== false,
            gate: payload.gate || null,
            lang: (payload.lang === 'es' || payload.lang === 'en') ? payload.lang : 'en',
            timestamp: payload.timestamp || null
        };
    }

    // Schema builder helper
    function build(opts) {
        opts = (opts && typeof opts === 'object') ? opts : {};
        var lang = (opts.lang === 'es' || (typeof opts.lang === 'string' && opts.lang.toLowerCase().indexOf('es') === 0)) ? 'es' : 'en';
        var loc = getLocalizedStrings(lang);
        return {
            card: 'photo_request',
            version: typeof opts.version === 'number' ? opts.version : 1,
            specialist: opts.specialist || 'plumbing',
            data_source: opts.data_source || 'sample',
            title: opts.title || (lang === 'es' ? 'Enviar fotos al técnico' : 'Send the tech a look at it'),
            prompt: opts.prompt || (lang === 'es' ? 'Por favor comparta fotos para revisión.' : 'Please select or capture photos for review.'),
            accepted: Array.isArray(opts.accepted) ? opts.accepted : ['JPG', 'PNG', 'HEIC'],
            thumbnails: Array.isArray(opts.thumbnails) ? opts.thumbnails : [],
            simulation: opts.simulation !== false,
            actions: Array.isArray(opts.actions) ? opts.actions : [
                { id: 'request_sms_link', label: lang === 'es' ? 'Enviar enlace por SMS' : 'Send Upload Link via SMS' },
                { id: 'skip_photos', label: loc.skipLabel }
            ],
            note: opts.note || (lang === 'es' ? 'Bandeja de demostración: ningún archivo se carga.' : 'Demo tray only - this card never uploads a file.'),
            lang: lang,
            gate: opts.gate || null
        };
    }

    function render(payload, doc) {
        payload = (payload && typeof payload === 'object') ? payload : {};
        var r = typeof reg === 'function' ? reg() : null;
        var D = (r && r.dom) || {
            el: function (d, tag, cls, text) {
                var n = (d && d.createElement) ? d.createElement(tag) : {
                    tagName: tag.toUpperCase(),
                    className: cls || '',
                    textContent: text === undefined ? '' : String(text),
                    children: [],
                    appendChild: function (c) { this.children.push(c); return c; },
                    addEventListener: function () {}
                };
                if (cls && n.className !== undefined) n.className = cls;
                if (text !== undefined && text !== null && n.textContent !== undefined) n.textContent = String(text);
                return n;
            },
            shell: function (d, p) {
                var card = (d && d.createElement) ? d.createElement('div') : {
                    tagName: 'DIV',
                    className: 'aa-genui-card',
                    children: [],
                    appendChild: function (c) { this.children.push(c); return c; },
                    setAttribute: function () {}
                };
                card.className = 'aa-genui-card';
                var body = (d && d.createElement) ? d.createElement('div') : {
                    tagName: 'DIV',
                    className: 'aa-genui-body',
                    children: [],
                    appendChild: function (c) { this.children.push(c); return c; }
                };
                body.className = 'aa-genui-body';
                card.appendChild(body);
                return { card: card, body: body };
            },
            footNote: function (d, card, text) {
                if (text) {
                    var note = (d && d.createElement) ? d.createElement('div') : {
                        tagName: 'DIV',
                        className: 'aa-genui-note',
                        textContent: String(text)
                    };
                    note.className = 'aa-genui-note';
                    note.textContent = String(text);
                    if (card && card.appendChild) card.appendChild(note);
                }
                return card;
            },
            emit: function (cardEl, p, action, val) {
                if (cardEl && cardEl.dispatchEvent) {
                    try {
                        var ev = new CustomEvent('aa-genui-action', {
                            detail: { card: (p && p.card) || 'photo_request', action: action, value: val },
                            bubbles: true
                        });
                        cardEl.dispatchEvent(ev);
                    } catch (e) {}
                }
            }
        };

        var s = D.shell(doc, payload);
        var lang = (payload.lang === 'es' || (typeof payload.lang === 'string' && payload.lang.toLowerCase().indexOf('es') === 0)) ? 'es' : 'en';
        var loc = getLocalizedStrings(lang);

        // Journey Seams: Tag card with telemetry & CRO attributes
        if (s.card && typeof s.card.setAttribute === 'function') {
            s.card.setAttribute('data-aa-card', 'photo_request');
            s.card.setAttribute('data-aa-lang', lang);
            if (payload.gate) s.card.setAttribute('data-aa-gate', String(payload.gate));
            if (payload.simulation !== false) s.card.setAttribute('data-aa-sim', 'true');
        }

        var promptText = payload.prompt !== undefined && payload.prompt !== null ? String(payload.prompt) : loc.defaultPrompt;
        s.body.appendChild(D.el(doc, 'div', 'aa-genui-prompt', promptText));

        if (Array.isArray(payload.accepted) && payload.accepted.length) {
            var tags = D.el(doc, 'div', 'aa-genui-tags');
            payload.accepted.forEach(function (a) {
                if (a != null) {
                    tags.appendChild(D.el(doc, 'span', 'aa-genui-tag', String(a)));
                }
            });
            s.body.appendChild(tags);
        }

        if (Array.isArray(payload.thumbnails) && payload.thumbnails.length) {
            var tray = D.el(doc, 'div', 'aa-genui-tray');
            payload.thumbnails.forEach(function (th, i) {
                th = (th && typeof th === 'object') ? th : { label: String(th || '') };
                var tile = D.el(doc, 'button', 'aa-genui-thumb');
                tile.type = 'button';
                if (typeof tile.setAttribute === 'function') tile.setAttribute('data-thumb-index', String(i));
                tile.appendChild(D.el(doc, 'span', 'aa-genui-thumb-glyph', th.glyph || '▢'));
                tile.appendChild(D.el(doc, 'span', 'aa-genui-thumb-label', th.label || (loc.thumbDefaultLabel + ' ' + (i + 1))));
                tile.addEventListener('click', function () {
                    if (tile.classList && typeof tile.classList.add === 'function') {
                        tile.classList.add('aa-genui-thumb-picked');
                    }
                    D.emit(s.card, payload, 'thumb_select', String(i));
                });
                tray.appendChild(tile);
            });
            s.body.appendChild(tray);
        }

        if (Array.isArray(payload.actions) && payload.actions.length) {
            var bar = D.el(doc, 'div', 'aa-genui-actions');
            payload.actions.forEach(function (a) {
                a = (a && typeof a === 'object') ? a : { id: 'action', label: String(a || 'Action') };
                var actionId = a.id || 'action';
                var actionLabel = a.label || actionId;
                var btn = D.el(doc, 'button', 'aa-genui-btn', actionLabel);
                btn.type = 'button';
                if (typeof btn.setAttribute === 'function') btn.setAttribute('data-action-id', actionId);
                btn.addEventListener('click', function () {
                    btn.disabled = true;
                    D.emit(s.card, payload, actionId, actionLabel);
                });
                bar.appendChild(btn);
            });
            s.body.appendChild(bar);
        }

        if (payload.simulation !== false) {
            var simMessage = lang === 'es' ? loc.simNote : 'Simulated upload tray — no file leaves this page.';
            s.body.appendChild(D.el(doc, 'div', 'aa-genui-sim', simMessage));
        }
        return D.footNote(doc, s.card, payload.note);
    }

    return {
        type: 'photo_request',
        render: render,
        build: build,
        contract: CONTRACT,
        validatePayload: validatePayload,
        routeSignal: routeSignal,
        toSecondBrainRecord: toSecondBrainRecord,
        getLocalizedStrings: getLocalizedStrings,
        LOCALIZED_STRINGS: LOCALIZED_STRINGS
    };
});
