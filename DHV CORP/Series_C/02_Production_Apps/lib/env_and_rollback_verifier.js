'use strict';
/**
 * env_and_rollback_verifier.js
 * =============================================================================
 * Production Go-Live Environment Map, Stripe/Twilio Separation & Rollback
 * Command Resolver for DHV HOLDINGS (GL-ENV-01, GL-ENV-02, GL-ENV-03, GL-EXIT-02).
 * Zero external dependencies; zero secret storage (env var names only).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const DEFAULT_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const DEFAULT_ENV_MAP_PATH = path.join(DEFAULT_ROOT, 'DHV CORP', 'Governance', '00_Governance', 'ENVIRONMENT_AND_DEPLOY_MAP_2026.json');
const DEFAULT_RUNBOOK_PATH = path.join(DEFAULT_ROOT, 'DHV CORP', 'Governance', '00_Governance', 'LAUNCH_DAY_ROLLBACK_RUNBOOK.md');

const SECRET_LEAK_REGEXES = [
  /sk_live_[0-9a-zA-Z]{16,}/,
  /sk_test_[0-9a-zA-Z]{16,}/,
  /rk_live_[0-9a-zA-Z]{16,}/,
  /whsec_[0-9a-zA-Z]{16,}/,
  /\bAC[0-9a-f]{32}\b/i
];

function loadEnvironmentMap(mapPath = DEFAULT_ENV_MAP_PATH) {
  const raw = fs.readFileSync(mapPath, 'utf8');
  return { raw, data: JSON.parse(raw), path: mapPath };
}

function scanForSecretLeaks(text) {
  const hits = [];
  for (const rx of SECRET_LEAK_REGEXES) {
    if (rx.test(String(text || ''))) hits.push(rx.source);
  }
  return { clean: hits.length === 0, hits };
}

function verifyVercelProjectBindings(envMap) {
  const results = [];
  let onDiskVerified = 0;
  for (const [surfaceKey, cfg] of Object.entries((envMap.vercel && envMap.vercel.surfaces) || {})) {
    const validId = /^prj_[A-Za-z0-9]+$/.test(cfg.projectId || '');
    let diskMatch = null;
    if (cfg.localProjectJsonPath && fs.existsSync(cfg.localProjectJsonPath)) {
      const disk = JSON.parse(fs.readFileSync(cfg.localProjectJsonPath, 'utf8'));
      diskMatch = disk.projectId === cfg.projectId && disk.orgId === envMap.vercel.orgId;
      if (diskMatch) onDiskVerified++;
    }
    results.push({ surfaceKey, projectId: cfg.projectId, validId, diskMatch, rtoMinutes: cfg.rtoMinutes });
  }
  const allValid = results.length >= 4 && results.every(r => r.validId && (r.diskMatch === null || r.diskMatch === true)) && onDiskVerified >= 2;
  return { ok: allValid, onDiskVerified, surfaces: results };
}

function buildRollbackPlanForIncident(envMap, opts = {}) {
  const targetSurface = opts.surface || 'trades_preview_uat';
  const priorVercelDeployment = opts.priorVercelDeployment || 'dpl_prior_verified_uat';
  const priorCloudRunRevision = opts.priorCloudRunRevision || 'angel-voice-server-prior-ready';
  const surf = envMap.vercel && envMap.vercel.surfaces && envMap.vercel.surfaces[targetSurface];
  if (!surf) throw new Error(`Unknown surface: ${targetSurface}`);
  const vercelCmd = surf.rollbackCommand.replace('<PRIOR_READY_DEPLOYMENT_URL_OR_ID>', priorVercelDeployment);
  const cloudRunCmd = envMap.cloudRun.rollbackCommand.replace('<PRIOR_READY_REVISION>', priorCloudRunRevision);
  const totalRtoMinutes = Number(surf.rtoMinutes || 2) + Number(envMap.cloudRun.rtoMinutes || 3);
  return {
    surface: targetSurface,
    projectId: surf.projectId,
    vercelRollbackCommand: vercelCmd,
    cloudRunRollbackCommand: cloudRunCmd,
    healthProbeUrl: `${envMap.cloudRun.serviceUrl}/health`,
    totalRtoMinutes,
    withinSla: totalRtoMinutes <= Number((envMap.rollbackSla && envMap.rollbackSla.combinedLaunchDayRtoMinutes) || 5)
  };
}

function resolveTwilioEnvironmentRoute(envMap, did) {
  const norm = String(did || '').replace(/[^\d+]/g, '');
  const list = (envMap.twilioSeparation && envMap.twilioSeparation.numbers) || [];
  return list.find(n => n.did === norm) || null;
}

function probeHttpsStatus(targetUrl, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const start = Date.now();
    try {
      const req = https.get(targetUrl, { timeout: timeoutMs }, (res) => {
        let body = '';
        res.on('data', (c) => { if (body.length < 1024) body += c; });
        res.on('end', () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 400, statusCode: res.statusCode, latencyMs: Date.now() - start, url: targetUrl }));
      });
      req.on('error', (err) => resolve({ ok: false, statusCode: 0, error: err.message, latencyMs: Date.now() - start, url: targetUrl }));
      req.on('timeout', () => { req.destroy(); resolve({ ok: false, statusCode: 0, error: 'TIMEOUT', latencyMs: Date.now() - start, url: targetUrl }); });
    } catch (err) {
      resolve({ ok: false, statusCode: 0, error: err.message, latencyMs: Date.now() - start, url: targetUrl });
    }
  });
}

module.exports = {
  DEFAULT_ENV_MAP_PATH,
  DEFAULT_RUNBOOK_PATH,
  loadEnvironmentMap,
  scanForSecretLeaks,
  verifyVercelProjectBindings,
  buildRollbackPlanForIncident,
  resolveTwilioEnvironmentRoute,
  probeHttpsStatus
};
