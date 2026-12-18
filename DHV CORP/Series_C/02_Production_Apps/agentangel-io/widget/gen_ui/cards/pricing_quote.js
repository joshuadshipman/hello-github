/* pricing_quote — tier + selected add-ons + monthly total.

   R6 (price drift): this card invents NOTHING. It renders only what the payload
   supplies, and the schema forces the caller to name `source_authority` — the surface
   the number came from (server.js PRICING is what Stripe actually charges). Per
   PRICE_COHERENCE_GATE.md the roster and the landing pages currently disagree with
   checkout; resolving that is a pricing decision for JD, not something a renderer
   papers over. `hidePrice: true` (VERTICAL_DATA.legal_family) renders
   "Pricing on consultation" instead of any number. */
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

    function render(payload, doc) {
        var D = reg().dom;
        var s = D.shell(doc, payload);
        var hide = payload.hidePrice === true;
        var cur = payload.currency;

        function line(label, cents, cls) {
            var row = D.el(doc, 'div', 'aa-genui-row ' + (cls || ''));
            row.appendChild(D.el(doc, 'span', 'aa-genui-label', label));
            var text = hide ? 'On consultation' : (D.money(cents, cur) || '—');
            row.appendChild(D.el(doc, 'span', 'aa-genui-value', hide ? text : text + '/mo'));
            return row;
        }

        if (payload.tier) {
            s.body.appendChild(line(payload.tier.label, payload.tier.monthly_cents));
        }
        (payload.addons || []).forEach(function (a) {
            s.body.appendChild(line(a.name, a.price_cents, 'aa-genui-row-sub'));
        });
        if (typeof payload.total_cents === 'number' || hide) {
            s.body.appendChild(line('Monthly total', payload.total_cents, 'aa-genui-row-total'));
        }

        s.body.appendChild(D.el(doc, 'div', 'aa-genui-sim', 'Source: ' + payload.source_authority));
        return D.footNote(doc, s.card, payload.note);
    }

    return { type: 'pricing_quote', render: render };
});
