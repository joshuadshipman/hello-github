# RPT-00 - Mine JD's Google Drive QA takeout for the real calculations (Fable 5.1 build prompt)

JD, interview 2026-09-19: "my takeout data in google drive has example reports and calculations of what all is measured
or reviewed - a lot of the same calc. could be used in these (one Fable 5.1 prompt) just for that aspect."
This is that prompt. It produces **no UI**. It produces a calculation inventory that RPT-01 then implements.

## Source files (located 2026-09-19, Drive folder `1fAXpcjMwVXxiliE4MirBAu68xpuDX2YU`)
| file | id | size |
|---|---|---|
| 2025-09-12_QA_List_by_Month.xlsx | `1peWETPhCIfrJK2eeU-UM3Kv_ot1hqIZ-` | 2.12 MB |
| 2025-05-15_2025_YTD_QA_Production_5.13.25.xlsx | `12U0aq_Bca6a57MLWIXxvyg128o_VvY-f` | 1.56 MB |
| 2025-05-13_2025_YTD_QA_Production_5.13.25.xlsx | `1crXIr4jCwt4d50EB1uZfxDB4v71pYlDW` | 1.55 MB |
| 2025-05-06_2025_YTD_QA_Production_4.29.25.xlsx | `1dmvzDjBShCsNgmE75ItLwcWwnaVOlBK6` | 1.43 MB |
| 2025-04-23_2025_YTD_QA_Production_4.1.25.xlsx | `1_eKIu_Wo1bpS4CU2o4Q0zMKv5gHYnQg9` | 1.30 MB |
| 2025-04-16_QA_Review_of_Major_Fast_Lane_Issues.xlsx | `1lf09FnN-xo_wCv_Gm29gX_rkK4wT_NsL` | 699 KB |
| 2025-06-26_May_2025_Cober_Team_Objectives_for_UKG.xlsx | `1C_wSzjxnS1SsfvHmvi0gbc3ZWk8AUuBt` | 56 KB |

**Excluded on purpose:** every `Claim_Status_Auto_Responder_Pack.xlsx` and `BadFaith_Unfair_Claims_Self_Audit_Kit.xlsx`
hit is JD's own generated e-product, duplicated roughly 20 times across store folders. It is output, not source. Do not
mine it and do not treat its numbers as evidence of anything.

## Method - scripted, never read into a model context
Download each file locally and parse it with a script. **Do not paste spreadsheet bodies into an LLM context**: these
are 1-2 MB workbooks and the cost is real. Write `scripts/mine_qa_takeout.mjs` that, per workbook, emits:
- every sheet name and row/column count
- every header row, verbatim
- every **formula** found (not just values) with its cell address and sheet - this is the actual prize; the formulas
  are the calculations JD is pointing at
- every distinct value in any column that looks categorical (under 40 distinct values), so the real-world disposition
  and defect vocabularies surface
- the date range covered

Output one JSON per workbook into `out/qa_takeout/` plus a single `out/qa_takeout/INVENTORY.md`.

## PII
These are real call-center QA records from JD's prior employer. Run `redactPII` from `score_engine.mjs` over every
extracted string before it is written, and never commit the raw downloaded workbooks. Add `out/qa_takeout/*.xlsx` to
`.gitignore` before the first download.

## Deliverable: the calculation inventory
`out/qa_takeout/INVENTORY.md` must answer, with a cell reference for each answer:
1. What does the source operation actually measure per call, and how is a score computed?
2. What is rolled up weekly, monthly and YTD, and by what grouping (rep, team, queue, month)?
3. Which of those calculations AxiRate can already produce from `score_engine.mjs` output today.
4. Which it cannot, and exactly what field is missing.
5. Which ones are the "same calc" JD means - the ones reusable verbatim in the RPT-01 rollups.

Answer 3 and 4 as an explicit two-column table. That table is the entire handoff to RPT-01.

## Acceptance criteria
1. All 7 workbooks parsed; `INVENTORY.md` cites a sheet and cell for every claim it makes.
2. Zero raw workbooks committed; `.gitignore` updated before any download runs.
3. Every extracted string passed through `redactPII`.
4. The reusable-vs-missing table is complete - no row left as "unknown".

**Mirofish expected outcome:** a named formula from a named cell in a named workbook can be pointed at and matched to
the AxiRate field that would feed it - or to a stated gap. No claim about "what the industry measures" without a cell.
