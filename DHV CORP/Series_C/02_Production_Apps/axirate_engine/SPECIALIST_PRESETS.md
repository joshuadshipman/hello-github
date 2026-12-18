# AxiRate — Specialist Preset Criteria

**What a "preset" is:** the rule-pack JSON *is* the product. The engine (`score_engine.mjs`) is
horizontal and never changes per industry — you swap the rubric. A **preset** is the correct,
industry-tuned rubric for one specialist: its **categories + weights** (where the score's center of
gravity sits), its **mandatory-disclosure rules** (the legal floor that drives the Risk/SIU card),
and its **branching / geo-fence playbook** (which questions apply when).

This file is the source of truth for *how the criteria should be shaped per industry*. It is authored
by JD's claims-ops judgment for insurance and extended by the same method to every other vertical.
Fable 5 uses this to author and validate new presets (see `FABLE5_AXIRATE_IMPROVEMENT_PROMPT.md`).

> **LAW — rule count is RESEARCHED per vertical, never templated (JD, 2026-07-17).** There is no
> universal target (not 100, not 39). Each specialist's rule count is whatever *that* industry actually
> needs, discovered by research: insurance FNOL ≈ 75, a **gym ≈ 22**, a **MedSpa ≈ 38**, workers' comp
> more. **The per-vertical research pass is the real IP and the moat** — it must precede coding.
> 🚩 **Red flag:** several different industries landing at the *same* rule count = templating, not
> research. Reject and re-research. A preset cloned from another vertical is not a preset.

---

## 1. Preset design model (how to get the criteria *right* for any industry)

Every specialist rubric answers four questions. Get these right and the preset is correct:

1. **Where does this industry's risk & revenue live?** Put the weight there. Insurance FNOL risk lives
   in liability, bodily injury, and compliance → those categories carry the weight. A home-services
   intake's value lives in *booking the job* → discovery + close carry the weight. The weights are not
   cosmetic — they decide what a low AxiScore actually punishes.
2. **What is the legal floor?** The `compliance`-kind rules. Missing one is a hard exposure and lights
   the dashboard **Risk & SIU** card. These are jurisdiction-specific (two-party-consent recording,
   fraud/material-misrepresentation notice, Fair Housing, TCPA, HIPAA) — never generic.
3. **What must be *captured* to complete the work downstream?** The `capture`-kind rules — the fields
   that flow to the claim system / CRM / dispatch. These are the "5 W's" auto-fill targets.
4. **What branches?** If a trigger answer makes a block irrelevant (no injuries → medical sub-questions
   N/A), those rules leave the denominator so the agent isn't penalized. Plus geo-fence: CRM metadata
   (`state`, `claim_type`) selects the playbook.

**Rule kinds** (drive weighting of gaps + the risk engine): `capture` · `quality` · `compliance` ·
`injury` · `liability`. High-weight `compliance` misses = HIGH risk; high-weight `injury`/`liability`
misses = WATCH. (`score_engine.mjs → computeRisk`.)

---

## 2. The four LIVE presets (verified against the rule-pack files, 2026-07-17)

### `insurance_fnol_v1` — Insurance FNOL / Claims (JD's IP · 75 rules · reference preset)
Risk center: **liability + bodily injury + compliance**. This is the strictest preset because a botched
recorded statement is a legal and reserve-leakage event.

| Cat | Weight | Category |
|---|---|---|
| A | 16 | Identification & ACORD Notice-of-Loss Capture |
| B | 12 | Policy & Coverage Verification |
| C | 14 | Loss Facts — Date/Time/Location/Cause |
| D | 10 | Vehicle / Property Details |
| E | 10 | Liability & Fault Determination |
| F | 10 | Bodily Injury & Medical |
| G | 10 | Empathy, Tone & CX Quality |
| H | 10 | Compliance & Required Disclosures |
| I | 8  | Next Steps, Expectations & Resolution |

