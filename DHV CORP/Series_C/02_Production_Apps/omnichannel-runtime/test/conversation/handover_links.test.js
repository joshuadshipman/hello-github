'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { createHandoverLinks } = require('../../src/conversation/handover_links');
const { createTemplateRegistry } = require('../../src/channels/sms/templates');
const { createMemoryRepos } = require('../../src/persistence/memory');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');
const { fixedClock } = require('../../src/contracts/clock');

const TENANT = 'ten_handover_test';
const CALLER_PHONE = '+15551234567';
const SENDER_PHONE = '+15559876543';

/**
 * Creates standardized bilingual template registry for testing.
 */
function createTestTemplates() {
  return createTemplateRegistry([
    {
      template_id: 'tmpl_voice_followup',
      version: '1.0',
      purpose: 'TRANSACTIONAL',
      locale: 'en',
      body: 'Hi {{name}}, here is the information from our call: {{link}}.',
      required_vars: ['name', 'link']
    },
    {
      template_id: 'tmpl_voice_followup',
      version: '1.0',
      purpose: 'TRANSACTIONAL',
      locale: 'es',
      body: 'Hola {{name}}, aqui esta la informacion de nuestra llamada: {{link}}.',
      required_vars: ['name', 'link']
    },
    {
      template_id: 'tmpl_promo_followup',
      version: '1.0',
      purpose: 'MARKETING',
      locale: 'en',
      body: 'Special offer for {{name}}: {{link}}. Reply STOP to opt out.',
      required_vars: ['name', 'link']
    },
    {
      template_id: 'tmpl_promo_followup',
      version: '1.0',
      purpose: 'MARKETING',
      locale: 'es',
      body: 'Oferta especial para {{name}}: {{link}}. Responda STOP para cancelar.',
      required_vars: ['name', 'link']
    }
  ]);
}

/**
 * Test harness factory setting up repos, mock sender, and consent service.
 */
function createHarness(opts = {}) {
  const clock = opts.clock || fixedClock('2026-10-05T12:00:00.000Z');
  const repos = createMemoryRepos();
  const templates = opts.templates || createTestTemplates();
  const sentMessages = [];

  const sender = {
    async send(tenantIdOrPayload, maybePayload) {
      const payload = maybePayload || tenantIdOrPayload;
      sentMessages.push({ ...payload });
      return {
        message_id: `msg_test_${sentMessages.length}`,
        provider_message_ref: `SM_test_${sentMessages.length}`,
        status: 'ACCEPTED'
      };
    }
  };

  const consentRecords = opts.consentRecords ? [...opts.consentRecords] : [];
  const consentService = {
    records: consentRecords,
    async history(tenantId, filter = {}) {
      return consentRecords.filter((r) => {
        if (filter.channel && r.channel !== filter.channel) return false;
        if (filter.purpose && r.purpose && r.purpose !== filter.purpose) return false;
        return true;
      });
    },
    async state(tenantId, identifier, channel, purpose) {
      const rec = consentRecords.find(
        (r) => (!r.channel || r.channel === channel) && (!r.purpose || r.purpose === purpose)
      );
      return rec ? rec.state : 'UNKNOWN';
    }
  };

  const handover = createHandoverLinks({
    conversationRepo: repos.conversations,
    sessionRepo: repos.channel_sessions,
    consentService,
    templates,
    sender,
    events: repos.events,
    clock
  });

  return {
    clock,
    repos,
    templates,
    sender,
    sentMessages,
    consentRecords,
    consentService,
    handover
  };
}

