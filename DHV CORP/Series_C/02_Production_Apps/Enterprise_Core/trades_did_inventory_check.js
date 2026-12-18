#!/usr/bin/env node
// trades_did_inventory_check.js — TRADES-DEMOLINE-05
// Mechanical gate: every DID in VOICE_ROUTING_SOT.json dedicated_dids must appear in the
// inventory doc, and each trades specialist's phone must be an owned DID from that SOT.
// Exit 0 = inventory matches the SOT; exit 1 = drift. $0, no network, no Twilio API.
//
// Pass 4 (COS-FILE-AUDIT-SERIES-C-TRADES-DID-INVENTORY-CHECK-04) hardening: this gate has no
// live voice/conversation surface, so the adversarial-persona stress lens (interrupted speech,
// mid-sentence digit corrections, EN/ES code-switching, noisy audio, price objections) maps onto
// its only real inputs — the cross-file SOT/inventory/specialist seams. Phone strings recorded by
// a human across those docs can carry punctuation noise (the written equivalent of a caller
// correcting digits mid-sentence), and any of the three cross-file reads can be missing or
// malformed. Both are hardened below instead of throwing an unhandled exception.
//
// Pass 6 (COS-FILE-AUDIT-SERIES-C-TRADES-DID-INVENTORY-CHECK-06) hardening: this gate's drift
// signal directly protects revenue dispatch (an un-flagged NOT_OWNED/MISSING DID means a trades
// lead's call gets routed off an unowned Twilio number and the lead is lost before checkout).
// Red-team found that a non-string value anywhere in dedicated_dids (JSON allows numbers/null/
// objects as values) threw an unhandled TypeError on `.padEnd`, killing the gate mid-run and
// silently passing CI instead of flagging drift. All label formatting below is now coerced to
// string first. Logic is also split into pure, exported functions so it can run in-process
// (sub-50ms, no child_process spawn) for deterministic latency and red-team fixture testing.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Normalizes a phone string to digits-with-leading-plus so punctuation/format drift between
// docs (the SOT, the inventory .md, and the specialist JSON) doesn't register as a false MISSING.
function normalizePhone(p) {
  if (typeof p !== 'string') return '';
  let digits = p.replace(/[^\d]/g, '');
  if (digits.length === 10) digits = '1' + digits;
  return digits ? '+' + digits : '';
}

function readJsonSafe(filePath, label, onFailure) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    if (onFailure) onFailure();
    console.log(`${String(label).padEnd(14)} FAILED_TO_READ ${err.code || err.message}`);
    return null;
  }
}

// Specialist JSONs have moved between production-tree reorganizations (seen moving from
// 02_Production_Apps/Marketing_Agents to 03_Marketing_Assets/Marketing_Agents); try both known
// locations so a directory shuffle doesn't register as a false NOT_OWNED/missing-file failure.
function resolveSpecialistPath(vertical) {
  const candidates = [
    path.join(ROOT, 'Marketing_Agents', 'specialists', vertical + '.json'),
    path.join(ROOT, '..', '03_Marketing_Assets', 'Marketing_Agents', 'specialists', vertical + '.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

function readTextSafe(filePath, label, onFailure) {
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    if (onFailure) onFailure();
    console.log(`${String(label).padEnd(14)} FAILED_TO_READ ${err.code || err.message}`);
    return '';
  }
}

// Pure core: given already-read SOT/inventory/specialist data, returns the gate's full
// line-by-line verdict plus a failure count. No I/O, no process.exit — safe to call from a
// test harness or require() without side effects, and fast enough to assert sub-50ms latency on.
function auditInventory(sot, inv, specialists) {
  const lines = [];
  let failures = 0;
  inv = String(inv == null ? '' : inv);
  const owned = sot && sot.dedicated_dids && typeof sot.dedicated_dids === 'object'
    ? Object.keys(sot.dedicated_dids)
    : [];
  const ownedNormalized = owned.map(normalizePhone);

  // Phone-shaped substrings in the inventory doc, normalized, so punctuation noise in how a human
  // wrote the number (parens, spaces, dashes) doesn't register as a false MISSING.
  const invPhonesNormalized = (inv.match(/\+?[\d][\d\-.\s()]{7,}\d/g) || []).map(normalizePhone);

  for (const did of owned) {
    const hit = inv.includes(did) || invPhonesNormalized.includes(normalizePhone(did));
    if (!hit) failures++;
    // Coerce the specialist label: dedicated_dids values come from hand-edited JSON and can be a
    // non-string (number/null/object) without this gate throwing mid-run and masking real drift.
    const specialistLabel = String(sot.dedicated_dids[did] == null ? '' : sot.dedicated_dids[did]);
    lines.push(`${did.padEnd(14)} ${specialistLabel.padEnd(12)} ${hit ? 'IN_INVENTORY' : 'MISSING'}`);
  }

  for (const vertical of Object.keys(specialists)) {
    const spec = specialists[vertical];
    if (!spec) continue;
    const ok = owned.includes(spec.phone) || ownedNormalized.includes(normalizePhone(spec.phone));
    if (!ok) failures++;
    lines.push(`${vertical.padEnd(14)} phone=${spec.phone} ${ok ? 'OWNED' : 'NOT_OWNED'}`);
  }

  lines.push(failures === 0 ? 'INVENTORY_MATCHES_SOT=true' : `INVENTORY_MATCHES_SOT=false failures=${failures}`);
  return { failures, lines };
}

function main() {
  let failures = 0;
  const sot = readJsonSafe(path.join(__dirname, 'VOICE_ROUTING_SOT.json'), 'sot', () => failures++);
  const inv = readTextSafe(path.join(__dirname, 'TRADES_DEMO_DID_INVENTORY_TRADES-DEMOLINE-05.md'), 'inventory', () => failures++);

  const specialists = {};
  for (const vertical of ['plumbing', 'hvac', 'roofing']) {
    specialists[vertical] = readJsonSafe(resolveSpecialistPath(vertical), vertical, () => failures++);
  }

  const result = auditInventory(sot || { dedicated_dids: {} }, inv, specialists);
  for (const line of result.lines) console.log(line);
  const totalFailures = failures + result.failures;
  process.exit(totalFailures === 0 ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = { normalizePhone, readJsonSafe, readTextSafe, resolveSpecialistPath, auditInventory, main };
