# DR-C1-DOC-INGESTION-01 — OCR/Table-Extraction Engine Benchmark & Provenance Plan

Status: **PLAN ONLY — no build authorized by this document.** This is research/planning
output for backlog row `DR-C1-DOC-INGESTION-01` in `AI_FIX_QUEUE.md`. It does not modify
`pipeline.js`, `verify.js`, or `synthetic_specimens.js`.

Scope: mixed-format demand-packet ingestion (PDF / fax / photo / email) into structured,
per-field-provenanced rows, per `DEEP_RESEARCH_PLAN_2026-09-06.md` section C1. That plan
file and `DHV CORP/Governance/Audits/AUDIT_NEXT_5_DEEP_RESEARCH_TOPICS_2026-10-20.md` are
referenced by the queue row but are not present on disk in this worktree or in the main
`antigravity` checkout (`git ls-files` confirms neither filename is tracked) — this plan
proceeds from the queue row's own description and from the existing `docingest/` substrate,
and flags the missing source docs below rather than inventing their contents.

## 1. What already exists (read before re-deriving anything)

`docingest/` (built under C1-DOCINGEST-01) already defines the OCR-independent contract
this benchmark must slot into:

- `Page = {pageNumber, orientationDeg: 0|90|180|270, readable: boolean, blocks: Block[]}`
- `Block = {text, bbox: {x,y,w,h}}`
- Output rows are `{page, bbox, value, field}` — i.e. **per-field provenance (page + bbox)
  is already a first-class part of the row shape**, not a gap to design from scratch.
- `pipeline.js` does rotation normalization (`normalizeBBox`) and row/column association
  (`clusterRows`) entirely downstream of `blocks`, so any OCR/table-extraction engine that
  can be made to emit `blocks` satisfying the `Page` contract plugs in without touching
  that logic.
- Three prior headless builds on this row failed for the same root cause (see
  `C:\Users\17549\data\strikes\C1-DOCINGEST-01_opinion_2026-09-07T11-16-54-853Z.md`):
  attempting to `pip install paddleocr` + download PP-OCRv5 weights inside a one-shot
  time-boxed lane burns the whole budget on the install and the agent is killed before it
  can commit. **Any recommendation below that requires a new pip/npm install with model
  weights is a build-time risk, not a research gap — flagged explicitly per engine.**

## 2. Local environment audit (ground truth, checked this session)

| Tool | Status in this estate | Install cost |
|---|---|---|
| `tesseract` (CLI) | **not found** on PATH | binary install, no model download (~few MB traineddata) |
| `pdfplumber` (Python) | **already installed** (v0.11.10) | $0, already paid |
| `paddleocr` (Python) | **not installed** (`pip show` → not found) | pip install + PP-OCRv5 weight download (100s of MB) — matches the documented prior-failure mode |
| `python-doctr` | **not installed** | pip install + PyTorch/TF backend + model weights (large) |
| `camelot-py` | **not installed** | pip install + Ghostscript system dependency |
| `tesseract.js` (Node, in-process) | **not installed** in this repo's `node_modules` | npm install, ships its own wasm + lang data (~10-15MB), no system binary needed |

This changes the benchmark's practical ranking: an engine's accuracy on paper is
secondary to whether it can be installed **inside a time-boxed headless lane without
repeating the PaddleOCR failure**. `pdfplumber` is free and already present — it should be
the first Stage 1 producer evaluated for *born-digital* PDFs (not scans), since it needs
zero new install.

## 3. Candidate engines, by ingestion channel

Demand packets arrive as four distinct source channels, each with a different realistic
Stage 1 producer:

### 3a. Born-digital PDF (text layer present — most demand letters, policy docs)
- **`pdfplumber`** (already installed, $0 to use today): extracts `chars`/`words` with
  exact bbox per the library's own coordinate model — maps directly onto this repo's
  `Block{text,bbox}` with no OCR at all. No install risk. **Recommended first Stage 1
  producer to prototype**, since it de-risks the contract end-to-end before any OCR engine
  is touched.
- Table extraction on born-digital PDFs: `pdfplumber`'s built-in `extract_tables()` (no
  extra dependency) vs. `camelot-py` (needs Ghostscript). Recommend starting with
  `pdfplumber.extract_tables()` — same zero-new-install property.

### 3b. Scanned PDF / fax / photo (no text layer, needs real OCR)
- **Tesseract (CLI + `pytesseract` or direct CLI call)**: mature, Apache-2.0, free,
  binary install only (no model weight download). Weakest on dense/rotated tables but
  gives `.hocr`/TSV output with per-word bbox — satisfies the `Block{text,bbox}` contract
  directly. **Lowest install risk of the real-OCR options** — recommended as the first
  *scanned-page* Stage 1 backend to attempt, ahead of PaddleOCR, specifically to avoid the
  documented failure mode (large model weight download under a hard time cap).
