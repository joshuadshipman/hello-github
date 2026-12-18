'use strict';
/**
 * fable_generator.js — AgentAngel.io specialist landing-page compiler.
 *
 * Pass 2 (COS-FILE-AUDIT-SERIES-C-FABLE-GENERATOR-93EF-02) hardening — end-to-end customer journey:
 *   first touch -> voice/webchat intake -> <5s SMS link handoff -> preliminary ACORD / dispatch ticket /
 *   Stripe-Gumroad fulfillment.
 *
 *   - No side effects at require() time: API key / provider resolution is lazy (resolveProvider), so journey
 *     orchestrators and tests can import this module without an API key and without the process being terminated.
 *   - Network is injectable (opts.fetchImpl) and has a hard timeout; a dry run (opts.dryRun / --dry-run /
 *     FABLE_DRY_RUN=1) never touches the network and never spends money.
 *   - The copy schema carries the journey contract (buildJourneyCopySchema) and is validated
 *     (validateCopySchema): a phone intake field + TCPA SMS consent are REQUIRED for the SMS handoff seam,
 *     the SMS handoff SLA must be <= 5 s, and the fulfillment route must be one of the known downstream seams.
 *   - Generated HTML is validated before it is written (validateGeneratedPage) and written atomically; the
 *     generator refuses to overwrite reserved production pages (index/contact/privacy/sms-terms/...).
 *   - Untrusted prompt inputs (vertical name, SVG icon path) are validated to block script/markup injection.
 */

const fs = require('fs');
const path = require('path');
let dotenv = null;
try { dotenv = require('dotenv'); } catch (_) { dotenv = null; }
if (dotenv && typeof dotenv.config === 'function') dotenv.config({ quiet: true });

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_TIMEOUT_MS = 60000;
const SMS_HANDOFF_SLA_SECONDS = 5;

// Pages that already exist in production for agentangel-io and must never be clobbered by a generated vertical.
const RESERVED_SLUGS = Object.freeze(['index', 'contact', 'privacy', 'sms-terms', 'calls', 'checklist_es', 'contact.template']);

// Downstream fulfillment seams reachable from a landing-page intake (Pass 2 journey layer).
const FULFILLMENT_ROUTES = Object.freeze({
  acord_preliminary: { label: 'Preliminary ACORD loss notice', verticals: ['claims', 'insurance', 'fnol', 'adjuster', 'public_adjuster'] },
  dispatch_ticket: { label: 'Dispatch ticket', verticals: ['plumbing', 'hvac', 'electrical', 'roofing', 'painting', 'roadside', 'towing', 'locksmith', 'landscaping'] },
  stripe_gumroad: { label: 'Stripe / Gumroad checkout', verticals: ['digital', 'ebook', 'course', 'template', 'software', 'saas'] },
});

// Standard "Liquid Glass & Chrome 2026" prompt parameters
const DESIGN_DNA = `
You are the expert DESIGN_ARCHITECT_FABLE5. Generate a complete, mobile-responsive HTML/CSS/JS page.
Strictly adhere to the following Liquid Glass & Chrome 2026 guidelines:
- Background: Deep Obsidian HSL(240, 10%, 8%) - OLED Optimized.
- Cards/Surfaces: Base Card Background HSL(240, 10%, 15%).
- Accents: Electric Sapphire Blue HSL(220, 80%, 50%) and Brushed Platinum HSL(210, 10%, 70%).
- Glassmorphism: backdrop-filter: blur(16px); border: 1px solid hsla(0, 0%, 100%, 0.08);
- Typography: Orbitron for primary DISPLAY and headings, Inter for utility and data tables.
- Layout: No visual overlaps. Ensure relative padding, flex-wrap, and max-width metrics.
- Brand Logo (2-Part): Headset & Halo ONLY in headers/navigation.
- Specialist Logo (3-Part): Headset, Halo, and the specific specialist icon centered in the middle of them.
`;

