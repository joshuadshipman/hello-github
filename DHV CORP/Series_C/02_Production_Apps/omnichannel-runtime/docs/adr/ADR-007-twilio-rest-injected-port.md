# ADR-007: Twilio REST Behind an Injected Port

<!-- ARCHITECT DECISION: A-07 -->

## Status
Accepted

## Context
Voice telephony and SMS messaging require communication with external carrier gateways via Twilio REST APIs. Directly importing and invoking the `twilio` SDK within application services couples business orchestration to external network infrastructure, complicates automated unit testing, requires network access or real credentials during test runs, and introduces risks of inadvertent billable API calls or accidental outbound message dispatches during automated verification suites.

## Decision
We place all Twilio REST interactions behind an injected port interface (`TelephonyPort` and `MessagingPort`). Application services and workflow handlers interact exclusively with these port abstractions. In testing and local simulation environments, an in-memory test double or scripted simulator is injected, capturing dispatched calls and SMS payloads without executing external network requests. In production environments, a concrete Twilio REST adapter is injected, configured with strict rate limiting, cryptographic signature verification, and credential safeguards.

## Consequences
- Guarantees 100% isolated, reproducible, and deterministic test runs without external network dependencies.
- Eliminates any risk of accidental telephony spend, carrier charges, or unintended message transmission during test execution.
- Enables precise simulation of network latencies, rate limits, provider error codes, and delivery receipts in automated suites.
- Decouples domain logic from vendor-specific SDK quirks, simplifying potential provider diversification or fallback routing in the future.
- Requires maintaining port interface contracts alongside concrete and test double implementations.

## Reversibility
High. Because telephony and messaging operations interact solely through the injected port interface, replacing the Twilio adapter with alternative provider implementations (such as Telnyx or Bandwidth) requires only authoring a new adapter without modifying domain services.
