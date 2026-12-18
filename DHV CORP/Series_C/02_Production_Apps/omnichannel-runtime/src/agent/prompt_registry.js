'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { OmniError } = require('../contracts/errors');

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

// Non-LLM deterministic signal routing table consumed by Jarvis/JEV.
// Maps internal failure reasons to canonical, stable signal names so
// downstream automation can branch on a fixed vocabulary instead of
// parsing human-readable error strings.
const JEV_SIGNAL_ROUTES = Object.freeze({
  PROMPT_NOT_FOUND: 'JEV_SIGNAL_PROMPT_MISSING',
  MANIFEST_NOT_FOUND: 'JEV_SIGNAL_MANIFEST_MISSING',
  VERSION_NOT_FOUND: 'JEV_SIGNAL_VERSION_GAP',
  LOCALE_MISSING: 'JEV_SIGNAL_LOCALE_GAP',
  FILE_MISSING: 'JEV_SIGNAL_FILE_MISSING',
  SHA_MISMATCH: 'JEV_SIGNAL_INTEGRITY_BREACH'
});
const JEV_SIGNAL_OK = 'JEV_SIGNAL_OK';
const JEV_SIGNAL_UNKNOWN = 'JEV_SIGNAL_UNKNOWN';

function routeSignal(reason) {
  if (!reason) return JEV_SIGNAL_OK;
  return JEV_SIGNAL_ROUTES[reason] || JEV_SIGNAL_UNKNOWN;
}

/**
 * Creates a file-based and in-memory versioned prompt registry with interpolation.
 *
 * Invariants & Capabilities:
 * 1. Serves prompts by id, version and locale with cryptographic SHA-256 hash verification.
 * 2. Missing locale in direct get() is a hard error (no silent English fallback: LOCALE_MISSING).
 * 3. render(key, locale, version, vars) interpolates {{var}} placeholders.
 * 4. Missing required variable in render() throws VALIDATION_FAILED naming missing_vars.
 * 5. render() locale fallback: falls back to 'en' when requested locale template is absent.
 * 6. Concurrency: multiple simultaneous renders with distinct vars do not mutate cached templates.
 * 7. Deep-freeze all registered templates and return objects.
 * 8. Zero environment variable reads, zero console statements.
 * 9. (Pass 7) onTelemetry(listener) exposes a deterministic, synchronous cross-module
 *    telemetry contract: every get/render/register call emits a frozen event carrying
 *    a non-LLM JEV_SIGNAL_* code derived from a fixed routing table (routeSignal()).
 *    Listener exceptions are isolated and never affect registry behavior.
 * 10. (Pass 7) localeParity(promptId, locales) deterministically reports EN/ES
 *     coverage gaps per version without reading or invoking any LLM.
 *
 * @param {{ dir?: string }} [opts]
 * @returns {object} PromptRegistry
 */
