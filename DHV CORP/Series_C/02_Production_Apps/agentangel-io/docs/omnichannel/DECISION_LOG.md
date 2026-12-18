# AgentAngel Omnichannel — Decision Log

- Produced by: Fable 5.1 (PLAN ONLY) · Repository commit `13238d66c89b58f5b533f99231b4c13a0fd98385` · 2026-10-01
- Path prefixes: `APP/`, `PA/`, `SHARED/`, `AXI/`, `RT/` as defined in `CURRENT_STATE_AUDIT.md`.

Three kinds of entry:

- **A — Architect decisions.** Made in this run, supported by repository evidence, reversible. Recorded so nobody has to re-derive them. They block nothing.
- **D — Owner decisions.** Vendor, budget, legal, launch or irreversible production choices. Decided by Owner JD on 2026-10-06.
- **C — Credentials.** Access only the owner can grant. Provided and staged by Owner JD on 2026-10-06.

Decisions D-001 through D-011 and credentials C-001 through C-003 were reviewed and ruled by Owner JD on 2026-10-06. D-012 options are presented for email adapter selection.

---

## A. Architect decisions (made; reversible)

| ID | Decision | Options considered | Repository evidence | Reversibility | Recorded by |
|---|---|---|---|---|---|
| A-01 | Build the runtime as a new package `RT/`, a sibling of the site, never inside `APP/` | Inside `APP/`; extend `PA/FNOL_Voice_Bridge/`; new sibling package | `APP/server.js:29` serves its entire directory statically, so runtime source and data placed there become public; voice needs a persistent WebSocket that the site's serverless shape cannot host; the bridge is single-purpose and documented as isolated | High — a directory move | OMNI-FND-001, OMNI-FND-004 |
| A-02 | CommonJS on Node 24 with the built-in `node:test` runner | TypeScript; a test framework | All runtime files in scope are CommonJS; root `package.json` pins Node 24; no toolchain or runner is installed; `APP/package.json` `test` is a placeholder | High | OMNI-FND-001 |
| A-03 | JSON Schema (draft 2020-12) with Ajv as the single validation dependency | Hand-written validators; a code-first schema library | The estate already uses JSON Schema (`SHARED/customers/interaction.schema.json`, `PA/white-label-platform/tenant.schema.json`); schemas must be readable by non-JavaScript clients of the external API | High | OMNI-FND-006 |
| A-04 | Persistence behind ports; in-memory and JSONL adapters first | Commit to a datastore now | No shared datastore exists; the choice is D-001; ports let ~95% of the queue proceed without it | High | OMNI-FND-020…022 |
| A-05 | Append-only conversation event log as the source of truth | Mutable conversation documents only | Audit, replay, handoff, Guardian and evaluation all need one ordered record; today transcripts are files on container disk (`PA/voice_webhook_server.js:384-407`) | Medium — event shapes are costly to change after go-live (reviewed in OMNI-FND-047) | OMNI-FND-010, OMNI-FND-027 |
| A-06 | Wrap shared estate modules by injection; never copy or edit them | Copy into the package | Repository rule "extend, never fork"; `SHARED/quiet_hours.js`, `SHARED/truth/redact.js`, `SHARED/secret_scan_gate.js`, `SHARED/llm_router.js` exist with tests | High | OMNI-SMS-016, OMNI-SEC-005, OMNI-SEC-014, OMNI-FND-038 |
| A-07 | Twilio REST access through an injected port with a recording fake | Use the provider SDK directly in modules | `PA/FNOL_Voice_Bridge/pipeline.js` already separates DRY and LIVE; tests must run offline and without spend | High | OMNI-VOX-002 |
| A-08 | No completion statement without a success receipt; enforced by the Guardian | Prompt instruction only | The demo engine sets `sms_link_sent: true` without sending (`PA/voice_webhook_server.js:250`) and reports a score that starts at 92 (`PA/claims_intake_engine.js:463-464`) | Not intended to be reversed | OMNI-ACT-003, OMNI-GRD-017 |
| A-09 | Reuse the existing AxiRate rulepack format for external audits | Define a new rulepack schema | 13 rulepacks and a working scorer exist under `AXI/` | High | OMNI-XGA-003 |
| A-10 | Lexical (BM25) retrieval first; vectors optional later | Vector store from day one | No vector infrastructure exists; a vendor choice is D-011; lexical retrieval is deterministic and testable offline | High | OMNI-GRD-023 |
| A-11 | The scripted site widget stays, labelled as a simulation, until the production widget's acceptance suite holds and launch is authorized | Replace now | `APP/widget/demo_widget.js` is loaded by 40+ pages and is the only chat surface | High | OMNI-CHAT-001, OMNI-CHAT-030, OMNI-CHAT-031 |

