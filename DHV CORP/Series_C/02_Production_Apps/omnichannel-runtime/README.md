# Omnichannel Runtime

Nothing here is deployed.

## Purpose
The omnichannel-runtime package provides a unified execution engine for cross-channel enterprise communications (voice, SMS, web chat, Twilio telephony, email). It establishes standardized tenancy, idempotency, consent tracking, conversation state persistence, and AI agent execution across all customer interaction surfaces.

## Layout
The codebase is structured into the following architectural modules:
- `src/contracts`: Core protocol types, request/response models, and system interfaces.
- `src/config`: Runtime configuration, environment bindings, and validation rules.
- `src/tenancy`: Multi-tenant isolation and organizational routing contexts.
- `src/persistence`: Transactional stores and session state managers.
- `src/identity`: Caller ID resolution, user profiles, and CRM mappings.
- `src/conversation`: Turn state machine, transcript buffers, and context windows.
- `src/idempotency`: Deduplication keys and lock managers.
- `src/consent`: Regulatory opt-in/opt-out compliance (TCPA, 10DLC).
- `src/workflow`: Deterministic orchestration graphs and state advance logic.
- `src/agent`: LLM prompt construction, model router dispatch, and memory retrieval.
- `src/actions`: Tool integrations, appointment scheduling, and CRM writes.
- `src/guardian`: Safety policies, guardrails, and compliance enforcement.
- `src/knowledge`: Grounded retrieval, business FAQs, and pricing matrices.
- `src/handoff`: Live operator warm transfers and escalation routing.
- `src/channels/`: Transport adapters (voice, sms, chat, twilio, email).
- `src/security`: Signature verification, token governors, and rate limiters.
- `src/observability`: Structured telemetry, metrics, and latency budgets.
- `src/server`: HTTP/WebSocket transport endpoints.
- `schemas/`: JSON schema definitions.
- `eval/`: Offline evaluation benchmarks.
- `docs/`: Technical architecture documentation.
- `test/`: Automated test harness and fixtures.

## Testing
Unit and integration tests are executed using Node.js's built-in test runner (`node:test`) with zero external dependencies:
```bash
npm test
# or directly:
node --test "test/**/*.test.js"
```

## Deployment Status
This package is currently in foundation scaffold state (Stage 1 / Baseline).
Nothing here is deployed.

## Governance
This package adheres strictly to Dub Hujar Ventures LLC Operational Law and SOT specifications (Law T0.1 Truth & Verification, Law T1 Safety & The Four Gates, Law T3 Quality & Validation). All changes require automated verification before commit.
