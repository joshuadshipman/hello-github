#!/usr/bin/env node
'use strict';
/*
 * build_manifest.js — stage the deliverable archives and write fulfillment_manifest.json.
 *
 * Run this whenever a product archive changes. It copies each SKU's zip into _products/ (which
 * is served only through /api/download) and records its sha256 and size, so a swapped or
 * truncated archive is detectable rather than silently shipped.
 *
 * RELEASE IS A JUDGEMENT, NOT A DERIVED VALUE — but it is NOT STORED HERE ANY MORE.
 *
 *   Regression fixed 2026-08-18 (WKND-02): `released` used to be a hardcoded boolean literal in
 *   this file's SKUS table. That made every regeneration an opportunity to silently revert a
 *   hold. rate_limiter was held out-of-band when its Stripe payment link was deactivated on
 *   08-13; the 08-14T12:02Z regen wrote released:true straight back over it from this source,
 *   and the storefront went on selling a $29 button that could not take money for five days.
 *   The ruling now lives in release_state.json, which regeneration READS and never writes.
 *
 * Two independent conditions must BOTH hold before a SKU ships as released:
 *   1. a hand ruling of released:true in release_state.json, with evidence, and
 *   2. a live Stripe payment link, per the stripe_link_status.json snapshot written by
 *      stripe_link_status_gate.js.
 * Condition 2 is fail-closed: a dead, missing or mispriced link FORCE-HOLDS the SKU no matter
 * what the hand ruling says, and a missing or stale snapshot aborts the build rather than
 * guessing. A judgement can be wrong; a deactivated payment link is a fact.
 *
 * Usage:
 *   node build_manifest.js            # stage + write manifest
 *   node build_manifest.js --check    # verify staged files still match, write nothing (exit 1 on drift)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HERE = __dirname;
const SRC = path.resolve(HERE, '..', 'white_label_products');
const DEST = path.join(HERE, '_products');
const LINKS = path.join(HERE, 'stripe_links.json');
const RELEASE_STATE = path.join(HERE, 'release_state.json');
const LINK_STATUS = path.join(HERE, 'stripe_link_status.json');
const OUT = path.join(HERE, 'fulfillment_manifest.json');

const CHECK = process.argv.includes('--check');

/* How old the Stripe snapshot may be before this build refuses to trust it. */
const SNAPSHOT_MAX_AGE_HOURS = 24;

/*
 * sku -> the archive that actually contains the goods.
 * `file` is matched against the archive's real contents, never against its name: two zips here
 * have near-identical names and different payloads. NOTE: release state deliberately does NOT
 * appear in this table — see the header.
 */
const SKUS = {
  rate_limiter: { file: 'api_rate_limiter_middleware_v2.zip' },
  prompt_mastery: { file: 'prompt_engineering_mastery_pack.zip' },
  saas_starter: { file: 'micro_saas_starter_kit_v2.zip' },
  axirate_demo: { file: 'offline_transcript_audit_utility_v2.zip' },
  b2b_ai_workflow: { file: 'b2b_ai_workflow_v2.zip' },
  listing_truth_action: { file: 'listing_truth_action.zip' },
};

