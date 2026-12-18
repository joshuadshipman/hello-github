# AxiRate — Orchestration Board (Claude-owned)

**Owner: Claude (orchestrator).** JD delegated end-to-end execution 2026-07-17; drive to done, gated only
by 💰 spend · 🚀 deploy · 📤 outbound · ⚖️ legal. This is the single control surface — status is VERIFIED
(receipt) or marked otherwise. Fact precedence: receipt > verified doc > active doc.

## Design law (keeps AxiRate broadly sellable)
AxiRate **surfaces** (audits calls, flags risk/contradictions/gaps for a human to decide). It must **never
decide** a claim (coverage/fault/approve-deny/liability). Per the functional-boundary ruling (Series_C
CLAUDE.md §Active, 2026-07-17) the surfacing tool is sellable to any industry incl. carriers/TPAs; a decider
is ⚖️-gated. Stay on the surfacing side. Medical/PHI = separate HIPAA/BAA axis.

## Streams & status

| # | Stream | Status (2026-07-17) | Owner-lane | Gate |
|---|---|---|---|---|
| 1 | Engine + dashboard features (post-call report, Excel→rules, semantic grading, claim-sync, contradiction radar, feeds) | ✅ **DONE + VERIFIED by Claude** — `acbfcff6`; report=17.7KB HTML PII-masked; validate 11/11; radar runs | lane-axirate | — |
| 2 | Per-vertical review rubrics (the "review parts") | 🔄 **PARTIAL** — 11 packs exist + structurally pass, but legal/medical/plumbing still templated@39 (research-shallow). Needs research-first rebuild | lane-axirate-rubrics (`FABLE5_SPECIALIST_REVIEW_RUBRICS_PROMPT.md`) | ⚖️ compliance packs before LIVE |
| 3 | Dashboard architecture (AxiRate = a TAB in the unified Specialist Dashboard) | 🟡 **DECIDED (Claude, reversible)** — see Decisions; nav rebuild pending | lane-axirate | — |
| 4 | Build-feedback: adaptive banner · Rule Studio shows rules (CORE🔒/EDITABLE✏️) · teams/groups+RBAC | ⏳ **QUEUED** to improvement brief | lane-axirate | — |
| 5 | Real-time lead rescue (AxiRate risk-flag → LeadRecall) | ⛔ **BLOCKED** on LeadRecall multi-tenancy | — | 💰 BUILD-001 (Twilio+Stripe) |
| 6 | Preset weights 0.9.0-draft → 1.0.0 + compliance sign-off | ⏳ **PENDING** — Claude sets defaults; ratify below | lane-axirate-rubrics | ⚖️ counsel/SME for collections/legal/medical |
| 7 | EN + Spanish rubric grading | ⏳ fast-follow, rides on #1 semantic grading (done) | lane-axirate-rubrics | — |
| 8 | **Call Detail view** (Speed.ai-parity single-call deep-dive) | ⏳ **SPEC'D** — `CALL_DETAIL_VIEW_SPEC.md`; extends Call Audit + post-call report; 🚫 no fake SOC 2 badge (use local/ZDS story) | lane-axirate | — |
| 9 | **Compliance & trust roadmap** (SOC 2 defer, per-vertical mandatory laws, badge-honesty) | 🔁 **LIVE — quarterly review** `AXIRATE_COMPLIANCE_TRUST_ROADMAP.md`; scheduled task `axirate-compliance-quarterly-review`, next 2026-10-01 | Claude | ⚖️ HIPAA/TCPA/FDCPA · 💰 SOC 2 |

## Decisions made now (reversible / $0 — Claude's call, recommend-and-proceed)
- **D1 — AxiRate is a main TAB in the single AgentAngel.io Specialist Dashboard**, not a standalone product.
  Unified nav = **Bot Desk** tab (voice+chat bot calls/transcripts, photos, job details, scheduling,
  follow-ups, quotes, bot rules/laws) + **AxiRate** tab (audits live human calls). My current Control
  Tower / Call Audit / Rule Studio = the AxiRate tab; Live-FNOL / Lead-Recall = the Bot Desk tab. Fold this
  into the canonical two-track doc.
- **D2 — Preset weights:** Claude sets research-defensible default weights per vertical; they ship as
  internal `1.0.0` for scoring, but any pack used on a REAL human call in a regulated vertical
  (collections/legal/medical) waits on ⚖️ counsel/SME sign-off. FNOL stays JD's IP, untouched.

## Execution sequence (Claude drives)
1. **Rubrics rebuild (stream 2)** — re-research legal_pi / medical / plumbing (kill the 39-clone), validate via shadow test. Highest priority: it's the moat + the templating fix.
2. **Nav rebuild (stream 3)** — restructure the SPA into Bot Desk + AxiRate tabs per D1; fold architecture into canonical doc.
3. **Build-feedback (stream 4)** — adaptive banner, Rule Studio rule list with CORE/EDITABLE, teams/groups+RBAC (RBAC also = the "granular access control" enterprise buyers expect).
4. **ES grading (stream 7)** — validate `gemma3n:e2b` grades Spanish on the existing semantic path.
5. Stream 5 stays blocked until BUILD-001 (💰, JD).

## Open gates (JD only)
- ⚖️ AxiRate TM not cleared → no public/marketing use (internal build fine).
- ⚖️ Collections/legal/medical packs → counsel/SME before LIVE human-call scoring; medical also HIPAA/BAA.
- 💰 BUILD-001 LeadRecall go-live (unblocks stream 5).
- 🚀 any dashboard deploy · 📤 any outreach.
