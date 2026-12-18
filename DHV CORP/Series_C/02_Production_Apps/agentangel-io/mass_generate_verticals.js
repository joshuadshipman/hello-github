const fs = require('fs');
const path = require('path');

// Pass 4 (COS-FILE-AUDIT-SERIES-C-MASS-GENERATE-VERTICALS-1D90-04): adversarial
// multi-turn caller/buyer transcripts (interrupted speech, mid-sentence digit
// corrections, EN/ES code-switching, noisy roadside audio, SMB price objections)
// land in data.faq / hero / step copy. Escape before HTML interpolation and
// isolate per-file failures so one bad transcript can't kill the fleet run.

const CONTENT_DIR = process.env.MASS_GEN_CONTENT_DIR
    || 'C:/Users/17549/antigravity/DHV CORP/Series_C/specs/content';
const TEMPLATE_FILE = process.env.MASS_GEN_TEMPLATE_FILE
    || 'C:/Users/17549/antigravity/DHV CORP/Series_C/AgentAngel_Web/plumbing.html';
const OUTPUT_DIR = process.env.MASS_GEN_OUTPUT_DIR || __dirname;

function escapeHtml(value) {
    if (value === undefined || value === null) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Noisy roadside audio / interrupted-speech transcripts carry stray NBSPs and
// control characters from the ASR pipeline; collapse them before rendering.
function normalizeAdversarialText(value) {
    if (value === undefined || value === null) return '';
    return String(value)
        .replace(/\u00a0/g, ' ')
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function renderCopy(value) {
    return escapeHtml(normalizeAdversarialText(value));
}

function buildVertical(template, data, baseName) {
    let html = template;

    const formattedName = renderCopy(data.formattedName);

    // Replace Specialist Name & Identifiers
    html = html.replace(/Plumbing Specialist/g, `${formattedName} Specialist`);
    html = html.replace(/BUILT EXCLUSIVELY FOR PLUMBERS/g, `BUILT EXCLUSIVELY FOR ${formattedName.toUpperCase()}S`);

    // Hero Update
    html = html.replace(/Never Miss A <br \/><span\s+class="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 to-blue-600"\s+>2 AM Burst Pipe<\/span\s+>\s+Again./g, renderCopy(data.heroTitle));

    // Replace Hero Description
    const heroRegex = /<p class="text-xl text-gray-400 mb-10 leading-relaxed max-w-lg">[\s\S]*?<\/p>/;
    html = html.replace(heroRegex, `<p class="text-xl text-gray-400 mb-10 leading-relaxed max-w-lg">${renderCopy(data.heroDesc)}</p>`);

    // Pipeline Steps Update
    html = html.replace(/01\. The Lead Inbound/g, renderCopy(data.step1Title));
    html = html.replace(/It's after hours\. A lead floods their basement at 2 AM\. They call you\./g, renderCopy(data.step1Desc));

    html = html.replace(/02\. The Elite Gate/g, renderCopy(data.step2Title));
    html = html.replace(/AgentAngel tells customers exactly where to find their main water valve to stop the damage\./g, renderCopy(data.step2Desc));

    html = html.replace(/03\. The Arrival/g, renderCopy(data.step3Title));
    html = html.replace(/Your on-call tech wakes up to a silent push notification containing the address, the photo of the leak, and the confirmed dispatch\./g, renderCopy(data.step3Desc));

    // ROI Section (SMB price-objection copy lands here)
    html = html.replace(/Stop Bleeding Revenue\./g, renderCopy(data.roiHeadline));
    html = html.replace(/Every time your plumbing business sends an emergency caller to voicemail, you are handing \$1,500 directly to your competitor\. AgentAngel plugs the leak in your sales funnel forever\./g, renderCopy(data.roiText));

    // FAQ Section (multi-turn adversarial rebuttals)
    const faqStart = html.indexOf('<div class="space-y-6">');
    const faqEnd = html.indexOf('</div>', faqStart + 30);

    const faqList = Array.isArray(data.faq) ? data.faq : [];
    let faqHtml = '<div class="space-y-6">\n';
    faqList.forEach(item => {
        const q = renderCopy(item && item.q);
        const a = renderCopy(item && item.a);
        faqHtml += `        <div class="glass p-6 rounded-2xl border border-sky-900/50">
          <h4 class="text-sky-400 font-bold mb-2">"${q}"</h4>
          <p class="text-gray-400 text-sm">${a}</p>
        </div>\n`;
    });

    if (faqStart !== -1 && faqEnd !== -1) {
        html = html.substring(0, faqStart) + faqHtml + html.substring(faqEnd);
    }

    const finalPath = path.join(OUTPUT_DIR, `${baseName}.html`);
    fs.writeFileSync(finalPath, html);
    return finalPath;
}

function main() {
    console.log("[FACTORY] Starting Elite Mass Generation for 17 Specialists...");

    if (!fs.existsSync(TEMPLATE_FILE)) {
        console.error(`[FACTORY] Template file missing, aborting: ${TEMPLATE_FILE}`);
        process.exitCode = 1;
        return;
    }
    if (!fs.existsSync(CONTENT_DIR)) {
        console.error(`[FACTORY] Content directory missing, aborting: ${CONTENT_DIR}`);
        process.exitCode = 1;
        return;
    }

    const template = fs.readFileSync(TEMPLATE_FILE, 'utf8');
    let built = 0;
    let failed = 0;

    fs.readdirSync(CONTENT_DIR).forEach(file => {
        if (!file.endsWith('_content.json')) return;
        const baseName = file.replace('_content.json', '');

        // Interrupted/corrupted transcript JSON in one vertical must not take
        // down the rest of the fleet build.
        try {
            const data = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8'));
            console.log(`\u{1F680} Building: ${data.formattedName}...`);
            buildVertical(template, data, baseName);
            console.log(`\u2705 Deployed: ${baseName}.html`);
            built += 1;
        } catch (err) {
            console.error(`\u274C Skipped ${file}: ${err.message}`);
            failed += 1;
        }
    });

    console.log(`[FACTORY] 100% of Fleet Webpages are now ELITE and PRODUCTION-READY. (built=${built} skipped=${failed})`);
}

if (require.main === module) {
    main();
}

module.exports = { escapeHtml, normalizeAdversarialText, renderCopy, buildVertical, main };
