#!/usr/bin/env node
'use strict';
// FUNNEL-WORKLIST-01 acceptance tests — one assertion block per spec acceptance line.
//   node lead_worklist.test.js            (exit 0 = all pass)
// $0, local only. Fixtures live in os.tmpdir(); the real funnel store is only ever READ.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { leak, DEFAULTS } = require('./lib/leakmath');
const { buildWorklist, specialistLabeler } = require('./lead_worklist');

const SCRIPT = path.join(__dirname, 'lead_worklist.js');
const REAL_DATA = process.env.FUNNEL_DATA_DIR
  || path.join(os.homedir(), 'antigravity', 'DHV CORP', 'Series_C', '02_Production_Apps', 'Marketing_Agents', 'data');
const NOW = '2026-09-13T00:00:00.000Z';
const H = 3600e3;

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log(`PASS ${name}`); }
  catch (e) { fail++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lead_worklist_'));
const cli = (args) => spawnSync(process.execPath, [SCRIPT, ...args, '--quiet'], { encoding: 'utf8' });
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const iso = (ms) => new Date(ms).toISOString();
const noLib = specialistLabeler(tmp());   // a dir with no lib/specialists.js

// The funnel's persisted golden figures (FUNNEL-METRICS-01 spec): lostMo 103,950 + 36,383.
test('leakmath reproduces the funnel golden figures to the dollar', () => {
  assert.deepStrictEqual(DEFAULTS, { calls: 40, missed: 0.25, days: 22, book: 0.35, job: 450, comp: 0.75, rec: 0.4 });
  const mike = leak({ calls: 160, missed: 0.25 });
  assert.strictEqual(mike.lostMo, 103950); assert.strictEqual(mike.recvMo, 55440);
  const north = leak({ calls: 56, missed: 0.25 });
  assert.strictEqual(north.lostMo, 36383); assert.strictEqual(north.recvMo, 19404);
});

test('AC1 real on-disk store: Big Mike\'s ($55,440 recv) ranks above Northside ($19,404) in worklist_latest.json', () => {
  assert.ok(fs.existsSync(REAL_DATA), `real funnel data dir missing: ${REAL_DATA}`);
  const out = tmp();
  const r = cli(['--data-dir', REAL_DATA, '--out-dir', out]);
  assert.strictEqual(r.status, 0, r.stderr);
  const w = readJson(path.join(out, 'worklist_latest.json'));
  const names = w.all_ranked.map((x) => x.business);
  const mike = names.findIndex((n) => /Big Mike/.test(n)), north = names.findIndex((n) => /Northside/.test(n));
  assert.ok(mike >= 0 && north >= 0, `both seed leads present: ${JSON.stringify(names)}`);
  assert.ok(mike < north, `Big Mike's above Northside: ${JSON.stringify(names)}`);
  assert.strictEqual(w.all_ranked[mike].recvMo, 55440);
  assert.strictEqual(w.all_ranked[north].recvMo, 19404);
});

test('AC1b leads.json store (persisted leak, open stages): ranked order is Big Mike\'s then Northside', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'leads.json'), JSON.stringify({
    Lnorth: { specialist: 'plumbing', track: 'A', business: 'Northside Plumbing (demo)', stage: 'pitched', fields: {},
      created_at: NOW, updated_at: NOW, leak: { missedMo: 308, lostMo: 36383, recvMo: 19404 } },
    Lmike: { specialist: 'plumbing', track: 'A', business: "Big Mike's Plumbing (demo)", stage: 'pitched', fields: {},
      created_at: NOW, updated_at: NOW, leak: { missedMo: 880, lostMo: 103950, recvMo: 55440 } },
  }));
  const w = buildWorklist({ dataDir: dir, staleHours: 48, nowMs: Date.parse(NOW), labelFor: noLib });
  assert.deepStrictEqual(w.ranked.map((x) => x.id), ['Lmike', 'Lnorth']);
  assert.strictEqual(w.ranked[0].money_basis, 'persisted_leak');
  assert.strictEqual(w.mission_control.top_lead.recvMo, 55440);
});

