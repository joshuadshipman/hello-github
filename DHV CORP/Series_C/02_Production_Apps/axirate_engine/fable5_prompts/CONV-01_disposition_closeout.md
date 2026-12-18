# CONV-01 - AxiRate(TM) call disposition & close-out (Fable 5.1 build prompt)

**Target:** `axirate_engine/axirate_dashboard.mjs` + `axirate_engine/public/index.html`
**Slice rule:** ship this alone. LIVE-01 and DASH-01 both render pending-vs-done and must not invent their own.

## JD's ruling (interview 2026-09-19)
- ONE dropdown with the disposition result, plus a link to the claim / claim number when one exists.
- Review status and conversion status are **combined into a single field**. JD asked "why both?" - answer: there is no
  business reason for two. QA review is a coaching act, not a second lifecycle. One field, one Pending counter.
- Markable from three places (State Farm teamwork model): a TL reviewing on the Live Call page; the rep closing their
  own call on their own Live Call page; anyone searching the call database to update someone else's call.
- **Anyone** may SET a disposition. **Only Team Leader / Supervisor / Manager** may REVERSE one.

## What exists today (do not rebuild)
REVIEW_ORDER = Open -> Reviewed -> Rescued, forward-only (409 backward), persisted to `call_reviews.json` with
`by` / `updatedAt` / `history[]`, served by `GET|POST /api/call-review` (`axirate_dashboard.mjs:483-500`).
`claim_sync.mjs` builds an outbound Guidewire / Duck Creek payload. `claim_drop_form.mjs` reconciles 17 DV fields
including `policy_number` - **no claim number exists anywhere in the codebase today.**

## Build

### 1. Replace REVIEW_ORDER with a disposition taxonomy
Single field `disposition`, sourced per-vertical from the rulepack so claims and trades differ. Ship the claims list
below; trades reads its own list from `rulepacks/trade_operations_intake_v1.json`.

Claims verticals (`insurance_fnol_*`, `carrier_claims_qa_v1`, `property_cat_claims_v1`, `workers_comp_fnol_v1`):

| value | terminal | requires |
|---|---|---|
| Pending | no | - (default; every call starts here) |
| In Review | no | `by` |
| Converted - Claim Filed | **yes** | claim number |
| Converted - Added to Existing Claim | **yes** | claim number |
| Closed - No Claim | **yes** | reason code |
| Closed - Duplicate | **yes** | claim number of the original |
| Closed - Wrong Number / Not a Claim | **yes** | - |
| Callback Booked | no | callback timestamp |
| Escalated | no | escalation note |

Reason codes for "Closed - No Claim": `below_deductible`, `caller_declined`, `coverage_denied_at_intake`,
`information_only`, `third_party_referred`, `other` (free text required when `other`).

### 2. Claim number field
Free text, 4-30 chars, **no format validation** (carriers differ). Trim whitespace; uppercase for comparison only.
A claim number already present on another call renders an amber "also on CALLID" chip - **flagged, never blocked**.
When present, render it as a link using a new per-tenant `claimUrlTemplate` key in `whitelabel_config.json`
(e.g. `https://carrier.example/claims/{claim_number}`). No template configured -> plain text, never a dead link.

### 3. API
- `POST /api/call-disposition` with `{callId, disposition, claim_number?, reason_code?, note?, by, role}`
  - validates the terminal requirements above; 400 when a terminal value is missing its required field
  - appends to `history[]` - never overwrites
- **Reversal:** moving off a terminal value requires `role` in `{team_leader, supervisor, manager}` **and** a non-empty
  `note`. Anything else -> 403 with the reason. There is no RBAC system yet: read `role` from the request and record it
  honestly as `role_source: "self_asserted"`. Do NOT render it as if it were authenticated.
- `GET /api/call-disposition?id=` returns the same shape.
- Keep `/api/call-review` as a deprecated alias mapping Open -> Pending, Reviewed -> In Review, Rescued -> Escalated, so
  `_test_axirate_dashboard.js` and the one existing `call_reviews.json` record survive. Migrate that file in place.

### 4. UI
One select on the Call Detail View beside the existing controls, plus a claim-number input that appears only for the
values requiring it and a reason-code select for "Closed - No Claim". Sapphire / navy / platinum; semantic
red/amber/green for terminal state. Show `by` + `role` + timestamp under the control, with full `history[]` collapsed.

## Acceptance criteria
1. POST "Converted - Claim Filed" with no claim number -> 400, and the call stays Pending.
2. POST it with a claim number -> the call leaves Pending and the Pending counter drops by exactly one.
3. Non-TL reversal -> 403; same call reversed with `role: manager` + note -> 200, and `history[]` holds 3 entries.
4. The pre-existing `FNOL-LIVE-0003` record migrates with no data loss.
5. `node _test_axirate_dashboard.js` passes.

**Mirofish expected outcome:** a call shows one disposition, one claim number and one audit trail; the dashboard Pending
count equals the number of calls with a non-terminal disposition, verifiable by counting `call_reviews.json` by hand.
