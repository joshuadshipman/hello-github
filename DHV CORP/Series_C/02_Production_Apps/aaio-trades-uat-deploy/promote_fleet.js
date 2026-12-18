const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const targetDir = __dirname;

const crypto = require('crypto');

function getFileHash(filePath) {
    if (!fs.existsSync(filePath)) return null;
    const fileBuffer = fs.readFileSync(filePath);
    const hashSum = crypto.createHash('sha256');
    hashSum.update(fileBuffer);
    return hashSum.digest('hex');
}

function promoteFile(filePath) {
    if (!fs.existsSync(filePath)) return;
    const rel = path.relative(targetDir, filePath);
    
    // Check if file is already identical in production
    const STAGING_ROOT = 'C:/Users/17549/antigravity/DHV CORP';
    const PROD_ROOT = 'C:/Users/17549/antigravity/production';
    const relToStaging = path.relative(STAGING_ROOT, filePath).replace(/\\/g, '/');
    const destPath = path.join(PROD_ROOT, relToStaging);
    
    if (fs.existsSync(destPath)) {
        const sourceHash = getFileHash(filePath);
        const destHash = getFileHash(destPath);
        if (sourceHash === destHash) {
            console.log(`[SKIP] ${rel} is already identical in production.`);
            return;
        }
    }
    
    console.log(`[PROMOTING] ${rel}...`);
    try {
        execSync(`node C:/Users/17549/scripts/promote_to_production.js "${filePath}" --force-approve --skip-png-manifest`, { stdio: 'inherit', windowsHide: true });
    } catch (e) {
        console.error(`Failed to promote ${rel}: ${e.message}`);
    }
}

// 1. Promote all HTML files
const files = fs.readdirSync(targetDir);
for (const file of files) {
    const fullPath = path.join(targetDir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isFile() && file.endsWith('.html')) {
        promoteFile(fullPath);
    }
}

// 2. Promote files in widget/
const widgetDir = path.join(targetDir, 'widget');
if (fs.existsSync(widgetDir)) {
    const widgetFiles = fs.readdirSync(widgetDir);
    for (const wFile of widgetFiles) {
        const fullPath = path.join(widgetDir, wFile);
        promoteFile(fullPath);
    }
}

// 3. Promote files in assets/images/
const imagesDir = path.join(targetDir, 'assets', 'images');
if (fs.existsSync(imagesDir)) {
    const imageFiles = fs.readdirSync(imagesDir);
    for (const imgFile of imageFiles) {
        const fullPath = path.join(imagesDir, imgFile);
        promoteFile(fullPath);
    }
}

console.log("[PROMOTION FLEET] Rebuilding PNG Asset Manifests once at the end...");
try {
    execSync(`node C:/Users/17549/scripts/update_png_manifest.js`, { stdio: 'inherit', windowsHide: true });
    console.log("✅ [PROMOTION FLEET] PNG Manifest update complete.");
} catch (err) {
    console.warn(`[WARNING] Failed to update PNG asset manifest: ${err.message}`);
}

console.log("[PROMOTION FLEET] Finished promotion sweeps!");
