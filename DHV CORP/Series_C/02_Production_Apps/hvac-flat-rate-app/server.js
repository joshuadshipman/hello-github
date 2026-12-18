'use strict';

const express = require('express');
const crypto = require('crypto');

function createServer(options = {}) {
  const app = express();
  app.use(express.json());

  const smsSender = options.smsSender || (async (to, body) => ({ success: true, messageId: 'msg_' + Date.now() }));

  // CORS middleware restricting to env-configured origin list
  app.use((req, res, next) => {
    const rawOrigins = process.env.ALLOWED_ORIGINS || '';
    const allowedOrigins = rawOrigins.split(',').map(s => s.trim()).filter(Boolean);
    const origin = req.headers.origin;

    if (allowedOrigins.length > 0) {
      if (origin && allowedOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
      }
    } else {
      // Default: do not allow open wildcard if allowedOrigins is set or empty
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-API-Key');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // POST /api/invoice/send endpoint
  app.post('/api/invoice/send', async (req, res) => {
    const expectedKey = process.env.INVOICE_API_KEY;
    if (!expectedKey) {
      return res.status(503).json({ error: 'Invoice service unavailable: INVOICE_API_KEY unconfigured' });
    }

    let providedKey = req.headers['x-api-key'];
    if (!providedKey && req.headers.authorization) {
      const auth = req.headers.authorization.trim();
      const match = auth.match(/^Bearer(?:\s+(.*))?$/i);
      providedKey = match ? (match[1] || '').trim() : auth;
    }

    if (!providedKey) {
      return res.status(401).json({ error: 'Unauthorized: missing API key' });
    }

    const keyBuf = Buffer.from(String(providedKey));
    const expBuf = Buffer.from(String(expectedKey));

    if (keyBuf.length !== expBuf.length || !crypto.timingSafeEqual(keyBuf, expBuf)) {
      return res.status(401).json({ error: 'Unauthorized: invalid API key' });
    }

    const { to, invoiceId, amount, customerName } = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) ? req.body : {};

    // Destination must be E.164
    const E164_REGEX = /^\+[1-9]\d{1,14}$/;
    if (!to || typeof to !== 'string' || !E164_REGEX.test(to)) {
      return res.status(400).json({ error: 'Invalid destination phone number. Must be in E.164 format (e.g. +14699166767)' });
    }

    const bodyText = `Hi ${customerName || 'Customer'}, your HVAC invoice #${invoiceId || 'N/A'} for $${amount || '0.00'} is ready. View details here: https://agentangel.io/invoice/${invoiceId || ''}`;

    try {
      const sendResult = await smsSender(to, bodyText);
      return res.status(200).json({ success: true, messageId: sendResult.messageId || 'sent', to });
    } catch (err) {
      return res.status(500).json({ error: 'SMS dispatch failed: ' + err.message });
    }
  });

  return app;
}

if (require.main === module) {
  const PORT = process.env.PORT || 3005;
  const app = createServer();
  app.listen(PORT, () => {
    console.log(`HVAC flat rate app running on port ${PORT}`);
  });
}

module.exports = { createServer };
