# Architecture Decision Records (ADRs)

<!-- CANONICAL ENTRYPOINT: DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/docs/adr/README.md -->
<!-- GOVERNANCE LAW: Law T0.1 (Truth & Mandatory Proof), Law T0.4 (Single Canonical Source) -->

This directory contains the accepted Architecture Decision Records (ADRs) governing the **AgentAngel.io Series C Omnichannel Runtime**. These records establish an explicit, immutable architectural foundation and operational rule set for all runtime services, domain models, contracts, and integrations.

## Master Index of Accepted Decisions

| ADR Number | Decision Title | Architect Reference | Status | Link |
|---|---|---|---|---|
| **ADR-001** | Runtime Package Located Outside Statically Served Site | Decision A-01 | Accepted | [ADR-001-runtime-package-location.md](ADR-001-runtime-package-location.md) |
| **ADR-002** | CommonJS Module System and Native node:test Framework | Decision A-02 | Accepted | [ADR-002-commonjs-and-node-test.md](ADR-002-commonjs-and-node-test.md) |
| **ADR-003** | JSON Schema (Draft 2020-12) and Ajv Validation Engine | Decision A-03 | Accepted | [ADR-003-json-schema-and-ajv.md](ADR-003-json-schema-and-ajv.md) |
| **ADR-004** | Ports-and-Adapters Architecture for Persistence | Decision A-04 | Accepted | [ADR-004-ports-and-adapters-persistence.md](ADR-004-ports-and-adapters-persistence.md) |
| **ADR-005** | Append-Only Conversation Event Log | Decision A-05 | Accepted | [ADR-005-append-only-conversation-event-log.md](ADR-005-append-only-conversation-event-log.md) |
| **ADR-006** | Wrap-Not-Fork Shared Estate Modules | Decision A-06 | Accepted | [ADR-006-wrap-not-fork-shared-estate-modules.md](ADR-006-wrap-not-fork-shared-estate-modules.md) |
| **ADR-007** | Twilio REST Behind an Injected Port | Decision A-07 | Accepted | [ADR-007-twilio-rest-injected-port.md](ADR-007-twilio-rest-injected-port.md) |
| **ADR-008** | Receipts Before Completion Claims | Decision A-08 | Accepted | [ADR-008-receipts-before-completion-claims.md](ADR-008-receipts-before-completion-claims.md) |

---

## Architectural Guidelines & Conformance Rules

1. **Isolation & Security Boundary**: The runtime package remains strictly isolated from public client asset trees. Server secrets, schema definitions, and domain engines must never be coupled with static web distributions.
2. **Deterministic Module Architecture**: CommonJS and native `node:test` provide low-overhead, hermetic execution across all execution environments without external runner dependencies.
3. **Strict Schema Contracts**: All cross-service events, messages, attachments, workflow states, and receipts are validated against JSON Schema Draft 2020-12 specifications.
4. **Hexagonal Persistence**: Domain logic depends exclusively on abstract repository ports. In-memory adapters guarantee fast, hermetic test execution, while append-only and relational adapters manage durable state.
5. **Event-Sourced Immutability**: All multi-channel interactions are modeled as immutable event logs. State transitions are derived through deterministic projections.
6. **Zero Duplication**: Shared estate tooling, security scanners, and governance gates are wrapped rather than forked, preserving Law T0.4.
7. **Injected Carrier Ports**: External telephony and messaging integrations are mediated through injected port interfaces, eliminating external network dependencies during automated verification.
8. **Receipt-Driven Execution**: No asynchronous action or state change may be considered complete without generating a cryptographically verifiable or physical on-disk receipt.
