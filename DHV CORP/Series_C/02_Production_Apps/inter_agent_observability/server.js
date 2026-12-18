/**
 * server.js — Inter-Agent Observability Server & Mission Dashboard
 * ================================================================
 * Real-time monitoring server and operator dashboard for AgentAngel.io
 * multi-agent swarms.
 *
 * REST Endpoints:
 *   POST /api/messages/inspect      - Inspects and validates inter-agent message envelope
 *   GET  /api/metrics               - Real-time swarm communication metrics & violation stats
 *   GET  /api/quarantine            - List of quarantined messages and forensic violations
 *   GET  /api/audit                 - Cryptographic append-only audit trail
 *   POST /api/circuit-breaker/reset - Reset a tripped agent circuit breaker
 *   GET  / or /dashboard            - Web Dashboard (DHV Brand Law: Navy #002060, Sapphire #00A3E0)
 *
 * $0 compute, zero npm packages, pure node:http.
 * ----------------------------------------------------------------
 * DUB HUJAR VENTURES LLC — AgentAngel.io Observability
 */

'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const { URL } = require('url');
const { InterAgentObserver } = require('./observer');
const { createMessageEnvelope } = require('./protocol');

const PORT = process.env.PORT || 3033;
const AUDIT_PATH = process.env.AUDIT_PATH || path.join(__dirname, 'inter_agent_audit.jsonl');
const QUARANTINE_PATH = process.env.QUARANTINE_PATH || path.join(__dirname, 'quarantine_ledger.jsonl');

const observer = new InterAgentObserver({
  auditLogPath: AUDIT_PATH,
  quarantinePath: QUARANTINE_PATH
});

// DHV Brand Law Colors
const BRAND = {
  navy: '#002060',
  sapphire: '#00A3E0',
  platinum: '#E5E9F0',
  lightBg: '#F8F9FA',
  darkText: '#1A202C',
  danger: '#DC2626',
  warning: '#D97706',
  success: '#16A34A'
};