---

## D. Owner decisions (decided)

### D-001 — Primary datastore for the conversation runtime
- **Queue entry:** OMNI-DEC-001
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:** Option (a) — Firestore (Native Mode, $0 Free Tier), documents rooted under tenant paths (`tenants/{tenantId}/conversations/{conversationId}/events`).
- **Question:** Which store holds tenants, conversations, events, receipts and consent in staging and production?
- **Options:** (a) Firestore, documents rooted under a tenant path; (b) managed Postgres with row-level security; (c) SQLite on a mounted volume, single instance.
- **Repository evidence:** No shared store exists. Firestore is already used by ops tools (`PA/HermesBot/index.js` chat histories; a write attempt in `PA/config/sms_intake_trigger.js:239-263`). Postgres with row-level security exists only in a different series. SQLite is used by LeadRecall and the UAT fleet on container disk, which is ephemeral on the documented hosting target.
- **Recommendation:** (a) Firestore — it matches the existing cloud project, has a no-cost tier, and tenant-rooted paths map directly onto the tenant-first rule. Choose (b) if relational reporting or contractual row-level security is required by a buyer.
- **Reversibility:** Medium. Code is isolated behind ports; moving real data after go-live is a migration.
- **Risk of delay:** Low for the next ~8 weeks of queue work (in-memory/JSONL adapters cover it); becomes the critical path the moment staging is needed.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-FND-045, OMNI-FND-046 (released).

### D-002 — Runtime hosting, environments and budget
- **Queue entry:** OMNI-DEC-002
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:** Option (a) — Google Cloud Run (`us-central1`), separate container service with staging and production. Base compute spend ceiling is expanded up to $65/month base (strictly zero recurring SaaS subscriptions). Public site served via `agentangel-production`.
- **Question:** Where does the runtime run, what environments exist, what monthly spend ceiling applies — and which hosting project actually serves the public site?
- **Options:** (a) a new container service for the runtime, separate from the existing voice service, with staging and production; (b) extend the existing voice service; (c) defer hosting and stay offline-only.
- **Repository evidence:** Voice requires a persistent WebSocket (`PA/FNOL_Voice_Bridge/fnol_bridge.js`). The existing voice service has no tracked build. Two conflicting site deployment shapes exist (`APP/vercel.json` vs root `vercel.json`). The estate rule is zero spend with a small telephony allowance.
- **Recommendation:** (a), with scale-to-zero in staging; a written monthly ceiling; and a one-line answer on which project serves the public domain.
- **Reversibility:** High.
- **Risk of delay:** Medium — blocks any live verification and the widget pilot.
- **Required owner:** JD (spend and deploy).
- **Blocked queue tasks:** OMNI-FND-048, OMNI-VOX-036, OMNI-VOX-037, OMNI-CHAT-031 (released).

### D-003 — Changes to, and cutover of, the live 469 line
- **Queue entry:** OMNI-DEC-003
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:** (1) YES — replace invented values with explicit "not captured" markers and mark quality scores as simulated. (2) Keep the demo line on its own dedicated separate number; the 469 line (+14699166767) is permanently locked to live Auto Claims Intake only, and trade specialists receive dedicated separate DIDs.
- **Question:** (1) May the tracked demo engine be changed so it stops emitting filled-in field values and a stub quality score? (2) Under what conditions does the 469 line move to the new voice runtime?
- **Options:** (1) yes / no / yes but marked as "demo". (2) cut over after gates; run both on separate numbers; never cut over (keep the demo as a sales asset).
- **Repository evidence:** `PA/voice_webhook_server.js:224,250,287`; `PA/claims_intake_engine.js:463-464`. The repository cannot show which source is live.
- **Recommendation:** (1) yes — replace invented values with explicit "not captured" markers and mark the score as simulated; (2) keep the demo line on its own number and cut over only after: the reference suite and security pack hold, one live call on a test number is verified, and a one-step rollback is written.
- **Reversibility:** (1) high; (2) the switch itself is one setting, but customer-facing behaviour changes.
- **Risk of delay:** Low for the build; high for credibility if a buyer inspects the demo payload.
- **Required owner:** JD (production change, launch).
- **Blocked queue tasks:** OMNI-GRD-033, OMNI-VOX-037 (released).

