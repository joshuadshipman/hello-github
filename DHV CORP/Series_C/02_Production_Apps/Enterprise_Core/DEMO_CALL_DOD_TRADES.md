# Trades Sales Demo — Definition of Done (DoD) & Core Pillars
=============================================================================
This document defines the production standard, architecture, and Definition of Done (DoD) 
for the interactive sales demo lines serving Trades Specialists (Plumbing, HVAC, Roofing).
Authoritative SOT: `VOICE_ROUTING_SOT.json` and `deployed_personas.json`.

---

## 1. Specialist DIDs & Persona Infrastructure

Each Trades Specialist operates on a dedicated Direct Inward Dialing (DID) number provisioned
via Cloud Run (`angel-voice-server`) with 24/7 keep-warm service per T1.24.

| Vertical | Dedicated DID | Primary TTS Voice | Bilingual Spanish Voice | Service Mode |
| :--- | :--- | :--- | :--- | :--- |
| **Plumbing Specialist** | `+17543342877` | Polly.Joanna-Neural | Polly.Lupe-Neural | Bundled Trade Intake & Dispatch |
| **HVAC Specialist** | `+17542917994` | Polly.Joanna-Neural | Polly.Lupe-Neural | Bundled Trade Intake & Dispatch |
| **Roofing Specialist** | `+18444166167` | Polly.Joanna-Neural | Polly.Lupe-Neural | Bundled Trade Intake & Dispatch |
| **Claims Demo (Reference)**| `+14699166767` | Polly.Joanna-Neural | Polly.Lupe-Neural | Frozen Production FNOL Line |
| **COS Hermes (Internal)** | `+19723099156` | Polly.Matthew-Neural | Polly.Pedro-Neural | Executive Operations Line |

---

## 2. Core Pillars (TR-D1 to TR-D9)

### TR-D1: Direct Welcome & Synthetic Disclosure
*   **Greeting Duration**: Under 12 seconds total introductory speech.
*   **Synthetic Disclosure**: Must explicitly inform the caller upfront that the system is an interactive demonstration powered by synthetic data.
*   **Verbatim Contract**:
    > *"Welcome to the Agent Angel [Vertical] Specialist sales demo. This line runs on synthetic data. May I have your name and role?"*
*   **Edge Case**: Callers interrupting before completion must have the synthetic disclosure logged as acknowledged in session metadata.

### TR-D2: Barge-In & Silence Protection
*   **Barge-In Enabled**: User speech must immediately truncate TTS playback with sub-200ms audio cancellation.
*   **Turn 0 Silence Protection**: If the caller remains silent after the initial greeting, the engine re-prompts once with a brief 3-second audio prompt (*"Are you there? Which trade business are you calling from today?"*) without replaying the full 12-second greeting.
*   **ASR Confidence Floor**: Utterances below 0.65 acoustic confidence trigger a conversational clarify prompt rather than slot ingestion.

### TR-D3: Bilingual Spanish Parity
*   **Voice Engine**: Neural Spanish voices (`Polly.Lupe-Neural` / `Polly.Pedro-Neural`). Generic robotic synthesizers or English-accented voices are strictly prohibited.
*   **Linguistic Register**: Formal Latin American *usted*-register Spanish across all prompts and confirmation turns.
*   **Zero Code-Switching Slop**: Mid-sentence language switching between Spanish and English is banned. When language preference is selected, all follow-ups remain in that language unless caller explicitly requests a change.

### TR-D4: Pain-Point Custom Branching
*   **Role Classification**: Bot parses caller into one of three primary personas:
    1.  *Owner / General Contractor*
    2.  *Operations Manager / General Manager*
    3.  *Dispatcher / Office Manager*
*   **Adaptive Pitch Paths**:
    *   **Missed Calls / After-Hours**: Focus on 24/7 emergency dispatch, zero hold times, and capturing midnight pipe bursts or AC outages.
    *   **Dispatch Delay**: Focus on instant automated lead routing, geolocation-based technician assignment, and customer ETA text alerts.
    *   **Scheduling Errors / Double-Booking**: Focus on calendar reconciliation and live two-way synchronization with trade management software.

