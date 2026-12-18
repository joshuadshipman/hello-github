'use strict';

const { parseCsvMetrics } = require('./csvExporter');
const { parseXlsxMetrics } = require('./xlsxExporter');
const { parsePptxMetrics } = require('./pptxExporter');
const { parseJsonMetrics } = require('./jsonExporter');

/**
 * AxiRate Reconciliation Engine
 * 
 * Asserts total calls audited, mean AxiScore, compliance-miss count and converted count
 * are IDENTICAL across CSV, XLSX and PPTX (and JSON) for the same date range.
 * Any mismatch throws and fails the build.
 */
function reconcileExports({ csvText, xlsxBuffer, pptxBuffer, jsonText }) {
  const csvMetrics = parseCsvMetrics(csvText);
  const xlsxMetrics = parseXlsxMetrics(xlsxBuffer);
  const pptxMetrics = parsePptxMetrics(pptxBuffer);
  const jsonMetrics = jsonText ? parseJsonMetrics(jsonText) : null;

  const mismatches = [];

  // Check 1: totalCalls
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)
  if (csvMetrics.totalCalls !== xlsxMetrics.totalCalls) {
    mismatches.push(`totalCalls mismatch between CSV (${csvMetrics.totalCalls}) and XLSX (${xlsxMetrics.totalCalls})`);
  }
  if (csvMetrics.totalCalls !== pptxMetrics.totalCalls) {
    mismatches.push(`totalCalls mismatch between CSV (${csvMetrics.totalCalls}) and PPTX (${pptxMetrics.totalCalls})`);
  }
  if (jsonMetrics && csvMetrics.totalCalls !== jsonMetrics.totalCalls) {
    mismatches.push(`totalCalls mismatch between CSV (${csvMetrics.totalCalls}) and JSON (${jsonMetrics.totalCalls})`);
  }

  // Check 2: meanAxiScore
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)
  if (Math.abs(csvMetrics.meanAxiScore - xlsxMetrics.meanAxiScore) > 0.001) {
    mismatches.push(`meanAxiScore mismatch between CSV (${csvMetrics.meanAxiScore}) and XLSX (${xlsxMetrics.meanAxiScore})`);
  }
  if (Math.abs(csvMetrics.meanAxiScore - pptxMetrics.meanAxiScore) > 0.001) {
    mismatches.push(`meanAxiScore mismatch between CSV (${csvMetrics.meanAxiScore}) and PPTX (${pptxMetrics.meanAxiScore})`);
  }
  if (jsonMetrics && Math.abs(csvMetrics.meanAxiScore - jsonMetrics.meanAxiScore) > 0.001) {
    mismatches.push(`meanAxiScore mismatch between CSV (${csvMetrics.meanAxiScore}) and JSON (${jsonMetrics.meanAxiScore})`);
  }

  // Check 3: complianceMissCount
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)
  if (csvMetrics.complianceMissCount !== xlsxMetrics.complianceMissCount) {
    mismatches.push(`complianceMissCount mismatch between CSV (${csvMetrics.complianceMissCount}) and XLSX (${xlsxMetrics.complianceMissCount})`);
  }
  if (csvMetrics.complianceMissCount !== pptxMetrics.complianceMissCount) {
    mismatches.push(`complianceMissCount mismatch between CSV (${csvMetrics.complianceMissCount}) and PPTX (${pptxMetrics.complianceMissCount})`);
  }
  if (jsonMetrics && csvMetrics.complianceMissCount !== jsonMetrics.complianceMissCount) {
    mismatches.push(`complianceMissCount mismatch between CSV (${csvMetrics.complianceMissCount}) and JSON (${jsonMetrics.complianceMissCount})`);
  }

  // Check 4: convertedCount
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)
  if (csvMetrics.convertedCount !== xlsxMetrics.convertedCount) {
    mismatches.push(`convertedCount mismatch between CSV (${csvMetrics.convertedCount}) and XLSX (${xlsxMetrics.convertedCount})`);
  }
  if (csvMetrics.convertedCount !== pptxMetrics.convertedCount) {
    mismatches.push(`convertedCount mismatch between CSV (${csvMetrics.convertedCount}) and PPTX (${pptxMetrics.convertedCount})`);
  }
  if (jsonMetrics && csvMetrics.convertedCount !== jsonMetrics.convertedCount) {
    mismatches.push(`convertedCount mismatch between CSV (${csvMetrics.convertedCount}) and JSON (${jsonMetrics.convertedCount})`);
  }

  // DoD 1: CSV row count equals audited call count exactly
  if (csvMetrics.rowCount !== csvMetrics.totalCalls) {
    mismatches.push(`DoD 1 violation: CSV data row count (${csvMetrics.rowCount}) does not equal totalCalls (${csvMetrics.totalCalls})`);
  }

  if (mismatches.length > 0) {
    const err = new Error('Reconciliation Gate Failed:\n' + mismatches.map(m => '  - ' + m).join('\n'));
    err.mismatches = mismatches;
    throw err;
  }

  return {
    reconciled: true,
    totalCalls: csvMetrics.totalCalls,
    meanAxiScore: csvMetrics.meanAxiScore,
    complianceMissCount: csvMetrics.complianceMissCount,
    convertedCount: csvMetrics.convertedCount,
    csvRowCount: csvMetrics.rowCount
  };
}

module.exports = {
  reconcileExports
};
