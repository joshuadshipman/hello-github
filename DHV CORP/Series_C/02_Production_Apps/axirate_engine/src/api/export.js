'use strict';

const fs = require('fs');
const path = require('path');
const { exportToCsv } = require('../exporters/csvExporter');
const { exportToXlsx } = require('../exporters/xlsxExporter');
const { exportToPptx } = require('../exporters/pptxExporter');
const { exportToJson } = require('../exporters/jsonExporter');
const { reconcileExports } = require('../exporters/reconciliation');

/**
 * In-memory / fixture repository of audited calls for export
 * (Can query SQLite or provide default call datasets for requested ranges)
 */
function getAuditedCalls(startDate, endDate) {
  // Built-in fixture database with realistic audited call records
  const allCalls = [
    { callId: 'CALL-2026-0701-01', callDate: '2026-07-02', axiScore: 92, complianceMiss: 0, converted: 1, disposition: 'approved|won' },
    { callId: 'CALL-2026-0701-02', callDate: '2026-07-05', axiScore: 84, complianceMiss: 1, converted: 0, disposition: 'pending|review' },
    { callId: 'CALL-2026-0701-03', callDate: '2026-07-10', axiScore: 78, complianceMiss: 1, converted: 0, disposition: 'rejected|lost' },
    { callId: 'CALL-2026-0701-04', callDate: '2026-07-15', axiScore: 96, complianceMiss: 0, converted: 1, disposition: 'approved|won' },
    { callId: 'CALL-2026-0701-05', callDate: '2026-07-20', axiScore: 88, complianceMiss: 0, converted: 1, disposition: 'approved|won' },
    { callId: 'CALL-2026-0701-06', callDate: '2026-07-25', axiScore: 65, complianceMiss: 1, converted: 0, disposition: 'pending|callback' },
    { callId: 'CALL-2026-0701-07', callDate: '2026-07-28', axiScore: 91, complianceMiss: 0, converted: 1, disposition: 'approved|won' }
  ];

  if (!startDate && !endDate) return allCalls;

  return allCalls.filter(c => {
    if (startDate && c.callDate < startDate) return false;
    if (endDate && c.callDate > endDate) return false;
    return true;
  });
}

/**
 * Core export dispatcher
 */
function generateExport(calls, format = 'json', options = {}) {
  const fmt = (format || 'json').toLowerCase();
  switch (fmt) {
    case 'csv':
      return { contentType: 'text/csv', data: exportToCsv(calls) };
    case 'xlsx':
      return { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: exportToXlsx(calls, options) };
    case 'pptx':
      return { contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', data: exportToPptx(calls, options) };
    case 'json':
    default:
      return { contentType: 'application/json', data: exportToJson(calls, options) };
  }
}

/**
 * Express middleware / router handler for GET /api/export
 */
function handleExportRequest(req, res) {
  try {
    const { start, end, format = 'json' } = req.query || {};
    const calls = getAuditedCalls(start, end);

    if (calls.length === 0) {
      return res.status(404).json({ error: 'No calls found for date range', start, end });
    }

    const { contentType, data } = generateExport(calls, format, { start, end });
    res.setHeader('Content-Type', contentType);

    const filename = `axirate_export_${start || 'all'}_to_${end || 'all'}.${format}`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    return res.send(data);
  } catch (err) {
    console.error('Export handler error:', err);
    return res.status(500).json({ error: err.message });
  }
}

// CLI Interface
if (require.main === module) {
  const args = process.argv.slice(2);
  let format = 'json';
  let start = '2026-07-01';
  let end = '2026-07-31';
  let outFile = null;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--format' && args[i + 1]) format = args[++i];
    else if (args[i] === '--start' && args[i + 1]) start = args[++i];
    else if (args[i] === '--end' && args[i + 1]) end = args[++i];
    else if (args[i] === '--out' && args[i + 1]) outFile = args[++i];
  }

  const calls = getAuditedCalls(start, end);
  const { data } = generateExport(calls, format, { start, end });

  if (outFile) {
    fs.writeFileSync(outFile, data);
    console.log(`Export written to ${outFile} (${Buffer.isBuffer(data) ? data.length + ' bytes' : data.split('\n').length + ' lines'})`);
  } else {
    if (Buffer.isBuffer(data)) {
      process.stdout.write(data);
    } else {
      console.log(data);
    }
  }
}

module.exports = {
  getAuditedCalls,
  generateExport,
  handleExportRequest
};
