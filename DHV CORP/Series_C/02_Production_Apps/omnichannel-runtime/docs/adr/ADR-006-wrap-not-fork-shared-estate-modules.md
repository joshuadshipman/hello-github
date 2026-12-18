# ADR-006: Wrap-Not-Fork Shared Estate Modules

<!-- ARCHITECT DECISION: A-06 -->

## Status
Accepted

## Context
The AgentAngel.io estate maintains robust, battle-tested utilities across `scripts/` and shared libraries, including secret scanning gates, adversarial rule validators, brand conformance enforcers, and telemetry harnesses. When building a new runtime service, a frequent anti-pattern is copying or forking shared utility files directly into the service directory. Forking duplicates code, creates maintenance fragmentation, causes silent divergence as upstream files receive bug fixes or security patches, and violates Law T0.4 (Single Canonical Source).

## Decision
We enforce a strict "wrap-not-fork" rule for all shared estate capabilities. The omnichannel runtime must consume estate-level modules and utilities via direct CommonJS requiring (`require('../../../../scripts/...')`) or through lightweight adapter wrappers that encapsulate the shared interfaces. Copying, duplicating, or maintaining separate forks of shared estate scripts within the runtime repository is strictly prohibited.

## Consequences
- Preserves a single canonical source of truth for security scanners, governance rules, and estate utilities.
- Upstream enhancements, security patches, and regulatory updates automatically benefit the omnichannel runtime without manual synchronization.
- Eliminates code duplication and reduces the overall codebase footprint.
- Requires relative module path discipline and careful interface stability across shared estate modules.

## Reversibility
High. If a shared module's interface evolves, updating the adapter wrapper preserves full backward compatibility for the runtime without touching internal domain logic.
