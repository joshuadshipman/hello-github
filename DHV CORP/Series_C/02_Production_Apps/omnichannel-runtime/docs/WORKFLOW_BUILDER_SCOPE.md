# Visual Workflow Builder — Product Scope Specification (OMNI-WFB-004)

**Document Identifier:** `DHV-SPEC-2026-OMNI-WFB-004`  
**Canonical SOT Location:** `C:/Users/17549/antigravity/DHV CORP/Series_C/02_Production_Apps/omnichannel-runtime/docs/WORKFLOW_BUILDER_SCOPE.md`  
**Runtime Mirror:** `RT/docs/WORKFLOW_BUILDER_SCOPE.md`  
**Governing Authority:** Law T0.1 (Truth & Mandatory Proof), Law T1.1 (Four Gates), Law T4.2 (Brand Law & Tokens), Texas Insurance Code §4101  
**Decision Baseline:** Decision Record `OMNI-DEC-012` (`D-012: P1/P2 Product Scope, Email Provider, and External API Terms`)  
**Status:** APPROVED PRODUCT SPECIFICATION — READY FOR IMPLEMENTATION

---

## Decision

This specification derives directly from executive decision record **OMNI-DEC-012** (`D-012`) recorded in `DHV CORP/Series_C/02_Production_Apps/agentangel-io/docs/omnichannel/DECISION_LOG.md`:

> **Decision Record D-012 Summary:**  
> - **Item:** Visual Workflow Builder (Queue Item `OMNI-WFB-004`)  
> - **Question:** Which product capabilities are in scope and when: visual workflow builder, mobile chat SDK, WhatsApp, a live email provider, public availability and pricing of the external Guardian API?  
> - **Ruling:** The external Guardian API is the primary core differentiator for enterprise pilot deployments. Rather than building a sprawling, unconstrained workflow canvas (such as Zapier or Voiceflow clones), the **Visual Workflow Builder is strictly scoped as a customer-facing, constrained visual DAG editor**. It serves tenant administrators who must inspect, visualize, and safely customize localized business parameters without compromising core deterministic execution, legal compliance boundaries, or schema immutability.

### Operational Relationship to Prior Foundations:
1. **OMNI-FND-033 (`workflow_definition.schema.json`)**: Establishes the canonical JSON schema for steps, field collections, transitions, and completion actions.
2. **OMNI-WFB-001 (`workflow_lint.js`)**: Provides mechanical AST-grade linting, unreachable node detection, and dead-end validation.
3. **OMNI-WFB-002 (`workflow_sim.js`)**: Provides a deterministic dry-run execution engine simulating field inputs and path traversals.
4. **OMNI-WFB-003 (`publish_guard.js`)**: Enforces cryptographic hash immutability (`WORKFLOW_HASH_MISMATCH` protection). Published agent workflows are strictly immutable; any mutation through the Visual Builder automatically creates a new `DRAFT` revision.

---

## Users

The Visual Workflow Builder serves three distinct operational personas across tenant and administrative boundaries:

### 1. Tenant Administrator / Business Owner (Primary External Persona)
- **Profile:** Non-technical SMB business owners, plumbing/HVAC contractors, roofing company dispatchers, medical clinic managers, and legal office administrators.
- **Goals:**
  - Visualize the conversational intake tree as an intuitive visual graph.
  - Adjust business hours, after-hours emergency escalation routing, and holiday calendars.
  - Customize prompt phrasing for greeting and closing steps.
  - Add or disable optional trade-specific intake fields (e.g., "gate code", "unit/apartment number", "preferred callback window").
- **Constraints:** Must never be required to write JSON or understand state machine theory. The UI prevents syntax errors through form controls and constrained drop-downs.

### 2. Operations & Customer Support Specialist (Internal DHV / Hermes Persona)
- **Profile:** Technical customer success engineers and Tier-2 telephony operations specialists supporting tenant onboarding and live pilot support.
- **Goals:**
  - Review topology health, inspect step transitions, and diagnose customer-reported routing issues.
  - Execute live simulation passes using the built-in simulator engine (`workflow_sim.js`) to verify step completion and missing field calculations before deployment.
