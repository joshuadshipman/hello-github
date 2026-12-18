'use strict';
// One-time upload links. Only the sha256 of the token is stored.
const fs = require('fs'), crypto = require('crypto');
const H = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

const MAX_REF_LEN = 256; // red-team: bound SMS/storage cost on adversarial ref input
const MAX_TTL_MS = 90 * 24 * 3600 * 1000; // red-team: bound overflow/absurd-expiry abuse
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const finiteOr = (v, fallback) => (Number.isFinite(v) ? v : fallback);

const load = (store) => {
  try {
    const raw = fs.readFileSync(store.tokensFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const safe = {};
    for (const k of Object.keys(parsed)) {
      if (UNSAFE_KEYS.has(k)) continue; // defend against a poisoned tokens file
      safe[k] = parsed[k];
    }
    return safe;
  } catch (e) {
    return {};
  }
};
const save = (store, o) => fs.writeFileSync(store.tokensFile, JSON.stringify(o, null, 1));

function issueLink(store, ref, opts = {}) {
  if (!store || typeof store.tokensFile !== 'string' || !store.tokensFile) {
    throw new TypeError('issueLink: store.tokensFile is required');
  }
  if (ref == null || ref === '') {
    throw new TypeError('issueLink: ref is required');
  }
  if (String(ref).length > MAX_REF_LEN) {
    throw new TypeError('issueLink: ref exceeds max length of ' + MAX_REF_LEN);
  }
  const now = finiteOr(opts.now, Date.now());
  const ttlMs = opts.ttlMs > 0 ? Math.min(opts.ttlMs, MAX_TTL_MS) : 24 * 3600 * 1000;
  const token = crypto.randomBytes(24).toString('base64url');
  const all = load(store);
  all[H(token)] = { ref, expiresAt: now + ttlMs, used: false };
  save(store, all);
  return { token, url: (opts.baseUrl || '') + '/upload-photo?t=' + token };
}

function checkToken(store, token, now = Date.now()) {
  if (!store || typeof token !== 'string' || !token) return null;
  const n = finiteOr(now, Date.now()); // red-team: NaN/Infinity must not bypass expiry
  const r = load(store)[H(token)];
  if (!r || r.used || n > r.expiresAt) return null;
  return { ref: r.ref };
}

function consumeToken(store, token) {
  if (!store || typeof token !== 'string' || !token) return false;
  const all = load(store);
  const key = H(token);
  const r = all[key];
  if (!r || r.used) return false;
  r.used = true;
  save(store, all);
  return true;
}

function queuePhotoSms(store, { to, ref, baseUrl, now } = {}) {
  if (typeof store.queueSms !== 'function') {
    throw new TypeError('queuePhotoSms: store.queueSms must be a function');
  }
  if (typeof to !== 'string' || !to.trim()) {
    throw new TypeError('queuePhotoSms: to must be a non-empty string');
  }
  const { url } = issueLink(store, ref, { baseUrl, now });
  const body = '[Agent Angel Plumbing] Ticket ' + ref + ' - upload photos of the problem here (one-time link): ' + url;
  return store.queueSms({ to, ref, body });
}

module.exports = { issueLink, checkToken, consumeToken, queuePhotoSms };
