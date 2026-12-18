/**
 * SC-PHYS-03: web photo upload portal. GET renders a mobile-friendly upload
 * page for a claim ref; POST accepts binary or base64 image data, validates
 * mime type, and saves it via photo_storage (durable disk/GCS), linked to
 * the call record for that ref.
 */
const photoStorage = require('../photo_storage');

const ALLOWED_MIME = ['image/jpeg', 'image/jpg', 'image/png'];

function renderUploadPage(ref) {
  const safeRef = String(ref || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Upload Claim Photos</title>' +
    '<style>body{font-family:sans-serif;max-width:480px;margin:40px auto;padding:0 16px;}' +
    'input[type=file]{display:block;margin:16px 0;}button{padding:12px 24px;font-size:16px;' +
    'background:#1a73e8;color:#fff;border:none;border-radius:6px;}</style></head><body>' +
    '<h1>Upload Claim Photos</h1>' +
    '<p>Claim reference: <strong>' + safeRef + '</strong></p>' +
    '<form id="uploadForm"><input type="file" id="photoInput" accept="image/png,image/jpeg" multiple>' +
    '<button type="submit">Upload</button></form>' +
    '<p id="status"></p>' +
    '<script>' +
    'document.getElementById("uploadForm").addEventListener("submit", async function(e){' +
    'e.preventDefault();var files=document.getElementById("photoInput").files;' +
    'var statusEl=document.getElementById("status");statusEl.textContent="Uploading...";' +
    'for (var i=0;i<files.length;i++){' +
    'await fetch("/api/upload-photo?ref=' + safeRef + '",{method:"POST",headers:{"Content-Type":files[i].type},body:files[i]});' +
    '}statusEl.textContent="Upload complete.";});' +
    '</script></body></html>';
}

function collectBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleUploadPost(req, ref) {
  const raw = await collectBody(req);
  const contentType = (req.headers['content-type'] || '').split(';')[0].trim();
  let buffer = raw;
  let mimeType = contentType;

  if (contentType === 'application/json') {
    const parsed = JSON.parse(raw.toString('utf8'));
    mimeType = parsed.mimeType || parsed.mime;
    buffer = Buffer.from(parsed.imageBase64 || parsed.data || '', 'base64');
  }

  if (!ALLOWED_MIME.includes(mimeType)) {
    const detected = photoStorage.detectImageType(buffer);
    if (!detected) {
      return { status: 400, json: { ok: false, error: 'UNSUPPORTED_MIME_TYPE' } };
    }
    mimeType = detected;
  }

  const record = photoStorage.savePhotoBuffer(ref, buffer, { mimeType, source: 'web_upload' });
  return { status: 200, json: { ok: true, record } };
}

module.exports = { renderUploadPage, handleUploadPost, ALLOWED_MIME };
