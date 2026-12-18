# AgentAngel Omnichannel — Current-State Audit

- Produced by: Fable 5.1 (PLAN ONLY — no implementation file was changed)
- Repository: DHVFULL, commit `13238d66c89b58f5b533f99231b4c13a0fd98385` (`dhvfull/main`, 2026-09-29)
- Audit date: 2026-10-01
- Companion documents: `FABLE_5_1_PLAN.md`, `TARGET_ARCHITECTURE.md`, `DEPENDENCY_GRAPH.md`, `DECISION_LOG.md` (same folder)

## How to read this document

**Evidence order.** Each capability was judged from, in order: (1) executable runtime code, (2) automated tests, (3) persistence or external-system integration, (4) deployment configuration, (5) documentation, (6) marketing copy. Documentation and marketing copy were never accepted as proof that something works.

**What "repository evidence" can and cannot show.** This audit read tracked files only. It did not call any live service, did not read any real `.env` file, and did not inspect Twilio, Cloud Run or Vercel. Where the repository cannot settle a question, the item is listed under *Unknowns* rather than guessed. No capability below is classified `PRODUCTION_PROVEN`: nothing in the tracked tree contains a production receipt that ties a tracked source file to a running deployment (see finding 1).

**Classification vocabulary** (exactly one per capability):
`PRODUCTION_PROVEN` · `IMPLEMENTED_UNVERIFIED` · `PARTIAL` · `SIMULATED` · `DOCUMENTED_ONLY` · `MISSING` · `BLOCKED_BY_CREDENTIALS` · `BLOCKED_BY_PRODUCT_DECISION`

**Path prefixes used in tables** (all relative to the repository root; note the space in `DHV CORP`):

| Prefix | Expands to |
|---|---|
| `APP/` | `DHV CORP/Series_C/02_Production_Apps/agentangel-io/` |
| `PA/` | `DHV CORP/Series_C/02_Production_Apps/` |
| `SHARED/` | `DHV CORP/_Shared/` |
| `AXI/` | `DHV CORP/Governance/FABLE5_RUN_2026-07-16/axirate_engine/` |
| `RT/` | `DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/` (proposed; does not exist yet) |

Task IDs (`OMNI-…`) refer to the `OMNICHANNEL_BUILD_QUEUE_V1` section of `APP/AI_FIX_QUEUE.md`.

---

## 1. Executive findings

1. **The repository cannot rebuild the live voice line.** Operator documentation (`PA/Enterprise_Core/VOICE_469_LINE_OPERATIONAL_SOT.md`) says the Cloud Run service `angel-voice-server` runs `PA/voice_webhook_server.js` + `PA/claims_intake_engine.js`. No tracked Dockerfile, deploy script or package manifest builds those files, and a tracked probe (`SHARED/truth/probes/voice_post_probe.js`) describes session storage that matches a different engine. Which code is live cannot be established from the tree.
2. **There is no shared conversation runtime.** Voice, SMS and chat are separate programs with separate state: an in-memory `Map` (`PA/voice_webhook_server.js:25`), a local SQLite file (LeadRecall), a browser-only script (the site widget). Nothing links a caller, a texter and a chat visitor to one customer or one conversation.
3. **The website chat is a scripted simulation.** `APP/widget/demo_widget.js` (loaded by 40+ pages) contains zero network calls. `APP/assets/webchat_widget.js` answers by keyword match inside `setTimeout`. The only LLM chat handler, `APP/api/chat.js`, is not called by any live page and depends on a package that `APP/package.json` does not declare.
4. **A Media Streams voice bridge exists but is proven only offline.** `PA/FNOL_Voice_Bridge/fnol_bridge.js` implements a Twilio Media Streams WebSocket with streaming STT, barge-in via `clear`, signature and stream-token checks (when configured) and a compliance guardrail. The only run evidence is the DRY harness (`local_harness.js`, logs `bridge_qa.out`). The engine documented as live uses per-turn `<Gather>` with regex slot filling and no LLM.
5. **The only customer SMS stack is LeadRecall, and it is single-tenant.** `PA/LeadRecall/server.js` has a signed inbound webhook, STOP/HELP/START handling, quiet hours and an opt-out table. It has no delivery-status handling, no consent (opt-in) record, no message-id dedupe, no frequency caps, and falls back to dry-run without credentials. `APP/sms-opt-in.html` is a static page that stores nothing.
6. **Quality scores shown by the demo line are not audits.** `calculateAxiScore` starts at 92 (`PA/claims_intake_engine.js:463-464`; twin at `PA/voice_webhook_server.js:106`). The demo payload fills uncaptured fields with literals (`PA/voice_webhook_server.js:224`), sets `sms_link_sent: true` although no SMS is sent (`:250`), and writes `completeness: 100` (`:287`).
7. **A real, deterministic scoring engine exists offline.** `AXI/score_engine.mjs` scores transcripts against 13 rulepacks, attaches a verbatim evidence line to each rule, discards model quotes that are not in the transcript, and withholds a score when a language is not covered. `AXI/dv_audit.mjs` compares a transcript with claim notes. Nothing in the voice or site path calls either.
8. **No external action produces a durable receipt.** Status callbacks are no-ops or log lines; the Stripe-triggered "provisioning" and "dunning SMS" paths in `APP/server.js` only log; no CRM, calendar or email integration exists anywhere on the AgentAngel path.
9. **Tenant isolation exists only in two side components.** `PA/Specialist_UAT/_shared/specialist_auth.js` (per-container tenant token + roles) and `PA/ClaimStatus_Tracker/db.js` (a `tenant_id` column). The voice, SMS, chat and site handlers have no tenant concept.
10. **Security exposures need attention before any build work** (section 6): a tracked cloud service-account private key; hard-coded Twilio and Telegram tokens; an unsigned Stripe webhook; unauthenticated endpoints that return call transcripts, place outbound calls, send SMS, or set a global shutdown flag; lead PII reachable through static file serving; `.env` files copied into container images.
11. **There is no CI, no functional test runner for the site or the live engine, no tracing or error tracking, and no rollback procedure.** `APP/package.json` `test` is the npm placeholder. The checked-in sweep results are brand/visual gates, not functional tests.
12. **Reusable estate modules exist and should be wrapped, not forked:** per-recipient quiet hours (`SHARED/quiet_hours.js`), secret redaction (`SHARED/truth/redact.js`), secret scanning (`SHARED/secret_scan_gate.js`), a cost-aware LLM router (`SHARED/llm_router.js` + `SHARED/budget_guard.js`), A2P content validation, Spanish-parity rules, and the AXI rulepacks.

---

## 2. Repository map

