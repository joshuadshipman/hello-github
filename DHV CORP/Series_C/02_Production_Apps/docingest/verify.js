// Self-test for the docingest substrate. Run: node verify.js
// Exits 0 and prints PASS on every assertion, exits 1 and prints the first
// failure otherwise. No network, no pip installs, no external deps.

'use strict';

const assert = require('assert');
const { ingestPacket } = require('./pipeline');
const { packetA, packetB } = require('./synthetic_specimens');

let failures = 0;

function check(label, fn) {
  try {
    fn();
    console.log(`PASS: ${label}`);
  } catch (err) {
    failures += 1;
    console.error(`FAIL: ${label}`);
    console.error(`      ${err.message}`);
  }
}

// --- Packet A: rotated multi-orientation packet, no page loss (DoD 1) ---
const a = packetA();
const resultA = ingestPacket(a.pages);

check('DoD1: rotated packet processes both pages, no page loss', () => {
  assert.strictEqual(resultA.halted, false);
  const pagesSeen = new Set(resultA.rows.map((r) => r.page));
  assert.ok(pagesSeen.has(1), 'page 1 (0deg) missing from output');
  assert.ok(pagesSeen.has(2), 'page 2 (90deg) missing from output');
});

check('DoD2: CMS-1500 (page 1) line items keep row/column association', () => {
  const page1Rows = resultA.rows.filter((r) => r.page === 1);
  for (const expected of a.groundTruth.page1FieldValues) {
    const match = page1Rows.find(
      (r) => r.field === expected.field && r.value === expected.value
    );
    assert.ok(
      match,
      `expected {field:${expected.field}, value:${expected.value}} on page 1, not found`
    );
  }
});

check('DoD2: UB-04 (page 2, scanned 90deg) line items survive rotation with row/column intact', () => {
  const page2Rows = resultA.rows.filter((r) => r.page === 2);
  for (const expected of a.groundTruth.page2FieldValues) {
    const match = page2Rows.find(
      (r) => r.field === expected.field && r.value === expected.value
    );
    assert.ok(
      match,
      `expected {field:${expected.field}, value:${expected.value}} on page 2, not found`
    );
  }
});

check('DoD3: every extracted row carries {page,bbox,value}', () => {
  assert.ok(resultA.rows.length > 0, 'no rows extracted at all');
  for (const row of resultA.rows) {
    assert.ok(typeof row.page === 'number');
    assert.ok(
      row.bbox &&
        typeof row.bbox.x === 'number' &&
        typeof row.bbox.y === 'number' &&
        typeof row.bbox.w === 'number' &&
        typeof row.bbox.h === 'number'
    );
    assert.ok(typeof row.value === 'string' && row.value.length > 0);
  }
});

// --- Packet B: an unreadable page must halt + flag, not silently drop ---
const b = packetB();
const resultB = ingestPacket(b.pages);

check('DoD4: unreadable page halts the packet and is flagged', () => {
  assert.strictEqual(resultB.halted, true);
  assert.strictEqual(resultB.haltedAtPage, 2);
  assert.ok(
    resultB.flags.some((f) => f.page === 2 && f.reason === 'unreadable_page'),
    'flags did not record page 2 as unreadable'
  );
});

check('DoD4: pages before the halt are preserved, not silently dropped', () => {
  const page1Rows = resultB.rows.filter((r) => r.page === 1);
  assert.ok(page1Rows.length > 0, 'page 1 rows lost even though page 1 was readable');
});

check('DoD4: the page after the halt is not fabricated into output', () => {
  const page3Rows = resultB.rows.filter((r) => r.page === 3);
  assert.strictEqual(page3Rows.length, 0, 'page 3 was processed despite the halt on page 2');
});

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
