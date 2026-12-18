'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  ADMISSION_DECISIONS,
  RETRIEVAL_DECISIONS,
  VIOLATIONS,
  extractEntities,
  detectPii,
  detectCallerDetailLeakage,
  compareFacts,
  admitToCache,
  verifyCacheRetrieval,
  SemanticCacheTrustBoundary,
  SemanticCache
} = require('../../src/cache/trust_boundary');

describe('Omnichannel Semantic Cache Admission Trust Boundary (SYS-CACHE-ADMISSION-BOUNDARY-01)', () => {
  describe('Module Exports and Constants', () => {
    it('exports all expected admission and retrieval decision constants', () => {
      assert.equal(ADMISSION_DECISIONS.ADMITTED, 'ADMITTED');
      assert.equal(ADMISSION_DECISIONS.REJECTED, 'REJECTED');
      assert.equal(RETRIEVAL_DECISIONS.ALLOW, 'ALLOW');
      assert.equal(RETRIEVAL_DECISIONS.BLOCK, 'BLOCK');
      assert.equal(RETRIEVAL_DECISIONS.FILTERED, 'FILTERED');
    });

    it('exports complete violation enumeration', () => {
      assert.equal(VIOLATIONS.TENANT_MISMATCH, 'TENANT_MISMATCH');
      assert.equal(VIOLATIONS.MISSING_TENANT, 'MISSING_TENANT');
      assert.equal(VIOLATIONS.PII_LEAKAGE, 'PII_LEAKAGE');
      assert.equal(VIOLATIONS.CALLER_DETAIL_LEAKAGE, 'CALLER_DETAIL_LEAKAGE');
      assert.equal(VIOLATIONS.UNGROUNDED_MATERIAL_CLAIM, 'UNGROUNDED_MATERIAL_CLAIM');
      assert.equal(VIOLATIONS.CALLER_ASSERTION_UNVERIFIED, 'CALLER_ASSERTION_UNVERIFIED');
      assert.equal(VIOLATIONS.FACT_CONTRADICTION, 'FACT_CONTRADICTION');
      assert.equal(VIOLATIONS.HALLUCINATED_ENTITY, 'HALLUCINATED_ENTITY');
      assert.equal(VIOLATIONS.STALE_ENTRY, 'STALE_ENTRY');
      assert.equal(VIOLATIONS.INVALID_ARGUMENTS, 'INVALID_ARGUMENTS');
    });
  });

  describe('Entity Extraction & PII Detection', () => {
    it('extracts policy IDs, claim IDs, phones, emails, and names accurately', () => {
      const text = 'Caller John Doe with policy POL-99201 reported claim CLM-88219. Contact at john@example.com or 555-234-5678.';
      const entities = extractEntities(text);

      assert.ok(entities.claimIds.includes('CLM-88219'));
      assert.ok(entities.policyIds.includes('POL-99201'));
      assert.ok(entities.emails.includes('john@example.com'));
      assert.ok(entities.names.includes('John Doe'));
      assert.ok(entities.phones.length > 0);
    });

    it('detects PII and flags credit cards, SSNs, phones, and emails', () => {
      const sampleWithSSN = 'Customer SSN is 123-45-6789.';
      const res = detectPii(sampleWithSSN);
      assert.equal(res.hasPii, true);
      assert.ok(res.piiTypes.includes('SSN'));
    });

    it('returns hasPii: false for general FAQ knowledge without personal data', () => {
      const generalFaq = 'Standard office hours are Monday through Friday, 8am to 5pm Central.';
      const res = detectPii(generalFaq);
      assert.equal(res.hasPii, false);
      assert.equal(res.piiTypes.length, 0);
    });
  });

  describe('Cache Admission Trust Boundary (Write Path)', () => {
    it('rejects candidate missing tenantId', () => {
      const candidate = {
        query: 'What are your hours?',
        response: 'We are open 9am to 5pm.',
        tenantId: ''
      };
      const result = admitToCache(candidate);
      assert.equal(result.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(result.admitted, false);
      assert.equal(result.violation, VIOLATIONS.MISSING_TENANT);
    });

    it('rejects candidate containing raw caller PII (SSN, credit card, phone)', () => {
      const candidate = {
        query: 'My card is 4111 1111 1111 1111',
        response: 'Payment received for card 4111 1111 1111 1111',
        tenantId: 'ten_auto_001'
      };
      const result = admitToCache(candidate);
      assert.equal(result.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(result.violation, VIOLATIONS.PII_LEAKAGE);
      assert.ok(result.reason.includes('raw PII detected'));
    });

    it('rejects candidate containing caller-specific claim number or policy ID into shared cache', () => {
      const candidate = {
        query: 'What is status of claim CLM-77192?',
        response: 'Claim CLM-77192 is currently in review by your adjuster.',
        tenantId: 'ten_claims_001'
      };
      const result = admitToCache(candidate);
      assert.equal(result.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(result.admitted, false);
      assert.equal(result.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
      assert.ok(result.reason.includes('caller-identifying details'));
    });

    it('rejects material claims without grounding evidence (e.g. unverified deductible amount)', () => {
      const candidate = {
        query: 'What is my comprehensive deductible?',
        response: 'Your comprehensive deductible is $250 flat fee with guaranteed waiver.',
        tenantId: 'ten_carrier_001',
        evidence: [] // No evidence cited!
      };
      const result = admitToCache(candidate);
      assert.equal(result.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(result.violation, VIOLATIONS.UNGROUNDED_MATERIAL_CLAIM);
      assert.ok(result.reason.includes('lacks grounding evidence'));
    });

    it('rejects material claims when cited evidence does not back the asserted amount', () => {
      const candidate = {
        query: 'What is my deductible?',
        response: 'Your deductible is $250.',
        tenantId: 'ten_carrier_001',
        evidence: [
          { quote: 'Standard glass repair deductible is $500.', value: '$500' }
        ]
      };
      const result = admitToCache(candidate);
      assert.equal(result.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(result.violation, VIOLATIONS.UNGROUNDED_MATERIAL_CLAIM);
    });

    it('rejects candidate when caller context indicates unverified caller assertions', () => {
      const candidate = {
        query: 'I was promised free towing forever.',
        response: 'Towing is free of charge.',
        tenantId: 'ten_roadside_001',
        callerContext: { unverifiedAssertion: true }
      };
      const result = admitToCache(candidate);
      assert.equal(result.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(result.violation, VIOLATIONS.CALLER_ASSERTION_UNVERIFIED);
    });

    it('admits verified, grounded, general knowledge entry', () => {
      const candidate = {
        query: 'What is standard towing service coverage limit?',
        response: 'Standard roadside policy covers up to 15 miles of towing per incident.',
        tenantId: 'ten_roadside_001',
        evidence: [
          {
            quote: 'Standard roadside policy covers up to 15 miles of towing per incident.',
            value: '15 miles'
          }
        ]
      };
      const result = admitToCache(candidate);
      assert.equal(result.decision, ADMISSION_DECISIONS.ADMITTED);
      assert.equal(result.admitted, true);
      assert.ok(result.sanitizedEntry);
      assert.equal(result.sanitizedEntry.tenantId, 'ten_roadside_001');
    });
  });

  describe('Cache Retrieval & Zero Hallucinated Caller Detail Leakage (Core DoD)', () => {
    it('blocks retrieval across tenant boundaries (tenant isolation)', () => {
      const cachedEntry = {
        query: 'What are normal business hours?',
        response: 'Business hours are 8am to 6pm.',
        tenantId: 'ten_carrier_A'
      };
      const callerRequest = {
        query: 'What are normal business hours?',
        tenantId: 'ten_carrier_B' // Different tenant!
      };
      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(result.allowed, false);
      assert.equal(result.violation, VIOLATIONS.TENANT_MISMATCH);
    });

    it('BLOCKS retrieval if cached response contains a prior caller claim ID not matching current caller', () => {
      // Prior caller's cached response leaked claim CLM-99102
      const cachedEntry = {
        query: 'What is my claim status?',
        response: 'Your claim CLM-99102 has been received and assigned to adjuster Michael.',
        tenantId: 'ten_carrier_A'
      };

      // New caller Jane Smith asking the same question, with a different claim or no claim
      const callerRequest = {
        query: 'What is my claim status?',
        tenantId: 'ten_carrier_A',
        callerContext: {
          callerName: 'Jane Smith',
          claimId: 'CLM-55443'
        }
      };

      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(result.allowed, false);
      assert.equal(result.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
      assert.ok(result.leakedDetails.some((d) => d.type === 'CLAIM_ID' && d.value === 'CLM-99102'));
    });

    it('BLOCKS retrieval if cached response contains a prior caller policy ID not matching current caller', () => {
      const cachedEntry = {
        query: 'Check my policy deductible',
        response: 'Under policy POL-33881 your collision deductible is $500.',
        tenantId: 'ten_carrier_A'
      };

      const callerRequest = {
        query: 'Check my policy deductible',
        tenantId: 'ten_carrier_A',
        callerContext: {
          policyNumber: 'POL-77200'
        }
      };

      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(result.allowed, false);
      assert.equal(result.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
      assert.ok(result.leakedDetails.some((d) => d.type === 'POLICY_ID' && d.value === 'POL-33881'));
    });

    it('BLOCKS retrieval if cached response contains another caller personal name (Mr. Robert Smith)', () => {
      const cachedEntry = {
        query: 'Appointment confirmation',
        response: 'Your appointment is confirmed for Mr. Robert Smith on Thursday at 2pm.',
        tenantId: 'ten_trades_001'
      };

      const callerRequest = {
        query: 'Appointment confirmation',
        tenantId: 'ten_trades_001',
        callerContext: {
          name: 'Sarah Connor'
        }
      };

      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(result.allowed, false);
      assert.equal(result.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
      assert.ok(result.leakedDetails.some((d) => d.type === 'CALLER_NAME' && d.value.includes('Robert Smith')));
    });

    it('BLOCKS retrieval if cached response contains a vehicle VIN belonging to another caller', () => {
      const cachedEntry = {
        query: 'Where is my vehicle being towed?',
        response: 'Vehicle with VIN 1HGCR2F83HA000000 is routed to Northside Collision.',
        tenantId: 'ten_auto_001'
      };

      const callerRequest = {
        query: 'Where is my vehicle being towed?',
        tenantId: 'ten_auto_001',
        callerContext: {
          vin: '2T1BR32E74C000000'
        }
      };

      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(result.allowed, false);
      assert.equal(result.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
      assert.ok(result.leakedDetails.some((d) => d.type === 'VIN'));
    });

    it('ALLOWS retrieval when cached response contains zero caller-identifying details and provides neutral factual guidance', () => {
      const cachedEntry = {
        query: 'What documents are needed to file an auto claim?',
        response: 'To file an auto claim, please have the date and location of the incident, photos of the damage, and the other party contact details ready.',
        tenantId: 'ten_claims_001'
      };

      const callerRequest = {
        query: 'What documents are needed to file an auto claim?',
        tenantId: 'ten_claims_001',
        callerContext: {
          name: 'David Johnson'
        }
      };

      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.ALLOW);
      assert.equal(result.allowed, true);
      assert.equal(result.verifiedResponse, cachedEntry.response);
    });

    it('BLOCKS retrieval if caller input contradicts cached facts (e.g. Commercial vs Residential)', () => {
      const cachedEntry = {
        query: 'Roof inspection fee',
        response: 'Residential only roof inspection is $150.',
        tenantId: 'ten_roof_001'
      };

      const callerRequest = {
        query: 'What is the commercial roof inspection fee?',
        tenantId: 'ten_roof_001'
      };

      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(result.allowed, false);
      assert.equal(result.violation, VIOLATIONS.FACT_CONTRADICTION);
      assert.ok(result.reason.includes('Scope conflict'));
    });

    it('BLOCKS retrieval if cached response contradicts verified ground truth facts', () => {
      const cachedEntry = {
        query: 'What is the emergency service call-out fee?',
        response: 'Emergency service call-out fee is $99 flat.',
        tenantId: 'ten_hvac_001'
      };

      // Verified current ground truth facts specify $149
      const callerRequest = {
        query: 'What is the emergency service call-out fee?',
        tenantId: 'ten_hvac_001',
        verifiedFacts: [
          { key: 'call-out fee', value: '$149' }
        ]
      };

      const result = verifyCacheRetrieval(cachedEntry, callerRequest);
      assert.equal(result.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(result.allowed, false);
      assert.equal(result.violation, VIOLATIONS.FACT_CONTRADICTION);
    });
  });

  describe('SemanticCache Integrated Cache Class', () => {
    it('enforces admission boundary on .set() and blocks storage of ungrounded or leaky entries', () => {
      const cache = new SemanticCache();

      // Attempt to store entry with credit card
      const resPii = cache.set('my payment info', 'Card is 4111 1111 1111 1111', {
        tenantId: 'ten_001'
      });
      assert.equal(resPii.stored, false);
      assert.equal(resPii.violation, VIOLATIONS.PII_LEAKAGE);

      // Attempt to store entry with ungrounded material claim
      const resUngrounded = cache.set('what is my rate?', 'Your rate is $10 per month forever guaranteed', {
        tenantId: 'ten_001',
        evidence: []
      });
      assert.equal(resUngrounded.stored, false);
      assert.equal(resUngrounded.violation, VIOLATIONS.UNGROUNDED_MATERIAL_CLAIM);

      // Attempt to store entry with caller claim ID
      const resClaim = cache.set('claim update', 'Claim CLM-99441 has been resolved', {
        tenantId: 'ten_001'
      });
      assert.equal(resClaim.stored, false);
      assert.equal(resClaim.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);

      // Total items in cache remains 0
      assert.equal(cache.size('ten_001'), 0);
    });

    it('stores safe general knowledge entries and serves them cleanly', () => {
      const cache = new SemanticCache();

      const putRes = cache.set(
        'What should I do immediately after a water leak?',
        'Shut off the main water valve immediately and disconnect nearby electrical appliances.',
        {
          tenantId: 'ten_plumbing_001'
        }
      );

      assert.equal(putRes.stored, true);
      assert.equal(cache.size('ten_plumbing_001'), 1);

      const getRes = cache.get('What should I do immediately after a water leak?', {
        tenantId: 'ten_plumbing_001',
        callerContext: { callerName: 'Emily Clark' }
      });

      assert.equal(getRes.hit, true);
      assert.ok(getRes.response.includes('Shut off the main water valve'));
    });

    it('prevents cross-tenant retrieval on .get()', () => {
      const cache = new SemanticCache();

      cache.set('FAQ topic', 'Tenant A proprietary response', {
        tenantId: 'ten_alpha'
      });

      // Tenant Beta attempts to get Tenant Alpha entry
      const betaGet = cache.get('FAQ topic', {
        tenantId: 'ten_beta'
      });

      assert.equal(betaGet.hit, false);
      assert.ok(betaGet.reason.includes('Cache miss'));
    });

    it('supports delete, clear, and size per tenant', () => {
      const cache = new SemanticCache();

      cache.set('query 1', 'Answer 1', { tenantId: 'ten_1' });
      cache.set('query 2', 'Answer 2', { tenantId: 'ten_1' });
      cache.set('query 3', 'Answer 3', { tenantId: 'ten_2' });

      assert.equal(cache.size('ten_1'), 2);
      assert.equal(cache.size('ten_2'), 1);
      assert.equal(cache.size(), 3);

      cache.delete('query 1', 'ten_1');
      assert.equal(cache.size('ten_1'), 1);

      cache.clear('ten_1');
      assert.equal(cache.size('ten_1'), 0);
      assert.equal(cache.size('ten_2'), 1);
    });
  });

  describe('Trust Boundary Invariants and Telemetry Callback', () => {
    it('invokes onViolation callback when an admission violation occurs', () => {
      let violationReport = null;
      const boundary = new SemanticCacheTrustBoundary({
        onViolation: (report) => {
          violationReport = report;
        }
      });

      const badEntry = {
        query: 'My SSN is 000-11-2222',
        response: 'Recorded 000-11-2222',
        tenantId: 'ten_test'
      };

      const result = boundary.admit(badEntry);
      assert.equal(result.admitted, false);
      assert.ok(violationReport !== null);
      assert.equal(violationReport.stage, 'ADMISSION');
      assert.equal(violationReport.result.violation, VIOLATIONS.PII_LEAKAGE);
    });

    it('invokes onViolation callback when a retrieval violation occurs', () => {
      let violationReport = null;
      const boundary = new SemanticCacheTrustBoundary({
        onViolation: (report) => {
          violationReport = report;
        }
      });

      const cachedEntry = {
        query: 'My claim status',
        response: 'Claim CLM-11223 is pending adjuster review.',
        tenantId: 'ten_test'
      };

      const result = boundary.verify(cachedEntry, {
        query: 'My claim status',
        tenantId: 'ten_test',
        callerContext: { claimId: 'CLM-99999' }
      });

      assert.equal(result.allowed, false);
      assert.ok(violationReport !== null);
      assert.equal(violationReport.stage, 'RETRIEVAL');
      assert.equal(violationReport.result.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
    });
  });
});
