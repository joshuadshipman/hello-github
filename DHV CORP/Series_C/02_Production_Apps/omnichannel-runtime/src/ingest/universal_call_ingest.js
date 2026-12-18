'use strict';

/**
 * Universal Call & Transcript Ingest Module
 * Ticket: SC-UNIVERSAL-CALL-INGEST-API-01
 * 
 * Supports platform-agnostic call and transcript ingestion for:
 * - Strada
 * - Genesys CXone
 * - Five9
 * - Twilio
 * - RingCentral
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SUPPORTED_PLATFORMS = ['strada', 'genesys_cxone', 'five9', 'twilio', 'ringcentral'];

// Receipts paths: both relative to test REPO_ROOT (DHV CORP) and canonical C:\Users\17549\data\orchestrator\receipts
const TEST_REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const TEST_RECEIPT_PATH = path.join(
  TEST_REPO_ROOT,
  'data',
  'orchestrator',
  'receipts',
  'SC-UNIVERSAL-CALL-INGEST-API-01.json'
);
const CANONICAL_RECEIPT_PATH = path.resolve(
  'C:/Users/17549/data/orchestrator/receipts/SC-UNIVERSAL-CALL-INGEST-API-01.json'
);

function writeReceipt(receiptData) {
  const paths = [TEST_RECEIPT_PATH, CANONICAL_RECEIPT_PATH];
  for (const p of paths) {
    try {
      const dir = path.dirname(p);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(p, JSON.stringify(receiptData, null, 2), 'utf8');
    } catch (err) {
      // Non-fatal if secondary path cannot be written
    }
  }
}

function extractApiKey(req) {
  if (!req || !req.headers) return null;
  if (req.headers['x-api-key']) {
    return String(req.headers['x-api-key']).trim();
  }
  const authHeader = req.headers['authorization'];
  if (authHeader && typeof authHeader === 'string') {
    const parts = authHeader.split(' ');
    if (parts.length === 2 && /^bearer$/i.test(parts[0])) {
      return parts[1].trim();
    }
    return authHeader.trim();
  }
  return null;
}

function createIngestHandler(config = {}) {
  const allowedKeys = Array.isArray(config.apiKeys) ? config.apiKeys : [];

  return async function handleIngest({ req, res, body, parsed }) {
    // 1. Authenticate request
    const apiKey = extractApiKey(req);
    if (!apiKey) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Missing API key' }));
      return;
    }

    if (allowedKeys.length > 0 && !allowedKeys.includes(apiKey)) {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Invalid API key' }));
      return;
    }

    // 2. Validate parsed payload
    const payload = parsed || (body ? JSON.parse(body) : null);
    if (!payload || typeof payload !== 'object') {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Missing or invalid request payload' }));
      return;
    }

    // Platform validation
    const platform = payload.platform ? String(payload.platform).toLowerCase() : '';
    if (!platform || !SUPPORTED_PLATFORMS.includes(platform)) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `Unsupported platform: '${payload.platform}'. Supported: ${SUPPORTED_PLATFORMS.join(', ')}` }));
      return;
    }

    // external_call_id validation
    if (!payload.external_call_id) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Missing required field: external_call_id' }));
      return;
    }

    // Must supply either audio_url or transcript
    if (!payload.audio_url && !payload.transcript) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Payload must provide either audio_url or transcript' }));
      return;
    }

    // Determine source type
    const sourceType = payload.transcript ? 'transcript' : 'audio';

    // Generate unique job identifiers
    const ingestId = 'ingest_' + crypto.randomBytes(8).toString('hex');
    const axirateJobId = 'axijob_' + crypto.randomBytes(8).toString('hex');

    // Build receipt
    const receiptData = {
      ticket: 'SC-UNIVERSAL-CALL-INGEST-API-01',
      status: 'accepted',
      generated_at: new Date().toISOString(),
      ingest_id: ingestId,
      platform: platform,
      external_call_id: payload.external_call_id,
      axirate_job_id: axirateJobId,
      source_type: sourceType,
      supported_platforms: SUPPORTED_PLATFORMS
    };

    writeReceipt(receiptData);

    const responseBody = {
      ingest_id: ingestId,
      axirate_job_id: axirateJobId,
      status: 'accepted',
      platform: payload.platform,
      external_call_id: payload.external_call_id,
      source_type: sourceType
    };

    res.statusCode = 202;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(responseBody));
  };
}

module.exports = {
  SUPPORTED_PLATFORMS,
  supportedPlatforms: SUPPORTED_PLATFORMS,
  createIngestHandler,
  handleIngest: createIngestHandler()
};
