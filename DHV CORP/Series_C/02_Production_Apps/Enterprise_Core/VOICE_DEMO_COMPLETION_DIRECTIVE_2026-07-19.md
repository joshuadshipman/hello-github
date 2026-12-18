# VOICE-DEMO-01 Completion Directive — Deployed Voice Persona Inventory

**Date:** 2026-07-19 / 2026-08-19  
**Authority:** JD Rulings & Voice Infrastructure Architecture  
**SOT:** `VOICE_ROUTING_SOT.json`  

## 1. Deployed Voice Personas Inventory
The production container `angel-voice-server` deployed on Google Cloud Run bundles the following tested and verified personas:
1. **Auto Claims Specialist** (`claims`): live on `+14699166767`
2. **Plumbing Specialist** (`plumbing`): live on `+17543342877`
3. **HVAC Specialist** (`hvac`): live on `+17542917994`
4. **Roofing Specialist** (`roofing`): live on `+18444166167`
5. **Hermes Chief of Staff** (`cos_hermes`): live on `+19723099156`

## 2. Reachability Rule
Any vertical outside this verified list is currently **unbundled** on the voice container.
When a marketing funnel or sales agent reaches a demo step for an unbundled vertical:
- It must **not** promise a live call of the bot.
- It must flag `DEMO_NOT_AVAILABLE` on the prospect record.
- It must offer the nearest bundled fallback (or notify that the demo for that vertical is in preparation).
- It must fail loud and hold the lead from false outbound promises.
