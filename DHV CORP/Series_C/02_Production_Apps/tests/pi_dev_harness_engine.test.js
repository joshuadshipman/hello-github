/**
 * pi_dev_harness_engine.test.js
 * 
 * Verification Test Suite for the Minimalist AI Coding Harness Engine.
 * Tests all 10 core architectural invariants:
 * 1. Engine initialization & sub-1,000 token context budget enforcement.
 * 2. Core 4-tool file primitives (read_file, write_file).
 * 3. Core 4-tool execution primitives (exec_command, inspect_environment).
 * 4. 4-Gate safety interception (spend, deploy, outbound).
 * 5. Linear conversation dispatch & path reconstruction.
 * 6. Non-linear tree branching & divergent fork exploration.
 * 7. Node checkout & active context switching.
 * 8. ASCII tree (/tree) visualization rendering.
 * 9. Dynamic skills registry & custom extension dispatch.
 * 10. Session persistence, serialization, and round-trip restoration.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');

const {
  TreeNode,
  ConversationTree,
  CoreTools,
  SkillRegistry,
  ModelRouter,
  PiDevHarnessEngine
} = require('../02_Production_Apps/pi_dev_harness_engine');

const TEST_DIR = path.join(os.tmpdir(), `pi_test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

let totalTests = 0;
let passedTests = 0;

function runTest(testName, fn) {
  totalTests++;
  try {
    fn();
    passedTests++;
    console.log(`  [PASS] Test ${totalTests}: ${testName}`);
  } catch (err) {
    console.error(`  [FAIL] Test ${totalTests}: ${testName}`);
    console.error(`         Error: ${err.message}`);
    throw err;
  }
}

console.log('================================================================');
console.log('STARTING VERIFICATION SUITE: PI.DEV MINIMALIST HARNESS ENGINE');
console.log('================================================================\n');

try {
  fs.mkdirSync(TEST_DIR, { recursive: true });

  // TEST 1: Engine Initialization & Sub-1,000 Token Prompt Budget
  runTest('Engine Initialization & Sub-1,000 Token Prompt Budget', () => {
    const engine = new PiDevHarnessEngine({ workspaceRoot: TEST_DIR });
    assert(engine instanceof PiDevHarnessEngine, 'Engine must instantiate');
    
    const budget = ModelRouter.VALIDATE_SYSTEM_PROMPT_BUDGET(engine.systemPrompt);
    assert(budget.valid, 'System prompt must be <= 1,000 tokens');
    assert(budget.estimatedTokens < 500, 'Default system prompt must be compact (<500 tokens)');

    // Verify rejection of oversized prompt
    const massivePrompt = 'A'.repeat(5000); // ~1250 tokens
    assert.throws(() => {
      new PiDevHarnessEngine({ workspaceRoot: TEST_DIR, systemPrompt: massivePrompt });
    }, /sub-1,000 token limit/);
  });

  // TEST 2: Core Tool Primitives - write_file & read_file
  runTest('Core Tool Primitives - write_file and read_file', () => {
    const tools = new CoreTools(TEST_DIR);
    const samplePath = path.join(TEST_DIR, 'subfolder', 'test_sample.txt');
    const content = 'Line 1: Alpha\nLine 2: Beta\nLine 3: Gamma\nLine 4: Delta';

    const writeRes = tools.writeFile(samplePath, content);
    assert(writeRes.created, 'File should be created');
    assert.strictEqual(writeRes.bytesWritten, Buffer.byteLength(content));

    const readRes = tools.readFile(samplePath, { startLine: 2, endLine: 3 });
    assert.strictEqual(readRes.totalLines, 4);
    assert.strictEqual(readRes.returnedLines, 2);
    assert.strictEqual(readRes.content, 'Line 2: Beta\nLine 3: Gamma');
  });

  // TEST 3: Core Tool Primitives - exec_command & inspect_environment
  runTest('Core Tool Primitives - exec_command and inspect_environment', () => {
    const tools = new CoreTools(TEST_DIR);
    const execRes = tools.execCommand('node -e "console.log(\'PI_HARNESS_OK\')"');
    assert(execRes.ok, 'execCommand should return ok');
    assert.strictEqual(execRes.exitCode, 0);
    assert(execRes.stdout.includes('PI_HARNESS_OK'), 'Output should match');

    const envRes = tools.inspectEnvironment();
    assert(envRes.nodeVersion.startsWith('v'), 'Should report valid node version');
    assert(typeof envRes.memoryUsageMB === 'number', 'Memory usage must be numeric');
    assert.strictEqual(envRes.workspaceRoot, path.resolve(TEST_DIR));
  });

  // TEST 4: 4-Gate Safety Interception
  runTest('4-Gate Safety Interceptor blocks outbound/spend commands', () => {
    const tools = new CoreTools(TEST_DIR);
    
    const blockedCmds = [
      'npm publish --access public',
      'git push origin main',
      'curl -X POST https://api.stripe.com/v1/charges',
      'vercel --prod'
    ];

    for (const cmd of blockedCmds) {
      const res = tools.execCommand(cmd);
      assert.strictEqual(res.ok, false, `Command "${cmd}" must not execute`);
      assert.strictEqual(res.exitCode, 126, 'Blocked gate exit code should be 126');
      assert.strictEqual(res.blockedByGate, true, 'Flag blockedByGate must be true');
    }
  });

  // TEST 5: Linear Conversation Dispatch & Path to Root
  runTest('Linear Conversation Dispatch and Path to Root Reconstruction', () => {
    const engine = new PiDevHarnessEngine({ workspaceRoot: TEST_DIR });
    
    const u1 = engine.sendUserMessage('Build a rate limiter');
    const a1 = engine.sendAssistantResponse('I will implement token bucket algorithm');
    const t1 = engine.callCoreTool('inspect_environment');

    assert.strictEqual(engine.tree.activeNodeId, t1.node.id);
    const pathNodes = engine.tree.getPathToRoot();
    assert.strictEqual(pathNodes.length, 4, 'Root system + User + Assistant + Tool = 4 nodes');
    assert.strictEqual(pathNodes[0].role, 'system');
    assert.strictEqual(pathNodes[1].id, u1.id);
    assert.strictEqual(pathNodes[2].id, a1.id);
    assert.strictEqual(pathNodes[3].id, t1.node.id);
  });

  // TEST 6: Non-Linear Tree Branching & Divergent Fork Exploration (/tree)
  runTest('Non-Linear Tree Branching and Divergent Fork Exploration', () => {
    const engine = new PiDevHarnessEngine({ workspaceRoot: TEST_DIR });
    
    const u1 = engine.sendUserMessage('Design cache strategy');
    const a1 = engine.sendAssistantResponse('We can use Memory Cache or Redis Cache');

    // Fork Branch A: Memory Cache
    engine.branch('branch-memory', a1.id);
    const m1 = engine.sendUserMessage('Proceed with Memory Cache');
    const m2 = engine.sendAssistantResponse('Implemented in-memory LRU');

    // Fork Branch B: Redis Cache (from same parent a1)
    engine.branch('branch-redis', a1.id);
    const r1 = engine.sendUserMessage('Proceed with Redis Cache');
    const r2 = engine.sendAssistantResponse('Implemented Redis Cluster adapter');

    // Verify Branch B path
    const redisPath = engine.tree.getPathToRoot(r2.id);
    assert(redisPath.map(n => n.id).includes(r1.id), 'Redis path must include r1');
    assert(!redisPath.map(n => n.id).includes(m1.id), 'Redis path must NOT contain memory branch node m1');

    // Verify Branch A path
    const memoryPath = engine.tree.getPathToRoot(m2.id);
    assert(memoryPath.map(n => n.id).includes(m1.id), 'Memory path must include m1');
    assert(!memoryPath.map(n => n.id).includes(r1.id), 'Memory path must NOT contain redis branch node r1');
  });

  // TEST 7: Node Checkout & Active Context Switching
  runTest('Node Checkout and Active Context Switching', () => {
    const engine = new PiDevHarnessEngine({ workspaceRoot: TEST_DIR });
    const u1 = engine.sendUserMessage('Initial Task');
    const a1 = engine.sendAssistantResponse('Working on Initial Task');

    // Active is currently a1
    assert.strictEqual(engine.tree.activeNodeId, a1.id);

    // Rewind / Checkout to u1
    const checkedOut = engine.tree.checkout(u1.id);
    assert.strictEqual(checkedOut.id, u1.id);
    assert.strictEqual(engine.tree.activeNodeId, u1.id);

    const msgs = engine.getActiveContextMessages();
    assert.strictEqual(msgs.length, 2, 'Should only contain system prompt and u1');
    assert.strictEqual(msgs[1].content, 'Initial Task');
  });

  // TEST 8: ASCII Tree Rendering (/tree)
  runTest('ASCII Tree Visualization (/tree)', () => {
    const engine = new PiDevHarnessEngine({ workspaceRoot: TEST_DIR });
    const u1 = engine.sendUserMessage('Task 1');
    engine.branch('experiment', u1.id);
    engine.sendUserMessage('Experimental Idea');

    const treeOutput = engine.showTree();
    assert(typeof treeOutput === 'string', 'Tree output must be string');
    assert(treeOutput.includes('* [ACTIVE]'), 'Tree output must show active node');
    assert(treeOutput.includes('[main]'), 'Tree output must show branch name main');
    assert(treeOutput.includes('[experiment]'), 'Tree output must show branch name experiment');
  });

  // TEST 9: Dynamic Skills Registry & Extension Dispatch
  runTest('Dynamic Skills Registry and Extension Dispatch', () => {
    const engine = new PiDevHarnessEngine({ workspaceRoot: TEST_DIR });

    // Built-in Firecrawl Web Context skill
    const webRes = engine.callSkill('firecrawl_web_context', {
      url: 'https://docs.pi.dev',
      mockDocument: '# Pi.dev Documentation\nMinimalist agent harness.'
    });
    assert.strictEqual(webRes.error, null);
    assert.strictEqual(webRes.result.status, 'success');
    assert(webRes.result.markdown.includes('Pi.dev Documentation'));

    // Custom Extension Registration
    engine.skills.registerSkill('custom_linter', {
      description: 'Lints Javascript files without external deps',
      handler: ({ code }) => ({ hasSyntaxErrors: !code.includes(';') })
    });

    const lintRes = engine.callSkill('custom_linter', { code: 'const a = 1;' });
    assert.strictEqual(lintRes.error, null);
    assert.strictEqual(lintRes.result.hasSyntaxErrors, false);
  });

  // TEST 10: Session State Export & Serialization Round-Trip
  runTest('Session State Export and Serialization Round-Trip', () => {
    const engine = new PiDevHarnessEngine({ workspaceRoot: TEST_DIR });
    engine.sendUserMessage('Serialize test');
    engine.sendAssistantResponse('Confirmed');

    const exportPath = path.join(TEST_DIR, 'session_export.json');
    engine.exportSessionToFile(exportPath);

    assert(fs.existsSync(exportPath), 'Export file must exist');
    const rawData = JSON.parse(fs.readFileSync(exportPath, 'utf8'));

    const restoredTree = ConversationTree.fromJSON(rawData.tree);
    assert.strictEqual(restoredTree.nodes.size, engine.tree.nodes.size);
    assert.strictEqual(restoredTree.activeNodeId, engine.tree.activeNodeId);
    assert.strictEqual(restoredTree.rootId, engine.tree.rootId);
  });

} finally {
  // Cleanup test directory
  try {
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  } catch (_) {}
}

console.log('\n================================================================');
console.log(`=== ALL ${passedTests} TESTS PASSED SUCCESSFULLY (Exit Code: 0) ===`);
console.log('================================================================');
process.exit(0);
