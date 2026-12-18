/* AgentAngel.io design primitives runtime: split-viewport drag, revenue-leakage dial, 3D carousel.
 * Hardened, zero-dependency, accessible, SSR/Node-safe.
 * Pass 7: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification:
 * Cross-module telemetry contracts, Jarvis/JEV non-LLM deterministic signal routing,
 * bilingual EN/ES parity, and high-concurrency stress resilience.
 */
(function (root, factory) {
    "use strict";
    if (typeof module !== "undefined" && module.exports) {
        module.exports = factory();
    } else {
        var exports = factory();
        root.AgentAngelDesignPrimitives = exports;
        root.AgentAngelPrimitives = exports; // convenience alias
    }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function () {
    "use strict";

    /* =========================================================================
     * Bilingual EN/ES Dictionaries & Parity Contracts
     * ========================================================================= */
    var I18N = {
        en: {
            severe: "Severe Leakage",
            moderate: "Moderate Leakage",
            healthy: "Healthy",
            splitLabel: "Comparison Slider",
            dialLabel: "Revenue Leakage Gauge",
            carouselLabel: "Interactive Showcase 3D",
            next: "Next",
            prev: "Previous"
        },
        es: {
            severe: "Fuga Severa",
            moderate: "Fuga Moderada",
            healthy: "Saludable",
            splitLabel: "Deslizador de Comparación",
            dialLabel: "Medidor de Pérdida de Ingresos",
            carouselLabel: "Muestra Interactiva 3D",
            next: "Siguiente",
            prev: "Anterior"
        }
    };

    /**
     * Resolve localized dial threshold status text (Bilingual EN/ES parity).
     */
    function getLocalizedDialStatus(pct, lang) {
        var l = (lang && String(lang).toLowerCase().indexOf("es") === 0) ? "es" : "en";
        var p = Number(pct);
        if (isNaN(p)) p = 0;
        var dict = I18N[l] || I18N.en;
        if (p >= 60) return dict.severe;
        if (p >= 30) return dict.moderate;
        return dict.healthy;
    }

    /* =========================================================================
     * Jarvis/JEV Non-LLM Deterministic Signal Routing & Mirofish Telemetry
     * ========================================================================= */
    var signalSubscribers = [];

    /**
     * Register a non-LLM signal subscriber for Jarvis/JEV deterministic routing.
     */
    function registerSignalSubscriber(fn) {
        if (typeof fn === "function" && signalSubscribers.indexOf(fn) === -1) {
            signalSubscribers.push(fn);
        }
        return function unsubscribe() {
            var idx = signalSubscribers.indexOf(fn);
            if (idx !== -1) signalSubscribers.splice(idx, 1);
        };
    }

    /**
     * Route deterministic signal without LLM involvement.
     */
    function routeDeterministicSignal(channel, payload) {
        if (!channel || typeof channel !== "string") return null;
        var signal = {
            source: "agentangel-design-primitives",
            channel: channel,
            payload: payload || {},
            timestamp: Date.now(),
            router: "jarvis-jev-deterministic-v1"
        };
        for (var i = 0; i < signalSubscribers.length; i++) {
            try {
                signalSubscribers[i](signal);
            } catch (_) {}
        }
        if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
            try {
                var customEvt = new CustomEvent("agentangel:signal", { detail: signal });
                window.dispatchEvent(customEvt);
            } catch (_) {}
        }
        return signal;
    }

    /**
     * Emit OSINT / Mirofish cross-module telemetry payload.
     */
    function emitTelemetry(moduleName, eventType, data) {
        var telemetryPayload = {
            contract: "mirofish-osint-telemetry-v1",
            module: moduleName || "design-primitives",
            eventType: eventType || "interaction",
            data: data || {},
            timestamp: Date.now(),
            deterministic: true
        };
        routeDeterministicSignal("telemetry:" + (moduleName || "general"), telemetryPayload);
        return telemetryPayload;
    }

    /* =========================================================================
     * Pure Math & Logic Primitives (deterministic & testable)
     * ========================================================================= */

    /**
     * Calculate clamped split viewport position percentage [0..100].
     * Avoids divide-by-zero if container has zero or negative width.
     */
    function calculateSplitPos(clientX, rectLeft, rectWidth) {
        if (!rectWidth || rectWidth <= 0 || isNaN(rectWidth)) {
            return 50;
        }
        var rawPct = ((clientX - rectLeft) / rectWidth) * 100;
        if (isNaN(rawPct)) return 50;
        return Math.min(100, Math.max(0, Math.round(rawPct * 100) / 100));
    }

    /**
     * Calculate SVG circle circumference given radius.
     * Fallbacks to standard radius 40 if invalid.
     */
    function calculateCircumference(radius) {
        var r = Number(radius);
        if (isNaN(r) || r <= 0) r = 40;
        return 2 * Math.PI * r;
    }

    /**
     * Calculate SVG circle stroke dashoffset from circumference and percentage.
     */
    function calculateDialOffset(circumference, pct) {
        var c = Number(circumference);
        if (isNaN(c) || c <= 0) c = calculateCircumference(40);
        var p = Number(pct);
        if (isNaN(p)) p = 0;
        p = Math.min(100, Math.max(0, p));
        return c * (1 - p / 100);
    }

    /**
     * Return brand threshold color for revenue leakage dial:
     * - Red (#DC2626) for severe leakage >= 60%
     * - Amber (#D97706) for moderate leakage >= 30%
     * - Emerald (#059669) for healthy / low leakage < 30%
     */
    function getDialColor(pct) {
        var p = Number(pct);
        if (isNaN(p)) p = 0;
        return p >= 60 ? "#DC2626" : p >= 30 ? "#D97706" : "#059669";
    }

    /**
     * Calculate 3D carousel angular step size in degrees (360 / n).
     */
    function calculateCarouselStep(n) {
        var count = parseInt(n, 10);
        if (isNaN(count) || count <= 0) return 360;
        return 360 / count;
    }

    /**
     * Normalize an angle in degrees into [-360..360].
     */
    function normalizeAngle(deg) {
        var d = Number(deg);
        if (isNaN(d)) return 0;
        return d % 360;
    }

    /* =========================================================================
     * DOM Initializers & Interactive Controllers
     * ========================================================================= */

    var activeCarousels = [];

    /**
     * 1. Split Viewport Drag & Keyboard Controller
     */
    function initSplitViewports(root) {
        var doc = typeof document !== "undefined" ? document : null;
        var scope = root || doc;
        if (!scope || typeof scope.querySelectorAll !== "function") return [];
        var elements = scope.querySelectorAll(".split-viewport");
        var controllers = [];

        elements.forEach(function (el) {
            if (el.getAttribute("data-sv-initialized") === "true") return;
            el.setAttribute("data-sv-initialized", "true");

            if (!el.hasAttribute("tabindex")) {
                el.setAttribute("tabindex", "0");
            }
            if (!el.hasAttribute("role")) {
                el.setAttribute("role", "separator");
            }
            var elLang = el.getAttribute("lang") || (doc && doc.documentElement && doc.documentElement.lang) || "en";
            var ariaLabel = (elLang.indexOf("es") === 0) ? I18N.es.splitLabel : I18N.en.splitLabel;
            if (!el.hasAttribute("aria-label")) {
                el.setAttribute("aria-label", ariaLabel);
            }
            el.setAttribute("aria-orientation", "horizontal");
            el.setAttribute("aria-valuemin", "0");
            el.setAttribute("aria-valuemax", "100");

            var setPos = function (clientX) {
                var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : { left: 0, width: 100 };
                var pct = calculateSplitPos(clientX, rect.left, rect.width);
                el.style.setProperty("--sv-pos", pct + "%");
                el.setAttribute("aria-valuenow", String(pct));
                emitTelemetry("split-viewport", "pos_change", { position: pct });
                return pct;
            };

            // Set initial position if not defined
            var initialStyle = typeof getComputedStyle !== "undefined" ? getComputedStyle(el).getPropertyValue("--sv-pos") : "";
            var initialPos = parseFloat(initialStyle) || 50;
            el.style.setProperty("--sv-pos", initialPos + "%");
            el.setAttribute("aria-valuenow", String(initialPos));

            var dragging = false;

            var onPointerDown = function (e) {
                dragging = true;
                if (typeof el.setPointerCapture === "function" && e.pointerId != null) {
                    try { el.setPointerCapture(e.pointerId); } catch (_) {}
                }
                setPos(e.clientX);
            };

            var onPointerMove = function (e) {
                if (dragging) {
                    setPos(e.clientX);
                }
            };

            var onPointerEnd = function (e) {
                if (!dragging) return;
                dragging = false;
                if (typeof el.releasePointerCapture === "function" && e && e.pointerId != null) {
                    try { el.releasePointerCapture(e.pointerId); } catch (_) {}
                }
            };

            el.addEventListener("pointerdown", onPointerDown);
            el.addEventListener("pointermove", onPointerMove);
            el.addEventListener("pointerup", onPointerEnd);
            el.addEventListener("pointercancel", onPointerEnd);

            var onKeyDown = function (e) {
                var cur = parseFloat(el.getAttribute("aria-valuenow")) || 50;
                var updated = null;

                if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                    updated = Math.max(0, cur - 5);
                } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                    updated = Math.min(100, cur + 5);
                } else if (e.key === "PageDown") {
                    updated = Math.max(0, cur - 10);
                } else if (e.key === "PageUp") {
                    updated = Math.min(100, cur + 10);
                } else if (e.key === "Home") {
                    updated = 0;
                } else if (e.key === "End") {
                    updated = 100;
                }

                if (updated !== null) {
                    if (typeof e.preventDefault === "function") e.preventDefault();
                    el.style.setProperty("--sv-pos", updated + "%");
                    el.setAttribute("aria-valuenow", String(updated));
                    emitTelemetry("split-viewport", "key_nav", { position: updated, key: e.key });
                }
            };

            el.addEventListener("keydown", onKeyDown);

            controllers.push({
                element: el,
                setPosition: function (pct) {
                    var p = Math.min(100, Math.max(0, Number(pct) || 0));
                    el.style.setProperty("--sv-pos", p + "%");
                    el.setAttribute("aria-valuenow", String(p));
                    emitTelemetry("split-viewport", "programmatic_set", { position: p });
                },
                destroy: function () {
                    el.removeAttribute("data-sv-initialized");
                    el.removeEventListener("pointerdown", onPointerDown);
                    el.removeEventListener("pointermove", onPointerMove);
                    el.removeEventListener("pointerup", onPointerEnd);
                    el.removeEventListener("pointercancel", onPointerEnd);
                    el.removeEventListener("keydown", onKeyDown);
                }
            });
        });

        return controllers;
    }

    /**
     * 2. Revenue Leakage SVG Dial Controller
     */
    function initRevenueLeakageDials(root) {
        var doc = typeof document !== "undefined" ? document : null;
        var scope = root || doc;
        if (!scope || typeof scope.querySelectorAll !== "function") return [];
        var wrappers = scope.querySelectorAll("[data-rl-dial]");
        var controllers = [];

        wrappers.forEach(function (wrap) {
            if (wrap.getAttribute("data-rl-initialized") === "true") return;
            wrap.setAttribute("data-rl-initialized", "true");

            var circle = wrap.querySelector(".rl-arc");
            var out = wrap.querySelector(".rl-dial-value");
            var input = wrap.querySelector("input[type=range]");

            if (!circle || !input) return;

            var wrapLang = wrap.getAttribute("lang") || (doc && doc.documentElement && doc.documentElement.lang) || "en";
            var ariaLabel = (wrapLang.indexOf("es") === 0) ? I18N.es.dialLabel : I18N.en.dialLabel;
            if (!wrap.hasAttribute("aria-label")) {
                wrap.setAttribute("aria-label", ariaLabel);
            }

            // Safe radius resolution (supports circle.r.baseVal or SVG attribute 'r')
            var r = 40;
            if (circle.r && circle.r.baseVal && typeof circle.r.baseVal.value === "number") {
                r = circle.r.baseVal.value;
            } else if (typeof circle.getAttribute === "function" && circle.getAttribute("r")) {
                r = parseFloat(circle.getAttribute("r")) || 40;
            }

            var circumference = calculateCircumference(r);
            circle.style.strokeDasharray = circumference.toFixed(2);

            var render = function () {
                var val = Number(input.value);
                var pct = isNaN(val) ? 0 : Math.min(100, Math.max(0, val));
                var offset = calculateDialOffset(circumference, pct);

                circle.style.strokeDashoffset = offset.toFixed(2);
                circle.style.stroke = getDialColor(pct);

                if (out) {
                    out.textContent = pct + "%";
                }
                wrap.setAttribute("aria-valuenow", String(pct));
                var statusText = getLocalizedDialStatus(pct, wrapLang);
                wrap.setAttribute("data-status-text", statusText);

                emitTelemetry("revenue-leakage-dial", "dial_render", {
                    percentage: pct,
                    color: getDialColor(pct),
                    status: statusText,
                    language: wrapLang
                });
            };

            input.addEventListener("input", render);
            input.addEventListener("change", render);
            render();

            controllers.push({
                element: wrap,
                setValue: function (val) {
                    input.value = val;
                    render();
                },
                destroy: function () {
                    wrap.removeAttribute("data-rl-initialized");
                    input.removeEventListener("input", render);
                    input.removeEventListener("change", render);
                }
            });
        });

        return controllers;
    }

    /**
     * 3. 3D Carousel Controller
     */
    function initCarousels3d(root) {
        var doc = typeof document !== "undefined" ? document : null;
        var win = typeof window !== "undefined" ? window : null;
        var scope = root || doc;
        if (!scope || typeof scope.querySelectorAll !== "function") return [];
        var carousels = scope.querySelectorAll(".carousel-3d");
        var controllers = [];

        carousels.forEach(function (el) {
            if (el.getAttribute("data-c3d-initialized") === "true") return;
            el.setAttribute("data-c3d-initialized", "true");

            var track = el.querySelector(".c3d-track");
            if (!track) return;

            var elLang = el.getAttribute("lang") || (doc && doc.documentElement && doc.documentElement.lang) || "en";
            var ariaLabel = (elLang.indexOf("es") === 0) ? I18N.es.carouselLabel : I18N.en.carouselLabel;
            if (!el.hasAttribute("aria-label")) {
                el.setAttribute("aria-label", ariaLabel);
            }

            var items = el.querySelectorAll(".c3d-item");
            var n = items.length || 1;
            el.style.setProperty("--n", n);

            items.forEach(function (item, i) {
                item.style.setProperty("--i", i);
            });

            var step = calculateCarouselStep(n);
            var rot = 0;

            var setRot = function (deg) {
                rot = deg;
                track.style.setProperty("--rot", rot);
                emitTelemetry("carousel-3d", "rotation_change", { rotation: rot, step: step });
            };

            var nextHandlers = [];
            el.querySelectorAll("[data-c3d-next]").forEach(function (btn) {
                var fn = function () { setRot(rot - step); };
                btn.addEventListener("click", fn);
                nextHandlers.push({ btn: btn, fn: fn });
            });

            var prevHandlers = [];
            el.querySelectorAll("[data-c3d-prev]").forEach(function (btn) {
                var fn = function () { setRot(rot + step); };
                btn.addEventListener("click", fn);
                prevHandlers.push({ btn: btn, fn: fn });
            });

            var startX = null;
            var onPointerDown = function (e) {
                startX = e.clientX;
            };
            var onPointerUp = function (e) {
                if (startX === null) return;
                var dx = e.clientX - startX;
                if (dx > 40) {
                    setRot(rot + step);
                } else if (dx < -40) {
                    setRot(rot - step);
                }
                startX = null;
            };
            var onPointerCancel = function () {
                startX = null;
            };

            el.addEventListener("pointerdown", onPointerDown);
            el.addEventListener("pointerup", onPointerUp);
            el.addEventListener("pointercancel", onPointerCancel);

            // Auto-rotation handling with accessibility pause (WCAG 2.2.2)
            var autoInterval = null;
            var reducedMotion = win && win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches;

            var startAutoRotate = function () {
                if (el.hasAttribute("data-no-autorotate") || reducedMotion || autoInterval) return;
                var speedAttr = el.getAttribute("data-autorotate-interval");
                var intervalMs = speedAttr ? parseInt(speedAttr, 10) : 4500;
                if (isNaN(intervalMs) || intervalMs < 1000) intervalMs = 4500;

                autoInterval = setInterval(function () {
                    setRot(rot - step);
                }, intervalMs);
            };

            var stopAutoRotate = function () {
                if (autoInterval) {
                    clearInterval(autoInterval);
                    autoInterval = null;
                }
            };

            var onMouseEnter = function () { stopAutoRotate(); };
            var onMouseLeave = function () { startAutoRotate(); };
            var onFocusIn = function () { stopAutoRotate(); };
            var onFocusOut = function () { startAutoRotate(); };

            el.addEventListener("mouseenter", onMouseEnter);
            el.addEventListener("mouseleave", onMouseLeave);
            el.addEventListener("focusin", onFocusIn);
            el.addEventListener("focusout", onFocusOut);

            startAutoRotate();

            var ctrl = {
                element: el,
                next: function () { setRot(rot - step); },
                prev: function () { setRot(rot + step); },
                setRotation: setRot,
                stopAutoRotate: stopAutoRotate,
                startAutoRotate: startAutoRotate,
                destroy: function () {
                    stopAutoRotate();
                    el.removeAttribute("data-c3d-initialized");
                    nextHandlers.forEach(function (h) { h.btn.removeEventListener("click", h.fn); });
                    prevHandlers.forEach(function (h) { h.btn.removeEventListener("click", h.fn); });
                    el.removeEventListener("pointerdown", onPointerDown);
                    el.removeEventListener("pointerup", onPointerUp);
                    el.removeEventListener("pointercancel", onPointerCancel);
                    el.removeEventListener("mouseenter", onMouseEnter);
                    el.removeEventListener("mouseleave", onMouseLeave);
                    el.removeEventListener("focusin", onFocusIn);
                    el.removeEventListener("focusout", onFocusOut);
                    var idx = activeCarousels.indexOf(ctrl);
                    if (idx !== -1) activeCarousels.splice(idx, 1);
                }
            };

            activeCarousels.push(ctrl);
            controllers.push(ctrl);
        });

        return controllers;
    }

    /**
     * Initialize all primitives on a given container or document.
     */
    function initAll(root) {
        var sv = initSplitViewports(root);
        var rl = initRevenueLeakageDials(root);
        var c3d = initCarousels3d(root);
        return {
            splitViewports: sv,
            revenueDials: rl,
            carousels3d: c3d
        };
    }

    /**
     * Teardown and cleanup all active carousels and intervals.
     */
    function destroyAll() {
        while (activeCarousels.length > 0) {
            var ctrl = activeCarousels.pop();
            if (ctrl && typeof ctrl.destroy === "function") {
                ctrl.destroy();
            }
        }
        signalSubscribers.length = 0;
    }

    // Auto-init when running in browser and DOM is ready
    if (typeof document !== "undefined") {
        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", function () {
                initAll();
            });
        } else {
            initAll();
        }
    }

    return {
        I18N: I18N,
        getLocalizedDialStatus: getLocalizedDialStatus,
        registerSignalSubscriber: registerSignalSubscriber,
        routeDeterministicSignal: routeDeterministicSignal,
        emitTelemetry: emitTelemetry,
        calculateSplitPos: calculateSplitPos,
        calculateCircumference: calculateCircumference,
        calculateDialOffset: calculateDialOffset,
        getDialColor: getDialColor,
        calculateCarouselStep: calculateCarouselStep,
        normalizeAngle: normalizeAngle,
        initSplitViewports: initSplitViewports,
        initRevenueLeakageDials: initRevenueLeakageDials,
        initCarousels3d: initCarousels3d,
        initAll: initAll,
        destroyAll: destroyAll
    };
});
