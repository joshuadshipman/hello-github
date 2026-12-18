'use strict';
/**
 * Series C - Government & Non-Profit Intake Specialist agent (AIAgentAngel.com)
 * Directive: CHAT-SYNC-29A7C485-GOV-NONPROFIT-INTAKE-AGENT-01
 *
 * Three capabilities, all $0 and offline (NO network calls, NO outbound sends):
 *   1. Intake requirements matrix   -> loadMatrix(), validateIntake(), renderMatrixHtml()
 *   2. Weekly RFP research protocol -> weeklyProtocol(), scoreOpportunity(), runWeeklyResearch()
 *   3. Staged follow-up questionnaire drafts for agency procurement officers
 *                                   -> generateQuestionnaire(), stageDrafts()
 *
 * Gate posture: every email produced is a STAGED DRAFT (sent:false,
 * requires_ceo_approval:true). Nothing here transmits anything. Opportunity
 * data is read from a local JSON file the operator exports from the portals
 * listed in the protocol - this module never scrapes or calls those portals.
 *
 * CLI:
 *   node gov_nonprofit_agent.js research --in <opps.json> --out <dir> [--now ISO]
 *   node gov_nonprofit_agent.js render-matrix --out <file.html>
 */

const fs = require('fs');
const path = require('path');

const MATRIX_PATH = path.join(__dirname, 'intake_requirements_matrix.json');

function loadMatrix(p = MATRIX_PATH) {
  const m = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!Array.isArray(m.segments) || m.segments.length === 0) throw new Error('matrix has no segments');
  for (const s of m.segments) {
    for (const k of ['key', 'label', 'buyer_role', 'required_intake_fields', 'compliance_requirements', 'escalation_rule']) {
      if (!s[k] || (Array.isArray(s[k]) && s[k].length === 0)) throw new Error(`segment ${s.key || '?'} missing ${k}`);
    }
    if (!s.required_intake_fields.includes('consent_to_record')) throw new Error(`segment ${s.key} lacks consent_to_record`);
  }
  return m;
}

function getSegment(matrix, key) {
  const s = matrix.segments.find((x) => x.key === key);
  if (!s) throw new Error(`unknown segment: ${key}`);
  return s;
}

