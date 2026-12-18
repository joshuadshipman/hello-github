# Omnichannel Runtime — Rollback Runbook (OMNI-SEC-019)

**Document Version:** 1.0.0  
**Authority:** Security & Operational Resilience Lead | Law T0.1, Law T1.1, Law T3.2  
**Target System:** Series C Omnichannel Runtime (Voice, SMS, Chat, Action Engine)  
**Security Classification:** Critical Infrastructure / Operational Playbook  

---

## 1. Executive Summary & Rollback Philosophy

In mission-critical voice telephony and emergency claims intake, **downtime is measured in seconds, not hours**. When a new release, prompt mutation, workflow update, or configuration change degrades core services, the primary directive is **immediate deterministic rollback to the last known-good state**.

Investigations, post-mortems, and debugging take place strictly **AFTER** traffic has been restored to safety. This runbook establishes exact operational steps across all five primary change types, defines strict Recovery Time Objectives (RTO < 5 minutes), and details compensation strategies for non-rollbackable physical operations.

---

## 2. Change Type Rollback Matrix

| Change Type | Primary Infrastructure / Target | Rollback Trigger Criteria | Recovery Time Objective (RTO) | Primary Verification Check |
|---|---|---|---|---|
| **1. Code Deploy** | Cloud Run (`angel-voice-server`), PM2 local daemons, Vercel preview/production | - HTTP 5xx error rate > 1% over 3 minutes.<br>- p95 latency > 1,500ms.<br>- WebSocket stream disconnects > 2%.<br>- CrashLoopBackOff or process restarts. | **< 3 minutes** | `curl -f https://<service>/health`<br>Live telephony synthetic test call. |
| **2. Prompt & Agent Version** | Agent personas, system prompts, few-shot demonstration stores | - Conversational loops or catastrophic repetition.<br>- Emergent jailbreaks or compliance policy breaches.<br>- Tool call syntax failure rate > 5%.<br>- Hallucinated coverage or settlement commitments. | **< 2 minutes** | `node --test tests/prompt_regression.test.js`<br>Assert prompt SHA-256 matches baseline. |
| **3. Workflow Version** | State transition graphs, routing nodes, workflow schemas | - Customer sessions stuck in unhandled dead-ends.<br>- Invalid state transition exceptions in logs.<br>- Inability to transition from intake to queue. | **< 4 minutes** | Automated state traversal test suite.<br>Synthetic intake session completing end-to-end. |
| **4. Configuration & Env** | `.env` variables, GCP Secret Manager versions, feature flags | - Upstream API authentication failures (Twilio/Stripe).<br>- `assertProfileSafety` profile assertion throw.<br>- Unintended rate limit throttling. | **< 2 minutes** | `node scripts/test_env_config.js`<br>Verify all service health pings return 200. |
| **5. Twilio Webhook / Routing** | Twilio DIDs, SIP trunk voice URLs, messaging webhook endpoints | - Fast-busy signals on 469 / 972 lines.<br>- Twilio 11200 / 11205 HTTP retrieval failures.<br>- SMS delivery receipts showing failed/undelivered. | **< 3 minutes** | Direct test call from carrier phone to DID.<br>Inbound SMS ping and auto-reply receipt. |

---

## 3. Step-by-Step Rollback Procedures by Change Type

### 3.1. Change Type 1: Code Deployment Rollback

#### Scenario A: Google Cloud Run (`angel-voice-server`)
1. **Identify Previous Known-Good Revision:**
   ```bash
   gcloud run revisions list --service=angel-voice-server --region=us-central1 --limit=5
   ```
2. **Shift 100% Traffic to Previous Revision Immediately:**
   ```bash
   gcloud run services update-traffic angel-voice-server \
     --region=us-central1 \
     --to-revisions=<PREVIOUS_REVISION_NAME>=100
   ```
3. **Verify Revision Restoration:**
   - Execute health check probe:
     ```bash
     curl -s -f -o /dev/null -w "%{http_code}" https://angel-voice-server-1070857310574.us-central1.run.app/health
     ```
     *Expectation:* HTTP 200 within 500ms.
   - Confirm active revision via gcloud:
     ```bash
     gcloud run services describe angel-voice-server --region=us-central1 --format="value(status.traffic)"
     ```

#### Scenario B: Local PM2 Services (`hermes-master`, `backlog-runner`)
1. **Revert Git Working Tree to Release Tag / Prior Commit:**
   ```powershell
   git checkout <LAST_KNOWN_GOOD_TAG_OR_SHA> -- C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/
   ```
2. **Reload PM2 Service Cleanly:**
   ```powershell
   pm2 reload hermes-master --update-env
   ```
3. **Verify PM2 Process Health:**
   ```powershell
   pm2 status hermes-master
   ```
   *Expectation:* Status `online`, restart counter stable, CPU/memory within normal limits.

