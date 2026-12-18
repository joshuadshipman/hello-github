# DASH-01 - AxiRate(TM) primary dashboard (Fable 5.1 build prompt)

**Depends on:** CONV-01 (disposition) and LIVE-01 (routes + left menu).

## JD's ruling (interview 2026-09-19)
- **AIAgentAngel.com = the Claims landing pages.** Trades keeps agentangel.io and /dev. The dashboard's results card is
  therefore the **Claims** funnel, not the trades funnel. Do not mix the two brands on one page.
- On "which numbers to show", JD: "each company and carriers have different priorities - there should be a way for them
  to choose which data to show on the dashboard and have filters by teams and groups for scores." So the counters are
  **configurable per tenant**, not hard-coded, with team and group filters on every score.
- On whether this replaces Control Tower as the landing page, JD answered "???????" - he had no view. **Decision taken:
  yes.** This becomes `/`; Control Tower becomes an ordinary left-menu item. Reason: the first screen a carrier sees
  should be the one they configured, and Control Tower is an operator view, not an executive one.
- Review-notes card: default accepted - newest 5 notes needing action, each deep-linking to its call.

## Build

### 1. Configurable counter tiles
A tenant config (extend `whitelabel_config.json` with `dashboardTiles: [...]`) picks which counters render, in which
order. Every available counter must be computed from a real audit field - if the field cannot be sourced, the counter
is not offered. The shipped catalogue, all already computable from `score_engine.mjs` output:

| tile id | what it counts | source |
|---|---|---|
| `compliance_misses` | mandatory compliance items missed | `missed_criteria` where `kind === 'compliance'` |
| `contradictions` | contradictions caught | `contradictions.findings` |
| `high_risk_calls` | calls flagged high risk | `risk.level === 'high'` |
| `dv_gaps` | documented-vs-heard reconciliation gaps | `claim_drop_form.mjs` UNCONFIRMED rows |
| `pending_calls` | calls with a non-terminal disposition | CONV-01 |
| `converted_calls` | calls with a claim number attached | CONV-01 |
| `claim_sync_coverage` | percent of contract fields captured | `claim_sync.mjs` `coverage_pct` |

Default when a tenant has configured nothing: `compliance_misses`, `contradictions`, `high_risk_calls`, `pending_calls`.

### 2. Filters
A team filter and a group filter apply to every score and every tile on the page simultaneously, sourced from the
existing adjuster/team structures already in `public/index.html` (Teams View and Individual Adjusters tabs) and
`team_rollup.mjs`. Filter state lives in the URL query so a filtered dashboard can be sent as a link.

### 3. AIAgentAngel.com Claims results card
A card showing the Claims landing-page funnel from AIAgentAngel.com. **Build the card shell and wire it to a named data
source; do not invent metrics.** Until a real analytics source is connected, the card renders "no analytics source
connected" and names what it needs. Keep the trades brand (agentangel.io, /dev) off this page entirely.

### 4. Review-notes card
Newest 5 notes that still need action, each deep-linking to `/call/<id>`. A note needs action when its call has a
non-terminal disposition. Zero such notes -> "nothing pending", which must be literally true per CONV-01's counter.

## Acceptance criteria
1. `/` serves the dashboard; Control Tower is reachable from the left menu and nothing is lost.
2. Setting `dashboardTiles` in `whitelabel_config.json` changes which tiles render, with no code change.
3. Every rendered number traces to a rule id, a finding, or a disposition record - assert this in the test.
4. A team filter narrows every tile and every score on the page at once, and survives a page reload via the URL.
5. With no analytics source configured, the AIAgentAngel.com card says so and shows no numbers.

**Mirofish expected outcome:** two different carriers open the same build, see different tiles because they configured
different ones, and every number on both screens can be traced to a single source record.
