#!/usr/bin/env node
'use strict';
/**
 * HERMES_VOICE_ENGINE — Enterprise_Core voice handler (ORCH-RECOVERY-UAT-VOICE-CATCHALL-01).
 * Serves the "plumbing" vertical declared in
 * DHV CORP/_Shared/voice_route_contract.json (handler.route = /voice/plumbing),
 * and guarantees that any unmatched path returns real TwiML instead of
 * Express's default HTML error page.
 *
 * This file and its twin (Brains/HERMES_VOICE_ENGINE.js) MUST register the
 * identical route set — voice_route_gate.js's R1 twin-divergence check treats
 * them as one coverage unit and reds out if they diverge.
 */

const express = require('express');

function buildApp() {
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());

  // contract vertical "plumbing" -> handler.route "/voice/plumbing"
  app.post('/voice/plumbing', (req, res) => {
    res.status(200).type('text/xml').send(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="Polly.Joanna-Neural">'
      + 'Thanks for calling. Connecting you with our plumbing specialist now.</Say></Response>'
    );
  });

  // Catch-all — any unmatched path gets real TwiML, never Express's default 404 page.
  // Express 5 requires a named wildcard segment ('/*splat'); bare '*'/'/*' throws at registration.
  app.all('/*splat', (req, res) => {
    res.status(404).type('text/xml').send(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Say>This number is not in service.</Say></Response>'
    );
  });

  // INGEST-VOICE-ACE-DOD-AUDIT-01 hardening: a malformed body (bad JSON/urlencoded
  // payload) on an inbound Twilio webhook makes express.json()/urlencoded() throw
  // BEFORE routing, which without this handler falls through to Express's default
  // HTML error page — breaking the exact "always real TwiML" guarantee this file
  // exists to provide. Must be registered last (4-arg signature = error handler).
  app.use((err, req, res, next) => {
    res.status(400).type('text/xml').send(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, we could not process that request.</Say></Response>'
    );
  });

  return app;
}

if (require.main === module) {
  const app = buildApp();
  const port = process.env.PORT || 3001;
  app.listen(port, () => {
    console.log(`[HERMES_VOICE_ENGINE] listening on :${port}`);
  });
}

module.exports = { buildApp };
