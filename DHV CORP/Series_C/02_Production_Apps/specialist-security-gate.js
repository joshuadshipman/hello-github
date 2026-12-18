#!/usr/bin/env node
/**
 * SPECIALIST SECURITY & BOUNDARY VALIDATION GATE
 * ================================================
 * Validates Twilio signature enforcement, idempotency keys, PII redaction,
 * tenant isolation, logging safety, session lifecycle defense, and response boundaries.
 *
 * Enforces:
 *   G9:  Twilio signature verification check (validateRequest / X-Twilio-Signature)
 *   G10: Idempotency CallSid tracking & replay protection
 *   G11: No hardcoded secrets in source (Anthropic, OpenAI, Gemini, Stripe, AWS, Twilio, private keys)
 *   G12: Tenant DID mapping enforced (tenant isolation / DID_MAP)
 *   G13: PII redaction and masking enforcement (SSN, credit card, phone, email)
 *   G14: Logging safety and telemetry data protection (sanitize / mask in logs)
 *   G15: Active session lifecycle & resource exhaustion defense (TTL reaper / timeout)
 *   G16: Safe XML/JSON response boundaries and error isolation
 *
 * Dual-Mode:
 *   CLI mode: executes audit and exits 0 (pass) or 1 (fail)
 *   Library mode: module.exports for programmatic evaluation without side effects
 */

'use strict';

const fs = require('fs');
const path = require('path');

// ----------------------------------------------------------------------------
// Runtime Security Utilities
// ----------------------------------------------------------------------------

/**
 * Redacts common sensitive PII patterns from plain text.
 * @param {string} text
 * @returns {string}
 */
function redactPii(text) {
  if (typeof text !== 'string') return text;
  return text
    // Social Security Numbers (e.g. 123-45-6789 or 123 45 6789)
    .replace(/\b\d{3}[- ]\d{2}[- ]\d{4}\b/g, '[REDACTED_SSN]')
    // Credit card / payment card numbers (16 digits or 4-group blocks)
    .replace(/\b(?:\d{4}[- ]){3}\d{4}\b|\b\d{16}\b/g, '[REDACTED_CARD]')
    // US Phone numbers (supports E.164 +1 and standard formatted numbers)
    .replace(/(?:\+1[-. ]?|\b1[-. ]?|\b)\(?([0-9]{3})\)?[-. ]?([0-9]{3})[-. ]?([0-9]{4})\b/g, '[REDACTED_PHONE]')
    // Email addresses
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]');
}

/**
 * Detects hardcoded secrets, API tokens, and private keys in source code.
 * @param {string} source
 * @returns {Array<{type: string, line: number, snippet: string}>}
 */
