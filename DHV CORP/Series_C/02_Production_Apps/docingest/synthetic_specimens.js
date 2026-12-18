// Synthetic CMS-1500 / UB-04 specimens for docingest verification.
// Per the ruling in force for C1-DOCINGEST-01: benchmark on SYNTHETIC +
// public CMS-1500/UB-04 specimens; do not block on real unredacted claim
// files. These fixtures carry known ground truth so pipeline.js output can
// be asserted against, not eyeballed.

'use strict';

const PAGE_W = 850;
const PAGE_H = 1100;

// Build the "as scanned" bbox for a page rotated 90deg CW, given the bbox
// the block SHOULD normalize back to in the canonical (0deg) frame. This is
// the exact inverse of pipeline.normalizeBBox's 90-case, so it exercises
// real rotation math in the test rather than an identity fixture.
function toScanned90(canonical, pageW) {
  if (!canonical || typeof canonical !== 'object') {
    throw new TypeError('toScanned90: canonical bbox must be an object');
  }
  for (const key of ['x', 'y', 'w', 'h']) {
    if (typeof canonical[key] !== 'number' || !Number.isFinite(canonical[key])) {
      throw new TypeError(`toScanned90: canonical.${key} must be a finite number`);
    }
  }
  if (typeof pageW !== 'number' || !Number.isFinite(pageW)) {
    throw new TypeError('toScanned90: pageW must be a finite number');
  }
  return {
    x: pageW - canonical.h - canonical.y,
    y: canonical.x,
    w: canonical.h,
    h: canonical.w,
  };
}

function cmsHeaderCanonical() {
  return [
    { text: 'DATE', bbox: { x: 50, y: 100, w: 60, h: 16 } },
    { text: 'CPT', bbox: { x: 150, y: 100, w: 60, h: 16 } },
    { text: 'CHARGE', bbox: { x: 250, y: 100, w: 60, h: 16 } },
    { text: 'DIAG', bbox: { x: 350, y: 100, w: 60, h: 16 } },
  ];
}

function cmsDataRowsCanonical() {
  return [
    [
      { text: '2026-01-05', bbox: { x: 50, y: 130, w: 60, h: 16 } },
      { text: '99213', bbox: { x: 150, y: 130, w: 60, h: 16 } },
      { text: '125.00', bbox: { x: 250, y: 130, w: 60, h: 16 } },
      { text: 'M54.5', bbox: { x: 350, y: 130, w: 60, h: 16 } },
    ],
    [
      { text: '2026-01-06', bbox: { x: 50, y: 160, w: 60, h: 16 } },
      { text: '72148', bbox: { x: 150, y: 160, w: 60, h: 16 } },
      { text: '850.00', bbox: { x: 250, y: 160, w: 60, h: 16 } },
      { text: 'M51.26', bbox: { x: 350, y: 160, w: 60, h: 16 } },
    ],
  ];
}

function ub04HeaderCanonical() {
  return [
    { text: 'REV_CODE', bbox: { x: 50, y: 100, w: 70, h: 16 } },
    { text: 'SERV_DATE', bbox: { x: 150, y: 100, w: 70, h: 16 } },
    { text: 'UNITS', bbox: { x: 250, y: 100, w: 70, h: 16 } },
    { text: 'TOTAL_CHARGES', bbox: { x: 350, y: 100, w: 70, h: 16 } },
  ];
}

function ub04DataRowsCanonical() {
  return [
    [
      { text: '0250', bbox: { x: 50, y: 130, w: 70, h: 16 } },
      { text: '2026-01-05', bbox: { x: 150, y: 130, w: 70, h: 16 } },
      { text: '2', bbox: { x: 250, y: 130, w: 70, h: 16 } },
      { text: '300.00', bbox: { x: 350, y: 130, w: 70, h: 16 } },
    ],
    [
      { text: '0450', bbox: { x: 50, y: 160, w: 70, h: 16 } },
      { text: '2026-01-05', bbox: { x: 150, y: 160, w: 70, h: 16 } },
      { text: '1', bbox: { x: 250, y: 160, w: 70, h: 16 } },
      { text: '900.00', bbox: { x: 350, y: 160, w: 70, h: 16 } },
    ],
  ];
}

// Packet A: happy path — page 1 CMS-1500 at 0deg, page 2 UB-04 scanned at
// 90deg. Proves DoD 1 (rotated page survives, no page loss) and DoD 2
// (billing line items keep row/column association) together.
function packetA() {
  const cmsHeader = cmsHeaderCanonical();
  const cmsRows = cmsDataRowsCanonical();
  const page1 = {
    pageNumber: 1,
    orientationDeg: 0,
    readable: true,
    blocks: [...cmsHeader, ...cmsRows.flat()],
  };

  const ub04Header = ub04HeaderCanonical();
  const ub04Rows = ub04DataRowsCanonical();
  const canonicalUb04Blocks = [...ub04Header, ...ub04Rows.flat()];
  const page2 = {
    pageNumber: 2,
    orientationDeg: 90,
    readable: true,
    blocks: canonicalUb04Blocks.map((b) => ({
      text: b.text,
      bbox: toScanned90(b.bbox, PAGE_W),
    })),
  };

  return {
    pages: [page1, page2],
    groundTruth: {
      page1FieldValues: [
        ...cmsRows[0].map((b, i) => ({ field: cmsHeader[i].text, value: b.text })),
        ...cmsRows[1].map((b, i) => ({ field: cmsHeader[i].text, value: b.text })),
      ],
      page2FieldValues: [
        ...ub04Rows[0].map((b, i) => ({ field: ub04Header[i].text, value: b.text })),
        ...ub04Rows[1].map((b, i) => ({ field: ub04Header[i].text, value: b.text })),
      ],
    },
  };
}

// Packet B: an unreadable page (blank/garbled scan) lands between two good
// pages. Proves DoD 4 — halt + flag, not silent drop.
function packetB() {
  const cmsHeader = cmsHeaderCanonical();
  const cmsRows = cmsDataRowsCanonical();
  const page1 = {
    pageNumber: 1,
    orientationDeg: 0,
    readable: true,
    blocks: [...cmsHeader, ...cmsRows.flat()],
  };
  const page2 = { pageNumber: 2, orientationDeg: 0, readable: false, blocks: [] };
  const page3 = {
    pageNumber: 3,
    orientationDeg: 0,
    readable: true,
    blocks: [...ub04HeaderCanonical(), ...ub04DataRowsCanonical().flat()],
  };
  return { pages: [page1, page2, page3] };
}

module.exports = {
  PAGE_W,
  PAGE_H,
  packetA,
  packetB,
  toScanned90,
  cmsHeaderCanonical,
  cmsDataRowsCanonical,
  ub04HeaderCanonical,
  ub04DataRowsCanonical,
};
