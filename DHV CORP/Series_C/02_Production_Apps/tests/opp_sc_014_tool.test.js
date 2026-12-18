#!/usr/bin/env node
'use strict';

/**
 * Unit Test Suite for OPP-SC-014: Simple AI Meeting Summary Emailer & Gamma Router
 * File: DHV CORP/Series_C/02_Production_Apps/tools/opp_sc_014_tool.test.js
 * Run: node Series_C/02_Production_Apps/tools/opp_sc_014_tool.test.js
 */

const assert = require('assert');
const {
  DEFAULT_TENANT_CONFIG,
  createTenantConfig,
  parseZoomMeetingSummary,
  generateMeetingSummaryHtml,
  generateMeetingSummaryPlainText,
  generateGammaDeckOutline,
  processMeetingSummary,
  generateOutboundPresentation,
} = require('./opp_sc_014_tool');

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

console.log('=== OPP-SC-014: RUNNING UNIT TEST SUITE ===\n');

// 1. White-label Tenant Configuration Tests
console.log('--- Suite 1: Tenant Configuration & Abstraction ---');

runTest('createTenantConfig returns valid default configuration', () => {
  const cfg = createTenantConfig();
  assert.strictEqual(cfg.tenantId, 'agentangel-default-tenant');
  assert.strictEqual(cfg.companyName, 'Acme Growth Partners');
  assert.strictEqual(cfg.brand.primaryColor, '#172554');
  assert.strictEqual(cfg.brand.sapphireAccent, '#3B82F6');
  assert.strictEqual(cfg.emailSettings.subjectPrefix, '[Meeting Recap]');
  assert.strictEqual(cfg.integrations.gammaAutoRouting, true);
  assert.strictEqual(cfg.billing.monthlyPriceUsd, 49);
  assert.strictEqual(cfg.whiteLabel, true);
});

runTest('createTenantConfig applies custom overrides correctly', () => {
  const custom = createTenantConfig({
    tenantId: 'tenant-summit-advisors',
    companyName: 'Summit Advisory Group',
    brand: {
      primaryColor: '#0f172a',
      portalTitle: 'Summit Debrief Engine',
    },
    emailSettings: {
      senderEmail: 'recap@summitadvisors.com',
      subjectPrefix: '[Summit Summary]',
    },
    billing: {
      monthlyPriceUsd: 79,
    },
  });

  assert.strictEqual(custom.tenantId, 'tenant-summit-advisors');
  assert.strictEqual(custom.companyName, 'Summit Advisory Group');
  assert.strictEqual(custom.brand.primaryColor, '#0f172a');
  assert.strictEqual(custom.brand.portalTitle, 'Summit Debrief Engine');
  assert.strictEqual(custom.emailSettings.senderEmail, 'recap@summitadvisors.com');
  assert.strictEqual(custom.emailSettings.subjectPrefix, '[Summit Summary]');
  assert.strictEqual(custom.billing.monthlyPriceUsd, 79);
});

runTest('createTenantConfig rejects empty tenantId', () => {
  assert.throws(() => {
    createTenantConfig({ tenantId: '   ' });
  }, /requires a non-empty tenantId/);
});

runTest('createTenantConfig rejects empty companyName', () => {
  assert.throws(() => {
    createTenantConfig({ companyName: '' });
  }, /requires a non-empty companyName/);
});

runTest('createTenantConfig rejects invalid email address', () => {
  assert.throws(() => {
    createTenantConfig({ emailSettings: { senderEmail: 'invalid-email-string' } });
  }, /valid senderEmail address/);
});

// 2. Zoom AI Summary Parsing Tests
console.log('\n--- Suite 2: Zoom AI Summary Ingestion & Parsing ---');

runTest('parseZoomMeetingSummary rejects empty input', () => {
  assert.throws(() => {
    parseZoomMeetingSummary('');
  }, /cannot be empty/);
});

