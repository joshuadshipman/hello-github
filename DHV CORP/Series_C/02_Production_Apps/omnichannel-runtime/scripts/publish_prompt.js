#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

// scripts/ sits one level below the omnichannel-runtime root.
const REPO_ROOT = path.resolve(__dirname, '..');
let PROMPTS_DIR = path.join(REPO_ROOT, 'RT', 'prompts');
let MANIFEST_PATH = path.join(PROMPTS_DIR, 'manifest.json');
let EVAL_RUNS_DIR = path.join(REPO_ROOT, 'data', 'orchestrator', 'eval_runs');
let AUDIT_DIR = path.join(REPO_ROOT, 'data', 'orchestrator', 'audit');
let AUDIT_PATH = path.join(AUDIT_DIR, 'prompt_publish_audit.jsonl');

// Exposed so isolated callers (e.g. tests, multi-tenant harnesses) can point
// the pipeline at a sandboxed data root instead of the real one.
function configurePaths(overrides = {}) {
  if (overrides.PROMPTS_DIR) PROMPTS_DIR = overrides.PROMPTS_DIR;
  if (overrides.MANIFEST_PATH) MANIFEST_PATH = overrides.MANIFEST_PATH;
  if (overrides.EVAL_RUNS_DIR) EVAL_RUNS_DIR = overrides.EVAL_RUNS_DIR;
  if (overrides.AUDIT_DIR) AUDIT_DIR = overrides.AUDIT_DIR;
  if (overrides.AUDIT_PATH) AUDIT_PATH = overrides.AUDIT_PATH;
  return { PROMPTS_DIR, MANIFEST_PATH, EVAL_RUNS_DIR, AUDIT_DIR, AUDIT_PATH };
}

// Pass 4 (adversarial persona / multi-turn stress): --prompt and --version flow
// straight into filesystem paths, so a hostile or mis-corrected caller/CLI turn
// (e.g. a mid-sentence digit correction landing as "../../secrets") must never
// be allowed to escape PROMPTS_DIR.
const SAFE_TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SHA_RE = /^[0-9a-f]{7,40}$/i;

function fail(message) {
  process.stderr.write(`publish_prompt: ${message}\n`);
  process.exit(1);
}

class PublishPromptError extends Error {}

function assertSafeToken(label, value) {
  if (typeof value !== 'string' || !SAFE_TOKEN_RE.test(value)) {
    throw new PublishPromptError(`invalid ${label}: ${JSON.stringify(value)} (only [A-Za-z0-9._-], no path separators)`);
  }
  if (value === '.' || value === '..' || value.includes('..')) {
    throw new PublishPromptError(`invalid ${label}: path traversal rejected`);
  }
  return value;
}

function assertSafeSha(value) {
  if (typeof value !== 'string' || !SHA_RE.test(value)) {
    throw new PublishPromptError(`invalid --sha: ${JSON.stringify(value)} (expected hex git sha)`);
  }
  return value;
}

