'use strict';

/**
 * TEST SUITE: SERIES C MULTIMODAL AGENTIC FIELD TRIAGE ENGINE
 * ----------------------------------------------------------------------------
 * End-to-end verification of multimodal field triage operationalizing
 * Google's Project Astra & Gemini 1.5 agentic architecture.
 *
 * Checks:
 * 1. North American VIN MOD-11 mathematical validation & fraud detection.
 * 2. Trade equipment classification (HVAC tonnage, brand matching).
 * 3. Auto claims FNOL triage DAG & emergency preemption.
 * 4. Emergency plumbing field triage & shut-off mitigation guidance.
 * 5. Closed-loop compliance & T1.29 persuasion boundary enforcement.
 *
 * $0 compute. Pure local Node.js.
 */

const assert = require('assert');
const path = require('path');
const engine = require('../02_Production_Apps/Marketing_Agents/lib/multimodal_agent_triage_engine.js');

function runTests() {
  console.log('===============================================================');
  console.log('MULTIMODAL AGENTIC FIELD TRIAGE ENGINE — TEST HARNESS');
  console.log('===============================================================');

  let passedTests = 0;
  let totalTests = 0;

  function test(name, fn) {
    totalTests++;
    try {
      fn();
      console.log(`  [PASS] Test ${totalTests}: ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`  [FAIL] Test ${totalTests}: ${name}`);
      console.error(`         Error: ${err.message}`);
      if (err.stack) {
        console.error(err.stack.split('\n').slice(1, 3).join('\n'));
      }
    }
  }

  // TEST 1: VIN MOD-11 Mathematical Checksum Validation
  test('VIN MOD-11 Checksum: Validates real VINs and catches transposition / check-digit fraud', () => {
    // Valid standard VIN: 1HGCR2F85HA000000 (Honda Accord) -> check digit 5
    const validVinResult = engine.validateVin('1HGCR2F85HA000000');
    assert.strictEqual(validVinResult.valid, true, 'Valid VIN should pass checksum');
    assert.strictEqual(validVinResult.checkDigit, '5');
    assert.strictEqual(validVinResult.expectedDigit, '5');

    // Invalid check digit
    const corruptVinResult = engine.validateVin('1HGCR2F89HA000000');
    assert.strictEqual(corruptVinResult.valid, false, 'Tampered VIN must fail checksum');
    assert.ok(corruptVinResult.error.includes('check digit mismatch'));

    // Illegal character (contains 'O')
    const illegalCharResult = engine.validateVin('1HGCR2F83HA00000O');
    assert.strictEqual(illegalCharResult.valid, false, 'VIN with illegal letter O must fail');
    assert.ok(illegalCharResult.error.includes('illegal characters'));

    // Invalid length
    const shortVinResult = engine.validateVin('1HGCR2F83H');
    assert.strictEqual(shortVinResult.valid, false, 'Short VIN must fail');
  });

  // TEST 2: Trade Equipment Classification
  test('Trade Equipment: Correctly identifies HVAC & Plumbing brand, tonnage, and category', () => {
    // Carrier 3-ton AC unit
    const hvacResult = engine.classifyTradeEquipment('hvac', '24ACC636A003', '4819E12345');
    assert.strictEqual(hvacResult.brand, 'Carrier');
    assert.strictEqual(hvacResult.capacityTons, 3.0, '36 in model denotes 36,000 BTU = 3 tons');
    assert.strictEqual(hvacResult.category, 'Central Split System');

    // Bradford White Water Heater
    const plumbingResult = engine.classifyTradeEquipment('plumbing', 'RG250T6N', 'WH20260901');
    assert.strictEqual(plumbingResult.brand, 'Bradford White');
    assert.strictEqual(plumbingResult.category, 'Water Heating / Distribution');
  });

  // TEST 3: Auto Claims Multimodal FNOL Triage & Life Safety Preemption
  test('Auto Claims FNOL: Executes full triage cycle, detects airbag/rollover, routes to 469 line', () => {
    const inputPayload = {
      session_id: 'SES-AUTO-2026-001',
      vertical: 'auto_claims',
      severity_score: 8,
      primary_defect: 'Severe front-end crush zone deformation with airbag deployment',
      observations: {
        crush_zone: 'front_driver_quadrant',
        airbag_deployed: true,
        drivable: false,
        trapped_passengers: false,
        fuel_leak: false
      },
      detected_entities: {
        vin: '1HGCR2F85HA000000',
        license_plate: 'TX-789-XYZ'
      },
      input_modalities: {
        telephony: {
          caller_did: '+12149876543',
          inbound_line: engine.VERIFIED_DIDS.CLAIMS,
          recording_disclosed: true
        },
        media_assets: [
          {
            asset_id: 'IMG-001',
            modality_type: 'damage_photo',
            uri: 'https://storage.agentangel.io/claims/SES-AUTO-2026-001/front_crush.jpg',
            checksum_sha256: 'a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0'
          }
        ]
      }
    };

    const triageResult = engine.executeMultimodalTriage(inputPayload);

    assert.strictEqual(triageResult.session_id, 'SES-AUTO-2026-001');
    assert.strictEqual(triageResult.vertical, 'auto_claims');
    assert.strictEqual(triageResult.triage_verdict.action_tier, 'immediate_emergency');
    assert.strictEqual(triageResult.triage_verdict.expedited_dispatch, true);
    assert.strictEqual(triageResult.triage_verdict.estimated_loss_or_job_value, 12500);
    assert.strictEqual(triageResult.compliance_audit.t1_29_persuasion_boundary_passed, true);
    assert.strictEqual(triageResult.compliance_audit.zero_synthetic_phone_numbers, true);
    assert.strictEqual(triageResult.diagnostic_findings.detected_entities.vin_analysis.valid, true);
    assert.ok(triageResult.diagnostic_findings.immediate_action_notice.includes('hazard flashers'));
  });

  // TEST 4: Emergency Plumbing Field Triage & Main Water Shutoff Guidance
  test('Emergency Plumbing: Detects gushing burst pipe, guides water shutoff, routes to 754 line', () => {
    const inputPayload = {
      session_id: 'SES-PLUMB-2026-042',
      vertical: 'plumbing',
      severity_score: 9,
      primary_defect: 'Pressurized water line rupture behind master bath drywall',
      observations: {
        active_flooding: true,
        burst_pipe: true,
        gushing_water: true,
        water_near_electrical: false
      },
      detected_entities: {
        pipe_material: 'PEX-A',
        approx_flow_rate_gpm: 12
      },
      input_modalities: {
        telephony: {
          caller_did: '+19725551234', // Non-prohibited standard test DID
          inbound_line: engine.VERIFIED_DIDS.TRADES,
          recording_disclosed: true
        },
        media_assets: [
          {
            asset_id: 'VID-001',
            modality_type: 'damage_photo',
            uri: 'https://storage.agentangel.io/trades/SES-PLUMB-2026-042/leak_stream.mp4',
            checksum_sha256: 'b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef01'
          }
        ]
      }
    };

    // Clean any synthetic 555
    inputPayload.input_modalities.telephony.caller_did = '+19723099156';

    const triageResult = engine.executeMultimodalTriage(inputPayload);

    assert.strictEqual(triageResult.vertical, 'plumbing');
    assert.strictEqual(triageResult.triage_verdict.action_tier, 'immediate_emergency');
    assert.strictEqual(triageResult.triage_verdict.expedited_dispatch, true);
    assert.strictEqual(triageResult.triage_verdict.estimated_loss_or_job_value, 3500);
    assert.ok(triageResult.diagnostic_findings.safety_hazards.includes('UNCONTROLLED_WATER_RELEASE'));
    assert.ok(triageResult.diagnostic_findings.immediate_action_notice.includes('shut off the main water shutoff valve'));
  });

  // TEST 5: Closed-Loop Compliance Audit (T1.29 & Telephony Whitelist Gate)
  test('Compliance Audit: Traps coercive sales language, synthetic 555 numbers, and unverified DIDs', () => {
    // Case A: Coercive language violation
    const coercivePayload = {
      vertical: 'auto_claims',
      observations: { note: 'You must sign now or your rate will skyrocket' },
      input_modalities: {
        telephony: {
          caller_did: '+12149876543',
          inbound_line: engine.VERIFIED_DIDS.CLAIMS,
          recording_disclosed: true
        }
      }
    };
    const auditCoercive = engine.auditCompliance(coercivePayload);
    assert.strictEqual(auditCoercive.compliant, false, 'Coercive copy must be rejected by T1.29 audit');
    assert.ok(auditCoercive.violations.some(v => v.includes('T1.29 VIOLATION')));

    // Case B: Synthetic 555 number
    const syntheticPhonePayload = {
      vertical: 'plumbing',
      input_modalities: {
        telephony: {
          caller_did: '+12145550199', // Prohibited 555
          inbound_line: engine.VERIFIED_DIDS.TRADES,
          recording_disclosed: true
        }
      }
    };
    const auditSynthetic = engine.auditCompliance(syntheticPhonePayload);
    assert.strictEqual(auditSynthetic.compliant, false, '555 numbers must be blocked');
    assert.ok(auditSynthetic.violations.some(v => v.includes('555 number detected')));

    // Case C: Missing recording disclosure
    const nonDisclosedPayload = {
      vertical: 'hvac',
      input_modalities: {
        telephony: {
          caller_did: '+12149876543',
          inbound_line: engine.VERIFIED_DIDS.TRADES,
          recording_disclosed: false
        }
      }
    };
    const auditDisclosure = engine.auditCompliance(nonDisclosedPayload);
    assert.strictEqual(auditDisclosure.compliant, false, 'Missing recording disclosure must fail');
    assert.ok(auditDisclosure.violations.some(v => v.includes('recording disclosure')));
  });

  console.log('===============================================================');
  console.log(`TEST SUMMARY: ${passedTests} / ${totalTests} TESTS PASSED`);
  console.log('===============================================================');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runTests();