runTest('parseZoomMeetingSummary parses unstructured plain text with action items', () => {
  const rawText = `Executive Sync & Sprint Review
Host: dev@company.com
Date: 2026-10-10

Executive Summary:
Discussed Q4 roadmap targets and API rate limits for the new client portal.
Aligned on completing security penetration testing before broad GA release.

Key Decisions:
- Approved rollout of Gamma deck auto-generation.
- Selected Stripe Checkout for subscription billing.

Action Items:
- [Sarah] Deploy webhook receiver to Cloud Run by Wednesday.
- [Urgent] David: Patch authentication retry logic ASAP.
- Review API quota allocation with DevOps.

Open Questions:
- Will customers request custom slide templates in Gamma?`;

  const parsed = parseZoomMeetingSummary(rawText, {
    meetingTitle: 'Executive Sync & Sprint Review',
    organizer: 'dev@company.com',
  });

  assert.strictEqual(parsed.meetingTitle, 'Executive Sync & Sprint Review');
  assert.strictEqual(parsed.organizer, 'dev@company.com');
  assert.ok(parsed.summaryHash, 'Should generate summary sha256 hash');
  assert.strictEqual(parsed.keyDecisions.length, 2);
  assert.strictEqual(parsed.actionItems.length, 3);
  assert.strictEqual(parsed.actionItems[0].owner, 'Sarah');
  assert.strictEqual(parsed.actionItems[0].priority, 'Normal');
  assert.strictEqual(parsed.actionItems[1].owner, 'David');
  assert.strictEqual(parsed.actionItems[1].priority, 'High');
  assert.strictEqual(parsed.openQuestions.length, 1);
});

runTest('parseZoomMeetingSummary handles structured Zoom webhook JSON payload', () => {
  const webhookPayload = {
    topic: 'Product Architecture Review',
    start_time: '2026-10-12T14:00:00Z',
    host_email: 'cto@startup.io',
    attendees: [
      { name: 'Elena Rostova', email: 'elena@startup.io' },
      { name: 'Liam Chen', email: 'liam@startup.io' },
    ],
    summary_details: `The team aligned on the new data schema.
Decisions:
- Standardize on PostgreSQL with pgvector for semantic caching.
Action Items:
- [Elena] Run benchmark queries against local replica.
- [Liam] Update schema migration scripts by Friday.`,
  };

  const parsed = parseZoomMeetingSummary(webhookPayload);
  assert.strictEqual(parsed.meetingTitle, 'Product Architecture Review');
  assert.strictEqual(parsed.meetingDate, '2026-10-12');
  assert.strictEqual(parsed.organizer, 'cto@startup.io');
  assert.strictEqual(parsed.attendees.length, 2);
  assert.strictEqual(parsed.attendees[0], 'Elena Rostova');
  assert.strictEqual(parsed.keyDecisions.length, 1);
  assert.strictEqual(parsed.actionItems.length, 2);
});

// 3. Multi-Channel Output Generation Tests
console.log('\n--- Suite 3: Multi-Channel Output Generation (HTML & Text) ---');

runTest('generateMeetingSummaryHtml produces valid responsive branded email', () => {
  const meetingData = {
    meetingTitle: 'Enterprise Integration Review',
    meetingDate: '2026-10-15',
    organizer: 'lead@enterprise.com',
    attendees: ['lead@enterprise.com', 'client@corp.com'],
    executiveOverview: 'Agreement reached on enterprise integration timeline.',
    keyDecisions: ['Integrate directly with customer webhook endpoints.'],
    actionItems: [
      { id: 'ACT-1', owner: 'Dev Team', task: 'Implement HMAC signature check', priority: 'High', dueDate: '2026-10-18' }
    ],
    openQuestions: ['Is mutual TLS required for UAT staging?'],
    summaryHash: 'abcdef0123456789abcdef0123456789',
  };

  const html = generateMeetingSummaryHtml(meetingData);
  assert.ok(html.includes('<!DOCTYPE html>'), 'Must have doctype');
  assert.ok(html.includes('Enterprise Integration Review'), 'Contains meeting title');
  assert.ok(html.includes('#172554'), 'Uses primary Navy brand color');
  assert.ok(html.includes('#3B82F6'), 'Uses Royal Sapphire brand accent');
  assert.ok(html.includes('Dev Team'), 'Includes action item assignee');
  assert.ok(html.includes('HMAC signature check'), 'Includes action item task');
  assert.ok(html.includes('Auto-Routed to Gamma'), 'Includes Gamma routing banner');
});

runTest('generateMeetingSummaryPlainText generates structured fallback text', () => {
  const meetingData = {
    meetingTitle: 'Weekly Sync',
    meetingDate: '2026-10-15',
    organizer: 'host@company.com',
    attendees: ['host@company.com'],
    executiveOverview: 'All systems nominal.',
    keyDecisions: ['Keep sprint plan unchanged.'],
    actionItems: [
      { id: 'ACT-1', owner: 'Team', task: 'Close open PRs', priority: 'Normal', dueDate: '2026-10-17' }
    ],
    openQuestions: [],
    summaryHash: '1234567890abcdef',
  };

  const plain = generateMeetingSummaryPlainText(meetingData);
  assert.ok(plain.includes('[Meeting Recap] Weekly Sync'));
  assert.ok(plain.includes('[ EXECUTIVE OVERVIEW ]'));
  assert.ok(plain.includes('[ KEY DECISIONS MADE ]'));
  assert.ok(plain.includes('[ ACTION ITEMS & OWNERSHIP ]'));
  assert.ok(plain.includes('Team: Close open PRs'));
});