### TR-D5: Role & Name Validation
*   **Filler Stripping**: Natural language extraction cleanses conversational filler (e.g., *"Hi there, my name is John Smith"* -> `"John Smith"`, *"I am the head dispatcher"* -> `"Dispatcher"`).
*   **Junk Rejection**: Single affirmative/negative tokens (*"yes"*, *"no"*, *"maybe"*, *"hello"*, *"who are you"*) are rejected for name and role slots and trigger a gentle re-ask.
*   **Length & Character Guard**: Names must be between 2 and 60 alphabetic characters; roles must map to a valid trade organization title.

### TR-D6: Integration Demo (CRM Systems)
*   **Field Service Software Sync**: The bot specifically explains and demonstrates integration hooks with top trade platforms:
    *   **Jobber**: Real-time client record and request creation.
    *   **ServiceTitan**: Capacity-aware job scheduling and technician dispatch tag.
    *   **Housecall Pro**: Instant estimate draft creation and customer notification.
*   **Zero Manual Re-Keying**: Emphasizes that customer contact info, job address, and equipment symptoms sync directly into the CRM work order.

### TR-D7: Tier B Offer Presentation (OFFER-TIER-TEST-01)
*   **Pricing Terms**:
    *   First month free pilot period.
    *   Credit card on file required for auto-activation post-trial.
    *   100% money-back satisfaction guarantee during the 30-day evaluation window.
    *   No upfront payment or onboarding fees charged during trial.
*   **Risk Reversal Language**: *"You test the AI on your real overflow calls for 30 days risk-free. If it doesn't save your dispatch team hours in week one, you pay nothing."*

### TR-D8: Follow-up & Email Validation
*   **Email Format Enforcement**: Captured email addresses must conform to RFC 5322 syntax, requiring valid `@` symbol, domain name, and verified Top-Level Domain (TLD).
*   **Spelling Clarification**: Phonetic spelling confirmation protocol for domain names (e.g., *"Was that smith at abc plumbing dot com?"*).
*   **Immediate Re-Prompt**: Invalid email structures trigger an instantaneous conversational reprompt with guidance.

### TR-D9: Slot Integrity & Anti-Contamination
*   **Contamination Isolation**: Unrelated narrative or environmental chatter (e.g., *"sorry my dog is barking"*, *"let me check the truck"*) must never leak into name, company, or email fields.
*   **State Machine Boundaries**: Extracted slot values are committed to the call session state only upon positive confirmation or high-confidence (>0.85) semantic parsing.

---

## 3. Enhanced Operational & Resilience Pillars (TR-D10 to TR-D15)

### TR-D10: Latency & Keep-Warm SLA
*   **Sub-1200ms Turn Latency**: End-to-end latency from caller speech endpoint detection to first audio packet playout must remain strictly under 1,200 ms.
*   **Polly Phrase Pre-Caching**: Standard static greetings, disclaimer strings, and common reprompts are pre-rendered into `.wav`/`.mp3` buffers in memory to eliminate round-trip synthesis lag.
*   **Always-Warm Fleet**: Cloud Run instances maintain a minimum instance count (`min-instances=1`) to prevent cold-boot delays during incoming sales inquiries per T1.24.

### TR-D11: Unattended Emergency & After-Hours Escalation
*   **Emergency Hazard Classification**: Automated detection of critical physical risks (gas leak smell, active indoor sewer backup, burst main water line, furnace failure in sub-zero conditions).
*   **Fail-Safe Dispatch**: Upon detecting severe hazard keywords, the bot immediately executes a warm transfer to the emergency on-call technician line or triggers emergency SMS broadcast if line is busy.

### TR-D12: TCPA, Recording Consent & Privacy Wall
*   **Two-Party Consent Disclosure**: Where legally mandated, greeting or pre-roll confirms: *"This call may be recorded for quality assurance and training."*
*   **Opt-Out Immediate Action**: If the caller commands *"Stop recording"* or *"Do not record this"*, recording is instantly suppressed for the remainder of the session.
*   **Series Z Isolation**: Caller PII is encrypted at rest and isolated from public repositories, adhering to internal privacy boundaries.