| Area | Path | What it is (from code) | Deployment evidence |
|---|---|---|---|
| Marketing site + checkout | `APP/server.js` | Express: static files, Stripe checkout session, unsigned `/webhook`, lead intake mount | `APP/Dockerfile`, `APP/compose.yaml` (UAT, port 3006); `APP/.vercelignore` excludes `server.js` |
| Serverless handlers | `APP/api/chat.js`, `APP/api/lead-intake.js`, `APP/api/webhook-stripe.js` | Gemini chat, JSONL lead sink, Stripe webhook → SMS trigger | `APP/vercel.json` (`framework: null`); root `vercel.json` rewrites `/api/*` to `api/nexus.js` |
| Site chat widgets | `APP/widget/demo_widget.js`, `APP/assets/webchat_widget.js` | Client-side scripted simulators | Static assets |
| Lead capture client | `APP/assets/js/lead-capture.js` | Posts 29 vertical forms to `/api/lead-intake`; consent box on 7 pages | Static asset |
| Demo voice engine (documented as live) | `PA/voice_webhook_server.js`, `PA/claims_intake_engine.js` | Node `http` server; `<Gather>` + Polly; regex slots; file outputs | Documentation only; no tracked build or deploy file |
| Media Streams bridge | `PA/FNOL_Voice_Bridge/` | WebSocket bridge, STT/LLM/TTS behind one interface, DRY and LIVE modes | `Dockerfile` (port 8080); no deploy script; logs show DRY only |
| Hermes engine (two copies) | `PA/Enterprise_Core/Brains/HERMES_VOICE_ENGINE.js`, `PA/Enterprise_Core/HERMES_VOICE_ENGINE.js` | Express + Twilio SDK; `<Gather>` → LLM → Polly; outbound-call route | `PA/Docker_Silos/docker-compose.yml`; documentation says not on the live service |
| SMS product | `PA/LeadRecall/server.js`, `PA/LeadRecall/tcpa.js`, `PA/LeadRecall/d1/` | Missed-call text-back, TCPA gates, SQLite; D1 multi-customer engine (dry by default) | `PA/LeadRecall/Dockerfile`, `deploy_leadrecall.ps1` (Cloud Run) |
| Onboarding SMS trigger | `PA/config/sms_intake_trigger.js` | Post-payment intake SMS; Firestore write attempt | Required only by `APP/api/webhook-stripe.js` |
| Number provisioning | `PA/config/twilio_provision.js`, `APP/provision_number.js` | Buy number + set voice URL; sandbox/mock modes | None |
| Offline scoring | `AXI/score_engine.mjs`, `AXI/dv_audit.mjs`, `AXI/rulepacks/` | Deterministic rulepack scoring, Documented-vs-Heard | Local CLI / local dashboard |
| Claims tracker library | `PA/ClaimStatus_Tracker/` | Tenant-keyed claim status + SMS dry-run dispatcher | None (library + sealed test) |
| Tenant fleet | `PA/Specialist_UAT/` | ~30 per-vertical containers with tenant token auth | Compose files |
| White-label registry | `PA/white-label-platform/` | Tenant JSON schema + CLI registry | None |
| Local document Q&A | `PA/guardian-secure-ai/guardian.js` | Single-user retrieval CLI over local models | None |
| Shared estate modules | `SHARED/` | Gates, quiet hours, redaction, LLM router, i18n | Used by scripts and hooks |
| Ops dashboard function | `api/nexus.js` (repo root) | Token-protected ops API with several unprotected paths | Root `vercel.json` |

---

## 3. Capability inventory

Columns: **Class** = classification; **Evidence** = what the code shows; **Missing** = what production would still need; **Next** = queue task IDs.

### 3.1 Shared conversation runtime

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Organization / tenant isolation | PARTIAL | `PA/Specialist_UAT/_shared/specialist_auth.js` · `verifyToken`, `requireAuth`; `PA/ClaimStatus_Tracker/db.js` · `claims.tenant_id` | Tenant token + roles on UAT containers; `tenant_id` column in one library. Voice/SMS/chat/site have none | Tenant context on every read and write of one shared store | OMNI-FND-007, OMNI-FND-023, OMNI-SEC-021 |
| Customer identity | MISSING | — | No customer entity; LeadRecall keys rows by phone only | Tenant-scoped customer + identifiers | OMNI-FND-008, OMNI-FND-029 |
| Customer identifiers by channel | MISSING | — | None | Phone, email, chat-anonymous id with verification flags | OMNI-FND-008, OMNI-FND-028 |
| Conversations | MISSING | — | Voice state is per call; chat has none | Conversation record spanning sessions | OMNI-FND-009, OMNI-FND-030 |
| Channel sessions | PARTIAL | `PA/voice_webhook_server.js:25` · `activeSessions`; `PA/Enterprise_Core/Primary_Database_Core.js` · `session_memory` | Per-call state in memory or local SQLite | Durable session linked to a conversation | OMNI-FND-009, OMNI-VOX-020 |
| Normalized conversation events | MISSING | `SHARED/customers/interaction.schema.json` (corpus schema, not runtime) | An after-the-fact interaction schema exists for research ingestion only | Event envelope + type registry + payload schemas | OMNI-FND-010, OMNI-FND-018, OMNI-FND-019, OMNI-FND-027 |
| Messages and attachments | PARTIAL | `PA/LeadRecall/d1/engine.js` · `d1_messages`, `d1_media` | D1 stores message rows and media URLs (dry by default) | Message + attachment records with limits and scanning state | OMNI-FND-011, OMNI-SMS-012 |
| Workflow state | PARTIAL | `PA/claims_intake_engine.js` · `evaluateTurn`, `extractEntities` | Regex slot filling for 8 FNOL slots, in memory | Declarative workflow + confirmed-field tracking | OMNI-FND-012, OMNI-FND-033, OMNI-FND-034, OMNI-FND-035 |
| Action records | MISSING | — | None | Typed record per external action | OMNI-FND-013, OMNI-ACT-001, OMNI-ACT-002 |
| Action receipts | MISSING | `PA/LeadRecall/server.js:115` · `sms_events` (closest thing) | An SMS event ledger exists in one product; no receipt concept | Immutable success/failure receipt per attempt | OMNI-FND-013, OMNI-ACT-003 |
| Escalations | DOCUMENTED_ONLY | `SHARED/escalation_path_gate.js` (static linter) | Prompts promise human handoff; the gate exists because runtimes cannot perform it | Escalation service + reasons | OMNI-FND-014, OMNI-HND-004 |
| Human handoffs | MISSING | — | Only plain call forwarding in LeadRecall | Handoff package + queue | OMNI-HND-001, OMNI-HND-005 |
| Consent records | PARTIAL | `APP/api/lead-intake.js` · `buildLead` (`smsConsent`, `consentText`, `consentTextVersion`); `PA/LeadRecall/server.js:157` · `suppression` | Web consent captured into JSONL on 7 pages; opt-out table in LeadRecall; no opt-in record for SMS | Append-only consent ledger with evidence | OMNI-FND-015, OMNI-SMS-004, OMNI-SMS-025 |
| Prompt and agent versions | MISSING | `PA/FNOL_Voice_Bridge/Auto_Claims_FNOL_Prompt.md` (version in header text only) | Prompts are files loaded by path; no version or hash recorded at runtime | Versioned registry + agent versions | OMNI-FND-016, OMNI-FND-039, OMNI-ADM-001 |
| Model invocations | PARTIAL | `SHARED/llm_router.js` · `logLedger` | Provider, model, tokens, cost and latency are logged for router callers; voice and chat do not use the router | Per-conversation invocation record | OMNI-FND-038, OMNI-FND-040 |
| Evaluation runs | MISSING | — | No run record | Evaluation-run document + gate | OMNI-FND-017, OMNI-EVAL-005 |
| Audit events | MISSING | — | Console logs only | Hash-chained audit log | OMNI-FND-026, OMNI-SEC-024 |
| Cross-channel continuation | MISSING | — | None | Continuation lookup | OMNI-FND-031, OMNI-SMS-020, OMNI-CHAT-027, OMNI-CHAT-028 |
| Idempotent event processing | PARTIAL | `PA/LeadRecall/server.js:715` (payment upsert), `:273` (`INSERT OR IGNORE`) | Two database-level dedupes; no webhook or send idempotency | Idempotency store + keys | OMNI-FND-024, OMNI-SMS-002 |
| Correlation and causation IDs | MISSING | — | None | Correlation helper | OMNI-FND-025 |

