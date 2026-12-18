'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  ingestInboundMms,
  createMmsIngestor,
  isAllowedContentType,
  computeSha256,
  MAX_MEDIA_BYTES,
  ALLOWED_CONTENT_TYPES
} = require('../../../src/channels/sms/mms_inbound');
const { createMemoryAttachmentStore } = require('../../../src/persistence/attachment_store');
const { createFakeTwilio } = require('../../../src/channels/twilio/fake_twilio');
const { createMemoryRepos } = require('../../../src/persistence/memory');
const { validatePayload } = require('../../../src/contracts/payload_schemas');

test('Inbound MMS Attachment Ingestor (OMNI-SMS-012)', async (suite) => {
  const TENANT_ID = 'ten_trades_hvac_01';
  const CONVERSATION_ID = 'cnv_test_conv_mms_01';

  await suite.test('Module structure, exports, and architectural invariants', () => {
    const srcPath = path.resolve(__dirname, '../../../src/channels/sms/mms_inbound.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    assert.equal(typeof ingestInboundMms, 'function');
    assert.equal(typeof createMmsIngestor, 'function');
    assert.equal(typeof isAllowedContentType, 'function');
    assert.equal(typeof computeSha256, 'function');
    assert.equal(MAX_MEDIA_BYTES, 10485760);
    assert.deepEqual(ALLOWED_CONTENT_TYPES, [
      'image/jpeg',
      'image/png',
      'image/heic',
      'application/pdf'
    ]);

    // Invariant: zero process.env and zero console.*
    const envMatches = (content.match(/process\.env/g) || []).length;
    assert.equal(envMatches, 0, 'mms_inbound.js must contain zero process.env references');

    const consoleMatches = (content.match(/console\./g) || []).length;
    assert.equal(consoleMatches, 0, 'mms_inbound.js must contain zero console.* references');

    // Invariant: no require('http'), no require('https'), and no global fetch calls
    const httpRequireMatches = (content.match(/require\(['"]https?['"]\)/g) || []).length;
    assert.equal(httpRequireMatches, 0, 'mms_inbound.js must not require http or https modules');

    const globalFetchMatches = (content.match(/[^.]\bfetch\s*\(/g) || []).length;
    assert.equal(globalFetchMatches, 0, 'mms_inbound.js must not invoke global fetch()');
  });

  await suite.test('isAllowedContentType validates MIME types according to specification', () => {
    assert.equal(isAllowedContentType('image/jpeg'), true);
    assert.equal(isAllowedContentType('IMAGE/JPEG'), true);
    assert.equal(isAllowedContentType('image/png'), true);
    assert.equal(isAllowedContentType('image/heic'), true);
    assert.equal(isAllowedContentType('application/pdf'), true);

    // Disallowed types
    assert.equal(isAllowedContentType('image/gif'), false);
    assert.equal(isAllowedContentType('image/webp'), false);
    assert.equal(isAllowedContentType('audio/mp3'), false);
    assert.equal(isAllowedContentType('video/mp4'), false);
    assert.equal(isAllowedContentType(null), false);
    assert.equal(isAllowedContentType(''), false);
  });

  await suite.test('DoD: A 10485761-byte image and an "image/gif" item each produce a REJECTED document and zero attachmentStore.put calls', async () => {
    let putCalls = 0;
    const trackingAttachmentStore = {
      async put(tenantId, bytes, meta) {
        putCalls++;
        return 'att_store_unexpected';
      },
      async get(tenantId, storageRef) {
        return null;
      }
    };

    const repos = createMemoryRepos();

    // 1. Oversized image: 10,485,761 bytes (1 byte over the 10 MB limit)
    const oversizedBytes = Buffer.alloc(10485761, 0x41);
    const oversizedUrl = 'https://api.twilio.com/2010-04-01/Accounts/AC123/Media/ME_OVERSIZED';

    // 2. Disallowed content type: image/gif
    const gifBytes = Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;');
    const gifUrl = 'https://api.twilio.com/2010-04-01/Accounts/AC123/Media/ME_GIF';

    const fakeTwilio = createFakeTwilio({
      media: {
        [oversizedUrl]: { contentType: 'image/jpeg', bytes: oversizedBytes },
        [gifUrl]: { contentType: 'image/gif', bytes: gifBytes }
      }
    });

    const body = {
      NumMedia: '2',
      MediaUrl0: oversizedUrl,
      MediaContentType0: 'image/jpeg',
      MediaUrl1: gifUrl,
      MediaContentType1: 'image/gif'
    };

    const result = await ingestInboundMms({
      tenantId: TENANT_ID,
      conversationId: CONVERSATION_ID,
      body
    }, {
      twilio: fakeTwilio,
      attachmentStore: trackingAttachmentStore,
      repos
    });

    // Invariant: ZERO calls to attachmentStore.put
    assert.equal(putCalls, 0, 'Zero calls to attachmentStore.put must occur for rejected media items');

    assert.equal(result.processed, 2);
    assert.equal(result.accepted.length, 0);
    assert.equal(result.rejected.length, 2);

    // Verify rejected record 1 (oversized)
    const rej1 = result.rejected[0];
    assert.equal(rej1.scan_status, 'REJECTED');
    assert.equal(rej1.storage_ref, 'REJECTED');
    assert.equal(rej1.size_bytes, 10485761);
    assert.equal(rej1.rejection_reason, 'SIZE_LIMIT_EXCEEDED');

    // Verify rejected record 2 (disallowed type)
    const rej2 = result.rejected[1];
    assert.equal(rej2.scan_status, 'REJECTED');
    assert.equal(rej2.storage_ref, 'REJECTED');
    assert.equal(rej2.content_type, 'image/gif');
    assert.equal(rej2.rejection_reason, 'DISALLOWED_CONTENT_TYPE');

    // Verify persisted documents in repos.attachments
    const persisted = await repos.attachments.query(TENANT_ID, {
      where: { conversation_id: CONVERSATION_ID }
    });
    assert.equal(persisted.length, 2);
    for (const doc of persisted) {
      assert.equal(doc.scan_status, 'REJECTED');
      assert.equal(doc.storage_ref, 'REJECTED');
      assert.match(doc.sha256, /^[a-f0-9]{64}$/);
    }
  });

  await suite.test('DoD: An accepted item has a 64-character hex sha256, scan_status "PENDING", and exactly one attachment.received event', async () => {
    const attachmentStore = createMemoryAttachmentStore();
    const repos = createMemoryRepos();
    const appendedEvents = [];
    const events = {
      async append(tenantId, evt) {
        appendedEvents.push({ tenantId, ...evt });
        return evt;
      }
    };

    const validPhotoBytes = Buffer.from('Valid JPEG photo of damaged evaporator coil on rooftop HVAC unit');
    const expectedSha256 = crypto.createHash('sha256').update(validPhotoBytes).digest('hex');
    const mediaUrl = 'https://api.twilio.com/2010-04-01/Accounts/AC123/Media/ME_VALID_JPEG_001';

    const fakeTwilio = createFakeTwilio({
      media: {
        [mediaUrl]: { contentType: 'image/jpeg', bytes: validPhotoBytes }
      }
    });

    const body = {
      NumMedia: '1',
      MediaUrl0: mediaUrl,
      MediaContentType0: 'image/jpeg'
    };

    const result = await ingestInboundMms({
      tenantId: TENANT_ID,
      conversationId: CONVERSATION_ID,
      body
    }, {
      twilio: fakeTwilio,
      attachmentStore,
      repos,
      events
    });

    assert.equal(result.processed, 1);
    assert.equal(result.accepted.length, 1);
    assert.equal(result.rejected.length, 0);

    const acceptedDoc = result.accepted[0];

    // Check sha256 is 64 hex characters
    assert.equal(acceptedDoc.sha256.length, 64);
    assert.match(acceptedDoc.sha256, /^[a-f0-9]{64}$/);
    assert.equal(acceptedDoc.sha256, expectedSha256);

    // Check scan_status is PENDING
    assert.equal(acceptedDoc.scan_status, 'PENDING');

    // Check storage_ref was generated and bytes can be read from AttachmentStore
    assert.ok(acceptedDoc.storage_ref);
    assert.match(acceptedDoc.storage_ref, /^att_store_/);

    const storedBinary = await attachmentStore.get(TENANT_ID, acceptedDoc.storage_ref);
    assert.ok(storedBinary);
    assert.deepEqual(storedBinary.bytes, validPhotoBytes);

    // Check exactly one attachment.received event emitted
    const rcvEvents = appendedEvents.filter((e) => e.type === 'attachment.received');
    assert.equal(rcvEvents.length, 1, 'Exactly one attachment.received event must be emitted');

    const emittedPayload = rcvEvents[0].payload;
    assert.equal(emittedPayload.attachment_id, acceptedDoc.attachment_id);
    assert.equal(emittedPayload.content_type, 'image/jpeg');
    assert.equal(emittedPayload.size_bytes, validPhotoBytes.length);
    assert.equal(emittedPayload.storage_uri, acceptedDoc.storage_ref);

    // Validate payload against canonical payload schema
    const schemaValidation = validatePayload('attachment.received', emittedPayload);
    assert.deepEqual(schemaValidation, { ok: true }, 'Event payload must strictly conform to schema');
  });

  await suite.test('Handles NumMedia === 0 gracefully with zero provider calls', async () => {
    let fetchMediaCalls = 0;
    const fakeTwilio = {
      async fetchMedia() {
        fetchMediaCalls++;
      }
    };
    const attachmentStore = createMemoryAttachmentStore();

    const res = await ingestInboundMms({
      tenantId: TENANT_ID,
      conversationId: CONVERSATION_ID,
      body: { NumMedia: '0', Body: 'Text only message with no media attachments' }
    }, {
      twilio: fakeTwilio,
      attachmentStore
    });

    assert.equal(res.processed, 0);
    assert.equal(res.accepted.length, 0);
    assert.equal(res.rejected.length, 0);
    assert.equal(fetchMediaCalls, 0);
  });

  await suite.test('Validation: Rejects missing required parameters with VALIDATION_FAILED', async () => {
    const fakeTwilio = createFakeTwilio();
    const attachmentStore = createMemoryAttachmentStore();

    // Missing tenantId
    await assert.rejects(
      async () => ingestInboundMms({ tenantId: '', conversationId: CONVERSATION_ID }, { twilio: fakeTwilio, attachmentStore }),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    // Missing conversationId
    await assert.rejects(
      async () => ingestInboundMms({ tenantId: TENANT_ID, conversationId: '' }, { twilio: fakeTwilio, attachmentStore }),
      (err) => err.code === 'VALIDATION_FAILED'
    );

    // Missing twilio client
    await assert.rejects(
      async () => ingestInboundMms({ tenantId: TENANT_ID, conversationId: CONVERSATION_ID }, { twilio: null, attachmentStore }),
      (err) => err.code === 'CONFIG_MISSING'
    );

    // Missing attachmentStore
    await assert.rejects(
      async () => ingestInboundMms({ tenantId: TENANT_ID, conversationId: CONVERSATION_ID }, { twilio: fakeTwilio, attachmentStore: null }),
      (err) => err.code === 'CONFIG_MISSING'
    );
  });
});
