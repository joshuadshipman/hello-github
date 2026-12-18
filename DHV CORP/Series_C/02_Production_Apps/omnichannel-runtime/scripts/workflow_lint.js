#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_DIR = path.join(ROOT, 'config');
const ACTION_NAMES_PATH = path.join(CONFIG_DIR, 'action_names.json');
const WORKFLOW_DIR = path.join(ROOT, 'workflows');
const PROMPTS_DIR = path.join(ROOT, 'prompts');

const ERROR_CODES = {
  SCHEMA: 'E_SCHEMA',
  UNREACHABLE: 'E_UNREACHABLE_STEP',
  DEAD_END: 'E_DEAD_END',
  MISSING_DEFAULT_NEXT: 'E_MISSING_DEFAULT_NEXT',
  UNKNOWN_ACTION: 'E_UNKNOWN_ACTION',
  MISSING_PROMPT_EN: 'E_MISSING_PROMPT_EN',
  MISSING_PROMPT_ES: 'E_MISSING_PROMPT_ES',
  MISSING_GOTO_TARGET: 'E_MISSING_GOTO_TARGET',
  CYCLE_NO_EXIT: 'E_CYCLE_NO_EXIT',
  IO: 'E_IO'
};

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function loadActionNames() {
  const data = readJson(ACTION_NAMES_PATH);
  if (Array.isArray(data)) {
    return new Set(data);
  }
  if (data && Array.isArray(data.action_names)) {
    return new Set(data.action_names);
  }
  if (data && Array.isArray(data.actions)) {
    return new Set(data.actions);
  }
  throw new Error('action_names.json must contain an array of action names');
}

function loadPromptKeys(lang) {
  const dir = path.join(PROMPTS_DIR, lang);
  const keys = new Set();
  if (!fs.existsSync(dir)) {
    return keys;
  }
  for (const entry of fs.readdirSync(dir)) {
    if (!entry.endsWith('.json')) continue;
    const full = path.join(dir, entry);
    let parsed;
    try {
      parsed = readJson(full);
    } catch (err) {
      continue;
    }
    if (parsed && typeof parsed === 'object') {
      for (const key of Object.keys(parsed)) {
        keys.add(key);
      }
    }
  }
  return keys;
}

function validateSchema(workflow, filePath) {
  const errors = [];
  if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) {
    errors.push({ code: ERROR_CODES.SCHEMA, message: `${filePath}: workflow must be an object` });
    return errors;
  }
  if (typeof workflow.id !== 'string' || workflow.id.length === 0) {
    errors.push({ code: ERROR_CODES.SCHEMA, message: `${filePath}: missing or invalid "id"` });
  }
  if (typeof workflow.start !== 'string' || workflow.start.length === 0) {
    errors.push({ code: ERROR_CODES.SCHEMA, message: `${filePath}: missing or invalid "start"` });
  }
  if (!Array.isArray(workflow.steps) || workflow.steps.length === 0) {
    errors.push({ code: ERROR_CODES.SCHEMA, message: `${filePath}: "steps" must be a non-empty array` });
    return errors;
  }
  const seen = new Set();
  workflow.steps.forEach((step, idx) => {
    const where = `${filePath}: steps[${idx}]`;
    if (!step || typeof step !== 'object' || Array.isArray(step)) {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} must be an object` });
      return;
    }
    if (typeof step.id !== 'string' || step.id.length === 0) {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} missing or invalid "id"` });
    } else if (seen.has(step.id)) {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} duplicate step id "${step.id}"` });
    } else {
      seen.add(step.id);
    }
    if (typeof step.action !== 'string' || step.action.length === 0) {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} missing or invalid "action"` });
    }
    if (step.prompt_key !== undefined && typeof step.prompt_key !== 'string') {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} "prompt_key" must be a string` });
    }
    if (step.next !== undefined && typeof step.next !== 'string') {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} "next" must be a string` });
    }
    if (step.goto !== undefined && typeof step.goto !== 'string') {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} "goto" must be a string` });
    }
    if (step.default_next !== undefined && typeof step.default_next !== 'string') {
      errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} "default_next" must be a string` });
    }
    if (step.branches !== undefined) {
      if (!Array.isArray(step.branches)) {
        errors.push({ code: ERROR_CODES.SCHEMA, message: `${where} "branches" must be an array` });
      } else {
        step.branches.forEach((branch, bIdx) => {
          const bWhere = `${where}.branches[${bIdx}]`;
          if (!branch || typeof branch !== 'object' || Array.isArray(branch)) {
            errors.push({ code: ERROR_CODES.SCHEMA, message: `${bWhere} must be an object` });
            return;
          }
          if (typeof branch.when !== 'string' || branch.when.length === 0) {
            errors.push({ code: ERROR_CODES.SCHEMA, message: `${bWhere} missing or invalid "when"` });
          }
          if (typeof branch.goto !== 'string' || branch.goto.length === 0) {
            errors.push({ code: ERROR_CODES.SCHEMA, message: `${bWhere} missing or invalid "goto"` });
          }
        });
      }
    }
  });
  return errors;
}

