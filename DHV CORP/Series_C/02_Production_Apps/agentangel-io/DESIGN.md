---
name: AgentAngel-C2-Commercial-Trades
colors:
  primary: "#0F1E4A"
  primary-header: "#131F47"
  primary-lacquer: "#12214B"
  secondary: "#4F6BD8"
  secondary-luminescent: "#8EA4FF"
  surface: "#CFD8E8"
  surface-elevated: "#DCE4F2"
  on-primary: "#F8FAFF"
  on-primary-muted: "#F4F7FB"
  on-surface: "#0F1E4A"
  on-surface-muted: "#243461"
  border-subtle: "#9FB0CE"
  error: "#9E2A2B"
typography:
  wordmark-hero:
    fontFamily: Cormorant Garamond
    fontSize: 56px
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: -0.01em
  wordmark-nav:
    fontFamily: Cormorant Garamond
    fontSize: 26px
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Barlow
    fontSize: 40px
    fontWeight: 800
    lineHeight: 1.12
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Barlow
    fontSize: 26px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Public Sans
    fontSize: 17px
    fontWeight: 500
    lineHeight: 1.5
  body-md:
    fontFamily: Public Sans
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
  label-pill:
    fontFamily: Barlow
    fontSize: 13px
    fontWeight: 700
    lineHeight: 1.0
    letterSpacing: 0.06em
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  header-height: 68px
  pill-height: 38px
  max-width: 1180px
rounded:
  sm: 6px
  md: 8px
  lg: 14px
  xl: 20px
  full: 9999px
components:
  header-bar:
    backgroundColor: "{colors.primary-header}"
    textColor: "{colors.on-primary}"
    height: "{spacing.header-height}"
  nav-pill:
    backgroundColor: "{colors.primary-lacquer}"
    textColor: "{colors.on-primary-muted}"
    rounded: "{rounded.md}"
    height: "{spacing.pill-height}"
    padding: 12px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 14px
  button-primary-on-dark:
    backgroundColor: "{colors.on-primary}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: 14px
  card-elevated:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: 20px
---

# AgentAngel.io — Series C2 Commercial & Solo Rural Trades Design System (v1.1.0 · 2027 SOT)

## Overview
Executive, operator-grade visual identity for **AgentAngel.io** (Commercial & Solo Rural Plumbing Spearhead, DID `+1-754-334-2877`). Built for immediate field trust: Royal-Midnight command headers paired with Cool Slate day-readable surfaces, zero neon startup clichés, `<= 4` `<section>` blocks per dedicated landing page, at least 65% visual diagram/HUD telemetry density, and total visible page copy kept strictly at or below 450 words (hard ceiling 650 words).

## Colors
- **Primary (`#0F1E4A`) & Header (`#131F47`):** Deep Royal-Midnight command surfaces and primary ink on Cool Slate backgrounds (WCAG AAA contrast >= 11.7:1 against Platinum `#F8FAFF`).
- **Lacquer (`#12214B`):** 3D Headset & Earcup/Headband parity lacquer tone (sRGB midtone luma <= 0.28; zero bright cobalt washout).
- **Secondary (`#4F6BD8`) & Inline Domain Periwinkle (`#8EA4FF`):** Inline `.io` domain extension (zero white pill box), `ALWAYS` subtitle emphasis, focus rings, and `AxiRate™` second-syllable accent.
- **Surface (`#CFD8E8`) & Elevated Card (`#DCE4F2`):** Cool Slate page ground and elevated card containers. Never flood light sections or cards with stark pure white (`#FFFFFF`) or neon green.

## Typography
- **Brand Wordmarks (`Cormorant Garamond`, 700 Bold):** Used strictly for `Agent Angel.io` (`Agent Angel` unified Angelic White Glow `#F8FAFF` with `0.15em` half-space cadence; inline `.io` in `#8EA4FF` with zero pill box) and `AxiRate™` (`Axi` Platinum/Midnight + `Rate™` Periwinkle `#8EA4FF`, paired with `by Agent Angel`).
- **Headlines & Pills (`Barlow`, 700–800):** Tight, high-impact `<3s` spoken operator headlines and 38px navigation pills.
- **Body & Telemetry (`Public Sans`, 400–600):** Clean tabular numbers for ROI presets (Solo Plumber 4 calls/wk vs. Multi-Truck Shop 12 calls/wk) and SMS triage timestamps.

