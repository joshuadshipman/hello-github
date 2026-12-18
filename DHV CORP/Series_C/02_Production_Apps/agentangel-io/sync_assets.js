const fs = require('fs');
const path = require('path');

const DEFAULT_DIRS = [
  'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io',
  'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\aaio-claims-uat-deploy'
];

// Pass 2 journey seam: agentangel-io serves voice/webchat intake + SMS link handoff assets;
// aaio-claims-uat-deploy serves the preliminary ACORD/dispatch/Stripe-Gumroad fulfillment assets.
// A failure syncing the first dir must not prevent the second from being attempted, or the
// downstream fulfillment stage of the journey silently serves stale/missing images.
function syncOneDir(base) {
  const result = { base, imgDir: null, imagesDir: null, copiedToImages: 0, copiedToImg: 0, skippedBaseMissing: false, errors: [] };

  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) {
    result.skippedBaseMissing = true;
    result.errors.push(`base project directory does not exist: ${base}`);
    return result;
  }

  const imgDir = path.join(base, 'assets', 'img');
  const imagesDir = path.join(base, 'assets', 'images');
  result.imgDir = imgDir;
  result.imagesDir = imagesDir;

  try {
    if (!fs.existsSync(imagesDir)) {
      fs.mkdirSync(imagesDir, { recursive: true });
    }
  } catch (err) {
    result.errors.push(`mkdir ${imagesDir} failed: ${err.message}`);
  }

  if (fs.existsSync(imgDir)) {
    let files = [];
    try {
      files = fs.readdirSync(imgDir);
    } catch (err) {
      result.errors.push(`readdir ${imgDir} failed: ${err.message}`);
    }
    files.forEach(file => {
      try {
        const src = path.join(imgDir, file);
        const dest = path.join(imagesDir, file);
        if (fs.statSync(src).isFile()) {
          fs.copyFileSync(src, dest);
          result.copiedToImages += 1;
        }
      } catch (err) {
        result.errors.push(`copy ${file} (img->images) failed: ${err.message}`);
      }
    });
  }

  if (fs.existsSync(imagesDir)) {
    let files = [];
    try {
      files = fs.readdirSync(imagesDir);
    } catch (err) {
      result.errors.push(`readdir ${imagesDir} failed: ${err.message}`);
    }
    files.forEach(file => {
      try {
        const src = path.join(imagesDir, file);
        const dest = path.join(imgDir, file);
        if (fs.statSync(src).isFile() && !fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
          result.copiedToImg += 1;
        }
      } catch (err) {
        result.errors.push(`copy ${file} (images->img) failed: ${err.message}`);
      }
    });
  }

  return result;
}

function syncAssetDirs(dirs) {
  return dirs.map(base => {
    try {
      return syncOneDir(base);
    } catch (err) {
      return { base, imgDir: null, imagesDir: null, copiedToImages: 0, copiedToImg: 0, skippedBaseMissing: false, errors: [`unexpected failure: ${err.message}`] };
    }
  });
}

if (require.main === module) {
  const reports = syncAssetDirs(DEFAULT_DIRS);
  const hadErrors = reports.some(r => r.errors.length > 0);

  reports.forEach(r => {
    const tag = r.errors.length > 0 ? 'WARN' : 'OK';
    console.log(`[${tag}] ${r.base} -> copiedToImages=${r.copiedToImages} copiedToImg=${r.copiedToImg}`);
    r.errors.forEach(e => console.error(`  - ${e}`));
  });

  if (hadErrors) {
    console.error('Asset sync completed with errors; some journey-stage directories may be out of sync.');
    process.exitCode = 1;
  } else {
    console.log('Successfully synchronized assets/img and assets/images across both projects!');
  }
}

module.exports = { syncAssetDirs, syncOneDir, DEFAULT_DIRS };