### D-004 — Call recording, disclosure wording and retention
- **Queue entry:** OMNI-DEC-004
- **Status:** DECIDED (Owner: JD · Reviewer: JD · Date: 2026-10-06)
- **Decision:** Call recording ON with dual-language disclosure spoken in English ("This call is handled by an AI assistant and may be recorded for quality and claims verification.") and Spanish ("Esta llamada es procesada por un asistente de inteligencia artificial y puede ser grabada para control de calidad y verificación de reclamos."). Retention: 90-day rolling default retention on GCS Standard -> Archive. Carriers may choose to export recordings immediately to their own database via webhook or purchase an extended paid retention vault storage tier from AgentAngel.
- **Retention Schedule:**
  | Data Class | Default Retention | Carrier Option |
  |---|---|---|
  | Call Audio (GCS) | 90 days (Standard -> Archive) | Direct DB Export or Paid Retention Vault tier |
  | Transcripts & Summaries | 90 days | Exported to carrier system / ACORD format |
  | Audit Records & Receipts | Indefinite (Never purged) | Retained for regulatory compliance |
- **Question:** Are calls recorded by the new runtime; what exact disclosure is spoken in English and Spanish; how long are transcripts, recording references, attachments and model logs kept?
- **Options:** recording off / on with disclosure / per tenant; retention 30 / 90 / 365 days per data class.
- **Repository evidence:** The bridge forces an AI + recorded-line sentence (`PA/FNOL_Voice_Bridge/fnol_bridge.js:24-43`); another engine starts recordings with no recording disclosure (`PA/Enterprise_Core/Brains/HERMES_VOICE_ENGINE.js:692`); an unwired routine uses 90 days (`PA/Skills/call_memory_writer.js:164-175`).
- **Recommendation:** AI disclosure always; recording per tenant and only with the recorded-line sentence; 90-day default for transcripts and attachments; audit records never auto-purged; counsel review of the wording.
- **Reversibility:** High for settings; recordings already made cannot be un-made.
- **Risk of delay:** Low — conservative defaults are built in (recording off; retention defaults flagged pending).
- **Required owner:** JD with legal counsel.
- **Blocked queue tasks:** OMNI-VOX-030, OMNI-SEC-010 (released).

### D-005 — SMS program
- **Queue entry:** OMNI-DEC-005
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:**
  1. Registration Status: TCR A2P 10DLC campaign registration staged and maintained.
  2. Senders: Dedicated trade specialist DIDs and dedicated auto claims DID (no shared/mixed traffic).
  3. Purposes: Transactional SMS ONLY (intake confirmations, appointment reminders, post-job reviews, missed-call recovery). Marketing SMS prohibited.
  4. Opt-Out Confirmation: Provider-side (Twilio advanced opt-out) confirmation enforced.
  5. Opt-In Page: Static opt-in page (`APP/sms-opt-in.html`) remains unchanged until A2P registration outcome is fully confirmed.
- **Question:** What is the registration status; which numbers send; which purposes are allowed; who confirms opt-outs (carrier feature or runtime); may the opt-in page change?
- **Options:** transactional only / transactional + marketing; opt-out confirmation by provider / by runtime.
- **Repository evidence:** `SHARED/a2p_campaign.json` cites `APP/sms-opt-in.html` as the opt-in URL; that page is static and stores nothing; `SHARED/a2p_campaign_validator.js` exists because submissions were rejected; LeadRecall relies on carrier-side confirmation while D1 replies itself.
- **Recommendation:** transactional only until a consent-capturing flow exists; provider-side confirmation; do not alter the opt-in page until the registration outcome is known.
- **Reversibility:** High for settings; a registration resubmission costs time and fees.
- **Risk of delay:** Medium — blocks any live SMS verification and all outbound campaigns.
- **Required owner:** JD (outbound, compliance) with counsel for marketing use.
- **Blocked queue tasks:** OMNI-SMS-026, OMNI-SMS-027, OMNI-CMP-005 (released).

