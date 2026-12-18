const fs = require('fs');
const path = require('path');
// Load environment variables from global .env. dotenv is optional: a caller that merely
// require()s this module (journey seam, see generateTestPage) must not crash when the
// dependency is not installed in its node_modules -- process.env is still honoured.
try {
  require('dotenv').config({ path: path.join(__dirname, '../../../../.env') });
} catch (err) {
  if (!err || err.code !== 'MODULE_NOT_FOUND') throw err;
}

const API_URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent';
const DEFAULT_TIMEOUT_MS = 4000; // stays inside the Pass 2 <5s SMS link handoff budget

// Standard "Liquid Glass & Chrome 2026" prompt parameters
const DESIGN_DNA = `
You are the expert DESIGN_ARCHITECT. Generate a single, complete, beautiful, mobile-responsive HTML/CSS/JS file.
Strictly adhere to the following Liquid Glass & Chrome 2026 guidelines:
- Background: Deep Obsidian HSL(240, 10%, 8%) - OLED Optimized (totally dark background).
- Cards/Surfaces: Base Card Background HSL(240, 10%, 15%) with backdrop-filter: blur(16px);
- Accents: Electric Sapphire Blue HSL(220, 80%, 50%) and Brushed Platinum HSL(210, 10%, 70%).
- Glassmorphism: backdrop-filter: blur(16px); border: 1px solid hsla(0, 0%, 100%, 0.08);
- Typography: Use Google Fonts. 'Orbitron' for primary AI badges/indicators, 'Inter' for utility text, body, and tables.
- Layout: Modern grid. Absolutely NO layout overlaps. Relative padding, flex-wrap, and max-width metrics.
- Brand Logo (2-Part): Headset & Halo ONLY in headers/navigation.
- Specialist Logo (3-Part): Headset, Halo, and the specific specialist icon centered in the middle of them.
`;

// Caller/Buyer persona input (vertical name) crosses the journey seam untrusted -- never let it
// become a path component as-is, or a hostile persona value could write outside this directory.
function sanitizeVerticalSlug(verticalName) {
  const base = String(verticalName || 'specialist').toLowerCase();
  const slug = base.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return slug || 'specialist';
}

function extractHtmlFromMarkdown(rawText) {
  let content = String(rawText || '');
  if (content.includes('```html')) {
    content = content.split('```html')[1].split('```')[0];
  } else if (content.includes('```')) {
    content = content.split('```')[1].split('```')[0];
  }
  return content.trim();
}

function buildPrompt(verticalName, iconSvgPath) {
  return `
  ${DESIGN_DNA}

  Generate a complete, self-contained, high-fidelity responsive landing page for the "${verticalName}" Specialist.
  Use this custom SVG icon path for the centered specialist logo element:
  ${iconSvgPath}

  Include:
  - Navigation bar with the 2-Part Logo and vertical title.
  - Premium hero section with the 3-Part Specialist Logo and a bold, high-converting value proposition.
  - Modern lead-capture card with intake fields (Full Name, Phone, Email, Specific Problem Description).
  - Clean client log / success metrics widget demonstrating live data feedback.

  Return ONLY the raw HTML code inside a single code block. No explanation, no conversational text.
  `;
}

// Journey seam: this generator must never throw/crash a caller (e.g. an end-to-end intake ->
// SMS handoff -> ACORD/dispatch ticket orchestrator) that merely requires this module or calls it
// without a live GEMINI_API_KEY. It always resolves with a result object instead.
async function generateTestPage(verticalName, iconSvgPath, options = {}) {
  const {
    fetchImpl = typeof fetch === 'function' ? fetch : null,
    outputDir = __dirname,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const error = 'No GEMINI_API_KEY found in environment';
    console.error(`❌ ERROR: ${error}.`);
    return { ok: false, error };
  }
  if (!fetchImpl) {
    const error = 'No fetch implementation available';
    console.error(`❌ ERROR: ${error}.`);
    return { ok: false, error };
  }

  console.log(`🚀 [TEST] Querying Gemini 2.5 Pro to generate a mock page for: ${verticalName}...`);

  const prompt = buildPrompt(verticalName, iconSvgPath);
  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.2 },
  };

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetchImpl(`${API_URL_BASE}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined,
    });

    const data = await response.json();
    const candidate = data && data.candidates && data.candidates[0];
    const text = candidate && candidate.content && candidate.content.parts && candidate.content.parts[0] && candidate.content.parts[0].text;
    if (!text) {
      const error = `Generation returned no candidates: ${JSON.stringify(data)}`;
      console.error(`❌ ${error}`);
      return { ok: false, error };
    }

    const content = extractHtmlFromMarkdown(text);
    const slug = sanitizeVerticalSlug(verticalName);
    const outputPath = path.join(outputDir, `${slug}_test.html`);
    fs.writeFileSync(outputPath, content, 'utf8');
    console.log(`✅ SUCCESS: Written test landing page to ${outputPath}`);
    return { ok: true, outputPath };
  } catch (error) {
    const message = error && error.name === 'AbortError'
      ? `Gemini request exceeded ${timeoutMs}ms journey budget`
      : (error && error.message) || String(error);
    console.error(`❌ Test generation failed: ${message}`);
    return { ok: false, error: message };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// CLI entry
if (require.main === module) {
  const args = process.argv.slice(2);
  const vertical = args[0] || 'HVAC Specialist';
  const icon = args[1] || '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/>';
  generateTestPage(vertical, icon).then((result) => {
    if (!result.ok) process.exitCode = 1;
  });
}

module.exports = { generateTestPage, sanitizeVerticalSlug, extractHtmlFromMarkdown, buildPrompt, DESIGN_DNA };