### TR-D13: Anti-Slop & Persuasion Boundaries (T1.29)
*   **Ethical Persuasion**: All demo scripts strictly comply with Law T1.29. Coercive covert influence, deviance-escalation traps, and high-pressure manipulation tactics are banned.
*   **Tone & Register**: Helpful, direct, informative, professional, and transparent. The AI presents verifiable ROI metrics without fabricated claims.

### TR-D14: Multi-Turn Error Recovery & Circuit Breakers
*   **Max-3 Reprompt Circuit Breaker**: If three consecutive speech turns fail recognition or slot parsing, the bot executes a graceful fail-soft exit:
    > *"I want to make sure we don't take up your time. Let me send a quick overview and booking link directly to your mobile number. Thank you for testing Agent Angel."*
*   **Acoustic Noise Filtering**: System rejects background machinery noise, pneumatic drills, and traffic hum from contaminating the speech recognizer.

### TR-D15: Deterministic Post-Call Webhook & Schema Delivery
*   **Payload Schema**: At call termination, the system dispatches an atomic JSON payload to the CRM webhook:
    ```json
    {
      "event": "trades_demo_completed",
      "timestamp": "2026-10-19T23:00:00.000Z",
      "did": "+17543342877",
      "vertical": "plumbing",
      "caller_name": "Marcus Vance",
      "caller_role": "Owner",
      "caller_phone": "+19725550199",
      "caller_email": "marcus@vanceplumbingtx.com",
      "primary_pain": "missed_calls",
      "crm_target": "Jobber",
      "trial_accepted": true,
      "audio_latency_avg_ms": 780,
      "idempotency_key": "democall_7543342877_1792419200"
    }
    ```
*   **Idempotency & Retry**: Webhook delivery uses exponential backoff (1s, 2s, 4s) with HMAC signature header for tamper-proof ingestion.

---

## 4. Verification & Audit Acceptance Matrix

| Check ID | Pillar | DoD Validation Requirement | Automated Test Function |
| :--- | :--- | :--- | :--- |
| **VAL-01** | TR-D1 | Greeting < 12s, synthetic demo notice present | `checkDirectWelcomeSyntheticDisclosure()` |
| **VAL-02** | TR-D2 | Barge-in enabled, turn 0 silence recovery | `checkBargeInSilenceProtection()` |
| **VAL-03** | TR-D3 | LatAm Spanish neural voice, zero slop | `checkBilingualSpanishParity()` |
| **VAL-04** | TR-D4 | Roles: Owner/Manager/Dispatcher; Pains: Missed Calls/Delay/Scheduling | `checkPainPointCustomBranching()` |
| **VAL-05** | TR-D5 | Name & role filler removal, junk token filter | `checkRoleNameValidation()` |
| **VAL-06** | TR-D6 | Integrations with Jobber, ServiceTitan, Housecall Pro | `checkIntegrationDemoCRM()` |
| **VAL-07** | TR-D7 | Tier B 1st month free, CC-on-file, 100% refund | `checkTierBOfferPresentation()` |
| **VAL-08** | TR-D8 | Email syntax validation (@ and domain) | `checkEmailValidation()` |
| **VAL-09** | TR-D9 | Slot integrity & cross-talk isolation | `checkSlotIntegrity()` |
| **VAL-10** | TR-D10 | Sub-1200ms latency & keep-warm SLA | `checkLatencyKeepWarmSLA()` |
| **VAL-11** | TR-D11 | Hazard classification & after-hours transfer | `checkEmergencyEscalation()` |
| **VAL-12** | TR-D12 | Recording disclosure & opt-out compliance | `checkRecordingCompliance()` |
| **VAL-13** | TR-D13 | T1.29 persuasion boundary compliance | `checkPersuasionBoundaries()` |
| **VAL-14** | TR-D14 | 3-reprompt circuit breaker & noise rejection | `checkErrorRecoveryCircuitBreaker()` |
| **VAL-15** | TR-D15 | Webhook JSON schema & idempotency contract | `checkWebhookSchemaDelivery()` |
| **VAL-16** | DIDs | Dedicated DIDs for Plumbing, HVAC, Roofing | `checkDedicatedDIDs()` |
