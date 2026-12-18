#!/usr/bin/env node
'use strict';

/**
 * Unit Test Suite for OPP-SC-013: AI Agent for Financial Advisor Admin Automation
 * File: DHV CORP/Series_C/02_Production_Apps/tools/opp_sc_013_tool.test.js
 * Run: node opp_sc_013_tool.test.js
 */

const assert = require('assert');
const {
  DEFAULT_TENANT_CONFIG,
  createTenantConfig,
  parseMeetingNotes,
  generateMeetingPrepBrief,
  draftClientFollowUp,
  trackKycOnboarding,
  generateOutboundPresentation,
} = require('./opp_sc_013_tool');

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

console.log('=== OPP-SC-013: RUNNING UNIT TEST SUITE ===\n');

// 1. White-label Tenant Configuration Tests
runTest('createTenantConfig returns valid default configuration', () => {
  const cfg = createTenantConfig();
  assert.strictEqual(cfg.tenantId, 'verlo-ria-demo');
  assert.strictEqual(cfg.crmIntegration.provider, 'wealthbox');
  assert.strictEqual(cfg.complianceRules.retentionYears, 7);
  assert.strictEqual(cfg.complianceRules.secRule204_2, true);
  assert.strictEqual(cfg.billing.monthlyPriceUsd, 199);
});

runTest('createTenantConfig applies custom overrides correctly', () => {
  const cfg = createTenantConfig({
    tenantId: 'custom-ria',
    firmName: 'Apex Wealth Partners',
    crmIntegration: { provider: 'redtail', syncMode: 'auto' },
    complianceRules: { retentionYears: 10 },
  });
  assert.strictEqual(cfg.tenantId, 'custom-ria');
  assert.strictEqual(cfg.firmName, 'Apex Wealth Partners');
  assert.strictEqual(cfg.crmIntegration.provider, 'redtail');
  assert.strictEqual(cfg.crmIntegration.syncMode, 'auto');
  assert.strictEqual(cfg.complianceRules.retentionYears, 10);
});

runTest('createTenantConfig rejects invalid CRM provider', () => {
  assert.throws(() => {
    createTenantConfig({ crmIntegration: { provider: 'unsupported_crm' } });
  }, /Invalid CRM provider/);
});

runTest('createTenantConfig rejects retention period below 5 years', () => {
  assert.throws(() => {
    createTenantConfig({ complianceRules: { retentionYears: 3 } });
  }, /at least 5 years/);
});

// 2. Meeting Notes Parsing & CRM Sync Tests
runTest('parseMeetingNotes throws on empty input', () => {
  assert.throws(() => {
    parseMeetingNotes('');
  }, /cannot be empty/);
});

runTest('parseMeetingNotes extracts action items, roles, and priorities', () => {
  const notes = `Annual review with client Jane Doe.
Discussed shifting 15% from equities to Treasury bills for capital preservation.
ACTION: Rebalance custodian account to add Treasuries ASAP.
TASK: Operations specialist to prepare wire transfer instructions.
- Follow up on 401k rollover paperwork from previous employer.`;

  const parsed = parseMeetingNotes(notes, {
    clientName: 'Jane Doe',
    householdId: 'HH-JD-901',
    advisorName: 'Alex Morgan, CFP®',
    crmProvider: 'redtail',
  });

  assert.strictEqual(parsed.contact.name, 'Jane Doe');
  assert.strictEqual(parsed.contact.householdId, 'HH-JD-901');
  assert.strictEqual(parsed.crmProvider, 'redtail');
  assert.strictEqual(parsed.tasksCreated.length, 3);

  // Check urgent priority assignment
  const urgentTask = parsed.tasksCreated.find(t => t.description.includes('Rebalance'));
  assert.ok(urgentTask, 'Expected rebalance task');
  assert.strictEqual(urgentTask.priority, 'High');

  // Check operations assignee assignment
  const opsTask = parsed.tasksCreated.find(t => t.description.includes('wire transfer'));
  assert.ok(opsTask, 'Expected ops task');
  assert.strictEqual(opsTask.assignee, 'Operations Specialist');
});

runTest('parseMeetingNotes extracts risk profiles, asset allocation, and life events', () => {
  const notes = `Client expressed aggressive growth targets for next 10 years.
Currently holding $1.5M in stocks and mutual funds.
Planning for daughter's college tuition in two years.`;

  const parsed = parseMeetingNotes(notes, { clientName: 'Robert Vance' });
  assert.strictEqual(parsed.riskProfile, 'Aggressive');
  assert.ok(parsed.portfolioDirectives.length >= 1);
  assert.ok(parsed.lifeEventsIdentified.length >= 1);
  assert.ok(parsed.complianceAudit.recordHash.length === 64, 'SHA-256 hash required');
});

