/* YT-WEB-FOUNDATION-P0-01 — Video Masterclass Design Primitives (interaction layer)
   No deps. Vanilla DOM. Wires: split-viewport drag, revenue-dial animate-on-view,
   3D revolving carousel swipe/click nav.
   COS-FILE-AUDIT-SERIES-C-DESIGN-PRIMITIVES-96CA-02: this file is decorative-only and is not
   wired into any intake/SMS/dispatch/checkout page today. It is hardened defensively so that
   if it is ever included on a journey page, a missing browser API or malformed markup can
   never throw and break the Caller/Buyer first-touch -> intake -> SMS handoff -> ACORD/dispatch
   -> Stripe-Gumroad fulfillment path.
   COS-FILE-AUDIT-SERIES-C-DESIGN-PRIMITIVES-96CA-05: Pass 5 -- 50ms Visual Trust, Mobile UX &
   CRO Conversion. Findings: (1) this file contains zero CTA elements, so the <=2-click CTA
   conversion rule has nothing to audit here directly -- it stays unwired, same as Pass 2 found.
   (2) PALETTE below is the single source of truth for the #172554/#3B82F6/#EEF0F4 brand triad so
   any future wiring of this file into either domain (AIAgentAngel.com or AgentAngel.io) can't
   drift from the shared palette. (3) pointermove drag + the carousel's transform writes are now
   rAF-batched so a drag never does more than one layout-mutating write per frame (50ms visual
   trust budget on a 390x844 mobile viewport). (4) prefers-reduced-motion is honored: the revenue
   dial snaps to its final value and the carousel renders without a CSS transition for users who
   have reduced motion enabled, instead of animating. */
(function () {
    'use strict';

    // Single source of truth for the brand triad across both domains (AIAgentAngel.com,
    // AgentAngel.io). Any file that recolors these widgets should read from here, not
    // hardcode hex values, so the two-domain split can never drift out of palette.
    var PALETTE = {
        navy: '#172554',
        blue: '#3B82F6',
        mist: '#EEF0F4'
    };

    function prefersReducedMotion() {
        try {
            return !!(typeof window !== 'undefined' && window.matchMedia &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        } catch (err) {
            return false;
        }
    }

    // rAF batching: coalesce writes so a drag/pointermove stream issues at most one
    // layout-mutating write per animation frame, keeping each frame under the 50ms budget.
    function rafThrottle(fn) {
        var hasRaf = typeof requestAnimationFrame === 'function';
        var scheduled = false;
        var lastArgs = null;
        return function () {
            lastArgs = arguments;
            if (!hasRaf) { fn.apply(null, lastArgs); return; }
            if (scheduled) return;
            scheduled = true;
            requestAnimationFrame(function () {
                scheduled = false;
                fn.apply(null, lastArgs);
            });
        };
    }

    function initSplitViewports() {
        document.querySelectorAll('.split-viewport').forEach(function (root) {
            var handle = root.querySelector('.sv-handle');
            var after = root.querySelector('.sv-after');
            if (!handle || !after) return;

            var setPos = rafThrottle(function (clientX) {
                var rect = root.getBoundingClientRect();
                var pct = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
                root.style.setProperty('--sv-pos', pct + '%');
            });

            var dragging = false;
            handle.addEventListener('pointerdown', function (e) {
                dragging = true;
                try {
                    if (handle.setPointerCapture) handle.setPointerCapture(e.pointerId);
                } catch (err) { /* capture is best-effort; dragging still works via move/up */ }
            });
            handle.addEventListener('pointermove', function (e) {
                if (dragging) setPos(e.clientX);
            });
            handle.addEventListener('pointerup', function () { dragging = false; });
            root.addEventListener('click', function (e) {
                if (e.target === handle) return;
                setPos(e.clientX);
            });
        });
    }

    function initRevenueDials() {
        var dials = document.querySelectorAll('.revenue-dial');
        if (!dials.length) return;
        if (typeof IntersectionObserver === 'undefined') return;
        var reduceMotion = prefersReducedMotion();
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var dial = entry.target;
                var fill = dial.querySelector('.rd-fill');
                var target = parseFloat(dial.getAttribute('data-value')) || 0;
                var circumference = 439.8;
                var offset = circumference - (target / 100) * circumference;
                if (fill) {
                    if (reduceMotion && fill.style) fill.style.transition = 'none';
                    fill.style.strokeDashoffset = String(offset);
                }
                observer.unobserve(dial);
            });
        }, { threshold: 0.4 });
        dials.forEach(function (d) { observer.observe(d); });
    }

    function initCarousels3d() {
        document.querySelectorAll('.carousel-3d').forEach(function (root) {
            var ring = root.querySelector('.c3d-ring');
            var items = root.querySelectorAll('.c3d-item');
            var n = items.length;
            if (!ring || n === 0) return;
            var reduceMotion = prefersReducedMotion();
            if (reduceMotion && ring.style) ring.style.transition = 'none';
            var radius = n === 1 ? 0 : Math.round(140 / Math.tan(Math.PI / n));
            items.forEach(function (item, i) {
                var angle = (360 / n) * i;
                item.style.transform = 'rotateY(' + angle + 'deg) translateZ(' + radius + 'px)';
            });
            var current = 0;
            var render = rafThrottle(function () {
                ring.style.transform = 'rotateY(' + (-(360 / n) * current) + 'deg)';
            });
            var prev = root.querySelector('.c3d-prev');
            var next = root.querySelector('.c3d-next');
            if (prev) prev.addEventListener('click', function () { current = (current - 1 + n) % n; render(); });
            if (next) next.addEventListener('click', function () { current = (current + 1) % n; render(); });

            var startX = null;
            root.addEventListener('pointerdown', function (e) { startX = e.clientX; });
            root.addEventListener('pointerup', function (e) {
                if (startX === null) return;
                var dx = e.clientX - startX;
                if (dx > 40) { current = (current - 1 + n) % n; render(); }
                else if (dx < -40) { current = (current + 1) % n; render(); }
                startX = null;
            });
            render();
        });
    }

    function init() {
        // Each widget is isolated so a failure in one (e.g. missing browser API)
        // can never block the others or bubble up onto a journey page's global error path.
        [initSplitViewports, initRevenueDials, initCarousels3d].forEach(function (fn) {
            try { fn(); } catch (err) { /* decorative widget; never block page/journey */ }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // Expose the palette for any future cross-file consumer without creating a hard
    // module dependency (this file stays a plain <script>, no build step).
    if (typeof window !== 'undefined') {
        window.AA_DESIGN_PRIMITIVES_PALETTE = PALETTE;
    }
})();
