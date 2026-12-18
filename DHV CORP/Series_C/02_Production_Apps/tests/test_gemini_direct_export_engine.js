'use strict';

/**
 * TEST SUITE: GEMINI DIRECT EXPORT ENGINE (SERIES C / DFEPS-01)
 * ----------------------------------------------------------------------------
 * End-to-end verification of multi-format document synthesis operationalizing
 * Google Gemini direct file export insights (YouTube ID: kMKXd7iWHyM).
 *
 * $0 compute. Pure local Node.js.
 */

const assert = require('assert');
const path = require('path');
const engine = require('../02_Production_Apps/Marketing_Agents/lib/gemini_direct_export_engine.js');

function runTests() {
  console.log('===============================================================');
  console.log('GEMINI DIRECT EXPORT ENGINE — TEST HARNESS (DFEPS-01)');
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
        console.error(err.stack);
      }
      process.exit(1);
    }
  }

  // -------------------------------------------------------------------------
  // Test 1: North American VIN MOD-11 Checksum Validation
  // -------------------------------------------------------------------------
  test('North American VIN MOD-11 Checksum Validation', () => {
    // Known valid North American VIN (2018 Honda Accord: check digit '0' at pos 9)
    // 1 H G C V 1 F 1 0 J A 1 2 3 4 5 6
    const validVin1 = '1HGCR2F85HA000000'; // Position 9 is 5
    const check1 = engine.validateVin(validVin1);
    assert.strictEqual(check1.valid, true, `Expected valid VIN, got: ${check1.reason}`);

    // Invalid length VIN
    const checkShort = engine.validateVin('1HGCR2F83HA00');
    assert.strictEqual(checkShort.valid, false);
    assert.ok(checkShort.reason.includes('length'));

    // Illegal characters (I, O, Q)
    const checkIllegalChar = engine.validateVin('1HGCR2F83IA000000');
    assert.strictEqual(checkIllegalChar.valid, false);
    assert.ok(checkIllegalChar.reason.includes('illegal characters'));

    // Tampered check digit
    const checkTampered = engine.validateVin('1HGCR2F89HA000000'); // Check digit altered to 9
    assert.strictEqual(checkTampered.valid, false);
    assert.ok(checkTampered.reason.includes('MOD-11 check digit failure'));
  });

  // -------------------------------------------------------------------------
  // Test 2: Brand Phone Routing & Synthetic 555 Number Rejection
  // -------------------------------------------------------------------------
  test('Brand Phone Routing & Anti-Synthetic Number Enforcement', () => {
    // Strict rejection of synthetic 555 dummy numbers
    const checkSynthetic1 = engine.validatePhone('555-0199');
    assert.strictEqual(checkSynthetic1.valid, false);
    assert.ok(checkSynthetic1.reason.includes('Synthetic 555'));

    const checkSynthetic2 = engine.validatePhone('+1 (555) 234-5678');
    assert.strictEqual(checkSynthetic2.valid, false);

    // Context-sensitive routing to verified estate lines
    const claimsCheck = engine.validatePhone('any-caller', 'claims');
    assert.strictEqual(claimsCheck.valid, true);
    assert.strictEqual(claimsCheck.formatted, '(469) 916-6767');

    const tradesCheck = engine.validatePhone('any-caller', 'trades');
    assert.strictEqual(tradesCheck.valid, true);
    assert.strictEqual(tradesCheck.formatted, '(754) 334-2877');

    // Standard valid customer number format
    const customerCheck = engine.validatePhone('2147719823');
    assert.strictEqual(customerCheck.valid, true);
    assert.strictEqual(customerCheck.formatted, '(214) 771-9823');
  });

  // -------------------------------------------------------------------------
  // Test 3: Deterministic Estimate Totals & Arithmetic Precision
  // -------------------------------------------------------------------------
  test('Deterministic Estimate Arithmetic & Subtotal Balancing', () => {
    const items = [
      { code: 'MAT-01', description: '2-inch Copper Coupling', category: 'materials', qty: 4, unitPrice: 12.50 }, // 50.00
      { code: 'LAB-01', description: 'Certified Plumber Labor', category: 'labor', qty: 3, unitPrice: 150.00 },     // 450.00
      { code: 'EQP-01', description: 'High-Pressure Hydrojetter Rental', category: 'equipment', qty: 1, unitPrice: 200.00 }, // 200.00
      { code: 'PER-01', description: 'Municipal Plumbing Permit', category: 'permit', qty: 1, unitPrice: 75.00 }   // 75.00
    ];

    const totals = engine.calculateEstimateTotals(items, 0.08, 0.20); // 8% tax, 20% margin
    assert.strictEqual(totals.materialsSubtotal, 50.00);
    assert.strictEqual(totals.laborSubtotal, 450.00);
    assert.strictEqual(totals.equipmentSubtotal, 200.00);
    assert.strictEqual(totals.permitsSubtotal, 75.00);
    assert.strictEqual(totals.directSubtotal, 775.00);

    // 20% margin on 775 = 155.00
    assert.strictEqual(totals.overheadMarginAmount, 155.00);
    assert.strictEqual(totals.subtotalWithMargin, 930.00);

    // Taxable items: materials (50) + equipment (200) = 250 basis * 0.08 = 20.00
    assert.strictEqual(totals.salesTax, 20.00);

    // Grand total: 930 + 20 = 950.00
    assert.strictEqual(totals.grandTotal, 950.00);
  });

  // -------------------------------------------------------------------------
  // Test 4: ACORD 101/104 Loss Report Multi-Format Export
  // -------------------------------------------------------------------------
  test('ACORD 101/104 Loss Report Multi-Format Synthesis', () => {
    const sampleIntake = {
      carrierName: 'State Farm Mutual Automobile Insurance',
      policyNumber: 'TX-9842104-B',
      insuredName: 'Michael Sterling',
      insuredPhone: '2147719823',
      incidentDate: '2026-09-18',
      incidentTime: '16:45 CST',
      incidentLocation: 'I-35E & Loop 12, Dallas, TX',
      incidentDescription: 'Rear-ended while stopped at traffic queue. Heavy rear bumper deformation.',
      vehicleYear: '2022',
      vehicleMake: 'Honda',
      vehicleModel: 'Accord',
      vin: '1HGCR2F85HA000000',
      pointOfImpact: 'Rear Bumper / Trunk Lid',
      isDrivable: false,
      airbagDeployed: false,
      injuriesReported: false
    };

    // Format 1: Markdown
    const docMd = engine.exportAcordLossReport(sampleIntake, { format: 'markdown' });
    assert.ok(docMd.documentId.startsWith('DOC-ACORD-'));
    assert.strictEqual(docMd.format, 'markdown');
    assert.strictEqual(docMd.metadata.mimeType, 'text/markdown');
    assert.ok(docMd.metadata.byteSize > 500);
    assert.strictEqual(docMd.checksum_sha256.length, 64);
    assert.ok(docMd.content_payload.includes('TX-9842104-B'));
    assert.ok(docMd.content_payload.includes('1HGCR2F85HA000000'));
    assert.ok(docMd.content_payload.includes('(469) 916-6767'));
    assert.strictEqual(docMd.compliance_audit.t1_29_persuasion_boundary_passed, true);

    // Format 2: JSON
    const docJson = engine.exportAcordLossReport(sampleIntake, { format: 'json' });
    assert.strictEqual(docJson.format, 'json');
    assert.strictEqual(docJson.metadata.mimeType, 'application/json');
    const parsed = JSON.parse(docJson.content_payload);
    assert.strictEqual(parsed.carrier.policyNumber, 'TX-9842104-B');
    assert.strictEqual(parsed.vehicle.vinValid, true);

    // Format 3: PDF-ready HTML
    const docHtml = engine.exportAcordLossReport(sampleIntake, { format: 'pdf_ready_html' });
    assert.strictEqual(docHtml.format, 'pdf_ready_html');
    assert.strictEqual(docHtml.metadata.mimeType, 'text/html');
    assert.ok(docHtml.content_payload.includes('<!DOCTYPE html>'));
    assert.ok(docHtml.content_payload.includes('TX-9842104-B'));
  });

  // -------------------------------------------------------------------------
  // Test 5: Contractor Scope of Work & Estimate Sheet Export (CSV / Markdown)
  // -------------------------------------------------------------------------
  test('Contractor Estimate Sheet CSV & Markdown Export', () => {
    const jobData = {
      customerName: 'Margaret Reynolds',
      jobAddress: '4512 Oak Lawn Ave, Dallas, TX 75219',
      vertical: 'Emergency Commercial Plumbing',
      taxRate: 0.0825,
      overheadMargin: 0.15,
      items: [
        { code: 'PLM-EMERG-01', description: '24/7 Emergency Dispatch Surcharge', category: 'labor', qty: 1, unit: 'EA', unitPrice: 195.00 },
        { code: 'PLM-LINE-CAM', description: 'High-Definition Sewer Camera Diagnostic', category: 'labor', qty: 1, unit: 'EA', unitPrice: 275.00 },
        { code: 'PLM-PIPE-CI', description: '4-Inch Cast Iron Replacement Hub', category: 'materials', qty: 2, unit: 'EA', unitPrice: 85.00 }
      ]
    };

    // CSV format
    const docCsv = engine.exportContractorEstimateSheet(jobData, { format: 'csv' });
    assert.strictEqual(docCsv.format, 'csv');
    assert.strictEqual(docCsv.metadata.mimeType, 'text/csv');
    assert.ok(docCsv.content_payload.includes('DOCUMENT_ID,DOC-EST-'));
    assert.ok(docCsv.content_payload.includes('PLM-EMERG-01'));
    assert.ok(docCsv.content_payload.includes('(754) 334-2877'));
    assert.strictEqual(docCsv.totals.directSubtotal, 640.00); // 195 + 275 + 170
    assert.strictEqual(docCsv.totals.overheadMarginAmount, 96.00); // 640 * 0.15
    assert.strictEqual(docCsv.totals.salesTax, 14.03); // 170 * 0.0825 = 14.025 -> 14.03
    assert.strictEqual(docCsv.totals.grandTotal, 750.03);

    // Markdown format
    const docMd = engine.exportContractorEstimateSheet(jobData, { format: 'markdown' });
    assert.strictEqual(docMd.format, 'markdown');
    assert.ok(docMd.content_payload.includes('| `PLM-EMERG-01` |'));
    assert.ok(docMd.content_payload.includes('$750.03'));
  });

  // -------------------------------------------------------------------------
  // Test 6: Customer Emergency Mitigation Summary Advisory
  // -------------------------------------------------------------------------
  test('Customer Emergency Mitigation Advisory Export', () => {
    const mitigationData = {
      vertical: 'Plumbing',
      incidentType: 'Burst Supply Line / Main Leak',
      arrivalEta: '25-35 minutes',
      trackingNumber: 'TRK-PLM-7701'
    };

    const doc = engine.exportCustomerMitigationSummary(mitigationData, { format: 'markdown' });
    assert.ok(doc.documentId.startsWith('DOC-MITIG-'));
    assert.ok(doc.content_payload.includes('TRK-PLM-7701'));
    assert.ok(doc.content_payload.includes('shut off the main water isolation valve'));
    assert.ok(doc.content_payload.includes('(754) 334-2877'));
    assert.strictEqual(doc.compliance_audit.t1_29_persuasion_boundary_passed, true);

    const docText = engine.exportCustomerMitigationSummary(mitigationData, { format: 'plain_text' });
    assert.strictEqual(docText.format, 'plain_text');
    assert.ok(docText.content_payload.includes('AGENTANGEL.IO EMERGENCY MITIGATION & SAFETY ADVISORY'));
  });

  // -------------------------------------------------------------------------
  // Test 7: CRM Dispatch Bundle Packaging
  // -------------------------------------------------------------------------
  test('CRM Dispatch Bundle Packaging & Payload Integrity', () => {
    const serviceData = {
      vertical: 'Emergency HVAC',
      customerName: 'David Vance',
      customerPhone: '9728831940',
      serviceAddress: '1201 Elm St, Dallas, TX',
      diagnosticNotes: 'Complete compressor lockout on 4-ton rooftop heat pump.',
      priority: 'P1_CRITICAL'
    };

    const bundleDoc = engine.exportCrmDispatchBundle(serviceData, { format: 'json' });
    assert.ok(bundleDoc.documentId.startsWith('DOC-DISPATCH-'));
    assert.strictEqual(bundleDoc.format, 'json');
    const parsed = JSON.parse(bundleDoc.content_payload);
    assert.strictEqual(parsed.dispatchPayload.priority, 'P1_CRITICAL');
    assert.strictEqual(parsed.dispatchPayload.vertical, 'Emergency HVAC');
    assert.strictEqual(parsed.complianceAudit.contact_phone, '(754) 334-2877');
  });

  // -------------------------------------------------------------------------
  // Test 8: Cryptographic SHA-256 Checksum Non-Repudiation
  // -------------------------------------------------------------------------
  test('Cryptographic SHA-256 Checksum Generation', () => {
    const hash = engine.computeSha256('Test String for Integrity Audit');
    assert.strictEqual(hash.length, 64);
    assert.strictEqual(typeof hash, 'string');
    // Ensure deterministic idempotency
    const hash2 = engine.computeSha256('Test String for Integrity Audit');
    assert.strictEqual(hash, hash2);
  });

  console.log('===============================================================');
  console.log(`TEST RESULTS: ${passedTests} OF ${totalTests} TESTS PASSED`);
  console.log('STATUS: ALL CHECKS VERIFIED (0 FAILURES)');
  console.log('===============================================================');
}

runTests();
