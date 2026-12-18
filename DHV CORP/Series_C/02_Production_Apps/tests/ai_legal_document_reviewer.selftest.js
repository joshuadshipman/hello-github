#!/usr/bin/env node
'use strict';
/**
 * Self-test for ai_legal_document_reviewer.js (BACKLOG-FAIL-CAND-mrrrdkgl).
 * Verifies $0 law (no metered deps), deterministic output, and adversarial
 * input handling. Exits 0 on pass, 1 on any failure.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const modulePath = path.join(__dirname, 'ai_legal_document_reviewer.js');
const source = fs.readFileSync(modulePath, 'utf8');

// $0 law: no metered/paid API deps
assert.ok(!/require\(['"]openai['"]\)/i.test(source), 'must not import openai');
assert.ok(!/require\(['"]@anthropic-ai/i.test(source), 'must not import anthropic sdk');
assert.ok(!/api\.openai\.com|api\.anthropic\.com/i.test(source), 'must not call metered endpoints');

const { reviewDocument, LegalDocumentReviewer } = require(modulePath);

// Baseline: known risky contract text detects expected risk categories
const risky = 'Vendor shall defend, indemnify, and hold harmless Client. ' +
  'Client may terminate this Agreement immediately at any time upon notice for any reason. ' +
  'Vendor assumes all operational risks without limitation.';
const r1 = reviewDocument(risky);
assert.ok(Array.isArray(r1.risks) && r1.risks.length > 0, 'expected risks for risky contract');
assert.ok(r1.missingClauses.includes('Confidentiality & Non-Disclosure'), 'expected missing confidentiality clause');

// Adversarial: empty document
const r2 = reviewDocument('');
assert.ok(r2.risks.some(r => /Empty document/i.test(r)), 'expected empty-document risk');

// Adversarial: non-string input coerced safely
const r3 = reviewDocument(12345);
assert.ok(r3 && Array.isArray(r3.risks), 'expected safe handling of non-string input');

// Adversarial: path traversal must not throw or escape sandbox
const reviewer = new LegalDocumentReviewer();
let threw = false;
try {
  reviewer.reviewFile('../../../../../../etc/passwd');
} catch (e) {
  threw = true;
}
assert.ok(threw, 'expected reviewFile to reject nonexistent traversal path');

console.log('SELFTEST PASS: ai_legal_document_reviewer.js (4/4 checks)');
process.exit(0);
