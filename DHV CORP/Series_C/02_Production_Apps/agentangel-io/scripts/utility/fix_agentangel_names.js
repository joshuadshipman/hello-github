const fs = require('fs');
const path = require('path');

const WEB_DIR = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/AgentAngel_Web';
const CONTENT_DIR = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/specs/content';
const FLEET_WEB_DATA_FILE = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/specs/FLEET_WEB_DATA.json';

// Pass 4 hardening: adversarial callers mid-sentence-correct, interrupt themselves, and
// code-switch EN/ES, so the brand collapse must run to a fixed point (handles 2+ stray
// ".io" suffixes from upstream double-scrubbed content, not just exactly one).
function applyAgentAngelFix(text) {
    if (typeof text !== 'string') {
        throw new TypeError('applyAgentAngelFix expects a string');
    }
    let updated = text;

    // Replace "Agent Angel" (case-insensitive, optional whitespace) with "AgentAngel.io"
    updated = updated.replace(/Agent\s+Angel/gi, 'AgentAngel.io');

    // Replace "AgentAngel" (when not followed by .io) with "AgentAngel.io"
    updated = updated.replace(/AgentAngel(?!\.io)/g, 'AgentAngel.io');

    // Collapse any run of stray ".io.io..." suffixes left by overlapping replacements,
    // iterating to a fixed point so triple+ duplication (e.g. from re-scrubbed transcripts) collapses too.
    let collapsed = updated.replace(/AgentAngel(?:\.io){2,}/g, 'AgentAngel.io');
    while (collapsed !== updated) {
        updated = collapsed;
        collapsed = updated.replace(/AgentAngel(?:\.io){2,}/g, 'AgentAngel.io');
    }

    return updated;
}

function replaceInFile(filePath) {
    try {
        const content = fs.readFileSync(filePath, 'utf8');
        const updated = applyAgentAngelFix(content);

        if (updated !== content) {
            fs.writeFileSync(filePath, updated);
            console.log(`[FIXED] ${path.basename(filePath)}`);
        }
    } catch (e) {
        console.error(`Error processing ${filePath}:`, e.message);
    }
}

function run() {
    // 1. Process all HTML files in WEB_DIR (guarded: a missing/renamed web dir must not
    // crash the whole cross-file scrub pipeline mid-run).
    if (fs.existsSync(WEB_DIR)) {
        const htmlFiles = fs.readdirSync(WEB_DIR).filter(f => f.endsWith('.html'));
        htmlFiles.forEach(file => {
            replaceInFile(path.join(WEB_DIR, file));
        });
    } else {
        console.error(`[SKIP] WEB_DIR not found: ${WEB_DIR}`);
    }

    // 2. Process all JSON files in CONTENT_DIR
    if (fs.existsSync(CONTENT_DIR)) {
        const jsonFiles = fs.readdirSync(CONTENT_DIR).filter(f => f.endsWith('.json'));
        jsonFiles.forEach(file => {
            replaceInFile(path.join(CONTENT_DIR, file));
        });
    }

    // 3. Process FLEET_WEB_DATA.json
    if (fs.existsSync(FLEET_WEB_DATA_FILE)) {
        replaceInFile(FLEET_WEB_DATA_FILE);
    }

    console.log("Brand integrity scrub complete! All plain 'Agent Angel' mentions upgraded to 'AgentAngel.io'.");
}

module.exports = { applyAgentAngelFix, replaceInFile, run, WEB_DIR, CONTENT_DIR, FLEET_WEB_DATA_FILE };

if (require.main === module) {
    run();
}