Mandatory disclosures (compliance kind, drive Risk/SIU): recording/monitoring disclosure · fraud /
material-misrepresentation notice · no coverage/liability admissions · no legal/medical advice ·
right-to-appraisal / state-mandated notice · honor do-not-record. Branch: injuries = No → F02–F05 N/A.

### `hvac_service_v1` — HVAC Service / Dispatch (32 rules)
Risk center: **problem triage + safety + dispatch capture**. Carries `injury`/`liability` kinds because
gas/CO/electrical calls have life-safety exposure.

| Cat | Weight | Category |  | Cat | Weight | Category |
|---|---|---|---|---|---|---|
| A | 12 | Greeting & Customer ID | | E | 14 | Pricing & Expectations |
| B | 20 | Problem Discovery & Triage | | F | 10 | Revenue Opportunity |
| C | 14 | Safety Screening | | G | 12 | Professionalism & Call Control |
| D | 18 | Scheduling & Dispatch | | | | |

Compliance floor: recording disclosure + pricing/trip-fee disclosure. Safety screening (gas smell, CO,
no heat in freeze) is the life-safety branch — escalates, never just books.

### `home_services_intake_v1` — SMB Home-Services Inbound Intake (39 rules)
Risk center: **service-need discovery + booking the job**. Lightest compliance (2 rules) — this is a
revenue/conversion rubric, not a regulated one. ⚠️ Overlaps `hvac_service_v1`; consolidation is a JD call.

| Cat | Weight | Category |  | Cat | Weight | Category |
|---|---|---|---|---|---|---|
| A | 10 | Greeting & Company ID | | E | 10 | Urgency & Availability |
| B | 14 | Caller & Contact Capture | | F | 12 | Pricing & Quote Transparency |
| C | 18 | Service Need & Problem Discovery | | G | 12 | Empathy, Tone & Rapport |
| D | 12 | Property / Job Details | | H | 12 | Close: Booking & Next Steps |

### `realestate_leasing_v1` — Property Leasing / Leads (32 rules)
Risk center: **Fair Housing compliance + qualification**. The compliance category is a *co-lead* here —
a Fair Housing slip is a federal exposure.

| Cat | Weight | Category |  | Cat | Weight | Category |
|---|---|---|---|---|---|---|
| A | 14 | Greeting & Lead Capture | | E | 16 | Tour Scheduling & Next Steps |
| B | 18 | Needs Discovery | | F | 10 | Property Information Accuracy |
| C | 16 | Qualification | | G | 10 | Professionalism & CX |
| D | 16 | Fair Housing & Disclosures | | | | |

Compliance floor (4 rules): no steering / protected-class questions · consistent screening criteria ·
required rental disclosures. **Qualification must never cross into a Fair Housing violation** — the
branch that keeps "qualification" and "Fair Housing" separated is the whole point of this preset.

---

## 3. Preset build checklist (for every new specialist)

0. **Research the industry FIRST (non-skippable).** Before any JSON: what does a good call in this
   vertical actually do, what are its regulations / mandatory disclosures, what does the caller need,
   where does the business win or lose money on the call? Sources: JD's domain knowledge (insurance),
   the vertical's regulators/associations, real call best-practice, $0 research lanes / local Ollama /
   JD's Google AI Ultra. **The rule count is an OUTPUT of this research, not an input** — do not carry a
   target count in. Two industries arriving at the same count means you templated; go back.
1. **Center of gravity** — name the 2–3 categories where this industry's risk/revenue lives; give them
   the top weights. Sum of category weights = 100.
2. **Legal floor** — list the jurisdiction-specific mandatory disclosures as `compliance` rules,
   weight ≥ 2 so a miss lights the Risk/SIU card. Cite the statute/regulation in the rule `criterion`.
3. **Capture set** — the fields that flow downstream (claim system / CRM / dispatch). `capture` kind.
4. **Branches** — every "if answer = X then block Y is N/A" pair, so agents aren't dinged for
   irrelevant questions. Geo-fence triggers from CRM metadata.