function sha256(file) {
  if (!fs.existsSync(file)) {
    throw new Error('sha256 target file does not exist: ' + file);
  }
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function readJson(file, what) {
  if (!fs.existsSync(file)) {
    const msg = 'FATAL: ' + what + ' missing: ' + file;
    console.error(msg);
    if (require.main === module) process.exit(2);
    throw new Error(msg);
  }
  try {
    const content = fs.readFileSync(file, 'utf8');
    return JSON.parse(content);
  } catch (err) {
    const msg = 'FATAL: ' + what + ' invalid JSON: ' + (err && err.message ? err.message : String(err));
    console.error(msg);
    if (require.main === module) process.exit(2);
    throw new Error(msg);
  }
}

/**
 * Resolve archive source location across fallback candidate directories.
 * Returns { srcPath, error }
 */
function resolveArchiveSource(fileName, baseDirs = []) {
  if (!fileName || typeof fileName !== 'string') {
    return { srcPath: null, error: 'no archive file specified' };
  }

  const candidates = [
    ...baseDirs,
    SRC,
    DEST,
    path.resolve(HERE, '_products'),
    path.resolve(HERE, '..', '..', '..', '..', 'production', 'white_label_store', '_products'),
    path.resolve(HERE, '..', '..', '..', '..', 'production', 'white_label_products'),
    path.resolve(HERE, '..', '..', '..', 'Series_D', '02_Product_Packs', 'white_label_products')
  ];

  for (const dir of candidates) {
    if (!dir) continue;
    const candidate = path.isAbsolute(fileName) ? fileName : path.join(dir, fileName);
    if (fs.existsSync(candidate)) {
      try {
        const stat = fs.statSync(candidate);
        if (stat.size === 0) {
          return { srcPath: null, error: 'archive is 0 bytes — refusing to stage an empty deliverable' };
        }
        return { srcPath: candidate, error: null };
      } catch (e) {
        // Continue searching
      }
    }
  }

  return { srcPath: null, error: 'archive missing on disk: ' + fileName };
}

/**
 * Compute snapshot age in hours.
 */
function computeSnapshotAgeHours(checkedAt, nowMs = Date.now()) {
  if (!checkedAt) return NaN;
  const parsed = Date.parse(checkedAt);
  if (!Number.isFinite(parsed)) return NaN;
  return (nowMs - parsed) / 3.6e6;
}

/**
 * Validate snapshot freshness and validity.
 */
function validateSnapshotAge(ageHours, maxAgeHours = SNAPSHOT_MAX_AGE_HOURS) {
  if (!Number.isFinite(ageHours)) {
    return { valid: false, error: 'stripe_link_status.json has no readable checked_at. Re-run stripe_link_status_gate.js.' };
  }
  if (ageHours < -1) {
    return { valid: false, error: 'Stripe link snapshot checked_at is in the future (' + ageHours.toFixed(1) + 'h ahead). Check system clock.' };
  }
  if (ageHours > maxAgeHours) {
    return {
      valid: false,
      error: 'Stripe link snapshot is ' + ageHours.toFixed(1) + 'h old (max ' + maxAgeHours
        + 'h). Refusing to publish release flags against stale link state — run: node stripe_link_status_gate.js'
    };
  }
  return { valid: true, error: null };
}

/*
 * The live-link half of the release decision. Returns a per-SKU verdict derived ONLY from the
 * snapshot, so this stays fail-closed and offline.
 */
function linkVerdicts(status, links) {
  const out = {};
  if (!links || typeof links !== 'object') return out;
  const statusSkus = (status && typeof status === 'object' && status.skus) ? status.skus : {};

  for (const sku of Object.keys(links)) {
    const s = statusSkus[sku];
    if (!s) { out[sku] = 'no Stripe status recorded for this SKU — re-run stripe_link_status_gate.js'; continue; }
    if (!s.link_exists) { out[sku] = 'Stripe payment link ' + (s.url || '(no url)') + ' does not exist in the account'; continue; }
    if (!s.link_active) { out[sku] = 'Stripe payment link ' + (s.link_id || '(no link_id)') + ' is active=false — the buy button cannot take money'; continue; }
    if (!s.price_active) { out[sku] = 'Stripe price is not active'; continue; }
    if (s.price_usd !== s.advertised_usd) { out[sku] = 'we advertise $' + s.advertised_usd + ' but Stripe charges $' + s.price_usd; continue; }
    if (!s.product_active) { out[sku] = 'Stripe product is not active'; continue; }
    out[sku] = null; // payable
  }
  return out;
}

/**
 * Programmatic manifest builder for tests and CLI.
 */
function buildManifest(opts = {}) {
  const isCheck = opts.check !== undefined ? opts.check : CHECK;
  const destDir = opts.destDir || DEST;
  const outPath = opts.outPath || OUT;
  const maxAge = opts.snapshotMaxAgeHours || SNAPSHOT_MAX_AGE_HOURS;
  const nowMs = opts.nowMs !== undefined ? opts.nowMs : Date.now();
  const skuTable = opts.skus || SKUS;

  const links = opts.links || readJson(opts.linksPath || LINKS, 'stripe_links.json');
  const releaseState = opts.releaseState || readJson(opts.releaseStatePath || RELEASE_STATE, 'release_state.json (the release-ruling authority)');
  const status = opts.status || readJson(opts.linkStatusPath || LINK_STATUS, 'stripe_link_status.json (run: node stripe_link_status_gate.js)');

  const ageHours = computeSnapshotAgeHours(status && status.checked_at, nowMs);
  const ageValidation = validateSnapshotAge(ageHours, maxAge);
  if (!ageValidation.valid) {
    const msg = 'FATAL: ' + ageValidation.error;
    if (opts.throwOnStale) throw new Error(msg);
    console.error(msg);
    if (require.main === module) process.exit(2);
    throw new Error(msg);
  }

  const verdicts = linkVerdicts(status, links);
  if (!isCheck) fs.mkdirSync(destDir, { recursive: true });

  const skus = {};
  const excluded = [];
  const forced = [];
  let drift = 0;

  for (const [sku, def] of Object.entries(skuTable)) {
    const link = links[sku];
    if (!link) {
      excluded.push({ sku, why: 'no entry in stripe_links.json — cannot bind a price to it' });
      continue;
    }
    if (!link.price_id || !/^price_/.test(link.price_id)) {
      excluded.push({ sku, why: 'missing or malformed price_id in stripe_links.json: expected price_ prefix' });
      continue;
    }

    const resolved = resolveArchiveSource(def.file, opts.searchDirs || [SRC, DEST]);
    if (!resolved.srcPath) {
      excluded.push({ sku, why: resolved.error });
      continue;
    }
    const src = resolved.srcPath;

    const ruling = (releaseState.skus || {})[sku];
    if (!ruling) {
      excluded.push({ sku, why: 'no release ruling in release_state.json — a SKU with no ruling is never published' });
      continue;
    }

    const dst = path.join(destDir, path.basename(def.file));
    const hash = sha256(src);
    const size = fs.statSync(src).size;

    if (isCheck) {
      if (!fs.existsSync(dst)) {
        if (!opts.silent) console.log('DRIFT ' + sku + ': not staged');
        drift++;
      } else if (sha256(dst) !== hash) {
        if (!opts.silent) console.log('DRIFT ' + sku + ': staged copy differs from source');
        drift++;
      }
    } else {
      if (src !== dst) {
        fs.copyFileSync(src, dst);
      }
    }

    // Fail-closed: a dead link overrides a released ruling; it can never create one.
    const linkProblem = verdicts[sku];
    const released = ruling.released === true && !linkProblem;
    if (ruling.released === true && linkProblem) forced.push({ sku, why: linkProblem });

    const heldReason = linkProblem
      ? ('LINK NOT PAYABLE: ' + linkProblem + (ruling.held_reason ? ' | ruling: ' + ruling.held_reason : ''))
      : (ruling.held_reason || 'held by release_state.json with no reason recorded');

    skus[sku] = {
      name: link.name,
      price_usd: link.price_usd,
      price_id: link.price_id,
      product_id: link.product_id,
      payment_link: link.url,
      file: def.file,
      sha256: hash,
      bytes: size,
      released,
      ...(released
        ? { evidence: ruling.evidence, ruled_on: ruling.ruled_on }
        : { held_reason: heldReason, ruled_on: ruling.ruled_on }),
    };
  }

  // Any priced link with no SKU definition is money that could be taken with nothing staged.
  for (const key of Object.keys(links)) {
    if (!skuTable[key]) excluded.push({ sku: key, why: 'live price with no fulfillment definition in build_manifest.js' });
  }

  const manifest = {
    generated: new Date(nowMs).toISOString(),
    note: 'Written by build_manifest.js. Do not hand-edit — rebuild it. Release rulings live in '
      + 'release_state.json; live-link facts come from stripe_link_status.json.',
    release_state_source: 'release_state.json',
    link_status_checked_at: status.checked_at,
    skus,
    excluded,
  };

  if (!isCheck && outPath) {
    fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n');
  }

  return {
    manifest,
    skus,
    excluded,
    forced,
    drift,
    status,
    ageHours,
    isCheck,
  };
}

function main() {
  const result = buildManifest();
  const { skus, excluded, forced, drift, status, ageHours, isCheck } = result;

  const rel = Object.entries(skus).filter(([, s]) => s.released);
  const held = Object.entries(skus).filter(([, s]) => !s.released);

  console.log((isCheck ? 'CHECK' : 'BUILD') + ' — ' + Object.keys(skus).length + ' SKUs staged');
  console.log('  link status from ' + status.checked_at + ' (' + ageHours.toFixed(1) + 'h old)');
  console.log('  RELEASED (' + rel.length + '): ' + (rel.map(([k]) => k).join(', ') || 'none'));
  console.log('  HELD     (' + held.length + '): ' + (held.map(([k]) => k).join(', ') || 'none'));
  for (const [k, s] of held) console.log('    - ' + k + ' $' + s.price_usd + ': ' + s.held_reason.split('.')[0] + '.');
  if (forced.length) {
    console.log('  FORCE-HELD despite a released ruling (' + forced.length + '):');
    for (const f of forced) console.log('    - ' + f.sku + ': ' + f.why);
  }
  if (excluded.length) {
    console.log('  EXCLUDED (' + excluded.length + '):');
    for (const e of excluded) console.log('    - ' + e.sku + ': ' + e.why);
  }

  if (isCheck && drift) {
    console.log('\n' + drift + ' drift finding(s).');
    process.exit(1);
  }
}

module.exports = {
  SKUS,
  SNAPSHOT_MAX_AGE_HOURS,
  sha256,
  readJson,
  resolveArchiveSource,
  computeSnapshotAgeHours,
  validateSnapshotAge,
  linkVerdicts,
  buildManifest,
  main,
};

if (require.main === module) {
  main();
}
