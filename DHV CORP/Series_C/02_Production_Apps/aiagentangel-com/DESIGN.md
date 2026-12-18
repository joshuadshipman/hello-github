---
name: AIAgentAngel-C1-Enterprise-Suite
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
    fontSize: 38px
    fontWeight: 800
    lineHeight: 1.14
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Barlow
    fontSize: 24px
    fontWeight: 700
    lineHeight: 1.22
  body-lg:
    fontFamily: Public Sans
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.5
  body-md:
    fontFamily: Public Sans
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
  label-pill:
    fontFamily: Barlow
    fontSize: 12px
    fontWeight: 700
    lineHeight: 1.0
    letterSpacing: 0.07em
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
  button-pilot:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
    padding: 14px
  card-conduit:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: 22px
---

# AIAgentAngel.com — Series C1 Enterprise Conduit Design System (v1.1.0 · 2027 SOT)

## Overview
Boardroom-grade, deterministic compliance UI for **AIAgentAngel.com** (All-Enterprise Home serving all 5 regulated enterprise verticals: P&C Insurance Carriers, Multi-Book TPAs, Texas PI Legal Intake, Non-Profit & Gov, and Executive Consulting; DID `+1-469-916-6767`). Designed around ephemeral `TTL=0` RAM pass-through governance, zero retail dollar pricing, Sales-Demo-First proof, and deterministic QA audit telemetry.

## Colors
- **Primary (`#0F1E4A`) & Command Header (`#131F47`):** Institutional Royal-Midnight surfaces and primary ink on Cool Slate panels.
- **Lacquer (`#12214B`):** Locked Royal-Midnight earcup/headband 3D parity shade (midtone luma <= 0.28).
- **Secondary (`#4F6BD8`) & Inline Domain Periwinkle (`#8EA4FF`):** Inline `.com` domain extension (zero white pill box), deterministic rule badges, and active vertical highlights.
- **Surface (`#CFD8E8`) & Elevated (`#DCE4F2`):** Cool Slate institutional surfaces eliminating stark white `#FFFFFF` glare.

## Typography
- **Brand Wordmarks (`Cormorant Garamond`, 700 Bold):** Used strictly for `Agent Angel.com` (`Agent Angel` unified Angelic White Glow `#F8FAFF` with `0.15em` half-space cadence; inline `#8EA4FF` `.com` with zero pill box) and `AxiRate™` (`Axi` Platinum + `Rate™` `#8EA4FF`, paired with `by Agent Angel`).
- **Enterprise Headings (`Barlow`, 700–800):** Concise, `<3s` executive headings with zero AI clichés.
- **Audit Copy & Tables (`Public Sans`, 400–600):** High-legibility rule counts, statutory citations, and zero-reload bilingual `EN | ES` (100% formal `usted`).

## Layout
- **Single-Row 68px Command Header (`#131F47`, H6 Orientation Lock):** Forward-facing `0°` (`V3_VIEW_01`) glowing Platinum/White 3D Headset + Wider Halo mark (zero stars/rays/opaque box; links Home — zero emoji Home pill) + `Agent Angel.com` + single-line `ALWAYS THERE · ALWAYS LISTENING · ALWAYS HELPFUL`, `Claims Support Suite`, `AxiRate™` linking directly to `/v3_axirate_siu_qa`, top-right SMB/Trades switcher pill (`AgentAngel.io`), `EN | ES (Usted)`, and Sales-Demo-First `(469) 916-6767`.
- **All-Enterprise Home + Scope-Capped Sub-Pages (`<=4` Sections, `<=650` Words):** Home routes all 5 enterprise verticals; dedicated sub-pages (`/v3_axirate_siu_qa`, `/v1_regional_tpa`) enforce `<= 4` `<section>` blocks, `<= 450` words target (`<= 650` max), `>= 65%` visual telemetry ratio, and full-res 1-click `#process-diagrams` modals directly below Hero (zero 190px cropped thumbnails, zero crude oversized CAD-blob SVGs).

## Elevation & Depth
- Crisp `1.5px solid #9FB0CE` borders on `#DCE4F2` cards over `#CFD8E8` slate; subtle Midnight depth without neon glow effects.

## Shapes
- `8px` (`{rounded.md}`) pills and pilot buttons; `14px` (`{rounded.lg}`) audit cards and statutory banners.

## Components
- **Zero-Price Sales-Demo-First Pilot Card:** Never display monthly retail dollar quotes and never use cold `"Request a quote"` CTAs. Lead with live voice demo `(469) 916-6767` + **No-Charge 10-Call Offline Pilot under Mutual NDA**.
- **5-Vertical Canonical Telemetry Modules:**
  - `/v3_axirate_siu_qa` (P&C Carriers): **152 Deterministic Master Rules (`112` Live Call + `40` Holistic File)** + 14-Module Claim Prep Suite; stamp `Record Type: Preliminary - Texas Insurance Code Section 4101.002` (Spanish: `Tipo de Registro: Preliminar - Código de Seguros de Texas Sección 4101.002`, 100% formal `usted`).
  - `/v1_regional_tpa` (Multi-Book TPAs): **`72-CS + 10 Flags` (`82` Single-Call Triage Rules)** + ACORD 1–4 intake (zero two-call Insured-vs.-Claimant cross-exam).
  - `/pi-intake` (Texas PI Firms Only): **64/74 Pre-Lit Factors + 10 Auto-Excluded Red Flags**, Tex. Penal Code Sec. 38.12 compliance, Conditional Attorney-Review Retainer close.
  - `/nonprofit-gov`: Strictly non-adjudicative clerical intake.
  - `/consulting`: Executive Advisory by briefing only (zero `* TBD` placeholders).

## Do's and Don'ts
- **Do** enforce `100%` deterministic call evaluation (`152` Carrier Master Rules = `112 Live + 40 File`, `82` TPA Rules = `72-CS + 10 Flags`) and keep licensed adjusters in 100% adjudicative authority.
- **Do** keep `data-3d-dropin-slot="headset-halo-only"` free of unapproved 3D renders until explicit CEO sign-off (`seriesCDMediaApprovedCount === 0`).
- **Don't** cite unverified `"Random 2% QA sampling"` or legacy `108` rule counts, link to `axirate_human_call_dashboard.html`, publish retail SMB prices, display internal advisor names or personal street addresses, or use retired bright-cobalt hex values.
