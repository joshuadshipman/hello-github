# Fulfillment runbook — Digital Asset Vault

Created 2026-08-11. Updated 2026-09-22 (COS 24/7 File Audit & Edge-Case Hardening).
Everything below is built, tested and staged. Nothing has been deployed,
published, sent, or reactivated.

---

## What changed

On 2026-08-10 this account held **733 live Stripe payment links with no fulfillment path
anywhere in the estate**. JD ruled "deactivate all"; all 733 were switched off (ok=733, failed=0,
independently re-read as 0 active). No customer was ever harmed — 0 charges, 0 payment intents,
39 checkout sessions started and 0 completed.

Deactivation was the right call but it is not a fix: it left every SKU unsellable. This runbook
covers the thing that makes a link safe to switch back on — an actual delivery path.

## How delivery now works

1. Stripe redirects the payer to `/success.html?session_id={CHECKOUT_SESSION_ID}`
2. The page calls `/api/fulfill`, which asks **Stripe** whether that session is genuinely paid.
   The query string is never trusted.
3. A paid session mints an HMAC-SHA256 token bound to (sku, session, 24h expiry).
4. `/api/download` verifies the token and streams the archive.

The archives live in `_products/`, outside the served root (`outputDirectory: public`), so the
download endpoint is the only way to reach them. Verified: `/_products/*.zip`,
`/stripe_links.json` and `/fulfillment_manifest.json` all return 404 as static files.

**Verification, run 2026-08-11:**

| Suite | What it proves | Result |
|---|---|---|
| `node test_fulfillment.js` | Logic, offline against a fake Stripe — forged tokens, expired tokens, unpaid sessions, held SKUs, path traversal | **19/19 pass** |
| `node local_verify.js` | Wiring over real HTTP — real bytes, right sha256, right headers, archives unreachable statically | **7/7 pass** |
| `_render/success_*.png` | The three customer states as actually painted by Chrome | rendered + reviewed |

`node test_fulfillment.js` is wired as the Vercel `buildCommand`, so a deploy that would deliver
the wrong archive fails instead of shipping.

---

## Which SKUs may take money again

Release is hand-ruled per SKU in `build_manifest.js`, with the evidence written next to it. It is
deliberately **not** derived from `sku_substance_gate.js`, which passes all five.

### Released — safe to reactivate (2)

| SKU | Price | Why it is honest |
|---|---|---|
| `rate_limiter` | $29 | Ships a working zero-dependency token-bucket limiter with refill, `X-RateLimit` headers and a 429 + `Retry-After` path. The listing claims exactly that. |
| `prompt_mastery` | $49 | 62,703 bytes, 50 prompts counted, against a listing that claims 50. Rebuilt 2026-08-10 from a v1 that shipped 5. |

### Held — do NOT reactivate (3)

| SKU | Price | Why it is held |
|---|---|---|
<!-- pricing-class: series_d -->
| `saas_starter` | $49 | Listing promises "Next.js/HTML starter template with token authentication, modular design tokens, and Stripe checkout hooks." The payload is a single 3,156-byte static brochure page: no Next.js, no auth, no webhook, and the checkout button is `onclick="alert('Checkout triggered')"`. It also renders its own price as **$149** while the link charges $49. |
| `axirate_demo` | $39 | Placeholder text in a paid deliverable. The listing name ("Financial Calculator Utility Demo") does not match the payload, which is a transcript audit utility. |
| `b2b_ai_workflow` | $97 | The priciest SKU on the account, and the payload is a 1,951-byte markdown file with placeholder markers. |

A held SKU is still staged and hashed. If someone pays for one anyway on an old link, the page
tells them plainly that the item is on hold and offers a full refund — it does not deliver.
Releasing one later is a one-field flip in `build_manifest.js` plus a rebuild.

**Gate blind spot worth knowing:** `sku_substance_gate.js` passed `saas_starter` at exit 0. It
checks numeric claims and file size, and is structurally blind to a **capability** claim with no
number in it ("token authentication", "Stripe checkout hooks"). That is the second blind spot
found in the same gate, and it is why release stayed a human ruling here.

---

## Edge-Case Hardening & Failure Mode Matrix

