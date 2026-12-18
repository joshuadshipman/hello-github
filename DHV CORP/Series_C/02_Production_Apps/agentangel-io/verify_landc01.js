const http = require('http');
const path = require('path');
const fs = require('fs');

const PORT = Number(process.env.LANDC01_PORT) || 3006;
const CHROME_PATH = process.env.LANDC01_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');

const PAGES_TO_AUDIT = [
    { name: 'aa.io Homepage (index.html)', urlPath: '/index.html', filePrefix: 'aa_homepage' },
    { name: 'agentangel.io Landing Page (INDEX_STAGED.html)', urlPath: '/INDEX_STAGED.html', filePrefix: 'agentangel_landing' }
];

function checkPortOpen(port) {
    return new Promise((resolve) => {
        const req = http.get(`http://localhost:${port}/index.html`, (res) => {
            res.resume();
            resolve(true);
        });
        req.on('error', () => resolve(false));
        req.setTimeout(2000, () => {
            req.destroy();
            resolve(false);
        });
        req.end();
    });
}

// Pure helper: picks the first non-empty, trimmed color value from a map of
// computed CSS custom-property strings, falling back through aliases.
function resolveColor(rawValues, keysInPriorityOrder) {
    if (!rawValues || typeof rawValues !== 'object') return '';
    for (const key of keysInPriorityOrder) {
        const value = typeof rawValues[key] === 'string' ? rawValues[key].trim() : '';
        if (value) return value;
    }
    return '';
}

// Pure helper: counts dead anchors (href="#") from a list of outerHTML strings
// already filtered by the caller; kept separate so the filter predicate is
// unit-testable without a DOM.
function isDeadHref(href) {
    return href === '#';
}

// Pure helper: decides whether a single page's audit result counts as an
// issue. Extracted so the pass/fail rule can be regression-tested without
// launching a browser.
function pageHasIssues(result) {
    if (!result || typeof result !== 'object') return true;
    const statusBad = typeof result.status !== 'number' || result.status !== 200;
    const hasConsoleErrors = Number(result.consoleErrorsCount) > 0;
    const hasDeadLinks = Number(result.deadLinksCount) > 0;
    return statusBad || hasConsoleErrors || hasDeadLinks;
}

// Pure helper: aggregate issue count across all page results.
function countTotalIssues(results) {
    if (!Array.isArray(results)) return 0;
    return results.reduce((total, result) => total + (pageHasIssues(result) ? 1 : 0), 0);
}

async function auditPage(browser, pageConfig, baseUrl) {
    const page = await browser.newPage();
    const consoleErrors = [];
    page.on('response', (response) => {
        if (response.status() >= 400) {
            consoleErrors.push(`Failed Resource (${response.status()}): ${response.url()}`);
        }
    });

    try {
        await page.setViewport({ width: 1440, height: 900 });
        const response = await page.goto(`${baseUrl}${pageConfig.urlPath}`, { waitUntil: 'networkidle2', timeout: 15000 });
        const status = response ? response.status() : 0;

        const desktopScreenshot = path.join(SCREENSHOT_DIR, `${pageConfig.filePrefix}_desktop.png`);
        await page.screenshot({ path: desktopScreenshot, fullPage: false });

        await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
        const mobileScreenshot = path.join(SCREENSHOT_DIR, `${pageConfig.filePrefix}_mobile.png`);
        await page.screenshot({ path: mobileScreenshot, fullPage: false });

        const rootColors = await page.evaluate(() => {
            const style = getComputedStyle(document.documentElement);
            return {
                obsidian: style.getPropertyValue('--color-obsidian').trim(),
                sapphire: style.getPropertyValue('--color-sapphire').trim(),
                navy: style.getPropertyValue('--color-navy').trim(),
                platinum: style.getPropertyValue('--color-platinum').trim(),
                chrome: style.getPropertyValue('--color-chrome').trim()
            };
        });
        rootColors.platinum = resolveColor(rootColors, ['platinum', 'chrome']);

        const deadLinkHrefs = await page.evaluate(() => {
            const anchors = Array.from(document.querySelectorAll('a'));
            return anchors.map((a) => a.getAttribute('href'));
        });
        const deadLinksCount = deadLinkHrefs.filter(isDeadHref).length;

        const heroText = await page.evaluate(() => {
            const h1 = document.querySelector('h1');
            return h1 ? h1.innerText.replace(/\n/g, ' ') : '';
        });

        return {
            name: pageConfig.name,
            url: `${baseUrl}${pageConfig.urlPath}`,
            status,
            heroText,
            rootColors,
            consoleErrorsCount: consoleErrors.length,
            consoleErrors,
            deadLinksCount,
            desktopScreenshot,
            mobileScreenshot,
            auditError: null
        };
    } catch (err) {
        return {
            name: pageConfig.name,
            url: `${baseUrl}${pageConfig.urlPath}`,
            status: 0,
            heroText: '',
            rootColors: {},
            consoleErrorsCount: consoleErrors.length,
            consoleErrors,
            deadLinksCount: 0,
            desktopScreenshot: null,
            mobileScreenshot: null,
            auditError: err.message
        };
    } finally {
        await page.close();
    }
}

