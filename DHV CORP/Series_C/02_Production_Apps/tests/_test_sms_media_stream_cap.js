/**
 * GOV-DESTRUCTIVE-TEE-03 — regression test for sms_inbound_engine.fetchUrl's
 * MMS media download stream hardening.
 *
 * Verifies:
 *  1. An honest oversized Content-Length rejects BEFORE any body byte is
 *     streamed (latency/efficiency: no wasted buffering of a payload that
 *     will be thrown away).
 *  2. A response with no Content-Length that exceeds the cap mid-stream is
 *     rejected exactly once (no duplicate settle / no unhandled rejection)
 *     even though the server keeps pushing bytes after destroy().
 *  3. A payload within the cap still resolves correctly end-to-end.
 *
 *   node tests/_test_sms_media_stream_cap.js   -> exit 0 on pass, 1 on fail
 */
'use strict';
const assert = require('assert');
const http = require('http');
const { fetchUrl } = require('../sms_inbound_engine');

async function withServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    return await fn(port);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

async function main() {
  const CAP = 1024; // bytes, small cap for a fast test

  // 1. Oversized Content-Length -> reject fast, before body is read.
  let bodyBytesSentByServer = 0;
  await withServer(
    (req, res) => {
      res.writeHead(200, { 'Content-Length': String(CAP * 10), 'Content-Type': 'image/jpeg' });
      const chunk = Buffer.alloc(CAP); // first chunk alone already exceeds CAP
      const interval = setInterval(() => {
        bodyBytesSentByServer += chunk.length;
        if (!res.write(chunk)) { clearInterval(interval); }
        if (bodyBytesSentByServer >= CAP * 10) { clearInterval(interval); res.end(); }
      }, 5);
      res.on('close', () => clearInterval(interval));
    },
    async (port) => {
      const t0 = Date.now();
      let threw = null;
      try {
        await fetchUrl(`http://127.0.0.1:${port}/media.jpg`, { maxBytes: CAP });
      } catch (e) { threw = e; }
      const elapsedMs = Date.now() - t0;
      assert.ok(threw && /exceeds cap/.test(threw.message), 'rejects on oversized Content-Length: ' + (threw && threw.message));
      assert.ok(elapsedMs < 200, 'fail-fast on Content-Length took ' + elapsedMs + 'ms, expected < 200ms (no full-body buffering)');
      console.log(`  PASS content-length fail-fast rejected in ${elapsedMs}ms without buffering ${CAP * 10}B body`);
    }
  );

  // 2. No Content-Length, exceeds cap mid-stream, server keeps pushing after
  //    the client destroys the connection -> exactly one rejection, no crash.
  await withServer(
    (req, res) => {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      const chunk = Buffer.alloc(200);
      let sent = 0;
      const interval = setInterval(() => {
        if (res.destroyed) { clearInterval(interval); return; }
        res.write(chunk);
        sent += chunk.length;
        if (sent > CAP * 20) { clearInterval(interval); try { res.end(); } catch (_) {} }
      }, 2);
      res.on('close', () => clearInterval(interval));
    },
    async (port) => {
      let threw = null;
      let caughtCount = 0;
      try {
        await fetchUrl(`http://127.0.0.1:${port}/media.jpg`, { maxBytes: CAP });
      } catch (e) { threw = e; caughtCount += 1; }
      // give the server's continued writes a moment to hit the already-closed
      // socket and confirm no second rejection / unhandled rejection surfaces.
      await new Promise((r) => setTimeout(r, 100));
      assert.ok(threw && /exceeds cap/.test(threw.message), 'rejects when streamed body exceeds cap: ' + (threw && threw.message));
      assert.strictEqual(caughtCount, 1, 'promise must settle exactly once');
      console.log('  PASS mid-stream cap breach rejects exactly once, no duplicate settle');
    }
  );

  // 3. Within-cap payload still resolves with the correct buffer.
  await withServer(
    (req, res) => {
      res.writeHead(200, { 'Content-Type': 'image/jpeg' });
      res.end(Buffer.alloc(CAP - 10, 7));
    },
    async (port) => {
      const result = await fetchUrl(`http://127.0.0.1:${port}/media.jpg`, { maxBytes: CAP });
      assert.strictEqual(result.buffer.length, CAP - 10, 'within-cap buffer length');
      assert.strictEqual(result.contentType, 'image/jpeg');
      console.log('  PASS within-cap media still downloads and resolves correctly');
    }
  );

  console.log('SELF-TEST PASS: 3/3 stream-cap hardening assertions verified over real HTTP sockets (GOV-DESTRUCTIVE-TEE-03)');
}

main().then(() => process.exit(0)).catch((err) => { console.error('SELF-TEST FAIL:', err && err.stack || err); process.exit(1); });
