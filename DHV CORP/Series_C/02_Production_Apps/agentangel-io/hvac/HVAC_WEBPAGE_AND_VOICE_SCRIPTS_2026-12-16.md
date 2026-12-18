# AgentAngel.io — HVAC Specialist Webpage, Voice & Consented SMS Scripts (2026-12-16)

> **Domain:** `AgentAngel.io` (Series C2 Trades — strictly isolated from `AIAgentAngel.com`)
> **Rollout Status:** Phase 2 HVAC Specialist (Early Access / Founding Seat Waitlist; Plumbing Phase 1 live today)
> **Pricing & Trial Lock:** `14-Day Free Proof Trial` (No Card Required) · `$99/mo` Founding (1-truck solo) · `$249/mo` Standard (+ 3 months free AxiRate™ for <= 3 staff) · `$449/mo` Team + AxiRate™ (5+ staff)
> **Demo Line:** `+1 (754) 291-7994`

---

## 1. Ring-1 Bilingual HVAC Voice Intake Script (EN / ES)

### Opening (Ring 1, < 1s Pickup)
- **EN:** `"Thanks for calling [Shop Name], this is Angel. I've got you covered — are you calling about an AC not cooling, a heating issue, or a routine tune-up?"`
- **ES:** `"Gracias por llamar a [Shop Name], le atiende Angel. Con gusto le ayudo — ¿nos llama porque el aire acondicionado no enfría, por calefacción, o para un mantenimiento?"`

### Safety & Urgency Triage (Mandatory Before Scheduling)
- **Gas / Burning Smell Check:** `"First, for your safety — do you smell gas, burning plastic, or see smoke from the unit or vents? If so, please turn the thermostat to Off, step outside, and call your utility or 911 right away."`
- **Freeze-Up / Drain Pan Check:** `"Do you see any ice forming on the copper line outside or water pooling around the indoor air handler? If you see ice, switching the thermostat to Off and Fan On helps thaw the coil before our tech arrives."`
- **Heat Vulnerability Flag:** `"What temperature is it inside right now, and are there elderly family members or infants in the home?"` (Flags high-priority emergency vs. 8:00 AM next-day slot.)

### Consented SMS Photo Capture (TCPA / A2P 10DLC Fail-Closed)
- **EN:** `"To help our technician bring the right capacitor, contactor, or fan motor on the first trip, may I text you a quick link to snap a photo of your outdoor condenser unit and its silver rating plate? Standard rates apply and you can reply STOP anytime."`
- **ES:** `"Para que el técnico lleve la pieza correcta en la primera visita, ¿me autoriza a enviarle un enlace por SMS para tomar una foto de la unidad exterior y su placa de modelo? Puede responder STOP en cualquier momento."`
- *Rule:* Zero SMS leaves the server until explicit `"Yes"` / `"Sí"` verbal consent is logged.

### Close & Booking Confirmation
- `"Got it — I've reserved your 8:00 AM arrival window at [Street Address] and sent your condenser photo directly to [Owner Name]. You'll get a quick text when the truck is on the way."`

---

## 2. Owner 3-Line SMS Job Brief Template (Zero Apps Required)
```text
AgentAngel.io · BOOKED: TOMORROW 8:00 AM
412 Oak St · 3-Ton Split Condenser (No-Cool, 86°F indoor, breaker intact)
Condenser + Rating Plate Photo Saved · Est. Diagnostic + Repair: $950
Caller: Sarah M. · Consent Logged · Reply CALL to dial back
```

---

## 3. 3-Shot HVAC Ad Carousel Copy Lock (MiroFish >= 85/100 Compliant)
- **Shot 1 (`HVAC_CAROUSEL_01_NO_COOL_CALL_1080x1080.png`):** `"AC Dies at 6:40 PM in 98°F Heat. 80% of Homeowners Hang Up on Voicemail. When you're in an attic or on a roof, AgentAngel.io picks up on Ring 1."`
- **Shot 2 (`HVAC_CAROUSEL_02_ANGEL_ANSWERS_1080x1080.png`):** `"Answers Ring 1 & Captures Condenser Tag. Checks Thermostat Safety + Texts Photo Straight to Your Cell."` (Enforces `H6` inward orientation + `H7` adult human-head-to-chair proportion lock + real Platinum/White 3D header mark + zero `"AA"` monogram.)
- **Shot 3 (`HVAC_CAROUSEL_03_OWNER_DINNER_950_1080x1080.png`):** `"\"Honey, AgentAngel Just Booked a $950 AC Repair for 8 AM.\" Zero missed calls. Condenser photo texted to your cell. 14-Day Free Trial."`
