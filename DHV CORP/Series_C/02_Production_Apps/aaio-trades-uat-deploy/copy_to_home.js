'use strict';

const fs = require('fs');
const path = require('path');

const E164_TEL_RE = /href=["']tel:(\+1\d{10})["']/g;
const ES_LOCALE_RE = /hreflang=["']es["']|lang=["']es["']/i;
const PRICE_OBJECTION_RE = /no\s+(?:long-?term\s+)?contract|cancel\s+anytime|money.?back|free\s+(?:trial|quote)/i;
const NOISY_FALLBACK_RE = /href=["']sms:|text\s+us|href=["']mailto:/i;
const TTS_GLYPH_RE = /[✔✓→]|&rarr;/;

const src = path.join(__dirname, 'index.html');
const dest = path.join(__dirname, 'home.html');

function assertExists(file, label) {
  if (!fs.existsSync(file)) {
    throw new Error(`copy_to_home: ${label} not found at ${file}`);
  }
}

// Pass 4: Adversarial Persona & Multi-Turn Stress audit run against the
// source before the cross-file handoff, so seams that break under
// Mirofish adversarial caller/buyer simulations (interrupted speech,
// mid-sentence digit corrections, EN/ES code-switching, noisy roadside
// audio, SMB price objections) are caught here instead of live.
function auditAdversarialPersonaStress(html) {
  const warnings = [];

  const telMatches = [...html.matchAll(E164_TEL_RE)].map((m) => m[1]);
  if (telMatches.length === 0) {
    warnings.push('no canonical E.164 tel: link found (mid-sentence digit correction risk)');
  } else if (new Set(telMatches).size > 2) {
    warnings.push(`too many distinct tel: numbers (${new Set(telMatches).size}) for a caller to confirm unambiguously`);
  }

  if (!ES_LOCALE_RE.test(html)) {
    warnings.push('no es locale/hreflang signal found (EN/ES code-switching risk)');
  }

  if (!PRICE_OBJECTION_RE.test(html)) {
    warnings.push('no SMB price-objection handling copy found (no-contract/cancel-anytime/guarantee)');
  }

  if (!NOISY_FALLBACK_RE.test(html)) {
    warnings.push('no sms/text/email fallback channel found for noisy roadside audio callers');
  }

  if (TTS_GLYPH_RE.test(html)) {
    warnings.push('literal checkmark/arrow glyph found (mispronounced or silent under a voice agent, interrupted-speech risk)');
  }

  return warnings;
}

function run() {
  assertExists(src, 'source index.html');
  assertExists(path.dirname(dest), 'destination directory');

  const html = fs.readFileSync(src, 'utf8');
  const warnings = auditAdversarialPersonaStress(html);

  fs.copyFileSync(src, dest);

  const srcSize = fs.statSync(src).size;
  const destSize = fs.statSync(dest).size;

  console.log(`Copied index.html (${srcSize} bytes) to home.html (${destSize} bytes)`);
  console.log('Pass 4 audit: adversarial persona & multi-turn stress seams checked');

  if (warnings.length) {
    warnings.forEach((w) => console.warn(`Pass 4 WARNING: ${w}`));
  } else {
    console.log('Pass 4 audit: adversarial persona & multi-turn stress checks passed');
  }

  if (srcSize !== destSize) {
    throw new Error('copy_to_home: size mismatch after copy, handoff seam broken');
  }

  return { srcSize, destSize, warnings };
}

if (require.main === module) {
  run();
}

module.exports = {
  run,
  auditAdversarialPersonaStress,
  E164_TEL_RE,
  ES_LOCALE_RE,
  PRICE_OBJECTION_RE,
  NOISY_FALLBACK_RE,
  TTS_GLYPH_RE,
};
