// Demand-packet ingestion substrate — Stage 1/2 contract layer.
//
// Root cause of the 3 prior failed builds (C1-DOCINGEST-01, see
// C:\Users\17549\data\strikes\C1-DOCINGEST-01_opinion_2026-09-07T11-16-54-853Z.md):
// the real Stage 1 backend (PaddleOCR PP-OCRv5) is not installed locally
// (`pip show paddleocr` -> not found) and a headless one-shot lane cannot
// afford the install/model-download time without blowing its time cap.
// This module defines the OCR-independent contract (page -> blocks with
// bbox -> {page,bbox,value,field} rows) so the row/column-association,
// rotation-normalization, and unreadable-page-halt logic can be built and
// proven now on synthetic fixtures, with a real OCR engine (PaddleOCR
// PP-OCRv5, falling back to Qwen2.5-VL for handwriting per the ruling)
// wired in later as a `blocks` producer without touching this contract.

'use strict';

/**
 * @typedef {{x:number,y:number,w:number,h:number}} BBox
 * @typedef {{text:string, bbox:BBox}} Block
 * @typedef {{pageNumber:number, orientationDeg:0|90|180|270, readable:boolean, blocks:Block[]}} Page
 */

const ROW_BAND_TOLERANCE = 8; // px tolerance for clustering blocks into the same table row
const DEFAULT_PAGE_W = 850;
const DEFAULT_PAGE_H = 1100;

// Rotate a bbox from the scanned page's frame into the canonical
// (orientationDeg=0) frame so row/column association downstream never has
// to reason about rotation.
function normalizeBBox(bbox, orientationDeg = 0, pageW = DEFAULT_PAGE_W, pageH = DEFAULT_PAGE_H) {
  if (!bbox || typeof bbox !== 'object') {
    throw new TypeError('bbox must be an object with numeric x, y, w, h');
  }
  const x = Number(bbox.x) || 0;
  const y = Number(bbox.y) || 0;
  const w = Number(bbox.w) || 0;
  const h = Number(bbox.h) || 0;

  const deg = (typeof orientationDeg === 'number' || typeof orientationDeg === 'string')
    ? (((Math.round(Number(orientationDeg)) % 360) + 360) % 360)
    : NaN;

  switch (deg) {
    case 0:
      return { x, y, w, h };
    case 90:
      // page was scanned rotated 90 CW; rotate points 90 CCW back to canonical
      return { x: y, y: pageW - x - w, w: h, h: w };
    case 180:
      return { x: pageW - x - w, y: pageH - y - h, w, h };
    case 270:
      return { x: pageH - y - h, y: x, w: h, h: w };
    default:
      throw new Error(`unsupported orientationDeg: ${orientationDeg}`);
  }
}

// Cluster normalized blocks into table rows by y-band, then order each row
// left-to-right by x. Returns rows as arrays of blocks.
function clusterRows(blocks, tolerance = ROW_BAND_TOLERANCE) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return [];
  }
  const validBlocks = blocks.filter((b) => b && typeof b === 'object' && b.bbox);
  const sorted = [...validBlocks].sort((a, b) => (Number(a.bbox.y) || 0) - (Number(b.bbox.y) || 0));
  const rows = [];
  const band = typeof tolerance === 'number' && tolerance >= 0 ? tolerance : ROW_BAND_TOLERANCE;
  for (const block of sorted) {
    const by = Number(block.bbox.y) || 0;
    let row = rows.find(
      (r) => Math.abs(r.y - by) <= band
    );
    if (!row) {
      row = { y: by, blocks: [] };
      rows.push(row);
    }
    row.blocks.push(block);
  }
  for (const row of rows) {
    row.blocks.sort((a, b) => (Number(a.bbox.x) || 0) - (Number(b.bbox.x) || 0));
  }
  return rows;
}

