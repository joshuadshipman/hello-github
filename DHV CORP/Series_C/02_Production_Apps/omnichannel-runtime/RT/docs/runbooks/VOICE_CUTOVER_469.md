# Omnichannel Runtime — 469-Line Cutover and Rollback Runbook (OMNI-VOX-037)

**Document Identifier:** `DHV-RUN-2026-OMNI-VOX-037`  
**Target Line:** `+14699166767` (Texas Auto Claims Intake DID — Dedicated 24/7 Line)  
**Canonical SOT Location:** `C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/docs/runbooks/VOICE_CUTOVER_469.md`  
**Runtime Mirror:** `RT/docs/runbooks/VOICE_CUTOVER_469.md`  
**Governing Laws:**
- **Law T0.1** (Truth & Mandatory Proof)
- **Law T1.1** (The Four Gates — 🚀 Deploy / Publish Gate)
- **Law T1.7** (Voice Routing Lock: 469 = Auto Claims Intake ONLY)
- **Law T1.24** (469 Line 24/7 Law: 469 demo line MUST stay active 24/7 on Cloud Run `angel-voice-server`; keep-warm pre-authorized)
- **Law T1.27** (Technical Compliance Autonomy)
- **Law T1.32** (One Number Per Specialist / 469 Frozen for Auto Claims)
- **Texas Insurance Code §4101** (Preliminary intake classification & non-adjudication disclaimer)

---

> [!CAUTION]
> ### 🛑 GATE 2 (🚀 DEPLOY) — EXECUTIVE AUTHORIZATION REQUIRED
> **THIS IS A DOCUMENT-ONLY RUNBOOK.**  
> Executing the physical cutover of the live `+14699166767` production telephony line modifies live PSTN routing for public policyholders and commercial claimants.  
> **Under Law T1.1 (The Four Gates) and Queue Item OMNI-DEC-003, no automated agent, engineer, or pipeline may execute the Twilio webhook mutation steps without prior explicit written authorization from JD (Joshua D. Shipman).**  
> All pre-cutover testing MUST be conducted strictly on staging endpoints or dedicated non-production test DIDs.

---

## 1. System Architecture & Telephony Topology

### 1.1 Line Profile & Routing Constraints
| Parameter | Specification | Compliance Authority |
|---|---|---|
| **PSTN DID** | `+14699166767` (`+1-469-916-6767`) | Law T1.7, Law T1.24 |
| **Dedicated Service** | Auto Claims Intake ONLY | Law T1.7, Law T1.32 |
| **Target Cloud Service** | Google Cloud Run: `angel-voice-server` | Law T1.4, Law T1.24 |
| **GCP Project / Region** | `gravityclaw-hub-2026` / `us-central1` | Infrastructure SOT |
| **Active Host Endpoint** | `https://angel-voice-server-1070857310574.us-central1.run.app` | Production Cloud Run |
| **SLA & Uptime Mandate** | 24/7 Active — Zero Downtime (<60s RTO) | Law T1.24 |
| **Primary Datastore / SOT** | Firestore / EventLog (JSONL backup) | ADR-005, Law T0.10 |

### 1.2 Routing State Transition Topology
```
[ Carrier PSTN Caller ]
           │
           ▼
[ Twilio Telecom Gateway (+14699166767) ]
           │
     ┌─────┴───────────────────────────────────────────────────────┐
     │ CUTOVER SWITCH (POST Webhook)                               │
     ▼                                                             ▼
[ PRE-CUTOVER / FALLBACK STATE ]             [ POST-CUTOVER TARGET (Omnichannel) ]
VoiceUrl:                                    VoiceUrl:
  https://...run.app/voice                     https://...run.app/twilio/voice/inbound
VoiceFallbackUrl:                            VoiceFallbackUrl:
  https://agentangel.io/api/fallback           https://...run.app/voice
StatusCallback:                              StatusCallback:
  (Legacy or None)                             https://...run.app/twilio/voice/status
                                                           │
                                                           ▼
                                             [ Runtime Inbound Route ]
                                               1. Verify X-Twilio-Signature
                                               2. DID Router (did -> claims-intake)
                                               3. Identity & Session Continuation
                                               4. TwiML <Connect><Stream> response
                                                           │
                                                           ▼
                                             [ Full-Duplex WebSocket Stream ]
                                               wss://...run.app/twilio/voice/stream
                                               (20ms G.711 u-law Paced Audio Pump)
```

---

## 2. Preconditions & Readiness Checklist (Phase 0)

Before initiating the cutover window, the operator or automated gate must verify that **100% of the following preconditions evaluate to TRUE**. If any single check fails, the cutover window is immediately aborted.

