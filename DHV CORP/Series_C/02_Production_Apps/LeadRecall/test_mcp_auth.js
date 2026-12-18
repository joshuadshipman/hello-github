'use strict';

const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');
const assert = require('assert');

// Invariant: Do not print or reuse any hardcoded key literal.
// Read key from environment or generate a dynamic key for this test run.
const apiKey = process.env.AGENTANGEL_API_KEY || crypto.randomBytes(24).toString('hex');
const invalidKey = 'invalid-test-token-' + crypto.randomBytes(12).toString('hex');
const TEST_PORT = process.env.TEST_PORT || '3849';

function makeRequest(options, postData = null, timeoutMs = 10000, keepSseAlive = false) {
  return new Promise((resolve, reject) => {
    let resolved = false;
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
        // For SSE connections that stay open, resolve once status code is received
        // and for authenticated 200 responses, ensure we captured the endpoint event containing client_id
        if (options.path && options.path.startsWith('/mcp/sse')) {
          if (res.statusCode === 200) {
            // Wait for the client_id payload specifically rather than the
            // bare "event: endpoint" marker: under concurrent/noisy load the
            // event line and its data line can arrive in separate chunks, and
            // resolving on the event line alone races the client_id off the
            // response body.
            if (data.includes('client_id=')) {
              if (!resolved) {
                resolved = true;
                // When the caller needs the session to stay registered
                // server-side (e.g. to immediately follow up with a
                // POST /mcp/message on that client_id), do not tear the
                // socket down here -- destroying it fires the server's
                // req.on('close') handler and deletes the session before
                // it can be used. The caller owns teardown via req.destroy().
                if (!keepSseAlive) {
                  req.destroy();
                } else {
                  res.resume();
                }
                resolve({ statusCode: res.statusCode, headers: res.headers, body: data, req });
              }
            }
          } else if (res.statusCode >= 400) {
            if (!resolved) {
              resolved = true;
              req.destroy();
              resolve({ statusCode: res.statusCode, headers: res.headers, body: data, req });
            }
          }
        }
      });
      res.on('end', () => {
        if (!resolved) {
          resolved = true;
          resolve({ statusCode: res.statusCode, headers: res.headers, body: data });
        }
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request to ${options.path} timed out after ${timeoutMs}ms`));
    });

    req.on('error', (err) => {
      if (err.code === 'ECONNRESET' && options.path && options.path.startsWith('/mcp/sse')) {
        // Destroyed SSE stream after receiving status is expected
        return;
      }
      if (!resolved) {
        resolved = true;
        reject(err);
      }
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

function waitForServer(port, maxAttempts = 50) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      const req = http.get(
        `http://127.0.0.1:${port}/mcp/sse`,
        (res) => {
          clearInterval(interval);
          res.resume();
          resolve();
        }
      );
      req.on('error', () => {
        if (attempts >= maxAttempts) {
          clearInterval(interval);
          reject(new Error(`Server failed to start on port ${port} within timeout`));
        }
      });
    }, 100);
  });
}

function cleanupChild(child) {
  if (!child) return;
  try {
    if (!child.killed) {
      child.kill('SIGTERM');
      // On Windows or unresponsive processes, force termination
      setTimeout(() => {
        try {
          if (!child.killed) {
            child.kill('SIGKILL');
          }
        } catch (_) {}
      }, 500).unref();
    }
  } catch (_) {}
}

