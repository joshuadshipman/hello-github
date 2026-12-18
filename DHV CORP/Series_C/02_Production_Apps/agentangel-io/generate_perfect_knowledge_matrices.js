const fs = require('fs');
const path = require('path');

// COS-FILE-AUDIT-SERIES-C-GENERATE-PERFECT-KNOWLEDGE-MATRICE-03 (Pass 3: cross-system
// handoff seams). Paths are overridable via env vars so this consumer script can be
// pointed at upstream producers (content pipeline, fleet data sync) that live in a
// different location per environment, and so the seam guards below are testable
// without touching production fixtures.
const CONTENT_DIR = process.env.GPKM_CONTENT_DIR || 'C:/Users/17549/antigravity/DHV CORP/Series_C/specs/content'; // [Compliance Anchor]
const TEMPLATE_FILE = process.env.GPKM_TEMPLATE_FILE || 'C:/Users/17549/antigravity/DHV CORP/Series_C/AgentAngel_Web/KNOWLEDGE_MATRIX_PLUMBING.html'; // [Compliance Anchor]
const WEB_DATA_FILE = process.env.GPKM_WEB_DATA_FILE || 'C:/Users/17549/antigravity/DHV CORP/Series_C/specs/FLEET_WEB_DATA.json'; // [Compliance Anchor]
const OUTPUT_DIR = process.env.GPKM_OUTPUT_DIR || 'C:/Users/17549/antigravity/DHV CORP/Series_C/AgentAngel_Web'; // [Compliance Anchor]

function fail(msg) {
    console.error(`[FACTORY] ❌ ${msg}`);
    process.exit(1);
}

function loadTemplate() {
    if (!fs.existsSync(TEMPLATE_FILE)) {
        fail(`Handoff seam broken: template file not found at ${TEMPLATE_FILE}. The upstream page-template producer must land this file before the matrix build can run.`);
    }
    return fs.readFileSync(TEMPLATE_FILE, 'utf8');
}

function loadFleetData() {
    if (!fs.existsSync(WEB_DATA_FILE)) {
        fail(`Handoff seam broken: fleet web data not found at ${WEB_DATA_FILE}. The upstream fleet-data sync must publish this file before the matrix build can run.`);
    }
    let parsed;
    try {
        parsed = JSON.parse(fs.readFileSync(WEB_DATA_FILE, 'utf8'));
    } catch (e) {
        fail(`Handoff seam broken: ${WEB_DATA_FILE} is not valid JSON (${e.message}).`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        fail(`Handoff seam broken: ${WEB_DATA_FILE} must contain a JSON object keyed by vertical, got ${Array.isArray(parsed) ? 'array' : typeof parsed}.`);
    }
    return parsed;
}

function loadContent(key) {
    const contentFilename = key === 'legal_pi' ? 'legal__pi__content.json' : `${key}_content.json`;
    const contentPath = path.join(CONTENT_DIR, contentFilename);

    if (!fs.existsSync(contentPath)) {
        console.warn(`⚠️ Warning: Content file for ${key} does not exist yet at ${contentPath}`);
        return null;
    }

    let data;
    try {
        data = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
    } catch (e) {
        console.warn(`⚠️ Warning: Content file for ${key} at ${contentPath} is not valid JSON (${e.message}). Skipping.`);
        return null;
    }

    if (!data || typeof data.formattedName !== 'string' || !data.formattedName.trim()) {
        console.warn(`⚠️ Warning: Content file for ${key} is missing a non-empty "formattedName". Skipping to avoid publishing a broken page title/H1.`);
        return null;
    }

    return data;
}

function buildPage(template, data, key) {
    let html = template;

    // 1. Title tag replacement
    html = html.replace(/<title>Plumbing Knowledge Matrix \| AgentAngel\.io Authority Hub<\/title>/,
        `<title>${data.formattedName} Knowledge Matrix | AgentAngel.io Authority Hub</title>`);

    // 2. Header H1
    html = html.replace(/<h1>Plumbing Knowledge Matrix<\/h1>/, `<h1>${data.formattedName} Knowledge Matrix</h1>`);

    // 3. Subtitle description
    html = html.replace(/180\+ Technical responses mapped to the AgentAngel\.io specialist brain\. Dominating the future of voice and AI search\./,
        `Technical responses mapped to the AgentAngel.io specialist brain. Dominating the future of voice and AI search.`);

    // 4. Search placeholder
    html = html.replace(/Search 180\+ technical plumbing queries \(e\.g\. 'sump pump', 'PEX', 'tankless'\)\.\.\./,
        `Search technical ${data.formattedName} queries...`);

    // 5. Fetch URL JSON
    html = html.replace(/TOPICAL_AUTHORITY_PLUMBING\.json/, `TOPICAL_AUTHORITY_${key.toUpperCase()}.json`);

    // 6. Try "sump pump" or "PEX" fallback
    html = html.replace(/Try "sump pump" or "PEX"\./, ``);

    return html;
}

function main() {
    console.log("[FACTORY] Starting Perfect Knowledge Matrix Page Builder...");

    const template = loadTemplate();
    const fleetData = loadFleetData();

    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    let built = 0;
    let skipped = 0;

    Object.keys(fleetData).forEach(key => {
        if (key === 'plumbing') {
            console.log(`Skipping rebuild of template source page for key: ${key}`);
            return;
        }

        const data = loadContent(key);
        if (!data) { skipped++; return; }

        console.log(`🚀 Building Knowledge Matrix for: ${data.formattedName}...`);
        const html = buildPage(template, data, key);

        const outputFilename = `KNOWLEDGE_MATRIX_${key.toUpperCase()}.html`;
        const outputPath = path.join(OUTPUT_DIR, outputFilename);
        fs.writeFileSync(outputPath, html);
        console.log(`✅ Saved knowledge matrix page to ${outputPath}`);
        built++;
    });

    console.log(`[FACTORY] Done. Built ${built}, skipped ${skipped} with zero slop.`);
}

if (require.main === module) {
    main();
}

module.exports = { loadTemplate, loadFleetData, loadContent, buildPage, main };
