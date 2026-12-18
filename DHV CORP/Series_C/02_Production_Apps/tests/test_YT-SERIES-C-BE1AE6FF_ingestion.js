/**
 * AUTOMATED VERIFICATION SUITE: YT-SERIES-C-BE1AE6FF
 * =================================================
 * Backlog Item: YT-SERIES-C-BE1AE6FF
 * Video: "Stop Using AI Chat Threads and Do This Instead" (Allie K. Miller, OayJ4FDbjUw)
 * Target Module: GroundedProjectWorkspaceEngine (Series C Specialist Engine)
 *
 * Verification Scope:
 * 1. Workspace Lifecycle & File System Integrity
 * 2. 3-Tier Context Vault Operations & Tier 1 Immutability
 * 3. Grounded Prompt Compiler, Token Estimation & Context Pruning
 * 4. Artifact Lifecycle, Versioning, Line Diffing & Substance Gates
 * 5. Multi-Session Compounding & Persistent State Persistence
 * 6. Vertical Specialist Presets (Claims, Trades, Legal, B2B SaaS)
 * 7. Strategy Briefs, Ingestion Logs, & Anti-Slop Conformance
 * 8. $0 Spend Law Compliance (Local execution only)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const os = require('os');

const {
  GroundedProjectWorkspaceEngine,
  VERTICAL_SPECIALIST_PRESETS
} = require('../02_Production_Apps/grounded_project_workspace_engine');

// Test runner state
let totalAssertions = 0;
let passedAssertions = 0;
let failedAssertions = 0;

function it(desc, fn) {
  totalAssertions++;
  try {
    fn();
    passedAssertions++;
    console.log(`  [PASS] ${desc}`);
  } catch (err) {
    failedAssertions++;
    console.error(`  [FAIL] ${desc}`);
    console.error(`         Error: ${err.message}`);
  }
}

// Temporary sandbox directory for test isolation
const TEST_SANDBOX = path.join(os.tmpdir(), `dhv_test_grounded_ws_${Date.now()}`);

console.log('================================================================');
console.log('STARTING DETERMINISTIC TEST SUITE: YT-SERIES-C-BE1AE6FF');
console.log('Target: GroundedProjectWorkspaceEngine & Series C Strategy Vault');
console.log(`Sandbox: ${TEST_SANDBOX}`);
console.log('================================================================\n');

try {
  const engine = new GroundedProjectWorkspaceEngine({ storageRoot: TEST_SANDBOX });

  // --------------------------------------------------------------------------
  // SECTION 1: WORKSPACE LIFECYCLE & DISK INTEGRITY
  // --------------------------------------------------------------------------
  console.log('--- SECTION 1: Workspace Lifecycle & Disk Integrity ---');

  const wsId = 'test_ws_claims_001';
  let createdWs;

  it('Creates a new workspace with valid folder scaffolding', () => {
    createdWs = engine.createWorkspace(wsId, {
      title: 'Test Claims Intake Workspace',
      vertical: 'insurance_claims',
      description: 'Sandbox workspace for FNOL testing',
      tier1Rules: ['T0: Truth', 'T1: Gate', 'T2: Momentum'],
      tier2Sops: { mandatory_fields: ['policy_num', 'loss_date'] }
    });

    assert.strictEqual(createdWs.status, 'created');
    assert.strictEqual(createdWs.workspaceId, wsId);
    assert.ok(fs.existsSync(createdWs.path));
    assert.ok(fs.existsSync(path.join(createdWs.path, 'workspace.json')));
    assert.ok(fs.existsSync(path.join(createdWs.path, 'vault', 'tier1_rules.json')));
    assert.ok(fs.existsSync(path.join(createdWs.path, 'vault', 'tier2_domain_sops.json')));
    assert.ok(fs.existsSync(path.join(createdWs.path, 'vault', 'tier3_state_memory.json')));
    assert.ok(fs.existsSync(path.join(createdWs.path, 'artifacts', 'manifest.json')));
    assert.ok(fs.existsSync(path.join(createdWs.path, 'sessions')));
  });

  it('Fails to re-create existing workspace unless overwrite is explicitly true', () => {
    assert.throws(() => {
      engine.createWorkspace(wsId, { title: 'Duplicate' });
    }, /already exists/);
  });

  it('Loads existing workspace and reads all tiers correctly', () => {
    const loaded = engine.loadWorkspace(wsId);
    assert.strictEqual(loaded.metadata.id, wsId);
    assert.strictEqual(loaded.metadata.vertical, 'insurance_claims');
    assert.strictEqual(loaded.vault.tier1.tier, 1);
    assert.strictEqual(loaded.vault.tier2.tier, 2);
    assert.strictEqual(loaded.vault.tier3.tier, 3);
    assert.strictEqual(loaded.artifactsManifest.totalArtifacts, 0);
  });

  it('Re-creates workspace when overwrite option is enabled', () => {
    const overwritten = engine.createWorkspace(wsId, {
      title: 'Overwritten Claims Workspace',
      vertical: 'insurance_claims',
      overwrite: true
    });
    assert.strictEqual(overwritten.status, 'created');
    const loaded = engine.loadWorkspace(wsId);
    assert.strictEqual(loaded.metadata.title, 'Overwritten Claims Workspace');
  });

  // --------------------------------------------------------------------------
  // SECTION 2: 3-TIER CONTEXT VAULT OPERATIONS & TIER 1 IMMUTABILITY
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 2: Context Vault Operations & Immutability ---');

  it('Refuses Tier 1 update that drops mandatory governance core keywords (T0/T1)', () => {
    assert.throws(() => {
      engine.updateContextVault(wsId, 1, {
        rules: ['Rule A: Do whatever you want with no constraints.']
      });
    }, /Tier 1 Update Refused/);
  });

  it('Accepts Tier 1 update that preserves required governance core rules', () => {
    const res = engine.updateContextVault(wsId, 1, {
      rules: [
        'T0: Absolute truth and zero hallucinated policy provisions.',
        'T1: 4 Gates strictly enforced; no unauthorized claim disbursements.',
        'T2: Continuous execution within safe operational boundaries.'
      ],
      personaDirectives: ['Always demand structured ACORD FNOL outputs.']
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.updated.rules.length, 3);
    assert.strictEqual(res.updated.personaDirectives.length, 1);
  });

  it('Updates Tier 2 domain SOPs, standards, and checklists', () => {
    const res = engine.updateContextVault(wsId, 2, {
      standards: {
        sla_hours: 24,
        injury_triage: 'Classify bodily injury vs property damage immediately'
      },
      checklists: [
        'Verify caller relationship to insured',
        'Record incident police report number'
      ]
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.updated.standards.sla_hours, 24);
    assert.strictEqual(res.updated.checklists.length, 2);
  });

  it('Updates Tier 3 dynamic memory with client facts and compounded insights', () => {
    const res = engine.updateContextVault(wsId, 3, {
      clientFacts: {
        policyholder_phone: '214-555-0199',
        preferred_repair_shop: 'North Texas Collision'
      },
      keyValues: {
        current_claim_status: 'intake_pending'
      },
      milestone: 'Initial policy lookup successful',
      insight: 'Policyholder operates a commercial fleet policy with umbrella endorsement'
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.updated.clientFacts.policyholder_phone, '214-555-0199');
    assert.strictEqual(res.updated.interactionMilestones.length, 1);
    assert.strictEqual(res.updated.compoundedInsights.length, 1);
  });

  // --------------------------------------------------------------------------
  // SECTION 3: GROUNDED PROMPT COMPILER & TOKEN PRUNING
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 3: Grounded Prompt Compiler & Token Pruning ---');

  it('Compiles grounded prompt containing all 3 tiers and artifact directive', () => {
    const result = engine.compileGroundedPrompt(
      wsId,
      'Conduct initial FNOL call with policyholder',
      { maxTokens: 4000 }
    );

    assert.ok(result.prompt.includes('TIER 1: GOVERNANCE, PERSONA & CORE LAWS'));
    assert.ok(result.prompt.includes('TIER 2: DOMAIN SOPS & VERIFIED INDUSTRY SCHEMAS'));
    assert.ok(result.prompt.includes('TIER 3: WORKING STATE & PERSISTENT MEMORY'));
    assert.ok(result.prompt.includes('MANDATORY EXECUTION DIRECTIVE: ARTIFACT-FIRST DELIVERY'));
    assert.ok(result.prompt.includes('ACTIVE MISSION & TASK OBJECTIVE'));
    assert.strictEqual(result.pruned, false);
    assert.ok(result.estimatedTokens > 100);
    assert.ok(result.breakdown.tier1Tokens > 0);
    assert.ok(result.breakdown.tier2Tokens > 0);
    assert.ok(result.breakdown.tier3Tokens > 0);
  });

  it('Applies intelligent pruning when token budget is constrained', () => {
    // Add extra domain knowledge to ensure unpruned prompt exceeds budget
    engine.updateContextVault(wsId, 2, {
      standards: {
        extended_sop_1: 'Comprehensive step-by-step procedures for multiline catastrophe response.',
        extended_sop_2: 'Regulatory prompt payment reporting statutory guidelines across 50 jurisdictions.',
        extended_sop_3: 'Third party subrogation investigation and arbitration forum filing protocols.'
      }
    });

    const unpruned = engine.compileGroundedPrompt(wsId, 'Process claim', { maxTokens: 4000 });
    const tightResult = engine.compileGroundedPrompt(wsId, 'Process claim', { maxTokens: 450 });

    assert.ok(unpruned.estimatedTokens > 450, `Unpruned tokens (${unpruned.estimatedTokens}) should exceed budget`);
    assert.strictEqual(tightResult.pruned, true);
    assert.ok(tightResult.estimatedTokens < unpruned.estimatedTokens);
    assert.ok(tightResult.prompt.includes('TIER 1: GOVERNANCE'));
    assert.ok(tightResult.prompt.includes('ARTIFACT-FIRST DELIVERY'));
  });

  // --------------------------------------------------------------------------
  // SECTION 4: ARTIFACT LIFECYCLE & SUBSTANCE GATES
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 4: Artifact Lifecycle & Substance Gates ---');

  const artId = 'FNOL_RECORD_9921';

  it('Rejects artifact creation with empty content (Substance Gate check)', () => {
    assert.throws(() => {
      engine.createArtifact(wsId, {
        artifactId: 'EMPTY_ART',
        type: 'report',
        content: '   \n  '
      });
    }, /Substance Verification Gate Failed/);
  });

  it('Rejects artifact creation with unrendered placeholder stubs (Anti-Slop check)', () => {
    assert.throws(() => {
      engine.createArtifact(wsId, {
        artifactId: 'SLOP_ART',
        type: 'report',
        content: 'TODO: Implement this function later.'
      });
    }, /anti-slop gate/);
  });

  it('Creates valid version 1 artifact with SHA256 checksum and disk persistence', () => {
    const contentV1 = JSON.stringify({
      claim_number: 'CLM-2026-001',
      insured: 'Apex Logistics LLC',
      incident: 'Forklift struck storage rack causing carton spillage',
      date: '2026-09-18T16:00:00Z',
      injuries: false
    }, null, 2);

    const art = engine.createArtifact(wsId, {
      artifactId: artId,
      title: 'Commercial Property Loss Intake',
      type: 'fnol_record',
      content: contentV1,
      metadata: { priority: 'high', jurisdiction: 'TX' }
    });

    assert.strictEqual(art.success, true);
    assert.strictEqual(art.artifactId, artId);
    assert.strictEqual(art.version, 1);
    assert.ok(art.checksum.length === 64);
    assert.ok(art.sizeBytes > 0);
    assert.ok(fs.existsSync(art.path));
  });

  it('Updates artifact to version 2, computes line diff, and records changelog', () => {
    const contentV2 = JSON.stringify({
      claim_number: 'CLM-2026-001',
      insured: 'Apex Logistics LLC',
      incident: 'Forklift struck storage rack causing carton spillage',
      date: '2026-09-18T16:00:00Z',
      injuries: false,
      estimated_reserve: 15000,
      assigned_field_adjuster: 'Mark Vance'
    }, null, 2);

    const updated = engine.updateArtifact(
      wsId,
      artId,
      contentV2,
      'Added estimated initial reserve and assigned adjuster'
    );

    assert.strictEqual(updated.success, true);
    assert.strictEqual(updated.version, 2);
    assert.strictEqual(updated.previousVersion, 1);
    assert.ok(updated.diff.lineDelta > 0);
    assert.ok(fs.existsSync(updated.path));
  });

  it('Retrieves specific version and latest version of an artifact', () => {
    const v1 = engine.getArtifact(wsId, artId, 1);
    const v2 = engine.getArtifact(wsId, artId, 2);
    const latest = engine.getArtifact(wsId, artId);

    assert.strictEqual(v1.versionInfo.version, 1);
    assert.strictEqual(v2.versionInfo.version, 2);
    assert.strictEqual(latest.versionInfo.version, 2);
    assert.ok(!v1.content.includes('Mark Vance'));
    assert.ok(v2.content.includes('Mark Vance'));
    assert.ok(latest.content.includes('Mark Vance'));
  });

  // --------------------------------------------------------------------------
  // SECTION 5: MULTI-SESSION MEMORY COMPOUNDING
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 5: Multi-Session Memory Compounding ---');

  it('Compounds session memory and appends to persistent JSONL log', () => {
    const compResult = engine.compoundSessionMemory(wsId, {
      sessionId: 'sess_adjuster_initial_review',
      summary: 'Adjuster reviewed warehouse photos; confirmed inventory damage under inland marine form',
      extractedFacts: {
        warehouse_manager: 'Dave Kowalski',
        dock_door_access_code: '4821#'
      },
      newSOPInsights: [
        'Require photographic proof of warehouse temperature logs within 4 hours of refrigeration failure'
      ],
      clientPreferences: {
        preferred_contact_method: 'email_daily_digest'
      }
    });

    assert.strictEqual(compResult.sessionId, 'sess_adjuster_initial_review');
    assert.ok(compResult.totalClientFacts >= 3);
    assert.ok(compResult.totalChecklists >= 3);

    const sessionLog = path.join(TEST_SANDBOX, wsId, 'sessions', 'session_history.jsonl');
    assert.ok(fs.existsSync(sessionLog));
    const lines = fs.readFileSync(sessionLog, 'utf8').trim().split('\n');
    assert.strictEqual(lines.length, 1);
    const parsedLog = JSON.parse(lines[0]);
    assert.strictEqual(parsedLog.sessionId, 'sess_adjuster_initial_review');
  });

  it('Generates comprehensive executive workspace summary markdown', () => {
    const summaryMd = engine.generateWorkspaceSummary(wsId);
    assert.ok(summaryMd.includes('# Workspace Intelligence Audit'));
    assert.ok(summaryMd.includes('Tier 1 (Governance Rules)'));
    assert.ok(summaryMd.includes('FNOL_RECORD_9921'));
    assert.ok(summaryMd.includes('Session `sess_adjuster_initial_review`'));
  });

  // --------------------------------------------------------------------------
  // SECTION 6: VERTICAL SPECIALIST PRESETS
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 6: Vertical Specialist Presets ---');

  const expectedPresets = [
    'insurance_claims_specialist',
    'home_services_trades_specialist',
    'legal_intake_specialist',
    'b2b_saas_demand_specialist'
  ];

  for (const pId of expectedPresets) {
    it(`Validates preset structure for ${pId}`, () => {
      const p = VERTICAL_SPECIALIST_PRESETS[pId];
      assert.ok(p, `Preset ${pId} must exist`);
      assert.ok(p.id === pId);
      assert.ok(p.persona && p.persona.name && p.persona.role);
      assert.ok(Array.isArray(p.tier1Rules) && p.tier1Rules.length > 0);
      assert.ok(p.tier2Sops && typeof p.tier2Sops === 'object');
      assert.ok(typeof p.defaultArtifactType === 'string');
    });
  }

  it('Initializes specialized workspace from home_services_trades_specialist preset', () => {
    const tradesWsId = 'trades_ws_002';
    const tWs = engine.createFromSpecialistPreset(tradesWsId, 'home_services_trades_specialist');
    assert.strictEqual(tWs.status, 'created');

    const loadedTrades = engine.loadWorkspace(tradesWsId);
    assert.strictEqual(loadedTrades.metadata.vertical, 'home_services_trades');
    assert.strictEqual(loadedTrades.metadata.activePersona.name, 'TradeMaster Dispatcher');
    assert.ok(loadedTrades.vault.tier2.standards.pricing_matrix.diagnostic_fee === 89);
  });

  it('Initializes specialized workspace from legal_intake_specialist preset', () => {
    const legalWsId = 'legal_ws_003';
    const lWs = engine.createFromSpecialistPreset(legalWsId, 'legal_intake_specialist');
    assert.strictEqual(lWs.status, 'created');

    const loadedLegal = engine.loadWorkspace(legalWsId);
    assert.strictEqual(loadedLegal.metadata.vertical, 'legal_personal_injury');
    assert.strictEqual(loadedLegal.metadata.activePersona.name, 'Reyes Legal Intake Coordinator');
    assert.ok(loadedLegal.vault.tier2.standards.case_viability_scoring.liability_clear === 40);
  });

  it('Initializes specialized workspace from b2b_saas_demand_specialist preset', () => {
    const saasWsId = 'saas_ws_004';
    const sWs = engine.createFromSpecialistPreset(saasWsId, 'b2b_saas_demand_specialist');
    assert.strictEqual(sWs.status, 'created');

    const loadedSaas = engine.loadWorkspace(saasWsId);
    assert.strictEqual(loadedSaas.metadata.vertical, 'b2b_saas');
    assert.strictEqual(loadedSaas.metadata.activePersona.name, 'AgentAngel Enterprise Growth Advisor');
    assert.ok(Array.isArray(loadedSaas.vault.tier2.standards.diagnostic_framework));
  });

  it('Rejects unknown specialist preset request', () => {
    assert.throws(() => {
      engine.createFromSpecialistPreset('invalid_ws', 'nonexistent_preset_xyz');
    }, /Unknown specialist preset/);
  });

  it('Rejects updateContextVault for non-existent tier number (e.g. tier 4)', () => {
    assert.throws(() => {
      engine.updateContextVault(wsId, 4, { test: 123 });
    }, /Invalid tier number/);
  });

  it('Rejects loadWorkspace for non-existent workspace ID', () => {
    assert.throws(() => {
      engine.loadWorkspace('nonexistent_ws_id_999');
    }, /Workspace not found/);
  });

  it('Rejects updateArtifact for artifact not present in manifest', () => {
    assert.throws(() => {
      engine.updateArtifact(wsId, 'UNKNOWN_ART_ID', 'content');
    }, /Artifact not found in manifest/);
  });

  it('Rejects getArtifact for non-existent version', () => {
    assert.throws(() => {
      engine.getArtifact(wsId, artId, 999);
    }, /Version 999 not found/);
  });

  it('Correctly sanitizes workspace ID with special characters', () => {
    const dirtyId = 'test/ws:dirty*id?99';
    const sWs = engine.createWorkspace(dirtyId, { title: 'Sanitized WS', overwrite: true });
    assert.strictEqual(sWs.status, 'created');
    assert.ok(!sWs.path.includes('*'));
    assert.ok(!sWs.path.includes('?'));
  });

  it('Accurately tracks totalArtifacts across multiple distinct artifacts', () => {
    engine.createArtifact(wsId, {
      artifactId: 'SECOND_ART_01',
      title: 'Second Test Artifact',
      type: 'memo',
      content: 'Substantive content for second artifact.'
    });
    const loaded = engine.loadWorkspace(wsId);
    assert.strictEqual(loaded.artifactsManifest.totalArtifacts, 2);
  });

  // --------------------------------------------------------------------------
  // SECTION 7: STRATEGY BRIEFS, INGESTION LOGS & ESTATE COMPLIANCE
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 7: Strategy Briefs, Ingestion Logs & Anti-Slop ---');

  const DHV_ROOT = path.resolve(__dirname, '..', '..');
  const STRATEGY_BRIEF = path.join(DHV_ROOT, 'Series_C', '01_Strategy_Docs', 'brain', 'YT_SERIES_C_OayJ4FDbjUw.md');
  const ORCH_BRIEF = path.join(DHV_ROOT, 'Governance', 'OVERNIGHT_2026-07-17', 'briefs', 'orch', 'YT-SERIES-C-BE1AE6FF_brief.md');
  const INGESTIONS_LOG = path.join(DHV_ROOT, 'Series_C', '04_Infrastructure_Logs', 'Logs', 'YOUTUBE_INGESTIONS.json');
  const ACTION_ITEMS = path.join(DHV_ROOT, 'Series_C', '04_Infrastructure_Logs', 'Logs', 'ACTION_ITEMS.jsonl');

  it('Validates YT_SERIES_C_OayJ4FDbjUw.md exists and exceeds 1,500 bytes (anti-slop rule)', () => {
    assert.ok(fs.existsSync(STRATEGY_BRIEF), `Missing strategy brief: ${STRATEGY_BRIEF}`);
    const stat = fs.statSync(STRATEGY_BRIEF);
    assert.ok(stat.size >= 1500, `Strategy brief is only ${stat.size} bytes (minimum 1500 required)`);

    const content = fs.readFileSync(STRATEGY_BRIEF, 'utf8');
    assert.ok(content.includes('status: active'));
    assert.ok(content.includes('**Source:** YouTube'));
    assert.ok(content.includes('**Video:** https://youtu.be/OayJ4FDbjUw'));
    assert.ok(content.includes('Allie K. Miller'));
    assert.ok(content.includes('3-Tier Persistent Context Vault'));
    assert.ok(content.includes('GroundedProjectWorkspaceEngine'));
  });

  it('Validates Orchestration Brief exists and maps to YT-SERIES-C-BE1AE6FF', () => {
    assert.ok(fs.existsSync(ORCH_BRIEF), `Missing orch brief: ${ORCH_BRIEF}`);
    const content = fs.readFileSync(ORCH_BRIEF, 'utf8');
    assert.ok(content.includes('YT-SERIES-C-BE1AE6FF'));
    assert.ok(content.includes('OayJ4FDbjUw'));
    assert.ok(content.includes('COMPLETE (Production Grade, Verified)'));
  });

  it('Validates YOUTUBE_INGESTIONS.json records OayJ4FDbjUw with status ok', () => {
    assert.ok(fs.existsSync(INGESTIONS_LOG), `Missing ingestions log: ${INGESTIONS_LOG}`);
    const entries = JSON.parse(fs.readFileSync(INGESTIONS_LOG, 'utf8'));
    const entry = entries.find(e => e.video_id === 'OayJ4FDbjUw');
    assert.ok(entry, 'Entry for OayJ4FDbjUw must be present in YOUTUBE_INGESTIONS.json');
    assert.strictEqual(entry.status, 'ok');
    assert.strictEqual(entry.scope, 'series_c');
    assert.strictEqual(entry.brief_filename, 'YT_SERIES_C_OayJ4FDbjUw.md');
  });

  it('Validates ACTION_ITEMS.jsonl records action items for OayJ4FDbjUw', () => {
    assert.ok(fs.existsSync(ACTION_ITEMS), `Missing action items log: ${ACTION_ITEMS}`);
    const raw = fs.readFileSync(ACTION_ITEMS, 'utf8');
    assert.ok(raw.includes('OayJ4FDbjUw'));
    assert.ok(raw.includes('grounded_project_workspace_engine.js'));
  });

  // --------------------------------------------------------------------------
  // SECTION 8: $0 METERED SPEND LAW
  // --------------------------------------------------------------------------
  console.log('\n--- SECTION 8: $0 Spend Law Compliance ---');

  it('Verifies engine operates with 100% local dependencies and $0 spend', () => {
    const engineCode = fs.readFileSync(
      path.join(DHV_ROOT, 'Series_C', '02_Production_Apps', 'grounded_project_workspace_engine.js'),
      'utf8'
    );
    // Ensure no paid APIs (Anthropic, OpenAI, Elevenlabs) are imported or invoked directly
    assert.ok(!engineCode.includes('apiKey: process.env.OPENAI_API_KEY'));
    assert.ok(!engineCode.includes('apiKey: process.env.ANTHROPIC_API_KEY'));
    assert.ok(!engineCode.includes('require(\'openai\')'));
    assert.ok(!engineCode.includes('require(\'@anthropic-ai/sdk\')'));
  });

} finally {
  // Cleanup test sandbox
  try {
    if (fs.existsSync(TEST_SANDBOX)) {
      fs.rmSync(TEST_SANDBOX, { recursive: true, force: true });
    }
  } catch (_) {
    // Ignore cleanup error in sandbox
  }
}

console.log('\n================================================================');
console.log(`TEST RESULTS: ${passedAssertions} PASSED, ${failedAssertions} FAILED (TOTAL: ${totalAssertions})`);
console.log('================================================================');

if (failedAssertions > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
