// dashboard_journey_seams_p02.js
// COS-FILE-AUDIT-SERIES-C-SERIES-C-PAGE-LAYOUTS-DASHBOARD-50-02
// Pass 2: End-to-End Customer Journeys for series_c_page_layouts_dashboard.html
// Caller/Buyer persona journey: voice/webchat intake -> <5s SMS link handoff ->
// preliminary ACORD / dispatch ticket -> Stripe-Gumroad fulfillment.
// Deterministic, no network calls.

const fs = require('fs');
const path = require('path');

const DASHBOARD_PATH = path.join(
  __dirname,
  'series_c_page_layouts_dashboard.html'
);

// Repo-root-relative `file:` references that are known to have moved out of
// agentangel-io during the Series C restructure. Mapping kept here (not just
// in the HTML) so a future move that breaks a seam again fails this test.
const EXPECTED_JOURNEY_FILE_REFS = {
  subpage_fnol:
    'DHV CORP/Series_C/Claims_And_Consultancy/Claims_FNOL_Intake/02_Production/claims-intake.html',
  subpage_axirate:
    'DHV CORP/Series_C/Claims_And_Consultancy/Claims_FNOL_Intake/02_Production/claims_auditor_ai.html',
  autoclaims_hub:
    'DHV CORP/Series_C/02_Production_Apps/aaio-claims-uat-deploy/auto-claims/index.html',
};

// Stale pre-hardening paths that must never reappear (regression guard).
const STALE_JOURNEY_FILE_REFS = [
  'DHV CORP/Series_C/02_Production_Apps/agentangel-io/claims-intake.html',
  'DHV CORP/Series_C/02_Production_Apps/agentangel-io/claims_auditor_ai.html',
  'DHV CORP/Series_C/02_Production_Apps/agentangel-io/auto-claims/index.html',
];

function readDashboard() {
  return fs.readFileSync(DASHBOARD_PATH, 'utf8');
}

// Extracts every `id: "..."` / `file: "..."` pair that appears together
// inside a page spec object literal, in source order.
function extractPageFileRefs(html) {
  const refs = [];
  const idRe = /id:\s*"([^"]+)"/g;
  const fileRe = /file:\s*"([^"]+)"/g;
  const ids = [];
  const files = [];
  let m;
  while ((m = idRe.exec(html))) ids.push({ value: m[1], index: m.index });
  while ((m = fileRe.exec(html))) files.push({ value: m[1], index: m.index });

  files.forEach((fileEntry) => {
    // The nearest preceding `id:` belongs to the same page-spec object.
    let owner = null;
    for (let i = ids.length - 1; i >= 0; i--) {
      if (ids[i].index < fileEntry.index) {
        owner = ids[i].value;
        break;
      }
    }
    refs.push({ id: owner, file: fileEntry.value });
  });
  return refs;
}

function findJourneyCopyMarkers(html) {
  return {
    smsHandoffUnderFiveSeconds: /&lt;5s\s*\(SLA-bound link handoff\)/.test(html) ||
      /<5s \(SLA-bound link handoff\)/.test(html),
    acord80Export: /ACORD 80/.test(html),
    dispatchTicketing: /dispatch/i.test(html),
    stripeGumroadDualRail: /Stripe-Gumroad dual-rail/.test(html),
    voiceIntakePersona: /Voice Persona/.test(html),
  };
}

function validateJourneySeams(refs) {
  const problems = [];
  const byId = {};
  refs.forEach((r) => {
    if (r.id) byId[r.id] = r.file;
  });

  Object.keys(EXPECTED_JOURNEY_FILE_REFS).forEach((id) => {
    const expected = EXPECTED_JOURNEY_FILE_REFS[id];
    const actual = byId[id];
    if (actual !== expected) {
      problems.push(
        `page "${id}" file ref mismatch: expected "${expected}", got "${actual}"`
      );
    }
  });

  refs.forEach((r) => {
    if (STALE_JOURNEY_FILE_REFS.indexOf(r.file) !== -1) {
      problems.push(`page "${r.id}" still points at stale ref "${r.file}"`);
    }
  });

  return problems;
}

module.exports = {
  DASHBOARD_PATH,
  EXPECTED_JOURNEY_FILE_REFS,
  STALE_JOURNEY_FILE_REFS,
  readDashboard,
  extractPageFileRefs,
  findJourneyCopyMarkers,
  validateJourneySeams,
};
