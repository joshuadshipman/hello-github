#!/usr/bin/env node
'use strict';
// Usage:
//   node cli.js plan  [--lang es] [--streaming] [--max-latency 400] [--max-cost 0.01] [--cost-weight 0.7] [--catalog file.json]
//   node cli.js route --stage tts [--lang es] ...
//   node cli.js quote --calls-per-day 20 --avg-min 4 [--cap 50] [...]
const fs = require('fs');
const path = require('path');
const { VoiceRouter } = require('./router');

function parse(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      o[k] = v;
    } else o._.push(a);
  }
  return o;
}

function main(argv) {
  const a = parse(argv);
  const cmd = a._[0];
  const catalogPath = a.catalog ? path.resolve(a.catalog) : path.join(__dirname, 'catalog.default.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const budget = a.cap !== undefined ? { monthlyCapUsd: Number(a.cap) } : undefined;
  const router = new VoiceRouter(catalog, { budget });
  const req = {
    language: a.lang || 'en',
    streaming: a.streaming === true,
    maxLatencyMs: a['max-latency'] !== undefined ? Number(a['max-latency']) : undefined,
    maxCostPerMin: a['max-cost'] !== undefined ? Number(a['max-cost']) : undefined,
  };
  if (a['cost-weight'] !== undefined) {
    const c = Number(a['cost-weight']);
    req.weights = { cost: c, latency: 1 - c };
  }
  let out;
  if (cmd === 'route') out = router.route(Object.assign(req, { stage: a.stage }));
  else if (cmd === 'plan') out = router.plan(req);
  else if (cmd === 'quote') {
    out = router.estimateMonthly({ callsPerDay: Number(a['calls-per-day']), avgCallMin: Number(a['avg-min']) }, req);
  } else {
    process.stderr.write('usage: node cli.js <plan|route|quote> [options]\n');
    return 2;
  }
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  return out.ok === false ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { main, parse };
