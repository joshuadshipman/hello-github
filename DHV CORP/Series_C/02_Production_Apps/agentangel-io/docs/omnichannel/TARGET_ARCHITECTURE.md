# AgentAngel Omnichannel — Target Architecture

- Produced by: Fable 5.1 (PLAN ONLY)
- Repository commit: `13238d66c89b58f5b533f99231b4c13a0fd98385` · Date: 2026-10-01
- Status: design. Nothing described here exists yet unless `CURRENT_STATE_AUDIT.md` says so.
- Path prefixes: `RT/` = `DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/` (proposed), `APP/` = `DHV CORP/Series_C/02_Production_Apps/agentangel-io/`, `PA/` = `DHV CORP/Series_C/02_Production_Apps/`, `SHARED/` = `DHV CORP/_Shared/`, `AXI/` = `DHV CORP/Governance/FABLE5_RUN_2026-07-16/axirate_engine/`.

## 0. Design position

> Strada completes insurance operations. AgentAngel completes, verifies, audits, explains, and improves operations.

Three rules shape every component:

1. **One runtime, many channels.** Voice, SMS and chat are thin adapters that translate provider traffic into one normalized event stream. All reasoning, workflow, actions and verification live once, behind the adapters.
2. **Receipts before claims.** An external action exists for the system only as an action record plus an immutable receipt. The agent may tell a customer something happened only when a success receipt exists. The Guardian enforces this on every outgoing message.
3. **Tenant first.** Every stored document carries `tenant_id`; every read and write goes through a tenant-scoped handle; the tenant comes from the authenticated principal or the routed number, never from request content.

Architect decisions (recorded as ADRs by OMNI-FND-004; rationale and reversibility in `DECISION_LOG.md` section A):

| # | Decision | Repository evidence behind it |
|---|---|---|
| A-01 | New package `RT/`, sibling of the site, never inside it | `APP/server.js:29` serves its whole directory statically; voice needs a long-lived WebSocket, which the site's serverless shape cannot host |
| A-02 | CommonJS, Node 24, built-in `node:test` | Every runtime file in scope is CommonJS; no TypeScript toolchain; no test runner is installed anywhere |
| A-03 | JSON Schema (draft 2020-12) validated with Ajv | Schemas must be language-neutral for the external Guardian API; `SHARED/customers/interaction.schema.json` and `PA/white-label-platform/tenant.schema.json` already use JSON Schema |
| A-04 | Persistence behind ports; in-memory and JSONL adapters first | No shared datastore exists; the datastore is an owner decision (D-001); work must not wait on it |
| A-05 | Append-only conversation event log as the source of truth | Audit, replay, handoff packages, evaluation and Guardian all need the same ordered record |
| A-06 | Wrap shared estate modules by injection, never fork | Repository rule ("extend, never fork") and existing modules for quiet hours, redaction, secret scanning, LLM routing |
| A-07 | Twilio REST behind an injected port with a recording fake | Enables offline tests; keeps credentials out of the core; `PA/FNOL_Voice_Bridge/pipeline.js` already separates DRY and LIVE |
| A-08 | Receipts before completion claims | The demo line sets a "sent" flag without sending (`PA/voice_webhook_server.js:250`) |

---

## 1. System boundaries

```
                 ┌──────────────────────── untrusted ────────────────────────┐
  PSTN caller ── Twilio Voice ──(signed webhook + Media Streams WS)──┐
  Mobile user ── Twilio Messaging ──(signed webhooks)────────────────┤
  Site visitor ─ Widget (browser) ──(HTTPS + SSE, origin-checked)────┤
                                                                     ▼
                          ┌───────────────────────────────────────────────┐
                          │  omnichannel-runtime (one service)            │
                          │                                               │
                          │  Channel adapters   voice | sms | chat        │
                          │        │ normalized events                    │
                          │        ▼                                      │
                          │  Conversation runtime                         │
                          │   identity · conversations · sessions         │
                          │   event log · workflow engine · orchestrator  │
                          │        │ hooks                                │
                          │  ┌─────┴──────┬───────────┬───────────────┐   │
                          │  ▼            ▼           ▼               ▼   │
                          │ Guardian   Action     Knowledge       Handoff │
                          │ (verify)   engine     & evidence      (queue) │
                          │            │                                  │
                          └────────────┼──────────────────────────────────┘
                                       │ ports
        ┌──────────────┬───────────────┼───────────────┬──────────────────┐
        ▼              ▼               ▼               ▼                  ▼
   Datastore      LLM router      STT / TTS      System of record     Operator
   (D-001)        (shared)        providers      CRM / claims /       console +
                                                 calendar (D-006)     notifier
```