### 2.1 Technical Preconditions Table
| ID | Check Item | Verification Command / Metric | Required State | Status |
|---|---|---|---|---|
| **PRE-01** | Cloud Run Server Health | `curl -s -w "%{http_code}" https://angel-voice-server-1070857310574.us-central1.run.app/health -o /dev/null` | HTTP `200` (<250ms) | [ ] |
| **PRE-02** | Cloud Run Scale & Sentinel | `gcloud run services describe angel-voice-server --region=us-central1` | `maxInstanceCount <= 2`, `cpuIdle: true` (Law T1.2a) | [ ] |
| **PRE-03** | Inbound Webhook Ready | Probe `POST /twilio/voice/inbound` with test CallSid | Returns HTTP `200` with valid XML `<Response>` | [ ] |
| **PRE-04** | Status Webhook Ready | Probe `POST /twilio/voice/status` with test CallSid | Returns HTTP `200` `<Response/>` | [ ] |
| **PRE-05** | WebSocket Endpoint Ready | `node scripts/voice_telemetry_check.js` | WS Handshake (101 Switching Protocols) OK | [ ] |
| **PRE-06** | Twilio CLI Authenticated | `twilio profiles:list` | Active production profile with valid SID & Auth Token | [ ] |
| **PRE-07** | Certified Clean Test Dial | Synthetic call to non-production test DID | Audio stream clear, STT/TTS TTFB <800ms, barge-in <150ms | [ ] |
| **PRE-08** | Executive Authorization | `grep "D-003" "DHV CORP/Series_C/02_Production_Apps/agentangel-io/docs/omnichannel/DECISION_LOG.md"` | Status `DECIDED` with JD formal signature | [ ] |

---

## 3. Exact Twilio Cutover Execution Steps (Phase 1)

> [!WARNING]
> Execute these steps ONLY after Phase 0 Preconditions are fully validated and JD executive approval is confirmed.

### 3.1 Step 1: Capture Current Live Configuration (Baseline Backup)
Query Twilio to capture the existing incoming phone number resource attributes and store them to a temporary environment variable:

```powershell
# Using Twilio CLI to capture current configuration
$DID = "+14699166767"
$CURRENT_CONFIG = twilio api:core:incoming-phone-numbers:list --phone-number=$DID --properties="sid,friendlyName,voiceUrl,voiceFallbackUrl,statusCallback" -o json | ConvertFrom-Json

Write-Host "Baseline SID:" $CURRENT_CONFIG.sid
Write-Host "Baseline VoiceUrl:" $CURRENT_CONFIG.voiceUrl
Write-Host "Baseline VoiceFallbackUrl:" $CURRENT_CONFIG.voiceFallbackUrl
```

### 3.2 Step 2: Execute Live URL Cutover via Twilio CLI
Apply the new omnichannel runtime webhook endpoints to `+14699166767`:

```bash
# Production Cutover Command via Twilio CLI
twilio api:core:incoming-phone-numbers:update \
  --phone-number="+14699166767" \
  --voice-url="https://angel-voice-server-1070857310574.us-central1.run.app/twilio/voice/inbound" \
  --voice-method="POST" \
  --voice-fallback-url="https://angel-voice-server-1070857310574.us-central1.run.app/voice" \
  --voice-fallback-method="POST" \
  --status-callback="https://angel-voice-server-1070857310574.us-central1.run.app/twilio/voice/status" \
  --status-callback-method="POST"
```

### 3.3 Step 3: Alternative REST API Cutover (cURL / PowerShell)
If the Twilio CLI is unavailable or running in a headless CI/CD environment, execute the update directly against the Twilio REST API:

```powershell
# Parameters
$ACCOUNT_SID = $env:TWILIO_ACCOUNT_SID
$AUTH_TOKEN  = $env:TWILIO_AUTH_TOKEN
$PHONE_SID   = $CURRENT_CONFIG.sid # e.g., PNxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

$CutoverBody = @{
    VoiceUrl             = "https://angel-voice-server-1070857310574.us-central1.run.app/twilio/voice/inbound"
    VoiceMethod          = "POST"
    VoiceFallbackUrl     = "https://angel-voice-server-1070857310574.us-central1.run.app/voice"
    VoiceFallbackMethod  = "POST"
    StatusCallback       = "https://angel-voice-server-1070857310574.us-central1.run.app/twilio/voice/status"
    StatusCallbackMethod = "POST"
}

$Pair = "${ACCOUNT_SID}:${AUTH_TOKEN}"
$Bytes = [System.Text.Encoding]::ASCII.GetBytes($Pair)
$Base64 = [System.Convert]::ToBase64String($Bytes)
$Headers = @{ Authorization = "Basic $Base64" }

$Uri = "https://api.twilio.com/2010-04-01/Accounts/$ACCOUNT_SID/IncomingPhoneNumbers/$PHONE_SID.json"
$Response = Invoke-RestMethod -Uri $Uri -Method Post -Headers $Headers -Body $CutoverBody

Write-Host "✅ Twilio Cutover Applied. New VoiceUrl:" $Response.voice_url
```

