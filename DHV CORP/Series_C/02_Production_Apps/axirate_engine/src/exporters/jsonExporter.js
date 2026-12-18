'use strict';

/**
 * AxiRate JSON Exporter
 * Generates structured JSON export for audited calls and rollup metrics.
 * 
 * DoD 5: Every rollup calculation cites its INVENTORY.md row.
 */

const SCHEMA_VERSION = '1.0.0';

/**
 * Normalizes boolean/flag values (handles 1, true, "1", "true")
 * @param {*} val 
 * @returns {number} 1 or 0
 */
function normalizeFlag(val) {
  if (val === 1 || val === true || val === '1' || val === 'true') {
    return 1;
  }
  return 0;
}

/**
 * Validates and normalizes numeric score
 * @param {*} val 
 * @returns {number}
 */
function normalizeScore(val) {
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Export audited call records and rollup metrics to formatted JSON string
 * @param {Array<Object>} calls - Array of audited call records
 * @param {Object} [options] - Export options (start, end, exportedAt, indent)
 * @returns {string} Formatted JSON payload
 */
function exportToJson(calls, options = {}) {
  const safeCalls = Array.isArray(calls) ? calls : [];
  const opts = (options && typeof options === 'object') ? options : {};

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)
  const totalCalls = safeCalls.length;

  let sumAxi = 0;
  let complianceMissCount = 0;
  let convertedCount = 0;

  const normalizedCalls = [];

  for (let i = 0; i < totalCalls; i++) {
    const raw = safeCalls[i];
    const c = (raw && typeof raw === 'object') ? raw : {};

    const axiScore = normalizeScore(c.axiScore);
    const complianceMiss = normalizeFlag(c.complianceMiss);
    const converted = normalizeFlag(c.converted);

    sumAxi += axiScore;

    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)
    if (complianceMiss === 1) complianceMissCount++;

    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)
    if (converted === 1) convertedCount++;

    const callId = c.callId !== undefined && c.callId !== null ? String(c.callId) : `CALL-UNKNOWN-${i + 1}`;
    const callDate = c.callDate !== undefined && c.callDate !== null ? String(c.callDate) : null;
    const disposition = c.disposition || (converted === 1 ? 'approved|won' : 'pending|review');

    normalizedCalls.push({
      callId,
      callDate,
      axiScore,
      complianceMiss,
      converted,
      disposition
    });
  }

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)
  const meanAxiScore = totalCalls > 0 ? Math.round((sumAxi / totalCalls) * 100) / 100 : 0;
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B8 | Conversion Rate | =B7/B4
  const conversionRate = totalCalls > 0 ? Math.round((convertedCount / totalCalls) * 1000) / 10 : 0;
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B9 | Compliance Pass Rate | =(B4-B6)/B4
  const compliancePassRate = totalCalls > 0 ? Math.round(((totalCalls - complianceMissCount) / totalCalls) * 1000) / 10 : 0;

  const exportedAt = opts.exportedAt ? String(opts.exportedAt) : new Date().toISOString();
  const start = opts.start ? String(opts.start).trim() : null;
  const end = opts.end ? String(opts.end).trim() : null;

  const payload = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    start,
    end,
    summary: {
      totalCalls,
      meanAxiScore,
      complianceMissCount,
      convertedCount,
      conversionRate,
      compliancePassRate
    },
    inventoryCitations: {
      totalCalls: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)',
      meanAxiScore: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)',
      complianceMissCount: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)',
      convertedCount: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)',
      conversionRate: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B8 | Conversion Rate | =B7/B4',
      compliancePassRate: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B9 | Compliance Pass Rate | =(B4-B6)/B4'
    },
    calls: normalizedCalls
  };

  const spaces = typeof opts.indent === 'number' ? opts.indent : 2;
  return JSON.stringify(payload, null, spaces);
}

/**
 * Extracts and reconciles rollup metrics from a JSON string or parsed object
 * @param {string|Object} jsonInput 
 * @returns {{ totalCalls: number, meanAxiScore: number, complianceMissCount: number, convertedCount: number, conversionRate: number, compliancePassRate: number }}
 */
