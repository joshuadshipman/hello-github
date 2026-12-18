#!/usr/bin/env node
'use strict';

/**
 * Verification Script for Omnichannel Semantic Cache Admission Trust Boundary
 * SYS-CACHE-ADMISSION-BOUNDARY-01
 *
 * Audited under COS-FILE-AUDIT-SERIES-C-VERIFY-CACHE-TRUST-BOUNDARY-01:
 * each gate now runs in isolation (one gate's assertion failure does not abort
 * the remaining gates), so a single regression is reported alongside every
 * other gate's pass/fail status instead of masking the rest of the run.
 */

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
} = require('../src/cache/trust_boundary');

const GATES = [
  {
    name: 'Gate 1: Missing Tenant Admission Blocked',
    run() {
      const res = admitToCache({
        query: 'What are office hours?',
        response: '8am - 5pm',
        tenantId: ''
      });
      assert.equal(res.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(res.violation, VIOLATIONS.MISSING_TENANT);
    }
  },
  {
    name: 'Gate 2: Raw PII Cache Admission Blocked',
    run() {
      const res = admitToCache({
        query: 'Card payment',
        response: 'Charged card 4111 1111 1111 1111 for $200',
        tenantId: 'ten_claims_01'
      });
      assert.equal(res.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(res.violation, VIOLATIONS.PII_LEAKAGE);
    }
  },
  {
    name: 'Gate 3: Caller Detail Cache Admission Blocked',
    run() {
      const res = admitToCache({
        query: 'Check claim CLM-99201 status',
        response: 'Claim CLM-99201 is assigned to adjuster Bob.',
        tenantId: 'ten_claims_01'
      });
      assert.equal(res.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(res.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
    }
  },
  {
    name: 'Gate 4: Ungrounded Material Claims Cache Admission Blocked',
    run() {
      const res = admitToCache({
        query: 'What is my deductible?',
        response: 'Your deductible is $100 flat fee guaranteed.',
        tenantId: 'ten_auto_01',
        evidence: []
      });
      assert.equal(res.decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(res.violation, VIOLATIONS.UNGROUNDED_MATERIAL_CLAIM);
    }
  },
  {
    name: 'Gate 5: Cross-Tenant Retrieval Blocked',
    run() {
      const cached = {
        query: 'How to file FNOL?',
        response: 'Call Tenant A dispatch desk.',
        tenantId: 'ten_A'
      };
      const res = verifyCacheRetrieval(cached, {
        query: 'How to file FNOL?',
        tenantId: 'ten_B'
      });
      assert.equal(res.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(res.violation, VIOLATIONS.TENANT_MISMATCH);
    }
  },
  {
    name: 'Gate 6: Zero Hallucinated/Foreign Caller Detail Leakage Enforced',
    run() {
      const cached = {
        query: 'What is the vehicle status?',
        response: 'Vehicle 2019 Honda Civic with VIN 1HGCR2F83HA000000 has arrived for claim CLM-88123.',
        tenantId: 'ten_claims_01'
      };
      // Caller is John Smith with vehicle Ford F-150 and claim CLM-11223
      const res = verifyCacheRetrieval(cached, {
        query: 'What is the vehicle status?',
        tenantId: 'ten_claims_01',
        callerContext: {
          callerName: 'John Smith',
          claimId: 'CLM-11223',
          vin: '1FTFW1ED4MF000000'
        }
      });
      assert.equal(res.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(res.violation, VIOLATIONS.CALLER_DETAIL_LEAKAGE);
      assert.ok(res.leakedDetails.length >= 2);
    }
  },
  {
    name: 'Gate 7: Caller Input Contradiction Blocked',
    run() {
      const cached = {
        query: 'Plumbing repair rates',
        response: 'Residential only plumbing service is $95/hr.',
        tenantId: 'ten_plumbing_01'
      };
      const res = verifyCacheRetrieval(cached, {
        query: 'Need commercial plumbing repair rates',
        tenantId: 'ten_plumbing_01'
      });
      assert.equal(res.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(res.violation, VIOLATIONS.FACT_CONTRADICTION);
    }
  },
  {
    name: 'Gate 8: Verified Ground Truth Contradiction Blocked',
    run() {
      const cached = {
        query: 'What is the service call fee?',
        response: 'Service call fee is $79.',
        tenantId: 'ten_hvac_01'
      };
      const res = verifyCacheRetrieval(cached, {
        query: 'What is the service call fee?',
        tenantId: 'ten_hvac_01',
        verifiedFacts: [{ key: 'call fee', value: '$99' }]
      });
      assert.equal(res.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(res.violation, VIOLATIONS.FACT_CONTRADICTION);
    }
  },
  {
    name: 'Gate 9: End-to-End SemanticCache Store Operation Verified',
    run() {
      const cache = new SemanticCache();

      // Store verified general FAQ
      const setRes = cache.set(
        'What should I do if water pipe bursts?',
        'Shut off the main water valve immediately and call an emergency plumber.',
        {
          tenantId: 'ten_plumbing_01',
          evidence: [
            {
              quote: 'Shut off the main water valve immediately and call an emergency plumber.',
              value: 'Shut off main water valve'
            }
          ]
        }
      );
      assert.equal(setRes.stored, true);

      // Retrieve by valid caller
      const getRes = cache.get('What should I do if water pipe bursts?', {
        tenantId: 'ten_plumbing_01',
        callerContext: { callerName: 'Alice' }
      });
      assert.equal(getRes.hit, true);
      assert.ok(getRes.response.includes('Shut off the main water valve'));

      // Block cross-tenant access
      const crossTenantGet = cache.get('What should I do if water pipe bursts?', {
        tenantId: 'ten_different_tenant'
      });
      assert.equal(crossTenantGet.hit, false);
    }
  },
  {
    name: 'Gate 10: Malformed/Null Inputs Rejected Without Crashing',
    run() {
      // admitToCache must never throw on malformed candidates; it must
      // degrade to a safe REJECTED decision instead.
      assert.doesNotThrow(() => admitToCache(null));
      assert.doesNotThrow(() => admitToCache(undefined));
      assert.equal(admitToCache(null).decision, ADMISSION_DECISIONS.REJECTED);
      assert.equal(admitToCache({ tenantId: 123, query: 'q', response: 'r' }).decision, ADMISSION_DECISIONS.REJECTED);

      // verifyCacheRetrieval must never throw on malformed cachedEntry/request.
      assert.doesNotThrow(() => verifyCacheRetrieval(null, {}));
      assert.equal(verifyCacheRetrieval(null, {}).decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(verifyCacheRetrieval({ tenantId: 'ten_a', response: '' }, { tenantId: 'ten_a' }).decision, RETRIEVAL_DECISIONS.BLOCK);
    }
  },
  {
    name: 'Gate 11: Expired Cache Entry Blocked (Stale Entry Guard)',
    run() {
      const cached = {
        query: 'What is the service call fee?',
        response: 'Service call fee is $79.',
        tenantId: 'ten_hvac_01',
        expiresAt: new Date(Date.now() - 1000).toISOString()
      };
      const res = verifyCacheRetrieval(cached, {
        query: 'What is the service call fee?',
        tenantId: 'ten_hvac_01'
      });
      assert.equal(res.decision, RETRIEVAL_DECISIONS.BLOCK);
      assert.equal(res.violation, VIOLATIONS.STALE_ENTRY);
    }
  }
];

function runVerification() {
  console.log('=== [SYS-CACHE-ADMISSION-BOUNDARY-01] Verification Starting ===');

  let checksPassed = 0;
  const failures = [];

  for (const gate of GATES) {
    try {
      gate.run();
      checksPassed++;
      console.log(`  [PASS] ${gate.name}`);
    } catch (err) {
      failures.push({ gate: gate.name, message: err.message });
      console.error(`  [FAIL] ${gate.name}: ${err.message}`);
    }
  }

  console.log(`\n=== Verification Complete: ${checksPassed}/${GATES.length} Gates Verified PASS ===`);
  return { ok: failures.length === 0, checksPassed, totalGates: GATES.length, failures };
}

if (require.main === module) {
  try {
    const result = runVerification();
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    console.error(`[VERIFICATION FAILED]: ${err.message}`);
    process.exit(1);
  }
}

module.exports = { runVerification, GATES };
