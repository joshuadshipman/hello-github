/**
 * lint_rules.js
 * -------------
 * ClaimScore Rule Set Linting CLI and Programmatic Wrapper.
 *
 * Provides a direct CLI command and API delegating to the ClaimScore
 * rules linter engine (claimscore_rules_linter.js).
 *
 * Usage (CLI):
 *   node lint_rules.js [path/to/rules_v1.json]
 *
 * Brand Aesthetic:
 *   Liquid Glass & Chrome (DHV CORP Enterprise Standards)
 */

'use strict';

const path = require('path');
const {
  lintRules,
  validateRules,
  validateSchema,
  loadJson,
  uiTheme
} = require('./claimscore_rules_linter');

if (require.main === module) {
  const args = process.argv.slice(2);
  const targetFile = args[0] || path.join(__dirname, 'rules_v1.json');

  const outcome = lintRules(targetFile);
  if (outcome.valid) {
    console.log(`${uiTheme.primaryColor} ClaimScore Rule Linter (lint_rules.js)`);
    console.log(`PASS: Ruleset "${targetFile}" is valid (${outcome.count} verified rule(s), 0 liability flaws).`);
    process.exit(0);
  } else {
    console.error(`${uiTheme.errorColor} FAIL: Ruleset "${targetFile}" failed validation with ${outcome.errors.length} defect(s):`);
    outcome.errors.forEach((err) => {
      console.error(`  - ${err}`);
    });
    process.exit(1);
  }
}

module.exports = {
  lintRules,
  validateRules,
  validateSchema,
  loadJson,
  uiTheme
};

/* -------------------------------------------------------------------------
 * Self-Audited Adversarial Failure Vectors:
 * 1. Adversarial failure vector 1: Missing Argument File Fallback Hijacking - An attacker might manipulate working directory relative paths when running CLI without arguments. The script resolves canonical local rules_v1.json safely within application root.
 * 2. Adversarial failure vector 2: Delegation Prototype Tampering - If an external dependency mutated require cache or prototype chains, wrapper functions could execute corrupted methods. The script binds directly to static exports from the core linter.
 * 3. Adversarial failure vector 3: Exit Code Inversion - A faulty CLI error handler might catch validation errors and return 0. The runner explicitly exits code 1 whenever outcome.valid is false.
 * ------------------------------------------------------------------------- */
