'use strict';

/**
 * Test Suite for DEMO-BRIDGE-01
 * =============================
 * Verifies all acceptance criteria specified in _PROPOSALS.md (lines 6659-6673):
 * 1. AC1: --specialist plumbing bundled -> produces handoff artifact naming verified 469 line,
 *         reachable ?specialist= slug, preview with 0 invented stats/claims, exits 0 with receipt.
 * 2. AC2: unbundled vertical -> flags DEMO_NOT_AVAILABLE with reason + fallback, writes NO promise
 *         of live call, exits non-zero.
 * 3. AC3: absent inventory -> marks UNVERIFIED (never GREEN) for bundled repo persona, fails loud
 *         on unknown vertical.
 * 4. AC4: Safety grep proves no Twilio mutate, no dial, no outbound send, no secret leaked.
 * 5. AC5: Spanish parity in handoff artifact.
 * 6. AC6: Leads loaded from leads.json and events.jsonl fallback replay.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');
const { spawnSync } = require('child_process');

// Robust module resolution for demo_bridge
function resolveDemoBridge() {
  const candidates = [
    path.join(__dirname, 'demo_bridge.js'),
    path.join(__dirname, '..', '02_Production_Apps', 'Marketing_Agents', 'demo_bridge.js'),
    path.join(__dirname, '..', 'Marketing_Agents', 'demo_bridge.js'),
    'C:/Users/17549/worktrees/_lanes/foreman-gemini/DHV CORP/Series_C/02_Production_Apps/Marketing_Agents/demo_bridge.js',
    'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/Marketing_Agents/demo_bridge.js'
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

const BRIDGE_SCRIPT = resolveDemoBridge();
const demoBridgeMod = require(BRIDGE_SCRIPT);
const {
  runDemoBridge,
  resolveReachability,
  renderDemoHandoff,
  loadSOT,
  loadDeployedInventory,
} = demoBridgeMod;

function resolveSpecialistsLib() {
  const candidates = [
    path.join(path.dirname(BRIDGE_SCRIPT), 'lib', 'specialists'),
    path.join(__dirname, 'lib', 'specialists'),
    path.join(__dirname, '..', '02_Production_Apps', 'Marketing_Agents', 'lib', 'specialists')
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch {}
  }
  return require('./lib/specialists');
}

const specialistsLib = resolveSpecialistsLib();

let pass = 0;
let fail = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✅ ${name}`);
    pass++;
  } catch (e) {
    console.error(`❌ ${name}`);
    console.error(e.stack || e.message);
    fail++;
  }
}

const createdTempDirs = [];
function createTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix || 'demobridge_test_'));
  createdTempDirs.push(dir);
  return dir;
}

function cleanupTempDirs() {
  for (const d of createdTempDirs) {
    try {
      if (fs.existsSync(d)) {
        fs.rmSync(d, { recursive: true, force: true });
      }
    } catch {}
  }
}

// Test 1: AC1 Bundled specialist produces valid handoff artifact, exits 0, receipt written
test('AC1: Bundled specialist (plumbing) produces handoff artifact, verified 469 line, 0 invented stats, exits 0', () => {
  const tmpDir = createTempDir('ac1_');
  const dataDir = path.join(tmpDir, 'data');
  const demosDir = path.join(dataDir, 'demos');
  fs.mkdirSync(demosDir, { recursive: true });

  const leads = {
    'lead_plumb_01': {
      id: 'lead_plumb_01',
      business: 'Apex Plumbing Co',
      specialist: 'plumbing',
      stage: 'demo_ready',
      track: 'B',
      flags: []
    }
  };
  fs.writeFileSync(path.join(dataDir, 'leads.json'), JSON.stringify(leads, null, 2));

  const sotPath = path.join(tmpDir, 'VOICE_ROUTING_SOT.json');
  fs.writeFileSync(sotPath, JSON.stringify({
    cloud_run_base_url: 'https://angel-voice-server-211137469227.us-central1.run.app',
    demo_line: { phone: '+14699166767', display: '(469) 916-6767' },
    dedicated_dids: { '+17543342877': 'plumbing' }
  }));

  const inventoryPath = path.join(tmpDir, 'deployed_personas.json');
  fs.writeFileSync(inventoryPath, JSON.stringify({
    deployed_personas: ['claims', 'plumbing', 'hvac', 'roofing']
  }));

  const res = spawnSync(process.execPath, [
    BRIDGE_SCRIPT,
    '--lead', 'lead_plumb_01',
    '--specialist', 'plumbing',
    '--data-dir', dataDir,
    '--out-dir', demosDir,
    '--sot', sotPath,
    '--inventory', inventoryPath
  ], { encoding: 'utf8', timeout: 15000 });

  assert.strictEqual(res.status, 0, `Expected exit 0, got ${res.status}: ${res.stderr}`);

  // Check handoff artifact exists
  const handoffFile = path.join(demosDir, 'lead_plumb_01.handoff.md');
  assert.ok(fs.existsSync(handoffFile), 'Handoff artifact must exist');

  const content = fs.readFileSync(handoffFile, 'utf8');
  assert.ok(content.includes('+14699166767'), 'Must include verified 469 line');
  assert.ok(content.includes('?specialist=plumbing') || content.includes('`plumbing`'), 'Must include specialist slug');
  assert.ok(content.includes('REACHABLE (VERIFIED)'), 'Must show verified reachability badge');
  assert.ok(content.includes('GATE 3 NOTICE'), 'Must contain Gate 3 Outbound Hold notice');

  // Verify zero invented statistics in the artifact
  assert.ok(!/\b\d{2,3}%\b/.test(content), 'Must not contain invented percentages');
  assert.ok(!/\bsaved \$\d+/i.test(content), 'Must not contain invented dollar savings');

  // Check receipt written
  const receiptFile = path.join(demosDir, 'demo_bridge_receipts.jsonl');
  assert.ok(fs.existsSync(receiptFile), 'Receipt file must exist');
  const receipts = fs.readFileSync(receiptFile, 'utf8').trim().split('\n').map(JSON.parse);
  assert.strictEqual(receipts.length, 1);
  assert.strictEqual(receipts[0].reachability, 'REACHABLE (VERIFIED)');
  assert.strictEqual(receipts[0].exitCode, 0);
  assert.strictEqual(receipts[0].verified_number, '+14699166767');
});

// Test 2: AC2 Unbundled vertical flags DEMO_NOT_AVAILABLE, writes NO promise of live call, exits non-zero
test('AC2: Unbundled vertical (dental) flags DEMO_NOT_AVAILABLE, writes no live call promise, exits non-zero', () => {
  const tmpDir = createTempDir('ac2_');
  const dataDir = path.join(tmpDir, 'data');
  const demosDir = path.join(dataDir, 'demos');
  fs.mkdirSync(demosDir, { recursive: true });

  const leads = {
    'lead_dental_01': {
      id: 'lead_dental_01',
      business: 'Smile Care Dental',
      specialist: 'dental',
      stage: 'demo_ready',
      track: 'B',
      flags: []
    }
  };
  fs.writeFileSync(path.join(dataDir, 'leads.json'), JSON.stringify(leads, null, 2));

  const sotPath = path.join(tmpDir, 'VOICE_ROUTING_SOT.json');
  fs.writeFileSync(sotPath, JSON.stringify({
    cloud_run_base_url: 'https://angel-voice-server-211137469227.us-central1.run.app',
    demo_line: { phone: '+14699166767', display: '(469) 916-6767' }
  }));

  const inventoryPath = path.join(tmpDir, 'deployed_personas.json');
  fs.writeFileSync(inventoryPath, JSON.stringify({
    deployed_personas: ['claims', 'plumbing', 'hvac', 'roofing'] // dental NOT bundled!
  }));

  const res = spawnSync(process.execPath, [
    BRIDGE_SCRIPT,
    '--lead', 'lead_dental_01',
    '--specialist', 'dental',
    '--data-dir', dataDir,
    '--out-dir', demosDir,
    '--sot', sotPath,
    '--inventory', inventoryPath
  ], { encoding: 'utf8', timeout: 15000 });

  assert.notStrictEqual(res.status, 0, 'Must exit non-zero on unbundled vertical');

  // Must NOT produce a handoff artifact promising a live call
  const handoffFile = path.join(demosDir, 'lead_dental_01.handoff.md');
  assert.ok(!fs.existsSync(handoffFile), 'Must NOT write handoff artifact for unbundled vertical');

  // Verify lead in store was flagged
  const updatedLeads = JSON.parse(fs.readFileSync(path.join(dataDir, 'leads.json'), 'utf8'));
  const targetLead = updatedLeads['lead_dental_01'];
  assert.ok(targetLead.flags.includes('DEMO_NOT_AVAILABLE'), 'Lead must have DEMO_NOT_AVAILABLE flag');
  assert.ok(targetLead.demo_not_available_reason.includes('NOT bundled on deployed container'), 'Must specify reason');
  assert.ok(targetLead.nearest_fallback, 'Must specify nearest fallback');

  // Verify receipt records failure loud
  const receiptFile = path.join(demosDir, 'demo_bridge_receipts.jsonl');
  assert.ok(fs.existsSync(receiptFile), 'Receipt file must exist');
  const receipts = fs.readFileSync(receiptFile, 'utf8').trim().split('\n').map(JSON.parse);
  assert.strictEqual(receipts[0].reachability, 'DEMO_NOT_AVAILABLE');
  assert.strictEqual(receipts[0].exitCode, 1);
});

// Test 3: AC3 Absent inventory marks UNVERIFIED for known repo persona, fails loud on unknown vertical
test('AC3: Absent inventory degrades to UNVERIFIED (never GREEN) and fails loud on unknown vertical', () => {
  const tmpDir = createTempDir('ac3_');
  const dataDir = path.join(tmpDir, 'data');
  const demosDir = path.join(dataDir, 'demos');
  fs.mkdirSync(demosDir, { recursive: true });

  const absentInventoryPath = path.join(tmpDir, 'non_existent_inventory.json');
  const sotPath = path.join(tmpDir, 'VOICE_ROUTING_SOT.json');
  fs.writeFileSync(sotPath, JSON.stringify({
    cloud_run_base_url: 'https://angel-voice-server-211137469227.us-central1.run.app',
    demo_line: { phone: '+14699166767', display: '(469) 916-6767' }
  }));

  // 3a. Known repo vertical (hvac) with absent inventory -> UNVERIFIED (never GREEN)
  const resHvac = spawnSync(process.execPath, [
    BRIDGE_SCRIPT,
    '--specialist', 'hvac',
    '--data-dir', dataDir,
    '--out-dir', demosDir,
    '--sot', sotPath,
    '--inventory', absentInventoryPath
  ], { encoding: 'utf8', timeout: 15000 });

  assert.strictEqual(resHvac.status, 0, `Expected 0 for known repo fallback, got ${resHvac.status}`);
  const files = fs.readdirSync(demosDir).filter(f => f.endsWith('.handoff.md'));
  assert.ok(files.length > 0, 'Handoff artifact must be generated');
  const hvacContent = fs.readFileSync(path.join(demosDir, files[0]), 'utf8');
  assert.ok(hvacContent.includes('UNVERIFIED'), 'Badge must state UNVERIFIED');
  assert.ok(!hvacContent.includes('REACHABLE (VERIFIED)'), 'Badge must NEVER be false GREEN (VERIFIED)');

  // 3b. Completely unknown vertical -> FAILS LOUD
  const resUnknown = spawnSync(process.execPath, [
    BRIDGE_SCRIPT,
    '--specialist', 'crypto_arbitrage_unknown',
    '--data-dir', dataDir,
    '--out-dir', demosDir,
    '--sot', sotPath,
    '--inventory', absentInventoryPath
  ], { encoding: 'utf8', timeout: 15000 });

  assert.notStrictEqual(resUnknown.status, 0, 'Unknown vertical must exit non-zero');
});

// Test 4: AC4 Safety check: Grep proves no Twilio mutate / dial / send / deploy reachable
test('AC4: Safety grep proves zero Twilio mutate, dial, outbound send, or deploy calls in code', () => {
  const code = fs.readFileSync(BRIDGE_SCRIPT, 'utf8');

  // Prohibited operational actions in pure-node preflight
  assert.ok(!/\.incomingPhoneNumbers\b/i.test(code), 'Must not call Twilio IncomingPhoneNumbers');
  assert.ok(!/\.calls\.create\b/i.test(code), 'Must not call Twilio calls.create');
  assert.ok(!/\.messages\.create\b/i.test(code), 'Must not call Twilio messages.create');
  assert.ok(!/process\.env\.TWILIO_AUTH_TOKEN\b/.test(code), 'Must not reference live secrets');
  assert.ok(!/\bgcloud\s+run\s+deploy\b/i.test(code), 'Must not trigger gcloud deploy');
  assert.ok(!/\bschtasks\b/i.test(code), 'Must not add Windows scheduled tasks');
});

// Test 5: AC5 Spanish language parity in artifact
test('AC5: Spanish language parity present in staged handoff artifact', () => {
  const sot = loadSOT(path.join(__dirname, '..', 'Enterprise_Core', 'VOICE_ROUTING_SOT.json'));
  const inventoryState = loadDeployedInventory(path.join(__dirname, '..', 'Enterprise_Core', 'deployed_personas.json'));
  const reachability = resolveReachability({ specialistSlug: 'roofing', sot, inventoryState });

  const lead = { id: 'lead_roof_es', business: 'Techos del Norte', specialist: 'roofing' };
  const specConfig = specialistsLib.load('roofing');

  const artifact = renderDemoHandoff({
    lead,
    specialistConfig: specConfig,
    reachability,
    sot,
    timestamp: '2026-08-19T12:00:00.000Z'
  });

  assert.ok(artifact.includes('Spanish Parity'), 'Must contain Spanish Parity section');
  assert.ok(artifact.includes('Escuchará'), 'Must contain Spanish preview narrative');
  assert.ok(artifact.includes('Especialista de Techos'), 'Must contain Spanish persona title');
});

// Test 6: AC6 Event log replay when leads.json is absent
test('AC6: Replays lead state from events.jsonl when leads.json is absent', () => {
  const tmpDir = createTempDir('ac6_');
  const dataDir = path.join(tmpDir, 'data');
  const demosDir = path.join(dataDir, 'demos');
  fs.mkdirSync(demosDir, { recursive: true });

  // Write events.jsonl with lead
  const events = [
    { ts: '2026-08-18T10:00:00Z', leadId: 'lead_replayed_01', type: 'lead_captured', specialist: 'plumbing', business: 'Replayed Plumbing' },
    { ts: '2026-08-18T10:05:00Z', leadId: 'lead_replayed_01', type: 'stage_demo_ready' }
  ];
  fs.writeFileSync(path.join(dataDir, 'events.jsonl'), events.map(e => JSON.stringify(e)).join('\n') + '\n');

  const sotPath = path.join(__dirname, '..', 'Enterprise_Core', 'VOICE_ROUTING_SOT.json');
  const inventoryPath = path.join(__dirname, '..', 'Enterprise_Core', 'deployed_personas.json');

  const res = spawnSync(process.execPath, [
    BRIDGE_SCRIPT,
    '--lead', 'lead_replayed_01',
    '--data-dir', dataDir,
    '--out-dir', demosDir,
    '--sot', sotPath,
    '--inventory', inventoryPath
  ], { encoding: 'utf8', timeout: 15000 });

  assert.strictEqual(res.status, 0, `Expected exit 0, got ${res.status}: ${res.stderr}`);
  const handoff = path.join(demosDir, 'lead_replayed_01.handoff.md');
  assert.ok(fs.existsSync(handoff), 'Handoff file for replayed lead must exist');
  const txt = fs.readFileSync(handoff, 'utf8');
  assert.ok(txt.includes('Replayed Plumbing'), 'Handoff must contain business name from event log');
});

cleanupTempDirs();

console.log(`\n========================================`);
console.log(`DEMO-BRIDGE-01 Test Results: ${pass} passed, ${fail} failed`);
console.log(`========================================\n`);

process.exitCode = fail ? 1 : 0;
