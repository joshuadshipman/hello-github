# voice_webhook_server.js — Export & Trigger/Alert Audit (NTLB-GEMINI3-PILLAR-3-AGENT-01)

- **Target:** `C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/voice_webhook_server.js` (390,948 bytes, 5,724 lines, mtime 2026-11-02 14:16)
- **Self-test:** `tests/voice_webhook_server_export_audit.selftest.js` (in this directory)
- **Run date:** 2026-11-04

## Scope note
The target isn't tracked in this lane branch. It was deleted from this branch's history by `290ee9703`
(2026-10-21, "brain: ingest note …"), and `main:` doesn't contain it either. This lane may not edit the shared
main checkout. So the deliverable is a **non-destructive runtime audit harness** that loads the DoD target path
read-only, plus the findings below. Nothing in the target file was changed.

## What the self-test does (runtime only, no regex-on-source checks)
1. `require()`s the target with the following safety measures in place:
   - Twilio, Stripe and LLM environment variables are scrubbed.
   - Every fs write is intercepted (recorded, not executed).
   - All non-loopback HTTP and `fetch` calls are blocked.
2. Checks that all **52 exports** are present and have the right type.
3. Checks the voice routing lock (T1.7/T1.32): 469 → claims, even when `?specialist=plumbing` is passed; 972 → cos_hermes; `DID_MAP` is frozen and has no duplicates.
4. Runs the pure helpers on real input and checks the output: `escapeXml`, `maskPhoneNumber`, `maskPiiText`, `sanitizeCallForPublic`, `haversineMiles`, `parseBinaryExif`, the μ-law encode→decode round trip, `affirmative`, `classifyHostIntent`, `sanitizeSpokenText`, and `buildMultiVoiceTXML` (TwiML envelope, escaping, `<Hangup/>`).
5. Checks `buildACORDPayload`, `calculateDynamicAxiScore`, and the `isAxirateAuthorized` auth gate.
6. Exercises the alert paths: `sendMissedCallRecoverySms` (claims vs. trades two-domain routing, TCPA STOP text, null when there is no ANI) and `savePartialSession` (24h TTL key).
7. Starts the server on `127.0.0.1:0`, then sends `GET /health`, `GET /axirate/calls` without auth (checks for PII leaks), and a request to an unknown route.
8. Negative control: run against a stub target, it exits 1 (71/77 checks fail). The harness can fail.

## Findings (advisory — need a lane with write access to the canonical file)
| ID | Sev | Detail | Suggested fix |
|---|---|---|---|
| AXIRATE-HARDCODED-FALLBACK-TOKEN | P0 | `AXIRATE_ADMIN_TOKEN` falls back to a literal token in source (line 401). If the env var is unset, anyone with the repo can open `/axirate/calls` and `/outbox`. `TENANT_HMAC_MASTER_SECRET` (line 418) has the same pattern. | Fail closed: if the env var is unset, `isAxirateAuthorized` returns false and tenant HMAC is rejected. |
| T1.29c-ACORD-NOT-PRELIMINARY | P1 | `buildACORDPayload` output has no `Record Type: Preliminary` / TX Ins. Code §4101 stamp. | Add `record_type: 'Preliminary'` and a disclaimer field. |
| MISSED-CALL-SMS-STATUS-FABRICATED | P1 | `sendMissedCallRecoverySms` writes `status: 'DISPATCHED_UNDER_5S'` but never calls Twilio. It only appends a JSON row. | Use `QUEUED_LOCAL` until a real send confirms (the send itself sits behind the 📤 gate). |
| SAFE-REQUIRE-STUBBED-SEAMS | P1 | 3 seams load as no-op stubs: `./Command_Center/stripe_rosca_webhook_handler`, `./Command_Center/ivr_consent_and_diversion_verifier`, `../../../../scripts/expected_prospect_batch_harvester`. | Fix the paths or vendor the modules. |
| CWD-RELATIVE-STORE-WRITES | P2 | The partial-session and missed-call stores write to both `process.cwd()/data` and `__dirname/data`. This is the same stray-copy class as GOV-LIVE-CALLS-STORE-WRITER-01. | Use one absolute canonical path. |
