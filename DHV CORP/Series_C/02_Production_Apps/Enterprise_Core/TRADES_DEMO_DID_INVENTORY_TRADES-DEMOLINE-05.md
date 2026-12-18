# TRADES-DEMOLINE-05 — Twilio account + owned DID inventory

Scope: list both Twilio accounts and every DID already owned, then assign a demo DID per trades vertical from owned stock. No purchase, no live Twilio API call (paid-API gate; $0 local sources only).

## Accounts

| Account | Env keys (`DHV CORP/.env`) | Account SID (masked) | Owned DIDs recorded locally |
|---|---|---|---|
| Primary | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | `ACc61d…` | `+14699166767` (Auto Claims demo line, FROZEN) |
| `_972` | `TWILIO_ACCOUNT_SID_972`, `TWILIO_AUTH_TOKEN_972`, `TWILIO_PHONE_NUMBER_972` | `ACce37…` | `+19723099156` (cos_hermes) |

## Owned DID inventory

| DID | Display | Assigned specialist | Source of ownership | Account |
|---|---|---|---|---|
| +14699166767 | (469) 916-6767 | claims (Auto Claims) | `.env` `TWILIO_PHONE_NUMBER`; `VOICE_ROUTING_SOT.json` | Primary |
| +19723099156 | (972) 309-9156 | cos_hermes | `.env` `TWILIO_PHONE_NUMBER_972`; `VOICE_ROUTING_SOT.json` | `_972` |
| +17543342877 | (754) 334-2877 | plumbing | `api/signup.js` DID_POOL ("verified live 2026-08-27 via IncomingPhoneNumbers.json on both accounts"); `VOICE_ROUTING_SOT.json` | UNVERIFIED — not recorded per account locally |
| +17542917994 | (754) 291-7994 | hvac | same as above | UNVERIFIED — not recorded per account locally |
| +18444166167 | (844) 416-6167 | roofing | same as above | UNVERIFIED — not recorded per account locally |

## Demo DID per vertical (from owned stock — no purchase)

| Vertical | Demo DID to use | Status |
|---|---|---|
| Plumbing | +17543342877 | Owned. Currently `demo_phone` = +14699166767 in `specialists/plumbing.json` (shared frozen line — T1.32 violation; wiring is TRADES-DID-WIRE-01, not this row) |
| HVAC | +17542917994 | Owned. `demo_phone` = +14699166767 in `specialists/hvac.json` (same violation) |
| Roofing | +18444166167 | Owned. `demo_phone` = +14699166767 in `specialists/roofing.json` (same violation) |

## Result

- New DID purchase required: **NO**. All three trades verticals already have an owned DID.
- 💰 micro-line (~$1.15/mo): **not filed** — not needed.
- Gap: the three trades specialist files still point `demo_phone` at the frozen 469 line. Re-pointing them is out of scope for this row.
- Unverified: which Twilio account holds the 754/844 DIDs. Confirming needs a live IncomingPhoneNumbers read, which is a paid-API call and is not run here.