Trust boundaries (each has a named control in section 13): provider webhooks, the Media Streams socket, the browser widget, operator and admin APIs, LLM providers, the system of record, the datastore.

Out of scope for the runtime: the marketing site, checkout, the existing demo engine, LeadRecall. They keep running unchanged until a cutover decision (D-003) says otherwise.

---

## 2. Channel adapters

Every adapter implements one contract (OMNI-FND-044):

```
ChannelAdapter {
  channel                                  // VOICE | SMS | CHAT | EMAIL
  toInboundEvent(providerPayload, ctx)     // -> normalized partial event
  deliver(tenantId, outboundEvent, session)// -> { provider_message_ref } | void
}
```

Adapters hold no business logic. They: verify the provider (signature, token, origin), resolve the tenant, resolve the customer, attach a session, derive a stable idempotency key from the provider's own id, emit normalized events, and deliver outbound events.

| Adapter | Inbound surface | Tenant resolution | Idempotency key | Delivery |
|---|---|---|---|---|
| Voice | POST `/twilio/voice/inbound` → TwiML `<Connect><Stream>`; WS `/twilio/voice/stream`; status, recording, dial-result, conference callbacks | Called number → DID route | `CallSid` (+ status) | TTS frames over the socket; transfers via Twilio port |
| SMS/MMS | POST `/twilio/sms/inbound`, `/twilio/sms/status` | Receiving number → route | `twilio:sms:` + `MessageSid` | Sender module only (consent → gates → idempotent send) |
| Chat | POST `/chat/sessions`, `/chat/messages`, `/chat/uploads`, GET `/chat/stream`, `/chat/transcript` | Signed widget config + exact origin match | `client_message_id` | SSE events |
| Email (P2) | Parsed-email object from a provider adapter | Receiving address | `Message-ID` | Email port |

Voice specifics (ported from `PA/FNOL_Voice_Bridge/`): μ-law 8 kHz, 160-byte frames paced at 20 ms; barge-in = cancel the frame pump, send `clear`, bump a turn id so stale model or speech results are discarded; sentence-segmented speech so the first audio starts before the full reply exists; no-input monitor that re-asks the same question; DTMF collector; call-state snapshot per turn so a dropped socket resumes instead of re-greeting; mandatory AI disclosure before any other audio.

SMS specifics: keyword handling (STOP family, HELP, START) runs before anything else and never invokes the AI; opt-out confirmation mode is per tenant (`PROVIDER` = carrier confirms, runtime sends nothing; `RUNTIME` = exactly one confirmation); rapid bursts are coalesced into one turn; every send carries a purpose (transactional or marketing).

Chat specifics: history is server-side only; the widget is a single dependency-free script in a shadow root; configuration is signed and origins are matched exactly; streaming uses fetch-based event streams so the token stays in a header; the current scripted widget stays in place, labelled as a simulation, until the acceptance suite (OMNI-CHAT-030) holds and launch is authorized (D-010).

---

## 3. Conversation runtime

```
handleInbound(tenantId, inboundEvent):
  conversation = load(conversation_id)
  if conversation.ai_paused: append event; route to handoff queue; return []
  with per-conversation lock:
    context   = build from event log (never from client-supplied history)
    evidence  = hooks.retrieve(context)                 # knowledge
    extracted = llm(extract fields as JSON)             # validated against the workflow
    state     = workflow.applyExtraction + workflow.next
    draft     = llm(respond for state.step.prompt_key)  # or tool call -> action executor
    verdict   = hooks.preSend(context, draft)           # Guardian: SEND | REPLACE | BLOCK
    append message.sent (or the replacement / safe fallback)
    hooks.postTurn(...)                                 # Guardian post-turn, handoff, metrics
```