#### Scenario C: Vercel Edge / API Routes
1. **Promote Prior Deployment Alias:**
   ```bash
   vercel alias set <PREVIOUS_DEPLOYMENT_URL> agentangel.io
   ```
2. **Verify Edge Resolution:**
   ```bash
   curl -I https://agentangel.io/api/nexus?path=readiness
   ```
   *Expectation:* HTTP 200.

---

### 3.2. Change Type 2: Prompt & Agent Version Rollback

1. **Trigger Condition:**  
   LLM output exhibits prompt injection vulnerabilities, hallucinations regarding legal liability, or repetitive loop defects.
2. **Revert Agent Definition Files in Repository:**
   ```powershell
   # Revert prompt templates and persona definitions to pinned baseline
   git checkout <BASELINE_COMMIT_SHA> -- "DHV CORP/Series_C/02_Production_Apps/Enterprise_Core/Prompts/"
   git checkout <BASELINE_COMMIT_SHA> -- "DHV CORP/Series_C/02_Production_Apps/agent_definitions/"
   ```
3. **Purge In-Memory Prompt Cache:**
   If running under persistent Node.js servers, trigger cache invalidation:
   ```bash
   curl -X POST https://<runtime-host>/api/internal/flush-prompt-cache \
     -H "Authorization: Bearer $NEXUS_TOKEN"
   ```
4. **Post-Rollback Verification:**
   - Run the automated prompt regression suite:
     ```powershell
     node --test tests/prompt_regression.test.js
     ```
   - Verify prompt SHA-256 hash matches the canonical signed baseline in `DHV CORP/Governance/CANONICAL_PROMPTS.json`.

---

### 3.3. Change Type 3: Workflow Version Rollback

1. **Trigger Condition:**  
   A newly deployed state graph (e.g. `workflow_v2.json`) produces terminal dead-ends, prevents claims completion, or causes state deserialization crashes.
2. **Drain & Quarantine In-Flight Sessions:**
   - In-flight active sessions are permitted to complete or route to human fallback.
   - Direct all new sessions to the previous workflow schema:
     ```bash
     node scripts/workflow_version_switch.js --set-active-version=v1.4.2 --quarantine-version=v2.0.0
     ```
3. **Restore Workflow Configuration in Git & Datastore:**
   ```powershell
   git checkout <PREVIOUS_COMMIT> -- "RT/src/workflows/claims_intake.workflow.json"
   ```
4. **Post-Rollback Verification:**
   - Run the workflow traversal validator:
     ```powershell
     node --test "RT/test/workflows/claims_intake_traversal.test.js"
     ```
   - Assert all 14 mandatory fields can be gathered without dead-ends.

---

### 3.4. Change Type 4: Configuration & Environment Variable Rollback

1. **Trigger Condition:**  
   An edited `.env` variable or updated Secret Manager secret causes service crashes or rejects third-party API calls.
2. **Restore Environment Configuration from Dated Backup:**
   ```powershell
   # Locate most recent pre-edit backup
   $latestBackup = Get-ChildItem "C:/Users/17549/scripts/_backups/.env.bak-*" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
   Copy-Item $latestBackup.FullName -Destination "C:/Users/17549/antigravity/.env" -Force
   ```
3. **Pin Secret Manager Version (Cloud Services):**
   ```bash
   # Pin secret to known-good revision number
   gcloud secrets versions destroy <BAD_VERSION> --secret=<SECRET_NAME> --quiet
   ```
4. **Post-Rollback Verification:**
   - Execute configuration integrity check:
     ```powershell
     node scripts/test_env_config.js
     ```
     *Expectation:* All required credentials validate, exit code 0.

---

### 3.5. Change Type 5: Twilio Webhook URL & Phone Number Routing Rollback

1. **Trigger Condition:**  
   An updated Voice or SMS webhook URL on Twilio causes incoming calls to 469 (Claims) or 972 (Hermes) to drop or fail.
2. **Execute Automated DID Routing Restore Script:**
   ```powershell
   node scripts/restore_twilio_routing.js --did "+14699166767" --profile "production-claims-stable"
   node scripts/restore_twilio_routing.js --did "+19723099156" --profile "production-hermes-stable"
   ```
3. **Direct Twilio CLI Emergency Fallback (if script fails):**
   ```bash
   # Revert 469 Claims line directly
   twilio api:core:incoming-phone-numbers:update \
     --phone-number="+14699166767" \
     --voice-url="https://angel-voice-server-1070857310574.us-central1.run.app/voice" \
     --voice-fallback-url="https://agentangel.io/api/telephony-fallback"
   ```
4. **Post-Rollback Verification:**
   - Place a real end-to-end inbound verification phone call to +1-469-916-6767.
   - Assert caller connects, hears welcome prompt, and TwiML WebSocket establishes cleanly.

