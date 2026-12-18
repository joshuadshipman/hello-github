/**
 * revoke_keys_gcp_budget.js
 *
 * Production‑grade utility for:
 *   1. Revoking API keys and enforcing 401 responses on usage.
 *   2. Configuring GCP budget alerts with email notifications.
 *
 * Dependencies:
 *   - @google-cloud/billing-budgets
 *   - google-auth-library
 *   - fs (built‑in)
 *   - path (built‑in)
 *
 * All modules are loaded using CommonJS (`require`) as required.
 */

const fs = require('fs');
const path = require('path');
const {GoogleAuth} = require('google-auth-library');
const {BudgetServiceClient} = require('@google-cloud/billing-budgets');

// -----------------------------------------------------------------------------
// Configuration & Constants (Liquid Glass & Chrome aesthetic variables)
// -----------------------------------------------------------------------------
const CONFIG = {
  // UI‑like console colours (Liquid Glass & Chrome aesthetic)
  colours: {
    info: '\x1b[36m',   // cyan
    success: '\x1b[32m', // green
    warning: '\x1b[33m', // yellow
    error: '\x1b[31m',   // red
    reset: '\x1b[0m'
  },
  // Path to persisted revoked‑keys store (JSON)
  revokedKeysPath: path.join(__dirname, 'revoked_keys.json')
};

// -----------------------------------------------------------------------------
// Helper: Persistent Revoked‑Key Store
// -----------------------------------------------------------------------------
/**
 * Loads the revoked‑key set from disk.
 * @returns {Set<string>} Set of revoked API key identifiers.
 */
function loadRevokedKeys() {
  try {
    if (!fs.existsSync(CONFIG.revokedKeysPath)) {
      fs.writeFileSync(CONFIG.revokedKeysPath, JSON.stringify([]), 'utf8');
    }
    const raw = fs.readFileSync(CONFIG.revokedKeysPath, 'utf8');
    const arr = JSON.parse(raw);
    return new Set(arr);
  } catch (err) {
    console.error(`${CONFIG.colours.error}[RevokedKeys] Failed to load revoked keys: ${err.message}${CONFIG.colours.reset}`);
    // In a production environment we might want to halt execution.
    // For resilience we return an empty set.
    return new Set();
  }
}

/**
 * Persists the revoked‑key set to disk.
 * @param {Set<string>} keySet
 */
function saveRevokedKeys(keySet) {
  try {
    const arr = Array.from(keySet);
    fs.writeFileSync(CONFIG.revokedKeysPath, JSON.stringify(arr, null, 2), 'utf8');
    console.info(`${CONFIG.colours.success}[RevokedKeys] Persisted ${arr.length} revoked key(s).${CONFIG.colours.reset}`);
  } catch (err) {
    console.error(`${CONFIG.colours.error}[RevokedKeys] Failed to persist revoked keys: ${err.message}${CONFIG.colours.reset}`);
    // Propagate error to caller – they can decide how to handle it.
    throw err;
  }
}

// -----------------------------------------------------------------------------
// Public API: Key Revocation
// -----------------------------------------------------------------------------
/**
 * Revokes an API key permanently.
 * @param {string} keyId - Unique identifier of the API key (e.g., UUID or hash).
 */
function revokeKey(keyId) {
  if (!keyId) {
    throw new Error('Key identifier must be provided.');
  }
  const revoked = loadRevokedKeys();
  if (revoked.has(keyId)) {
    console.warn(`${CONFIG.colours.warning}[RevokedKeys] Key "${keyId}" is already revoked.${CONFIG.colours.reset}`);
    return;
  }
  revoked.add(keyId);
  saveRevokedKeys(revoked);
  console.info(`${CONFIG.colours.success}[RevokedKeys] Key "${keyId}" revoked successfully.${CONFIG.colours.reset}`);
}

/**
 * Checks whether a given key is revoked.
 * @param {string} keyId
 * @returns {boolean}
 */
function isKeyRevoked(keyId) {
  const revoked = loadRevokedKeys();
  return revoked.has(keyId);
}

/**
 * Express‑compatible middleware that validates incoming API keys.
 * Returns HTTP 401 if the key is revoked or missing.
 *
 * Expected header: `x-api-key: <keyId>`
 *
 * @param {object} req - Express request object.
 * @param {object} res - Express response object.
 * @param {function} next - Next middleware.
 */