- **Permissions:** Role `OPERATOR` or `ANALYST` with tenant-scoped view and simulate privileges.

### 3. Compliance & Risk Auditor (Legal & Carrier Oversight Persona)
- **Profile:** Legal counsel, carrier intake managers, and insurance compliance reviewers overseeing Texas Insurance Code §4101 adherence.
- **Goals:**
  - Verify that mandatory statutory disclaimers (e.g., AI persona disclosure, recorded line notices, non-adjudication preliminary intake stamps) remain active and anchored to unskippable entry nodes.
  - Audit historical change diffs between workflow versions.

---

## Editable subset

To preserve operational safety and eliminate conversational failure modes, tenant users are permitted to modify only a strictly defined subset of the workflow schema. Structural graph modifications are constrained to prevent broken state machines.

### 1. Permitted Tenant-Editable Fields
| Schema Property | Editable Elements | Validation & Safety Rules |
|---|---|---|
| **Step Metadata** | `step.title`, `step.description` | Sanitized text (max 250 chars). Display-only; does not alter state machine keys. |
| **Prompt Phrasing** | `step.prompt_key` parameters | Editable template parameters (greeting phrasing, business name, operating hours). Prompts must pass prompt safety linters. |
| **Field Collection** | `field_collect[].confirm` | Toggle confirmation requirement (`confirm: true/false`). Required fields from core templates cannot be deleted. |
| **Optional Fields** | `step.collects` (Optional additions) | Permitted to append custom non-core fields from a pre-approved dictionary (e.g., `gate_code`, `cross_street`, `email_secondary`). |
| **Escalation Targets** | `step.escalate_if[].target` | Destination phone numbers for emergency transfers (e.g., on-call technician DID, primary dispatch line). Verified against E.164 phone regex. |
| **Schedule Overrides** | `step.business_hours` | Operating days, start/end hours, timezone selector, and holiday closures. |

### 2. Immutable Platform-Protected Core (Non-Editable by Tenants)
1. **Core State Graph Topology:** Step IDs (`start_step`, step dictionary keys) and default next step transitions cannot be arbitrarily disconnected. Nodes cannot be deleted if doing so leaves orphaned branches or creates circular cycles.
2. **Statutory Legal Disclosures:** Disclosures required under Texas Insurance Code §4101 (AI voice disclosure, recorded line notice, preliminary non-adjudication status) are permanently pinned as read-only entry invariants.
3. **Guardian Policy Evaluators:** Pre-execution and post-turn compliance guards (`workflow_deviation.js`, `pii_redact.js`, `profanity_filter.js`) are system-level hooks and cannot be bypassed or removed.
4. **Published Version Immutability:** Once an agent version is marked `PUBLISHED`, its workflow definition is permanently frozen by `publish_guard.js`. Saving modifications in the visual editor automatically forks a new `DRAFT` version with an incremented version integer (`version: N + 1`).

---

## Hosting

The Visual Workflow Builder is designed for high availability, zero latency, and strict zero-CDN compliance.

### 1. Delivery Architecture & UI Engine
- **Hosting Surface:** Served directly as an administrative sub-route within the tenant console:
  - Production URL: `https://agentangel.io/console/workflows/builder`
  - Internal Runtime Mount: Hosted via Express static mount in `omnichannel-runtime` at `/console/workflows/builder`
- **Zero-CDN Architecture:**  
  In strict accordance with estate security protocols and Law T3.17, the visual builder employs **zero external CDNs**. No runtime scripts, styles, or fonts are retrieved from third-party networks (e.g., unpkg, cdnjs, Google Fonts, or Cloudflare CDN).
- **Rendering Technology:**  
  - **Vanilla SVG & HTML5 Canvas:** Graph rendering (nodes, transition edges, directional arrows, and zoom/pan canvas) is implemented entirely with native browser SVG and HTML5 Canvas APIs.
  - **Zero Heavy Framework Bloat:** Implemented using lightweight vanilla ES modules (<120 KB total gzipped bundle size).
  - **Fast Initial Paint:** TTFB < 150ms from local Cloud Run or Vercel Edge caching.

