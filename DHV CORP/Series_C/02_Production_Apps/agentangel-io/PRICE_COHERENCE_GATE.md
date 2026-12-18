# PRICE-COHERE-01 — Cross-Surface Per-Specialist Price-Coherence Gate

**What it does.** Each AgentAngel specialist vertical has its monthly price duplicated across
three independent surfaces of the funnel. They drift. This gate reads all three, joins them
per specialist (join key = the exact specialist name), and **fails (exit 1) if any specialist's
price is not identical on every surface.** Pure Node, zero deps, $0, read-only.

| # | Surface | Source | Field |
|---|---------|--------|-------|
| 1 | ROSTER | `../../../Governance/specialists_registry.json` | per-specialist `price` |
| 2 | CHECKOUT | `server.js` | `PRICING.tiers[VERTICAL_TIERS[name]]` — what Stripe actually charges |
| 3 | LANDING | `<vertical>.html` | the headline price in the `#pricing` section |

`price_coherence_map.json` maps each specialist name → its landing page(s). Keep it in sync
when a vertical is added/renamed; the gate flags any registry vertical missing from the map,
and any landing page that advertises a `/mo` price with no roster/checkout source (orphans).

## Run

```bash
node price_coherence_gate.js            # human table, writes price_coherence_report.json, exit 1 on drift
node price_coherence_gate.js --json     # machine JSON to stdout
node price_coherence_gate.js --selftest # unit-proof: coherent fixture => PASS, drifted => FAIL
```

## Finding on first run (2026-07-20) — verdict FAIL, 25/25 specialists drift

The roster is tiered ($99 admin / $349 trades / $1,200 clinical-legal-professional), but **every
<!-- pricing-class: example -->
landing page and the Stripe checkout charge a flat $500/mo** (`PRICING.tiers.tier1/2/3` are all
`50000` cents). So:

<!-- pricing-class: example -->
- **Legal / clinical / professional** verticals ($1,200 roster) are **advertised & billed at $500** — undercharged $700/mo vs the roster.
- **Admin** verticals (Locksmith/Cleaning/Receptionist, $99 roster) are **billed at $500** — a customer told $99 elsewhere would be charged 5×.
<!-- pricing-class: example -->
- 4 orphan pages advertise $500/mo with no roster entry: `appliance_repair.html`, `auto_body.html`, `pool_service.html`, `index.html`.

This is a real revenue + trust defect the gate now guards against. **Resolving the drift is a
pricing decision (💰 gate) for JD** — reconcile the roster, `server.js` tier amounts, and the
landing pages to one number per vertical, then this gate goes green. The gate ships red-on-purpose:
it is doing its job by failing on the current incoherent state.
