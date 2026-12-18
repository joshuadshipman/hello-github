/**
 * Regression self-test for first_pilot_launch_roofing.js (BACKLOG-FAIL-SC-001).
 * Guards against recurrence of the "Unexpected identifier 'html'" syntax
 * failure that put SC-001 in a 30m cooldown loop, and confirms the pilot
 * runs end-to-end at $0 (local simulation mode, no metered API calls).
 *
 * Run: node first_pilot_launch_roofing.selftest.js
 * Exit 0 = pass, non-zero = fail.
 */
const { execFileSync } = require('child_process');
const path = require('path');

const TARGET = path.join(__dirname, 'first_pilot_launch_roofing.js');

function assert(cond, message) {
    if (!cond) throw new Error('SELFTEST FAIL: ' + message);
}

// 1) Syntax must be valid (this is the exact failure mode SC-001 hit).
execFileSync(process.execPath, ['--check', TARGET], { stdio: 'pipe' });

// 2) Module must load and expose its contract.
delete require.cache[require.resolve(TARGET)];
const mod = require(TARGET);
assert(typeof mod.launchPilot === 'function', 'launchPilot export missing');
assert(typeof mod.renderHtml === 'function', 'renderHtml export missing');
assert(typeof mod.importLeadsFromCsv === 'function', 'importLeadsFromCsv export missing');

// 3) Must run end-to-end with no GHL_API_KEY (i.e. $0, no metered call).
delete process.env.GHL_API_KEY;
mod.launchPilot().then((result) => {
    assert(result.total >= 1, 'expected at least the demo lead to run');
    assert(result.success === result.total, 'expected all leads to sync in simulation mode');
    assert(result.failed === 0, 'expected zero failures in simulation mode');

    // 4) Rendered HTML must be well-formed enough to serve (non-empty, has doctype).
    const html = mod.renderHtml();
    assert(typeof html === 'string' && html.startsWith('<!DOCTYPE html>'), 'renderHtml output malformed');

    console.log('SELFTEST PASS:', JSON.stringify(result));
    process.exit(0);
}).catch((err) => {
    console.error('SELFTEST FAIL:', err.message);
    process.exit(1);
});