function createPromptRegistry(opts = {}) {
  const baseDir = opts.dir ? path.resolve(opts.dir) : path.resolve(__dirname, '../../prompts');

  // In-memory registered templates store: key -> Map(version -> Map(locale -> { template, version, locale }))
  const inMemoryStore = new Map();

  // Cross-module telemetry: deterministic, synchronous listener set.
  const telemetryListeners = new Set();

  function emitTelemetry(op, promptId, version, locale, ok, reason) {
    const event = Object.freeze({
      ts: new Date().toISOString(),
      op,
      prompt_id: promptId === undefined ? null : promptId,
      version: version === undefined ? null : version,
      locale: locale === undefined ? null : locale,
      ok: !!ok,
      reason: reason || null,
      signal: routeSignal(ok ? null : reason)
    });
    for (const listener of telemetryListeners) {
      try {
        listener(event);
      } catch (_) {
        // Listener failures must never affect registry behavior or other listeners.
      }
    }
    return event;
  }

  function loadManifest(promptId) {
    const promptDir = path.join(baseDir, promptId);
    if (!fs.existsSync(promptDir)) {
      const err = new OmniError('NOT_FOUND', `Prompt not found: ${promptId}`);
      err.details = { promptId, reason: 'PROMPT_NOT_FOUND' };
      throw err;
    }
    const manifestPath = path.join(promptDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      const err = new OmniError('NOT_FOUND', `Manifest not found for prompt: ${promptId}`);
      err.details = { promptId, reason: 'MANIFEST_NOT_FOUND' };
      throw err;
    }
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : (parsed.versions || []);
  }

  function getFromDisk(promptId, version, locale) {
    const versions = loadManifest(promptId);
    const entry = versions.find(
      (v) => v.prompt_id === promptId && v.version === version && v.locale === locale
    );

    if (!entry) {
      const hasVersion = versions.some((v) => v.prompt_id === promptId && v.version === version);
      const err = new OmniError(
        'NOT_FOUND',
        hasVersion
          ? `Locale '${locale}' missing for prompt '${promptId}' v${version} (no silent English fallback)`
          : `Prompt '${promptId}' v${version} with locale '${locale}' not found`
      );
      err.details = { promptId, version, locale, reason: hasVersion ? 'LOCALE_MISSING' : 'VERSION_NOT_FOUND' };
      throw err;
    }

    const filePath = path.join(baseDir, promptId, `v${version}.${locale}.md`);
    if (!fs.existsSync(filePath)) {
      const err = new OmniError('NOT_FOUND', `Prompt content file missing at ${filePath}`);
      err.details = { promptId, version, locale, path: filePath, reason: 'FILE_MISSING' };
      throw err;
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const digest = sha256(content);
    if (digest !== entry.content_sha256) {
      const err = new OmniError(
        'VALIDATION_FAILED',
        `Content SHA-256 mismatch for ${promptId} v${version} (${locale}): expected ${entry.content_sha256}, got ${digest}`
      );
      err.details = {
        promptId,
        version,
        locale,
        expectedSha: entry.content_sha256,
        actualSha: digest,
        reason: 'SHA_MISMATCH'
      };
      throw err;
    }

    return Object.freeze({
      text: content,
      prompt_id: entry.prompt_id,
      version: entry.version,
      content_sha256: digest,
      locale: entry.locale,
      status: entry.status,
      created_at: entry.created_at
    });
  }

  const registry = {
    onTelemetry(listener) {
      if (typeof listener !== 'function') {
        throw new OmniError('VALIDATION_FAILED', 'telemetry listener must be a function');
      }
      telemetryListeners.add(listener);
      return () => telemetryListeners.delete(listener);
    },

    get(promptId, version, locale) {
      if (!promptId || typeof promptId !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'promptId must be a non-empty string');
      }
      if (!version || (typeof version !== 'number' && typeof version !== 'string')) {
        throw new OmniError('VALIDATION_FAILED', 'version must be a positive integer');
      }
      const numVersion = Number(version);
      if (!Number.isInteger(numVersion) || numVersion < 1) {
        throw new OmniError('VALIDATION_FAILED', 'version must be a positive integer');
      }
      if (!locale || typeof locale !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'locale must be a string');
      }

      try {
        // Check in-memory store first
        if (inMemoryStore.has(promptId)) {
          const versionMap = inMemoryStore.get(promptId);
          if (versionMap.has(numVersion)) {
            const localeMap = versionMap.get(numVersion);
            if (localeMap.has(locale)) {
              const memEntry = localeMap.get(locale);
              const result = Object.freeze({
                text: memEntry.template,
                prompt_id: promptId,
                version: numVersion,
                content_sha256: sha256(memEntry.template),
                locale,
                status: 'PUBLISHED',
                created_at: memEntry.created_at
              });
              emitTelemetry('get', promptId, numVersion, locale, true, null);
              return result;
            }
            // Locale missing for this version
            const err = new OmniError(
              'NOT_FOUND',
              `Locale '${locale}' missing for prompt '${promptId}' v${numVersion} (no silent English fallback)`
            );
            err.details = { promptId, version: numVersion, locale, reason: 'LOCALE_MISSING' };
            throw err;
          }
        }

        // Fall back to file-based prompts
        const result = getFromDisk(promptId, numVersion, locale);
        emitTelemetry('get', promptId, numVersion, locale, true, null);
        return result;
      } catch (err) {
        const reason = (err && err.details && err.details.reason) || null;
        emitTelemetry('get', promptId, numVersion, locale, false, reason);
        throw err;
      }
    },

    latestPublished(promptId, locale) {
      if (!promptId || typeof promptId !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'promptId must be a non-empty string');
      }
      if (!locale || typeof locale !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'locale must be a string');
      }

      // Check in-memory first
      if (inMemoryStore.has(promptId)) {
        const versionMap = inMemoryStore.get(promptId);
        const versions = Array.from(versionMap.keys())
          .filter((v) => versionMap.get(v).has(locale))
          .sort((a, b) => b - a);

        if (versions.length > 0) {
          return this.get(promptId, versions[0], locale);
        }
      }

      // Fall back to disk
      const versions = loadManifest(promptId);
      const matching = versions.filter(
        (v) => v.prompt_id === promptId && v.locale === locale && v.status === 'PUBLISHED'
      );

      if (!matching.length) {
        const hasPrompt = versions.some((v) => v.prompt_id === promptId);
        const err = new OmniError(
          'NOT_FOUND',
          hasPrompt
            ? `No published version found for prompt '${promptId}' in locale '${locale}' (no silent English fallback)`
            : `Prompt '${promptId}' not found`
        );
        err.details = { promptId, locale, reason: hasPrompt ? 'LOCALE_MISSING' : 'PROMPT_NOT_FOUND' };
        throw err;
      }

      matching.sort((a, b) => b.version - a.version);
      const latest = matching[0];
      return this.get(promptId, latest.version, locale);
    },

    register(key, version, locale, template) {
      if (!key || typeof key !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'key must be a non-empty string');
      }
      const numVersion = Number(version);
      if (!Number.isInteger(numVersion) || numVersion < 1) {
        throw new OmniError('VALIDATION_FAILED', 'version must be a positive integer');
      }
      if (!locale || typeof locale !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'locale must be a string');
      }
      if (typeof template !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'template must be a string');
      }

      if (!inMemoryStore.has(key)) {
        inMemoryStore.set(key, new Map());
      }
      const versionMap = inMemoryStore.get(key);
      if (!versionMap.has(numVersion)) {
        versionMap.set(numVersion, new Map());
      }
      const localeMap = versionMap.get(numVersion);

      const entry = Object.freeze({
        key,
        version: numVersion,
        locale,
        template: Object.freeze(template),
        created_at: new Date().toISOString()
      });

      localeMap.set(locale, entry);
      emitTelemetry('register', key, numVersion, locale, true, null);
      return entry;
    },

    listVersions(key) {
      if (!key || typeof key !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'key must be a non-empty string');
      }

      const versionSet = new Set();

      // Check in-memory store
      if (inMemoryStore.has(key)) {
        for (const v of inMemoryStore.get(key).keys()) {
          versionSet.add(v);
        }
      }

      // Check disk manifest
      try {
        const versions = loadManifest(key);
        for (const v of versions) {
          if (v.version) versionSet.add(v.version);
        }
      } catch (_) {}

      return Object.freeze(Array.from(versionSet).sort((a, b) => a - b));
    },

    render(key, locale, version, vars = {}) {
      if (!key || typeof key !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'key must be a non-empty string');
      }
      const requestedLocale = locale && typeof locale === 'string' ? locale.toLowerCase() : 'en';

      // 1. Resolve version
      let targetVersion = version ? Number(version) : null;
      if (!targetVersion) {
        const versions = this.listVersions(key);
        if (versions.length === 0) {
          const err = new OmniError('NOT_FOUND', `No versions found for prompt '${key}'`);
          err.details = { key, reason: 'PROMPT_NOT_FOUND' };
          emitTelemetry('render', key, null, requestedLocale, false, 'PROMPT_NOT_FOUND');
          throw err;
        }
        targetVersion = versions[versions.length - 1]; // latest
      }

      // 2. Resolve template with locale fallback (requestedLocale -> 'en')
      let templateText = null;
      let localeUsed = requestedLocale;

      // Try requested locale first
      try {
        const item = this.get(key, targetVersion, requestedLocale);
        templateText = item.text;
        localeUsed = requestedLocale;
      } catch (err) {
        // If requested locale missing and not already 'en', attempt fallback to 'en'
        if (requestedLocale !== 'en') {
          try {
            const fallbackItem = this.get(key, targetVersion, 'en');
            templateText = fallbackItem.text;
            localeUsed = 'en';
          } catch (_) {}
        }

        if (!templateText) {
          const reason = (err && err.details && err.details.reason) || null;
          emitTelemetry('render', key, targetVersion, requestedLocale, false, reason);
          throw err;
        }
      }

      // 3. Scan for {{variable}} placeholders
      const placeholderRegex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
      const missingVars = [];
      const safeVars = vars && typeof vars === 'object' ? vars : {};

      let match;
      const seenPlaceholders = new Set();
      while ((match = placeholderRegex.exec(templateText)) !== null) {
        const varName = match[1];
        if (!seenPlaceholders.has(varName)) {
          seenPlaceholders.add(varName);
          if (safeVars[varName] === undefined || safeVars[varName] === null) {
            missingVars.push(varName);
          }
        }
      }

      if (missingVars.length > 0) {
        const err = new OmniError(
          'VALIDATION_FAILED',
          `Missing required variables for prompt template '${key}': ${missingVars.join(', ')}`
        );
        err.details = {
          key,
          version: targetVersion,
          locale: localeUsed,
          missing_vars: missingVars
        };
        emitTelemetry('render', key, targetVersion, localeUsed, false, 'VALIDATION_FAILED');
        throw err;
      }

      // 4. Perform variable interpolation (pure, non-mutating)
      const renderedText = templateText.replace(placeholderRegex, (_, varName) => {
        return String(safeVars[varName]);
      });

      emitTelemetry('render', key, targetVersion, localeUsed, true, null);
      return Object.freeze({
        text: renderedText,
        rendered_version: targetVersion,
        locale_used: localeUsed
      });
    },

    list() {
      if (!fs.existsSync(baseDir)) return [];
      const entries = [];
      const promptFolders = fs.readdirSync(baseDir, { withFileTypes: true });
      for (const dirent of promptFolders) {
        if (!dirent.isDirectory()) continue;
        const manifestFile = path.join(baseDir, dirent.name, 'manifest.json');
        if (!fs.existsSync(manifestFile)) continue;
        try {
          const parsed = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
          const list = Array.isArray(parsed) ? parsed : (parsed.versions || []);
          for (const item of list) {
            entries.push({
              prompt_id: item.prompt_id,
              version: item.version,
              content_sha256: item.content_sha256,
              locale: item.locale,
              created_at: item.created_at,
              status: item.status
            });
          }
        } catch (_) {}
      }
      return entries;
    },

    validateManifest(promptId) {
      const versions = loadManifest(promptId);
      const results = [];
      for (const entry of versions) {
        const item = this.get(entry.prompt_id, entry.version, entry.locale);
        results.push({
          prompt_id: item.prompt_id,
          version: item.version,
          locale: item.locale,
          valid: true,
          content_sha256: item.content_sha256
        });
      }
      return { valid: true, versions: results };
    },

    // (Pass 7) Deterministic EN/ES bilingual parity report. No LLM, no network,
    // no randomness: purely derived from manifest + in-memory state.
    localeParity(promptId, locales = ['en', 'es']) {
      if (!promptId || typeof promptId !== 'string') {
        throw new OmniError('VALIDATION_FAILED', 'promptId must be a non-empty string');
      }
      const requiredLocales = Array.isArray(locales) && locales.length ? locales.slice() : ['en', 'es'];

      const versionLocales = new Map(); // version -> Set(locale)

      if (inMemoryStore.has(promptId)) {
        const versionMap = inMemoryStore.get(promptId);
        for (const [v, localeMap] of versionMap.entries()) {
          if (!versionLocales.has(v)) versionLocales.set(v, new Set());
          for (const loc of localeMap.keys()) versionLocales.get(v).add(loc);
        }
      }

      try {
        const diskVersions = loadManifest(promptId);
        for (const entry of diskVersions) {
          if (!versionLocales.has(entry.version)) versionLocales.set(entry.version, new Set());
          versionLocales.get(entry.version).add(entry.locale);
        }
      } catch (_) {
        // No disk manifest is fine if in-memory registrations exist.
      }

      const versions = Array.from(versionLocales.keys()).sort((a, b) => a - b).map((v) => {
        const present = Array.from(versionLocales.get(v)).sort();
        const missing = requiredLocales.filter((loc) => !versionLocales.get(v).has(loc));
        return Object.freeze({
          version: v,
          locales: present,
          missing,
          parity: missing.length === 0
        });
      });

      return Object.freeze({
        prompt_id: promptId,
        checked_locales: Object.freeze(requiredLocales.slice()),
        versions: Object.freeze(versions),
        overall_parity: versions.length > 0 && versions.every((v) => v.parity)
      });
    }
  };

  return registry;
}

module.exports = { createPromptRegistry, sha256, routeSignal, JEV_SIGNAL_ROUTES };
