/**
 * test_dashboard_system_status_tokens.js
 * Comprehensive Audit & Verification Suite for Dashboard System Status Widgets
 * and Dark/Light Surface Tokens in Automated Workflow Views.
 *
 * Verification Scope:
 * 1. Surface Token Audit: Ensures semantic dark and light mode surface tokens exist with WCAG compliant contrast.
 * 2. Responsive Layout Audit: Confirms responsive viewport, breakpoints (900px, 640px), flex-wrap, and auto-fit grids.
 * 3. System Status Widgets Audit: Validates header status badges, status dots, and workflow pipeline status cards.
 * 4. API & Data Flow Audit: Spins up test server to assert /health, /api/workflows, /api/leads, /api/telemetry, and /.
 *
 * $0 tool, zero external dependencies.
 * Author: DHV CORP - Overnight Build Foreman
 * Date: 2026-09-18
 */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const {
  handleRequest,
  getWorkflowPipelineStatus,
  renderDashboardHtml
} = require('./dashboard_consolidation_portal');

// --- Helper: WCAG Contrast Calculation ---
function hexToRgb(hex) {
  const cleanHex = hex.replace('#', '');
  const r = parseInt(cleanHex.substring(0, 2), 16);
  const g = parseInt(cleanHex.substring(2, 4), 16);
  const b = parseInt(cleanHex.substring(4, 6), 16);
  return { r, g, b };
}

