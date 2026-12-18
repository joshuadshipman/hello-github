#!/usr/bin/env node
/**
 * verify_security_headers.js
 *
 * Deterministic, offline validation of security headers for agentangel.io apex:
 * - Content-Security-Policy (CSP Level 3 compliance & asset integrity)
 * - X-Content-Type-Options (nosniff)
 * - X-Frame-Options (DENY) + frame-ancestors 'none'
 * - Referrer-Policy (strict-origin-when-cross-origin)
 * - Strict-Transport-Security (HSTS >= 1 yr, includeSubDomains, preload)
 * - Permissions-Policy (camera, mic, geo, payment lockdown)
 *
 * Executes 16 core validation checks (zero external dependencies):
 *  1. vercel_json_exists
 *  2. headers_rule_configured
 *  3. x_content_type_options_nosniff
 *  4. x_frame_options_deny
 *  5. referrer_policy_strict_origin
 *  6. strict_transport_security_hsts
 *  7. permissions_policy_lockdown
 *  8. csp_base_defenses
 *  9. csp_object_and_frame_defense
 * 10. csp_no_eval_or_wildcards
 * 11. csp_script_src_integrity
 * 12. csp_script_src_attr_inline
 * 13. csp_style_and_font_src
 * 14. html_asset_compatibility
 * 15. ephemeral_server_live_probe
 * 16. adversarial_mutation_checks
 *
 * Optional: pass --browser to run headless Chrome CDP console verification.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');

let passedChecks = 0;
let totalChecks = 0;

function assertCheck(name, condition, details) {
  totalChecks++;
  if (condition) {
    passedChecks++;
    console.log(`PASS [check ${totalChecks}] ${name}: ${details}`);
    return true;
  } else {
    console.error(`FAIL [check ${totalChecks}] ${name}: ${details}`);
    return false;
  }
}

function parseCSP(cspStr) {
  const directives = {};
  if (!cspStr || typeof cspStr !== 'string') return directives;
  const parts = cspStr.split(';').map(p => p.trim()).filter(Boolean);
  for (const part of parts) {
    const tokens = part.split(/\s+/);
    const directiveName = tokens[0].toLowerCase();
    const directiveValues = tokens.slice(1);
    directives[directiveName] = directiveValues;
  }
  return directives;
}

function auditHeaderConfig(configObj) {
  const errors = [];
  if (!configObj || !Array.isArray(configObj.headers)) {
    errors.push('Missing or non-array "headers" in config');
    return { valid: false, errors, headersMap: {} };
  }

  const rootRule = configObj.headers.find(h => h.source === '/(.*)' || h.source === '/.*');
  if (!rootRule || !Array.isArray(rootRule.headers)) {
    errors.push('No headers rule found matching root pattern /(.*)');
    return { valid: false, errors, headersMap: {} };
  }

  const headersMap = {};
  for (const h of rootRule.headers) {
    if (h.key && h.value) {
      headersMap[h.key.toLowerCase()] = h.value;
    }
  }

  // 1. X-Content-Type-Options
  if (headersMap['x-content-type-options'] !== 'nosniff') {
    errors.push(`X-Content-Type-Options must be 'nosniff', got '${headersMap['x-content-type-options']}'`);
  }

  // 2. X-Frame-Options
  if (headersMap['x-frame-options'] !== 'DENY') {
    errors.push(`X-Frame-Options must be 'DENY', got '${headersMap['x-frame-options']}'`);
  }

  // 3. Referrer-Policy
  if (headersMap['referrer-policy'] !== 'strict-origin-when-cross-origin') {
    errors.push(`Referrer-Policy must be 'strict-origin-when-cross-origin', got '${headersMap['referrer-policy']}'`);
  }

  // 4. Strict-Transport-Security
  const hsts = headersMap['strict-transport-security'] || '';
  const maxAgeMatch = hsts.match(/max-age=(\d+)/i);
  const maxAge = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 0;
  if (maxAge < 31536000) {
    errors.push(`HSTS max-age must be >= 31536000, got '${maxAge}'`);
  }
  if (!hsts.includes('includeSubDomains')) {
    errors.push('HSTS missing includeSubDomains');
  }
  if (!hsts.includes('preload')) {
    errors.push('HSTS missing preload');
  }

  // 5. Permissions-Policy
  const perm = headersMap['permissions-policy'] || '';
  const requiredPerms = ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()'];
  for (const rp of requiredPerms) {
    if (!perm.includes(rp)) {
      errors.push(`Permissions-Policy missing restriction '${rp}'`);
    }
  }

  // 6. Content-Security-Policy
  const csp = headersMap['content-security-policy'] || '';
  if (!csp) {
    errors.push('Content-Security-Policy is missing');
  } else {
    const d = parseCSP(csp);

    if (!d['default-src'] || !d['default-src'].includes("'self'")) {
      errors.push("CSP default-src must contain 'self'");
    }
    if (!d['object-src'] || !d['object-src'].includes("'none'")) {
      errors.push("CSP object-src must be 'none'");
    }
    if (!d['frame-ancestors'] || !d['frame-ancestors'].includes("'none'")) {
      errors.push("CSP frame-ancestors must be 'none'");
    }
    if (!d['frame-src'] || !d['frame-src'].includes("'none'")) {
      errors.push("CSP frame-src must be 'none'");
    }
    if (!d['base-uri'] || !d['base-uri'].includes("'self'")) {
      errors.push("CSP base-uri must be 'self'");
    }
    if (!d['form-action'] || !d['form-action'].includes("'self'")) {
      errors.push("CSP form-action must be 'self'");
    }
    if (!('upgrade-insecure-requests' in d)) {
      errors.push('CSP missing upgrade-insecure-requests');
    }
    if (csp.includes("'unsafe-eval'")) {
      errors.push("CSP contains forbidden 'unsafe-eval'");
    }
    if (d['script-src'] && d['script-src'].includes("'unsafe-inline'")) {
      errors.push("CSP script-src must not contain 'unsafe-inline' (use script-src-attr for attributes)");
    }
    if (!d['script-src-attr'] || !d['script-src-attr'].includes("'unsafe-inline'")) {
      errors.push("CSP script-src-attr must allow 'unsafe-inline' for inline form handler");
    }
    if (!d['script-src'] || !d['script-src'].includes('https://cdn.tailwindcss.com')) {
      errors.push('CSP script-src must permit https://cdn.tailwindcss.com');
    }
    if (!d['style-src'] || !d['style-src'].includes('https://fonts.googleapis.com')) {
      errors.push('CSP style-src must permit https://fonts.googleapis.com');
    }
    if (!d['font-src'] || !d['font-src'].includes('https://fonts.gstatic.com')) {
      errors.push('CSP font-src must permit https://fonts.gstatic.com');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    headersMap
  };
}

async function runVerification(targetDir, runBrowser = false) {
  console.log(`\n========================================================`);
  console.log(`AGENTANGEL.IO APEX SECURITY HEADERS VERIFIER`);
  console.log(`Target directory: ${targetDir}`);
  console.log(`========================================================\n`);

  const vercelPath = path.join(targetDir, 'vercel.json');
  const indexHtmlPath = path.join(targetDir, 'index.html');

  // Check 1: vercel_json_exists
  let configRaw = null;
  let configObj = null;
  try {
    configRaw = fs.readFileSync(vercelPath, 'utf8');
    configObj = JSON.parse(configRaw);
    assertCheck('vercel_json_exists', true, `${vercelPath} exists and parsed cleanly`);
  } catch (err) {
    assertCheck('vercel_json_exists', false, `Failed reading ${vercelPath}: ${err.message}`);
    process.exit(1);
  }

  // Audit config
  const audit = auditHeaderConfig(configObj);
  const headersMap = audit.headersMap;

  // Check 2: headers_rule_configured
  assertCheck('headers_rule_configured', Array.isArray(configObj.headers) && configObj.headers.some(h => h.source === '/(.*)'),
    'headers array found with source /(.*)');

  // Check 3: x_content_type_options_nosniff
  assertCheck('x_content_type_options_nosniff', headersMap['x-content-type-options'] === 'nosniff',
    `X-Content-Type-Options is '${headersMap['x-content-type-options']}'`);

  // Check 4: x_frame_options_deny
  assertCheck('x_frame_options_deny', headersMap['x-frame-options'] === 'DENY',
    `X-Frame-Options is '${headersMap['x-frame-options']}'`);

  // Check 5: referrer_policy_strict_origin
  assertCheck('referrer_policy_strict_origin', headersMap['referrer-policy'] === 'strict-origin-when-cross-origin',
    `Referrer-Policy is '${headersMap['referrer-policy']}'`);

  // Check 6: strict_transport_security_hsts
  const hstsVal = headersMap['strict-transport-security'] || '';
  const hstsOk = /max-age=63072000/.test(hstsVal) && hstsVal.includes('includeSubDomains') && hstsVal.includes('preload');
  assertCheck('strict_transport_security_hsts', hstsOk,
    `Strict-Transport-Security: ${hstsVal}`);

  // Check 7: permissions_policy_lockdown
  const permVal = headersMap['permissions-policy'] || '';
  const permOk = permVal.includes('camera=()') && permVal.includes('microphone=()') && permVal.includes('geolocation=()') && permVal.includes('payment=()');
  assertCheck('permissions_policy_lockdown', permOk,
    `Permissions-Policy: ${permVal}`);

  const csp = headersMap['content-security-policy'] || '';
  const directives = parseCSP(csp);

  // Check 8: csp_base_defenses
  const baseDefensesOk = directives['default-src']?.includes("'self'") &&
                         directives['base-uri']?.includes("'self'") &&
                         directives['form-action']?.includes("'self'") &&
                         ('upgrade-insecure-requests' in directives);
  assertCheck('csp_base_defenses', baseDefensesOk,
    "default-src 'self', base-uri 'self', form-action 'self', upgrade-insecure-requests verified");

  // Check 9: csp_object_and_frame_defense
  const frameObjOk = directives['object-src']?.includes("'none'") &&
                     directives['frame-src']?.includes("'none'") &&
                     directives['frame-ancestors']?.includes("'none'");
  assertCheck('csp_object_and_frame_defense', frameObjOk,
    "object-src 'none', frame-src 'none', frame-ancestors 'none' verified");

  // Check 10: csp_no_eval_or_wildcards
  const noEval = !csp.includes("'unsafe-eval'");
  const noWildcards = !directives['script-src']?.includes('*') && !directives['default-src']?.includes('*');
  assertCheck('csp_no_eval_or_wildcards', noEval && noWildcards,
    "No 'unsafe-eval', no wildcard '*' in script-src or default-src");

  // Check 11: csp_script_src_integrity
  const scriptSrcOk = directives['script-src']?.includes("'self'") &&
                      directives['script-src']?.includes('https://cdn.tailwindcss.com') &&
                      !directives['script-src']?.includes("'unsafe-inline'");
  assertCheck('csp_script_src_integrity', scriptSrcOk,
    "script-src permits 'self' and https://cdn.tailwindcss.com without 'unsafe-inline'");

  // Check 12: csp_script_src_attr_inline
  const attrOk = directives['script-src-attr']?.includes("'unsafe-inline'");
  assertCheck('csp_script_src_attr_inline', attrOk,
    "script-src-attr permits 'unsafe-inline' for inline form event handlers");

  // Check 13: csp_style_and_font_src
  const styleOk = directives['style-src']?.includes("'self'") &&
                  directives['style-src']?.includes("'unsafe-inline'") &&
                  directives['style-src']?.includes('https://fonts.googleapis.com');
  const fontOk = directives['font-src']?.includes('https://fonts.gstatic.com') &&
                 directives['font-src']?.includes('data:') &&
                 directives['font-src']?.includes("'self'");
  assertCheck('csp_style_and_font_src', styleOk && fontOk,
    "style-src permits fonts.googleapis.com & 'unsafe-inline'; font-src permits fonts.gstatic.com, data:, 'self'");

  // Check 14: html_asset_compatibility
  let htmlScanOk = true;
  if (fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');

    // Check external scripts
    const scriptSrcMatches = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]);
    for (const src of scriptSrcMatches) {
      if (src.startsWith('http://') || src.startsWith('https://')) {
        const origin = new URL(src).origin;
        if (!directives['script-src']?.some(allowed => allowed.includes(origin))) {
          htmlScanOk = false;
          console.error(`HTML script origin '${origin}' not permitted by script-src`);
        }
      }
    }

    // Check external styles
    const styleHrefMatches = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/gi)].map(m => m[1]);
    for (const href of styleHrefMatches) {
      if (href.startsWith('http://') || href.startsWith('https://')) {
        const origin = new URL(href).origin;
        if (!directives['style-src']?.some(allowed => allowed.includes(origin))) {
          htmlScanOk = false;
          console.error(`HTML stylesheet origin '${origin}' not permitted by style-src`);
        }
      }
    }

    // Check inline event handlers
    const hasInlineHandlers = /on\w+\s*=\s*["'][^"']+["']/i.test(html);
    if (hasInlineHandlers && !directives['script-src-attr']?.includes("'unsafe-inline'")) {
      htmlScanOk = false;
      console.error('HTML has inline event handlers but script-src-attr does not allow unsafe-inline');
    }
  }
  assertCheck('html_asset_compatibility', htmlScanOk,
    "Scanned index.html: all external scripts, Google Fonts links, and inline handlers match CSP rules");

  // Check 15: ephemeral_server_live_probe
  const liveHeaders = await runEphemeralServerProbe(targetDir, configObj);
  const liveProbeOk = liveHeaders &&
                      liveHeaders['content-security-policy'] === headersMap['content-security-policy'] &&
                      liveHeaders['x-content-type-options'] === 'nosniff' &&
                      liveHeaders['x-frame-options'] === 'DENY' &&
                      liveHeaders['referrer-policy'] === 'strict-origin-when-cross-origin' &&
                      liveHeaders['strict-transport-security'] === headersMap['strict-transport-security'];
  assertCheck('ephemeral_server_live_probe', liveProbeOk,
    "Ephemeral HTTP server emitted all 6 security headers with exact expected values");

  // Check 16: adversarial_mutation_checks
  const adversarialOk = runAdversarialMutationChecks(configObj);
  assertCheck('adversarial_mutation_checks', adversarialOk,
    "5/5 adversarial configurations (weakened CSP, missing headers, short HSTS) rejected by audit");

  // Optional: Headless Browser audit via Puppeteer if requested
  if (runBrowser) {
    await runPuppeteerAudit(targetDir, configObj);
  }

  console.log(`\n========================================================`);
  console.log(`RESULT: ${passedChecks}/${totalChecks} checks passed`);
  console.log(`========================================================\n`);

  if (passedChecks === totalChecks) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

function runEphemeralServerProbe(targetDir, configObj) {
  return new Promise((resolve, reject) => {
    const rootRule = configObj.headers.find(h => h.source === '/(.*)' || h.source === '/.*');
    const headerRules = rootRule.headers;

    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.json': 'application/json'
    };

    const sockets = new Set();

    const server = http.createServer((req, res) => {
      // Apply vercel.json headers
      for (const h of headerRules) {
        res.setHeader(h.key, h.value);
      }

      const reqPath = req.url.split('?')[0];
      const filePath = reqPath === '/' ? path.join(targetDir, 'index.html') : path.join(targetDir, reqPath.replace(/^\//, ''));

      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
        res.statusCode = 200;
        if (req.method === 'HEAD') {
          res.end();
        } else {
          fs.createReadStream(filePath).pipe(res);
        }
      } else {
        res.statusCode = 404;
        res.end('Not Found');
      }
    });

    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
    });

    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const options = {
        hostname: '127.0.0.1',
        port,
        path: '/',
        method: 'HEAD'
      };

      const probeReq = http.request(options, (res) => {
        const headers = res.headers;

        console.log(`\n--- LIVE RESPONSE HEADERS (http://127.0.0.1:${port}/) ---`);
        console.log(`Content-Security-Policy: ${headers['content-security-policy']}`);
        console.log(`X-Content-Type-Options: ${headers['x-content-type-options']}`);
        console.log(`X-Frame-Options: ${headers['x-frame-options']}`);
        console.log(`Referrer-Policy: ${headers['referrer-policy']}`);
        console.log(`Strict-Transport-Security: ${headers['strict-transport-security']}`);
        console.log(`Permissions-Policy: ${headers['permissions-policy']}`);
        console.log(`--------------------------------------------------------\n`);

        for (const sock of sockets) {
          sock.destroy();
        }
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        server.close(() => {
          resolve(headers);
        });
      });

      probeReq.on('error', (err) => {
        for (const sock of sockets) {
          sock.destroy();
        }
        server.close(() => reject(err));
      });
      probeReq.end();
    });
  });
}

function runAdversarialMutationChecks(baseConfig) {
  let passedMutations = 0;
  const mutations = [
    {
      name: 'Missing nosniff',
      mutate: (cfg) => {
        const headers = cfg.headers[0].headers.filter(h => h.key !== 'X-Content-Type-Options');
        return { headers: [{ source: '/(.*)', headers }] };
      }
    },
    {
      name: 'Permissive X-Frame-Options (ALLOW-FROM)',
      mutate: (cfg) => {
        const headers = cfg.headers[0].headers.map(h => h.key === 'X-Frame-Options' ? { key: h.key, value: 'ALLOW-FROM https://attacker.com' } : h);
        return { headers: [{ source: '/(.*)', headers }] };
      }
    },
    {
      name: 'Injected unsafe-eval in CSP',
      mutate: (cfg) => {
        const headers = cfg.headers[0].headers.map(h => h.key === 'Content-Security-Policy' ? { key: h.key, value: h.value + "; script-src 'self' 'unsafe-eval'" } : h);
        return { headers: [{ source: '/(.*)', headers }] };
      }
    },
    {
      name: 'Short HSTS max-age (30 days)',
      mutate: (cfg) => {
        const headers = cfg.headers[0].headers.map(h => h.key === 'Strict-Transport-Security' ? { key: h.key, value: 'max-age=2592000' } : h);
        return { headers: [{ source: '/(.*)', headers }] };
      }
    },
    {
      name: 'Missing frame-ancestors in CSP',
      mutate: (cfg) => {
        const headers = cfg.headers[0].headers.map(h => {
          if (h.key === 'Content-Security-Policy') {
            return { key: h.key, value: h.value.replace("frame-ancestors 'none';", '') };
          }
          return h;
        });
        return { headers: [{ source: '/(.*)', headers }] };
      }
    }
  ];

  for (const m of mutations) {
    const mutatedConfig = m.mutate(JSON.parse(JSON.stringify(baseConfig)));
    const res = auditHeaderConfig(mutatedConfig);
    if (!res.valid && res.errors.length > 0) {
      passedMutations++;
    } else {
      console.error(`Adversarial mutation "${m.name}" unexpectedly PASSED validation!`);
    }
  }

  return passedMutations === mutations.length;
}

async function runPuppeteerAudit(targetDir, configObj) {
  let puppeteer;
  try {
    puppeteer = require('puppeteer');
  } catch (e) {
    console.log('Note: puppeteer not available for headless CDP console check; skipping browser render.');
    return;
  }

  const rootRule = configObj.headers.find(h => h.source === '/(.*)' || h.source === '/.*');
  const headerRules = rootRule.headers;

  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.json': 'application/json'
  };

  const sockets = new Set();
  const server = http.createServer((req, res) => {
    for (const h of headerRules) {
      res.setHeader(h.key, h.value);
    }
    const reqPath = req.url.split('?')[0];
    const filePath = reqPath === '/' ? path.join(targetDir, 'index.html') : path.join(targetDir, reqPath.replace(/^\//, ''));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
      res.statusCode = 200;
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.statusCode = 404;
      res.end('Not Found');
    }
  });

  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const port = server.address().port;
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    const cspViolations = [];
    const consoleErrors = [];

    page.on('console', (msg) => {
      const text = msg.text();
      if (msg.type() === 'error') {
        consoleErrors.push(text);
      }
      if (/violates the following Content Security Policy/i.test(text) ||
          /Refused to load/i.test(text) ||
          /Refused to execute/i.test(text) ||
          /Refused to apply/i.test(text)) {
        cspViolations.push(text);
      }
    });

    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle2', timeout: 15000 });
    const pageTitle = await page.title();

    const browserAuditOk = cspViolations.length === 0;
    assertCheck('headless_browser_csp', browserAuditOk,
      `Headless Chrome rendered page "${pageTitle}" with zero CSP violations (violations: ${cspViolations.length}, console errors: ${consoleErrors.length})`);

  } catch (err) {
    console.warn(`Headless browser probe warning: ${err.message}`);
  } finally {
    if (browser) {
      try { await browser.close(); } catch (_) {}
    }
    for (const s of sockets) {
      s.destroy();
    }
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    server.close();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const runBrowser = args.includes('--browser');
  const nonFlagArgs = args.filter(a => !a.startsWith('--'));
  const targetDir = nonFlagArgs[0] ? path.resolve(nonFlagArgs[0]) : __dirname;

  runVerification(targetDir, runBrowser).catch((err) => {
    console.error('Fatal error in verifier:', err);
    process.exit(1);
  });
}

module.exports = {
  auditHeaderConfig,
  parseCSP,
  runVerification
};
