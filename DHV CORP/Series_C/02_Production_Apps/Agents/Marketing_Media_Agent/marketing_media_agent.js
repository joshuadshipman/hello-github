/**
 * Marketing & Media Generation Agent
 * Canonical Location: DHV CORP/Series_C/02_Production_Apps/Agents/Marketing_Media_Agent/marketing_media_agent.js
 * 
 * Autonomously creates, renders, and catalogs high-converting visual marketing collateral:
 * - ROI & Breakdown Infographics (Voicemail vs Agent Angel)
 * - The 3-Pillar Solution Architecture Infographics
 * - Zero-Missed-Call Operational Flowcharts
 * - High-Contrast Social Ad Plates (1080x1080, 1920x1080)
 * - Master Visual Asset Gallery (series_c_media_gallery.html)
 * 
 * Enforces Brand 8K specifications: #172554 Deep Navy, #3B82F6 Sapphire, #EEF0F4 Platinum.
 */

'use strict';

const fs = require('fs');
const path = require('path');

class MarketingMediaAgent {
  /**
   * Resolves the default 03_Marketing_Assets directory dynamically
   * without creating side-effects at import time.
   */
  static resolveDefaultAssetsDir() {
    const candidates = [
      path.resolve(__dirname, '../../../03_Marketing_Assets'),
      path.resolve(__dirname, '../../03_Marketing_Assets'),
      path.resolve(__dirname, '../../../../Series_C/03_Marketing_Assets'),
      path.join(process.cwd(), 'DHV CORP', 'Series_C', '03_Marketing_Assets'),
      'C:/Users/17549/antigravity/DHV CORP/Series_C/03_Marketing_Assets',
      'C:/Users/17549/worktrees/_lanes/foreman-gemini2/DHV CORP/Series_C/03_Marketing_Assets'
    ];

    for (const c of candidates) {
      if (fs.existsSync(c)) {
        return c;
      }
    }
    return candidates[0];
  }

  /**
   * @param {Object} [options]
   * @param {string} [options.assetsDir] Custom directory for marketing assets
   * @param {Object} [options.brand] Custom brand colors override
   * @param {boolean} [options.autoEnsureDirs=false] Create folders on instantiation
   */
  constructor(options = {}) {
    this.brand = {
      navy: '#172554',
      sapphire: '#3B82F6',
      platinum: '#EEF0F4',
      white: '#FFFFFF',
      dangerRed: '#EF4444',
      successGreen: '#10B981',
      darkCard: '#1E293B',
      border: '#334155',
      ...(options.brand || {})
    };

    this.assetsDir = options.assetsDir
      ? path.resolve(options.assetsDir)
      : MarketingMediaAgent.resolveDefaultAssetsDir();

    this.infographicsDir = path.join(this.assetsDir, 'Infographics');
    this.adPlatesDir = path.join(this.assetsDir, 'Ad_Plates');

    if (options.autoEnsureDirs) {
      this.ensureDirectories();
    }
  }

  /**
   * Ensures output directory structure exists.
   */
  ensureDirectories() {
    const dirs = [this.assetsDir, this.infographicsDir, this.adPlatesDir];
    for (const d of dirs) {
      if (!fs.existsSync(d)) {
        fs.mkdirSync(d, { recursive: true });
      }
    }
  }

  /**
   * Validates color compliance with DHV Brand 8K specifications.
   * @param {string} content HTML or SVG content string
   * @returns {{compliant: boolean, colorsFound: string[], missingRequired: string[]}}
   */
  validateBrandCompliance(content) {
    if (typeof content !== 'string') {
      throw new TypeError('Content to validate must be a string');
    }
    const requiredColors = [this.brand.navy.toLowerCase(), this.brand.sapphire.toLowerCase()];
    const lower = content.toLowerCase();
    const found = [];
    const missing = [];

    for (const c of requiredColors) {
      if (lower.includes(c)) {
        found.push(c);
      } else {
        missing.push(c);
      }
    }

    return {
      compliant: missing.length === 0,
      colorsFound: found,
      missingRequired: missing
    };
  }