### 3.2 Voice

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Inbound calling | IMPLEMENTED_UNVERIFIED | `PA/voice_webhook_server.js:441` (POST `/voice`); `PA/FNOL_Voice_Bridge/fnol_bridge.js:84` (POST `/voice/fnol`) | Two inbound handlers exist; the tree holds no test or build that ties either to production | Tenant routing, signature enforcement, durable session | OMNI-VOX-004, OMNI-VOX-006 |
| Outbound calling | PARTIAL | `PA/Enterprise_Core/Brains/HERMES_VOICE_ENGINE.js:511,527` · `initiateCallback`, POST `/voice/outbound` | `calls.create` behind an unauthenticated route; no consent, do-not-contact or quiet-hours gate | Gated, idempotent outbound | OMNI-VOX-025, OMNI-SEC-034 |
| Bidirectional Media Streams | IMPLEMENTED_UNVERIFIED | `PA/FNOL_Voice_Bridge/fnol_bridge.js:104-275` | Full protocol handling; exercised only by the DRY harness | Live verification, tenant binding | OMNI-VOX-008, OMNI-VOX-034, OMNI-VOX-036 |
| WebSocket authentication | PARTIAL | `PA/FNOL_Voice_Bridge/fnol_bridge.js:251-257` | Static shared token, checked only when `STREAM_AUTH_TOKEN` is set | Short-lived per-call token, always on | OMNI-VOX-005, OMNI-VOX-008 |
| Webhook signature validation (voice) | PARTIAL | `PA/FNOL_Voice_Bridge/fnol_bridge.js:70-79` · `twilioSignatureOk` | Correct HMAC check that returns true when env is unset; the demo engine and Hermes have none | Fail-closed shared middleware | OMNI-SEC-002, OMNI-SEC-031 |
| Streaming speech recognition | IMPLEMENTED_UNVERIFIED | `PA/FNOL_Voice_Bridge/pipeline.js:42-106` · `LiveSTT` | Google streaming recognizer, μ-law 8 kHz; LIVE mode never evidenced | Port + adapter + fallback | OMNI-VOX-009, OMNI-VOX-010 |
| Streaming or segmented speech generation | PARTIAL | `PA/FNOL_Voice_Bridge/pipeline.js:145-206` · `makeCartesiaTTS`, `makeTTS` | TTS returns one buffer per reply; the README describes sentence streaming that the code does not do | Sentence-segmented streaming | OMNI-VOX-011, OMNI-VOX-012, OMNI-VOX-013, OMNI-VOX-015 |
| Caller barge-in | IMPLEMENTED_UNVERIFIED | `PA/FNOL_Voice_Bridge/fnol_bridge.js:137-143,190-199` · `bargeIn` | Cancels playback and discards stale turns; DRY logs show it firing | Latency measurement, live proof | OMNI-VOX-014, OMNI-VOX-029 |
| Twilio clear-message support | IMPLEMENTED_UNVERIFIED | `PA/FNOL_Voice_Bridge/fnol_bridge.js:141` | Sends `{event:'clear'}`; DRY only | Same as above | OMNI-VOX-014 |
| DTMF | PARTIAL | `PA/voice_webhook_server.js:158` (`input="speech dtmf"`) | Used for language selection only; the bridge ignores `dtmf` events | Keypad collection | OMNI-VOX-016 |
| Silence and no-input recovery | PARTIAL | `PA/voice_webhook_server.js` · `silenceCount` handling | Three-strike hang-up with one reprompt in the Gather engine; none in the bridge | No-input monitor in the stream path | OMNI-VOX-017 |
| Critical-field read-back | PARTIAL | `PA/claims_intake_engine.js` (final summary read-back) | One summary at the end, then hang-up; no confirm/correct loop | Per-field read-back and confirmation | OMNI-VOX-018 |
| Warm transfer | DOCUMENTED_ONLY | `PA/voice_webhook_server.js:84` (label text only) | A pillar label; no `<Dial>` or conference code | Conference-based warm transfer | OMNI-VOX-022 |
| Cold transfer | PARTIAL | `PA/LeadRecall/server.js:517` · `twiml.dial` | Plain forward to one configured number in a different product | Allowlisted transfer in the runtime | OMNI-VOX-021 |
| Conference-based takeover | MISSING | — | None | Supervisor join/takeover | OMNI-VOX-023 |
| Transfer-failure recovery | MISSING | — | None | Dial-result handling | OMNI-VOX-024 |
| Voicemail detection | PARTIAL | `PA/Command_Center/voice_server.js:22` · `AnsweredBy` branch | One outbound hub branches on machine detection, then texts a marketing link with no consent gate | Machine handling without unsolicited SMS | OMNI-VOX-026 |
| Call-state persistence | PARTIAL | `PA/voice_webhook_server.js:25`; `PA/FNOL_Voice_Bridge/fnol_bridge.js:107` | Process memory; transcripts written to container disk | Durable snapshot + resume | OMNI-VOX-020 |
| Provider fallback | PARTIAL | `PA/Enterprise_Core/LLM_Failover_Router.js`; `SHARED/llm_router.js` | Model-level failover for LLM only; nothing for STT/TTS | Fallback chains | OMNI-VOX-028 |
| Circuit breakers | PARTIAL | `PA/Enterprise_Core/Primary_AI_Limiter.js` | A limiter/breaker around LLM calls in the Hermes stack | Breaker in the runtime | OMNI-VOX-027 |
| Latency telemetry | SIMULATED | `api/nexus.js:451-453` | Dashboard latency values are generated with `Math.random()`; no per-turn timing anywhere | Real instruments | OMNI-OBS-004, OMNI-VOX-029, OMNI-OBS-014 |
| Recording and disclosure controls | PARTIAL | `PA/FNOL_Voice_Bridge/fnol_bridge.js:24-43` · `DUAL_DISCLOSURE`; `PA/Enterprise_Core/Brains/HERMES_VOICE_ENGINE.js:692` | The bridge forces an AI + recorded-line disclosure; Hermes starts recordings without a recording disclosure | Per-tenant control + decided policy | OMNI-VOX-030, OMNI-VOX-031, OMNI-DEC-004 |
| Structured post-call extraction | SIMULATED | `PA/voice_webhook_server.js:202-262` · `buildACORDPayload` | Regex output padded with hard-coded literals for anything not captured | Evidence-cited extraction, no defaults | OMNI-VOX-032, OMNI-GRD-033 |
| End-of-call workflow execution | PARTIAL | `PA/voice_webhook_server.js:265-407`; `PA/FNOL_Voice_Bridge/fnol_bridge.js:277-295` | File writes and one best-effort POST to a local dashboard; a one-line summary | Guardian-gated actions with receipts | OMNI-VOX-033 |

