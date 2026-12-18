/* intake_summary — captured-fields card: label/value rows + a tone pill.
   All strings come from the payload and are set with textContent (never innerHTML). */
(function (root, factory) {
    'use strict';
    var mod = factory(function () {
        if (typeof window !== 'undefined' && window.AAGenUI) return window.AAGenUI;
        /* Pass 2 journey-seam fix: this card is deployed under Generalist_Webchat/,
           not alongside the registry, so '../gen_ui_registry.js' never resolved on
           the Node side (SSR / dispatch-ticket / fulfillment scripts) and threw
           before the SMS-handoff emit could ever fire. Resolve the real shared
           registry location, with the sibling path kept as a fallback in case this
           card is ever colocated with it again. */
        try {
            return require('../agentangel-io/widget/gen_ui/gen_ui_registry.js');
        } catch (e) {
            return require('../gen_ui_registry.js');
        }
    });
    if (typeof module === 'object' && module.exports) module.exports = mod;
    else if (root.AAGenUI) root.AAGenUI.registerCard(mod.type, mod.render);
})(typeof self !== 'undefined' ? self : this, function (reg) {
    'use strict';

    /* Pass 3 cross-system hardening: this card sits at the "intake" stage of the
       journey (gen_ui_schema.json journey_map) and its D.emit() detail is the
       webhook payload contract consumed downstream by the post-call Groq/AxiRate
       flywheel, verify_prospect_gate, and Second Brain sync. Those consumers key
       off detail.action/detail.value verbatim, so an un-whitelisted action id or
       a double-fired click would cross that seam as a corrupt or duplicate
       cross-service state transition. Mirrors the canonical registered card at
       agentangel-io/widget/gen_ui/cards/intake_summary.js exactly so the two
       copies never diverge on the contract. */
    var TONE_ENUM = ['normal', 'urgent', 'positive'];
    var ACTION_ID_RE = /^[a-z0-9_]+$/;

    function render(payload, doc) {
        var D = reg().dom;
        var s = D.shell(doc, payload);

        var fields = Array.isArray(payload.fields) ? payload.fields : [];
        fields.forEach(function (f) {
            if (!f || typeof f.label !== 'string' || typeof f.value !== 'string') return;
            var row = D.el(doc, 'div', 'aa-genui-row');
            row.appendChild(D.el(doc, 'span', 'aa-genui-label', f.label));
            var val = D.el(doc, 'span', 'aa-genui-value', f.value);
            if (f.tone && f.tone !== 'normal' && TONE_ENUM.indexOf(f.tone) !== -1) {
                val.className = 'aa-genui-value aa-genui-pill aa-genui-tone-' + f.tone;
            }
            row.appendChild(val);
            s.body.appendChild(row);
        });

        var actions = Array.isArray(payload.actions) ? payload.actions : [];
        if (actions.length) {
            var bar = D.el(doc, 'div', 'aa-genui-actions');
            var wired = 0;
            actions.forEach(function (a) {
                if (!a || typeof a.id !== 'string' || !ACTION_ID_RE.test(a.id) || typeof a.label !== 'string') return;
                var btn = D.el(doc, 'button', 'aa-genui-btn', a.label);
                btn.type = 'button';
                var fired = false;
                btn.addEventListener('click', function () {
                    if (fired) return;
                    fired = true;
                    btn.disabled = true;
                    D.emit(s.card, payload, a.id, a.label);
                });
                bar.appendChild(btn);
                wired++;
            });
            if (wired) s.body.appendChild(bar);
        }

        return D.footNote(doc, s.card, payload.note);
    }

    return { type: 'intake_summary', render: render };
});
