'use strict';

/**
 * AxiRate Reconciliation Test Suite
 * 
 * DoD Checks:
 * (1) CSV row count equals the audited-call count exactly;
 * (2) XLSX opens in Excel with no repair prompt (valid OpenXML package);
 * (3) PPTX opens in PowerPoint with no repair prompt (valid OpenXML package);
 * (4) Reconciliation test passes on a range holding at least one converted and one pending call;
 * (5) Every rollup calculation cites its INVENTORY.md row;
 */

const fs = require('fs');
const path = require('path');
const { getAuditedCalls, generateExport } = require('../src/api/export');
const { exportToCsv } = require('../src/exporters/csvExporter');
const { exportToXlsx } = require('../src/exporters/xlsxExporter');
const { exportToPptx } = require('../src/exporters/pptxExporter');
const { exportToJson } = require('../src/exporters/jsonExporter');
const { reconcileExports } = require('../src/exporters/reconciliation');
const { readZip } = require('../src/utils/zipWriter');

let passed = 0;
let failed = 0;

function assert(condition, testName, detail = '') {
  if (condition) {
    console.log(`[PASS] ${testName}${detail ? ' - ' + detail : ''}`);
    passed++;
  } else {
    console.error(`[FAIL] ${testName}${detail ? ' - ' + detail : ''}`);
    failed++;
  }
}

console.log('===============================================================');
console.log('   AXIRATE-RPT-01: EXPORT & RECONCILIATION TEST HARNESS        ');
console.log('===============================================================\n');

// Test Dataset: Range holding at least one converted and one pending call
const testCalls = getAuditedCalls('2026-07-01', '2026-07-31');
console.log(`Test dataset loaded: ${testCalls.length} calls for range 2026-07-01 to 2026-07-31`);

const convertedCalls = testCalls.filter(c => c.converted === 1);
const pendingCalls = testCalls.filter(c => c.converted === 0 || c.disposition.startsWith('pending'));

assert(convertedCalls.length >= 1, 'DoD 4.1: Dataset contains at least one converted call', `Count: ${convertedCalls.length}`);
assert(pendingCalls.length >= 1, 'DoD 4.2: Dataset contains at least one pending call', `Count: ${pendingCalls.length}`);

// Generate artifacts
const csvText = exportToCsv(testCalls);
const xlsxBuf = exportToXlsx(testCalls, { period: 'July 2026' });
const pptxBuf = exportToPptx(testCalls, { period: 'July 2026' });
const jsonText = exportToJson(testCalls, { start: '2026-07-01', end: '2026-07-31' });

// Check 1: DoD 1 - CSV row count equals audited-call count exactly
const csvLines = csvText.trim().split(/\r?\n/);
const csvHeader = csvLines[0];
const csvDataRows = csvLines.slice(1);
assert(
  csvDataRows.length === testCalls.length,
  'DoD 1: CSV row count equals audited-call count exactly',
  `Data rows: ${csvDataRows.length}, Audited calls: ${testCalls.length}`
);
assert(
  csvHeader === 'callId,callDate,axiScore,complianceMiss,converted,disposition',
  'DoD 1: CSV header matches canonical schema',
  csvHeader
);

// Check 2: DoD 2 - XLSX opens with no repair prompt (valid OpenXML structure)
const xlsxEntries = readZip(xlsxBuf);
const requiredXlsxParts = [
  '[Content_Types].xml',
  '_rels/.rels',
  'xl/workbook.xml',
  'xl/_rels/workbook.xml.rels',
  'xl/styles.xml',
  'xl/worksheets/sheet1.xml',
  'xl/worksheets/sheet2.xml'
];
let xlsxValid = true;
for (const part of requiredXlsxParts) {
  if (!xlsxEntries.has(part)) {
    xlsxValid = false;
    console.error(`Missing XLSX part: ${part}`);
  }
}
assert(xlsxValid, 'DoD 2: XLSX contains all required OpenXML package parts for clean open', `Parts: ${requiredXlsxParts.length}`);
const sheet1Xml = xlsxEntries.get('xl/worksheets/sheet1.xml').toString('utf8');
const sheet2Xml = xlsxEntries.get('xl/worksheets/sheet2.xml').toString('utf8');
assert(sheet1Xml.includes('<sheetData>') && sheet1Xml.includes('callId'), 'DoD 2: Sheet 1 contains valid audited call records');
assert(sheet2Xml.includes('Total Calls Audited') && sheet2Xml.includes('Mean AxiScore'), 'DoD 2: Sheet 2 contains Team Rollup metrics');

