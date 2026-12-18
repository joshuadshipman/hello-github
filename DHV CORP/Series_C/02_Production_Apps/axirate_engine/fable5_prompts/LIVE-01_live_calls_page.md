# LIVE-01 - AxiRate(TM) Live Calls page + left-hand navigation (Fable 5.1 build prompt)

**Depends on:** CONV-01 (the disposition field must exist first).

## JD's ruling (interview 2026-09-19)
- He rejected the tab-vs-page framing: "I am ok with a left hand menu to the main pages and sections of those pages."
  So: real routes, a left-hand menu, each page's sections as sub-items.
- "We do need visuals of AxiRate - it's a must have for carriers to visualize the product."
- Feed: **his live demo calls now**, to prove functionality; customer calls once live. **469 and 754 both post to it.**
- "Live" means **the two parties are currently connected and talking** - in progress, not completed. This overrides the
  completed-only default that was offered in the interview.
- Expected content: a series of active calls being recorded for review, **or Angel working a new call**.

## What exists today
Six client-side tabs inside one 2,256-line `public/index.html` driven by `showWlTab()` (line 2041) - no routes, no deep
links, no left menu. Server-side `FEEDS = {live-fnol, lead-recall}` JSONL readers (`axirate_dashboard.mjs:54-70`)
already refuse to render anything until a real record is posted. `live_fnol.jsonl` and `lead_recall.jsonl` are empty.

## Build

### 1. Left-hand menu + real routes
Replace `showWlTab()` with a left rail: Dashboard / Live Calls / Control Tower / Teams / Adjusters / Audit Stream /
Single Call Forensics / Training Hub / Reports / Settings - each a real server route (`/`, `/live`, `/control-tower`, ...)
with that page's sections as collapsible sub-items that deep-link to an anchor. Keep everything in the one Node server.
Use `history.pushState` for section anchors and full navigation between pages. Every route must open cold from its URL.

### 2. The /live page
Two states, both honest:
- **No feed connected** -> say exactly that, show the contract a feed record must satisfy, show zero numbers. Never
  fill the page with samples.
- **Feed live** -> one card per call, newest first: caller, started_at, **elapsed timer counting up while connected**,
  agent (or "Angel" when the bot is working it), vertical, running AxiScore if mid-call scoring is available else
  "scoring on completion", the CONV-01 disposition control, and a recording indicator.

Distinguish **human rep** calls from **Angel** calls with a visible badge - they are different products and carriers ask.
Poll every 3s while a call is connected, 15s otherwise; pause entirely when the tab is hidden.

### 3. Feed contract extension
Extend the `live-fnol` required fields with `state` (`connected` | `wrap` | `completed`), `ended_at`,
`handled_by` (`rep` | `angel`), and `rep_name`. A record with `state: connected` and no `ended_at` renders the live timer.
**469 and 754 are the two posting sources** - record which line the call arrived on (`line: "469" | "754"`) and display
it, because the demo narrative depends on being able to point at the number that was dialed.

### 4. Carrier visuals (JD: must-have)
The page carries the AxiRate headset-and-halo mark and a live-state visual - a connected-call indicator plus the score
forming as the call runs. Sapphire / navy / platinum, no neon, no glow.
**No SOC 2 or trust badge we do not hold.** Use the real line from `CALL_DETAIL_VIEW_SPEC.md`:
"100% local - zero data retention - on-prem - nothing leaves the box."

## Acceptance criteria
1. `/live` opens cold in a fresh browser with no prior tab state.
2. With both JSONL feeds empty, the page shows the empty state and **zero fabricated numbers**.
3. Post one record with `state: connected` -> the card appears within 3s and the elapsed timer counts up.
4. Flip it to `state: completed` -> the timer freezes and the disposition control becomes actionable.
5. The left menu reaches all ten pages; every section sub-item scrolls to a real anchor.

**Mirofish expected outcome:** a carrier watching a demo sees a call arrive, the timer run, the score form and a
disposition set - with no number on screen that cannot be traced to a posted feed record.
