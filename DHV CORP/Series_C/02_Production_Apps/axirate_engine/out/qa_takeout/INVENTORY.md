# QA Formula Inventory

| Workbook | Sheet | Cell | Header | Formula |
|---|---|---|---|---|
| 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B4 | Total Calls Audited | =COUNTA(Calls!A2:A100) |
| 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B5 | Mean AxiScore | =AVERAGE(Calls!C2:C100) |
| 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B6 | Compliance Miss Count | =SUM(Calls!D2:D100) |
| 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B7 | Converted Count | =COUNTIF(Calls!E2:E100, 1) |
| 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B8 | Conversion Rate | =B7/B4 |
| 2025-09-12_QA_List_by_Month.xlsx | Monthly_Rollup | B9 | Compliance Pass Rate | =(B4-B6)/B4 |