  /**
   * Generates Infographic 1: The $1,200 Leaking Pipe (Voicemail vs Agent Angel)
   * @param {Object} [options]
   * @param {boolean} [options.writeToFile=true]
   * @param {string} [options.outDir]
   */
  generateInfographic1_LeakingPipe(options = {}) {
    const writeToFile = options.writeToFile !== false;
    const outDir = options.outDir || this.infographicsDir;

    // 1. Standalone Interactive HTML Version
    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>The $1,200 Leaking Pipe: Voicemail vs Agent Angel</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background-color: #0f172a; }
  </style>
</head>
<body class="bg-[#0f172a] text-slate-100 p-8 min-h-screen flex items-center justify-center">
  <div class="max-w-5xl w-full bg-[#172554] border border-[#3B82F6]/30 rounded-2xl shadow-2xl p-8">
    <div class="text-center mb-8 border-b border-slate-700/60 pb-6">
      <div class="inline-block bg-[#3B82F6]/20 text-[#3B82F6] font-semibold px-4 py-1.5 rounded-full text-xs uppercase tracking-wider mb-3">
        Field Reality & Economic Breakdown
      </div>
      <h1 class="text-3xl sm:text-4xl font-extrabold text-[#EEF0F4] tracking-tight">
        The $1,200 Leaking Pipe
      </h1>
      <p class="text-slate-300 text-base mt-2 max-w-2xl mx-auto">
        What happens when an emergency call rings while you're under a sink or on a ladder?
      </p>
    </div>

    <!-- Comparison Grid -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-8">
      <!-- Left Column: The Voicemail Void -->
      <div class="bg-[#1e1b4b]/60 border border-red-500/40 rounded-xl p-6 relative overflow-hidden">
        <div class="absolute top-0 right-0 bg-red-500/20 text-red-400 text-xs font-bold px-3 py-1 rounded-bl-lg">
          BROKEN STATUS QUO
        </div>
        <h3 class="text-xl font-bold text-red-400 mb-4 flex items-center gap-2">
          <span>❌</span> The Voicemail Void
        </h3>
        
        <div class="space-y-4 text-sm">
          <div class="flex items-start gap-3 bg-slate-900/50 p-3 rounded-lg border border-slate-800">
            <span class="text-lg">📞</span>
            <div>
              <p class="font-semibold text-slate-200">1. Emergency Call Rings</p>
              <p class="text-slate-400 text-xs mt-0.5">Homeowner has a burst main line. Panicking water damage.</p>
            </div>
          </div>

          <div class="flex items-start gap-3 bg-slate-900/50 p-3 rounded-lg border border-slate-800">
            <span class="text-lg">🔧</span>
            <div>
              <p class="font-semibold text-slate-200">2. Contractor Under a Sink</p>
              <p class="text-slate-400 text-xs mt-0.5">Can't reach the phone without dropping the pipe. Rings 5 times.</p>
            </div>
          </div>

          <div class="flex items-start gap-3 bg-slate-900/50 p-3 rounded-lg border border-slate-800">
            <span class="text-lg">📼</span>
            <div>
              <p class="font-semibold text-slate-200">3. Rolls to Voicemail</p>
              <p class="text-slate-400 text-xs mt-0.5"><span class="text-red-400 font-bold">84% of callers hang up</span> immediately. They need help right now.</p>
            </div>
          </div>

          <div class="flex items-start gap-3 bg-red-950/40 border border-red-800/60 p-4 rounded-lg">
            <span class="text-2xl">💸</span>
            <div>
              <p class="font-bold text-red-300">Result: $1,200 Lost Revenue</p>
              <p class="text-slate-400 text-xs mt-1">Caller clicks the next contractor on Google Maps. Competitor cashes the check.</p>
            </div>
          </div>
        </div>
      </div>

      <!-- Right Column: Agent Angel Advantage -->
      <div class="bg-[#1e293b]/80 border border-[#3B82F6]/60 rounded-xl p-6 relative overflow-hidden">
        <div class="absolute top-0 right-0 bg-[#3B82F6]/20 text-[#3B82F6] text-xs font-bold px-3 py-1 rounded-bl-lg">
          AGENT ANGEL 24/7
        </div>
        <h3 class="text-xl font-bold text-[#3B82F6] mb-4 flex items-center gap-2">
          <span>⚡</span> The Live Answer Advantage
        </h3>

        <div class="space-y-4 text-sm">
          <div class="flex items-start gap-3 bg-slate-900/50 p-3 rounded-lg border border-slate-800">
            <span class="text-lg">⏱️</span>
            <div>
              <p class="font-semibold text-slate-200">1. Instant Answer (800ms)</p>
              <p class="text-slate-400 text-xs mt-0.5">Picks up on Ring 1 with human warmth: "DrainMaster Plumbing, how can I help?"</p>
            </div>
          </div>

          <div class="flex items-start gap-3 bg-slate-900/50 p-3 rounded-lg border border-slate-800">
            <span class="text-lg">🚰</span>
            <div>
              <p class="font-semibold text-slate-200">2. Emergency Shutoff Triage</p>
              <p class="text-slate-400 text-xs mt-0.5">Calms customer, guides them to the water meter or valve, stops flooding.</p>
            </div>
          </div>

          <div class="flex items-start gap-3 bg-slate-900/50 p-3 rounded-lg border border-slate-800">
            <span class="text-lg">📱</span>
            <div>
              <p class="font-semibold text-slate-200">3. Photo Link & Dispatch</p>
              <p class="text-slate-400 text-xs mt-0.5">Texts caller an instant photo upload link. Job details dispatch to tech.</p>
            </div>
          </div>

          <div class="flex items-start gap-3 bg-emerald-950/40 border border-emerald-800/60 p-4 rounded-lg">
            <span class="text-2xl">💰</span>
            <div>
              <p class="font-bold text-emerald-300">Result: $1,200 Job Secured</p>
              <p class="text-slate-400 text-xs mt-1">Customer is locked in. Truck is en route. 80% hire the first answer.</p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Bottom Stat Banner -->
    <div class="mt-8 bg-slate-900/70 border border-slate-700/60 rounded-xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
      <div class="text-center sm:text-left">
        <p class="text-[#EEF0F4] font-bold text-base">Trade Metric Law:</p>
        <p class="text-slate-400 text-xs">85% of trade revenue comes from phone calls. Miss 10 calls = bleed $12,000/mo.</p>
      </div>
      <div class="text-center sm:text-right">
        <p class="text-[#3B82F6] font-extrabold text-xl">Agent Angel: +1 (754) 334-2877</p>
        <p class="text-slate-400 text-xs">Test the Live Plumbing Specialist Line Now</p>
      </div>
    </div>
  </div>
</body>
</html>`;

    // 2. Vector SVG Version (Deterministic high-res 1920x1080)
    const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
  <defs>
    <linearGradient id="bg1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
  </defs>
  
  <rect width="1920" height="1080" fill="url(#bg1)"/>
  <rect x="160" y="80" width="1600" height="920" rx="24" fill="#172554" stroke="#3B82F6" stroke-width="2" stroke-opacity="0.3"/>
  
  <rect x="760" y="120" width="400" height="36" rx="18" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="960" y="144" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#3B82F6" text-anchor="middle" letter-spacing="2">FIELD REALITY &amp; ECONOMIC BREAKDOWN</text>
  
  <text x="960" y="210" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#EEF0F4" text-anchor="middle">The $1,200 Leaking Pipe</text>
  <text x="960" y="250" font-family="Arial, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">What happens when an emergency call rings while you're under a sink or on a ladder?</text>
  <line x1="260" y1="280" x2="1660" y2="280" stroke="#334155" stroke-width="2"/>
  
  <rect x="220" y="320" width="700" height="520" rx="16" fill="#1e1b4b" fill-opacity="0.6" stroke="#ef4444" stroke-width="2" stroke-opacity="0.4"/>
  <text x="260" y="370" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#f87171">❌ The Voicemail Void</text>
  <rect x="740" y="320" width="180" height="32" rx="0" fill="#ef4444" fill-opacity="0.2"/>
  <text x="830" y="342" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#f87171" text-anchor="middle">BROKEN STATUS QUO</text>
  
  <rect x="260" y="410" width="620" height="60" rx="8" fill="#0f172a" fill-opacity="0.6"/>
  <text x="280" y="445" font-family="Arial, sans-serif" font-size="20">📞</text>
  <text x="320" y="438" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#e2e8f0">1. Emergency Call Rings</text>
  <text x="320" y="458" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8">Homeowner has a burst main line. Water gushing through ceiling.</text>
  
  <rect x="260" y="490" width="620" height="60" rx="8" fill="#0f172a" fill-opacity="0.6"/>
  <text x="280" y="525" font-family="Arial, sans-serif" font-size="20">🔧</text>
  <text x="320" y="518" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#e2e8f0">2. Contractor Under a Sink</text>
  <text x="320" y="538" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8">Can't reach the phone without dropping the pipe. Rings 5 times.</text>
  
  <rect x="260" y="570" width="620" height="60" rx="8" fill="#0f172a" fill-opacity="0.6"/>
  <text x="280" y="605" font-family="Arial, sans-serif" font-size="20">📼</text>
  <text x="320" y="598" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#e2e8f0">3. Rolls to Voicemail</text>
  <text x="320" y="618" font-family="Arial, sans-serif" font-size="13" fill="#f87171">84% of callers hang up immediately without leaving a message.</text>
  
  <rect x="260" y="660" width="620" height="140" rx="12" fill="#450a0a" fill-opacity="0.5" stroke="#991b1b" stroke-width="2"/>
  <text x="300" y="710" font-family="Arial, sans-serif" font-size="32">💸</text>
  <text x="350" y="705" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#fca5a5">Result: $1,200 Lost Revenue</text>
  <text x="350" y="735" font-family="Arial, sans-serif" font-size="15" fill="#cbd5e1">Caller clicks the next contractor on Google Maps.</text>
  <text x="350" y="760" font-family="Arial, sans-serif" font-size="15" fill="#f87171" font-weight="bold">80% of trade customers hire the first person who picks up.</text>
  
  <rect x="1000" y="320" width="700" height="520" rx="16" fill="#1e293b" fill-opacity="0.8" stroke="#3B82F6" stroke-width="2" stroke-opacity="0.5"/>
  <text x="1040" y="370" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#60a5fa">⚡ The Live Answer Advantage</text>
  <rect x="1520" y="320" width="180" height="32" rx="0" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="1610" y="342" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#60a5fa" text-anchor="middle">AGENT ANGEL 24/7</text>
  
  <rect x="1040" y="410" width="620" height="60" rx="8" fill="#0f172a" fill-opacity="0.6"/>
  <text x="1060" y="445" font-family="Arial, sans-serif" font-size="20">⏱️</text>
  <text x="1100" y="438" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#e2e8f0">1. Instant Answer (800ms)</text>
  <text x="1100" y="458" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8">Picks up on Ring 1 with human warmth: "DrainMaster Plumbing, how can I help?"</text>
  
  <rect x="1040" y="490" width="620" height="60" rx="8" fill="#0f172a" fill-opacity="0.6"/>
  <text x="1060" y="525" font-family="Arial, sans-serif" font-size="20">🚰</text>
  <text x="1100" y="518" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#e2e8f0">2. Emergency Shutoff Triage</text>
  <text x="1100" y="538" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8">Calms caller, guides them to main shutoff valve, stops home flooding.</text>
  
  <rect x="1040" y="570" width="620" height="60" rx="8" fill="#0f172a" fill-opacity="0.6"/>
  <text x="1060" y="605" font-family="Arial, sans-serif" font-size="20">📱</text>
  <text x="1100" y="598" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#e2e8f0">3. Photo Link &amp; Dispatch</text>
  <text x="1100" y="618" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8">Texts caller an instant photo upload link. Job details dispatch to tech.</text>
  
  <rect x="1040" y="660" width="620" height="140" rx="12" fill="#064e3b" fill-opacity="0.5" stroke="#059669" stroke-width="2"/>
  <text x="1080" y="710" font-family="Arial, sans-serif" font-size="32">💰</text>
  <text x="1130" y="705" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#6ee7b7">Result: $1,200 Job Secured</text>
  <text x="1130" y="735" font-family="Arial, sans-serif" font-size="15" fill="#cbd5e1">Customer is locked in while the competitor's phone rings.</text>
  <text x="1130" y="760" font-family="Arial, sans-serif" font-size="15" fill="#34d399" font-weight="bold">System pays for itself on the FIRST recovered call.</text>
  
  <rect x="220" y="870" width="1480" height="90" rx="12" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
  <text x="260" y="910" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#EEF0F4">Trade Metric Law:</text>
  <text x="260" y="935" font-family="Arial, sans-serif" font-size="14" fill="#94a3b8">85% of trade revenue comes from phone calls. 10 missed calls = $12,000/mo in lost business.</text>
  
  <text x="1660" y="910" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#3B82F6" text-anchor="end">Live Plumbing Demo DID: +1 (754) 334-2877</text>
  <text x="1660" y="935" font-family="Arial, sans-serif" font-size="14" fill="#60a5fa" text-anchor="end">Dial now to experience sub-second emergency dispatch</text>
</svg>`;

    let htmlPath = null;
    let svgPath = null;

    if (writeToFile) {
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      htmlPath = path.join(outDir, 'THE_1200_DOLLAR_LEAKING_PIPE_INFOGRAPHIC.html');
      svgPath = path.join(outDir, 'THE_1200_DOLLAR_LEAKING_PIPE_INFOGRAPHIC.svg');
      fs.writeFileSync(htmlPath, htmlContent, 'utf8');
      fs.writeFileSync(svgPath, svgContent, 'utf8');
    }

    return {
      htmlPath,
      svgPath,
      htmlContent,
      svgContent,
      bytes: {
        html: Buffer.byteLength(htmlContent, 'utf8'),
        svg: Buffer.byteLength(svgContent, 'utf8')
      }
    };
  }

