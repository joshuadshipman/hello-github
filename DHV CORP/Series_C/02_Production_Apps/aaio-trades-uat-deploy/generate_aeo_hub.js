const fs = require('fs');
const path = require('path');

const PRIMARY_FLEET_WEB_DATA_PATH = path.join(__dirname, '..', 'specs', 'FLEET_WEB_DATA.json');
const LOCAL_FLEET_WEB_DATA_PATH = path.join(__dirname, 'FLEET_WEB_DATA.json');
const FLEET_WEB_DATA_PATH = fs.existsSync(PRIMARY_FLEET_WEB_DATA_PATH)
    ? PRIMARY_FLEET_WEB_DATA_PATH
    : LOCAL_FLEET_WEB_DATA_PATH;
const LOGS_DIR = path.join(__dirname, '..', 'Logs');
const OUTPUT_FILE = path.join(__dirname, 'aeo_authority_hub.html');

// Emoji & metadata matching index.html
const META_REGISTRY = {
    legal_pi: { emoji: "⚖️", link: "legal_pi.html" },
    legal_crim: { emoji: "🛡️", link: "legal_crim.html" },
    legal_family: { emoji: "🤝", link: "legal_family.html" },
    plumbing: { emoji: "🪠", link: "plumbing.html" },
    hvac: { emoji: "❄️", link: "hvac.html" },
    roofing: { emoji: "🏠", link: "roofing.html" },
    electrician: { emoji: "⚡", link: "electrician.html" },
    towing: { emoji: "🚗", link: "towing.html" },
    painting: { emoji: "🎨", link: "painting.html" },
    gym_fitness: { emoji: "💪", link: "gym_fitness.html" },
    dentistry: { emoji: "🦷", link: "dentistry.html" },
    medical_clinic: { emoji: "🏥", link: "medical_clinic.html" },
    veterinary: { emoji: "🐶", link: "veterinary.html" },
    medspa: { emoji: "✨", link: "medspa.html" },
    accountant: { emoji: "📊", link: "accountant.html" },
    mental_health: { emoji: "🧠", link: "mental_health.html" },
    locksmith: { emoji: "🔑", link: "locksmith.html" },
    pest_control: { emoji: "🐜", link: "pest_control.html" },
    landscaping: { emoji: "🌱", link: "landscaping.html" },
    auto_body: { emoji: "🛠️", link: "auto_body.html" },
    auto_repair: { emoji: "🔧", link: "auto_repair.html" },
    appliance_repair: { emoji: "🔌", link: "appliance_repair.html" },
    pool_service: { emoji: "🏊", link: "pool_service.html" },
    solar: { emoji: "☀️", link: "solar.html" },
    general_reception: { emoji: "📞", link: "general_reception.html" },
    cleaning: { emoji: "🧹", link: "cleaning.html" }
};

// Pass 3 hardening: FLEET_WEB_DATA.json is a cross-service handoff -- it is
// produced by an upstream pipeline stage and this compiler is just a reader.
// A mid-write, truncated, or shape-corrupted payload must fail with a clear
// seam-violation diagnostic instead of an uncaught exception, so the parse
// and the shape check are split out and guarded independently.
function loadFleetData(specPath) {
    if (typeof specPath !== 'string' || !specPath.trim()) {
        return { ok: false, reason: 'missing', data: null };
    }
    if (!fs.existsSync(specPath)) {
        return { ok: false, reason: 'missing', data: null };
    }
    let raw;
    try {
        raw = fs.readFileSync(specPath, 'utf8');
    } catch (e) {
        return { ok: false, reason: 'unreadable', data: null };
    }
    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (e) {
        return { ok: false, reason: 'invalid_json', data: null };
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return { ok: false, reason: 'invalid_shape', data: null };
    }
    return { ok: true, reason: 'ok', data: parsed };
}