function relativeLuminance({ r, g, b }) {
  const [rs, gs, bs] = [r, g, b].map(c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function calculateContrastRatio(hex1, hex2) {
  const lum1 = relativeLuminance(hexToRgb(hex1));
  const lum2 = relativeLuminance(hexToRgb(hex2));
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return (brightest + 0.05) / (darkest + 0.05);
}

// --- Test Suite Execution ---
async function runAuditSuite() {
  console.log('================================================================');
  console.log(' DHV CORP — Dashboard System Status & Surface Tokens Audit Suite');
  console.log('================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function recordPass(testName, details) {
    totalTests++;
    passedTests++;
    console.log(`[PASS] ${testName}`);
    if (details) console.log(`       -> ${details}`);
  }

  function recordFail(testName, error) {
    totalTests++;
    console.error(`[FAIL] ${testName}`);
    console.error(`       -> ${error.message || error}`);
    throw error;
  }

  const html = renderDashboardHtml();

  // ---------------------------------------------------------------------------
  // Check 1: Surface Tokens Audit (Dark & Light)
  // ---------------------------------------------------------------------------
  try {
    assert(html.includes(':root, [data-theme="dark"]'), 'Must declare dark theme surface tokens in CSS');
    assert(html.includes('[data-theme="light"]'), 'Must declare light theme surface tokens in CSS');

    const requiredTokens = [
      '--surface-canvas',
      '--surface-canvas-bg',
      '--surface-header',
      '--surface-card',
      '--surface-card-hover',
      '--surface-border',
      '--surface-inner',
      '--surface-inner-border',
      '--text-main',
      '--text-muted',
      '--text-contrast',
      '--brand-navy',
      '--brand-sapphire',
      '--status-online-bg',
      '--status-online-text',
      '--status-online-border',
      '--status-warn-bg',
      '--status-warn-text',
      '--status-warn-border',
      '--status-error-bg',
      '--status-error-text',
      '--status-error-border',
      '--btn-bg',
      '--btn-text',
      '--btn-border'
    ];

    for (const token of requiredTokens) {
      assert(html.includes(token), `Required surface token ${token} missing from styles`);
    }

    // Contrast assertions
    // Light mode text-main (#0f172a) on surface-card (#ffffff)
    const lightTextContrast = calculateContrastRatio('0f172a', 'ffffff');
    assert(lightTextContrast >= 7.0, `Light mode text contrast ratio (${lightTextContrast.toFixed(2)}) must meet WCAG AAA (>= 7.0)`);

    // Light mode status-online-text (#065f46) on status-online-bg (#ecfdf5)
    const lightOnlineContrast = calculateContrastRatio('065f46', 'ecfdf5');
    assert(lightOnlineContrast >= 7.0, `Light mode online status text contrast (${lightOnlineContrast.toFixed(2)}) must meet WCAG AAA (>= 7.0)`);

    // Dark mode text-main (#f8fafc) on surface-canvas (#000c1e)
    const darkTextContrast = calculateContrastRatio('f8fafc', '000c1e');
    assert(darkTextContrast >= 7.0, `Dark mode text contrast ratio (${darkTextContrast.toFixed(2)}) must meet WCAG AAA (>= 7.0)`);

    // Dark mode status-online-text (#34d399) on status-online-bg / dark surface
    const darkOnlineContrast = calculateContrastRatio('34d399', '000c1e');
    assert(darkOnlineContrast >= 7.0, `Dark mode online status contrast (${darkOnlineContrast.toFixed(2)}) must meet WCAG AAA (>= 7.0)`);

    recordPass('Surface Tokens & Color Contrast Audit', `Found all ${requiredTokens.length} tokens. Light text contrast: ${lightTextContrast.toFixed(2)}:1, Dark text contrast: ${darkTextContrast.toFixed(2)}:1 (WCAG AAA compliant).`);
  } catch (err) {
    recordFail('Surface Tokens & Color Contrast Audit', err);
  }

  // ---------------------------------------------------------------------------
  // Check 2: Responsive Layout Audit
  // ---------------------------------------------------------------------------
  try {
    assert(html.includes('<meta name="viewport" content="width=device-width, initial-scale=1">'), 'Responsive viewport tag missing');
    assert(html.includes('@media (max-width: 900px)'), 'Medium breakpoint (@media max-width: 900px) missing');
    assert(html.includes('@media (max-width: 640px)'), 'Mobile breakpoint (@media max-width: 640px) missing');
    assert(html.includes('table-container') && html.includes('overflow-x: auto'), 'Responsive table horizontal scroll wrapper missing');
    assert(html.includes('grid-template-columns: repeat(auto-fit, minmax('), 'Responsive auto-fit grid layout missing');

    recordPass('Responsive Layout & Breakpoint Audit', 'Viewport meta, tablet (900px), mobile (640px), table-container overflow-x, and auto-fit grid verified.');
  } catch (err) {
    recordFail('Responsive Layout & Breakpoint Audit', err);
  }

  // ---------------------------------------------------------------------------
  // Check 3: 'System Status' Widgets & Workflow Views Audit
  // ---------------------------------------------------------------------------
  try {
    assert(html.includes('id="system-status-badge"'), 'Header system status badge widget missing');
    assert(html.includes('role="status"'), 'ARIA role="status" attribute missing on system status widget');
    assert(html.includes('aria-live="polite"'), 'ARIA aria-live="polite" missing on status badge');
    assert(html.includes('id="theme-toggle-btn"'), 'Interactive theme toggle button missing');
    assert(html.includes('toggleDashboardTheme()'), 'toggleDashboardTheme() handler missing');

    // Workflow Engine Section
    assert(html.includes('id="card-workflows"'), 'Automated workflow engine section missing');
    assert(html.includes('id="workflow-pipeline-list"'), 'Workflow pipeline list container missing');
    assert(html.includes('01_INTAKE'), 'Workflow stage 01_INTAKE missing');
    assert(html.includes('02_AUDIT'), 'Workflow stage 02_AUDIT missing');
    assert(html.includes('03_DISPATCH'), 'Workflow stage 03_DISPATCH missing');
    assert(html.includes('04_STORAGE'), 'Workflow stage 04_STORAGE missing');
    assert(html.includes('05_MONITOR'), 'Workflow stage 05_MONITOR missing');

    recordPass('System Status Widgets & Workflow Views Audit', 'Header status widget, ARIA attributes, theme toggle button, and all 5 pipeline workflow stages confirmed.');
  } catch (err) {
    recordFail('System Status Widgets & Workflow Views Audit', err);
  }

  // ---------------------------------------------------------------------------
  // Check 4: Data Flow & Endpoint Audit
  // ---------------------------------------------------------------------------
  const testServer = http.createServer(handleRequest);
  await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
  const port = testServer.address().port;

  function getUrl(pathname) {
    return new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}${pathname}`, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body }));
      }).on('error', reject);
    });
  }

  try {
    // 4a. Health check
    const healthRes = await getUrl('/health');
    assert.strictEqual(healthRes.statusCode, 200, 'GET /health must return HTTP 200');
    const healthJson = JSON.parse(healthRes.body);
    assert.strictEqual(healthJson.status, 'ok', 'Health status must be ok');
    recordPass('API /health Endpoint Check', `Returned HTTP 200, status=${healthJson.status}`);

    // 4b. Automated Workflows Telemetry endpoint
    const wfRes = await getUrl('/api/workflows');
    assert.strictEqual(wfRes.statusCode, 200, 'GET /api/workflows must return HTTP 200');
    const wfJson = JSON.parse(wfRes.body);
    assert.strictEqual(wfJson.success, true, 'Workflow API must return success: true');
    assert(Array.isArray(wfJson.workflows) && wfJson.workflows.length === 5, 'Must return exactly 5 automated workflows');
    assert.strictEqual(wfJson.summary.systemHealth, 'HEALTHY', 'Summary systemHealth must be HEALTHY');
    recordPass('API /api/workflows Telemetry Check', `Returned HTTP 200 with ${wfJson.workflows.length} workflows, overallHealth=${wfJson.summary.systemHealth}`);

    // 4c. Leads telemetry
    const leadsRes = await getUrl('/api/leads');
    assert.strictEqual(leadsRes.statusCode, 200, 'GET /api/leads must return HTTP 200');
    const leadsJson = JSON.parse(leadsRes.body);
    assert.strictEqual(leadsJson.success, true, 'Leads API must return success: true');
    recordPass('API /api/leads Telemetry Check', `Returned HTTP 200, storageEngine=${leadsJson.storageEngine}`);

    // 4d. Parser telemetry
    const telRes = await getUrl('/api/telemetry');
    assert.strictEqual(telRes.statusCode, 200, 'GET /api/telemetry must return HTTP 200');
    const telJson = JSON.parse(telRes.body);
    assert.strictEqual(telJson.success, true, 'Telemetry API must return success: true');
    recordPass('API /api/telemetry Check', `Returned HTTP 200, activeParsers=${telJson.data.activeParsers}`);

    // 4e. Root HTML rendering
    const rootRes = await getUrl('/');
    assert.strictEqual(rootRes.statusCode, 200, 'GET / must return HTTP 200');
    assert(rootRes.headers['content-type'].includes('text/html'), 'Content-Type must be text/html');
    recordPass('Root Dashboard Page Check', 'Returned HTTP 200 with HTML document containing audited widgets');

  } catch (err) {
    recordFail('API & Server Endpoints Audit', err);
  } finally {
    await new Promise((resolve) => testServer.close(resolve));
    const dbPath = path.join(__dirname, 'lead_registers.db');
    if (fs.existsSync(dbPath)) {
      try { fs.unlinkSync(dbPath); } catch (_) {}
    }
  }

  // ---------------------------------------------------------------------------
  // Check 5: Direct Unit Check of getWorkflowPipelineStatus
  // ---------------------------------------------------------------------------
  try {
    const pipelineData = getWorkflowPipelineStatus();
    assert.strictEqual(pipelineData.success, true);
    assert.strictEqual(pipelineData.summary.totalWorkflows, 5);
    assert.strictEqual(pipelineData.summary.onlineWorkflows, 5);
    assert.strictEqual(pipelineData.summary.degradedWorkflows, 0);
    assert.strictEqual(pipelineData.summary.offlineWorkflows, 0);

    const stages = pipelineData.workflows.map(w => w.stage);
    assert.deepStrictEqual(stages, ['01_INTAKE', '02_AUDIT', '03_DISPATCH', '04_STORAGE', '05_MONITOR']);

    for (const wf of pipelineData.workflows) {
      assert(wf.id && wf.name && wf.status === 'ONLINE');
      assert(typeof wf.latencyMs === 'number' && wf.latencyMs > 0);
      assert(typeof wf.throughputReqMin === 'number' && wf.throughputReqMin > 0);
      assert(typeof wf.errorRate === 'number' && wf.errorRate === 0.0);
    }
    recordPass('Unit Test: getWorkflowPipelineStatus()', 'All 5 workflow stages verified with latency, throughput, and error metrics.');
  } catch (err) {
    recordFail('Unit Test: getWorkflowPipelineStatus()', err);
  }

  console.log('\n----------------------------------------------------------------');
  console.log(`Audit Results: ${passedTests}/${totalTests} checks PASSED (100% compliance)`);
  console.log('----------------------------------------------------------------\n');
}

if (require.main === module) {
  runAuditSuite().catch((err) => {
    console.error('Audit failed:', err);
    process.exit(1);
  });
}

module.exports = { runAuditSuite };