runTest('parseMeetingNotes flags potential compliance issues', () => {
  const notes = `Client asked about investing in an unvetted private placement outside business activities.
ACTION: Consult legal counsel.`;

  const parsed = parseMeetingNotes(notes);
  assert.strictEqual(parsed.complianceAudit.flags.length, 1);
  assert.strictEqual(parsed.complianceAudit.flags[0].severity, 'REVIEW_REQUIRED');
});

// 3. Pre-Meeting Briefing Dossier Tests
runTest('generateMeetingPrepBrief formats briefing metrics and agenda', () => {
  const brief = generateMeetingPrepBrief({
    clientName: 'Thomas & Martha Wayne',
    aumUsd: 5500000,
    riskScore: 'Capital Preservation (Score: 35/100)',
    lastReviewDate: '2026-01-10',
  });

  assert.strictEqual(brief.clientName, 'Thomas & Martha Wayne');
  assert.strictEqual(brief.householdAum, '$5,500,000');
  assert.ok(brief.recommendedAgenda.length >= 4);
  assert.ok(brief.pendingDocumentation.length >= 2);
  assert.ok(brief.custodians.includes('Charles Schwab Institutional'));
});

// 4. Client Post-Meeting Follow-Up Drafting Tests
runTest('draftClientFollowUp formats email with compliance disclaimer', () => {
  const notes = `Quarterly review meeting complete.
Confirmed moderate risk profile.
ACTION: Send estate planning attorney recommendation.`;

  const parsed = parseMeetingNotes(notes, { clientName: 'Sarah Jenkins', advisorName: 'David Lee' });
  const draft = draftClientFollowUp(parsed, DEFAULT_TENANT_CONFIG);

  assert.strictEqual(draft.recipientName, 'Sarah Jenkins');
  assert.ok(draft.subject.includes('Summary & Next Steps'));
  assert.ok(draft.body.includes('Dear Sarah Jenkins'));
  assert.ok(draft.body.includes('David Lee'));
  assert.ok(draft.body.includes('DISCLOSURE:'));
  assert.strictEqual(draft.status, 'DRAFT_STAGED_FOR_ADVISOR_APPROVAL');
  assert.strictEqual(draft.complianceDisclaimerIncluded, true);
});

runTest('draftClientFollowUp throws on missing meetingRecord', () => {
  assert.throws(() => {
    draftClientFollowUp(null);
  }, /Valid meetingRecord is required/);
});

// 5. KYC Onboarding Checklist Tests
runTest('trackKycOnboarding calculates progress accurately', () => {
  const incomplete = trackKycOnboarding({
    advPart2: true,
    ipsSigned: true,
    govIdVerified: false,
    custodianAcats: false,
    beneficiaryDesignation: false,
  });

  assert.strictEqual(incomplete.totalSteps, 5);
  assert.strictEqual(incomplete.completedSteps, 2);
  assert.strictEqual(incomplete.percentComplete, 40);
  assert.strictEqual(incomplete.readyToInvest, false);
  assert.strictEqual(incomplete.blockersRemaining.length, 3);

  const fullyComplete = trackKycOnboarding({
    advPart2: true,
    ipsSigned: true,
    govIdVerified: true,
    custodianAcats: true,
    beneficiaryDesignation: true,
  });

  assert.strictEqual(fullyComplete.completedSteps, 5);
  assert.strictEqual(fullyComplete.percentComplete, 100);
  assert.strictEqual(fullyComplete.readyToInvest, true);
  assert.strictEqual(fullyComplete.blockersRemaining.length, 0);
});

// 6. Outbound Re-Presentation & RemoteOK Signal Packet Tests
runTest('generateOutboundPresentation produces compliant draft packet', () => {
  const pres = generateOutboundPresentation(DEFAULT_TENANT_CONFIG);

  assert.strictEqual(pres.gateStatus, 'GATE_3_STAGED_DRAFT_ONLY');
  assert.strictEqual(pres.signal.source, 'RemoteOK');
  assert.strictEqual(pres.signal.company, 'Verlo');
  assert.ok(pres.presentationBody.includes('RemoteOK'));
  assert.ok(pres.presentationBody.includes('Verlo Operations'));
  assert.ok(pres.presentationBody.includes('--- WORKING DEMO OVERVIEW ---'));
  assert.ok(pres.presentationBody.includes('--- 4 DISCOVERY & QUALIFICATION QUESTIONS FOR VERLO ---'));
  assert.ok(pres.presentationBody.includes('https://buy.stripe.com/test_verlo_advisor_admin_pilot_199'));
  assert.ok(pres.interactiveDemoOutput.parsedCrmRecord);
  assert.ok(pres.interactiveDemoOutput.clientFollowUpDraft);
  assert.ok(pres.interactiveDemoOutput.advisorPrepDossier);
});

console.log(`\n=== TEST RESULTS: ${passedTests}/${totalTests} PASSED ===`);

if (process.exitCode === 1 || passedTests !== totalTests) {
  console.error('\nFAILED: Some unit tests failed.');
  process.exit(1);
} else {
  console.log('\nSUCCESS: All unit tests passed exit 0.\n');
  process.exit(0);
}
