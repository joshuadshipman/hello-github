/* ==========================================================================
   DUB HUJAR VENTURES LLC — INTERACTIVE TELEPHONY, AXIRATE & ROI ENGINE V3
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  // 1. Interactive Live Audio & Transcript Simulator
  const simBtns = document.querySelectorAll('[data-sim-toggle]');
  simBtns.forEach((btn) => {
    let playing = false;
    let timer = null;
    const wave = document.getElementById(btn.getAttribute('data-wave-target'));
    const trans = document.getElementById(btn.getAttribute('data-transcript-target'));
    let steps = [];
    try {
      const parsed = JSON.parse(btn.getAttribute('data-steps') || '[]');
      if (Array.isArray(parsed)) steps = parsed;
    } catch (err) {
      steps = [];
    }

    btn.addEventListener('click', () => {
      playing = !playing;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (playing) {
        btn.textContent = 'Pause Live Sample (0:35)';
        if (wave) wave.classList.add('playing');
        let idx = 0;
        if (trans && steps.length > 0) trans.textContent = steps[0];
        if (steps.length > 0) {
          timer = setInterval(() => {
            idx = (idx + 1) % steps.length;
            if (trans && steps[idx]) trans.textContent = steps[idx];
          }, 2600);
        }
      } else {
        btn.textContent = 'Play 35s Live Call Sample';
        if (wave) wave.classList.remove('playing');
      }
    });
  });

  // 2. Interactive ROI & Blindspot Calculator
  const calcContainers = document.querySelectorAll('[data-roi-calculator]');
  calcContainers.forEach((box) => {
    const mode = box.getAttribute('data-roi-calculator');
    const s1 = box.querySelector('[data-slider-1]');
    const s2 = box.querySelector('[data-slider-2]');
    const v1 = box.querySelector('[data-val-1]');
    const v2 = box.querySelector('[data-val-2]');
    const outMonthly = box.querySelector('[data-out-monthly]');
    const outAnnual = box.querySelector('[data-out-annual]');

    function recalc() {
      if (!s1 || !s2) return;
      const rawN1 = parseFloat(s1.value);
      const rawN2 = parseFloat(s2.value);
      const n1 = Number.isFinite(rawN1) ? Math.max(0, rawN1) : 0;
      const n2 = Number.isFinite(rawN2) ? Math.max(0, rawN2) : 0;
      if (v1) v1.textContent = n1.toLocaleString();
      if (v2) v2.textContent = mode === 'trades' ? '$' + n2.toLocaleString() : n2.toLocaleString() + '%';

      if (mode === 'trades') {
        // n1 = missed calls/week, n2 = average ticket ($)
        const monthlyRecovered = Math.round(n1 * 4.33 * 0.65 * n2);
        const annualRecovered = monthlyRecovered * 12;
        if (outMonthly) outMonthly.textContent = '$' + monthlyRecovered.toLocaleString() + ' / mo';
        if (outAnnual) outAnnual.textContent = '$' + annualRecovered.toLocaleString() + ' / yr recovered';
      } else {
        // Claims: n1 = monthly FNOL calls, n2 = legacy % audited
        const cappedPct = Math.min(100, n2);
        const blindCalls = Math.round(n1 * (1 - cappedPct / 100));
        const annualAudited = n1 * 12;
        if (outMonthly) outMonthly.textContent = blindCalls.toLocaleString() + ' Unaudited Calls / mo Eliminated';
        if (outAnnual) outAnnual.textContent = annualAudited.toLocaleString() + ' Calls/Yr 100% Audited by AxiRate™';
      }
    }
    if (s1) s1.addEventListener('input', recalc);
    if (s2) s2.addEventListener('input', recalc);
    recalc();
  });

  // 3. Interactive Pilot / Audit Request Form
  const forms = document.querySelectorAll('[data-pilot-form]');
  forms.forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const statusEl = form.querySelector('[data-form-status]');
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.textContent = 'Routing configuration packet prepared. For immediate live voice verification, call (469) 916-6767.';
      }
    });
  });
});
