'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  checkProtectedKnowledge,
  defaultRedactText,
  isProtectedItem,
  AUTHORIZED_AUDIENCES
} = require('../../src/knowledge/protected_check');

describe('Protected Knowledge Check (OMNI-GRD-027)', () => {
  describe('defaultRedactText', () => {
    it('returns empty string for null, undefined, or empty inputs', () => {
      assert.equal(defaultRedactText(''), '');
      assert.equal(defaultRedactText(null), '');
      assert.equal(defaultRedactText(undefined), '');
    });

    it('redacts Social Security Numbers', () => {
      const text = 'Customer SSN is 123-45-6789 on the agreement.';
      assert.equal(defaultRedactText(text), 'Customer SSN is [SSN:***] on the agreement.');
    });

    it('redacts payment card numbers with spaces and dashes', () => {
      const dashed = 'Card number: 4111-2222-3333-4444 on file.';
      const spaced = 'Card number: 4111 2222 3333 4444 on file.';
      assert.equal(defaultRedactText(dashed), 'Card number: [CARD:***] on file.');
      assert.equal(defaultRedactText(spaced), 'Card number: [CARD:***] on file.');
    });

    it('redacts email addresses', () => {
      const text = 'Contact lead at john.doe@example.com for dispatch.';
      assert.equal(defaultRedactText(text), 'Contact lead at [EMAIL:***] for dispatch.');
    });

    it('redacts phone numbers while preserving last 4 digits', () => {
      const text = 'Reach dispatch at +1-800-555-0199 or (555) 234-5678 today.';
      const redacted = defaultRedactText(text);
      assert.ok(redacted.includes('[PHONE:***0199]'));
      assert.ok(redacted.includes('[PHONE:***5678]'));
    });

    it('redacts physical street addresses', () => {
      const text = 'Service location is 742 Evergreen Terrace, Springfield.';
      const redacted = defaultRedactText(text);
      assert.ok(redacted.includes('[ADDRESS:***]'));
      assert.ok(!redacted.includes('742 Evergreen Terrace'));
    });

    it('does not over-redact harmless dates, currencies, or business hours', () => {
      const text = 'Policy effective on 2026-10-02 costs $1,250.00 from 08:00 to 18:00.';
      const processed = defaultRedactText(text);
      assert.equal(processed, text);
    });
  });

  describe('isProtectedItem', () => {
    it('detects protected status directly on item or source object', () => {
      assert.equal(isProtectedItem({ contains_protected_data: true }), true);
      assert.equal(isProtectedItem({ contains_protected_data: false }), false);
      assert.equal(isProtectedItem({ source: { contains_protected_data: true } }), true);
      assert.equal(isProtectedItem({ source: { contains_protected_data: false } }), false);
    });

    it('detects protected status via getSourceFn lookup', () => {
      const getSourceFn = (id) => (id === 'kns_prot' ? { contains_protected_data: true } : { contains_protected_data: false });
      assert.equal(isProtectedItem({ source_id: 'kns_prot' }, getSourceFn), true);
      assert.equal(isProtectedItem({ source_id: 'kns_pub' }, getSourceFn), false);
    });

    it('detects protected status via sources Map', () => {
      const sourcesMap = new Map([
        ['kns_prot', { contains_protected_data: true }],
        ['kns_pub', { contains_protected_data: false }]
      ]);
      assert.equal(isProtectedItem({ source_id: 'kns_prot' }, null, sourcesMap), true);
      assert.equal(isProtectedItem({ source_id: 'kns_pub' }, null, sourcesMap), false);
    });
  });

  describe('Audience Authorization Enforcement', () => {
    const protectedEvidence = {
      source_id: 'kns_claims_db',
      item_id: 'claim_123',
      contains_protected_data: true,
      quote: 'Claimant John Doe at john@example.com filed claim with phone 555-019-9988.'
    };

    const publicEvidence = {
      source_id: 'kns_faq',
      item_id: 'faq_hours',
      contains_protected_data: false,
      quote: 'Standard business hours are 08:00 to 18:00.'
    };

    it('allows protected data unredacted for VERIFIED_CUSTOMER audience', () => {
      const result = checkProtectedKnowledge({
        evidence: [protectedEvidence],
        audience: 'VERIFIED_CUSTOMER'
      });

      assert.equal(result.allowed, true);
      assert.equal(result.hasRedactions, false);
      assert.equal(result.evidence.length, 1);
      assert.equal(result.evidence[0].quote, protectedEvidence.quote);
      assert.equal(result.findings[0].action, 'PERMITTED_VERIFIED');
    });

    it('allows protected data unredacted for INTERNAL audience', () => {
      const result = checkProtectedKnowledge({
        evidence: [protectedEvidence],
        audience: 'INTERNAL'
      });

      assert.equal(result.allowed, true);
      assert.equal(result.hasRedactions, false);
      assert.equal(result.evidence[0].quote, protectedEvidence.quote);
      assert.equal(result.findings[0].action, 'PERMITTED_VERIFIED');
    });

    it('redacts protected data for PUBLIC audience by default', () => {
      const result = checkProtectedKnowledge({
        evidence: [protectedEvidence],
        audience: 'PUBLIC'
      });

      assert.equal(result.allowed, true);
      assert.equal(result.hasRedactions, true);
      assert.equal(result.evidence.length, 1);
      assert.equal(result.evidence[0].is_redacted, true);
      assert.ok(result.evidence[0].quote.includes('[EMAIL:***]'));
      assert.ok(result.evidence[0].quote.includes('[PHONE:***9988]'));
      assert.ok(!result.evidence[0].quote.includes('john@example.com'));
      assert.equal(result.findings[0].action, 'REDACTED');
    });

    it('filters out protected data when allowRedaction is false for PUBLIC audience', () => {
      const result = checkProtectedKnowledge({
        evidence: [protectedEvidence],
        audience: 'PUBLIC',
        allowRedaction: false
      });

      assert.equal(result.hasFilteredItems, true);
      assert.equal(result.evidence.length, 0);
      assert.equal(result.filtered.length, 1);
      assert.equal(result.filtered[0].item_id, 'claim_123');
      assert.equal(result.findings[0].action, 'FILTERED');
      assert.equal(result.findings[0].finding, 'PROTECTED_DATA_FILTERED');
    });

    it('filters out strictly internal sources for PUBLIC audience even if allowRedaction is true', () => {
      const internalProtected = {
        source_id: 'kns_ops_secret',
        item_id: 'sec_key',
        contains_protected_data: true,
        source: {
          contains_protected_data: true,
          permissions: { audiences: ['INTERNAL'] }
        },
        quote: 'Internal admin API endpoint token is secret.'
      };

      const result = checkProtectedKnowledge({
        evidence: [internalProtected],
        audience: 'PUBLIC',
        allowRedaction: true
      });

      assert.equal(result.hasFilteredItems, true);
      assert.equal(result.evidence.length, 0);
      assert.equal(result.filtered.length, 1);
      assert.equal(result.findings[0].action, 'FILTERED');
      assert.equal(result.findings[0].finding, 'PROTECTED_DATA_FILTERED');
    });

    it('processes mixed evidence sets preserving unprotected items and redacting protected items', () => {
      const mixed = [publicEvidence, protectedEvidence];
      const result = checkProtectedKnowledge({
        evidence: mixed,
        audience: 'PUBLIC'
      });

      assert.equal(result.evidence.length, 2);
      assert.equal(result.evidence[0].item_id, 'faq_hours');
      assert.equal(result.evidence[0].quote, publicEvidence.quote);
      assert.equal(result.evidence[0].is_redacted, undefined);

      assert.equal(result.evidence[1].item_id, 'claim_123');
      assert.equal(result.evidence[1].is_redacted, true);
      assert.ok(result.evidence[1].quote.includes('[EMAIL:***]'));
    });

    it('supports custom injected redactFn', () => {
      const customRedact = (text) => text.replace(/claimant/gi, '[PERSON]');
      const item = {
        contains_protected_data: true,
        quote: 'Claimant was contacted.'
      };

      const result = checkProtectedKnowledge({
        evidence: [item],
        audience: 'PUBLIC',
        redactFn: customRedact
      });

      assert.equal(result.evidence[0].quote, '[PERSON] was contacted.');
    });

    it('handles empty evidence input cleanly', () => {
      const result = checkProtectedKnowledge({ evidence: [] });
      assert.deepEqual(result, {
        allowed: true,
        evidence: [],
        filtered: [],
        findings: [],
        hasRedactions: false,
        hasFilteredItems: false
      });
    });
  });
});
