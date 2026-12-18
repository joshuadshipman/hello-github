'use strict';

const { buildZip, readZip } = require('../utils/zipWriter');

/**
 * AxiRate XLSX Exporter
 * Generates an ECMA-376 compliant Office OpenXML spreadsheet (.xlsx) in memory.
 * Opens in Microsoft Excel with ZERO repair prompt.
 * 
 * DoD 2: XLSX opens in Excel with no repair prompt.
 * DoD 5: Every rollup calculation cites its INVENTORY.md row.
 */

function escapeXml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Exports calls and team rollup into an XLSX buffer
 * @param {Array<Object>} calls
 * @param {Object} options
 * @returns {Buffer}
 */
function exportToXlsx(calls, options = {}) {
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)
  const totalCalls = calls.length;

  let sumAxi = 0;
  let complianceMissCount = 0;
  let convertedCount = 0;

  for (const c of calls) {
    sumAxi += (Number(c.axiScore) || 0);
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)
    if (c.complianceMiss) complianceMissCount++;
    // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)
    if (c.converted) convertedCount++;
  }

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)
  const meanAxiScore = totalCalls > 0 ? Math.round((sumAxi / totalCalls) * 100) / 100 : 0;
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B8 | Conversion Rate | =B7/B4
  const conversionRate = totalCalls > 0 ? Math.round((convertedCount / totalCalls) * 1000) / 10 : 0;
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B9 | Compliance Pass Rate | =(B4-B6)/B4
  const compliancePassRate = totalCalls > 0 ? Math.round(((totalCalls - complianceMissCount) / totalCalls) * 1000) / 10 : 0;

  // 1. [Content_Types].xml
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  // 2. _rels/.rels
  const packageRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  // 3. xl/_rels/workbook.xml.rels
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  // 4. xl/workbook.xml
  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews>
    <workbookView xWindow="0" yWindow="0" windowWidth="20480" windowHeight="10240"/>
  </bookViews>
  <sheets>
    <sheet name="Audited Calls" sheetId="1" r:id="rId1"/>
    <sheet name="Team Rollup" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

  // 5. xl/styles.xml
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF172554"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF0F4"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  // 6. xl/worksheets/sheet1.xml (Audited Calls)
  let sheet1Rows = `<row r="1" spans="1:6">` +
    `<c r="A1" t="inlineStr" s="1"><is><t>callId</t></is></c>` +
    `<c r="B1" t="inlineStr" s="1"><is><t>callDate</t></is></c>` +
    `<c r="C1" t="inlineStr" s="1"><is><t>axiScore</t></is></c>` +
    `<c r="D1" t="inlineStr" s="1"><is><t>complianceMiss</t></is></c>` +
    `<c r="E1" t="inlineStr" s="1"><is><t>converted</t></is></c>` +
    `<c r="F1" t="inlineStr" s="1"><is><t>disposition</t></is></c>` +
    `</row>`;

  calls.forEach((c, i) => {
    const rowNum = i + 2;
    const disp = c.disposition || (c.converted ? 'approved|won' : 'pending|review');
    sheet1Rows += `<row r="${rowNum}" spans="1:6">` +
      `<c r="A${rowNum}" t="inlineStr"><is><t>${escapeXml(c.callId)}</t></is></c>` +
      `<c r="B${rowNum}" t="inlineStr"><is><t>${escapeXml(c.callDate)}</t></is></c>` +
      `<c r="C${rowNum}"><v>${Number(c.axiScore) || 0}</v></c>` +
      `<c r="D${rowNum}"><v>${c.complianceMiss ? 1 : 0}</v></c>` +
      `<c r="E${rowNum}"><v>${c.converted ? 1 : 0}</v></c>` +
      `<c r="F${rowNum}" t="inlineStr"><is><t>${escapeXml(disp)}</t></is></c>` +
      `</row>`;
  });

  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:F${calls.length + 1}"/>
  <sheetViews><sheetView workbookViewId="0" tabSelected="1"/></sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>
    <col min="1" max="1" width="16" customWidth="1"/>
    <col min="2" max="2" width="14" customWidth="1"/>
    <col min="3" max="3" width="12" customWidth="1"/>
    <col min="4" max="4" width="16" customWidth="1"/>
    <col min="5" max="5" width="12" customWidth="1"/>
    <col min="6" max="6" width="20" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheet1Rows}
  </sheetData>
  <pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
