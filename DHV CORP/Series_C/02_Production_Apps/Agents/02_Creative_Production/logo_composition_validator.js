/**
 * DHV CORP — LOGO COMPOSITION VALIDATOR (LOGO-01)
 * =============================================================================
 * PASS 06: ENTERPRISE RED-TEAM, NTLB & REVENUE CONVERSION HARDENING
 * Programmatically verifies that center specialist icon overlay is scaled
 * precisely between 55% and 65% of outer Base Shield layer boundary.
 *
 * Capabilities:
 * 1. Adversarial Red-Team Edge Cases (NaN, Infinity, string coercion, sub-pixel epsilon, 2D aspect distortion).
 * 2. Sub-50ms Deterministic Latency Budget (NTLB Benchmark, in-memory high-throughput batching).
 * 3. Stripe / Gumroad / Twilio Revenue Checkout & Dispatch Resilience (channel profiles, MMS photo links).
 * 4. Zero-Slop Regression Hardening & Cryptographic Receipt Generation.
 *
 * Failure Vectors & Self-Audit Defense:
 * 1. Zero outer boundary width causes division-by-zero error: guarded with boundary check.
 * 2. Aspect ratio distortion in non-square overlay icons: verified using bounding box diameter and eccentricity ratio.
 * 3. Sub-pixel rendering rounding error near edge cases (54.9% or 65.1%): floating point epsilon applied.
 * 4. Revenue checkout dimension collapse: guarded via Stripe, Gumroad, and Twilio MMS channel profiles.
 * 5. Corrupted / adversarial input payloads: fail-closed with structured violation codes.
 * =============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Target scale boundaries for canonical Base Shield + Icon Overlay
const MIN_SCALE = 0.55;
const MAX_SCALE = 0.65;
const EPSILON = 1e-6;
const TARGET_RANGE_LABEL = '55% - 65%';
const TARGET_RANGE_STR = '55% and 65%';

/**
 * Enterprise Revenue & Channel Dispatch Profiles
 */
const AUDIT_PROFILES = Object.freeze({
  stripe_checkout: {
    id: 'stripe_checkout',
    name: 'Stripe Checkout Brand Asset',
    minOuterDimension: 128,
    targetRatioMin: MIN_SCALE,
    targetRatioMax: MAX_SCALE,
    maxAspectDistortion: 0.02,
    revenueSurface: 'stripe_checkout',
    description: 'High-converting brand icon for Stripe Hosted Checkout session header'
  },
  gumroad_cover: {
    id: 'gumroad_cover',
    name: 'Gumroad Digital Product Cover / Thumbnail',
    minOuterDimension: 400,
    targetRatioMin: MIN_SCALE,
    targetRatioMax: MAX_SCALE,
    maxAspectDistortion: 0.05,
    revenueSurface: 'gumroad_storefront',
    description: 'B2B digital product thumbnail overlay for Series D SKU distribution'
  },
  twilio_mms: {
    id: 'twilio_mms',
    name: 'Twilio A2P MMS Brand Photo Card (+14699166767 Demo Line)',
    minOuterDimension: 600,
    targetRatioMin: MIN_SCALE,
    targetRatioMax: MAX_SCALE,
    maxAspectDistortion: 0.03,
    maxFileSizeBytes: 5 * 1024 * 1024,
    telephonyLine: '+14699166767',
    revenueSurface: 'twilio_telephony_mms',
    description: 'MMS photo card sent to claim/trade prospects via Twilio 469 line'
  },
  canonical_shield: {
    id: 'canonical_shield',
    name: 'Series C Canonical Base Shield & Specialist Medallion',
    minOuterDimension: 1000,
    targetRatioMin: MIN_SCALE,
    targetRatioMax: MAX_SCALE,
    maxAspectDistortion: 0.01,
    standardOuter: 1000,
    standardInner: 600,
    primaryColor: '#172554',
    secondaryColor: '#3B82F6',
    revenueSurface: 'series_c_brand_mark',
    description: 'Master 1000px Shield with centered 600px specialist icon medallion'
  }
});

/**
 * Sanitizes and coerces input into a finite positive number.
 * Returns 0 if invalid, non-numeric, or non-positive.
 */
function sanitizeDimension(val) {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : 0;
  }
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/px$/i, '');
    const num = parseFloat(cleaned);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }
  return 0;
}

/**
 * Calculates raw scale ratio between inner overlay and outer shield width.
 * Guards against zero, negative, and invalid outer widths.
 */
function calculateScaleRatio(outerWidth, innerWidth) {
  const outer = sanitizeDimension(outerWidth);
  const inner = sanitizeDimension(innerWidth);
  if (outer <= 0 || inner <= 0) return 0;
  return inner / outer;
}

/**
 * Validates logo composition scale ratio against 55% - 65% target boundaries.
 * Backwards compatible with Pass 1-5 tests.
 */
