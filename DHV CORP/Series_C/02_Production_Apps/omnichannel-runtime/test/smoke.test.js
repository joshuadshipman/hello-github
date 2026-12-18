'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pkgRoot = path.resolve(__dirname, '..');
const { VERSION } = require('../src/index.js');
const { loadFixture } = require('./helpers/fixtures.js');

describe('omnichannel-runtime smoke suite', () => {
  test('1. exports valid semver VERSION string', () => {
    assert.equal(typeof VERSION, 'string');
    assert.equal(VERSION, '0.1.0');
  });

  test('2. package.json conforms strictly to allowed dependencies specification', () => {
    const pkgPath = path.join(pkgRoot, 'package.json');
    assert.ok(fs.existsSync(pkgPath), 'package.json must exist');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.equal(pkg.name, 'omnichannel-runtime');
    assert.equal(pkg.private, true);
    assert.equal(pkg.type, 'commonjs');
    assert.deepEqual(pkg.engines, { node: '>=24' });
    assert.equal(pkg.scripts.test, 'node --test "test/**/*.test.js"');
    const deps = Object.keys(pkg.dependencies || {}).sort();
    assert.deepEqual(deps, ['ajv', 'ajv-formats']);
    assert.equal(pkg.devDependencies, undefined, 'must have no devDependencies');
  });

  test('3. fixture loading helper loads json fixtures properly', () => {
    const data = loadFixture('sample');
    assert.ok(data, 'fixture data should not be null');
    assert.equal(data.id, 'fixture-sample-001');
    assert.equal(data.channel, 'voice');
  });

  test('4. all 25 architectural directories exist with zero-byte .gitkeep', () => {
    const requiredDirs = [
      'src/contracts',
      'src/config',
      'src/tenancy',
      'src/persistence',
      'src/identity',
      'src/conversation',
      'src/idempotency',
      'src/consent',
      'src/workflow',
      'src/agent',
      'src/actions',
      'src/guardian',
      'src/knowledge',
      'src/handoff',
      'src/channels/voice',
      'src/channels/sms',
      'src/channels/chat',
      'src/channels/twilio',
      'src/channels/email',
      'src/security',
      'src/observability',
      'src/server',
      'schemas',
      'eval',
      'docs'
    ];
    for (const d of requiredDirs) {
      const fullDir = path.join(pkgRoot, d);
      assert.ok(fs.existsSync(fullDir), `Directory must exist: ${d}`);
      const gitkeep = path.join(fullDir, '.gitkeep');
      assert.ok(fs.existsSync(gitkeep), `.gitkeep must exist in: ${d}`);
      assert.equal(fs.statSync(gitkeep).size, 0, `.gitkeep in ${d} must be zero bytes`);
    }
  });

  test('5. README.md contains mandatory disclaimer and all five required headings', () => {
    const readmePath = path.join(pkgRoot, 'README.md');
    assert.ok(fs.existsSync(readmePath), 'README.md must exist');
    const content = fs.readFileSync(readmePath, 'utf8');
    assert.ok(content.includes('Nothing here is deployed.'), 'must contain disclaimer sentence');
    const headings = ['## Purpose', '## Layout', '## Testing', '## Deployment Status', '## Governance'];
    for (const h of headings) {
      assert.ok(content.includes(h), `README.md must include heading ${h}`);
    }
  });

  test('6. .gitignore contains standard exclusion patterns', () => {
    const giPath = path.join(pkgRoot, '.gitignore');
    assert.ok(fs.existsSync(giPath), '.gitignore must exist');
    const content = fs.readFileSync(giPath, 'utf8');
    assert.ok(content.includes('node_modules'));
    assert.ok(content.includes('data/'));
    assert.ok(content.includes('*.jsonl'));
    assert.ok(content.includes('.env*'));
  });
});