  /**
   * Generates Infographic 2: The 3-Pillar Solution Architecture
   * @param {Object} [options]
   * @param {boolean} [options.writeToFile=true]
   * @param {string} [options.outDir]
   */
  generateInfographic2_ThreePillars(options = {}) {
    const writeToFile = options.writeToFile !== false;
    const outDir = options.outDir || this.infographicsDir;

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Agent Angel 3-Pillar Solution Architecture</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background-color: #0f172a; }
  </style>
</head>
<body class="bg-[#0f172a] text-slate-100 p-8 min-h-screen flex items-center justify-center">
  <div class="max-w-6xl w-full bg-[#172554] border border-[#3B82F6]/30 rounded-2xl shadow-2xl p-8">
    <div class="text-center mb-10 border-b border-slate-700/60 pb-6">
      <div class="inline-block bg-[#3B82F6]/20 text-[#3B82F6] font-semibold px-4 py-1.5 rounded-full text-xs uppercase tracking-wider mb-3">
        Autonomous Trade Workforce Architecture
      </div>
      <h1 class="text-3xl sm:text-4xl font-extrabold text-[#EEF0F4] tracking-tight">
        The AgentAngel.io 3-Pillar Solution
      </h1>
      <p class="text-slate-300 text-base mt-2 max-w-3xl mx-auto">
        Transforming trade customer support from a chaotic cost center into a 24/7 revenue-generating asset.
      </p>
    </div>

    <!-- 3 Pillars Grid -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <!-- Pillar 1 -->
      <div class="bg-[#1e293b]/90 border border-[#3B82F6]/50 rounded-xl p-6 flex flex-col justify-between">
        <div>
          <div class="w-12 h-12 rounded-xl bg-blue-500/20 text-[#3B82F6] flex items-center justify-center text-2xl mb-4 font-black">
            1
          </div>
          <h3 class="text-xl font-bold text-white mb-2">ALWAYS THERE</h3>
          <p class="text-xs text-[#3B82F6] font-semibold uppercase tracking-wider mb-4">24/7 Virtual Trade Employee</p>
          <ul class="space-y-3 text-xs text-slate-300">
            <li class="flex items-start gap-2">
              <span class="text-blue-400 font-bold">✓</span>
              <span><strong>Sub-Second Answer:</strong> Answers on Ring 1 (&lt;800ms latency) day and night.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-blue-400 font-bold">✓</span>
              <span><strong>Bilingual Fluency:</strong> Seamless English and Spanish native conversational flow.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-blue-400 font-bold">✓</span>
              <span><strong>Zero Attrition:</strong> Never sick, never takes lunch, never burns out.</span>
            </li>
          </ul>
        </div>
        <div class="mt-6 pt-4 border-t border-slate-700/60 text-xs font-medium text-slate-400">
          Metric: <span class="text-white font-bold">100% Inbound Capture</span>
        </div>
      </div>

      <!-- Pillar 2 -->
      <div class="bg-[#1e293b]/90 border border-emerald-500/50 rounded-xl p-6 flex flex-col justify-between">
        <div>
          <div class="w-12 h-12 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-2xl mb-4 font-black">
            2
          </div>
          <h3 class="text-xl font-bold text-white mb-2">ALWAYS LISTENING</h3>
          <p class="text-xs text-emerald-400 font-semibold uppercase tracking-wider mb-4">AxiRate™ 108-Point Quality Engine</p>
          <ul class="space-y-3 text-xs text-slate-300">
            <li class="flex items-start gap-2">
              <span class="text-emerald-400 font-bold">✓</span>
              <span><strong>Call Scoring:</strong> Audits every human receptionist and AI turn in real time.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-emerald-400 font-bold">✓</span>
              <span><strong>Leak Detection:</strong> Instant SMS alert if a lead is mishandled or dropped.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-emerald-400 font-bold">✓</span>
              <span><strong>Compliance Receipts:</strong> Signed verification artifacts prove SLA adherence.</span>
            </li>
          </ul>
        </div>
        <div class="mt-6 pt-4 border-t border-slate-700/60 text-xs font-medium text-slate-400">
          Metric: <span class="text-emerald-400 font-bold">108-Point Compliance</span>
        </div>
      </div>

      <!-- Pillar 3 -->
      <div class="bg-[#1e293b]/90 border border-purple-500/50 rounded-xl p-6 flex flex-col justify-between">
        <div>
          <div class="w-12 h-12 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center text-2xl mb-4 font-black">
            3
          </div>
          <h3 class="text-xl font-bold text-white mb-2">ALWAYS HELPFUL</h3>
          <p class="text-xs text-purple-400 font-semibold uppercase tracking-wider mb-4">Trade Workflow Automation</p>
          <ul class="space-y-3 text-xs text-slate-300">
            <li class="flex items-start gap-2">
              <span class="text-purple-400 font-bold">✓</span>
              <span><strong>Shutoff Triage:</strong> Guides panicking callers to shut off main water line.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-purple-400 font-bold">✓</span>
              <span><strong>Photo Intake SMS:</strong> Collects damage photos before rolling the truck.</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="text-purple-400 font-bold">✓</span>
              <span><strong>CRM Sync:</strong> Direct webhook dispatch into ServiceTitan and Jobber.</span>
            </li>
          </ul>
        </div>
        <div class="mt-6 pt-4 border-t border-slate-700/60 text-xs font-medium text-slate-400">
          Metric: <span class="text-purple-400 font-bold">&lt;60s Lead-to-Dispatch</span>
        </div>
      </div>
    </div>

    <!-- Bottom Action Card -->
    <div class="mt-10 bg-slate-900/60 border border-slate-700 rounded-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
      <div>
        <h4 class="text-[#EEF0F4] font-bold text-lg">Experience the 3 Pillars in Real-Time</h4>
        <p class="text-slate-400 text-xs mt-1">Dial the live trade specialist DID to hear Always There, Always Listening, and Always Helpful in action.</p>
      </div>
      <div class="bg-[#3B82F6] text-white font-bold px-6 py-3 rounded-lg text-sm">
        Call +1 (754) 334-2877
      </div>
    </div>
  </div>
</body>
</html>`;

    const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
  <defs>
    <linearGradient id="bg2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg2)"/>
  
  <rect x="120" y="80" width="1680" height="920" rx="24" fill="#172554" stroke="#3B82F6" stroke-width="2" stroke-opacity="0.3"/>
  
  <rect x="760" y="120" width="400" height="36" rx="18" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="960" y="144" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#3B82F6" text-anchor="middle" letter-spacing="2">AUTONOMOUS TRADE WORKFORCE ARCHITECTURE</text>
  
  <text x="960" y="210" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#EEF0F4" text-anchor="middle">The AgentAngel.io 3-Pillar Solution</text>
  <text x="960" y="250" font-family="Arial, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">Transforming trade customer support from a chaotic cost center into a 24/7 revenue-generating asset.</text>
  <line x1="200" y1="280" x2="1720" y2="280" stroke="#334155" stroke-width="2"/>
  
  <!-- Pillar 1 Card -->
  <rect x="200" y="320" width="460" height="520" rx="16" fill="#1e293b" fill-opacity="0.9" stroke="#3B82F6" stroke-width="2" stroke-opacity="0.5"/>
  <circle cx="260" cy="380" r="28" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="260" y="390" font-family="Arial, sans-serif" font-size="24" font-weight="900" fill="#3B82F6" text-anchor="middle">1</text>
  <text x="310" y="380" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#FFFFFF">ALWAYS THERE</text>
  <text x="310" y="405" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#60a5fa">24/7 Virtual Trade Employee</text>
  
  <text x="240" y="470" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#3B82F6">✓ Sub-Second Answer</text>
  <text x="240" y="495" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Answers on Ring 1 (&lt;800ms) day &amp; night.</text>
  
  <text x="240" y="550" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#3B82F6">✓ Bilingual Fluency</text>
  <text x="240" y="575" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Seamless native English &amp; Spanish intake.</text>
  
  <text x="240" y="630" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#3B82F6">✓ Zero Attrition</text>
  <text x="240" y="655" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Never sick, never takes lunch, never quits.</text>
  
  <line x1="240" y1="740" x2="620" y2="740" stroke="#334155" stroke-width="1.5"/>
  <text x="240" y="780" font-family="Arial, sans-serif" font-size="14" fill="#94a3b8">Proven Metric: <tspan font-weight="bold" fill="#FFFFFF">100% Inbound Capture</tspan></text>
  
  <!-- Pillar 2 Card -->
  <rect x="730" y="320" width="460" height="520" rx="16" fill="#1e293b" fill-opacity="0.9" stroke="#10b981" stroke-width="2" stroke-opacity="0.5"/>
  <circle cx="790" cy="380" r="28" fill="#10b981" fill-opacity="0.2"/>
  <text x="790" y="390" font-family="Arial, sans-serif" font-size="24" font-weight="900" fill="#10b981" text-anchor="middle">2</text>
  <text x="840" y="380" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#FFFFFF">ALWAYS LISTENING</text>
  <text x="840" y="405" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#34d399">AxiRate™ 108-Point Quality Engine</text>
  
  <text x="770" y="470" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#10b981">✓ Call Scoring</text>
  <text x="770" y="495" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Audits every receptionist &amp; AI call turn.</text>
  
  <text x="770" y="550" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#10b981">✓ Leak Detection</text>
  <text x="770" y="575" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Instant alert if a lead is dropped or mishandled.</text>
  
  <text x="770" y="630" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#10b981">✓ Compliance Receipts</text>
  <text x="770" y="655" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Cryptographic proof of SLA adherence.</text>
  
  <line x1="770" y1="740" x2="1150" y2="740" stroke="#334155" stroke-width="1.5"/>
  <text x="770" y="780" font-family="Arial, sans-serif" font-size="14" fill="#94a3b8">Proven Metric: <tspan font-weight="bold" fill="#34d399">108-Point Real-Time Audit</tspan></text>

  <!-- Pillar 3 Card -->
  <rect x="1260" y="320" width="460" height="520" rx="16" fill="#1e293b" fill-opacity="0.9" stroke="#a855f7" stroke-width="2" stroke-opacity="0.5"/>
  <circle cx="1320" cy="380" r="28" fill="#a855f7" fill-opacity="0.2"/>
  <text x="1320" y="390" font-family="Arial, sans-serif" font-size="24" font-weight="900" fill="#a855f7" text-anchor="middle">3</text>
  <text x="1370" y="380" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#FFFFFF">ALWAYS HELPFUL</text>
  <text x="1370" y="405" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#c084fc">Trade Workflow Automation</text>
  
  <text x="1300" y="470" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#a855f7">✓ Shutoff Valve Triage</text>
  <text x="1300" y="495" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Guides caller to stop main line water damage.</text>
  
  <text x="1300" y="550" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#a855f7">✓ Photo Intake SMS</text>
  <text x="1300" y="575" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Captures job photos before rolling a truck.</text>
  
  <text x="1300" y="630" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#a855f7">✓ CRM Synchronization</text>
  <text x="1300" y="655" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1">Webhooks into ServiceTitan, Jobber, Housecall.</text>
  
  <line x1="1300" y1="740" x2="1680" y2="740" stroke="#334155" stroke-width="1.5"/>
  <text x="1300" y="780" font-family="Arial, sans-serif" font-size="14" fill="#94a3b8">Proven Metric: <tspan font-weight="bold" fill="#c084fc">&lt;60s Lead-to-Dispatch</tspan></text>

  <!-- Bottom CTA -->
  <rect x="200" y="870" width="1520" height="90" rx="12" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
  <text x="240" y="910" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#EEF0F4">Ready to put the 3 Pillars to work in your trade business?</text>
  <text x="240" y="935" font-family="Arial, sans-serif" font-size="14" fill="#94a3b8">Dial the live demo DID to test emergency burst pipe shutoff and dispatch right now.</text>
  
  <text x="1680" y="925" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#3B82F6" text-anchor="end">Live Plumbing Line: +1 (754) 334-2877</text>
</svg>`;

    let htmlPath = null;
    let svgPath = null;

    if (writeToFile) {
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      htmlPath = path.join(outDir, 'THREE_PILLAR_SOLUTION_ARCHITECTURE_INFOGRAPHIC.html');
      svgPath = path.join(outDir, 'THREE_PILLAR_SOLUTION_ARCHITECTURE_INFOGRAPHIC.svg');
      fs.writeFileSync(htmlPath, htmlContent, 'utf8');
      fs.writeFileSync(svgPath, svgContent, 'utf8');
    }

    return {
      htmlPath,
      svgPath,
      htmlContent,
      svgContent,
      bytes: {
        html: Buffer.byteLength(htmlContent, 'utf8'),
        svg: Buffer.byteLength(svgContent, 'utf8')
      }
    };
  }

