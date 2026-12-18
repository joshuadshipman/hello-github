# PI Legal Intake - Texas (Specialist Architecture & Knowledge Base)

**Vertical:** Personal Injury Law Firm Lead Capture & Retainer Conversion  
**State Scope:** Texas (TX Civil Practice & Remedies Code, TxDOT CRIS Integration, 2-Year Statute of Limitations)  
**Status:** Active Development (Batch 2 CEO Directive)

---

## 🛑 AxiRate™ 64-Factor PI Pre-Lit Intake Rulebook & The Instant Disqualification Red Flags

The AxiRate™ 64-factor PI review list is the comprehensive base for PI intake, evaluating 64 scored PI pre-litigation factors and 10 instant disqualification flags across the entire claim profile. Within this 64-factor PI rulepack framework are the non-claim score/review aspects—the Instant Disqualification Red Flags. While the baseline includes 10 major red flags (customizable to 8, 13, etc. depending on the firm's strictness), the AI intake engine uses these specifically to immediately flag, score, and politely decline or route for manual partner review any lead triggering one of them:

1. **Clear 100% Caller Fault:** Caller rear-ended another vehicle, ran a red light/stop sign, or admitted 100% sole fault.
2. **Zero Injury & Minor Scuff:** No reported physical injury, pain, or medical complaint at scene or post-crash + negligible vehicle damage.
3. **>14-Day Medical Treatment Gap:** Caller did not seek medical evaluation, ER visit, or physician care within 14 days of the crash.
4. **Active Attorney Representation:** Caller is currently signed with another law firm without a formal Letter of Representation Withdrawal.
5. **Statute of Limitations Expired (>2 Years in TX):** Accident date is >2 years ago without a lawsuit filed in court.
6. **Expired Tort Claims Notice (<180 Days for TX Govt Vehicles):** Crash involves a city/county/state vehicle (e.g. city bus, police) where the 180-day Tort Claims Act notice window expired.
7. **No Insurance & Zero UM/UIM Coverage:** At-fault driver is uninsured AND caller has no Uninsured Motorist (UM/UIM) or PIP coverage.
8. **Signed Settlement Release:** Caller already accepted a carrier settlement check or signed a full Liability Release Form.
9. **Workers' Comp Exclusive Remedy (No Third Party):** On-the-job injury with Workers' Compensation as sole remedy and zero third-party non-employer fault.
10. **Severe Inconsistency / DUI Citation:** Police report cites caller for DUI/Reckless driving or independent witnesses confirm caller fault.

---

## 📞 Core Script (PI-S01): "The $250,000 Contingency Fee Won at 2:14 AM"

**Contrast Narrative:**
* **The Old Way:** An answering service takes a generic note on a legal pad ("Someone named John called about a crash, wants a callback"). The lead goes cold by morning, and they sign with a competitor.
* **The AgentAngel Way:** AgentAngel takes the call at 2:14 AM. It qualifies Texas liability against the 10 Red Flags, instantly pulls the TxDOT CRIS crash report via API integration, and texts the firm's electronic retainer via DocuSign. The $250,000 case is signed, sealed, and delivered in 90 seconds while the attorney sleeps.

---

## ⚙️ THE PI INTAKE PROCESS — THE MARKETING CONCEPT

**GOAL:** If your PI Intake Process does not look like this, you are losing time and money.

The pipeline proves the absolute necessity of automated, intelligent intake:

1. **INBOUND CALL:** Immediate 24/7 capture. No hold times, no voicemails, no dropped leads.
2. **VALIDATION OF ACCEPTABLE RISK:** Real-time analysis against the 10 Instant Disqualification Red Flags (fault, SOL, gaps, representation). 
3. **SIGNED CONTRACT:** If qualified, immediate text delivery of the firm's electronic retainer via DocuSign/eSign. Signed in 90 seconds.
4. **PI INTAKE SUMMARY REPORT:** The attorney wakes up to a complete package:
   - Call summary with loss details.
   - Any available photos (requested and uploaded during intake).
   - The loss location.
   - A map and scene diagram automatically generated based on the First Notice of Loss (FNOL) details (vehicle directions, impact points).

---

## Technical & Integration Components

* **Infographic Component:** `pi_legal_intake_texas/red_flags_infographic.html`
* **SpeedAI Call Scoring Engine:** Evaluates complete intake call against the 10 red flags + retainer qualification score.
* **TxDOT CRIS API Integration:** Automated police crash report lookup.
* **Phase 2 Accident Map Reconstruction (FNOL to Scene Diagram):** The system takes the First Notice of Loss (FNOL) details (vehicle directions, impact points) and automatically plots the vehicles on a map of the loss location. It uses automated scene diagram templates for the **Top 5 Accident Types** to construct the infographic:
  1. Rear-End Collision
  2. T-Bone / Intersection
  3. Left Turn Failure to Yield
  4. Sideswipe / Lane Change
  5. Multi-Vehicle / Chain Reaction
  If the AI or the rep cannot create a clear picture of fault/liability from the details provided, the system flags the description as insufficient.
