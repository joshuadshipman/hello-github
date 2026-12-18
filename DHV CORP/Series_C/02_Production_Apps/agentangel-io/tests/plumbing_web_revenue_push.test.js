'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PLUMBING_SURFACES = [
  'plumbing.html',
  path.join('plumbing', 'index.html'),
  'google_search_plumbing_lander.html',
];

test('Series C Plumbing web surfaces exist and meet substance threshold', () => {
  for (const rel of PLUMBING_SURFACES) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing plumbing surface: ${rel}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 10000, `Surface ${rel} too small (${stat.size} bytes)`);
  }
});

test('Series C Plumbing web surfaces enforce Law T1.7 (no 972 leak) and zero Nexora drift', () => {
  for (const rel of PLUMBING_SURFACES) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/972/.test(html), false, `Law T1.7 breach: 972 found in ${rel}`);
    assert.equal(/nexora/i.test(html), false, `Legacy Nexora drift found in ${rel}`);
  }
});

test('Series C Plumbing web surfaces have active 754 DID, tel: link, CTA, and SEO/mobile meta', () => {
  for (const rel of PLUMBING_SURFACES) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(/754/.test(html), `Missing 754 Plumbing DID in ${rel}`);
    assert.ok(/tel:/i.test(html), `Missing tel: link in ${rel}`);
    assert.ok(/cta|button|btn/i.test(html), `Missing CTA element in ${rel}`);
    assert.ok(/<title>[^<]+<\/title>/i.test(html), `Missing <title> in ${rel}`);
    assert.ok(/name=["']viewport["']/i.test(html), `Missing viewport meta in ${rel}`);
    assert.ok(/name=["']description["']/i.test(html), `Missing description meta in ${rel}`);
  }
});
