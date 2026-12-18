'use strict';

const assert = require('assert');
const path = require('path');

const tool = require(path.resolve(__dirname, '..', '..', 'scripts', 'opp_sc_041_tool.js'));

function run() {
  const tenant = tool.buildTenantConfig({ tenant: 'clay-agency-demo' });
  assert.strictEqual(tenant.tenant, 'clay-agency-demo');
  assert.strictEqual(tenant.whiteLabel, true);

  assert.strictEqual(tool.normalizeClayLead(null).valid, false);
  assert.strictEqual(tool.normalizeClayLead({ email: 'notanemail', company: 'X' }).reason, 'invalid_email');
  assert.strictEqual(tool.normalizeClayLead({ email: 'a@b.com' }).reason, 'missing_company');

  const out = tool.handoffClayLeads([
    { email: 'lead1@target.co', firstName: 'Jordan', company: 'Target Co', icpScore: 82, signal: 'New VP Ops' },
    { email: 'lead1@target.co', firstName: 'Jordan', company: 'Target Co', icpScore: 82 },
    { email: 'blocked@competitor.com', firstName: 'Eve', company: 'Competitor', icpScore: 95 },
    { email: 'low@tiny.co', firstName: 'Bob', company: 'Tiny Co', icpScore: 25 }
  ], { suppressedDomains: ['competitor.com'], minScore: 70 });

  assert.strictEqual(out.handedOffCount, 1);
  assert.strictEqual(out.rejectedCount, 3);
  assert.strictEqual(out.handedOff[0].email, 'lead1@target.co');
  assert.strictEqual(out.handedOff[0].outboundSendMode, 'GATE_3_STAGED_NO_SEND');
  assert.ok(out.handedOff[0].sequencePayload.body.includes('Jordan'));

  assert.strictEqual(tool.runSelfTest(), true);
  console.log('OPP-SC-041 unit tests: ALL PASSED');
}

run();
