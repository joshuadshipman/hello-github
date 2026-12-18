/*
 * gen_ui_registry.js — Generative UI card registry for the AgentAngel demo widget.
 *
 * Pattern: a bot turn emits a typed JSON payload → the gate validates it against
 * gen_ui_schema.json → the registry looks the type up and hands the payload to a
 * renderer, which returns DOM. The registry holds ZERO card markup and never
 * imports a card module by name.
 *
 * Browser:  window.AAGenUI  (card <script> tags self-register against it)
 * Node:     module.exports  (cards under ./cards are auto-loaded from disk)
 *
 * Zero dependencies. No network. No inline event handlers.
 */
(function (root, factory) {
    'use strict';
    var api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
        api._loadCardsFromDisk();
    } else {
        root.AAGenUI = api;
        api._ensureStylesheet();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var renderers = {};
    var builders = {};

    function schema() {
        if (typeof window !== 'undefined' && window.AA_GEN_UI_SCHEMA) return window.AA_GEN_UI_SCHEMA;
        if (typeof module === 'object' && typeof require === 'function') {
            var fs = require('fs'), path = require('path');
            return JSON.parse(fs.readFileSync(path.join(__dirname, 'gen_ui_schema.json'), 'utf8'));
        }
        return null;
    }

    function gate() {
        if (typeof window !== 'undefined' && window.AAGenUIGate) return window.AAGenUIGate;
        if (typeof module === 'object' && typeof require === 'function') return require('./gen_ui_gate.js');
        return null;
    }

    /**
     * registerCard(type, renderer)
     * renderer is a pure function (payload, doc) => HTMLElement.
     * Double-registration throws — a silent overwrite would make two cards of the
     * same name fight, and the loser would be invisible in review.
     */
    function registerCard(type, renderer) {
        if (typeof type !== 'string' || !/^[a-z0-9_]+$/.test(type)) {
            throw new Error('AAGenUI.registerCard: type must match ^[a-z0-9_]+$, got "' + type + '"');
        }
        if (typeof renderer !== 'function') {
            throw new Error('AAGenUI.registerCard: renderer for "' + type + '" must be a function');
        }
        if (Object.prototype.hasOwnProperty.call(renderers, type)) {
            throw new Error('AAGenUI.registerCard: "' + type + '" is already registered');
        }
        renderers[type] = renderer;
        return type;
    }

    /* Optional payload builder, e.g. telemetry_dashboard turns VERTICAL_DATA.dashboard
       into a valid card payload so demo_widget.js carries no payload shaping logic. */
    function registerBuilder(type, fn) {
        if (typeof fn !== 'function') throw new Error('AAGenUI.registerBuilder: builder for "' + type + '" must be a function');
        builders[type] = fn;
        return type;
    }

    function listCardTypes() {
        return Object.keys(renderers);
    }

    function validate(payload) {
        var g = gate(), s = schema();
        if (!g || !s) return { ok: false, errors: ['gen_ui: gate or schema unavailable'] };
        return g.validate(payload, s);
    }

    /**
     * renderCard(payload, mountEl) -> HTMLElement | null
     * Returns null (and logs) on a rejected payload so the caller can fall back to text.
     */
    function renderCard(payload, mountEl) {
        var res = validate(payload);
        if (!res.ok) {
            if (typeof console !== 'undefined' && console.warn) {
                console.warn('[gen_ui] payload rejected: ' + res.errors.join(' | '));
            }
            return null;
        }
        var renderer = renderers[payload.card];
        if (!renderer) {
            if (typeof console !== 'undefined' && console.warn) {
                console.warn('[gen_ui] no renderer registered for "' + payload.card + '"');
            }
            return null;
        }
        var doc = (mountEl && mountEl.ownerDocument) || (typeof document !== 'undefined' ? document : null);
        if (!doc) return null;
        var el;
        try {
            el = renderer(payload, doc);
        } catch (e) {
            if (typeof console !== 'undefined' && console.warn) {
                console.warn('[gen_ui] renderer "' + payload.card + '" threw: ' + e.message);
            }
            return null;
        }
        if (!el) return null;
        el.setAttribute('data-aa-card', payload.card);
        if (mountEl) mountEl.appendChild(el);
        return el;
    }

    /* ---- shared DOM helpers used by every card (textContent only, never innerHTML) ---- */

    function el(doc, tag, cls, text) {
        var n = doc.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined && text !== null) n.textContent = String(text);
        return n;
    }

    /* Card shell: header (title + optional data-source badge) + body. IA-01 lives here:
       if the payload declares a data_source, the badge is rendered, not footnoted. */
    function shell(doc, payload) {
        var card = el(doc, 'div', 'aa-genui-card');
        var head = el(doc, 'div', 'aa-genui-head');
        head.appendChild(el(doc, 'span', 'aa-genui-title', payload.title || ''));
        if (payload.data_source) {
            var badge = el(doc, 'span',
                'aa-genui-badge aa-genui-badge-' + payload.data_source,
                payload.badge || payload.data_source.toUpperCase());
            head.appendChild(badge);
        }
        card.appendChild(head);
        if (payload.subtitle) card.appendChild(el(doc, 'div', 'aa-genui-sub', payload.subtitle));
        var body = el(doc, 'div', 'aa-genui-body');
        card.appendChild(body);
        return { card: card, body: body };
    }

    function footNote(doc, card, text) {
        if (text) card.appendChild(el(doc, 'div', 'aa-genui-note', text));
        return card;
    }

    /* Fires on the card element and bubbles to the mount point. The ONLY way a card
       talks to the page — no inline onclick, no window.AgentAngel.* (see D1/R4). */
    function emit(cardEl, payload, action, value) {
        var ev;
        var detail = { card: payload.card, action: action, value: value === undefined ? null : value };
        try {
            ev = new CustomEvent('aa-genui-action', { detail: detail, bubbles: true });
        } catch (e) {
            ev = document.createEvent('CustomEvent');
            ev.initCustomEvent('aa-genui-action', true, false, detail);
        }
        cardEl.dispatchEvent(ev);
    }

    function money(cents, currency) {
        if (typeof cents !== 'number') return null;
        var sym = currency === 'USD' ? '$' : '';
        return sym + (cents / 100).toFixed(2).replace(/\.00$/, '');
    }

    /* ---- environment plumbing ---- */

    /* Node: load every card module in ./cards without naming one. */
    function _loadCardsFromDisk() {
        var fs = require('fs'), path = require('path');
        var dir = path.join(__dirname, 'cards');
        if (!fs.existsSync(dir)) return;
        fs.readdirSync(dir).filter(function (f) { return /\.js$/.test(f); }).sort().forEach(function (f) {
            var mod = require(path.join(dir, f));
            if (mod && mod.type && typeof mod.render === 'function') {
                registerCard(mod.type, mod.render);
                if (typeof mod.build === 'function') registerBuilder(mod.type, mod.build);
            }
        });
    }

    /* Browser: demo_widget.js is embedded on 6 pages; only index.html carries the
       explicit <link>. Self-attach the stylesheet so a card can never paint unstyled. */
    function _ensureStylesheet() {
        try {
            if (typeof document === 'undefined') return;
            if (document.querySelector('link[data-aa-genui-css]')) return;
            var src = (document.currentScript && document.currentScript.src) || '';
            var href = src ? src.replace(/gen_ui_registry\.js.*$/, 'gen_ui.css') : 'widget/gen_ui/gen_ui.css';
            if (document.querySelector('link[href$="gen_ui.css"]')) return;
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            link.setAttribute('data-aa-genui-css', '1');
            document.head.appendChild(link);
        } catch (e) { /* styling is best-effort; never break the page over it */ }
    }

    return {
        registerCard: registerCard,
        registerBuilder: registerBuilder,
        listCardTypes: listCardTypes,
        renderCard: renderCard,
        validate: validate,
        builders: builders,
        dom: { el: el, shell: shell, footNote: footNote, emit: emit, money: money },
        _loadCardsFromDisk: _loadCardsFromDisk,
        _ensureStylesheet: _ensureStylesheet
    };
});