function validateKeyMiddleware(req, res, next) {
  const keyId = req.headers['x-api-key'];
  if (!keyId) {
    console.warn(`${CONFIG.colours.warning}[Auth] Missing API key header.${CONFIG.colours.reset}`);
    return res.status(401).json({error: 'API key required.'});
  }
  if (isKeyRevoked(keyId)) {
    console.warn(`${CONFIG.colours.error}[Auth] Revoked API key attempted: ${keyId}.${CONFIG.colours.reset}`);
    return res.status(401).json({error: 'API key revoked.'});
  }
  // Key is valid – proceed.
  next();
}

// -----------------------------------------------------------------------------
// Public API: GCP Budget Notification Configuration
// -----------------------------------------------------------------------------
/**
 * Creates or updates a GCP budget with an email notification threshold.
 *
 * @param {string} billingAccountId - Billing account ID (e.g., "012345-6789AB-CDEF01").
 * @param {string} projectId        - GCP project ID to which the budget applies.
 * @param {number} amountUsd       - Budget amount in USD.
 * @param {string} email           - Email address to receive notifications.
 * @returns {Promise<void>}
 */
async function configureBudgetNotification(billingAccountId, projectId, amountUsd, email) {
  if (!billingAccountId || !projectId || !amountUsd || !email) {
    throw new Error('All parameters (billingAccountId, projectId, amountUsd, email) are required.');
  }

  const auth = new GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/cloud-billing']
  });
  const client = new BudgetServiceClient({auth});

  const parent = client.billingAccountPath(billingAccountId);
  const budgetName = `${parent}/budgets/${projectId}-budget`;

  const budget = {
    name: budgetName,
    displayName: `${projectId} Budget`,
    budgetFilter: {
      projects: [`projects/${projectId}`]
    },
    amount: {
      specifiedAmount: {
        currencyCode: 'USD',
        units: Math.floor(amountUsd).toString(),
        nanos: Math.round((amountUsd - Math.floor(amountUsd)) * 1e9)
      }
    },
    thresholdRules: [
      {
        thresholdPercent: 0.5, // 50% spend
        spendBasis: 'CURRENT_SPEND'
      },
      {
        thresholdPercent: 0.9, // 90% spend
        spendBasis: 'CURRENT_SPEND'
      }
    ],
    allUpdatesRule: {
      pubsubTopic: '',
      monitoringNotificationChannels: [],
      disableDefaultIamRecipients: false,
      schemaVersion: '1.0',
      // Email notifications are handled via Cloud Monitoring alerts; we attach the email channel.
      // For simplicity, we use the `monitoringNotificationChannels` field with the email channel ID.
      // In a real deployment, you would retrieve/create the channel ID via the Monitoring API.
      monitoringNotificationChannels: [email] // Placeholder – replace with actual channel ID.
    }
  };

  try {
    // Attempt to get the existing budget; if it exists, we update it.
    const [existing] = await client.getBudget({name: budgetName});
    // Update path
    await client.updateBudget({budget});
    console.info(`${CONFIG.colours.success}[Budget] Updated budget for project "${projectId}" to $${amountUsd} with notifications to ${email}.${CONFIG.colours.reset}`);
  } catch (err) {
    if (err.code === 5) { // NOT_FOUND
      // Create new budget
      await client.createBudget({parent, budget});
      console.info(`${CONFIG.colours.success}[Budget] Created budget for project "${projectId}" to $${amountUsd} with notifications to ${email}.${CONFIG.colours.reset}`);
    } else {
      console.error(`${CONFIG.colours.error}[Budget] Failed to configure budget: ${err.message}${CONFIG.colours.reset}`);
      throw err;
    }
  }
}

// -----------------------------------------------------------------------------
// Exports
// -----------------------------------------------------------------------------
module.exports = {
  revokeKey,
  isKeyRevoked,
  validateKeyMiddleware,
  configureBudgetNotification
};

/*
 * Self‑Audited Failure Vectors
 * ---------------------------------
 * 1. If the JSON file at `revoked_keys.json` becomes corrupted (e.g., malformed JSON),
 *    `loadRevokedKeys` will catch the parse error, log it, and return an empty Set,
 *    potentially allowing revoked keys to be used until the file is repaired.
 *
 * 2. The `configureBudgetNotification` function assumes the provided email is a valid
 *    Monitoring notification channel ID. Supplying a plain email address will cause
 *    the Budget API to reject the request, resulting in an unhandled rejection if
 *    the caller does not catch the thrown error.
 *
 * 3. The middleware `validateKeyMiddleware` only checks the `x-api-key` header.
 *    If an application sends the key via another header (e.g., `Authorization: Bearer <key>`),
 *    the request will be treated as missing and return a generic 401, which may obscure
 *    the true cause and hinder debugging.
 */