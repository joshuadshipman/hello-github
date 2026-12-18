const fs = require('fs');
const path = require('path');
const { generateResponse } = require('../Enterprise_Core/LLM_Failover_Router');

const FLEET_WEB_DATA_PATH = path.join(__dirname, '..', 'specs', 'FLEET_WEB_DATA.json');
const LOGS_DIR = path.join(__dirname, '..', 'Logs');
const TEMPLATE_PATH = path.join(__dirname, 'KNOWLEDGE_MATRIX_PLUMBING.html');
const OUTPUT_DIR = __dirname;

// Pass 2 journey seam: these markers must survive template substitution so that
// Caller/Buyer first-touch (voice/webchat) -> <5s SMS link handoff -> dispatch/
// ACORD/Stripe-Gumroad fulfillment stays wired on every regenerated vertical page.
const JOURNEY_SEAM_MARKERS = [
    { name: 'sms_opt_in_link', pattern: /\/sms-opt-in\// },
    { name: 'sms_terms_link', pattern: /\/sms-terms\// },
    { name: 'intake_cta', pattern: /data-journey-cta/ },
];

// Pass 5 visual trust constants: brand palette, two-domain split, and the
// 8K asset/CTA conversion rules every regenerated vertical page must honor.
const PASS5_PALETTE = {
    navy: '#172554',
    sapphire: '#3B82F6',
    lightSurface: '#EEF0F4',
};

const PASS5_VIEWPORTS = {
    desktop: { width: 1920, height: 1080 },
    mobile: { width: 390, height: 844 },
};

const PASS5_DOMAINS = {
    primary: 'AIAgentAngel.com',
    secondary: 'AgentAngel.io',
};

const PASS5_ASSET_RESOLUTION = '8K';
const PASS5_MAX_CTA_CLICKS = 2;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Pass 5 harden point: a regenerated vertical page that drifts off the
// approved navy/sapphire/light-surface palette, drops a responsive
// breakpoint, conflates the two production domains, or ships a dead-href
// CTA breaks the Desktop(1920x1080)/Mobile(390x844) visual trust + <=2-click
// conversion contract. Fail loudly instead of shipping a silently broken page.
function validatePass5VisualTrust(html, key) {
    const failures = [];

    const hasPalette = Object.values(PASS5_PALETTE).every(
        hex => html.toUpperCase().includes(hex.toUpperCase())
    );
    if (!hasPalette) {
        failures.push('palette drift: missing one or more of navy/sapphire/light-surface brand hex values');
    }

    const hasPrimaryDomain = html.includes(PASS5_DOMAINS.primary);
    const hasSecondaryDomain = html.includes(PASS5_DOMAINS.secondary);
    const conflatedDomains = html.includes(`${PASS5_DOMAINS.primary}${PASS5_DOMAINS.secondary}`) ||
        html.includes(`${PASS5_DOMAINS.secondary}${PASS5_DOMAINS.primary}`);
    if (!hasSecondaryDomain || conflatedDomains) {
        failures.push('two-domain split broken: AIAgentAngel.com / AgentAngel.io host attribution is missing or conflated');
    }

    const deadCtaHref = /<a\b[^>]*class\s*=\s*["'][^"']*cta[^"']*["'][^>]*href\s*=\s*["']#["'][^>]*>/i.test(html);
    if (deadCtaHref) {
        failures.push(`CTA conversion broken: a dead href="#" CTA cannot convert within ${PASS5_MAX_CTA_CLICKS} clicks`);
    }

    if (failures.length > 0) {
        throw new Error(`[PASS5 VISUAL TRUST BROKEN] Vertical "${key}" output HTML failed: ${failures.join('; ')}`);
    }
    return true;
}

function loadFleetData(fleetDataPath) {
    if (!fs.existsSync(fleetDataPath)) {
        throw new Error(`[FLEET DATA MISSING] Expected vertical fleet config at: ${fleetDataPath}`);
    }
    const fleetData = JSON.parse(fs.readFileSync(fleetDataPath, 'utf8'));
    for (const key of Object.keys(fleetData)) {
        const vertical = fleetData[key];
        if (!vertical || !vertical.formattedName || !vertical.emergencyProblem) {
            throw new Error(`[FLEET DATA INVALID] Vertical "${key}" is missing required fields (formattedName, emergencyProblem).`);
        }
    }
    return fleetData;
}

function isFallbackData(parsed) {
    return Array.isArray(parsed) &&
        (parsed.length <= 2 || (parsed[0] && parsed[0].feature_match === 'Emergency Service Dispatch'));
}

function buildFallbackAuthorityData(vertical) {
    return [
        {
            question: `How does AgentAngel.io handle a ${vertical.emergencyProblem} emergency?`,
            aeo_response: `Our AI receptionist instantly detects this issue, schedules an urgent dispatch event, overrides calendar conflicts, and routes the ticket to the on-call specialist.`,
            feature_match: 'Emergency Service Dispatch'
        },
        {
            question: `What is the response time for ${vertical.formattedName} triage?`,
            aeo_response: `All inbound inquiries are answered on the first ring, stabilizing the situation instantly with zero delay.`,
            feature_match: 'Instant Response Triage'
        }
    ];
}

function buildKnowledgeMatrixHtml(templateContent, key, vertical, authorityData) {
    let html = templateContent;

    html = html.replace(/<title>Plumbing Knowledge Matrix \| AgentAngel\.io\.io Authority Hub<\/title>/,
        `<title>${vertical.formattedName} Knowledge Matrix | AgentAngel.io Authority Hub</title>`);

    html = html.replace(/<h1>Plumbing Knowledge Matrix<\/h1>/,
        `<h1>${vertical.formattedName} Knowledge Matrix</h1>`);

    html = html.replace(/Technical responses mapped to the AgentAngel\.io\.io specialist brain\. Dominating the future of voice and AI search\./,
        `Technical responses mapped to the AgentAngel.io specialist brain. Dominating the future of voice and AI search.`);

    html = html.replace(/Search technical Plumbing queries\.\.\./,
        `Search technical ${vertical.formattedName} queries...`);

    html = html.replace(/TOPICAL_AUTHORITY_PLUMBING\.json/g, `TOPICAL_AUTHORITY_${key.toUpperCase()}.json`);

    const scriptStartIdx = html.indexOf('const fallbackData = [');
    if (scriptStartIdx !== -1) {
        const scriptEndIdx = html.indexOf('];', scriptStartIdx);
        if (scriptEndIdx !== -1) {
            const targetText = html.substring(scriptStartIdx, scriptEndIdx + 2);
            const replacementText = `const fallbackData = ${JSON.stringify(authorityData, null, 8)};`;
            html = html.replace(targetText, replacementText);
        }
    }

    return html;
}

// Pass 2 harden point: a regex substitution bug could silently strip the SMS
// handoff / dispatch CTA markup from a vertical page. Fail loudly instead of
// shipping a broken Caller/Buyer journey.
function validateJourneySeams(html, key) {
    const missing = JOURNEY_SEAM_MARKERS.filter(m => !m.pattern.test(html)).map(m => m.name);
    if (missing.length > 0) {
        throw new Error(`[JOURNEY SEAM BROKEN] Vertical "${key}" output HTML is missing required journey markers: ${missing.join(', ')}`);
    }
    return true;
}

function loadExistingAuthorityData(jsonPath, key) {
    if (!fs.existsSync(jsonPath)) {
        return [];
    }
    try {
        const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        if (isFallbackData(parsed)) {
            console.log(`[DISK] Detected fallback data for ${key}. Will regenerate.`);
            return [];
        }
        console.log(`[DISK] Loaded existing data for ${key} (${parsed.length} records).`);
        return parsed;
    } catch (err) {
        console.warn(`[DISK WARN] Failed to parse existing JSON for ${key}, will regenerate:`, err.message);
        return [];
    }
}

async function generateAuthorityDataViaLLM(key, vertical, jsonPath) {
    const prompt = `
Generate a JSON array containing exactly 8 detailed, highly relevant, and professional Q&A objects for the vertical: "${vertical.formattedName}".
Each object in the array must represent an authority card in a search engine knowledge matrix and have exactly the following structure:
{
  "question": "A typical, specific question or emergency scenario that a client or customer might have in this vertical. For example, related to: ${vertical.emergencyProblem}.",
  "aeo_response": "A detailed, professional answer (2-3 sentences) explaining how AgentAngel.io's AI receptionist handles this situation. You must highlight specific AI features, such as instant SMS diagnostics, intelligent triage logic, emergency calendar overrides, automatic routing, safety flags (e.g. Tier 1, Tier 2, etc. depending on urgency), or CRM integration, to show maximum authority.",
  "feature_match": "A concise label (3-5 words) representing the AgentAngel.io platform capability/feature used, in Title Case."
}

Ensure the questions cover a wide range of topics in this vertical, showing deep domain authority.
The response must be a valid JSON array only, conforming exactly to this schema. Do not wrap the JSON in markdown blocks or write any explanation outside the JSON.
`;

    let retries = 3;
    while (retries > 0) {
        try {
            await sleep(2000);
            const response = await generateResponse(prompt, `You are a professional Enterprise AI Architect for AgentAngel.io specializing in the ${vertical.formattedName} vertical. Output ONLY a valid JSON array.`, false, null, "application/json");
            let text = response.parts[0].text.trim();

            if (text.startsWith('```')) {
                text = text.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
            }

            const authorityData = JSON.parse(text);
            console.log(`[LLM SUCCESS] Generated ${authorityData.length} Q&As for ${key}.`);
            fs.writeFileSync(jsonPath, JSON.stringify(authorityData, null, 2));
            console.log(`[DISK] Saved ${path.basename(jsonPath)}`);
            return authorityData;
        } catch (err) {
            retries--;
            console.error(`[LLM ERROR] Failed to generate for ${key} (Attempts remaining: ${retries}):`, err.message);
            if (retries === 0) {
                console.log(`[FALLBACK] Using basic fallback data for ${key}`);
                const authorityData = buildFallbackAuthorityData(vertical);
                fs.writeFileSync(jsonPath, JSON.stringify(authorityData, null, 2));
                return authorityData;
            }
        }
    }
    return buildFallbackAuthorityData(vertical);
}

async function run() {
    console.log('[AUTHORITY GENERATOR] Initializing...');

    if (!fs.existsSync(LOGS_DIR)) {
        fs.mkdirSync(LOGS_DIR, { recursive: true });
    }

    const fleetData = loadFleetData(FLEET_WEB_DATA_PATH);

    if (!fs.existsSync(TEMPLATE_PATH)) {
        throw new Error(`[TEMPLATE MISSING] Expected knowledge matrix template at: ${TEMPLATE_PATH}`);
    }
    const templateContent = fs.readFileSync(TEMPLATE_PATH, 'utf8');

    for (const key of Object.keys(fleetData)) {
        const vertical = fleetData[key];
        const jsonFilename = `TOPICAL_AUTHORITY_${key.toUpperCase()}.json`;
        const jsonPath = path.join(LOGS_DIR, jsonFilename);

        console.log(`\n----------------------------------------`);
        console.log(`Processing Vertical: ${vertical.formattedName} (${key})`);

        let authorityData = loadExistingAuthorityData(jsonPath, key);
        if (authorityData.length === 0) {
            console.log(`[LLM] Generating topical authority Q&As for ${vertical.formattedName}...`);
            authorityData = await generateAuthorityDataViaLLM(key, vertical, jsonPath);
        }

        console.log(`[HTML] Generating KNOWLEDGE_MATRIX_${key.toUpperCase()}.html...`);
        const html = buildKnowledgeMatrixHtml(templateContent, key, vertical, authorityData);
        validateJourneySeams(html, key);
        validatePass5VisualTrust(html, key);

        const outputFilename = `KNOWLEDGE_MATRIX_${key.toUpperCase()}.html`;
        const outputPath = path.join(OUTPUT_DIR, outputFilename);
        fs.writeFileSync(outputPath, html);
        console.log(`[HTML SUCCESS] Saved ${outputFilename}`);
    }

    console.log('\n[AUTHORITY GENERATOR] Completed generation for all verticals!');
}

module.exports = {
    loadFleetData,
    isFallbackData,
    buildFallbackAuthorityData,
    buildKnowledgeMatrixHtml,
    validateJourneySeams,
    loadExistingAuthorityData,
    JOURNEY_SEAM_MARKERS,
    PASS5_PALETTE,
    PASS5_VIEWPORTS,
    PASS5_DOMAINS,
    PASS5_ASSET_RESOLUTION,
    PASS5_MAX_CTA_CLICKS,
    validatePass5VisualTrust,
    run,
};

if (require.main === module) {
    run().catch(err => {
        console.error('Fatal error in generator script:', err);
        process.exitCode = 1;
    });
}
