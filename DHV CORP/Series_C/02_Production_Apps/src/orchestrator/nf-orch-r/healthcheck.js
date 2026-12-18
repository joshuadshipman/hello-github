'use strict';

const http = require('http');

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const PING_TIMEOUT_MS = 5000;

function pingOllama(url = OLLAMA_URL, timeoutMs = PING_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve({ status: 'up' });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 'down', reason: 'timeout' });
    });
    req.on('error', (err) => {
      resolve({ status: 'down', reason: err.code === 'ECONNREFUSED' ? 'connection refused' : err.message });
    });
  });
}

function startServer(port = 3000) {
  const server = http.createServer(async (req, res) => {
    if (req.url === '/health/ollama') {
      const result = await pingOllama();
      res.writeHead(result.status === 'up' ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(port);
  return server;
}

if (require.main === module) {
  const port = parseInt(process.env.PORT || '3000', 10);
  startServer(port);
  console.log(`healthcheck listening on :${port} (GET /health/ollama)`);
}

module.exports = { pingOllama, startServer };
