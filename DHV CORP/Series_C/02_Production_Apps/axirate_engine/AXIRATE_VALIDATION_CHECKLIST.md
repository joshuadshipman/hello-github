# AXIRATE — FINAL VALIDATION CHECKLIST (post-layout/design change)

Created 2026-09-19. Run this AFTER JD's layout/design edits, BEFORE anything is shown or deployed.
Truth = the exit codes and the receipt this run writes. Agent prose is not truth (third-process audit law).

Run everything at once:
    node validate_axirate_all.mjs
Receipt lands in `receipts/FINAL_VALIDATION_<timestamp>.json`.

## Gate 1 — Function (must be 9/9)
- [ ] `node _test_axirate_dashboard.js` — 9 tests: `/`, `/api/meta`, `/api/whitelabel` GET+POST,
      `/api/simulation/instant` (100 audited), `/api/portfolio` (5 calls), `/api/call`,
      `/api/call-audio` (bytes > 0), `/api/call-review` state machine.
      STATUS 2026-09-19 on canonical tree: **8 PASS / 1 FAIL (Test 9)** — see Gate 5.

## Gate 2 — Engine correctness (layout changes must not move the score)
- [ ] `node score_engine.mjs --rulepack rulepacks/insurance_fnol_v1.json --transcript samples/sample_fnol_call_01.txt --out out/score_sample_01.json`
      Expect AxiScore **34/100 [WEAK] · 75 rules · 20 met / 55 missed** (RUN_RECEIPT.md baseline).
      Any drift = the rubric or parser moved, not the CSS.
- [ ] `node validate_presets.mjs` — specialist presets still resolve.
- [ ] `node fnol_100_simulation.mjs` — 100-call batch completes.

## Gate 3 — Spanish parity (hard law)
- [ ] `node es_parity_selftest.mjs` — EN/ES surface parity. Zero missing ES strings.

## Gate 4 — Public-surface honesty + 50ms trust
- [ ] `grep -n eruda public/index.html` must return **nothing**.
      Today it returns lines 1911-1913 (`cdn.jsdelivr.net/npm/eruda`, `eruda.init()`), which
      contradicts the page's own "100% local · zero data retention · nothing leaves the box" claim.
      OPEN_ITEMS: AXIRATE-ERUDA-DEBUGGER-LIVE-01.
- [ ] `grep -nE 'cdn\.|https?://(?!localhost)' public/index.html` — no other external calls.
- [ ] `node _purge_glyphs.js --check` — no stray glyphs/emoji in shipped markup.
- [ ] `node ../../../../audit/brand_lint.js` — palette/type conform (no neon, no glow).
- [ ] Eyeball at 390px and 1440px. Layout change = 100% visual confirmation before presenting.

## Gate 5 — Merge state (blocking today)
- [ ] `lane/gemini/AXIRATE-CONV-01` (commit `5c20f0b8`) is merged into the canonical tree.
      Until then the canonical `axirate_engine/` has **no disposition code**, and
      AXIRATE-LIVE-01 / DASH-01 / RPT-01 compile against a field that does not exist.
      Review `git show 5c20f0b8` against `fable5_prompts/CONV-01_disposition_closeout.md`
      (6 acceptance criteria incl. `FNOL-LIVE-0003` migrating with no data loss), merge,
      then re-run Gate 1. Test 9's meaning changes after the merge: Open→Reviewed→Rescued
      retires into a single `disposition` field, `/api/call-review` survives as a deprecated alias.

## Gate 6 — Receipt
- [ ] `receipts/FINAL_VALIDATION_<ts>.json` exists, every gate has a recorded exit code,
      and no gate is marked "assumed". Nothing ships on a skipped gate.
