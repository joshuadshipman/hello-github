'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const TARGET = path.join(
  __dirname,
  '..',
  '01_Strategy_Docs',
  'brain',
  'openai-just-got-hacked_iQGLI14p88Q.md'
);

function readTarget() {
  return fs.readFileSync(TARGET, 'utf8');
}

function runChecks() {
  assert.ok(fs.existsSync(TARGET), 'target file must exist on disk');
  const stat = fs.statSync(TARGET);
  assert.ok(stat.isFile(), 'target must be a regular file');
  assert.ok(stat.size > 0, 'target must be non-empty');

  const content = readTarget();
  assert.ok(content.length > 0, 'content must be readable');

  const headings = [
    '## ai-accelerated-vulnerability-chaining',
    '## systemic-dependency-exploitation',
    '## widespread-detection-deficiencies',
    '## Not distillable'
  ];
  for (const h of headings) {
    assert.ok(content.includes(h), 'missing heading: ' + h);
  }

  const fields = ['**Concept:**', '**Aspect:**', '**Claim:**', '**Authority:**', '**So what for us:**'];
  for (const f of fields) {
    assert.ok(content.includes(f), 'missing field: ' + f);
  }

  const conceptCount = (content.match(/\*\*Concept:\*\*/g) || []).length;
  assert.strictEqual(conceptCount, 3, 'expected exactly 3 concept blocks');

  const claimCount = (content.match(/\*\*Claim:\*\*/g) || []).length;
  assert.strictEqual(claimCount, 3, 'expected exactly 3 claim blocks');

  const authorityCount = (content.match(/\*\*Authority:\*\*/g) || []).length;
  assert.strictEqual(authorityCount, 3, 'expected exactly 3 authority blocks');

  assert.ok(
    content.includes('Wes Roth, Hackron'),
    'authority attribution must reference Wes Roth, Hackron'
  );
  assert.ok(
    content.includes('AgentAngel'),
    'so-what sections must reference AgentAngel'
  );
  assert.ok(
    content.includes('25 Target Verticals'),
    'dependency section must reference 25 Target Verticals'
  );
  assert.ok(
    content.includes('All claims are specific and verifiable'),
    'distillable summary must be present'
  );

  const lines = content.split(/\r?\n/);
  assert.ok(lines.length >= 20, 'document must have at least 20 lines');
}

function main() {
  const args = process.argv.slice(2);
  const selfTest = args.includes('--self-test');
  try {
    runChecks();
    if (selfTest) {
      process.stdout.write('SELF-TEST PASS: ' + path.basename(TARGET) + '\n');
    } else {
      process.stdout.write('AUDIT PASS: ' + path.basename(TARGET) + '\n');
    }
    process.exit(0);
  } catch (err) {
    process.stderr.write('AUDIT FAIL: ' + (err && err.message ? err.message : String(err)) + '\n');
    process.exit(1);
  }
}

main();
