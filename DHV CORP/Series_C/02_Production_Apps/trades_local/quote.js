'use strict';
// Quote/expectation step. Range from data/trades_offer.json (field quote_range_usd {low,high}) when present; else labelled placeholder.
const fs = require('fs'), path = require('path');
const DEFAULT_OFFER = path.join(__dirname, '..', '..', 'data', 'trades_offer.json');
const EXPECT = 'This is an estimate, final price after inspection.';
const PLACEHOLDER = { low: 150, high: 450 };
function buildQuote(opts = {}) {
  let r = null;
  try {
    const o = JSON.parse(fs.readFileSync(opts.offerPath || DEFAULT_OFFER, 'utf8'));
    const q = o && o.quote_range_usd;
    if (q && Number.isFinite(q.low) && Number.isFinite(q.high) && q.low > 0 && q.high >= q.low) r = { low: q.low, high: q.high, published: o.publish === true };
  } catch (e) { /* missing or unreadable -> placeholder */ }
  if (r) return { source: 'offer_file', low: r.low, high: r.high, published: r.published, expectation: EXPECT,
    text: 'For a visit like this, the typical range is $' + r.low + ' to $' + r.high + '. ' + EXPECT };
  return { source: 'placeholder', low: PLACEHOLDER.low, high: PLACEHOLDER.high, published: false, expectation: EXPECT,
    text: 'Demo placeholder range, not a real price: $' + PLACEHOLDER.low + ' to $' + PLACEHOLDER.high + '. ' + EXPECT };
}
module.exports = { buildQuote, EXPECT };
