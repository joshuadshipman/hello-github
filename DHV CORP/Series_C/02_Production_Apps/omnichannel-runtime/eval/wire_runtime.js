'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVAL_DIR = path.join(ROOT, 'RT', 'eval');
const OUT_DIR = path.join(EVAL_DIR, 'out');
const SCENARIO_DIR = path.join(EVAL_DIR, 'scenarios');
const RECEIPT_DIR = path.join(ROOT, 'data', 'orchestrator', 'receipts');

function safeRequire(modulePath) {
  try {
    return require(modulePath);
  } catch (err) {
    return null;
  }
}

function resolveModule(candidates) {
  for (const candidate of candidates) {
    const resolved = safeRequire(candidate);
    if (resolved) {
      return resolved;
    }
  }
  return null;
}

function loadAdapters() {
  const adapters = [];
  const adapterDir = path.join(ROOT, 'RT', 'adapters');
  if (!fs.existsSync(adapterDir)) {
    return adapters;
  }
  const entries = fs.readdirSync(adapterDir).filter((name) => name.endsWith('.js'));
  for (const entry of entries) {
    const mod = safeRequire(path.join(adapterDir, entry));
    if (!mod) {
      continue;
    }
    const exported = mod.default || mod.adapter || mod;
    if (exported && typeof exported === 'object') {
      adapters.push({ name: entry.replace(/\.js$/, ''), adapter: exported });
    }
  }
  return adapters;
}

function loadGuardian() {
  const mod = resolveModule([
    path.join(ROOT, 'RT', 'guardian', 'index.js'),
    path.join(ROOT, 'RT', 'guardian.js'),
    path.join(ROOT, 'RT', 'runtime', 'guardian.js')
  ]);
  if (!mod) {
    return null;
  }
  return mod.default || mod.guardian || mod;
}

function loadToolLoop() {
  const mod = resolveModule([
    path.join(ROOT, 'RT', 'runtime', 'tool_loop.js'),
    path.join(ROOT, 'RT', 'tool_loop.js'),
    path.join(ROOT, 'RT', 'runtime', 'tools.js')
  ]);
  if (!mod) {
    return null;
  }
  return mod.default || mod.toolLoop || mod;
}

function loadKnowledgeHook() {
  const mod = resolveModule([
    path.join(ROOT, 'RT', 'runtime', 'knowledge_hook.js'),
    path.join(ROOT, 'RT', 'knowledge_hook.js'),
    path.join(ROOT, 'RT', 'knowledge', 'hook.js')
  ]);
  if (!mod) {
    return null;
  }
  return mod.default || mod.knowledgeHook || mod;
}

function loadHandoffHooks() {
  const mod = resolveModule([
    path.join(ROOT, 'RT', 'runtime', 'handoff_hooks.js'),
    path.join(ROOT, 'RT', 'handoff_hooks.js'),
    path.join(ROOT, 'RT', 'handoff', 'hooks.js')
  ]);
  if (!mod) {
    return null;
  }
  return mod.default || mod.handoffHooks || mod;
}

function loadRunner() {
  const mod = resolveModule([
    path.join(EVAL_DIR, 'runner.js'),
    path.join(EVAL_DIR, 'run.js'),
    path.join(EVAL_DIR, 'index.js')
  ]);
  if (!mod) {
    return null;
  }
  return mod.default || mod.runner || mod;
}

function loadScenarios() {
  const scenarios = [];
  if (!fs.existsSync(SCENARIO_DIR)) {
    return scenarios;
  }
  const entries = fs.readdirSync(SCENARIO_DIR).filter((name) => name.endsWith('.json') || name.endsWith('.js'));
  for (const entry of entries) {
    const full = path.join(SCENARIO_DIR, entry);
    if (entry.endsWith('.json')) {
      try {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
        if (Array.isArray(parsed)) {
          for (const scenario of parsed) {
            scenarios.push(scenario);
          }
        } else if (parsed && typeof parsed === 'object') {
          scenarios.push(parsed);
        }
      } catch (err) {
        scenarios.push({ id: entry, error: err.message });
      }
    } else {
      const mod = safeRequire(full);
      if (mod) {
        const exported = mod.default || mod.scenarios || mod;
        if (Array.isArray(exported)) {
          for (const scenario of exported) {
            scenarios.push(scenario);
          }
        } else if (exported && typeof exported === 'object') {
          scenarios.push(exported);
        }
      }
    }
  }
  return scenarios;
}

function categorize(scenario) {
  if (!scenario || typeof scenario !== 'object') {
    return 'uncategorized';
  }
  return scenario.category || scenario.group || scenario.suite || 'uncategorized';
}

