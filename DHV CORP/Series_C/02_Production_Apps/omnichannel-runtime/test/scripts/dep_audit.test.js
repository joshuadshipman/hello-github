'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { auditDependencies, ALLOWLIST } = require('../../scripts/dep_audit.js');

test('dep_audit test suite', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dep-audit-test-'));

  t.after(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  await t.test('allowlist is frozen and contains exact four required packages', () => {
    assert.equal(ALLOWLIST.size, 4);
    assert.ok(ALLOWLIST.has('ajv'));
    assert.ok(ALLOWLIST.has('ajv-formats'));
    assert.ok(ALLOWLIST.has('express'));
    assert.ok(ALLOWLIST.has('ws'));
  });

  await t.test('passes with production package.json', () => {
    const prodPkg = path.resolve(__dirname, '../../package.json');
    const result = auditDependencies({ pkgPath: prodPkg });

    assert.equal(result.ok, true);
    assert.equal(result.allowlistOk, true);
    assert.equal(result.unapproved.length, 0);
    assert.deepEqual(result.dependencies.sort(), ['ajv', 'ajv-formats'].sort());
  });

  await t.test('passes with empty dependencies object', () => {
    const fixturePath = path.join(tmpDir, 'empty_pkg.json');
    fs.writeFileSync(fixturePath, JSON.stringify({ name: 'test-empty', dependencies: {} }), 'utf8');

    const result = auditDependencies({ pkgPath: fixturePath });
    assert.equal(result.ok, true);
    assert.equal(result.allowlistOk, true);
    assert.equal(result.dependencies.length, 0);
    assert.equal(result.unapproved.length, 0);
  });

  await t.test('passes with full allowlist subset', () => {
    const fixturePath = path.join(tmpDir, 'allowed_pkg.json');
    fs.writeFileSync(fixturePath, JSON.stringify({
      name: 'test-allowed',
      dependencies: {
        'ajv': '^8.20.0',
        'ajv-formats': '^3.0.1',
        'express': '^4.19.2',
        'ws': '^8.18.0'
      }
    }), 'utf8');

    const result = auditDependencies({ pkgPath: fixturePath });
    assert.equal(result.ok, true);
    assert.equal(result.allowlistOk, true);
    assert.equal(result.dependencies.length, 4);
    assert.equal(result.unapproved.length, 0);
  });

  await t.test('fails when unapproved dependency is present', () => {
    const fixturePath = path.join(tmpDir, 'unapproved_pkg.json');
    fs.writeFileSync(fixturePath, JSON.stringify({
      name: 'test-unapproved',
      dependencies: {
        'ajv': '^8.20.0',
        'lodash': '^4.17.21',
        'axios': '^1.6.0'
      }
    }), 'utf8');

    const result = auditDependencies({ pkgPath: fixturePath });
    assert.equal(result.ok, false);
    assert.equal(result.allowlistOk, false);
    assert.equal(result.unapproved.length, 2);
    assert.ok(result.unapproved.includes('lodash'));
    assert.ok(result.unapproved.includes('axios'));
    assert.ok(result.error.includes('Unapproved dependencies found: lodash, axios'));
  });

  await t.test('throws descriptive error if package.json does not exist', () => {
    const nonexistentPath = path.join(tmpDir, 'nonexistent_pkg.json');
    assert.throws(
      () => auditDependencies({ pkgPath: nonexistentPath }),
      /package\.json not found/
    );
  });

  await t.test('cli execution exits 0 for approved package.json', () => {
    const scriptPath = path.resolve(__dirname, '../../scripts/dep_audit.js');
    const runtimeDir = path.resolve(__dirname, '../..');

    const output = execFileSync(process.execPath, [scriptPath], {
      cwd: runtimeDir,
      encoding: 'utf8',
      windowsHide: true
    });

    assert.ok(output.includes('[DEP-AUDIT] OK:'));
    assert.ok(output.includes('production dependencies verified against allowlist.'));
  });

  await t.test('cli execution exits 1 for unapproved package.json', () => {
    const scriptPath = path.resolve(__dirname, '../../scripts/dep_audit.js');
    const fixturePath = path.join(tmpDir, 'bad_cli_pkg.json');
    fs.writeFileSync(fixturePath, JSON.stringify({
      name: 'test-bad-cli',
      dependencies: { 'unapproved-library': '1.0.0' }
    }), 'utf8');

    assert.throws(() => {
      execFileSync(process.execPath, [scriptPath, '--pkg', fixturePath], {
        encoding: 'utf8',
        windowsHide: true
      });
    }, (err) => {
      assert.equal(err.status, 1);
      assert.ok(err.stderr.includes('Unapproved dependencies found: unapproved-library'));
      return true;
    });
  });
});
