# AXI-RUBRIC-02 — Research-First Rulepack Rebuild (2026-07-20)

Lane: `lane-axirate-rubrics` (session `17549-30552-8be125`) · Branch: `freerev-qa-01` · STAGE ONLY — JD rules before merge.

## What was wrong (receipts)

All three packs sat at **exactly 39 rules** (the SPECIALIST_PRESETS.md §0 templating red flag) and shared
literal cue strings with `insurance_fnol_v1`: legal 20/39 rules, medical 14/39, plumbing 11/39 shared ≥1
cue verbatim (measured by script before deletion). Beyond templating, three v1 rules were **boundary
defects** rewarding conduct the industry's own ethics rules prohibit:

| v1 rule | Defect |
|---|---|
| legal `D04` "Advised caution before giving statements/signing releases" | Nonlawyer intake giving that advice IS legal advice — UPL exposure (ABA Formal Op. 506; Model Rule 5.5). Rebuilt as capture-and-route (`v2 D04`). |
| legal `E01` cues "statute of limitations; time limit; deadline to file" | Rewarded staff for *explaining the SOL to the caller* — legal advice. Rebuilt as internal attorney-escalation flag (`v2 E01`), no deadline interpretation to the caller. |
| legal `C06` "Encouraged caller to continue medical treatment" | Treatment advice from intake staff — deleted outright, not rebuilt. |
| plumbing `F01` cue "your insurance may" | Coverage characterization — claim-decision boundary risk. Rebuilt as documentation-support + carrier-decides boundary (`v2 F01/F02/F03`). |

## What shipped

Three research-first packs, every rule carrying a `source` citation (packs embed the full source list with URLs):

| Pack | Rules | Weight center of gravity | Floor (Critical, locked) |
|---|---|---|---|
| `legal_pi_intake_v2` | **40** (38 scored + 2 transcript-only) | Incident facts 18 · Ethics/UPL floor 18 · Injuries 16 | Conflict check (MR 1.18), no legal advice (ABA 506/MR 5.5), no guarantees (MR 7.1), no A-C-relationship implication, gov-defendant screen (28 USC §2401(b)), SOL escalation, incident date+state |
| `medical_intake_v2` | **42** (40 scored + 2 transcript-only) | HIPAA/consent floor 16 · Symptom capture 16 · Safety triage 15 | Two identifiers (NPSG.01.01.01), 911 red-flag routing + no-triage-by-unlicensed-staff (Doctors Co./MedPro/MA scope), meds+allergies (NPSG.03.06.01), verify-before-PHI (45 CFR 164.514(h)), self-pay GFE (45 CFR 149.610) |
| `plumbing_restoration_v2` | **41** (39 scored + 2 transcript-only) | Water triage 20 · Life-safety 18 · Pricing 16 + Dispatch 16 | Water category screen (IICRC S500 Cat 1/2/3), shutoff-now, electrical/gas/sewage protocols (utility 911 guidance), fee disclosure before dispatch (FTC §5/UDAP), coverage boundary (FL §627.7152 lesson) |

Distinct rule counts (40/42/41 vs the old 39/39/39) are research outputs, not targets.

**Deleted:** all 117 v1 rules across the three packs (files `git rm`'d). **Kept (re-derived):** the
substance of genuinely-correct v1 items (incident date, injuries-by-body-part, two identifiers,
shutoff coaching, trip-fee disclosure, recording disclosure, etc.) reappears only where research
supports it, now with citation, severity, critical/locked flags, and EN+ES cues. Nothing was copied.

## xlsx engine semantics — now executable (additive, `score_engine.mjs` v1.2)

Per the mission's rules of construction 4–5 (same law as AXIRATE-RECONCILE-01):

- `scored:false` rules excluded from the denominator and reported under `not_scored` as
  "not scored (transcript-only)" — never silently omitted (`score_engine.mjs:181`, CLI `:413`).
- `applies_if_cues` branching: rule is N/A unless its trigger appears; excluded from BOTH numerator
  and denominator; whole-category exclusion renormalizes remaining weights (`score_engine.mjs:186-219`).
- **Critical cap**: any failed `critical:true` rule caps the score at `scale.critical_cap` (59)
  (`score_engine.mjs:220-226`).
- Severity model: Critical/Important/Nice-to-have → weight 5/3/1 per the xlsx scale, carried per rule.
- `validate_presets.mjs`: transcript-only rules exempt from cue lint (`:64`), N/A-aware §3.6 mandatory
  stats, xlsx-schema packs SKIP loudly instead of failing (`:50`).

## Validation receipts (2026-07-20, deterministic, $0)

- `node validate_presets.mjs` → **12/12 packs PASS** (+ `insurance_fnol_v2` explicit SKIP);
  receipt: `out/preset_validation.json`.
- End-to-end scores on new synthetic fixtures (`out/score_<pack>.json`):
  legal **99 STRONG** · medical **93 STRONG** (F06/G05 correctly N/A) · plumbing **95 STRONG** (C04 gas N/A).
- **Cap proof:** old "strong" plumbing sample vs v2 → uncapped 83 → **capped 59** (missed C04 gas-evacuation
  + F02 coverage-boundary). The old pack scored that call strong; the new pack correctly refuses to.

## Open items for JD / next lane

- Weights are researched starting points — JD's review promotes 2.0.0 → stable (same protocol as §4 presets).
- Live scoring of legal/medical packs stays ⚖️-gated (counsel/SME sign-off) per the orchestration board.
- Never-met cue candidates flagged by the harness (medical F06/G05 branch rules, plumbing C04/C08/E05) are
  branch/edge rules the 3 samples don't exercise — more sample pairs would tighten them.
- `insurance_fnol_v2` engine execution (category weights for the 8 xlsx categories) remains with
  AXIRATE-RECONCILE-01; the cap/N-A/not-scored engine support it needs is now in.
