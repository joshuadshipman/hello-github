'use strict';
/**
 * api/_lib/portal_store.js
 * ========================
 * Append-only JSON record store for portal refund tickets and tenant settings.
 * Follows the same data pattern as series_c_webhook_router.js persistRecord():
 *   - LEADS_LOCAL_DIR set  -> write <dir>/portal/<key>.json
 *   - LEADS_GITHUB_TOKEN   -> create portal/<key>.json in the leads repo
 *   - neither              -> throws store_unconfigured (never reports a silent save)
 * Every key is unique (timestamp or random id), so no sha/update is ever needed.
 */

const fs = require('fs');
const path = require('path');

const REPO = 'joshuadshipman/dhv-leads';
const KEY_RE = /^[A-Za-z0-9_\-/]{1,200}$/;

function storeError(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

async function saveRecord(key, record, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  if (!KEY_RE.test(String(key)) || String(key).includes('..')) throw storeError('invalid_store_key');
  const relPath = `portal/${key}.json`;
  const content = JSON.stringify(record, null, 2);

  if (env.LEADS_LOCAL_DIR) {
    const target = path.join(env.LEADS_LOCAL_DIR, relPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, { flag: 'wx' });
    return { stored: true, target: 'local_disk' };
  }

  const token = env.LEADS_GITHUB_TOKEN;
  if (!token) throw storeError('store_unconfigured');

  const res = await fetchImpl(`https://api.github.com/repos/${REPO}/contents/${relPath}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'aaio-trades-portal',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      message: `portal: ${relPath}`,
      content: Buffer.from(content, 'utf8').toString('base64')
    })
  });
  if (res.status !== 200 && res.status !== 201) throw storeError(`store_write_failed_${res.status}`);
  return { stored: true, target: 'github_leads' };
}

module.exports = { saveRecord };
