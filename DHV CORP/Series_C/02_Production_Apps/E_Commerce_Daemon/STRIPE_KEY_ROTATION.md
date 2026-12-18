# Stripe Key Management, Least Privilege, & Rotation Security Policy

## 1. Executive Summary & Policy Mandate
This document establishes the official security architecture and credential rotation policy for Stripe integration across all Series C production daemons and commerce platforms.

**POLICY RULING:**
1. **DOM scraping of Stripe Dashboard is strictly and permanently banned.**
2. The legacy script `Stripe_Key_Extractor.js` and any automated browser login / Chrome-profile scraping tools targeting `dashboard.stripe.com` have been decommissioned and permanently deleted.
3. No credentials, secret keys, or webhook signing secrets may ever be scraped from DOM text, extracted via browser devtools, or written to environment files via unencrypted or non-atomic regex substitutions.
4. All key generation, inspection, and rotation must execute exclusively through the official Stripe REST API, the official Stripe Node.js SDK, or the authenticated Stripe CLI.

---

## 2. Security Defects of Legacy DOM Scraping
The decommissioned `Stripe_Key_Extractor.js` tool exhibited multiple critical security and compliance defects:
- **Root Admin Key Exposure:** DOM scraping typically captures full-access standard secret keys (`sk_live_...`) rather than scoped credentials. Full secret keys possess unrestricted read/write permissions across all Stripe customer records, bank payouts, charges, and dispute workflows.
- **Chrome Profile Hijacking Risk:** Automating browser profiles containing live authenticated sessions presents high exposure to memory dumping, local session theft, and unauthorized session cookie re-use.
- **Non-Atomic, Unhardened Storage:** Naive regular expression substitution against local `.env` files without atomic swap operations, filesystem permissions (`0600`), or encryption-at-rest causes corrupted configs and plaintext credential leakage.
- **Terms of Service Violation:** Automated scraping of the Stripe Dashboard directly violates Stripe's API terms of service and acceptable use policies, risking merchant account suspension.

---

## 3. Official Stripe CLI Key Provisioning & Administration
For local administrative, staging, and unattended verification workflows, administrators must utilize the official Stripe CLI (`stripe` binary):

### Installation & Authentication
```bash
# Secure authentication via OAuth web handoff or restricted key
stripe login

# Verify current authenticated project context
stripe status
```

### Key Management via CLI
```bash
# Generate ephemeral test keys or verify active keys
stripe keys list

# Create a restricted API key with granular resource permissions
stripe keys create --name="e-commerce-daemon-key" --permissions="charges=read,write;customers=read,write;checkout_sessions=read,write"
```

---

## 4. Official Stripe REST API & Node.js SDK Architecture
Production daemons must interact with Stripe strictly via the official Stripe SDK (`stripe` npm package) using secure, environment-injected credentials:

```javascript
'use strict';
const Stripe = require('stripe');

// Initialize with environment-injected secret or restricted key
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: '2023-10-16',
  maxNetworkRetries: 3,
  timeout: 30000,
});

module.exports = stripe;
```

---

## 5. Principle of Least Privilege: Restricted API Keys (RAKs)
In compliance with SOC-2, PCI-DSS Level 1 compliance requirements, and DHV Corporation Security Policy:
- **Ban on Global Secret Keys in Daemon Daemons:** Standard secret keys (`sk_live_...`) are strictly prohibited in runtime worker processes.
- **Mandatory Restricted API Keys:** All daemons, background workers, and commerce agents must operate exclusively using Restricted API Keys (`rk_live_...` or `rk_test_...`).
- **Granular Permission Scopes:**
  - **Checkout / Invoicing Daemon:** `checkout_sessions:write`, `payment_intents:read,write`, `prices:read`, `products:read`.
  - **Intake / Webhook Listener:** `webhook_endpoints:read`, `events:read`.
  - **Zero Access Permissions:** No worker key may possess permissions for `account:write`, `bank_accounts:*`, `transfers:write`, or `tax_ids:write`.

---

## 6. Key Rotation & Secret Storage Procedures
1. **Zero-Downtime Rotation Procedure:**
   - Step 1: Provision the new Restricted API Key (`rk_live_...`) in Stripe Dashboard or via API.
   - Step 2: Deploy the new key to the secret manager / environment variable configuration (`STRIPE_SECRET_KEY`).
   - Step 3: Verify successful transaction and health-check execution on canary container.
   - Step 4: Revoke the superseded Restricted API Key in Stripe Dashboard or via CLI after a 24-hour overlap grace period.
2. **Atomic Ingestion:**
   - Secrets must be injected into container environments via secure environment managers (e.g. Google Cloud Run Secret Manager or protected env store), never committed to git repositories or written to unversioned plaintext files.
