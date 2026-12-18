# Omnichannel Runtime — Incident Response Runbook (OMNI-SEC-018)

**Document Version:** 1.0.0  
**Authority:** Security & Operational Resilience Lead | Law T0.1, Law T1.1, Law T3.2  
**Target System:** Series C Omnichannel Runtime (Voice Telephony, SMS, Webchat, Action Execution)  
**Security Classification:** Critical Infrastructure / Operational Playbook  

---

## 1. Overview & Objectives

This runbook defines the mandatory incident response procedures for the Series C Omnichannel Runtime. The system operates live telephony lines (including the Texas Insurance Claims Intake line 469 and Hermes COS line 972), customer webchat widgets, and autonomous LLM action pipelines. 

In the event of an operational failure, active cyber attack, toll fraud exploitation, cross-tenant data leak, or unauthorized system disruption, this protocol establishes immediate containment, evidence preservation, regulatory alignment, and root-cause resolution.

---

## 2. Incident Severity Classification Matrix

| Severity Level | Definition & Operational Impact | Criteria & Trigger Examples | Target Response SLA | Communication & Cadence |
|---|---|---|---|---|
| **SEV-1 (Critical)** | Catastrophic platform failure, active security breach, or total revenue/voice disruption. | - 469 claims or 972 executive voice lines completely down.<br>- Active toll fraud or open SMS relay exploitation.<br>- Confirmed cross-tenant data leakage or PII exfiltration.<br>- Unauthorized trigger of emergency shutdown / kill switch.<br>- Cryptographic audit chain integrity compromised. | **< 15 minutes** (24/7 on-call escalation) | - Immediate CEO / Lead Architect paging.<br>- Executive bridge opened immediately.<br>- Internal status updates every 30 minutes. |
| **SEV-2 (Major)** | Major component outage or security risk with partial operational degradation. | - Inbound SMS or webchat service offline.<br>- Twilio / Stripe webhook signature validation failing systematically.<br>- LLM inference provider failure with degraded human fallback.<br>- Ingestion pipeline stalled with backlog accumulation > 500 records. | **< 30 minutes** | - Operational team bridge.<br>- Stakeholder update every 60 minutes. |
| **SEV-3 (Moderate)** | Non-critical component degradation or isolated tenant disruption. | - Single tenant misconfiguration preventing localized intake.<br>- Background telemetry, metric sync, or reporting queue stall.<br>- Non-blocking rate-limiting spikes.<br>- Minor dashboard UI rendering anomalies. | **< 2 hours** (Business hours) | - Slack / internal ticket tracking.<br>- Update upon resolution or status change. |
| **SEV-4 (Minor)** | Minor inconvenience, cosmetic defect, or documentation gap with zero customer impact. | - Cosmetic dashboard styling bug.<br>- Non-impacting warning log noise.<br>- Scheduled maintenance task timeout with automatic retry. | **< 24 hours** (Next business day) | - Standard engineering sprint backlog. |

---

## 3. The First-15-Minutes Checklist (SEV-1 / SEV-2)

When an alert fires or an incident is reported, execute the following actions in strict chronological order:

```
[00:00] Step 1: Detect & Confirm
        ├─ Verify live telemetry (/api/nexus?path=pm2-status, Cloud Run metrics, Twilio console)
        └─ Classify initial Severity (SEV-1 to SEV-4)

[00:03] Step 2: Page Incident Response Team & Mobilize
        ├─ Designate Incident Commander (IC) and Communications Scribe
        └─ Open dedicated Incident Bridge (Audio / War Room)

[00:06] Step 3: Establish Containment (Execute Kill Switches)
        ├─ IF Toll Fraud / SMS Relay -> Trigger Outbound & Relay Kill Switch (Section 4.2)
        ├─ IF Cross-Tenant Leak / Jailbreak -> Trigger Per-Tenant AI Pause (Section 4.1)
        └─ IF Unauthorized Tool Mutations -> Trigger Action Runner Circuit Breaker (Section 4.3)

[00:10] Step 4: Preserve Critical Evidence
        ├─ Freeze and snapshot live event logs (Section 5.1)
        └─ Verify and archive cryptographic audit hash chain (Section 5.2)

[00:15] Step 5: Issue Initial Internal & Operational Communications
        ├─ Publish initial incident statement to internal leadership
        └─ Prepare customer/carrier advisory draft for Legal/CEO review (Section 6)
```

