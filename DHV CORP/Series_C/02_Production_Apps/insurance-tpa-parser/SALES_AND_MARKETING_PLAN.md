# SALES & MARKETING PLAN: Series D Insurance TPA Parser
**Product:** Enterprise Insurance TPA Parser & Salvage Valuation Engine
**Target:** Third-Party Claims Administrators (TPAs) and Auto Insurance Carriers.
**Price:** $75,000 Upfront License + $3,500/mo SLA

## 1. The Core Problem
TPAs currently rely on massive offshore teams to manually key in data from 30+ page PDF repair estimates (Mitchell, CCC ONE). They also rely on static, national-average salvage values to determine if a car is a total loss, leaving millions of dollars of subrogation value on the table when regional markets (like DFW or Houston) have wildly different salvage payout rates.

## 2. The Solution
Our parser uses an ONNX CPU-first architecture to read estimates locally (zero cloud egress). It maps the extracted data against a weekly updated offline SQLite database of Copart/IAAI regional multipliers. It instantly flags files where the TPA is leaving money on the table.

## 3. The Go-To-Market Strategy: "The Historical Audit Wedge"

We do not sell "software." We sell "Found Money."

*   **The Hook:** We approach VP-level Claims Directors with a zero-risk proposition: "Give us 100 closed total-loss files from last quarter. We will run them through our local parser on an air-gapped machine in your office. If we don't find at least $50,000 in missed subrogation/salvage value, we walk away."
*   **The Proof:** The parser ingests the 100 PDFs in under 10 minutes. Because it cross-references the exact regional auction multipliers (which manual offshore teams ignore), it inevitably flags numerous files that were undervalued.
*   **The Close:** We hand them a report showing the missed revenue our audit actually found in their files — the wedge only proceeds past the agreed $50k floor. **[VERIFY]:** always the client's real findings, never a fabricated figure. Against the $75,000 licensing fee, a qualifying finding makes the purchase self-funding.

## 4. Addressing Security Objections
The IT procurement blockade is the death of enterprise sales. We bypass it completely:
*   "No data leaves your building."
*   "No expensive GPU servers required. It runs on your existing Intel/AMD virtual machines."
*   "We provide the Copart index updates as encrypted SQLite files via secure drop."

## 5. Next Steps for Deployment
1.  Package the ONNX runtime into a signed, static Docker container.
2.  Generate the initial `salvage_index.sqlite` seed database.
3.  Deploy the Node.js/Express bridge API on the client's internal network.