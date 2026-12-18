# PI Intake Demo Flow — Architecture Slice (SC-LEGAL-PI-INTAKE-FABLE51-01)

Built 2026-09-28 by the headless build foreman. SOT: `ARA_PI_INTAKE_OPERATING_SYSTEM_SOT.md`; interview: `PI_INTAKE_BOT_INTERVIEW_BLUEPRINT.md` §4.

## What exists (local, $0, verified)
`pi_demo_flow_engine.js` — deterministic engine for the blueprint §3 demo journey:

| Step | Implementation | Status |
|---|---|---|
| 1. 2:14 AM inbound (I-35E Dallas rear-end, neck pain) | `scenario214am()` | built |
| 2. 3 acceptance criteria + 10 red flags | `evaluateCriteria()` — decisions `CONDITIONAL_ACCEPT` / `CONDITIONAL_ACCEPT_HUMAN_REVIEW` / `NOT_ACCEPTED_CRITERIA_UNMET` / `DECLINE_RED_FLAG`; always `attorneyReviewRequired: true` | built |
| 3. SMS retainer delivery | `buildRetainerSms()` — **dry-run payload only**, masked phone, STOP opt-out | payload built; send gated |
| 4. FNOL reconstruction dossier | `buildFnolDossier()` — Litify summary, SVG scene diagram (5 collision types), TxDOT CRIS stub, clinic geo-route, 72-hour shield | built (CRIS not queried) |

Run: `node pi_demo_flow_engine.js` (prints the full demo result). Test: `node pi_demo_flow_engine.selftest.js` (11/11).

## Not done — needs JD / gates
- **The 8-question CEO interview** is a live human session scheduled 2026-10-20; it cannot be run headless. Each answer maps to an open value in the engine (`OPEN_JD_DECISIONS`): Q1 brand → SMS brand text; Q2 DID; Q3 eSign provider; Q4 diagram engine (templates used now); Q5 clinic DB (mock DFW/Houston now); Q6 second-objection target; Q7 pricing; Q8 MCP rollout.
- **Real SMS send** = Gate 3 (outbound). Twilio wiring must be approved by JD.
- **Retainer text / Texas Rule 7.03 barratry review** = Gate 4 (legal); attorney sign-off needed before any live demo.
- **Prerequisite** "Claims (469) & TPAs operational" was not verified in this run.
- Live telephony (voice bot on a DID) and a `/legal/retainer-sign` page are not built.
