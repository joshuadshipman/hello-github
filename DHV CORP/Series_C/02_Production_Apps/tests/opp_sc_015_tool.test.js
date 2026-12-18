#!/usr/bin/env node
'use strict';

/**
 * Unit Test Suite for OPP-SC-015: Corporate AI Upskilling Use-Case Hub
 * File: DHV CORP/Series_C/02_Production_Apps/tools/opp_sc_015_tool.test.js
 * Run: node opp_sc_015_tool.test.js
 */

const assert = require('assert');
const {
  DEFAULT_TENANT_CONFIG,
  createTenantConfig,
  CorporateAIHub,
  generateOutboundPresentation,
} = require('./opp_sc_015_tool');

let totalTests = 0;
let passedTests = 0;

function runTest(testName, fn) {
  totalTests++;
  try {
    fn();
    passedTests++;
    console.log(`  ✓ PASS: ${testName}`);
  } catch (err) {
    console.error(`  ✗ FAIL: ${testName}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('=== OPP-SC-015: RUNNING UNIT TEST SUITE ===\n');

// 1. Tenant Configuration Tests
runTest('createTenantConfig returns valid default configuration', () => {
  const cfg = createTenantConfig();
  assert.strictEqual(cfg.tenantId, 'agentangel-upskilling-demo');
  assert.strictEqual(cfg.companyName, 'Acme Enterprise Solutions');
  assert.strictEqual(cfg.billing.monthlyPriceUsd, 299);
  assert.strictEqual(cfg.billing.onboardingSetupFeeUsd, 149);
  assert.strictEqual(cfg.brand.primaryColor, '#172554');
  assert.strictEqual(cfg.brand.sapphireAccent, '#3B82F6');
  assert.ok(cfg.departments.includes('Sales'));
  assert.ok(cfg.departments.includes('Finance'));
});

runTest('createTenantConfig handles overrides correctly', () => {
  const cfg = createTenantConfig({
    tenantId: 'custom-corp',
    companyName: 'Global Logistics Corp',
    departments: ['Supply Chain', 'Fleet Management'],
    billing: { monthlyPriceUsd: 499, onboardingSetupFeeUsd: 199 },
    roiBenchmark: { defaultHourlyRateUsd: 65, annualWorkingWeeks: 48 },
  });
  assert.strictEqual(cfg.tenantId, 'custom-corp');
  assert.strictEqual(cfg.companyName, 'Global Logistics Corp');
  assert.deepStrictEqual(cfg.departments, ['Supply Chain', 'Fleet Management']);
  assert.strictEqual(cfg.billing.monthlyPriceUsd, 499);
  assert.strictEqual(cfg.roiBenchmark.defaultHourlyRateUsd, 65);
});

runTest('createTenantConfig validates inputs and rejects invalid config', () => {
  assert.throws(() => {
    createTenantConfig({ tenantId: '' });
  }, /non-empty tenantId/);

  assert.throws(() => {
    createTenantConfig({ companyName: '   ' });
  }, /non-empty companyName/);

  assert.throws(() => {
    createTenantConfig({ billing: { monthlyPriceUsd: -10 } });
  }, /non-negative integer/);

  assert.throws(() => {
    createTenantConfig({ roiBenchmark: { defaultHourlyRateUsd: 0 } });
  }, /greater than 0/);
});

// 2. DLP Compliance and Security Screening Tests
runTest('auditCompliance passes clean corporate prompts', () => {
  const hub = new CorporateAIHub();
  const res = hub.auditCompliance('Draft a 3-bullet summary of Q3 regional sales metrics.');
  assert.strictEqual(res.passed, true);
  assert.strictEqual(res.violations.length, 0);
});

runTest('auditCompliance catches credit card numbers', () => {
  const hub = new CorporateAIHub();
  const res = hub.auditCompliance('Here is the corporate card to charge: 4111222233334444 expiration 12/28.');
  assert.strictEqual(res.passed, false);
  assert.ok(res.violations.some(v => v.includes('Payment Card')));
});

runTest('auditCompliance catches US Social Security numbers', () => {
  const hub = new CorporateAIHub();
  const res = hub.auditCompliance('Employee onboarding SSN is 123-45-6789 for tax records.');
  assert.strictEqual(res.passed, false);
  assert.ok(res.violations.some(v => v.includes('Social Security')));
});

runTest('auditCompliance catches API secrets and credentials', () => {
  const hub = new CorporateAIHub();
  const res = hub.auditCompliance('Use this api_key: sk_live_998877665544332211 to query the model.');
  assert.strictEqual(res.passed, false);
  assert.ok(res.violations.some(v => v.includes('Credentials') || v.includes('Secret')));
});

// 3. Use Case Registration & Retrieval Tests
runTest('registerUseCase validates parameters and computes ROI', () => {
  const hub = new CorporateAIHub();
  const uc = hub.registerUseCase({
    title: 'Automated Financial Variance Analysis',
    department: 'Finance',
    tool: 'Microsoft 365 Copilot',
    description: 'Summarizes budget vs actual variances greater than 5% for month-end close.',
    promptTemplate: 'Analyze table columns Actual vs Budget and output variances > 5%: {{data_table}}',
    estimatedHoursSavedPerWeek: 5,
    employeeAuthor: 'Elena Rostov',
    tags: ['finance', 'excel', 'variance'],
  });

  assert.strictEqual(uc.id, 'UC-001');
  assert.strictEqual(uc.department, 'Finance');
  assert.strictEqual(uc.estimatedHoursSavedPerWeek, 5);
  // Default: 5 hrs * $55/hr * 50 weeks = $13,750
  assert.strictEqual(uc.annualSavingsUsd, 13750);
  assert.strictEqual(uc.upvotes, 0);
  assert.ok(uc.contentDigest.length === 64);
});

runTest('registerUseCase blocks submission with DLP violations', () => {
  const hub = new CorporateAIHub();
  assert.throws(() => {
    hub.registerUseCase({
      title: 'Leaked Card Prompt',
      department: 'Finance',
      tool: 'ChatGPT',
      description: 'Contains card 4111222233334444',
      promptTemplate: 'Charge 4111222233334444',
    });
  }, /Compliance DLP check failed/);
});

runTest('registerUseCase rejects invalid department or empty title', () => {
  const hub = new CorporateAIHub();
  assert.throws(() => {
    hub.registerUseCase({
      title: '',
      department: 'Finance',
      tool: 'ChatGPT',
      description: 'desc',
      promptTemplate: 'prompt',
    });
  }, /non-empty title/);

  assert.throws(() => {
    hub.registerUseCase({
      title: 'Valid Title',
      department: 'Astronomy', // Not in default departments
      tool: 'ChatGPT',
      description: 'desc',
      promptTemplate: 'prompt',
    });
  }, /valid department/);
});

runTest('listUseCases filters by department, tool, and tags', () => {
  const hub = new CorporateAIHub();
  hub.registerUseCase({
    title: 'Sales Email Personalization',
    department: 'Sales',
    tool: 'ChatGPT Enterprise',
    description: 'Personalizes B2B cold emails',
    promptTemplate: 'Personalize email: {{prospect_info}}',
    tags: ['sales', 'outbound'],
  });
  hub.registerUseCase({
    title: 'Legal NDAs Summarizer',
    department: 'Legal & Compliance',
    tool: 'AgentAngel Specialist Engine',
    description: 'Summarizes standard 2-way NDAs',
    promptTemplate: 'Summarize standard terms: {{nda_text}}',
    tags: ['legal', 'contracts'],
  });

  const salesOnly = hub.listUseCases({ department: 'Sales' });
  assert.strictEqual(salesOnly.length, 1);
  assert.strictEqual(salesOnly[0].title, 'Sales Email Personalization');

  const legalOnly = hub.listUseCases({ department: 'Legal & Compliance' });
  assert.strictEqual(legalOnly.length, 1);
  assert.strictEqual(legalOnly[0].title, 'Legal NDAs Summarizer');

  const tagSearch = hub.listUseCases({ tag: 'outbound' });
  assert.strictEqual(tagSearch.length, 1);

  const toolSearch = hub.listUseCases({ tool: 'Specialist Engine' });
  assert.strictEqual(toolSearch.length, 1);
});

// 4. Peer Review & Upvoting Tests
runTest('submitPeerReview increments upvotes and appends peer feedback', () => {
  const hub = new CorporateAIHub();
  const uc = hub.registerUseCase({
    title: 'HR Job Description Drafter',
    department: 'Human Resources',
    tool: 'ChatGPT Enterprise',
    description: 'Generates inclusive job descriptions',
    promptTemplate: 'Create JD: {{role_spec}}',
  });

  hub.submitPeerReview(uc.id, {
    reviewer: 'recruiting-lead@acme.com',
    rating: 5,
    feedback: 'Saved our team 3 hours this week alone!',
    upvote: true,
  });

  const updated = hub.getUseCase(uc.id);
  assert.strictEqual(updated.upvotes, 1);
  assert.strictEqual(updated.peerReviews.length, 1);
  assert.strictEqual(updated.peerReviews[0].rating, 5);
  assert.strictEqual(updated.peerReviews[0].reviewer, 'recruiting-lead@acme.com');
});

runTest('submitPeerReview throws for unknown useCaseId', () => {
  const hub = new CorporateAIHub();
  assert.throws(() => {
    hub.submitPeerReview('UC-999', { rating: 5 });
  }, /unknown useCaseId/);
});

// 5. Upskilling Modules & Completion Tests
runTest('registerUpskillingModule and recordCompletion track certifications', () => {
  const hub = new CorporateAIHub();
  const mod = hub.registerUpskillingModule({
    title: 'Copilot for Spreadsheet Modeling',
    department: 'Finance',
    targetTool: 'Microsoft 365 Copilot',
    summary: 'Master dynamic formulas and automated summaries in Excel.',
    playbookSteps: ['Connect dataset', 'Prompt Copilot for trends', 'Verify formulas'],
    durationMinutes: 25,
    certificationLevel: 'Practitioner',
  });

  assert.strictEqual(mod.id, 'MOD-001');
  assert.strictEqual(mod.certificationLevel, 'Practitioner');

  const comp = hub.recordCompletion({
    moduleId: mod.id,
    employeeId: 'EMP-1002',
    employeeName: 'Jonathan Davis',
    scorePercentage: 88,
  });

  assert.strictEqual(comp.passed, true);
  assert.ok(comp.certificateHash);
  assert.strictEqual(typeof comp.certificateHash, 'string');
});

runTest('recordCompletion handles failing scores', () => {
  const hub = new CorporateAIHub();
  const mod = hub.registerUpskillingModule({
    title: 'Basic AI Safety',
    department: 'Operations',
    targetTool: 'General AI',
  });

  const comp = hub.recordCompletion({
    moduleId: mod.id,
    employeeId: 'EMP-1003',
    employeeName: 'Failed Attempt',
    scorePercentage: 60, // Below 75 passing threshold
  });

  assert.strictEqual(comp.passed, false);
  assert.strictEqual(comp.certificateHash, null);
});

// 6. Metrics Calculation & White-Label Export Tests
runTest('calculateRoiMetrics aggregates across departments', () => {
  const hub = new CorporateAIHub();
  hub.registerUseCase({
    title: 'Customer Query Classifier',
    department: 'Customer Support',
    tool: 'ChatGPT',
    description: 'Classifies inquiries',
    promptTemplate: 'Classify: {{query}}',
    estimatedHoursSavedPerWeek: 4,
  });
  hub.registerUseCase({
    title: 'Support Auto-Responder',
    department: 'Customer Support',
    tool: 'ChatGPT',
    description: 'Drafts responses',
    promptTemplate: 'Draft response: {{query}}',
    estimatedHoursSavedPerWeek: 3,
  });

  const metrics = hub.calculateRoiMetrics();
  assert.strictEqual(metrics.totalRegisteredUseCases, 2);
  assert.strictEqual(metrics.totalWeeklyHoursSaved, 7);
  assert.strictEqual(metrics.totalAnnualDollarsSaved, 7 * 55 * 50); // $19,250
  assert.strictEqual(metrics.departmentBreakdown['Customer Support'].useCaseCount, 2);
  assert.strictEqual(metrics.departmentBreakdown['Customer Support'].hoursSavedWeekly, 7);
});

runTest('exportTenantConfig returns complete tenant bundle', () => {
  const hub = new CorporateAIHub();
  const bundle = hub.exportTenantConfig();
  assert.ok(bundle.tenantConfig);
  assert.ok(bundle.metrics);
  assert.strictEqual(bundle.tenantConfig.tenantId, 'agentangel-upskilling-demo');
});

// 7. Requestor Re-Presentation & Gate 3 Tests
runTest('generateOutboundPresentation produces valid staged packet with payment link', () => {
  const pres = generateOutboundPresentation();
  assert.strictEqual(pres.gateStatus, 'GATE_3_STAGED_DRAFT_ONLY');
  assert.ok(pres.presentationBody.includes('ChatGPT and Copilot'));
  assert.ok(pres.presentationBody.includes('DISCOVERY & QUALIFICATION QUESTIONS'));
  assert.ok(pres.presentationBody.includes('PILOT ONBOARDING & PAYMENT LINK'));
  assert.ok(pres.presentationBody.includes(DEFAULT_TENANT_CONFIG.billing.stripePaymentLink));
  assert.strictEqual(pres.checkoutPaymentLink, DEFAULT_TENANT_CONFIG.billing.stripePaymentLink);
  assert.ok(pres.interactiveDemoOutput.seededUseCases.length >= 3);
  assert.ok(pres.interactiveDemoOutput.hubSummary.totalWeeklyHoursSaved > 0);
});

console.log(`\n========================================`);
console.log(`RESULTS: ${passedTests} / ${totalTests} tests passed.`);
console.log(`========================================`);

if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
} else {
  process.exit(0);
}
