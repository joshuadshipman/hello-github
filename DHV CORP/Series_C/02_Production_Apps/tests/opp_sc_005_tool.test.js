'use strict';

/**
 * Unit Test Suite for OPP-SC-005 (opp_sc_005_tool.js)
 * Series C Add-On: LLM Usage & Cost Dashboard with Independent Inference Receipts
 */

const assert = require('assert');
const path = require('path');
const { LlmUsageDashboard, createDashboard, DEFAULT_MODEL_PRICING } = require('./opp_sc_005_tool');

function runTests() {
  console.log('--- Starting OPP-SC-005 Unit Tests ---');
  let passed = 0;

  function test(name, fn) {
    try {
      fn();
      passed++;
      console.log(`  PASS: ${name}`);
    } catch (err) {
      console.error(`  FAIL: ${name}`);
      console.error(err);
      process.exit(1);
    }
  }

  // 1. Instantiation & White-Label Config
  test('Initializes dashboard with default & custom tenant configuration', () => {
    const defaultDash = createDashboard();
    assert.strictEqual(defaultDash.tenant.tenantId, 'tenant_default');
    assert.strictEqual(defaultDash.tenant.brandingMode, 'AGENTANGEL_MODULAR_ADDON');
    assert.strictEqual(defaultDash.tenant.currency, 'USD');

    const customDash = createDashboard({
      tenantId: 'tenant_acme_ai',
      brandName: 'Acme AI Observability',
      budgetCapUsd: 250.0,
      alertThresholdPercent: 75,
      secretKey: 'custom-secret-key-123'
    });
    assert.strictEqual(customDash.tenant.tenantId, 'tenant_acme_ai');
    assert.strictEqual(customDash.tenant.brandName, 'Acme AI Observability');
    assert.strictEqual(customDash.tenant.budgetCapUsd, 250.0);
    assert.strictEqual(customDash.tenant.alertThresholdPercent, 75);
  });

  // 2. Model Catalog & Pricing Engine
  test('Calculates token costs accurately with caching support', () => {
    const dash = createDashboard();

    // Test gpt-4o pricing: $2.50 / 1M input, $10.00 / 1M output
    const cost1 = dash.calculateCost('gpt-4o', { promptTokens: 1000, completionTokens: 500 });
    // Expected: (1000 * 2.50 / 1M) + (500 * 10.00 / 1M) = 0.0025 + 0.0050 = 0.0075 USD
    assert.strictEqual(cost1.costUsd, 0.0075);
    assert.strictEqual(cost1.inputCostUsd, 0.0025);
    assert.strictEqual(cost1.outputCostUsd, 0.005);

    // Test caching on claude-3-5-sonnet: input $3.00, cached $0.30
    const cost2 = dash.calculateCost('claude-3-5-sonnet-20241022', { promptTokens: 2000, completionTokens: 200, cachedTokens: 1000 });
    // 1000 uncached * 3/1M = 0.003
    // 1000 cached * 0.3/1M = 0.0003
    // 200 output * 15/1M = 0.003
    // total = 0.0063
    assert.strictEqual(cost2.costUsd, 0.0063);

    // Register custom model
    dash.registerModelPricing('custom-llama-3', {
      provider: 'self-hosted',
      inputPerM: 0.20,
      outputPerM: 0.40
    });
    const costCustom = dash.calculateCost('custom-llama-3', { promptTokens: 5000, completionTokens: 1000 });
    // (5000 * 0.20 / 1M) + (1000 * 0.40 / 1M) = 0.0010 + 0.0004 = 0.0014
    assert.strictEqual(costCustom.costUsd, 0.0014);

    // Invalid pricing validation
    assert.throws(() => dash.registerModelPricing('', { inputPerM: 1, outputPerM: 1 }));
    assert.throws(() => dash.registerModelPricing('test', { inputPerM: -5, outputPerM: 1 }));
  });

  // 3. Cryptographic Inference Receipts & Verification
  test('Generates independent SHA-256 HMAC receipts and detects tampering', () => {
    const dash = createDashboard({ secretKey: 'test-hmac-key' });

    const record = dash.recordInference({
      callId: 'call_test_001',
      model: 'gemini-1.5-flash',
      promptTokens: 1200,
      completionTokens: 300,
      latencyMs: 345,
      status: 'success'
    });

    assert(record.receipt, 'Receipt must exist');
    assert.strictEqual(record.receipt.receiptId, 'rcpt_call_test_001');
    assert.strictEqual(record.receipt.algorithm, 'HMAC-SHA256');
    assert(typeof record.receipt.receiptHash === 'string' && record.receipt.receiptHash.length === 64);

    // Verify valid receipt
    const verification = dash.verifyReceipt(record.receipt);
    assert.strictEqual(verification.valid, true);

    // Tamper detection: alter prompt tokens in payload
    const tamperedReceipt = JSON.parse(JSON.stringify(record.receipt));
    tamperedReceipt.payload.promptTokens = 999999;
    const tamperedVerification = dash.verifyReceipt(tamperedReceipt);
    assert.strictEqual(tamperedVerification.valid, false);

    // Tamper detection: invalid signature hash
    const fakeSigReceipt = JSON.parse(JSON.stringify(record.receipt));
    fakeSigReceipt.receiptHash = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const fakeSigVerification = dash.verifyReceipt(fakeSigReceipt);
    assert.strictEqual(fakeSigVerification.valid, false);
  });

  // 4. Inferences Recording & Metrics Aggregation
  test('Records multi-provider calls and aggregates dashboard summaries', () => {
    const dash = createDashboard({ tenantId: 'tenant_fnol_corp' });

    // Seed multiple calls
    dash.recordInference({
      model: 'gpt-4o',
      promptTokens: 1000,
      completionTokens: 200,
      latencyMs: 650,
      status: 'success',
      tags: ['specialist:fnol', 'env:prod']
    });

    dash.recordInference({
      model: 'gemini-1.5-flash',
      promptTokens: 2000,
      completionTokens: 400,
      latencyMs: 250,
      status: 'success',
      tags: ['specialist:fnol', 'env:prod']
    });

    dash.recordInference({
      model: 'claude-3-5-sonnet-20241022',
      promptTokens: 1500,
      completionTokens: 300,
      latencyMs: 1200,
      status: 'error',
      errorMessage: 'Rate limit exceeded',
      tags: ['specialist:intake', 'env:prod']
    });

    const summary = dash.getDashboardSummary();
    assert.strictEqual(summary.summary.totalCalls, 3);
    assert.strictEqual(summary.summary.successfulCalls, 2);
    assert.strictEqual(summary.summary.failedCalls, 1);
    assert.strictEqual(summary.summary.successRatePercent, 66.67);
    assert.strictEqual(summary.summary.totalPromptTokens, 4500);
    assert.strictEqual(summary.summary.totalCompletionTokens, 900);
    assert(summary.summary.totalCostUsd > 0);

    // Latency metrics
    assert.strictEqual(summary.latencyMetrics.minMs, 250);
    assert.strictEqual(summary.latencyMetrics.maxMs, 1200);
    assert(summary.latencyMetrics.p50Ms > 0);

    // Breakdown checks
    assert(summary.breakdownByModel['gpt-4o']);
    assert.strictEqual(summary.breakdownByModel['gpt-4o'].calls, 1);
    assert.strictEqual(summary.breakdownByModel['claude-3-5-sonnet-20241022'].errors, 1);
    assert(summary.breakdownByProvider['google']);
    assert(summary.breakdownByProvider['openai']);
    assert(summary.breakdownByTag['specialist:fnol']);
    assert.strictEqual(summary.breakdownByTag['specialist:fnol'].calls, 2);

    // Tag filter check
    const fnolSummary = dash.getDashboardSummary({ tag: 'specialist:fnol' });
    assert.strictEqual(fnolSummary.summary.totalCalls, 2);
    assert.strictEqual(fnolSummary.summary.successfulCalls, 2);
  });

  // 5. Cross-Model Benchmarking Engine (Inferock Bench)
  test('Runs benchmark comparisons across models and computes savings', () => {
    const dash = createDashboard();
    const bench = dash.runBenchmarkComparison(['gpt-4o', 'gemini-1.5-flash', 'claude-3-haiku-20240307'], {
      promptTokens: 2000,
      completionTokens: 500
    });

    assert.strictEqual(bench.workload.promptTokens, 2000);
    assert.strictEqual(bench.cheapestModel, 'gemini-1.5-flash');
    assert.strictEqual(bench.baselineComparison, 'gpt-4o');

    const cheapest = bench.benchmarks.find((b) => b.model === 'gemini-1.5-flash');
    assert(cheapest.savingsPercentVsBaseline > 80, 'Gemini Flash should be >80% cheaper than GPT-4o');
  });

  // 6. Budget Guardrails & Anomaly Detection
  test('Monitors budget limits and triggers status transitions & anomaly alerts', () => {
    const dash = createDashboard({ budgetCapUsd: 0.05, alertThresholdPercent: 50 });

    // Initial budget: OK
    let budget = dash.checkBudget();
    assert.strictEqual(budget.status, 'OK');
    assert.strictEqual(budget.alertTriggered, false);

    // Add calls to exceed 50%
    dash.recordInference({ model: 'gpt-4o', promptTokens: 10000, completionTokens: 1000, latencyMs: 600 });
    budget = dash.checkBudget();
    assert.strictEqual(budget.status, 'WARNING');
    assert.strictEqual(budget.alertTriggered, true);

    // Add calls to exceed 100%
    dash.recordInference({ model: 'gpt-4o', promptTokens: 15000, completionTokens: 1500, latencyMs: 6500 });
    budget = dash.checkBudget();
    assert.strictEqual(budget.status, 'BREACHED');

    // Anomaly detection: latency > 5000ms
    const anomalies = dash.detectAnomalies({ latencyThresholdMs: 5000 });
    assert.strictEqual(anomalies.totalAnomalies, 1);
    assert(anomalies.anomalies[0].issues[0].includes('High latency'));
  });

  // 7. Enforce Requirement (1): ProductHunt Re-Presentation
  test('Generates gated ProductHunt requestor re-presentation with demo & payment links', () => {
    const dash = createDashboard();
    const rep = dash.generateProductHuntRePresentation({
      liveDemoUrl: 'https://agentangel.io/demo/inferock-bench',
      paymentLink: 'https://buy.stripe.com/test_opp_sc_005_inferock_bench',
      requestor: 'Inferock Bench Team'
    });

    assert.strictEqual(rep.channel, 'ProductHunt');
    assert.strictEqual(rep.actionType, 'GATE_3_DRAFT_RE_PRESENTATION');
    assert.strictEqual(rep.status, 'STAGED_DRAFT');
    assert.strictEqual(rep.gated, true);
    assert.strictEqual(rep.gateType, 'T1.1_OUTBOUND_GATE');
    assert(rep.signalExcerpt.includes('Inferock Bench'));
    assert(rep.messageDraft.includes('https://agentangel.io/demo/inferock-bench'));
    assert(rep.messageDraft.includes('https://buy.stripe.com/test_opp_sc_005_inferock_bench'));
    assert(Array.isArray(rep.questions) && rep.questions.length >= 3);
  });

  // 8. Enforce Requirement (2): AgentAngel.io White-Label Tenant Config Abstraction
  test('Exports AgentAngel.io tenant configuration conforming to white-label spec', () => {
    const dash = createDashboard({
      tenantId: 'tenant_claims_carrier_01',
      brandName: 'ClaimsShield AI',
      budgetCapUsd: 1000.0,
      alertWebhookUrl: 'https://api.agentangel.io/webhooks/alerts/tenant_claims_carrier_01'
    });

    const tenantConfig = dash.exportTenantConfig();
    assert.strictEqual(tenantConfig.tenantId, 'tenant_claims_carrier_01');
    assert.strictEqual(tenantConfig.brandName, 'ClaimsShield AI');
    assert.strictEqual(tenantConfig.brandingMode, 'AGENTANGEL_MODULAR_ADDON');
    assert.strictEqual(tenantConfig.multiCompanyEnabled, true);
    assert.strictEqual(tenantConfig.tenantConfigPath, 'config/tenants/opp-sc-005_tenant_config.json');
    assert.strictEqual(tenantConfig.currency, 'USD');
    assert.strictEqual(tenantConfig.budgetGuardrails.budgetCapUsd, 1000.0);
    assert.strictEqual(tenantConfig.auditSpecification.receiptSigningEnabled, true);
    assert.strictEqual(tenantConfig.auditSpecification.algorithm, 'HMAC-SHA256');
    assert(tenantConfig.supportedProviders.includes('openai'));
    assert(tenantConfig.supportedProviders.includes('anthropic'));
    assert(tenantConfig.supportedProviders.includes('google'));
    assert(tenantConfig.dashboardFeatures.includes('INDEPENDENT_INFERENCE_RECEIPTS'));
  });

  console.log(`\nALL ${passed} UNIT TESTS PASSED SUCCESSFULLY!`);
}

if (require.main === module) {
  runTests();
}

module.exports = { runTests };