function firstFailingExpectation(result) {
  if (!result || typeof result !== 'object') {
    return null;
  }
  const expectations = result.expectations || result.checks || result.assertions;
  if (Array.isArray(expectations)) {
    for (const expectation of expectations) {
      if (expectation && expectation.ok === false) {
        return expectation.name || expectation.id || expectation.description || JSON.stringify(expectation);
      }
    }
  }
  if (result.error) {
    return String(result.error);
  }
  return null;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function writeReceipt(payload) {
  ensureDir(RECEIPT_DIR);
  const receiptPath = path.join(RECEIPT_DIR, 'OMNI-EVAL-023.json');
  fs.writeFileSync(receiptPath, JSON.stringify(payload, null, 2), 'utf8');
  return receiptPath;
}

function main() {
  ensureDir(OUT_DIR);

  const adapters = loadAdapters();
  const guardian = loadGuardian();
  const toolLoop = loadToolLoop();
  const knowledgeHook = loadKnowledgeHook();
  const handoffHooks = loadHandoffHooks();
  const runner = loadRunner();
  const scenarios = loadScenarios();

  const registration = {
    adapters: adapters.map((entry) => entry.name),
    guardian: Boolean(guardian),
    toolLoop: Boolean(toolLoop),
    knowledgeHook: Boolean(knowledgeHook),
    handoffHooks: Boolean(handoffHooks),
    runner: Boolean(runner),
    scenarioCount: scenarios.length
  };

  const categories = {};
  const failing = [];
  const skipped = [];
  const ok = [];

  if (!runner || typeof runner.run !== 'function') {
    const report = {
      generatedAt: new Date().toISOString(),
      registration,
      error: 'runner unavailable',
      categories: {},
      ok: [],
      failing: [],
      skipped: scenarios.map((scenario) => scenario && scenario.id).filter(Boolean)
    };
    fs.writeFileSync(path.join(OUT_DIR, 'baseline.json'), JSON.stringify(report, null, 2), 'utf8');
    fs.writeFileSync(path.join(EVAL_DIR, 'BASELINE_REPORT.md'), '# Baseline Report\n\nRunner unavailable.\n', 'utf8');
    writeReceipt({ status: 'error', reason: 'runner unavailable', registration });
    return;
  }

  for (const scenario of scenarios) {
    const category = categorize(scenario);
    if (!categories[category]) {
      categories[category] = { ok: 0, failing: 0, skipped: 0, failingIds: [] };
    }
    let result;
    try {
      result = runner.run(scenario, {
        adapters,
        guardian,
        toolLoop,
        knowledgeHook,
        handoffHooks
      });
    } catch (err) {
      result = { ok: false, error: err && err.message ? err.message : String(err) };
    }
    if (!result || result.skipped === true) {
      categories[category].skipped += 1;
      skipped.push(scenario && scenario.id);
      continue;
    }
    if (result.ok === true) {
      categories[category].ok += 1;
      ok.push(scenario && scenario.id);
    } else {
      categories[category].failing += 1;
      const failingId = scenario && scenario.id ? scenario.id : 'unknown';
      categories[category].failingIds.push(failingId);
      failing.push({
        id: failingId,
        category,
        firstFailingExpectation: firstFailingExpectation(result)
      });
    }
  }

  const baseline = {
    generatedAt: new Date().toISOString(),
    registration,
    totals: {
      scenarios: scenarios.length,
      ok: ok.length,
      failing: failing.length,
      skipped: skipped.length
    },
    categories,
    ok,
    failing,
    skipped
  };

  fs.writeFileSync(path.join(OUT_DIR, 'baseline.json'), JSON.stringify(baseline, null, 2), 'utf8');

  const lines = [];
  lines.push('# Baseline Report');
  lines.push('');
  lines.push(`Generated: ${baseline.generatedAt}`);
  lines.push('');
  lines.push('## Registration');
  lines.push('');
  lines.push(`- Adapters: ${registration.adapters.join(', ') || 'none'}`);
  lines.push(`- Guardian: ${registration.guardian}`);
  lines.push(`- Tool loop: ${registration.toolLoop}`);
  lines.push(`- Knowledge hook: ${registration.knowledgeHook}`);
  lines.push(`- Handoff hooks: ${registration.handoffHooks}`);
  lines.push(`- Runner: ${registration.runner}`);
  lines.push(`- Scenarios: ${registration.scenarioCount}`);
  lines.push('');
  lines.push('## Totals');
  lines.push('');
  lines.push(`- ok: ${baseline.totals.ok}`);
  lines.push(`- failing: ${baseline.totals.failing}`);
  lines.push(`- skipped: ${baseline.totals.skipped}`);
  lines.push('');
  lines.push('## Per Category');
  lines.push('');
  for (const category of Object.keys(categories).sort()) {
    const entry = categories[category];
    lines.push(`### ${category}`);
    lines.push('');
    lines.push(`- ok: ${entry.ok}`);
    lines.push(`- failing: ${entry.failing}`);
    lines.push(`- skipped: ${entry.skipped}`);
    if (entry.failingIds.length) {
      lines.push(`- failing ids: ${entry.failingIds.join(', ')}`);
    }
    lines.push('');
  }
  lines.push('## Failing Scenarios');
  lines.push('');
  if (!failing.length) {
    lines.push('None.');
  } else {
    for (const item of failing) {
      lines.push(`- ${item.id} (${item.category}): ${item.firstFailingExpectation || 'unknown'}`);
    }
  }
  lines.push('');
  lines.push('## Skipped Scenarios');
  lines.push('');
  if (!skipped.length) {
    lines.push('None.');
  } else {
    for (const id of skipped) {
      lines.push(`- ${id}`);
    }
  }
  lines.push('');

  fs.writeFileSync(path.join(EVAL_DIR, 'BASELINE_REPORT.md'), lines.join('\n'), 'utf8');

  writeReceipt({
    status: 'ok',
    generatedAt: baseline.generatedAt,
    registration,
    totals: baseline.totals
  });
}

main();