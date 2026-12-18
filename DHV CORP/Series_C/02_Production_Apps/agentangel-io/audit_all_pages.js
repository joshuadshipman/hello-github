const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const targetDomain = 'https://agentangel.io';
const localDir = __dirname;
const reportPath = path.join(localDir, 'audit_report_prod.json');

const PALETTE = { navy: '#172554', sapphire: '#3B82F6', surface: '#EEF0F4' };
const DOMAIN_CONSUMER = 'aiagentangel.com';
const DOMAIN_PLATFORM = 'agentangel.io';
const MAX_CTA_CLICKS = 2;

function discoverHtmlFiles(dir) {
  return fs.readdirSync(dir)
    .filter(f => f.endsWith('.html'))
    .sort();
}

// Pass 5: 50ms Visual Trust, Mobile UX & CRO Conversion checks (pure, deterministic; no network).
function checkPalette(html) {
  const low = String(html).toLowerCase();
  return {
    navy: low.includes(PALETTE.navy.toLowerCase()),
    sapphire: low.includes(PALETTE.sapphire.toLowerCase()),
    surface: low.includes(PALETTE.surface.toLowerCase())
  };
}

function checkViewport(html) {
  return /<meta[^>]+name=["']viewport["'][^>]*width=device-width[^>]*>/i.test(html);
}

function isResponsive(html) {
  return checkViewport(html) && /@media|clamp\(|max-width/i.test(html);
}

function extractHosts(html) {
  const hosts = new Set();
  const re = /(?:href|src|action)=["']https?:\/\/([^\/"'?#:]+)/gi;
  let m;
  while ((m = re.exec(html)) !== null) hosts.add(m[1].toLowerCase());
  return [...hosts];
}

function domainIsolation(html) {
  const hosts = extractHosts(html);
  const consumer = hosts.some((h) => h === DOMAIN_CONSUMER || h.endsWith('.' + DOMAIN_CONSUMER));
  const platform = hosts.some((h) => h === DOMAIN_PLATFORM || h.endsWith('.' + DOMAIN_PLATFORM));
  return { consumer, platform, isolated: !(consumer && platform), hosts };
}

function realCtas(html) {
  const out = [];
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1].trim();
    if (href === '#' || /^javascript:/i.test(href) || href === '') continue;
    out.push(href);
  }
  return out;
}

function is8kAsset(filenameOrUrl) {
  return /(^|[^a-z0-9])8k([^a-z0-9]|$)|7680x4320/i.test(String(filenameOrUrl));
}

// Builds a local-file link graph (file -> local .html files it links to) for cross-file
// journey analysis, so CTA click-depth can be measured across the whole site, not one page.
function buildJourneyGraph(files, htmlByFile) {
  const graph = {};
  for (const file of files) {
    const html = htmlByFile[file] || '';
    const linked = new Set();
    for (const href of realCtas(html)) {
      const clean = href.split('#')[0].split('?')[0];
      const bare = clean.replace(/^\.?\//, '');
      if (files.includes(bare)) linked.add(bare);
    }
    graph[file] = [...linked];
  }
  return graph;
}

function minClicks(graph, start, target) {
  if (start === target) return 0;
  const seen = new Set([start]);
  let frontier = [start];
  let depth = 0;
  while (frontier.length) {
    depth++;
    const next = [];
    for (const node of frontier) {
      for (const n of graph[node] || []) {
        if (n === target) return depth;
        if (!seen.has(n)) { seen.add(n); next.push(n); }
      }
    }
    frontier = next;
  }
  return Infinity;
}

function ctaWithinNClicks(graph, start, target, maxClicks = MAX_CTA_CLICKS) {
  return minClicks(graph, start, target) <= maxClicks;
}

function fetchUrl(url) {
  return new Promise((resolve) => {
    let client;
    try {
      client = url.startsWith('https') ? https : http;
    } catch (err) {
      resolve({ statusCode: 'ERROR', error: err.message, data: '' });
      return;
    }

    let req;
    try {
      req = client.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 AuditAgent' } }, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            location: res.headers.location || null,
            data,
            headers: res.headers
          });
        });
        res.on('error', (err) => {
          resolve({ statusCode: 'ERROR', error: err.message, data: '' });
        });
      });
    } catch (err) {
      resolve({ statusCode: 'ERROR', error: err.message, data: '' });
      return;
    }

    req.on('error', (err) => {
      resolve({ statusCode: 'ERROR', error: err.message, data: '' });
    });
    req.setTimeout(5000, () => {
      req.destroy();
      resolve({ statusCode: 'TIMEOUT', data: '' });
    });
  });
}