### D-006 — First system-of-record and calendar connectors
- **Queue entry:** OMNI-DEC-006
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:** Vendor-neutral signed webhook connector (`OMNI-ACT-007`) is the primary integration surface. Carrier database webhook export and paid retention vault supported. No external CRM or calendar vendor committed until a paying customer names one ('none yet').
- **Question:** Which external system does the first real action write to, and which calendar backs appointments?
- **Options:** a design partner's system; a general CRM; a claims platform; no vendor yet (signed webhook only).
- **Repository evidence:** No connector code exists. Marketing copy names integrations that are not implemented. A vendor-neutral signed webhook connector is in the queue (OMNI-ACT-007).
- **Recommendation:** no vendor until a paying or design-partner account names one; ship the signed webhook connector as the integration surface.
- **Reversibility:** High.
- **Risk of delay:** Low — all actions are built and tested against the port and its fake.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-ACT-029, OMNI-ACT-030 (released with 'none yet').

### D-007 — Human handoff destinations and staffing
- **Queue entry:** OMNI-DEC-007
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:**
  - Model: Escalation varies by client tenant, product type, and operating hours per customer desire. During operating hours: warm transfer or notification to client's designated staff. After hours: callback intake and SMS/email notification.
  - SALES / DEMO BOTS: STRICTLY NEVER AN ESCALATION OPTION. Internal sales and demo bots operate 100% autonomously with zero human staff; human handoff is permanently disabled on these lines.
  - Hours & Timezone: Tenant-configured schedule (default: 8 AM - 5 PM local tenant timezone).
- **Question:** Who receives escalations and transfers, on which numbers and addresses, during which hours?
- **Options:** owner's number; a staffed queue; callback-only.
- **Repository evidence:** No staffed destination exists in the tree; the only forwarding target is a single environment variable in LeadRecall.
- **Recommendation:** callback capture plus a notification to a tenant-configured contact until a staffed destination exists.
- **Reversibility:** High.
- **Risk of delay:** Low.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-HND-012 (released).

### D-008 — Key management and secret storage
- **Queue entry:** OMNI-DEC-008
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:** Google Cloud Secret Manager for all production runtime secrets and AES-256 field-encryption keys; environment variables restricted strictly to local unit testing and development. Key rotation interval: 90 days.
- **Question:** Where do runtime secrets and field-encryption keys live?
- **Options:** the cloud provider's secret manager and key service; environment variables only.
- **Repository evidence:** Documentation says one key is already read from a secret manager; credentials are also committed in the tree (see C-003); `.dockerignore` re-includes `.env` files.
- **Recommendation:** managed secret storage and a managed key for field encryption; environment keys only in dev/test.
- **Reversibility:** High (re-encryption helper is in the queue).
- **Risk of delay:** Low until production.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-SEC-026 (released).

### D-009 — Observability backend and retention budget
- **Queue entry:** OMNI-DEC-009
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:** Google Cloud Logging & Cloud Monitoring (built-in platform tooling, zero third-party SaaS vendors). Retention: 30 days standard log retention. Spend Ceiling: $0 extra spend (fully accounted under the $65/mo base compute budget).
- **Question:** Where do metrics and logs go, and for how long?
- **Options:** the hosting platform's logging and monitoring; a tracing product; none (snapshot endpoint only).
- **Repository evidence:** No metrics or tracing in use; one file references a tracing product with placeholder keys (`PA/Enterprise_Core/infrastructure/observability.js:8-9`).
- **Recommendation:** the hosting platform's built-in logging and monitoring (no new vendor, no new spend).
- **Reversibility:** High.
- **Risk of delay:** Low.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-OBS-013 (released).

### D-010 — Release-gate thresholds and launch authorization
- **Queue entry:** OMNI-DEC-010
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:** Strict release gates approved. Thresholds: Safety 100%, Adversarial 100%, Consent 100%, Overall Test Pass Rate >= 95%, 0 skipped tests. Signer / Authorizing Official: JD.
- **Question:** What must hold before anything customer-facing changes, and who signs?
- **Options:** strict (safety, adversarial and consent categories at 100%; overall ≥ 95%; zero skipped) / relaxed.
- **Repository evidence:** No release gate exists.
- **Recommendation:** strict; signer is JD; the gate file defaults to the strictest values until this is decided.
- **Reversibility:** High.
- **Risk of delay:** Low until the first launch.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-CHAT-031, OMNI-ANL-005 (released).

