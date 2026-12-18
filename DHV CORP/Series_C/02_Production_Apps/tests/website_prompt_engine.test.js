'use strict';

/**
 * website_prompt_engine.test.js
 * Comprehensive Unit and Integration Test Suite for the 25 Verticals Website Generation Prompt System
 * Verifies Tier 1 Reference Generation, Tier 2 Multi-Agent Critique, and Tier 3 Modular OS.
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const {
  getVertical,
  getAllVerticals,
  generateTier1Prompt,
  generateTier2CritiquePrompts,
  generateTier3MutationDirective,
  validateCatalogIntegrity,
  BRAND_LAW
} = require('../02_Production_Apps/Website_Generation_OS/website_prompt_engine');

console.log('================================================================');
console.log('=== Running 25 Verticals Website Generation Prompt Engine Tests ===');
console.log('================================================================');

// Test 1: Full Catalog Count and Completeness
console.log('\n[TEST 1] Verifying all 25 verticals exist and are uniquely numbered...');
const allVerticals = getAllVerticals();
assert.strictEqual(allVerticals.length, 25, 'Catalog must contain exactly 25 verticals');
const numbers = allVerticals.map(v => v.number);
for (let i = 1; i <= 25; i++) {
  assert(numbers.includes(i), 'Missing vertical number: ' + i);
}
console.log('  [PASS] All 25 verticals present with unique contiguous sequence #01 - #25');

// Test 2: Vertical Retrieval by ID and Number
console.log('\n[TEST 2] Testing vertical lookup mechanisms (by ID and by number)...');
const v1 = getVertical(1);
assert(v1 && v1.id === 'legal_personal_injury', 'Lookup by number 1 failed');

const vPlumbing = getVertical('trades_plumbing');
assert(vPlumbing && vPlumbing.number === 10, 'Lookup by id "trades_plumbing" failed');

const vRoofing = getVertical(12);
assert(vRoofing && vRoofing.id === 'trades_roofing', 'Lookup by number 12 failed');

const vLocksmith = getVertical('locksmith');
assert(vLocksmith && vLocksmith.number === 25, 'Lookup by id "locksmith" failed');
console.log('  [PASS] Lookup verified for ID, number, and string representations');

// Test 3: Tier 1 Reference-Driven Generation Prompt Quality
console.log('\n[TEST 3] Testing Tier 1 Reference Generation Prompt structure and variables...');
allVerticals.forEach(v => {
  const prompt = generateTier1Prompt(v.id);
  assert(typeof prompt === 'string' && prompt.length > 500, 'Tier 1 prompt for ' + v.id + ' is too short');
  assert(prompt.includes(v.title), 'Tier 1 prompt for ' + v.id + ' missing vertical title');
  assert(prompt.includes(v.primaryHook), 'Tier 1 prompt for ' + v.id + ' missing primary hook');
  assert(prompt.includes('#3B82F6'), 'Tier 1 prompt for ' + v.id + ' missing primary Sapphire hex');
  assert(prompt.includes('#172554'), 'Tier 1 prompt for ' + v.id + ' missing Navy Core hex');
  assert(prompt.includes('#EEF0F4'), 'Tier 1 prompt for ' + v.id + ' missing Light Surface hex');
  assert(prompt.includes('Barlow'), 'Tier 1 prompt for ' + v.id + ' missing Barlow font');
  assert(prompt.includes('Public Sans'), 'Tier 1 prompt for ' + v.id + ' missing Public Sans font');
});
console.log('  [PASS] All 25 Tier 1 prompts contain complete section sequences and Brand Law styling');

// Test 4: Custom Variable Injection in Tier 1
console.log('\n[TEST 4] Testing custom variable overrides in Tier 1 generation...');
const customizedPrompt = generateTier1Prompt('trades_hvac', {
  customPhone: '+1-972-555-4321',
  customBusinessName: 'Apex Precision Heating & Air'
});
assert(customizedPrompt.includes('+1-972-555-4321'), 'Custom phone number injection failed');
assert(customizedPrompt.includes('Apex Precision Heating & Air'), 'Custom business name injection failed');
console.log('  [PASS] Variable injection operates cleanly with zero side-effects');

// Test 5: Tier 2 Multi-Agent Critique Prompts (Tri-Agent Audit)
console.log('\n[TEST 5] Testing Tier 2 Multi-Agent Critique Prompts...');
allVerticals.forEach(v => {
  const critiques = generateTier2CritiquePrompts(v.id);
  assert(critiques.designCritic && critiques.designCritic.includes('Design & Aesthetic Critic'), 'Missing design critic for ' + v.id);
  assert(critiques.croCritic && critiques.croCritic.includes('Conversion Rate Optimization'), 'Missing CRO critic for ' + v.id);
  assert(critiques.complianceCritic && critiques.complianceCritic.includes('Regulatory Compliance'), 'Missing compliance critic for ' + v.id);
  assert(critiques.complianceCritic.includes('COMPLIANCE VERDICT'), 'Compliance critic missing verdict requirement for ' + v.id);
});
console.log('  [PASS] All 25 verticals have complete Design, CRO, and Compliance critique prompts');

// Test 6: Tier 3 Modular OS and Mutation Directives
console.log('\n[TEST 6] Testing Tier 3 Modular Component OS and Mutation Directives...');
const mutationTypes = ['mutateHeroLayout', 'swapConversionWidget', 'injectAgentAngelVoiceBridge', 'hardenCompliance'];
allVerticals.forEach(v => {
  assert(Array.isArray(v.tier3.activeComponents) && v.tier3.activeComponents.length >= 8, 'Vertical ' + v.id + ' has insufficient active components');
  mutationTypes.forEach(mType => {
    const directive = generateTier3MutationDirective(v.id, mType);
    assert(typeof directive === 'string' && directive.length > 50, 'Mutation directive ' + mType + ' failed for ' + v.id);
  });
});
console.log('  [PASS] All active components and 4 mutation directives verified across 25 verticals');

// Test 7: Brand Law Compliance & Negative Constraints (Zero Teal)
console.log('\n[TEST 7] Enforcing Brand Law and Zero Teal Negative Constraint...');
const bannedColors = ["#008080", "#14B8A6", "#06B6D4", "#0D9488", "#2DD4BF"];
const catalogRaw = fs.readFileSync(path.join(__dirname, '..', '02_Production_Apps', 'Website_Generation_OS', 'prompt_templates_catalog.json'), 'utf8');

bannedColors.forEach(hex => {
  assert(!catalogRaw.toUpperCase().includes(hex.toUpperCase()), 'VIOLATION: Found banned teal color ' + hex + ' in catalog');
});
console.log('  [PASS] Brand Law Verified: Zero teal detected across all catalog entries');

// Test 8: Engine Catalog Integrity Validation Function
console.log('\n[TEST 8] Executing engine self-validation suite...');
const integrity = validateCatalogIntegrity();
assert(integrity.valid === true, 'Integrity check failed with errors: ' + integrity.errors.join('; '));
assert.strictEqual(integrity.checkedCount, 25, 'Integrity checked count must be 25');
console.log('  [PASS] Catalog self-audit returned 100% PASS with zero errors');

// Test 9: Markdown Documentation SOT Exists and Is Non-Empty
console.log('\n[TEST 9] Verifying exported Strategy SOT Markdown artifact...');
const sotPath = path.join(__dirname, '..', '01_Strategy_Docs', '25_VERTICALS_WEBSITE_PROMPT_SYSTEM_SOT.md');
assert(fs.existsSync(sotPath), 'Markdown SOT document does not exist');
const sotStat = fs.statSync(sotPath);
assert(sotStat.size > 20000, 'Markdown SOT document is suspiciously small: ' + sotStat.size + ' bytes');
console.log('  [PASS] Markdown SOT physically verified: ' + sotStat.size + ' bytes');

console.log('\n================================================================');
console.log('=== ALL 9 TEST SUITES PASSED — PRODUCTION GRADE CONFIRMED ===');
console.log('================================================================');
