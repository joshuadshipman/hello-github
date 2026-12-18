#!/usr/bin/env node
'use strict';
/**
 * Regression test for INGEST-VOICE-ACE-DOD-AUDIT-01.
 * HERMES_VOICE_ENGINE.js (and its Brains twin) must always answer an inbound
 * Twilio voice webhook with real TwiML, never Express's default HTML error
 * page. A malformed request body (bad JSON) previously bypassed the catch-all
 * route and fell through to Express's default error handler. This verifies
 * the error-handling middleware now returns TwiML for both twins.
 */

const http = require('http');
const assert = require('assert');

function postRaw(app, path, rawBody, contentType) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, () => {
      const port = server.address().port;
      const req = http.request(
        { port, method: 'POST', path, headers: { 'Content-Type': contentType } },
        res => {
          let body = '';
          res.on('data', d => { body += d; });
          res.on('end', () => {
            server.close();
            resolve({ status: res.statusCode, contentType: res.headers['content-type'], body });
          });
        }
      );
      req.on('error', reject);
      req.write(rawBody);
      req.end();
    });
  });
}

async function run() {
  const twins = [
    { name: 'root', mod: require('./HERMES_VOICE_ENGINE.js') },
    { name: 'Brains', mod: require('./Brains/HERMES_VOICE_ENGINE.js') }
  ];

  let passed = 0;
  for (const { name, mod } of twins) {
    const app = mod.buildApp();
    const res = await postRaw(app, '/voice/plumbing', '{not valid json', 'application/json');

    assert.strictEqual(res.status, 400, `[${name}] expected 400, got ${res.status}`);
    assert.ok(
      res.contentType && res.contentType.includes('text/xml'),
      `[${name}] expected text/xml content-type on malformed body, got ${res.contentType}`
    );
    assert.ok(
      res.body.startsWith('<?xml'),
      `[${name}] expected real TwiML body on malformed request, got: ${res.body.slice(0, 120)}`
    );
    assert.ok(
      !res.body.includes('<!DOCTYPE html>'),
      `[${name}] malformed body must never leak Express's default HTML error page`
    );
    console.log(`PASS [${name}]: malformed body returns TwiML, not Express's default HTML error page`);
    passed += 1;
  }

  console.log(`\n${passed}/${twins.length} twins passed.`);
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
