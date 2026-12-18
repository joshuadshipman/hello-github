'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');

const {
  createTemplateRegistry,
  checkTemplate,
  countSegments,
  isGsm7,
  renderTemplate,
  BANNED_SHORTENERS,
  MAX_ALLOWED_SEGMENTS
} = require('../../../src/channels/sms/templates');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

test('SMS Template Registry & Validation (OMNI-SMS-014)', async (suite) => {
  const schemaPath = path.resolve(__dirname, '../../../schemas/sms_template.schema.json');
  const schemaContent = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));

  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const validateSchema = ajv.compile(schemaContent);

  await suite.test('Module structure and clean-room invariants: zero process.env and console.*', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/templates.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(typeof createTemplateRegistry, 'function');
    assert.equal(typeof checkTemplate, 'function');
    assert.equal(typeof countSegments, 'function');
    assert.equal(typeof isGsm7, 'function');
    assert.equal(typeof renderTemplate, 'function');
    assert.equal(MAX_ALLOWED_SEGMENTS, 3);
    assert.deepEqual(BANNED_SHORTENERS, ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly']);

    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'templates.js must not reference process.env');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'templates.js must not reference console.*');

    const deleteMatches = (content.match(/delete\s*\(/g) || []).length;
    assert.equal(deleteMatches, 0, 'templates.js must not contain delete( calls');
  });

  await suite.test('JSON Schema: sms_template.schema.json validates valid and invalid template definitions', () => {
    const validTemplate = {
      template_id: 'tmpl_appt_reminder_01',
      version: '1.0',
      purpose: 'TRANSACTIONAL',
      locale: 'en',
      body: 'Hello {{customer_name}}, your appointment with {{business_name}} is at {{time}}.',
      required_vars: ['customer_name', 'business_name', 'time']
    };
    assert.equal(validateSchema(validTemplate), true);

    const invalidPurpose = {
      ...validTemplate,
      purpose: 'PROMOTIONAL_INVALID'
    };
    assert.equal(validateSchema(invalidPurpose), false);

    const missingRequired = {
      template_id: 'tmpl_01',
      version: '1.0'
    };
    assert.equal(validateSchema(missingRequired), false);
  });

  await suite.test('DoD: countSegments gives 1 segment for 160 GSM-7 characters, 2 for 161, 1 for 70 UCS-2 characters and 2 for 71', () => {
    // GSM-7 testing (standard ASCII alphabet)
    const gsm160 = 'A'.repeat(160);
    assert.equal(isGsm7(gsm160), true);
    assert.equal(countSegments(gsm160), 1, '160 GSM-7 characters must equal 1 segment');

    const gsm161 = 'A'.repeat(161);
    assert.equal(isGsm7(gsm161), true);
    assert.equal(countSegments(gsm161), 2, '161 GSM-7 characters must equal 2 segments');

    // UCS-2 testing (includes non-GSM-7 unicode character like emoji or accented letter)
    const ucs70 = 'Hola mundo '.repeat(6) + '😀'; // Non-GSM unicode emoji
    assert.equal(isGsm7(ucs70), false);
    // Pad to exact length of 70 UTF-16 code units
    const ucsPad70 = '😀' + 'A'.repeat(68);
    assert.equal(ucsPad70.length, 70); // emoji (2 code units) + 68 = 70
    assert.equal(isGsm7(ucsPad70), false);
    assert.equal(countSegments(ucsPad70), 1, '70 UCS-2 characters must equal 1 segment');

    const ucsPad71 = '😀' + 'A'.repeat(69);
    assert.equal(ucsPad71.length, 71);
    assert.equal(isGsm7(ucsPad71), false);
    assert.equal(countSegments(ucsPad71), 2, '71 UCS-2 characters must equal 2 segments');

    // Zero-length check
    assert.equal(countSegments(''), 0);
  });

  await suite.test('DoD: A MARKETING template without the word STOP is rejected with named rule OPT_OUT_LANGUAGE_MISSING', () => {
    const marketingWithoutStop = {
      template_id: 'tmpl_promo_01',
      version: '1.0',
      purpose: 'MARKETING',
      locale: 'en',
      body: 'Get 20% off all plumbing services this week only! Call now to book.',
      required_vars: []
    };

    const result = checkTemplate(marketingWithoutStop);
    assert.equal(result.ok, false);
    assert.equal(result.rule, 'OPT_OUT_LANGUAGE_MISSING');

    // When STOP is added, it passes opt-out validation
    const marketingWithStop = {
      ...marketingWithoutStop,
      body: 'Get 20% off plumbing services this week! Call now. Reply STOP to cancel.'
    };
    const validResult = checkTemplate(marketingWithStop);
    assert.equal(validResult.ok, true);
  });

  await suite.test('DoD: A template containing each of the five shortener hosts is rejected with named rule URL_SHORTENER_BANNED', () => {
    const shorteners = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly'];

    for (const host of shorteners) {
      const tmpl = {
        template_id: `tmpl_shortener_${host.replace(/\./g, '_')}`,
        version: '1.0',
        purpose: 'TRANSACTIONAL',
        locale: 'en',
        body: `Your tracking link is available at https://${host}/xyz123`,
        required_vars: []
      };

      const result = checkTemplate(tmpl);
      assert.equal(result.ok, false, `Template with ${host} must be rejected`);
      assert.equal(result.rule, 'URL_SHORTENER_BANNED');
      assert.equal(result.shortener, host);
    }
  });

  await suite.test('DoD: A body containing "https://contact.example.com/x" is not flagged', () => {
    const normalUrlTemplate = {
      template_id: 'tmpl_normal_url',
      version: '1.0',
      purpose: 'TRANSACTIONAL',
      locale: 'en',
      body: 'Please visit https://contact.example.com/x to view your work order details.',
      required_vars: []
    };

    const result = checkTemplate(normalUrlTemplate);
    assert.equal(result.ok, true);
    assert.equal(result.segments, 1);
  });

  await suite.test('DoD: Constructing the registry with a template id that has no "es" version throws VALIDATION_FAILED', () => {
    // English-only template definition without Spanish counterpart
    const englishOnlyTemplates = [
      {
        template_id: 'tmpl_invoice_ready',
        version: '1.0',
        purpose: 'TRANSACTIONAL',
        locale: 'en',
        body: 'Your invoice for {{amount}} is ready. Reply HELP for help, STOP to opt out.',
        required_vars: ['amount']
      }
    ];

    assert.throws(
      () => createTemplateRegistry(englishOnlyTemplates),
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.match(err.message, /no "es" \(Spanish\) version/);
        return true;
      }
    );

    // Bilingual pair passes registry construction cleanly
    const bilingualTemplates = [
      {
        template_id: 'tmpl_invoice_ready',
        version: '1.0',
        purpose: 'TRANSACTIONAL',
        locale: 'en',
        body: 'Your invoice for {{amount}} is ready.',
        required_vars: ['amount']
      },
      {
        template_id: 'tmpl_invoice_ready',
        version: '1.0',
        purpose: 'TRANSACTIONAL',
        locale: 'es',
        body: 'Su factura por {{amount}} está lista.',
        required_vars: ['amount']
      }
    ];

    const registry = createTemplateRegistry(bilingualTemplates);
    assert.ok(registry);
    assert.equal(typeof registry.render, 'function');
    assert.equal(typeof registry.get, 'function');
    assert.equal(registry.list().length, 2);
  });

  await suite.test('render: Substitutes variable tokens, enforces required variables, and refuses unresolved tokens', () => {
    const registry = createTemplateRegistry([
      {
        template_id: 'tmpl_job_confirm',
        version: '1.0',
        purpose: 'TRANSACTIONAL',
        locale: 'en',
        body: 'Hi {{customer_name}}, {{service_tech}} will arrive between {{window}}.',
        required_vars: ['customer_name', 'service_tech', 'window']
      },
      {
        template_id: 'tmpl_job_confirm',
        version: '1.0',
        purpose: 'TRANSACTIONAL',
        locale: 'es',
        body: 'Hola {{customer_name}}, {{service_tech}} llegará entre {{window}}.',
        required_vars: ['customer_name', 'service_tech', 'window']
      }
    ]);

    // 1. Successful render in English
    const enText = registry.render('tmpl_job_confirm', 'en', {
      customer_name: 'Alice',
      service_tech: 'Bob',
      window: '9 AM - 11 AM'
    });
    assert.equal(enText, 'Hi Alice, Bob will arrive between 9 AM - 11 AM.');

    // 2. Successful render in Spanish with dialect fallback (es-MX -> es)
    const esText = registry.render('tmpl_job_confirm', 'es-MX', {
      customer_name: 'Carlos',
      service_tech: 'Elena',
      window: '14:00 - 16:00'
    });
    assert.equal(esText, 'Hola Carlos, Elena llegará entre 14:00 - 16:00.');

    // 3. Missing required variable throws VALIDATION_FAILED
    assert.throws(
      () => registry.render('tmpl_job_confirm', 'en', {
        customer_name: 'Alice',
        service_tech: 'Bob'
        // window is missing
      }),
      (err) => {
        assert.ok(err instanceof OmniError);
        assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
        assert.match(err.message, /Missing required template variable: "window"/);
        return true;
      }
    );
  });

  await suite.test('checkTemplate: Refuses templates exceeding 3 segments with SEGMENT_LIMIT_EXCEEDED', () => {
    const excessiveTemplate = {
      template_id: 'tmpl_too_long',
      version: '1.0',
      purpose: 'TRANSACTIONAL',
      locale: 'en',
      body: 'A'.repeat(500), // 500 GSM characters = 4 segments (> 3 segments)
      required_vars: []
    };

    const result = checkTemplate(excessiveTemplate);
    assert.equal(result.ok, false);
    assert.equal(result.rule, 'SEGMENT_LIMIT_EXCEEDED');
  });
});
