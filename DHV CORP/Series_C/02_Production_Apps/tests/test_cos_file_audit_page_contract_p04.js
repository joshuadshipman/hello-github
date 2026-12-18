'use strict';

/**
 * COS-FILE-AUDIT-SERIES-C-PAGE-CONTRACT-04
 * Pass 4: Adversarial Persona & Multi-Turn Stress Tests for lib/page_contract.js
 *
 * Simulates Mirofish multi-turn adversarial caller/buyer artifacts leaking into
 * page-contract fields: interrupted speech, mid-sentence digit corrections,
 * EN/ES code-switching, noisy roadside audio, and SMB price objections.
 * Deterministic, zero-dependency, exits 0 on pass / 1 on failure.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const WORKSPACE = process.cwd();
const TARGET = path.join(WORKSPACE, 'DHV CORP', 'Series_C', '02_Production_Apps', 'lib', 'page_contract.js');

function readTarget() {
  assert.ok(fs.existsSync(TARGET), 'Target file must exist: ' + TARGET);
  const src = fs.readFileSync(TARGET, 'utf8');
  assert.ok(src.length > 0, 'Target file must be non-empty');
  return src;
}

function baseContract(overrides, mod) {
  return Object.assign({
    id: 'page-001',
    status: 'active',
    version: 1,
    pageType: 'service-city',
    canonicalPath: '/hvac/dallas-tx/',
    business: {
      name: 'Angel HVAC Co',
      url: 'https://example-hvac.com',
      phone: '(555) 123-4567'
    },
    service: {
      name: 'AC Repair',
      description: 'Same-day residential AC repair.'
    },
    location: {
      city: 'Dallas',
      region: 'TX',
      areaServed: ['Dallas', 'Plano']
    },
    content: {
      heroAnswer: 'Our certified technicians provide same-day AC repair across the Dallas metro area.',
      faqs: [
        { question: 'Do you offer same-day service?', answer: 'Yes, in most cases.' },
        { question: 'Do you serve Plano?', answer: 'Yes, Plano is in our coverage area.' }
      ],
      proofPoints: ['Licensed & insured', '24/7 dispatch']
    }
  }, overrides || {});
}

function run() {
  const src = readTarget();

  // 1. Zero-dep discipline preserved from prior passes.
  const requireMatches = src.match(/require\(['"]([^'"]+)['"]\)/g) || [];
  for (const req of requireMatches) {
    const mod = req.match(/require\(['"]([^'"]+)['"]\)/)[1];
    assert.ok(mod === 'fs' || mod === 'path' || mod.startsWith('.'), 'Unexpected external dependency: ' + mod);
  }

  // 2. Syntax check via node --check (deterministic, no behavioral execution).
  const { spawnSync } = require('child_process');
  const syntaxCheck = spawnSync(process.execPath, ['--check', TARGET], { encoding: 'utf8' });
  assert.strictEqual(syntaxCheck.status, 0, 'Target must pass node --check: ' + (syntaxCheck.stderr || ''));

  // 3. Pass 4 hardening functions must be present in source.
  assert.ok(/function sanitizeText\s*\(/.test(src), 'sanitizeText must be defined (ASR/noisy-audio hardening)');
  assert.ok(/function normalizePhone\s*\(/.test(src), 'normalizePhone must be defined (digit-correction hardening)');
  assert.ok(/function validatePriceRange\s*\(/.test(src), 'validatePriceRange must be defined (price-objection hardening)');

  // 4. Load the real module for behavioral adversarial-persona simulation.
  delete require.cache[require.resolve(TARGET)];
  const mod = require(TARGET);
  const { validatePageContract, buildJsonLd, compileStaticPage, sanitizeText, normalizePhone, validatePriceRange } = mod;

  // ---- Interrupted speech ----------------------------------------------------
  {
    const contract = baseContract({
      content: Object.assign({}, baseContract().content, {
        heroAnswer: 'We can fix your—   actually let me rephrase:    we repair AC units same day across Dallas.'
      })
    });
    const result = validatePageContract(contract);
    assert.strictEqual(result.valid, true, 'interrupted-speech heroAnswer should remain valid: ' + result.errors.join(', '));
    const html = compileStaticPage(contract);
    assert.ok(html.includes('actually let me rephrase'), 'sanitized interrupted-speech text must survive compilation');
  }

  // ---- Mid-sentence digit correction (phone) ---------------------------------
  {
    const contract = baseContract({
      business: Object.assign({}, baseContract().business, {
        phone: '555-123-4567 no wait it is 555-999-8888'
      })
    });
    const result = validatePageContract(contract);
    assert.strictEqual(result.valid, false, 'digit-corrected phone artifact must be rejected');
    assert.ok(result.errors.some((e) => e.includes('business.phone invalid')), 'must name the phone field as invalid');

    const clean = normalizePhone('(555) 123-4567');
    assert.strictEqual(clean.valid, true);
    assert.strictEqual(clean.normalized, '+15551234567');

    const ambiguous = normalizePhone('555-123-4567 / 555-999-8888');
    assert.strictEqual(ambiguous.valid, false, 'multi-candidate phone numbers must not silently resolve');
  }

  // ---- EN/ES code-switching ---------------------------------------------------
  {
    const contract = baseContract({
      content: Object.assign({}, baseContract().content, {
        heroAnswer: 'Reparamos su aire acondicionado hoy mismo — same day AC repair guaranteed in Dallas, TX.',
        faqs: [
          { question: '¿Ofrecen servicio el mismo día?', answer: 'Sí, same-day service está disponible.' },
          { question: 'Do you serve Plano?', answer: 'Sí, Plano is covered.' }
        ]
      })
    });
    const result = validatePageContract(contract);
    assert.strictEqual(result.valid, true, 'EN/ES code-switched content should validate: ' + result.errors.join(', '));
    const html = compileStaticPage(contract);
    assert.ok(html.includes('¿Ofrecen servicio el mismo día?'), 'Spanish characters must survive HTML compilation');
  }

  // ---- Noisy roadside audio artifacts ----------------------------------------
  {
    const noisy = '\x00\x07 our tech will arrive ##@@ within   2 hours \x1b   ';
    const clean = sanitizeText(noisy);
    assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(clean), 'control chars must be stripped');
    assert.strictEqual(clean, clean.trim());
    assert.ok(!/ {2,}/.test(clean), 'repeated whitespace must be collapsed');

    const huge = 'x'.repeat(5000);
    assert.ok(sanitizeText(huge).length <= 2000, 'runaway transcript length must be capped');
  }

  // ---- SMB price objections ---------------------------------------------------
  {
    assert.strictEqual(validatePriceRange("I can't pay 99, how about 20 bucks?").valid, false, 'objection dialogue must fail price validation');
    assert.strictEqual(validatePriceRange('$99-$149').valid, true, 'clean price range must pass');

    const contract = baseContract({
      service: Object.assign({}, baseContract().service, {
        priceRange: "look, $99 is too much, I'll do 40"
      })
    });
    const result = validatePageContract(contract);
    assert.strictEqual(result.valid, false, 'contract-level priceRange objection text must fail validation');
  }

  // ---- Path traversal / canonicalPath abuse -----------------------------------
  {
    const contract = baseContract({ canonicalPath: '/hvac/../../etc/passwd/' });
    const result = validatePageContract(contract);
    assert.strictEqual(result.valid, false, 'path-traversal canonicalPath must be rejected');
  }

  // ---- XSS / HTML-injection from adversarial free text ------------------------
  {
    const contract = baseContract({
      business: Object.assign({}, baseContract().business, { name: '<script>alert(1)</script> Angel HVAC' }),
      content: Object.assign({}, baseContract().content, {
        faqs: [
          { question: 'Pricing?', answer: '<img src=x onerror=alert(1)>Fair pricing.' },
          { question: 'Hours?', answer: 'We are open 24/7.' }
        ]
      })
    });
    const html = compileStaticPage(contract);
    assert.ok(!html.includes('<script>alert(1)</script>'), 'raw script tag must not appear unescaped');
    assert.ok(!html.includes('<img src=x onerror=alert(1)>'), 'raw onerror payload must not appear unescaped');
    assert.ok(html.includes('&lt;script&gt;'), 'injected markup must be HTML-escaped');
  }

  // ---- Malformed business.url --------------------------------------------------
  {
    const contract = baseContract({ business: Object.assign({}, baseContract().business, { url: 'not a url at all' }) });
    const result = validatePageContract(contract);
    assert.strictEqual(result.valid, false, 'malformed business.url must be rejected');
  }

  // ---- Cross-file seam: module called without a prior validation gate --------
  {
    const contract = baseContract({ content: { heroAnswer: 'too short', faqs: [] } });
    assert.throws(() => compileStaticPage(contract), /Page contract validation failed/, 'bad contract must raise a clear validation error, not an unrelated crash');

    const contract2 = baseContract();
    delete contract2.content.faqs;
    const jsonLd = buildJsonLd(contract2);
    const faqPage = jsonLd['@graph'].find((n) => n['@type'] === 'FAQPage');
    assert.deepStrictEqual(faqPage.mainEntity, [], 'buildJsonLd must degrade gracefully when faqs is missing');
  }

  // ---- Happy-path regression guard --------------------------------------------
  {
    const contract = baseContract();
    const result = validatePageContract(contract);
    assert.strictEqual(result.valid, true, result.errors.join(', '));
    const html = compileStaticPage(contract);
    assert.ok(html.startsWith('<!DOCTYPE html>'));
    assert.ok(html.includes('application/ld+json'));
    assert.ok(html.includes('tel:+15551234567'));
  }

  console.log('PASS: page_contract.js adversarial persona & multi-turn stress contract (Pass 4)');
  console.log('  - target: ' + TARGET);
  console.log('  - bytes: ' + src.length);
}

try {
  run();
  process.exit(0);
} catch (err) {
  console.error('FAIL:', err && err.message ? err.message : err);
  process.exit(1);
}
