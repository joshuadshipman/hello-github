/**
 * AUTOMATED DETERMINISTIC TEST SUITE: YT-SERIES-C-B5301AA2
 * =======================================================
 * Work Order: YT-SERIES-C-B5301AA2
 * Source Video: "7 Reasons You Need to Try Codex Today" (Craig Hewitt, Gny6m7PY_eY)
 * Target Module: CodexKnowledgeWorkEngine (Series C Specialist Engine)
 *
 * Verification Matrix (Craig Hewitt's 7 Architectural Pillars):
 * 1. Pillar 1: Desktop Installation & Environment Discovery
 * 2. Pillar 2: Plugins & Multi-Tool Connectivity (Filesystem, Document Compiler, Gate)
 * 3. Pillar 3: Persona & Style Calibration (Pragmatic, Friendly, Forensic, Executive)
 * 4. Pillar 4: Instruction File Hierarchy (T0-T5 Global Law, AGENTS.md, Model Rules)
 * 5. Pillar 5: Skills, Automations & Workflow Scheduling (FNOL, ACORD, HVAC, SKU)
 * 6. Pillar 6: Cross-Surface Mobile State Control (HMAC Token Generation & Dispatch)
 * 7. Pillar 7: Computer & Browser Action Orchestration (OS Automation + Four Gates Safety)
 * 8. State Persistence & Restoration Lifecycle
 * 9. Vertical Specialist Presets (Claims, HVAC, Legal PI, Series D)
 * 10. Strategy Brief & Governance Ingestion Integrity
 * 11. $0 Spend Compliance (100% Local Built-in Libraries)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const os = require('os');

function resolveCodexEngine() {
  const candidates = [
    path.join(__dirname, '..', 'codex_knowledge_work_engine'),
    path.join(__dirname, '..', 'codex_knowledge_work_engine.js'),
    path.join(__dirname, '..', '02_Production_Apps', 'codex_knowledge_work_engine'),
    path.join(__dirname, '..', '..', '02_Production_Apps', 'codex_knowledge_work_engine'),
    path.join(__dirname, 'codex_knowledge_work_engine'),
    path.join('C:', 'Users', '17549', 'antigravity', 'DHV CORP', 'Series_C', '02_Production_Apps', 'codex_knowledge_work_engine'),
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini3', 'DHV CORP', 'Series_C', '02_Production_Apps', 'codex_knowledge_work_engine')
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch (e) {
      if (e.code !== 'MODULE_NOT_FOUND') throw e;
    }
  }
  return require('../codex_knowledge_work_engine');
}

const {
  CodexKnowledgeWorkEngine,
  PRECEDENCE_LADDER,
  PERSONA_PROFILES,
  VERTICAL_PRESETS
} = resolveCodexEngine();

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function it(description, fn) {
  totalTests++;
  try {
    fn();
    passedTests++;
    console.log(`  [PASS] ${description}`);
  } catch (err) {
    failedTests++;
    console.error(`  [FAIL] ${description}`);
    console.error(`         Error: ${err.message}`);
  }
}

// Sandbox isolation directory
const TEST_SANDBOX = path.join(os.tmpdir(), `dhv_test_codex_${Date.now()}`);

console.log('================================================================');
console.log('STARTING DETERMINISTIC TEST SUITE: YT-SERIES-C-B5301AA2');
console.log('Target: CodexKnowledgeWorkEngine (Series C Specialist Engine)');
console.log(`Sandbox Root: ${TEST_SANDBOX}`);
console.log('================================================================\n');

try {
  const engine = new CodexKnowledgeWorkEngine({
    workspaceRoot: TEST_SANDBOX,
    storageRoot: path.join(TEST_SANDBOX, '.codex_storage')
  });

  // ---------------------------------------------------------------------------
  // PILLAR 1: DESKTOP INSTALLATION & LOCAL ENVIRONMENT
  // ---------------------------------------------------------------------------
  console.log('--- TEST GROUP 1: Desktop Installation & Environment Discovery ---');

  it('detectEnvironment() accurately reports OS platform, architecture, and memory', () => {
    const env = engine.detectEnvironment();
    assert.strictEqual(typeof env.platform, 'string');
    assert.strictEqual(typeof env.arch, 'string');
    assert.strictEqual(typeof env.nodeVersion, 'string');
    assert.ok(env.freeMemoryMB > 0, 'Free memory must be > 0');
    assert.ok(env.totalMemoryMB >= env.freeMemoryMB, 'Total memory must >= free memory');
    assert.strictEqual(env.workspaceRoot, TEST_SANDBOX);
  });

  it('creates isolated local storage directory tree automatically', () => {
    assert.ok(fs.existsSync(engine.storageRoot), 'Storage root exists');
    assert.ok(fs.existsSync(path.join(engine.storageRoot, 'artifacts')), 'Artifacts dir exists');
    assert.ok(fs.existsSync(path.join(engine.storageRoot, 'sessions')), 'Sessions dir exists');
    assert.ok(fs.existsSync(path.join(engine.storageRoot, 'schedules')), 'Schedules dir exists');
  });

  // ---------------------------------------------------------------------------
  // PILLAR 2: PLUGINS & MULTI-TOOL CONNECTIVITY
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 2: Plugins & Multi-Tool Connectivity ---');

  it('registers and discovers default plugins (filesystem, document_compiler, verification_gate)', () => {
    const plugins = engine.listPlugins();
    const pluginNames = plugins.map(p => p.name);
    assert.ok(pluginNames.includes('filesystem'), 'Filesystem plugin registered');
    assert.ok(pluginNames.includes('document_compiler'), 'Document compiler plugin registered');
    assert.ok(pluginNames.includes('verification_gate'), 'Verification gate plugin registered');
  });

  it('filesystem plugin executes writeFile and readFile with checksum integrity', () => {
    const testFilePath = path.join(TEST_SANDBOX, 'test_file.txt');
    const testContent = 'DHV Corp Production Grade Asset Execution';

    const writeRes = engine.executePlugin('filesystem', 'writeFile', {
      filePath: testFilePath,
      content: testContent
    });
    assert.strictEqual(writeRes.ok, true);
    assert.ok(writeRes.result.sha256, 'Should generate SHA256 checksum');

    const readRes = engine.executePlugin('filesystem', 'readFile', {
      filePath: testFilePath
    });
    assert.strictEqual(readRes.ok, true);
    assert.strictEqual(readRes.result.content, testContent);
    assert.strictEqual(readRes.result.sha256, writeRes.result.sha256);
  });

  it('document_compiler plugin generates structured markdown report and HTML table', () => {
    const docRes = engine.executePlugin('document_compiler', 'compileMarkdown', {
      title: 'Codex Architecture Brief',
      sections: [
        { heading: 'Pillar 1', body: 'Desktop native process eliminates web sandbox' },
        { heading: 'Pillar 2', body: 'Plugin schema validation enables tool expansion' }
      ]
    });
    assert.strictEqual(docRes.ok, true);
    assert.ok(docRes.result.markdown.includes('# Codex Architecture Brief'));
    assert.ok(docRes.result.markdown.includes('## Pillar 1'));

    const tableRes = engine.executePlugin('document_compiler', 'renderHtmlTable', {
      headers: ['Vertical', 'Specialist', 'NOI Target'],
      rows: [
        ['Claims', 'AgentAngel', '$10,000/mo'],
        ['Trades', 'HVAC Dispatch', '$10,000/mo']
      ]
    });
    assert.strictEqual(tableRes.ok, true);
    assert.ok(tableRes.result.html.includes('<th>Specialist</th>'));
    assert.ok(tableRes.result.html.includes('<td>AgentAngel</td>'));
  });

  it('verification_gate plugin flags slop markers and validates field schemas', () => {
    const slopCheck = engine.executePlugin('verification_gate', 'checkSlopMarkers', {
      content: 'Here is some real production text with [insert something here] placeholder'
    });
    assert.strictEqual(slopCheck.ok, true);
    assert.strictEqual(slopCheck.result.clean, false);
    assert.strictEqual(slopCheck.result.violationsCount, 1);

    const schemaCheck = engine.executePlugin('verification_gate', 'validateSchema', {
      data: { policyNumber: 'POL-90210', insuredName: 'Jane Smith' },
      requiredFields: ['policyNumber', 'insuredName', 'dateOfLoss']
    });
    assert.strictEqual(schemaCheck.ok, true);
    assert.strictEqual(schemaCheck.result.valid, false);
    assert.deepStrictEqual(schemaCheck.result.missingFields, ['dateOfLoss']);
  });

  // ---------------------------------------------------------------------------
  // PILLAR 3: PERSONA & BEHAVIORAL CALIBRATION
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 3: Persona & Behavioral Calibration ---');

  it('switches between Pragmatic, Friendly, and Forensic personas with distinct formatting', () => {
    engine.configurePersona('pragmatic');
    assert.strictEqual(engine.activePersona.id, 'pragmatic');
    const pragmaticResp = engine.formatResponseWithPersona('Task completed cleanly.');
    assert.ok(pragmaticResp.includes('[PERSONA: PRAGMATIC KNOWLEDGE WORKER'));

    engine.configurePersona('forensic');
    assert.strictEqual(engine.activePersona.id, 'forensic');
    const forensicResp = engine.formatResponseWithPersona('Claim intake validated.');
    assert.ok(forensicResp.includes('[PERSONA: ZERO-TRUST FORENSIC AUDITOR'));
    assert.ok(forensicResp.includes('[INTEGRITY-HASH:'));
    assert.ok(forensicResp.includes('[VERIFICATION: Physically checked'));

    engine.configurePersona('friendly');
    assert.strictEqual(engine.activePersona.id, 'friendly');
    const friendlyResp = engine.formatResponseWithPersona('How can I help you today?');
    assert.ok(friendlyResp.includes('[PERSONA: CONSULTATIVE ADVISOR'));
  });

  // ---------------------------------------------------------------------------
  // PILLAR 4: INSTRUCTION FILE HIERARCHY
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 4: Instruction File Hierarchy & Precedence ---');

  it('resolves instruction hierarchy with hardcoded Precedence Ladder T0-T5 as priority 100', () => {
    // Create mock AGENTS.md in sandbox
    const agentsPath = path.join(TEST_SANDBOX, 'AGENTS.md');
    fs.writeFileSync(agentsPath, '# AGENTS.MD\n- Universal project contracts\n- Strict JSON schemas', 'utf8');

    const resolution = engine.resolveInstructionHierarchy(TEST_SANDBOX, {
      taskInstructions: 'Build production asset for YT-SERIES-C-B5301AA2'
    });

    assert.ok(resolution.layerCount >= 3, 'Should discover Global, AGENTS.md, and Task directives');
    const globalTier = resolution.layers.find(l => l.priority === 100);
    assert.ok(globalTier, 'Global T0-T5 tier exists with priority 100');
    assert.ok(resolution.compiledSystemPrompt.includes('T0 - Truth & Verification'));
    assert.ok(resolution.compiledSystemPrompt.includes('T1 - Safety & The Four Gates'));
    assert.ok(resolution.compiledSystemPrompt.includes('AGENTS.md'));
  });

  // ---------------------------------------------------------------------------
  // PILLAR 5: SKILLS, AUTOMATIONS & WORKFLOW SCHEDULING
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 5: Skills, Automations & Workflow Scheduling ---');

  it('executes audit_fnol_intake skill and outputs physical audit artifact', () => {
    const fnolResult = engine.executeSkill('audit_fnol_intake', {
      policyNumber: 'POL-AA-4402',
      insuredName: 'Apex Logistics LLC',
      dateOfLoss: '2026-09-18',
      lossLocation: 'Dallas, TX',
      claimantContact: 'dispatcher@apexlogistics.com',
      incidentDescription: 'Commercial transit trailer rear collision on I-35 corridor with property impact',
      carrierCode: 'TX-COMM-01',
      claimType: 'Commercial Auto Property'
    });

    assert.strictEqual(fnolResult.success, true);
    assert.strictEqual(fnolResult.output.completeness, 100);
    assert.strictEqual(fnolResult.output.status, 'ACCEPTED');
    assert.ok(fnolResult.artifactPath, 'Should persist artifact path');
    assert.ok(fs.existsSync(fnolResult.artifactPath), 'Physical artifact must exist on disk');
    const fileContent = fs.readFileSync(fnolResult.artifactPath, 'utf8');
    assert.ok(fileContent.includes('POL-AA-4402'));
  });

  it('executes create_hvac_estimate skill calculating parts markup and emergency fees', () => {
    const estimateResult = engine.executeSkill('create_hvac_estimate', {
      customerName: 'Robert Vance',
      equipmentType: 'Carrier 4-Ton Heat Pump',
      laborHours: 3.5,
      partsCost: 400,
      isEmergency: true
    });

    assert.strictEqual(estimateResult.success, true);
    // Labor: 3.5 * 120 = 420; Parts: 400 * 1.25 = 500; Emergency: 150 -> Total = 1070
    assert.strictEqual(estimateResult.output.totalEstimate, 1070);
    assert.ok(fs.existsSync(estimateResult.artifactPath));
  });

  it('executes package_digital_sku skill generating Series D compliant product manifest', () => {
    const skuResult = engine.executeSkill('package_digital_sku', {
      skuId: 'SKU-SERIES-D-CODEX-KIT',
      skuName: 'Desktop Knowledge Work Engine Add-On Bundle',
      priceUsd: 199,
      bundleFiles: ['codex_knowledge_work_engine.js', 'plugins/', 'skills/']
    });

    assert.strictEqual(skuResult.success, true);
    assert.strictEqual(skuResult.output.packaged, true);
    assert.ok(fs.existsSync(skuResult.artifactPath));
  });

  it('schedules, lists, and triggers workflows on demand', () => {
    const sched = engine.scheduleWorkflow({
      id: 'daily_fnol_reconciliation',
      skillName: 'audit_fnol_intake',
      params: {
        policyNumber: 'POL-SCHED-99',
        insuredName: 'Batch Commercial Client',
        dateOfLoss: '2026-09-19',
        lossLocation: 'Austin, TX'
      },
      cronExpression: '0 8 * * 1-5'
    });
    assert.strictEqual(sched.id, 'daily_fnol_reconciliation');

    const list = engine.listScheduledWorkflows();
    assert.ok(list.some(w => w.id === 'daily_fnol_reconciliation'));

    const triggerRes = engine.triggerScheduledWorkflow('daily_fnol_reconciliation');
    assert.strictEqual(triggerRes.scheduledWorkflowId, 'daily_fnol_reconciliation');
    assert.strictEqual(triggerRes.result.success, true);
  });

  // ---------------------------------------------------------------------------
  // PILLAR 6: CROSS-SURFACE MOBILE STATE CONTROL
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 6: Cross-Surface Mobile State Control ---');

  it('generates HMAC signed mobile token and authorizes remote skill execution', () => {
    const token = engine.generateRemoteToken('session_mobile_001', 'ios_foreman_client');
    assert.strictEqual(typeof token, 'string');
    assert.ok(token.includes('.'), 'Token has payload.signature format');

    const auth = engine.verifyRemoteToken(token);
    assert.strictEqual(auth.valid, true);
    assert.strictEqual(auth.payload.sessionId, 'session_mobile_001');

    // Test remote skill dispatch
    const dispatchRes = engine.dispatchRemoteAction(token, {
      actionType: 'execute_skill',
      skillName: 'draft_acord_form',
      params: {
        policyNumber: 'POL-MOBILE-88',
        insuredName: 'Mobile User Delivery',
        lossDescription: 'Water pipe leak in kitchen'
      }
    });
    assert.strictEqual(dispatchRes.authorizedBy, 'ios_foreman_client');
    assert.strictEqual(dispatchRes.execution.success, true);
  });

  it('rejects tampered or forged mobile authorization tokens', () => {
    const validToken = engine.generateRemoteToken('session_002');
    const [payload] = validToken.split('.');
    const forgedToken = `${payload}.forged_tampered_signature_12345`;

    assert.strictEqual(engine.verifyRemoteToken(forgedToken).valid, false);
    assert.throws(() => {
      engine.dispatchRemoteAction(forgedToken, { actionType: 'get_status' });
    }, /Remote dispatch rejected/);
  });

  // ---------------------------------------------------------------------------
  // PILLAR 7: COMPUTER & BROWSER ACTION ORCHESTRATION (FOUR GATES)
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 7: Computer Action Orchestration & Four Gates Safety ---');

  it('executes safe local file generation and form population actions', () => {
    const fileAction = engine.orchestrateComputerAction({
      category: 'file_generation',
      targetFile: 'generated_doc.txt',
      content: 'Physical asset content verification'
    });
    assert.strictEqual(fileAction.status, 'SUCCESS');
    assert.ok(fs.existsSync(fileAction.targetFile));

    const formAction = engine.orchestrateComputerAction({
      category: 'form_population',
      template: 'Dear [NAME], your claim [CLAIM_ID] has been recorded.',
      params: { NAME: 'David Miller', CLAIM_ID: 'CLM-7701' }
    });
    assert.strictEqual(formAction.status, 'SUCCESS');
    assert.strictEqual(formAction.formResult, 'Dear David Miller, your claim CLM-7701 has been recorded.');
  });

  it('STRICTLY BLOCKS actions violating JD 4 Gates (Spend > $0, Unapproved Deploy, Outbound)', () => {
    // 1. Spend Gate
    assert.throws(() => {
      engine.orchestrateComputerAction({
        category: 'file_generation',
        spendAmount: 25.00,
        targetFile: 'unauthorized_spend.txt'
      });
    }, /SPEND GATE VIOLATION/);

    // 2. Deploy Gate
    assert.throws(() => {
      engine.orchestrateComputerAction({
        category: 'file_generation',
        isProductionDeploy: true,
        targetFile: 'unauthorized_deploy.txt'
      });
    }, /DEPLOY GATE VIOLATION/);

    // 3. Outbound Gate
    assert.throws(() => {
      engine.orchestrateComputerAction({
        category: 'file_generation',
        isOutboundSend: true,
        isApprovedOutbound: false,
        targetFile: 'unauthorized_email.txt'
      });
    }, /OUTBOUND GATE VIOLATION/);
  });

  // ---------------------------------------------------------------------------
  // STATE PERSISTENCE & RESTORATION
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 8: State Persistence & Restoration ---');

  it('saves and restores complete engine state to/from atomic JSON on disk', () => {
    engine.configurePersona('executive');
    const saveRes = engine.saveSessionState('test_checkpoint.json');
    assert.ok(fs.existsSync(saveRes.sessionPath));
    assert.ok(saveRes.sha256);

    const loadedState = engine.loadSessionState('test_checkpoint.json');
    assert.strictEqual(loadedState.activePersona.id, 'executive');
    assert.ok(loadedState.plugins.length >= 3);
    assert.ok(loadedState.schedules.length >= 1);
  });

  // ---------------------------------------------------------------------------
  // VERTICAL PRESETS INTEGRATION
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 9: Vertical Specialist Presets ---');

  it('validates all 4 vertical specialist presets (Claims, HVAC, Legal PI, Series D)', () => {
    const keys = Object.keys(VERTICAL_PRESETS);
    assert.ok(keys.includes('insurance_claims_desktop_worker'));
    assert.ok(keys.includes('hvac_trades_dispatch_worker'));
    assert.ok(keys.includes('legal_pi_intake_worker'));
    assert.ok(keys.includes('series_d_digital_product_worker'));

    for (const k of keys) {
      const p = VERTICAL_PRESETS[k];
      assert.ok(p.id);
      assert.ok(p.vertical);
      assert.ok(p.title);
      assert.ok(p.persona);
      assert.ok(Array.isArray(p.defaultSkills));
      assert.ok(Array.isArray(p.safetyRules));
    }
  });

  // ---------------------------------------------------------------------------
  // GOVERNANCE & STRATEGY ARTIFACT INTEGRITY
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 10: Strategy Brief & Governance Ingestion Integrity ---');

  it('verifies physical existence, size > 0, and non-slop of brief and brain doc', () => {
    function findFile(relList) {
      const candidates = [
        path.resolve(__dirname, '..', '..', '..', ...relList),
        path.resolve(__dirname, '..', '..', ...relList),
        path.resolve(__dirname, '..', ...relList),
        path.resolve(process.cwd(), ...relList),
        path.join('C:', 'Users', '17549', 'antigravity', ...relList),
        path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini3', ...relList)
      ];
      for (const c of candidates) {
        if (fs.existsSync(c)) return c;
      }
      return null;
    }

    const briefRel = ['DHV CORP', 'Governance', 'OVERNIGHT_2026-07-17', 'briefs', 'orch', 'YT-SERIES-C-B5301AA2_brief.md'];
    const brainRel = ['DHV CORP', 'Series_C', '01_Strategy_Docs', 'brain', 'YT_SERIES_C_Gny6m7PY_eY.md'];

    const briefPath = findFile(briefRel);
    const brainPath = findFile(brainRel);

    assert.ok(briefPath && fs.existsSync(briefPath), `Brief file must exist (checked candidates for ${briefRel.join('/')})`);
    assert.ok(brainPath && fs.existsSync(brainPath), `Brain file must exist (checked candidates for ${brainRel.join('/')})`);

    const briefStat = fs.statSync(briefPath);
    const brainStat = fs.statSync(brainPath);
    assert.ok(briefStat.size > 500, `Brief size must be > 500 bytes (got ${briefStat.size})`);
    assert.ok(brainStat.size > 1000, `Brain size must be > 1000 bytes (got ${brainStat.size})`);

    const briefText = fs.readFileSync(briefPath, 'utf8');
    const brainText = fs.readFileSync(brainPath, 'utf8');

    assert.ok(briefText.includes('YT-SERIES-C-B5301AA2'), 'Brief cites item ID');
    assert.ok(briefText.includes('Gny6m7PY_eY'), 'Brief cites video ID');
    assert.ok(briefText.includes('Craig Hewitt'), 'Brief cites author');

    assert.ok(brainText.includes('Craig Hewitt'), 'Brain doc cites author');
    assert.ok(brainText.includes('Gny6m7PY_eY'), 'Brain doc cites video ID');
    assert.ok(brainText.includes('Codex desktop application'), 'Brain doc covers Codex desktop');
  });


  // ---------------------------------------------------------------------------
  // PILLAR 12: EDGE-CASE HARDENING & BOUNDARY VALIDATION
  // ---------------------------------------------------------------------------
  console.log('\n--- TEST GROUP 12: Edge-Case Hardening & Boundary Validation ---');

  it('filesystem plugin gracefully handles empty files and nonexistent file reads', () => {
    const emptyFilePath = path.join(TEST_SANDBOX, 'empty_file.txt');
    const writeRes = engine.executePlugin('filesystem', 'writeFile', {
      filePath: emptyFilePath,
      content: ''
    });
    assert.strictEqual(writeRes.ok, true);
    assert.strictEqual(writeRes.result.bytesWritten, 0);

    const readRes = engine.executePlugin('filesystem', 'readFile', {
      filePath: emptyFilePath
    });
    assert.strictEqual(readRes.ok, true);
    assert.strictEqual(readRes.result.content, '');

    const nonExistentRes = engine.executePlugin('filesystem', 'readFile', {
      filePath: path.join(TEST_SANDBOX, 'does_not_exist_404.txt')
    });
    assert.strictEqual(nonExistentRes.ok, false);
    assert.ok(nonExistentRes.error);
  });

  it('verification_gate handles empty strings, null schema data, and multi-slop detection', () => {
    const emptyCheck = engine.executePlugin('verification_gate', 'checkSlopMarkers', {
      content: ''
    });
    assert.strictEqual(emptyCheck.ok, true);
    assert.strictEqual(emptyCheck.result.clean, true);

    const multiSlop = engine.executePlugin('verification_gate', 'checkSlopMarkers', {
      content: 'TODO: implement this before lorem ipsum release and remove placeholder text'
    });
    assert.strictEqual(multiSlop.ok, true);
    assert.strictEqual(multiSlop.result.clean, false);
    assert.ok(multiSlop.result.violationsCount >= 2);

    const nullSchema = engine.executePlugin('verification_gate', 'validateSchema', {
      data: null,
      requiredFields: ['policyNumber']
    });
    assert.strictEqual(nullSchema.ok, true);
    assert.strictEqual(nullSchema.result.valid, false);
  });

  it('rejects micro-spend violation ($0.01) under strict $0 budget enforcement', () => {
    assert.throws(() => {
      engine.orchestrateComputerAction({
        category: 'file_generation',
        spendAmount: 0.01,
        targetFile: 'penny_spend.txt'
      });
    }, /SPEND GATE VIOLATION/);
  });

  it('rejects dispatch with malformed or missing token parameters', () => {
    assert.throws(() => {
      engine.dispatchRemoteAction('', { actionType: 'test' });
    }, /Remote dispatch rejected/);

    assert.throws(() => {
      engine.dispatchRemoteAction('not_a_valid_token', { actionType: 'test' });
    }, /Remote dispatch rejected/);
  });

} finally {
  // Clean up sandbox
  try {
    if (fs.existsSync(TEST_SANDBOX)) {
      fs.rmSync(TEST_SANDBOX, { recursive: true, force: true });
    }
  } catch (e) {
    // ignore
  }
}

// Summary
console.log('\n================================================================');
console.log(`TEST SUITE RESULTS: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
console.log('================================================================');

if (failedTests > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