### 3.3 SMS and MMS

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Inbound SMS webhook | IMPLEMENTED_UNVERIFIED | `PA/LeadRecall/server.js:410` | Signed route with TwiML response; single business | Tenant routing into the shared runtime | OMNI-SMS-001 |
| Outbound messaging | IMPLEMENTED_UNVERIFIED | `PA/LeadRecall/server.js:365,495` · `messages.create` | Real sends with dry-run fallback when credentials are absent | Consent gate, idempotent send, receipts | OMNI-SMS-005 |
| MMS attachments | PARTIAL | `PA/LeadRecall/d1/engine.js:445`; `PA/LeadRecall/d1/transport.js:107` | D1 records media URLs and can send media; dry by default; no type or size limits | Allowlist, size cap, storage port | OMNI-SMS-012, OMNI-SMS-013 |
| Delivery receipts | MISSING | `PA/config/twilio_provision.js:179` (sets a status URL no handler serves) | No `MessageStatus` handler anywhere | Status route | OMNI-SMS-009 |
| Failed-delivery handling | MISSING | — | Failures are logged as an event row only | Error classification + retry policy | OMNI-SMS-010 |
| Thread association | PARTIAL | `PA/LeadRecall/server.js:452`; `PA/LeadRecall/d1/engine.js:436` | Match by phone number only | Customer + conversation threading | OMNI-SMS-011 |
| Customer identity resolution | MISSING | — | None | Resolver | OMNI-FND-029 |
| Voice-to-SMS continuation | MISSING | `PA/voice_webhook_server.js:250` (flag set, nothing sent) | A flag claims a link was sent | Follow-up on the same conversation with verbal consent evidence | OMNI-SMS-020 |
| SMS-to-voice callback scheduling | MISSING | — | None | Scheduler | OMNI-SMS-021 |
| Template validation | PARTIAL | `SHARED/a2p_campaign_validator.js` | Offline validator for campaign registration content, not runtime templates | Template registry | OMNI-SMS-014 |
| Quiet hours | IMPLEMENTED_UNVERIFIED | `SHARED/quiet_hours.js` · `canSend`, `nextOpenAt`; `PA/LeadRecall/tcpa.js` · `isQuietHours` | Per-recipient clock in the shared module (with tests); LeadRecall uses a single business timezone | Gate wired into every send | OMNI-SMS-016 |
| Frequency caps | MISSING | — | None | Caps | OMNI-SMS-017 |
| Consent evidence | PARTIAL | `APP/api/lead-intake.js` · `buildLead` | Web consent text + version stored in JSONL; nothing links it to sends | Consent service | OMNI-SMS-004, OMNI-SMS-025 |
| STOP-equivalent processing | IMPLEMENTED_UNVERIFIED | `PA/LeadRecall/server.js:419`; `PA/LeadRecall/tcpa.js` · `isOptOut` | Keyword match + suppression insert; relies on carrier-side confirmation. D1 replies itself, which would double-message | One consistent policy | OMNI-SMS-003, OMNI-SMS-006 |
| HELP processing | IMPLEMENTED_UNVERIFIED | `PA/LeadRecall/server.js:445` | Static reply | Tenant-aware reply, Spanish | OMNI-SMS-007 |
| Re-opt-in processing | IMPLEMENTED_UNVERIFIED | `PA/LeadRecall/server.js:434` | Removes suppression | Consent record with evidence | OMNI-SMS-008 |
| Transactional versus marketing classification | MISSING | — | None | Purpose gate | OMNI-SMS-015 |
| Duplicate suppression | MISSING | — | No `MessageSid` dedupe | Idempotency on provider id | OMNI-SMS-002 |
| Idempotent sends | MISSING | — | None | Idempotent sender | OMNI-SMS-005 |
| Human takeover | DOCUMENTED_ONLY | `PA/LeadRecall/d1/engine.js:470` (comment) | A comment says a human replies from the dashboard; the dashboard has no reply UI | Takeover path | OMNI-SMS-022 |
| Reminder and follow-up sequences | SIMULATED | `PA/voice_webhook_server.js:335-346` | A "drip" is written as data with a sent status; nothing is sent | Sequence engine | OMNI-SMS-023 |
| Delivery and response analytics | MISSING | — | None | Counters | OMNI-SMS-024 |
| A2P registration | BLOCKED_BY_PRODUCT_DECISION | `SHARED/a2p_campaign.json`, `SHARED/a2p_submit.js` | Campaign definition and submit tooling exist; approval state is not in the tree | Program decision | OMNI-DEC-005 |

