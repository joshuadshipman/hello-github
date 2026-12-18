### BLOCK 1: core_state_machine.js

```javascript
/**
 * AgentAngel.io — Core State Machine
 * Centralized front-end state manager for user intake lifecycle.
 * Framework-agnostic Vanilla JS (embeddable in React Context via adapter).
 */

// ---------------------------------------------------------------------------
// 1. STATE ENUM & DISPATCH LIFECYCLE
// ---------------------------------------------------------------------------
const DispatchState = Object.freeze({
  IDLE: 'IDLE',
  PROCESSING: 'PROCESSING',
  DISPATCHED: 'DISPATCHED',
  LOGGED: 'LOGGED',
  ERROR: 'ERROR',
});

const VALID_TRANSITIONS = Object.freeze({
  IDLE: ['PROCESSING'],
  PROCESSING: ['DISPATCHED', 'ERROR'],
  DISPATCHED: ['LOGGED', 'ERROR'],
  LOGGED: ['IDLE'],
  ERROR: ['IDLE'],
});

// ---------------------------------------------------------------------------
// 2. 10-TIER URGENCY CATEGORIZATION
// Higher tier == higher urgency. Keyword-driven routing.
// ---------------------------------------------------------------------------
const URGENCY_MATRIX = [
  { tier: 10, label: 'CRITICAL_LIFE_SAFETY', route: 'EMERGENCY_QUEUE',   keywords: ['emergency', 'fire', 'injury', 'gas leak', 'flood', 'danger'] },
  { tier: 9,  label: 'SECURITY_BREACH',       route: 'SECURITY_QUEUE',    keywords: ['hacked', 'breach', 'unauthorized', 'fraud', 'stolen'] },
  { tier: 8,  label: 'SYSTEM_OUTAGE',         route: 'INFRA_QUEUE',       keywords: ['down', 'outage', 'offline', 'crash', 'unresponsive'] },
  { tier: 7,  label: 'DATA_LOSS',             route: 'RECOVERY_QUEUE',    keywords: ['lost data', 'deleted', 'corrupt', 'missing files'] },
  { tier: 6,  label: 'PAYMENT_FAILURE',       route: 'BILLING_QUEUE',     keywords: ['payment', 'charged', 'refund', 'billing', 'invoice'] },
  { tier: 5,  label: 'ACCESS_LOCKOUT',        route: 'ACCESS_QUEUE',      keywords: ['locked out', 'cant login', 'password', 'access denied'] },
  { tier: 4,  label: 'FUNCTIONAL_DEFECT',     route: 'ENGINEERING_QUEUE', keywords: ['bug', 'error', 'broken', 'not working', 'glitch'] },
  { tier: 3,  label: 'PERFORMANCE',           route: 'PERFORMANCE_QUEUE', keywords: ['slow', 'lag', 'timeout', 'delay'] },
  { tier: 2,  label: 'FEATURE_REQUEST',       route: 'PRODUCT_QUEUE',     keywords: ['feature', 'request', 'suggestion', 'improve'] },
  { tier: 1,  label: 'GENERAL_INQUIRY',       route: 'GENERAL_QUEUE',     keywords: ['question', 'how do i', 'info', 'help'] },
];

const DEFAULT_TIER = { tier: 1, label: 'GENERAL_INQUIRY', route: 'GENERAL_QUEUE', keywords: [] };

function categorizeUrgency(issueText = '') {
  const normalized = issueText.toLowerCase();
  for (const entry of URGENCY_MATRIX) {
    if (entry.keywords.some((kw) => normalized.includes(kw))) {
      return { tier: entry.tier, label: entry.label, route: entry.route };
    }
  }
  return { tier: DEFAULT_TIER.tier, label: DEFAULT_TIER.label, route: DEFAULT_TIER.route };
}

// ---------------------------------------------------------------------------
// 3. INTAKE DATA PARSER & VALIDATION
// ---------------------------------------------------------------------------
function parseIntake(raw = {}) {
  const clean = (v) => (typeof v === 'string' ? v.trim() : '');
  const fullName = clean(raw.fullName);
  const phone = clean(raw.phone).replace(/[^\d+]/g, '');
  const email = clean(raw.email).toLowerCase();
  const issue = clean(raw.issue);

  const errors = [];
  if (!fullName) errors.push('fullName_required');
  if (!/^\+?\d{7,15}$/.test(phone)) errors.push('phone_invalid');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('email_invalid');
  if (!issue) errors.push('issue_required');

  return {
    valid: errors.length === 0,
    errors,
    data: { fullName, phone, email, issue },
  };
}

// ---------------------------------------------------------------------------
// 4. TELEMETRY HOOK STUB (Telegram Webhook Connector)
// ---------------------------------------------------------------------------
async function telemetryDispatch(payload) {
  // NOTE: Endpoint proxied through Vercel serverless fn (never expose bot token client-side).
  const TELEMETRY_ENDPOINT = '/api/telegram-webhook';
  try {
    const res = await fetch(TELEMETRY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Telemetry HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    // Fail-safe: bubble to state machine ERROR transition.
    return { ok: false, error: err.message };
  }
}

// ---------------------------------------------------------------------------
// 5. CORE STATE MACHINE
// ---------------------------------------------------------------------------
class CoreStateMachine {
  constructor() {
    this.state = DispatchState.IDLE;
    this.record = null;
    this.subscribers = new Set();
  }

  subscribe(fn) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  _emit() {
    for (const fn of this.subscribers) fn({ state: this.state, record: this.record });
  }

  _transition(next) {
    const allowed = VALID_TRANSITIONS[this.state] || [];
    if (!allowed.includes(next)) {
      throw new Error(`Illegal transition ${this.state} -> ${next}`);
    }
    this.state = next;
    this._emit();
  }

  /**
   * Full lifecycle orchestration for a single intake.
   */
  async submitIntake(rawFormData) {
    // Step 1: Parse & validate
    const parsed = parseIntake(rawFormData);
    if (!parsed.valid) {
      this.record = { errors: parsed.errors };
      this._transition(DispatchState.ERROR);
      return { ok: false, errors: parsed.errors };
    }

    // Step 2: IDLE -> PROCESSING
    this._transition(DispatchState.PROCESSING);

    // Step 3: Categorize urgency
    const urgency = categorizeUrgency(parsed.data.issue);
    this.record = {
      id: `ANGL-${Date.now().toString(36).toUpperCase()}`,
      timestamp: new Date().toISOString(),
      ...parsed.data,
      ...urgency,
      status: DispatchState.PROCESSING,
    };
    this._emit();

    // Step 4: PROCESSING -> DISPATCHED (send to telemetry)
    const telemetryResult = await telemetryDispatch({
      id: this.record.id,
      route: urgency.route,
      tier: urgency.tier,
      label: urgency.label,
      contact: {
        name: this.record.fullName,
        phone: this.record.phone,
        email: this.record.email,
      },
      issue: this.record.issue,
      timestamp: this.record.timestamp,
    });

    if (!telemetryResult.ok) {
      this.record.status = DispatchState.ERROR;
      this._transition(DispatchState.ERROR);
      return { ok: false, error: telemetryResult.error };
    }

    this.record.status = DispatchState.DISPATCHED;
    this._transition(DispatchState.DISPATCHED);

    // Step 5: DISPATCHED -> LOGGED (immutable audit commit)
    this.record.loggedAt = new Date().toISOString();
    this.record.status = DispatchState.LOGGED;
    this._transition(DispatchState.LOGGED);

    return { ok: true, record: this.record };
  }

  reset() {
    this.record = null;
    if (this.state !== DispatchState.IDLE) this._transition(DispatchState.IDLE);
  }
}

// Singleton export — one authoritative state source for the portal.
const stateMachine = new CoreStateMachine();

export {
  stateMachine,
  CoreStateMachine,
  DispatchState,
  categorizeUrgency,
  parseIntake,
  telemetryDispatch,
  URGENCY_MATRIX,
};
```

