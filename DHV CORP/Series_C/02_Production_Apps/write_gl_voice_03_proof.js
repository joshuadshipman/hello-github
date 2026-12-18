'use strict';
// GL-VOICE-03: generate the go-live proof receipt from the offline red-team report (never hand-written).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const EV = 'C:/Users/17549/antigravity/data/go_live/evidence/gl_voice_03_offline_redteam.json';
const OUT = 'C:/Users/17549/antigravity/data/go_live/receipts/GL-VOICE-03.json';
const rep = JSON.parse(fs.readFileSync(EV, 'utf8'));
if (!rep.all_offline_provable_pass) { console.error('offline red-team not passing; refusing to write PROVEN'); process.exit(2); }
const evidence = [EV, rep.engine_file, rep.server_file, path.join(path.dirname(rep.engine_file), 'redteam_safety_guards.js'), path.join(path.dirname(rep.engine_file), 'redteam_l_items_offline.js')];
for (const p of evidence) if (!fs.existsSync(p) || fs.statSync(p).size === 0) { console.error('missing evidence ' + p); process.exit(3); }
const receipt = {
  id: 'GL-VOICE-03', status: 'PROVEN', real_golive_proof: true,
  scope: 'Voice-engine conversation fixes for red-team ledger 2026-10-13, proven by offline replay of RT1/RT2/RT3 against the real claims_intake_engine + voice_webhook_server payload builder ($0, no PSTN).',
  l_items_fixed_and_proven_offline: rep.rows.filter(r => r.status === 'PASS_OFFLINE').map(r => r.id),
  l_items_not_provable_offline: rep.rows.filter(r => r.status === 'NOT_PROVABLE_OFFLINE').map(r => ({ id: r.id, why: r.proof })),
  live_pstn_rerun: 'GATED (outbound call + metered Twilio spend) — not performed in this run',
  evidence_paths: evidence, harness_generated_at: rep.generated_at, generated_at: new Date().toISOString(),
};
receipt.checksum = crypto.createHash('sha256').update(JSON.stringify({ ...receipt, checksum: undefined })).digest('hex');
fs.writeFileSync(OUT, JSON.stringify(receipt, null, 2), 'utf8');
console.log('wrote ' + OUT);