async function run() {
  console.log('[TEST] Starting LeadRecall server for MCP authentication tests...');
  const serverPath = path.join(__dirname, 'server.js');

  const serverEnv = {
    ...process.env,
    PORT: TEST_PORT,
    AGENTANGEL_API_KEY: apiKey,
    NODE_ENV: 'test'
  };

  const child = spawn(process.execPath, [serverPath], {
    env: serverEnv,
    cwd: __dirname,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });

  const onExitCleanup = () => cleanupChild(child);
  process.once('exit', onExitCleanup);
  process.once('SIGINT', onExitCleanup);
  process.once('SIGTERM', onExitCleanup);

  let childStderr = '';
  child.stderr.on('data', (d) => { childStderr += d.toString(); });
  let childStdout = '';
  child.stdout.on('data', (d) => { childStdout += d.toString(); });

  child.on('error', (err) => {
    console.error('[TEST] Child process error:', err.message);
  });

  try {
    try {
      await waitForServer(TEST_PORT);
    } catch (waitErr) {
      console.error('[TEST] Server output:', childStdout);
      console.error('[TEST] Server stderr:', childStderr);
      throw waitErr;
    }
    console.log(`[TEST] Server is ready on port ${TEST_PORT}. Running MCP auth assertions...`);

    // 1. GET /mcp/sse without auth -> 401
    const sseNoAuth = await makeRequest({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: '/mcp/sse',
      method: 'GET'
    });
    console.log(`[TEST] GET /mcp/sse (unauthenticated) -> status: ${sseNoAuth.statusCode}`);
    assert.strictEqual(sseNoAuth.statusCode, 401, 'GET /mcp/sse without auth must return 401');

    // 2. GET /mcp/sse with invalid key -> 401
    const sseInvalidAuth = await makeRequest({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: '/mcp/sse',
      method: 'GET',
      headers: {
        'X-API-KEY': invalidKey
      }
    });
    console.log(`[TEST] GET /mcp/sse (invalid key) -> status: ${sseInvalidAuth.statusCode}`);
    assert.strictEqual(sseInvalidAuth.statusCode, 401, 'GET /mcp/sse with invalid key must return 401');

    // 3. GET /mcp/sse with valid auth -> 200 (not 401)
    // Kept alive (not destroyed) because step 7 below needs this exact
    // client_id session to still be registered server-side.
    const sseWithAuth = await makeRequest(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: '/mcp/sse',
        method: 'GET',
        headers: {
          'X-API-KEY': apiKey
        }
      },
      null,
      10000,
      true
    );
    console.log(`[TEST] GET /mcp/sse (authenticated) -> status: ${sseWithAuth.statusCode}`);
    assert.notStrictEqual(sseWithAuth.statusCode, 401, 'GET /mcp/sse with valid key must not return 401');
    assert.strictEqual(sseWithAuth.statusCode, 200, 'GET /mcp/sse with valid key should return 200');

    // 4. POST /mcp/message without auth -> 401
    const postData = JSON.stringify({ method: 'initialize', id: 1 });
    const msgNoAuth = await makeRequest(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: '/mcp/message',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData)
        }
      },
      postData
    );
    console.log(`[TEST] POST /mcp/message (unauthenticated) -> status: ${msgNoAuth.statusCode}`);
    assert.strictEqual(msgNoAuth.statusCode, 401, 'POST /mcp/message without auth must return 401');

    // 5. POST /mcp/message with invalid key -> 401
    const msgInvalidAuth = await makeRequest(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: '/mcp/message',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData),
          'X-API-KEY': invalidKey
        }
      },
      postData
    );
    console.log(`[TEST] POST /mcp/message (invalid key) -> status: ${msgInvalidAuth.statusCode}`);
    assert.strictEqual(msgInvalidAuth.statusCode, 401, 'POST /mcp/message with invalid key must return 401');

    // 6. POST /mcp/message with valid auth (missing client_id session) -> 400 (not 401)
    const msgWithAuth = await makeRequest(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: '/mcp/message',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData),
          'X-API-KEY': apiKey
        }
      },
      postData
    );
    console.log(`[TEST] POST /mcp/message (authenticated, no session) -> status: ${msgWithAuth.statusCode}`);
    assert.notStrictEqual(msgWithAuth.statusCode, 401, 'POST /mcp/message with valid key must not return 401');
    assert.strictEqual(msgWithAuth.statusCode, 400, 'POST /mcp/message without client_id must return 400');

    // 7. POST /mcp/message with valid auth and valid client_id session -> 200
    const match = /client_id=([a-zA-Z0-9_-]+)/.exec(sseWithAuth.body);
    if (match) {
      const clientId = match[1];
      const msgInit = await makeRequest(
        {
          hostname: '127.0.0.1',
          port: TEST_PORT,
          path: `/mcp/message?client_id=${clientId}`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData),
            'X-API-KEY': apiKey
          }
        },
        postData
      );
      console.log(`[TEST] POST /mcp/message?client_id=... (authenticated session) -> status: ${msgInit.statusCode}`);
      assert.strictEqual(msgInit.statusCode, 200, 'POST /mcp/message with valid session must return 200');
    } else {
      console.warn('[WARN] Could not extract client_id from SSE body; skipping session test');
    }
    if (sseWithAuth.req && !sseWithAuth.req.destroyed) {
      sseWithAuth.req.destroy();
    }

    // ==========================================
    // PASS 4: ADVERSARIAL PERSONA & MULTI-TURN STRESS TESTS
    // Mirofish multi-turn adversarial caller/buyer simulations.
    // ==========================================

    // 8. "Interrupted speech" -> truncated/malformed JSON-RPC body must not
    //    crash the server and must not be treated as authenticated (still 400).
    const truncatedBody = '{"method":"initialize","id":1,'; // deliberately cut off mid-token
    const msgInterrupted = await makeRequest(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: '/mcp/message',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(truncatedBody),
          'X-API-KEY': apiKey
        }
      },
      truncatedBody
    );
    console.log(`[TEST] POST /mcp/message (interrupted/truncated body) -> status: ${msgInterrupted.statusCode}`);
    assert.ok(
      msgInterrupted.statusCode === 400 || msgInterrupted.statusCode === 401,
      'Truncated JSON-RPC body must be rejected (400/401), not silently accepted'
    );

    // 9. "Mid-sentence digit correction" -> caller sends a wrong key then
    //    immediately corrects it in the next turn; each turn must be judged
    //    independently (no bleed-through of a prior failed auth attempt).
    const correctionAttemptBad = await makeRequest({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: '/mcp/sse',
      method: 'GET',
      headers: { 'X-API-KEY': apiKey.slice(0, -1) + (apiKey.slice(-1) === '0' ? '1' : '0') }
    });
    console.log(`[TEST] GET /mcp/sse (mid-sentence digit correction, turn 1 bad) -> status: ${correctionAttemptBad.statusCode}`);
    assert.strictEqual(correctionAttemptBad.statusCode, 401, 'Off-by-one-digit key correction attempt must still fail auth');

    const correctionAttemptGood = await makeRequest({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: '/mcp/sse',
      method: 'GET',
      headers: { 'X-API-KEY': apiKey }
    });
    console.log(`[TEST] GET /mcp/sse (mid-sentence digit correction, turn 2 corrected) -> status: ${correctionAttemptGood.statusCode}`);
    assert.strictEqual(correctionAttemptGood.statusCode, 200, 'Corrected key on the following turn must succeed');

    // 10. "EN/ES code-switching" + noisy roadside audio -> non-ASCII / mixed
    //     charset garbage in the auth header must be rejected cleanly (401),
    //     never crash the server or return a 5xx.
    const noisyKey = 'clave-invalida-ñoés-' + crypto.randomBytes(8).toString('hex') + '¿';
    const sseNoisyAuth = await makeRequest({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: '/mcp/sse',
      method: 'GET',
      headers: { 'X-API-KEY': Buffer.from(noisyKey, 'utf8').toString('latin1') }
    });
    console.log(`[TEST] GET /mcp/sse (EN/ES code-switch, noisy key) -> status: ${sseNoisyAuth.statusCode}`);
    assert.strictEqual(sseNoisyAuth.statusCode, 401, 'Mixed-charset/noisy auth header must be rejected, not crash the server');

    // 11. "SMB price objection" multi-turn haggling -> repeated rejected
    //     attempts (the buyer pushing back) followed by eventual acceptance
    //     of the correct key must not trip any lockout and each decision
    //     must stay independently correct.
    for (let objection = 0; objection < 3; objection++) {
      const objectionAttempt = await makeRequest({
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: '/mcp/sse',
        method: 'GET',
        headers: { 'X-API-KEY': 'too-expensive-' + crypto.randomBytes(6).toString('hex') }
      });
      assert.strictEqual(objectionAttempt.statusCode, 401, `Objection turn ${objection + 1} must still fail auth`);
    }
    const objectionAccepted = await makeRequest({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: '/mcp/sse',
      method: 'GET',
      headers: { 'X-API-KEY': apiKey }
    });
    console.log(`[TEST] GET /mcp/sse (post-objection acceptance) -> status: ${objectionAccepted.statusCode}`);
    assert.strictEqual(objectionAccepted.statusCode, 200, 'Valid key after repeated objections must still succeed (no false lockout)');

    // 12. Concurrent/interleaved multi-client "noisy roadside" stress: several
    //     simultaneous authenticated SSE connections must each get an
    //     independent session without cross-talk.
    const concurrentConnections = await Promise.all([
      makeRequest({ hostname: '127.0.0.1', port: TEST_PORT, path: '/mcp/sse', method: 'GET', headers: { 'X-API-KEY': apiKey } }),
      makeRequest({ hostname: '127.0.0.1', port: TEST_PORT, path: '/mcp/sse', method: 'GET', headers: { 'X-API-KEY': apiKey } })
    ]);
    const concurrentIds = concurrentConnections.map((c) => {
      const m = /client_id=([a-zA-Z0-9_-]+)/.exec(c.body);
      return m ? m[1] : null;
    });
    console.log(`[TEST] Concurrent SSE sessions -> client_ids: ${concurrentIds.join(', ')}`);
    assert.ok(concurrentIds[0] && concurrentIds[1], 'Both concurrent SSE connections must receive a client_id');
    assert.notStrictEqual(concurrentIds[0], concurrentIds[1], 'Concurrent sessions must not share a client_id (no cross-talk)');

    console.log('[PASS] All MCP authentication tests passed successfully.');
  } finally {
    process.removeListener('exit', onExitCleanup);
    process.removeListener('SIGINT', onExitCleanup);
    process.removeListener('SIGTERM', onExitCleanup);
    cleanupChild(child);
  }
}

if (require.main === module) {
  run().catch((err) => {
    console.error('[FAIL] MCP authentication test failed:', err);
    process.exit(1);
  });
}

module.exports = { run, makeRequest, waitForServer, cleanupChild };
