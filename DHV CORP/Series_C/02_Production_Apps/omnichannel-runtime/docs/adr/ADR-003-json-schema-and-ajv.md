# ADR-003: JSON Schema (Draft 2020-12) and Ajv Validation Engine

<!-- ARCHITECT DECISION: A-03 -->

## Status
Accepted

## Context
The omnichannel runtime coordinates heterogeneous payloads across multiple communication channels, including polymorphic conversation events, message envelopes, media attachments, multi-step workflow states, action requests, and escalation packages. Imperative validation logic spread throughout route handlers and domain services inevitably suffers from specification drift, partial verification, inconsistent error responses, and maintenance debt. Furthermore, schemas must serve as machine-readable specifications consumable by documentation, mock generators, and client SDKs.

## Decision
We establish JSON Schema (Draft 2020-12) compiled with `ajv` (along with `ajv-formats`) as the canonical data validation framework for all runtime contracts. All schemas reside in `schemas/*.schema.json`, and all validation is executed through a centralized schema validation helper. Runtime inputs, external payloads, and internal state transitions are validated against these strict, declarative schemas prior to processing.

## Consequences
- Single declarative source of truth for all domain entities, event envelopes, and API payloads.
- High-performance, compiled schema validation via Ajv with standardized error formatting.
- Schemas can be exported, referenced, or inspected independently of JavaScript runtime code.
- Strict schema enforcement guarantees data integrity across storage layers and cross-service communication.
- Requires maintaining JSON Schema files alongside code and compiling schemas during startup or test runs.

## Reversibility
Medium. The schemas themselves are standard JSON Schema Draft 2020-12 specifications. If a different validator (e.g., TypeBox, Zod, or an alternative JSON Schema engine) is adopted in the future, the schemas can be translated or recompiled without rewriting domain models.