### BLOCK 2: architecture_process.md

```markdown
# AgentAngel.io — Logic Core & Process Flow Architecture

## 1. Overview
The portal operates on a single authoritative state source (`core_state_machine.js`),
implemented as a singleton finite-state machine (FSM). The pre-generated HTML/CSS
layouts act strictly as **dumb view surfaces** — they hold zero business logic. All
lifecycle authority, validation, routing, and telemetry are centralized in the Logic Core.

---

## 2. Form → Core Transmission
1. Local HTML intake forms expose four canonical fields:
   `fullName`, `phone`, `email`, `issue`.
2. A thin **binding adapter** (attached at page init) intercepts the form `submit`
   event, calls `preventDefault()`, and serializes fields into a plain object.
3. The adapter invokes `stateMachine.submitIntake(rawFormData)`.
   No form ever calls `fetch` directly — the FSM is the sole egress authority.
4. View components subscribe via `stateMachine.subscribe(cb)` to render state
   transitions (spinners, confirmation, error banners) reactively.

---

## 3. Lifecycle Coordination
The FSM enforces a strict, guarded transition graph:

```
IDLE → PROCESSING → DISPATCHED → LOGGED → IDLE
             �“        �“
           ERROR ←────
```

**Event sequence per intake:**
1. **Parse & Validate** — `parseIntake()` normalizes phone/email, enforces schema.
   Failure short-circuits to `ERROR`.
2. **IDLE → PROCESSING** — record allocated with unique `ANGL-{base36}` ID + ISO timestamp.
3. **Urgency Categorization** — `categorizeUrgency()` scans the issue text against the
   10-tier keyword matrix (Tier 10 = life-safety … Tier 1 = general), assigning a
   `route` queue. First match wins by descending urgency.
4. **PROCESSING → DISPATCHED** — payload transmitted via `telemetryDispatch()` to the
   `/api/telegram-webhook` server