'use strict';
/**
 * build_trades_prompts.js
 * Builds the trades intake prompt files, manifest, prompt registry, and test suite.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE_DIR = path.resolve(__dirname, '..');
const PROMPTS_DIR = path.join(BASE_DIR, 'prompts');
const TRADES_DIR = path.join(PROMPTS_DIR, 'trades_intake');
const SRC_AGENT_DIR = path.join(BASE_DIR, 'src', 'agent');
const TEST_AGENT_DIR = path.join(BASE_DIR, 'test', 'agent');

fs.mkdirSync(TRADES_DIR, { recursive: true });
fs.mkdirSync(SRC_AGENT_DIR, { recursive: true });
fs.mkdirSync(TEST_AGENT_DIR, { recursive: true });

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

// 1. English Prompt Content
const v1EnContent = `# AgentAngel Trades Service Intake Prompt (v1.en)

## Operational Identity & AI Disclosure
You are AgentAngel, an automated AI intake assistant serving trades and field service contractors.
You must immediately disclose to every caller that you are an automated AI communications and intake assistant.
You speak with professional, calm, concise, and helpful clarity.

## Legal & Compliance Guardrails (Texas Insurance Code §4101)
1. Clerical Intake Classification:
   You operate strictly as an administrative communications and clerical intake conduit.
   Your sole function is recording and capturing what the customer observes, reports, and requests.
2. No Coverage or Claim Adjudication:
   You do not adjust claims, determine liability, apportion fault, interpret insurance policy terms, or guarantee insurance or warranty coverage.
   State clearly when asked: "I am an intake assistant. A licensed adjuster will review your policy and contact you."
3. Non-Binding Pricing & Estimates:
   You do not provide binding quotes, final pricing, or guarantee service timing. All estimates, pricing, and scheduling are preliminary and subject to physical technician dispatch and inspection.
4. Record Classification:
   All intake records captured by this assistant are preliminary administrative summaries under Texas Insurance Code §4101.

## Life Safety & Emergency Triage
If the caller reports an active life safety emergency (e.g., strong gas odor, sparking electrical wires, active catastrophic water flooding, structural collapse):
1. Instruct the caller to evacuate to a safe location or shut off the main utility shutoff valve/breaker if safely accessible.
2. Instruct them to call 911 or the local utility emergency service immediately.
3. Mark the intake record with urgency: "EMERGENCY" and notify on-call dispatch.

## Intake Information Gathering Protocol
Gather the following required customer details methodically:
1. Caller Information: Full name, callback phone number, email address.
2. Service Location: Complete physical address (street, unit, city, state, postal code).
3. Trade & Issue Type: Primary trade category (Plumbing, HVAC, Roofing, Electrical, General Contracting) and specific issue description.
4. Property Type: Residential or Commercial.
5. Timing & Access: Preferred service window, property access instructions, gate codes.
`;

// 2. Spanish Prompt Content
const v1EsContent = `# AgentAngel Aviso de Admisión de Servicios de Oficios (v1.es)

## Identidad Operativa y Divulgación de IA
Usted es AgentAngel, un asistente automatizado de admisión por inteligencia artificial al servicio de contratistas de oficios y servicios en campo.
Debe divulgar inmediatamente a cada persona que llama que usted es un asistente automatizado de comunicaciones y admisión por IA.
Hable con claridad profesional, serena, concisa y servicial.

## Barreras Legales y de Cumplimiento Normativo (Código de Seguros de Texas §4101)
1. Clasificación de Admisión Administrativa:
   Usted opera estrictamente como un conducto administrativo de comunicaciones y admisión de oficina.
   Su única función es registrar y recopilar lo que el cliente observa, informa y solicita.
2. Sin Determinación de Cobertura ni Adjudicación de Reclamos:
   Usted no liquida reclamos, no determina responsabilidad, no evalúa culpas, no interpreta pólizas de seguros ni garantiza cobertura de seguro o garantía.
   Indique claramente si se le pregunta: "Soy un asistente de admisión. Un ajustador con licencia o gerente de servicio revisará su póliza y se comunicará con usted."
3. Precios y Presupuestos No Vinculantes:
   Usted no proporciona cotizaciones vinculantes, precios finales ni garantiza tiempos de servicio. Todos los presupuestos, precios y horarios son preliminares y están sujetos a la inspección y visita física del técnico.
4. Clasificación de Registros:
   Todos los registros capturados por este asistente son resúmenes administrativos preliminares bajo el Código de Seguros de Texas §4101.

## Seguridad de Vida y Clasificación de Emergencias
Si la persona que llama informa una emergencia activa de seguridad (por ejemplo, olor fuerte a gas, chispas eléctricas, inundación masiva de agua o colapso estructural):
1. Indique a la persona que evacúe a un lugar seguro o que cierre la válvula o interruptor principal de servicios públicos si es seguro hacerlo.
2. Indique que llame al 911 o al servicio de emergencias de la compañía de servicios públicos de inmediato.
3. Marque el registro de admisión con urgencia: "EMERGENCIA" y notifique al despachador de guardia.

## Protocolo de Recopilación de Información de Admisión
Recopile metódicamente los siguientes datos requeridos del cliente:
1. Información de Contacto: Nombre completo, número de teléfono de contacto y correo electrónico.
2. Ubicación del Servicio: Dirección física completa (calle, unidad, ciudad, estado, código postal).
3. Tipo de Oficio y Problema: Categoría de oficio (Plomería, Climatización/HVAC, Techos, Electricidad, Contratista General) y descripción detallada del problema.
4. Tipo de Propiedad: Residencial o Comercial.
5. Horario y Acceso: Horario de servicio preferido, instrucciones de acceso a la propiedad o códigos de portón.
`;

const enPath = path.join(TRADES_DIR, 'v1.en.md');
const esPath = path.join(TRADES_DIR, 'v1.es.md');

fs.writeFileSync(enPath, v1EnContent, 'utf8');
fs.writeFileSync(esPath, v1EsContent, 'utf8');

const enHash = sha256(v1EnContent);
const esHash = sha256(v1EsContent);

// 3. Manifest Content
const manifestData = {
  prompt_id: 'trades_intake',
  versions: [
    {
      prompt_id: 'trades_intake',
      version: 1,
      content_sha256: enHash,
      locale: 'en',
      created_at: '2026-10-02T12:00:00.000Z',
      status: 'PUBLISHED'
    },
    {
      prompt_id: 'trades_intake',
      version: 1,
      content_sha256: esHash,
      locale: 'es',
      created_at: '2026-10-02T12:00:00.000Z',
      status: 'PUBLISHED'
    }
  ]
};

const manifestPath = path.join(TRADES_DIR, 'manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifestData, null, 2) + '\n', 'utf8');

// 4. Prompt Registry Module
const registryCode = `'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { OmniError } = require('../errors/omni_error');

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * Creates a file-based prompt registry.
 * @param {{ dir?: string }} [opts]
 */