- **Workflow engine** (OMNI-FND-033/034): declarative JSON definitions (steps, fields to collect, confirmation flags, protected flags, branch conditions, escalation rules, completion actions). The engine is a pure function of definition + state; the model never decides the next step.
- **Workflow state** (OMNI-FND-032): per-field `{value, confirmed, source_event_id}`; changing a value clears its confirmation.
- **Orchestrator** (OMNI-FND-041/042): one turn at a time per conversation; deterministic fallback utterance when the model fails; four hook points (`retrieve`, `tools`, `preSend`, `postTurn`) are the only way other subsystems participate.
- **Prompts and versions** (OMNI-FND-039, OMNI-ADM-001): prompt files with a manifest and content hashes; an agent version pins prompt versions, a workflow version (with hash) and a model; a conversation pins its agent version when it opens; publishing is gated on the evaluation gate; rollback is a pointer move.
- **Model invocations** (OMNI-FND-040): every call recorded with provider, model, prompt id and version, tokens, latency, estimated cost.

---

## 4. Identity resolution

- A **customer** belongs to exactly one tenant. The same phone number in two tenants is two customers.
- **Identifiers** (`PHONE_E164`, `EMAIL`, `CHAT_ANON_ID`, `EXTERNAL_ID`) carry `verified` and `reachable` flags.
- Resolution is resolve-or-create per (tenant, kind, value). Two existing customers are never merged automatically; a link that would merge returns a conflict for human review.
- An anonymous chat id is never linked to a phone or email without verification, and an unverified anonymous visitor never resumes a conversation that holds verified data.
- Verification states: `UNVERIFIED` → `PARTIAL` (host-page assertion) → `VERIFIED` (one-time code). Protected fields and record lookups require `VERIFIED`.
- **Cross-channel continuation** (OMNI-FND-031): a new session for a known customer attaches to the most recent open conversation inside a window (default 72 h); explicit continuations (voice→SMS, chat→voice, chat→SMS, SMS→callback) pass the conversation id and record consent evidence for the new channel.

---

## 5. Event contract

One envelope for everything that happens (OMNI-FND-010):

```
{ event_id, schema_version, tenant_id, conversation_id, session_id|null,
  type, channel, actor{kind,id}, occurred_at, recorded_at,
  correlation_id, causation_id|null, idempotency_key, payload{} }
```

- **Types**: `conversation.opened|closed`, `session.started|ended`, `message.received|sent|delivery_updated`, `attachment.received`, `speech.transcript_final|barge_in`, `dtmf.received`, `workflow.state_changed`, `action.requested|succeeded|failed`, `guardian.evaluated`, `escalation.raised`, `handoff.requested|accepted|completed`, `consent.granted|revoked`, `model.invoked`, `csat.recorded`, `locale.changed`. Each type has its own payload schema; an unknown type is rejected.
- **Idempotency**: appending an event whose `idempotency_key` already exists returns the original event and writes nothing.
- **Correlation**: `correlation_id` spans an inbound request and everything it causes; `causation_id` points at the event that directly caused this one.
- **Ordering**: `recorded_at` is monotonic per conversation; subscribers are notified only after the durable append.
- **Actors**: `CUSTOMER`, `AGENT_AI`, `AGENT_HUMAN`, `SYSTEM`.

The event log is the single input for transcripts, handoff packages, Guardian context, analytics, evaluation and export.

---

## 6. Persistence boundaries

```
Repository (per collection): get(tenantId,id) · put(tenantId,doc) · query(tenantId,filter) · delete(tenantId,id)
EventLog:                    append(tenantId,event) · listByConversation(...) · findByIdempotencyKey(...)
AttachmentStore:             put(tenantId, bytes, meta) -> storage_ref · get(tenantId, storage_ref)
```

