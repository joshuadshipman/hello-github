# ADR-007: Twilio REST behind an injected port

## Status
Accepted (architect decision A-07).

## Context
SMS and voice messaging are expected to use the Twilio REST API. Calling a metered external API from tests or unattended runs would incur cost and send real outbound messages, both of which are prohibited without explicit operator approval.

## Decision
All Twilio access goes through a messaging port interface injected into the runtime. A Twilio REST adapter implements the port; a fake adapter that records requests without sending anything is used in tests and by default. The real adapter is only constructed when credentials and an explicit enable flag are supplied by an operator.

## Consequences
Tests run offline at no cost and cannot send messages. Swapping or adding providers means writing another adapter. This decision does not connect or exercise Twilio or any other channel; that requires separate operator-approved work.

## Reversibility
Highly reversible. The provider adapter can be replaced or removed without changes to core logic.