</worksheet>`;

  // 7. xl/worksheets/sheet2.xml (Team Rollup)
  const rollupItems = [
    { metric: 'Total Calls Audited', value: totalCalls, cite: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)' },
    { metric: 'Mean AxiScore', value: meanAxiScore, cite: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)' },
    { metric: 'Compliance Miss Count', value: complianceMissCount, cite: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)' },
    { metric: 'Converted Count', value: convertedCount, cite: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)' },
    { metric: 'Conversion Rate (%)', value: conversionRate, cite: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B8 | Conversion Rate | =B7/B4' },
    { metric: 'Compliance Pass Rate (%)', value: compliancePassRate, cite: '2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B9 | Compliance Pass Rate | =(B4-B6)/B4' }
  ];

  let sheet2Rows = `<row r="1" spans="1:3">` +
    `<c r="A1" t="inlineStr" s="1"><is><t>Metric</t></is></c>` +
    `<c r="B1" t="inlineStr" s="1"><is><t>Value</t></is></c>` +
    `<c r="C1" t="inlineStr" s="1"><is><t>Inventory Citation</t></is></c>` +
    `</row>`;

  rollupItems.forEach((item, i) => {
    const rowNum = i + 2;
    sheet2Rows += `<row r="${rowNum}" spans="1:3">` +
      `<c r="A${rowNum}" t="inlineStr"><is><t>${escapeXml(item.metric)}</t></is></c>` +
      `<c r="B${rowNum}"><v>${item.value}</v></c>` +
      `<c r="C${rowNum}" t="inlineStr"><is><t>${escapeXml(item.cite)}</t></is></c>` +
      `</row>`;
  });

  const sheet2Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:C${rollupItems.length + 1}"/>
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>
    <col min="1" max="1" width="28" customWidth="1"/>
    <col min="2" max="2" width="16" customWidth="1"/>
    <col min="3" max="3" width="70" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheet2Rows}
  </sheetData>
  <pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
</worksheet>`;

  return buildZip([
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: packageRelsXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/styles.xml', data: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml }
  ]);
}

/**
 * Extracts rollup metrics directly from an XLSX buffer for reconciliation
 * @param {Buffer} xlsxBuffer
 * @returns {{ totalCalls: number, meanAxiScore: number, complianceMissCount: number, convertedCount: number }}
 */
function parseXlsxMetrics(xlsxBuffer) {
  const files = readZip(xlsxBuffer);
  const sheet2Xml = files.get('xl/worksheets/sheet2.xml');
  if (!sheet2Xml) throw new Error('XLSX missing Team Rollup sheet (xl/worksheets/sheet2.xml)');

  const text = sheet2Xml.toString('utf8');

  function extractValue(metricName) {
    const pattern = new RegExp(`<t>${metricName}<\\/t>[\\s\\S]*?<v>([\\d\\.]+)<\\/v>`, 'i');
    const match = text.match(pattern);
    return match ? parseFloat(match[1]) : 0;
  }

  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100)
  const totalCalls = extractValue('Total Calls Audited');
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100)
  const meanAxiScore = extractValue('Mean AxiScore');
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100)
  const complianceMissCount = extractValue('Compliance Miss Count');
  // Cites INVENTORY.md row: 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1)
  const convertedCount = extractValue('Converted Count');

  return {
    totalCalls,
    meanAxiScore,
    complianceMissCount,
    convertedCount
  };
}

module.exports = {
  exportToXlsx,
  parseXlsxMetrics
};
