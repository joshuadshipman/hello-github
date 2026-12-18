'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  LiveEmailAdapter,
  OmniError,
  isNonCustomerRecipient,
  DEFAULT_SANDBOX_DOMAINS,
} = require('../../../src/channels/email/live_email_adapter');

const {
  EmailSender,
  ConsentStore,
  IdempotencyStore,
  EventLog,
} = require('../../../src/channels/email/outbound');

/**
 * Creates a mock Response object suitable for fetchImpl.
 */
function createMockResponse(options = {}) {
  const status = options.status || 200;
  const statusText = options.statusText || (status === 200 ? 'OK' : 'Error');
  const headersMap = new Map();
  if (options.headers) {
    for (const [k, v] of Object.entries(options.headers)) {
      headersMap.set(k.toLowerCase(), v);
    }
  }

  const bodyData = options.body !== undefined ? options.body : { id: 'mock-msg-default' };
  const bodyText = typeof bodyData === 'string' ? bodyData : JSON.stringify(bodyData);

  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    headers: {
      get(headerName) {
        return headersMap.get(headerName.toLowerCase()) || null;
      },
    },
    async text() {
      return bodyText;
    },
    async json() {
      if (typeof bodyData === 'string') {
        return JSON.parse(bodyData);
      }
      return bodyData;
    },
  };
}

