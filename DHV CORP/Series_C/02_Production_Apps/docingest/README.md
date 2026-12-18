# Demand-packet ingestion substrate (C1-DOCINGEST-01)

## What this is
The OCR-independent contract layer for turning a mixed-orientation
medical-legal demand packet into auditable `{page, bbox, value, field}`
rows: rotation normalization, table row/column association by bbox
position, and halt-and-flag on an unreadable page. Proven against
synthetic CMS-1500/UB-04 specimens in `synthetic_specimens.js` (per the
ruling in force: benchmark on synthetic + public specimens, do not block on
real unredacted claim files).

Run the self-test: `node verify.js`

## Why Stage 1 (PaddleOCR) isn't wired in yet
Root cause of the 3 prior failed headless builds on this row (see
`C:\Users\17549\data\strikes\C1-DOCINGEST-01_opinion_2026-09-07T11-16-54-853Z.md`):
`pip show paddleocr` returns "not found" in this estate, and installing
PaddleOCR PP-OCRv5 plus its model weights inside a one-shot headless time
cap is exactly the failure mode the opinion diagnosed — the agent burns its
whole budget on the install and is killed before it can commit or write a
receipt. Rather than repeat that, this slice builds and proves the part
that doesn't require the install: the contract a real OCR backend must
satisfy (`Page = {pageNumber, orientationDeg, readable, blocks:[{text,bbox}]}`)
and everything downstream of it.

## What's left (not done in this pass)
- Wire a real Stage 1 backend (PaddleOCR PP-OCRv5) as a `blocks` producer
  satisfying the `Page` contract above — needs a persistent environment
  with the pip install budget this lane doesn't have, per the opinion's
  recommendation to stop attempting that install inside a one-shot cap.
- Stage 2 (`ucbepic/docetl` split-gather-reduce via LiteLLM free-tier) for
  context-window overflow on 400-page packets — not needed for the
  synthetic fixtures used here, which fit in one call.
- Qwen2.5-VL handwriting fallback — explicitly out of v1 per the ruling.