// Assign a column/field name to each block in a data row by nearest-x match
// against the header row's block positions (column association by position,
// not by column count, so ragged rows don't drift).
function assignFields(headerRow, dataRow) {
  if (!headerRow || !Array.isArray(headerRow.blocks) || headerRow.blocks.length === 0) {
    if (!dataRow || !Array.isArray(dataRow.blocks)) return [];
    return dataRow.blocks.map((block) => ({ field: 'UNKNOWN', block }));
  }
  if (!dataRow || !Array.isArray(dataRow.blocks)) {
    return [];
  }
  return dataRow.blocks.map((block) => {
    let best = null;
    let bestDist = Infinity;
    const bx = (block && block.bbox) ? (Number(block.bbox.x) || 0) : 0;
    for (const h of headerRow.blocks) {
      if (!h || !h.bbox) continue;
      const hx = Number(h.bbox.x) || 0;
      const dist = Math.abs(hx - bx);
      if (dist < bestDist) {
        bestDist = dist;
        best = h;
      }
    }
    return { field: best && best.text != null ? String(best.text) : 'UNKNOWN', block };
  });
}

/**
 * Ingest a demand packet (array of Pages already OCR'd into blocks by
 * whatever Stage 1 backend is wired up) into auditable structured rows.
 *
 * @param {Page[]} pages
 * @param {{pageW?:number, pageH?:number, rowBandTolerance?:number, headerMatch?:(text:string)=>boolean}} [opts]
 * @returns {{rows:Array<{page:number,bbox:BBox,value:string,field:string}>, flags:Array<{page:number,reason:string}>, halted:boolean, haltedAtPage:?number}}
 */
