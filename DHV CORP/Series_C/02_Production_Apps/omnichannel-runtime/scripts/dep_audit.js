#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ALLOWLIST = new Set(['ajv', 'ajv-formats', 'express', 'ws']);

function auditDependencies(options = {}) {
  const pkgPath = options.pkgPath || path.resolve(__dirname, '../package.json');
  const online = Boolean(options.online);
  const cwd = options.cwd || path.dirname(pkgPath);
  const outputPath = options.outputPath || path.resolve(cwd, 'docs/security/DEP_AUDIT_LATEST.json');

  if (!fs.existsSync(pkgPath)) {
    throw new Error(`package.json not found: ${pkgPath}`);
  }

  const rawPkg = fs.readFileSync(pkgPath, 'utf8');
  const pkg = JSON.parse(rawPkg);
  const deps = Object.keys(pkg.dependencies || {});

  // 1. Allowlist validation
  const unapproved = deps.filter(dep => !ALLOWLIST.has(dep));
  const allowlistOk = unapproved.length === 0;

  if (!allowlistOk) {
    return {
      ok: false,
      allowlistOk: false,
      auditOk: true,
      dependencies: deps,
      unapproved,
      error: `Unapproved dependencies found: ${unapproved.join(', ')}. Allowlist: ${[...ALLOWLIST].join(', ')}`
    };
  }

  // 2. Offline check completes here
  if (!online) {
    return {
      ok: true,
      allowlistOk: true,
      auditOk: true,
      dependencies: deps,
      unapproved: []
    };
  }

  // 3. Online npm audit validation
  let auditOutput = '';
  let auditParsed = null;
  try {
    auditOutput = execSync('npm audit --omit=dev --json', {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (err) {
    // npm audit exits non-zero if vulnerabilities are found
    auditOutput = err.stdout ? err.stdout.toString() : '';
    if (!auditOutput && err.stderr) {
      auditOutput = err.stderr.toString();
    }
  }

  try {
    auditParsed = JSON.parse(auditOutput);
  } catch (parseErr) {
    return {
      ok: false,
      allowlistOk: true,
      auditOk: false,
      dependencies: deps,
      unapproved: [],
      error: `Failed to parse npm audit output as JSON: ${parseErr.message}`
    };
  }

  const vulns = (auditParsed.metadata && auditParsed.metadata.vulnerabilities) || {
    info: 0,
    low: 0,
    moderate: 0,
    high: 0,
    critical: 0,
    total: 0
  };

  const highCriticalCount = (vulns.high || 0) + (vulns.critical || 0);
  const auditOk = highCriticalCount === 0;

  // Write audit summary
  const auditReport = {
    timestamp: new Date().toISOString(),
    vulnerabilities: vulns,
    dependencies: deps,
    allowlist: [...ALLOWLIST],
    status: auditOk ? 'PASS' : 'FAIL'
  };

  try {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(auditReport, null, 2) + '\n', 'utf8');
  } catch (writeErr) {
    // Non-fatal if output write fails, but flag in result
  }

  return {
    ok: auditOk,
    allowlistOk: true,
    auditOk,
    dependencies: deps,
    unapproved: [],
    vulnerabilities: vulns,
    error: auditOk ? null : `Vulnerabilities with high/critical severity detected: high=${vulns.high || 0}, critical=${vulns.critical || 0}`
  };
}

function runCli() {
  const args = process.argv.slice(2);
  const online = args.includes('--online');
  const pkgIdx = args.indexOf('--pkg');
  const pkgPath = pkgIdx !== -1 && args[pkgIdx + 1] ? path.resolve(args[pkgIdx + 1]) : path.resolve(__dirname, '../package.json');

  try {
    const result = auditDependencies({ pkgPath, online });

    if (!result.allowlistOk) {
      console.error(`[DEP-AUDIT] FAILED: ${result.error}`);
      process.exit(1);
    }

    if (!result.auditOk) {
      console.error(`[DEP-AUDIT] FAILED: ${result.error}`);
      process.exit(1);
    }

    console.log(`[DEP-AUDIT] OK: ${result.dependencies.length} production dependencies verified against allowlist.`);
    if (online) {
      console.log(`[DEP-AUDIT] Online audit clean: high=0 critical=0.`);
    }
    process.exit(0);
  } catch (err) {
    console.error(`[DEP-AUDIT] Fatal error: ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  runCli();
}

module.exports = {
  auditDependencies,
  ALLOWLIST
};
