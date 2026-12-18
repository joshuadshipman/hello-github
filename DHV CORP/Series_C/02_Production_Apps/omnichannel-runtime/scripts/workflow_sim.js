#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const args = { definition: null, script: null, requireComplete: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--definition' || token === '-d') {
      args.definition = argv[i + 1];
      i += 1;
    } else if (token === '--script' || token === '-s') {
      args.script = argv[i + 1];
      i += 1;
    } else if (token === '--require-complete') {
      args.requireComplete = true;
    } else if (token === '--json') {
      args.json = true;
    } else if (!token.startsWith('-') && !args.definition) {
      args.definition = token;
    } else if (!token.startsWith('-') && !args.script) {
      args.script = token;
    }
  }
  return args;
}

function readJson(filePath) {
  const resolved = path.resolve(filePath);
  const raw = fs.readFileSync(resolved, 'utf8');
  return JSON.parse(raw);
}

function normalizeDefinition(definition) {
  if (!definition || typeof definition !== 'object') {
    throw new Error('Definition must be an object');
  }
  const steps = Array.isArray(definition.steps) ? definition.steps : [];
  const startStep = definition.start_step || definition.startStep || (steps[0] && steps[0].id) || null;
  return { ...definition, steps, start_step: startStep };
}

function stepId(step) {
  return step.id || step.step_id || step.name || null;
}

function stepFields(step) {
  if (Array.isArray(step.fields)) return step.fields;
  if (Array.isArray(step.inputs)) return step.inputs;
  return [];
}

function fieldName(field) {
  if (typeof field === 'string') return field;
  return field.name || field.id || field.field || null;
}

function fieldRequired(field) {
  if (typeof field === 'string') return false;
  return Boolean(field.required);
}

function fieldConfirm(field) {
  if (typeof field === 'string') return false;
  return Boolean(field.confirm);
}

function fieldEscalationValue(field) {
  if (typeof field === 'string') return null;
  if (field.escalation_value !== undefined) return field.escalation_value;
  if (field.escalationValue !== undefined) return field.escalationValue;
  if (Array.isArray(field.escalation_values)) return field.escalation_values;
  return null;
}

function isEmergencyValue(field, value) {
  if (typeof field === 'string') return false;
  const emergency = field.emergency_value !== undefined
    ? field.emergency_value
    : field.emergencyValue !== undefined
      ? field.emergencyValue
      : 'emergency';
  if (Array.isArray(emergency)) return emergency.includes(value);
  return value === emergency;
}

function stepTransitions(step) {
  if (Array.isArray(step.transitions)) return step.transitions;
  if (Array.isArray(step.next)) return step.next;
  if (step.next_step) return [{ when: null, to: step.next_step }];
  if (step.nextStep) return [{ when: null, to: step.nextStep }];
  return [];
}

function evaluateCondition(condition, inputs) {
  if (condition === null || condition === undefined) return true;
  if (typeof condition === 'function') return Boolean(condition(inputs));
  if (typeof condition === 'string') {
    const trimmed = condition.trim();
    if (trimmed === '' || trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    const match = trimmed.match(/^([A-Za-z0-9_.-]+)\s*(==|===|!=|!==)\s*(.+)$/);
    if (match) {
      const key = match[1];
      const op = match[2];
      let expected = match[3].trim();
      if ((expected.startsWith('"') && expected.endsWith('"')) || (expected.startsWith("'") && expected.endsWith("'"))) {
        expected = expected.slice(1, -1);
      } else if (expected === 'true') {
        expected = true;
      } else if (expected === 'false') {
        expected = false;
      } else if (expected === 'null') {
        expected = null;
      } else if (!Number.isNaN(Number(expected))) {
        expected = Number(expected);
      }
      const actual = inputs[key];
      if (op === '==' || op === '===') return actual === expected;
      return actual !== expected;
    }
    return Boolean(inputs[trimmed]);
  }
  if (typeof condition === 'object') {
    if (condition.field !== undefined) {
      const actual = inputs[condition.field];
      if (condition.equals !== undefined) return actual === condition.equals;
      if (condition.not_equals !== undefined) return actual !== condition.not_equals;
      if (condition.in !== undefined && Array.isArray(condition.in)) return condition.in.includes(actual);
      if (condition.exists !== undefined) return condition.exists ? actual !== undefined : actual === undefined;
      return Boolean(actual);
    }
    if (condition.all !== undefined && Array.isArray(condition.all)) {
      return condition.all.every((c) => evaluateCondition(c, inputs));
    }
    if (condition.any !== undefined && Array.isArray(condition.any)) {
      return condition.any.some((c) => evaluateCondition(c, inputs));
    }
  }
  return false;
}

function resolveTransition(step, inputs) {
  const transitions = stepTransitions(step);
  for (const transition of transitions) {
    if (transition && evaluateCondition(transition.when, inputs)) {
      return transition.to || transition.step || transition.target || null;
    }
  }
  return null;
}

function simulate(definition, script) {
  const inputs = { ...(script.fields || script.inputs || {}) };
  const confirmations = { ...(script.confirmations || script.confirms || {}) };
  const path = [];
  const missingRequired = [];
  const unconfirmed = [];
  let escalation = null;
  let current = definition.start_step;
  const visited = new Set();
  let complete = false;

  while (current) {
    if (visited.has(current)) {
      break;
    }
    visited.add(current);
    const step = definition.steps.find((candidate) => stepId(candidate) === current);
    if (!step) {
      break;
    }
    path.push(current);

    const fields = stepFields(step);
    for (const field of fields) {
      const name = fieldName(field);
      if (!name) continue;
      const value = inputs[name];
      const hasValue = value !== undefined && value !== null && value !== '';
      if (fieldRequired(field) && !hasValue) {
        if (!missingRequired.includes(name)) missingRequired.push(name);
      }
      if (fieldConfirm(field) && !confirmations[name]) {
        if (!unconfirmed.includes(name)) unconfirmed.push(name);
      }
      if (hasValue && isEmergencyValue(field, value)) {
        const escalationValue = fieldEscalationValue(field);
        escalation = escalationValue !== null ? escalationValue : value;
      }
    }

    const next = resolveTransition(step, inputs);
    if (!next) {
      complete = true;
      break;
    }
    current = next;
  }

  return {
    path,
    missing_required: missingRequired,
    unconfirmed,
    escalation,
    complete,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.definition || !args.script) {
    process.stderr.write('Usage: workflow_sim.js --definition <file> --script <file> [--require-complete] [--json]\n');
    process.exit(2);
  }

  let definition;
  let script;
  try {
    definition = normalizeDefinition(readJson(args.definition));
    script = readJson(args.script);
  } catch (error) {
    process.stderr.write(`Failed to load inputs: ${error.message}\n`);
    process.exit(2);
  }

  const result = simulate(definition, script);
  const output = {
    path: result.path,
    missing_required: result.missing_required,
    unconfirmed: result.unconfirmed,
    escalation: result.escalation,
    complete: result.complete,
  };

  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);

  if (args.requireComplete && (!result.complete || result.missing_required.length > 0 || result.unconfirmed.length > 0)) {
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  parseArgs,
  normalizeDefinition,
  simulate,
  evaluateCondition,
  resolveTransition,
};