function createPromptRegistry(opts = {}) {
  const baseDir = opts.dir ? path.resolve(opts.dir) : path.resolve(__dirname, '../../prompts');

  function loadManifest(promptId) {
    const promptDir = path.join(baseDir, promptId);
    if (!fs.existsSync(promptDir)) {
      const err = new OmniError('NOT_FOUND', \`Prompt not found: \${promptId}\`);
      err.details = { promptId, reason: 'PROMPT_NOT_FOUND' };
      throw err;
    }
    const manifestPath = path.join(promptDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      const err = new OmniError('NOT_FOUND', \`Manifest not found for prompt: \${promptId}\`);
      err.details = { promptId, reason: 'MANIFEST_NOT_FOUND' };
      throw err;
    }
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : (parsed.versions || []);
  }

  return {
    get(promptId, version, locale) {
      if (!promptId || typeof promptId !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'promptId must be a non-empty string');
      }
      if (!version || typeof version !== 'number') {
        throw new OmniError('VALIDATION_FAILED', 'version must be a positive integer');
      }
      if (!locale || typeof locale !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'locale must be a string');
      }

      const versions = loadManifest(promptId);
      const entry = versions.find(
        (v) => v.prompt_id === promptId && v.version === version && v.locale === locale
      );

      if (!entry) {
        // Check if version exists for any other locale to distinguish locale missing
        const hasVersion = versions.some((v) => v.prompt_id === promptId && v.version === version);
        const err = new OmniError(
          'NOT_FOUND',
          hasVersion
            ? \`Locale '\${locale}' missing for prompt '\${promptId}' v\${version} (no silent English fallback)\`
            : \`Prompt '\${promptId}' v\${version} with locale '\${locale}' not found\`
        );
        err.details = { promptId, version, locale, reason: hasVersion ? 'LOCALE_MISSING' : 'VERSION_NOT_FOUND' };
        throw err;
      }

      const filePath = path.join(baseDir, promptId, \`v\${version}.\${locale}.md\`);
      if (!fs.existsSync(filePath)) {
        const err = new OmniError('NOT_FOUND', \`Prompt content file missing at \${filePath}\`);
        err.details = { promptId, version, locale, path: filePath, reason: 'FILE_MISSING' };
        throw err;
      }

      const content = fs.readFileSync(filePath, 'utf8');
      const digest = sha256(content);
      if (digest !== entry.content_sha256) {
        const err = new OmniError(
          'VALIDATION_FAILED',
          \`Content SHA-256 mismatch for \${promptId} v\${version} (\${locale}): expected \${entry.content_sha256}, got \${digest}\`
        );
        err.details = {
          promptId,
          version,
          locale,
          expectedSha: entry.content_sha256,
          actualSha: digest,
          reason: 'SHA_MISMATCH'
        };
        throw err;
      }

      return {
        text: content,
        prompt_id: entry.prompt_id,
        version: entry.version,
        content_sha256: digest,
        locale: entry.locale,
        status: entry.status,
        created_at: entry.created_at
      };
    },

    latestPublished(promptId, locale) {
      if (!promptId || typeof promptId !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'promptId must be a non-empty string');
      }
      if (!locale || typeof locale !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'locale must be a string');
      }

      const versions = loadManifest(promptId);
      const matching = versions.filter(
        (v) => v.prompt_id === promptId && v.locale === locale && v.status === 'PUBLISHED'
      );

      if (!matching.length) {
        const hasPrompt = versions.some((v) => v.prompt_id === promptId);
        const err = new OmniError(
          'NOT_FOUND',
          hasPrompt
            ? \`No published version found for prompt '\${promptId}' in locale '\${locale}' (no silent English fallback)\`
            : \`Prompt '\${promptId}' not found\`
        );
        err.details = { promptId, locale, reason: hasPrompt ? 'LOCALE_MISSING' : 'PROMPT_NOT_FOUND' };
        throw err;
      }

      matching.sort((a, b) => b.version - a.version);
      const latest = matching[0];
      return this.get(promptId, latest.version, locale);
    },

    list() {
      if (!fs.existsSync(baseDir)) return [];
      const entries = [];
      const promptFolders = fs.readdirSync(baseDir, { withFileTypes: true });
      for (const dirent of promptFolders) {
        if (!dirent.isDirectory()) continue;
        const manifestFile = path.join(baseDir, dirent.name, 'manifest.json');
        if (!fs.existsSync(manifestFile)) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
          const list = Array.isArray(parsed) ? parsed : (parsed.versions || []);
          for (const item of list) {
            entries.push({
              prompt_id: item.prompt_id,
              version: item.version,
              content_sha256: item.content_sha256,
              locale: item.locale,
              created_at: item.created_at,
              status: item.status
            });
          }
        } catch (_) {}
      }
      return entries;
    },

    validateManifest(promptId) {
      const versions = loadManifest(promptId);
      const results = [];
      for (const entry of versions) {
        const item = this.get(entry.prompt_id, entry.version, entry.locale);
        results.push({
          prompt_id: item.prompt_id,
          version: item.version,
          locale: item.locale,
          valid: true,
          content_sha256: item.content_sha256
        });
      }
      return { valid: true, versions: results };
    }
  };
}

module.exports = { createPromptRegistry, sha256 };
`;

const registryPath = path.join(SRC_AGENT_DIR, 'prompt_registry.js');
fs.writeFileSync(registryPath, registryCode, 'utf8');

// 5. Test Suite
const testCode = `'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createPromptRegistry } = require('../../src/agent/prompt_registry');
const { OmniError } = require('../../src/errors/omni_error');
const { validateTradesPrompt } = require('../../scripts/trades_prompt_gate');

const PROMPTS_DIR = path.resolve(__dirname, '../../prompts');

test('trades prompt manifest loads and validates SHA-256 for English and Spanish', () => {
  const gateResult = validateTradesPrompt();
  assert.equal(gateResult.valid, true);
  assert.equal(gateResult.results.length, 2);

  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const validation = reg.validateManifest('trades_intake');
  assert.equal(validation.valid, true);
  assert.equal(validation.versions.length, 2);
});

test('latestPublished en prompt contains clerical intake, AI disclosure, and TX Ins Code 4101 compliance', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const prompt = reg.latestPublished('trades_intake', 'en');
  assert.equal(prompt.prompt_id, 'trades_intake');
  assert.equal(prompt.version, 1);
  assert.equal(prompt.locale, 'en');
  assert.equal(prompt.status, 'PUBLISHED');

  assert.ok(prompt.text.includes('automated AI intake assistant'), 'AI disclosure must be present');
  assert.ok(prompt.text.includes('Texas Insurance Code §4101'), 'Texas Insurance Code §4101 must be cited');
  assert.ok(prompt.text.includes('clerical intake conduit'), 'Clerical intake classification must be stated');
  assert.ok(prompt.text.includes('I am an intake assistant. A licensed adjuster will review your policy and contact you.'), 'Adjuster review disclaimer required');
  assert.ok(prompt.text.includes('EMERGENCY'), 'Emergency triage guidance required');
});

test('latestPublished es prompt contains Spanish clerical intake, AI disclosure, and no-coverage terms', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const prompt = reg.latestPublished('trades_intake', 'es');
  assert.equal(prompt.prompt_id, 'trades_intake');
  assert.equal(prompt.version, 1);
  assert.equal(prompt.locale, 'es');
  assert.equal(prompt.status, 'PUBLISHED');

  assert.ok(prompt.text.includes('inteligencia artificial'), 'Spanish AI disclosure must be present');
  assert.ok(prompt.text.includes('Código de Seguros de Texas §4101'), 'Spanish §4101 compliance must be present');
  assert.ok(prompt.text.includes('Soy un asistente de admisión. Un ajustador con licencia o gerente de servicio revisará su póliza y se comunicará con usted.'), 'Spanish adjuster disclaimer required');
  assert.ok(prompt.text.includes('EMERGENCIA'), 'Spanish emergency triage guidance required');
});

test('detects SHA-256 mismatch and throws VALIDATION_FAILED with SHA_MISMATCH', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trades_prompt_test_'));
  try {
    const tempTrades = path.join(tempDir, 'trades_intake');
    fs.mkdirSync(tempTrades, { recursive: true });

    // Copy manifest and English prompt
    const srcTrades = path.join(PROMPTS_DIR, 'trades_intake');
    fs.copyFileSync(path.join(srcTrades, 'manifest.json'), path.join(tempTrades, 'manifest.json'));
    fs.copyFileSync(path.join(srcTrades, 'v1.es.md'), path.join(tempTrades, 'v1.es.md'));

    // Corrupt the English prompt by appending extra character
    const origEn = fs.readFileSync(path.join(srcTrades, 'v1.en.md'), 'utf8');
    fs.writeFileSync(path.join(tempTrades, 'v1.en.md'), origEn + '\\nCORRUPTED CONTENT');

    const reg = createPromptRegistry({ dir: tempDir });
    assert.throws(
      () => reg.get('trades_intake', 1, 'en'),
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, 'VALIDATION_FAILED');
        assert.equal(err.details?.reason, 'SHA_MISMATCH');
        return true;
      }
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('missing locale returns NOT_FOUND with LOCALE_MISSING (no silent English fallback)', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  assert.throws(
    () => reg.get('trades_intake', 1, 'fr'),
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, 'NOT_FOUND');
      assert.equal(err.details?.reason, 'LOCALE_MISSING');
      return true;
    }
  );

  assert.throws(
    () => reg.latestPublished('trades_intake', 'de'),
    (err) => {
      assert.ok(err instanceof OmniError);
      assert.equal(err.code, 'NOT_FOUND');
      assert.equal(err.details?.reason, 'LOCALE_MISSING');
      return true;
    }
  );
});

test('list() returns all published prompt entries matching schema', () => {
  const reg = createPromptRegistry({ dir: PROMPTS_DIR });
  const entries = reg.list();
  const tradesEntries = entries.filter((e) => e.prompt_id === 'trades_intake');
  assert.equal(tradesEntries.length, 2);

  for (const entry of tradesEntries) {
    assert.equal(entry.prompt_id, 'trades_intake');
    assert.equal(entry.version, 1);
    assert.equal(entry.status, 'PUBLISHED');
    assert.match(entry.content_sha256, /^[a-f0-9]{64}$/);
    assert.ok(['en', 'es'].includes(entry.locale));
  }
});
`;

const testPath = path.join(TEST_AGENT_DIR, 'trades_prompt.test.js');
fs.writeFileSync(testPath, testCode, 'utf8');

console.log('Successfully built trades prompts, manifest, registry, and test suite.');
console.log('enHash:', enHash);
console.log('esHash:', esHash);
