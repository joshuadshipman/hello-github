/**
 * hierarchical_agent_orchestrator.selftest.js
 * 
 * Comprehensive Self-Test & Benchmark Suite for AgentAngel.io Hierarchical Multi-Agent Orchestrator
 * Backlog Item: YTAPP-260904-57
 */

const assert = require('node:assert');
const {
  ChiefOrchestrator,
  TradeEmergencySpecialist,
  ClaimsIntakeSpecialist,
  LegalPiSpecialist,
  ClinicAppointmentSpecialist
} = require('./hierarchical_agent_orchestrator');

async function runTests() {
  console.log('================================================================');
  console.log('🧪 RUNNING HIERARCHICAL MULTI-AGENT ORCHESTRATOR SELF-TEST');
  console.log('================================================================\n');

  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  [FAIL] ${name}:`, err.message);
      throw err;
    }
  }

  async function asyncTest(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  [FAIL] ${name}:`, err.message);
      throw err;
    }
  }

  const orchestrator = new ChiefOrchestrator();

  // Test 1: Instantiation & Specialist Registration
  test('1. Core Fleet Registration Verification', () => {
    assert.strictEqual(orchestrator.specialists.size, 4, 'Must have 4 registered specialists');
    assert.ok(orchestrator.specialists.has('TRADES'), 'TRADES specialist must exist');
    assert.ok(orchestrator.specialists.has('AUTO_CLAIMS'), 'AUTO_CLAIMS specialist must exist');
    assert.ok(orchestrator.specialists.has('LEGAL_PI'), 'LEGAL_PI specialist must exist');
    assert.ok(orchestrator.specialists.has('CLINIC_DENTAL'), 'CLINIC_DENTAL specialist must exist');
  });

  // Test 2: Trade Emergency Routing & Severity Triage (Nationwide Scope)
  await asyncTest('2. Trade Emergency Intake & P0 Critical Triage', async () => {
    const res = await orchestrator.processInteraction({
      sessionId: 'test-trade-01',
      callerNumber: '+19725550100',
      message: 'My main water pipe burst and the basement is flooding rapidly!',
      metadata: { trade: 'plumbing' }
    });

    assert.strictEqual(res.targetVertical, 'TRADES');
    assert.strictEqual(res.dispatchedSpecialist, 'TradeEmergencySpecialist');
    assert.strictEqual(res.actionPayload.triageLevel, 'P0_CRITICAL');
    assert.strictEqual(res.actionPayload.requiresEmergencyDispatch, true);
    assert.ok(res.actionPayload.immediateAction.includes('Shut off main water'));
    assert.ok(res.customerVoiceResponse.includes('emergency crew'));
    assert.ok(res.smsAction.send, 'SMS photo upload must be requested');
    assert.strictEqual(res.compliance.jurisdiction, 'NATIONWIDE');
  });

  // Test 3: Auto Claims Intake & §4101 Compliance Stamping
  await asyncTest('3. Auto Claims Intake & Tex. Ins. Code §4101 Compliance Gate', async () => {
    const res = await orchestrator.processInteraction({
      sessionId: 'test-claims-01',
      callerNumber: '+14695550199',
      message: 'I was in a car accident on Highway 75 and need to file an insurance claim. Other driver ran a red light.',
      metadata: { incidentDate: '2026-09-22', drivable: false }
    });

    assert.strictEqual(res.targetVertical, 'AUTO_CLAIMS');
    assert.strictEqual(res.dispatchedSpecialist, 'ClaimsIntakeSpecialist');
    assert.ok(res.actionPayload.claimIntakeId.startsWith('FNOL-'));
    assert.strictEqual(res.actionPayload.vehicleDrivable, false);
    
    // Statutory Compliance Verifications (Law T1.29c)
    assert.strictEqual(res.compliance.recordType, 'Preliminary');
    assert.ok(res.compliance.statutoryDisclaimer.includes('Texas Insurance Code §4101'), 'Must carry explicit §4101 disclosure');
    assert.ok(res.compliance.statutoryDisclaimer.includes('Does not constitute insurance coverage determination'));
  });

  // Test 4: Legal PI Intake & Barratry Boundaries (Law T1.25g)
  await asyncTest('4A. Legal PI Valid Texas Intake', async () => {
    const res = await orchestrator.processInteraction({
      sessionId: 'test-legal-tx',
      callerNumber: '+12145550123',
      message: 'I was hit by an 18-wheeler truck on I-35 in Dallas and need an attorney to sue for my medical bills.',
      metadata: { state: 'TX', hasAttorney: false }
    });

    assert.strictEqual(res.targetVertical, 'LEGAL_PI');
    assert.strictEqual(res.dispatchedSpecialist, 'LegalPiSpecialist');
    assert.strictEqual(res.actionPayload.eligible, true);
    assert.ok(res.actionPayload.caseIntakeId.startsWith('TXPI-'));
    assert.strictEqual(res.compliance.barratryGuardActive, true);
  });

  await asyncTest('4B. Legal PI Out-of-State Rejection Gate (Texas-Only Scope)', async () => {
    const res = await orchestrator.processInteraction({
      sessionId: 'test-legal-ca',
      callerNumber: '+14155550123',
      message: 'I was injured in a car accident in California and need a lawyer to sue.',
      metadata: { state: 'CA', hasAttorney: false }
    });

    assert.strictEqual(res.targetVertical, 'LEGAL_PI');
    assert.strictEqual(res.actionPayload.eligible, false);
    assert.ok(res.actionPayload.rejectionReason.includes('outside authorized Texas-Only scope'));
    assert.ok(res.customerVoiceResponse.includes('cannot proceed with this specific intake'));
  });

  await asyncTest('4C. Legal PI Prior Attorney Representation Rejection Gate', async () => {
    const res = await orchestrator.processInteraction({
      sessionId: 'test-legal-rep',
      callerNumber: '+15125550188',
      message: 'I have a pending lawsuit with Morgan & Morgan but want to see if you can take over.',
      metadata: { state: 'TX', hasAttorney: true }
    });

    assert.strictEqual(res.targetVertical, 'LEGAL_PI');
    assert.strictEqual(res.actionPayload.eligible, false);
    assert.ok(res.actionPayload.rejectionReason.includes('already represented'));
  });

  // Test 5: Clinic / Dental Appointment Specialist
  await asyncTest('5. Clinic/Dental Emergency Appointment Intake', async () => {
    const res = await orchestrator.processInteraction({
      sessionId: 'test-clinic-01',
      callerNumber: '+19725550144',
      message: 'I woke up with severe tooth pain and an abscess and need to see a dentist today.',
      metadata: { insuranceCarrier: 'Delta Dental' }
    });

    assert.strictEqual(res.targetVertical, 'CLINIC_DENTAL');
    assert.strictEqual(res.actionPayload.appointmentType, 'SAME_DAY_EMERGENCY');
    assert.strictEqual(res.actionPayload.insuranceVerificationRequired, true);
    assert.ok(res.customerVoiceResponse.includes('scheduled your appointment'));
  });

  // Test 6: Strict Context Isolation Verification
  await asyncTest('6. Strict Context Isolation & Payload Immutability Gate', async () => {
    const taskPayload = {
      message: 'Clogged toilet in guest bathroom',
      trade: 'plumbing'
    };

    const specialist = orchestrator.specialists.get('TRADES');
    const result = await specialist.execute(taskPayload);
    
    assert.strictEqual(result.success, true);
    // Ensure taskPayload is unmodified and isolated
    assert.strictEqual(taskPayload.message, 'Clogged toilet in guest bathroom');
    assert.strictEqual(taskPayload.triageLevel, undefined, 'Payload must not be polluted with specialist state');
  });

  // Test 7: High-Throughput Latency & Cloud Run 512MB RAM Benchmark
  await asyncTest('7. High-Throughput Benchmark (100 Turns) & Cloud Run Footprint Audit', async () => {
    const iterations = 100;
    const startBench = Date.now();

    for (let i = 0; i < iterations; i++) {
      await orchestrator.processInteraction({
        sessionId: `bench-ses-${i % 10}`,
        callerNumber: `+1972555${1000 + i}`,
        message: i % 2 === 0 ? 'Water heater leaking in garage' : 'Need to report insurance fender bender claim'
      });
    }

    const elapsedMs = Date.now() - startBench;
    const avgTurnMs = elapsedMs / iterations;
    const health = orchestrator.getFleetHealth();

    console.log(`\n  📊 BENCHMARK METRICS:`);
    console.log(`     - Total Iterations: ${iterations} turns`);
    console.log(`     - Total Execution Time: ${elapsedMs}ms`);
    console.log(`     - Average Turn Latency: ${avgTurnMs.toFixed(3)}ms (Voice Budget Limit: <500ms)`);
    console.log(`     - Engine Heap Used: ${health.heapUsedMb} MB`);
    console.log(`     - Process RSS: ${health.rssMb} MB (Cloud Run Ceiling: 512 MB)`);
    console.log(`     - Telemetry Audit Entries: ${health.auditLogCount}`);

    assert.ok(avgTurnMs < 25, `Average turn latency (${avgTurnMs}ms) must be under 25ms`);
    assert.ok(health.rssMb < 150, `Process RSS (${health.rssMb}MB) must stay well under Cloud Run limit`);
  });

  console.log('\n================================================================');
  console.log(`✅ ALL ${passed}/${total} TESTS PASSED SUCCESSFULLY!`);
  console.log('================================================================\n');
}

runTests().catch(err => {
  console.error('\n❌ SELF-TEST SUITE FAILED:', err);
  process.exit(1);
});