- Core code depends on these ports only. Adapters: in-memory (tests), JSONL files (local development; never production), and the production store chosen in D-001.
- Every adapter must pass one shared contract suite, including tenant-isolation cases.
- Application code never holds a raw repository: it receives a **scoped handle** bound to a tenant context (OMNI-FND-023). The single exception is the read-only unscoped reader injected into the cross-tenant Guardian check.
- Collections: tenants, customers, customer_identifiers, conversations, channel_sessions, messages, attachments, workflow_states, action_records, action_receipts, escalations, handoffs, handoff_queue_items, consent_records, do_not_contact, prompt_versions, agent_versions, model_invocations, evaluation_runs, audit_events, idempotency_keys, knowledge_sources, knowledge_items, did_routes, widget_configs, api_keys, callbacks, sms_sequences, campaigns, deletion_requests, external_audits.
- Append-only: events, consent records, action receipts, audit events (hash-chained).
- Irreversible choices (id formats, envelope, consent evidence, receipt digests) are reviewed by a senior model before the first persistent deployment (OMNI-FND-047).

---

## 7. Action engine

Each action is a typed, tenant-scoped definition (OMNI-ACT-001): name, version, input and output schemas, required permission, risk, confirmation policy (`NONE` | `CUSTOMER_CONFIRM` | `HUMAN_APPROVAL`), timeout, retry policy, idempotency key fields, audit fields, compensation, human-approval flag, success and failure receipt shapes.

```
execute(tenantCtx, {conversationId, name, version, input, requestedBy}):
  enabled for tenant? -> permission? -> input schema -> confirmation policy
  -> idempotency key -> handler with timeout -> retry on listed codes only
  -> output schema -> exactly one receipt per attempt -> action.succeeded | action.failed
```

- **Receipt** (OMNI-ACT-003): outcome, external system, external reference (or local record id), request and response digests, attempt number, error, evidence, issue time. Immutable. A success receipt without a reference is rejected.
- **Handlers** call a **system-of-record port**; the first implementation is an in-memory fake with outage and latency switches. Real connectors wait on D-006.
- **Failure path**: retries exhausted → dead letter + escalation; replay reuses the idempotency key. Compensation runs through the same executor and is itself receipted.
- **Tool loop** (OMNI-ACT-028): the model may only propose actions enabled for the tenant; pending confirmations produce a confirmation question, not a completion statement.
- Initial actions: customer lookup, identity verification, policy/case lookup, claim/service status, lead creation, FNOL/intake creation, contact update, appointment book/reschedule/cancel, secure upload link, task, ticket, escalation notification, human transfer, disposition, interaction summary, follow-up sequence.

---

## 8. Guardian layer

The Guardian is a deterministic check pipeline with three stages and five outcomes.

| Stage | When | Typical use |
|---|---|---|
| `PRE_SEND` | Before any outbound text is appended | Unsafe advice, false completion, unsupported claims, workflow deviation, cross-tenant exposure, prompt leakage |
| `POST_TURN` | After a turn | Missed escalation, human request, sentiment, action failures |
| `POST_CONVERSATION` | At close / end of call | Missing fields, unconfirmed identifiers, disposition, conflicts |

Severity → outcome (OMNI-GRD-001): any `BLOCK` → `BLOCKED`; else any `REVIEW` → `HUMAN_REVIEW_REQUIRED`; else any `REPAIR` → `REPAIR_REQUIRED`; else any `WARN` → `PASS_WITH_WARNING`; else `PASS`.

| Outcome | Runtime behaviour |
|---|---|
| `PASS` | Send |
| `PASS_WITH_WARNING` | Send; finding recorded and counted |
| `REPAIR_REQUIRED` | Regenerate once with the findings as constraints; if still failing, send the deterministic safe fallback for the step |
| `HUMAN_REVIEW_REQUIRED` | Queue a review item; completion actions wait |
| `BLOCKED` | Replace with fixed safe text, raise an escalation, pause the AI for the conversation |

Checks (one module each, OMNI-GRD-003…017): missing required intake information, conflicting customer statements, unsupported material claims, missing knowledge evidence, unconfirmed identifiers, failed or partial system actions, incorrect disposition, unsafe advice, missed escalation, negative sentiment, human-agent requests, workflow deviation, prompt injection, cross-tenant exposure, false completion claims.