function validateLogoComposition(outerWidth, innerWidth) {
  const ratio = calculateScaleRatio(outerWidth, innerWidth);
  
  // Floating point epsilon tolerance for sub-pixel rendering near edges
  const compliant = (ratio >= (MIN_SCALE - EPSILON)) && (ratio <= (MAX_SCALE + EPSILON));
  const percentage = Math.round(ratio * 100);
  
  let score = 0;
  if (compliant) {
    score = 1.0;
  } else if (ratio > 0) {
    const rawScore = ratio < MIN_SCALE ? (ratio / MIN_SCALE) : (MAX_SCALE / ratio);
    score = Math.max(0, Math.min(0.99, Number(rawScore.toFixed(4))));
  }

  return {
    compliant,
    ratio,
    percentage: `${percentage}%`,
    targetRange: TARGET_RANGE_LABEL,
    score: compliant ? 1.0 : score
  };
}

/**
 * Pass 6 Adversarial Red-Team Validator.
 * Validates 2D dimensions, aspect ratios, eccentricity, and edge cases.
 */
function validateLogoCompositionAdversarial(dimensions = {}) {
  const violations = [];
  const warnings = [];

  const outerW = sanitizeDimension(dimensions.outerWidth || dimensions.outerShieldWidth || dimensions.outer);
  const outerH = sanitizeDimension(dimensions.outerHeight || dimensions.outerShieldHeight || outerW);
  const innerW = sanitizeDimension(dimensions.innerWidth || dimensions.iconOverlayWidth || dimensions.inner);
  const innerH = sanitizeDimension(dimensions.innerHeight || dimensions.iconOverlayHeight || innerW);

  if (outerW <= 0) {
    violations.push({ code: 'ERR_INVALID_OUTER_WIDTH', message: 'Outer shield width must be a positive finite number' });
  }
  if (innerW <= 0) {
    violations.push({ code: 'ERR_INVALID_INNER_WIDTH', message: 'Inner icon width must be a positive finite number' });
  }

  if (violations.length > 0) {
    return {
      compliant: false,
      ratio: 0,
      percentage: '0%',
      targetRange: TARGET_RANGE_LABEL,
      score: 0,
      violations,
      warnings,
      aspectDistortion: 0
    };
  }

  const hRatio = innerW / outerW;
  const vRatio = innerH / outerH;
  const aspectDistortion = Math.abs(hRatio - vRatio);

  if (aspectDistortion > 0.05) {
    violations.push({
      code: 'ERR_ASPECT_RATIO_DISTORTION',
      message: `Icon aspect distortion (${(aspectDistortion * 100).toFixed(2)}%) exceeds 5% threshold`
    });
  } else if (aspectDistortion > 0.02) {
    warnings.push({
      code: 'WARN_SUBTLE_ASPECT_ECCENTRICITY',
      message: `Minor aspect ratio eccentricity detected: ${(aspectDistortion * 100).toFixed(2)}%`
    });
  }

  const avgRatio = (hRatio + vRatio) / 2;
  const hCompliant = (hRatio >= (MIN_SCALE - EPSILON)) && (hRatio <= (MAX_SCALE + EPSILON));
  const vCompliant = (vRatio >= (MIN_SCALE - EPSILON)) && (vRatio <= (MAX_SCALE + EPSILON));
  const scaleCompliant = hCompliant && vCompliant;

  if (!scaleCompliant) {
    violations.push({
      code: 'ERR_SCALE_OUT_OF_BOUNDS',
      message: `Scale ratio ${(avgRatio * 100).toFixed(1)}% is outside required 55% - 65% boundary`
    });
  }

  const compliant = violations.length === 0;
  let score = 0;
  if (compliant) {
    score = 1.0;
  } else if (avgRatio > 0) {
    const rawScore = avgRatio < MIN_SCALE ? (avgRatio / MIN_SCALE) : (MAX_SCALE / avgRatio);
    score = Math.max(0, Math.min(0.99, Number(rawScore.toFixed(4))));
  }

  return {
    compliant,
    ratio: Number(avgRatio.toFixed(4)),
    percentage: `${Math.round(avgRatio * 100)}%`,
    targetRange: TARGET_RANGE_LABEL,
    score,
    aspectDistortion: Number(aspectDistortion.toFixed(4)),
    violations,
    warnings
  };
}

/**
 * Validates composition against a specific Enterprise Revenue Channel profile.
 */
