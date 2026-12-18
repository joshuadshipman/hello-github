/* objection_rebuttal — objection → rebuttal pairs as an expandable list.
   Feeds the existing "🛡️ Test Objections & Rebuttals" action (#aa-btn-objections).

   Pass 3 cross-system seams: this card never calls out over the network (see
   gen_ui_registry.js header), so downstream services never read its DOM or
   event stream directly. They integrate through three pure, deterministic
   exports below instead:
     - CONTRACT / validatePayload  -> the webhook payload contract a caller
       (verify_prospect_gate, a replay harness, a webhook relay) must satisfy
       before this card is asked to render, so a bad handoff fails loud and
       early instead of as a blank card downstream.
     - shouldTriggerFlywheel       -> the post-call 12-defect Groq/AxiRate
       flywheel trigger: once a call surfaces >=12 distinct objections, the
       orchestrator re-routes the transcript through the Groq/AxiRate scoring
       flywheel. This card is the only place that knows the objection count,
       so it is the single source of truth for that threshold check.
     - toSecondBrainRecord         -> the exact shape the Second Brain sync
       job writes per call; kept here so the mapping from payload -> record
       cannot drift out of sync with what render() actually displayed. */
(function (root, factory) {
    'use strict';
    var mod = factory(function () {
        if (typeof window !== 'undefined' && window.AAGenUI) return window.AAGenUI;
        return require('../gen_ui_registry.js');
    });
    if (typeof module === 'object' && module.exports) module.exports = mod;
    else if (root.AAGenUI) root.AAGenUI.registerCard(mod.type, mod.render);
})(typeof self !== 'undefined' ? self : this, function (reg) {
    'use strict';

    // Post-call Groq/AxiRate flywheel re-scores a call once this many distinct
    // objections were raised — this is the documented defect threshold.
    var FLYWHEEL_DEFECT_THRESHOLD = 12;

    // Webhook / handoff payload contract. verify_prospect_gate (and any other
    // upstream caller) should validate against this before handing a payload
    // to render(), so a malformed cross-service handoff is rejected at the
    // seam instead of surfacing as a broken card.
    var CONTRACT = {
        card: 'objection_rebuttal',
        required: ['items'],
        item_required: ['objection', 'rebuttal'],
        event: 'aa-genui-action',
        event_actions: ['expand']
    };

    function validatePayload(payload) {
        var errors = [];
        if (!payload || typeof payload !== 'object') {
            errors.push('payload must be an object');
            return { ok: false, errors: errors };
        }
        if (!Array.isArray(payload.items)) {
            errors.push('payload.items must be an array');
        } else {
            payload.items.forEach(function (item, i) {
                if (!item || typeof item !== 'object') {
                    errors.push('items[' + i + '] must be an object');
                    return;
                }
                if (typeof item.objection !== 'string' || !item.objection) {
                    errors.push('items[' + i + '].objection must be a non-empty string');
                }
                if (typeof item.rebuttal !== 'string' || !item.rebuttal) {
                    errors.push('items[' + i + '].rebuttal must be a non-empty string');
                }
            });
        }
        return { ok: errors.length === 0, errors: errors };
    }

    // Post-call Groq/AxiRate flywheel handoff: true once the call's objection
    // count reaches the defect threshold that should re-route the transcript.
    function shouldTriggerFlywheel(payload) {
        return !!(payload && Array.isArray(payload.items) && payload.items.length >= FLYWHEEL_DEFECT_THRESHOLD);
    }

    // Second Brain sync record: the durable shape written per call so the
    // sync job and the live card can never disagree about what was shown.
    function toSecondBrainRecord(payload) {
        var items = (payload && Array.isArray(payload.items)) ? payload.items : [];
        return {
            card: 'objection_rebuttal',
            gate: (payload && payload.gate) || null,
            objection_count: items.length,
            flywheel_triggered: shouldTriggerFlywheel(payload),
            objections: items.map(function (item) {
                return {
                    objection: (item && item.objection) || null,
                    rebuttal: (item && item.rebuttal) || null
                };
            })
        };
    }

    function render(payload, doc) {
        var D = reg().dom;
        if (!payload || !Array.isArray(payload.items)) {
            throw new Error('objection_rebuttal.render: payload.items must be an array (verify_prospect_gate handoff contract violated)');
        }
        var s = D.shell(doc, payload);
        if (payload.gate) s.card.setAttribute('data-aa-gate', String(payload.gate));
        var list = D.el(doc, 'div', 'aa-genui-list');

        payload.items.forEach(function (item, i) {
            item = item || {};
            var row = D.el(doc, 'div', 'aa-genui-expand');
            row.setAttribute('data-aa-objection-index', String(i));
            var head = D.el(doc, 'button', 'aa-genui-expand-head');
            head.type = 'button';
            head.setAttribute('aria-expanded', 'false');
            head.appendChild(D.el(doc, 'span', 'aa-genui-expand-label', item.objection));
            var chev = D.el(doc, 'span', 'aa-genui-chev', '+');
            head.appendChild(chev);

            var bodyEl = D.el(doc, 'div', 'aa-genui-expand-body', item.rebuttal);
            bodyEl.hidden = true;

            head.addEventListener('click', function () {
                var open = bodyEl.hidden;
                bodyEl.hidden = !open;
                chev.textContent = open ? '−' : '+';
                head.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) D.emit(s.card, payload, 'expand', String(i));
            });

            row.appendChild(head);
            row.appendChild(bodyEl);
            list.appendChild(row);
        });

        s.body.appendChild(list);
        return D.footNote(doc, s.card, payload.note);
    }

    return {
        type: 'objection_rebuttal',
        render: render,
        contract: CONTRACT,
        validatePayload: validatePayload,
        shouldTriggerFlywheel: shouldTriggerFlywheel,
        toSecondBrainRecord: toSecondBrainRecord
    };
});
