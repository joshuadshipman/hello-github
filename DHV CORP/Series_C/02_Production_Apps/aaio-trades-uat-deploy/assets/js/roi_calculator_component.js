/**
 * AgentAngel.io — Interactive Trade ROI Calculator Component
 * Anchored in Second Brain Research (Briefing 100 — YC Root Access / Aoka Home Services)
 * Formula: Monthly Bleed = Missed Calls/Wk * 4.33 * Ticket Value * 0.84 (84% voicemail abandonment)
 */

(function() {
  // DHV canonical palette (Pass 5): deep navy #172554, primary blue #3B82F6, light panel #EEF0F4.
  const PALETTE = { navy: '#172554', blue: '#3B82F6', panel: '#EEF0F4' };

  function toSafeNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function ensureResponsiveStyles() {
    const styleId = 'roi-calculator-responsive-style';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      @media (max-width: 420px) {
        .roi-calculator-results { grid-template-columns: 1fr !important; }
        .roi-calculator-results > div { border-right: none !important; padding: 0 !important; }
        .roi-calculator-results > div + div { margin-top: 1rem !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function initRoiCalculator(config) {
    config = config || {};
    const rootId = config.rootId || 'roi-calculator';
    const container = document.getElementById(rootId);
    if (!container) return;

    const defaultTicket = toSafeNumber(config.defaultTicket, 1500);
    const minTicket = toSafeNumber(config.minTicket, 500);
    const maxTicket = toSafeNumber(config.maxTicket, 10000);
    const ticketStep = toSafeNumber(config.ticketStep, 100);
    const defaultCalls = toSafeNumber(config.defaultCalls, 4);
    const monthlyPlanCost = toSafeNumber(config.planCost, 299);
    // Two-domain split: AgentAngel.io vs AIAgentAngel.com can each override the CTA target/copy.
    const ctaHref = config.ctaHref || '#trial';
    const ctaLabel = config.ctaLabel || 'Plug The Leak — Start 30-Day Risk-Free Trial ($0 Today)';

    ensureResponsiveStyles();

    container.innerHTML = `
      <div class="card-panel" style="padding: 2rem; max-width: 720px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 1rem; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06);">
        <div style="text-align: center; margin-bottom: 1.5rem;">
          <div style="display: inline-flex; align-items: center; gap: 0.5rem; background: #EFF6FF; border: 1px solid #BFDBFE; color: ${PALETTE.blue}; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; padding: 0.25rem 0.75rem; border-radius: 9999px; letter-spacing: 0.05em; margin-bottom: 0.5rem;">
            Empirical Revenue Leak Calculator
          </div>
          <h3 style="font-family: 'Outfit', sans-serif; font-size: 1.5rem; font-weight: 800; color: ${PALETTE.navy}; margin: 0 0 0.5rem 0;">
            How Much Cash Leaks When You Miss 1 Ring?
          </h3>
          <p style="color: #64748B; font-size: 0.875rem; margin: 0;">
            Based on YC research: 84% of trade customers who reach voicemail hire the next contractor who answers.
          </p>
        </div>

        <div style="display: flex; flex-direction: column; gap: 1.5rem; margin-bottom: 2rem;">
          <!-- Slider 1: Average Ticket -->
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
              <label for="${rootId}-ticket-input" style="font-weight: 700; color: ${PALETTE.navy}; font-size: 0.9375rem;">Average Emergency Job Value:</label>
              <span id="${rootId}-ticket-val" style="font-family: 'Outfit', sans-serif; font-weight: 800; color: ${PALETTE.blue}; font-size: 1.25rem;">$${defaultTicket.toLocaleString()}</span>
            </div>
            <input type="range" id="${rootId}-ticket-input" min="${minTicket}" max="${maxTicket}" step="${ticketStep}" value="${defaultTicket}" aria-label="Average emergency job value in dollars" style="width: 100%; accent-color: ${PALETTE.blue}; cursor: pointer;">
            <div style="display: flex; justify-content: space-between; font-size: 0.75rem; color: #94A3B8; margin-top: 0.25rem;">
              <span>$${minTicket.toLocaleString()}</span>
              <span>$${maxTicket.toLocaleString()}</span>
            </div>
          </div>

          <!-- Slider 2: Missed Calls -->
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
              <label for="${rootId}-calls-input" style="font-weight: 700; color: ${PALETTE.navy}; font-size: 0.9375rem;">Estimated Missed Calls Per Week (Nights/Jobs/Weekends):</label>
              <span id="${rootId}-calls-val" style="font-family: 'Outfit', sans-serif; font-weight: 800; color: ${PALETTE.blue}; font-size: 1.25rem;">${defaultCalls} calls/wk</span>
            </div>
            <input type="range" id="${rootId}-calls-input" min="1" max="20" step="1" value="${defaultCalls}" aria-label="Estimated missed calls per week" style="width: 100%; accent-color: ${PALETTE.blue}; cursor: pointer;">
            <div style="display: flex; justify-content: space-between; font-size: 0.75rem; color: #94A3B8; margin-top: 0.25rem;">
              <span>1 call/wk</span>
              <span>20 calls/wk</span>
            </div>
          </div>
        </div>

        <!-- Dynamic Results Display -->
        <div class="roi-calculator-results" style="background: ${PALETTE.panel}; border: 1px solid #E2E8F0; border-radius: 0.75rem; padding: 1.5rem; display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; text-align: center;">
          <div style="border-right: 1px solid #E2E8F0; padding-right: 0.75rem;">
            <div style="font-size: 0.8125rem; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.25rem;">
              Monthly Revenue Leaking
            </div>
            <div id="${rootId}-monthly-bleed" role="status" aria-live="polite" aria-atomic="true" style="font-family: 'Outfit', sans-serif; font-size: 1.875rem; font-weight: 900; color: #DC2626;">
              $0
            </div>
            <div style="font-size: 0.75rem; color: #94A3B8; margin-top: 0.25rem;">
              Lost to local competitors
            </div>
          </div>

          <div style="padding-left: 0.75rem;">
            <div style="font-size: 0.8125rem; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.25rem;">
              Agent Angel Net ROI
            </div>
            <div id="${rootId}-roi-mult" role="status" aria-live="polite" aria-atomic="true" style="font-family: 'Outfit', sans-serif; font-size: 1.875rem; font-weight: 900; color: #059669;">
              0x
            </div>
            <div style="font-size: 0.75rem; color: #059669; font-weight: 700; margin-top: 0.25rem;">
              Pays for itself on Call #1
            </div>
          </div>
        </div>

        <div style="margin-top: 1.5rem; text-align: center;">
          <a href="${ctaHref}" class="btn-primary" style="width: 100%; font-size: 1rem; padding: 0.875rem 1.5rem;">
            ${ctaLabel}
          </a>
        </div>
      </div>
    `;

    const ticketInput = document.getElementById(`${rootId}-ticket-input`);
    const callsInput = document.getElementById(`${rootId}-calls-input`);
    const ticketVal = document.getElementById(`${rootId}-ticket-val`);
    const callsVal = document.getElementById(`${rootId}-calls-val`);
    const monthlyBleed = document.getElementById(`${rootId}-monthly-bleed`);
    const roiMult = document.getElementById(`${rootId}-roi-mult`);

    function recalculate() {
      const ticket = toSafeNumber(ticketInput.value, defaultTicket);
      const calls = toSafeNumber(callsInput.value, defaultCalls);

      ticketVal.textContent = `$${ticket.toLocaleString()}`;
      callsVal.textContent = `${calls} ${calls === 1 ? 'call' : 'calls'}/wk`;

      // 4.33 weeks/month * 84% voicemail dropoff rate
      const monthlyLoss = Math.round(calls * 4.33 * ticket * 0.84);
      const multiple = Math.max(1, Math.round(monthlyLoss / monthlyPlanCost));

      monthlyBleed.textContent = `-$${monthlyLoss.toLocaleString()}`;
      roiMult.textContent = `${multiple}x ROI`;
    }

    // Idempotent re-init guard: swapping innerHTML above already dropped any prior listeners
    // bound to the old nodes, so this just prevents a stale reference from lingering on container.
    if (container._roiCalculatorCleanup) container._roiCalculatorCleanup();
    ticketInput.addEventListener('input', recalculate);
    callsInput.addEventListener('input', recalculate);
    container._roiCalculatorCleanup = function() {
      ticketInput.removeEventListener('input', recalculate);
      callsInput.removeEventListener('input', recalculate);
    };

    recalculate();
  }

  window.initRoiCalculator = initRoiCalculator;
})();
