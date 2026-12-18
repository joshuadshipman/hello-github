# ADR-004: Ports-and-Adapters Architecture for Persistence

<!-- ARCHITECT DECISION: A-04 -->

## Status
Accepted

## Context
The omnichannel runtime must persist diverse entities including conversation events, messages, attachments, workflow state projections, and action records. Directly embedding specific database client calls (such as PostgreSQL, SQLite, Firestore, or raw filesystem I/O) into domain services tightly couples business workflows to infrastructure details. This tight coupling impedes hermetic automated unit testing, prevents running lightweight test harnesses without external database servers, and makes storage backend changes disruptive.

## Decision
We adopt a Ports-and-Adapters (Hexagonal Architecture) pattern for all persistence requirements. Core domain logic and workflow engines interact solely with abstract persistence interfaces (Ports). Concrete storage implementations (Adapters) are injected at runtime initialization. Supported adapters include an in-memory repository for high-speed deterministic test suites, an append-only file-based adapter for local development, and relational/document database adapters for production environments.

## Consequences
- Complete decoupling of domain workflows, event processing, and business rules from physical data stores.
- Enables lightning-fast, hermetic unit and integration testing without database dependencies or network I/O.
- Simplifies operational migrations and environment-specific setups by swapping adapters via configuration.
- Requires defining clean, explicit repository interfaces and maintaining adapter conformance test suites.

## Reversibility
High. Because domain code depends strictly on abstract interfaces rather than concrete database drivers, introducing new storage engines or replacing existing adapters requires zero changes to core domain logic.
