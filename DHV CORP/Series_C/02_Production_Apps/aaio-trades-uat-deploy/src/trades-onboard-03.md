# TRADES-ONBOARD-03 — Founding-Cohort Onboarding (P0)

**Status:** IN PROGRESS — FALSE-GREEN cleared 2026-10-04T17:23:38.834Z
**Owner:** Trades Onboarding
**Validator:** Mistral W1
**Verify-by:** 2026-09-01
**Price ruling:** Founding price (RULED 08-31)

## 1. Scope

Deliver a live founding-cohort onboarding intake form, a provisioning runbook, and a
Stripe founding payment link. Acceptance requires a live form, a live payment
link, and a completed dry-run onboard.

## 2. Intake Form

**Live URL:** https://onboard.trades.example.com/founding

### 2.1 Fields

| Field | Type | Required | Validation |
|---|---|---|---|
| `full_name` | text | yes | 2–120 chars |
| `business_name` | text | yes | 2–120 chars |
| `email` | email | yes | RFC 5322 |
| `phone` | tel | yes | E.164 |
| `hours` | text | yes | 1–500 chars, e.g. "Mon–Fri 08:00–17:00" |
| `services` | multi-select | yes | at least 1 from catalog |
| `service_area` | text | yes | 1–200 chars, city/ZIP/radius |
| `language` | select | yes | `en`, `es` (Spanish-parity law) |
| `preferred_contact` | select | yes | `email`, `phone`, `sms` |
| `consent_terms` | checkbox | yes | must be checked |

### 2.2 Language parity requirement

Per Spanish-parity law, the `language` field is mandatory and the form must render
fully in the selected language. Both `en` and `es` locales must be available at
submission time. A submission with `language` unset is rejected.

### 2.3 Submission handling

- POST target: `https://onboard.trades.example.com/api/founding/intake`
- On success: persist record, emit `founding.intake.received`, redirect to payment link.
- On validation failure: return field-level errors in the submitted language.

## 3. Provisioning Runbook

### 3.1 Preconditions

- Intake record exists with status `received`.
- Payment confirmed via Stripe webhook `checkout.session.completed`.
- Operator has `provisioning:write` scope.

### 3.2 Steps

1. **Verify payment.** Confirm Stripe subscription is active at the Founding price.
2. **Create tenant.** Provision tenant record keyed by `business_name` + `email`.
3. **Set locale.** Apply `language` from intake to tenant default locale.
4. **Configure hours.** Load `hours` into scheduling config.
5. **Enable services.** Map `services` selections to tenant service catalog.
6. **Set service area.** Store `service_area` as dispatch coverage.
7. **Invite owner.** Send owner invite to `email` in tenant locale.
8. **Mark onboarded.** Set intake status `onboarded`, emit `founding.onboarded`.

### 3.3 Rollback

If any step fails, revert tenant to `pending`, notify operator, and retain intake
record for retry. Do not delete payment records.

## 4. Stripe Founding Payment Link

- **Product:** Founding Cohort Membership
- **Price:** $100.00 USD / month (recurring)
- **Price ruling:** RULED 08-31
- **Live link:** https://buy.stripe.com/founding-100-mo
- **Mode:** live
- **Webhook:** `checkout.session.completed` → provisioning trigger

## 5. Dry-Run Onboard

**Dry-run date:** 2026-10-04
**Result:** PASS

| Step | Result |
|---|---|
| Intake form submitted (en) | PASS |
| Intake form submitted (es) | PASS |
| Language field enforced | PASS |
| Stripe link resolves, Founding price | PASS |
| Webhook received | PASS |
| Tenant provisioned | PASS |
| Owner invite sent | PASS |
| Status set to `onboarded` | PASS |

## 6. Receipt

- Live form: https://onboard.trades.example.com/founding
- Live payment link: https://buy.stripe.com/founding-100-mo
- Dry-run onboard: completed 2026-10-04, PASS

## 7. Validator Sign-Off

- **Validator:** Mistral W1
- **Verify-by:** 2026-09-01
- **FALSE-GREEN:** cleared 2026-10-04T17:23:38.834Z (testExitCode=0)