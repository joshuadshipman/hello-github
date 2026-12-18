#!/usr/bin/env node
'use strict';
/* Renders the three customer states of success.html to PNG so they can be judged by eye.
 * A gate pass is not a receipt; the painted page is. */

const { spawn } = require('child_process');
const path = require('path');
const puppeteer = require('C:/Users/17549/node_modules/puppeteer');

const OUT = path.join(__dirname, '_render');
require('fs').mkdirSync(OUT, { recursive: true });

const server = spawn(process.execPath, [path.join(__dirname, 'local_verify.js'), '--serve'], { stdio: 'inherit' });

(async () => {
  await new Promise((r) => setTimeout(r, 1200));
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1000, height: 700, deviceScaleFactor: 2 });

  for (const state of ['cs_paid', 'cs_held', 'cs_unpaid']) {
    await page.goto('http://127.0.0.1:4173/success.html?session_id=' + state, { waitUntil: 'networkidle0' });
    await new Promise((r) => setTimeout(r, 400));
    const file = path.join(OUT, 'success_' + state + '.png');
    await page.screenshot({ path: file });
    // Report the font actually painted, not the font requested.
    const info = await page.evaluate(() => {
      const h1 = document.querySelector('.card h1:not(.hidden), h1');
      const vis = [...document.querySelectorAll('#loading,#ready,#error')].find((e) => !e.classList.contains('hidden'));
      return {
        shown: vis ? vis.id : 'none',
        heading: vis ? vis.querySelector('h1').textContent.trim() : '',
        headingFont: h1 ? getComputedStyle(h1).fontFamily : '',
        bodyFont: getComputedStyle(document.body).fontFamily,
      };
    });
    console.log(state + ' -> ' + path.basename(file) + '  [' + info.shown + '] "' + info.heading + '"');
    console.log('   display=' + info.headingFont + ' body=' + info.bodyFont);
  }

  await browser.close();
  server.kill();
  process.exit(0);
})().catch((e) => { console.error(e); server.kill(); process.exit(1); });
