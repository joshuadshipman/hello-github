# ADR-001: Runtime Package Located Outside Statically Served Site

<!-- ARCHITECT DECISION: A-01 -->

## Status
Accepted

## Context
The AgentAngel.io estate operates customer-facing web surfaces alongside backend integration logic. The omnichannel runtime coordinates multi-channel interactions, webhook ingestion, telephony events, AI orchestration, and transactional workflows. Statically served websites, client-side single-page applications, and preview builds hosted under public web roots must maintain an absolute security and operational boundary. Exposing runtime orchestration code, backend configurations, private schema definitions, or server dependencies within public static trees introduces severe risks of credential exposure, accidental client bundle bloat, and security compromise.

## Decision
We locate the omnichannel runtime package at `DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/`, completely isolated and decoupled from any statically served public web assets or front-end client build trees. The package operates as an independent backend service package with its own package manifest, configuration boundaries, internal schema contracts, and domain logic. Public web assets communicate with the omnichannel runtime exclusively through documented, authenticated HTTP and WebSocket API endpoints.

## Consequences
- Strict physical separation is enforced between server-side runtime code and client-facing web bundles.
- Build tooling, bundlers, and static deployment pipelines cannot inadvertently bundle backend secrets, internal schemas, or server modules into client distributions.
- The runtime maintains independent versioning, dependency governance, and lifecycle management without coupling to static site deploy schedules.
- Front-end applications require explicit API communication protocols rather than direct module imports.

## Reversibility
High. Because the runtime is cleanly isolated within its dedicated package directory, relocating the package to an alternate backend directory or standalone repository requires only updating directory paths and deployment targets without refactoring domain logic.