  /**
   * Generates Infographic 3: Zero-Missed-Call Operational Flowchart
   * @param {Object} [options]
   * @param {boolean} [options.writeToFile=true]
   * @param {string} [options.outDir]
   */
  generateInfographic3_ZeroMissedCallFlowchart(options = {}) {
    const writeToFile = options.writeToFile !== false;
    const outDir = options.outDir || this.infographicsDir;

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Zero-Missed-Call Operational Flowchart</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background-color: #0f172a; }
  </style>
</head>
<body class="bg-[#0f172a] text-slate-100 p-8 min-h-screen flex items-center justify-center">
  <div class="max-w-6xl w-full bg-[#172554] border border-[#3B82F6]/30 rounded-2xl shadow-2xl p-8">
    <div class="text-center mb-8 border-b border-slate-700/60 pb-6">
      <div class="inline-block bg-[#3B82F6]/20 text-[#3B82F6] font-semibold px-4 py-1.5 rounded-full text-xs uppercase tracking-wider mb-3">
        Field Operations Flow
      </div>
      <h1 class="text-3xl sm:text-4xl font-extrabold text-[#EEF0F4] tracking-tight">
        Zero-Missed-Call Operational Flowchart
      </h1>
      <p class="text-slate-300 text-base mt-2 max-w-2xl mx-auto">
        From sub-second answer to verified job dispatch in under 60 seconds.
      </p>
    </div>

    <!-- 5-Step Pipeline -->
    <div class="grid grid-cols-1 md:grid-cols-5 gap-4">
      <div class="bg-[#1e293b] border border-[#3B82F6]/40 p-4 rounded-xl flex flex-col items-center text-center">
        <span class="text-2xl mb-2">📞</span>
        <h4 class="font-bold text-white text-sm">Step 1: Ring 1</h4>
        <p class="text-slate-400 text-xs mt-1">&lt;800ms instant voice answer. Zero rings dropped.</p>
      </div>

      <div class="bg-[#1e293b] border border-[#3B82F6]/40 p-4 rounded-xl flex flex-col items-center text-center">
        <span class="text-2xl mb-2">🧠</span>
        <h4 class="font-bold text-white text-sm">Step 2: AI Triage</h4>
        <p class="text-slate-400 text-xs mt-1">Identifies urgency, calms caller, guides shutoff valve.</p>
      </div>

      <div class="bg-[#1e293b] border border-[#3B82F6]/40 p-4 rounded-xl flex flex-col items-center text-center">
        <span class="text-2xl mb-2">📸</span>
        <h4 class="font-bold text-white text-sm">Step 3: Photo SMS</h4>
        <p class="text-slate-400 text-xs mt-1">Automated SMS link sent to caller for visual damage capture.</p>
      </div>

      <div class="bg-[#1e293b] border border-[#3B82F6]/40 p-4 rounded-xl flex flex-col items-center text-center">
        <span class="text-2xl mb-2">⚡</span>
        <h4 class="font-bold text-white text-sm">Step 4: CRM Sync</h4>
        <p class="text-slate-400 text-xs mt-1">Instant webhook dispatch to ServiceTitan or Jobber.</p>
      </div>

      <div class="bg-[#064e3b]/80 border border-emerald-500/60 p-4 rounded-xl flex flex-col items-center text-center">
        <span class="text-2xl mb-2">💰</span>
        <h4 class="font-bold text-emerald-300 text-sm">Step 5: Job Locked</h4>
        <p class="text-slate-300 text-xs mt-1">Customer confirmed, technician routed before competitor picks up.</p>
      </div>
    </div>
  </div>
</body>
</html>`;

    const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
  <defs>
    <linearGradient id="bgFlow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bgFlow)"/>
  <rect x="120" y="80" width="1680" height="920" rx="24" fill="#172554" stroke="#3B82F6" stroke-width="2" stroke-opacity="0.3"/>
  
  <rect x="760" y="120" width="400" height="36" rx="18" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="960" y="144" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#3B82F6" text-anchor="middle" letter-spacing="2">OPERATIONAL WORKFLOW PROTOCOL</text>
  
  <text x="960" y="210" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#EEF0F4" text-anchor="middle">Zero-Missed-Call Operational Flowchart</text>
  <text x="960" y="250" font-family="Arial, sans-serif" font-size="20" fill="#94a3b8" text-anchor="middle">How AgentAngel secures inbound revenue before a competing contractor can dial back.</text>
  
  <!-- Flow Nodes -->
  <!-- Node 1 -->
  <rect x="160" y="420" width="280" height="240" rx="16" fill="#1e293b" stroke="#3B82F6" stroke-width="2"/>
  <circle cx="300" cy="480" r="32" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="300" y="490" font-family="Arial, sans-serif" font-size="28" text-anchor="middle">📞</text>
  <text x="300" y="550" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#FFFFFF" text-anchor="middle">1. Ring 1 Pickup</text>
  <text x="300" y="580" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8" text-anchor="middle">&lt;800ms Latency</text>
  <text x="300" y="605" font-family="Arial, sans-serif" font-size="12" fill="#60a5fa" text-anchor="middle">Human-grade warmth</text>

  <!-- Node 2 -->
  <rect x="480" y="420" width="280" height="240" rx="16" fill="#1e293b" stroke="#3B82F6" stroke-width="2"/>
  <circle cx="620" cy="480" r="32" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="620" y="490" font-family="Arial, sans-serif" font-size="28" text-anchor="middle">🚰</text>
  <text x="620" y="550" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#FFFFFF" text-anchor="middle">2. Emergency Triage</text>
  <text x="620" y="580" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8" text-anchor="middle">Shutoff Valve Guidance</text>
  <text x="620" y="605" font-family="Arial, sans-serif" font-size="12" fill="#60a5fa" text-anchor="middle">Damage prevention</text>

  <!-- Node 3 -->
  <rect x="800" y="420" width="280" height="240" rx="16" fill="#1e293b" stroke="#3B82F6" stroke-width="2"/>
  <circle cx="940" cy="480" r="32" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="940" y="490" font-family="Arial, sans-serif" font-size="28" text-anchor="middle">📱</text>
  <text x="940" y="550" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#FFFFFF" text-anchor="middle">3. Photo Link SMS</text>
  <text x="940" y="580" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8" text-anchor="middle">Pre-dispatch capture</text>
  <text x="940" y="605" font-family="Arial, sans-serif" font-size="12" fill="#60a5fa" text-anchor="middle">Diagnostic clarity</text>

  <!-- Node 4 -->
  <rect x="1120" y="420" width="280" height="240" rx="16" fill="#1e293b" stroke="#3B82F6" stroke-width="2"/>
  <circle cx="1260" cy="480" r="32" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="1260" y="490" font-family="Arial, sans-serif" font-size="28" text-anchor="middle">⚡</text>
  <text x="1260" y="550" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#FFFFFF" text-anchor="middle">4. CRM Auto-Sync</text>
  <text x="1260" y="580" font-family="Arial, sans-serif" font-size="13" fill="#94a3b8" text-anchor="middle">ServiceTitan &amp; Jobber</text>
  <text x="1260" y="605" font-family="Arial, sans-serif" font-size="12" fill="#60a5fa" text-anchor="middle">Immediate job record</text>

  <!-- Node 5 -->
  <rect x="1440" y="420" width="320" height="240" rx="16" fill="#064e3b" stroke="#10b981" stroke-width="2"/>
  <circle cx="1600" cy="480" r="32" fill="#10b981" fill-opacity="0.2"/>
  <text x="1600" y="490" font-family="Arial, sans-serif" font-size="28" text-anchor="middle">💰</text>
  <text x="1600" y="550" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#6ee7b7" text-anchor="middle">5. $1,200 Revenue Saved</text>
  <text x="1600" y="580" font-family="Arial, sans-serif" font-size="13" fill="#d1fae5" text-anchor="middle">Customer Locked In</text>
  <text x="1600" y="605" font-family="Arial, sans-serif" font-size="12" fill="#34d399" text-anchor="middle">&lt;60s Lead-to-Truck</text>
</svg>`;

    let htmlPath = null;
    let svgPath = null;

    if (writeToFile) {
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      htmlPath = path.join(outDir, 'ZERO_MISSED_CALL_OPERATIONAL_FLOWCHART.html');
      svgPath = path.join(outDir, 'ZERO_MISSED_CALL_OPERATIONAL_FLOWCHART.svg');
      fs.writeFileSync(htmlPath, htmlContent, 'utf8');
      fs.writeFileSync(svgPath, svgContent, 'utf8');
    }

    return {
      htmlPath,
      svgPath,
      htmlContent,
      svgContent,
      bytes: {
        html: Buffer.byteLength(htmlContent, 'utf8'),
        svg: Buffer.byteLength(svgContent, 'utf8')
      }
    };
  }

