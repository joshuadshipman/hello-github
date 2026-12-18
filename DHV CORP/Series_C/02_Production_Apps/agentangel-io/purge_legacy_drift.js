'use strict';
const fs = require('fs');
const path = require('path');

const SOURCE_DIR = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/agentangel-io';
const ARCHIVE_DIR = 'C:/Users/17549/antigravity/archive/Series_C_legacy_drift';

const COMPLIANT_FILES = new Set([
    'index.html',
    'plumbing.html',
    'cancel.html',
    'success.html',
    'aeo_authority_hub.html',
    'negligence_audit.html',
    'claims.html',
    'AGENTANGEL_BRAND_BOOK_2026.html',

    // 25 generated specialists
    'legal_pi.html',
    'legal_crim.html',
    'legal_family.html',
    'hvac.html',
    'roofing.html',
    'electrician.html',
    'towing.html',
    'painting.html',
    'gym_fitness.html',
    'dentistry.html',
    'medical_clinic.html',
    'veterinary.html',
    'medspa.html',
    'accountant.html',
    'mental_health.html',
    'locksmith.html',
    'pest_control.html',
    'landscaping.html',
    'auto_body.html',
    'auto_repair.html',
    'appliance_repair.html',
    'pool_service.html',
    'solar.html',
    'general_reception.html',
    'cleaning.html',
    'property_management.html'
]);

function classify(name, compliant) {
    if (typeof name !== 'string' || !name || name.includes('\0')) return 'ignore';
    if (/[\\/]/.test(name)) return 'reject';
    const lower = name.toLowerCase();
    if (!lower.endsWith('.html') || lower === '.html') return 'ignore';
    const keep = new Set(Array.from(compliant || COMPLIANT_FILES).map((f) => f.toLowerCase()));
    return keep.has(lower) ? 'keep' : 'archive';
}

function uniqueTarget(dir, name) {
    if (!fs.existsSync(path.join(dir, name))) return name;
    const ext = path.extname(name);
    const base = name.slice(0, name.length - ext.length);
    let i = 1;
    while (fs.existsSync(path.join(dir, base + '.' + i + ext))) i++;
    return base + '.' + i + ext;
}

// Archives drift HTML files out of sourceDir into archiveDir without ever
// overwriting a pre-existing archived file (collisions get a numeric suffix),
// and never touches anything when dryRun is set.
function purge(sourceDir, archiveDir, compliant, opts) {
    const dryRun = !!(opts && opts.dryRun);
    const result = { archived: [], kept: [], skipped: [] };
    if (!fs.existsSync(sourceDir)) return result;
    if (!dryRun) fs.mkdirSync(archiveDir, { recursive: true });

    const entries = fs.readdirSync(sourceDir, { withFileTypes: true })
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
        if (!entry.isFile()) { result.skipped.push(entry.name); continue; }
        const c = classify(entry.name, compliant);
        if (c === 'keep') { result.kept.push(entry.name); continue; }
        if (c !== 'archive') { result.skipped.push(entry.name); continue; }

        const target = dryRun ? entry.name : uniqueTarget(archiveDir, entry.name);
        if (!dryRun) {
            console.log(`📦 Archiving drift page: ${entry.name} -> ${path.join(archiveDir, target)}`);
            fs.renameSync(path.join(sourceDir, entry.name), path.join(archiveDir, target));
        }
        result.archived.push(target);
    }
    return result;
}

function run(opts) {
    const dryRun = !!(opts && opts.dryRun);
    console.log(`[PURGE] ${dryRun ? '(dry-run) ' : ''}Archiving legacy/drift HTML files from agentangel-io...`);
    const result = purge(SOURCE_DIR, ARCHIVE_DIR, COMPLIANT_FILES, { dryRun });
    console.log(`[PURGE] Successfully archived ${result.archived.length} drift pages.`);
    return result;
}

module.exports = { SOURCE_DIR, ARCHIVE_DIR, COMPLIANT_FILES, classify, uniqueTarget, purge, run };

// Guarded so that requiring this module (e.g. from a test or another audit
// script) never triggers a real file-system purge as a side effect.
if (require.main === module) {
    run({ dryRun: process.argv.includes('--dry-run') });
}