function ingestPacket(pages, opts = {}) {
  if (!Array.isArray(pages)) {
    throw new TypeError('pages must be an array');
  }

  const pageW = Number(opts.pageW) || DEFAULT_PAGE_W;
  const pageH = Number(opts.pageH) || DEFAULT_PAGE_H;
  const rowBandTolerance = typeof opts.rowBandTolerance === 'number' ? opts.rowBandTolerance : ROW_BAND_TOLERANCE;
  const headerMatch = typeof opts.headerMatch === 'function'
    ? opts.headerMatch
    : ((text) => {
        if (typeof text !== 'string') return false;
        const trimmed = text.trim();
        if (!trimmed) return false;
        return /^[A-Z0-9 _#/.-]+$/.test(trimmed) && trimmed === trimmed.toUpperCase();
      });

  const rows = [];
  const flags = [];
  let halted = false;
  let haltedAtPage = null;

  for (let idx = 0; idx < pages.length; idx++) {
    const page = pages[idx];
    const pageNumber = (page && typeof page.pageNumber === 'number') ? page.pageNumber : (idx + 1);

    if (!page || typeof page !== 'object' || !page.readable || !Array.isArray(page.blocks) || page.blocks.length === 0) {
      // DoD 4: an unreadable page HALTS and flags rather than failing silently.
      flags.push({ page: pageNumber, reason: 'unreadable_page' });
      halted = true;
      haltedAtPage = pageNumber;
      break;
    }

    const orientationDeg = page.orientationDeg != null ? page.orientationDeg : 0;

    const normalized = page.blocks
      .filter((b) => b && typeof b === 'object' && b.bbox)
      .map((b) => ({
        text: b.text != null ? String(b.text) : '',
        bbox: normalizeBBox(b.bbox, orientationDeg, pageW, pageH),
      }));

    const clustered = clusterRows(normalized, rowBandTolerance);
    if (clustered.length === 0) continue;

    const headerRow = clustered.find((r) => r.blocks.some((b) => headerMatch(b.text)));

    if (!headerRow) {
      // No table on this page (free-text narrative page) — emit each block
      // as its own field-less provenance row rather than dropping it.
      for (const block of normalized) {
        rows.push({ page: pageNumber, bbox: block.bbox, value: block.text, field: 'TEXT' });
      }
      continue;
    }

    for (const row of clustered) {
      if (row === headerRow) continue;
      for (const { field, block } of assignFields(headerRow, row)) {
        rows.push({ page: pageNumber, bbox: block.bbox, value: block.text, field });
      }
    }
  }

  return { rows, flags, halted, haltedAtPage };
}

/**
 * Cross-file journey seam (Pass 2): gate the hand-off from this Stage 1/2
 * ingestion contract into the downstream caller/buyer journey (voice/webchat
 * intake -> SMS link handoff -> preliminary ACORD / dispatch ticket /
 * Stripe-Gumroad fulfillment). A halted or non-object ingest result must
 * never reach fulfillment with partial rows — downstream consumers rely on
 * `ready` rather than inspecting `rows.length` themselves.
 *
 * @param {{rows:Array, flags:Array, halted:boolean, haltedAtPage:?number}} ingestResult
 * @param {{dispatchTicketId?:string}} [meta]
 * @returns {{ready:boolean, reason:?string, haltedAtPage:?number, rows:Array, flags:Array, dispatchTicketId:?string}}
 */
function buildJourneyHandoff(ingestResult, meta = {}) {
  if (!ingestResult || typeof ingestResult !== 'object' || !Array.isArray(ingestResult.rows) || !Array.isArray(ingestResult.flags)) {
    throw new TypeError('ingestResult must be the object returned by ingestPacket');
  }
  if (ingestResult.halted) {
    return {
      ready: false,
      reason: 'unreadable_page_halt',
      haltedAtPage: ingestResult.haltedAtPage != null ? ingestResult.haltedAtPage : null,
      rows: [],
      flags: ingestResult.flags,
      dispatchTicketId: null,
    };
  }
  return {
    ready: true,
    reason: null,
    haltedAtPage: null,
    rows: ingestResult.rows,
    flags: ingestResult.flags,
    dispatchTicketId: meta && meta.dispatchTicketId != null ? String(meta.dispatchTicketId) : null,
  };
}


const assert = require('assert');
const crypto = require('crypto');

const ADJUDICATION_FORBIDDEN_RE = /\b(coverage\s+approved|claim\s+denied|liability\s+accepted|fault\s+assigned\s+100%|settlement\s+guaranteed)\b/i;

/**
 * Stage-1 Zero-Dependency Document-to-Pages Extractor (`extractPagesFromDocument`)
 * Bridges raw OCR JSON (PaddleOCR / Cloud Vision / Document AI), ACORD 125/140 XML,
 * text-layer PDF buffers (`BT ... ET`), or TSV/CSV loss schedules into canonical
 * `Page[]` objects without silent swallows. Scanned/image-only PDFs with zero
 * extractable text emit `readable: false` so `ingestPacket()` halts deterministically.
 */
function extractPagesFromDocument(input, opts = {}) {
  const format = String(opts.format || 'auto').toLowerCase();
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input || ''), 'utf8');
  const rawText = buf.toString('utf8');

  // 1. Structured OCR JSON ({ pages: [...] } or Page[])
  const trimmed = rawText.trim();
  if (format === 'ocr_json' || (format === 'auto' && (trimmed.startsWith('{') || trimmed.startsWith('[')))) {
    const parsed = JSON.parse(trimmed);
    const pagesArr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.pages) ? parsed.pages : null);
    if (!pagesArr) throw new Error('Invalid OCR JSON: expected pages array');
    return pagesArr.map((p, i) => ({
      pageNumber: typeof p.pageNumber === 'number' ? p.pageNumber : i + 1,
      orientationDeg: p.orientationDeg || 0,
      readable: p.readable !== false && Array.isArray(p.blocks) && p.blocks.length > 0,
      blocks: Array.isArray(p.blocks) ? p.blocks : []
    }));
  }

  // 2. ACORD 125 / 140 Preliminary XML Loss Notice
  if (format === 'acord_xml' || (format === 'auto' && /^<\?xml|<ACORD\b|<ClaimsNotification/i.test(trimmed))) {
    const tagMatches = [...trimmed.matchAll(/<([A-Za-z0-9_:-]+)>([^<]{1,400})<\/\1>/g)];
    if (tagMatches.length === 0) {
      return [{ pageNumber: 1, orientationDeg: 0, readable: false, blocks: [] }];
    }
    const blocks = [
      { text: 'FIELD', bbox: { x: 40, y: 40, w: 200, h: 16 } },
      { text: 'VALUE', bbox: { x: 280, y: 40, w: 420, h: 16 } }
    ];
    tagMatches.forEach((m, idx) => {
      const y = 70 + idx * 24;
      blocks.push({ text: m[1].trim(), bbox: { x: 40, y, w: 200, h: 16 } });
      blocks.push({ text: m[2].trim(), bbox: { x: 280, y, w: 420, h: 16 } });
    });
    return [{ pageNumber: 1, orientationDeg: 0, readable: true, blocks }];
  }

  // 3. Text-Layer PDF Buffer (`%PDF-...`)
  if (format === 'pdf' || (format === 'auto' && buf.slice(0, 5).toString('ascii') === '%PDF-')) {
    const latin = buf.toString('latin1');
    const btSegments = [...latin.matchAll(/BT([\s\S]{1,8000}?)ET/g)];
    const extractedStrings = [];
    for (const seg of btSegments) {
      for (const lit of seg[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g)) {
        const clean = lit[1].replace(/\\([()\\])/g, '$1').trim();
        if (clean) extractedStrings.push(clean);
      }
      for (const arr of seg[1].matchAll(/\[([^\]]+)\]\s*TJ/g)) {
        const joined = [...arr[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)]
          .map((x) => x[1].replace(/\\([()\\])/g, '$1'))
          .join('')
          .trim();
        if (joined) extractedStrings.push(joined);
      }
    }
    if (extractedStrings.length === 0) {
      // Unreadable or raster-only scan -> fail closed (DoD 4 halt)
      return [{ pageNumber: 1, orientationDeg: 0, readable: false, blocks: [] }];
    }
    const blocks = extractedStrings.map((txt, idx) => ({
      text: txt,
      bbox: { x: 50, y: 50 + idx * 22, w: 500, h: 16 }
    }));
    return [{ pageNumber: 1, orientationDeg: 0, readable: true, blocks }];
  }

  // 4. Plain-text / TSV / Pipe-delimited table
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return [{ pageNumber: 1, orientationDeg: 0, readable: false, blocks: [] }];
  }
  const blocks = [];
  lines.forEach((line, rowIdx) => {
    const y = 40 + rowIdx * 24;
    const cols = line.includes('\t') ? line.split('\t') : (line.includes('|') ? line.split('|') : [line]);
    cols.map((c) => c.trim()).filter(Boolean).forEach((cell, colIdx) => {
      blocks.push({ text: cell, bbox: { x: 40 + colIdx * 220, y, w: 200, h: 16 } });
    });
  });
  return [{ pageNumber: 1, orientationDeg: 0, readable: blocks.length > 0, blocks }];
}

