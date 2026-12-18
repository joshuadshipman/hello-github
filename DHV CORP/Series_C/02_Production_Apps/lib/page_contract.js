/**
 * OpenSEO Page Contract & Static HTML / JSON-LD Compiler
 * ========================================================
 * Implements the OpenSEO architectural law:
 *   - OpenSEO / DataForSEO is an UPSTREAM research layer only (never in client JS or runtime)
 *   - Produces a compact, versioned PageContract JSON
 *   - Compiles static, SEO/AEO-optimized HTML + schema-matched JSON-LD + llms.txt entry
 *
 * Pass 4 hardening (adversarial persona / multi-turn stress):
 * Contract field values can originate from live call/voice journeys (Mirofish
 * caller/buyer simulations) upstream of this compiler. Those transcripts can
 * carry interrupted speech, mid-sentence digit corrections, EN/ES code-switching,
 * noisy audio artifacts, and price-objection dialogue leaking into fields that
 * were only ever meant to hold clean, final values. This module must refuse to
 * silently compile such artifacts into production HTML/JSON-LD.
 */

const MAX_FIELD_LEN = 2000;
const CORRECTION_MARKERS = /\b(no wait|i mean|scratch that|sorry|actually|let me correct|disregard that)\b/i;
const MULTI_PHONE_PATTERN = /(\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})/g;

// ---- Text sanitation (noisy ASR / interrupted-speech artifacts) ---------------
function sanitizeText(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Strip control / null-byte characters (noisy-audio transcription artifacts).
  str = str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  // Collapse repeated whitespace left by disfluent/interrupted speech ("—", double spaces).
  str = str.replace(/\s+/g, ' ').trim();
  if (str.length > MAX_FIELD_LEN) str = str.slice(0, MAX_FIELD_LEN);
  return str;
}

// ---- Phone normalization / validation ------------------------------------------
// Returns { valid, normalized, error }. Rejects mid-sentence digit-correction
// artifacts (e.g. "555-123-4567 no wait it's 555-999-8888") instead of
// silently keeping whichever number a naive regex finds first.
function normalizePhone(rawValue) {
  const raw = sanitizeText(rawValue);
  if (!raw) return { valid: false, normalized: '', error: 'phone is empty' };
  if (CORRECTION_MARKERS.test(raw)) {
    return { valid: false, normalized: '', error: 'phone contains an unresolved mid-sentence correction artifact' };
  }
  const matches = raw.match(MULTI_PHONE_PATTERN);
  if (!matches || matches.length === 0) {
    return { valid: false, normalized: '', error: 'phone does not contain a recognizable US phone number' };
  }
  if (matches.length > 1) {
    return { valid: false, normalized: '', error: 'phone contains multiple candidate numbers (unresolved correction)' };
  }
  const digits = matches[0].replace(/\D/g, '');
  if (digits.length !== 10) {
    return { valid: false, normalized: '', error: 'phone must resolve to exactly 10 digits' };
  }
  return { valid: true, normalized: `+1${digits}`, display: matches[0] };
}

// ---- Optional price-range validation (SMB price-objection guard) --------------
// If present, service.priceRange must be a clean price expression, not
// objection/negotiation dialogue ("I can't pay 99, how about 20 bucks?").
function validatePriceRange(value) {
  if (value === undefined || value === null || value === '') return { valid: true };
  const str = sanitizeText(value);
  const PRICE_PATTERN = /^\$?\d{1,6}(\.\d{2})?(\s*[-–]\s*\$?\d{1,6}(\.\d{2})?)?$/;
  if (!PRICE_PATTERN.test(str)) {
    return { valid: false, error: 'service.priceRange must be a clean price or range (e.g. "$99-$149"), not dialogue text' };
  }
  return { valid: true };
}

function isValidUrl(value) {
  try {
    // eslint-disable-next-line no-new
    new URL(value);
    return true;
  } catch (_e) {
    return false;
  }
}

