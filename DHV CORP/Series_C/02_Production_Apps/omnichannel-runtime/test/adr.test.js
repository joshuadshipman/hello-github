'use strict';
// OMNI-FND-004 gate: docs/adr holds exactly README.md + ADR-001..ADR-008, each ADR
// has the five required headings once, in order, each followed by non-empty text,
// the README links every ADR, and no file claims a provider/channel/deployment is live.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ADR_DIR = path.join(__dirname, '..', 'docs', 'adr');
const EXPECTED = [
  'ADR-001-runtime-outside-static-site.md',
  'ADR-002-commonjs-and-node-test.md',
  'ADR-003-json-schema-and-ajv.md',
  'ADR-004-ports-and-adapters-persistence.md',
  'ADR-005-append-only-conversation-event-log.md',
  'ADR-006-wrap-not-fork-shared-estate-modules.md',
  'ADR-007-twilio-rest-behind-injected-port.md',
  'ADR-008-receipts-before-completion-claims.md',
];
const HEADINGS = ['Status', 'Context', 'Decision', 'Consequences', 'Reversibility'];
const LIVE_CLAIM = /\b(is|are|now|been|was)\s+(live|tested|deployed)\b|\bgo(ne)?[- ]live\b/i;

const read = (f) => fs.readFileSync(path.join(ADR_DIR, f), 'utf8');

test('docs/adr contains exactly README.md and the eight ADR files', () => {
  const files = fs.readdirSync(ADR_DIR).sort();
  assert.deepStrictEqual(files, ['README.md', ...EXPECTED].sort());
});

for (const file of EXPECTED) {
  test(`${file} has the five headings once, in order, each with text`, () => {
    const lines = read(file).split(/\r?\n/);
    const positions = HEADINGS.map((h) => {
      const hits = lines.flatMap((l, i) => (l.trim() === `## ${h}` ? [i] : []));
      assert.strictEqual(hits.length, 1, `"## ${h}" must appear exactly once`);
      return hits[0];
    });
    for (let i = 1; i < positions.length; i++) {
      assert.ok(positions[i] > positions[i - 1], `"## ${HEADINGS[i]}" out of order`);
    }
    positions.forEach((start, i) => {
      const end = i + 1 < positions.length ? positions[i + 1] : lines.length;
      const body = lines.slice(start + 1, end).filter((l) => l.trim() && !l.startsWith('#'));
      assert.ok(body.length > 0, `"## ${HEADINGS[i]}" has no text`);
    });
  });
}

test('README.md links all eight ADR files', () => {
  const readme = read('README.md');
  for (const file of EXPECTED) assert.ok(readme.includes(`](${file})`), `missing link to ${file}`);
});

test('no file claims a provider, channel or deployment is live or tested', () => {
  for (const file of fs.readdirSync(ADR_DIR)) {
    assert.ok(!LIVE_CLAIM.test(read(file)), `${file} contains a live/tested claim`);
  }
});