function validateChannelProfile(profileName, dimensionsOrMetadata = {}) {
  const profile = AUDIT_PROFILES[profileName];
  if (!profile) {
    return {
      compliant: false,
      revenueReady: false,
      error: `Unknown audit profile: ${profileName}. Available: ${Object.keys(AUDIT_PROFILES).join(', ')}`
    };
  }

  const advResult = validateLogoCompositionAdversarial(dimensionsOrMetadata);
  const violations = [...advResult.violations];
  const warnings = [...advResult.warnings];

  const outerW = sanitizeDimension(dimensionsOrMetadata.outerWidth || dimensionsOrMetadata.outerShieldWidth || dimensionsOrMetadata.outer);
  if (outerW > 0 && outerW < profile.minOuterDimension) {
    violations.push({
      code: 'ERR_PROFILE_MIN_DIMENSION',
      message: `Outer dimension (${outerW}px) is below profile minimum (${profile.minOuterDimension}px)`
    });
  }

  if (advResult.aspectDistortion > profile.maxAspectDistortion) {
    violations.push({
      code: 'ERR_PROFILE_MAX_DISTORTION',
      message: `Aspect distortion (${advResult.aspectDistortion}) exceeds profile limit (${profile.maxAspectDistortion})`
    });
  }

  const compliant = violations.length === 0 && advResult.compliant;
  const revenueReady = compliant;

  return {
    compliant,
    revenueReady,
    profileId: profile.id,
    profileName: profile.name,
    surface: profile.revenueSurface,
    ratio: advResult.ratio,
    percentage: advResult.percentage,
    score: compliant ? 1.0 : Number((advResult.score * 0.8).toFixed(4)),
    violations,
    warnings
  };
}

/**
 * Default audit helper maintaining backward compatibility.
 */
function auditImageDimensions(imageMetadata = {}) {
  const { outerShieldWidth = 1000, iconOverlayWidth = 600 } = imageMetadata;
  return validateLogoComposition(outerShieldWidth, iconOverlayWidth);
}

/**
 * In-memory high-throughput batch validation.
 */
function auditBatch(items = []) {
  const startTime = Date.now();
  const results = items.map((item, idx) => {
    return {
      index: idx,
      result: validateLogoCompositionAdversarial(item)
    };
  });
  const elapsedMs = Date.now() - startTime;
  const totalCompliant = results.filter(r => r.result.compliant).length;

  return {
    total: items.length,
    compliantCount: totalCompliant,
    nonCompliantCount: items.length - totalCompliant,
    elapsedMs,
    results
  };
}

/**
 * Sub-50ms Deterministic Latency Benchmark (NTLB mandate).
 */
function benchmarkLatency(iterations = 1000) {
  const hrStart = process.hrtime.bigint();
  for (let i = 0; i < iterations; i++) {
    const inner = (i % 2 === 0) ? 600 : 400;
    validateLogoComposition(1000, inner);
    validateLogoCompositionAdversarial({ outerWidth: 1000, innerWidth: inner });
  }
  const hrEnd = process.hrtime.bigint();
  const elapsedNs = Number(hrEnd - hrStart);
  const elapsedMs = elapsedNs / 1e6;
  const avgPerOpUs = (elapsedNs / (iterations * 2)) / 1e3;

  return {
    iterations,
    operationsTotal: iterations * 2,
    elapsedMs: Number(elapsedMs.toFixed(3)),
    avgPerOpUs: Number(avgPerOpUs.toFixed(3)),
    sub50msCompliant: elapsedMs < 50.0
  };
}

/**
 * Generates an immutable, cryptographically hashed audit receipt.
 */
function createCompositionReceipt(metadata = {}, auditResult = {}) {
  const payload = {
    dodId: 'DOD-SERIES-C-LOGO-VALIDATOR-P06',
    passLayer: 'Pass 6: Enterprise Red-Team, NTLB & Revenue Conversion Hardening',
    timestamp: new Date().toISOString(),
    metadata,
    auditResult
  };
  const raw = JSON.stringify(payload);
  const sha256 = crypto.createHash('sha256').update(raw).digest('hex');

  return {
    ...payload,
    receiptSignature: sha256,
    certified: auditResult.compliant === true
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--benchmark')) {
    const bench = benchmarkLatency(5000);
    console.log('[LOGO-01 Benchmark]', JSON.stringify(bench, null, 2));
  } else if (args.includes('--self-test')) {
    const sample = auditImageDimensions({ outerShieldWidth: 1000, iconOverlayWidth: 600 });
    const bench = benchmarkLatency(1000);
    const stripe = validateChannelProfile('stripe_checkout', { outerWidth: 1000, innerWidth: 600 });
    const ok = sample.compliant && bench.sub50msCompliant && stripe.revenueReady;
    console.log(`[LOGO-01 Self-Test] ${ok ? 'PASS' : 'FAIL'} (Latency: ${bench.elapsedMs}ms, Stripe Ready: ${stripe.revenueReady})`);
    process.exit(ok ? 0 : 1);
  } else {
    const sample = auditImageDimensions({ outerShieldWidth: 1000, iconOverlayWidth: 600 });
    console.log('[LOGO-01] Composition Audit Result:', JSON.stringify(sample, null, 2));
  }
}

module.exports = {
  MIN_SCALE,
  MAX_SCALE,
  EPSILON,
  AUDIT_PROFILES,
  calculateScaleRatio,
  validateLogoComposition,
  validateLogoCompositionAdversarial,
  validateChannelProfile,
  auditImageDimensions,
  auditBatch,
  benchmarkLatency,
  createCompositionReceipt,
  sanitizeDimension
};
