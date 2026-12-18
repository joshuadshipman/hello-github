const fs = require('fs');
const path = require('path');

const approvedSource = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\03_Marketing_Assets\\01_Brand_Identity\\Brand_Assets\\images\\agentangel_flagship_hero_approved.png';
const appDir = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';
const worktreeDir = 'C:\\Users\\17549\\worktrees\\foreman-claude\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';

// Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion audit constants.
// Keeps the restore step honest about which brand/viewport/domain contract
// the copied assets must satisfy once they land on either production domain.
const BRAND_PALETTE = {
  ink: '#172554',
  accent: '#3B82F6',
  surface: '#EEF0F4'
};

const VIEWPORTS = {
  desktop: { width: 1920, height: 1080 },
  mobile: { width: 390, height: 844 }
};

const DOMAINS = ['AIAgentAngel.com', 'AgentAngel.io'];

const MAX_CTA_CLICKS = 2;

const targets = [
  'canonical_mark.jpg',
  'canonical_flagship.png',
  'canonical_composite_flagship.png',
  'canonical_flagship_8k.png',
  'r1.jpg',
  'r2.jpg',
  'r3.jpg',
  'r4.jpg'
];

function restoreCanonicalFlagship(options = {}) {
  const src = options.sourcePath || approvedSource;
  const localDir = options.appDir || appDir;
  const wtDir = options.worktreeDir !== undefined ? options.worktreeDir : worktreeDir;
  const targetList = Array.isArray(options.targets) ? options.targets : targets;

  if (!src || !fs.existsSync(src)) {
    throw new Error('restore_approved_flagship: approved source asset missing: ' + src);
  }

  const restored = [];
  targetList.forEach(t => {
    const destLocal = path.join(localDir, t);
    fs.copyFileSync(src, destLocal);
    restored.push(destLocal);
    if (!options.silent) console.log('Restored approved example asset to local app:', t);

    if (wtDir && fs.existsSync(wtDir)) {
      const destWorktree = path.join(wtDir, t);
      fs.copyFileSync(src, destWorktree);
      restored.push(destWorktree);
      if (!options.silent) console.log('Restored approved example asset to worktree:', t);
    }
  });
  return { ok: true, restoredCount: restored.length, restored };
}

if (require.main === module) {
  restoreCanonicalFlagship();
}

module.exports = { BRAND_PALETTE, VIEWPORTS, DOMAINS, MAX_CTA_CLICKS, targets, restoreCanonicalFlagship };
