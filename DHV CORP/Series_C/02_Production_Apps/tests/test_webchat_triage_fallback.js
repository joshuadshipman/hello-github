/**
 * test_webchat_triage_fallback.js
 * =============================================================================
 * Authority: Law T0.1, Law T1.21, Law T3.1, Law T1.29c, Law T4.2
 * Task: CHATBOT-PUBLIC-WEBCHAT-TRIAGE-02
 * 
 * Verifies public webchat triage, direct telephony fallback, SMS auto-textback,
 * and Texas Insurance Code §4101 compliance notice.
 * =============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const BASE_DIR = path.resolve(__dirname, '..', '..');
const WIDGET_PATH = path.join(BASE_DIR, '02_Production_Apps', 'agentangel-io', 'assets', 'webchat_widget.js');

console.log('=== Running test_webchat_triage_fallback ===');

// 1. Physical presence and syntax validity
console.log('  [1/5] Checking webchat_widget.js presence and syntax...');
assert.ok(fs.existsSync(WIDGET_PATH), `Widget file missing: ${WIDGET_PATH}`);
const content = fs.readFileSync(WIDGET_PATH, 'utf8');
assert.doesNotThrow(() => {
  new vm.Script(content);
}, 'Syntax error in webchat_widget.js');
console.log('  [1/5] Syntax valid: OK');

// 2. Direct telephony integration
console.log('  [2/5] Asserting direct telephone line integration...');
assert.ok(content.includes('tel:+14699166767'), 'Widget missing direct phone URI: tel:+14699166767');
assert.ok(content.includes('(469) 916-6767'), 'Widget missing formatted 469 intake phone number');
console.log('  [2/5] Direct telephony line integration: OK');

// 3. SMS Auto-Textback integration
console.log('  [3/5] Asserting SMS auto-textback fallback...');
assert.ok(content.includes('sms:+14699166767'), 'Widget missing SMS fallback URI: sms:+14699166767');
assert.ok(content.includes('Text Auto-Reply'), 'Widget missing Text Auto-Reply button label');
console.log('  [3/5] SMS auto-textback fallback: OK');

// 4. Texas Insurance Code §4101 compliance notice
console.log('  [4/5] Asserting Texas Insurance Code §4101 legal conduit notice...');
assert.ok(content.includes('TX Ins. Code §4101 Notice:'), 'Widget missing TX Ins. Code §4101 Notice header');
assert.ok(content.includes('Administrative communications conduit only'), 'Widget missing conduit disclaimer');
assert.ok(content.includes('formal adjudication reserved to licensed insurer'), 'Widget missing insurer adjudication reservation');
console.log('  [4/5] Texas Insurance Code §4101 compliance notice: OK');

// 5. Dual-modality support (Human Rep & AI Agent)
console.log('  [5/5] Asserting dual-modality greeting and rep info...');
assert.ok(content.includes('AGENTANGEL_IS_HUMAN_ONLINE'), 'Widget missing human online detection');
assert.ok(content.includes('JD — Founder & Claims Specialist'), 'Widget missing JD human specialist profile');
assert.ok(content.includes('AgentAngel AI Agent'), 'Widget missing AI Agent fallback profile');
console.log('  [5/5] Dual-modality support: OK');

console.log('\n=== test_webchat_triage_fallback: 100% PASS ===');
