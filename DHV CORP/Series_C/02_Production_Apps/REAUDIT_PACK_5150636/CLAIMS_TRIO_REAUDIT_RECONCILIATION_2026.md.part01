# CLAIMS_TRIO_REAUDIT_RECONCILIATION_2026

- Code / Container SHA: 5150636aa613a5d54a56261e342ee67a19d281d8
- Container Image Digest: sha256:98ae2e857c268e03953c123cb52226182172ac7c61d46ab695b22ae757d9851c
- Cloud Run Serving Revision: projects/gravityclaw-hub-2026/locations/us-central1/services/angel-voice-server/revisions/angel-voice-server-00202-hjc

## Code Changes Included (Raw Summary — Zero Self-Scoring)
1. Pre-route emergency check (detectEmergency EN+ES + low-confidence hazard fail-safe + DTMF 9) wired as Step 1 of /voice, /voice/incoming, /voice/handle, and /twiml/voice-turn ahead of host/demo/language/identity/consent/RAG/clarification, persisting emergency_events to GCP Firestore before spoken transfer.
2. Production +1-469-916-6767 default route switched from composite Demo Host to strict FNOL intake (mode=fnol, hostPhase=null, zero preloaded sample policy).
3. post_call_dashboard.js enrichDemoCallRecord() guard inverted: skipped whenever NODE_ENV===production or K_SERVICE is set or DEMO_ENRICHMENT_ENABLED!==true; uncaptured fields stay "Not captured". Prospect URLs omit PII query parameters.
4. Shared fail-closed SMS compliance gate (STOP ledger, consent, quiet hours); SMS_NOW_OVERRIDE disabled in production; real <Start><Recording recordingStatusCallback="/voice/recording-status"/></Start> + 90-day retention endpoint added.
5. Shared multi-instance durable storage (cloud_durable_store.js via GCP Firestore REST) wired for kill_switch, priority_human_callbacks, emergency_events, tenant_hmac_nonces, call_recordings, and production_call_records.
6. 02_Production_Apps/ and angel-voice-server/ unified to 0 byte drift across all modules (including ivr_consent_and_diversion_verifier.js and cloud_durable_store.js).
7. fnol_300_validator.js split into Production FNOL Suite and Demo Composite Suite with strict success=(passedChecks===totalChecks) and explicit text-only vs audio-driven ASR separation.
