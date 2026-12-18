'use strict';

/**
 * audit_preview_deployment.js
 * ============================================================================
 * Production preview deployment audit agent for agentangel.io (Series C).
 * Verifies HTTP response codes, redirects, title metadata, and primary H1
 * headers across canonical claims collection routes.
 *
 * Hardened for:
 *   - Clean module exports & side-effect-free imports (T0.7 / T3)
 *   - Configurable target domain, timeouts, and output destination
 *   - Redirect loop & max-redirect boundary protection
 *   - Safe HTML entity decoding & robust regex tag extraction
 *   - Zero-crash streaming buffer handling with byte caps
 *   - Dependency injection for hermetic, deterministic test suites
 * ============================================================================
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DEFAULT_TARGET_DOMAIN = 'https://aaio-2026-08-02.vercel.app';
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB ceiling
const DEFAULT_OUTPUT_FILE = 'audit_report_claims_preview.json';

const claimsCollectionRoutes = Object.freeze([
  '',
  'claims',
  'claims_fnol_specialist',
  'claims_auditor_ai',
  'claims_authority_engine',
  'claimtrack',
  'auto_claims_specialist_command',
  'auto_claims_technical_presentation',
  'claims_tpa_carriers',
  'claims_advisory_sprints',
  'claims_demo',
  'uat_human_reviewed_calls',
  'uat_bot_to_human_calls',
  'privacy',
  'contact',
  'consultations',
  'sms-opt-in',
  'sms-terms',
  'success',
  'cancel'
]);

/**
 * Normalizes route path with leading slash.
 * @param {string} route
 * @returns {string}
 */
function normalizeRoute(route) {
  if (typeof route !== 'string') return '/';
  const trimmed = route.trim();
  if (trimmed === '' || trimmed === '/') return '/';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/**
 * Decodes common HTML entities.
 * @param {string} str
 * @returns {string}
 */
function decodeHtmlEntities(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

/**
 * Extracts page title from HTML string.
 * @param {string} html
 * @param {number|string} statusCode
 * @returns {string}
 */
function extractTitle(html, statusCode) {
  if (typeof html !== 'string') html = '';
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const cleaned = decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim());
    if (cleaned.length > 0) return cleaned;
  }
  if (statusCode === 404) return '404 NOT FOUND';
  if (statusCode === 'TIMEOUT') return 'TIMEOUT';
  if (statusCode === 'ERROR') return 'ERROR';
  return 'No <title>';
}

/**
 * Extracts first H1 heading text from HTML string.
 * @param {string} html
 * @param {number|string} statusCode
 * @returns {string}
 */
function extractH1(html, statusCode) {
  if (typeof html !== 'string') html = '';
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) {
    const stripped = h1Match[1].replace(/<[^>]+>/g, '');
    const cleaned = decodeHtmlEntities(stripped.replace(/\s+/g, ' ').trim());
    if (cleaned.length > 0) return cleaned;
  }
  if (statusCode === 404) return '404 NOT FOUND';
  if (statusCode === 'TIMEOUT') return 'TIMEOUT';
  if (statusCode === 'ERROR') return 'ERROR';
  return 'No <h1>';
}

/**
 * Performs a single HTTP GET request with timeout and size cap guards.
 * @param {string} urlString
 * @param {object} [options]
 * @returns {Promise<{statusCode: number|string, location: string|null, data: string, error?: string}>}
 */
