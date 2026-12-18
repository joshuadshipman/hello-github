/**
 * SC-PHYS-03: durable FNOL photo storage. GCS bucket is the target; since no
 * GCS credentials exist in this $0 environment, writes fall back to a local
 * disk store that survives process restarts (data/fnol_media/<ref>/<file>).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const MEDIA_ROOT = process.env.FNOL_MEDIA_DIR || path.join(__dirname, 'data', 'fnol_media');
const INDEX_PATH = path.join(MEDIA_ROOT, 'call_media_index.json');
const GCS_BUCKET = process.env.FNOL_GCS_BUCKET || 'gravityclaw-hub-2026-fnol-media';

const MIME_EXT = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png' };

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function loadIndex() {
  ensureDir(MEDIA_ROOT);
  if (!fs.existsSync(INDEX_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
  } catch (e) {
    return {};
  }
}

function saveIndex(idx) {
  ensureDir(MEDIA_ROOT);
  fs.writeFileSync(INDEX_PATH, JSON.stringify(idx, null, 2));
}

function detectImageType(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

function linkToCallRecord(ref, record) {
  const idx = loadIndex();
  if (!idx[ref]) idx[ref] = [];
  idx[ref].push(record);
  saveIndex(idx);
  return idx[ref];
}

function getCallMedia(ref) {
  return loadIndex()[ref] || [];
}

function safeRefDir(ref) {
  return String(ref || 'UNKNOWN').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function savePhotoBuffer(ref, buffer, opts) {
  opts = opts || {};
  const mime = (opts.mimeType && MIME_EXT[opts.mimeType]) ? opts.mimeType : detectImageType(buffer);
  if (!mime || !MIME_EXT[mime]) {
    throw new Error('UNSUPPORTED_MIME_TYPE: ' + (opts.mimeType || 'unknown'));
  }
  const dir = path.join(MEDIA_ROOT, safeRefDir(ref));
  ensureDir(dir);
  const filename = (opts.filename || ('photo_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8))) + MIME_EXT[mime];
  const filePath = path.join(dir, filename);
  fs.writeFileSync(filePath, buffer);
  const record = {
    ref: String(ref),
    filename,
    path: filePath,
    mime,
    size: buffer.length,
    source: opts.source || 'unknown',
    savedAt: new Date().toISOString(),
    gcsUri: 'gs://' + GCS_BUCKET + '/' + safeRefDir(ref) + '/' + filename,
  };
  linkToCallRecord(String(ref), record);
  return record;
}

function downloadMedia(mediaUrl) {
  return new Promise((resolve, reject) => {
    const lib = mediaUrl.indexOf('https') === 0 ? https : http;
    lib.get(mediaUrl, (res) => {
      if (res.statusCode >= 400) {
        reject(new Error('MEDIA_FETCH_FAILED_' + res.statusCode));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ buffer: Buffer.concat(chunks), contentType: res.headers['content-type'] }));
      res.on('error', reject);
    }).on('error', reject);
  });
}

module.exports = {
  MEDIA_ROOT,
  GCS_BUCKET,
  savePhotoBuffer,
  downloadMedia,
  getCallMedia,
  linkToCallRecord,
  detectImageType,
  ensureDir,
};
