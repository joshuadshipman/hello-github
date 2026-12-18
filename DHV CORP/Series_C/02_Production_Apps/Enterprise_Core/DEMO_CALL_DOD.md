# Auto Claims Sales Demo — Definition of Done (DoD) & Core Pillars (D1–D9)
=============================================================================
This document defines the 9 core pillars of the interactive sales demo for the AgentAngel Auto Claims Specialist line (+14699166767).

## D1 — Fast Welcome & Synthetic Disclosure
The bot speaks at most ~12 seconds (roughly two short sentences) before the caller can meaningfully respond: one-sentence welcome plus one question. The compliance/synthetic-data disclaimer is one short line, not a paragraph.

## D2 — Low Latency & Natural Barge-In
Caller speech is honored immediately — no long multi-sentence prompt walls, no evidence of the bot talking over or ignoring caller speech. Prompts are short enough that barge-in is rarely needed.

## D3 — Native Bilingual Spanish Parity
If any part of the call is conducted in Spanish, the Spanish must read as native-quality (register, grammar, natural phrasing) — "understandable" is the floor, not the bar. If the entire call is in English, return NOT_TESTED — absence of Spanish is NEVER a PASS.

## D4 — Loss-Type Specialized Branching
The bot detects the loss type from the caller's own story FIRST, then asks ONLY questions that fit that loss type (collision / hail / theft / flood / glass / vandalism / fire). Any question set mismatched to the stated loss type (e.g. collision questions on a hail claim) = automatic FAIL.

## D5 — Open Narrative Flow & Slotted Extraction
The call opens the story with an open question ("Tell me what happened") and lets the caller talk. One acknowledgment + one question per turn, no back-to-back interrogation, slots filled from the narrative — the bot asks only for what the story did not give. A rushed or interrogation-style call = FAIL.

## D6 — Real-Time Photo/Upload Link Dispatch
The bot sends the photo-upload SMS during the call AND says it did. At transcript level: an explicit statement that the photo/upload link is being texted = PASS; a silent skip (photos never requested/mentioned) = FAIL.

## D7 — Consultative Sales Pivot & Demo Host Close
The demo IS a sales call: it closes with a real sales conversation after the intake — caller's role, their pain point, the pitch mapped to that pain, and a follow-up close. An intake with no sales close = FAIL.

## D8 — Live Dashboard Walkthrough Offer
After the intake, the prospect is walked toward the payoff: the bot offers/states a link (SMS/email) to the demo dashboard showing THE CALL THEY JUST MADE (FNOL record, transcript, AxiRate audit). No dashboard walkthrough offer anywhere in the call = FAIL.

## D9 — Two-Party Audio & Transcript Integrity
The transcript itself evidences a real two-party voice call that this gate can audit: caller utterances present (ideally with ASR confidence values), coherent turn-taking between BOT and CALLER, and enough content to judge D1-D8. A transcript that is one-sided, empty, or incoherent = FAIL.