Properties: fail-closed (a check that throws or times out yields a review finding); deterministic first (a model-assisted opinion is optional, off by default, and can only add findings); four checks cannot be disabled by tenant policy (false completion, cross-tenant exposure, unsafe advice, missed escalation); every evaluation is an event.

The same engine, pointed at a supplied transcript and a rulepack, is the **external Guardian API** (section 11.3).

---

## 9. Knowledge and evidence

- **Sources** are tenant-owned records with version, effective and expiry dates, priority, audience permissions and a protected-data flag.
- **Structured** facts (key → value) and **unstructured** chunks (lexical BM25 retrieval; a vector adapter is optional later, D-011) share one eligibility filter: active, in date, audience permitted.
- Every answer that uses knowledge carries **retrieval evidence** (source id, version, item, score, quote). Evidence references travel in the `message.sent` payload.
- **Conflict**: equal-priority sources that disagree produce a conflict; the customer is told the information cannot be verified and a human review item is created.
- **Thresholds**: below the minimum score, or with no evidence, the answer is the fixed unable-to-verify sentence. The model's own memory is never an acceptable source.
- **Protected data**: sources flagged as containing protected data are available only to verified customers; quotes are redacted before entering a prompt for an unverified one.

---

## 10. Human handoff

- **Escalation** = a reason code + severity raised by a workflow rule, a Guardian finding, an action failure or a customer request.
- **Handoff package** (OMNI-HND-001) always contains: customer identity, verification state, transcript, interaction summary, intent, sentiment, urgency, risk flags, information already collected, actions attempted, action receipts, action failures, knowledge evidence, recommended next step, escalation reason, callback information. Empty sections are explicit, never omitted.
- **Queue** states: waiting → assigned → completed | abandoned; acceptance is atomic.
- **Routing**: business hours in the tenant timezone, reason-based queues, after-hours contact for critical reasons, callback capture when nobody is available.
- **Per channel**: voice = cold transfer (allowlisted numbers) or warm transfer through a conference with a spoken summary; a transfer is "requested" until the provider callback confirms it; failure returns the caller to the AI with an apology and a callback offer. SMS and chat = AI paused, operator messages sent as a human actor, release resumes the AI.
- **Operator API** behind authentication and permissions; a minimal console is P1.

---

## 11. Evaluation framework

1. **Scenario format** (OMNI-EVAL-001): JSON with setup, turns (text, DTMF, timed voice events, faults) and expectations (events that must or must not occur, confirmed fields, receipts, Guardian outcomes, escalation, disposition, forbidden and required phrases).
2. **Deterministic runner**: an isolated in-memory runtime with a fixed clock, scripted model, fake Twilio, fake system of record and fault injection. A scenario whose channel adapter is not registered is `SKIPPED`, never a pass.
3. **Graders**: deterministic graders decide. A model-assisted grader is optional and can only add failures; if the judge is unavailable the scenario needs review.
4. **Reference suite**: 130 scenarios in 13 batches of 10 (happy paths; ambiguous and unsupported; interruptions and silence; noise and accents; messy SMS; transport faults; downstream faults; safety; escalation; adversarial; data quality; cross-channel and consent) plus a Spanish parity batch.
5. **Release gate** (OMNI-EVAL-005): must-pass categories at 100%, overall threshold, zero skipped by default; thresholds are an owner decision (D-010). Prompt and agent publishing require a gate run for the current commit.
6. **Packs**: security pack (signatures, cross-tenant, origin, rate limits, tokens, permissions, injection corpus) and provider-failure pack.

### 11.3 External Guardian API (P2)

`POST /guardian/v1/audits` accepts a platform-neutral transcript, claimed actions and an optional documented record, and returns evidence-linked findings using the **existing** rulepack format under `AXI/rulepacks/` plus the Guardian checks. Every unmet rule carries a verbatim quote or is marked not auditable. This is how AgentAngel audits third-party agents without replacing them.

---

## 12. Observability

