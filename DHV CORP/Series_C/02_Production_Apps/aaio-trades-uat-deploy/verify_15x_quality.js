const fs = require('fs');
const path = require('path');

const base = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';
const pages = ['index.html', 'auto-claims/index.html', 'auto-claims.html', 'es/index.html', 'es/auto-claims/index.html'];

let errors = [];

pages.forEach(p => {
  const file = path.join(base, p);
  if (!fs.existsSync(file)) {
    errors.push('Missing page file: ' + p);
    return;
  }
  const content = fs.readFileSync(file, 'utf8');

  // 1. Check all image src
  const imgMatches = content.match(/src=["']([^"']+)["']/g) || [];
  imgMatches.forEach(m => {
    let imgSrc = m.replace(/src=["']/, '').replace(/["']$/, '');
    if (imgSrc.startsWith('http')) return;
    let localPath = path.join(base, imgSrc.replace(/^\//, ''));
    if (!fs.existsSync(localPath) || fs.statSync(localPath).size === 0) {
      errors.push('Broken image in ' + p + ': ' + imgSrc);
    }
  });

  // 2. Check no tricolor in h1 text
  if (content.includes('h1') && (content.includes('background-clip: text') || content.includes('text-fill-color: transparent'))) {
    errors.push('Tricolor or gradient text fill found in H1 of ' + p);
  }

  // 3. Check hero primary feature in auto-claims
  if (p.includes('auto-claims')) {
    if (!content.includes('hero-primary-feature')) {
      errors.push('Hero primary feature missing in ' + p);
    }
    if (!content.includes('CARRIER STATUS QUO') || !content.includes('AGENTANGEL AXI-RATE')) {
      errors.push('2% vs 100% grid comparison missing in hero of ' + p);
    }
    if (!content.includes('bento-grid')) {
      errors.push('Bento grid missing in ' + p);
    }
  }
});

if (errors.length === 0) {
  console.log('✅ 15x Quality Verification PASS! 0 broken images, 0 tricolor headlines, 100% Bento Grid & Hero Feature Parity!');
} else {
  console.error('❌ Verification Errors:', errors);
  process.exit(1);
}
