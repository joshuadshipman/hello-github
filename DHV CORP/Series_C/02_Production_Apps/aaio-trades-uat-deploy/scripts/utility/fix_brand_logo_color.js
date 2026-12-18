'use strict';

const fs = require('fs');
const path = require('path');

const EXCLUDED_DIRS = new Set(['node_modules', '.git', '_backups', '.cache']);

/**
 * Fixes .brand-logo color and washed out text across HTML files in the target directory(ies).
 * Walks subdirectories (e.g. brand/, axirate-digest/) so multi-page journeys stay consistent.
 *
 * Caller/Buyer journey pages (voice/webchat intake, SMS link handoff landing pages,
 * ACORD/dispatch tickets, Stripe/Gumroad fulfillment confirmations) frequently live in
 * sibling app directories rather than a single root, so a single call can be given an
 * array of journey touchpoint directories to keep brand-logo contrast consistent end to
 * end instead of only patching whichever app happens to be passed first.
 * @param {string|string[]} [customDir] - Directory path, array of directory paths, or
 *   omitted to default to the agentangel-io app root.
 * @param {object} [options] - Options: { silent: boolean, recursive: boolean }
 * @returns {{ processed: number, updated: number, files: string[] }}
 */
function fixBrandLogoColor(customDir, options = {}) {
  if (Array.isArray(customDir)) {
    return fixBrandLogoColorAcrossDirs(customDir, options);
  }

  const defaultDir = path.resolve(__dirname, '../../');
  const fallbackDir = 'C:\\Users\\17549\\antigravity\\DHV CORP\\Series_C\\02_Production_Apps\\agentangel-io';

  let dir = customDir;
  if (!dir) {
    dir = fs.existsSync(defaultDir) ? defaultDir : (fs.existsSync(fallbackDir) ? fallbackDir : defaultDir);
  }

  if (!fs.existsSync(dir)) {
    if (!options.silent) {
      console.log(`Directory does not exist: ${dir}`);
    }
    return { processed: 0, updated: 0, files: [] };
  }

  const recursive = options.recursive !== false;
  const files = collectHtmlFiles(dir, recursive).sort();

  if (!options.silent) {
    console.log(`Fixing .brand-logo color and washed out text across ${files.length} HTML files in ${dir}...`);
  }

  const updatedFiles = [];
  const seenAbsolutePaths = options._seenAbsolutePaths instanceof Set ? options._seenAbsolutePaths : null;

  files.forEach(relFile => {
    const filePath = path.join(dir, relFile);

    if (seenAbsolutePaths) {
      const absolutePath = path.resolve(filePath);
      if (seenAbsolutePaths.has(absolutePath)) {
        return;
      }
      seenAbsolutePaths.add(absolutePath);
    }

    try {
      const originalHtml = fs.readFileSync(filePath, 'utf8');
      let html = originalHtml;

      // Fix .brand-logo color in CSS
      html = html.replace(/\.brand-logo\s*\{([^}]+)\}/gi, (match, p1) => {
        let updated = p1.replace(/color:\s*var\(--platinum-bright\);?/gi, 'color: #0F172A;');
        updated = updated.replace(/color:\s*#fff(?:fff)?;?/gi, 'color: #0F172A;');
        updated = updated.replace(/color:\s*#E2E8F0;?/gi, 'color: #0F172A;');
        updated = updated.replace(/color:\s*#F8FAFC;?/gi, 'color: #0F172A;');
        return `.brand-logo {${updated}}`;
      });

      // Fix --platinum-bright variable if it was used for headers/titles on light surfaces
      html = html.replace(/color:\s*var\(--platinum-bright\);/gi, 'color: #0F172A;');
      html = html.replace(/--platinum-bright:\s*#[0-9a-fA-F]+;/gi, '--platinum-bright: #0F172A;');

      if (html !== originalHtml) {
        fs.writeFileSync(filePath, html, 'utf8');
        updatedFiles.push(relFile);
      }
    } catch (err) {
      if (!options.silent) {
        console.error(`Error processing ${filePath}:`, err.message);
      }
    }
  });

  if (!options.silent) {
    console.log(`Finished fixing brand logo and text contrast. ${updatedFiles.length} of ${files.length} files modified.`);
  }

  return {
    processed: files.length,
    updated: updatedFiles.length,
    files: updatedFiles,
  };
}

/**
 * Runs fixBrandLogoColor across every directory in `dirs`, deduplicating on resolved
 * absolute file path so a file reachable from two overlapping journey directories
 * (e.g. a shared brand/ partial symlinked into multiple apps) is only patched once
 * and only counted once in the aggregate totals.
 * @param {string[]} dirs
 * @param {object} [options]
 * @returns {{ processed: number, updated: number, files: string[], perDir: object }}
 */
function fixBrandLogoColorAcrossDirs(dirs, options = {}) {
  const seenAbsolutePaths = new Set();
  const perDirOptions = Object.assign({}, options, { _seenAbsolutePaths: seenAbsolutePaths });

  const aggregate = { processed: 0, updated: 0, files: [], perDir: {} };

  dirs.forEach(dir => {
    const result = fixBrandLogoColor(dir, perDirOptions);
    aggregate.processed += result.processed;
    aggregate.updated += result.updated;
    aggregate.files.push(...result.files.map(relFile => path.join(dir, relFile)));
    aggregate.perDir[dir] = result;
  });

  return aggregate;
}

/**
 * Collects HTML file paths relative to `dir`, case-insensitive on extension,
 * walking subdirectories (skipping EXCLUDED_DIRS) when `recursive` is true.
 */
function collectHtmlFiles(dir, recursive, relBase = '') {
  let entries;
  try {
    entries = fs.readdirSync(path.join(dir, relBase), { withFileTypes: true });
  } catch (err) {
    return [];
  }

  const results = [];
  for (const entry of entries) {
    const relPath = relBase ? path.join(relBase, entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (recursive && !EXCLUDED_DIRS.has(entry.name)) {
        results.push(...collectHtmlFiles(dir, recursive, relPath));
      }
      continue;
    }
    if (entry.isFile() && /\.html?$/i.test(entry.name)) {
      results.push(relPath);
    }
  }
  return results;
}

if (require.main === module) {
  const targetDirs = process.argv.slice(2);
  fixBrandLogoColor(targetDirs.length > 1 ? targetDirs : targetDirs[0]);
}

module.exports = { fixBrandLogoColor, fixBrandLogoColorAcrossDirs, collectHtmlFiles };