### 3.4 Chat

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Embeddable widget | SIMULATED | `APP/widget/demo_widget.js` | Branching script, "(Simulate)" options, no network | Production widget | OMNI-CHAT-001, OMNI-CHAT-020 |
| Free-text input | SIMULATED | `APP/assets/webchat_widget.js:432,481-520` | Free text answered by keyword match in a timer | Real endpoint | OMNI-CHAT-002, OMNI-CHAT-007 |
| LLM chat endpoint | IMPLEMENTED_UNVERIFIED | `APP/api/chat.js` | Gemini call with client-supplied history; no caller on live pages; undeclared dependency | Server-side history, limits, tenant | OMNI-SEC-022, OMNI-CHAT-007 |
| Signed configuration | MISSING | — | None | Signed config | OMNI-CHAT-004 |
| Domain allowlisting | MISSING | `APP/server.js:28` (`cors()` open) | Open CORS | Origin guard | OMNI-CHAT-005 |
| Anonymous sessions | MISSING | — | None | Session token + endpoint | OMNI-CHAT-003, OMNI-CHAT-006 |
| Authenticated sessions | MISSING | — | None | Identity assertion | OMNI-CHAT-015 |
| Streaming responses | MISSING | — | None | SSE | OMNI-CHAT-008 |
| Quick replies | SIMULATED | `APP/widget/demo_widget.js` (option buttons) | Scripted options only | Workflow-driven quick replies | OMNI-CHAT-011 |
| File uploads | MISSING | — | None | Upload endpoint | OMNI-CHAT-012 |
| Typing and delivery states | MISSING | — | None | Events | OMNI-CHAT-010 |
| Reconnect and session recovery | MISSING | — | None | Replay | OMNI-CHAT-009 |
| Conversation persistence | MISSING | — | None | Event log | OMNI-FND-027 |
| Identity verification | MISSING | — | None | Step-up | OMNI-CHAT-016, OMNI-ACT-011 |
| Protected-information controls | MISSING | — | None | Pre-send hook | OMNI-CHAT-017 |
| Human takeover | SIMULATED | `APP/widget/demo_widget.js:1607`; `APP/assets/webchat_widget.js:12` | A scripted "break-in" and a label flag | Queue-driven takeover | OMNI-CHAT-018 |
| Transfer queues / business hours | MISSING | — | None | Routing | OMNI-CHAT-019 |
| Accessibility | MISSING | — | Not assessed as implemented; no accessibility test | Accessible widget | OMNI-CHAT-023 |
| Responsive behaviour / tenant branding | PARTIAL | `APP/widget/demo_widget.js` (responsive CSS) | Demo widget only | Production widget | OMNI-CHAT-024 |
| React adapter | MISSING | — | None | Adapter | OMNI-CHAT-026 |
| Chat-to-voice / chat-to-SMS continuation | MISSING | — | None | Continuation | OMNI-CHAT-027, OMNI-CHAT-028 |
| CSAT | MISSING | — | None | Capture | OMNI-CHAT-029 |
| Abuse controls / rate limiting | MISSING | — | None on chat | Limiter | OMNI-CHAT-013, OMNI-SEC-013 |
| Prompt-injection defenses | MISSING | `SHARED/chat_trust_gate.js` (static detector for two known defects) | A static gate, not a runtime defense | Runtime defenses | OMNI-CHAT-014, OMNI-GRD-015 |

### 3.5 Action engine

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Typed action registry | MISSING | — | None | Registry + executor | OMNI-ACT-001, OMNI-ACT-002 |
| Customer / policy / status lookup | MISSING | `PA/ClaimStatus_Tracker/db.js` · `getClaimByToken` (library) | A tracker library with tenant-keyed tokens; not connected to any channel | Actions over a connector port | OMNI-ACT-010, OMNI-ACT-012, OMNI-ACT-013 |
| Identity verification | MISSING | — | None | Action | OMNI-ACT-011 |
| Lead creation | IMPLEMENTED_UNVERIFIED | `APP/api/lead-intake.js` · `buildLead`, `appendLead` | Validated append to JSONL (ephemeral on serverless) | Action with receipt + durable sink | OMNI-ACT-014 |
| FNOL / intake creation | SIMULATED | `PA/voice_webhook_server.js:202-262` | Local JSON with defaults; no system of record | Action with receipt | OMNI-ACT-015 |
| Contact update | MISSING | — | None | Action | OMNI-ACT-016 |
| Appointment book / reschedule / cancel | DOCUMENTED_ONLY | `PA/LeadRecall/server.js:635` (manual insert only) | A table and a manual API; no calendar | Actions + connector | OMNI-ACT-017, OMNI-ACT-018, OMNI-ACT-019, OMNI-DEC-006 |
| Secure upload link | MISSING | — | None | Action | OMNI-ACT-020 |
| Task / ticket creation | MISSING | — | None | Actions | OMNI-ACT-021, OMNI-ACT-022 |
| Escalation notification | MISSING | — | No human is notified of a lead, reply or escalation | Action + notifier | OMNI-ACT-023, OMNI-HND-007 |
| Human transfer | DOCUMENTED_ONLY | prompts and widget copy | No transfer code in the AgentAngel voice engines | Action | OMNI-ACT-024 |
| Disposition recording | MISSING | — | None | Action | OMNI-ACT-025 |
| Interaction summary | PARTIAL | `PA/FNOL_Voice_Bridge/fnol_bridge.js:289`; `PA/Enterprise_Core/Brains/post_call_reporter.js` | One-line summary; an HTML report with topics only | Action | OMNI-ACT-026, OMNI-HND-002 |
| Follow-up sequence | SIMULATED | `PA/voice_webhook_server.js:335` | Data only | Action | OMNI-ACT-027 |
| Real connectors | BLOCKED_BY_PRODUCT_DECISION | — | No CRM, claims-system or calendar code | Vendor selection | OMNI-DEC-006, OMNI-ACT-029, OMNI-ACT-030 |

### 3.6 Guardian verification

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Runtime verification layer | MISSING | — | Nothing checks an agent reply or an action result at run time | Guardian engine | OMNI-GRD-001, OMNI-GRD-002 |
| Unsafe-advice guardrail | PARTIAL | `PA/FNOL_Voice_Bridge/fnol_bridge.js:25-33` · `COMPLIANCE_GUARDRAILS` | Prompt-level instruction appended to every persona; no output check | Deterministic output check | OMNI-GRD-010 |
| Evidence-linked scoring | IMPLEMENTED_UNVERIFIED | `AXI/score_engine.mjs:232,261,418-472` · `evalRule`, `scoreTranscript`, `ollamaSemanticPass` | Deterministic cue scoring with verbatim evidence and a quote-existence guard; offline only | Wiring to live interactions | OMNI-XGA-003, OMNI-XGA-004 |
| Documented-versus-Heard | IMPLEMENTED_UNVERIFIED | `AXI/dv_audit.mjs` | Deterministic comparison with a not-scored outcome for judgement calls; offline only | Report over real records | OMNI-ANL-004 |
| Quality score on the demo line | SIMULATED | `PA/claims_intake_engine.js:463-473`; `PA/voice_webhook_server.js:106-114` | Score starts at 92 | Remove or mark as simulated | OMNI-GRD-033 |
| False-completion detection | MISSING | — | The demo sets a sent flag without sending | Check against receipts | OMNI-GRD-017 |
| All other listed detections | MISSING | — | No runtime detection of missing fields, conflicts, unconfirmed identifiers, action failures, disposition errors, missed escalation, sentiment, human requests, workflow deviation, injection, cross-tenant exposure | Checks | OMNI-GRD-003 … OMNI-GRD-016 |
| Static governance gates | IMPLEMENTED_UNVERIFIED | `SHARED/escalation_path_gate.js`, `SHARED/voice_session_contract_gate.js`, `SHARED/voice_route_gate.js` | Offline linters over source and prompts, several pointed at an engine documented as not deployed | Not a substitute for runtime checks | — |

### 3.7 Knowledge and evidence

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Retrieval with citations | PARTIAL | `PA/guardian-secure-ai/guardian.js:28-60,111-143` | Single-user local retrieval CLI; no server, auth or tenancy | Tenant-scoped stores | OMNI-GRD-021, OMNI-GRD-022, OMNI-GRD-023 |
| Source versions, dates, priority, permissions | MISSING | — | None | Source schema + eligibility | OMNI-GRD-021, OMNI-GRD-024 |
| Conflict detection / unable-to-verify / protected-data checks | MISSING | — | None | Policy modules | OMNI-GRD-025, OMNI-GRD-026, OMNI-GRD-027, OMNI-GRD-028 |

