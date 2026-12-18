'use strict';
// NTLB-GEMINI3-PILLAR-3-AGENT-01 -- runtime self-test harness for voice_webhook_server.js.
// Compiles THIS branch's voice_webhook_server.js as if it lived in the runtime directory that
// holds its ~60 sibling engines (default: the canonical main checkout), so ./sibling requires
// resolve, without writing anything into that directory. Then calls the module's runSelfTest():
// 52 export type checks, seam stub detection, T1.7 469 routing lock, PII/XML/mulaw/geo/auth
// helpers, GET /health and WS-upgrade rejection on an ephemeral 127.0.0.1 port. No outbound.
//
// Usage:
//   node _selftest_voice_webhook_server_exports.js                 # runtime dir as-is
//   node _selftest_voice_webhook_server_exports.js --merged-state  # also map ./stripe_rosca_webhook_handler
//                                                                  # to this branch's tracked real handler
// Env: VOICE_SERVER_RUNTIME_DIR overrides the runtime directory.
const Module = require('module');
const fs = require('fs');
const path = require('path');

const branchDir = path.resolve(__dirname, '..');
const runtimeDir = process.env.VOICE_SERVER_RUNTIME_DIR || 'C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps';
const src = fs.readFileSync(path.join(branchDir, 'voice_webhook_server.js'), 'utf8');
const fakePath = path.join(runtimeDir, 'voice_webhook_server.__ntlb_selftest__.js');

if (process.argv.includes('--merged-state')) {
  const real = path.join(branchDir, 'stripe_rosca_webhook_handler.js');
  const orig = Module._resolveFilename;
  Module._resolveFilename = function (req, parent, ...rest) {
    if (req === './stripe_rosca_webhook_handler' && parent && parent.filename === fakePath) return real;
    return orig.call(this, req, parent, ...rest);
  };
}

const m = new Module(fakePath, null);
m.filename = fakePath;
m.paths = Module._nodeModulePaths(path.dirname(fakePath));
m._compile(src, fakePath);
m.exports.runSelfTest().then((r) => {
  console.log('[VOICE SELF-TEST] ' + (r.ok ? 'PASS' : 'FAIL') + ' ' + r.passed + '/' + r.total + ' sources=' + JSON.stringify(r.moduleSources));
  for (const fl of r.failed) console.log('  FAIL ' + fl.name + ': ' + fl.detail);
  process.exit(r.ok ? 0 : 1);
}, (e) => { console.error('[VOICE SELF-TEST] CRASH ' + (e && e.stack || e)); process.exit(1); });
