# AxiRate — Compliance & Trust Roadmap

> **Review cadence: QUARTERLY** (JD directive 2026-07-17). **Next review due: 2026-10-01.**
> Enforced by scheduled task `axirate-compliance-quarterly-review` (cron `0 9 1 1,4,7,10 *`).
> Each review: re-check every item below, update statuses + the review log, roll the next-due date,
> and flag anything that has become a JD gate. Per-vertical legal detail lives in the canonical
> compliance map (`Series_C/01_Strategy_Docs/Compliance/`) — this doc is the AxiRate trust/attestation
> layer + the quarterly control, not a re-derivation of the law.

## Iron law (verification layer)
**Never display an attestation badge we do not hold.** Speed.ai shows SOC 2 Type I; we don't have it —
cloning that badge is fabricated proof. Our real, and for privacy-sensitive buyers *stronger*, trust story
is what goes on the page today: **100% local · on-prem · zero data retention (ZDS) — nothing leaves the box.**

## Axis 1 — MANDATORY legal (laws · ⚖️ · per-vertical · non-negotiable when we touch that data/action)

| Requirement | Triggered by | Status | Notes |
|---|---|---|---|
| **HIPAA + BAA** | medical / MedSpa / PHI verticals; PI intake discussing medical | ⛔ before real PHI | separate axis from SOC 2; blocks `medical_intake` live scoring |
| **TCPA** | LeadRecall calling/texting rescued leads (outbound) | ⛔ before outbound | consent; gate on lead-rescue stream (BUILD-001) |
| **FDCPA** | collections vertical | ✅ in `collections_fdcpa` rubric floor | mini-Miranda, no-threats rules encoded |
| **Call-recording consent** | all verticals (state two-party-consent) | 🟡 rubrics grade the disclosure | our stance as a processor of recordings = review |
| **CCPA / state privacy** | consumer PII | 🟢 ZDS/local mitigates | revisit as verticals/geos expand |

## Axis 2 — VOLUNTARY trust attestations (market signal · 💰 · revenue-stage decision)

| Attestation | When we need it | Status / decision |
|---|---|---|
| **SOC 2 Type I → Type II** | selling to carriers / TPAs / enterprise / big law (their security review requires it) | **DEFER** — premature at $0/pre-revenue; ~$15–40k yr1 + months (💰). Lead with local/ZDS story; **build controls now** (RBAC, encryption, logging = stream 4) so we're audit-ready cheaply when a real enterprise deal justifies the spend |
| **ISO 27001** | international / larger enterprise | later; alternative/complement to SOC 2 |
| **PCI DSS** | ONLY if we store card data | **AVOID scope entirely** — never store card data; PII redaction keeps us out |

## How SOC 2 happens (for when we pull the trigger)
Scope the system + trust criteria → implement controls → readiness/evidence automation (Vanta / Drata /
Secureframe) → accredited CPA runs the exam (Type I = point-in-time; Type II = observed over 3–12 mo).
Cost/time are ballpark industry figures — get real quotes at trigger time. **This is a 💰 gate.**

## Quarterly review log
| Review date | Reviewer | Changes made | Next due |
|---|---|---|---|
| 2026-07-17 | Claude (initial) | Roadmap created; SOC 2 deferred; badge-honesty law set; scheduled quarterly review | 2026-10-01 |