function collectOutgoing(step) {
  const targets = [];
  if (typeof step.next === 'string') targets.push(step.next);
  if (typeof step.goto === 'string') targets.push(step.goto);
  if (typeof step.default_next === 'string') targets.push(step.default_next);
  if (Array.isArray(step.branches)) {
    for (const branch of step.branches) {
      if (branch && typeof branch.goto === 'string') targets.push(branch.goto);
    }
  }
  return targets;
}

function validateGraph(workflow, filePath, actionNames, promptKeysEn, promptKeysEs) {
  const errors = [];
  const steps = workflow.steps;
  const byId = new Map();
  for (const step of steps) {
    if (step && typeof step.id === 'string') {
      byId.set(step.id, step);
    }
  }

  if (typeof workflow.start === 'string' && !byId.has(workflow.start)) {
    errors.push({
      code: ERROR_CODES.MISSING_GOTO_TARGET,
      message: `${filePath}: start step "${workflow.start}" does not exist`
    });
  }

  for (const step of steps) {
    if (!step || typeof step.id !== 'string') continue;
    const where = `${filePath}: step "${step.id}"`;

    if (typeof step.action === 'string' && !actionNames.has(step.action)) {
      errors.push({
        code: ERROR_CODES.UNKNOWN_ACTION,
        message: `${where} uses unknown action "${step.action}"`
      });
    }

    if (typeof step.prompt_key === 'string') {
      if (!promptKeysEn.has(step.prompt_key)) {
        errors.push({
          code: ERROR_CODES.MISSING_PROMPT_EN,
          message: `${where} prompt_key "${step.prompt_key}" missing in en prompts`
        });
      }
      if (!promptKeysEs.has(step.prompt_key)) {
        errors.push({
          code: ERROR_CODES.MISSING_PROMPT_ES,
          message: `${where} prompt_key "${step.prompt_key}" missing in es prompts`
        });
      }
    }

    const outgoing = collectOutgoing(step);
    for (const target of outgoing) {
      if (!byId.has(target)) {
        errors.push({
          code: ERROR_CODES.MISSING_GOTO_TARGET,
          message: `${where} references missing step "${target}"`
        });
      }
    }

    const hasBranches = Array.isArray(step.branches) && step.branches.length > 0;
    if (hasBranches && typeof step.default_next !== 'string') {
      errors.push({
        code: ERROR_CODES.MISSING_DEFAULT_NEXT,
        message: `${where} has branches but no "default_next"`
      });
    }

    if (outgoing.length === 0) {
      errors.push({
        code: ERROR_CODES.DEAD_END,
        message: `${where} is a dead end (no next/goto/default_next/branches)`
      });
    }
  }

  const reachable = new Set();
  if (typeof workflow.start === 'string' && byId.has(workflow.start)) {
    const stack = [workflow.start];
    while (stack.length > 0) {
      const current = stack.pop();
      if (reachable.has(current)) continue;
      reachable.add(current);
      const step = byId.get(current);
      if (!step) continue;
      for (const target of collectOutgoing(step)) {
        if (byId.has(target) && !reachable.has(target)) {
          stack.push(target);
        }
      }
    }
  }

  for (const step of steps) {
    if (!step || typeof step.id !== 'string') continue;
    if (!reachable.has(step.id)) {
      errors.push({
        code: ERROR_CODES.UNREACHABLE,
        message: `${filePath}: step "${step.id}" is unreachable from start`
      });
    }
  }

  const cycleErrors = detectCycleWithoutExit(workflow, byId);
  for (const cycle of cycleErrors) {
    errors.push({
      code: ERROR_CODES.CYCLE_NO_EXIT,
      message: `${filePath}: cycle without exit involving steps [${cycle.join(', ')}]`
    });
  }

  return errors;
}

