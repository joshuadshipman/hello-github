'use strict';

/**
 * Workflow Definition Schema & Loader Test Suite (OMNI-FND-033)
 *
 * DoD Requirements:
 * 1. The test file passes with node --test.
 * 2. loadWorkflow('sample_flow', 1, { dir }) returns a deep-frozen definition and a 64-character
 *    hex hash that is identical when the fixture is read with LF or CRLF line endings.
 * 3. loadWorkflow('../x', 1) and loadWorkflow('sample_flow', 0) throw VALIDATION_FAILED without
 *    reading any file.
 * 4. bad_goto fails with a details.problems entry naming the unknown step.
 * 5. bad_schema fails schema validation.
 * 6. Clean-room invariants: zero process.env, zero console.*.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');

const {
  loadWorkflow,
  assertWorkflowDefinition,
  validateWorkflowSemantics,
  deepFreeze
} = require('../../src/workflow/load_definition');
const { loadSchema, validate } = require('../../src/contracts/validate');
const { OmniError, ERROR_CODES } = require('../../src/contracts/errors');

const WORKFLOWS_DIR = path.resolve(__dirname, '../../workflows');
const SCHEMAS_DIR = path.resolve(__dirname, '../../schemas');

describe('Workflow Definition Schema & Loader (OMNI-FND-033)', () => {
  describe('Schema Compilation & Conformance', () => {
    it('workflow_definition.schema.json exists and compiles cleanly via loadSchema', () => {
      const schemaPath = path.join(SCHEMAS_DIR, 'workflow_definition.schema.json');
      assert.ok(fs.existsSync(schemaPath), 'schema file must exist on disk');

      const schema = loadSchema('workflow_definition');
      assert.equal(schema.title, 'WorkflowDefinition');
      assert.equal(schema.type, 'object');
      assert.ok(schema.properties.workflow_id);
      assert.ok(schema.properties.version);
      assert.ok(schema.properties.start_step);
      assert.ok(schema.properties.steps);
      assert.equal(schema.additionalProperties, false);
    });

    it('sample_flow.v1.json conforms fully to workflow_definition schema', () => {
      const fixturePath = path.join(WORKFLOWS_DIR, 'sample_flow.v1.json');
      assert.ok(fs.existsSync(fixturePath), 'sample_flow.v1.json must exist');

      const raw = fs.readFileSync(fixturePath, 'utf8');
      const parsed = JSON.parse(raw);
      const valResult = validate('workflow_definition', parsed);

      assert.equal(valResult.ok, true, `Validation errors: ${JSON.stringify(valResult.errors)}`);
    });
  });

  describe('DoD Requirement: Deterministic Loading & Deep Freezing', () => {
    it('loads sample_flow v1, returns deep-frozen definition and valid 64-char hex hash', () => {
      const result = loadWorkflow('sample_flow', 1);

      assert.ok(result);
      assert.equal(typeof result.contentSha256, 'string');
      assert.equal(result.contentSha256.length, 64);
      assert.match(result.contentSha256, /^[0-9a-f]{64}$/);

      const def = result.definition;
      assert.equal(def.workflow_id, 'sample_flow');
      assert.equal(def.version, 1);
      assert.equal(def.start_step, 'collect_contact');
      assert.ok(def.steps.collect_contact);
      assert.equal(def.steps.collect_contact.prompt_key, 'intake.ask_contact');

      // Assert deep freeze immutability
      assert.ok(Object.isFrozen(def));
      assert.ok(Object.isFrozen(def.steps));
      assert.ok(Object.isFrozen(def.steps.collect_contact));
      assert.ok(Object.isFrozen(def.steps.collect_contact.collects));

      assert.throws(() => {
        def.new_property = 'illegal_mutation';
      }, TypeError);

      assert.throws(() => {
        def.steps.collect_contact.prompt_key = 'mutated';
      }, TypeError);
    });

    it('computes identical 64-character hex hash regardless of LF vs CRLF line endings', () => {
      const fixturePath = path.join(WORKFLOWS_DIR, 'sample_flow.v1.json');
      const rawText = fs.readFileSync(fixturePath, 'utf8');

      const lfText = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const crlfText = lfText.replace(/\n/g, '\r\n');

      const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-test-crlf-'));
      const lfFilePath = path.join(sandboxDir, 'sample_flow.v1.json');

      // Write LF version and load
      fs.writeFileSync(lfFilePath, lfText, 'utf8');
      const lfResult = loadWorkflow('sample_flow', 1, { dir: sandboxDir });

      // Overwrite with CRLF version and load
      fs.writeFileSync(lfFilePath, crlfText, 'utf8');
      const crlfResult = loadWorkflow('sample_flow', 1, { dir: sandboxDir });

      assert.equal(lfResult.contentSha256.length, 64);
      assert.equal(crlfResult.contentSha256.length, 64);
      assert.equal(
        lfResult.contentSha256,
        crlfResult.contentSha256,
        'Content SHA-256 must be identical across LF and CRLF line endings'
      );
    });
  });

  describe('DoD Requirement: Path Traversal & Parameter Immunity', () => {
    it('loadWorkflow("../x", 1) throws VALIDATION_FAILED without accessing filesystem', () => {
      assert.throws(
        () => loadWorkflow('../x', 1),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('loadWorkflow("sample_flow", 0) throws VALIDATION_FAILED without accessing filesystem', () => {
      assert.throws(
        () => loadWorkflow('sample_flow', 0),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED
      );
    });

    it('rejects path traversal attempts with backslashes, slashes, and negative/non-integer versions', () => {
      const invalidIds = ['..\\x', 'nested/flow', 'sub\\flow', '', '   ', null, undefined];
      for (const badId of invalidIds) {
        assert.throws(
          () => loadWorkflow(badId, 1),
          (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED,
          `Expected VALIDATION_FAILED for id: ${badId}`
        );
      }

      const invalidVersions = [-1, 0, 1.5, NaN, Infinity, '1', null, undefined];
      for (const badVer of invalidVersions) {
        assert.throws(
          () => loadWorkflow('sample_flow', badVer),
          (err) => err instanceof OmniError && err.code === ERROR_CODES.VALIDATION_FAILED,
          `Expected VALIDATION_FAILED for version: ${badVer}`
        );
      }
    });

    it('throws NOT_FOUND when valid id and version file does not exist', () => {
      assert.throws(
        () => loadWorkflow('nonexistent_workflow_def', 1),
        (err) => err instanceof OmniError && err.code === ERROR_CODES.NOT_FOUND
      );
    });
  });

  describe('DoD Requirement: Semantic Graph Validation (bad_goto)', () => {
    it('bad_goto fails with details.problems entry naming the unknown step', () => {
      const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-test-bad-goto-'));
      const badGotoFlow = {
        workflow_id: 'bad_goto_flow',
        version: 1,
        start_step: 'step_one',
        steps: {
          step_one: {
            prompt_key: 'prompt.one',
            next: [
              {
                when: { field: 'choice', op: 'eq', value: 'b' },
                goto: 'unknown_target_step_xyz'
              }
            ],
            default_next: 'unknown_default_step_abc'
          }
        }
      };

      const filePath = path.join(sandboxDir, 'bad_goto_flow.v1.json');
      fs.writeFileSync(filePath, JSON.stringify(badGotoFlow, null, 2), 'utf8');

      assert.throws(
        () => loadWorkflow('bad_goto_flow', 1, { dir: sandboxDir }),
        (err) => {
          assert.ok(err instanceof OmniError, 'must be an OmniError');
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          assert.ok(err.details && Array.isArray(err.details.problems), 'must have details.problems array');

          const joined = err.details.problems.join(' ');
          assert.ok(
            joined.includes('unknown_target_step_xyz'),
            `Expected details.problems to name unknown branch goto step, got: ${joined}`
          );
          assert.ok(
            joined.includes('unknown_default_step_abc'),
            `Expected details.problems to name unknown default_next step, got: ${joined}`
          );
          return true;
        }
      );
    });

    it('fails semantic validation when start_step does not exist in steps', () => {
      const badStartFlow = {
        workflow_id: 'bad_start_flow',
        version: 1,
        start_step: 'nonexistent_start',
        steps: {
          valid_step: {
            prompt_key: 'prompt.one'
          }
        }
      };

      assert.throws(
        () => assertWorkflowDefinition(badStartFlow),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          const joined = (err.details?.problems || []).join(' ');
          assert.ok(joined.includes('nonexistent_start'));
          return true;
        }
      );
    });
  });

  describe('DoD Requirement: Schema Validation (bad_schema)', () => {
    it('bad_schema fails schema validation when missing required fields or having invalid types', () => {
      const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-test-bad-schema-'));

      // 1. Missing prompt_key in step
      const missingPrompt = {
        workflow_id: 'bad_schema_flow',
        version: 1,
        start_step: 'step_one',
        steps: {
          step_one: {
            default_next: null
          }
        }
      };

      const file1 = path.join(sandboxDir, 'bad_schema_flow.v1.json');
      fs.writeFileSync(file1, JSON.stringify(missingPrompt), 'utf8');
      assert.throws(
        () => loadWorkflow('bad_schema_flow', 1, { dir: sandboxDir }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );

      // 2. Invalid field collection type in collects
      const invalidCollectType = {
        workflow_id: 'bad_schema_collect',
        version: 1,
        start_step: 'step_one',
        steps: {
          step_one: {
            prompt_key: 'key1',
            collects: [
              {
                field: 'some_field',
                type: 'unsupported_type_xyz'
              }
            ]
          }
        }
      };

      const file2 = path.join(sandboxDir, 'bad_schema_collect.v1.json');
      fs.writeFileSync(file2, JSON.stringify(invalidCollectType), 'utf8');
      assert.throws(
        () => loadWorkflow('bad_schema_collect', 1, { dir: sandboxDir }),
        (err) => {
          assert.ok(err instanceof OmniError);
          assert.equal(err.code, ERROR_CODES.VALIDATION_FAILED);
          return true;
        }
      );
    });
  });

  describe('Static Code & Clean-Room Invariants', () => {
    it('verifies zero process.env references in load_definition.js', () => {
      const filePath = path.resolve(__dirname, '../../src/workflow/load_definition.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/process\.env/g) || [];
      assert.equal(matches.length, 0, `Found ${matches.length} process.env in load_definition.js`);
    });

    it('verifies zero console.* references in load_definition.js', () => {
      const filePath = path.resolve(__dirname, '../../src/workflow/load_definition.js');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/console\.(log|warn|error|info|debug)/g) || [];
      assert.equal(matches.length, 0, `Found ${matches.length} console.* in load_definition.js`);
    });

    it('verifies zero process.env references in workflow_definition.schema.json', () => {
      const filePath = path.resolve(__dirname, '../../schemas/workflow_definition.schema.json');
      const content = fs.readFileSync(filePath, 'utf8');
      const matches = content.match(/process\.env/g) || [];
      assert.equal(matches.length, 0, `Found ${matches.length} process.env in schema`);
    });
  });
});
