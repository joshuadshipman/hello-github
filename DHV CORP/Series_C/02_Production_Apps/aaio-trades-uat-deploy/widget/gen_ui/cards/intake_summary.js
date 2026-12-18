/* intake_summary — captured-fields card: label/value rows + a tone pill.
   All strings come from the payload and are set with textContent (never innerHTML).

   Pass 7 hardening: this card is a pure synchronous (payload, doc) => DOM function with
   no module-level mutable state, so concurrent/rapid renderCard() calls never cross-talk.
   It is the "intake" stage in the cross-module journey (gen_ui_schema.json journey_map),
   so its two outputs feed deterministic, non-LLM downstream consumers — Jarvis/JEV action
   routing keys off detail.action, and telemetry keys off detail.card/detail.value — and
   both are whitelisted against the schema's own enums/patterns before they ever leave this
   file, so a malformed payload can degrade gracefully instead of corrupting that contract.
   Because every rendered string is payload data read verbatim, EN/ES parity is automatic:
   there is no hardcoded UI copy here to transliterate or drift out of sync. */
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

    /* Mirrors gen_ui_schema.json cards.intake_summary / rules.action_id_pattern exactly.
       render() is reachable directly (bypassing the gate), so these whitelists are the
       card's own last line of defense before a value reaches the DOM className or the
       deterministic action-routing event. */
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
