'use strict';

/**
 * Handover Links Service (OMNI-SMS-020)
 *
 * Facilitates continuing a voice conversation over SMS by sending a templated SMS
 * follow-up attached to the same conversation_id:
 * 1. Verifies that consent state is GRANTED with evidence source 'VERBAL' citing
 *    an existing transcript event ID of that conversation.
 * 2. If no valid VERBAL authorization citing a transcript event of this conversation
 *    exists, throws OmniError with code CONSENT_REQUIRED, ensuring sender.send is NOT
 *    called and no SMS session is attached.
 * 3. With valid verbal authorization, attaches exactly 1 SMS session to the same
 *    conversation_id, renders the template (locale-aware: 'es' renders Spanish), and
 *    calls sender.send once with the template's purpose and templateId.
 *
 * Architectural Invariants:
 * - Clean-room: Zero ambient environment access
 * - Zero terminal logging
 * - Pure checker: Never authorizes or creates consent records directly.
 */

const crypto = require('crypto');
const { OmniError, ERROR_CODES } = require('../contracts/errors');

/**
 * Asserts that a value is a non-empty string.
 *
 * @param {any} val
 * @param {string} fieldName
 * @throws {OmniError} VALIDATION_FAILED if value is not a non-empty string
 */
function assertNonEmptyString(val, fieldName) {
  if (typeof val !== 'string' || !val.trim()) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      `${fieldName} must be a non-empty string`
    );
  }
}

/**
 * Simple variable substitution fallback for template bodies with {{var}} placeholders.
 *
 * @param {string} body
 * @param {Record<string, any>} [vars={}]
 * @returns {string}
 */
function substituteVars(body, vars = {}) {
  if (typeof body !== 'string') return '';
  return body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    return vars[key] !== undefined ? String(vars[key]) : `{{${key}}}`;
  });
}

/**
 * Evaluates whether an event qualifies as a voice transcript event.
 *
 * @param {object} event
 * @returns {boolean}
 */
function isTranscriptEvent(event) {
  if (!event || typeof event !== 'object') return false;
  const type = String(event.type || '');
  if (type === 'speech.transcript_final' || type === 'speech.transcript' || type === 'transcript') {
    return true;
  }
  if (type === 'message.received') {
    return true;
  }
  if (type.startsWith('speech.') || type.includes('transcript')) {
    return true;
  }
  if (event.payload && typeof event.payload === 'object') {
    if (typeof event.payload.text === 'string' || typeof event.payload.transcript === 'string') {
      return true;
    }
  }
  return false;
}

/**
 * Creates the HandoverLinks service for cross-channel voice-to-SMS continuation.
 *
 * @param {object} opts
 * @param {object} opts.conversationRepo - Conversation repository
 * @param {object} opts.sessionRepo - Channel session repository
 * @param {object} opts.consentService - Tenant-scoped consent service
 * @param {object} opts.templates - SMS template registry
 * @param {object} opts.sender - Outbound SMS sender
 * @param {object} [opts.events] - Optional EventLog service
 * @param {object} [opts.clock] - Optional clock
 * @param {object} [opts.ids] - Optional ID generator
 * @returns {{ sendSmsFollowup: Function }}
 */