### 3.8 Human handoff

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Handoff package (all 16 sections) | MISSING | — | None | Builder | OMNI-HND-001, OMNI-HND-002, OMNI-HND-003 |
| Queue, routing, callback capture | MISSING | — | None | Queue + routing | OMNI-HND-005, OMNI-HND-006, OMNI-HND-008 |
| Operator surface | MISSING | — | None | API + console | OMNI-HND-009, OMNI-ADM-005 |
| Real destinations | BLOCKED_BY_PRODUCT_DECISION | — | No staffed destination is defined in the tree | Decision | OMNI-DEC-007 |

### 3.9 Evaluation and release gates

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Bot scenario suite | MISSING | `PA/Enterprise_Core/simulate_claims_uat.js` + `fnol_qa_auditor.js:124-160` | 15 scenarios scored by a static table of the same 15 results (circular) | Reference scenarios + runner | OMNI-EVAL-001, OMNI-EVAL-002, OMNI-EVAL-010 … OMNI-EVAL-022 |
| Transcript fixtures | IMPLEMENTED_UNVERIFIED | `AXI/samples/` (25 transcripts) | Real sample set for the offline scorer | Reuse as audit-API fixtures | OMNI-XGA-004 |
| Voice transport harness | IMPLEMENTED_UNVERIFIED | `PA/FNOL_Voice_Bridge/local_harness.js` | Offline pretend-Twilio client | Port into the runtime tests | OMNI-VOX-034 |
| Fabricated results | SIMULATED | `scripts/simulate_uat_calls.js:8-20` | Outcomes and scores generated with `Math.random()` | Must not be cited as evidence | — |
| Self-referential tests | SIMULATED | `PA/UAT_Audits/automated_tests/angel_voice_rules.test.js:56-69` | Tests assert against mocks defined in the same file | Real tests | OMNI-FND-001 |
| Release gate | MISSING | — | None | Gate script + thresholds | OMNI-EVAL-005, OMNI-DEC-010 |

### 3.10 Observability

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| Structured logging | PARTIAL | `PA/LeadRecall/server.js:17-40` (winston) | One product; everything else is `console.*` | Redacting JSON logger | OMNI-OBS-001 |
| Metrics and tracing | MISSING | — | No metrics, tracing or error-tracking library in use | Registry + instruments | OMNI-OBS-002 … OMNI-OBS-012 |
| Cost tracking | PARTIAL | `SHARED/llm_router.js:212-215`; `SHARED/budget_guard.js` | LLM cost ledger and spend guard for router callers only | Cost per conversation | OMNI-OBS-010 |
| Health endpoints | PARTIAL | `PA/voice_webhook_server.js:424`; `PA/FNOL_Voice_Bridge/fnol_bridge.js:83` | Present on voice servers; the site server has none | Runtime health route | OMNI-FND-043 |

### 3.11 Security and governance

| Capability | Class | Path · symbol | Evidence | Missing | Next |
|---|---|---|---|---|---|
| RBAC | PARTIAL | `PA/Specialist_UAT/_shared/specialist_auth.js:24` · `ROLES`, `requireRole` | Three roles on UAT containers only | Permission matrix + enforcement | OMNI-SEC-006, OMNI-SEC-007 |
| Secret management | PARTIAL | `.gitignore`; `SHARED/secret_scan_gate.js` (local pre-commit) | Ignore rules and a local scanner; real secrets are still tracked (section 6) | Rotation + removal + managed storage | OMNI-CRD-003, OMNI-SEC-032, OMNI-DEC-008 |
| Webhook-signature validation | PARTIAL | See section 6 table | Verified in LeadRecall and one gateway; absent or fail-open elsewhere | Fail-closed everywhere | OMNI-SEC-002, OMNI-SEC-003, OMNI-SEC-029, OMNI-SEC-031 |
| Encryption | MISSING | — | No field encryption on the AgentAngel path | Helper + key provider | OMNI-SEC-009, OMNI-SEC-026 |
| PII redaction | PARTIAL | `SHARED/truth/redact.js`; `AXI/score_engine.mjs:141`; `PA/Skills/call_memory_writer.js:104-130` | Secret redaction for ledgers; PII redaction in two unwired tools; runtime logs print leads and phone numbers | Redaction in the runtime logger | OMNI-SEC-005, OMNI-OBS-001 |
| Retention / export / deletion | MISSING | `PA/Skills/call_memory_writer.js:164-175` (unwired) | One unwired retention routine | Engines | OMNI-SEC-010, OMNI-SEC-011, OMNI-SEC-012 |
| Audit logging | MISSING | — | None for product data | Audit log | OMNI-FND-026 |
| Least-privilege credentials / environment separation | MISSING | — | `NODE_ENV=production` everywhere; no profiles | Profiles + decision | OMNI-SEC-020, OMNI-DEC-002 |
| Rate limiting | PARTIAL | `PA/LeadRecall/server.js:65-70` | One product, `/api/` only | Shared limiter | OMNI-SEC-013 |
| Dependency / secret scanning | PARTIAL | `SHARED/secret_scan_gate.js` | Local hook only; no dependency audit; no CI | Runtime-package checks | OMNI-SEC-014, OMNI-SEC-015 |
| Threat model / incident response / rollback | MISSING | `PA/Enterprise_Core/VOICE_469_LINE_OPERATIONAL_SOT.md:58-84` (short checklist) | No threat model or runbooks | Documents | OMNI-SEC-016, OMNI-SEC-018, OMNI-SEC-019 |

---

## 4. Confirmed reusable components

| Component | Path | Reuse decision | Consumed by |
|---|---|---|---|
| Media Streams transport (protocol, framing, barge-in, disclosure) | `PA/FNOL_Voice_Bridge/fnol_bridge.js`, `pipeline.js`, `audio.js`, `local_harness.js` | **Port** behaviour into the runtime; leave the originals untouched until cutover | OMNI-VOX-001, OMNI-VOX-008 … OMNI-VOX-015, OMNI-VOX-019, OMNI-VOX-030, OMNI-VOX-034 |
| Twilio signature algorithm | `PA/FNOL_Voice_Bridge/fnol_bridge.js:70-79` | **Port**, make fail-closed | OMNI-SEC-002 |
| Compliance guardrail wording | `PA/FNOL_Voice_Bridge/fnol_bridge.js:24-33` | **Reuse wording** in prompts and in a deterministic check | OMNI-FND-039, OMNI-GRD-010 |
| Lead validation rules | `APP/api/lead-intake.js` · `buildLead` | **Re-implement** the same rules in the action (no import across packages) | OMNI-ACT-014 |
| TCPA keyword lists | `PA/LeadRecall/tcpa.js` | **Reference** (superset + Spanish) | OMNI-SMS-003 |
| Per-recipient quiet hours | `SHARED/quiet_hours.js` | **Wrap** (inject; never copy) | OMNI-SMS-016 |
| Secret redaction | `SHARED/truth/redact.js` | **Wrap** | OMNI-SEC-005 |
| Secret scanning patterns | `SHARED/secret_scan_gate.js` | **Wrap** | OMNI-SEC-001, OMNI-SEC-014 |
| LLM router + spend guard + ledger | `SHARED/llm_router.js`, `SHARED/budget_guard.js` | **Wrap** behind the LLM port | OMNI-FND-038 |
| Tenant token pattern | `PA/Specialist_UAT/_shared/specialist_auth.js` | **Reference** for the signed-token helper | OMNI-VOX-005, OMNI-FND-023 |
| Tenant field shapes | `PA/white-label-platform/tenant.schema.json` | **Reference** | OMNI-FND-007 |
| Rulepacks and scoring behaviour | `AXI/rulepacks/`, `AXI/score_engine.mjs`, `AXI/dv_audit.mjs` | **Load existing format through an adapter**; do not create a second rulepack format | OMNI-XGA-003, OMNI-XGA-004, OMNI-ANL-004 |
| A2P content rules | `SHARED/a2p_campaign_validator.js` | **Reference** for template validation | OMNI-SMS-014 |
| Spanish-parity rules | `SHARED/es_parity_gate.js` | **Reference** (CLI without exports) | OMNI-MLG-005 |

