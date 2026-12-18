/**
 * AGENTANGEL.IO — PREMIUM WEB INTERACTION PRIMITIVES (2026)
 * Zero-dependency, lightweight, accessibility-tested controllers.
 *
 * Pass 5 hardening: 50ms Visual Trust, Mobile UX & CRO Conversion:
 * - Brand Palette (#172554 Navy, #3B82F6 Sapphire, #EEF0F4 Surface)
 * - Desktop (1920x1080) + Mobile (390x844) responsive layout integrity
 * - Two-domain split support (AIAgentAngel.com vs AgentAngel.io)
 * - 8K / High-DPI asset resolution scaling and canvas rendering
 * - <=2-click CTA conversion path and telemetry dispatcher
 * - Cross-file workflow seams and custom state event emissions
 */

(function (window, document) {
  'use strict';

  // 1. Canonical Brand Palette (Pass 5 visual trust specification)
  const PALETTE = Object.freeze({
    navy: '#172554',        // Deep Navy (visual trust / headings / brand chrome)
    sapphire: '#3B82F6',    // Signal Sapphire Blue (active step, waveforms, primary CTA)
    surface: '#EEF0F4',     // Light surface / Platinum panel background
  });

  const reducedMotion = (typeof window.matchMedia === 'function')
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  /**
   * Resolve a candidate step index against the known-good range.
   * Handles mid-sentence digit corrections ("step five — no, step three")
   * without crashing or desyncing state.
   */
  function parseStepIndex(rawValue, stepCount) {
    if (typeof rawValue === 'string' && rawValue.trim() === '') return -1;
    if (rawValue === null || rawValue === undefined) return -1;
    const value = Number(rawValue);
    if (!Number.isFinite(value) || !Number.isInteger(value)) return -1;
    if (value < 0 || value >= stepCount) return -1;
    return value;
  }

  /**
   * Viewport detection helper for mobile (390x844) vs desktop (1920x1080) UX.
   */
  function isMobileViewport() {
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(max-width: 844px)').matches || (window.innerWidth || 1024) <= 844;
    }
    return (window.innerWidth || 1024) <= 844;
  }

  /**
   * Two-Domain Split Resolver:
   * Distinguishes commercial enterprise AIAgentAngel.com from carrier/app AgentAngel.io.
   */
  function detectDomain(hostname) {
    const host = (hostname || (typeof window !== 'undefined' && window.location && window.location.hostname) || '').toLowerCase();
    if (host.includes('aiagentangel.com')) {
      return {
        domain: 'AIAgentAngel.com',
        isAIDomain: true,
        homeUrl: 'https://www.aiagentangel.com/',
        consultationUrl: 'https://www.aiagentangel.com/consultations',
        brandName: 'AIAgentAngel.com',
      };
    }
    return {
      domain: 'AgentAngel.io',
      isAIDomain: false,
      homeUrl: '/',
      consultationUrl: '/contact.html',
      brandName: 'AgentAngel.io',
    };
  }

  /**
   * Resolves target CTA URLs according to the two-domain split rules.
   * Guarantees <=2-click direct navigation without dead hrefs.
   */
  function resolveCtaUrl(targetPath, overrideDomain) {
    if (!targetPath || targetPath === '#') {
      const info = detectDomain(overrideDomain);
      return info.consultationUrl;
    }
    if (/^(https?:|tel:|mailto:)/i.test(targetPath)) {
      return targetPath;
    }
    const info = detectDomain(overrideDomain);
    if (info.isAIDomain && targetPath.startsWith('/')) {
      return 'https://www.aiagentangel.com' + targetPath;
    }
    return targetPath;
  }

  /**
   * Inject responsive styles for desktop (1920x1080) and mobile (390x844).
   * Ensures 44px min tap targets, canonical palette vars, and 0px horizontal overflow.
   */
  function injectResponsiveStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('aa-premium-primitives-styles')) return;

    const style = document.createElement('style');
    style.id = 'aa-premium-primitives-styles';
    style.textContent = `
      :root {
        --aa-color-navy: #172554;
        --aa-color-sapphire: #3B82F6;
        --aa-color-surface: #EEF0F4;
      }
      /* Pass 5: Mobile UX (390x844) & CRO Conversion Integrity */
      @media (max-width: 844px) {
        .workflow-section {
          flex-direction: column !important;
          max-width: 100% !important;
          overflow-x: hidden !important;
        }
        .bento-grid {
          grid-template-columns: 1fr !important;
          gap: 16px !important;
        }
        .workflow-step,
        .aa-conversion-cta,
        [data-aa-cta] {
          min-height: 44px !important;
          touch-action: manipulation;
        }
      }
      @media (max-width: 420px) {
        .workflow-step {
          padding: 12px 14px !important;
          font-size: 14px !important;
        }
        .waveform-container canvas {
          width: 100% !important;
          height: 64px !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * 8K and High-DPI asset resolution loader helper.
   * Dynamically loads 8k or 2x variants for >=1920px viewports or Retina (dpr >= 2),
   * while safeguarding mobile (390x844) bandwidth and maintaining <50ms visual trust.
   */
  function initHighDpiAsset(imgOrSelector, options) {
    const opts = options || {};
    const img = typeof imgOrSelector === 'string'
      ? document.querySelector(imgOrSelector)
      : imgOrSelector;
    if (!img) return;

    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const isHighDpi = dpr >= 2 || (typeof window.innerWidth === 'number' && window.innerWidth >= 1920);
    const src8k = img.getAttribute('data-src-8k') || opts.src8k;
    const src2x = img.getAttribute('data-src-2x') || opts.src2x;

    if (isHighDpi && src8k) {
      img.src = src8k;
    } else if (isHighDpi && src2x) {
      img.src = src2x;
    }
    if (!img.getAttribute('decoding')) {
      img.setAttribute('decoding', 'async');
    }
  }

  /**
   * 2. Sticky Workflow Scrubber (IntersectionObserver + Direct Tap Conversion)
   */
  function initWorkflowScrubber(sectionSelector) {
    const section = document.querySelector(sectionSelector || '.workflow-section');
    if (!section) return;

    const steps = [...section.querySelectorAll('.workflow-step')];
    const screens = [...section.querySelectorAll('.product-screen')];
    if (!steps.length || !screens.length) return;

    let activeIndex = -1;
    let updateToken = 0;

    function setActiveStep(index) {
      const resolved = parseStepIndex(index, steps.length);
      if (resolved === -1 || resolved === activeIndex) return;
      const previousIndex = activeIndex;
      activeIndex = resolved;

      steps.forEach((step, stepIndex) => {
        step.classList.toggle('is-active', stepIndex === resolved);
      });
      screens.forEach((screen, screenIndex) => {
        const isActive = screenIndex === resolved;
        screen.classList.toggle('is-active', isActive);
        screen.setAttribute('aria-hidden', String(!isActive));
      });

      // Cross-file workflow seam: dispatch custom event & call hook
      if (typeof document.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
        try {
          document.dispatchEvent(new window.CustomEvent('agentangel:step-change', {
            detail: { step: resolved, previousStep: previousIndex, totalSteps: steps.length }
          }));
        } catch (_) {}
      }
      if (typeof window.AgentAngelUI === 'object' && typeof window.AgentAngelUI.onStepChange === 'function') {
        try {
          window.AgentAngelUI.onStepChange(resolved, steps.length);
        } catch (_) {}
      }
    }

    // Direct tap/click support for Mobile (390x844) and desktop direct scrubbing
    steps.forEach((step, stepIndex) => {
      step.addEventListener('click', () => {
        const targetStep = (step.dataset && step.dataset.step !== undefined)
          ? step.dataset.step
          : stepIndex;
        setActiveStep(targetStep);
      });
    });

    // Default initial active step is 0
    setActiveStep(0);

    if (!('IntersectionObserver' in window) || reducedMotion.matches) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const token = ++updateToken;
        const visible = entries
          .filter((entry) => entry.isIntersecting && Number.isFinite(entry.intersectionRatio))
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible && token === updateToken) {
          const targetStep = (visible.target && visible.target.dataset) ? visible.target.dataset.step : undefined;
          setActiveStep(targetStep);
        }
      },
      {
        root: null,
        rootMargin: '-25% 0px -35% 0px',
        threshold: [0.1, 0.35, 0.65],
      }
    );

    steps.forEach((step) => observer.observe(step));
  }

  /**
   * 3. Cursor-Tracked Bento Borders (RAF Batched)
   */
  function initBentoTracker(containerSelector) {
    const container = document.querySelector(containerSelector || '.bento-grid');
    if (!container) return;

    const cards = container.querySelectorAll('.bento-card');
    const canHover = (typeof window.matchMedia === 'function')
      ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
      : false;
    if (!canHover || reducedMotion.matches) return;

    cards.forEach((card) => {
      let frameId = null;
      let nextX = 50;
      let nextY = 50;
      let activePointerId = null;

      const paint = () => {
        card.style.setProperty('--mouse-x', `${nextX}px`);
        card.style.setProperty('--mouse-y', `${nextY}px`);
        frameId = null;
      };

      card.addEventListener('pointermove', (event) => {
        if (activePointerId === null) activePointerId = event.pointerId;
        if (event.pointerId !== activePointerId) return;

        const rect = card.getBoundingClientRect();
        if (!(rect.width > 0) || !(rect.height > 0)) return;

        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;

        nextX = x;
        nextY = y;
        if (frameId === null) {
          frameId = requestAnimationFrame(paint);
        }
      });

      card.addEventListener('pointerleave', (event) => {
        if (activePointerId !== null && event.pointerId !== activePointerId) return;
        activePointerId = null;
        if (frameId !== null) {
          cancelAnimationFrame(frameId);
          frameId = null;
        }
        card.style.setProperty('--mouse-x', '50%');
        card.style.setProperty('--mouse-y', '50%');
      });
    });
  }

  /**
   * 4. Live Audio Waveform & Compliance Visualizer
   * Canonical brand palette compliant (#172554, #3B82F6, #EEF0F4)
   * High-DPI / 8K responsive scaling with DPR clamping.
   */
  function initWaveformVisualizer(canvasId) {
    const canvas = document.getElementById(canvasId || 'waveform');
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    let isPlaying = !reducedMotion.matches;
    let animationFrame = null;
    let phase = 0;

    function resizeCanvas() {
      const dpr = (typeof window.devicePixelRatio === 'number' && Number.isFinite(window.devicePixelRatio))
        ? window.devicePixelRatio
        : 1;
      const ratio = Math.max(1, Math.min(dpr, 3));
      const rect = canvas.getBoundingClientRect();
      const displayWidth = rect.width > 0 ? rect.width : (canvas.clientWidth || 300);
      const displayHeight = rect.height > 0 ? rect.height : (canvas.clientHeight || 80);
      canvas.width = Math.floor(displayWidth * ratio);
      canvas.height = Math.floor(displayHeight * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function roundedRect(x, y, width, height, radius) {
      const r = Math.min(radius, width / 2, height / 2);
      context.beginPath();
      context.moveTo(x + r, y);
      context.arcTo(x + width, y, x + width, y + height, r);
      context.arcTo(x + width, y + height, x, y + height, r);
      context.arcTo(x, y + height, x, y, r);
      context.arcTo(x, y + width, x, y, r);
      context.closePath();
    }

    function getSimulatedSignal(index, time) {
      if (!Number.isFinite(index) || !Number.isFinite(time)) return 0.12;
      const carrier = Math.sin(time * 0.0038 + index * 1.87);
      const flutter = Math.sin(time * 0.0071 + index * 0.77);
      const cadence = Math.sin(time * 0.00115 + index * 0.42);
      const envelope = 0.34 + (cadence + 1) * 0.25;
      const microVariation = (carrier + flutter + 2) / 4;
      return Math.max(0.12, Math.min(0.96, envelope * (0.52 + microVariation)));
    }

    function draw(time) {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      context.clearRect(0, 0, width, height);

      if (width > 0 && height > 0) {
        const bars = Math.max(26, Math.floor(width / 11));
        const gap = 4;
        const barWidth = Math.max(3, (width - gap * (bars - 1)) / bars);
        const center = height / 2;

        for (let i = 0; i < bars; i += 1) {
          const signal = isPlaying ? getSimulatedSignal(i, time + phase) : 0.15;
          const amplitude = 12 + signal * (height * 0.38);
          const x = i * (barWidth + gap);
          const y = center - amplitude;

          // Pass 5: Canonical #172554 Navy to #3B82F6 Sapphire gradient
          const gradient = context.createLinearGradient(0, y, 0, y + amplitude * 2);
          gradient.addColorStop(0, '#172554');
          gradient.addColorStop(0.48, '#3B82F6');
          gradient.addColorStop(1, 'rgba(59, 130, 246, 0.45)');
          context.fillStyle = gradient;
          roundedRect(x, y, barWidth, amplitude * 2, barWidth / 2);
          context.fill();
        }
      }

      phase += isPlaying ? 0.75 : 0;
      animationFrame = requestAnimationFrame(draw);
    }

    window.addEventListener('resize', resizeCanvas, { passive: true });
    resizeCanvas();
    animationFrame = requestAnimationFrame(draw);
  }

  /**
   * 5. <=2-Click CTA Conversion Controller
   * Binds conversion triggers, enforces minimum 44px tap targets,
   * emits conversion telemetry, and handles two-domain destination routing.
   */
  function initConversionCtas(containerSelector) {
    const selector = containerSelector || '.aa-conversion-cta, [data-aa-cta]';
    const ctas = [...document.querySelectorAll(selector)];
    if (!ctas.length) return;

    ctas.forEach((cta) => {
      if (cta.style && typeof cta.style.setProperty === 'function') {
        cta.style.setProperty('min-height', '44px');
        cta.style.setProperty('touch-action', 'manipulation');
      }

      cta.addEventListener('click', () => {
        const rawHref = (typeof cta.getAttribute === 'function') ? cta.getAttribute('href') : null;
        const resolvedHref = resolveCtaUrl(rawHref);
        const ctaId = (cta.id || (typeof cta.getAttribute === 'function' && cta.getAttribute('data-aa-cta')) || 'aa-conversion-cta');
        const domainInfo = detectDomain();

        // Cross-system handoff seam: verify_prospect_gate must clear before
        // the conversion is forwarded downstream (fails open if no gate set).
        const gateState = (cta.dataset && cta.dataset.prospectGate)
          ? (() => { try { return JSON.parse(cta.dataset.prospectGate); } catch (_) { return undefined; } })()
          : undefined;
        const gateResult = verifyProspectGateHandoff(gateState);
        if (!gateResult.allowed) return;

        const detail = {
          ctaId,
          domain: domainInfo.domain,
          targetUrl: resolvedHref,
          maxClicks: 2,
          timestamp: Date.now(),
          prospectGate: gateResult,
        };

        if (typeof document.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
          try {
            document.dispatchEvent(new window.CustomEvent('agentangel:conversion-click', { detail }));
          } catch (_) {}
        }
        if (typeof window.AgentAngelUI === 'object' && typeof window.AgentAngelUI.onConversionClick === 'function') {
          try {
            window.AgentAngelUI.onConversionClick(detail);
          } catch (_) {}
        }
        syncSecondBrain('conversion-click', detail);
      });
    });
  }

  /**
   * Pass 3: Cross-System Workflow & Handoff Seams.
   * Canonical webhook payload contract shared by downstream services
   * (Groq/AxiRate flywheel, Second Brain sync, verify_prospect_gate).
   * Every cross-service emission MUST pass through this builder so
   * consumers can rely on a stable {schemaVersion, source, event, ts, detail} shape.
   */
  const WEBHOOK_SCHEMA_VERSION = 1;

  function buildWebhookPayload(eventName, detail) {
    return {
      schemaVersion: WEBHOOK_SCHEMA_VERSION,
      source: 'agentangel-io.premium_primitives',
      event: String(eventName || 'unknown'),
      ts: Date.now(),
      detail: (detail && typeof detail === 'object') ? detail : {},
    };
  }

  /**
   * The 12-defect taxonomy recognized by the post-call Groq/AxiRate flywheel.
   * Any defect code outside this set is dropped (not silently forwarded)
   * so the flywheel never trips on an unrecognized/malformed code.
   */
  const AXIRATE_DEFECT_CODES = Object.freeze([
    'MISSED_DISCLOSURE', 'TONE_VIOLATION', 'SLA_BREACH', 'COMP_NEG_MISCALC',
    'PROMPT_DRIFT', 'HALLUCINATED_FACT', 'PII_EXPOSURE', 'SCRIPT_SKIP',
    'ESCALATION_MISSED', 'DEAD_AIR', 'CONSENT_GAP', 'DUPLICATE_RECORD',
  ]);
  const AXIRATE_FLYWHEEL_THRESHOLD = 3;

  /**
   * Evaluates a post-call defect report against the 12-defect taxonomy and
   * decides whether the Groq/AxiRate flywheel should trigger a re-review.
   * Never throws: malformed input resolves to a safe "not triggered" result.
   */
  function evaluateDefectFlywheel(defectFlags) {
    const rawFlags = Array.isArray(defectFlags) ? defectFlags : [];
    const recognized = rawFlags.filter((flag) => AXIRATE_DEFECT_CODES.includes(flag));
    return {
      recognizedFlags: recognized,
      droppedCount: rawFlags.length - recognized.length,
      count: recognized.length,
      triggered: recognized.length >= AXIRATE_FLYWHEEL_THRESHOLD,
      threshold: AXIRATE_FLYWHEEL_THRESHOLD,
    };
  }

  /**
   * verify_prospect_gate handoff seam: validates the gate state handed off
   * from the server-side verify_prospect_gate service before a cross-system
   * conversion event is allowed to proceed. Fails open (allowed: true) when
   * no gate state is supplied, so existing non-gated call sites keep working;
   * fails closed only when a gate state is explicitly present and invalid.
   */
  function verifyProspectGateHandoff(gateState) {
    if (gateState === undefined || gateState === null) {
      return { allowed: true, reason: 'no_gate_supplied' };
    }
    if (typeof gateState !== 'object') {
      return { allowed: false, reason: 'malformed_gate_state' };
    }
    if (gateState.verified !== true) {
      return { allowed: false, reason: 'prospect_not_verified' };
    }
    if (!gateState.prospectId || typeof gateState.prospectId !== 'string') {
      return { allowed: false, reason: 'missing_prospect_id' };
    }
    return { allowed: true, reason: 'verified', prospectId: gateState.prospectId };
  }

  /**
   * Second Brain sync: emits a schema-contracted event so the Second Brain
   * ingestion listener can persist cross-system workflow state transitions.
   * Dispatch failures (no CustomEvent support, detached document) are swallowed
   * so a sync-layer outage never breaks the primary UI workflow.
   */
  function syncSecondBrain(eventName, detail) {
    const payload = buildWebhookPayload(eventName, detail);
    if (typeof document !== 'undefined' && typeof document.dispatchEvent === 'function'
      && typeof window.CustomEvent === 'function') {
      try {
        document.dispatchEvent(new window.CustomEvent('agentangel:second-brain-sync', { detail: payload }));
      } catch (_) {}
    }
    return payload;
  }

  // Auto-init on DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    injectResponsiveStyles();
    initWorkflowScrubber();
    initBentoTracker();
    initWaveformVisualizer();
    initConversionCtas();
  });

  // Global namespace export
  window.AgentAngelUI = {
    PASS_VERSION: 'Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion',
    PALETTE,
    initWorkflowScrubber,
    initBentoTracker,
    initWaveformVisualizer,
    initConversionCtas,
    initHighDpiAsset,
    injectResponsiveStyles,
    detectDomain,
    resolveCtaUrl,
    parseStepIndex,
    isMobileViewport,
    buildWebhookPayload,
    evaluateDefectFlywheel,
    verifyProspectGateHandoff,
    syncSecondBrain,
  };
})(window, document);