/** Validate an intake record against the segment's required fields. */
function validateIntake(matrix, segmentKey, record) {
  const seg = getSegment(matrix, segmentKey);
  const missing = seg.required_intake_fields.filter((f) => {
    if (f.endsWith('_optional')) return false;
    const v = record ? record[f] : undefined;
    return v === undefined || v === null || String(v).trim() === '';
  });
  const consent = record && (record.consent_to_record === true || /^(yes|y|si|sí|true)$/i.test(String(record.consent_to_record || '')));
  return { segment: seg.key, complete: missing.length === 0 && consent, missing, consent_ok: !!consent };
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Render the matrix as a staged AIAgentAngel.com section (preview only, not deployed). */
function renderMatrixHtml(matrix) {
  const cards = matrix.segments.map((s) => `
    <section class="seg" id="seg-${esc(s.key)}">
      <h2>${esc(s.label)}</h2>
      <p class="buyer"><strong>Buyer:</strong> ${esc(s.buyer_role)}</p>
      <h3>Intake fields captured</h3>
      <ul>${s.required_intake_fields.map((f) => `<li>${esc(f.replace(/_/g, ' '))}</li>`).join('')}</ul>
      <h3>Compliance built in</h3>
      <ul>${s.compliance_requirements.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <p class="esc"><strong>Safety rule:</strong> ${esc(s.escalation_rule)}</p>
    </section>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Government &amp; Non-Profit Intake Specialist | AIAgentAngel.com (staged preview)</title>
<style>
  body{margin:0;font-family:system-ui,Segoe UI,Arial,sans-serif;background:#EEF0F4;color:#172554}
  header{background:#172554;color:#fff;padding:32px 24px}
  header h1{margin:0 0 8px;font-size:1.8rem}
  main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;padding:24px;max-width:1200px;margin:0 auto}
  .seg{background:#fff;border-top:4px solid #3B82F6;border-radius:10px;padding:18px}
  .seg h2{margin-top:0;font-size:1.2rem}
  .seg h3{font-size:.95rem;margin:14px 0 6px;color:#3B82F6}
  .seg ul{margin:0;padding-left:18px;line-height:1.5}
  .esc{background:#EEF0F4;padding:8px;border-radius:6px;font-size:.9rem}
  footer{text-align:center;padding:16px;font-size:.8rem}
</style>
</head>
<body>
<header>
  <h1>Government &amp; Non-Profit Intake Specialist</h1>
  <p>Bilingual EN/ES intake for agencies and community organizations. Intake and routing only &mdash; no eligibility decisions.</p>
</header>
<main>
${cards}
</main>
<footer>Staged preview generated from intake_requirements_matrix.json &middot; not deployed</footer>
</body>
</html>
`;
}

/* ---------------------------- RFP research ---------------------------- */

/** The weekly research protocol as data (consumed by schedulers / humans). */
function weeklyProtocol(matrix) {
  return {
    cadence: 'weekly',
    run_day: 'Monday',
    run_time_local: '07:00 America/Chicago',
    mode: 'offline-scoring: operator exports saved-search results to JSON; this agent scores and stages. No scraping, no API calls.',
    sources: [
      { key: 'sam_gov_contract_opportunities', name: 'SAM.gov Contract Opportunities', url: 'https://sam.gov/', segment: 'federal', how: 'Saved search on NAICS watchlist + keywords; export results.' },
      { key: 'state_procurement_portal', name: 'State procurement portal (e.g. Texas ESBD)', url: 'https://www.txsmartbuy.gov/esbd', segment: 'state', how: 'Saved search by class/item codes matching the keyword watchlist.' },
      { key: 'local_bid_portal', name: 'City/county bid portals', url: null, segment: 'local', how: 'Per-jurisdiction bid notice pages for target metros.' },
      { key: 'grants_gov_partner_signal', name: 'Grants.gov (partner signal only)', url: 'https://www.grants.gov/', segment: 'nonprofit', how: 'Identify funded non-profits whose programs need intake capacity; never apply for grants on their behalf.' }
    ],
    filters: { naics: matrix.naics_watchlist.map((n) => n.code), keywords: matrix.keyword_watchlist, disqualifiers: matrix.disqualifiers },
    steps: [
      '1. Export the week\'s saved-search results from each source to opportunities JSON.',
      '2. Run: node gov_nonprofit_agent.js research --in <file> --out <dir>.',
      '3. Review shortlist.json (score >= 60 = pursue, 40-59 = watch, < 40 = pass).',
      '4. Review staged questionnaire drafts; only the solicitation\'s named point of contact may be addressed, and only before the question deadline.',
      '5. CEO approves each draft before any send (outbound gate). Record outcome in the digest.'
    ]
  };
}

function daysBetween(aIso, bIso) {
  return (Date.parse(bIso) - Date.parse(aIso)) / 86400000;
}

/** Score one opportunity 0-100 with transparent reasons. */
function scoreOpportunity(matrix, opp, nowIso) {
  const reasons = [];
  const disq = [];
  let score = 0;
  const text = `${opp.title || ''} ${opp.description || ''}`.toLowerCase();
  const naics = matrix.naics_watchlist.map((n) => n.code);

  if (opp.naics && naics.includes(String(opp.naics))) { score += 30; reasons.push(`NAICS ${opp.naics} on watchlist (+30)`); }
  const kwHits = matrix.keyword_watchlist.filter((k) => text.includes(k.toLowerCase()));
  if (kwHits.length) { const pts = Math.min(30, kwHits.length * 10); score += pts; reasons.push(`keywords [${kwHits.join(', ')}] (+${pts})`); }
  if (/bilingual|spanish|español/i.test(text)) { score += 10; reasons.push('bilingual requirement matches EN/ES parity (+10)'); }
  if (opp.segment && matrix.segments.some((s) => s.key === opp.segment)) { score += 10; reasons.push(`segment ${opp.segment} covered by matrix (+10)`); }
  if (opp.response_deadline) {
    const d = daysBetween(nowIso, opp.response_deadline);
    if (d < 0) disq.push('response deadline passed');
    else if (d >= 10) { score += 20; reasons.push(`${Math.floor(d)} days to respond (+20)`); }
    else if (d >= 5) { score += 10; reasons.push(`${Math.floor(d)} days to respond (+10)`); }
    else reasons.push(`${Math.floor(d)} days to respond (+0, tight)`);
  } else {
    reasons.push('no response deadline in record (+0)');
  }
  if (/on-site|onsite staff/i.test(text)) disq.push('on-site staffing required');
  if (/clearance/i.test(text)) disq.push('security clearance required');
  if (opp.set_aside && !(opp.entity_eligible_set_asides || []).includes(opp.set_aside)) disq.push(`set-aside ${opp.set_aside} not held`);

  const questionsOpen = !!opp.question_deadline && daysBetween(nowIso, opp.question_deadline) >= 0;
  const final = disq.length ? 0 : Math.min(100, score);
  const decision = disq.length ? 'pass' : final >= 60 ? 'pursue' : final >= 40 ? 'watch' : 'pass';
  return { id: opp.id, title: opp.title, segment: opp.segment, score: final, decision, reasons, disqualifiers: disq, questions_open: questionsOpen };
}

/* ------------------------ Follow-up questionnaire ------------------------ */

const BASE_QUESTIONS = [
  'What are the expected monthly inbound call and chat volumes, and how are they split across business hours and after-hours?',
  'Which languages must be supported at launch, and is Spanish parity required on both voice and web chat?',
  'Which systems must intake records be delivered to (case management, CRM, ticketing), and is an existing API or file export available?',
  'What records-retention schedule and public-information obligations apply to call recordings and transcripts?',
  'What accessibility standard will the web/chat surface be evaluated against (e.g. Section 508 / WCAG 2.1 AA)?',
  'What is the required escalation path for emergencies or crisis calls, and who is the human on-call contact?'
];

const SEGMENT_QUESTIONS = {
  federal: ['Will the agency accept a cloud-hosted solution under its existing authorization path, and which authorization level is required?'],
  state: ['Does the solicitation require a HUB/MWBE subcontracting plan for this scope?'],
  local: ['Should requests be routed per department (311-style), and how many departments are in scope?'],
  nonprofit: ['Which grant-reporting fields (service type, language, county) must the intake export include for funders?']
};

/**
 * Build one staged questionnaire draft. Returns {blocked:true, reason} if
 * procurement rules forbid contact (no named POC, or question window closed).
 */
function generateQuestionnaire(matrix, opp, scored, opts = {}) {
  if (scored.decision === 'pass') return { blocked: true, id: opp.id, reason: `decision=pass (${scored.disqualifiers.join('; ') || 'score ' + scored.score})` };
  const poc = opp.point_of_contact || {};
  if (!poc.name || !poc.email) return { blocked: true, id: opp.id, reason: 'no named point of contact in solicitation - contact only via the official POC' };
  if (!scored.questions_open) return { blocked: true, id: opp.id, reason: 'question deadline passed or not stated - no contact during quiet period' };
  getSegment(matrix, opp.segment);
  const questions = [...BASE_QUESTIONS, ...(SEGMENT_QUESTIONS[opp.segment] || [])];
  const ref = opp.solicitation_number || opp.id;
  const body = [
    `${poc.name},`,
    '',
    `We are reviewing solicitation ${ref} ("${opp.title}") and would like to submit the following clarifying questions before the question deadline of ${opp.question_deadline}.`,
    '',
    ...questions.map((q, i) => `${i + 1}. ${q}`),
    '',
    'Thank you for your time. We will monitor the solicitation page for any published answers or amendments.',
    '',
    'Agent Angel - Government & Non-Profit Intake',
    opts.fromIdentity || 'service@agentangel.io'
  ].join('\n');
  return {
    blocked: false,
    id: opp.id,
    status: 'STAGED_DRAFT',
    sent: false,
    requires_ceo_approval: true,
    gate: 'outbound - CEO approval required before any send',
    to: poc.email,
    to_name: poc.name,
    from: opts.fromIdentity || 'service@agentangel.io',
    subject: `Clarifying questions - ${ref}`,
    question_deadline: opp.question_deadline,
    question_count: questions.length,
    body
  };
}

/** Run the full weekly pass: score, shortlist, stage drafts, write digest. */
function runWeeklyResearch({ inPath, outDir, nowIso = new Date().toISOString(), matrixPath = MATRIX_PATH }) {
  const matrix = loadMatrix(matrixPath);
  const raw = JSON.parse(fs.readFileSync(inPath, 'utf8'));
  const opps = Array.isArray(raw) ? raw : raw.opportunities;
  if (!Array.isArray(opps)) throw new Error('input must be an array or {opportunities:[]}');
  fs.mkdirSync(path.join(outDir, 'staged_drafts'), { recursive: true });

  const scored = opps.map((o) => scoreOpportunity(matrix, o, nowIso)).sort((a, b) => b.score - a.score);
  const drafts = [];
  const blocked = [];
  for (const s of scored) {
    const opp = opps.find((o) => o.id === s.id);
    const d = generateQuestionnaire(matrix, opp, s);
    if (d.blocked) { blocked.push(d); continue; }
    const file = path.join(outDir, 'staged_drafts', `${String(s.id).replace(/[^A-Za-z0-9_.-]/g, '_')}.draft.json`);
    fs.writeFileSync(file, JSON.stringify(d, null, 2));
    drafts.push(file);
  }
  const digest = {
    generated_at: nowIso,
    protocol: weeklyProtocol(matrix),
    input: inPath,
    counts: {
      total: scored.length,
      pursue: scored.filter((s) => s.decision === 'pursue').length,
      watch: scored.filter((s) => s.decision === 'watch').length,
      pass: scored.filter((s) => s.decision === 'pass').length,
      drafts_staged: drafts.length,
      drafts_blocked: blocked.length
    },
    shortlist: scored,
    staged_drafts: drafts,
    blocked_contacts: blocked,
    outbound_sent: 0
  };
  fs.writeFileSync(path.join(outDir, 'weekly_digest.json'), JSON.stringify(digest, null, 2));
  return digest;
}

function argVal(args, k) { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; }

if (require.main === module) {
  const args = process.argv.slice(2);
  const cmd = args[0];
  try {
    if (cmd === 'research') {
      const d = runWeeklyResearch({ inPath: argVal(args, '--in'), outDir: argVal(args, '--out'), nowIso: argVal(args, '--now') || new Date().toISOString() });
      console.log(JSON.stringify(d.counts));
    } else if (cmd === 'render-matrix') {
      const out = argVal(args, '--out');
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, renderMatrixHtml(loadMatrix()));
      console.log(`wrote ${out}`);
    } else {
      console.error('usage: research --in <opps.json> --out <dir> [--now ISO] | render-matrix --out <file.html>');
      process.exit(2);
    }
  } catch (e) {
    console.error(`[gov_nonprofit_agent] FAIL: ${e.message}`);
    process.exit(1);
  }
}

module.exports = { loadMatrix, getSegment, validateIntake, renderMatrixHtml, weeklyProtocol, scoreOpportunity, generateQuestionnaire, runWeeklyResearch, BASE_QUESTIONS, MATRIX_PATH };
