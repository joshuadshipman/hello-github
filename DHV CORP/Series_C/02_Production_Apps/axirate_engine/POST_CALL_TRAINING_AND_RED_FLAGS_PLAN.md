# Post-Call Adjuster Training & Red Flag Feedback Architecture (AxiRate Closed-Loop Engine)

> **Executive Summary**: This plan bridges the gap between post-call quality grading (AxiRate AxiScore) and human adjuster performance improvement. By leveraging our ingested NotebookLM auto liability training library (116+ forensic & recorded statement modules) and the MVA Red Light Protocol, the engine automatically converts call audit results into actionable, micro-targeted training feedback cards for adjusters and team leaders.

---

## 1. Ingested Training Corpus & Red Flag Catalog

We have ingested a comprehensive claims training and fraud detection library located in:
`DHV CORP/Series_B/01_Strategy_Docs/Takeout_Ingest/Takeout/NotebookLM/`

### A. Core Training Modules Ingested
1. **Recorded Statement Mastery**: *The Art and Science of Recorded Statements for Liability Claims*
   - Asking open-ended narrative questions vs leading prompts.
   - Preserving unbiased timeline telemetry (speeds, brake light status, weather, phone use).
2. **Auto Liability & Forensic Reconstruction**:
   - *Advanced Forensic Methodologies in Auto Liability* (Kinematics, EDR black box, dashcam/telemetry subrogation).
   - *Determining Fault by Location of Impact & Comparative Negligence* (Pure vs Modified 51% rule).
3. **MVA Red Light "Kill Sheet" Protocol**:
   - Paperwork/Attorney Liens, SOL Expiration, At-Fault Citations, No Medical/Damages, Govt Immunity Caps, Low-Impact PD Thresholds (<$1k), Uninsured/No UIM, 30-Day Treatment Gaps, Workers Comp Overlap, Phantom/Hit & Run.

### B. Red Flag & Fraud Identification Corpus
- *5 Red Flags When Dealing With Insurance Adjusters / Drivers*
- *How To Spot Red Flags That Could Point to Auto Fraud* (Alpine Intel)
- *Handling Insurance Disputes When Police Report Is Wrong*
- *What to Do If the At-Fault Driver Lies*

---

## 2. AxiRate Rule-to-Training Mapping Matrix

Every rule audited in `insurance_fnol_v1.json` or specialist rulepacks maps directly to a specific training module and actionable coaching tip:

| Audited Rule ID | Category / Kind | Ingested Training Module Reference | Micro-Coaching Tip for Rep |
| :--- | :--- | :--- | :--- |
| `INJURY_911_CHECK` | Injury / Emergency | *Accident Recovery & Emergency Triage Protocol* | "Always establish injury/safety status before asking for policy details to avoid bad-faith delay claims." |
| `SIGNAL_LIGHT_STATUS` | Liability / Open-Ended | *The Red Light Protocol & Open-Ended Inquiry* | "Do not ask 'Was your light green?'. Ask: 'Describe the traffic signal as you approached and entered the intersection.'" |
| `SPEED_DELTA_EST` | Liability / Forensics | *Kinematics & EDR Black Box Verification* | "Ask for both pre-impact traveling speed AND speed at impact to evaluate delta-V and injury consistency." |
| `PHONE_DISTRACTION` | Liability / Fraud Risk | *Dashcam, Telemetry & Phone Subpoena Protocols* | "Ask: 'What were you doing inside the vehicle in the 30 seconds prior to impact?' to catch hands-free/distraction nuances." |
| `WITNESS_INFO` | Liability / Subrogation | *What Happens When Witnesses Contradict Stories* | "Capture witness names and phone numbers immediately before leaving the scene—independent witness statements override conflicting driver claims." |
| `RECORDING_CONSENT` | Compliance / Floor | *Do I Have to Give a Recorded Statement (Bowers Law)* | "State the statutory two-party recording consent disclosure verbatim at the very beginning of the call." |
| `FRAUD_DISCLOSURE` | Compliance / Risk | *How To Spot Red Flags That Point to Auto Fraud* | "Deliver the state statutory fraud warning prior to taking loss statements to preserve fraud defense validity." |

---

## 3. Real-Time Red Flag & Contradiction Detection Protocol

During call transcript auditing, AxiRate's `detectContradictions()` and `computeRisk()` routines execute 3 automated fraud checks:

1. **Injury Contradiction**: Flags when a caller initially states "no one was hurt" but later mentions neck/back pain, doctor visits, or ambulance transport.
2. **Timeline Discrepancy**: Flags conflicting loss dates or times stated across the transcript.
3. **MVA Kill Sheet Red Flag**: Automatically flags high-risk coverage/liability barriers (e.g. citation issued to caller, 30-day treatment gap, unrepresented hit & run with no UIM).

---

## 4. Post-Call Training Feedback Card (Automated Dispatch Payload)

Immediately upon call completion, `post_call_training_engine.mjs` formats a 1-page structured JSON / Markdown **Post-Call Training Card** dispatched to the representative and team supervisor:

```json
{
  "rep_name": "Sarah Jenkins",
  "call_id": "CALL-2026-0805-9921",
  "axiscore": 88,
  "band": "STRONG",
  "red_flag_alert": "CLEAR",
  "coaching_gaps": [
    {
      "rule_id": "SIGNAL_LIGHT_STATUS",
      "missed_aspect": "Failed to ask open-ended traffic light question",
      "training_module": "Auto Liab Training Feb 2026 - Section 3: Open-Ended Liability Inquiry",
      "actionable_phrasing": "Say: 'What was the color of the traffic light when you were 50 feet away?' instead of leading questions."
    }
  ],
  "recommended_learning_link": "https://notebook.google.com/notebook/3f109190-471b-4c52-9713-3e4d85c2d1f5#module-open-ended-liability",
  "next_call_focus": "Mastering non-leading speed and signal questions."
}
```

---

## 5. Team Scoreboard & Training Velocity Dashboard

The AxiRate Command Dashboard (`auto_claims_specialist_command.html`) aggregates rep performance into:
- **Rep Skill Velocity Score**: Tracks reduction in missed criteria over 30-day rolling windows.
- **Coaching Gap Heatmap**: Identifies team-wide weaknesses (e.g. 24% of reps missing phone distraction questions) so supervisors can assign targeted group refresher sessions.