function fetchUrl(urlString, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxResponseBytes || DEFAULT_MAX_RESPONSE_BYTES;
  const userAgent = options.userAgent || 'Mozilla/5.0 (compatible; DHV-AuditAgent/1.0)';

  return new Promise((resolve) => {
    let urlObj;
    try {
      urlObj = new URL(urlString);
    } catch (parseErr) {
      return resolve({
        statusCode: 'ERROR',
        location: null,
        data: '',
        error: `Invalid URL: ${parseErr.message}`
      });
    }

    const client = urlObj.protocol === 'https:' ? https : http;
    const reqOptions = {
      headers: { 'User-Agent': userAgent },
      timeout: timeoutMs
    };

    let req;
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (req) {
        req.removeAllListeners();
      }
      resolve(result);
    };

    try {
      req = client.get(urlString, reqOptions, (res) => {
        let byteCount = 0;
        const chunks = [];

        res.on('data', (chunk) => {
          byteCount += chunk.length;
          if (byteCount > maxBytes) {
            req.destroy();
            finish({
              statusCode: 'ERROR',
              location: res.headers.location || null,
              data: Buffer.concat(chunks).toString('utf8'),
              error: `Response exceeded max allowed size of ${maxBytes} bytes`
            });
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          finish({
            statusCode: res.statusCode,
            location: res.headers.location || null,
            data: body
          });
        });

        res.on('error', (err) => {
          finish({
            statusCode: 'ERROR',
            location: res.headers.location || null,
            data: Buffer.concat(chunks).toString('utf8'),
            error: err.message
          });
        });
      });
    } catch (syncErr) {
      return finish({
        statusCode: 'ERROR',
        location: null,
        data: '',
        error: syncErr.message
      });
    }

    req.on('timeout', () => {
      req.destroy();
      finish({
        statusCode: 'TIMEOUT',
        location: null,
        data: '',
        error: `Request timed out after ${timeoutMs}ms`
      });
    });

    req.on('error', (err) => {
      finish({
        statusCode: 'ERROR',
        location: null,
        data: '',
        error: err.message
      });
    });
  });
}

/**
 * Resolves a redirect target URL against the base domain or current URL.
 * @param {string} location
 * @param {string} currentUrl
 * @param {string} baseDomain
 * @returns {string}
 */
function resolveRedirect(location, currentUrl, baseDomain) {
  if (!location) return currentUrl;
  if (location.startsWith('//')) {
    const schemeMatch = /^([a-z][a-z0-9+.-]*:)/i.exec(currentUrl);
    const scheme = schemeMatch ? schemeMatch[1] : 'https:';
    return `${scheme}${location}`;
  }
  try {
    return new URL(location, currentUrl).toString();
  } catch (_) {
    if (location.startsWith('/')) {
      const cleanBase = baseDomain.replace(/\/+$/, '');
      return `${cleanBase}${location}`;
    }
    return `${baseDomain.replace(/\/+$/, '')}/${location}`;
  }
}

/**
 * Determines whether a route's terminal result represents a cross-system
 * handoff failure (consumed by CI/CD promotion gates such as
 * verify_prospect_gate). Any non-2xx terminal HTTP status, or a transport
 * ERROR/TIMEOUT sentinel, is a failure -- not just ERROR/TIMEOUT. This keeps
 * the pass/fail contract consistent for every downstream consumer of the
 * report (gate scripts, Second Brain sync, dashboards) instead of each one
 * re-deriving its own definition of "broken".
 * @param {number|string} statusCode
 * @returns {boolean}
 */
function isFailureStatus(statusCode) {
  if (statusCode === 'ERROR' || statusCode === 'TIMEOUT') return true;
  if (typeof statusCode === 'number') return statusCode < 200 || statusCode >= 400;
  return true;
}

/**
 * Executes full preview audit across specified or canonical routes.
 * @param {object} [options]
 * @returns {Promise<Array<object>>}
 */
