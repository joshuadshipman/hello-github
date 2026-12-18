# C2 — Demand Package Deficiency Flagging & "Questions to Consider" Engine
## Licensing-boundary research (PLAN ONLY — no build authorized)

Row: `DR-C2-DEFICIENCY-FLAGGING-01`. Per the queue row and
`AUDIT_NEXT_5_DEEP_RESEARCH_TOPICS_2026-10-20.md`, this item is gated: the
licensing-boundary research below must clear before any architecture or
code for a deficiency-flagging engine is authorized. Nothing in
`axirate_engine/`, `claims_intake_engine.js`, or `docingest/` was modified
by this pass.

**Disk note (same finding as DR-C1-DOC-INGESTION-01):**
`DEEP_RESEARCH_PLAN_2026-09-06.md`, cited by the queue row as the source of
this section's "full research logic, interview questions, and gates," is
not present in this worktree or in the main `antigravity` checkout (verified
via file search immediately before writing this doc). This research
proceeds from the queue row's own description, the C1 deliverable it
sequences after, and Texas regulatory source material, and flags the gap
rather than inventing plan text that was never written down.

## 1. What the product is

A deficiency-flagging engine takes the structured rows C1 produces from a
demand/medical-legal package (`{page, bbox, value, field}`, per
`docingest/pipeline.js`'s `Page`/`Block` contract) and:
1. Flags **objective gaps** — a required field type the packet claims to
   support (e.g. a UB-04 claims a procedure code field) with no extracted
   value, a referenced exhibit/attachment not present, a missing signature
   or date block, an unreadable page already halted by C1.
2. Emits a **"questions to consider"** list tied to each flag — neutral,
   templated prompts a human reviewer can ask of the sender ("Page 4
   references an itemized bill; no itemized bill was found in this
   packet — was one omitted?").

## 2. The licensing boundary — what crosses the line

Texas regulates two adjacent-but-distinct activities relevant here, and the
engine must stay on the near side of both:

**(a) Unauthorized Practice of Law (UPL)** — Texas Gov't Code ch. 81, §81.101:
practicing law includes giving legal advice or preparing instruments
affecting legal rights for another person. A deficiency-flagging engine
tips into UPL if its output:
- characterizes what the *law requires* (e.g. "this fails to meet the
  causation standard needed to recover under Texas law"),
- advises on strategy ("you should deny/accept based on this gap"), or
- drafts or recommends specific contractual/demand language rather than
  pointing at a missing artifact.

**(b) Unlicensed adjusting** — Texas Insurance Code ch. 4101 (public
adjusters) and TDI's licensing regime for persons who "adjust" claims
(investigate, negotiate, or settle on behalf of an insurer or insured in
exchange for compensation, without a TDI adjuster license). The engine
tips into unlicensed adjusting if its output:
- determines or opines on **coverage** ("this loss is/isn't covered"),
- determines or opines on **liability or fault apportionment**,
- states or estimates a **settlement value / reserve figure**, or
- directs a specific claim disposition (pay, deny, reserve-set).

**The safe zone, by contrast:** flagging that a *document* is missing,
illegible, internally inconsistent (date on page 2 contradicts date on
page 9), or incomplete relative to what the packet itself claims to
contain — and posing that as a question, not a conclusion — is a
**document-completeness check**, not a coverage/liability/legal
determination. This is the same distinction TDI draws between clerical/
administrative claims-handling support staff (unlicensed, permitted) and
an "adjuster" who evaluates and negotiates claims (licensed, required)
under Tex. Ins. Code §4101.051 and 28 Tex. Admin. Code §19.702's
definitions.

## 3. Design constraints this implies (for the gated future build)

1. **Flag taxonomy must be artifact-level, not substance-level.** Flags
   describe the *document* ("field X present on form type Y per C1's
   extraction, but no corresponding exhibit found," "signature block
   empty," "date range in narrative doesn't match date range on billing
   page"), never the *claim's merits*.
2. **"Questions to consider" must be interrogative, not prescriptive.**
   Template form: "Is/was [artifact] provided?" / "Does [page A] reconcile
   with [page B]?" — never "You should [action]" or "This means
   [legal/coverage conclusion]."
3. **No coverage, liability, causation, or valuation language anywhere in
   engine output**, including in confidence scores or rationale fields —
   a confidence score on an OCR extraction is fine (that's a data-quality
   signal, per C1); a confidence score on "likelihood of compensable
   injury" is not.
4. **Mandatory disclaimer + human-licensed-reviewer gate** on all output:
   every report must state the flags are document-completeness checks
   only, not a coverage, liability, or legal determination, and require
   sign-off by a TDI-licensed adjuster (or licensed attorney, where legal
   questions are involved) before any action is taken on them — mirroring
   the same human-gate pattern already used for `claimscore_rules_linter.js`
   and `rules_v1.json` in this Series.
5. **Keep the rule set declarative and auditable** (JSON/YAML rules like
   `rules_v1.json`, not free-text LLM narrative) so every flag traces to a
   specific artifact-presence rule, not an LLM's independent judgment call
   about the claim — this is what keeps the engine's output "flagging,"
   not "adjusting."

## 4. Recommendation

**Conditionally clear to proceed to architecture**, restricted to the
artifact-level flagging described in §3. Recommend the eventual build:
- Consume C1's `Page`/`Block` rows directly (no new ingestion work).
- Ship an explicit **negative rule set** (coverage/liability/valuation
  keyword and intent denylist) alongside the positive completeness rules,
  enforced in `verify.js`-style self-tests so a future rule addition that
  crosses into adjusting/UPL language fails CI rather than shipping.
- Get the disclaimer and human-sign-off-gate copy reviewed by Texas
  counsel before customer-facing launch (a **go-live gate**, not a
  build-authorization gate — this research clears architecture, not
  launch).

## 5. What's out of scope for this pass

No code was written. No rule set, schema, or UI was designed beyond the
constraints in §3 — that is the next (gated-clear) item's job. This
research does not resolve the missing `DEEP_RESEARCH_PLAN_2026-09-06.md`
source document; if that file is later recovered, this plan should be
reconciled against its C2 section.