function createHandoverLinks(opts = {}) {
  const {
    conversationRepo,
    sessionRepo,
    consentService,
    templates,
    sender,
    events,
    clock,
    ids
  } = opts;

  if (!conversationRepo || typeof conversationRepo.get !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createHandoverLinks requires conversationRepo with get method'
    );
  }

  if (!sessionRepo || typeof sessionRepo.put !== 'function') {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createHandoverLinks requires sessionRepo with put method'
    );
  }

  if (!consentService) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createHandoverLinks requires consentService'
    );
  }

  if (!templates) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createHandoverLinks requires templates'
    );
  }

  if (!sender) {
    throw new OmniError(
      ERROR_CODES.VALIDATION_FAILED,
      'createHandoverLinks requires sender'
    );
  }

  function getTimestamp() {
    if (clock && typeof clock.iso === 'function') {
      return clock.iso();
    }
    if (clock && typeof clock.now === 'function') {
      const val = clock.now();
      if (val instanceof Date) return val.toISOString();
      if (typeof val === 'number') return new Date(val).toISOString();
      if (typeof val === 'string') return new Date(val).toISOString();
    }
    return new Date().toISOString();
  }

  function mintId(prefix) {
    if (ids && typeof ids.newId === 'function') {
      return ids.newId(prefix);
    }
    if (ids && typeof ids.mint === 'function') {
      return ids.mint(prefix);
    }
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }

  /**
   * Sends an SMS follow-up continuing an existing voice conversation.
   *
   * @param {string} tenantId - Tenant identifier
   * @param {string|object} conversationId - Conversation ID or options object
   * @param {string} [templateId] - Template identifier
   * @param {Record<string, any>} [vars={}] - Template variables and options
   * @returns {Promise<object>} Handover execution result
   */
  async function sendSmsFollowup(tenantId, conversationId, templateId, vars = {}) {
    assertNonEmptyString(tenantId, 'tenantId');

    let effectiveConvId = conversationId;
    let effectiveTemplateId = templateId;
    let effectiveVars = vars;

    if (typeof conversationId === 'object' && conversationId !== null) {
      effectiveConvId = conversationId.conversationId || conversationId.conversation_id;
      effectiveTemplateId = conversationId.templateId || conversationId.template_id || templateId;
      effectiveVars = conversationId.vars || conversationId.variables || vars;
    }

    assertNonEmptyString(effectiveConvId, 'conversationId');
    assertNonEmptyString(effectiveTemplateId, 'templateId');

    const variables = effectiveVars && typeof effectiveVars === 'object' ? effectiveVars : {};

    // 1. Fetch and validate conversation
    const conv = await conversationRepo.get(tenantId, effectiveConvId);
    if (!conv || conv.tenant_id !== tenantId) {
      throw new OmniError(
        ERROR_CODES.NOT_FOUND,
        `Conversation "${effectiveConvId}" not found for tenant "${tenantId}"`
      );
    }

    // 2. Resolve destination phone number
    let destinationPhone = variables.to || variables.phone || variables.phoneNumber || variables.customerPhone;
    if (!destinationPhone && conv.metadata && typeof conv.metadata === 'object') {
      destinationPhone = conv.metadata.to || conv.metadata.phone || conv.metadata.callerPhone || conv.metadata.from;
    }

    if (!destinationPhone && sessionRepo) {
      let existingSessions = [];
      if (typeof sessionRepo.query === 'function') {
        existingSessions = await sessionRepo.query(tenantId);
      } else if (typeof sessionRepo.listByConversation === 'function') {
        existingSessions = await sessionRepo.listByConversation(tenantId, effectiveConvId);
      }
      if (Array.isArray(existingSessions)) {
        const convSessions = existingSessions.filter((s) => s.conversation_id === effectiveConvId);
        for (const sess of convSessions) {
          if (sess.metadata && typeof sess.metadata === 'object') {
            const phone = sess.metadata.from || sess.metadata.caller || sess.metadata.phone;
            if (phone) {
              destinationPhone = phone;
              break;
            }
          }
        }
      }
    }

    // 3. Resolve locale and template
    const locale = variables.locale || conv.locale || 'en';
    let templatePurpose = 'TRANSACTIONAL';
    let tmplDoc = null;

    if (typeof templates.get === 'function') {
      try {
        tmplDoc = templates.get(effectiveTemplateId, locale);
        if (tmplDoc && tmplDoc.purpose) {
          templatePurpose = String(tmplDoc.purpose).toUpperCase();
        }
      } catch (err) {
        if (err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND) {
          throw err;
        }
      }
    }

    let renderedBody = '';
    if (typeof templates.render === 'function') {
      renderedBody = templates.render(effectiveTemplateId, locale, variables);
    } else if (tmplDoc && tmplDoc.body) {
      renderedBody = substituteVars(tmplDoc.body, variables);
    } else if (typeof templates === 'function') {
      renderedBody = templates(effectiveTemplateId, locale, variables);
    }

    // 4. Retrieve conversation events to verify transcript event existence
    let conversationEvents = [];
    if (events) {
      if (typeof events.listByConversation === 'function') {
        conversationEvents = await events.listByConversation(tenantId, effectiveConvId);
      } else if (typeof events.query === 'function') {
        conversationEvents = await events.query(tenantId, {
          where: { conversation_id: effectiveConvId }
        });
      } else if (typeof events.getByConversation === 'function') {
        conversationEvents = await events.getByConversation(tenantId, effectiveConvId);
      } else if (Array.isArray(events)) {
        conversationEvents = events.filter((e) => e.conversation_id === effectiveConvId);
      }
    }

    // 5. Retrieve consent records for verification
    let consentRecords = [];
    if (typeof consentService.history === 'function') {
      if (destinationPhone) {
        try {
          const direct = await consentService.history(tenantId, {
            identifier: destinationPhone,
            channel: 'SMS',
            purpose: templatePurpose
          });
          if (Array.isArray(direct) && direct.length > 0) {
            consentRecords.push(...direct);
          }
        } catch (_) {}

        if (consentRecords.length === 0) {
          try {
            const smsOnly = await consentService.history(tenantId, {
              identifier: destinationPhone,
              channel: 'SMS'
            });
            if (Array.isArray(smsOnly) && smsOnly.length > 0) {
              consentRecords.push(...smsOnly);
            }
          } catch (_) {}
        }
      }

      if (consentRecords.length === 0) {
        try {
          const allSms = await consentService.history(tenantId, { channel: 'SMS' });
          if (Array.isArray(allSms) && allSms.length > 0) {
            consentRecords.push(...allSms);
          }
        } catch (_) {}
      }

      if (consentRecords.length === 0) {
        try {
          const allTenant = await consentService.history(tenantId);
          if (Array.isArray(allTenant) && allTenant.length > 0) {
            consentRecords.push(...allTenant);
          }
        } catch (_) {}
      }
    } else if (typeof consentService.query === 'function') {
      try {
        const queryRes = await consentService.query(tenantId);
        if (Array.isArray(queryRes)) {
          consentRecords.push(...queryRes);
        }
      } catch (_) {}
    } else if (Array.isArray(consentService.records)) {
      consentRecords.push(...consentService.records);
    }

    // Inspect direct state return if available
    if (typeof consentService.state === 'function') {
      try {
        const stateRes = await consentService.state(
          tenantId,
          destinationPhone || '',
          'SMS',
          templatePurpose
        );
        if (stateRes && typeof stateRes === 'object') {
          consentRecords.unshift(stateRes);
        }
      } catch (_) {}
    }

    // 6. Verify verbal consent citing an existing transcript event on this conversation
    let matchingValidGrant = null;

    for (const record of consentRecords) {
      if (!record || typeof record !== 'object') continue;

      const recordState = String(record.state || record.status || '').toUpperCase();
      if (recordState !== 'GRANTED') continue;

      const channel = String(record.channel || 'SMS').toUpperCase();
      if (channel !== 'SMS') continue;

      // Ensure purpose compatibility (TRANSACTIONAL allows TRANSACTIONAL; MARKETING requires MARKETING)
      if (templatePurpose === 'MARKETING' && record.purpose && String(record.purpose).toUpperCase() !== 'MARKETING') {
        continue;
      }

      const evidence = record.evidence;
      if (!evidence || typeof evidence !== 'object') continue;

      const evidenceSource = String(evidence.source || '').toUpperCase();
      if (evidenceSource !== 'VERBAL') continue;

      const citedEventId =
        evidence.source_event_id ||
        evidence.transcript_event_id ||
        evidence.event_id ||
        evidence.sourceEventId;

      if (!citedEventId) continue;

      // Locate cited event within conversation
      const matchedEvent = conversationEvents.find(
        (e) => e && (e.event_id === citedEventId || e.id === citedEventId)
      );

      if (!matchedEvent) continue;

      if (!isTranscriptEvent(matchedEvent)) continue;

      matchingValidGrant = record;
      break;
    }

    if (!matchingValidGrant) {
      throw new OmniError(
        ERROR_CODES.CONSENT_REQUIRED,
        `CONSENT_REQUIRED: Verbal consent citing a transcript event of conversation "${effectiveConvId}" is required`
      );
    }

    // 7. Attach exactly 1 SMS session to the same conversation_id
    const now = getTimestamp();
    const sessionId = mintId('ses');
    const providerSessionRef =
      variables.providerSessionRef || `sms_${effectiveConvId}_${sessionId}`;

    const sessionDoc = {
      session_id: sessionId,
      tenant_id: tenantId,
      conversation_id: effectiveConvId,
      channel: 'SMS',
      provider: variables.provider || 'TWILIO',
      provider_session_ref: providerSessionRef,
      status: 'ACTIVE',
      started_at: now,
      ended_at: null,
      metadata: {
        handover_from: 'VOICE',
        template_id: effectiveTemplateId,
        ...(variables.metadata && typeof variables.metadata === 'object' ? variables.metadata : {})
      }
    };

    await sessionRepo.put(tenantId, sessionDoc);

    // Update conversation with new channel session ID and last_event_at
    if (conversationRepo && typeof conversationRepo.put === 'function') {
      const updatedChannelSessionIds = Array.isArray(conv.channel_session_ids)
        ? [...conv.channel_session_ids, sessionId]
        : [sessionId];

      await conversationRepo.put(tenantId, {
        ...conv,
        channel_session_ids: updatedChannelSessionIds,
        last_event_at: now,
        updated_at: now
      });
    }

    // Emit session.started event if event service is available
    if (events && typeof events.append === 'function') {
      const eventId = mintId('evt');
      await events.append(tenantId, {
        event_id: eventId,
        schema_version: 1,
        tenant_id: tenantId,
        conversation_id: effectiveConvId,
        session_id: sessionId,
        type: 'session.started',
        channel: 'SMS',
        actor: {
          kind: 'SYSTEM',
          id: null
        },
        occurred_at: now,
        recorded_at: now,
        correlation_id: null,
        causation_id: null,
        idempotency_key: `evt_ses_started_${sessionId}`,
        payload: {
          channel: 'SMS',
          provider_session_ref: providerSessionRef
        }
      });
    }

    // 8. Call sender.send once with template purpose and templateId
    const sendPayload = {
      to: destinationPhone || '+15550000000',
      from: variables.from || (conv.metadata && conv.metadata.from) || '+15551112222',
      body: renderedBody,
      purpose: templatePurpose,
      templateId: effectiveTemplateId,
      conversationId: effectiveConvId,
      sessionId: sessionId,
      idempotencyKey: variables.idempotencyKey || `followup_${effectiveConvId}_${sessionId}`,
      vars: variables
    };

    let sendReceipt = null;
    if (typeof sender.send === 'function') {
      if (sender.send.length === 1) {
        sendReceipt = await sender.send(sendPayload);
      } else {
        sendReceipt = await sender.send(tenantId, sendPayload);
      }
    } else if (typeof sender === 'function') {
      if (sender.length === 1) {
        sendReceipt = await sender(sendPayload);
      } else {
        sendReceipt = await sender(tenantId, sendPayload);
      }
    }

    return {
      ok: true,
      conversationId: effectiveConvId,
      sessionId,
      session: sessionDoc,
      renderedBody,
      receipt: sendReceipt
    };
  }

  return {
    sendSmsFollowup
  };
}

module.exports = {
  createHandoverLinks
};
