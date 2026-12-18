# PI INTAKE BOT & DEMO SET-UP: ARCHITECTURAL BLUEPRINT & INTERVIEW FRAMEWORK
**Target Planning Engine:** Fable 5.1 / Interactive Hermes  
**Target Milestone Date:** **October 20, 2026** (Post-Claims & TPA Operational Parity)  
**Authoritative SOT Reference:** [ARA_PI_INTAKE_OPERATING_SYSTEM_SOT.md](file:///c:/Users/17549/antigravity/DHV%20CORP/Series_C/02_Production_Apps/pi_legal_intake_texas/ARA_PI_INTAKE_OPERATING_SYSTEM_SOT.md)  
**Derived From Source:** [Angel Reyes Master PI Intake Manual (Google Doc)](https://docs.google.com/document/d/1TwvOxBXxShvOKZfb_f3BWrYKcQe15ILAjMXX4o7855o/edit?usp=sharing)  
**State Jurisdictional Scope:** Texas (Civil Practice & Remedies Code, TxDOT CRIS, Texas Disciplinary Rules of Professional Conduct)

---

## 1. PURPOSE & STRATEGIC CONTEXT
This document prepares the exact system attributes, architectural components, and structured interview sequence for when JD directs Fable 5.1 to conduct the CEO Interview and architect the **PI Intake Voice Bot & Live Demo Set-Up**.

Per Standing Directive `SD-2026-07-15-B` and Law `T1.29b`:
- Core Claims (469 Line) and TPA operational lanes run first.
- The PI Intake Bot lane unlocks on **October 20, 2026**, once estate telephony and commercial workflows are running in full parallel.

---

## 2. CORE SYSTEM ATTRIBUTES FOR FABLE 5.1 PLANNING

### A. The Conditional Acceptance Engine (Speed vs. Downstream Judgment)
- **Non-Negotiable Premise:** *"Intake does not qualify cases. Intake conditionally accepts cases based on objective criteria."*
- **The 3 Mandatory Intake Criteria:**
  1. *Fault:* Another driver was at fault (caller does not admit majority fault).
  2. *Insurance:* BI coverage on at-fault driver OR caller has UM/UIM, MedPay, or PIP (limits unknown at intake is fine).
  3. *Medical Pathway:* Caller acknowledges latent injury potential, needs diagnostic imaging (MRI), and agrees not to rush settlement.
- **The 10 Instant Disqualification Red Flags (Ringfenced):**
  1. Clear 100% caller sole fault (rear-ended other vehicle, ran red light).
  2. Zero physical injury / minor scuff only.
  3. $>14$-day initial medical treatment gap without reasonable explanation.
  4. Active representation by another attorney (without withdrawal letter).
  5. Expired Texas Statute of Limitations ($>2$ years from DOI).
  6. Expired Texas Tort Claims notice window ($<180$ days for government/city vehicles).
  7. Zero insurance on at-fault driver AND zero UM/UIM/PIP on caller's policy.
  8. Signed liability release or cashed settlement check.
  9. Workers' Comp exclusive remedy (zero 3rd-party liability).
  10. Police citation for DUI / reckless driving on caller.

### B. Voice Telephony & Conversational Dynamics
- **Average Speed to Answer (ASA):** $< 8$ seconds live answer standard (24/7/365). Zero hold music, modified 2-question IVR.
- **The 70/30 Listening Law:** Agent speaks 30%, caller speaks 70%.
- **Empathy Check-In First:** *"First things first — are you and everyone involved okay?"*
- **Mirror $\to$ Validate $\to$ Confirm Sequence:**
  - Mirror facts without legal judgment.
  - Validate the stress and trauma.
  - Confirm the next step with complete confidence.
- **Bilingual Colloquial Parity:** Fluent English and Spanish (regionalized for South Texas / Rio Grande Valley).

### C. The Retainer & Authority Close Workflow
- **The Close Statement:**
  > *"Based on what you've told me, we will represent you. I am sending the Relentless Protection Agreement to your phone right now. It is a contingency agreement—meaning we only get paid when we win. There are zero upfront costs."*
- **The Digital Walkthrough:**
  - Bot fires SMS retainer link via Twilio / Litify.
  - Bot stays on the live call while caller opens and finger-signs the agreement ($< 45$ seconds).
  - Handles initial hesitation with urgency: *"The insurance company is recording everything right now; we need this activity immediately to stop them from calling you."*
- **The One-Objection Rule & Escalation:**
  - Bot resolves exactly 1 objection using pre-compiled battle cards.
  - A 2nd hesitation triggers a warm SIP transfer to the Senior Specialist Close Desk or Attorney.

### D. Counter-Adjuster 72-Hour Shield
- Immediately upon signing, the bot educates the client against adjuster strike tactics:
  1. *Quick Lowball Settlement:* Reject immediate release offers.
  2. *Recorded Statement Traps:* Refuse statements without counsel.
  3. *Blanket Medical Authorizations:* Prohibit signing open medical releases.

### E. Treatment Selection & Clinic Geo-Routing
- Geo-routing within 10–20 minutes of caller's home/work.
- Triage logic:
  - Broken bones / severe lacerations / head trauma $\to$ Preferred Emergency Room.
  - Accident $< 48$ hours ago with no ER visit $\to$ Preferred Emergency Room.
  - Soft tissue / back / neck pain $\to$ Preferred Chiropractic Clinic / MRI facility under Letter of Protection (LOP).
  - Minors / expecting mothers $\to$ Mandatory human review.

### F. The 10 MCP Automation Layers
- `MCP-01`: Post-call notes scrubber & BANT extraction into Litify.
- `MCP-02`: Real-time objection deflector & battle-card retriever.
- `MCP-03`: 2-minute post-call personalized follow-up SMS/email generator.
- `MCP-04`: Inbound lead queue priority radar based on source intent.
- `MCP-05`: Nightly batch compliance sentinel & QA auditor.
- `MCP-06`: Knowledge bridge for simplified Texas comparative fault wiki lookups.
- `MCP-07`: 0–120 day client sentiment re-route (prevents early client drop-off).
- `MCP-08`: Pre-flight meeting brief generator (15 min prior to attorney consult).
- `MCP-09`: Nightly CRM hygiene janitor (detects duplicates and stale files $>14$ days).
- `MCP-10`: Real-time milestone tracker (announces Day 120 kept cases).

### G. 120-Day Kept Case Survivability (KCCR)
- Economic truth is measured at Day 120, not at intake:
  $$\text{KCCR} = \frac{\text{Cases active at Day 120}}{\text{Cases signed}}$$
- Algorithmic Priority Routing: Agents and bot lanes with higher KCCR receive higher lead allocation.

### H. Texas Legal & Compliance Guardrails
- **Administrative Conduit Classification:** The bot acts strictly as an administrative intake conduit. Formal case acceptance, liability adjudication, and coverage determinations are reserved for Texas-licensed attorneys.
- **Texas Barratry Rule 7.03:** Outreach must be inbound or requested; no uninvited solicitation.
- **Texas Payday Law & Non-Lawyer Fee-Splitting Ban:** Fixed wages vs. survivability incentives; no legal fee splits.

---

## 3. THE DEMO SET-UP ARCHITECTURE (FOR LAW FIRM PARTNERS & PROSPECTS)

### The Demo Experience Journey
1. **The Inbound Simulation (2:14 AM Crash Scenario):**
   - The prospective law firm partner calls the dedicated PI demo DID or clicks "Test Call" on the demo landing page.
   - The bot answers within 2 rings ($< 6$ seconds) with a calm, authoritative persona.
2. **Interactive Liability & Injury Triage:**
   - The caller describes an accident (e.g. rear-end collision on I-35 in Dallas with neck pain).
   - The bot acknowledges empathy, confirms the 3 criteria, checks for red flags, and explains the contingency model.
3. **Live SMS Retainer Delivery:**
   - While still on the call, the bot sends an SMS to the partner's cell phone with a live test retainer agreement.
   - The partner opens the link on their mobile device and experiences the 45-second friction-free eSign flow.
4. **Instant FNOL Executive Dossier & Scene Diagram:**
   - The call concludes, and within 30 seconds the attorney receives:
     - Formatted Litify-ready Intake Summary.
     - Top 5 Accident Scene Reconstruction Diagram (e.g. Rear-End collision vector).
     - TxDOT CRIS crash lookup payload stub.
     - Assigned clinic referral recommendation based on caller zip code.

---

## 4. THE INTERVIEW SCRIPT (FOR FABLE 5.1 TO ASK JD ON OCT 20)

When triggered on October 20th, Fable 5.1 will execute this structured 8-question executive interview:

```markdown
### 🎙️ FABLE 5.1 EXECUTIVE INTERVIEW: PI INTAKE BOT & DEMO SET-UP

1. **Brand & Persona Strategy:**
   "Do we want the PI bot to demo strictly under the Angel Reyes & Associates (ARA) flagship voice, the Texas Crash Network (TCN) emergency network framing, or a white-label 'AgentAngel Legal PI' identity that any Texas firm can license?"

2. **Demo Voice Line Routing:**
   "Will the PI demo line run on a dedicated new Texas DID (e.g., 214 or 817 area code) to maintain clean separation from the 469 Auto Claims line and 972 Hermes line per Law T1.7 and T1.32?"

3. **Live Retainer eSign Provider for Demo:**
   "For the live demo retainer flow, should we hook into DocuSign, PandaDoc, or our own native lightweight eSign web component (`/legal/retainer-sign`) so attorneys can test signing on their phone without third-party app delays?"

4. **Accident Scene Diagramming Engine:**
   "For the post-call dossier, do we generate the 2D SVG scene diagram dynamically via an LLM tool call plotting vehicle vectors, or select from pre-rendered high-converting templates for the Top 5 collision types?"

5. **Clinic Network Database Scope:**
   "Should the initial clinic routing engine use a curated mock database of Dallas/Fort Worth/Houston preferred imaging centers and chiros, or query live Google Places / Texas Medical Board APIs?"

6. **The Second-Objection Escalation Target:**
   "When the caller triggers the 'One-Objection Rule' by hesitating a second time, does the demo bot simulate an escalation to an Intake Lead, offer a scheduled callback, or warm-transfer to JD's direct line?"

7. **Pricing & ROI Framing for Law Firms:**
   "In the sales collateral and demo closing, how should we price the PI bot? (e.g., $1,500/mo base + $50 per signed retainer vs. a flat $3,000/mo enterprise unlimited intake tier)?"

8. **MCP Automation Rollout Order:**
   "Of the 10 MCP tools outlined in the Reyes manual, do you agree with prioritizing MCP-01 (Post-Call Scrubber) and MCP-05 (Compliance Sentinel) for Phase 1, followed by MCP-02 (Objection Deflector) for Phase 2?"
```

---

## 5. TASK SCHEDULE & REMINDER
- **Target Date:** **October 20, 2026**
- **Action:** CEO Interview & Fable 5.1 System Planning Session.
- **Pre-Conditions Required:**
  1. Series C/D core voice telephony and 469 demo line fully stable.
  2. Plumber/Trade SMB demo motion validated and running.
  3. All automated lanes operational without stalls.
