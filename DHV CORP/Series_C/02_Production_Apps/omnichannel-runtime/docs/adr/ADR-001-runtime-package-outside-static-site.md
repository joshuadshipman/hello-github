# ADR-001: Runtime package located outside the statically served site

## Status

Accepted (architect decision A-01). Recorded 2026-10-16.

## Context

The estate serves several static sites (for example agentangel-io). Code placed inside a statically served directory can be fetched by any visitor, which would expose server-side logic, configuration shapes and adapter wiring. The omnichannel runtime is server-side code and must never be reachable as a static asset.

## Decision

The runtime lives in its own package at `Series_C/02_Production_Apps/omnichannel-runtime`, a sibling of the static site directories and never nested inside one. No static site build or copy step may include this package.

## Consequences

Runtime source, schemas and docs cannot be served by accident. Static sites that need runtime behaviour must reach it through a defined interface rather than by importing files.

## Reversibility

Easy to reverse in mechanics (move the directory), but reversing would reintroduce the exposure risk; any reversal needs a new ADR explaining how server code is kept out of public output.
