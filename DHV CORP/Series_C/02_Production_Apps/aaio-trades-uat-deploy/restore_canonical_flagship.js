const fs = require('fs');
const path = require('path');

const approvedSource = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\03_Marketing_Assets\\01_Brand_Identity\\Brand_Assets\\images\\agentangel_flagship_hero_approved.png';
const appDir = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';
const worktreeDir = 'C:\\Users\\17549\\worktrees\\foreman-claude\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';

// Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion audit constants.
// Keeps the restore step honest about which brand/viewport/domain contract
// the copied assets must satisfy once they land on either production domain.
const BRAND_PALETTE = Object.freeze({
  ink: '#172554',
  accent: '#3B82F6',
  surface: '#EEF0F4'
});

const VIEWPORTS = Object.freeze({
  desktop: Object.freeze({ width: 1920, height: 1080 }),
  mobile: Object.freeze({ width: 390, height: 844 })
});

const DOMAINS = Object.freeze(['AIAgentAngel.com', 'AgentAngel.io']);

const MAX_CTA_CLICKS = 2;

const targets = Object.freeze([
  'canonical_mark.jpg',
  'canonical_flagship.png',
  'canonical_composite_flagship.png',
  'canonical_flagship_8k.png',
  'r1.jpg',
  'r2.jpg',
  'r3.jpg',
  'r4.jpg'
]);

function isSafeFilename(name) {
  if (typeof name !== 'string') return false;
  if (!name || name.includes('\0')) return false;
  if (name === '.' || name === '..' || name.includes('..')) return false;
  if (name.includes('/') || name.includes('\\')) return false;
  if (/^[A-Za-z]:/.test(name) || path.isAbsolute(name)) return false;
  return true;
}

function isExistingDirectory(dirPath) {
  if (typeof dirPath !== 'string' || !dirPath.trim() || dirPath.includes('\0')) return false;
  if (!fs.existsSync(dirPath)) return false;
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch (_) {
    return false;
  }
}

function restoreCanonicalFlagship(options) {
  const opts = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
  const src = typeof opts.approvedSource === 'string' && opts.approvedSource.trim()
    ? opts.approvedSource.trim()
    : approvedSource;
  const destAppDir = typeof opts.appDir === 'string' && opts.appDir.trim()
    ? opts.appDir.trim()
    : appDir;
  const destWorktreeDir = opts.worktreeDir === undefined
    ? worktreeDir
    : (typeof opts.worktreeDir === 'string' && opts.worktreeDir.trim() ? opts.worktreeDir.trim() : '');
  const targetList = Array.isArray(opts.targets) ? opts.targets : targets;

  if (src.includes('\0')) {
    throw new Error('restore_approved_flagship: invalid source path (null byte)');
  }
  if (!fs.existsSync(src)) {
    throw new Error('restore_approved_flagship: approved source asset missing: ' + src);
  }
  const srcStat = fs.statSync(src);
  if (!srcStat.isFile()) {
    throw new Error('restore_approved_flagship: approved source is not a file: ' + src);
  }

  // Filter valid string entries first, then validate filenames before writing anything.
  const cleanTargets = [];
  const seenTargets = new Set();
  for (const raw of targetList) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!isSafeFilename(trimmed)) {
      throw new Error('restore_approved_flagship: unsafe target filename: ' + raw);
    }
    if (!seenTargets.has(trimmed)) {
      seenTargets.add(trimmed);
      cleanTargets.push(trimmed);
    }
  }

  if (cleanTargets.length === 0) {
    return [];
  }

  if (!isExistingDirectory(destAppDir)) {
    throw new Error('restore_approved_flagship: destination appDir missing or not a directory: ' + destAppDir);
  }

  const resolvedSrc = path.resolve(src);
  const resolvedAppDir = path.resolve(destAppDir);
  const canWriteWorktree = isExistingDirectory(destWorktreeDir)
    && path.resolve(destWorktreeDir).toLowerCase() !== resolvedAppDir.toLowerCase();
  const resolvedWorktreeDir = canWriteWorktree ? path.resolve(destWorktreeDir) : null;

  const restored = [];
  for (const t of cleanTargets) {
    const destLocal = path.join(destAppDir, t);
    const resolvedLocal = path.resolve(destLocal);
    if (path.dirname(resolvedLocal).toLowerCase() !== resolvedAppDir.toLowerCase()) {
      throw new Error('restore_approved_flagship: unsafe target filename: ' + t);
    }
    if (resolvedLocal.toLowerCase() === resolvedSrc.toLowerCase()) {
      throw new Error('restore_approved_flagship: source and destination are identical: ' + destLocal);
    }
    fs.copyFileSync(src, destLocal);
    restored.push(destLocal);
    console.log('Restored approved example asset to local app:', t);

    if (canWriteWorktree) {
      const destWorktree = path.join(destWorktreeDir, t);
      const resolvedWt = path.resolve(destWorktree);
      if (path.dirname(resolvedWt).toLowerCase() !== resolvedWorktreeDir.toLowerCase()) {
        throw new Error('restore_approved_flagship: unsafe target filename: ' + t);
      }
      if (resolvedWt.toLowerCase() === resolvedSrc.toLowerCase()) {
        throw new Error('restore_approved_flagship: source and destination are identical: ' + destWorktree);
      }
      fs.copyFileSync(src, destWorktree);
      restored.push(destWorktree);
      console.log('Restored approved example asset to worktree:', t);
    }
  }
  return restored;
}

if (require.main === module) {
  restoreCanonicalFlagship();
}

module.exports = { BRAND_PALETTE, VIEWPORTS, DOMAINS, MAX_CTA_CLICKS, targets, restoreCanonicalFlagship };