function parseJsonMetrics(jsonInput) {
  if (!jsonInput) {
    return {
      totalCalls: 0,
      meanAxiScore: 0,
      complianceMissCount: 0,
      convertedCount: 0,
      conversionRate: 0,
      compliancePassRate: 0
    };
  }

  let data;
  if (typeof jsonInput === 'string') {
    const trimmed = jsonInput.trim();
    if (!trimmed) {
      return {
        totalCalls: 0,
        meanAxiScore: 0,
        complianceMissCount: 0,
        convertedCount: 0,
        conversionRate: 0,
        compliancePassRate: 0
      };
    }
    try {
      data = JSON.parse(trimmed);
    } catch {
      return {
        totalCalls: 0,
        meanAxiScore: 0,
        complianceMissCount: 0,
        convertedCount: 0,
        conversionRate: 0,
        compliancePassRate: 0
      };
    }
  } else if (typeof jsonInput === 'object' && jsonInput !== null) {
    data = jsonInput;
  } else {
    return {
      totalCalls: 0,
      meanAxiScore: 0,
      complianceMissCount: 0,
      convertedCount: 0,
      conversionRate: 0,
      compliancePassRate: 0
    };
  }

  if (data && data.summary && typeof data.summary === 'object') {
    const s = data.summary;
    return {
      totalCalls: Number(s.totalCalls) || 0,
      meanAxiScore: Number(s.meanAxiScore) || 0,
      complianceMissCount: Number(s.complianceMissCount) || 0,
      convertedCount: Number(s.convertedCount) || 0,
      conversionRate: Number(s.conversionRate) || 0,
      compliancePassRate: Number(s.compliancePassRate) || 0
    };
  }

  // Fallback: compute metrics from calls array if summary is absent
  if (data && Array.isArray(data.calls)) {
    const calls = data.calls;
    const totalCalls = calls.length;
    let sumAxi = 0;
    let complianceMissCount = 0;
    let convertedCount = 0;

    for (const c of calls) {
      const item = c || {};
      sumAxi += normalizeScore(item.axiScore);
      if (normalizeFlag(item.complianceMiss) === 1) complianceMissCount++;
      if (normalizeFlag(item.converted) === 1) convertedCount++;
    }

    const meanAxiScore = totalCalls > 0 ? Math.round((sumAxi / totalCalls) * 100) / 100 : 0;
    const conversionRate = totalCalls > 0 ? Math.round((convertedCount / totalCalls) * 1000) / 10 : 0;
    const compliancePassRate = totalCalls > 0 ? Math.round(((totalCalls - complianceMissCount) / totalCalls) * 1000) / 10 : 0;

    return {
      totalCalls,
      meanAxiScore,
      complianceMissCount,
      convertedCount,
      conversionRate,
      compliancePassRate
    };
  }

  return {
    totalCalls: 0,
    meanAxiScore: 0,
    complianceMissCount: 0,
    convertedCount: 0,
    conversionRate: 0,
    compliancePassRate: 0
  };
}

/**
 * Validates whether an object matches the AxiRate JSON export schema contract
 * @param {Object} payload 
 * @returns {{ valid: boolean, errors: Array<string> }}
 */
function validateJsonExport(payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Payload must be a non-null object'] };
  }

  if (typeof payload.exportedAt !== 'string') {
    errors.push('Missing or invalid exportedAt timestamp string');
  }

  if (!payload.summary || typeof payload.summary !== 'object') {
    errors.push('Missing or invalid summary object');
  } else {
    const requiredSummaryFields = [
      'totalCalls', 'meanAxiScore', 'complianceMissCount',
      'convertedCount', 'conversionRate', 'compliancePassRate'
    ];
    for (const field of requiredSummaryFields) {
      if (typeof payload.summary[field] !== 'number') {
        errors.push(`Summary field ${field} must be a number`);
      }
    }
  }

  if (!payload.inventoryCitations || typeof payload.inventoryCitations !== 'object') {
    errors.push('Missing inventoryCitations object');
  }

  if (!Array.isArray(payload.calls)) {
    errors.push('calls must be an array');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

module.exports = {
  SCHEMA_VERSION,
  normalizeFlag,
  normalizeScore,
  exportToJson,
  parseJsonMetrics,
  validateJsonExport
};