// ---- Page Contract Schema Validator (Zero-Dep) --------------------------------
function validatePageContract(contract) {
  const errors = [];
  if (!contract || typeof contract !== 'object') {
    return { valid: false, errors: ['Contract must be a valid object'] };
  }

  const requiredFields = ['id', 'status', 'version', 'pageType', 'canonicalPath', 'business', 'service', 'location', 'content'];
  for (const f of requiredFields) {
    if (!contract[f]) errors.push(`Missing required field: ${f}`);
  }

  if (contract.canonicalPath) {
    const cp = contract.canonicalPath;
    if (!cp.startsWith('/') || !cp.endsWith('/')) {
      errors.push('canonicalPath must start and end with /');
    }
    if (cp.includes('..') || cp.includes('//')) {
      errors.push('canonicalPath must not contain path-traversal or double-slash segments');
    }
    if (!/^\/[a-z0-9/-]*\/$/.test(cp)) {
      errors.push('canonicalPath must contain only lowercase letters, digits, hyphens, and slashes');
    }
  }

  if (contract.business) {
    if (!contract.business.name) errors.push('business.name required');
    if (!contract.business.url) {
      errors.push('business.url required');
    } else if (!isValidUrl(contract.business.url)) {
      errors.push('business.url is not a valid URL');
    }
    if (!contract.business.phone) {
      errors.push('business.phone required');
    } else {
      const phoneCheck = normalizePhone(contract.business.phone);
      if (!phoneCheck.valid) errors.push(`business.phone invalid: ${phoneCheck.error}`);
    }
  }

  if (contract.service) {
    const priceCheck = validatePriceRange(contract.service.priceRange);
    if (!priceCheck.valid) errors.push(priceCheck.error);
  }

  if (contract.content) {
    const hero = sanitizeText(contract.content.heroAnswer);
    if (!hero || hero.length < 40) {
      errors.push('content.heroAnswer must be at least 40 characters for AEO extraction');
    }
    if (!Array.isArray(contract.content.faqs) || contract.content.faqs.length < 2) {
      errors.push('content.faqs must contain at least 2 FAQ items');
    } else {
      contract.content.faqs.forEach((faq, i) => {
        if (!faq || !sanitizeText(faq.question) || !sanitizeText(faq.answer)) {
          errors.push(`content.faqs[${i}] must have a non-empty question and answer`);
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

// ---- Deterministic JSON-LD Builder --------------------------------------------
function buildJsonLd(contract) {
  const baseUrl = contract.business.url.replace(/\/$/, '');
  const pageUrl = baseUrl + contract.canonicalPath;
  const businessId = `${baseUrl}#business`;
  const serviceId = `${pageUrl}#service`;
  const faqId = `${pageUrl}#faq`;
  const phone = normalizePhone(contract.business.phone);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LocalBusiness",
        "@id": businessId,
        "name": sanitizeText(contract.business.name),
        "url": contract.business.url,
        "telephone": phone.valid ? phone.normalized : sanitizeText(contract.business.phone),
        "logo": contract.business.logo || `${baseUrl}/logo.png`,
        "areaServed": (contract.location.areaServed || [contract.location.city]).map((cityName) => ({
          "@type": "City",
          "name": sanitizeText(cityName),
          "address": {
            "@type": "PostalAddress",
            "addressRegion": contract.location.region,
            "addressCountry": contract.location.country || "US"
          }
        }))
      },
      {
        "@type": "WebPage",
        "@id": pageUrl,
        "url": pageUrl,
        "name": `${sanitizeText(contract.service.name)} in ${sanitizeText(contract.location.city)}, ${contract.location.region}`,
        "description": sanitizeText(contract.service.description),
        "isPartOf": {
          "@id": `${baseUrl}#website`
        },
        "about": {
          "@id": serviceId
        },
        "mainEntity": {
          "@id": serviceId
        }
      },
      {
        "@type": "Service",
        "@id": serviceId,
        "name": sanitizeText(contract.service.name),
        "description": sanitizeText(contract.service.description),
        "provider": {
          "@id": businessId
        },
        "areaServed": {
          "@type": "City",
          "name": sanitizeText(contract.location.city),
          "address": {
            "@type": "PostalAddress",
            "addressRegion": contract.location.region,
            "addressCountry": contract.location.country || "US"
          }
        }
      },
      {
        "@type": "FAQPage",
        "@id": faqId,
        "mainEntity": (contract.content.faqs || []).map((faq) => ({
          "@type": "Question",
          "name": sanitizeText(faq.question),
          "acceptedAnswer": {
            "@type": "Answer",
            "text": sanitizeText(faq.answer)
          }
        }))
      }
    ]
  };
}

// ---- Static HTML Compiler ----------------------------------------------------
function compileStaticPage(contract) {
  const validation = validatePageContract(contract);
  if (!validation.valid) {
    throw new Error('Page contract validation failed: ' + validation.errors.join(', '));
  }

  const jsonLd = buildJsonLd(contract);
  const jsonLdScript = JSON.stringify(jsonLd, null, 2).replace(/</g, '\\u003c');
  const baseUrl = contract.business.url.replace(/\/$/, '');
  const pageUrl = baseUrl + contract.canonicalPath;
  const phone = normalizePhone(contract.business.phone);
  const phoneHref = phone.valid ? phone.normalized : sanitizeText(contract.business.phone);
  const phoneDisplay = phone.valid ? (phone.display || contract.business.phone) : contract.business.phone;

  const faqsHtml = (contract.content.faqs || []).map(faq => `
    <div class="faq-item">
      <h3>${escapeHtml(sanitizeText(faq.question))}</h3>
      <p>${escapeHtml(sanitizeText(faq.answer))}</p>
    </div>
  `).join('\n');

  const proofHtml = (contract.content.proofPoints || []).map(pt => `
    <li>${escapeHtml(sanitizeText(pt))}</li>
  `).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(sanitizeText(contract.service.name))} in ${escapeHtml(sanitizeText(contract.location.city))}, ${escapeHtml(contract.location.region)} | ${escapeHtml(sanitizeText(contract.business.name))}</title>
  <meta name="description" content="${escapeHtml(sanitizeText(contract.service.description))}">
  <link rel="canonical" href="${pageUrl}">
  <script type="application/ld+json">
${jsonLdScript}
  </script>
  <style>
    :root { --primary: #0f172a; --accent: #2563eb; --bg: #f8fafc; --text: #1e293b; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; margin: 0; padding: 0; }
    .container { max-width: 900px; margin: 0 auto; padding: 2rem 1rem; }
    header { border-bottom: 1px solid #e2e8f0; padding-bottom: 1rem; margin-bottom: 2rem; }
    .hero-answer { background: #eff6ff; border-left: 4px solid var(--accent); padding: 1.5rem; border-radius: 0.5rem; margin-bottom: 2rem; font-size: 1.1rem; }
    .proof-list { margin-bottom: 2rem; }
    .faqs { margin-top: 2.5rem; }
    .faq-item { background: white; border: 1px solid #e2e8f0; border-radius: 0.5rem; padding: 1.25rem; margin-bottom: 1rem; }
    .faq-item h3 { margin-top: 0; color: var(--primary); }
    footer { margin-top: 4rem; padding-top: 2rem; border-top: 1px solid #e2e8f0; font-size: 0.875rem; color: #64748b; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>${escapeHtml(sanitizeText(contract.service.name))} — ${escapeHtml(sanitizeText(contract.location.city))}, ${escapeHtml(contract.location.region)}</h1>
      <p>Provided by <strong>${escapeHtml(sanitizeText(contract.business.name))}</strong> \| Direct Line: <a href="tel:${escapeHtml(phoneHref)}">${escapeHtml(phoneDisplay)}</a></p>
    </header>

    <main>
      <section class="hero-answer">
        <h2>Quick Service Answer</h2>
        <p>${escapeHtml(sanitizeText(contract.content.heroAnswer))}</p>
      </section>

      <section class="proof-list">
        <h2>Key Service Specifications</h2>
        <ul>
          ${proofHtml}
        </ul>
      </section>

      <section class="faqs">
        <h2>Frequently Asked Questions</h2>
        ${faqsHtml}
      </section>
    </main>

    <footer>
      <p>&copy; ${new Date().getFullYear()} ${escapeHtml(sanitizeText(contract.business.name))}. Service Coverage: ${escapeHtml((contract.location.areaServed || [contract.location.city]).map(sanitizeText).join(', '))}.</p>
    </footer>
  </div>
</body>
</html>`;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

module.exports = {
  validatePageContract,
  buildJsonLd,
  compileStaticPage,
  sanitizeText,
  normalizePhone,
  validatePriceRange
};
