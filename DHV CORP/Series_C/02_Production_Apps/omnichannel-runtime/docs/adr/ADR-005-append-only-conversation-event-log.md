# ADR-005: Append-Only Conversation Event Log

<!-- ARCHITECT DECISION: A-05 -->

## Status
Accepted

## Context
Omnichannel customer communications span voice telephony, SMS text messaging, and web chat. These interactions require comprehensive auditability, replayability, and state consistency across asynchronous turns and multi-step workflows. In traditional CRUD architectures, updating conversation records in place overwrites historical state, conceals intermediate transitions, complicates distributed debugging, and introduces concurrency race conditions when multiple events arrive simultaneously. Furthermore, legal and compliance verification necessitates an unalterable chronological record of every incoming utterance, outbound response, and action execution.

## Decision
We model all conversation activity as an append-only log of immutable conversation events (`evt_*`). Every interaction, message receipt, state change, speech transcript, and external action request is captured as an immutable event envelope conforming to a strict event schema. Current conversation and workflow states are computed as deterministic projections derived from the ordered sequence of historical events rather than mutable in-place records.

## Consequences
- Guarantees an immutable, verifiable chronological audit trail for every customer and system interaction.
- Enables deterministic replay of conversation flows for automated regression testing, simulation, and post-mortem analysis.
- Eliminates concurrency conflicts arising from mutable record overwrites during rapid multi-channel events.
- Facilitates reactive downstream consumers, event-driven integrations, and streaming metrics extraction.
- Requires state projection logic to reconstruct materialized views and snapshots for fast querying.

## Reversibility
Low to Medium. The append-only event sourcing paradigm forms the foundational backbone of the conversation domain model. While projection stores and snapshot strategies can be updated or swapped, altering the underlying immutable event log model would require a fundamental architectural redesign.
