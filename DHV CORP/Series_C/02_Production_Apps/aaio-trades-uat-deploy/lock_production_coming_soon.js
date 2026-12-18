const fs = require('fs');
const path = require('path');

const dir = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';

const comingSoonHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>COMING SOON | Call Auditor AI Angel | AgentAngel.io</title>
    <link rel="icon" href="favicon.ico" type="image/png">
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;700;900&family=Inter:wght@300;400;600;700&display=swap" rel="stylesheet">
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        :root {
            --bg-surface: #EEF0F4;
            --panel-bg: #FFFFFF;
            --text-main: #0F172A;
            --text-muted: #475569;
            --sapphire-blue: #3B82F6;
            --sapphire-dark: #1D4ED8;
            --border-color: #CBD5E1;
        }

        body {
            background-color: var(--bg-surface);
            color: var(--text-main);
            font-family: 'Inter', sans-serif;
            margin: 0;
            padding: 0;
        }

        .font-display { font-family: 'Outfit', sans-serif; }

        .glass-panel {
            background: var(--panel-bg);
            border: 1px solid var(--border-color);
            border-radius: 20px;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.05);
        }

        .badge-coming-soon {
            background: rgba(234, 179, 8, 0.15);
            color: #854d0e;
            border: 1px solid rgba(234, 179, 8, 0.4);
        }
    </style>
</head>
<body class="antialiased">

    <!-- Header Navigation -->
    <header class="bg-white/90 backdrop-blur-md sticky top-0 z-50 border-b border-slate-300 px-6 py-4 flex justify-between items-center">
        <a href="index.html" class="flex items-center gap-3 text-decoration-none">
            <img src="assets/HeadsetHaloStaryGreyBackPlatnium.png" alt="AgentAngel Logo" class="h-10 w-auto rounded-lg shadow-sm">
            <div class="font-display font-black text-xl text-slate-900 tracking-tight">Agent<span class="text-blue-600">Angel.io</span></div>
        </a>
        <nav class="flex items-center gap-6">
            <span class="badge-coming-soon font-bold text-xs px-3 py-1 rounded-full uppercase">🔒 Private Executive Beta</span>
            <a href="#beta-form" class="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition shadow-md">Request Beta Access</a>
        </nav>
    </header>

    <!-- Main Hero Section -->
    <main class="max-w-5xl mx-auto px-6 py-16 text-center">
        <div class="inline-flex items-center gap-2 badge-coming-soon font-bold text-xs px-4 py-1.5 rounded-full uppercase tracking-wider mb-6 shadow-sm">
            <span>🔒 PRIVATE EXECUTIVE BETA</span>
            <span>·</span>
            <span>STATUS: COMING SOON</span>
        </div>

        <h1 class="font-display font-black text-4xl sm:text-6xl text-slate-900 tracking-tight mb-6 leading-tight">
            Call Auditor AI Angel<br>
            <span class="text-blue-600">Enterprise Voice Telemetry</span>
        </h1>

        <p class="text-slate-600 text-lg max-w-2xl mx-auto mb-10 leading-relaxed">
            Real-time 100% voice call auditing, AxiRate™ compliance scoring, and automated Guidewire CRM note injection for Auto Insurance Carriers and TPAs. Currently in private carrier testing. Public release coming soon.
        </p>

        <!-- Private Beta Lead Capture Form -->
        <div id="beta-form" class="glass-panel p-8 sm:p-10 max-w-xl mx-auto text-left mb-16">
            <h3 class="font-display font-bold text-2xl text-slate-900 mb-2">Request Executive Demo & Beta Access</h3>
            <p class="text-slate-500 text-sm mb-6">Enter your carrier email below to reserve an onboarding slot for your claims team.</p>

            <form onsubmit="event.preventDefault(); alert('Thank you! Your executive beta reservation request has been logged. Our carrier team will reach out shortly.');" class="space-y-4">
                <div>
                    <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Corporate Email Address</label>
                    <input type="email" required placeholder="adjuster.lead@carrier.com" class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-600 focus:outline-none text-slate-900 text-sm">
                </div>

                <div class="grid grid-cols-2 gap-4">
                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Carrier / TPA Name</label>
                        <input type="text" required placeholder="National Insurance Co." class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-600 focus:outline-none text-slate-900 text-sm">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Monthly Call Volume</label>
                        <select class="w-full px-4 py-3 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-600 focus:outline-none text-slate-900 text-sm">
                            <option>1,000 – 10,000 calls</option>
                            <option>10,000 – 50,000 calls</option>
                            <option>50,000+ calls (Enterprise)</option>
                        </select>
                    </div>
                </div>

                <button type="submit" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 px-6 rounded-xl transition shadow-lg text-sm mt-2">
                    Submit Beta Reservation Request
                </button>
            </form>
        </div>

        <!-- Teaser Architecture Grid -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
            <div class="glass-panel p-6">
                <div class="text-blue-600 text-2xl font-bold mb-2">⚡</div>
                <h4 class="font-display font-bold text-lg text-slate-900 mb-1">100% CTI Telephony Audit</h4>
                <p class="text-slate-500 text-xs leading-relaxed">Dual-channel SIP audio stream ingestion directly from Genesys, Avaya, and Cisco with zero call degradation.</p>
            </div>

            <div class="glass-panel p-6">
                <div class="text-blue-600 text-2xl font-bold mb-2">📋</div>
                <h4 class="font-display font-bold text-lg text-slate-900 mb-1">41-Rule AxiRate™ Scoring</h4>
                <p class="text-slate-500 text-xs leading-relaxed">Automated compliance verification against state DOI rules, recorded statement science, and subrogation triggers.</p>
            </div>

            <div class="glass-panel p-6">
                <div class="text-blue-600 text-2xl font-bold mb-2">🔒</div>
                <h4 class="font-display font-bold text-lg text-slate-900 mb-1">Zero-Egress Private VPC</h4>
                <p class="text-slate-500 text-xs leading-relaxed">Carrier-hosted offline LLM option ensures 100% PII privacy compliance and zero public cloud data leakage.</p>
            </div>
        </div>
    </main>

    <!-- Footer -->
    <footer class="border-t border-slate-300 py-8 px-6 text-center text-slate-500 text-xs">
        <p>© 2026 Dub Hujar Ventures LLC dba AgentAngel.io™ · All Rights Reserved</p>
    </footer>

</body>
</html>`;

fs.writeFileSync(path.join(dir, 'index.html'), comingSoonHtml, 'utf8');
fs.writeFileSync(path.join(dir, 'claims_auditor_landing.html'), comingSoonHtml, 'utf8');

console.log('Successfully locked index.html and claims_auditor_landing.html to COMING SOON state.');