function detectCycleWithoutExit(workflow, byId) {
  const results = [];
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map();
  const stack = [];
  const reported = new Set();

  function hasExit(stepId) {
    const step = byId.get(stepId);
    if (!step) return false;
    if (typeof step.next === 'string' && !byId.has(step.next)) return true;
    if (typeof step.goto === 'string' && !byId.has(step.goto)) return true;
    if (typeof step.default_next === 'string' && !byId.has(step.default_next)) return true;
    if (Array.isArray(step.branches)) {
      for (const branch of step.branches) {
        if (branch && typeof branch.goto === 'string' && !byId.has(branch.goto)) return true;
      }
    }
    return false;
  }

  function dfs(node) {
    color.set(node, GRAY);
    stack.push(node);
    const step = byId.get(node);
    const targets = step ? collectOutgoing(step) : [];
    for (const target of targets) {
      if (!byId.has(target)) continue;
      const c = color.get(target) || WHITE;
      if (c === WHITE) {
        dfs(target);
      } else if (c === GRAY) {
        const idx = stack.indexOf(target);
        if (idx >= 0) {
          const cycle = stack.slice(idx);
          const key = [...cycle].sort().join('|');
          if (!reported.has(key)) {
            reported.add(key);
            const anyExit = cycle.some((id) => hasExit(id));
            if (!anyExit) {
              results.push(cycle);
            }
          }
        }
      }
    }
    stack.pop();
    color.set(node, BLACK);
  }

  for (const id of byId.keys()) {
    if ((color.get(id) || WHITE) === WHITE) {
      dfs(id);
    }
  }
  return results;
}

function lintWorkflowFile(filePath, actionNames, promptKeysEn, promptKeysEs) {
  let workflow;
  try {
    workflow = readJson(filePath);
  } catch (err) {
    return [{ code: ERROR_CODES.IO, message: `${filePath}: failed to read/parse JSON: ${err.message}` }];
  }
  const schemaErrors = validateSchema(workflow, filePath);
  if (schemaErrors.length > 0) {
    return schemaErrors;
  }
  return validateGraph(workflow, filePath, actionNames, promptKeysEn, promptKeysEs);
}

function listWorkflowFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir)) {
    if (entry.endsWith('.json')) {
      out.push(path.join(dir, entry));
    }
  }
  return out.sort();
}

function main(argv) {
  const args = argv.slice(2);
  let files = [];
  let promptsDir = PROMPTS_DIR;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--prompts-dir') {
      i += 1;
      if (i >= args.length) {
        process.stderr.write('workflow_lint: --prompts-dir requires a value\n');
        return 2;
      }
      promptsDir = path.resolve(args[i]);
    } else if (arg === '--help' || arg === '-h') {
      process.stdout.write('Usage: workflow_lint.js [--prompts-dir DIR] [workflow.json ...]\n');
      return 0;
    } else {
      files.push(path.resolve(arg));
    }
  }

  let actionNames;
  try {
    actionNames = loadActionNames();
  } catch (err) {
    process.stderr.write(`workflow_lint: failed to load action names: ${err.message}\n`);
    return 2;
  }

  const promptKeysEn = loadPromptKeysFromDir(promptsDir, 'en');
  const promptKeysEs = loadPromptKeysFromDir(promptsDir, 'es');

  if (files.length === 0) {
    files = listWorkflowFiles(WORKFLOW_DIR);
  }

  if (files.length === 0) {
    process.stdout.write('workflow_lint: no workflow files found\n');
    return 0;
  }

  let totalErrors = 0;
  for (const file of files) {
    const errors = lintWorkflowFile(file, actionNames, promptKeysEn, promptKeysEs);
    if (errors.length === 0) {
      process.stdout.write(`${file}: OK\n`);
    } else {
      for (const err of errors) {
        process.stdout.write(`${err.code} ${err.message}\n`);
      }
      totalErrors += errors.length;
    }
  }

  if (totalErrors > 0) {
    process.stdout.write(`workflow_lint: ${totalErrors} error(s) found\n`);
    return 1;
  }
  process.stdout.write('workflow_lint: no errors\n');
  return 0;
}

function loadPromptKeysFromDir(baseDir, lang) {
  const dir = path.join(baseDir, lang);
  const keys = new Set();
  if (!fs.existsSync(dir)) {
    return keys;
  }
  for (const entry of fs.readdirSync(dir)) {
    if (!entry.endsWith('.json')) continue;
    const full = path.join(dir, entry);
    let parsed;
    try {
      parsed = readJson(full);
    } catch (err) {
      continue;
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const key of Object.keys(parsed)) {
        keys.add(key);
      }
    }
  }
  return keys;
}

if (require.main === module) {
  const code = main(process.argv);
  process.exit(code);
}

module.exports = {
  ERROR_CODES,
  loadActionNames,
  loadPromptKeys,
  loadPromptKeysFromDir,
  validateSchema,
  validateGraph,
  detectCycleWithoutExit,
  lintWorkflowFile,
  listWorkflowFiles,
  main
};