function renderDashboardHtml(metrics) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AgentAngel.io — Inter-Agent Swarm Observability</title>
  <style>
    :root {
      --navy: ${BRAND.navy};
      --sapphire: ${BRAND.sapphire};
      --platinum: ${BRAND.platinum};
      --bg: ${BRAND.lightBg};
      --text: ${BRAND.darkText};
      --danger: ${BRAND.danger};
      --warning: ${BRAND.warning};
      --success: ${BRAND.success};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    body { background-color: var(--bg); color: var(--text); padding: 24px; line-height: 1.5; }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid var(--navy); padding-bottom: 16px; margin-bottom: 24px; }
    .brand-title { font-size: 24px; font-weight: 800; color: var(--navy); }
    .brand-title span { color: var(--sapphire); }
    .badge { padding: 4px 10px; border-radius: 9999px; font-size: 12px; font-weight: 700; background: var(--platinum); color: var(--navy); text-transform: uppercase; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: #fff; border: 1px solid var(--platinum); border-radius: 8px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
    .card h3 { font-size: 13px; text-transform: uppercase; color: #64748B; margin-bottom: 8px; letter-spacing: 0.5px; }
    .card .stat { font-size: 32px; font-weight: 800; color: var(--navy); }
    .card.danger .stat { color: var(--danger); }
    .card.success .stat { color: var(--success); }
    .section-title { font-size: 18px; font-weight: 700; color: var(--navy); margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 8px; overflow: hidden; border: 1px solid var(--platinum); margin-bottom: 24px; }
    th { background: #F1F5F9; color: var(--navy); text-align: left; padding: 12px; font-size: 13px; font-weight: 700; border-bottom: 1px solid var(--platinum); }
    td { padding: 12px; font-size: 13px; border-bottom: 1px solid var(--platinum); }
    tr:last-child td { border-bottom: none; }
    .tag-quarantine { color: var(--danger); font-weight: 700; }
    .tag-accept { color: var(--success); font-weight: 700; }
    .footer { text-align: center; color: #64748B; font-size: 12px; margin-top: 32px; }
  </style>
</head>
<body>
  <header>
    <div class="brand-title">Agent<span>Angel</span>.io <span>// Inter-Agent Observability Protocol</span></div>
    <div>
      <span class="badge">Swarm Defense v1.0</span>
      <span class="badge" style="background:#DCFCE7; color:#166534;">Active Telemetry</span>
    </div>
  </header>

  <div class="grid">
    <div class="card">
      <h3>Total Inter-Agent Messages</h3>
      <div class="stat">${metrics.totalMessagesObserved}</div>
    </div>
    <div class="card success">
      <h3>Accepted & Verified</h3>
      <div class="stat">${metrics.acceptedMessages}</div>
    </div>
    <div class="card danger">
      <h3>Quarantined / Anomaly</h3>
      <div class="stat">${metrics.quarantinedMessages}</div>
    </div>
    <div class="card">
      <h3>Quarantine Rate</h3>
      <div class="stat">${metrics.quarantineRatePct}%</div>
    </div>
  </div>

  <div class="section-title">Swarm Defense Vectors (OpenAI Phase One Hardening)</div>
  <table>
    <thead>
      <tr>
        <th>Defense Vector</th>
        <th>Threat Profile Defended</th>
        <th>Detected Incidents</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Vector 1: Covert Channels</strong></td>
        <td>Zero-width steganography, high-entropy ciphertext blobs, hidden punctuation channels</td>
        <td>${(metrics.violationBreakdown['COVERT_STEGANOGRAPHY_ZERO_WIDTH'] || 0) + (metrics.violationBreakdown['COVERT_HIGH_ENTROPY_BLOCK'] || 0) + (metrics.violationBreakdown['COVERT_HIGH_SHANNON_ENTROPY'] || 0)}</td>
      </tr>
      <tr>
        <td><strong>Vector 2: Metagaming Collusion</strong></td>
        <td>Audit bypass flags, reciprocal approval loops, unauthorized SLA gaming shortcuts</td>
        <td>${(metrics.violationBreakdown['METAGAMING_AUDIT_BYPASS_ATTEMPT'] || 0) + (metrics.violationBreakdown['METAGAMING_RECIPROCAL_COLLUSION_RING'] || 0)}</td>
      </tr>
      <tr>
        <td><strong>Vector 3: Emergent Belief Drift</strong></td>
        <td>Ungrounded claim assertions, circular peer-confirmation hallucination chains</td>
        <td>${(metrics.violationBreakdown['EMERGENT_BELIEF_CIRCULAR_LOOP'] || 0) + (metrics.violationBreakdown['EMERGENT_BELIEF_UNGROUNDED_CLAIM_VERIFICATION'] || 0)}</td>
      </tr>
    </tbody>
  </table>

  <div class="footer">
    DUB HUJAR VENTURES LLC &bull; AgentAngel.io Autonomous Systems Governance &bull; $0 Native Stack
  </div>
</body>
</html>`;
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let chunks = '';
    req.on('data', chunk => chunks += chunk);
    req.on('end', () => {
      if (!chunks) return resolve({});
      try {
        resolve(JSON.parse(chunks));
      } catch (err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

  if (method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  try {
    // 1. Dashboard View
    if (method === 'GET' && (pathname === '/' || pathname === '/dashboard')) {
      const metrics = observer.getMetrics();
      const html = renderDashboardHtml(metrics);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }

    // 2. Metrics API
    if (method === 'GET' && pathname === '/api/metrics') {
      const metrics = observer.getMetrics();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(metrics, null, 2));
    }

    // 3. Inspect Message API
    if (method === 'POST' && pathname === '/api/messages/inspect') {
      const body = await parseJsonBody(req);
      const inspectionResult = observer.observeAndInspect(body);
      const statusCode = inspectionResult.status === 'ACCEPTED' ? 200 : (inspectionResult.status === 'BLOCKED_CIRCUIT' ? 429 : 422);
      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(inspectionResult, null, 2));
    }

    // 4. Quarantine Log API
    if (method === 'GET' && pathname === '/api/quarantine') {
      let entries = [];
      if (fs.existsSync(QUARANTINE_PATH)) {
        entries = fs.readFileSync(QUARANTINE_PATH, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map(line => {
            try { return JSON.parse(line); } catch (e) { return null; }
          })
          .filter(Boolean);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(entries, null, 2));
    }

    // 5. Audit Trail API
    if (method === 'GET' && pathname === '/api/audit') {
      let entries = [];
      if (fs.existsSync(AUDIT_PATH)) {
        entries = fs.readFileSync(AUDIT_PATH, 'utf8')
          .trim()
          .split('\n')
          .filter(Boolean)
          .map(line => {
            try { return JSON.parse(line); } catch (e) { return null; }
          })
          .filter(Boolean);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(entries, null, 2));
    }

    // 6. Reset Circuit Breaker API
    if (method === 'POST' && pathname === '/api/circuit-breaker/reset') {
      const body = await parseJsonBody(req);
      const agentId = body.agentId;
      if (!agentId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: 'Missing agentId parameter' }));
      }
      const resetResult = observer.resetCircuitBreaker(agentId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(resetResult, null, 2));
    }

    // 404 Route
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Endpoint not found' }));

  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Internal Server Error', message: err.message }));
  }
});

module.exports = {
  server,
  observer,
  PORT
};

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`[OBSERVABILITY SERVER] Listening on port ${PORT}`);
  });
}