5. **Cues** — literal lowercased phrase fragments per rule (slang + synonyms). This is the deterministic
   floor; LLM-semantic grading (local Ollama, verbatim-quote-verified) is LIVE as of 2026-07-17 —
   Call Audit → "Semantic grading" — and can only ADD met rules on top of the deterministic floor.
6. **Validate before ship** — run the preset through the **Rule Studio → Shadow Test** against real
   sample calls. If a mandatory rule fails > ~80% of calls, the cues are wrong OR the floor needs
   coaching first — fix before it hits live scorecards. **Automated:** `node validate_presets.mjs`
   runs the full §3 checklist (structure lint + sample scoring + the >80% mandatory gate) over every
   pack and writes the receipt to `out/preset_validation.json`.

---

## 4. Roadmap presets — BUILT 2026-07-17 (v0.9.0-draft · weights pending JD review)

All seven §4 roadmap presets are now **authored and §3.6-validated** (`validate_presets.mjs` →
`out/preset_validation.json`, 11/11 packs pass; every pack has a strong + a missed-disclosure
synthetic sample pair). Versions are `0.9.0-draft`: **weights are Fable 5's starting points derived
by the §1 model — JD's claims-ops review promotes a pack to 1.0.0.** Collections FDCPA wording and
legal/medical ethics rules additionally need compliance-counsel / SME sign-off before live scoring.

| Specialist | Pack (rules) | Weight center of gravity | Mandatory-disclosure floor encoded |
|---|---|---|---|
| Workers' Comp FNOL | `workers_comp_fnol_v1` (45) | Injury detail/mechanism 20 · jurisdiction/compensability 14 · medical 14 | Recorded-statement consent · state WC rights notice (FL §440.185 / CA DWC-1 cited) · no benefit promises · WC fraud warning |
| Property / CAT claims | `property_cat_claims_v1` (43) | Loss cause 18 · scope/habitability 16 · mitigation duty 14 | Recording · no coverage commitments · no flood/surge pre-characterization · appraisal rights · fraud notice · AOB caution |
| Auto glass / subro | `auto_glass_subro_v1` (40) | Damage/cause 20 · third-party/subro 18 · scheduling/shop choice 16 | Recording · right-to-choose shop (anti-steering) · no deductible-waiver misrepresentation · fraud notice |
| Medical / patient intake | `medical_intake_v1` (39) | Symptom capture 20 · **HIPAA floor 16 (co-lead)** · insurance 14 | HIPAA NPP (45 CFR 164.520) · recording · no clinical advice by non-clinical staff · verify-before-PHI · minimum-necessary · comms consent |
| Legal / PI intake | `legal_pi_intake_v1` (39) | Incident facts 18 · injuries/treatment 16 · ethics floor 16 | No legal advice / no A-C relationship on intake · no outcome guarantees · recording · fee-terms accuracy · confidentiality |
| Plumbing / restoration | `plumbing_restoration_v1` (39) | Problem triage/water source 20 · dispatch 18 · safety/shutoff 16 | Recording · trip/diagnostic fee · emergency/after-hours rate before dispatch |
| Debt / collections | `collections_fdcpa_v1` (26) | **FDCPA floor 26 (the product)** · RPC 18 · amount verification 16 | Mini-Miranda §1692e(11) · collector ID · validation rights §1692g · cease-comm honored · third-party protection §1692c(b) · recording |

Prohibited-conduct detection (threats/harassment §1692d-e) is presence-undetectable by cue matching —
those rules verify required positive language; full prohibited-conduct review = semantic/human pass.
| Gym / fitness membership (~22 rules) | Goal discovery · membership fit · tour/close · billing terms | Recording · auto-renew / cancellation terms disclosure |
| MedSpa / aesthetics (~38 rules) | Treatment interest · candidacy · consult booking · pricing | Recording · **HIPAA** where clinical · no medical advice / no outcome guarantees |

**GTM law:** AxiRate is not yet TM-cleared for public/marketing use (see brand-consolidation memo) — these
presets are internal build targets. Public naming/marketing of any preset stays behind ⚖️ clearance.