// Pass 4 hardening: upstream vertical fields may originate from live Mirofish
// multi-turn call journeys (interrupted speech, mid-sentence digit corrections,
// EN/ES code-switching, noisy roadside audio, SMB price objections). That raw
// caller/buyer text can arrive non-string, oversized, or carrying markup, so it
// must be coerced/truncated/stripped before it is ever embedded in the hub HTML.
function sanitizeField(value, fallback, maxLen) {
    const limit = (typeof maxLen === 'number' && Number.isFinite(maxLen) && maxLen > 0)
        ? Math.floor(maxLen)
        : 400;
    if (typeof value !== 'string') {
        return fallback;
    }
    // eslint-disable-next-line no-control-regex
    const cleaned = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
    if (!cleaned) {
        return fallback;
    }
    return cleaned.length > limit ? cleaned.slice(0, limit) + '…' : cleaned;
}

// Pass 2 hardening: `key` originates from FLEET_WEB_DATA.json, an upstream
// spec file shared across the voice/webchat intake pipeline. It is used to
// build filesystem paths below (jsonPath) and must be restricted to a safe
// identifier shape before touching the filesystem, otherwise a corrupted or
// malicious upstream key (e.g. "../../secrets") could escape LOGS_DIR.
function isSafeVerticalKey(key) {
    return typeof key === 'string' && /^[a-z0-9_]+$/i.test(key);
}

// Pass 2 hardening: the specialist link is the hub's "first touch" handoff
// into the per-vertical voice/webchat intake journey. If the linked page is
// missing on disk, the journey breaks silently (dead link) before intake can
// even begin, so we verify the target file exists and fall back to the
// portal home rather than publish a broken journey entry point.
//
// Pass 5 hardening: the hub's two-click CTA conversion path (hub -> specialist
// landing page -> intake) must stay inside the AgentAngel.io domain. A
// corrupted or absolute/protocol-relative META_REGISTRY link would silently
// route the CRO funnel off the two-domain split (AIAgentAngel.com vs
// AgentAngel.io) before conversion, so off-domain targets are rejected the
// same way a missing file is.
function isOffDomainLink(link) {
    if (typeof link !== 'string') return false;
    const trimmed = link.trim();
    if (!trimmed) return false;
    return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//') || trimmed.startsWith('\\\\');
}

function resolveSpecialistLink(meta, baseDir) {
    const fallbackEmoji = (meta && typeof meta === 'object' && typeof meta.emoji === 'string')
        ? meta.emoji
        : "💼";
    const fallback = { emoji: fallbackEmoji, link: "index.html" };
    if (!meta || typeof meta !== 'object' || typeof meta.link !== 'string') return fallback;
    const trimmedLink = meta.link.trim();
    if (!trimmedLink) return fallback;
    if (isOffDomainLink(trimmedLink)) {
        console.warn(`⚠️ Warning: specialist link is off-domain, falling back to index.html: ${meta.link}`);
        return fallback;
    }
    if (path.isAbsolute(trimmedLink) || typeof baseDir !== 'string' || !baseDir.trim()) {
        return fallback;
    }
    const resolvedBase = path.resolve(baseDir);
    const resolved = path.resolve(resolvedBase, trimmedLink);
    const rel = path.relative(resolvedBase, resolved);
    if (!rel || rel === '.' || rel.startsWith('..') || path.isAbsolute(rel)) {
        return fallback;
    }
    let stat;
    try {
        stat = fs.statSync(resolved);
    } catch (e) {
        console.warn(`⚠️ Warning: specialist link target missing, falling back to index.html: ${meta.link}`);
        return fallback;
    }
    if (!stat.isFile()) {
        console.warn(`⚠️ Warning: specialist link target is not a file, falling back to index.html: ${meta.link}`);
        return fallback;
    }
    return meta;
}

