'use strict';

const assert = require('assert');
const { createPortal } = require('./opp_sc_006_tool');

function run() {
  // Tenant white-label config
  const portal = createPortal({
    tenantId: 'acme-lawn',
    brandName: 'Acme Lawn Care',
    crmSource: 'jobber',
  });
  const exported = portal.exportTenantConfig();
  assert.strictEqual(exported.tenantId, 'acme-lawn');
  assert.strictEqual(exported.brandName, 'Acme Lawn Care');
  assert.strictEqual(exported.crmSource, 'jobber');

  // Client lifecycle
  const client = portal.addClient({ id: 'c1', name: 'Jane Doe', email: 'jane@example.com' });
  assert.strictEqual(client.id, 'c1');
  assert.strictEqual(portal.getClient('c1').name, 'Jane Doe');
  assert.strictEqual(portal.getClient('nope'), null);

  // Job scheduling + completion
  const job = portal.scheduleJob({ clientId: 'c1', serviceType: 'mowing', scheduledAt: '2026-10-10' });
  assert.strictEqual(job.status, 'scheduled');
  portal.completeJob(job.id, { summary: 'Mowed front and back yard' });
  assert.strictEqual(portal.jobs.get(job.id).status, 'completed');

  assert.throws(() => portal.scheduleJob({ clientId: 'ghost', serviceType: 'mowing' }));
  assert.throws(() => portal.completeJob('ghost_job'));

  // Invoicing
  const invoice = portal.createInvoice({ clientId: 'c1', jobId: job.id, amountCents: 5000 });
  assert.strictEqual(invoice.status, 'unpaid');
  assert.throws(() => portal.createInvoice({ clientId: 'c1', amountCents: -1 }));
  assert.throws(() => portal.createInvoice({ clientId: 'ghost', amountCents: 100 }));

  // Portal aggregate view before payment
  let view = portal.getClientPortalView('c1');
  assert.strictEqual(view.jobs.length, 1);
  assert.strictEqual(view.invoices.length, 1);
  assert.strictEqual(view.balanceDueCents, 5000);
  assert.strictEqual(view.tenant.brandName, 'Acme Lawn Care');

  // Pay invoice, balance should drop to 0
  portal.markInvoicePaid(invoice.id);
  view = portal.getClientPortalView('c1');
  assert.strictEqual(view.invoices[0].status, 'paid');
  assert.strictEqual(view.balanceDueCents, 0);

  assert.throws(() => portal.markInvoicePaid('ghost_inv'));
  assert.throws(() => portal.getClientPortalView('ghost_client'));

  console.log('OPP-SC-006 unit tests: ALL PASSED');
}

run();