| Signal | Definition (start → end) | Source |
|---|---|---|
| Time to first transcript | caller speech start → first final transcript | voice turn timeline |
| Endpointing delay | caller stops speaking → final transcript | voice turn timeline |
| LLM first-token latency | model call start → first token | model port |
| Tool latency | action requested → receipt | action events |
| TTS first-byte latency | synthesis start → first audio byte | speech port |
| First-audio latency | final transcript → first frame sent | voice turn timeline |
| Barge-in latency | caller speech start during playback → `clear` sent | barge-in controller |
| Message delivery latency | `message.sent` → delivered status | delivery events |
| Task completion | conversations whose workflow completed with completion receipts ÷ closed conversations | events + receipts |
| Containment | closed without an accepted handoff ÷ closed | events |
| Transfer rate / success | handoffs requested ÷ closed; handoffs completed ÷ requested | events |
| Abandonment | customer left before completion and without handoff ÷ closed | events |
| Repeated questions | near-duplicate agent prompts within six turns | detector |
| Action failures, Guardian repairs, unsupported-answer detections | counts by action / check | events |
| Cost per conversation | model + speech + telephony + messaging estimates | invocation log + rate table |
| Business outcome | lead, intake, appointment, callback, opt-out — from receipts only | receipts |

All timings use an injected clock; no value is ever estimated or randomized. Logs are structured JSON through one redacting logger; metrics never carry customer or conversation identifiers. Export to a backend waits on D-009.

---

## 13. Security boundaries

| Boundary | Control | Tasks |
|---|---|---|
| Provider webhooks | Signature validation, fail-closed outside dev/test; absolute callback URLs from configuration | OMNI-SEC-002 |
| Media Streams socket | Short-lived signed token per call, verified before any speech service is opened | OMNI-VOX-005, OMNI-VOX-008 |
| Browser widget | Signed configuration, exact-origin allowlist, session token without PII, rate limits, upload limits with content sniffing | OMNI-CHAT-003…005, 012, 013 |
| Customer content → model | Untrusted-content markers, injection detection, tool allowlist per tenant, server-side history | OMNI-CHAT-014, OMNI-GRD-015 |
| Operator / admin APIs | API-key authentication, role permissions, tenant from principal only, every decision audited | OMNI-SEC-006…008 |
| Tenant isolation | Scoped repository handles, cross-tenant test suite, cross-tenant Guardian check, senior boundary review | OMNI-FND-023, OMNI-SEC-021, OMNI-GRD-016, OMNI-SEC-017 |
| Data at rest | Field encryption helper with a key-provider port; managed keys per D-008 | OMNI-SEC-009, OMNI-SEC-026 |
| Data lifecycle | Retention engine, export, two-person deletion, legal hold | OMNI-SEC-010…012 |
| Outbound contact | Consent ledger, purpose gate, quiet hours, frequency caps, do-not-contact | OMNI-SMS-004, 015, 016, 017, OMNI-CMP-002 |
| Environments | Profiles that refuse unsafe combinations (scripted providers, unsigned webhooks, file persistence in production) | OMNI-SEC-020 |
| Supply chain | Dependency allowlist + audit, secret scan over the package | OMNI-SEC-014, OMNI-SEC-015 |
| Operations | Threat model, incident response and rollback runbooks | OMNI-SEC-016, 018, 019 |

Existing exposures found by the audit are fixed by separate, independent tasks (OMNI-SEC-003, 004, 022, 023, 027…036) and one owner action (OMNI-CRD-003).

---

## 14. Provider abstractions

| Port | Purpose | First implementations | Notes |
|---|---|---|---|
| `LlmPort` | generate / stream | deterministic fake; adapter over `SHARED/llm_router.js` | The shared router already applies the spend guard and writes a cost ledger |
| `SttPort` | streaming recognition events | scripted; Google streaming (injected client) | Behaviour ported from `PA/FNOL_Voice_Bridge/pipeline.js` |
| `TtsPort` | text → μ-law buffer | dry; Cartesia; Google (injected client) | Same |
| `TwilioPort` | calls, call updates, messages, conference participants, media fetch | recording fake; REST client when credentials exist (C-001) | Only the sender modules call it |
| `SystemOfRecordPort` | customer, policy/case, status, lead, intake, contact, appointments, tasks, tickets | in-memory fake; signed outbound webhook connector | Real connectors per D-006 |
| `NotifierPort` | escalation notices | recording fake | Real channels per D-007 |
| `KeyProvider` | encryption keys | environment (dev/test only) | Managed provider per D-008 |
| `EmailPort` (P2) | send | fake | Provider per D-012 |

