#!/usr/bin/env node
'use strict';
// Unit tests for OPP-SC-056 Global Payment Gateway Advisor. Executes the real module (no regex-only asserts).
const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const tool = require('./opp_sc_056_tool.js');

let n = 0;
const t = (name, fn) => { fn(); n += 1; console.log(`ok ${n} - ${name}`); };

t('built-in self-test passes', () => assert.strictEqual(tool.runSelfTest().ok, true));

t('rejects bad country codes', () => {
  for (const bad of ['', 'USA', '1N', null, undefined, 'Brazil']) {
    const r = tool.adviseGateways({ country: bad });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.error, 'INVALID_COUNTRY_CODE');
  }
});

t('Brazil (Stripe core list) includes Stripe', () => {
  const r = tool.adviseGateways({ country: 'BR' });
  assert.ok(r.ok && r.ranked.some((g) => g.id === 'stripe'));
});

t('Pakistan without entity: MoR top pick, no Stripe, no regional rails', () => {
  const r = tool.adviseGateways({ country: 'PK' });
  assert.ok(['paddle', 'lemonsqueezy', 'polar'].includes(r.topPick));
  assert.ok(!r.ranked.some((g) => ['stripe', 'razorpay', 'paystack', 'flutterwave', 'mollie'].includes(g.id)));
  assert.ok(r.strategy[0].includes('Merchant-of-Record'));
});

t('Kenya gets Paystack and Flutterwave plus regional strategy line', () => {
  const r = tool.adviseGateways({ country: 'KE' });
  assert.ok(r.ranked.some((g) => g.id === 'paystack') && r.ranked.some((g) => g.id === 'flutterwave'));
  assert.ok(r.strategy.some((s) => s.includes('regional processor')));
});

t('GB gets Mollie; every result carries disclaimer and positive scores', () => {
  const r = tool.adviseGateways({ country: 'gb' });
  assert.ok(r.ranked.some((g) => g.id === 'mollie'));
  assert.ok(r.ranked.every((g) => g.score > 0 && g.verifyBeforeUse === true));
  assert.ok(/not legal or tax advice/.test(r.disclaimer));
});

t('ranking deterministic across calls', () => {
  const a = tool.adviseGateways({ country: 'IN', hasEuCustomers: true });
  const b = tool.adviseGateways({ country: 'IN', hasEuCustomers: true });
  assert.deepStrictEqual(a, b);
});

t('tenant config ignores junk overrides', () => {
  const c = tool.resolveTenantConfig({ tenantId: 42, brandName: '   ', palette: 'x' });
  assert.strictEqual(c.tenantId, 'agentangel-series-c-payment-advisor');
  assert.strictEqual(c.brandName, 'AgentAngel.io');
  assert.strictEqual(c.palette.midnight, '#0F1E4A');
});

t('download artifact sha256 integrity + tenant branding', () => {
  const a = tool.buildDownloadArtifact({ country: 'NG' }, { tenantId: 'acme', brandName: 'Acme Pay' });
  assert.strictEqual(crypto.createHash('sha256').update(a.content).digest('hex'), a.sha256);
  const p = JSON.parse(a.content);
  assert.strictEqual(p.tenant.brandName, 'Acme Pay');
  assert.strictEqual(p.advice.country, 'NG');
  assert.ok(a.filename.startsWith('acme-'));
});

t('outreach is Gate-3 staged, never sent, uses tenant payment link', () => {
  const o = tool.buildGate3StagedOutreach({ channel: 'HN thread' }, { paymentLinkRef: 'https://example.test/pay' });
  assert.strictEqual(o.sent, false);
  assert.strictEqual(o.requiresCeoApproval, true);
  assert.strictEqual(o.channel, 'HN thread');
  assert.ok(o.messageDraft.includes('https://example.test/pay'));
});

t('CLI advise exits 0 with JSON; invalid exits 2', () => {
  const file = path.join(__dirname, 'opp_sc_056_tool.js');
  const out = execFileSync(process.execPath, [file, 'advise', 'IN', '--eu-customers'], { encoding: 'utf8' });
  const j = JSON.parse(out);
  assert.ok(j.ok && j.country === 'IN' && j.profile.hasEuCustomers === true);
  let code = 0;
  try { execFileSync(process.execPath, [file, 'advise', 'XYZ'], { stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.strictEqual(code, 2);
});

console.log(`[PASS] OPP-SC-056 unit tests: ${n}/${n}`);