function resolveRedirectUrl(domain, location) {
  if (!location || typeof location !== 'string') {
    return domain;
  }
  if (/^https?:\/\//i.test(location)) {
    return location;
  }
  return location.startsWith('/') ? `${domain}${location}` : `${domain}/${location}`;
}

function extractTitleAndH1(content, finalStatus) {
  const safeContent = typeof content === 'string' ? content : '';
  const titleMatch = safeContent.match(/<title>(.*?)<\/title>/i);
  const h1Match = safeContent.match(/<h1[^>]*>(.*?)<\/h1>/is);

  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : (finalStatus === 404 ? '404 NOT FOUND' : 'No <title>');
  const h1 = h1Match ? h1Match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : (finalStatus === 404 ? '404 NOT FOUND' : 'No <h1>');

  return { title, h1 };
}

const MAX_REDIRECT_HOPS = 5;

async function resolveRedirectChain(firstUrl, firstRes) {
  const chain = [];
  let currentRes = firstRes;
  let currentUrl = firstUrl;
  const visited = new Set([firstUrl]);

  while (
    currentRes.statusCode >= 300 &&
    currentRes.statusCode < 400 &&
    currentRes.location &&
    chain.length < MAX_REDIRECT_HOPS
  ) {
    const nextUrl = resolveRedirectUrl(targetDomain, currentRes.location);
    chain.push(currentRes.location);
    if (visited.has(nextUrl)) {
      break; // redirect loop detected; stop following and surface last known state
    }
    visited.add(nextUrl);
    currentUrl = nextUrl;
    currentRes = await fetchUrl(currentUrl);
  }

  return { finalRes: currentRes, chain };
}

async function auditFile(file) {
  const previewUrl = `${targetDomain}/${file}`;
  const previewRes = await fetchUrl(previewUrl);

  let finalPreviewStatus = previewRes.statusCode;
  let finalPreviewContent = previewRes.data || '';
  let previewRedirectTarget = null;
  let redirectChain = [];

  if (previewRes.statusCode >= 300 && previewRes.statusCode < 400 && previewRes.location) {
    previewRedirectTarget = previewRes.location;
    const { finalRes, chain } = await resolveRedirectChain(previewUrl, previewRes);
    finalPreviewStatus = finalRes.statusCode;
    finalPreviewContent = finalRes.data || '';
    redirectChain = chain;
  }

  const { title, h1 } = extractTitleAndH1(finalPreviewContent, finalPreviewStatus);

  return {
    file,
    previewUrl,
    redirectTarget: previewRedirectTarget,
    redirectChain,
    finalStatus: finalPreviewStatus,
    title,
    h1,
    sizeBytes: finalPreviewContent.length
  };
}

async function auditAll() {
  const localHtmlFiles = discoverHtmlFiles(localDir);
  const report = [];

  for (const file of localHtmlFiles) {
    report.push(await auditFile(file));
  }

  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log('Saved', reportPath, 'with', report.length, 'pages.');
  return report;
}

module.exports = {
  fetchUrl, extractTitleAndH1, auditFile, auditAll, discoverHtmlFiles, resolveRedirectUrl, resolveRedirectChain,
  PALETTE, DOMAIN_CONSUMER, DOMAIN_PLATFORM, MAX_CTA_CLICKS,
  checkPalette, checkViewport, isResponsive, extractHosts, domainIsolation, realCtas, is8kAsset,
  buildJourneyGraph, minClicks, ctaWithinNClicks
};

if (require.main === module) {
  auditAll();
}
