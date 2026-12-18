#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { createDeadLetterManager } = require('../src/actions/dead_letter');
const { createActionExecutor, createInMemoryActionRecordsRepo } = require('../src/actions/executor');
const { createActionRegistry } = require('../src/actions/registry');

/**
 * Parses command-line arguments for the DLQ CLI.
 *
 * @param {Array<string>} argv - Command-line arguments
 * @returns {object} Parsed flags and options
 */
function parseArgs(argv = []) {
  const options = {
    list: false,
    replayId: null,
    tenantId: null,
    json: false,
    help: false,
    filePath: null
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--list') {
      options.list = true;
    } else if (arg === '--replay') {
      options.replayId = argv[i + 1] || null;
      i++;
    } else if (arg === '--tenant') {
      options.tenantId = argv[i + 1] || null;
      i++;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--file') {
      options.filePath = argv[i + 1] || null;
      i++;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    }
  }

  return options;
}

/**
 * Prints CLI usage instructions.
 */
function printHelp() {
  console.log(`
Omnichannel Dead Letter Queue (DLQ) Management Tool

Usage:
  node scripts/dlq.js --list --tenant <tenantId> [--json] [--file <path>]
  node scripts/dlq.js --replay <actionId> --tenant <tenantId> [--json] [--file <path>]
  node scripts/dlq.js --help

Options:
  --list               List all DEAD_LETTERED actions for the tenant
  --replay <actionId>  Replay the specified action record
  --tenant <tenantId>  Tenant identifier (required for operations)
  --json               Output response in formatted JSON
  --file <path>        Custom JSON storage path for action records
  --help, -h           Show this help message
`);
}

/**
 * Core CLI execution entrypoint supporting dependency injection for testing.
 *
 * @param {Array<string>} argv - CLI arguments
 * @param {object} [injectedDeps={}] - Optional injected services for programmatic testing
 * @returns {Promise<{ exitCode: number, output: any }>}
 */
async function runCli(argv = [], injectedDeps = {}) {
  const options = parseArgs(argv);

  if (options.help) {
    printHelp();
    return { exitCode: 0, output: 'help' };
  }

  if (!options.list && !options.replayId) {
    console.error('Error: Must specify either --list or --replay <actionId>');
    return { exitCode: 1, error: 'missing_command' };
  }

  const tenantId = options.tenantId || injectedDeps.defaultTenantId;
  if (!tenantId) {
    console.error('Error: --tenant <tenantId> is required');
    return { exitCode: 1, error: 'missing_tenant' };
  }

  // Setup storage repository
  let actionRecordsRepo = injectedDeps.actionRecordsRepo;
  if (!actionRecordsRepo) {
    if (options.filePath && fs.existsSync(options.filePath)) {
      const recordsMap = new Map();
      try {
        const raw = fs.readFileSync(options.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            recordsMap.set(item.action_id, item);
          }
        }
      } catch (err) {
        console.error(`Failed to load file: ${err.message}`);
      }

      actionRecordsRepo = {
        get(tId, aId) {
          const r = recordsMap.get(aId);
          return r && r.tenant_id === tId ? r : null;
        },
        put(rec) {
          recordsMap.set(rec.action_id, rec);
          if (options.filePath) {
            fs.writeFileSync(options.filePath, JSON.stringify([...recordsMap.values()], null, 2), 'utf8');
          }
        },
        findByStatus(tId, st) {
          return [...recordsMap.values()].filter((r) => r.tenant_id === tId && r.status === st);
        },
        list(tId) {
          return [...recordsMap.values()].filter((r) => !tId || r.tenant_id === tId);
        }
      };
    } else {
      actionRecordsRepo = createInMemoryActionRecordsRepo();
    }
  }

  const registry = injectedDeps.registry || createActionRegistry();
  const executor = injectedDeps.executor || createActionExecutor({
    registry,
    actionRecordsRepo
  });

  const dlqManager = injectedDeps.dlqManager || createDeadLetterManager({
    executor,
    actionRecordsRepo
  });

  // Handle --list
  if (options.list) {
    const records = dlqManager.list(tenantId);
    if (options.json) {
      console.log(JSON.stringify(records, null, 2));
    } else {
      console.log(`\nDead Letter Queue for tenant: ${tenantId}`);
      console.log(`Found ${records.length} dead-lettered action(s):\n`);
      for (const rec of records) {
        const completed = rec.completed_at || rec.requested_at || 'unknown';
        console.log(`- [${rec.action_id}] ${rec.name} (v${rec.version}) | attempts: ${rec.attempts} | completed: ${completed}`);
      }
    }
    return { exitCode: 0, output: records };
  }

  // Handle --replay
  if (options.replayId) {
    try {
      const result = await dlqManager.replay({ tenantId }, options.replayId);
      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`\nReplay executed for action: ${options.replayId}`);
        console.log(`Status: ${result.status} | Succeeded: ${result.ok} | Attempts: ${result.attempts}`);
        if (result.receipt) {
          console.log(`New Receipt ID: ${result.receipt.receipt_id}`);
        }
      }
      return { exitCode: result.ok ? 0 : 2, output: result };
    } catch (err) {
      console.error(`Replay failed: ${err.message}`);
      return { exitCode: 1, error: err.message };
    }
  }

  return { exitCode: 0, output: null };
}

if (require.main === module) {
  runCli(process.argv.slice(2)).then((res) => {
    if (res.exitCode !== 0) {
      process.exit(res.exitCode);
    }
  }).catch((err) => {
    console.error(`Unexpected CLI error: ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  runCli,
  parseArgs,
  printHelp
};