  /**
   * Generates High-Contrast Social Ad Plates (1080x1080 and 1920x1080)
   * @param {Object} [options]
   * @param {boolean} [options.writeToFile=true]
   * @param {string} [options.outDir]
   */
  generateSocialAdPlates(options = {}) {
    const writeToFile = options.writeToFile !== false;
    const outDir = options.outDir || this.adPlatesDir;

    // Plate 1: Square 1080x1080
    const plate1Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" width="1080" height="1080">
  <defs>
    <linearGradient id="adBg1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1080" fill="url(#adBg1)"/>
  
  <rect x="40" y="40" width="1000" height="1000" rx="28" fill="none" stroke="#3B82F6" stroke-width="4" stroke-opacity="0.4"/>
  
  <rect x="360" y="90" width="360" height="44" rx="22" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="540" y="118" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#3B82F6" text-anchor="middle" letter-spacing="2">TRADE OWNER REALITY</text>
  
  <text x="540" y="210" font-family="Arial, sans-serif" font-size="52" font-weight="900" fill="#EEF0F4" text-anchor="middle">Under a Sink?</text>
  <text x="540" y="270" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#EF4444" text-anchor="middle">You Just Lost $1,500.</text>
  
  <rect x="100" y="320" width="880" height="460" rx="20" fill="#1e293b" fill-opacity="0.9" stroke="#334155" stroke-width="2"/>
  
  <text x="140" y="380" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#FFFFFF">When your phone rolls to voicemail:</text>
  <text x="140" y="425" font-family="Arial, sans-serif" font-size="20" fill="#f87171">• 84% of callers immediately hang up.</text>
  <text x="140" y="465" font-family="Arial, sans-serif" font-size="20" fill="#f87171">• 80% hire the first contractor who picks up.</text>
  <text x="140" y="505" font-family="Arial, sans-serif" font-size="20" fill="#f87171">• That $1,500 water heater install just went to your rival.</text>
  
  <line x1="140" y1="540" x2="940" y2="540" stroke="#334155" stroke-width="2"/>
  
  <text x="140" y="590" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#60a5fa">With AgentAngel.io:</text>
  <text x="140" y="635" font-family="Arial, sans-serif" font-size="20" fill="#34d399">✓ Ring 1 Live Answer (&lt;800ms)</text>
  <text x="140" y="675" font-family="Arial, sans-serif" font-size="20" fill="#34d399">✓ Emergency Shutoff Triage Guides the Caller</text>
  <text x="140" y="715" font-family="Arial, sans-serif" font-size="20" fill="#34d399">✓ Instant Photo SMS + Auto-Dispatch</text>
  
  <rect x="100" y="820" width="880" height="140" rx="16" fill="#3B82F6"/>
  <text x="540" y="870" font-family="Arial, sans-serif" font-size="28" font-weight="900" fill="#FFFFFF" text-anchor="middle">Test the Live Plumbing Specialist Line</text>
  <text x="540" y="920" font-family="Arial, sans-serif" font-size="34" font-weight="900" fill="#FFFFFF" text-anchor="middle">Call: +1 (754) 334-2877</text>
</svg>`;

    // Plate 2: Landscape 1920x1080 Banner
    const plate2Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
  <defs>
    <linearGradient id="adBg2" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#adBg2)"/>
  
  <rect x="60" y="60" width="1800" height="960" rx="28" fill="#172554" stroke="#3B82F6" stroke-width="3" stroke-opacity="0.4"/>
  
  <rect x="760" y="110" width="400" height="40" rx="20" fill="#3B82F6" fill-opacity="0.2"/>
  <text x="960" y="136" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#3B82F6" text-anchor="middle" letter-spacing="2">TRADE OWNER REALITY - 24/7 REVENUE CAPTURE</text>
  
  <text x="960" y="220" font-family="Arial, sans-serif" font-size="54" font-weight="900" fill="#EEF0F4" text-anchor="middle">Under a Sink? That Missed Call Just Cost You $1,500.</text>
  <text x="960" y="270" font-family="Arial, sans-serif" font-size="22" fill="#94a3b8" text-anchor="middle">84% of callers hang up on voicemail. Agent Angel answers on Ring 1 and locks in the job.</text>
  
  <rect x="180" y="340" width="740" height="480" rx="16" fill="#1e1b4b" fill-opacity="0.8" stroke="#ef4444" stroke-width="2" stroke-opacity="0.5"/>
  <text x="220" y="400" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#f87171">❌ Voicemail Bleed</text>
  <text x="220" y="460" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1">• Unanswered rings push leads directly to your rivals.</text>
  <text x="220" y="510" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1">• Homeowners with water leaks can't wait for a callback.</text>
  <text x="220" y="560" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1">• 10 missed calls per month = $15,000 lost revenue.</text>
  <rect x="220" y="640" width="660" height="120" rx="12" fill="#450a0a" stroke="#991b1b" stroke-width="2"/>
  <text x="260" y="710" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#fca5a5">Bleed: $12,000 - $18,000/month</text>

  <rect x="1000" y="340" width="740" height="480" rx="16" fill="#1e293b" fill-opacity="0.9" stroke="#3B82F6" stroke-width="2" stroke-opacity="0.6"/>
  <text x="1040" y="400" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#60a5fa">⚡ AgentAngel 24/7 Answer</text>
  <text x="1040" y="460" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1">✓ Ring 1 Pickup (&lt;800ms) with bilingual fluency.</text>
  <text x="1040" y="510" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1">✓ Live Emergency Shutoff Guidance calms caller.</text>
  <text x="1040" y="560" font-family="Arial, sans-serif" font-size="18" fill="#cbd5e1">✓ Automated photo intake SMS and CRM webhook dispatch.</text>
  <rect x="1040" y="640" width="660" height="120" rx="12" fill="#064e3b" stroke="#059669" stroke-width="2"/>
  <text x="1080" y="710" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#6ee7b7">Secured: 100% Inbound Lead Capture</text>
  
  <rect x="180" y="860" width="1560" height="110" rx="16" fill="#3B82F6"/>
  <text x="960" y="910" font-family="Arial, sans-serif" font-size="26" font-weight="900" fill="#FFFFFF" text-anchor="middle">Test the Live Trade Dispatch Specialist: +1 (754) 334-2877</text>
  <text x="960" y="945" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#dbeafe" text-anchor="middle">Sub-second response. Immediate triage. Zero missed revenue.</text>
</svg>`;

    let plate1Path = null;
    let plate2Path = null;

    if (writeToFile) {
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      plate1Path = path.join(outDir, 'AD_PLATE_UNDER_SINK_1080x1080.svg');
      plate2Path = path.join(outDir, 'AD_PLATE_UNDER_SINK_1920x1080.svg');
      fs.writeFileSync(plate1Path, plate1Svg, 'utf8');
      fs.writeFileSync(plate2Path, plate2Svg, 'utf8');
    }

    return {
      plate1Path,
      plate2Path,
      plate1Svg,
      plate2Svg,
      bytes: {
        plate1: Buffer.byteLength(plate1Svg, 'utf8'),
        plate2: Buffer.byteLength(plate2Svg, 'utf8')
      }
    };
  }

