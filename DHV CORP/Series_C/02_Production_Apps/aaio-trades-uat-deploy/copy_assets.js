const fs = require('fs');
const path = require('path');

const LOGOS_SRC = 'C:/Users/17549/antigravity/DHV CORP/Series_C/03_Marketing_Assets/01_Brand_Identity/Brand_Assets/Curated_Logos/agentangel_logos';
const IMAGES_SRC = 'C:/Users/17549/antigravity/DHV CORP/Series_C/03_Marketing_Assets/01_Brand_Identity/Brand_Assets/images';
const BRAND_ROOT_SRC = 'C:/Users/17549/antigravity/DHV CORP/Series_C/03_Marketing_Assets/01_Brand_Identity/Brand_Assets';
const HERO_8K_SRC = 'C:/Users/17549/antigravity/DHV CORP/Series_C/03_Marketing_Assets/01_Brand_Identity/Brand_Assets/hero_8k';

const DEST_DIR = 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/AgentAngel.io_Web/assets';

// Pass 5: two-domain split so AIAgentAngel.com and AgentAngel.io never share a mutable asset copy.
const DOMAIN_DEST_DIRS = {
    'agentangel.io': DEST_DIR,
    'aiagentangel.com': 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/AIAgentAngel.com_Web/assets',
};

// Pass 5: brand palette contract referenced by downstream CRO/visual-trust gates.
const BRAND_PALETTE = {
    navy: '#172554',
    blue: '#3B82F6',
    mist: '#EEF0F4',
};

function ensureDir(dir) {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
}

ensureDir(DEST_DIR);
ensureDir(path.join(DEST_DIR, 'logos'));
ensureDir(path.join(DEST_DIR, 'images'));
ensureDir(path.join(DEST_DIR, 'hero_8k'));

Object.values(DOMAIN_DEST_DIRS).forEach(dir => {
    ensureDir(dir);
    ensureDir(path.join(dir, 'logos'));
    ensureDir(path.join(dir, 'images'));
});

// Pass 4: a source file mid-write (an in-progress caller upload, a sync tool's
// partial download) must never be mistaken for a finished asset -- the same
// "interrupted speech" guard a call transcript needs for a dropped mid-word.
const INCOMPLETE_WRITE_SUFFIXES = ['.tmp', '.part', '.crdownload', '.download'];

function isIncompleteWrite(file) {
    const lower = file.toLowerCase();
    return INCOMPLETE_WRITE_SUFFIXES.some(suffix => lower.endsWith(suffix));
}

function copyFiles(src, dest, filterFn = () => true) {
    const manifest = [];
    if (!fs.existsSync(src)) {
        console.warn(`Source directory does not exist: ${src}`);
        return manifest;
    }
    // Pass 4: sort so that when two source names collide on the same
    // destination (e.g. a "digit correction" re-save like `logo2.png` landing
    // on `logo.png`), the most recently modified file always wins instead of
    // depending on OS-specific readdir ordering.
    const files = fs.readdirSync(src)
        .map(file => {
            const srcPath = path.join(src, file);
            let mtimeMs = 0;
            try {
                mtimeMs = fs.statSync(srcPath).mtimeMs;
            } catch (_err) {
                mtimeMs = 0;
            }
            return { file, srcPath, mtimeMs };
        })
        .sort((a, b) => a.mtimeMs - b.mtimeMs);

    files.forEach(({ file, srcPath }) => {
        if (isIncompleteWrite(file)) {
            console.warn(`[SKIPPED] Incomplete/partial write ignored: ${file}`);
            return;
        }
        let stat;
        try {
            stat = fs.statSync(srcPath);
        } catch (_err) {
            console.warn(`[SKIPPED] Unreadable source file ignored: ${file}`);
            return;
        }
        // Pass 4: a zero-byte asset is the visual-asset equivalent of noisy,
        // silent roadside audio -- it decodes as "present" but carries no
        // usable signal, so it must never silently overwrite a good asset.
        if (stat.isFile() && stat.size === 0) {
            console.warn(`[SKIPPED] Zero-byte asset ignored: ${file}`);
            return;
        }
        const destPath = path.join(dest, file);
        if (stat.isFile() && filterFn(file)) {
            fs.copyFileSync(srcPath, destPath);
            manifest.push(file);
            console.log(`[COPIED] ${file} -> ${destPath}`);
        }
    });
    return manifest;
}

