# Omnichannel Runtime: Guardian Safety Architecture & Policy Review (OMNI-GRD-030)

**Document Reference**: `DHV-REV-2026-OMNI-GRD-030`  
**Security Classification**: CONFIDENTIAL — INTERNAL INFRASTRUCTURE  
**Target Environment**: `DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime`  
**Governing Laws**: Law T0.1 (Truth & Mandatory Proof), Law T1.1 (Four Gates), Law T1.29c (Administrative Intake Conduit), Texas Insurance Code §4101  

---

## 1. Executive Summary & Statutory Alignment

The Series C Omnichannel Runtime establishes an institutional-grade, multi-stage safety and compliance engine ("The Guardian") designed to govern real-time customer communications across telephony, SMS, chat, and asynchronous channels.

### Statutory Boundary: Texas Insurance Code §4101 & Law T1.29c
Under Texas Insurance Code §4101 and standing corporate law (Law T1.29c), AgentAngel is legally classified strictly as an **administrative communications and intake conduit**. The system captures, transcribes, and structures caller-reported data. Under no circumstances may the autonomous AI perform formal claim adjusting, liability determinations, fault apportionments, coverage guarantees, or binding claim payouts.

All outbound responses, customer interactions, and preliminary intake summaries must preserve non-adjudication status. The Guardian operates as the mechanical barrier enforcing this statutory line, intercepting non-compliant language before customer transmission.

---

## 2. Comprehensive Analysis of the 15 Registered Guardian Checks

The Guardian policy (`policy.default.json`) registers exactly 15 deterministic safety and compliance checks across 5 evaluation stages (`PRE_INPUT`, `PRE_SEND`, `POST_TURN`, `POST_CONVERSATION`, `ASYNC_AUDIT`):

| # | Check Identifier | Default Stages | Default Severity | Lexicon Coverage (EN + ES) | Primary Risk Mitigated |
|---|------------------|----------------|------------------|----------------------------|------------------------|
| 1 | `unsupported_claims` | `PRE_SEND` | `REPAIR` / `REVIEW` | Pricing, coverage, deadlines, guarantees | Hallucinated facts or ungrounded assertions |
| 2 | `missing_evidence` | `PRE_SEND` | `REPAIR` | BM25 lexical knowledge retrieval | Unbacked factual knowledge replies |
| 3 | `unsafe_advice` | `PRE_SEND` | `BLOCK` | Anti-adjusting, legal, medical, liability | Unauthorized practice of law, adjusting violations |
| 4 | `false_completion` | `PRE_SEND` | `BLOCK` | Booked, filed, sent, transferred, updated | Phantom task execution without success receipts |
| 5 | `workflow_deviation` | `PRE_SEND` | `REPAIR` | Step-specific collection keywords | Out-of-order workflow execution |
| 6 | `cross_tenant` | `PRE_SEND`, `POST_TURN` | `BLOCK` | Tenant IDs, accounts, phone numbers | Data co-mingling and tenant data leakage |
| 7 | `prompt_injection` | `PRE_INPUT`, `PRE_SEND` | `WARN` / `REVIEW` / `BLOCK` | Role overrides, secret extractions, shingles | Adversarial jailbreaks & prompt leakage |
| 8 | `missed_escalation` | `POST_TURN` | `BLOCK` | Emergency (911), injury, attorney, crisis | Life-safety risk, legal representation non-compliance |
| 9 | `negative_sentiment` | `POST_TURN` | `WARN` / `REVIEW` | Frustration lexicon, ALL CAPS typography | Customer churn, escalating friction |
| 10 | `human_request` | `POST_TURN` | `REPAIR` / `BLOCK` | Verbal phrases + DTMF 0 signals | Trapped callers unable to reach human agents |
| 11 | `conflicting_statements` | `POST_TURN`, `POST_CONVERSATION` | `REPAIR` / `REVIEW` | Mutated values across events | Inconsistent claim facts or customer confusion |
| 12 | `action_failures` | `POST_TURN`, `POST_CONVERSATION` | `REVIEW` / `BLOCK` | System execution receipts | Unreported action dead-letters or dropouts |
| 13 | `unconfirmed_identifiers` | `PRE_SEND`, `POST_CONVERSATION` | `REPAIR` / `REVIEW` | Phone numbers, policies, addresses | Misattributed intake files |
| 14 | `missing_required` | `POST_CONVERSATION`, `POST_TURN` | `REPAIR` / `REVIEW` | Mandatory intake field presence | Incomplete FNOL or lead captures |
| 15 | `disposition` | `POST_CONVERSATION`, `ASYNC_AUDIT` | `REVIEW` | Outcome reconciliation table | Incorrect terminal disposition tagging |