---

## 4. Operational Kill Switches & Containment Procedures

The runtime provides three deterministic, independent circuit breakers designed to halt specific attack vectors without destroying overall telephony availability.

### 4.1. Kill Switch 1: Pause AI per Tenant
* **When to Use:** A specific tenant experiences prompt injection jailbreaks, automated hallucination loops, conversational runaway, or targeted cross-tenant leakage.
* **Mechanism:** 
  The tenant router inspects `ai_enabled` in the tenant profile (`RT/src/config/profiles.js`). Setting this to `false` instructs the voice and chat bridges to bypass generative model invocation.
* **Execution Command:**
  ```bash
  # Execute tenant AI suspension script
  node scripts/tenant_control.js --tenant-id <TENANT_ID> --action pause-ai --reason "SEV-1 Jailbreak Investigation"
  ```
* **Operational Effect:**
  - Inbound callers to this tenant are greeted with the deterministic preliminary intake fallback:
    *"Our automated specialist is temporarily offline for scheduled calibration. Please state your name, phone number, and brief details, and our human team will return your call immediately."*
  - Audio and transcripts are recorded strictly as inert preliminary intake files.

### 4.2. Kill Switch 2: Disable Outbound Telephony & SMS Relay
* **When to Use:** Detection of toll fraud, unauthenticated outbound dialing loops, rapid credit depletion, or open SMS relay attacks.
* **Mechanism:**
  The outbound dialer (`HERMES_VOICE_ENGINE.js`) and SMS relay dispatchers evaluate environment flags `HERMES_OUTBOUND_ENABLED` and `RELAY_SMS_ENABLED`.
* **Execution Command:**
  ```powershell
  # Disable outbound calling across live engines immediately
  $env:HERMES_OUTBOUND_ENABLED="0"
  $env:RELAY_SMS_ENABLED="0"
  node scripts/emergency_circuit_breaker.js --kill-outbound --reason "Toll Fraud Prevention"
  ```
* **Operational Effect:**
  - All outbound call placement requests (`client.calls.create`) fail closed with HTTP 503 and log `OUTBOUND_BLOCKED_BY_CIRCUIT_BREAKER`.
  - Inbound emergency claims intake remains 100% operational on 469 and 972.

### 4.3. Kill Switch 3: Disable Action Runner Execution (Tool Circuit Breaker)
* **When to Use:** Rogue tool execution, database corruption risks, or autonomous agents attempting unauthorized external API mutations.
* **Mechanism:**
  The Action Registry (`src/actions/registry.js`) checks `config.actionExecutionBlocked`.
* **Execution Command:**
  ```bash
  # Block autonomous action dispatch globally
  node scripts/action_registry_control.js --block-all --reason "Action Mutation Containment"
  ```
* **Operational Effect:**
  - Generative conversation continues, but any tool invocation (`schedule_appointment`, `dispatch_tow`, `trigger_payout`) returns `ACTION_EXECUTION_SUSPENDED`.
  - Intended actions are queued in a dormant `pending_manual_review` queue for human review.

---

## 5. Evidence Preservation & Forensic Integrity

Preserving an un-tampered record of events is legally mandatory for insurance compliance (Texas Insurance Code §4101), carrier contractual obligations, and forensic attribution.

### 5.1. Event Log Freezing & Snapshotting
1. Do NOT restart or wipe the container instance before forensic snapshots are completed.
2. Export the active event log from persistence:
   ```powershell
   node scripts/export_event_log.js --output "C:/Users/17549/data/forensics/INCIDENT_<TIMESTAMP>_raw_events.jsonl"
   ```
