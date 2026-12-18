# Tri-Model Synthesis: Follow-Up, CS Tech Self-Healing, Refunds, Invoicing & Dunning

Item: GOLIVE-DR-CS-FOLLOWUP-TECH-REFUNDS-INVOICING-01
Implementation: `customer_service_followup_refund_invoice_engine.js` (check: `--self-test`)
Spend: $0. No network. All outbound/money actions are gated intents, never executed.

## Method

Three design perspectives were compared and the intersection shipped. Nothing paid was called;
the "models" here are design lenses applied locally, not metered API calls.

| Lens | Emphasis | Adopted | Rejected |
|---|---|---|---|
| A: Ops-first | Deterministic cadences, idempotent dunning, playbook tables | Cadence tables, 8-day dunning schedule, playbook regex table | Free-text LLM ticket triage (non-deterministic, costs money) |
| B: Compliance-first | TCPA quiet hours, ROSCA, Visa CE 3.0, Gate-1 money hold | Quiet-hour shifting for SMS/call, DNC/opt-out suppression, ROSCA 4-check, CE 3.0 eligibility | Auto-releasing refunds under a threshold (violates Gate 1 at $0 auto-approve) |
| C: Revenue-first | Multi-format invoices, smart dunning softening for high-LTV, churn-risk cadence | JSON/CSV/text/HTML/UBL renderers, LTV softening, promise-to-pay skip, refund-hold pause | Late fees and auto service suspension (legal/gate line, left as INTERNAL escalation only) |

## Coverage

- Trades: 13 families x 8 trades x 3 modifiers (Residential/Commercial/Emergency) = 312 trade profiles.
- Carriers/TPAs: 20 (14 carriers + 6 TPAs).
- Law firms: 10.
- Series D SKUs: 71 across 8 families, monthly/annual auto-renew flags feed ROSCA checks.

## Subsystem decisions

1. Follow-up: six cadences (trade emergency/standard, carrier, law, Series D onboard/churn-risk).
   SMS and call steps shift to 08:00 local if scheduled in 21:00-08:00. Email is exempt.
   Reply/booking/payment stops the plan. DNC suppresses everything; opt-out suppresses non-email.
2. Tech self-healing: six regex playbooks. Steps ending in `_gated` (reset link, test call) are
   queued as intents. Non-auto-resolvable playbooks, P0 severity, and unmatched tickets escalate.
3. Refunds: 14-day full, 30-day prorated, else deny-with-credit. Duplicate charge or ROSCA
   non-compliance forces full approval. `maxAutoApproveUsd = 0`, so every approval becomes a
   GATE1_MONEY intent for a human to release. Visa CE 3.0 pack requires two undisputed prior
   transactions 120-365 days old sharing at least two of ip/deviceId/email/shippingAddress.
4. Invoicing: net-8 default due date, five renderers, HTML/XML escaping, CSV quote doubling.
5. Dunning: D0 email, D1 sms, D3 email, D5 call, D7 final email, D8 sms + INTERNAL
   service-hold-review escalation. Idempotent per invoice/day. Pauses on open refund case.
   High-LTV customers get email instead of SMS and "firm" instead of "final" tone.

## Left out of this slice

- Persistence (engine is in-memory; callers own storage).
- Template copy for each cadence/dunning step (template ids only).
- Live wiring to the carrier subaccount router for A2P bundle selection.
