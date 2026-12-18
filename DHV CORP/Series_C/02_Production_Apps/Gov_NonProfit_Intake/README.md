# Government & Non-Profit Intake Specialist (Series C · AIAgentAngel.com)

Directive: `CHAT-SYNC-29A7C485-GOV-NONPROFIT-INTAKE-AGENT-01` (chat `29a7c485-44eb-4c45-8889-b58ffb4b4291`).

| File | Purpose |
|---|---|
| `intake_requirements_matrix.json` | Intake requirements matrix for 4 segments (federal, state, local, non-profit): buyer role, required intake fields (all include `consent_to_record`), compliance requirements, vendor prerequisites, safety escalation rule, NAICS + keyword watchlists, disqualifiers. No invented stats or thresholds. |
| `gov_nonprofit_agent.js` | Module + CLI: `validateIntake`, `renderMatrixHtml`, `weeklyProtocol`, `scoreOpportunity`, `generateQuestionnaire`, `runWeeklyResearch`. |
| `web/gov-nonprofit-intake.staged.html` | Staged AIAgentAngel.com section, rendered from the matrix (`noindex`, **not deployed**: deploy gate held). |
| `fixtures/sample_opportunities.SYNTHETIC.json` | Made-up test records. Not real solicitations. |

## Weekly RFP research protocol (Mondays 07:00 CT)
1. Export saved-search results from SAM.gov Contract Opportunities, the state portal (e.g. Texas ESBD), local bid portals, and Grants.gov (as a partner signal only) to JSON. The agent does **no scraping and no API calls**.
2. `node gov_nonprofit_agent.js research --in <opps.json> --out <dir>` scores each opportunity from 0 to 100 and lists the reasons. It writes `weekly_digest.json` and `staged_drafts/*.draft.json`.
3. Decisions: score ≥60 = pursue, 40–59 = watch, <40 or any disqualifier = pass.

## Follow-up questionnaire drafts (procurement officers)
- A draft is written only when **all three** hold: decision ≠ pass, the solicitation names a point of contact, and the question deadline has not passed (we never make contact during the quiet period).
- Each draft has `status: STAGED_DRAFT`, `sent: false` and `requires_ceo_approval: true`. **Nothing is sent** because outbound is gated.

## Verify
`node tests/golive/test_chat_sync_29a7c485_gov_nonprofit_intake_agent_01.js` runs 9 checks and exits 0.
