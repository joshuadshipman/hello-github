'use strict';

/**
 * item6_quote.test.js
 * Comprehensive unit, edge-case, and integration tests for trades_local quote and price expectations.
 * Verifies offer file price range loading, placeholder fallback, malformed JSON handling,
 * numerical bounds validation, and full call dialogue quote injection.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const L = path.join(__dirname, '..');
const SP = () => require(path.join(L, 'shop_call.js'));
const PR = () => require(path.join(L, 'shop_profile.js'));
const Q = () => require(path.join(L, 'quote.js'));

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tl6-'));
const EXP = /estimate, final price after inspection/i;

function drive(offerPath, sms) {
  const store = require(path.join(L, 'store.js')).createStore(tmp());
  const now = () => Date.parse('2026-10-05T17:00:00Z');
  const call = SP().createShopCall(store, {
    profile: PR().load('rivera'),
    from: '+12145550111',
    now,
    baseUrl: 'http://127.0.0.1:1',
    offerPath
  });
  const said = [];
  const scriptTurns = [
    null,
    'My name is John Smith',
    '123 Elm Street, Dallas Texas',
    'I have a burst pipe and water is actively leaking under the sink',
    'It is an emergency, I need someone out today',
    'As soon as possible please',
    'the second one',
    sms,
    'Yes that is correct'
  ];
  for (const x of scriptTurns) {
    said.push(SP().turn(call, x || '').text);
    if (call.session.isComplete) break;
  }
  return { call, said, store };
}

test('quote branch A: range from offer file when it has quote_range_usd', () => {
  const f = path.join(tmp(), 'offer.json');
  fs.writeFileSync(f, JSON.stringify({ publish: false, quote_range_usd: { low: 175, high: 425 } }));
  const q = Q().buildQuote({ offerPath: f });
  assert.strictEqual(q.source, 'offer_file');
  assert.strictEqual(q.low, 175);
  assert.strictEqual(q.high, 425);
  assert.strictEqual(q.published, false);
  assert.match(q.text, EXP);
  assert.match(q.text, /\$175/);
  assert.match(q.text, /\$425/);
  assert.doesNotMatch(q.text, /placeholder/i);

  const { said, call, store } = drive(f, 'Sure, you can text me the link');
  assert.ok(said.some((s) => /\$175 to \$425/.test(s) && EXP.test(s)), 'spoken in call');
  assert.strictEqual(store.getTicket(call.session.claimRef).quote.source, 'offer_file');
  assert.strictEqual(store.getTicket(call.session.claimRef).quote.low, 175);
  assert.strictEqual(store.getTicket(call.session.claimRef).quote.high, 425);
});

test('quote branch A2: honors publish: true flag when present in offer file', () => {
  const f = path.join(tmp(), 'offer_pub.json');
  fs.writeFileSync(f, JSON.stringify({ publish: true, quote_range_usd: { low: 200, high: 450 } }));
  const q = Q().buildQuote({ offerPath: f });
  assert.strictEqual(q.source, 'offer_file');
  assert.strictEqual(q.published, true);
  assert.strictEqual(q.low, 200);
  assert.strictEqual(q.high, 450);
});

test('quote branch B: missing file or no range -> clearly labelled placeholder', () => {
  const q = Q().buildQuote({ offerPath: path.join(tmp(), 'nope.json') });
  assert.strictEqual(q.source, 'placeholder');
  assert.strictEqual(q.published, false);
  assert.strictEqual(typeof q.low, 'number');
  assert.strictEqual(typeof q.high, 'number');
  assert.ok(q.high >= q.low);
  assert.match(q.text, /placeholder/i);
  assert.match(q.text, EXP);

  const f = path.join(tmp(), 'offer_norange.json');
  fs.writeFileSync(f, JSON.stringify({ publish: false, regular_price_usd: 499 }));
  assert.strictEqual(Q().buildQuote({ offerPath: f }).source, 'placeholder');

  const { said, call, store } = drive(path.join(tmp(), 'nope.json'), 'Sure, you can text me the link');
  assert.ok(said.some((s) => /placeholder/i.test(s) && EXP.test(s)), 'placeholder phrase spoken in call');
  assert.strictEqual(store.getTicket(call.session.claimRef).quote.source, 'placeholder');
});

test('edge case: malformed or corrupted JSON in offer file falls back to placeholder without crashing', () => {
  const corruptFile = path.join(tmp(), 'corrupt.json');
  fs.writeFileSync(corruptFile, '{ "quote_range_usd": invalid syntax here');
  assert.doesNotThrow(() => {
    const q = Q().buildQuote({ offerPath: corruptFile });
    assert.strictEqual(q.source, 'placeholder');
    assert.match(q.text, /placeholder/i);
    assert.match(q.text, EXP);
  });
});

test('edge case: invalid numerical ranges fall back to placeholder', () => {
  const invalidCases = [
    { name: 'negative low', range: { low: -50, high: 200 } },
    { name: 'zero low', range: { low: 0, high: 200 } },
    { name: 'inverted range', range: { low: 500, high: 200 } },
    { name: 'string low', range: { low: '150', high: 300 } },
    { name: 'null high', range: { low: 150, high: null } },
    { name: 'NaN low', range: { low: NaN, high: 300 } },
    { name: 'Infinity high', range: { low: 150, high: Infinity } }
  ];

  for (const { name, range } of invalidCases) {
    const f = path.join(tmp(), `invalid_${Date.now()}.json`);
    fs.writeFileSync(f, JSON.stringify({ publish: true, quote_range_usd: range }));
    const q = Q().buildQuote({ offerPath: f });
    assert.strictEqual(q.source, 'placeholder', `expected placeholder for ${name}`);
  }
});

test('edge case: unreadable or directory path falls back safely to placeholder', () => {
  const dirPath = tmp();
  assert.doesNotThrow(() => {
    const q = Q().buildQuote({ offerPath: dirPath });
    assert.strictEqual(q.source, 'placeholder');
  });
});

test('edge case: buildQuote called with empty options or no arguments succeeds', () => {
  assert.doesNotThrow(() => {
    const q1 = Q().buildQuote({});
    assert.ok(q1 && (q1.source === 'offer_file' || q1.source === 'placeholder'));

    const q2 = Q().buildQuote();
    assert.ok(q2 && (q2.source === 'offer_file' || q2.source === 'placeholder'));
  });
});

test('contract invariants: exported EXPECT constant and quote response schema', () => {
  assert.strictEqual(typeof Q().EXPECT, 'string');
  assert.strictEqual(Q().EXPECT, 'This is an estimate, final price after inspection.');

  const sample = Q().buildQuote({ offerPath: path.join(tmp(), 'nope.json') });
  assert.strictEqual(typeof sample.source, 'string');
  assert.strictEqual(typeof sample.low, 'number');
  assert.strictEqual(typeof sample.high, 'number');
  assert.strictEqual(typeof sample.published, 'boolean');
  assert.strictEqual(typeof sample.expectation, 'string');
  assert.strictEqual(typeof sample.text, 'string');
  assert.strictEqual(sample.expectation, Q().EXPECT);
});
