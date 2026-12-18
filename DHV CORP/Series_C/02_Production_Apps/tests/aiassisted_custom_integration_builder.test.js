/**
 * Unit Test Suite for AI-Assisted Custom Integration Builder (Series C)
 * File: DHV CORP/Series_C/tests/aiassisted_custom_integration_builder.test.js
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const APP_PATH = path.join(__dirname, '..', '02_Production_Apps', 'aiassisted_custom_integration_builder.js');
const {
  CustomIntegrationBuilder,
  SchemaMapper,
  IntegrationPipeline,
  calculateStringSimilarity,
  normalizeFieldName,
  THEME
} = require(APP_PATH);

console.log('=== Running Tests for aiassisted_custom_integration_builder.js ===\n');

let pass = 0;
let total = 0;

function it(desc, fn) {
  total++;
  try {
    fn();
    pass++;
    console.log(`  [PASS] ${desc}`);
  } catch (err) {
    console.error(`  [FAIL] ${desc}: ${err.message}`);
    throw err;
  }
}

// 1. Brand Law & Theme Tests
it('THEME conforms to Brand Law palette (Sapphire, Navy, Platinum)', () => {
  assert.strictEqual(THEME.sapphire, '#3b82f6');
  assert.strictEqual(THEME.navy, '#172554');
  assert.strictEqual(THEME.platinum, '#e5e7eb');
});

// 2. Semantic Heuristic & Similarity Tests
it('normalizeFieldName cleans punctuation and converts to lowercase', () => {
  assert.strictEqual(normalizeFieldName('Client_Email-Address!'), 'clientemailaddress');
  assert.strictEqual(normalizeFieldName('   Cust ID  '), 'custid');
});

it('calculateStringSimilarity returns 1.0 for identical fields', () => {
  const score = calculateStringSimilarity('claimantId', 'claimantId');
  assert.strictEqual(score, 1.0);
});

it('calculateStringSimilarity recognizes synonyms from SYNONYM_MAP', () => {
  const emailScore = calculateStringSimilarity('e_mail', 'contact_email');
  assert(emailScore >= 0.9, `Expected email synonym match >= 0.9, got ${emailScore}`);

  const amtScore = calculateStringSimilarity('amt', 'price');
  assert(amtScore >= 0.9, `Expected amount synonym match >= 0.9, got ${amtScore}`);
});

it('calculateStringSimilarity returns 0 for completely unrelated fields', () => {
  const score = calculateStringSimilarity('airplane_wing', 'phone_number');
  assert(score < 0.3, `Expected low score, got ${score}`);
});

// 3. SchemaMapper Tests
it('SchemaMapper infers mappings between disparate source and target schemas', () => {
  const mapper = new SchemaMapper();
  const source = {
    properties: {
      cust_id: { type: 'string' },
      client_name: { type: 'string' },
      contact_email: { type: 'string' },
      fee_amt: { type: 'string' }
    }
  };
  const target = {
    properties: {
      id: { type: 'string' },
      name: { type: 'string' },
      email: { type: 'string' },
      amount: { type: 'number' },
      notes: { type: 'string' }
    }
  };

  const result = mapper.inferMapping(source, target);
  assert.strictEqual(result.totalTargetFields, 5);
  assert.strictEqual(result.mappedFields, 4);
  assert.strictEqual(result.unmappedFields, 1);

  const amountMap = result.mappings.find(m => m.targetField === 'amount');
  assert(amountMap, 'amount mapping must exist');
  assert.strictEqual(amountMap.sourceField, 'fee_amt');
  assert.strictEqual(amountMap.transform, 'to_number');

  const notesMap = result.mappings.find(m => m.targetField === 'notes');
  assert.strictEqual(notesMap.sourceField, null);
  assert.strictEqual(notesMap.transform, 'default_value');
});

it('SchemaMapper protects against prototype pollution keys', () => {
  const mapper = new SchemaMapper();
  const maliciousSource = {
    properties: {
      __proto__: { type: 'string' },
      constructor: { type: 'string' },
      valid_field: { type: 'string' }
    }
  };
  const target = {
    properties: {
      field: { type: 'string' }
    }
  };
  const result = mapper.inferMapping(maliciousSource, target);
  const mappedTargets = result.mappings.map(m => m.targetField);
  assert(!mappedTargets.includes('__proto__'));
  assert(!mappedTargets.includes('constructor'));
});

// 4. IntegrationPipeline Execution Tests
it('IntegrationPipeline executes MAP, FILTER, and VALIDATE stages correctly', () => {
  const pipeline = new IntegrationPipeline({ name: 'ClaimBatchPipeline' });
  pipeline.addStage({
    type: 'MAP',
    mappings: [
      { sourceField: 'raw_id', targetField: 'id', transform: 'direct' },
      { sourceField: 'full_name', targetField: 'name', transform: 'trim' },
      { sourceField: 'email', targetField: 'email', transform: 'lowercase' },
      { sourceField: 'balance', targetField: 'amount', transform: 'to_number' },
      { sourceField: 'tax_no', targetField: 'taxId', transform: 'mask_pii' }
    ]
  });
  pipeline.addStage({
    type: 'FILTER',
    field: 'amount',
    operator: 'gt',
    value: 50
  });
  pipeline.addStage({
    type: 'VALIDATE',
    requiredFields: ['id', 'name', 'email']
  });

  const rawData = [
    { raw_id: 'R-1', full_name: ' John Doe ', email: 'JOHN@EXAMPLE.COM', balance: '120.50', tax_no: '123456789' },
    { raw_id: 'R-2', full_name: 'Jane Smith', email: 'jane@example.com', balance: '25.00', tax_no: '987654321' }, // Filtered out (<= 50)
    { raw_id: 'R-3', full_name: 'Bob Ross', email: '', balance: '200.00', tax_no: '555443333' } // Filtered out by validate (empty email)
  ];

  const exec = pipeline.execute(rawData);
  assert.strictEqual(exec.success, true);
  assert.strictEqual(exec.inputCount, 3);
  assert.strictEqual(exec.outputCount, 1);

  const finalRecord = exec.records[0];
  assert.strictEqual(finalRecord.id, 'R-1');
  assert.strictEqual(finalRecord.name, 'John Doe');
  assert.strictEqual(finalRecord.email, 'john@example.com');
  assert.strictEqual(finalRecord.amount, 120.50);
  assert.strictEqual(finalRecord.taxId, '12*****89');
});

it('IntegrationPipeline rejects datasets exceeding MAX_RECORDS boundary', () => {
  const pipeline = new IntegrationPipeline();
  const oversized = new Array(10001).fill({ a: 1 });
  assert.throws(() => pipeline.execute(oversized), /Record count exceeds maximum allowed limit/);
});

// 5. Code & Dashboard Generation Tests
it('CustomIntegrationBuilder generates runnable standalone module code', () => {
  const builder = new CustomIntegrationBuilder();
  const config = { name: 'AutoClaimSync' };
  const mapping = {
    mappings: [
      { sourceField: 'id', targetField: 'externalId', transform: 'direct' },
      { sourceField: 'amt', targetField: 'amount', transform: 'to_number' }
    ]
  };

  const code = builder.generateIntegrationModule(config, mapping);
  assert(code.includes('Standalone Integration Runner'));
  assert(code.includes(THEME.sapphire));
  assert(code.includes('transformRecord'));
  assert(code.includes('processBatch'));

  // Ensure generated code has valid syntax
  assert.doesNotThrow(() => new Function(code), 'Generated code must compile without syntax errors');
});

it('CustomIntegrationBuilder renders Liquid Glass & Chrome HTML dashboard preview', () => {
  const builder = new CustomIntegrationBuilder();
  const html = builder.renderDashboardHTML({
    integrationName: 'Claims EDI Gateway',
    mappedCount: 8,
    totalCount: 10,
    sourceName: 'Billing System',
    targetName: 'Core Claims'
  });

  assert(html.includes('liquid-glass-card'));
  assert(html.includes(THEME.sapphire));
  assert(html.includes(THEME.navy));
  assert(html.includes(THEME.platinum));
  assert(html.includes('Claims EDI Gateway'));
  assert(html.includes('8 / 10'));
});

// 6. CLI Execution Test
it('aiassisted_custom_integration_builder.js CLI --test outputs deterministic JSON and exits 0', () => {
  const output = execFileSync(process.execPath, [APP_PATH, '--test'], { encoding: 'utf8' });
  const parsed = JSON.parse(output.trim());
  assert.strictEqual(parsed.status, 'SUCCESS');
  assert.strictEqual(parsed.builder, 'CustomIntegrationBuilder');
  assert.strictEqual(parsed.version, '1.0.0');
  assert.strictEqual(parsed.recordsInput, 3);
  assert.strictEqual(parsed.recordsOutput, 2);
  assert(parsed.htmlPreviewBytes > 500);
});

// 7. Adversarial Vectors Test
it('dod_gate detects all 3 self-audited adversarial failure vectors in code', () => {
  const dodGate = require('C:/Users/17549/scripts/dod_gate.js');
  const content = fs.readFileSync(APP_PATH, 'utf8');
  const count = dodGate.countAdversarialVectors(content);
  assert(count >= 3, `Expected >= 3 adversarial failure vectors, got ${count}`);
});

console.log(`\nAll ${pass}/${total} unit tests passed successfully!`);
process.exit(0);