function readJson(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new PublishPromptError(`unable to read ${filePath}: ${err.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new PublishPromptError(`invalid JSON in ${filePath}: ${err.message}`);
  }
}

function writeJson(filePath, value) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, filePath);
}

function appendAudit(record) {
  fs.mkdirSync(AUDIT_DIR, { recursive: true });
  fs.appendFileSync(AUDIT_PATH, `${JSON.stringify(record)}\n`, 'utf8');
}

function currentGitSha() {
  try {
    return execSync('git rev-parse HEAD', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch (err) {
    throw new PublishPromptError(`unable to resolve current git sha: ${err.message}`);
  }
}

function parseArgs(argv) {
  // Later occurrences of a flag win, so a multi-turn correction
  // ("--version 1.0 ... actually --version 1.1") resolves to the final value.
  const args = { prompt: null, version: null, rollback: false, sha: null };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--rollback') {
      args.rollback = true;
    } else if (token === '--prompt') {
      args.prompt = argv[++i];
    } else if (token === '--version') {
      args.version = argv[++i];
    } else if (token === '--sha') {
      args.sha = argv[++i];
    } else if (token.startsWith('--prompt=')) {
      args.prompt = token.slice('--prompt='.length);
    } else if (token.startsWith('--version=')) {
      args.version = token.slice('--version='.length);
    } else if (token.startsWith('--sha=')) {
      args.sha = token.slice('--sha='.length);
    } else {
      throw new PublishPromptError(`unknown argument: ${token}`);
    }
  }
  if (!args.prompt) {
    throw new PublishPromptError('missing required --prompt <name>');
  }
  assertSafeToken('--prompt', args.prompt);
  if (!args.rollback) {
    if (!args.version) {
      throw new PublishPromptError('missing required --version <version> (or use --rollback)');
    }
    assertSafeToken('--version', args.version);
  } else if (args.version) {
    assertSafeToken('--version', args.version);
  }
  if (args.sha) {
    assertSafeSha(args.sha);
  }
  return args;
}

function loadManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return { prompts: {} };
  }
  const manifest = readJson(MANIFEST_PATH);
  if (!manifest.prompts || typeof manifest.prompts !== 'object') {
    manifest.prompts = {};
  }
  return manifest;
}

function findEvalRun(promptName, version, sha) {
  if (!fs.existsSync(EVAL_RUNS_DIR)) {
    return null;
  }
  const entries = fs.readdirSync(EVAL_RUNS_DIR).filter((name) => name.endsWith('.json'));
  const matches = [];
  for (const name of entries) {
    const fullPath = path.join(EVAL_RUNS_DIR, name);
    let run;
    try {
      // Noisy/garbled eval records (truncated writes, corrupt audio-derived
      // metadata) must be skipped, never crash the publish pipeline.
      run = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (err) {
      continue;
    }
    if (!run || typeof run !== 'object') {
      continue;
    }
    const runSha = run.git_sha || run.sha || run.commit;
    const runPrompt = run.prompt || run.prompt_name;
    const runVersion = run.version || run.prompt_version;
    if (runSha !== sha) {
      continue;
    }
    if (runPrompt && runPrompt !== promptName) {
      continue;
    }
    if (runVersion && String(runVersion) !== String(version)) {
      continue;
    }
    matches.push({ file: fullPath, run });
  }
  if (matches.length === 0) {
    return null;
  }
  matches.sort((a, b) => {
    const aTime = a.run.completed_at || a.run.created_at || '';
    const bTime = b.run.completed_at || b.run.created_at || '';
    return String(bTime).localeCompare(String(aTime));
  });
  return matches[0];
}

function gateResult(run) {
  if (!run || typeof run !== 'object') {
    return null;
  }
  if (typeof run.gate_result === 'boolean') {
    return run.gate_result;
  }
  if (typeof run.gate_passed === 'boolean') {
    return run.gate_passed;
  }
  if (run.gate && typeof run.gate === 'object' && typeof run.gate.passed === 'boolean') {
    return run.gate.passed;
  }
  if (typeof run.passed === 'boolean') {
    return run.passed;
  }
  return null;
}

function hashFile(filePath) {
  // Buffer-based, so EN/ES (and any other UTF-8) prompt content, including
  // accented/code-switched text, hashes deterministically byte-for-byte.
  const data = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(data).digest('hex');
}

function promptFilePath(promptName, version) {
  assertSafeToken('prompt', promptName);
  assertSafeToken('version', version);
  const resolved = path.join(PROMPTS_DIR, promptName, `${version}.md`);
  const relative = path.relative(PROMPTS_DIR, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new PublishPromptError(`resolved prompt path escapes PROMPTS_DIR: ${resolved}`);
  }
  return resolved;
}

function publish(args) {
  const sha = args.sha || currentGitSha();
  const manifest = loadManifest();
  const promptEntry = manifest.prompts[args.prompt] || { versions: [], current: null };
  if (!Array.isArray(promptEntry.versions)) {
    promptEntry.versions = [];
  }

  const sourcePath = promptFilePath(args.prompt, args.version);
  if (!fs.existsSync(sourcePath)) {
    throw new PublishPromptError(`prompt file not found: ${sourcePath}`);
  }

  const evalMatch = findEvalRun(args.prompt, args.version, sha);
  if (!evalMatch) {
    throw new PublishPromptError(`no evaluation_run found for prompt=${args.prompt} version=${args.version} sha=${sha}`);
  }
  const passed = gateResult(evalMatch.run);
  if (passed !== true) {
    throw new PublishPromptError(`evaluation gate not passed for prompt=${args.prompt} version=${args.version} sha=${sha} (run=${evalMatch.file})`);
  }

  const previous = promptEntry.current || null;
  const contentHash = hashFile(sourcePath);

  if (!promptEntry.versions.includes(args.version)) {
    promptEntry.versions.push(args.version);
  }
  promptEntry.current = args.version;
  promptEntry.status = 'PUBLISHED';
  promptEntry.published_at = new Date().toISOString();
  promptEntry.published_sha = sha;
  promptEntry.content_hash = contentHash;
  promptEntry.eval_run = path.relative(REPO_ROOT, evalMatch.file).split(path.sep).join('/');
  promptEntry.previous = previous;

  manifest.prompts[args.prompt] = promptEntry;
  writeJson(MANIFEST_PATH, manifest);

  appendAudit({
    action: 'publish',
    prompt: args.prompt,
    version: args.version,
    previous_version: previous,
    git_sha: sha,
    content_hash: contentHash,
    eval_run: promptEntry.eval_run,
    gate_result: true,
    status: 'PUBLISHED',
    timestamp: new Date().toISOString(),
  });

  process.stdout.write(`published ${args.prompt}@${args.version} (sha=${sha})\n`);
  return promptEntry;
}

function rollback(args) {
  const manifest = loadManifest();
  const promptEntry = manifest.prompts[args.prompt];
  if (!promptEntry) {
    throw new PublishPromptError(`prompt not found in manifest: ${args.prompt}`);
  }
  const previous = promptEntry.previous;
  if (!previous) {
    throw new PublishPromptError(`no previous version recorded for prompt=${args.prompt}`);
  }
  const previousPath = promptFilePath(args.prompt, previous);
  if (!fs.existsSync(previousPath)) {
    throw new PublishPromptError(`previous prompt file not found: ${previousPath}`);
  }

  const currentVersion = promptEntry.current || null;
  promptEntry.current = previous;
  promptEntry.status = 'PUBLISHED';
  promptEntry.published_at = new Date().toISOString();
  promptEntry.content_hash = hashFile(previousPath);
  promptEntry.previous = null;

  manifest.prompts[args.prompt] = promptEntry;
  writeJson(MANIFEST_PATH, manifest);

  appendAudit({
    action: 'rollback',
    prompt: args.prompt,
    from_version: currentVersion,
    to_version: previous,
    content_hash: promptEntry.content_hash,
    status: 'PUBLISHED',
    timestamp: new Date().toISOString(),
  });

  process.stdout.write(`rolled back ${args.prompt} to ${previous}\n`);
  return promptEntry;
}

function run(argv) {
  const args = parseArgs(argv);
  if (args.rollback) {
    return rollback(args);
  }
  return publish(args);
}

function main() {
  try {
    run(process.argv.slice(2));
  } catch (err) {
    if (err instanceof PublishPromptError) {
      fail(err.message);
    }
    throw err;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  REPO_ROOT,
  get PROMPTS_DIR() { return PROMPTS_DIR; },
  get MANIFEST_PATH() { return MANIFEST_PATH; },
  get EVAL_RUNS_DIR() { return EVAL_RUNS_DIR; },
  get AUDIT_DIR() { return AUDIT_DIR; },
  get AUDIT_PATH() { return AUDIT_PATH; },
  configurePaths,
  PublishPromptError,
  parseArgs,
  assertSafeToken,
  assertSafeSha,
  loadManifest,
  writeJson,
  readJson,
  findEvalRun,
  gateResult,
  hashFile,
  promptFilePath,
  publish,
  rollback,
  run,
  currentGitSha,
};
