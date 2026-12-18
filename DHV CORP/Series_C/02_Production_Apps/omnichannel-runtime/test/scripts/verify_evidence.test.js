'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { verifyEvidence, resolveFilePath, PREFIXES } = require('../../scripts/verify_evidence.js');

test('verify_evidence test suite', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-evidence-test-'));

  t.after(() => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  await t.test('passes when all cited paths and symbols exist in temp fixture', () => {
    const fixtureFile = path.join(tmpDir, 'service.js');
    fs.writeFileSync(fixtureFile, 'function startServer() { return true; }\nconst PORT = 8080;\n', 'utf8');

    const inventory = [
      {
        capability: 'Server start capability',
        classification: 'IMPLEMENTED_UNVERIFIED',
        path: fixtureFile,
        symbol: 'startServer',
        note: 'Service starts cleanly'
      },
      {
        capability: 'Port configuration',
        classification: 'IMPLEMENTED_UNVERIFIED',
        path: fixtureFile,
        symbol: 'PORT',
        note: 'Configured port'
      },
      {
        capability: 'Future capability',
        classification: 'MISSING',
        path: '',
        symbol: '',
        note: 'Not yet implemented'
      }
    ];

    const result = verifyEvidence(inventory, { baseDir: tmpDir });
    assert.equal(result.total, 3);
    assert.equal(result.verified, 2);
    assert.equal(result.skipped, 1);
    assert.equal(result.misses.length, 0);
  });

  await t.test('records miss when cited file does not exist', () => {
    const missingFile = path.join(tmpDir, 'does_not_exist.js');
    const inventory = [
      {
        capability: 'Ghost capability',
        classification: 'PARTIAL',
        path: missingFile,
        symbol: 'anySymbol',
        note: 'Missing file on disk'
      }
    ];

    const result = verifyEvidence(inventory, { baseDir: tmpDir });
    assert.equal(result.misses.length, 1);
    assert.equal(result.misses[0].type, 'FILE_NOT_FOUND');
    assert.equal(result.misses[0].capability, 'Ghost capability');
  });

  await t.test('records miss when symbol is not found inside file', () => {
    const fixtureFile = path.join(tmpDir, 'handler.js');
    fs.writeFileSync(fixtureFile, 'function handleRequest() { return 200; }\n', 'utf8');

    const inventory = [
      {
        capability: 'Handler capability',
        classification: 'PARTIAL',
        path: fixtureFile,
        symbol: 'missingSymbolName',
        note: 'Symbol does not exist in code'
      }
    ];

    const result = verifyEvidence(inventory, { baseDir: tmpDir });
    assert.equal(result.misses.length, 1);
    assert.equal(result.misses[0].type, 'SYMBOL_NOT_FOUND');
    assert.equal(result.misses[0].symbol, 'missingSymbolName');
  });

  await t.test('correctly maps prefixes', () => {
    assert.equal(typeof PREFIXES['APP/'], 'string');
    assert.equal(typeof PREFIXES['PA/'], 'string');
    assert.equal(typeof PREFIXES['SHARED/'], 'string');
    assert.equal(typeof PREFIXES['AXI/'], 'string');
    assert.equal(typeof PREFIXES['RT/'], 'string');
  });

  await t.test('verifies production capability_evidence.json with 0 misses', () => {
    const prodInventory = path.resolve(__dirname, '../../docs/evidence/capability_evidence.json');
    assert.ok(fs.existsSync(prodInventory), 'Production inventory must exist on disk');

    const result = verifyEvidence(prodInventory);
    assert.equal(result.total, 142, 'Expected 142 total capabilities');
    assert.equal(result.misses.length, 0, 'Expected 0 misses on production inventory');
    assert.ok(result.verified > 0, 'Expected positive verified count');
  });

  await t.test('cli execution from repository root exits 0 and ends with misses=0', () => {
    const scriptPath = path.resolve(__dirname, '../../scripts/verify_evidence.js');
    const repoRoot = path.resolve(__dirname, '../../../../..');

    const output = execFileSync(process.execPath, [scriptPath], {
      cwd: repoRoot,
      encoding: 'utf8',
      windowsHide: true
    });

    const lines = output.trim().split(/\r?\n/).filter(Boolean);
    const lastLine = lines[lines.length - 1];
    assert.ok(lastLine.endsWith('misses=0'), `Expected last line to end with 'misses=0', got: '${lastLine}'`);
  });
});
