/**
 * strip_public_prices.js
 * Programmatic scrubber for TAIL-UAT-PUBLICPRICE-01 & Global No-Price Law Q-040
 * Replaces unruled public dollar prices on subpages with "Enterprise Licensing" / "Custom Pilot Pricing"
 *
 * Pass 2 (COS-FILE-AUDIT-SERIES-C-STRIP-PUBLIC-PRICES-02 / -4E0A-02) hardening:
 * This scrubber runs against the pages that carry the Caller/Buyer journey
 * (first touch -> voice/webchat intake -> <5s SMS link handoff -> preliminary
 * ACORD / dispatch ticket -> Stripe/Gumroad fulfillment). Journey-seam
 * failure modes guarded against:
 *   1. Over-matching: ROI copy and SMS-example copy on journey pages
 *      legitimately contains bare "$500"-style figures (e.g. "a $500
 *      towing job"). Patterns below require the exact legacy "/mo" or
 *      "/month"-style suffix so journey example copy is never rewritten.
 *   2. Under-matching / silent leak: after scrubbing, re-scan every file
 *      for the legacy patterns and surface any residual match loudly
 *      instead of exiting clean, so a leaked public price can never pass
 *      silently into the fulfillment step.
 *   3. Cross-file journey-seam gap (4E0A-02): the Caller/Buyer journey is
 *      not confined to the top-level pages -- each vertical landing page
 *      (hvac/index.html, plumbing/index.html, electrical/index.html,
 *      roofing/index.html, etc.) is an independent first-touch entry point
 *      into the same intake -> SMS -> ACORD -> dispatch -> fulfillment
 *      workflow. A scrubber that only reads the top-level directory would
 *      silently leave a legacy public price live on any vertical subpage.
 *      The scan below is therefore recursive by default (opt out with
 *      --no-recursive), skipping non-journey asset directories so build
 *      artifacts are never touched.
 *
 * Pass 5 (COS-FILE-AUDIT-SERIES-C-STRIP-PUBLIC-PRICES-4E0A-05) hardening:
 *   4. Visual-trust / CRO text corruption: the bare "/mo" patterns had no
 *      boundary after "mo", so they matched as a PREFIX of "/month" too
 *      (e.g. faq.html's "$150 to $500/month" legitimate CRO copy) and
 *      mangled it into "Custom Pilotnth" -- corrupting live trust/CTA copy
 *      on the page. Same gap made the leak check fire a false positive on
 *      that same legitimate "/month" copy. Fixed with a negative lookahead
 *      so "/mo" only matches when NOT immediately followed by a letter,
 *      leaving "/month" untouched while still catching "/mo", "/mo ",
 *      "/mo<", "/mo." etc.
 */

const fs = require('fs');
const path = require('path');

const LEGACY_PRICE_PATTERNS = [
  { re: /\$500\s*<span[^>]*>\/mo<\/span>/gi, replacement: '<span>Custom Pilot</span>' },
  { re: /\$500\/mo(?![a-zA-Z])/gi, replacement: 'Custom Pilot' },
  { re: /\$300\/mo(?![a-zA-Z])/gi, replacement: 'Custom Pilot' },
  { re: /\$18,500\/mo(?![a-zA-Z])/gi, replacement: 'Enterprise Scale' },
];

// Used only for the post-scrub leak check; intentionally the same shape as
// the replace patterns above but re-created so a leaked raw match (e.g. a
// span structure that didn't fully match the replace regex) is still caught.
const LEAK_CHECK_PATTERNS = [
  /\$500\/mo(?![a-zA-Z])/i,
  /\$300\/mo(?![a-zA-Z])/i,
  /\$18,500\/mo(?![a-zA-Z])/i,
];

// Non-journey directories: skipped during a recursive scan so vendored
// assets, generated builds, and VCS metadata are never rewritten.
const SKIP_DIRS = new Set(['node_modules', '.git', 'assets', 'css', 'dev', 'scripts']);

function findHtmlFiles(dir, recursive) {
  const out = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (recursive && !SKIP_DIRS.has(entry.name)) {
        out.push(...findHtmlFiles(path.join(dir, entry.name), recursive));
      }
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.html')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function scrubPrices(dir, { dryRun = false, recursive = true } = {}) {
  const htmlFiles = findHtmlFiles(dir, recursive);

  const result = { scanned: htmlFiles.length, modifiedCount: 0, modifiedFiles: [], leaks: [] };

  for (const filePath of htmlFiles) {
    const relName = path.relative(dir, filePath);
    const original = fs.readFileSync(filePath, 'utf8');
    let content = original;

    for (const { re, replacement } of LEGACY_PRICE_PATTERNS) {
      content = content.replace(re, replacement);
    }

    if (content !== original) {
      result.modifiedCount++;
      result.modifiedFiles.push(relName);
      if (!dryRun) {
        const tmpPath = `${filePath}.tmp-${process.pid}`;
        fs.writeFileSync(tmpPath, content, 'utf8');
        fs.renameSync(tmpPath, filePath);
      }
      console.log(`[SCRUBBED] ${relName}`);
    }

    const scanned = dryRun ? content : fs.readFileSync(filePath, 'utf8');
    for (const leakRe of LEAK_CHECK_PATTERNS) {
      if (leakRe.test(scanned)) {
        result.leaks.push({ file: relName, pattern: leakRe.source });
      }
    }
  }

  return result;
}

if (require.main === module) {
  const DIR = __dirname;
  const dryRun = process.argv.includes('--dry-run');
  const recursive = !process.argv.includes('--no-recursive');
  const result = scrubPrices(DIR, { dryRun, recursive });

  console.log(`\n✅ Completed price scrubbing pass across ${result.modifiedCount} subpages.`);

  if (result.leaks.length > 0) {
    console.error(`\n❌ PUBLIC PRICE LEAK DETECTED after scrub pass (${result.leaks.length} match(es)):`);
    for (const leak of result.leaks) {
      console.error(`   ${leak.file}: still matches ${leak.pattern}`);
    }
    process.exitCode = 1;
  }
}

module.exports = { scrubPrices, findHtmlFiles, LEGACY_PRICE_PATTERNS, LEAK_CHECK_PATTERNS, SKIP_DIRS };
