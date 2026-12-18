/* appointment_slots — 2-4 tappable dispatch-window buttons.
   Grounded in gen_ui_schema.json "appointment_slots" and the dispatch stage of
   api/chat.js's workflow (see gen_ui_schema.json rules.workflow_stage mapping).

   Hard constraint: this card performs NO booking and NO network call. There is no
   fetch, no form submit. Tapping a slot only emits an aa-genui-action event so the
   demo can narrate what would happen. CRO: one tap is the entire conversion path
   (slot tap -> aa-genui-action), so this satisfies the <=2-click CTA budget. */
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

        if (payload.slots && payload.slots.length) {
            var grid = D.el(doc, 'div', 'aa-genui-slots');
            var picked = false;
            payload.slots.forEach(function (slot) {
                var cls = 'aa-genui-slot';
                if (slot.tone === 'urgent' || slot.tone === 'positive') {
                    cls += ' aa-genui-tone-' + slot.tone;
                }
                var btn = D.el(doc, 'button', cls);
                btn.type = 'button';
                btn.setAttribute('data-slot-id', slot.id);
                btn.appendChild(D.el(doc, 'span', 'aa-genui-slot-label', slot.label));
                if (slot.detail) {
                    btn.appendChild(D.el(doc, 'span', 'aa-genui-slot-detail', slot.detail));
                }
                btn.addEventListener('click', function () {
                    if (picked) return;
                    picked = true;
                    btn.classList.add('aa-genui-slot-picked');
                    D.emit(s.card, payload, slot.id, slot.label);
                });
                grid.appendChild(btn);
            });
            s.body.appendChild(grid);
        }

        if (payload.simulation !== false) {
            s.body.appendChild(D.el(doc, 'div', 'aa-genui-sim', 'Simulated scheduling — nothing is booked, no one is dialed.'));
        }
        return D.footNote(doc, s.card, payload.note);
    }

    return { type: 'appointment_slots', render: render };
});