---

## 4. Non-Rollbackable Operations & Compensation Strategies

In an event-driven omnichannel ecosystem, certain actions mutate the physical external world and **cannot be undone by reverting code or git commits**. When bad code triggers erroneous external events, operational teams must execute predefined **Compensatory Actions**.

```
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│ Irreversible External Action    │ ────> │ Automated Compensatory Strategy │
├─────────────────────────────────┤       ├─────────────────────────────────┤
│ Erroneous SMS sent to customer  │       │ Send corrective explanation SMS │
│ Erroneous voice call placed     │       │ Human follow-up call + SMS notice│
│ Incorrect Stripe charge captured│       │ Stripe API Refund + Credit Memo │
│ External CRM database mutated   │       │ Post compensating reverse record│
└─────────────────────────────────┘       └─────────────────────────────────┘
```

### 4.1. Erroneous SMS Messages Dispatched
* **The Constraint:** Once an SMS is submitted to Twilio and dispatched over the SS7/cellular network, it cannot be recalled or deleted from the recipient's handset.
* **Compensatory Procedure:**
  1. Halt further automated SMS dispatches immediately (Kill Switch 2).
  2. Query the message log for all recipient phone numbers that received the faulty message:
     ```powershell
     node scripts/query_dispatched_messages.js --since "<INCIDENT_START>" --output "affected_recipients.json"
     ```
  3. Dispatch a signed, standardized corrective SMS to all affected recipients:
     ```
     "Notice from AgentAngel: A recent automated message was delivered in error due to a technical glitch. Please disregard the previous text. No action is required. Inquiries: 972-309-9156."
     ```
  4. Record the corrective dispatch event in the audit trail.

### 4.2. Erroneous Inbound / Outbound Phone Calls
* **The Constraint:** Spoken audio cannot be un-heard; recorded voice streams may contain confusing or erroneous statements.
* **Compensatory Procedure:**
  1. Flag all call records originating during the defect window with `Classification: INVALID_DEMO_DEFECT`.
  2. If the caller was an actual insured or claimant, task a senior human intake coordinator to perform a personal follow-up call within 2 business hours.
  3. Deliver a formal preliminary intake disclaimer letter clarifying that erroneous automated statements do not constitute coverage determinations under Texas Insurance Code §4101.

### 4.3. Erroneous Financial Transactions (Stripe)
* **The Constraint:** A captured credit card charge transfers money through cardholder banks and cannot be reversed by git rollback.
* **Compensatory Procedure:**
  1. Identify all affected `charge_id` references from Stripe webhook logs.
  2. Execute automated refund issuance via the Stripe API:
     ```powershell
     node scripts/stripe_emergency_refund.js --batch-file "affected_charges.json" --reason "duplicate"
     ```
  3. Send an automated email / SMS receipt confirming the 100% full refund and apology.
  4. Write an immutable ledger credit entry balancing the accounting records.

### 4.4. External CRM & System-of-Record Mutations
* **The Constraint:** Erroneous customer records, policy updates, or claims created in third-party carrier TPAs (Mitchell, CCC, Guidewire).
* **Compensatory Procedure:**
  1. Do NOT delete rows directly, which violates regulatory audit trail laws.
  2. Submit compensating reversal updates: mark records with status `VOID_ADMINISTRATIVE_ERROR` or submit offsetting ledger transactions.
  3. Transmit a formal amendment bundle to carrier adjusters citing the incident ID.

---

## 5. Rollback Verification & Health Confirmation Protocol

A rollback is NOT complete until all 4 verification gates pass:

1. **Gate 1: Infrastructure Liveness**
   - Cloud Run, PM2, and Vercel return HTTP 200 on all `/health` endpoints.
2. **Gate 2: Cryptographic Configuration Integrity**
   - `node scripts/test_env_config.js` exits with code 0.
   - Zero syntax errors across working tree (`node --check`).
3. **Gate 3: Telephony Carrier Connectivity**
   - End-to-end inbound voice call placed to +1-469-916-6767 connects successfully.
   - Outbound test SMS completes and delivers to test carrier handset.
4. **Gate 4: Audit & State Consistency**
   - Event log integrity verified via `verify_audit_chain.js`.
   - Incident timeline and executed rollback steps recorded in `DHV CORP/data/forensics/ROLLBACK_LOG.jsonl`.

---

## 6. Document Authority & Review

- **Author:** Security & Operational Resilience Lead
- **Task ID:** `OMNI-SEC-019`
- **Canonical Location:** `DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/docs/runbooks/ROLLBACK.md`
- **Status:** APPROVED & ACTIVE
- **Mandatory Drill Cadence:** Simulated rollback drill executed quarterly across staging and preview environments.
