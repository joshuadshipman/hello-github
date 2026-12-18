'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

const {
  evaluateChatHandoff,
  createChatTransferQueue,
  ChatTransferQueue,
  formatNextOpen,
  CHAT_TRANSFER_STRINGS
} = require('../../../src/channels/chat/transfer_queue');
const { createChatRoutes } = require('../../../src/channels/chat/routes');
const { mintChatToken } = require('../../../src/channels/chat/session_token');
const { HandoffQueue } = require('../../../src/handoff/queue');
const { fixedClock } = require('../../../src/contracts/clock');

const TEST_SECRET = 'test_chat_secret_key_1234567890123456';
const TENANT_ORIGIN = 'https://widget.tenant.com';

const SAMPLE_TENANT = Object.freeze({
  tenant_id: 'ten_transfer_01',
  timezone: 'America/Chicago',
  phone_number: '+15551002000',
  transfer_number: '+15551002001',
  after_hours_contact: '+15559998888',
  business_hours: {
    mon: '08:00-17:00',
    tue: '08:00-17:00',
    wed: '08:00-17:00',
    thu: '08:00-17:00',
    fri: '08:00-17:00',
    sat: null,
    sun: null
  }
});

function startServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => server.close(res))
      });
    });
  });
}

describe('Apply Transfer Queues and Business-Hours Rules to Chat (OMNI-CHAT-019)', () => {
  describe('Clean-Room Invariants', () => {
    it('contains zero occurrences of process.env and console.* in transfer_queue.js', () => {
      const srcPath = path.resolve(__dirname, '../../../src/channels/chat/transfer_queue.js');
      const content = fs.readFileSync(srcPath, 'utf8');

      const envMatches = content.match(/process\.env/g) || [];
      assert.equal(envMatches.length, 0, 'transfer_queue.js must contain zero process.env');

      const consoleMatches = content.match(/console\s*\.\s*(log|error|warn|info|debug)/g) || [];
      assert.equal(consoleMatches.length, 0, 'transfer_queue.js must contain zero console.*');
    });

    it('contains zero occurrences of process.env and console.* in routes.js', () => {
      const srcPath = path.resolve(__dirname, '../../../src/channels/chat/routes.js');
      const content = fs.readFileSync(srcPath, 'utf8');

      const envMatches = content.match(/process\.env/g) || [];
      assert.equal(envMatches.length, 0, 'routes.js must contain zero process.env');

      const consoleMatches = content.match(/console\s*\.\s*(log|error|warn|info|debug)/g) || [];
      assert.equal(consoleMatches.length, 0, 'routes.js must contain zero console.*');
    });
  });

  describe('Open Business Hours Routing & Queue Position', () => {
    it('enqueues visitor during open hours, reports queue_position: 1 and estimated wait', async () => {
      // Wednesday at 14:00 CDT (America/Chicago is UTC-5 in March CDT / UTC-6 CST; 2026-03-04 is CST, 14:00 CST = 20:00 UTC)
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_open_01',
          reasonCode: 'HUMAN_REQUEST',
          channel: 'CHAT'
        },
        {
          handoffQueue: queue,
          clock,
          estimatedWaitPerPersonMinutes: 2
        }
      );

      assert.equal(result.open, true);
      assert.equal(result.status, 'QUEUED');
      assert.equal(result.queue_position, 1);
      assert.equal(result.estimated_wait_minutes, 2);
      assert.ok(result.queue_item);
      assert.equal(result.queue_item.conversationId, 'cnv_open_01');
      assert.equal(result.queue_item.state, 'WAITING');
      assert.ok(result.message.includes('number 1 in line'));
      assert.ok(result.message.includes('2 minute(s)'));
      assert.equal(result.action, 'TRANSFER_ENQUEUED');

      // Verify underlying queue reflection
      assert.equal(queue.position({ tenantId: SAMPLE_TENANT.tenant_id }, 'cnv_open_01'), 1);
    });

    it('reports sequential queue positions and wait times for multiple visitors', async () => {
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });
      const deps = { handoffQueue: queue, clock, estimatedWaitPerPersonMinutes: 3 };

      const r1 = await evaluateChatHandoff({ tenant: SAMPLE_TENANT, conversationId: 'cnv_seq_01' }, deps);
      const r2 = await evaluateChatHandoff({ tenant: SAMPLE_TENANT, conversationId: 'cnv_seq_02' }, deps);
      const r3 = await evaluateChatHandoff({ tenant: SAMPLE_TENANT, conversationId: 'cnv_seq_03' }, deps);

      assert.equal(r1.queue_position, 1);
      assert.equal(r1.estimated_wait_minutes, 3);
      assert.ok(r1.message.includes('number 1 in line'));

      assert.equal(r2.queue_position, 2);
      assert.equal(r2.estimated_wait_minutes, 6);
      assert.ok(r2.message.includes('number 2 in line'));

      assert.equal(r3.queue_position, 3);
      assert.equal(r3.estimated_wait_minutes, 9);
      assert.ok(r3.message.includes('number 3 in line'));
    });

    it('idempotently handles repeated handoff calls for the same conversation', async () => {
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });
      const deps = { handoffQueue: queue, clock };

      const first = await evaluateChatHandoff({ tenant: SAMPLE_TENANT, conversationId: 'cnv_idem_01' }, deps);
      const second = await evaluateChatHandoff({ tenant: SAMPLE_TENANT, conversationId: 'cnv_idem_01' }, deps);

      assert.equal(first.queue_position, 1);
      assert.equal(second.queue_position, 1);
      assert.equal(queue.list({ tenantId: SAMPLE_TENANT.tenant_id }).length, 1);
    });

    it('prioritizes higher-priority handoff requests in queue position', async () => {
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });
      const deps = { handoffQueue: queue, clock };

      await evaluateChatHandoff({ tenant: SAMPLE_TENANT, conversationId: 'cnv_p_low', priority: 0 }, deps);
      const high = await evaluateChatHandoff({ tenant: SAMPLE_TENANT, conversationId: 'cnv_p_high', priority: 10 }, deps);

      assert.equal(high.queue_position, 1);
      assert.equal(queue.position({ tenantId: SAMPLE_TENANT.tenant_id }, 'cnv_p_high'), 1);
      assert.equal(queue.position({ tenantId: SAMPLE_TENANT.tenant_id }, 'cnv_p_low'), 2);
    });

    it('supports Spanish localization during open hours', async () => {
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_es_open',
          locale: 'es'
        },
        { handoffQueue: queue, clock }
      );

      assert.equal(result.open, true);
      assert.ok(result.message.includes('Usted es el número 1 en la fila'));
      assert.ok(result.message.includes('Tiempo estimado de espera'));
    });
  });

  describe('Closed Business Hours Routing & Callback Capture (HND-008)', () => {
    it('triggers callback capture and states next open time during weekday evening', async () => {
      // Wednesday at 20:00 Chicago CST -> UTC Thursday 2026-03-05T02:00:00.000Z
      const clock = fixedClock('2026-03-05T02:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_closed_eve',
          reasonCode: 'HUMAN_REQUEST',
          channel: 'CHAT'
        },
        { handoffQueue: queue, clock }
      );

      assert.equal(result.open, false);
      assert.equal(result.status, 'CLOSED');
      assert.equal(result.queue_position, null);
      assert.equal(result.estimated_wait_minutes, null);
      assert.equal(result.callback_offered, true);
      assert.ok(result.next_open_at);
      assert.ok(result.next_open_formatted);

      // Verify message states next open time and prompts for callback number (HND-008 format)
      assert.ok(result.message.includes('Our next open time is'));
      assert.ok(result.message.includes('What is the best phone number to reach you?'));
      assert.equal(result.action, 'CALLBACK_OFFERED');

      // Verify caller was NOT placed into live waiting queue
      assert.equal(queue.position({ tenantId: SAMPLE_TENANT.tenant_id }, 'cnv_closed_eve'), -1);
      assert.equal(queue.list({ tenantId: SAMPLE_TENANT.tenant_id }).length, 0);
    });

    it('triggers callback capture and states next open time during weekend (Saturday)', async () => {
      // Saturday 2026-03-07T20:00:00.000Z (Saturday 14:00 CST in Chicago)
      const clock = fixedClock('2026-03-07T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_closed_weekend',
          channel: 'CHAT'
        },
        { handoffQueue: queue, clock }
      );

      assert.equal(result.open, false);
      assert.equal(result.status, 'CLOSED');
      assert.ok(result.next_open_at);
      // Next open day is Monday 2026-03-09 at 08:00 Chicago time
      assert.ok(result.next_open_formatted.includes('2026-03-'));
      assert.ok(result.message.includes('Our next open time is'));
    });

    it('captures callback details and schedules follow-up task when phone number is provided', async () => {
      const clock = fixedClock('2026-03-05T02:00:00.000Z');
      const createdTasks = [];
      const fakeCreateTask = async (taskPayload) => {
        createdTasks.push(taskPayload);
        return { ok: true, receipt_id: `rec_task_${Date.now()}` };
      };

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_cb_captured',
          callback: {
            number: '+15559876543',
            preferred_time: '2026-03-05 09:30',
            channel: 'VOICE'
          }
        },
        {
          clock,
          createTask: fakeCreateTask
        }
      );

      assert.equal(result.open, false);
      assert.equal(result.action, 'CALLBACK_CAPTURED');
      assert.ok(result.callback_capture);
      assert.equal(result.callback_capture.captured, true);
      assert.equal(result.callback_capture.callback.number, '+15559876543');
      assert.equal(createdTasks.length, 1);
      assert.equal(createdTasks[0].tenantId, SAMPLE_TENANT.tenant_id);
      assert.equal(createdTasks[0].callback.number, '+15559876543');
      assert.ok(result.message.includes('callback number and preferred time'));
    });

    it('captures SMS follow-up preference when channel SMS is specified', async () => {
      const clock = fixedClock('2026-03-05T02:00:00.000Z');
      const createdTasks = [];
      const fakeCreateTask = async (taskPayload) => {
        createdTasks.push(taskPayload);
        return { ok: true, receipt_id: `rec_sms_${Date.now()}` };
      };

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_sms_captured',
          callback: {
            number: '+15551112222',
            channel: 'SMS'
          }
        },
        {
          clock,
          createTask: fakeCreateTask
        }
      );

      assert.equal(result.open, false);
      assert.equal(result.action, 'CALLBACK_CAPTURED');
      assert.ok(result.callback_capture.captured);
    });

    it('rejects invalid phone numbers during callback capture with informative guidance', async () => {
      const clock = fixedClock('2026-03-05T02:00:00.000Z');

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_cb_invalid',
          callback: {
            number: '123' // Invalid
          }
        },
        { clock }
      );

      assert.equal(result.open, false);
      assert.equal(result.action, 'INVALID_PHONE');
      assert.ok(result.message.includes('valid phone number'));
    });

    it('returns after-hours emergency contact when reason code is EMERGENCY', async () => {
      const clock = fixedClock('2026-03-05T02:00:00.000Z');

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_emergency',
          reasonCode: 'EMERGENCY'
        },
        { clock }
      );

      assert.equal(result.open, false);
      assert.equal(result.routing.queue, 'after_hours');
      assert.equal(result.routing.transfer_number, SAMPLE_TENANT.after_hours_contact);
    });

    it('supports Spanish localization during closed hours', async () => {
      const clock = fixedClock('2026-03-05T02:00:00.000Z');

      const result = await evaluateChatHandoff(
        {
          tenant: SAMPLE_TENANT,
          conversationId: 'cnv_es_closed',
          locale: 'es'
        },
        { clock }
      );

      assert.equal(result.open, false);
      assert.ok(result.message.includes('Nuestro próximo horario de atención es'));
      assert.ok(result.message.includes('¿Cuál es el mejor número de teléfono'));
    });
  });

  describe('ChatTransferQueue Service Wrapper', () => {
    it('initializes service, evaluates handoff, tracks positions, and monitors AI paused state', async () => {
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const service = createChatTransferQueue({
        tenant: SAMPLE_TENANT,
        clock,
        estimatedWaitPerPersonMinutes: 2
      });

      assert.ok(service instanceof ChatTransferQueue);
      assert.equal(service.isPaused(SAMPLE_TENANT.tenant_id, 'cnv_svc_01'), false);

      const res = await service.evaluateHandoff({ conversationId: 'cnv_svc_01' });
      assert.equal(res.open, true);
      assert.equal(res.queue_position, 1);

      assert.equal(service.getQueuePosition(SAMPLE_TENANT.tenant_id, 'cnv_svc_01'), 1);
      assert.equal(service.isPaused(SAMPLE_TENANT.tenant_id, 'cnv_svc_01'), true);
    });
  });

  describe('REST Endpoints Integration (POST & GET /chat/transfer, POST /chat/messages)', () => {
    const session = Object.freeze({
      tenantId: SAMPLE_TENANT.tenant_id,
      conversationId: 'cnv_route_999',
      sessionId: 'ses_route_999',
      anonId: 'anon_route_999'
    });
    const validToken = mintChatToken(session, TEST_SECRET, 3600);

    function createTestApp(customDeps = {}) {
      const app = express();
      app.use(express.json());
      app.use((req, res, next) => {
        req.widget_config = {
          allowed_origins: [TENANT_ORIGIN],
          tenant: SAMPLE_TENANT
        };
        next();
      });

      const routes = createChatRoutes({
        tokenSecret: TEST_SECRET,
        tenant: SAMPLE_TENANT,
        ...customDeps
      });

      app.use(routes);
      return app;
    }

    it('rejects POST /chat/transfer without Bearer authorization with 401', async () => {
      const app = createTestApp();
      const { url, close } = await startServer(app);

      try {
        const res = await fetch(`${url}/chat/transfer`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ reason_code: 'HUMAN_REQUEST' })
        });

        assert.equal(res.status, 401);
        const data = await res.json();
        assert.equal(data.error, 'unauthorized');
      } finally {
        await close();
      }
    });

    it('enqueues transfer on POST /chat/transfer during open hours and returns 200', async () => {
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });
      const transferQueue = createChatTransferQueue({ tenant: SAMPLE_TENANT, handoffQueue: queue, clock });

      const app = createTestApp({ transferQueue, clock });
      const { url, close } = await startServer(app);

      try {
        const res = await fetch(`${url}/chat/transfer`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${validToken}`,
            'Content-Type': 'application/json',
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ reason_code: 'HUMAN_REQUEST' })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.open, true);
        assert.equal(data.status, 'QUEUED');
        assert.equal(data.queue_position, 1);
        assert.equal(data.estimated_wait_minutes, 2);

        // Verify status check on GET /chat/transfer
        const statusRes = await fetch(`${url}/chat/transfer`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${validToken}`,
            Origin: TENANT_ORIGIN
          }
        });
        assert.equal(statusRes.status, 200);
        const statusData = await statusRes.json();
        assert.equal(statusData.queue_position, 1);
        assert.equal(statusData.in_queue, true);
        assert.equal(statusData.paused, true);
      } finally {
        await close();
      }
    });

    it('returns closed notice and offers callback on POST /chat/transfer during closed hours', async () => {
      const clock = fixedClock('2026-03-05T02:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });
      const transferQueue = createChatTransferQueue({ tenant: SAMPLE_TENANT, handoffQueue: queue, clock });

      const app = createTestApp({ transferQueue, clock });
      const { url, close } = await startServer(app);

      try {
        const res = await fetch(`${url}/chat/transfer`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${validToken}`,
            'Content-Type': 'application/json',
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({ reason_code: 'HUMAN_REQUEST' })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.open, false);
        assert.equal(data.status, 'CLOSED');
        assert.equal(data.callback_offered, true);
        assert.ok(data.next_open_at);
        assert.ok(data.message.includes('Our next open time is'));
      } finally {
        await close();
      }
    });

    it('captures callback follow-up on POST /chat/transfer/callback during closed hours', async () => {
      const clock = fixedClock('2026-03-05T02:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });
      const createdTasks = [];
      const transferQueue = createChatTransferQueue({
        tenant: SAMPLE_TENANT,
        handoffQueue: queue,
        clock,
        createTask: async (task) => {
          createdTasks.push(task);
          return { ok: true, receipt_id: 'rec_http_cb' };
        }
      });

      const app = createTestApp({ transferQueue, clock });
      const { url, close } = await startServer(app);

      try {
        const res = await fetch(`${url}/chat/transfer/callback`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${validToken}`,
            'Content-Type': 'application/json',
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({
            phone: '+15553334444',
            channel: 'VOICE'
          })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.action, 'CALLBACK_CAPTURED');
        assert.equal(createdTasks.length, 1);
        assert.equal(createdTasks[0].callback.number, '+15553334444');
      } finally {
        await close();
      }
    });

    it('enqueues handoff when handoff: true is passed to POST /chat/messages', async () => {
      const clock = fixedClock('2026-03-04T20:00:00.000Z');
      const queue = new HandoffQueue({ clock: () => clock.iso() });
      const transferQueue = createChatTransferQueue({ tenant: SAMPLE_TENANT, handoffQueue: queue, clock });

      const app = createTestApp({ transferQueue, clock });
      const { url, close } = await startServer(app);

      try {
        const res = await fetch(`${url}/chat/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${validToken}`,
            'Content-Type': 'application/json',
            Origin: TENANT_ORIGIN
          },
          body: JSON.stringify({
            text: 'I need to speak with a representative',
            handoff: true
          })
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.ok(data.handoff);
        assert.equal(data.handoff.open, true);
        assert.equal(data.handoff.queue_position, 1);
        assert.equal(data.messages.length, 1);
        assert.ok(data.messages[0].body.includes('number 1 in line'));
      } finally {
        await close();
      }
    });
  });
});