test('AC2 captured lead with only {calls_per_day, missed_pct, job}: $ recomputed == leak() and flagged captured-never-advanced', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'leads.json'), JSON.stringify({
    Lsyn: { specialist: 'plumbing', business: 'Synthetic Captured Co', stage: 'captured',
      fields: { calls_per_day: 30, missed_pct: 20, job: 600 }, created_at: NOW, updated_at: NOW },
  }));
  const w = buildWorklist({ dataDir: dir, staleHours: 48, nowMs: Date.parse(NOW), labelFor: noLib });
  const row = w.ranked.find((x) => x.id === 'Lsyn');
  const expect = leak({ calls: 30, missed: 0.2, job: 600 });
  // Independent hand arithmetic: 30*0.2*22 = 132; 132*.35*.75*600 = 20790; 132*.4*.35*600 = 11088.
  assert.strictEqual(expect.lostMo, 20790); assert.strictEqual(expect.recvMo, 11088);
  assert.strictEqual(row.recvMo, expect.recvMo); assert.strictEqual(row.lostMo, expect.lostMo);
  assert.strictEqual(row.money_basis, 'recomputed_from_inputs');
  assert.ok(row.flags.includes('captured-never-advanced'), JSON.stringify(row.flags));
  assert.deepStrictEqual(w.captured_never_advanced, ['Lsyn']);
});

test('AC3 lead older than --stale-hours lands in STALLED; fresher lead does not', () => {
  const dir = tmp();
  const now = Date.parse(NOW);
  fs.writeFileSync(path.join(dir, 'leads.json'), JSON.stringify({
    Lold: { specialist: 'roofing', business: 'Old Roof', stage: 'signed_up', fields: { calls_per_day: 20 },
      created_at: iso(now - 100 * H), updated_at: iso(now - 72 * H) },
    Lnew: { specialist: 'roofing', business: 'New Roof', stage: 'signed_up', fields: { calls_per_day: 20 },
      created_at: iso(now - 10 * H), updated_at: iso(now - 2 * H) },
  }));
  const out = tmp();
  const r = cli(['--data-dir', dir, '--out-dir', out, '--stale-hours', '48', '--now', NOW]);
  assert.strictEqual(r.status, 0, r.stderr);
  const w = readJson(path.join(out, 'worklist_latest.json'));
  assert.deepStrictEqual(w.stalled, ['Lold']);
  const md = fs.readFileSync(path.join(out, 'WORKLIST_2026-09-13.md'), 'utf8');
  const stalledSection = md.split('## STALLED')[1].split('\n## ')[0];
  assert.ok(stalledSection.includes('Old Roof') && !stalledSection.includes('New Roof'), stalledSection);
  // Spanish parity: the ES digest carries the same stall section.
  const es = fs.readFileSync(path.join(out, 'WORKLIST_2026-09-13.es.md'), 'utf8');
  assert.ok(es.split('## ESTANCADOS')[1].split('\n## ')[0].includes('Old Roof'));
});

