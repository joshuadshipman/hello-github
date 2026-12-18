/**
 * COS-FILE-AUDIT-SERIES-C-STRIP-PUBLIC-PRICES-02
 * Pass 2: End-to-End Customer Journey validation for strip_public_prices.js
 *
 * Journey under test:
 *   first touch -> voice/webchat intake -> SMS link handoff ->
 *   preliminary ACORD/dispatch ticket -> Stripe/Gumroad fulfillment
 *
 * This runs the real scrubber against synthetic fixtures (never against
 * the live site) and asserts the two failure modes an audit of this file
 * must rule out: over-matching legitimate journey copy, and silently
 * leaving a legacy public price unscrubbed.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const { scrubPrices, LEGACY_PRICE_PATTERNS } = require('../strip_public_prices.js');

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failures++;
    console.error(`[FAIL] ${name}`);
    console.error(`       ${err.message}`);
  }
}

function makeFixtureDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'strip-public-prices-p02-'));

  // Legacy unruled public price (must be scrubbed) - mirrors a pre-Q-040
  // enterprise tier shown on a buyer-facing subpage.
  fs.writeFileSync(
    path.join(dir, 'legacy_pricing.html'),
    '<div class="tier">$500<span>/mo</span></div><p>$18,500/mo enterprise plan</p>',
    'utf8'
  );

  // Journey SMS-handoff example copy: a real dispatch estimate quoted back
  // to the caller/buyer. Must NOT be touched - it is a job estimate, not a
  // public SaaS price, and corrupting it would break the intake->SMS seam.
  fs.writeFileSync(
    path.join(dir, 'electrical_journey.html'),
    '<p>Ready to send the courtesy text ($1,950 - $3,400 est. + photos)?</p>' +
      '<p>One missed $500 emergency call pays for AgentAngel for 1 month.</p>',
    'utf8'
  );

  // Live Stripe/Gumroad fulfillment tier disclosure (FTC ROSCA consent
  // copy). Must NOT be touched - these are the real, ruled, disclosed
  // checkout prices the buyer journey ends at.
  fs.writeFileSync(
    path.join(dir, 'pricing_checkout.html'),
    '<h3 class="tier-name">$99/mo Starter After-Hours</h3>' +
      '<div class="tier-price">$99<span>/mo</span></div>' +
      '<p>$0.00 is charged today during your 14-day pilot ($99/mo, $199/mo, $499/mo, or $100/mo).</p>',
    'utf8'
  );

  return dir;
}

check('scrubs the legacy unruled public price patterns', () => {
  const dir = makeFixtureDir();
  const result = scrubPrices(dir);
  const content = fs.readFileSync(path.join(dir, 'legacy_pricing.html'), 'utf8');
  assert.ok(!content.includes('$500'), 'legacy $500/mo must be scrubbed');
  assert.ok(!content.includes('$18,500/mo'), 'legacy $18,500/mo must be scrubbed');
  assert.ok(content.includes('Custom Pilot'), 'expected Custom Pilot replacement');
  assert.ok(content.includes('Enterprise Scale'), 'expected Enterprise Scale replacement');
  assert.strictEqual(result.modifiedFiles.includes('legacy_pricing.html'), true);
  assert.strictEqual(result.leaks.length, 0, 'no leaks should remain after scrubbing');
});

check('does not corrupt the voice/SMS intake-handoff journey estimate copy', () => {
  const dir = makeFixtureDir();
  scrubPrices(dir);
  const content = fs.readFileSync(path.join(dir, 'electrical_journey.html'), 'utf8');
  assert.ok(content.includes('$1,950 - $3,400 est.'), 'dispatch estimate range must survive the scrub pass');
  assert.ok(content.includes('$500 emergency call'), 'bare ROI example price must survive the scrub pass');
});

check('does not corrupt the live Stripe/Gumroad fulfillment pricing disclosure', () => {
  const dir = makeFixtureDir();
  scrubPrices(dir);
  const content = fs.readFileSync(path.join(dir, 'pricing_checkout.html'), 'utf8');
  assert.ok(content.includes('$99/mo Starter After-Hours'), 'real checkout tier must survive the scrub pass');
  assert.ok(content.includes('$499/mo'), 'real checkout tier must survive the scrub pass');
  assert.ok(content.includes('$0.00 is charged today'), 'ROSCA disclosure copy must survive the scrub pass');
});

check('is idempotent: a second pass makes no further changes', () => {
  const dir = makeFixtureDir();
  scrubPrices(dir);
  const second = scrubPrices(dir);
  assert.strictEqual(second.modifiedCount, 0, 'second pass over already-scrubbed files must be a no-op');
  assert.strictEqual(second.leaks.length, 0);
});

check('dry-run mode reports changes without writing to disk', () => {
  const dir = makeFixtureDir();
  const before = fs.readFileSync(path.join(dir, 'legacy_pricing.html'), 'utf8');
  const result = scrubPrices(dir, { dryRun: true });
  const after = fs.readFileSync(path.join(dir, 'legacy_pricing.html'), 'utf8');
  assert.strictEqual(before, after, 'dry-run must not mutate files on disk');
  assert.ok(result.modifiedFiles.includes('legacy_pricing.html'), 'dry-run must still report what it would change');
});

check('surfaces a residual public-price leak instead of passing silently', () => {
  const dir = makeFixtureDir();
  // Simulate a scrubber regression: a legacy price pattern the replace
  // rules no longer catch (e.g. unexpected markup around the figure).
  fs.writeFileSync(path.join(dir, 'regressed.html'), '<b>$300/mo</b> legacy tier, untouched by replace rules', 'utf8');
  // Simulate a scrubber regression by disabling the replace rules so the
  // post-scrub leak check is exercised against a page that still contains
  // a legacy price after the "scrub" step runs.
  const savedPatterns = LEGACY_PRICE_PATTERNS.splice(0, LEGACY_PRICE_PATTERNS.length);
  let result;
  try {
    result = scrubPrices(dir);
  } finally {
    LEGACY_PRICE_PATTERNS.push(...savedPatterns);
  }
  assert.ok(result.leaks.length > 0, 'a residual legacy price must be reported as a leak, never dropped silently');
  assert.ok(result.leaks.some(l => l.file === 'regressed.html'));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed.`);
  process.exit(1);
} else {
  console.log('\nAll COS-FILE-AUDIT-SERIES-C-STRIP-PUBLIC-PRICES-02 checks passed.');
  process.exit(0);
}
