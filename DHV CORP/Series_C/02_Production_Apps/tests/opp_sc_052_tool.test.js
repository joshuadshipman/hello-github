#!/usr/bin/env node
'use strict';
/**
 * Unit tests for OPP-SC-052: Series C Invoice/Contract Data Extractor (Pre-defined Fields)
 */

const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const toolPath = path.resolve(__dirname, '..', 'tools', 'opp_sc_052_tool.js');
const tool = require(toolPath);

function runUnitTests() {
  let passed = 0;

  // 1. Embedded self-test suite (10 checks)
  const selfRes = tool.runSelfTest();
  assert.strictEqual(selfRes.ok, true);
  assert.strictEqual(selfRes.id, 'OPP-SC-052');
  assert.strictEqual(selfRes.checksPassed, 10);
  passed++;

  // 2. Inline hours & multi-currency (EUR) invoice parsing
  const eurInvoice = [
    'Invoice No: EU-2026-77',
    'Vendor: Studio Nord, GmbH',
    'Client: Global Ops, "EMEA" Division',
    'Invoice Date: 12/05/2026',
    'Due Date: 12/20/2026',
    'Payment Terms: Net 15',
    '- Architecture Audit: 12 hrs @ €150.00/hr = €1,800.00',
    '- Prompt Engineering: 4.5 hours x €150.00/hr = €675.00',
    'Subtotal: €2,475.00',
    'VAT (19%): €470.25',
    'Grand Total: €2,945.25'
  ].join('\n');

  const eurRes = tool.extractDocumentFields({ documentId: 'eu-77', text: eurInvoice });
  assert.strictEqual(eurRes.documentType, 'invoice');
  assert.strictEqual(eurRes.fields.currency, 'EUR');
  assert.strictEqual(eurRes.fields.invoice_number, 'EU-2026-77');
  assert.strictEqual(eurRes.fields.issue_date, '2026-12-05');
  assert.strictEqual(eurRes.fields.due_date, '2026-12-20');
  assert.strictEqual(eurRes.fields.billable_hours, 16.5);
  assert.strictEqual(eurRes.fields.subtotal, 2475);
  assert.strictEqual(eurRes.fields.tax_amount, 470.25);
  assert.strictEqual(eurRes.fields.total_amount, 2945.25);
  assert.strictEqual(eurRes.reconciliation.mathVerified, true);
  assert.strictEqual(eurRes.validation.readyForAccountingSync, true);
  passed++;

  // 3. RFC-4180 CSV escaping for commas & quotes in vendor/client names
  const csv = tool.exportResultsToCsv([eurRes]);
  assert.ok(csv.includes('"Studio Nord, GmbH"'), 'Vendor with comma must be CSV-quoted');
  assert.ok(csv.includes('"Global Ops, ""EMEA"" Division"'), 'Client with quotes must escape quotes');
  passed++;

  // 4. Pipe unit-based line items + subtotal mismatch detection
  const unitInvoice = [
    'Invoice #: UNIT-900',
    'From: BuildCraft Co',
    'Bill To: Peak Trades LLC',
    'Date: 2026-12-09',
    'Setup Package | 2 | $500.00 | $1,000.00',
    'Support Seat | 5 | $100.00 | $500.00',
    'Subtotal: $1,200.00',
    'Total Due: $1,200.00'
  ].join('\n');
  const unitRes = tool.extractDocumentFields({ documentId: 'unit-900', text: unitInvoice });
  assert.strictEqual(unitRes.fields.line_items.length, 2);
  assert.strictEqual(unitRes.reconciliation.computedLineSubtotal, 1500);
  assert.strictEqual(unitRes.reconciliation.statedSubtotal, 1200);
  assert.strictEqual(unitRes.reconciliation.mathVerified, false);
  assert.strictEqual(unitRes.validation.readyForAccountingSync, false);
  passed++;

  // 5. CLI --demo and --extract real subprocess execution
  const demoOut = execFileSync(process.execPath, [toolPath, '--demo'], {
    encoding: 'utf8',
    windowsHide: true
  });
  const demoJson = JSON.parse(demoOut);
  assert.strictEqual(demoJson.demoPacket.itemId, 'OPP-SC-052');
  assert.strictEqual(demoJson.stagedOutreach.sent, false);
  assert.strictEqual(demoJson.stagedOutreach.autoSendBlocked, true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opp-sc-052-cli-'));
  try {
    const sampleFile = path.join(tmpDir, 'sample_invoice.txt');
    fs.writeFileSync(sampleFile, tool.SAMPLE_INVOICE_TEXT, 'utf8');
    const cliExtractOut = execFileSync(process.execPath, [toolPath, '--extract', sampleFile, '--format', 'json'], {
      encoding: 'utf8',
      windowsHide: true
    });
    const parsedExtract = JSON.parse(cliExtractOut);
    assert.strictEqual(parsedExtract.fields.invoice_number, 'INV-2026-4410');
    assert.strictEqual(parsedExtract.reconciliation.mathVerified, true);

    const cliCsvOut = execFileSync(process.execPath, [toolPath, '--extract', sampleFile, '--format', 'csv'], {
      encoding: 'utf8',
      windowsHide: true
    });
    assert.ok(cliCsvOut.includes('INV-2026-4410'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  passed++;

  console.log(`[PASS] OPP-SC-052 unit tests passed (${passed}/5 suites, 10/10 self-test checks)`);
}

runUnitTests();