## Layout
- **Single-Row 68px Header (`#131F47`, H6 Orientation Lock):** Forward-facing `0°` (`V3_VIEW_01`) glowing Platinum/White 3D Headset + Wider Halo mark (zero stars, zero rays, zero opaque square box; links Home — zero emoji Home pill) + `Agent Angel.io` + single-line `ALWAYS THERE · ALWAYS LISTENING · ALWAYS HELPFUL` (`ALWAYS` in `#8EA4FF`), section pills (`How It Works`, `Pricing`, `Shop Add-Ons` -> `/dev/index.html` new tab), `EN | ES`, and Sales-Demo-First `(754) 334-2877`.
- **Above-the-Fold `<=900px` Hero & `#process-diagrams` Modal Hub:** Left column holds `<3s` value headline, live demo DID `(754) 334-2877`, and **`Start 14-Day Free Proof Trial`** CTA; right column holds H6 inward/forward visual + distinct `10:25 AM · SMS PHOTO TRIAGE` PiP inset; full-resolution 1-click `#process-diagrams` modal buttons sit directly below Hero (zero 190px cropped thumbnails, zero crude oversized inline SVGs).

## Elevation & Depth
- Separate tiers using `#CFD8E8` base vs. `#DCE4F2` cards with `1.5px solid #9FB0CE` borders and subtle Midnight elevation shadows (`0 10px 28px rgba(15, 30, 74, 0.10)`). Never draw an opaque rectangular box around the header or hero headset mark.

## Shapes
- Navigation pills and primary CTAs use crisp `8px` (`{rounded.md}`) engineered corners; telemetry cards and pricing tiers use `14px` (`{rounded.lg}`); status badges use `9999px` (`{rounded.full}`).

## Components
- **Canonical Pricing Cards (3 Tiers Only):**
  1. `$99/mo` Founding Solo (1 truck / owner-operator).
  2. `$249/mo` Standard Firm (up to 4 staff; on price objection, hold `$249/mo` firm and include 3 months of `AxiRate™ by Agent Angel` FREE for up to 3 staff).
  3. `$449/mo` Team + `AxiRate™ by Agent Angel` (5+ staff).
- **Uniform Trial Standard (`W1` Lock):** Every CTA across `AgentAngel.io`, `/solo-plumbers`, ads, footers, and `/dev` uses the exact **`14-Day Free Proof Trial`** (never shorter trial durations, never cold `"Request a quote"`, and never `$199/$499` or `Multi-Truck Fleet (Custom Quote)`).
- **Unbuilt Trade Routing & `CREDIT100` Bridge:** Route all 20+ non-Plumbing trade links directly to `/hvac-waitlist.html`; surface `CREDIT100` (100% of any `/dev` single-tool purchase credits toward Month 1 of `AgentAngel.io`).

## Do's and Don'ts
- **Do** enforce `<= 4` `<section>` blocks, `<= 450` words target (`<= 650` max), and `>= 65%` high-craft visual/telemetry area so all 24 MiroFish personas clear `>= 85/100`.
- **Do** keep `data-3d-dropin-slot="headset-halo-only"` free of unapproved 3D renders until explicit CEO 3D RGBA sign-off (`seriesCDMediaApprovedCount === 0`).
- **Don't** include any Series C1 carrier/FNOL/TPA terms, Series C1 enterprise phone DIDs, `claims.html`, `legal_pi.html`, `plumbing.html`, advisor names, `*71/*72/*73` star codes, retired bright-cobalt hex values, or personal street addresses (`Dub Hujar Ventures LLC` goes in the bottom legal footer only).
