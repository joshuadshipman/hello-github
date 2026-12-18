#!/usr/bin/env node
// Verifies the Series C webhook/claims apps have no hardcoded secrets and
// that every process.env var they read is documented in .env.example, which
// is itself excluded (along with real .env files) from the real .gitignore.
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const TARGET_FILES = [
  'voice_webhook_server.js',
  'claims_intake_engine.js',
  'specialist_engines.js',
  'post_call_dashboard.js',
  'post_call_link_sender.js',
];

const SECRET_PATTERNS = [
  /AC[a-f0-9]{32}/,                      // Twilio Account SID
  /SK[a-f0-9]{32}/,                      // Twilio API key
  /sk-[A-Za-z0-9]{20,}/,                 // OpenAI-style key
  /AIza[A-Za-z0-9_\-]{35}/,              // Google API key
  /xox[baprs]-[A-Za-z0-9-]+/,            // Slack token
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,  // PEM private key
  /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][A-Za-z0-9_\-]{10,}['"]/i,
];

let failures = 0;
let checkedFiles = 0;
const envVarsFound = new Set();

for (const name of TARGET_FILES) {
  const p = path.join(DIR, name);
  if (!fs.existsSync(p)) {
    console.log(`SKIP (not present in this dir): ${name}`);
    continue;
  }
  checkedFiles++;
  const src = fs.readFileSync(p, 'utf8');
  for (const re of SECRET_PATTERNS) {
    const m = src.match(re);
    if (m) {
      failures++;
      console.log(`FAIL secret-like literal in ${name}: ${m[0].slice(0, 12)}...`);
    }
  }
  for (const m of src.matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
    envVarsFound.add(m[1]);
  }
}

const examplePath = path.join(DIR, '.env.example');
const exampleSrc = fs.existsSync(examplePath) ? fs.readFileSync(examplePath, 'utf8') : '';
for (const v of envVarsFound) {
  if (!new RegExp(`^${v}=`, 'm').test(exampleSrc)) {
    failures++;
    console.log(`FAIL env var ${v} used but not documented in .env.example`);
  }
}

const gitignorePath = path.join(DIR, '.gitignore');
const gitignoreSrc = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
if (!/^\.env$/m.test(gitignoreSrc)) {
  failures++;
  console.log('FAIL .gitignore does not exclude .env');
}

console.log(`Checked ${checkedFiles}/${TARGET_FILES.length} target files, ${envVarsFound.size} env vars found: [${[...envVarsFound].join(', ')}]`);

if (failures > 0) {
  console.log(`RESULT: FAIL (${failures} issue(s))`);
  process.exit(1);
}
console.log('RESULT: PASS');
process.exit(0);