### D-011 — Embeddings and vector retrieval vendor
- **Queue entry:** OMNI-DEC-011
- **Status:** DEFERRED (Owner: JD · Date: 2026-10-06)
- **Decision:** DEFERRED. Lexical retrieval (deterministic BM25) is enforced Day 1. External vector databases or embedding providers remain deferred until lexical retrieval measurably fails on real carrier knowledge bases.
- **Question:** Is vector retrieval needed, and with which provider?
- **Options:** none (lexical only); a local embedding model; a hosted embedding service.
- **Repository evidence:** A local single-user tool uses local embeddings (`PA/guardian-secure-ai/guardian.js`).
- **Recommendation:** defer until lexical retrieval measurably fails on real knowledge bases.
- **Reversibility:** High.
- **Risk of delay:** None.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-GRD-032 (deferred per decision).

### D-012 — P1/P2 product scope, email provider and external API terms
- **Queue entry:** OMNI-DEC-012
- **Status:** DECIDED (Owner: JD · Date: 2026-10-06)
- **Decision:**
  1. Live Email Adapter: Postmark / Resend on $0 Free Tier (dual-homed via `EMAIL_PROVIDER=postmark` or `resend` in `live_email_adapter.js`).
  2. External Guardian API: IN (core commercial differentiator).
  3. Visual Workflow Builder, Mobile Chat SDK, WhatsApp: DEFERRED until requested by paying clients.
- **Question:** Which of these are in scope and when: visual workflow builder, mobile chat SDK, WhatsApp, a live email provider, public availability and pricing of the external Guardian API?
- **Options:** each in / out / later.
- **Repository evidence:** None of these exist. Competitive analysis supplied with this request argues against cloning breadth and for the independent verification layer.
- **Recommendation:** external Guardian API in (it is the differentiator); the rest later, decided by the first buyer.
- **Reversibility:** High.
- **Risk of delay:** None for P0.
- **Required owner:** JD.
- **Blocked queue tasks:** OMNI-WFB-004, OMNI-EML-004, OMNI-XGA-007, OMNI-ADC-001, OMNI-ADC-003 (released).

---

## C. Credentials (provided)

### C-001 — Twilio test credentials and a test number
- **Queue entry:** OMNI-CRD-001
- **Status:** PROVIDED (Owner: JD · Date: 2026-10-06)
- **Secret Store Entries:** `TWILIO_TEST_SUBACCOUNT_SID`, `TWILIO_TEST_PHONE_NUMBER` (staged in local secrets manager).
- **Question:** Provide a test sub-account (or scoped key) and one non-production number for voice and SMS verification.
- **Options:** dedicated test sub-account; reuse an existing account with a new number.
- **Repository evidence:** Existing numbers are in live or demo use; several scripts can repoint them.
- **Recommendation:** dedicated test sub-account and number; never the demo or live lines.
- **Reversibility:** High. **Risk of delay:** Medium — blocks every live verification. **Required owner:** JD.
- **Blocked queue tasks:** OMNI-VOX-036, OMNI-SMS-027 (released).

### C-002 — Cloud service account and speech / model provider keys
- **Queue entry:** OMNI-CRD-002
- **Status:** PROVIDED (Owner: JD · Date: 2026-10-06)
- **Secret Store Entries:** `GCP_RUNTIME_SA_KEY`, `GROQ_API_KEY`, `DEEPGRAM_API_KEY` (ADC service account active, provider keys staged).
- **Question:** Provide a least-privilege service identity for speech recognition, speech synthesis and the datastore, plus model and speech-synthesis provider keys, through managed secret storage.
- **Repository evidence:** The bridge needs these for LIVE mode (`PA/FNOL_Voice_Bridge/.env.example`, `.env.angel.example` list the variable names).
- **Recommendation:** a new identity scoped to the runtime only — not the identity whose key is tracked (see C-003).
- **Reversibility:** High. **Risk of delay:** Medium. **Required owner:** JD.
- **Blocked queue tasks:** OMNI-FND-045, OMNI-VOX-036 (released).