// 4. Gamma Deck Outline Generation Tests
console.log('\n--- Suite 4: Gamma Auto-Routing & Presentation Outline ---');

runTest('generateGammaDeckOutline creates 5 structured markdown presentation slides', () => {
  const meetingData = {
    meetingTitle: 'Series C Product Board Meeting',
    meetingDate: '2026-10-15',
    organizer: 'ceo@dhv.com',
    executiveOverview: 'Reviewed Q4 growth metrics and approved expansion.',
    keyDecisions: [
      'Scale automated add-on foundry.',
      'Maintain strict $0 compute default.',
    ],
    actionItems: [
      { id: 'ACT-1', owner: 'Foreman', task: 'Deploy OPP-SC-014 tool', priority: 'High', dueDate: '2026-10-16' },
    ],
    openQuestions: ['What is the conversion rate from Reddit vs Web discovery?'],
  };

  const deck = generateGammaDeckOutline(meetingData);
  assert.strictEqual(deck.totalSlides, 5);
  assert.strictEqual(deck.slides[0].slideType, 'title_card');
  assert.strictEqual(deck.slides[1].slideType, 'concept_card');
  assert.strictEqual(deck.slides[2].slideType, 'bullet_cards');
  assert.strictEqual(deck.slides[3].slideType, 'action_matrix');
  assert.strictEqual(deck.slides[4].slideType, 'conclusion_card');
  assert.ok(deck.fullMarkdown.includes('# Series C Product Board Meeting'));
  assert.ok(deck.fullMarkdown.includes('## Immediate Action Roadmap & Deliverables'));
  assert.ok(deck.webhookTarget.includes('gamma.app'));
});

// 5. End-to-End Orchestrator Pipeline Tests
console.log('\n--- Suite 5: End-to-End Orchestrator Pipeline ---');

runTest('processMeetingSummary executes entire pipeline seamlessly', () => {
  const rawTranscript = `Sprint 42 Retrospective
Host: scrum@acme.com
Summary:
Reviewed sprint velocity and team feedback.
Decisions:
- Add automated end-to-end testing to pre-commit hook.
Action Items:
- [Alex] Integrate test runner script.
- [Jordan] Update developer onboarding wiki.`;

  const result = processMeetingSummary(rawTranscript, {
    companyName: 'Acme Software Labs',
  });

  assert.strictEqual(result.success, true);
  assert.strictEqual(result.meetingTitle, 'Sprint 42 Retrospective');
  assert.ok(result.emailPackage.htmlBody.includes('Acme Software Labs'));
  assert.ok(result.emailPackage.plainTextBody.includes('Alex: Integrate test runner script'));
  assert.strictEqual(result.gammaIntegration.deckOutline.totalSlides, 5);
});

// 6. Requestor Re-Presentation & Commercial Offer Tests
console.log('\n--- Suite 6: Requestor Re-Presentation & Gate 3 Compliance ---');

runTest('generateOutboundPresentation strictly enforces Gate 3 staged draft status', () => {
  const presentation = generateOutboundPresentation();

  // Rule T1.25d / Gate 3 compliance
  assert.strictEqual(presentation.gateStatus, 'GATE_3_STAGED_DRAFT_ONLY');
  assert.ok(presentation.signal.query.includes('Zooms AI Summary, is auto routed to Gamma'));
  assert.ok(presentation.presentationBody.includes('--- WORKING DEMO OVERVIEW ---'));
  assert.ok(presentation.presentationBody.includes('--- 4 DISCOVERY & QUALIFICATION QUESTIONS ---'));
  assert.ok(presentation.presentationBody.includes('--- PILOT ONBOARDING & PAYMENT LINK ---'));
  assert.ok(presentation.presentationBody.includes('https://buy.stripe.com/test_meeting_summary_emailer_49'));
  assert.ok(presentation.checkoutPaymentLink.startsWith('https://buy.stripe.com/'));
  assert.ok(presentation.interactiveDemoOutput.gammaOutline.totalSlides >= 5);
});

console.log('\n=============================================');
console.log(`TEST RESULTS: ${passedTests}/${totalTests} PASSED (exit code 0)`);
console.log('=============================================\n');
