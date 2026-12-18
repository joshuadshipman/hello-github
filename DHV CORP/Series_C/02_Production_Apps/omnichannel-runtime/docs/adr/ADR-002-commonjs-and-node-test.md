# ADR-002: CommonJS Module System and Native node:test Framework

<!-- ARCHITECT DECISION: A-02 -->

## Status
Accepted

## Context
Node.js development across the estate and background execution pipelines relies on stable CommonJS (`require` / `module.exports`) semantics and Node.js LTS environments. Introducing third-party test runners such as Jest, Mocha, or Vitest brings heavy dependency trees, compilation steps, Babel or TypeScript loader complexities, potential version incompatibilities across environments, and memory overhead. Additionally, mixing ECMAScript Modules (ESM) with CommonJS frequently causes loader friction and fragile module resolution across automated runners.

## Decision
We standardize the omnichannel runtime package strictly on CommonJS (`module.exports` and `require`) and the native Node.js test runner (`node:test` paired with `node:assert`). All unit, contract, and integration test suites must be written for execution via `node --test` or `npm test` without external test runner frameworks or intermediate transpilation steps.

## Consequences
- Zero external test runner dependencies, keeping package installation lean and deterministic.
- Fast, low-overhead test suite execution directly utilizing the runtime platform's built-in capabilities.
- Seamless compatibility with estate-wide automation scripts, pre-flight verification gates, and background runners.
- Eliminates transpilation toolchains, configuration bloat, and ESM/CJS interop pitfalls.
- Enforces consistent CommonJS module conventions across the entire runtime codebase.

## Reversibility
Medium. If the estate transitions to pure ESM across all services in the future, converting CommonJS syntax to ESM syntax and adjusting test invocations can be performed programmatically without altering the underlying assertions or business logic.
