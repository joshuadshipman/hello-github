'use strict';
// Unit tests for OPP-SC-045 Specialized Voice AI Prompt Engineering Tool. Run: node opp_sc_045_tool_test.js (exit 0 = pass)
const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');
const tool = require('../tools/opp_sc_045_tool.js');

// 1. Embedded self-tests
assert.strictEqual(tool.selfTest(), 9, 'all 9 embedded self-tests must pass');

// 2. CLI demo contract
const demoOut = execFileSync(process.execPath, [
  path.join(__dirname, '..', 'tools', 'opp_sc_045_tool.js'),
  '--demo',
]).toString();
assert.ok(demoOut.includes('Demo Voice AI Prompt Engineer Run:'));
assert.ok(demoOut.includes('groq-cartesia'));
assert.ok(demoOut.includes('100 / 100'));

// 3. CLI audit contract
const auditOut = JSON.parse(
  execFileSync(process.execPath, [
    path.join(__dirname, '..', 'tools', 'opp_sc_045_tool.js'),
    '--audit',
    'Always format your response with markdown bullet points.',
  ]).toString()
);
assert.strictEqual(auditOut.passesVoiceGate, false);
assert.ok(auditOut.issues.some((i) => i.code === 'VISUAL_MARKDOWN_HAZARD'));

// 4. Gate-3 outreach guarantee
const staged = tool.stageOutreach({ tenantName: 'Apex Plumbing' });
assert.strictEqual(staged.sent, false);
assert.strictEqual(staged.status, 'STAGED_PENDING_GATE_3_APPROVAL');
assert.strictEqual(staged.channel, 'hackernews');

console.log('opp_sc_045_tool_test: PASS');