### 2. DHV Brand System & Light Theme Tokens
The interface strictly adheres to DHV Brand Law **T4.2** and Light Surface Law **T4.2a** (`--bg: #EEF0F4`, `--panel: #FFFFFF`). Dark themes are prohibited on public and tenant-facing surfaces.

| Token Name | Hex Value | UI Application |
|---|---|---|
| `--bg-canvas` | `#EEF0F4` | Infinite grid workspace background, canvas neutral backdrop |
| `--panel-surface` | `#FFFFFF` | Node cards, inspector side-panels, modal dialogs, toolbar surface |
| `--brand-sapphire` | `#3B82F6` | Active nodes, selected transition lines, primary CTA buttons, zoom indicators |
| `--brand-navy` | `#172554` | Typography headers, node title bars, connecting edge strokes, high-contrast borders |
| `--border-platinum`| `#E5E7EB` | Subtle node borders, grid pattern guidelines, panel dividers |
| `--status-success` | `#10B981` | Completed steps, verified field badges, valid lint indicators |
| `--status-warning` | `#F59E0B` | Unconfirmed fields, optional branches, draft version badges |
| `--status-danger`  | `#EF4444` | Escalation nodes, dead-end validation errors, missing required fields |

---

## Authentication

Security and multi-tenant isolation are enforced at every communication layer:

### 1. Credential Management & Token Hygiene
- **In-Memory Credential Store:** All API access tokens and administrative session keys are held strictly in browser JavaScript runtime memory (or ephemeral session closures). Storing tokens in `localStorage`, `sessionStorage`, or unencrypted cookies is strictly prohibited under estate security architecture.
- **Authentication Header:** Requests to the runtime workflow APIs must provide standard authorization headers:
  ```http
  Authorization: Bearer <JWT_TENANT_TOKEN>
  X-Tenant-ID: <TENANT_UUID>
  ```

### 2. Multi-Tenant Isolation & RBAC
- **Tenant Scope Guard:** Every read, simulate, and draft mutation request passes through `tenant_context.js` and `scope_guard.js`. Tenant UUIDs are extracted from verified cryptographic JWT claims and checked against route parameters. Cross-tenant access attempts immediately trigger a security audit log event and return HTTP 403 Forbidden.
- **Role-Based Access Control (RBAC):**
  - `OWNER` / `ADMIN`: Full authority to view, edit draft, simulate, and publish new workflow versions.
  - `OPERATOR` / `ANALYST`: Authority to view workflow graphs and execute simulations; mutation endpoints are blocked.
  - `VIEWER`: Read-only visual inspection of the active published topology.

### 3. Content Security Policy (CSP) & Defense-in-Depth
- Enforces strict HTTP response headers configured via `src/server/security_headers.js`:
  ```http
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none';
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  ```

---

## Out of scope

To prevent scope creep, maintain sub-800ms conversational performance, and honor decision `OMNI-DEC-012`, the following features are explicitly declared **OUT OF SCOPE** for this release:

1. **Unconstrained Free-Form Node Creation:** Users cannot author arbitrary execution steps, write free-form JavaScript/Python logic, or embed custom HTTP endpoints directly inside the canvas.
2. **In-Place Mutation of Published Workflows:** Modifying a live, running workflow version is strictly forbidden. All edits produce a new version in `DRAFT` status that must pass automated linting and simulation before publication.
3. **Raw JSON / Schema Code Editors:** The customer-facing visual builder does not expose raw JSON editing tabs to tenant users. Raw schema authoring remains an engineering capability governed by git repositories.
4. **Third-Party Marketplace Connectors:** Visual drag-and-drop connectors for third-party platforms (e.g., Salesforce, HubSpot, Zapier) are out of scope. Third-party integrations are mediated exclusively through certified, signed webhook adapters (`OMNI-ACT-029` / `OMNI-ACT-030`).
5. **Multi-Agent Conversational Choreography:** The builder governs deterministic, single-agent intake workflows. Dynamic multi-agent conversational handoffs and autonomous swarm routing are handled by runtime core orchestrators, not visual tenant templates.
6. **Dark Mode UI Themes:** Dark theme stylesheets are explicitly prohibited under Law T4.2a.