| Failure Mode / Edge Case | Mechanism / Invariant | Expected Behavior & Response |
|---|---|---|
| **Expired Token** | `TOKEN_TTL_SECONDS = 86400` (24h). `verifyToken` checks `nowSeconds > payload.exp`. | HTTP 410 `{"error":"expired"}`. Customer returns to `/success.html?session_id=...` which queries Stripe and mints a fresh token. |
| **Token Tampering / Forgery** | HMAC-SHA256 signature verification over `{sku, sessionId, exp}`. | HTTP 403 `{"error":"signature_mismatch"}` or invalid format. Forged SKU or manipulated expiration date rejected. |
| **Unpaid / Abandoned Session** | `/api/fulfill` verifies `payment_status === 'paid'` via Stripe API. | HTTP 402 `{"error":"not_paid"}`. No token minted, no download link generated. |
| **Unmapped or Unknown Price** | Line items checked against `fulfillment_manifest.json` price mapping. | HTTP 403 `{"error":"unmapped_price"}`. Prevents fulfillment of arbitrary Stripe products. |
| **Held SKU Order** | Manifest checks `manifest.skus[sku].released === true`. | HTTP 403 `{"error":"held"}`. Displays explicit hold message and refund instructions. Archive is withheld. |
| **Path Traversal Attack** | Strict allowlist lookup against `manifest.skus[sku].file` and `path.basename` isolation. | Request path cannot escape `_products/`. Traversal attempts fail with 403 or 404. |
| **Missing Archive on Disk** | `fs.statSync` verification prior to streaming archive. | HTTP 500 `{"error":"artifact_missing"}`. Never serves empty (0-byte) response that mimics success. |
| **Stripe API Network Failure** | 10-second timeout on HTTPS requests to `api.stripe.com`. | HTTP 502 `{"error":"stripe_unreachable"}`. Graceful error handling without process crash. |
| **Unconfigured Secret Environment** | Checks `process.env.STRIPE_SECRET_KEY` and `process.env.FULFILLMENT_SECRET`. | HTTP 500 `{"error":"fulfillment_unconfigured"}`. Clear operational indicator for missing configuration. |
| **Cache Leakage Prevention** | Headers set on all API responses: `Cache-Control: no-store`. | Prevents edge CDN and browser caching of signed tokens and secure payloads. |

---

## 💰 What needs JD — 3 clicks, all on live accounts

### 1. Two environment variables in Vercel

Project `white_label_store` → Settings → Environment Variables → add both to **Production**:

| Name | Value |
|---|---|
| `FULFILLMENT_SECRET` | `C3Unk0KHV1YfLrvS3M0Zs15e7_xmf6Z_K8pMI_tsMTM` |
| `STRIPE_SECRET_KEY` | a **restricted** key — see below |

Do not paste the full secret key. In Stripe → Developers → API keys → **Create restricted key**,
name it `white_label_store fulfillment`, and grant **Read** on *Checkout Sessions* only.
Everything else stays "None". That key can look up whether an order was paid and can do nothing
else — if the deployment were ever compromised, it could not move money.

### 2. Success URL on the two released links

Stripe → Payment links → for each of the two below → **After payment** → *Redirect to your
website* → paste the URL, leaving `{CHECKOUT_SESSION_ID}` exactly as written:

```
https://<the store's Vercel domain>/success.html?session_id={CHECKOUT_SESSION_ID}
```

| SKU | Link |
|---|---|
| `rate_limiter` $29 | https://buy.stripe.com/4gMbJ3ckHa5C8l29Bh8IW3u |
| `prompt_mastery` $49 | https://buy.stripe.com/14AdRb1G37Xuata6p58IW3x |

Also turn on Stripe → Settings → Customer emails → **Successful payments**, so a buyer always has
a receipt that links back to the page.

### 3. Reactivate exactly those two links

`node ~/scripts/stripe_links_restore.js --ids <the two plink ids>` does the flip once the two
steps above are done. **Never `--all`** — 731 of the 733 links still have no fulfillment.

---

## Production Operational Verification Checklist

1. **Deterministic Offline Suite:** Run `node test_fulfillment.js`. Must report `19 passed, 0 failed` (verifies token HMAC, tamper resistance, fake Stripe session matching, held SKU refusal).
2. **Local HTTP Wiring Suite:** Run `node local_verify.js`. Must report `7 passed, 0 failed` (verifies real HTTP streaming, SHA-256 integrity, static file access restrictions).
3. **Runbook Compliance Audit:** Run `node tests/test_cos_file_audit_fulfillment_runbook.js` (verifies runbook integrity, edge-case coverage, and security invariants).
4. **Vercel Build Integration:** Ensure `buildCommand` in `vercel.json` executes `node test_fulfillment.js` to abort deployments if tests fail.

---

## Still open after this

- `saas_starter` and `b2b_ai_workflow` need real payloads or rewritten listings before either can
  sell. Both are currently listed on `public/index.html` with the false copy still in place.
- The other 728 deactivated links are `$499 "… by AgentAngel.io - Enterprise Direct"` products the
  SKU factory auto-minted. None has been assessed. They stay off.
- `public/index.html` still uses a banned font stack (`-apple-system, Segoe UI, Roboto`) and
  advertises the three held SKUs. It needs the same treatment `success.html` got.