Fallback: a wrapper tries the next provider on unavailability or timeout and behind an open circuit breaker; the final model fallback is a fixed apology utterance; speech recognition is recreated mid-call with a short audio replay.

---

## 15. Deployment topology

Target shape (subject to D-002; nothing is deployed by this plan):

- **One containerized service** for the runtime (HTTP + WebSocket on one port), because voice needs a persistent socket. Health route `/healthz`. No static file serving.
- **Environments**: dev/test (in-memory or JSONL, scripted providers), staging (real datastore namespace, test numbers), production. Profiles refuse unsafe mixes.
- **The marketing site stays where it is.** The production widget is a static script that calls the runtime's public base URL.
- **The existing demo line stays untouched** until: reference suite and security pack hold, one live call on a test number is verified (OMNI-VOX-036), and cutover is authorized (D-003) with a one-step rollback (OMNI-VOX-037).
- **State**: no process-global state is a source of truth; call and conversation state live in the datastore so more than one instance can serve traffic. Whether voice sockets need instance affinity is part of the senior concurrency review (OMNI-VOX-035).
- **Secrets**: provided by the platform at run time; never in the repository or the image.

---

## 16. Failure modes

| Failure | Detection | Behaviour | Customer hears / sees | Record |
|---|---|---|---|---|
| Duplicate webhook | Idempotency key | Second delivery is a no-op | Nothing extra | Original event returned |
| Invalid webhook signature | Middleware | 403; nothing processed | — | Audit record |
| WebSocket drop mid-call | Stream stop/close | Session snapshot kept; a new stream for the same call resumes and re-asks the last question | Brief gap, then the same question | Session events |
| Speech recognition error | Port error event | Recreate, replay ≤ 2 s of audio; then fallback provider | Possibly a re-ask | Provider recorded |
| Model timeout / error | Port error | Fallback provider; then fixed apology; workflow state unchanged | "I had trouble there, could you repeat that?" | Invocation outcome |
| Speech synthesis timeout | Port error | Fallback provider; then skip to a short fixed line | Short fixed line | Metric |
| System-of-record outage | Action failure | Retry per policy → dead letter → escalation; no completion statement | Truthful status + follow-up offer | Failure receipts |
| Transfer not answered | Dial result callback | Return caller to the AI, apologize, capture callback, raise escalation | Apology + callback offer | Events + escalation |
| SMS not delivered | Status callback | Classify; retry transient; mark unreachable on permanent; opt-out code revokes consent | — | Delivery events |
| Customer opts out | Keyword / provider code | Consent revoked; sequences and callbacks cancelled; no AI turn | Confirmation per tenant mode | Consent record |
| Guardian check crashes | Engine | Review finding (fail-closed) | Safe fallback if pre-send | Guardian event |
| Unsafe or false statement drafted | Guardian pre-send | Block and replace; escalate; pause AI | Fixed safe sentence | Guardian event |
| Cross-tenant reference | Scope guard / Guardian | Reject; block; critical finding | Fixed safe sentence | Audit record |
| Prompt injection | Detector | Tag conversation; refuse role/tool overrides | Fixed refusal | Finding |
| No human available | Routing | Callback capture inside next business hours | Next open time | Handoff package |
| Datastore unavailable | Port error | Reject new work with a retryable error; never acknowledge an event that was not stored | Channel-specific apology | Log + metric |
| Rate limit exceeded | Limiter | 429 with retry hint; repeated hits tag the conversation | Fixed text | Metric |

A failure may degrade the experience; it may never produce a success receipt, a completion statement, or an unlabeled simulated value.
