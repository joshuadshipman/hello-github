'use strict';

const crypto = require('crypto');
const express = require('express');
const twilio = require('twilio');

const router = express.Router();

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function requireHermesApiKey(req, res, next) {
  const expected = process.env.HERMES_API_KEY;
  if (!expected) {
    return res.status(503).json({ error: 'HERMES_API_KEY not configured' });
  }
  const provided = req.get('x-api-key');
  if (!constantTimeEqual(provided, expected)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
}

router.post('/voice/outbound', requireHermesApiKey, async (req, res) => {
  const { to, from, url } = req.body || {};

  if (!to || !from || !url) {
    return res.status(400).json({ error: 'to, from, and url are required' });
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    return res.status(503).json({ error: 'Twilio credentials not configured' });
  }

  const client = twilio(accountSid, authToken);

  try {
    const call = await client.calls.create({
      to,
      from,
      url,
    });
    return res.status(200).json({ sid: call.sid, status: call.status });
  } catch (err) {
    return res.status(502).json({ error: 'Failed to place outbound call' });
  }
});

module.exports = router;