Not reusable as-is: the Hermes engine (no auth, no tenant scoping, unauthenticated outbound calling), `PA/enterprise_saas/gateway/gateway_router.js` (stub), `PA/SaaS_Cache_Layer/` (unused wrapper), `PA/guardian-secure-ai/` (single-user CLI; concept reference only).

---

## 5. Simulated or marketing-only capabilities

| Surface | Path | What it presents | Label shown to the viewer? | Next |
|---|---|---|---|---|
| Site chat widget | `APP/widget/demo_widget.js` | A specialist conversation, pricing, "human break-in" | Subtitle "Sales Demo Bot"; options say "(Simulate)" — no persistent simulation label | OMNI-CHAT-001 |
| Claims page chat | `APP/assets/webchat_widget.js` | Free-text answers, "warm transfer", system-of-record integration | No | OMNI-CHAT-002 |
| Negligence audit page | `APP/negligence_audit.html` | Fault percentages from a fixed table | No disclaimer found | OMNI-CHAT-002 |
| Claims page terminal | `APP/claims.html:2015-2032` | A static "speech_intake.log" with a contact-centre mount and 99.4% confidence | Only an HTML comment says simulated | OMNI-CHAT-002 |
| Claims dashboards | `APP/claims_dashboard.html`, `APP/claims_bot_dashboard.html`, `APP/claims_demo.html`, `APP/claimtrack.html` | Inline synthetic data | Yes ("DEMO DATA — SYNTHETIC" / scripted demonstration / no SMS is sent) | Keep labels |
| Live-audit page | `APP/claims_live_audit.html:208-217` | Static sample transcript | Labelled illustrative, but one line calls it "the real, functioning demo" | Product copy decision (out of queue scope) |
| Demo-line quality score and payload | `PA/voice_webhook_server.js:106,224,250,287` | Score ≥ 92, filled-in fields, "sent" flag | No | OMNI-GRD-033 |
| Dashboard chat stub and latency | `api/nexus.js:451-453,671,688` | Hard-coded reply labelled live; random latency | No | OMNI-OBS-014 |
| Setup guide | `APP/USER_SETUP_DOCUMENTATION.md` | Onboarding bots, QR mobile app, multi-line routing, knowledge upload, escalation rules | Documentation; no matching code found | — |
| `APP/FABLE5_HOLISTIC_ARCHITECTURE.md` | same | A front-end state machine posting to `/api/telegram-webhook` | Generated design text; that route does not exist in `APP/api/` | — |

Marketing claims with no backing code on the AgentAngel path (from `APP/index.html`, `APP/capabilities.html`, `APP/claims.html`): calendar booking, CRM/Litify/Salesforce sync, warm transfers, texted call summaries to the owner, HIPAA-safe logs, every-call audits, post-call speech-model checks, compliance JSON push. These are `DOCUMENTED_ONLY`. Changing marketing copy is outside this queue; the plan's rule is that no such claim may be repeated in product surfaces the runtime controls until a receipt-producing implementation exists.

---

## 6. Security concerns

Values are never reproduced here; only locations and variable names.

**Critical — needs an owner now (not a coding task until rotated):**

| # | Concern | Location | Next |
|---|---|---|---|
| S1 | A cloud service-account JSON containing a private key is tracked in git and present in the remote repository history | `DHV CORP/Governance/agentangel-production-service-account.json` (`private_key`) | OMNI-CRD-003, then OMNI-SEC-032 |
| S2 | Hard-coded Twilio account credentials and Telegram bot tokens in tracked code | `scripts/send_text_to_ceo.js:5-6`; `api/alert-ceo.js:20`; `scripts/sureqa_monitor.js:5`; `scripts/automate_series_d_marketplace.js:35`; `DHV CORP/scripts/refactor_telephony.js:20,49-50`; commented copies in `PA/Enterprise_Core/HERMES_PERSONA_ALIGNER.js:13-20` (+ `Brains/` twin) and `scripts/force_local_webhooks.js:13-20` | OMNI-CRD-003, OMNI-SEC-001, OMNI-SEC-032 |
| S3 | `.dockerignore` re-includes `.env` files and the root `Dockerfile` copies the whole context | `.dockerignore:12,39` | OMNI-SEC-036 |

**High — code changes with tests:**

| # | Concern | Location | Next |
|---|---|---|---|
| S4 | Stripe webhook accepts unsigned JSON and can trigger number provisioning | `APP/server.js:172-268` | OMNI-SEC-003 |
| S5 | Captured-lead file reachable through `express.static('.')` when the Express server runs with the default sink | `APP/server.js:29`; `APP/api/lead-intake.js:36-39` | OMNI-SEC-027 |
| S6 | Call transcripts, caller names and policy numbers returned to anyone, with wildcard CORS | `PA/voice_webhook_server.js:414-422` | OMNI-SEC-033 |
| S7 | No Twilio signature check on the demo engine or Hermes voice/SMS routes | `PA/voice_webhook_server.js:436-504`; `PA/Enterprise_Core/Brains/HERMES_VOICE_ENGINE.js:1225-1400` | OMNI-SEC-031 |
| S8 | Unauthenticated route places outbound calls to any number | `PA/Enterprise_Core/Brains/HERMES_VOICE_ENGINE.js:527` (+ twin) | OMNI-SEC-034 |
| S9 | Unauthenticated tool route can send SMS to any number | `PA/LeadRecall/server.js:753,776` | OMNI-SEC-028 |
| S10 | Webhook signature check fails open and customer API (including send) has no auth | `PA/LeadRecall/d1/engine.js:307,478-517` | OMNI-SEC-029 |
| S11 | Unauthenticated invoice-SMS endpoint with open CORS | `PA/hvac-flat-rate-app/server.js:26,75-99` | OMNI-SEC-030 |
| S12 | Unprotected path writes an emergency-shutdown status read by another service | `api/nexus.js:210` (`twilio-alert` handler) | OMNI-SEC-035 |
| S13 | Number provisioning returns an invented number and SID when credentials are absent | `APP/provision_number.js:5-6,20-28` | OMNI-SEC-023 |
| S14 | Serverless Stripe handler mixes module systems (likely fails to load), returns status 455, accepts unsigned payloads outside production | `APP/api/webhook-stripe.js:13,27,45,48,66-69` | OMNI-SEC-004 |
| S15 | Chat handler trusts client-supplied history, has no size limits, rate limit or auth | `APP/api/chat.js:24-28` | OMNI-SEC-022 |
| S16 | PII written to stdout (full lead; customer email; phone) | `APP/api/lead-intake.js:146`; `APP/server.js:196`; `PA/config/sms_intake_trigger.js:236,311` | OMNI-OBS-001 (runtime); existing handlers noted as residual risk |
| S17 | A real tenant record with an owner name and mobile number is tracked | `PA/white-label-platform/tenants.json` | Owner decision under OMNI-CRD-003 |