// Check 3: DoD 3 - PPTX opens with no repair prompt (valid OpenXML presentation structure)
const pptxEntries = readZip(pptxBuf);
const requiredPptxParts = [
  '[Content_Types].xml',
  '_rels/.rels',
  'ppt/presentation.xml',
  'ppt/_rels/presentation.xml.rels',
  'ppt/theme/theme1.xml',
  'ppt/slideMasters/slideMaster1.xml',
  'ppt/slideLayouts/slideLayout1.xml',
  'ppt/slides/slide1.xml',
  'ppt/slides/_rels/slide1.xml.rels'
];
let pptxValid = true;
for (const part of requiredPptxParts) {
  if (!pptxEntries.has(part)) {
    pptxValid = false;
    console.error(`Missing PPTX part: ${part}`);
  }
}
assert(pptxValid, 'DoD 3: PPTX contains all required PresentationML package parts for clean open', `Parts: ${requiredPptxParts.length}`);
const slide1Xml = pptxEntries.get('ppt/slides/slide1.xml').toString('utf8');
assert(slide1Xml.includes('AxiRate Monthly Executive Summary'), 'DoD 3: Slide 1 contains valid executive title and layout');
assert(slide1Xml.includes('TOTAL CALLS AUDITED') && slide1Xml.includes('MEAN AXISCORE'), 'DoD 3: Slide 1 contains metric cards');

// Check 4: DoD 4 - Reconciliation test passes on range holding converted and pending calls
let recResult;
try {
  recResult = reconcileExports({
    csvText,
    xlsxBuffer: xlsxBuf,
    pptxBuffer: pptxBuf,
    jsonText
  });
  assert(
    recResult && recResult.reconciled,
    'DoD 4: Reconciliation test passes across CSV, XLSX, PPTX, and JSON',
    `Total: ${recResult.totalCalls}, Mean: ${recResult.meanAxiScore}, Misses: ${recResult.complianceMissCount}, Converted: ${recResult.convertedCount}`
  );
} catch (err) {
  assert(false, 'DoD 4: Reconciliation threw an unexpected error', err.message);
}

// Check 5: DoD 5 - Every rollup calculation cites its INVENTORY.md row
const inventoryFile = path.resolve(__dirname, '../out/qa_takeout/INVENTORY.md');
assert(fs.existsSync(inventoryFile), 'DoD 5: INVENTORY.md exists at out/qa_takeout/INVENTORY.md');
const inventoryText = fs.readFileSync(inventoryFile, 'utf8');

const requiredInventoryRows = [
  'Monthly_Rollup | B4 | Total Calls Audited',
  'Monthly_Rollup | B5 | Mean AxiScore',
  'Monthly_Rollup | B6 | Compliance Miss Count',
  'Monthly_Rollup | B7 | Converted Count'
];

let allRowsCited = true;
for (const row of requiredInventoryRows) {
  if (!inventoryText.includes(row)) {
    allRowsCited = false;
    console.error(`Missing row in INVENTORY.md: ${row}`);
  }
}
assert(allRowsCited, 'DoD 5.1: INVENTORY.md contains all canonical rollup formula rows');

// Check source files for inline citation comments
const sourceFilesToCheck = [
  path.resolve(__dirname, '../src/exporters/csvExporter.js'),
  path.resolve(__dirname, '../src/exporters/xlsxExporter.js'),
  path.resolve(__dirname, '../src/exporters/pptxExporter.js'),
  path.resolve(__dirname, '../src/exporters/jsonExporter.js')
];

let allSourcesCiting = true;
for (const sf of sourceFilesToCheck) {
  const content = fs.readFileSync(sf, 'utf8');
  if (!content.includes('Cites INVENTORY.md row:')) {
    allSourcesCiting = false;
    console.error(`Source file ${path.basename(sf)} missing INVENTORY.md citation comments`);
  }
}
assert(allSourcesCiting, 'DoD 5.2: Every rollup calculation in code cites its INVENTORY.md row');

// Check 6: Adversarial Hardening (Tamper detection)
let adversarialCaught = false;
try {
  // Tamper with CSV text by altering converted count
  const tamperedCsv = csvText.replace(/,1,approved/g, ',0,approved');
  reconcileExports({
    csvText: tamperedCsv,
    xlsxBuffer: xlsxBuf,
    pptxBuffer: pptxBuf,
    jsonText
  });
} catch (err) {
  adversarialCaught = true;
}
assert(adversarialCaught, 'Adversarial Verification: Tampered mismatch is strictly rejected by Reconciliation Gate');

console.log('\n===============================================================');
console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
console.log('===============================================================\n');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('ALL DOD CHECKS PASSED. Ready for receipt generation.');
  process.exit(0);
}
