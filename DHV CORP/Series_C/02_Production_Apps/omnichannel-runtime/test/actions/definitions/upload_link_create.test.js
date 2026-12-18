'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const {
  uploadLinkCreateDef,
  createUploadLinkCreateHandler,
  createFakeUploadLinkStorage,
  verifyUploadToken
} = require('../../../src/actions/definitions/upload_link_create');
const { createActionRegistry } = require('../../../src/actions/registry');
const { createActionExecutor } = require('../../../src/actions/executor');
const { assertValid } = require('../../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../../src/contracts/errors');

describe('Action: upload_link.create (OMNI-ACT-020)', () => {
  const tenantCtx = Object.freeze({
    tenantId: 'ten_media_01',
    roles: ['agent']
  });

  const fixedClock = {
    now: () => new Date('2026-10-05T12:00:00.000Z')
  };

  const customBaseUrl = 'https://portal.agentangel.io';

  describe('Contract and Schema Compliance', () => {
    it('passes canonical action_definition schema validation', () => {
      assertValid('action_definition', uploadLinkCreateDef);
      assert.equal(uploadLinkCreateDef.name, 'upload_link.create');
      assert.equal(uploadLinkCreateDef.version, '1.0.0');
      assert.equal(uploadLinkCreateDef.risk, 'LOW');
      assert.equal(uploadLinkCreateDef.confirmation_policy, 'NONE');
      assert.equal(uploadLinkCreateDef.required_permission, 'uploads:create');
      assert.equal(uploadLinkCreateDef.human_approval_required, false);
      assert.deepEqual(uploadLinkCreateDef.compensation, { action: null });
      assert.deepEqual(uploadLinkCreateDef.idempotency.key_fields, ['conversation_id', 'purpose']);
      assert.deepEqual(uploadLinkCreateDef.audit_fields, [
        'conversation_id',
        'purpose',
        'max_files',
        'expires_at',
        'ok'
      ]);
    });

    it('contains zero occurrences of process.env', () => {
      const srcPath = path.resolve(__dirname, '../../../src/actions/definitions/upload_link_create.js');
      const src = fs.readFileSync(srcPath, 'utf8');
      assert.equal(src.includes('process.env'), false);
    });
  });

  describe('Structured Input Validation', () => {
    it('refuses non-object input', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      await assert.rejects(
        () => handler(null, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('refuses when conversation_id is missing or whitespace', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      await assert.rejects(
        () => handler({ purpose: 'claims_photos' }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED && err.message.includes('conversation_id is required')
      );
      await assert.rejects(
        () => handler({ conversation_id: '   ', purpose: 'claims_photos' }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('refuses when purpose is missing or whitespace', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      await assert.rejects(
        () => handler({ conversation_id: 'conv_123' }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED && err.message.includes('purpose is required')
      );
      await assert.rejects(
        () => handler({ conversation_id: 'conv_123', purpose: '  ' }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('refuses when max_files exceeds 5 or is less than 1', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      await assert.rejects(
        () => handler({ conversation_id: 'conv_123', purpose: 'documents', max_files: 6 }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED && err.message.includes('max_files must be an integer between 1 and 5')
      );
      await assert.rejects(
        () => handler({ conversation_id: 'conv_123', purpose: 'documents', max_files: 0 }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('refuses when ttl_seconds exceeds 86400 (24h) or is less than 60', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      await assert.rejects(
        () => handler({ conversation_id: 'conv_123', purpose: 'documents', ttl_seconds: 90000 }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED && err.message.includes('ttl_seconds must be an integer between 60 and 86400')
      );
      await assert.rejects(
        () => handler({ conversation_id: 'conv_123', purpose: 'documents', ttl_seconds: 10 }, { tenantCtx }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });
  });

  describe('Happy Path Execution & State Transitions', () => {
    it('generates a valid upload link with default ttl (24h) and max_files (5)', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock, publicBaseUrl: customBaseUrl });
      const res = await handler({
        conversation_id: 'conv_claim_987',
        purpose: 'damage_photos'
      }, { tenantCtx });

      assert.equal(res.ok, true);
      assert.ok(res.upload_id.startsWith('upl_'));
      assert.ok(res.upload_url.startsWith('https://portal.agentangel.io/uploads/'));
      assert.equal(res.url, res.upload_url);
      assert.equal(res.max_files, 5);
      assert.equal(res.ttl_seconds, 86400);
      assert.equal(res.purpose, 'damage_photos');
      assert.equal(res.expires_at, '2026-10-06T12:00:00.000Z');
      assert.equal(res.idempotency_key, 'conv_claim_987:damage_photos');
      assert.equal(typeof res.token_hash, 'string');
      assert.equal(res.token_hash.length, 64);
    });

    it('respects custom max_files and ttl_seconds within limits', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      const res = await handler({
        conversation_id: 'conv_fast_01',
        purpose: 'quick_id_scan',
        max_files: 2,
        ttl_seconds: 3600
      }, { tenantCtx });

      assert.equal(res.ok, true);
      assert.equal(res.max_files, 2);
      assert.equal(res.ttl_seconds, 3600);
      assert.equal(res.expires_at, '2026-10-05T13:00:00.000Z');
    });
  });

  describe('Receipt Evidence Security Invariant (DoD: never token itself)', () => {
    it('stores sha256 hash of token as local_record_id and never reveals raw token', async () => {
      const evidence = {};
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      const res = await handler({
        conversation_id: 'conv_sec_001',
        purpose: 'medical_records'
      }, { tenantCtx, evidence });

      assert.equal(res.ok, true);
      assert.ok(evidence.local_record_id, 'evidence.local_record_id must be populated');

      // Extract raw token from upload_url
      const rawToken = res.upload_url.split('/uploads/')[1];
      assert.ok(rawToken && rawToken.length > 20);

      // Verify local_record_id is exact sha256 of rawToken
      const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      assert.equal(evidence.local_record_id, expectedHash);
      assert.equal(res.token_hash, expectedHash);

      // DoD Security Invariant: raw token must NOT be stored in evidence
      assert.notEqual(evidence.local_record_id, rawToken);
      assert.equal(JSON.stringify(evidence).includes(rawToken), false);
    });
  });

  describe('Storage & Token Verification', () => {
    it('persists record in storage and verifies signed token', async () => {
      const storage = createFakeUploadLinkStorage();
      const handler = createUploadLinkCreateHandler({ clock: fixedClock, storage });
      const res = await handler({
        conversation_id: 'conv_verify_77',
        purpose: 'police_report',
        max_files: 3,
        ttl_seconds: 7200
      }, { tenantCtx });

      // Verify stored record
      const stored = await storage.getByTokenHash(res.token_hash);
      assert.ok(stored);
      assert.equal(stored.upload_id, res.upload_id);
      assert.equal(stored.purpose, 'police_report');
      assert.equal(stored.max_files, 3);

      // Verify token signature
      const rawToken = res.upload_url.split('/uploads/')[1];
      const verified = verifyUploadToken(rawToken, { clock: fixedClock });
      assert.equal(verified.valid, true);
      assert.equal(verified.conversation_id, 'conv_verify_77');
      assert.equal(verified.purpose, 'police_report');
      assert.equal(verified.max_files, 3);
    });

    it('rejects tampered token or expired token', async () => {
      const handler = createUploadLinkCreateHandler({ clock: fixedClock });
      const res = await handler({
        conversation_id: 'conv_tamper_01',
        purpose: 'estimates',
        ttl_seconds: 3600
      }, { tenantCtx });

      const rawToken = res.upload_url.split('/uploads/')[1];
      const tamperedPayloadToken = `tampered_${rawToken}`;
      const tamperCheck = verifyUploadToken(tamperedPayloadToken, { clock: fixedClock });
      assert.equal(tamperCheck.valid, false);

      const [payload] = rawToken.split('.');
      const tamperedSigToken = `${payload}.00000000000000000000000000000000`;
      const tamperSigCheck = verifyUploadToken(tamperedSigToken, { clock: fixedClock });
      assert.equal(tamperSigCheck.valid, false);

      // Advance clock past expiration (ttl was 3600s = 1 hour)
      const futureClock = {
        now: () => new Date('2026-10-05T14:00:00.000Z') // +2 hours
      };
      const expiredCheck = verifyUploadToken(rawToken, { clock: futureClock });
      assert.equal(expiredCheck.valid, false);
      assert.equal(expiredCheck.reason, 'Token expired');
    });
  });

  describe('Registry and Action Executor Integration', () => {
    it('registers upload_link.create and executes via executor', async () => {
      const registry = createActionRegistry();
      const storage = createFakeUploadLinkStorage();
      const handler = createUploadLinkCreateHandler({ clock: fixedClock, storage });
      const entry = registry.register(uploadLinkCreateDef, handler);
      assert.ok(entry);
      assert.ok(registry.get('upload_link.create'));

      const executor = createActionExecutor({
        registry,
        clock: fixedClock
      });

      const execResult = await executor.execute(tenantCtx, {
        name: 'upload_link.create',
        confirmed: true,
        input: {
          conversation_id: 'conv_exec_55',
          purpose: 'vehicle_registration'
        }
      });

      assert.equal(execResult.ok, true);
      assert.equal(execResult.status, 'SUCCEEDED');
      assert.ok(execResult.output.upload_url);
      assert.equal(execResult.output.purpose, 'vehicle_registration');
      assert.equal(execResult.output.max_files, 5);
      assert.ok(execResult.receipt);
      assert.equal(execResult.receipt.outcome, 'SUCCESS');
    });
  });
});