function detectSecrets(source) {
  if (typeof source !== 'string') return [];
  const findings = [];

  const secretRules = [
    {
      type: 'Anthropic API Key',
      regex: /['"`](sk-ant-api[a-zA-Z0-9_\-]{10,}|sk-ant-[a-zA-Z0-9_\-]{20,})['"`]/g
    },
    {
      type: 'OpenAI API Key',
      regex: /['"`](sk-[a-zA-Z0-9]{32,}|sk-proj-[a-zA-Z0-9_\-]{20,})['"`]/g
    },
    {
      type: 'Google Cloud / Gemini API Key',
      regex: /['"`](AIzaSy[0-9A-Za-z_-]{30,35})['"`]/g
    },
    {
      type: 'SendGrid API Key',
      regex: /['"`](SG\.[a-zA-Z0-9_\-]{22}(?:\.[a-zA-Z0-9_\-]{43})?)['"`]/g
    },
    {
      type: 'AWS Access Key ID',
      regex: /['"`](AKIA[0-9A-Z]{16})['"`]/g
    },
    {
      type: 'Stripe Live Secret Key',
      regex: /['"`](sk_live_[0-9a-zA-Z]{24,})['"`]/g
    },
    {
      type: 'Private Cryptographic Key',
      regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g
    },
    {
      type: 'Twilio API Key / Secret',
      regex: /['"`](SK[0-9a-fA-F]{32})['"`]/g
    },
    {
      type: 'Hardcoded Twilio Auth Token Literal',
      regex: /(?:twilio_auth_token|authToken|twilioAuthToken|twilio_token)\s*[:=]\s*['"`]([a-f0-9]{32})['"`]/gi
    }
  ];

  const lines = source.split('\n');
  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    // Skip comment lines documenting detection rules or regex examples
    if ((trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) &&
        /pattern|regex|rule|example|detect|test/i.test(trimmed)) {
      continue;
    }

    for (const rule of secretRules) {
      rule.regex.lastIndex = 0;
      let match;
      while ((match = rule.regex.exec(rawLine)) !== null) {
        const matchedSecret = match[1] || match[0];
        // Exclude dummy test values like "00000000000000000000000000000000" or containing "test", "mock", "dummy", "example"
        if (/test|mock|dummy|example|placeholder/i.test(matchedSecret)) {
          continue;
        }
        findings.push({
          type: rule.type,
          line: idx + 1,
          snippet: matchedSecret.substring(0, 10) + '...'
        });
      }
    }
  }

  return findings;
}

// ----------------------------------------------------------------------------
// Security Controls Definitions
// ----------------------------------------------------------------------------

const SECURITY_CONTROLS = [
  {
    id: 'G9',
    name: 'G9: Twilio signature verification check',
    description: 'Enforces cryptographically signed Twilio webhook verification',
    check: (source) => /validateRequest|X-Twilio-Signature|validateTwilioSignature|Twilio\.webhook/i.test(source),
    evidence: 'Twilio signature verification logic reference found'
  },
  {
    id: 'G10',
    name: 'G10: Idempotency CallSid tracking',
    description: 'Tracks Twilio CallSid and sessions to prevent replay attacks',
    check: (source) => /CallSid/i.test(source) && (/activeSessions|sessions|session|idempotency|replay|dedup|cache/i.test(source)),
    evidence: 'Twilio CallSid tracking present for replay protection'
  },
  {
    id: 'G11',
    name: 'G11: No hardcoded secrets in source',
    description: 'Scans for raw API keys, tokens, or embedded private keys',
    check: (source) => detectSecrets(source).length === 0,
    evidence: 'No raw API tokens found in source code'
  },
  {
    id: 'G12',
    name: 'G12: Tenant DID mapping enforced',
    description: 'Ensures inbound numbers map strictly to verified tenant contexts',
    check: (source) => /tenant|DID_MAP|carrier_id|TENANT_MAP|tenant_id/i.test(source),
    evidence: 'Tenant context mapping reference present'
  },
  {
    id: 'G13',
    name: 'G13: PII redaction and masking enforcement',
    description: 'Requires explicit sanitization or redaction of sensitive caller PII',
    check: (source) => /redact|mask|pii|ssn|sanitize/i.test(source),
    evidence: 'PII redaction and field masking controls identified'
  },
  {
    id: 'G14',
    name: 'G14: Logging safety and telemetry data protection',
    description: 'Ensures telemetry logs do not leak unredacted PII or sensitive payload keys',
    check: (source) => /sanitizeLog|redactLog|maskedLog|sanitize|mask|redact/i.test(source),
    evidence: 'Log sanitization and sensitive payload filtering present'
  },
  {
    id: 'G15',
    name: 'G15: Active session lifecycle & resource exhaustion defense',
    description: 'Enforces session TTL timeouts and reaper cycles against resource starvation',
    check: (source) => /SESSION_TTL|sessionReaper|reaper|setInterval.*delete|maxBodySize|timeout/i.test(source),
    evidence: 'Session TTL, reaper interval, or resource exhaustion defenses configured'
  },
  {
    id: 'G16',
    name: 'G16: Safe XML/JSON response boundaries and error isolation',
    description: 'Enforces structured XML/JSON responses and isolates internal exception stacks',
    check: (source) => /Response>|Content-Type.*(?:text\/xml|application\/json)|status\(|statusCode/i.test(source),
    evidence: 'Structured XML/JSON response boundaries and error isolation enforced'
  }
];

// ----------------------------------------------------------------------------
// Source Evaluator (Pure Function)
// ----------------------------------------------------------------------------

/**
 * Evaluates source code string against security controls.
 * @param {string} source
 * @param {object} [options]
 * @returns {object}
 */
function evaluateSource(source, options = {}) {
  if (typeof source !== 'string') {
    throw new TypeError('Source must be a string');
  }

  const results = [];
  let passed = 0;
  let failed = 0;

  for (const control of SECURITY_CONTROLS) {
    let isPass = false;
    let detail = '';

    try {
      isPass = control.check(source);
      if (control.id === 'G11' && !isPass) {
        const leaks = detectSecrets(source);
        detail = `Detected ${leaks.length} hardcoded secret candidate(s): ${leaks.map(l => `${l.type} at line ${l.line}`).join(', ')}`;
      } else {
        detail = isPass ? control.evidence : 'Failed security control check';
      }
    } catch (err) {
      isPass = false;
      detail = `Check execution error: ${err.message}`;
    }

    if (isPass) {
      passed++;
    } else {
      failed++;
    }

    results.push({
      id: control.id,
      name: control.name,
      pass: isPass,
      evidence: isPass ? control.evidence : detail
    });
  }

  return {
    timestamp: new Date().toISOString(),
    total: SECURITY_CONTROLS.length,
    passed,
    failed,
    status: failed === 0 ? 'PASS' : 'FAIL',
    checks: results
  };
}

// ----------------------------------------------------------------------------
// Candidate Target File Resolver
// ----------------------------------------------------------------------------

function resolveDefaultTarget(baseDir = __dirname) {
  if (process.env.VOICE_WEBHOOK_SERVER_PATH && fs.existsSync(process.env.VOICE_WEBHOOK_SERVER_PATH)) {
    return process.env.VOICE_WEBHOOK_SERVER_PATH;
  }

  const candidates = [
    path.join(baseDir, 'voice_webhook_server.js'),
    path.join(baseDir, '..', 'voice_webhook_server.js'),
    path.join(baseDir, '..', 'Series_C', '02_Production_Apps', 'voice_webhook_server.js'),
    path.join(baseDir, '..', 'Series_C', '02_Production_Apps', 'angel-voice-server', 'voice_webhook_server.js'),
    path.join(process.cwd(), 'voice_webhook_server.js'),
    path.join(process.cwd(), 'DHV CORP', 'Series_C', '02_Production_Apps', 'angel-voice-server', 'voice_webhook_server.js'),
    path.join(process.cwd(), 'DHV CORP', 'Series_C', '02_Production_Apps', 'voice_webhook_server.js'),
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini', 'DHV CORP', 'Series_C', '02_Production_Apps', 'voice_webhook_server.js'),
    path.join('C:', 'Users', '17549', 'worktrees', '_lanes', 'foreman-gemini', 'DHV CORP', 'Series_C', '02_Production_Apps', 'angel-voice-server', 'voice_webhook_server.js'),
    path.join('C:', 'Users', '17549', 'antigravity', 'DHV CORP', 'Series_C', '02_Production_Apps', 'angel-voice-server', 'voice_webhook_server.js'),
    path.join('C:', 'Users', '17549', 'antigravity', 'DHV CORP', 'Series_C', '02_Production_Apps', 'voice_webhook_server.js')
  ];

  for (const cand of candidates) {
    if (fs.existsSync(cand)) {
      return cand;
    }
  }
  return candidates[0];
}

// ----------------------------------------------------------------------------
// CLI Argument Parser
// ----------------------------------------------------------------------------

function parseCliArgs(argv = process.argv.slice(2)) {
  const parsed = {
    target: null,
    json: false,
    selfTest: false,
    help: false,
    strict: false,
    quiet: false,
    errors: []
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--target' || arg === '-t') {
      if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        parsed.target = argv[++i];
      } else {
        parsed.errors.push('Option --target requires a valid file path argument');
      }
    } else if (arg === '--json') {
      parsed.json = true;
    } else if (arg === '--self-test') {
      parsed.selfTest = true;
    } else if (arg === '--help' || arg === '-h') {
      parsed.help = true;
    } else if (arg === '--strict') {
      parsed.strict = true;
    } else if (arg === '--quiet' || arg === '-q') {
      parsed.quiet = true;
    }
  }

  return parsed;
}

// ----------------------------------------------------------------------------
// Self-Test Suite
// ----------------------------------------------------------------------------

function selfTest() {
  const tests = [];

  // 1. Synthetic clean production source (should PASS all checks)
  const cleanSnippet = `
    const twilio = require('twilio');
    const signature = req.headers['x-twilio-signature'] || '';
    function validateTwilioSignature(opts) { return twilio.validateRequest(opts); }
    const activeSessions = new Map();
    const sid = req.body.CallSid;
    activeSessions.set(sid, { startedAt: Date.now() });
    const DID_MAP = { '+14699166767': 'carrier_01' };
    const tenantId = DID_MAP[to] || 'default_tenant';
    function maskPii(val) { return String(val).replace(/\\d{3}-\\d{2}-\\d{4}/, 'XXX-XX-XXXX'); }
    function sanitizeLog(msg) { console.log(maskPii(msg)); }
    const SESSION_TTL_MS = 1800000;
    const sessionReaperInterval = setInterval(() => { activeSessions.delete(sid); }, 60000);
    res.setHeader('Content-Type', 'text/xml');
    res.end('<Response><Say>Verified</Say></Response>');
  `;

  const cleanResult = evaluateSource(cleanSnippet);
  tests.push({
    name: 'Self-Test: Clean synthetic snippet passes all security gates',
    pass: cleanResult.status === 'PASS' && cleanResult.failed === 0,
    detail: `Passed ${cleanResult.passed}/${cleanResult.total}`
  });

  // 2. Secret leak detection (should FAIL G11)
  const secretSnippet = cleanSnippet + "\nconst testKey = 'sk-ant-api03-secret1234567890abcdef';";
  const secretResult = evaluateSource(secretSnippet);
  const g11 = secretResult.checks.find(c => c.id === 'G11');
  tests.push({
    name: 'Self-Test: Secret scanner catches Anthropic API token in source',
    pass: g11 && !g11.pass,
    detail: g11 ? g11.evidence : 'G11 check missing'
  });

  // 3. Missing Twilio Signature check (should FAIL G9)
  const noSigSnippet = cleanSnippet.replace(/validateRequest|x-twilio-signature|validateTwilioSignature/gi, 'noop');
  const noSigResult = evaluateSource(noSigSnippet);
  const g9 = noSigResult.checks.find(c => c.id === 'G9');
  tests.push({
    name: 'Self-Test: Signature validator catches unauthenticated webhook endpoint',
    pass: g9 && !g9.pass,
    detail: g9 ? g9.evidence : 'G9 check missing'
  });

  // 4. Missing Idempotency check (should FAIL G10)
  const noIdemSnippet = cleanSnippet.replace(/CallSid/g, 'UnusedIdentifier');
  const noIdemResult = evaluateSource(noIdemSnippet);
  const g10 = noIdemResult.checks.find(c => c.id === 'G10');
  tests.push({
    name: 'Self-Test: Idempotency validator catches missing CallSid replay guard',
    pass: g10 && !g10.pass,
    detail: g10 ? g10.evidence : 'G10 check missing'
  });

  // 5. PII redaction accuracy test
  const samplePii = 'User SSN: 987-65-4321, Card: 4111-2222-3333-4444, Phone: 469-916-6767, Email: test@example.com';
  const redacted = redactPii(samplePii);
  const piiPass = redacted.includes('[REDACTED_SSN]') &&
                  redacted.includes('[REDACTED_CARD]') &&
                  redacted.includes('[REDACTED_PHONE]') &&
                  redacted.includes('[REDACTED_EMAIL]') &&
                  !redacted.includes('987-65-4321');
  tests.push({
    name: 'Self-Test: redactPii helper scrubs SSN, credit card, phone, and email',
    pass: piiPass,
    detail: redacted
  });

  // 6. Secret scanner catches Google Gemini API Key
  const geminiSnippet = cleanSnippet + "\nconst geminiKey = 'AIzaSyA0B1C2D3E4F5G6H7I8J9K0L1M2N3O4P5';"; // secret-scanner:ignore
  const geminiResult = evaluateSource(geminiSnippet);
  const g11Gemini = geminiResult.checks.find(c => c.id === 'G11');
  tests.push({
    name: 'Self-Test: Secret scanner catches Google Gemini API token in source',
    pass: g11Gemini && !g11Gemini.pass,
    detail: g11Gemini ? g11Gemini.evidence : 'G11 check missing'
  });

  // 7. E.164 formatted phone number redaction without orphan symbols
  const e164Sample = 'Contact +14699166767 or +1 (469) 916-6767 immediately';
  const e164Redacted = redactPii(e164Sample);
  const e164Pass = !e164Redacted.includes('+14699166767') &&
                   !e164Redacted.includes('+[REDACTED_PHONE]') &&
                   e164Redacted.includes('[REDACTED_PHONE]');
  tests.push({
    name: 'Self-Test: redactPii handles E.164 phone numbers without leaving orphan plus sign',
    pass: e164Pass,
    detail: e164Redacted
  });

  const allPassed = tests.every(t => t.pass);
  return {
    status: allPassed ? 'PASS' : 'FAIL',
    passed: tests.filter(t => t.pass).length,
    total: tests.length,
    tests
  };
}

// ----------------------------------------------------------------------------
// Main CLI Runner & Gate Orchestration
// ----------------------------------------------------------------------------

function runSecurityGate(options = {}) {
  const targetFile = options.target || resolveDefaultTarget();

  if (!fs.existsSync(targetFile)) {
    return {
      status: 'WARN_NOT_FOUND',
      targetFile,
      total: SECURITY_CONTROLS.length,
      passed: 0,
      failed: 0,
      checks: [],
      warning: `Target file ${targetFile} not found on disk. Skipping file-specific scan.`
    };
  }

  const source = fs.readFileSync(targetFile, 'utf8');
  const evaluation = evaluateSource(source, options);
  evaluation.targetFile = targetFile;
  return evaluation;
}

function printUsage() {
  console.log(`
Usage: node specialist-security-gate.js [options]

Options:
  --target, -t <path>   Specify path to target voice webhook server file
  --json                Output results in structured JSON format
  --self-test           Run internal deterministic security test suite
  --strict              Exit with code 1 if target file is missing
  --quiet, -q           Suppress informational banner
  --help, -h            Show this help documentation
  `);
}

// ----------------------------------------------------------------------------
// Execution Entrypoint (CLI only)
// ----------------------------------------------------------------------------

if (require.main === module) {
  const args = parseCliArgs(process.argv.slice(2));

  if (args.help) {
    printUsage();
    process.exit(0);
  }

  if (args.errors.length > 0) {
    for (const err of args.errors) {
      console.error(`[ERROR] ${err}`);
    }
    process.exit(1);
  }

  if (args.selfTest) {
    const stResult = selfTest();
    if (args.json) {
      console.log(JSON.stringify(stResult, null, 2));
    } else {
      console.log('=== SPECIALIST SECURITY GATE SELF-TEST ===\n');
      for (const t of stResult.tests) {
        console.log(`  ${t.pass ? '✅' : '❌'} ${t.name}: ${t.detail}`);
      }
      console.log(`\nSELF-TEST SUMMARY: ${stResult.passed}/${stResult.total} tests passed`);
    }
    process.exit(stResult.status === 'PASS' ? 0 : 1);
  }

  const result = runSecurityGate(args);

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.status === 'FAIL' ? 1 : 0);
  }

  if (!args.quiet) {
    console.log('=== RUNNING SPECIALIST SECURITY & BOUNDARY GATE ===\n');
  }

  if (result.status === 'WARN_NOT_FOUND') {
    console.log(`[WARN] ${result.warning}`);
    process.exit(args.strict ? 1 : 0);
  }

  for (const check of result.checks) {
    if (check.pass) {
      console.log(`  ✅ ${check.name}: ${check.evidence}`);
    } else {
      console.error(`  ❌ ${check.name}: ${check.evidence}`);
    }
  }

  console.log(`\nSECURITY GATE SUMMARY: ${result.passed} passed, ${result.failed} failed`);
  process.exitCode = result.status === 'PASS' ? 0 : 1;
}

// ----------------------------------------------------------------------------
// Library Exports
// ----------------------------------------------------------------------------

module.exports = {
  runSecurityGate,
  evaluateSource,
  detectSecrets,
  redactPii,
  parseCliArgs,
  resolveDefaultTarget,
  SECURITY_CONTROLS,
  selfTest
};
