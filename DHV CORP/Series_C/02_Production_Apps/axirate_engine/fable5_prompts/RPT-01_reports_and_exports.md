# RPT-01 - AxiRate(TM) reports and exports (Fable 5.1 build prompt)

**Depends on:** RPT-00 (the calculation inventory) and CONV-01 (disposition, so reports can show converted-vs-pending).

## JD's ruling (interview 2026-09-19)
- Q12 default accepted: CSV + XLSX first, PPTX after.
- Q13: "each one has roll-up aspects to the pptx / must review all excel and ppts from google drive related to call
  center work and claims process." So the three audiences are not three unrelated documents - the **adjuster report
  rolls into the team rollup, which rolls into the exec PPTX**, and the numbers must reconcile across all three.
- Q14: the Drive takeout supplies the calculations. That is RPT-00's job; this prompt consumes its output.
- Q15 default accepted: internal and customer only. **Nothing here goes on a public surface.**

## What exists today
`report.mjs` (135 lines) builds one printable standalone HTML post-call report, served by `POST /api/report`.
`team_rollup.mjs` (130 lines) exists. There is **zero export code** in `axirate_dashboard.mjs` - the only Excel
touchpoint is an *import* (legacy QA sheet to draft rulepack, line 309). Everything below is new.

## Build

### 1. Takeout export - `GET /api/export`
Full dump of every scored call for the customer's own BI: JSON and CSV, same rows, same order. One row per call, with
callId, timestamps, rep, team, vertical, rulepack id and version, AxiScore, band, per-category subscores, risk level,
disposition, claim number, and a count of missed mandatory items. PII-masked by default; `?redact=false` requires an
explicit acknowledgement parameter and is logged.

### 2. Team rollup - XLSX + HTML
Implements the reusable calculations identified in `out/qa_takeout/INVENTORY.md`. One sheet per grouping the inventory
found real (expect at minimum: by rep, by team, by month). Generate the workbook locally with a zero-cost library - no
cloud render, no API call, no spend.

### 3. Executive PPTX
Monthly. Built from the same rollup numbers, never recomputed independently - import the rollup's JSON and render it.
Structure follows what the Drive PPTX review in RPT-00 found carriers actually present.

### 4. Reconciliation gate (this is the point of the slice)
A test that asserts the same figure appears identically in all three artifacts: total calls audited, mean AxiScore,
compliance-miss count, and converted count must match across the CSV, the XLSX and the PPTX for the same date range.
Any mismatch fails the build. Three documents that disagree is the failure mode this gate exists to stop.

## Constraints
- $0: local generation only. No cloud rendering service, no paid API, no new dependency that phones home.
- Internal and customer only. No public surface, no marketing reuse, no agentangel.io or AIAgentAngel.com placement.

## Acceptance criteria
1. `GET /api/export` CSV row count equals the audited-call count exactly.
2. The XLSX opens in Excel with no repair prompt.
3. The PPTX opens in PowerPoint with no repair prompt.
4. The reconciliation test passes on a date range containing at least one converted and one pending call.
5. Every calculation in the rollup cites the `INVENTORY.md` row it came from, in a comment.

**Mirofish expected outcome:** a VP opens the PPTX, a team lead opens the XLSX and an analyst opens the CSV for the same
month, and all three report the same numbers.
