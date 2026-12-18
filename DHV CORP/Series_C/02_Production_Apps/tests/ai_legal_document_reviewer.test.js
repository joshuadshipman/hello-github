/**
 * ai_legal_document_reviewer.test.js
 * Unit and integration tests for AI Legal Document Reviewer for SMBs (Series C)
 */

'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { LegalDocumentReviewer, reviewDocument, CLAUSE_DEFINITIONS } = require('../02_Production_Apps/ai_legal_document_reviewer');

console.log('=== Running ai_legal_document_reviewer test suite ===');

// Test 1: Instantiation and clause definitions
const reviewer = new LegalDocumentReviewer();
assert(reviewer instanceof LegalDocumentReviewer, 'Reviewer should instantiate');
assert(Array.isArray(CLAUSE_DEFINITIONS) && CLAUSE_DEFINITIONS.length >= 6, 'Clause definitions should have standard clauses');
console.log('  [PASS] Reviewer instance and clause registry validated');

// Test 2: Empty document handling
const emptyResult = reviewer.reviewText('');
assert(Array.isArray(emptyResult.risks) && emptyResult.risks.length > 0, 'Empty document returns risks');
assert(Array.isArray(emptyResult.missingClauses) && emptyResult.missingClauses.length > 0, 'Empty document flags missing clauses');
assert(Array.isArray(emptyResult.suggestions) && emptyResult.suggestions.length > 0, 'Empty document provides suggestions');
console.log('  [PASS] Empty document edge case handled safely');

// Test 3: Functional review on sample contract
const samplePath = path.join(__dirname, '..', '02_Production_Apps', 'samples', 'sample_contract.txt');
const sampleResult = reviewDocument(samplePath);

assert(Array.isArray(sampleResult.risks) && sampleResult.risks.length > 0, 'Risks array must be non-empty');
assert(Array.isArray(sampleResult.missingClauses) && sampleResult.missingClauses.length > 0, 'Missing clauses array must be non-empty');
assert(Array.isArray(sampleResult.suggestions) && sampleResult.suggestions.length > 0, 'Suggestions array must be non-empty');

// Validate string elements
assert(sampleResult.risks.every(r => typeof r === 'string' && r.length > 5), 'Every risk must be a descriptive string');
assert(sampleResult.missingClauses.every(c => typeof c === 'string' && c.length > 3), 'Every missing clause must be a valid string');
assert(sampleResult.suggestions.every(s => typeof s === 'string' && s.length > 5), 'Every suggestion must be a descriptive string');

// Specific clause checks on sample contract
assert(sampleResult.risks.some(r => r.includes('Indemnification')), 'Should flag one-sided indemnification in sample');
assert(sampleResult.risks.some(r => r.includes('Limitation of Liability')), 'Should flag missing or unlimited liability in sample');
console.log('  [PASS] Contract text analysis detects specific risks & missing clauses');

// Test 4: CLI Execution check
const cliOutput = execFileSync(process.execPath, [
  path.join(__dirname, '..', '02_Production_Apps', 'ai_legal_document_reviewer.js'),
  samplePath
], { encoding: 'utf8' });

const parsedCli = JSON.parse(cliOutput);
assert(Array.isArray(parsedCli.risks) && parsedCli.risks.length > 0, 'CLI output must parse and include risks');
assert(Array.isArray(parsedCli.missingClauses) && parsedCli.missingClauses.length > 0, 'CLI output must include missingClauses');
assert(Array.isArray(parsedCli.suggestions) && parsedCli.suggestions.length > 0, 'CLI output must include suggestions');
console.log('  [PASS] CLI execution returns valid JSON matching Acceptance Criteria schema');

// Test 5: Adversarial vector check in file comments
const reviewerSource = fs.readFileSync(path.join(__dirname, '..', '02_Production_Apps', 'ai_legal_document_reviewer.js'), 'utf8');
const dodGate = require('C:/Users/17549/scripts/dod_gate.js');
const counted = dodGate.countAdversarialVectors(reviewerSource);
assert(counted >= 3, `Expected at least 3 adversarial vectors, counted ${counted}`);
console.log(`  [PASS] Self-audited adversarial failure vectors present (counted: ${counted})`);

console.log('\n=== All ai_legal_document_reviewer unit tests passed (exit=0) ===\n');