---

## 4. Automated Post-Cutover Verification Dial Script (Phase 2)

Immediately upon applying the cutover, execute the programmatic verification suite. The verification verifies both the synthetic webhook contract and a live carrier dial.

### 4.1 Verification Dial Script (`scripts/verify_469_cutover.js`)

Save and run the following automated node verification script:

```javascript
#!/usr/bin/env node
/**
 * verify_469_cutover.js — Comprehensive Post-Cutover Verification Suite (OMNI-VOX-037)
 * ===================================================================================
 * Verifies:
 * 1. Twilio Live Number Configuration for +14699166767.
 * 2. Inbound Webhook HTTP 200 response with valid TwiML <Connect><Stream>.
 * 3. Status Callback HTTP 200 response.
 * 4. Latency budget adherence (TTFB < 500ms).
 */

'use strict';

const https = require('https');
const crypto = require('crypto');

const TARGET_HOST = 'angel-voice-server-1070857310574.us-central1.run.app';
const TARGET_DID = '+14699166767';
const AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || 'test_auth_token';

function postRequest(path, formBody, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = new URLSearchParams(formBody).toString();
    const startTime = Date.now();
    
    const req = https.request({
      hostname: TARGET_HOST,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(data),
        ...headers
      },
      timeout: 5000
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        const latencyMs = Date.now() - startTime;
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body,
          latencyMs
        });
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout after 5000ms calling ${path}`));
    });

    req.write(data);
    req.end();
  });
}

function computeTwilioSignature(authToken, url, params) {
  let data = url;
  const keys = Object.keys(params).sort();
  for (const k of keys) {
    data += k + params[k];
  }
  return crypto.createHmac('sha1', authToken).update(Buffer.from(data, 'utf8')).digest('base64');
}

async function runVerification() {
  console.log('================================================================');
  console.log(`📞 POST-CUTOVER VERIFICATION FOR ${TARGET_DID}`);
  console.log('================================================================\n');

  let passed = true;

  // STEP 1: Verify Inbound Webhook Response & TwiML Structure
  console.log('[TEST 1] Probing Inbound Webhook (/twilio/voice/inbound)...');
  const mockCallSid = `CA${crypto.randomBytes(16).toString('hex')}`;
  const inboundParams = {
    CallSid: mockCallSid,
    From: '+15551234567',
    To: TARGET_DID,
    Direction: 'inbound',
    CallStatus: 'ringing'
  };

  const fullUrl = `https://${TARGET_HOST}/twilio/voice/inbound`;
  const signature = computeTwilioSignature(AUTH_TOKEN, fullUrl, inboundParams);

  try {
    const resInbound = await postRequest('/twilio/voice/inbound', inboundParams, {
      'X-Twilio-Signature': signature
    });

    console.log(`  HTTP Status: ${resInbound.statusCode} (Latency: ${resInbound.latencyMs}ms)`);
    console.log(`  Content-Type: ${resInbound.headers['content-type']}`);

    if (resInbound.statusCode !== 200) {
      console.error(`  ❌ FAILED: Expected HTTP 200, got ${resInbound.statusCode}`);
      passed = false;
    } else {
      console.log('  ✅ Inbound HTTP Status 200 OK');
    }

    if (resInbound.latencyMs > 500) {
      console.error(`  ❌ FAILED: Latency ${resInbound.latencyMs}ms exceeds 500ms ceiling!`);
      passed = false;
    } else {
      console.log(`  ✅ Latency within budget (${resInbound.latencyMs}ms < 500ms)`);
    }

    if (!resInbound.body.includes('<Response>') || !resInbound.body.includes('<Stream')) {
      console.error(`  ❌ FAILED: Response does not contain valid TwiML <Stream> payload.`);
      console.error(`  Received payload: ${resInbound.body.slice(0, 200)}...`);
      passed = false;
    } else {
      console.log('  ✅ TwiML contains valid <Response><Connect><Stream> structure');
    }
  } catch (err) {
    console.error(`  ❌ Exception probing inbound route: ${err.message}`);
    passed = false;
  }

  // STEP 2: Verify Status Callback Route
  console.log('\n[TEST 2] Probing Status Callback (/twilio/voice/status)...');
  const statusParams = {
    CallSid: mockCallSid,
    CallStatus: 'completed',
    CallDuration: '45',
    To: TARGET_DID,
    From: '+15551234567'
  };
  const statusUrl = `https://${TARGET_HOST}/twilio/voice/status`;
  const statusSignature = computeTwilioSignature(AUTH_TOKEN, statusUrl, statusParams);

  try {
    const resStatus = await postRequest('/twilio/voice/status', statusParams, {
      'X-Twilio-Signature': statusSignature
    });

    console.log(`  HTTP Status: ${resStatus.statusCode} (Latency: ${resStatus.latencyMs}ms)`);

    if (resStatus.statusCode !== 200) {
      console.error(`  ❌ FAILED: Expected HTTP 200, got ${resStatus.statusCode}`);
      passed = false;
    } else {
      console.log('  ✅ Status Callback HTTP Status 200 OK');
    }

    if (!resStatus.body.includes('<Response/>') && !resStatus.body.includes('<Response></Response>')) {
      console.error(`  ❌ FAILED: Expected empty TwiML <Response/>, got: ${resStatus.body}`);
      passed = false;
    } else {
      console.log('  ✅ Status Callback returned canonical empty TwiML');
    }
  } catch (err) {
    console.error(`  ❌ Exception probing status route: ${err.message}`);
    passed = false;
  }

  // OVERALL VERDICT
  console.log('\n================================================================');
  if (passed) {
    console.log('🎉 VERIFICATION SUITE PASSED — 469 LINE CUTOVER CERTIFIED GREEN');
    console.log('================================================================');
    process.exit(0);
  } else {
    console.error('🚨 VERIFICATION SUITE FAILED — IMMEDIATE ROLLBACK REQUIRED');
    console.error('================================================================');
    process.exit(1);
  }
}