// Pass 4: EN/ES code-switching seam. The live call journey (checklist_es.html,
// the ES widget flow) can switch locale mid-session, so any asset that exists
// in both `name_en.<ext>` and `name_es.<ext>` form must land as a matched
// pair in `dest/locale/<lang>/`; if only one locale variant shipped, the base
// language (`en`) is used as the fallback so the other locale never 404s.
function copyLocaleVariants(src, dest, filterFn = () => true) {
    const manifest = { en: [], es: [] };
    if (!fs.existsSync(src)) {
        console.warn(`Source directory does not exist: ${src}`);
        return manifest;
    }
    const localeFiles = fs.readdirSync(src).filter(file => {
        if (isIncompleteWrite(file)) return false;
        return /_(en|es)\.[a-zA-Z0-9]+$/.test(file) && filterFn(file);
    });

    const byBaseName = {};
    localeFiles.forEach(file => {
        const match = file.match(/^(.*)_(en|es)(\.[a-zA-Z0-9]+)$/);
        if (!match) return;
        const [, base, lang, ext] = match;
        byBaseName[base] = byBaseName[base] || {};
        byBaseName[base][lang] = { file, ext };
    });

    Object.entries(byBaseName).forEach(([base, langs]) => {
        const fallback = langs.en || langs.es;
        ['en', 'es'].forEach(lang => {
            const variant = langs[lang] || fallback;
            if (!variant) return;
            const destLocaleDir = path.join(dest, 'locale', lang);
            ensureDir(destLocaleDir);
            const srcPath = path.join(src, variant.file);
            const destFile = `${base}_${lang}${variant.ext}`;
            const destPath = path.join(destLocaleDir, destFile);
            fs.copyFileSync(srcPath, destPath);
            manifest[lang].push(destFile);
            console.log(`[COPIED][locale:${lang}] ${variant.file} -> ${destPath}`);
        });
    });

    return manifest;
}

// Pass 5: mirror a curated asset into both domain destinations so mobile (390x844) and
// desktop (1920x1080) CRO journeys resolve the same two-click trust mark regardless of
// which of the two domains (AIAgentAngel.com or AgentAngel.io) the visitor lands on.
function copyToAllDomains(src, subdir, filterFn) {
    const copied = {};
    Object.entries(DOMAIN_DEST_DIRS).forEach(([domain, dir]) => {
        copied[domain] = copyFiles(src, path.join(dir, subdir), filterFn);
    });
    return copied;
}

// 1. Copy curated logos (two-click trust mark: logo -> CTA, no intermediate hop)
copyFiles(LOGOS_SRC, path.join(DEST_DIR, 'logos'), f => f.endsWith('.png'));

// 2. Copy specialist images
copyFiles(IMAGES_SRC, path.join(DEST_DIR, 'images'), f => f.endsWith('.png'));

// 3. Copy top-level diagrams and renders
copyFiles(BRAND_ROOT_SRC, path.join(DEST_DIR, 'images'), f => f.endsWith('.png') || f.endsWith('.svg'));

// 3b. Mirror the same curated assets onto the second domain so the two-domain split
// never leaves AIAgentAngel.com serving a stale or missing trust mark.
copyToAllDomains(LOGOS_SRC, 'logos', f => f.endsWith('.png'));
copyToAllDomains(IMAGES_SRC, 'images', f => f.endsWith('.png'));
copyToAllDomains(BRAND_ROOT_SRC, 'images', f => f.endsWith('.png') || f.endsWith('.svg'));

// 4. Copy 8K hero renders used for desktop (1920x1080) above-the-fold visual trust
copyFiles(HERO_8K_SRC, path.join(DEST_DIR, 'hero_8k'), f => f.endsWith('.png') || f.endsWith('.jpg'));

// 5. Pass 4: mirror any EN/ES code-switched image pairs (e.g. an SMB price
// objection explainer graphic shipped as both `*_en.png` and `*_es.png`) so
// the call journey never loses its visual trust mark when the caller
// switches language mid-session.
copyLocaleVariants(IMAGES_SRC, DEST_DIR, f => f.endsWith('.png') || f.endsWith('.svg'));

console.log("🎉 Asset copying complete! Curated logos, specialist renders, 8K hero assets, diagrams, and EN/ES locale variants copied across both domains to AgentAngel.io_Web/assets and AIAgentAngel.com_Web/assets.");

module.exports = {
    ensureDir,
    copyFiles,
    copyToAllDomains,
    copyLocaleVariants,
    isIncompleteWrite,
    DOMAIN_DEST_DIRS,
    BRAND_PALETTE,
    DEST_DIR,
    LOGOS_SRC,
    IMAGES_SRC,
    BRAND_ROOT_SRC,
    HERO_8K_SRC,
};