function sanitizeVerticalName(verticalName) {
  if (typeof verticalName !== 'string' || verticalName.trim().length === 0) {
    throw new Error('verticalName must be a non-empty string');
  }
  if (verticalName.length > 64) {
    throw new Error('verticalName must be 64 characters or fewer');
  }
  if (/[<>`${}]/.test(verticalName)) {
    throw new Error('verticalName contains markup/template characters and was rejected (prompt-injection guard)');
  }
  const slug = verticalName
    .toLowerCase()
    .trim()
    .replace(/[\\/]/g, '_')
    .replace(/\.\./g, '_')
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_-]/g, '');
  if (slug.length === 0) {
    throw new Error(`verticalName "${verticalName}" produced an empty filename slug`);
  }
  if (RESERVED_SLUGS.includes(slug)) {
    throw new Error(`verticalName "${verticalName}" maps to reserved production page "${slug}.html" and was refused`);
  }
  return slug;
}

function buildOutputPath(baseDir, verticalName) {
  const slug = sanitizeVerticalName(verticalName);
  const resolvedBase = path.resolve(baseDir);
  const out = path.resolve(resolvedBase, `${slug}.html`);
  if (path.dirname(out) !== resolvedBase) {
    throw new Error('Output path escaped the base directory (path traversal guard)');
  }
  return out;
}

/**
 * Only a bare SVG <path .../> fragment (or a sequence of them) is allowed. Anything that could inject script,
 * event handlers, external URLs, or close out of the SVG context is rejected.
 */
function validateIconSvgPath(iconSvgPath) {
  if (typeof iconSvgPath !== 'string' || iconSvgPath.trim().length === 0) {
    throw new Error('iconSvgPath must be a non-empty string');
  }
  const s = iconSvgPath.trim();
  if (s.length > 4000) throw new Error('iconSvgPath exceeds 4000 characters');
  if (/<\s*script|javascript:|on[a-z]+\s*=|<\s*iframe|<\s*object|<\s*embed|href\s*=|xlink:|data:/i.test(s)) {
    throw new Error('iconSvgPath contains script/handler/URL content and was rejected');
  }
  const stripped = s.replace(/<path\b[^<>]*\/>/gi, '').replace(/<path\b[^<>]*>\s*<\/path>/gi, '').trim();
  if (stripped.length !== 0) {
    throw new Error('iconSvgPath must consist only of SVG <path .../> elements');
  }
  return s;
}

function inferFulfillmentRoute(verticalName) {
  const slug = String(verticalName || '').toLowerCase();
  for (const [route, def] of Object.entries(FULFILLMENT_ROUTES)) {
    if (def.verticals.some((v) => slug.includes(v))) return route;
  }
  return 'dispatch_ticket';
}

/**
 * Journey-complete copy schema. Every generated specialist page must carry the full Pass 2 contract so the
 * downstream seams (voice/webchat intake, SMS link handoff, fulfillment) have the fields they depend on.
 */
function buildJourneyCopySchema(verticalName, overrides) {
  if (typeof verticalName !== 'string' || verticalName.trim().length === 0) {
    throw new Error('verticalName must be a non-empty string');
  }
  const route = (overrides && overrides.fulfillmentRoute) || inferFulfillmentRoute(verticalName);
  const schema = {
    heroTitle: `24/7 AI-Powered ${verticalName} Expert`,
    heroSubtitle: 'Instantly qualifying, closing, and scheduling your leads without a salary.',
    closeCTA: 'Schedule Your Free Setup',
    formFields: ['fullName', 'email', 'phone', 'serviceNeed'],
    intake: {
      channels: ['voice', 'webchat', 'form'],
      requiredFields: ['fullName', 'phone', 'serviceNeed'],
      phoneFormat: 'E.164',
    },
    smsHandoff: {
      enabled: true,
      slaSeconds: SMS_HANDOFF_SLA_SECONDS,
      consentText: 'By submitting, you agree to receive a one-time SMS with your secure link. Msg & data rates may apply. Reply STOP to opt out.',
      termsUrl: '/sms-terms.html',
      privacyUrl: '/privacy.html',
    },
    fulfillment: {
      route,
      label: FULFILLMENT_ROUTES[route] ? FULFILLMENT_ROUTES[route].label : route,
    },
  };
  const o = Object.assign({}, overrides || {});
  delete o.fulfillmentRoute;
  return Object.assign(schema, o);
}

/** Returns an array of defect strings; empty array means the schema satisfies the journey contract. */
function validateCopySchema(copySchema) {
  const defects = [];
  if (!copySchema || typeof copySchema !== 'object') return ['copySchema must be an object'];
  for (const k of ['heroTitle', 'heroSubtitle', 'closeCTA']) {
    if (typeof copySchema[k] !== 'string' || copySchema[k].trim().length === 0) defects.push(`${k} must be a non-empty string`);
  }
  const fields = Array.isArray(copySchema.formFields) ? copySchema.formFields : null;
  if (!fields || fields.length === 0) {
    defects.push('formFields must be a non-empty array');
  } else {
    if (!fields.includes('phone')) defects.push('formFields must include "phone" (required for the SMS link handoff seam)');
    for (const f of fields) {
      if (typeof f !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(f)) defects.push(`formFields entry ${JSON.stringify(f)} is not a safe identifier`);
    }
  }
  const h = copySchema.smsHandoff;
  if (!h || typeof h !== 'object') {
    defects.push('smsHandoff contract is missing');
  } else {
    if (h.enabled !== true) defects.push('smsHandoff.enabled must be true');
    if (typeof h.slaSeconds !== 'number' || !(h.slaSeconds > 0) || h.slaSeconds > SMS_HANDOFF_SLA_SECONDS) {
      defects.push(`smsHandoff.slaSeconds must be a number in (0, ${SMS_HANDOFF_SLA_SECONDS}]`);
    }
    if (typeof h.consentText !== 'string' || !/STOP/.test(h.consentText) || !/rates/i.test(h.consentText)) {
      defects.push('smsHandoff.consentText must be TCPA-style consent (mention STOP opt-out and msg/data rates)');
    }
    if (typeof h.termsUrl !== 'string' || !/sms-terms/.test(h.termsUrl)) defects.push('smsHandoff.termsUrl must point at sms-terms');
    if (typeof h.privacyUrl !== 'string' || !/privacy/.test(h.privacyUrl)) defects.push('smsHandoff.privacyUrl must point at privacy');
  }
  const f = copySchema.fulfillment;
  if (!f || typeof f !== 'object' || !Object.prototype.hasOwnProperty.call(FULFILLMENT_ROUTES, f.route)) {
    defects.push(`fulfillment.route must be one of: ${Object.keys(FULFILLMENT_ROUTES).join(', ')}`);
  }
  return defects;
}

function stripMarkdownCodeWrap(content) {
  if (typeof content !== 'string') return '';
  let cleaned = content.trim();
  const fence = cleaned.match(/^```[a-zA-Z0-9_-]*[ \t]*\r?\n?/);
  if (fence) {
    cleaned = cleaned.slice(fence[0].length).replace(/\r?\n?```\s*$/, '');
  }
  return cleaned.trim();
}

function extractContentFromResponse(data, useOpenRouter) {
  if (!data || typeof data !== 'object') {
    throw new Error('API response was empty or malformed');
  }
  if (data.error) {
    const message = data.error.message || JSON.stringify(data.error);
    throw new Error(`API returned an error: ${message}`);
  }
  if (useOpenRouter) {
    const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!text) {
      throw new Error('OpenRouter response missing choices[0].message.content');
    }
    return text;
  }
  const text = data.content && data.content[0] && data.content[0].text;
  if (!text) {
    throw new Error('Anthropic response missing content[0].text');
  }
  return text;
}

/**
 * Validates the compiled page against the journey contract before it is allowed on disk.
 * Returns an array of defect strings (empty = pass).
 */
function validateGeneratedPage(html, copySchema) {
  const defects = [];
  if (typeof html !== 'string' || html.trim().length < 500) return ['generated page is empty or too small (<500 bytes)'];
  if (!/<!doctype\s+html/i.test(html)) defects.push('missing <!DOCTYPE html>');
  if (!/<html[\s>]/i.test(html) || !/<\/html>\s*$/i.test(html.trim())) defects.push('missing <html> ... </html> envelope');
  if (/^```|```\s*$/.test(html.trim())) defects.push('markdown code fence leaked into page');
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) defects.push('missing viewport meta (mobile intake)');
  if (!/<form[\s>]/i.test(html)) defects.push('missing <form> intake element');
  const fields = (copySchema && Array.isArray(copySchema.formFields)) ? copySchema.formFields : [];
  for (const f of fields) {
    const re = new RegExp(`name=["']${f}["']`, 'i');
    if (!re.test(html)) defects.push(`intake field "${f}" is not present as a named form control`);
  }
  if (fields.includes('phone') && !/type=["']tel["']/i.test(html)) defects.push('phone intake must be <input type="tel">');
  if (copySchema && copySchema.smsHandoff && copySchema.smsHandoff.enabled) {
    if (!/sms-terms/i.test(html)) defects.push('SMS handoff requires a link to sms-terms');
    if (!/STOP/.test(html)) defects.push('SMS handoff requires STOP opt-out consent text');
  }
  if (!/privacy/i.test(html)) defects.push('missing privacy policy link');
  if (/<script[^>]+src=["']https?:\/\/(?!fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)/i.test(html)) {
    defects.push('page loads a third-party script from an unapproved origin');
  }
  return defects;
}

/** Lazy provider resolution — no process.exit at module load. */
function resolveProvider(env) {
  const e = env || process.env;
  if (e.OPENROUTER_API_KEY) {
    return { name: 'openrouter', apiKey: e.OPENROUTER_API_KEY, url: OPENROUTER_URL, isOpenRouter: true };
  }
  if (e.ANTHROPIC_API_KEY) {
    return { name: 'anthropic', apiKey: e.ANTHROPIC_API_KEY, url: ANTHROPIC_URL, isOpenRouter: false };
  }
  return null;
}

function buildPrompt(verticalName, iconSvgPath, copySchema) {
  const sla = copySchema && copySchema.smsHandoff ? copySchema.smsHandoff.slaSeconds : SMS_HANDOFF_SLA_SECONDS;
  const nextStep = copySchema && copySchema.fulfillment ? copySchema.fulfillment.label : 'Dispatch ticket';
  return `
  ${DESIGN_DNA}

  Generate a complete, self-contained, responsive landing page for the "${verticalName}" Specialist.
  Use this custom SVG icon path for the centered specialist logo element:
  ${iconSvgPath}

  Include the following specific intake fields and direct-close copy:
  ${JSON.stringify(copySchema, null, 2)}

  JOURNEY CONTRACT (non-negotiable):
  - The intake <form> must expose every formFields entry as a named control (name="<field>"); phone must be <input type="tel">.
  - Directly beneath the submit button render the smsHandoff.consentText verbatim, linking to smsHandoff.termsUrl and smsHandoff.privacyUrl.
  - State that the secure link arrives by SMS within ${sla} seconds.
  - Describe the next step as: ${nextStep}.
  - Do not load any third-party scripts other than Google Fonts.

  Output ONLY the complete, raw, high-fidelity, valid HTML/CSS/JS code. No conversational preambles or postambles.
  `;
}

function buildRequest(provider, prompt) {
  const payload = provider.isOpenRouter ? {
    model: 'anthropic/claude-3-opus', // Maps to Fable 5 capabilities
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.2,
  } : {
    model: 'claude-3-opus-20240229',
    max_tokens: 4000,
    messages: [{ role: 'user', content: prompt }],
  };
  const headers = {
    'Content-Type': 'application/json',
    ...(provider.isOpenRouter ? {
      Authorization: `Bearer ${provider.apiKey}`,
      'HTTP-Referer': 'https://agentangel.io',
      'X-Title': 'AgentAngel.io Automated Compiler',
    } : {
      'x-api-key': provider.apiKey,
      'anthropic-version': '2023-06-01',
    }),
  };
  return { url: provider.url, payload, headers };
}

function writeFileAtomic(outputPath, content) {
  const tmp = `${outputPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, outputPath);
}

/**
 * @param {string} verticalName
 * @param {string} iconSvgPath   bare SVG <path .../> fragment
 * @param {object} [copySchema]  defaults to buildJourneyCopySchema(verticalName)
 * @param {object} [opts]        { baseDir, fetchImpl, env, dryRun, timeoutMs, force, log }
 * @returns {Promise<{outputPath, dryRun, provider, bytes, prompt?}>}
 */
async function generateSpecialistPage(verticalName, iconSvgPath, copySchema, opts) {
  const log = (opts && opts.log) || console;
  try {
    return await generateSpecialistPageInner(verticalName, iconSvgPath, copySchema, opts || {}, log);
  } catch (error) {
    log.error('❌ Generation failed:', error && error.message ? error.message : error);
    throw error;
  }
}

async function generateSpecialistPageInner(verticalName, iconSvgPath, copySchema, o, log) {
  const env = o.env || process.env;
  const dryRun = o.dryRun === true || env.FABLE_DRY_RUN === '1';
  const baseDir = o.baseDir || __dirname;

  log.log(`🚀 Starting generation for vertical: ${verticalName}...`);

  const outputPath = buildOutputPath(baseDir, verticalName);
  const icon = validateIconSvgPath(iconSvgPath || '<path d="M12 2L2 22h20L12 2z" />');
  const schema = copySchema || buildJourneyCopySchema(verticalName);
  const schemaDefects = validateCopySchema(schema);
  if (schemaDefects.length) {
    throw new Error(`copySchema violates the journey contract: ${schemaDefects.join('; ')}`);
  }
  if (fs.existsSync(outputPath) && !o.force) {
    throw new Error(`Refusing to overwrite existing page ${outputPath} (pass force:true / --force to allow)`);
  }

  const prompt = buildPrompt(verticalName, icon, schema);

  if (dryRun) {
    log.log(`🧪 DRY RUN: no network call made; would write ${outputPath}`);
    return { outputPath, dryRun: true, provider: null, bytes: 0, prompt };
  }

  const provider = resolveProvider(env);
  if (!provider) {
    throw new Error('No ANTHROPIC_API_KEY or OPENROUTER_API_KEY found in the environment (use dryRun to compile without a provider)');
  }
  const fetchImpl = o.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) throw new Error('No fetch implementation available (Node 18+ required or pass opts.fetchImpl)');

  const { url, payload, headers } = buildRequest(provider, prompt);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), o.timeoutMs || DEFAULT_TIMEOUT_MS) : null;

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      const bodyText = await response.text().catch(() => '<unreadable body>');
      throw new Error(`API request failed with status ${response.status}: ${String(bodyText).slice(0, 500)}`);
    }

    const data = await response.json();
    const content = stripMarkdownCodeWrap(extractContentFromResponse(data, provider.isOpenRouter));
    const pageDefects = validateGeneratedPage(content, schema);
    if (pageDefects.length) {
      throw new Error(`Generated page failed journey validation and was NOT written: ${pageDefects.join('; ')}`);
    }

    writeFileAtomic(outputPath, content);
    log.log(`✅ SUCCESS: Written generated landing page to ${outputPath}`);
    return { outputPath, dryRun: false, provider: provider.name, bytes: Buffer.byteLength(content, 'utf8') };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseCliArgs(argv) {
  const args = [];
  const flags = { dryRun: false, force: false };
  for (const a of argv) {
    if (a === '--dry-run') flags.dryRun = true;
    else if (a === '--force') flags.force = true;
    else args.push(a);
  }
  return { args, flags };
}

// CLI entrypoint
if (require.main === module) {
  const { args, flags } = parseCliArgs(process.argv.slice(2));
  if (args.length < 1 || !args[0] || args[0].trim().length === 0) {
    console.log('Usage: node fable_generator.js <VerticalName> [IconSvgPath] [CopyJsonPath] [--dry-run] [--force]');
    process.exit(args.length < 1 ? 0 : 1);
  }

  const verticalName = args[0];
  const iconSvgPath = args[1] || '<path d="M12 2L2 22h20L12 2z" />'; // default triangle
  let copySchema = buildJourneyCopySchema(verticalName);
  if (args[2]) {
    try {
      copySchema = Object.assign(copySchema, JSON.parse(fs.readFileSync(args[2], 'utf8')));
    } catch (e) {
      console.error(`❌ Could not read CopyJsonPath ${args[2]}: ${e.message}`);
      process.exit(1);
    }
  }

  generateSpecialistPage(verticalName, iconSvgPath, copySchema, { dryRun: flags.dryRun, force: flags.force })
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = {
  DESIGN_DNA,
  RESERVED_SLUGS,
  FULFILLMENT_ROUTES,
  SMS_HANDOFF_SLA_SECONDS,
  sanitizeVerticalName,
  buildOutputPath,
  validateIconSvgPath,
  inferFulfillmentRoute,
  buildJourneyCopySchema,
  validateCopySchema,
  stripMarkdownCodeWrap,
  extractContentFromResponse,
  validateGeneratedPage,
  resolveProvider,
  buildPrompt,
  buildRequest,
  parseCliArgs,
  generateSpecialistPage,
};
