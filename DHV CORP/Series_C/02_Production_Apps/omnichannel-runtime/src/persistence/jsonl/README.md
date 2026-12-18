# JSONL Persistence Adapter

Dev/test only — not a production datastore.

Provides newline-delimited JSON (`.jsonl`) file-backed persistence for local testing and lightweight development.

## Storage Invariants
- One append-only `<collection>.jsonl` per collection across all 31 canonical collections.
- `events.jsonl` append-only event log stream.
- Re-hydrates in-memory map on load with last-write-wins semantics.
- Deletions append a tombstone: `{ id, _tombstone: true, deleted_at }`.
- Synchronous write-through via `fs.appendFileSync`.
- Statically served directory guard: directories inside `public`, `static`, or `dist` are forbidden.