describe('LiveEmailAdapter (OMNI-EML-004)', () => {
  describe('Helper: isNonCustomerRecipient', () => {
    it('returns true for default sandbox domains (example.com, agentangel.io, test.invalid)', () => {
      assert.equal(isNonCustomerRecipient('qa@example.com'), true);
      assert.equal(isNonCustomerRecipient('Tester <qa-sandbox@example.org>'), true);
      assert.equal(isNonCustomerRecipient('dispatch@agentangel.io'), true);
      assert.equal(isNonCustomerRecipient('sub.domain@example.net'), true);
      assert.equal(isNonCustomerRecipient('bot@test.invalid'), true);
      assert.equal(isNonCustomerRecipient('sink@mailinator.com'), true);
    });

    it('returns false for commercial/customer domains', () => {
      assert.equal(isNonCustomerRecipient('customer@gmail.com'), false);
      assert.equal(isNonCustomerRecipient('claimant@yahoo.com'), false);
      assert.equal(isNonCustomerRecipient('ceo@acmecorp.com'), false);
      assert.equal(isNonCustomerRecipient('billing@carrierpartner.net'), false);
    });

    it('respects explicit allowed recipients and custom domains', () => {
      const allowedRecipients = ['special-vip@client.com'];
      const allowedDomains = ['internal-test.local'];
      assert.equal(isNonCustomerRecipient('special-vip@client.com', allowedDomains, allowedRecipients), true);
      assert.equal(isNonCustomerRecipient('any@internal-test.local', allowedDomains, allowedRecipients), true);
      assert.equal(isNonCustomerRecipient('other@client.com', allowedDomains, allowedRecipients), false);
    });

    it('handles malformed or empty inputs gracefully', () => {
      assert.equal(isNonCustomerRecipient(''), false);
      assert.equal(isNonCustomerRecipient(null), false);
      assert.equal(isNonCustomerRecipient('not-an-email'), false);
    });
  });

  describe('Configuration & Initialization', () => {
    it('initializes with default Resend provider and base URL', () => {
      const adapter = new LiveEmailAdapter({
        apiKey: 're_test_key_123',
        fetchImpl: async () => createMockResponse(),
      });
      assert.equal(adapter.provider, 'resend');
      assert.equal(adapter.baseUrl, 'https://api.resend.com');
      assert.equal(adapter.apiKey, 're_test_key_123');
    });

    it('initializes with Postmark provider and postmark base URL', () => {
      const adapter = new LiveEmailAdapter({
        provider: 'postmark',
        apiKey: 'postmark_token_456',
        fetchImpl: async () => createMockResponse(),
      });
      assert.equal(adapter.provider, 'postmark');
      assert.equal(adapter.baseUrl, 'https://api.postmarkapp.com');
    });

    it('throws CONFIG_ERROR on unsupported provider', () => {
      assert.throws(
        () => {
          new LiveEmailAdapter({
            provider: 'sendgrid_unsupported',
            apiKey: 'key',
            fetchImpl: async () => createMockResponse(),
          });
        },
        (err) => err instanceof OmniError && err.code === 'CONFIG_ERROR'
      );
    });

    it('throws CONFIG_ERROR when fetchImpl is not a function', () => {
      assert.throws(
        () => {
          new LiveEmailAdapter({
            apiKey: 'key',
            fetchImpl: 'not-a-func',
          });
        },
        (err) => err instanceof OmniError && err.code === 'CONFIG_ERROR'
      );
    });
  });

  describe('Payload Validation', () => {
    const adapter = new LiveEmailAdapter({
      apiKey: 'test-key',
      fetchImpl: async () => createMockResponse(),
    });

    it('rejects null or non-object messages', async () => {
      await assert.rejects(
        () => adapter.send(null),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
    });

    it('rejects empty or missing recipient (to)', async () => {
      await assert.rejects(
        () => adapter.send({ from: 'sender@example.com', subject: 'Subj', text: 'Text' }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
      await assert.rejects(
        () => adapter.send({ to: '', from: 'sender@example.com', subject: 'Subj', text: 'Text' }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
      await assert.rejects(
        () => adapter.send({ to: [], from: 'sender@example.com', subject: 'Subj', text: 'Text' }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
    });

    it('rejects invalid recipient email addresses', async () => {
      await assert.rejects(
        () => adapter.send({ to: 'invalid-email', from: 'sender@example.com', subject: 'Subj', text: 'Text' }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
    });

    it('rejects missing or invalid sender (from)', async () => {
      await assert.rejects(
        () => adapter.send({ to: 'user@example.com', from: '', subject: 'Subj', text: 'Text' }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
      await assert.rejects(
        () => adapter.send({ to: 'user@example.com', from: 'not-email', subject: 'Subj', text: 'Text' }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
    });

    it('rejects missing subject or subject with carriage return / line break (CRLF injection prevention)', async () => {
      await assert.rejects(
        () => adapter.send({ to: 'user@example.com', from: 'sender@example.com', subject: '', text: 'Text' }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
      await assert.rejects(
        () => adapter.send({
          to: 'user@example.com',
          from: 'sender@example.com',
          subject: 'Header\nInjected-Header: evil',
          text: 'Text',
        }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
      await assert.rejects(
        () => adapter.send({
          to: 'user@example.com',
          from: 'sender@example.com',
          subject: 'Header\r\nBcc: evil@attacker.com',
          text: 'Text',
        }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
    });

    it('rejects non-string message text', async () => {
      await assert.rejects(
        () => adapter.send({ to: 'user@example.com', from: 'sender@example.com', subject: 'Subj', text: 123 }),
        (err) => err instanceof OmniError && err.code === 'VALIDATION_FAILED'
      );
    });
  });

  describe('Sandbox Verification & Non-Customer Gate', () => {
    it('allows sandbox send when recipient belongs to a non-customer test domain', async () => {
      let capturedRequest = null;
      const adapter = new LiveEmailAdapter({
        apiKey: 'test-key',
        isSandbox: true,
        fetchImpl: async (url, options) => {
          capturedRequest = { url, options };
          return createMockResponse({ body: { id: 'sbx-resend-ref-001' } });
        },
      });

      const res = await adapter.send({
        to: 'qa-tester@example.com',
        from: 'system@agentangel.io',
        subject: 'Sandbox Notification',
        text: 'This is a sandbox test email.',
      });

      assert.equal(res.status, 'sent');
      assert.equal(res.providerRef, 'sbx-resend-ref-001');
      assert.ok(capturedRequest);
    });

    it('strictly blocks sandbox send when recipient is a real customer address (SANDBOX_VIOLATION)', async () => {
      let callCount = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'test-key',
        isSandbox: true,
        fetchImpl: async () => {
          callCount += 1;
          return createMockResponse();
        },
      });

      await assert.rejects(
        () => adapter.send({
          to: 'real-paying-customer@gmail.com',
          from: 'system@agentangel.io',
          subject: 'Hello Customer',
          text: 'Welcome to production.',
        }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, 'SANDBOX_VIOLATION');
          assert.match(err.message, /Sandbox mode blocked delivery to real customer recipient/);
          return true;
        }
      );

      // Verify network fetch was never invoked
      assert.equal(callCount, 0);
    });

    it('allows real customer recipient when sandbox mode is explicitly disabled', async () => {
      let capturedBody = null;
      const adapter = new LiveEmailAdapter({
        apiKey: 'prod-key',
        isSandbox: false,
        fetchImpl: async (url, options) => {
          capturedBody = JSON.parse(options.body);
          return createMockResponse({ body: { id: 'prod-resend-ref-999' } });
        },
      });

      const res = await adapter.send({
        to: 'real-customer@corp.com',
        from: 'support@agentangel.io',
        subject: 'Real production message',
        text: 'Production email body.',
      });

      assert.equal(res.status, 'sent');
      assert.equal(res.providerRef, 'prod-resend-ref-999');
      assert.deepEqual(capturedBody.to, ['real-customer@corp.com']);
    });
  });

  describe('REST Formats: Resend & Postmark', () => {
    it('formats Resend REST requests with Authorization Bearer header, JSON payload, and threading headers', async () => {
      let capturedUrl = null;
      let capturedHeaders = null;
      let capturedBody = null;

      const adapter = new LiveEmailAdapter({
        provider: 'resend',
        apiKey: 're_live_sec_123',
        fetchImpl: async (url, opts) => {
          capturedUrl = url;
          capturedHeaders = opts.headers;
          capturedBody = JSON.parse(opts.body);
          return createMockResponse({
            body: { id: 're_49a3999c0ce14ea6ab68afcd6dc2e794' },
          });
        },
      });

      const result = await adapter.send({
        to: ['operator@example.com', 'admin@example.org'],
        from: 'no-reply@agentangel.io',
        subject: 'Thread Update',
        text: 'Here is the thread reply.',
        html: '<p>Here is the thread reply.</p>',
        inReplyTo: '<msg-parent-001@example.com>',
        references: ['<msg-root-000@example.com>', '<msg-parent-001@example.com>'],
      });

      assert.equal(capturedUrl, 'https://api.resend.com/emails');
      assert.equal(capturedHeaders['Authorization'], 'Bearer re_live_sec_123');
      assert.equal(capturedHeaders['Content-Type'], 'application/json');

      assert.deepEqual(capturedBody.to, ['operator@example.com', 'admin@example.org']);
      assert.equal(capturedBody.from, 'no-reply@agentangel.io');
      assert.equal(capturedBody.subject, 'Thread Update');
      assert.equal(capturedBody.text, 'Here is the thread reply.');
      assert.equal(capturedBody.html, '<p>Here is the thread reply.</p>');
      assert.equal(capturedBody.headers['In-Reply-To'], '<msg-parent-001@example.com>');
      assert.equal(
        capturedBody.headers['References'],
        '<msg-root-000@example.com> <msg-parent-001@example.com>'
      );

      assert.equal(result.providerRef, 're_49a3999c0ce14ea6ab68afcd6dc2e794');
      assert.equal(result.provider, 'resend');
      assert.equal(result.status, 'sent');
    });

    it('formats Postmark REST requests with X-Postmark-Server-Token header and Headers array', async () => {
      let capturedUrl = null;
      let capturedHeaders = null;
      let capturedBody = null;

      const adapter = new LiveEmailAdapter({
        provider: 'postmark',
        apiKey: 'pm_server_token_789',
        fetchImpl: async (url, opts) => {
          capturedUrl = url;
          capturedHeaders = opts.headers;
          capturedBody = JSON.parse(opts.body);
          return createMockResponse({
            body: {
              MessageID: 'pm-b7bc2f4a-e38e-4336-ae5d-e696e447f357',
              ErrorCode: 0,
              Message: 'OK',
            },
          });
        },
      });

      const result = await adapter.send({
        to: ['agent@example.com'],
        from: 'alerts@agentangel.io',
        subject: 'Postmark Alert',
        text: 'Postmark message text.',
        inReplyTo: '<inquiry-101@example.com>',
      });

      assert.equal(capturedUrl, 'https://api.postmarkapp.com/email');
      assert.equal(capturedHeaders['X-Postmark-Server-Token'], 'pm_server_token_789');
      assert.equal(capturedHeaders['Content-Type'], 'application/json');

      assert.equal(capturedBody.To, 'agent@example.com');
      assert.equal(capturedBody.From, 'alerts@agentangel.io');
      assert.equal(capturedBody.Subject, 'Postmark Alert');
      assert.equal(capturedBody.TextBody, 'Postmark message text.');
      assert.deepEqual(capturedBody.Headers, [
        { Name: 'In-Reply-To', Value: '<inquiry-101@example.com>' },
      ]);

      assert.equal(result.providerRef, 'pm-b7bc2f4a-e38e-4336-ae5d-e696e447f357');
      assert.equal(result.provider, 'postmark');
      assert.equal(result.status, 'sent');
    });
  });

  describe('Authentication Failure (401/403) Handling', () => {
    it('throws AUTH_FAILED on HTTP 401 and DOES NOT retry (single call)', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'invalid-token',
        retryDelayMs: 0,
        fetchImpl: async () => {
          calls += 1;
          return createMockResponse({
            status: 401,
            statusText: 'Unauthorized',
            body: { message: 'Invalid API key provided' },
          });
        },
      });

      await assert.rejects(
        () => adapter.send({
          to: 'test@example.com',
          from: 'sender@example.com',
          subject: 'Test',
          text: 'Hello',
        }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, 'AUTH_FAILED');
          assert.match(err.message, /HTTP 401/);
          return true;
        }
      );

      assert.equal(calls, 1, '401 Unauthorized must abort immediately without retrying');
    });

    it('throws AUTH_FAILED on HTTP 403 and DOES NOT retry (single call)', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'restricted-token',
        retryDelayMs: 0,
        fetchImpl: async () => {
          calls += 1;
          return createMockResponse({
            status: 403,
            statusText: 'Forbidden',
            body: { message: 'Domain not verified for sending' },
          });
        },
      });

      await assert.rejects(
        () => adapter.send({
          to: 'test@example.com',
          from: 'sender@example.com',
          subject: 'Test',
          text: 'Hello',
        }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, 'AUTH_FAILED');
          assert.match(err.message, /HTTP 403/);
          return true;
        }
      );

      assert.equal(calls, 1, '403 Forbidden must abort immediately without retrying');
    });

    it('throws AUTH_FAILED immediately when apiKey is missing', async () => {
      const adapter = new LiveEmailAdapter({
        apiKey: '',
        fetchImpl: async () => createMockResponse(),
      });

      await assert.rejects(
        () => adapter.send({
          to: 'test@example.com',
          from: 'sender@example.com',
          subject: 'Test',
          text: 'Hello',
        }),
        (err) => err instanceof OmniError && err.code === 'AUTH_FAILED'
      );
    });
  });

  describe('Client Error (400/422) Handling', () => {
    it('throws CLIENT_ERROR on HTTP 422 unprocessable entity without retrying', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'valid-key',
        retryDelayMs: 0,
        fetchImpl: async () => {
          calls += 1;
          return createMockResponse({
            status: 422,
            statusText: 'Unprocessable Entity',
            body: { message: 'From domain sender.com does not match verified records' },
          });
        },
      });

      await assert.rejects(
        () => adapter.send({
          to: 'test@example.com',
          from: 'sender@sender.com',
          subject: 'Test',
          text: 'Hello',
        }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, 'CLIENT_ERROR');
          assert.match(err.message, /HTTP 422/);
          return true;
        }
      );

      assert.equal(calls, 1);
    });
  });

  describe('Retryable Errors (429 Rate Limits, 5xx Server Errors, Network Failures)', () => {
    it('retries on HTTP 429 and succeeds once rate limit clears', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'valid-key',
        maxRetries: 3,
        retryDelayMs: 1,
        fetchImpl: async () => {
          calls += 1;
          if (calls <= 2) {
            return createMockResponse({
              status: 429,
              statusText: 'Too Many Requests',
              headers: { 'Retry-After': '0' },
              body: { message: 'Rate limit exceeded' },
            });
          }
          return createMockResponse({ body: { id: 'recovered-rate-limit-msg' } });
        },
      });

      const res = await adapter.send({
        to: 'test@example.com',
        from: 'sender@example.com',
        subject: 'Rate Limit Retry Test',
        text: 'Testing retry backoff',
      });

      assert.equal(calls, 3);
      assert.equal(res.providerRef, 'recovered-rate-limit-msg');
      assert.equal(res.status, 'sent');
    });

    it('exhausts max retries on persistent HTTP 429 and throws RATE_LIMITED', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'valid-key',
        maxRetries: 2,
        retryDelayMs: 1,
        fetchImpl: async () => {
          calls += 1;
          return createMockResponse({
            status: 429,
            statusText: 'Too Many Requests',
            body: { message: 'Rate limit exceeded' },
          });
        },
      });

      await assert.rejects(
        () => adapter.send({
          to: 'test@example.com',
          from: 'sender@example.com',
          subject: 'Rate Limit Exhaustion',
          text: 'Body',
        }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, 'RATE_LIMITED');
          assert.match(err.message, /rate limit exceeded \(HTTP 429\) after 3 attempts/);
          return true;
        }
      );

      assert.equal(calls, 3); // initial attempt (1) + 2 retries = 3
    });

    it('retries on HTTP 500 server error and recovers on subsequent attempt', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'valid-key',
        maxRetries: 3,
        retryDelayMs: 1,
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) {
            return createMockResponse({
              status: 503,
              statusText: 'Service Unavailable',
              body: 'Down for maintenance',
            });
          }
          return createMockResponse({ body: { id: 'recovered-server-error-msg' } });
        },
      });

      const res = await adapter.send({
        to: 'test@example.com',
        from: 'sender@example.com',
        subject: 'Server Error Test',
        text: 'Testing 500 recovery',
      });

      assert.equal(calls, 2);
      assert.equal(res.providerRef, 'recovered-server-error-msg');
    });

    it('exhausts max retries on continuous HTTP 500 and throws PROVIDER_ERROR', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'valid-key',
        maxRetries: 2,
        retryDelayMs: 1,
        fetchImpl: async () => {
          calls += 1;
          return createMockResponse({
            status: 500,
            statusText: 'Internal Server Error',
            body: { message: 'Database down' },
          });
        },
      });

      await assert.rejects(
        () => adapter.send({
          to: 'test@example.com',
          from: 'sender@example.com',
          subject: '500 Exhaustion',
          text: 'Body',
        }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, 'PROVIDER_ERROR');
          assert.match(err.message, /server error \(HTTP 500\)/);
          return true;
        }
      );

      assert.equal(calls, 3);
    });

    it('retries on network exceptions (fetch rejection) and throws NETWORK_ERROR if exhausted', async () => {
      let calls = 0;
      const adapter = new LiveEmailAdapter({
        apiKey: 'valid-key',
        maxRetries: 2,
        retryDelayMs: 1,
        fetchImpl: async () => {
          calls += 1;
          throw new Error('ECONNRESET: socket hang up');
        },
      });

      await assert.rejects(
        () => adapter.send({
          to: 'test@example.com',
          from: 'sender@example.com',
          subject: 'Network Failure Test',
          text: 'Body',
        }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, 'NETWORK_ERROR');
          assert.match(err.message, /ECONNRESET/);
          return true;
        }
      );

      assert.equal(calls, 3);
    });
  });

  describe('Integration with EmailSender pipeline (outbound.js)', () => {
    it('integrates seamlessly with EmailSender consent, idempotency, and event logging', async () => {
      const consent = new ConsentStore({
        'user@example.com::support': 'GRANTED',
      });
      const idempotency = new IdempotencyStore();
      const events = new EventLog();

      const liveAdapter = new LiveEmailAdapter({
        apiKey: 'integration-key',
        provider: 'resend',
        isSandbox: true,
        fetchImpl: async (url, opts) => {
          return createMockResponse({
            body: { id: 're_integ_pipeline_uuid_001' },
          });
        },
      });

      const sender = new EmailSender({
        port: liveAdapter,
        consent,
        idempotency,
        events,
      });

      const sendResult = await sender.send({
        to: 'user@example.com',
        from: 'support@agentangel.io',
        subject: 'Ticket #404 Resolved',
        text: 'Your issue has been resolved successfully.',
        purpose: 'support',
        idempotencyKey: 'idem-ticket-404',
      });

      assert.equal(sendResult.status, 'sent');
      assert.equal(sendResult.providerRef, 're_integ_pipeline_uuid_001');

      // Verify event was appended
      const loggedEvents = events.events;
      assert.equal(loggedEvents.length, 1);
      assert.equal(loggedEvents[0].type, 'message.sent');
      assert.equal(loggedEvents[0].providerRef, 're_integ_pipeline_uuid_001');

      // Verify idempotency cache
      const cached = await sender.send({
        to: 'user@example.com',
        from: 'support@agentangel.io',
        subject: 'Ticket #404 Resolved',
        text: 'Your issue has been resolved successfully.',
        purpose: 'support',
        idempotencyKey: 'idem-ticket-404',
      });
      assert.equal(cached.status, 'sent');
      assert.equal(cached.providerRef, 're_integ_pipeline_uuid_001');
      assert.equal(events.events.length, 1, 'Duplicate send must be served idempotently');
    });
  });

  describe('DoD Requirement: Sandbox Verification Receipt', () => {
    it('executes a verified sandbox send with a non-customer recipient returning provider reference', async () => {
      const adapter = new LiveEmailAdapter({
        apiKey: 'resend-sandbox-token-dod',
        provider: 'resend',
        isSandbox: true,
        fetchImpl: async (url, options) => {
          assert.equal(options.method, 'POST');
          const payload = JSON.parse(options.body);
          assert.equal(payload.to[0], 'qa-sandbox-recipient@example.com');
          assert.equal(isNonCustomerRecipient(payload.to[0]), true, 'Recipient must be non-customer');

          return createMockResponse({
            body: { id: 'sandbox-ref-dod-verified-2026-10-06' },
          });
        },
      });

      const outcome = await adapter.send({
        to: 'qa-sandbox-recipient@example.com',
        from: 'outbound-engine@agentangel.io',
        subject: 'OMNI-EML-004 Sandbox Deliverability Check',
        text: 'Verified non-customer sandbox recipient dispatch.',
      });

      assert.equal(outcome.status, 'sent');
      assert.equal(outcome.providerRef, 'sandbox-ref-dod-verified-2026-10-06');
      assert.equal(outcome.provider, 'resend');
    });
  });
});
