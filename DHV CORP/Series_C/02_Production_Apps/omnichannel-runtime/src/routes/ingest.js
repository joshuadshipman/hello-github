/**
 * DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/src/routes/ingest.js
 * =============================================================================
 * Authority: Dub Hujar Ventures LLC / Operational Law T1.25d, T1.29c
 * Universal External Call & Transcript Ingestion API Endpoint
 * 
 * Enables third-party telephony providers and enterprise front-office platforms
 * (Strada.ai, Genesys Cloud, Five9, Nice InContact, Amazon Connect) to pipe live
 * or recorded audio call sessions and transcripts directly into AgentAngel.io
 * for independent AxiRate™ statutory auditing and Documented-vs-Heard cross-referencing.
 * =============================================================================
 */

'use strict';

const crypto = require('crypto');

class UniversalCallIngestEngine {
  constructor(options = {}) {
    this.auditQueue = [];
    this.supportedPlatforms = new Set(['strada', 'genesys', 'five9', 'amazon_connect', 'twilio', 'generic']);
    this.maxPayloadSizeBytes = options.maxPayloadSizeBytes || 10 * 1024 * 1024; // 10MB
  }

  /**
   * Validate and process an incoming call ingest payload.
   * @param {Object} payload 
   * @returns {Object} Ingest response payload
   */
  processIngest(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('INVALID_PAYLOAD: Body must be a non-empty JSON object');
    }

    const {
      call_id,
      platform = 'generic',
      audio_url,
      transcript,
      timestamp,
      carrier_metadata = {}
    } = payload;

    if (!call_id || typeof call_id !== 'string' || call_id.trim().length === 0) {
      throw new Error('VALIDATION_ERROR: Missing or empty call_id');
    }

    if (!transcript || typeof transcript !== 'string' || transcript.trim().length === 0) {
      throw new Error('VALIDATION_ERROR: Missing or empty transcript');
    }

    const normalizedPlatform = platform.toLowerCase();
    if (!this.supportedPlatforms.has(normalizedPlatform)) {
      throw new Error(`VALIDATION_ERROR: Unsupported platform '${platform}'. Supported: ${Array.from(this.supportedPlatforms).join(', ')}`);
    }

    // Generate deterministic ingest transaction ID
    const ingestId = 'ingest_' + crypto.createHash('sha256').update(call_id + ':' + (timestamp || Date.now())).digest('hex').slice(0, 16);

    // Initial statutory compliance triage (Texas Insurance Code §4101 administrative notice)
    const statutoryNotice = 'RECORD TYPE: PRELIMINARY - Non-adjudication administrative communication conduit under Texas Insurance Code §4101.';

    // Create normalized audit job payload
    const auditJob = {
      ingest_id: ingestId,
      call_id: call_id.trim(),
      platform: normalizedPlatform,
      audio_url: audio_url || null,
      transcript_length: transcript.length,
      transcript_preview: transcript.slice(0, 200),
      timestamp: timestamp || new Date().toISOString(),
      statutory_notice: statutoryNotice,
      carrier_id: carrier_metadata.carrier_id || 'UNKNOWN_CARRIER',
      claim_number: carrier_metadata.claim_number || null,
      audit_status: 'QUEUED_FOR_AXIRATE',
      queued_at: new Date().toISOString()
    };

    this.auditQueue.push(auditJob);

    return {
      status: 'ACCEPTED',
      ingest_id: ingestId,
      call_id: call_id.trim(),
      platform: normalizedPlatform,
      audit_queue_position: this.auditQueue.length,
      statutory_compliance: 'TIC_4101_CONDUIT_APPROVED',
      received_at: auditJob.queued_at
    };
  }

  /**
   * HTTP request handler compatible with Node.js http/https/express servers.
   */
  handleHttpRequest(req, res) {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'METHOD_NOT_ALLOWED', message: 'Endpoint requires POST' }));
    }

    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > this.maxPayloadSizeBytes) {
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'PAYLOAD_TOO_LARGE' }));
        req.destroy();
      }
    });

    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const result = this.processIngest(parsed);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (err) {
        const isValidation = err.message.startsWith('VALIDATION_ERROR') || err.message.startsWith('INVALID_PAYLOAD');
        res.writeHead(isValidation ? 400 : 500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: isValidation ? 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR', message: err.message }));
      }
    });
  }

  getQueueLength() {
    return this.auditQueue.length;
  }

  clearQueue() {
    this.auditQueue = [];
  }
}

module.exports = {
  UniversalCallIngestEngine
};