async function auditPreview(options = {}) {
  const targetDomain = (options.targetDomain || process.env.TARGET_DOMAIN || DEFAULT_TARGET_DOMAIN).replace(/\/+$/, '');
  const routes = Array.isArray(options.routes) && options.routes.length > 0 ? options.routes : claimsCollectionRoutes;
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  const maxRedirects = typeof options.maxRedirects === 'number' ? options.maxRedirects : DEFAULT_MAX_REDIRECTS;
  const fetcher = typeof options.fetcher === 'function' ? options.fetcher : (url) => fetchUrl(url, { timeoutMs });
  const logger = options.logger || console;
  const silent = Boolean(options.silent);

  const report = [];

  for (const route of routes) {
    const normRoute = normalizeRoute(route);
    const initialUrl = normRoute === '/' ? `${targetDomain}/` : `${targetDomain}${normRoute}`;
    let currentUrl = initialUrl;
    let redirectCount = 0;
    const visited = new Set([currentUrl]);

    let res = await fetcher(currentUrl);
    let finalStatus = res.statusCode;
    let finalContent = res.data || '';
    let lastError = res.error || null;

    while (
      typeof finalStatus === 'number' &&
      finalStatus >= 300 &&
      finalStatus < 400 &&
      res.location &&
      redirectCount < maxRedirects
    ) {
      redirectCount++;
      const nextUrl = resolveRedirect(res.location, currentUrl, targetDomain);
      if (visited.has(nextUrl)) {
        lastError = `Redirect loop detected at ${nextUrl}`;
        break;
      }
      visited.add(nextUrl);
      currentUrl = nextUrl;
      res = await fetcher(currentUrl);
      finalStatus = res.statusCode;
      finalContent = res.data || '';
      if (res.error) lastError = res.error;
    }

    const title = extractTitle(finalContent, finalStatus);
    const h1 = extractH1(finalContent, finalStatus);
    const ok = !isFailureStatus(finalStatus) && !lastError;

    report.push({
      route: normRoute,
      url: initialUrl,
      finalUrl: currentUrl,
      finalStatus,
      title,
      h1,
      sizeBytes: Buffer.byteLength(finalContent, 'utf8'),
      redirectCount,
      error: lastError,
      ok
    });
  }

  if (!silent && logger && typeof logger.log === 'function') {
    logger.log(`--- PREVIEW AUDIT RESULTS (${targetDomain}) ---`);
    report.forEach((r) => {
      const titleSnippet = r.title.length > 50 ? `${r.title.substring(0, 47)}...` : r.title;
      logger.log(`[${r.finalStatus}] ${r.url} | Title: ${titleSnippet} | Bytes: ${r.sizeBytes}`);
    });
  }

  const shouldSave = options.saveFile !== false;
  if (shouldSave) {
    const outPath = options.outputPath || path.join(process.cwd(), DEFAULT_OUTPUT_FILE);
    try {
      // Write to a sibling temp file then rename, so any cross-system
      // process polling outPath (e.g. Second Brain sync, a deploy gate)
      // never observes a partially-written JSON payload.
      const tmpPath = `${outPath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(report, null, 2), 'utf8');
      fs.renameSync(tmpPath, outPath);
      if (!silent && logger && typeof logger.log === 'function') {
        logger.log(`Audit report written to: ${outPath}`);
      }
    } catch (writeErr) {
      if (!silent && logger && typeof logger.error === 'function') {
        logger.error(`Failed to write audit report to ${outPath}: ${writeErr.message}`);
      }
    }
  }

  return report;
}

/**
 * CLI execution handler.
 */
async function runCli() {
  const cliDomain = process.argv[2] || process.env.TARGET_DOMAIN || DEFAULT_TARGET_DOMAIN;
  const outPath = process.argv[3] || process.env.AUDIT_OUTPUT_FILE || DEFAULT_OUTPUT_FILE;

  try {
    const report = await auditPreview({
      targetDomain: cliDomain,
      outputPath: outPath,
      saveFile: true,
      silent: false
    });
    const hasFailures = report.some((r) => !r.ok);
    process.exitCode = hasFailures ? 1 : 0;
  } catch (err) {
    console.error('Fatal audit failure:', err.message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  runCli();
}

module.exports = {
  DEFAULT_TARGET_DOMAIN,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_MAX_RESPONSE_BYTES,
  DEFAULT_OUTPUT_FILE,
  claimsCollectionRoutes,
  normalizeRoute,
  decodeHtmlEntities,
  extractTitle,
  extractH1,
  resolveRedirect,
  isFailureStatus,
  fetchUrl,
  auditPreview,
  runCli
};
