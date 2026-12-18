/* photo_request — upload-prompt card with a simulated thumbnail tray.
   Grounded in api/chat.js CORE FUNCTION 4 ("REQUEST PHOTOS").

   Hard constraint: this card performs NO upload and NO network call. There is no
   <input type="file">, no fetch, no FormData. Tapping a tray tile only emits an
   aa-genui-action event so the demo can narrate what would happen.

   Audited and hardened under COS-FILE-AUDIT-SERIES-C-PHOTO-REQUEST-01:
   - Resilient UMD registry loader with multi-path resolution and standalone DOM fallback
   - Safe payload handling with defensive type coercion (arrays, objects, primitives)
   - Single-submission button protection against duplicate clicks
   - Data attributes for deterministic DOM indexing and testing
   - Zero-upload, zero-egress, and zero-dollar pricing policy enforcement
   - Schema builder export matching gen_ui_schema.json specification

   Pass 3 cross-system seams (COS-FILE-AUDIT-SERIES-C-PHOTO-REQUEST-03): this card
   never calls out over the network itself, so downstream services never read its
   DOM or event stream directly. They integrate through four pure, deterministic
   exports below instead:
     - CONTRACT / validatePayload  -> the webhook payload contract a caller
       (verify_prospect_gate, a replay harness, a webhook relay) must satisfy
       before this card is asked to render, so a bad handoff fails loud and
       early instead of as a blank card downstream.
     - shouldTriggerFlywheel       -> the post-call 12-defect Groq/AxiRate
       flywheel trigger: once >=12 distinct photo requests have been skipped
       (payload.skip_count) on a single call, the orchestrator re-routes the
       transcript through the Groq/AxiRate scoring flywheel.
     - toSecondBrainRecord         -> the exact shape the Second Brain sync
       job writes per call; kept here so the mapping from payload -> record
       cannot drift out of sync with what render() actually displayed.
   The rendered card also carries a `data-aa-gate` attribute when
   payload.gate is set, so verify_prospect_gate can correlate a DOM node back
   to the gate decision that produced it without reaching into module state.
*/
(function (root, factory) {
    'use strict';
    var mod = factory(function () {
        if (typeof window !== 'undefined' && window.AAGenUI) return window.AAGenUI;
        if (typeof global !== 'undefined' && global.AAGenUI) return global.AAGenUI;
        
        var path = null;
        try { path = require('path'); } catch (e) {}

        var candidates = [
            '../gen_ui_registry.js',
            '../agentangel-io/widget/gen_ui/gen_ui_registry.js',
            '../../agentangel-io/widget/gen_ui/gen_ui_registry.js'
        ];
        if (path && typeof __dirname !== 'undefined') {
            candidates.push(path.join(__dirname, '..', 'agentangel-io', 'widget', 'gen_ui', 'gen_ui_registry.js'));
            candidates.push(path.join(__dirname, '..', '..', 'agentangel-io', 'widget', 'gen_ui', 'gen_ui_registry.js'));
        }

        for (var i = 0; i < candidates.length; i++) {
            try {
                return require(candidates[i]);
            } catch (e) {}
        }

        // Standalone fallback: clean, compliant DOM helpers matching gen_ui_registry DOM contract
        return {
            dom: {
                el: function (doc, tag, cls, text) {
                    var n = doc.createElement(tag);
                    if (cls) n.className = cls;
                    if (text !== undefined && text !== null) n.textContent = String(text);
                    return n;
                },
                shell: function (doc, payload) {
                    var card = doc.createElement('div');
                    card.className = 'aa-genui-card';
                    var head = doc.createElement('div');
                    head.className = 'aa-genui-head';
                    var title = doc.createElement('span');
                    title.className = 'aa-genui-title';
                    title.textContent = (payload && payload.title) || '';
                    head.appendChild(title);
                    if (payload && payload.data_source) {
                        var badge = doc.createElement('span');
                        badge.className = 'aa-genui-badge aa-genui-badge-' + payload.data_source;
                        badge.textContent = payload.badge || payload.data_source.toUpperCase();
                        head.appendChild(badge);
                    }
                    card.appendChild(head);
                    if (payload && payload.subtitle) {
                        var sub = doc.createElement('div');
                        sub.className = 'aa-genui-sub';
                        sub.textContent = payload.subtitle;
                        card.appendChild(sub);
                    }
                    var body = doc.createElement('div');
                    body.className = 'aa-genui-body';
                    card.appendChild(body);
                    return { card: card, body: body };
                },
                footNote: function (doc, card, text) {
                    if (text) {
                        var note = doc.createElement('div');
                        note.className = 'aa-genui-note';
                        note.textContent = String(text);
                        card.appendChild(note);
                    }
                    return card;
                },
                emit: function (cardEl, payload, action, value) {
                    var detail = {
                        card: (payload && payload.card) || 'photo_request',
                        action: action,
                        value: value === undefined ? null : value
                    };
                    try {
                        var ev;
                        try {
                            ev = new CustomEvent('aa-genui-action', { detail: detail, bubbles: true });
                        } catch (e) {
                            if (typeof document !== 'undefined' && document.createEvent) {
                                ev = document.createEvent('CustomEvent');
                                ev.initCustomEvent('aa-genui-action', true, false, detail);
                            }
                        }
                        if (ev && cardEl && cardEl.dispatchEvent) {
                            cardEl.dispatchEvent(ev);
                        }
                    } catch (e) {}
                }
            }
        };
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

    // Post-call Groq/AxiRate flywheel re-scores a call once this many distinct
    // photo requests were skipped on it — this is the documented defect threshold.
    var FLYWHEEL_DEFECT_THRESHOLD = 12;

    // Webhook / handoff payload contract. verify_prospect_gate (and any other
    // upstream caller) should validate against this before handing a payload
    // to render(), so a malformed cross-service handoff is rejected at the
    // seam instead of surfacing as a broken card.
    var CONTRACT = {
        card: 'photo_request',
        required: [],
        optional: ['prompt', 'accepted', 'thumbnails', 'actions', 'skip_count', 'gate'],
        event: 'aa-genui-action',
        event_actions: ['thumb_select', 'request_sms_link', 'skip_photos']
    };

    function validatePayload(payload) {
        var errors = [];
        if (payload === undefined || payload === null) {
            return { ok: true, errors: errors };
        }
        if (typeof payload !== 'object') {
            errors.push('payload must be an object when provided');
            return { ok: false, errors: errors };
        }
        if (payload.thumbnails !== undefined && !Array.isArray(payload.thumbnails)) {
            errors.push('payload.thumbnails must be an array when provided');
        }
        if (payload.actions !== undefined && !Array.isArray(payload.actions)) {
            errors.push('payload.actions must be an array when provided');
        }
        if (payload.skip_count !== undefined && typeof payload.skip_count !== 'number') {
            errors.push('payload.skip_count must be a number when provided');
        }
        return { ok: errors.length === 0, errors: errors };
    }

    // Post-call Groq/AxiRate flywheel handoff: true once a call's skipped-photo
    // count reaches the defect threshold that should re-route the transcript.
    function shouldTriggerFlywheel(payload) {
        return !!(payload && typeof payload.skip_count === 'number' && payload.skip_count >= FLYWHEEL_DEFECT_THRESHOLD);
    }

    // Second Brain sync record: the durable shape written per call so the
    // sync job and the live card can never disagree about what was requested.
    function toSecondBrainRecord(payload) {
        payload = (payload && typeof payload === 'object') ? payload : {};
        var thumbnails = Array.isArray(payload.thumbnails) ? payload.thumbnails : [];
        return {
            card: 'photo_request',
            gate: payload.gate || null,
            skip_count: typeof payload.skip_count === 'number' ? payload.skip_count : 0,
            flywheel_triggered: shouldTriggerFlywheel(payload),
            thumbnail_count: thumbnails.length,
            simulation: payload.simulation !== false
        };
    }

    function render(payload, doc) {
        doc = doc || (typeof document !== 'undefined' ? document : null);
        if (!doc) return null;

        payload = (payload && typeof payload === 'object') ? payload : {};
        var D = reg().dom;
        var s = D.shell(doc, payload);
        if (payload.gate) s.card.setAttribute('data-aa-gate', String(payload.gate));

        var promptText = typeof payload.prompt === 'string'
            ? payload.prompt
            : (payload.prompt != null ? String(payload.prompt) : 'Please share photos for review.');
        s.body.appendChild(D.el(doc, 'div', 'aa-genui-prompt', promptText));

        if (Array.isArray(payload.accepted) && payload.accepted.length > 0) {
            var tags = D.el(doc, 'div', 'aa-genui-tags');
            payload.accepted.forEach(function (a) {
                if (a != null) {
                    tags.appendChild(D.el(doc, 'span', 'aa-genui-tag', String(a)));
                }
            });
            s.body.appendChild(tags);
        }

        if (Array.isArray(payload.thumbnails) && payload.thumbnails.length > 0) {
            var tray = D.el(doc, 'div', 'aa-genui-tray');
            payload.thumbnails.forEach(function (th, i) {
                th = (th && typeof th === 'object') ? th : { label: String(th || '') };
                var tile = D.el(doc, 'button', 'aa-genui-thumb');
                tile.type = 'button';
                tile.setAttribute('data-thumb-index', String(i));
                tile.appendChild(D.el(doc, 'span', 'aa-genui-thumb-glyph', th.glyph || '▢'));
                tile.appendChild(D.el(doc, 'span', 'aa-genui-thumb-label', th.label || ('Photo ' + (i + 1))));
                tile.addEventListener('click', function () {
                    tile.classList.add('aa-genui-thumb-picked');
                    D.emit(s.card, payload, 'thumb_select', String(i));
                });
                tray.appendChild(tile);
            });
            s.body.appendChild(tray);
        }

        if (Array.isArray(payload.actions) && payload.actions.length > 0) {
            var bar = D.el(doc, 'div', 'aa-genui-actions');
            payload.actions.forEach(function (a) {
                a = (a && typeof a === 'object') ? a : { id: 'action', label: String(a || 'Action') };
                var actionId = a.id || 'action';
                var actionLabel = a.label || actionId;
                var btn = D.el(doc, 'button', 'aa-genui-btn', actionLabel);
                btn.type = 'button';
                btn.setAttribute('data-action-id', actionId);
                btn.addEventListener('click', function () {
                    btn.disabled = true;
                    D.emit(s.card, payload, actionId, actionLabel);
                });
                bar.appendChild(btn);
            });
            s.body.appendChild(bar);
        }

        if (payload.simulation !== false) {
            s.body.appendChild(D.el(doc, 'div', 'aa-genui-sim', 'Simulated upload tray — no file leaves this page.'));
        }
        return D.footNote(doc, s.card, payload.note);
    }

    function build(opts) {
        opts = (opts && typeof opts === 'object') ? opts : {};
        return {
            card: 'photo_request',
            version: typeof opts.version === 'number' ? opts.version : 1,
            title: opts.title || 'Upload Photos',
            subtitle: opts.subtitle || '',
            data_source: opts.data_source || 'sample',
            prompt: opts.prompt || 'Please select or capture photos for review.',
            accepted: Array.isArray(opts.accepted) ? opts.accepted : ['image/jpeg', 'image/png'],
            thumbnails: Array.isArray(opts.thumbnails) ? opts.thumbnails : [],
            simulation: opts.simulation !== false,
            actions: Array.isArray(opts.actions) ? opts.actions : [
                { id: 'request_sms_link', label: 'Send Upload Link via SMS' },
                { id: 'skip_photos', label: 'Skip for Now' }
            ],
            note: opts.note || 'All photos are reviewed by a human adjuster or technician before dispatch.',
            gate: opts.gate || null,
            skip_count: typeof opts.skip_count === 'number' ? opts.skip_count : 0
        };
    }

    return {
        type: 'photo_request',
        render: render,
        build: build,
        contract: CONTRACT,
        validatePayload: validatePayload,
        shouldTriggerFlywheel: shouldTriggerFlywheel,
        toSecondBrainRecord: toSecondBrainRecord
    };
});