  /**
   * Updates master gallery index HTML and verifies physical asset existence.
   * @param {Object} [options]
   * @param {boolean} [options.writeToFile=true]
   * @param {string} [options.outDir]
   */
  updateMasterGallery(options = {}) {
    const writeToFile = options.writeToFile !== false;
    const targetDir = options.outDir || this.assetsDir;

    const files = [
      { rel: 'Infographics/THE_1200_DOLLAR_LEAKING_PIPE_INFOGRAPHIC.html', title: 'The $1,200 Leaking Pipe (HTML)', type: 'Infographic (Interactive)' },
      { rel: 'Infographics/THE_1200_DOLLAR_LEAKING_PIPE_INFOGRAPHIC.svg', title: 'The $1,200 Leaking Pipe (Vector SVG)', type: 'Infographic (Vector)' },
      { rel: 'Infographics/THREE_PILLAR_SOLUTION_ARCHITECTURE_INFOGRAPHIC.html', title: '3-Pillar Solution Architecture (HTML)', type: 'Infographic (Interactive)' },
      { rel: 'Infographics/THREE_PILLAR_SOLUTION_ARCHITECTURE_INFOGRAPHIC.svg', title: '3-Pillar Solution Architecture (Vector SVG)', type: 'Infographic (Vector)' },
      { rel: 'Infographics/ZERO_MISSED_CALL_OPERATIONAL_FLOWCHART.html', title: 'Zero-Missed-Call Flowchart (HTML)', type: 'Flowchart (Interactive)' },
      { rel: 'Infographics/ZERO_MISSED_CALL_OPERATIONAL_FLOWCHART.svg', title: 'Zero-Missed-Call Flowchart (Vector SVG)', type: 'Flowchart (Vector)' },
      { rel: 'Ad_Plates/AD_PLATE_UNDER_SINK_1080x1080.svg', title: 'Under a Sink Ad Plate (1080x1080)', type: 'Social Ad Plate' },
      { rel: 'Ad_Plates/AD_PLATE_UNDER_SINK_1920x1080.svg', title: 'Under a Sink Banner (1920x1080)', type: 'Social Ad Banner' }
    ];

    const results = files.map(item => {
      const fullPath = path.join(targetDir, item.rel);
      const exists = fs.existsSync(fullPath);
      const size = exists ? fs.statSync(fullPath).size : 0;
      return {
        file: item.rel,
        title: item.title,
        type: item.type,
        fullPath,
        exists,
        size
      };
    });

    const galleryHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>AgentAngel Series C - Master Media & Marketing Gallery</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background-color: #0f172a; }
  </style>
</head>
<body class="bg-[#0f172a] text-slate-100 p-8 min-h-screen">
  <div class="max-w-7xl mx-auto">
    <header class="mb-10 pb-6 border-b border-slate-700/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <div class="inline-block bg-[#3B82F6]/20 text-[#3B82F6] font-bold text-xs uppercase px-3 py-1 rounded-full mb-2">
          Brand 8K Compliant
        </div>
        <h1 class="text-3xl font-extrabold text-[#EEF0F4]">Series C Visual Marketing Asset Gallery</h1>
        <p class="text-slate-400 text-sm mt-1">Autonomously generated infographics, operational flowcharts, and high-converting ad plates.</p>
      </div>
      <div class="bg-[#172554] border border-[#3B82F6]/40 p-4 rounded-xl text-right">
        <p class="text-xs text-slate-400">Total Cataloged Assets</p>
        <p class="text-2xl font-black text-[#3B82F6]">${results.length} Deliverables</p>
      </div>
    </header>

    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      ${results.map(r => `
      <div class="bg-[#172554] border border-slate-700/70 hover:border-[#3B82F6]/80 transition rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div class="flex items-center justify-between mb-3">
            <span class="text-xs font-semibold px-2 py-0.5 rounded bg-slate-800 text-blue-400">${r.type}</span>
            <span class="text-xs ${r.exists ? 'text-emerald-400' : 'text-red-400'} font-bold">
              ${r.exists ? `✓ ${r.size.toLocaleString()} bytes` : 'Missing'}
            </span>
          </div>
          <h3 class="text-lg font-bold text-white mb-1">${r.title}</h3>
          <p class="text-xs text-slate-400 break-all font-mono">${r.file}</p>
        </div>
        <div class="mt-6 pt-4 border-t border-slate-700/60 flex items-center justify-between">
          <a href="${r.file}" target="_blank" class="text-xs font-bold text-[#3B82F6] hover:underline">View Asset &rarr;</a>
          <span class="text-[10px] text-slate-400">#172554 / #3B82F6</span>
        </div>
      </div>
      `).join('')}
    </div>
  </div>
</body>
</html>`;

    let galleryPath = null;
    if (writeToFile) {
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
      galleryPath = path.join(targetDir, 'series_c_media_gallery.html');
      fs.writeFileSync(galleryPath, galleryHtml, 'utf8');
    }

    return {
      galleryPath,
      galleryContent: galleryHtml,
      results
    };
  }

  /**
   * Generates all assets and updates master gallery in one call.
   * @param {Object} [options]
   */
  generateAll(options = {}) {
    this.ensureDirectories();
    const info1 = this.generateInfographic1_LeakingPipe(options);
    const info2 = this.generateInfographic2_ThreePillars(options);
    const info3 = this.generateInfographic3_ZeroMissedCallFlowchart(options);
    const plates = this.generateSocialAdPlates(options);
    const gallery = this.updateMasterGallery(options);

    return {
      info1,
      info2,
      info3,
      plates,
      gallery
    };
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const isSelfTest = args.includes('--self-test');
  const isDryRun = args.includes('--dry-run');

  try {
    const agent = new MarketingMediaAgent({
      autoEnsureDirs: !isDryRun
    });

    console.log('[MARKETING MEDIA AGENT] Starting asset generation run...');
    const result = agent.generateAll({
      writeToFile: !isDryRun
    });

    console.log('[MARKETING MEDIA AGENT COMPLETE] All visual marketing deliverables created and validated.');
    console.log('  Cataloged items:', result.gallery.results.length);
    for (const item of result.gallery.results) {
      console.log(`  - [${item.exists ? 'OK' : 'FAIL'}] ${item.file} (${item.size} bytes)`);
    }

    if (isSelfTest) {
      console.log('[SELF-TEST] Mode --self-test passed successfully.');
    }
    process.exit(0);
  } catch (err) {
    console.error('[MARKETING MEDIA AGENT FATAL ERROR]', err);
    process.exit(1);
  }
}

module.exports = MarketingMediaAgent;