Other observations: open `cors()` on the site server (`APP/server.js:28`) and wildcard CORS on several root `api/` functions; no helmet/CSP outside LeadRecall; an API-key-format literal in two archived pages under `APP/assets/archive_migration/html_pages/` (excluded from Vercel by `.vercelignore`, served by the container; covered by OMNI-SEC-027).

---

## 7. Deployment concerns

1. **No tracked build for the live voice service** (finding 1). Any change to `PA/voice_webhook_server.js` in this repository is not evidence of a change to the live line.
2. **Two Vercel shapes conflict.** `APP/vercel.json` (app-rooted project) versus root `vercel.json`, which redirects `/agentangel/*` and rewrites all `/api/*` to `api/nexus.js`. Under the root project the `APP/api/*` handlers are unreachable and `/api/chat` returns a stub. Which project serves the public domain is not in the tree.
3. **`APP/api/chat.js` and `APP/api/webhook-stripe.js` have unresolved dependencies** for an app-rooted deploy (`@google/generative-ai`, `twilio`, and a `require` outside the app root).
4. **`APP/compose.yaml` comments are stale.** They describe a Stripe test-key fallback that `APP/server.js` no longer has, and mount paths for `chat_semantic_cache.js` / `chat_persona_loader.js`, which are not in the repository.
5. **Lead storage is not durable on serverless.** Without `LEAD_INTAKE_PATH` the sink falls back to a temp directory; the stdout copy is the only durable trace.
6. **Root `Dockerfile` has no start command; `DHV CORP/Agents/Voice_Infrastructure/Dockerfile` points at a file that does not exist.**
7. **Several scripts can repoint Twilio numbers** (`config/twilio_provision.js`, `update_twilio_webhooks.js`, `voice_lock_guardian.js`, `webhook_guardian.js`, `scripts/neutralize_webhooks.js`); the provisioner's default voice URL has no resolving handler per the tracked route-coverage report.
8. **No environment separation and no rollback procedure.**
9. **`pm2` master config runs no AgentAngel voice, SMS or web process.**

---

## 8. Test coverage

| Area | What exists | What it proves |
|---|---|---|
| Site lead capture | `APP/verify_lead_capture.js` (browser automation against the real handler and JSONL sink) | The form → handler → file path, on the author's machine (hard-coded module path) |
| Site checkout | `APP/verify_checkout_flow.js` (Stripe stubbed) | Route shape only |
| Site sweeps | `APP/uat_sweep.js`, `_uat_*`, `_tail_uat_sweep.js` + checked-in results | Brand/visual/console gates. The 2026-08-04 result shows most pages failing image and brand gates. Not functional tests |
| Site chat / Stripe webhook | None | — |
| Media Streams bridge | `PA/FNOL_Voice_Bridge/local_harness.js` (DRY) | Protocol, greeting, one turn, barge-in, summary — offline |
| Demo voice engine | None | — |
| LeadRecall | `test_tcpa.js`, `test_optout_suppression.js`, `test_leadrecall.js`, `test_mcp.js`, `d1/test_d1_e2e.js` | Keyword and quiet-hours logic, suppression SQL, D1 flow with a dry transport |
| ClaimStatus tracker | `sealed_test.js` | Synthetic claims, tenant fuzzing, dry-run SMS |
| Offline scorer | `AXI/validate_presets.mjs`, `AXI/es_parity_selftest.mjs` | Rulepack structure + sample scoring |
| Shared modules | `SHARED/test_quiet_hours.js`, gate self-tests | Module behaviour |
| CI | None (`.github/` absent; no other pipeline config) | — |

`APP/package.json` `scripts.test` is the npm placeholder that exits 1. There is no repository-wide test command.

---

## 9. Unknowns (cannot be determined from the repository)

1. Which source revision the live `angel-voice-server` runs, and whether it matches any tracked file.
2. Whether both Twilio numbers reach the same engine, and what their webhook URLs currently are.
3. Which Vercel project (root or app-rooted) serves the public site, and whether any `APP/api/*` function is live.
4. Whether LeadRecall is deployed with live SMS, and whether carrier-side opt-out handling is enabled.
5. Whether the A2P campaign is currently approved.
6. Whether the tracked credentials (S1, S2) are still valid, and whether any built image contains `.env` files.
7. Whether the Firestore write in `PA/config/sms_intake_trigger.js:239-263` has ever succeeded.
8. Whether the offline scorer is run against real calls anywhere.
9. Real traffic, latency, containment or cost figures: none are recorded in the tree.

Each unknown that blocks work is carried by a decision or credential entry in `DECISION_LOG.md`.

---

## 10. Recommended task IDs

**Do first — exposure and truthfulness (no dependencies):** OMNI-CRD-003 (owner action), OMNI-SEC-027, OMNI-SEC-003, OMNI-SEC-028, OMNI-SEC-029, OMNI-SEC-034, OMNI-SEC-035, OMNI-SEC-036, OMNI-SEC-030, OMNI-SEC-031, OMNI-SEC-033, OMNI-SEC-023, OMNI-SEC-004, OMNI-SEC-022, OMNI-CHAT-001, OMNI-CHAT-002, OMNI-OBS-014.

**Then — foundation:** OMNI-FND-001, OMNI-FND-005, OMNI-FND-006, schemas OMNI-FND-007 … OMNI-FND-019, persistence OMNI-FND-020 … OMNI-FND-024, OMNI-FND-027, OMNI-FND-029 … OMNI-FND-031, OMNI-FND-041.

**Then — channels in parallel:** voice OMNI-VOX-001 … OMNI-VOX-034; SMS OMNI-SMS-001 … OMNI-SMS-025; chat OMNI-CHAT-003 … OMNI-CHAT-030.

**Then — operational intelligence, quality, enterprise controls:** see `DEPENDENCY_GRAPH.md` for the wave plan.