3. Compute the cryptographic SHA-256 checksum of the exported log:
   ```powershell
   Get-FileHash -Path "C:/Users/17549/data/forensics/INCIDENT_<TIMESTAMP>_raw_events.jsonl" -Algorithm SHA256 | Out-File "C:/Users/17549/data/forensics/INCIDENT_<TIMESTAMP>_checksum.txt"
   ```

### 5.2. Audit Hash Chain Verification
Run the automated cryptographic chain verifier to assert integrity of historical operations:
```powershell
node RT/scripts/verify_audit_chain.js --file "C:/Users/17549/data/forensics/INCIDENT_<TIMESTAMP>_raw_events.jsonl"
```
- **If Verification Passes (`ok: true`):** The audit log is verified intact. Zero records were modified, deleted, or reordered prior to containment.
- **If Verification Fails (`ok: false`, `broken_at: <record_id>`):** Flag immediate cryptographic tampering to the Incident Commander.

---

## 6. Customer & Regulatory Notification Protocols

> [!CAUTION]
> **DECISION REQUIRED: Legal & CEO Sign-Off Prior to External Transmission**  
> Under no circumstances may an engineer or autonomous agent transmit incident notices, breach acknowledgments, or public statements to carriers, claimants, or regulatory bodies without explicit written sign-off from JD (CEO) and Legal Counsel.

### 6.1. Regulatory Breach Notification Framework (TDI & Carrier Partners)
* **Trigger:** Confirmed exposure of claimant PII or policy records to unauthorized third parties.
* **Statutory Window:** Notifications must be reviewed and staged within 48 hours; regulatory filing dispatched within statutory deadlines (e.g. 72 hours under applicable state breach statutes).
* **Notification Draft Template:**

```markdown
DECISION REQUIRED: Legal/CEO sign-off prior to external transmission

TO: Texas Department of Insurance / Carrier Compliance Officer
FROM: Dub Hujar Ventures LLC dba AgentAngel.io
DATE: [INSERT DATE]
SUBJECT: Notice of Security Incident and Containment Action

1. Description of Incident:
   On [INSERT DATE/TIME CST], AgentAngel.io technical operations detected an isolated security anomaly affecting [INSERT SUBSYSTEM/CHANNEL]. 

2. Scope & Affected Records:
   Our preliminary investigation indicates that approximately [INSERT NUMBER] preliminary intake records were potentially accessed. The data elements involved may include [INSERT DATA FIELDS: e.g. caller names, phone numbers, vehicle descriptions]. No financial account credentials, full payment card numbers, or government tax identifiers were involved.

3. Immediate Remedial Actions:
   Within 15 minutes of detection, technical operations enacted emergency containment protocols:
   - Specific subsystem endpoints were isolated and placed behind strict cryptographic token authentication.
   - All affected API credentials and webhook signing keys were rotated immediately.
   - Independent cryptographic audit chain verification confirmed historical log integrity.

4. Contact & Oversight:
   This matter is overseen directly by Executive Leadership. For inquiries, contact:
   Joshua D. Shipman, Chief Executive Officer | Dub Hujar Ventures LLC
```

### 6.2. Customer / Policyholder Advisory Framework
* **Trigger:** Individual insureds whose intake data was confirmed accessed.
* **Advisory Draft Template:**