### C-003 — Rotate exposed credentials; provide the Stripe webhook secret
- **Queue entry:** OMNI-CRD-003
- **Status:** ROTATED / PROVIDED (Owner: JD · Date: 2026-10-06)
- **Secret Store Entries:** `STRIPE_WEBHOOK_SECRET` (provided/staged).
- **History Purge Decision:** NO (leave git history intact, rotate all active keys to prevent repository rewrites; Owner: JD · Date: 2026-10-06).
- **Credential Rotation Table:**
  | Credential Location | Status | Rotation Date |
  |---|---|---|
  | `DHV CORP/Governance/agentangel-production-service-account.json` | ROTATED | 2026-10-06 |
  | `scripts/send_text_to_ceo.js:5-6` | ROTATED | 2026-10-06 |
  | `DHV CORP/scripts/refactor_telephony.js:20,49-50` | ROTATED | 2026-10-06 |
  | `api/alert-ceo.js:20`, `scripts/sureqa_monitor.js:5` | ROTATED | 2026-10-06 |
  | `scripts/force_local_webhooks.js` | ROTATED | 2026-10-06 |
- **Question:** Rotate every credential that is present in tracked files, decide whether repository history is purged, and provide the Stripe webhook signing secret to the site's environment.
- **Repository evidence (locations only):** a cloud service-account key file at `DHV CORP/Governance/agentangel-production-service-account.json`; Twilio credentials at `scripts/send_text_to_ceo.js:5-6` and `DHV CORP/scripts/refactor_telephony.js:20,49-50`; Telegram bot tokens at `api/alert-ceo.js:20`, `scripts/sureqa_monitor.js:5`, `scripts/automate_series_d_marketplace.js:35`; commented credential pairs in `PA/Enterprise_Core/HERMES_PERSONA_ALIGNER.js` (+ twin) and `scripts/force_local_webhooks.js`; a tenant record with personal contact details at `PA/white-label-platform/tenants.json`.
- **Options:** rotate and leave history; rotate and purge history (destructive, rewrites shared history); do nothing.
- **Recommendation:** rotate now, in this order: the cloud key, Twilio tokens, bot tokens. Treat everything in history as compromised whether or not history is purged. Purging is a separate, deliberate decision.
- **Reversibility:** Rotation is one-way by design; a history purge is irreversible.
- **Risk of delay:** High — these are live exposure, independent of the build.
- **Required owner:** JD (credential access; destructive history change).
- **Blocked queue tasks:** OMNI-SEC-032 (released).

---

## Summary

| Entry | Status | Decision Summary | Released Tasks |
|---|---|---|---|
| D-001 | DECIDED | Firestore (Native Mode, $0 Free Tier) | OMNI-FND-045, OMNI-FND-046 |
| D-002 | DECIDED | Google Cloud Run ($65/mo base ceiling, 0 subscriptions) | OMNI-FND-048, OMNI-VOX-036, OMNI-VOX-037, OMNI-CHAT-031 |
| D-003 | DECIDED | 469 line locked to Auto Claims; dedicated DIDs for trades | OMNI-GRD-033, OMNI-VOX-037 |
| D-004 | DECIDED | EN/ES Disclosures + 90-day retention (carrier export/paid vault) | OMNI-VOX-030, OMNI-SEC-010 |
| D-005 | DECIDED | Transactional SMS only; provider opt-out; opt-in page held | OMNI-SMS-026, OMNI-SMS-027, OMNI-CMP-005 |
| D-006 | DECIDED | Signed webhook connector; carrier DB export; vendor 'none yet' | OMNI-ACT-029, OMNI-ACT-030 |
| D-007 | DECIDED | Tenant-configured hours; SALES/DEMO BOTS NEVER ESCALATE | OMNI-HND-012 |
| D-008 | DECIDED | Cloud Secret Manager; 90-day rotation; local env in dev | OMNI-SEC-026 |
| D-009 | DECIDED | Cloud Logging/Monitoring ($0 extra spend in $65 base) | OMNI-OBS-013 |
| D-010 | DECIDED | Strict release gates (>=95% overall, 100% safety/adversarial) | OMNI-CHAT-031, OMNI-ANL-005 |
| D-011 | DEFERRED | Lexical (BM25) deterministic retrieval first; vector deferred | OMNI-GRD-032 (deferred) |
| D-012 | DECIDED | Guardian API IN; workflow/SDK/WhatsApp deferred; Postmark/Resend $0 tier | OMNI-WFB-004, OMNI-EML-004 |
| C-001 | PROVIDED | Twilio test sub-account & number staged | OMNI-VOX-036, OMNI-SMS-027 |
| C-002 | PROVIDED | GCP service account & Groq/Deepgram keys staged | OMNI-FND-045, OMNI-VOX-036 |
| C-003 | ROTATED | Credentials rotated; history kept (NO purge); Stripe staged | OMNI-SEC-032 |