test('Voice-to-SMS Handover Service (OMNI-SMS-020)', async (suite) => {
  await suite.test('Module structure and clean-room invariants', () => {
    const srcPath = path.resolve(__dirname, '../../src/conversation/handover_links.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    // DoD check: consent grant checking invariant
    const grantPattern = new RegExp('consent\\.' + 'grant', 'g');
    const grantMatches = (content.match(grantPattern) || []).length;
    assert.equal(
      grantMatches,
      0,
      'handover_links.js checks consent; does not create it'
    );

    // Clean-room environment invariant
    const envPattern = new RegExp('process\\.' + 'env', 'g');
    const envMatches = (content.match(envPattern) || []).length;
    assert.equal(envMatches, 0, 'handover_links.js must contain zero ambient environment access');

    // Clean-room logging invariant
    const consolePattern = new RegExp('console\\.' + '[a-z]+', 'g');
    const consoleMatches = (content.match(consolePattern) || []).length;
    assert.equal(consoleMatches, 0, 'handover_links.js must contain zero logging');

    assert.equal(typeof createHandoverLinks, 'function');
  });

  await suite.test('Factory parameter validations', () => {
    const repos = createMemoryRepos();
    const templates = createTestTemplates();
    const sender = { send: async () => {} };
    const consentService = { history: async () => [] };

    assert.throws(
      () => createHandoverLinks({ sessionRepo: repos.channel_sessions, consentService, templates, sender }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => createHandoverLinks({ conversationRepo: repos.conversations, consentService, templates, sender }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => createHandoverLinks({ conversationRepo: repos.conversations, sessionRepo: repos.channel_sessions, templates, sender }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => createHandoverLinks({ conversationRepo: repos.conversations, sessionRepo: repos.channel_sessions, consentService, sender }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
    assert.throws(
      () => createHandoverLinks({ conversationRepo: repos.conversations, sessionRepo: repos.channel_sessions, consentService, templates }),
      (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
    );
  });

  await suite.test('Throws NOT_FOUND when conversation does not exist', async () => {
    const { handover } = createHarness();
    await assert.rejects(
      async () => {
        await handover.sendSmsFollowup(TENANT, 'cnv_nonexistent', 'tmpl_voice_followup', {
          name: 'Jane',
          link: 'https://example.com'
        });
      },
      (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
    );
  });

  await suite.test('DoD: Without a VERBAL grant citing a transcript event of this conversation', async (sub) => {
    await sub.test('throws CONSENT_REQUIRED when consent repo is empty', async () => {
      const { handover, repos, sentMessages } = createHarness();
      const convId = 'cnv_voice_101';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        channel_session_ids: ['ses_voice_01'],
        metadata: { phone: CALLER_PHONE }
      });

      await assert.rejects(
        async () => {
          await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
            name: 'John',
            link: 'https://example.com'
          });
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONSENT_REQUIRED
      );

      // Verify sender.send was NOT called
      assert.equal(sentMessages.length, 0);

      // Verify no SMS session was attached
      const sessions = await repos.channel_sessions.query(TENANT);
      const smsSessions = sessions.filter((s) => s.channel === 'SMS');
      assert.equal(smsSessions.length, 0);
    });

    await sub.test('throws CONSENT_REQUIRED when consent state is REVOKED', async () => {
      const { handover, repos, sentMessages, consentRecords } = createHarness();
      const convId = 'cnv_voice_102';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        metadata: { phone: CALLER_PHONE }
      });

      // Append transcript event
      await repos.events.append(TENANT, {
        event_id: 'evt_tr_102',
        tenant_id: TENANT,
        conversation_id: convId,
        type: 'speech.transcript_final',
        payload: { text: 'yes please text me', confidence: 0.95 }
      });

      // Grant is REVOKED
      consentRecords.push({
        state: 'REVOKED',
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          source: 'VERBAL',
          source_event_id: 'evt_tr_102'
        }
      });

      await assert.rejects(
        async () => {
          await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
            name: 'John',
            link: 'https://example.com'
          });
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONSENT_REQUIRED
      );

      assert.equal(sentMessages.length, 0);
      const sessions = await repos.channel_sessions.query(TENANT);
      assert.equal(sessions.filter((s) => s.channel === 'SMS').length, 0);
    });

    await sub.test('throws CONSENT_REQUIRED when evidence source is not VERBAL (e.g. WEB_FORM)', async () => {
      const { handover, repos, sentMessages, consentRecords } = createHarness();
      const convId = 'cnv_voice_103';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        metadata: { phone: CALLER_PHONE }
      });

      await repos.events.append(TENANT, {
        event_id: 'evt_tr_103',
        tenant_id: TENANT,
        conversation_id: convId,
        type: 'speech.transcript_final',
        payload: { text: 'send sms', confidence: 0.9 }
      });

      consentRecords.push({
        state: 'GRANTED',
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          source: 'WEB_FORM',
          source_event_id: 'evt_tr_103'
        }
      });

      await assert.rejects(
        async () => {
          await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
            name: 'John',
            link: 'https://example.com'
          });
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONSENT_REQUIRED
      );

      assert.equal(sentMessages.length, 0);
      const sessions = await repos.channel_sessions.query(TENANT);
      assert.equal(sessions.filter((s) => s.channel === 'SMS').length, 0);
    });

    await sub.test('throws CONSENT_REQUIRED when cited event ID does not exist in conversation', async () => {
      const { handover, repos, sentMessages, consentRecords } = createHarness();
      const convId = 'cnv_voice_104';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        metadata: { phone: CALLER_PHONE }
      });

      // Cited event 'evt_missing' never appended to events
      consentRecords.push({
        state: 'GRANTED',
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          source: 'VERBAL',
          source_event_id: 'evt_missing'
        }
      });

      await assert.rejects(
        async () => {
          await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
            name: 'John',
            link: 'https://example.com'
          });
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONSENT_REQUIRED
      );

      assert.equal(sentMessages.length, 0);
      const sessions = await repos.channel_sessions.query(TENANT);
      assert.equal(sessions.filter((s) => s.channel === 'SMS').length, 0);
    });

    await sub.test('throws CONSENT_REQUIRED when cited event belongs to a different conversation', async () => {
      const { handover, repos, sentMessages, consentRecords } = createHarness();
      const convId = 'cnv_voice_105';
      const otherConvId = 'cnv_voice_999';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        metadata: { phone: CALLER_PHONE }
      });

      // Append transcript event to OTHER conversation
      await repos.events.append(TENANT, {
        event_id: 'evt_other_conv',
        tenant_id: TENANT,
        conversation_id: otherConvId,
        type: 'speech.transcript_final',
        payload: { text: 'I agree', confidence: 0.99 }
      });

      consentRecords.push({
        state: 'GRANTED',
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          source: 'VERBAL',
          source_event_id: 'evt_other_conv'
        }
      });

      await assert.rejects(
        async () => {
          await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
            name: 'John',
            link: 'https://example.com'
          });
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONSENT_REQUIRED
      );

      assert.equal(sentMessages.length, 0);
      const sessions = await repos.channel_sessions.query(TENANT);
      assert.equal(sessions.filter((s) => s.channel === 'SMS').length, 0);
    });

    await sub.test('throws CONSENT_REQUIRED when cited event is not a transcript event', async () => {
      const { handover, repos, sentMessages, consentRecords } = createHarness();
      const convId = 'cnv_voice_106';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        metadata: { phone: CALLER_PHONE }
      });

      // Cited event is lifecycle conversation.opened, NOT a transcript event
      await repos.events.append(TENANT, {
        event_id: 'evt_opened_106',
        tenant_id: TENANT,
        conversation_id: convId,
        type: 'conversation.opened',
        payload: {}
      });

      consentRecords.push({
        state: 'GRANTED',
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          source: 'VERBAL',
          source_event_id: 'evt_opened_106'
        }
      });

      await assert.rejects(
        async () => {
          await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
            name: 'John',
            link: 'https://example.com'
          });
        },
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONSENT_REQUIRED
      );

      assert.equal(sentMessages.length, 0);
      const sessions = await repos.channel_sessions.query(TENANT);
      assert.equal(sessions.filter((s) => s.channel === 'SMS').length, 0);
    });
  });

  await suite.test('DoD: With valid VERBAL grant citing transcript event', async (sub) => {
    await sub.test('attaches exactly 1 SMS session to same conversation_id and calls sender.send once', async () => {
      const { handover, repos, sentMessages, consentRecords } = createHarness();
      const convId = 'cnv_voice_201';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        channel_session_ids: ['ses_voice_001'],
        metadata: { phone: CALLER_PHONE, from: SENDER_PHONE }
      });

      // Add existing active voice session
      await repos.channel_sessions.put(TENANT, {
        session_id: 'ses_voice_001',
        tenant_id: TENANT,
        conversation_id: convId,
        channel: 'VOICE',
        provider: 'TWILIO',
        provider_session_ref: 'CA1234567890',
        status: 'ACTIVE',
        metadata: { from: CALLER_PHONE }
      });

      // Append speech.transcript_final event
      const transcriptEventId = 'evt_transcript_201';
      await repos.events.append(TENANT, {
        event_id: transcriptEventId,
        tenant_id: TENANT,
        conversation_id: convId,
        type: 'speech.transcript_final',
        payload: { text: 'Yes, please text me the estimate link', confidence: 0.98 }
      });

      // Add verbal consent grant citing transcript event
      consentRecords.push({
        state: 'GRANTED',
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          source: 'VERBAL',
          source_event_id: transcriptEventId,
          text: 'Caller verbally agreed to SMS estimate follow-up',
          text_version: 'v1.0'
        }
      });

      const res = await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
        name: 'Alice',
        link: 'https://agentangel.io/quote/123'
      });

      assert.equal(res.ok, true);
      assert.equal(res.conversationId, convId);
      assert.ok(res.sessionId);

      // Verify exactly 1 SMS session was attached to the same conversation_id
      const allSessions = await repos.channel_sessions.query(TENANT);
      const convSessions = allSessions.filter((s) => s.conversation_id === convId);
      const smsSessions = convSessions.filter((s) => s.channel === 'SMS');

      assert.equal(smsSessions.length, 1, 'Exactly one SMS session must be attached');
      assert.equal(smsSessions[0].session_id, res.sessionId);
      assert.equal(smsSessions[0].conversation_id, convId);
      assert.equal(smsSessions[0].status, 'ACTIVE');
      assert.equal(smsSessions[0].metadata.handover_from, 'VOICE');
      assert.equal(smsSessions[0].metadata.template_id, 'tmpl_voice_followup');

      // Verify conversation record was updated with the new session ID
      const updatedConv = await repos.conversations.get(TENANT, convId);
      assert.ok(updatedConv.channel_session_ids.includes(res.sessionId));

      // Verify sender.send was called exactly once with template's purpose and templateId
      assert.equal(sentMessages.length, 1, 'sender.send must be called exactly once');
      const sent = sentMessages[0];
      assert.equal(sent.purpose, 'TRANSACTIONAL');
      assert.equal(sent.templateId, 'tmpl_voice_followup');
      assert.equal(sent.conversationId, convId);
      assert.equal(sent.sessionId, res.sessionId);
      assert.equal(sent.to, CALLER_PHONE);
      assert.equal(
        sent.body,
        'Hi Alice, here is the information from our call: https://agentangel.io/quote/123.'
      );

      // Verify session.started event was emitted
      const events = await repos.events.listByConversation(TENANT, convId);
      const sessionStartedEvents = events.filter((e) => e.type === 'session.started' && e.channel === 'SMS');
      assert.equal(sessionStartedEvents.length, 1);
    });

    await sub.test('works after a voice call has ended', async () => {
      const { handover, repos, sentMessages, consentRecords } = createHarness();
      const convId = 'cnv_voice_202';

      await repos.conversations.put(TENANT, {
        conversation_id: convId,
        tenant_id: TENANT,
        status: 'OPEN',
        locale: 'en',
        metadata: { phone: CALLER_PHONE }
      });

      // Voice session ended
      await repos.channel_sessions.put(TENANT, {
        session_id: 'ses_voice_ended',
        tenant_id: TENANT,
        conversation_id: convId,
        channel: 'VOICE',
        provider: 'TWILIO',
        provider_session_ref: 'CA999888777',
        status: 'ENDED',
        metadata: { from: CALLER_PHONE }
      });

      const transcriptEventId = 'evt_post_call_202';
      await repos.events.append(TENANT, {
        event_id: transcriptEventId,
        tenant_id: TENANT,
        conversation_id: convId,
        type: 'speech.transcript_final',
        payload: { text: 'Please send me the summary after we hang up', confidence: 0.96 }
      });

      consentRecords.push({
        state: 'GRANTED',
        channel: 'SMS',
        purpose: 'TRANSACTIONAL',
        evidence: {
          source: 'VERBAL',
          source_event_id: transcriptEventId
        }
      });

      const res = await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
        name: 'Bob',
        link: 'https://agentangel.io/summary'
      });

      assert.equal(res.ok, true);
      assert.equal(sentMessages.length, 1);
      assert.equal(sentMessages[0].purpose, 'TRANSACTIONAL');
      assert.equal(sentMessages[0].templateId, 'tmpl_voice_followup');
    });
  });

  await suite.test('DoD: A conversation with locale "es" renders the Spanish template', async () => {
    const { handover, repos, sentMessages, consentRecords } = createHarness();
    const convId = 'cnv_voice_es_301';

    // Conversation configured with locale 'es'
    await repos.conversations.put(TENANT, {
      conversation_id: convId,
      tenant_id: TENANT,
      status: 'OPEN',
      locale: 'es',
      channel_session_ids: ['ses_voice_es'],
      metadata: { phone: CALLER_PHONE }
    });

    const transcriptEventId = 'evt_transcript_es_301';
    await repos.events.append(TENANT, {
      event_id: transcriptEventId,
      tenant_id: TENANT,
      conversation_id: convId,
      type: 'speech.transcript_final',
      payload: { text: 'Si, envíeme un mensaje de texto por favor', confidence: 0.97 }
    });

    consentRecords.push({
      state: 'GRANTED',
      channel: 'SMS',
      purpose: 'TRANSACTIONAL',
      evidence: {
        source: 'VERBAL',
        source_event_id: transcriptEventId
      }
    });

    const res = await handover.sendSmsFollowup(TENANT, convId, 'tmpl_voice_followup', {
      name: 'Carlos',
      link: 'https://agentangel.io/es/cotizacion'
    });

    assert.equal(res.ok, true);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].purpose, 'TRANSACTIONAL');
    assert.equal(sentMessages[0].templateId, 'tmpl_voice_followup');

    // Spanish template rendered
    assert.equal(
      sentMessages[0].body,
      'Hola Carlos, aqui esta la informacion de nuestra llamada: https://agentangel.io/es/cotizacion.'
    );
  });
});