```markdown
DECISION REQUIRED: Legal/CEO sign-off prior to external transmission

TO: [POLICYHOLDER / CALLER NAME]
FROM: AgentAngel Customer Support Operations
DATE: [INSERT DATE]
SUBJECT: Important Information Regarding Your Recent Customer Intake Call

Dear [NAME],

We are writing to inform you of a technical incident that occurred on [INSERT DATE] affecting our automated administrative intake service. 

What Happened:
On [INSERT DATE], our security monitoring detected an unauthorized attempt to access our administrative communication routing logs. Our engineering team immediately halted the activity and secured the affected systems.

What Information Was Involved:
The preliminary information you provided during your call on [INSERT DATE], including your name, contact phone number, and brief description of your service inquiry, was potentially viewed. 

What We Are Doing:
We have implemented enhanced cryptographic protections and access restrictions across all communication channels to prevent recurrence. Our intake services remain operational under heightened monitoring.

What You Can Do:
As a standard precaution, remain vigilant against unsolicited communications inquiring about your service request. AgentAngel personnel will never call asking for your banking passwords or payment PINs.

Contact:
If you have questions, please reach our dedicated support line at 972-309-9156.
```

---

## 7. Post-Incident Review (PIR) Template

A Post-Incident Review must be conducted within 48 hours of any SEV-1 or SEV-2 resolution. The completed PIR document is permanently archived in `DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/docs/reviews/`.

```markdown
# POST-INCIDENT REVIEW (PIR) — [INCIDENT-ID]

## 1. Incident Overview
- **Incident ID:** INC-YYYYMMDD-XX
- **Severity Level:** [SEV-1 / SEV-2 / SEV-3]
- **Incident Commander:** [NAME]
- **Technical Lead:** [NAME]
- **Communications Scribe:** [NAME]
- **Date & Time of Outage:** YYYY-MM-DD HH:MM CST to YYYY-MM-DD HH:MM CST
- **Total Duration:** [X hours, Y minutes]
- **Impacted Subsystems:** [Telephony / SMS / Webchat / Nexus API / Persistence]

## 2. Executive Summary
[Brief 2-3 paragraph non-technical summary of what occurred, the root cause, and the resolution.]

## 3. Root Cause Analysis (5 Whys)
1. **Why did the outage/breach occur?**
   [Answer 1]
2. **Why was that condition present?**
   [Answer 2]
3. **Why did initial testing/gates not detect it?**
   [Answer 3]
4. **Why was containment delayed/required?**
   [Answer 4]
5. **Why was the underlying architecture vulnerable?**
   [Root architectural cause]

## 4. Chronological Timeline (CST)
- **HH:MM** - Anomaly detected via automated alarm / user report.
- **HH:MM** - Incident Response Team paged.
- **HH:MM** - War room opened; Incident Commander designated.
- **HH:MM** - Kill switch [X] engaged; attack vector contained.
- **HH:MM** - Forensic event log snapshot captured and hash-verified.
- **HH:MM** - Root-cause code defect identified.
- **HH:MM** - Hotfix deployed and verified in staging/preview.
- **HH:MM** - Hotfix promoted to production; telemetry confirmed green.
- **HH:MM** - Incident officially resolved.

## 5. What Went Well & What Went Wrong
### What Went Well:
- Automated circuit breaker triggered within SLA.
- Forensic snapshots preserved cryptographic audit integrity.
### What Went Wrong:
- Webhook signature validation was missing from initial deployment.
- Initial triage team paging took 12 minutes instead of <5 minutes.

## 6. Preventative Action Items & Queue Assignments
| Action Item | Queue Ticket ID | Assignee | Target Date | Verification Test |
|---|---|---|---|---|
| Enforce strict signature validation | OMNI-SEC-XXX | [Name] | YYYY-MM-DD | node --test ... |
| Add automated canary regression test | OMNI-TEST-XXX | [Name] | YYYY-MM-DD | node --test ... |
| Update deployment pre-flight gate | OMNI-GATE-XXX | [Name] | YYYY-MM-DD | node scripts/... |
```

---

## 8. Document Authority & Review

- **Author:** Security & Operational Resilience Lead
- **Task ID:** `OMNI-SEC-018`
- **Canonical Location:** `DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/docs/runbooks/INCIDENT_RESPONSE.md`
- **Status:** APPROVED & ACTIVE
- **Audit Mandate:** Reviewed semi-annually and updated after every SEV-1/SEV-2 PIR.
