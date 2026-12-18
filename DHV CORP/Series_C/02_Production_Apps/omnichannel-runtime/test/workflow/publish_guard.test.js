'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { computeHash, publish, verifyImmutable } = require('../../src/workflow/publish_guard');

test('OMNI-WFB-003: publish succeeds when hash, lint, and eval gate are all good', () => {
  const content = JSON.stringify({ steps: ['step1', 'step2'] });
  const hash = crypto.createHash('sha256').update(content).digest('hex');

  const agentVersion = {
    id: 'agent-v1.0.0',
    status: 'DRAFT',
    workflow_ref: {
      path: 'workflows/triage.json',
      hash: hash
    }
  };

  const options = {
    workflowContent: content,
    lintResult: { clean: true, errors: [] },
    evalGate: { passed: true, commit: 'a1b2c3d4e5' },
    currentCommit: 'a1b2c3d4e5'
  };

  const res = publish(agentVersion, options);
  assert.equal(res.success, true);
  assert.equal(res.status, 'PUBLISHED');
  assert.equal(agentVersion.status, 'PUBLISHED');
  assert.ok(agentVersion.published_at);
});

test('OMNI-WFB-003: changing one byte makes publish throw WORKFLOW_HASH_MISMATCH and leaves status DRAFT', () => {
  const originalContent = JSON.stringify({ steps: ['step1', 'step2'] });
  const mutatedContent = JSON.stringify({ steps: ['step1', 'step2!'] });
  const originalHash = crypto.createHash('sha256').update(originalContent).digest('hex');

  const agentVersion = {
    id: 'agent-v1.0.1',
    status: 'DRAFT',
    workflow_ref: {
      path: 'workflows/triage.json',
      hash: originalHash
    }
  };

  const options = {
    workflowContent: mutatedContent,
    lintResult: { clean: true, errors: [] },
    evalGate: { passed: true, commit: 'a1b2c3d4e5' },
    currentCommit: 'a1b2c3d4e5'
  };

  assert.throws(() => {
    publish(agentVersion, options);
  }, (err) => {
    assert.equal(err.code, 'WORKFLOW_HASH_MISMATCH');
    return true;
  });

  assert.equal(agentVersion.status, 'DRAFT');
});

test('OMNI-WFB-003: failed lint blocks publish with LINT_FAILED and leaves status DRAFT', () => {
  const content = JSON.stringify({ steps: ['step1'] });
  const hash = crypto.createHash('sha256').update(content).digest('hex');

  const agentVersion = {
    id: 'agent-v1.0.2',
    status: 'DRAFT',
    workflow_ref: { path: 'workflows/triage.json', hash }
  };

  const options = {
    workflowContent: content,
    lintResult: { clean: false, errors: ['Syntax error at line 5'] },
    evalGate: { passed: true, commit: 'a1b2c3d4e5' },
    currentCommit: 'a1b2c3d4e5'
  };

  assert.throws(() => {
    publish(agentVersion, options);
  }, (err) => {
    assert.equal(err.code, 'LINT_FAILED');
    return true;
  });

  assert.equal(agentVersion.status, 'DRAFT');
});

test('OMNI-WFB-003: eval gate with passed false blocks publish with EVAL_GATE_FAILED', () => {
  const content = JSON.stringify({ steps: ['step1'] });
  const hash = crypto.createHash('sha256').update(content).digest('hex');

  const agentVersion = {
    id: 'agent-v1.0.3',
    status: 'DRAFT',
    workflow_ref: { path: 'workflows/triage.json', hash }
  };

  const options = {
    workflowContent: content,
    lintResult: { clean: true, errors: [] },
    evalGate: { passed: false, commit: 'a1b2c3d4e5' },
    currentCommit: 'a1b2c3d4e5'
  };

  assert.throws(() => {
    publish(agentVersion, options);
  }, (err) => {
    assert.equal(err.code, 'EVAL_GATE_FAILED');
    return true;
  });

  assert.equal(agentVersion.status, 'DRAFT');
});

test('OMNI-WFB-003: eval gate for another git sha blocks publish with EVAL_GATE_MISSING', () => {
  const content = JSON.stringify({ steps: ['step1'] });
  const hash = crypto.createHash('sha256').update(content).digest('hex');

  const agentVersion = {
    id: 'agent-v1.0.4',
    status: 'DRAFT',
    workflow_ref: { path: 'workflows/triage.json', hash }
  };

  const options = {
    workflowContent: content,
    lintResult: { clean: true, errors: [] },
    evalGate: { passed: true, commit: 'older_commit_123' },
    currentCommit: 'current_commit_456'
  };

  assert.throws(() => {
    publish(agentVersion, options);
  }, (err) => {
    assert.equal(err.code, 'EVAL_GATE_MISSING');
    return true;
  });

  assert.equal(agentVersion.status, 'DRAFT');
});

test('OMNI-WFB-003: verifyImmutable returns violations when published workflow content mutates', () => {
  const contentA = 'valid-content-A';
  const hashA = crypto.createHash('sha256').update(contentA).digest('hex');

  const contentB = 'valid-content-B';
  const hashB = crypto.createHash('sha256').update(contentB).digest('hex');

  const published = [
    {
      id: 'version-1',
      status: 'PUBLISHED',
      workflow_ref: { path: 'wf-1.json', hash: hashA }
    },
    {
      id: 'version-2',
      status: 'PUBLISHED',
      workflow_ref: { path: 'wf-2.json', hash: hashB }
    }
  ];

  // Loader where wf-2 returns mutated content
  const mockLoader = (ref) => {
    if (ref.path === 'wf-1.json') return contentA;
    if (ref.path === 'wf-2.json') return 'mutated-content-B!';
    throw new Error('Not found');
  };

  const violations = verifyImmutable(published, mockLoader);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].agent_version_id, 'version-2');
  assert.equal(violations[0].expected_hash, hashB);
  assert.notEqual(violations[0].actual_hash, hashB);
});

test('OMNI-WFB-003: verifyImmutable returns 0 violations when all published workflows match hashes', () => {
  const content = 'unmodified-clean-content';
  const hash = crypto.createHash('sha256').update(content).digest('hex');

  const published = [
    {
      id: 'version-1',
      status: 'PUBLISHED',
      workflow_ref: { path: 'wf-clean.json', hash }
    }
  ];

  const mockLoader = () => content;
  const violations = verifyImmutable(published, mockLoader);
  assert.equal(violations.length, 0);
});
