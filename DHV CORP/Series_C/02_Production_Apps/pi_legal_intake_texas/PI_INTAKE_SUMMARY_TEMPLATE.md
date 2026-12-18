# PI Intake & Post-Call QA Summary Template (Texas)

**Vertical:** Personal Injury Law Firm Intake & Post-Call QA Audit  
**Jurisdiction:** Texas (TX Civil Practice & Remedies Code, 2-Year SOL, Conditional Acceptance Rule)  
**Canonical SOT Alignment:**
- `DHV CORP/Series_C/02_Production_Apps/pi_legal_intake_texas/ARA_PI_INTAKE_OPERATING_SYSTEM_SOT.md`
- `DHV CORP/Series_C/02_Production_Apps/pi_legal_intake_texas/PI_LEGAL_INTAKE_TEXAS_SPEC.md`
- `DHV CORP/Series_C/02_Production_Apps/pi_legal_intake_texas/DEMO_FLOW_ARCHITECTURE.md`

> **Core Intake Rule:** *"Intake does not qualify cases. Intake conditionally accepts cases based on objective criteria."*  
> **Usage:** Sections **1–5** form the standard **PI Intake Summary (FNOL Dossier)** delivered to the attorney/CRM. The **Metadata Header + Sections 6–7** form the **Post-Call QA / False-Decline Audit Overlay** used to catch revenue leakage when an intake rep or bot improperly declines a viable lead.

---

## Blank Canonical Schema (`summary.md`)

```markdown
---
Key: YYYYMMDD-LASTNAME-FIRSTNAME-LAST4
Name: [Caller Full Name]
Phone: [XXX-XXX-XXXX]
Report #: [TxDOT CRIS / Police Report # or "N/A (Exchange only)"]
Status: [CONDITIONAL_ACCEPT | CONDITIONAL_ACCEPT_HUMAN_REVIEW | REJECTED (Valid Red Flag) | REJECTED (Incorrectly declined by agent)]
---

### 1) Accident Type
**[Collision Category: Rear-End | T-Bone / Side-Impact | Left Turn Failure to Yield | Sideswipe / Lane Change | Multi-Vehicle / Commercial]**

### 2) Scene Details
* **Location:** [Intersection / Highway / City, TX + nearby landmark]
* **Description:** [Direction of travel, lanes, point of impact, sequence of events]
* **Adverse Statement:** [Any admission of fault, carrier liability acceptance, or insurer delay tactics]

### 3) Date and Time
* **Date:** [Month DD, YYYY] *(Verify within 2-year TX SOL; 180-day TX Tort Claims notice if gov vehicle)*
* **Time:** [HH:MM AM/PM CST or call-timestamp estimate]

### 4) Vehicles Involved
* **Client Vehicle:** [Year/Make/Model/Body Style + impact/damage zone]
* **Adverse Vehicle:** [Year/Make/Model or Unknown; adverse insurance carrier & policy info if known]

### 5) Injuries and Treatment
* **Injuries:** [Reported physical pain, functional/work limitations, stress/anxiety]
* **Treatment:** [ER / Urgent Care / Chiropractic / Physical Therapy sessions & last treatment date]
* **Treatment Duration:** [Duration and current status; note whether caller reports improvement]

### 6) Agent Conclusion *(Post-Call QA Audit Layer)*
* **Conveyance:** [Exact basis communicated to caller for acceptance, escalation, or decline]
* **Result:** [Retainer sent/signed, warm transfer, or declined/referred out]

### 7) Liability Accuracy *(Post-Call QA Audit Layer)*
* **Accuracy:** **[ACCURATE | DISPUTED | INSUFFICIENT_DETAIL]** [Objective fault assessment against TX 51% comparative bar & 10 Instant Disqualification Red Flags]
* **Police Report:** [Agency + CR-3 # or reason none was filed]
```

---

## Redacted Reference Example (False-Decline QA Case)

*Note: Personal identifiers (caller name and phone number) have been scrubbed for internal training, QA calibration, and demo use.*

```markdown
---
Key: 20260225-REDACTED-CLIENT-XXXX
Name: [REDACTED CLIENT]
Phone: [REDACTED-5369]
Report #: N/A (Exchange only)
Status: REJECTED (Incorrectly declined by agent)
---

### 1) Accident Type
**T-Bone / Side-Impact Collision.**

### 2) Scene Details
* **Location:** Preston Road and Campbell Road, Dallas/Plano, TX area. Near Murphy USA gas station.
* **Description:** The client was traveling northbound on Preston Road in the far left lane, preparing to turn left (westbound) onto Campbell Road. The adverse vehicle was illegally parked horizontally across the two right-hand lanes. As the client passed, the adverse driver accelerated and struck the client's vehicle on the right rear quarter panel/tire area.
* **Adverse Statement:** Liability was reportedly accepted by the adverse insurance carrier (Go Auto Insurance), but they are now using delay tactics regarding medical bills and lost wages.

### 3) Date and Time
* **Date:** January 9, 2026.
* **Time:** Approximately 4:20 PM (based on call timestamp).

### 4) Vehicles Involved
* **Client Vehicle:** Sedan (referenced as having a "rear quarter panel" and "fender").
* **Adverse Vehicle:** Unknown; insured by **Go Auto Insurance**.

### 5) Injuries and Treatment
* **Injuries:** Significant pain requiring physical therapy. Client is an IT Security Analyst and could not sit at a computer for an extended period. Mentioned stress and anxiety.
* **Treatment:** Completed a month of physical therapy (twice weekly, approx. 8 sessions). Last treatment date was February 6, 2026.
* **Treatment Duration:** Approximately 4 weeks. Client states he "feels better now," which led to the agent's incorrect rejection.

### 6) Agent Conclusion
* **Conveyance:** The agent incorrectly told the client that because he had finished treatment and felt better, the firm could not help him. He stated that without ongoing treatment, there was no way to "have a case."
* **Result:** Agent declined the case and offered the State Bar Association number, which the client dismissed as he was already aware of it.

### 7) Liability Accuracy
* **Accuracy:** **ACCURATE.** The adverse driver was illegally positioned and struck a vehicle traveling in its own lane. The insurance company already accepted liability.
* **Police Report:** None. Police declined to respond as there were no fatalities or major injuries; parties were instructed to exchange information.
```

---

## QA Scoring & Audit Takeaways (Why This Is a False Decline)
1. **Objective Criteria Satisfied:** Adverse driver at fault (liability already accepted by adverse carrier), adverse BI insurance confirmed, documented injury and 4 weeks (~8 sessions) of physical therapy plus work-capacity impact and unpaid bills/lost wages.
2. **Zero Instant Disqualification Red Flags Triggered:** Within 2-year TX SOL, no >14-day unexplained initial treatment gap, no signed release, no prior attorney representation.
3. **Agent Error:** Completed treatment / feeling better does **not** extinguish past medical specials, lost wages, or pain-and-suffering recovery. Under `ARA_PI_INTAKE_OPERATING_SYSTEM_SOT.md` §1.3–1.5, the agent had **zero discretion** to reject this call at intake and should have routed it to **Conditional Acceptance / Attorney Review**.
