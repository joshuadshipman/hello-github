/**
 * GTM & Value Conveyance Agent
 * Canonical Location: DHV CORP/Agents/GTM_Value_Conveyance_Agent/gtm_value_conveyance_agent.js
 *
 * Translates engineering features and telephony specs into high-converting commercial collateral:
 * - Interactive ROI Calculator for Trade Owners
 * - Multi-Channel Video Campaign Scripts (Shorts, Reels, TikTok)
 * - Webinar Pitch Architecture & Slide Decks
 * - Value Positioning Matrices (Always There, Always Listening, Always Helpful)
 * - Adversarial Persona / Multi-Turn Stress Demo Script (Pass 4)
 *
 * Pass 4 hardening: every generator returns a structured { success, path, error }
 * result instead of a bare path or a thrown exception, so a caller stitching this
 * agent into a larger campaign-build workflow (the cross-file "journey seam") can
 * detect a partial failure instead of either crashing or silently losing it.
 */

const fs = require('fs');
const path = require('path');

const CAMPAIGN_DIR = path.join(__dirname, '../../../03_Marketing_Assets/Campaigns');

function ensureCampaignDir(dir) {
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return { success: true };
  } catch (e) {
    return { success: false, error: 'mkdir-failed: ' + (e && e.message ? e.message : String(e)) };
  }
}

function writeOutput(dir, fileName, content) {
  const dirResult = ensureCampaignDir(dir);
  if (!dirResult.success) {
    return { success: false, path: null, error: dirResult.error };
  }
  const outPath = path.join(dir, fileName);
  try {
    fs.writeFileSync(outPath, content, 'utf8');
    return { success: true, path: outPath, error: null };
  } catch (e) {
    return { success: false, path: outPath, error: 'write-failed: ' + (e && e.message ? e.message : String(e)) };
  }
}

class GTMValueConveyanceAgent {
  constructor(outDir) {
    this.outDir = outDir || CAMPAIGN_DIR;
  }

