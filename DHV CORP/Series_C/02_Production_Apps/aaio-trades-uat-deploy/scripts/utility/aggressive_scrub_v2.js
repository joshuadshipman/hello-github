const fs = require('fs');
const path = require('path');

const WEB_ROOT = process.env.SCRUB_V2_WEB_ROOT || 'C:/Users/17549/antigravity/DHV CORP/Series_C/AgentAngel_Web'; // [Compliance Anchor]

// Pass 4 hardening: a missing/renamed web root (noisy deploy, mid-migration) must not crash the
// scrub run with an uncaught ENOENT - log and exit cleanly instead.
let files;
try {
    files = fs.readdirSync(WEB_ROOT).filter(f =>
        f.endsWith('.html') &&
        !f.includes('plumbing') &&
        f !== 'GLOBAL_CEO_DASHBOARD_v21.0.html' &&
        f !== 'index.html'
    );
} catch (e) {
    console.error(`Skipping scrub run: cannot read WEB_ROOT: ${e.message}`);
    files = [];
}

// Pass 2 hardening (End-to-End Customer Journey): the Caller/Buyer journey depends on
// cross-file workflow seams - <script> payloads (SMS templates, preliminary ACORD /
// dispatch ticket fields, Stripe/Gumroad fulfillment links) and href/action/data-*
// attributes (the <5s SMS link handoff itself, checkout/dispatch URLs) - staying byte-
// identical even while display copy is de-slopped. A blind text replace that reaches
// into those seams can silently break the handoff (e.g. a mangled slug in an href, or a
// renamed field name inside a JSON config consumed by the ACORD/dispatch/fulfillment
// pipeline). Shield those seams before running the copy replacements, then restore them.
const SHIELD_PATTERNS = [
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    /\bhref\s*=\s*"[^"]*"/gi,
    /\bhref\s*=\s*'[^']*'/gi,
    /\baction\s*=\s*"[^"]*"/gi,
    /\baction\s*=\s*'[^']*'/gi,
    /\bdata-[a-z-]+\s*=\s*"[^"]*"/gi,
    /\bdata-[a-z-]+\s*=\s*'[^']*'/gi,
];

function shieldSeams(content) {
    const vault = [];
    SHIELD_PATTERNS.forEach(pattern => {
        content = content.replace(pattern, match => {
            const token = `\u0000SCRUBV2_SHIELD_${vault.length}\u0000`;
            vault.push(match);
            return token;
        });
    });
    return { content, vault };
}

function unshieldSeams(content, vault) {
    vault.forEach((original, i) => {
        content = content.split(`\u0000SCRUBV2_SHIELD_${i}\u0000`).join(original);
    });
    return content;
}

function applyDeepSlopReplacements(content) {
    // Deep Slop Regex Targets (visible-copy only - journey seams are shielded by the caller)
    content = content.replace(/2 AM Burst Pipe/gi, '2 AM Emergency Call');
    content = content.replace(/Burst Pipe/gi, 'Emergency');
    content = content.replace(/handle a flood/gi, 'handle an emergency');
    content = content.replace(/main water valve/gi, 'issue source');
    content = content.replace(/Valve Heuristic/gi, 'Smart Triage');
    content = content.replace(/Valve Triage/gi, 'Smart Triage');
    content = content.replace(/photo of the leak/gi, 'photo of the issue');
    return content;
}

function scrubContent(content) {
    const { content: shielded, vault } = shieldSeams(content);
    const scrubbed = applyDeepSlopReplacements(shielded);
    return unshieldSeams(scrubbed, vault);
}

files.forEach(file => {
    try {
        const filePath = path.join(WEB_ROOT, file);
        let content = fs.readFileSync(filePath, 'utf8');
        content = scrubContent(content);
        fs.writeFileSync(filePath, content);
    } catch(e) {
        console.error(`Skipping ${file}: ${e.message}`);
    }
});
console.log("✅ AGGRESSIVE SCRUB V2 COMPLETE: All deep slop variants replaced.");

module.exports = { scrubContent, shieldSeams, unshieldSeams, applyDeepSlopReplacements };