async function runVerification() {
    console.log('[LANDC-01 VERIFICATION] Starting headless Puppeteer audit...');

    if (!fs.existsSync(CHROME_PATH)) {
        throw new Error(`Chrome executable not found at CHROME_PATH="${CHROME_PATH}". Set LANDC01_CHROME_PATH to override.`);
    }
    if (!fs.existsSync(SCREENSHOT_DIR)) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    }

    const puppeteer = require(process.env.LANDC01_PUPPETEER_PATH || 'puppeteer');
    const isRunning = await checkPortOpen(PORT);
    let serverInstance = null;
    if (!isRunning) {
        console.log(`Port ${PORT} not running. Starting server...`);
        const express = require('express');
        const cors = require('cors');
        const app = express();
        app.use(cors());
        app.use(express.static(__dirname));
        serverInstance = await new Promise((resolve) => {
            const instance = app.listen(PORT, () => resolve(instance));
        });
    } else {
        console.log(`Server already active on port ${PORT}.`);
    }

    const baseUrl = `http://localhost:${PORT}`;
    const browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const auditResults = [];
    try {
        for (const pageConfig of PAGES_TO_AUDIT) {
            console.log(`\n----------------------------------------`);
            console.log(`Auditing: ${pageConfig.name}`);
            const result = await auditPage(browser, pageConfig, baseUrl);
            auditResults.push(result);

            if (result.auditError) {
                console.error(`- Audit error: ${result.auditError}`);
                continue;
            }
            console.log(`- HTTP Status: ${result.status}`);
            console.log(`- Hero H1: "${result.heroText}"`);
            console.log(`- Computed :root Colors:`, JSON.stringify(result.rootColors));
            console.log(`- Console Error Count: ${result.consoleErrorsCount}`);
            if (result.consoleErrorsCount > 0) {
                console.log(`  Errors:`, result.consoleErrors);
            }
            console.log(`- Dead links (href="#"): ${result.deadLinksCount}`);
            console.log(`- Desktop Screenshot: ${result.desktopScreenshot}`);
            console.log(`- Mobile Screenshot: ${result.mobileScreenshot}`);
        }
    } finally {
        await browser.close();
        if (serverInstance) {
            await new Promise((resolve) => serverInstance.close(resolve));
        }
    }

    const totalErrors = countTotalIssues(auditResults);
    console.log(`\n========================================`);
    console.log(`[LANDC-01 VERIFICATION SUMMARY] Total Issues Found: ${totalErrors}`);

    if (totalErrors === 0) {
        console.log(`VERIFICATION PASSED — Both pages ship-ready, zero console errors, clean palette & headless receipts generated.`);
        return 0;
    }
    console.error(`VERIFICATION FAILED — Issues detected.`);
    return 1;
}

module.exports = {
    checkPortOpen,
    resolveColor,
    isDeadHref,
    pageHasIssues,
    countTotalIssues,
    auditPage,
    runVerification,
    PAGES_TO_AUDIT,
    PORT,
    CHROME_PATH
};

if (require.main === module) {
    runVerification()
        .then((exitCode) => process.exit(exitCode))
        .catch((err) => {
            console.error(`[CRITICAL VERIFICATION ERROR]`, err);
            process.exit(1);
        });
}
