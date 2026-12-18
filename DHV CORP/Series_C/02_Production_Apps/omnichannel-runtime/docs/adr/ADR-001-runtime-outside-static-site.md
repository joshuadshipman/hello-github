# ADR-001: Runtime package located outside the statically served site

## Status
Accepted (architect decision A-01).

## Context
The estate publishes customer-facing pages from a statically served site directory. Anything placed inside that directory can be fetched by a browser, including source code, configuration and test fixtures. The omnichannel runtime holds server-side logic, schemas and adapter code that must never be reachable as static assets.

## Decision
The omnichannel runtime lives in its own package at `Series_C/02_Production_Apps/omnichannel-runtime/`, outside every statically served directory. No build step copies runtime files into a served directory, and the static site never imports from the runtime package.

## Consequences
Server-side code and configuration cannot leak through the static host. The runtime needs its own entry point, tests and documentation, and any page that needs runtime behaviour must reach it through an explicit interface rather than a file include.

## Reversibility
Moderately reversible. Moving the package is a file move plus path updates, but moving it into a served directory would reintroduce the exposure this decision prevents and must not be done without a new ADR.