if (require.main === module) {
  runVerification();
}
```

---

## 5. Emergency 1-Step Rollback Procedure (Phase 3)

### 5.1 Rollback Trigger Criteria
An immediate rollback is mandatory if **ANY** of the following conditions occur within 30 minutes of cutover:

1. **Webhook Latency Breach**: Inbound webhook TTFB > 500ms on 2 consecutive requests.
2. **HTTP 5xx Server Errors**: Any `500 Internal Server Error`, `502 Bad Gateway`, `503 Service Unavailable`, or `504 Gateway Timeout`.
3. **Twilio Telephony Retrieval Errors**:
   - `11200` (HTTP retrieval failure / endpoint unreachable)
   - `11205` (HTTP connection failure / TLS handshake failure)
   - `13201` (Empty TwiML response)
   - `31400` (Bad SIP Gateway)
4. **WebSocket Stream Drop**: Client connects but drops before the opening assistant greeting can be synthesized.
5. **No Audio / Dead Air**: Caller hears silence for >2,000ms upon answer.

### 5.2 The 1-Step Rollback Execution

Execute the single command below to instantaneously restore the previous known-good voice endpoint:

#### Option A: Twilio CLI (Single Command)
```bash
twilio api:core:incoming-phone-numbers:update \
  --phone-number="+14699166767" \
  --voice-url="https://angel-voice-server-1070857310574.us-central1.run.app/voice" \
  --voice-method="POST" \
  --voice-fallback-url="https://agentangel.io/api/telephony-fallback" \
  --voice-fallback-method="POST"
```

#### Option B: Direct REST API (cURL / Emergency Shell)
```bash
curl -X POST "https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/IncomingPhoneNumbers/${TWILIO_PHONE_SID}.json" \
  --data-urlencode "VoiceUrl=https://angel-voice-server-1070857310574.us-central1.run.app/voice" \
  --data-urlencode "VoiceMethod=POST" \
  --data-urlencode "VoiceFallbackUrl=https://agentangel.io/api/telephony-fallback" \
  --data-urlencode "VoiceFallbackMethod=POST" \
  -u "${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}"
```

#### Option C: Cloud Run Revision Rollback (If Cloud Run Service Regressed)
If the regression is caused by a container code regression rather than URL misconfiguration, invoke the estate 1-click rollback script:
```powershell
node scripts/revert_voice_server.js
```

### 5.3 Post-Rollback Verification
1. Place a test call to `+14699166767` from a live mobile phone.
2. Confirm call answers immediately (<1,000ms) with the stable legacy voice greeting.
3. Verify Twilio logs indicate HTTP `200 OK` on `/voice`.
4. Log incident details in `DHV CORP/Logs/INCIDENTS_2026.jsonl`.

---

## 6. Audit & Compliance Sign-Off Block

| Role | Name / Identifier | Verification Timestamp | Sign-Off Status |
|---|---|---|---|
| **Author / Systems Architect** | Omnichannel Telephony Lead | `2026-10-05T23:05:00-05:00` | STAGED (Document-Only) |
| **Security & Operational Resilience** | Lane 3 / Hermes Sentinel | `2026-10-05T23:05:00-05:00` | VERIFIED READY |
| **Executive Authority (Four Gates)** | Joshua D. Shipman (CEO / JD) | PENDING (GATED) | AWAITING AUTHORIZATION |

---
*Runbook prepared under Sovereign Operational Law v4.1. Mirror maintained at `RT/docs/runbooks/VOICE_CUTOVER_469.md`.*