- **PaddleOCR PP-OCRv5**: best raw accuracy on rotated/mixed-orientation table content
  per the existing `docingest/README.md` recommendation, but installing it is the
  documented root cause of 3 prior failed builds. Recommendation: keep as the eventual
  target backend, but only attempt the install in a dedicated, non-time-boxed maintenance
  pass (pre-warm the pip cache / model weights outside a one-shot headless lane), never
  inside a ~25-35min build slot.
- **`tesseract.js`** (Node, wasm, in-process): avoids a Python environment entirely and
  avoids a system binary dependency, at the cost of being slower per-page and Tesseract's
  own (not Paddle's) accuracy ceiling. Worth a cheap npm-install trial since it fits this
  repo's existing Node-only `docingest/` module without introducing a Python runtime
  dependency.

### 3c. Fax
- Faxes typically arrive as low-resolution scanned TIFF/PDF with heavy skew/noise — same
  Stage 1 candidates as 3b, but orientation/skew normalization matters more. The existing
  `normalizeBBox` 0/90/180/270 rotation contract in `pipeline.js` already covers the
  common case (page scanned sideways/upside-down); arbitrary-angle skew (e.g. 3-7°, not a
  clean 90° multiple) is **not** covered by the current contract and is a gap this plan
  surfaces for a future row, not something to build here.

### 3d. Email (body text + attachments)
- Email body: no OCR needed — plain text/HTML extraction (free, stdlib-level in
  Node/Python). Attachments route into 3a/3b/3c depending on type (PDF, image, scanned
  fax forwarded as PDF). Recommendation: treat "email" as a routing/unwrapping step that
  dispatches each attachment into the existing per-channel pipeline, not a fifth OCR
  engine.

## 4. Per-field provenance tracking — assessment and extension recommendation

The current `{page, bbox, value, field}` row already gives per-field provenance down to
page + bounding box. For a mixed-engine pipeline (pdfplumber for digital PDFs, Tesseract
for scans), provenance should be extended — **as a schema recommendation, not implemented
in this pass** — with:

- `source_engine: 'pdfplumber' | 'tesseract' | 'paddleocr' | 'email-text'` — which producer
  emitted this field, since downstream deficiency-flagging (DR-C2) needs to weight
  confidence differently per engine.
- `confidence: number | null` — Tesseract and PaddleOCR both emit per-word confidence
  scores natively; `pdfplumber` has no OCR confidence concept (text-layer extraction is
  exact) and should report `null` rather than a fabricated 1.0, so downstream consumers
  can distinguish "exact" from "high-confidence-OCR".
- `ingested_at` / `packet_id` — already implied by the surrounding pipeline but should be
  explicit on the row itself so a field's provenance survives being passed to a
  downstream consensus or deficiency-flagging step (DR-C2, DR-O3) without needing to
  rejoin against the original packet record.

This is additive to the existing row shape (new optional keys), not a breaking change —
flagged here so whoever builds the real Stage 1 backend wires these fields in from day
one rather than retrofitting provenance later.

## 5. Recommendation (sequencing, for the next build pass on this row)

1. Prototype `pdfplumber` as a Stage 1 `blocks` producer for born-digital PDFs against the
   existing `synthetic_specimens.js` fixtures — zero install risk, proves the contract
   end-to-end with a real (non-mocked) library today.
2. Add Tesseract (CLI) as the Stage 1 producer for scanned/fax/photo pages — binary-only
   install, no large model weight download, directly addresses the gap `pdfplumber`
   cannot (no text layer).
3. Extend the row schema with `source_engine` + `confidence` (Section 4) so DR-C2
   (deficiency flagging) has engine-aware confidence to consume without a second
   migration.
4. Defer PaddleOCR PP-OCRv5 to a pre-warmed, non-time-boxed maintenance pass — do not
   reattempt its install inside a headless one-shot lane; this is the specific, named
   failure mode of the three prior strikes on this row.
5. Defer arbitrary-angle (non-90°-multiple) skew correction for fax to a future row —
   out of scope for this contract today.

## 6. Open gaps surfaced by this research (not resolved here)

- `DEEP_RESEARCH_PLAN_2026-09-06.md` (section C1) and
  `DHV CORP/Governance/Audits/AUDIT_NEXT_5_DEEP_RESEARCH_TOPICS_2026-10-20.md` are both
  referenced by the `AI_FIX_QUEUE.md` row for this item but do not exist as tracked files
  in either this worktree or the main `antigravity` checkout. This plan was written
  directly from the queue row's own text and the existing `docingest/` substrate; if those
  two documents exist elsewhere (untracked, or on another machine/lane), a follow-up pass
  should reconcile this plan against them.
- Arbitrary-angle skew correction for fax (Section 3c) is unresolved.
- No benchmark numbers (pages/sec, accuracy %) are claimed anywhere in this document —
  the engines beyond `pdfplumber` are not installed in this estate, so this is an install-
  risk and contract-fit ranking, not a measured accuracy benchmark. Producing real
  accuracy numbers requires the installs in Section 2, which this PLAN-ONLY row does not
  authorize.
