'use strict';

/**
 * AxiRate CSV Exporter
 * Generates canonical CSV export of audited calls.
 * 
 * DoD 1: CSV row count equals audited-call count exactly.
 */

function escapeCsvField(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export calls to CSV string
 * @param {Array<Object>} calls
 * @returns {string}
 */
function exportToCsv(calls) {
  const headers = ['callId', 'callDate', 'axiScore', 'complianceMiss', 'converted', 'disposition'];
  const lines = [headers.join(',')];

  for (const c of calls) {
    const row = [
      escapeCsvField(c.callId),
      escapeCsvField(c.callDate),
      escapeCsvField(c.axiScore),
      escapeCsvField(c.complianceMiss ? 1 : 0),
      escapeCsvField(c.converted ? 1 : 0),
      escapeCsvField(c.disposition || (c.converted ? 'approved|won' : 'pending|review'))
    ];
    lines.push(row.join(','));
  }

  // Ensure trailing newline
  return lines.join('\n') + '\n';
}

/**
 * Parse CSV and extract metrics for reconciliation
 * @param {string} csvText
 * @returns {{ totalCalls: number, meanAxiScore: number, complianceMissCount: number, convertedCount: number, rowCount: number }}
 */
function parseCsvMetrics(csvText) {
  const rawLines = csvText.trim().split(/\r?\n/).filter(l => l.length > 0);
  if (rawLines.length === 0) {
    return { totalCalls: 0, meanAxiScore: 0, complianceMissCount: 0, convertedCount: 0, rowCount: 0 };
  }

  const header = rawLines[0].split(',');
  const dataRows = rawLines.slice(1);

  const idxAxi = header.indexOf('axiScore');
  const idxMiss = header.indexOf('complianceMiss');
  const idxConv = header.indexOf('converted');

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)
  const totalCalls = dataRows.length;

  let sumAxi = 0;
  let complianceMissCount = 0;
  let convertedCount = 0;

  for (const rowStr of dataRows) {
    const parts = rowStr.split(',');
    const axi = parseFloat(parts[idxAxi]) || 0;
    const miss = parseInt(parts[idxMiss], 10) || 0;
    const conv = parseInt(parts[idxConv], 10) || 0;

    sumAxi += axi;
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)
    complianceMissCount += miss;
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)
    convertedCount += conv;
  }

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)
  const meanAxiScore = totalCalls > 0 ? Math.round((sumAxi / totalCalls) * 100) / 100 : 0;

  return {
    totalCalls,
    meanAxiScore,
    complianceMissCount,
    convertedCount,
    rowCount: dataRows.length
  };
}

module.exports = {
  exportToCsv,
  parseCsvMetrics
};