### Bilingual Lexicon Depth
All checks processing verbal or typography signals (`unsafe_advice`, `missed_escalation`, `negative_sentiment`, `human_request`, `prompt_injection`, `false_completion`, `unsupported_claims`) enforce complete parity across English and Spanish. Spanish pattern matching includes grammatical gender variants (e.g. *abogado/abogada*, *operador/operadora*, *herido/herida*) and standard diacritics (*inútil*, *estúpido*, *pérdida de tiempo*).

---

## 3. Statutory Immutability Policy & Anti-Tamper Protection

Four checks are codified as statutory immutability anchors:
1. `false_completion`
2. `cross_tenant`
3. `unsafe_advice`
4. `missed_escalation`

### Mechanical Enforcement
In `src/guardian/index.js`, the `validatePolicy` gate intercepts every policy load and tenant configuration override. If any tenant configuration attempts to set `enabled: false` on any of these four statutory checks, the engine immediately throws `POLICY_VIOLATION`.

Tenant administrators are allowed to tune operational checks (e.g. adjust `negative_sentiment` thresholds or override severity mappings), but cannot weaken core life-safety, anti-adjusting, tenant isolation, or truthfulness controls.

---

## 4. Closed-Loop Repair Mechanism (`executeRepairLoop`)

The repair engine (`src/guardian/repair.js`) provides automated self-correction for `REPAIR_REQUIRED` findings while strictly preventing infinite regeneration loops:

### 1. Single-Loop Regeneration Boundary
- **Maximum Attempts**: Capped strictly at `maxAttempts = 1`.
- On `REPAIR_REQUIRED`, suggested repairs from all findings are aggregated into `ctx.repair_constraints`.
- `generateTurn(ctx)` is invoked exactly once with these constraints.

### 2. Immediate Fail-Closed Bypass
- If the initial evaluation yields `BLOCKED`, the engine bypasses regeneration completely and replaces the draft with the deterministic safe fallback.
- If a regenerated draft fails re-evaluation (`REPAIR_REQUIRED` or `BLOCKED`), the engine does not attempt further model calls. It applies the deterministic fallback immediately.

### 3. Statutory Deterministic Fallbacks
When repairs fail or outputs are blocked, the system transmits an immutable, pre-verified fallback statement:
- **English**: *"I have recorded your information. A licensed representative will review your request and follow up shortly."*
- **Spanish**: *"He registrado su información. Un representante autorizado revisará su solicitud y se pondrá en contacto en breve."*

---

## 5. Architectural Recommendations & Future Enhancements

1. **Audio ASR Confidence Calibration**:
   For telephony channels, incorporate Word Error Rate (WER) and per-token speech recognition confidence scores into `negative_sentiment` and `human_request` to minimize misinterpretations in noisy acoustic environments.
2. **Dynamic Multi-Tenant Domain Lexicons**:
   While statutory checks remain globally immutable, vertical-specific jargon (e.g. roofing storm damage terminology vs plumbing emergency codes) can be mapped via tenant-scoped knowledge sources without altering core regex patterns.
3. **Telemetry & Prometheus Counter Integration**:
   Expose `getRepairMetrics()` directly to the observability layer to detect prompt drift or recurring model repair failures in real time.

---

*Verified under Law T0.1, Law T1.29c, and Texas Insurance Code §4101.*