function buildAeoHub() {
    console.log("[FACTORY] Initializing AEO Authority Hub compiler...");
    const fleetLoad = loadFleetData(FLEET_WEB_DATA_PATH);
    if (!fleetLoad.ok) {
        console.error(`❌ Cross-system handoff seam broken reading FLEET_WEB_DATA.json (${fleetLoad.reason}): ${FLEET_WEB_DATA_PATH}`);
        process.exit(1);
    }
    const fleetData = fleetLoad.data;

    let totalQuestions = 0;
    const compiledCards = [];

    Object.keys(fleetData).forEach(key => {
    if (!isSafeVerticalKey(key)) {
        console.warn(`⚠️ Warning: Skipping unsafe vertical key from FLEET_WEB_DATA.json: ${JSON.stringify(key)}`);
        return;
    }

    const vertical = fleetData[key] || {};
    const jsonFilename = `TOPICAL_AUTHORITY_${key.toUpperCase()}.json`;
    const jsonPath = path.join(LOGS_DIR, jsonFilename);

    let qCount = 0;
    if (fs.existsSync(jsonPath)) {
        try {
            const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
            qCount = Array.isArray(data) ? data.length : 0;
        } catch (e) {
            console.warn(`⚠️ Warning: Failed to parse ${jsonFilename}`);
        }
    }

    totalQuestions += qCount;
    const rawMeta = META_REGISTRY[key] || { emoji: "💼", link: "index.html" };
    const meta = resolveSpecialistLink(rawMeta, __dirname);

    compiledCards.push({
        id: key,
        name: sanitizeField(vertical.formattedName, key, 120),
        emoji: meta.emoji,
        heuristic: sanitizeField(vertical.heuristic, 'N/A'),
        roi: sanitizeField(vertical.roi, 'N/A', 120),
        emergencyProblem: sanitizeField(vertical.emergencyProblem, 'N/A'),
        questionCount: qCount,
        matrixLink: `KNOWLEDGE_MATRIX_${key.toUpperCase()}.html`,
        specialistLink: meta.link
    });
});

console.log(`[FACTORY] Compiled ${compiledCards.length} verticals with ${totalQuestions} total Q&A points.`);

const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="AgentAngel.io AI Recommendation & Search Visibility Hub. Programmatic overview of 26 specialist voice AI search indices.">
    <title>AI Search Visibility Hub | AgentAngel.io</title>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;700;900&family=Inter:wght@300;400;600;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --color-obsidian: #020806;
            --color-sapphire: #0020C2;
            --color-sapphire-light: #2563eb;
            --color-chrome: #E2E8F0;
            --color-dark-glass: rgba(255, 255, 255, 0.03);
            --color-border-glass: rgba(255, 255, 255, 0.08);
            --font-display: 'Outfit', sans-serif;
            --font-body: 'Inter', sans-serif;
            --glass-blur: blur(30px);
            --azure-glow: rgba(59, 130, 246, 0.2);
        }

        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            background-color: var(--color-obsidian);
            background-image:
                radial-gradient(circle at 10% 20%, rgba(0, 32, 194, 0.15) 0%, transparent 40%),
                radial-gradient(circle at 90% 80%, rgba(37, 99, 235, 0.1) 0%, transparent 40%);
            color: var(--color-chrome);
            font-family: var(--font-body);
            line-height: 1.6;
            overflow-x: hidden;
            padding-bottom: 80px;
        }

        /* Header Navigation */
        header {
            width: 100%;
            padding: 1.5rem 3rem;
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: rgba(2, 8, 6, 0.85);
            backdrop-filter: var(--glass-blur);
            border-bottom: 1px solid var(--color-border-glass);
            position: sticky;
            top: 0;
            z-index: 100;
        }

        @media (max-width: 768px) {
            header {
                padding: 1rem 1.5rem;
                flex-direction: column;
                gap: 1rem;
            }
        }

        .logo-wordmark {
            font-family: var(--font-display);
            font-weight: 900;
            font-size: 1.6rem;
            color: var(--color-chrome);
            text-decoration: none;
            letter-spacing: 1px;
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .logo-wordmark span {
            color: #60a5fa;
            text-shadow: 0 0 15px rgba(59, 130, 246, 0.5);
        }

        .nav-links {
            display: flex;
            gap: 2rem;
            align-items: center;
        }

        .nav-link {
            color: #94A3B8;
            text-decoration: none;
            font-weight: 600;
            font-size: 0.9rem;
            transition: color 0.3s;
        }

        .nav-link:hover {
            color: white;
        }

        /* Title Area */
        .hub-intro {
            text-align: center;
            padding: 60px 20px 40px;
            max-width: 900px;
            margin: 0 auto;
        }

        .eyebrow {
            display: inline-block;
            font-family: var(--font-display);
            font-size: 0.8rem;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: 2px;
            color: #60a5fa;
            background: rgba(59, 130, 246, 0.1);
            padding: 8px 20px;
            border-radius: 20px;
            margin-bottom: 20px;
            border: 1px solid rgba(59, 130, 246, 0.25);
        }

        .hub-intro h1 {
            font-family: var(--font-display);
            font-size: clamp(2.2rem, 5vw, 3.5rem);
            font-weight: 900;
            line-height: 1.1;
            margin-bottom: 16px;
            color: white;
        }

        .hub-intro p {
            color: #94A3B8;
            font-size: 1.1rem;
            margin-bottom: 30px;
        }

        /* Stats Cards */
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
            gap: 20px;
            max-width: 1200px;
            margin: 0 auto 50px;
            padding: 0 20px;
        }

        .stat-card {
            background: var(--color-dark-glass);
            border: 1px solid var(--color-border-glass);
            border-radius: 16px;
            padding: 20px;
            text-align: center;
            backdrop-filter: var(--glass-blur);
        }

        .stat-value {
            font-family: var(--font-display);
            font-size: 2.2rem;
            font-weight: 900;
            color: #60a5fa;
            text-shadow: 0 0 10px rgba(96, 165, 250, 0.3);
            margin-bottom: 5px;
        }

        .stat-label {
            font-size: 0.85rem;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: #94A3B8;
            font-weight: 700;
        }

        /* Controls Block */
        .controls-wrapper {
            max-width: 1200px;
            margin: 0 auto 30px;
            padding: 0 20px;
            display: flex;
            flex-direction: column;
            gap: 1.5rem;
            align-items: center;
        }

        .search-box {
            position: relative;
            width: 100%;
            max-width: 600px;
        }

        .search-input {
            width: 100%;
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid var(--color-border-glass);
            border-radius: 12px;
            padding: 14px 20px;
            color: white;
            font-size: 1rem;
            transition: all 0.3s;
        }

        .search-input:focus {
            outline: none;
            border-color: #3b82f6;
            box-shadow: 0 0 15px rgba(59, 130, 246, 0.2);
            background: rgba(255,255,255,0.04);
        }

        /* Vertical Grid */
        /* Pass 5: a bare minmax(360px, 1fr) overflows horizontally on the
           390px mobile viewport (350px content width after padding is below
           the 360px track floor), forcing a sideways scroll before any CTA
           is visible. min(360px, 100%) lets the single-column track shrink
           to fit instead of overflowing, matching the 50ms visual-trust /
           mobile-UX pass at the 390x844 breakpoint. */
        .hub-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr));
            gap: 25px;
            max-width: 1200px;
            margin: 0 auto;
            padding: 0 20px;
        }

        .vertical-card {
            background: var(--color-dark-glass);
            border: 1px solid var(--color-border-glass);
            border-radius: 20px;
            padding: 24px;
            backdrop-filter: var(--glass-blur);
            transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            position: relative;
            overflow: hidden;
        }

        .vertical-card::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: linear-gradient(135deg, rgba(59, 130, 246, 0.03) 0%, transparent 50%);
            pointer-events: none;
        }

        .vertical-card:hover {
            transform: translateY(-5px);
            border-color: rgba(59, 130, 246, 0.4);
            box-shadow: 0 10px 30px rgba(0, 32, 194, 0.2);
            background: rgba(255, 255, 255, 0.05);
        }

        .card-header {
            display: flex;
            align-items: center;
            gap: 14px;
            margin-bottom: 16px;
        }

        .card-icon {
            width: 48px;
            height: 48px;
            border-radius: 12px;
            background: rgba(59, 130, 246, 0.08);
            border: 1px solid rgba(59, 130, 246, 0.25);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 22px;
        }

        .card-title-group h3 {
            font-family: var(--font-display);
            font-weight: 700;
            font-size: 1.25rem;
            color: white;
        }

        .card-details {
            font-size: 0.9rem;
            color: #94a3b8;
            margin-bottom: 20px;
            flex-grow: 1;
        }

        .detail-item {
            margin-bottom: 12px;
        }

        .detail-label {
            font-size: 0.75rem;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            font-weight: 700;
            color: #cbd5e1;
            margin-bottom: 2px;
        }

        .detail-val {
            line-height: 1.4;
        }

        .card-meta-line {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-top: 1px solid rgba(255, 255, 255, 0.06);
            padding-top: 14px;
            margin-bottom: 16px;
        }

        .count-badge {
            font-size: 0.8rem;
            font-weight: 700;
            color: white;
            background: rgba(255, 255, 255, 0.08);
            padding: 4px 10px;
            border-radius: 8px;
            border: 1px solid var(--color-border-glass);
        }

        .action-buttons {
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .action-btn {
            width: 100%;
            padding: 10px;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.2s;
            text-align: center;
            text-decoration: none;
            display: inline-block;
        }

        .btn-primary {
            background: linear-gradient(135deg, var(--color-sapphire), var(--color-sapphire-light));
            color: white;
            border: 1px solid rgba(255, 255, 255, 0.1);
            box-shadow: 0 4px 15px rgba(0, 32, 194, 0.2);
        }

        .btn-primary:hover {
            transform: translateY(-1px);
            box-shadow: 0 6px 20px rgba(0, 32, 194, 0.4);
        }

        .btn-secondary {
            background: rgba(255, 255, 255, 0.03);
            color: #cbd5e1;
            border: 1px solid rgba(255, 255, 255, 0.08);
        }

        .btn-secondary:hover {
            background: rgba(255, 255, 255, 0.08);
            color: white;
            border-color: rgba(255, 255, 255, 0.15);
        }

        footer {
            text-align: center;
            padding: 40px 20px;
            border-top: 1px solid var(--color-border-glass);
            font-size: 0.85rem;
            color: #64748b;
            margin-top: 60px;
        }
    </style>
</head>
<body>

    <!-- Header -->
    <header>
        <a href="index.html" class="logo-wordmark">
            Agent<span>Angel.io</span>
        </a>
        <div class="nav-links">
            <a href="index.html" class="nav-link">Main Portal</a>
            <a href="#dashboard" class="nav-link">AI Visibility Dashboard</a>
        </div>
    </header>

    <!-- Title / Intro -->
    <section class="hub-intro" id="dashboard">
        <div class="eyebrow">Enterprise Telephony Intelligence</div>
        <h1>AI Search Visibility & Recommendation Hub</h1>
        <p>Real-time audit of AgentAngel.io's 26 specialist knowledge matrices. Shows how your business gets recommended on AI search engines (ChatGPT, Gemini) and local voice assistants (Siri, Alexa).</p>
    </section>

    <!-- Stats summary -->
    <section class="stats-grid">
        <div class="stat-card">
            <div class="stat-value" id="total-verticals-display">26</div>
            <div class="stat-label">AI Verticals Mapped</div>
        </div>
        <div class="stat-card">
            <div class="stat-value" id="total-questions-display">${totalQuestions}</div>
            <div class="stat-label">Total Authority Cards</div>
        </div>
        <div class="stat-card">
            <div class="stat-value">100%</div>
            <div class="stat-label">Mirofish Gated</div>
        </div>
        <div class="stat-card">
            <div class="stat-value">Active</div>
            <div class="stat-label">System Status</div>
        </div>
    </section>

    <!-- Controls -->
    <section class="controls-wrapper">
        <div class="search-box">
            <input type="text" id="searchInput" class="search-input" placeholder="Search verticals or heuristics..." onkeyup="filterHub()">
        </div>
    </section>

    <!-- Grid -->
    <section class="hub-grid" id="hubGrid">
        <!-- Rendered dynamically -->
    </section>

    <!-- Footer -->
    <footer>
        <p>&copy; 2026 AgentAngel.io. All rights reserved. Zero-Slop Telephony Systems.</p>
    </footer>

    <!-- CARDS REGISTRY & LOGIC -->
    <script>
        (function() {
            function escapeHtml(str) {
                return String(str)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;')
                    .replace(/'/g, '&#39;');
            }

            const VERTICALS = ${JSON.stringify(compiledCards, null, 12).replace(/<\/script/gi, '<\\/script')};

            // Dynamically calculate and display stats to guarantee data integrity
            const totalQuestionsCalculated = VERTICALS.reduce((sum, v) => sum + v.questionCount, 0);
            const verticalsDisplay = document.getElementById('total-verticals-display');
            const questionsDisplay = document.getElementById('total-questions-display');
            if (verticalsDisplay) verticalsDisplay.textContent = VERTICALS.length;
            if (questionsDisplay) questionsDisplay.textContent = totalQuestionsCalculated;

            function renderHub() {
                const grid = document.getElementById('hubGrid');
                const search = document.getElementById('searchInput').value.toLowerCase();
                grid.innerHTML = '';

                const filtered = VERTICALS.filter(v => {
                    return v.name.toLowerCase().includes(search) ||
                           v.heuristic.toLowerCase().includes(search) ||
                           v.emergencyProblem.toLowerCase().includes(search);
                });

                filtered.forEach(v => {
                    const card = document.createElement('div');
                    card.className = 'vertical-card';
                    card.id = 'hub-card-' + v.id;

                    card.innerHTML = \`
                        <div>
                            <div class="card-header">
                                <div class="card-icon">\${escapeHtml(v.emoji)}</div>
                                <div class="card-title-group">
                                    <h3>\${escapeHtml(v.name)}</h3>
                                </div>
                            </div>
                            <div class="card-details">
                                <div class="detail-item">
                                    <div class="detail-label">AI Specialist Heuristic</div>
                                    <div class="detail-val">\${escapeHtml(v.heuristic)}</div>
                                </div>
                                <div class="detail-item">
                                    <div class="detail-label">Lead Miss Emergency Scenario</div>
                                    <div class="detail-val">"\${escapeHtml(v.emergencyProblem)}"</div>
                                </div>
                            </div>
                        </div>
                        <div>
                            <div class="card-meta-line">
                                <div style="font-size:0.75rem;color:#cbd5e1;font-weight:700;">AI RECOMMENDATION INDEX</div>
                                <div class="count-badge">\${escapeHtml(v.questionCount)} Search Heuristics</div>
                            </div>
                            <div class="action-buttons">
                                <a href="\${escapeHtml(v.matrixLink)}" class="action-btn btn-primary">Open Knowledge Matrix →</a>
                                <a href="\${escapeHtml(v.specialistLink)}" class="action-btn btn-secondary">Specialist Landing Page</a>
                            </div>
                        </div>
                    \`;
                    grid.appendChild(card);
                });
            }

            window.filterHub = function() {
                renderHub();
            };

            // Initial run
            renderHub();
        })();
    </script>
</body>
</html>
`;

    fs.writeFileSync(OUTPUT_FILE, htmlContent);
    console.log(`[FACTORY] ✅ Success: AEO Authority Hub dashboard saved to: ${OUTPUT_FILE}`);
}

if (require.main === module) {
    buildAeoHub();
}

// Pass 5: export the pure seam/guard functions so the deterministic test
// suite can exercise edge cases (off-domain links, unsafe keys, corrupted
// fleet data) directly instead of only black-box asserting on the compiled
// HTML output.
module.exports = {
    loadFleetData,
    sanitizeField,
    isSafeVerticalKey,
    isOffDomainLink,
    resolveSpecialistLink
};
