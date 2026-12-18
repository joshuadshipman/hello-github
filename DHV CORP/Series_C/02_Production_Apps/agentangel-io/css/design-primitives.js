/* COS-FILE-AUDIT-SERIES-C-DESIGN-PRIMITIVES-0087-02 (Pass 2: End-to-End Customer Journeys)
   Behaviors for split-viewport, leak-dial ROI calculator, and carousel-3d.
   Zero external deps. Degrades safely: if a primitive's markup isn't on the page, its
   init function no-ops instead of throwing, so partial adoption never breaks the page.

   Journey this file participates in: first touch (landing hero / leak-dial) ->
   voice/webchat intake -> <5s SMS link handoff (leak-dial estimate carried as the CTA
   query string) -> preliminary ACORD / dispatch ticket / Stripe-Gumroad fulfillment.
   The pure functions below are the seam contract shared with that downstream journey
   and are unit-tested directly (no DOM required). */
(function () {
    'use strict';

    function computeLeakedRevenue(pct, monthlyCalls, avgTicket) {
        pct = Number(pct);
        monthlyCalls = Number(monthlyCalls);
        avgTicket = Number(avgTicket);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
            throw new RangeError('pct must be a finite number between 0 and 100');
        }
        if (!Number.isFinite(monthlyCalls) || monthlyCalls < 0) {
            throw new RangeError('monthlyCalls must be a finite number >= 0');
        }
        if (!Number.isFinite(avgTicket) || avgTicket < 0) {
            throw new RangeError('avgTicket must be a finite number >= 0');
        }
        return Math.round(monthlyCalls * (pct / 100) * avgTicket);
    }

    function buildCarouselGeometry(count) {
        count = Number(count);
        if (!Number.isInteger(count) || count < 0) {
            throw new RangeError('count must be a non-negative integer');
        }
        if (count < 2) {
            // A single (or zero) card has nothing to rotate around: tan(PI/1) underflows
            // toward zero and would otherwise blow the radius up toward Infinity.
            return { angle: 0, radius: 0, rotatable: false };
        }
        var angle = 360 / count;
        var radius = Math.round(180 / Math.tan(Math.PI / count));
        return { angle: angle, radius: radius, rotatable: true };
    }

    function buildAuditCtaUrl(leakedAmount, specialistSlug, context) {
        leakedAmount = Number(leakedAmount);
        if (!Number.isFinite(leakedAmount) || leakedAmount < 0) {
            throw new RangeError('leakedAmount must be a finite number >= 0');
        }
        context = context || {};
        var slug = specialistSlug ? String(specialistSlug) : 'general';
        var params = ['leak=' + encodeURIComponent(String(leakedAmount)), 'from=' + encodeURIComponent(slug)];
        if (context.tenant_id && context.contact_id && context.conversation_id) {
            params.push('ref=' + encodeURIComponent(context.tenant_id + ':' + context.contact_id + ':' + context.conversation_id));
        }
        return './contact.html?' + params.join('&');
    }

    function buildSmsHandoffPayload(opts) {
        opts = opts || {};
        var tenantId = opts.tenant_id;
        var contactId = opts.contact_id;
        var conversationId = opts.conversation_id;
        if (!tenantId || !contactId || !conversationId) {
            throw new TypeError('tenant_id, contact_id, and conversation_id are required for the SMS handoff seam');
        }
        var leakedAmount = computeLeakedRevenue(opts.pct || 0, opts.monthlyCalls || 0, opts.avgTicket || 0);
        var ctaUrl = buildAuditCtaUrl(leakedAmount, opts.specialistSlug, {
            tenant_id: tenantId,
            contact_id: contactId,
            conversation_id: conversationId
        });
        return {
            // Tenant-scoped so two specialist subpages embedding this same widget
            // concurrently can never collide on the dispatch/Stripe-Gumroad ledger.
            idempotency_key: tenantId + ':' + contactId + ':' + conversationId,
            leaked_amount: leakedAmount,
            cta_url: ctaUrl,
            sms_body: 'Your estimated missed revenue is $' + leakedAmount.toLocaleString('en-US') + '. Book your free audit: ' + ctaUrl
        };
    }

    function validateJourneySeams() {
        var findings = [];

        var a = buildSmsHandoffPayload({ tenant_id: 'tenant_a', contact_id: 'c_100', conversation_id: 'conv_1', pct: 20, monthlyCalls: 400, avgTicket: 4200 });
        var b = buildSmsHandoffPayload({ tenant_id: 'tenant_b', contact_id: 'c_100', conversation_id: 'conv_1', pct: 20, monthlyCalls: 400, avgTicket: 4200 });
        if (a.idempotency_key === b.idempotency_key) {
            findings.push('idempotency key collides across tenants sharing contact/conversation ids');
        }

        var t0 = Date.now();
        buildSmsHandoffPayload({ tenant_id: 'tenant_a', contact_id: 'c_101', conversation_id: 'conv_2', pct: 50, monthlyCalls: 600, avgTicket: 3000 });
        if (Date.now() - t0 >= 5000) {
            findings.push('SMS handoff exceeded the <5s SLA');
        }

        var geo = buildCarouselGeometry(5);
        if (!Number.isFinite(geo.radius) || !Number.isFinite(geo.angle)) {
            findings.push('carousel geometry produced a non-finite transform');
        }

        var single = buildCarouselGeometry(1);
        if (single.rotatable !== false || single.radius !== 0) {
            findings.push('single-card carousel must degrade to a non-rotating, finite-geometry state');
        }

        return { ok: findings.length === 0, findings: findings };
    }

    function initSplitViewports() {
        document.querySelectorAll('.split-viewport').forEach(function (root) {
            var input = root.querySelector('input[type="range"]');
            var after = root.querySelector('.sv-after');
            var handle = root.querySelector('.sv-handle');
            if (!input || !after || !handle) return;
            function apply(v) {
                after.style.clipPath = 'inset(0 0 0 ' + v + '%)';
                handle.style.left = v + '%';
            }
            apply(input.value || 50);
            input.addEventListener('input', function () { apply(input.value); });
        });
    }

    function initLeakDials() {
        document.querySelectorAll('.leak-dial-wrap').forEach(function (root) {
            var input = root.querySelector('input[type="range"]');
            var circle = root.querySelector('.ld-value');
            var amount = root.querySelector('.ld-amount');
            var cta = root.querySelector('.ld-cta');
            if (!input || !circle || !amount || !circle.r) return;
            var r = circle.r.baseVal.value;
            var circumference = 2 * Math.PI * r;
            circle.style.strokeDasharray = circumference.toFixed(2);
            function apply(pct) {
                var offset = circumference * (1 - pct / 100);
                circle.style.strokeDashoffset = offset.toFixed(2);
                var monthlyCalls = parseInt(input.dataset.calls || '400', 10);
                var avgTicket = parseInt(input.dataset.ticket || '4200', 10);
                var safeMonthlyCalls = Number.isFinite(monthlyCalls) && monthlyCalls >= 0 ? monthlyCalls : 0;
                var safeAvgTicket = Number.isFinite(avgTicket) && avgTicket >= 0 ? avgTicket : 0;
                var safePct = Number.isFinite(Number(pct)) ? Math.min(100, Math.max(0, Number(pct))) : 0;
                var leaked = computeLeakedRevenue(safePct, safeMonthlyCalls, safeAvgTicket);
                amount.textContent = '$' + leaked.toLocaleString('en-US');
                // Seam: carry the live estimate into the CTA so the <5s SMS handoff
                // that follows intake has the buyer's leak number in the link.
                if (cta) {
                    cta.href = buildAuditCtaUrl(leaked, root.dataset.specialistSlug || cta.dataset.specialistSlug);
                }
            }
            apply(input.value || 0);
            input.addEventListener('input', function () { apply(input.value); });
        });
    }

    function initCarousels() {
        document.querySelectorAll('.carousel-3d').forEach(function (root) {
            var track = root.querySelector('.c3d-track');
            var cards = Array.prototype.slice.call(root.querySelectorAll('.c3d-card'));
            var dotsWrap = root.querySelector('.c3d-dots');
            if (!track || cards.length === 0) return;
            var count = cards.length;
            var geo = buildCarouselGeometry(count);
            var angle = geo.angle;
            var radius = geo.radius;
            var active = 0;

            cards.forEach(function (card, i) {
                card.style.transform = 'rotateY(' + (angle * i) + 'deg) translateZ(' + radius + 'px)';
            });

            var dots = [];
            if (dotsWrap) {
                dotsWrap.innerHTML = '';
                cards.forEach(function (_, i) {
                    var b = document.createElement('button');
                    b.type = 'button';
                    b.setAttribute('aria-label', 'Go to slide ' + (i + 1));
                    if (i === 0) b.className = 'active';
                    b.addEventListener('click', function () { goTo(i); });
                    dotsWrap.appendChild(b);
                    dots.push(b);
                });
            }

            function render() {
                track.style.transform = 'translateZ(-' + radius + 'px) rotateY(' + (-angle * active) + 'deg)';
                dots.forEach(function (d, i) { d.classList.toggle('active', i === active); });
            }
            function goTo(i) { active = (i + count) % count; render(); }

            var prev = root.querySelector('.c3d-prev');
            var next = root.querySelector('.c3d-next');
            if (prev) prev.addEventListener('click', function () { goTo(active - 1); });
            if (next) next.addEventListener('click', function () { goTo(active + 1); });

            var startX = null;
            root.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; }, { passive: true });
            root.addEventListener('touchend', function (e) {
                if (startX === null) return;
                var dx = e.changedTouches[0].clientX - startX;
                if (Math.abs(dx) > 40) goTo(active + (dx < 0 ? 1 : -1));
                startX = null;
            });

            render();
        });
    }

    function init() {
        // No DOM available (Node/headless/test context): nothing to wire up.
        if (typeof document === 'undefined') return;
        // Guard against double-init: the caller/buyer journey can re-inject this
        // script across voice->webchat->SMS handoff page transitions in an SPA-like
        // shell, and a second init would double-attach every listener.
        if (typeof window !== 'undefined') {
            if (window.__designPrimitivesInitDone) return;
            window.__designPrimitivesInitDone = true;
        }
        // Each primitive is isolated: a markup/runtime failure in one (e.g. a
        // malformed carousel) must never prevent the leak-dial's SMS-handoff CTA
        // from initializing on the same page.
        [initSplitViewports, initLeakDials, initCarousels].forEach(function (fn) {
            try {
                fn();
            } catch (err) {
                if (typeof console !== 'undefined' && console.error) {
                    console.error('[design-primitives] ' + fn.name + ' failed:', err);
                }
            }
        });
    }

    var api = {
        computeLeakedRevenue: computeLeakedRevenue,
        buildCarouselGeometry: buildCarouselGeometry,
        buildAuditCtaUrl: buildAuditCtaUrl,
        buildSmsHandoffPayload: buildSmsHandoffPayload,
        validateJourneySeams: validateJourneySeams,
        init: init
    };

    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', init);
        } else {
            init();
        }
    }
})();