  /**
   * Generates Interactive ROI Calculator Standalone HTML Page
   */
  generateInteractiveROICalculator() {
    console.log('[GTM VALUE AGENT] Generating Interactive Trade ROI Calculator...');

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>AgentAngel.io - Trade Missed-Call ROI Calculator</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    input[type=range] { accent-color: #3B82F6; }
  </style>
</head>
<body class="bg-[#0f172a] text-slate-100 p-6 sm:p-12 min-h-screen flex items-center justify-center">
  <div class="max-w-4xl w-full bg-[#172554] border border-[#3B82F6]/40 rounded-2xl shadow-2xl p-8 sm:p-10">
    <div class="text-center mb-8 border-b border-slate-700/60 pb-6">
      <div class="inline-block bg-[#3B82F6]/20 text-[#3B82F6] font-semibold px-4 py-1.5 rounded-full text-xs uppercase tracking-wider mb-3">
        Interactive Revenue Protection Engine
      </div>
      <h1 class="text-3xl sm:text-4xl font-black text-white">How Much Is Your Voicemail Costing You?</h1>
      <p class="text-slate-300 text-sm sm:text-base mt-2 max-w-xl mx-auto">
        85% of trade revenue comes from phone calls. Calculate your exact monthly revenue leak when calls roll to voicemail.
      </p>
    </div>

    <!-- Controls -->
    <div class="space-y-6">
      <div>
        <div class="flex justify-between items-center mb-2">
          <label class="text-sm font-bold text-slate-200">Average Job Ticket Size ($):</label>
          <span id="ticketDisplay" class="text-lg font-black text-[#3B82F6]">$1,500</span>
        </div>
        <input type="range" id="ticketRange" min="300" max="15000" step="100" value="1500" class="w-full h-2 bg-slate-700 rounded-lg cursor-pointer">
        <div class="flex justify-between text-[11px] text-slate-400 mt-1">
          <span>$300 (Drain Clear)</span>
          <span>$1,500 (Water Heater)</span>
          <span>$8,000 (Re-pipe/HVAC)</span>
          <span>$15,000 (Commercial/Roof)</span>
        </div>
      </div>

      <div>
        <div class="flex justify-between items-center mb-2">
          <label class="text-sm font-bold text-slate-200">Estimated Missed Calls Per Week:</label>
          <span id="callsDisplay" class="text-lg font-black text-red-400">4 calls/wk</span>
        </div>
        <input type="range" id="callsRange" min="1" max="25" step="1" value="4" class="w-full h-2 bg-slate-700 rounded-lg cursor-pointer">
        <div class="flex justify-between text-[11px] text-slate-400 mt-1">
          <span>1 call</span>
          <span>4 calls (Field work)</span>
          <span>10 calls (Busy season)</span>
          <span>25 calls (Full crew)</span>
        </div>
      </div>
    </div>

    <!-- Output Cards -->
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-10">
      <div class="bg-red-950/40 border border-red-800/60 rounded-xl p-5 text-center">
        <p class="text-xs uppercase font-bold text-red-400 tracking-wider">Monthly Revenue Leak</p>
        <p id="monthlyLeak" class="text-3xl font-black text-red-300 mt-2">$20,160</p>
        <p class="text-[11px] text-slate-400 mt-1">84% hang up and hire a rival</p>
      </div>

      <div class="bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-5 text-center">
        <p class="text-xs uppercase font-bold text-emerald-400 tracking-wider">Agent Angel Recovery</p>
        <p id="recoveredRevenue" class="text-3xl font-black text-emerald-300 mt-2">$16,128</p>
        <p class="text-[11px] text-slate-400 mt-1">80% capture rate on Ring 1</p>
      </div>

      <div class="bg-blue-950/40 border border-blue-800/60 rounded-xl p-5 text-center">
        <p class="text-xs uppercase font-bold text-[#3B82F6] tracking-wider">Projected ROI</p>
        <p id="roiMultiple" class="text-3xl font-black text-white mt-2">54x</p>
        <p class="text-[11px] text-slate-400 mt-1">At $299/month subscription</p>
      </div>
    </div>

    <!-- Bottom Action -->
    <div class="mt-8 pt-6 border-t border-slate-700/60 flex flex-col sm:flex-row items-center justify-between gap-4">
      <div class="text-center sm:text-left">
        <p class="text-white font-bold text-sm">Eliminate the leak today with zero setup friction.</p>
        <p class="text-slate-400 text-xs">Test the live voice specialist before you decide.</p>
      </div>
      <a href="tel:+17543342877" class="bg-[#3B82F6] hover:bg-blue-600 text-white font-bold px-6 py-3 rounded-lg text-sm transition">
        Call Live Demo: (754) 334-2877
      </a>
    </div>
  </div>

  <script>
    const ticketInput = document.getElementById('ticketRange');
    const callsInput = document.getElementById('callsRange');
    const ticketDisplay = document.getElementById('ticketDisplay');
    const callsDisplay = document.getElementById('callsDisplay');
    const monthlyLeak = document.getElementById('monthlyLeak');
    const recoveredRevenue = document.getElementById('recoveredRevenue');
    const roiMultiple = document.getElementById('roiMultiple');

    function calculate() {
      const ticket = parseFloat(ticketInput.value);
      const callsPerWk = parseFloat(callsInput.value);

      ticketDisplay.textContent = '$' + ticket.toLocaleString();
      callsDisplay.textContent = callsPerWk + ' calls/wk';

      const monthlyCalls = callsPerWk * 4.2;
      // 84% hang up on voicemail
      const lostCalls = monthlyCalls * 0.84;
      const leak = lostCalls * ticket;
      // Agent Angel answers and books ~80%
      const recovered = leak * 0.80;
      const subPrice = 299;
      const roi = Math.round(recovered / subPrice);

      monthlyLeak.textContent = '$' + Math.round(leak).toLocaleString();
      recoveredRevenue.textContent = '$' + Math.round(recovered).toLocaleString();
      roiMultiple.textContent = roi + 'x';
    }

    ticketInput.addEventListener('input', calculate);
    callsInput.addEventListener('input', calculate);
    calculate();
  </script>
</body>
</html>`;

    return writeOutput(this.outDir, 'TRADE_MISSED_CALL_ROI_CALCULATOR.html', htmlContent);
  }

  /**
   * Generates Comprehensive GTM Campaign Package (Shorts Scripts + Webinar Deck Blueprint)
   */
  generateCampaignPackage() {
    console.log('[GTM VALUE AGENT] Generating Comprehensive GTM Campaign Package...');

    const campaignMd = `# AgentAngel.io - Comprehensive Trade GTM Campaign Package
**Document Reference:** \`DHV CORP/Series_C/03_Marketing_Assets/Campaigns/GTM_TRADES_CAMPAIGN_PACKAGE.md\`
**Target Verticals:** Plumbing, Roofing, HVAC, Electrical Contractor Small-Market SMBs (<5 employees)
**Tone & Persona:** Direct, field-grounded, zero jargon, Chase Hughes Dominant/Compliant framing.

---

## 1. Executive Summary & Value Proposition
Trade contractors don't buy "AI speech engines." They buy **protection against losing $1,500 every time they are on a ladder, under a sink, or eating dinner**.

### The 3 Core Pillars:
1. **ALWAYS THERE**: Sub-second voice answer (<800ms) on Ring 1. 24/7 bilingual coverage. Never misses a call.
2. **ALWAYS LISTENING**: AxiRate™ 108-point quality engine auditing every receptionist and AI turn. Prevents dropped leads.
3. **ALWAYS HELPFUL**: Guides caller through emergency water shutoff, texts instant photo upload link, syncs job details to tech.

---

## 2. Short-Form Video Campaign (YouTube Shorts / Reels / TikTok)

### Video 1: "The $1,200 Leaking Pipe" (Plumbing Focus)
- **Visual:** Sweaty contractor on his back under a dripping kitchen sink vanity. Phone on the floor rings. He cannot reach it without letting go of the pipe.
- **Hook (0-3s):** "If you are under a sink right now, you just paid your competitor $1,200."
- **Problem (3-12s):** "85% of plumbing revenue comes from phone calls. But when your phone rolls to voicemail, 84% of customers hang up and call the next plumber on Google."
- **Solution (12-25s):** Split screen showing AgentAngel.io answering on Ring 1: "Thanks for calling DrainMaster. I can dispatch an emergency tech in 20 minutes. Where is the water shutoff valve?"
- **CTA (25-30s):** "Never lose a high-ticket job under the sink again. Dial +1 (754) 334-2877 right now to hear it live."

### Video 2: "High-Wire Leak" (Roofing Focus)
- **Visual:** Roofer tied off on a steep 12/12 pitch roof. Nail gun roaring. Phone vibrates in tool pouch: "Missed Call: $28,000 HOA Hail Claim".
- **Hook (0-3s):** "You can't answer a phone at 80 decibels with a nail gun in your hand. But your customer won't wait for voicemail."
- **Problem (3-12s):** "The first roofer who answers the phone gets the estimate. If it rolls to voicemail, you gave away a $28,000 re-roof."
- **Solution (12-25s):** Agent Angel answers, collects roof square footage, captures insurance carrier info, and schedules the inspection on the calendar.
- **CTA (25-30s):** "Scale your trade without dropping your tools. AgentAngel.io."

---

## 3. Master Webinar Blueprint: "The Zero-Missed-Call Contractor"
- **Duration:** 25 minutes + 10 minute live test call.
- **Target Audience:** Plumbing, HVAC, Roofing Owner-Operators.
- **Agenda:**
  1. *Part 1: The Anatomy of the Revenue Leak (10 mins)*: Why 84% of callers hang up on voicemail; calculating the true cost of missed calls ($12,000-$50,000/mo).
  2. *Part 2: The 3-Pillar Solution (10 mins)*: Always There, Always Listening (AxiRate™), Always Helpful.
  3. *Part 3: The Live Call Test (5 mins)*: Dialing the live DID on speakerphone in front of attendees.
`;

    return writeOutput(this.outDir, 'GTM_TRADES_CAMPAIGN_PACKAGE.md', campaignMd);
  }

  /**
   * Pass 4: Adversarial Persona & Multi-Turn Stress Demo Script.
   * Sales collateral proving the voice specialist survives the five Mirofish
   * adversarial caller/buyer conditions, for use in the live-demo portion of
   * the webinar and in objection-handling one-pagers.
   */
  generateAdversarialPersonaStressScript() {
    console.log('[GTM VALUE AGENT] Generating Adversarial Persona & Multi-Turn Stress Demo Script...');

    const scriptMd = `# AgentAngel.io - Adversarial Persona & Multi-Turn Stress Demo Script
**Document Reference:** \`DHV CORP/Series_C/03_Marketing_Assets/Campaigns/GTM_ADVERSARIAL_STRESS_DEMO_SCRIPT.md\`
**Purpose:** Live-demo proof that the voice specialist holds the sale through the five hardest real-world caller conditions. Use during the webinar "Live Call Test" segment or 1:1 objection handling.

---

## Scenario 1: Interrupted Speech
- **Caller:** "Yeah I need someone out to— no wait, actually hold on—"
- **Agent:** "Take your time. I'm still here. Go ahead whenever you're ready."
- **Value Line:** The agent never talks over a cut-off caller and never times out on a pause; it holds the turn open and resumes exactly where the caller left off.

## Scenario 2: Mid-Sentence Digit Correction
- **Caller:** "My callback number is 754-334-28-- sorry, 2877, not 2778."
- **Agent:** "Got it, locking in 754-334-2877. Reading it back: seven five four, three three four, two eight seven seven."
- **Value Line:** Every number is confirmed by readback before it's written to the job ticket, so a self-corrected digit never ships wrong to dispatch.

## Scenario 3: EN/ES Code-Switching
- **Caller:** "Hola, necesito un plomero, my kitchen sink esta leaking bad."
- **Agent:** "Claro, puedo ayudarte en español o in English, whichever is easier. ¿Es una emergencia ahora mismo?"
- **Value Line:** The agent tracks intent and entities across a language switch mid-sentence instead of restarting the call or losing context.

## Scenario 4: Noisy Roadside Audio
- **Caller:** (traffic noise, wind, partial words) "...pipe burst... can't hear... send someone..."
- **Agent:** "I'm catching some wind noise on your end — I heard 'pipe burst.' Can you confirm the service address so I can dispatch now?"
- **Value Line:** The agent names the exact phrase it caught and asks a targeted confirming question instead of a generic "can you repeat that," cutting re-ask loops on bad roadside audio.

## Scenario 5: SMB Price Objection
- **Caller:** "$299 a month is steep for a small shop like mine."
- **Agent:** "Totally fair to ask. One missed $1,500 water-heater call pays for four months of this. Want me to run your numbers on the ROI calculator while we're on the phone?"
- **Value Line:** The agent reframes price against the cost of a single missed job rather than discounting, keeping margin intact while still closing.

---

## Facilitator Notes
- Run scenarios 1-5 in order; each depends on the prior scenario's call still being "live" (no hangup) to demonstrate continuity across a single multi-turn session.
- If live-dialing, have the audience read the caller lines from this script so timing variance (interruptions, pauses) is real, not scripted-smooth.
`;

    return writeOutput(this.outDir, 'GTM_ADVERSARIAL_STRESS_DEMO_SCRIPT.md', scriptMd);
  }

  /**
   * Cross-file workflow seam: runs every generator, never throws, and reports
   * per-step success so an orchestrator calling this agent can tell a partial
   * failure (e.g. disk full on step 2) apart from total success.
   */
  runFullCampaignGeneration() {
    const steps = [
      { name: 'roi_calculator', fn: () => this.generateInteractiveROICalculator() },
      { name: 'campaign_package', fn: () => this.generateCampaignPackage() },
      { name: 'adversarial_stress_script', fn: () => this.generateAdversarialPersonaStressScript() },
    ];

    const results = steps.map((step) => {
      try {
        return Object.assign({ step: step.name }, step.fn());
      } catch (e) {
        return { step: step.name, success: false, path: null, error: 'threw: ' + (e && e.message ? e.message : String(e)) };
      }
    });

    return { results, allSucceeded: results.every((r) => r.success) };
  }
}

if (require.main === module) {
  const agent = new GTMValueConveyanceAgent();
  const outcome = agent.runFullCampaignGeneration();
  outcome.results.forEach((r) => {
    if (r.success) {
      console.log(`[GTM VALUE AGENT] ${r.step} OK -> ${r.path}`);
    } else {
      console.error(`[GTM VALUE AGENT] ${r.step} FAILED -> ${r.error}`);
    }
  });
  if (!outcome.allSucceeded) {
    process.exitCode = 1;
  }
}

module.exports = GTMValueConveyanceAgent;
module.exports.ensureCampaignDir = ensureCampaignDir;
module.exports.writeOutput = writeOutput;
module.exports.CAMPAIGN_DIR = CAMPAIGN_DIR;
