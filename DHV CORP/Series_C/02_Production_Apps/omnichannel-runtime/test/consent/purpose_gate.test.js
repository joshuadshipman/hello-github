'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createPurposeGate, PURPOSES, DENY_REASONS } = require('../../src/consent/purpose_gate');
const { ERROR_CODES, OmniError } = require('../../src/contracts/errors');

const TENANT = 'ten_purpose_test';
const TO = '+15555550199';

/**
 * Creates an in-memory mock consent service with explicit state mapping per purpose.
 *
 * @param {Record<string, string>} [initialStates={}]
 * @returns {object} Mock consent service
 */
function createMockConsentService(initialStates = {}) {
  const store = new Map();
  for (const [key, state] of Object.entries(initialStates)) {
    store.set(key, state);
  }

  return {
    async state(tenantId, identifier, channel, purpose) {
      const key = `${tenantId}:${identifier}:${channel}:${purpose}`;
      return store.get(key) || store.get(purpose) || 'UNKNOWN';
    },
    set(tenantId, identifier, channel, purpose, state) {
      store.set(`${tenantId}:${identifier}:${channel}:${purpose}`, state);
    }
  };
}

describe('Consent: Purpose Gate (OMNI-SMS-015)', () => {
  describe('Factory validation', () => {
    it('throws CONFIG_MISSING when consentService is missing or has no state method', () => {
      assert.throws(
        () => createPurposeGate(),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
      assert.throws(
        () => createPurposeGate({ consentService: {} }),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.CONFIG_MISSING
      );
    });
  });

  describe('DoD Requirement 1: MARKETING template to a number with only TRANSACTIONAL grant', () => {
    it('is denied with code CONSENT_REQUIRED and reason MARKETING_CONSENT_MISSING', async () => {
      // Mock has TRANSACTIONAL granted, but MARKETING is UNKNOWN
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED',
        MARKETING: 'UNKNOWN'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate({
        tenantId: TENANT,
        to: TO,
        template: {
          template_id: 'tmpl_promo_01',
          purpose: 'MARKETING'
        }
      });

      assert.equal(result.decision, 'DENY');
      assert.equal(result.status, 'DENY');
      assert.equal(result.code, 'CONSENT_REQUIRED');
      assert.equal(result.reason, 'MARKETING_CONSENT_MISSING');
    });

    it('allows MARKETING template when MARKETING consent is specifically GRANTED', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED',
        MARKETING: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate({
        tenantId: TENANT,
        to: TO,
        template: {
          template_id: 'tmpl_promo_01',
          purpose: 'MARKETING'
        }
      });

      assert.equal(result.decision, 'ALLOW');
      assert.equal(result.status, 'ALLOW');
    });
  });

  describe('DoD Requirement 2: Free-form AI message without replyToEventId', () => {
    it('is denied with reason NOT_A_REPLY', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      // Case 2a: replyToEventId omitted
      const resultNoReplyId = await gate({
        tenantId: TENANT,
        to: TO,
        isAiReply: true,
        body: 'Hello, this is AI assistant'
      });

      assert.equal(resultNoReplyId.decision, 'DENY');
      assert.equal(resultNoReplyId.status, 'DENY');
      assert.equal(resultNoReplyId.code, 'CONSENT_REQUIRED');
      assert.equal(resultNoReplyId.reason, 'NOT_A_REPLY');

      // Case 2b: replyToEventId empty string
      const resultEmptyReplyId = await gate({
        tenantId: TENANT,
        to: TO,
        isAiReply: true,
        replyToEventId: '   '
      });

      assert.equal(resultEmptyReplyId.decision, 'DENY');
      assert.equal(resultEmptyReplyId.reason, 'NOT_A_REPLY');

      // Case 2c: actor AGENT_AI without replyToEventId
      const resultActorAi = await gate({
        tenantId: TENANT,
        to: TO,
        actor: { kind: 'AGENT_AI', id: 'agent_1' }
      });

      assert.equal(resultActorAi.decision, 'DENY');
      assert.equal(resultActorAi.reason, 'NOT_A_REPLY');
    });

    it('allows free-form AI reply when replyToEventId is provided inside active conversation', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate({
        tenantId: TENANT,
        to: TO,
        isAiReply: true,
        replyToEventId: 'evt_inbound_123',
        conversation: {
          conversation_id: 'conv_1',
          status: 'OPEN'
        }
      });

      assert.equal(result.decision, 'ALLOW');
      assert.equal(result.status, 'ALLOW');
    });

    it('denies free-form AI reply when conversation is inactive/closed', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      const resultClosed = await gate({
        tenantId: TENANT,
        to: TO,
        isAiReply: true,
        replyToEventId: 'evt_inbound_123',
        conversation: {
          conversation_id: 'conv_1',
          status: 'CLOSED'
        }
      });

      assert.equal(resultClosed.decision, 'DENY');
      assert.equal(resultClosed.reason, 'CONVERSATION_INACTIVE');

      const resultResolved = await gate({
        tenantId: TENANT,
        to: TO,
        isAiReply: true,
        replyToEventId: 'evt_inbound_123',
        conversation: {
          conversation_id: 'conv_1',
          status: 'RESOLVED'
        }
      });

      assert.equal(resultResolved.decision, 'DENY');
      assert.equal(resultResolved.reason, 'CONVERSATION_INACTIVE');
    });

    it('denies free-form AI reply attempting MARKETING purpose', async () => {
      const consentService = createMockConsentService({
        MARKETING: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate({
        tenantId: TENANT,
        to: TO,
        isAiReply: true,
        purpose: 'MARKETING',
        replyToEventId: 'evt_inbound_123'
      });

      assert.equal(result.decision, 'DENY');
      assert.equal(result.reason, 'PURPOSE_MISMATCH');
    });
  });

  describe('DoD Requirement 3: Caller passing purpose TRANSACTIONAL with MARKETING template', () => {
    it('is denied with reason PURPOSE_MISMATCH', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED',
        MARKETING: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate({
        tenantId: TENANT,
        to: TO,
        purpose: 'TRANSACTIONAL',
        template: {
          template_id: 'tmpl_promo_02',
          purpose: 'MARKETING'
        }
      });

      assert.equal(result.decision, 'DENY');
      assert.equal(result.status, 'DENY');
      assert.equal(result.code, 'CONSENT_REQUIRED');
      assert.equal(result.reason, 'PURPOSE_MISMATCH');
    });

    it('denies caller passing purpose MARKETING with TRANSACTIONAL template', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED',
        MARKETING: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate({
        tenantId: TENANT,
        to: TO,
        purpose: 'MARKETING',
        template: {
          template_id: 'tmpl_order_conf',
          purpose: 'TRANSACTIONAL'
        }
      });

      assert.equal(result.decision, 'DENY');
      assert.equal(result.reason, 'PURPOSE_MISMATCH');
    });
  });

  describe('Template registry integration & calling conventions', () => {
    it('resolves template from templateRegistry when string templateId is passed', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED',
        MARKETING: 'UNKNOWN'
      });

      const templateRegistry = {
        get(id) {
          if (id === 'mktg_welcome') {
            return { template_id: 'mktg_welcome', purpose: 'MARKETING' };
          }
          if (id === 'tx_receipt') {
            return { template_id: 'tx_receipt', purpose: 'TRANSACTIONAL' };
          }
          return null;
        }
      };

      const gate = createPurposeGate({ consentService, templateRegistry });

      // String ID resolving to MARKETING without marketing consent
      const resMktg = await gate({
        tenantId: TENANT,
        to: TO,
        template: 'mktg_welcome'
      });
      assert.equal(resMktg.decision, 'DENY');
      assert.equal(resMktg.reason, 'MARKETING_CONSENT_MISSING');

      // String ID resolving to TRANSACTIONAL with transactional consent
      const resTx = await gate({
        tenantId: TENANT,
        to: TO,
        template: 'tx_receipt'
      });
      assert.equal(resTx.decision, 'ALLOW');
    });

    it('supports two-argument gate(tenantId, params) signature from outbound sender', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED',
        MARKETING: 'UNKNOWN'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate(TENANT, {
        to: TO,
        template: { purpose: 'MARKETING' }
      });

      assert.equal(result.decision, 'DENY');
      assert.equal(result.reason, 'MARKETING_CONSENT_MISSING');
    });

    it('supports gate.check and gate.gate aliases', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      assert.equal(typeof gate.check, 'function');
      assert.equal(typeof gate.gate, 'function');

      const checkRes = await gate.check({
        tenantId: TENANT,
        to: TO,
        isAiReply: true
      });
      assert.equal(checkRes.reason, 'NOT_A_REPLY');
    });

    it('allows non-AI human operator free-form message without template', async () => {
      const consentService = createMockConsentService({
        TRANSACTIONAL: 'GRANTED'
      });

      const gate = createPurposeGate({ consentService });

      const result = await gate({
        tenantId: TENANT,
        to: TO,
        isAiReply: false,
        actor: { kind: 'AGENT_HUMAN', id: 'operator_42' },
        body: 'Hello from human agent'
      });

      assert.equal(result.decision, 'ALLOW');
    });
  });
});