test('AC3b stall from events.jsonl stage timestamps overrides a fresh updated_at', () => {
  const dir = tmp();
  const now = Date.parse(NOW);
  fs.writeFileSync(path.join(dir, 'leads.json'), JSON.stringify({
    Lev: { specialist: 'hvac', business: 'Event Stall', stage: 'onboarded', fields: {}, updated_at: iso(now - 1 * H) },
  }));
  fs.writeFileSync(path.join(dir, 'events.jsonl'), [
    { ts: iso(now - 90 * H), leadId: 'Lev', type: 'lead_captured', specialist: 'hvac', business: 'Event Stall' },
    { ts: iso(now - 80 * H), leadId: 'Lev', type: 'stage_onboarded' },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n');
  const w = buildWorklist({ dataDir: dir, staleHours: 48, nowMs: now, labelFor: noLib });
  assert.deepStrictEqual(w.stalled, ['Lev']);
});

test('AC4 specialist with no <slug>.json config rolls up under its raw slug and does not throw', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'lib'));
  // Mirrors specialists.load(): returns a config for known slugs, THROWS for a missing <slug>.json.
  fs.writeFileSync(path.join(dir, 'lib', 'specialists.js'),
    "module.exports.load = (s) => { if (s === 'plumbing') return { name: 'Plumbing Specialist' }; throw new Error('ENOENT ' + s + '.json'); };\n");
  const data = tmp();
  fs.writeFileSync(path.join(data, 'leads.json'), JSON.stringify({
    La: { specialist: 'plumbing', business: 'A', stage: 'signed_up', fields: { calls_per_day: 50 }, updated_at: NOW },
    Lb: { specialist: 'pest_control', business: 'B', stage: 'signed_up', fields: { calls_per_day: 10 }, updated_at: NOW },
  }));
  const w = buildWorklist({ dataDir: data, staleHours: 48, nowMs: Date.parse(NOW), labelFor: specialistLabeler(dir) });
  const pest = w.rollup.find((g) => g.specialist === 'pest_control');
  const plumb = w.rollup.find((g) => g.specialist === 'plumbing');
  assert.strictEqual(pest.label, 'pest_control'); assert.strictEqual(pest.label_basis, 'raw_slug');
  assert.strictEqual(plumb.label, 'Plumbing Specialist'); assert.strictEqual(plumb.label_basis, 'specialist_config');
  assert.strictEqual(pest.open_leads, 1);
  assert.strictEqual(plumb.open_recvMo, leak({ calls: 50 }).recvMo);
});

test('AC5 read-only: leads.json and events.jsonl are byte-identical before and after a run', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'leads.json'), JSON.stringify({ Lx: { business: 'X', stage: 'captured', fields: { job: 900 } } }, null, 1));
  fs.writeFileSync(path.join(dir, 'events.jsonl'), JSON.stringify({ ts: NOW, leadId: 'Lx', type: 'lead_captured' }) + '\n');
  const before = [fs.readFileSync(path.join(dir, 'leads.json')), fs.readFileSync(path.join(dir, 'events.jsonl'))];
  const r = cli(['--data-dir', dir]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(before[0].equals(fs.readFileSync(path.join(dir, 'leads.json'))), 'leads.json changed');
  assert.ok(before[1].equals(fs.readFileSync(path.join(dir, 'events.jsonl'))), 'events.jsonl changed');
  // And on the real store too.
  const realEv = path.join(REAL_DATA, 'events.jsonl');
  const realBefore = fs.readFileSync(realEv);
  assert.strictEqual(cli(['--data-dir', REAL_DATA, '--out-dir', tmp()]).status, 0);
  assert.ok(realBefore.equals(fs.readFileSync(realEv)), 'real events.jsonl changed');
});

test('AC6 exit 0 on valid/empty store, 2 on corrupt leads.json, 3 on missing data dir; empty store says NO LEADS', () => {
  const empty = tmp();
  const out = tmp();
  assert.strictEqual(cli(['--data-dir', empty, '--out-dir', out]).status, 0);
  const w = readJson(path.join(out, 'worklist_latest.json'));
  assert.strictEqual(w.mission_control.display, 'NO LEADS');
  assert.ok(fs.readFileSync(path.join(out, 'WORKLIST_' + w.generated_at.slice(0, 10) + '.md'), 'utf8').includes('**NO LEADS**'));
  const bad = tmp();
  fs.writeFileSync(path.join(bad, 'leads.json'), '{"Lbroken": {"business": ');
  const r = cli(['--data-dir', bad]);
  assert.strictEqual(r.status, 2, `corrupt store exit ${r.status}`);
  assert.match(r.stderr, /STORE UNHEALTHY/);
  assert.strictEqual(cli(['--data-dir', path.join(bad, 'does-not-exist')]).status, 3);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