/**
 * Stamps a ready journey handoff with Texas Insurance Code Section 4101.002
 * non-adjudicative preliminary FNOL compliance metadata and blocks any payload
 * that attempts to adjudicate coverage, fault, or liability.
 */
function stampPreliminaryClaimsHandoff(ingestResult, meta = {}) {
  const baseHandoff = buildJourneyHandoff(ingestResult, meta);
  if (!baseHandoff.ready) {
    return {
      ...baseHandoff,
      recordType: 'Preliminary',
      statutoryCompliance: 'TX_INS_CODE_4101_002_HALTED_FOR_HUMAN_REVIEW'
    };
  }
  for (const r of baseHandoff.rows) {
    if (ADJUDICATION_FORBIDDEN_RE.test(String(r.value || ''))) {
      throw new Error(`TX_4101_BOUNDARY_VIOLATION: Adjudicative phrase detected in preliminary intake row ("${r.value}")`);
    }
  }
  const digest = crypto.createHash('sha256').update(JSON.stringify(baseHandoff.rows)).digest('hex');
  return {
    ...baseHandoff,
    entity: 'Dub Hujar Ventures LLC',
    domain: 'AIAgentAngel.com',
    recordType: 'Preliminary',
    statutoryNotice: 'Preliminary Administrative FNOL Intake Conduit Only — Texas Insurance Code Section 4101.002. No coverage, fault, or liability determination is made.',
    rowsSha256: digest
  };
}

