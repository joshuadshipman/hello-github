#!/usr/bin/env node
/* _selftest_p1_perf_fonts01.js — P1-PERF-FONTS01 proof-of-render.
 * Loads the 5 pages converted off Google Fonts in headless Chrome and asserts:
 *   1. zero network requests to fonts.googleapis.com / fonts.gstatic.com
 *   2. computed body font-family never leads with Inter/Outfit/JetBrains Mono (the Google-hosted faces removed)
 * $0: local Chrome + local puppeteer. No network.
 */
const path = require('path');
const puppeteer = require('C:/Users/17549/node_modules/puppeteer');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const APPS = path.resolve(__dirname);
const PAGES = [
  'agentangel-io/calls.html',
  'agentangel-io/contact.html',
  'agentangel-io/contact.template.html',
  'claims_demo_flow_presentation.html',
  'client_portal/dashboard.html',
];

let failures = 0;

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--allow-file-access-from-files'],
  });

  for (const p of PAGES) {
    const file = path.join(APPS, p);
    const tab = await browser.newPage();
    const googleReqs = [];
    tab.on('request', (req) => {
      const u = req.url();
      if (u.includes('fonts.googleapis.com') || u.includes('fonts.gstatic.com')) googleReqs.push(u);
    });
    await tab.goto('file:///' + file.replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
    const bodyFont = await tab.evaluate(() => getComputedStyle(document.body).fontFamily);

    const ok1 = googleReqs.length === 0;
    console.log(`[${ok1 ? 'PASS' : 'FAIL'}] ${p} -- zero Google Fonts requests (found ${googleReqs.length})`);
    if (!ok1) { failures++; console.log('    ' + googleReqs.join(', ')); }

    const bannedFace = /\bInter\b|\bOutfit\b|JetBrains Mono/.test(bodyFont);
    const ok2 = !bannedFace;
    console.log(`[${ok2 ? 'PASS' : 'FAIL'}] ${p} -- computed body font-family drops banned remote face (got: ${bodyFont})`);
    if (!ok2) failures++;

    await tab.close();
  }

  await browser.close();
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
})();