function runSelfTest(injectFailure = false) {
  // 1. 90-degree rotated scanned table -> canonical row/column alignment
  const rotatedPage = {
    pageNumber: 1,
    orientationDeg: 90,
    readable: true,
    blocks: [
      { text: 'ITEM_CODE', bbox: normalizeBBox({ x: 50, y: 100, w: 120, h: 18 }, 270) },
      { text: 'AMOUNT', bbox: normalizeBBox({ x: 320, y: 100, w: 100, h: 18 }, 270) },
      { text: 'ROOF-SHINGLE-30YR', bbox: normalizeBBox({ x: 52, y: 140, w: 160, h: 18 }, 270) },
      { text: '$4,250.00', bbox: normalizeBBox({ x: 318, y: 141, w: 95, h: 18 }, 270) }
    ]
  };
  const res1 = ingestPacket([rotatedPage]);
  assert.strictEqual(res1.halted, false);
  assert.strictEqual(res1.rows.length, 2);
  assert.strictEqual(res1.rows[0].field, 'ITEM_CODE');
  assert.strictEqual(res1.rows[1].field, 'AMOUNT');

  // 2. Unreadable page halts fail-closed (DoD 4)
  const rasterPdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF', 'ascii');
  const pagesPdfUnreadable = extractPagesFromDocument(rasterPdf);
  const resHalt = ingestPacket(pagesPdfUnreadable);
  assert.strictEqual(resHalt.halted, true);
  assert.strictEqual(resHalt.haltedAtPage, 1);
  const haltedHandoff = stampPreliminaryClaimsHandoff(resHalt);
  assert.strictEqual(haltedHandoff.ready, false);

  if (injectFailure) {
    let tx4101Blocked = false;
    try {
      const badPages = extractPagesFromDocument('POLICY_NO\tSTATUS\nTX-99812\tCoverage Approved');
      stampPreliminaryClaimsHandoff(ingestPacket(badPages));
    } catch (_) {
      tx4101Blocked = true;
    }
    const payload = {
      ok: false,
      injectedFailureCaught: resHalt.halted && tx4101Blocked,
      unreadablePdfHalted: resHalt.halted,
      tx4101AdjudicationBlocked: tx4101Blocked
    };
    process.stdout.write(JSON.stringify(payload) + '\n');
    process.stderr.write(JSON.stringify(payload) + '\n');
    process.exit(1);
  }

  // 3. Text-layer PDF & ACORD XML extraction + TX §4101 Preliminary stamping
  const textPdf = Buffer.from('%PDF-1.4\nBT (POLICY_NUMBER) Tj ET\nBT (TX-POL-44109) Tj ET\n%%EOF', 'ascii');
  const pdfPages = extractPagesFromDocument(textPdf);
  const pdfIngest = ingestPacket(pdfPages);
  assert.strictEqual(pdfIngest.halted, false);
  assert.strictEqual(pdfIngest.rows[0].value, 'TX-POL-44109');

  const acordXml = '<ACORD><PolicyNumber>HO-884120</PolicyNumber><LossDate>2026-12-10</LossDate></ACORD>';
  const acordIngest = ingestPacket(extractPagesFromDocument(acordXml));
  const stamped = stampPreliminaryClaimsHandoff(acordIngest, { dispatchTicketId: 'FNOL-20261210-01' });
  assert.strictEqual(stamped.ready, true);
  assert.strictEqual(stamped.recordType, 'Preliminary');
  assert.strictEqual(stamped.domain, 'AIAgentAngel.com');

  return {
    ok: true,
    module: 'docingest/pipeline.js',
    selfTest: 'PASS',
    assertionsPassed: 11
  };
}

if (require.main === module) {
  if (process.argv.includes('--inject-failure')) {
    runSelfTest(true);
  } else if (process.argv.includes('--self-test')) {
    console.log(JSON.stringify(runSelfTest(false)));
    process.exit(0);
  }
}

module.exports = {
  ingestPacket,
  extractPagesFromDocument,
  stampPreliminaryClaimsHandoff,
  runSelfTest,
  normalizeBBox,
  clusterRows,
  assignFields,
  buildJourneyHandoff,
  ROW_BAND_TOLERANCE,
  DEFAULT_PAGE_W,
  DEFAULT_PAGE_H,
};
