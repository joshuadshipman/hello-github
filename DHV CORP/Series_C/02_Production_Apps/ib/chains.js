'use strict';
const vm = require('node:vm');
const crypto = require('node:crypto');
const { chat, pickModel } = require('./ollama_bridge');
const { schemaFromRecords, assertSpec } = require('./schema');

const SYS = 'You are an integration engineer mapping fields between two business systems (insurance claims, CRM, dispatch, accounting). Be literal. Never invent source fields. Confidence is 0..1.';

const helpers = {
  date: v => {
    if (v == null || v === '' || typeof v === 'boolean' || typeof v === 'symbol') return null;
    try {
      const d = new Date(v);
      if (isNaN(d.getTime())) return null;
      return d.toISOString().slice(0, 10);
    } catch {
      return null;
    }
  },
  num: v => {
    if (v == null || v === '' || typeof v === 'boolean' || typeof v === 'symbol') return null;
    if (typeof v === 'number') return isNaN(v) ? null : v;
    try {
      const s = String(v).replace(/[^0-9.-]/g, '');
      if (!s || s === '-' || s === '.' || s === '-.') return null;
      const n = Number(s);
      return isNaN(n) ? null : n;
    } catch {
      return null;
    }
  },
  upper: v => {
    if (v == null || typeof v === 'symbol') return null;
    try {
      return String(v).toUpperCase();
    } catch {
      return null;
    }
  },
  trim: v => {
    if (v == null || typeof v === 'symbol') return null;
    try {
      return String(v).trim();
    } catch {
      return null;
    }
  },
  concat: (...a) => {
    try {
      const parts = a.filter(x => x != null && typeof x !== 'symbol' && String(x).trim() !== '');
      return parts.length ? parts.map(x => String(x).trim()).join(' ') : null;
    } catch {
      return null;
    }
  },
  pick: (v, map) => {
    if (!map || typeof map !== 'object' || v == null || typeof v === 'symbol') return null;
    try {
      return Object.prototype.hasOwnProperty.call(map, v) ? (map[v] ?? null) : null;
    } catch {
      return null;
    }
  },
};

const MAP_HINT = '{"maps":[{"target":string,"source":string|null,"transform":string|null,"confidence":number,"rationale":string}]}';

// Step 1 — describe both schemas (grounds the model; cheap)
async function describeSchemas(source = {}, target = {}, deps = {}) {
  const chatFn = deps.chat || chat;
  const srcSys = source?.system || 'Source';
  const srcEnt = source?.entity || 'entity';
  const srcFields = Array.isArray(source?.fields) ? source.fields : [];
  const tgtSys = target?.system || 'Target';
  const tgtEnt = target?.entity || 'entity';
  const tgtFields = Array.isArray(target?.fields) ? target.fields : [];

  return chatFn({
    system: SYS,
    schemaHint: '{"sourceSummary":string,"targetSummary":string,"obviousPairs":[{"target":string,"source":string}]}',
    user: `SOURCE ${srcSys}.${srcEnt}: ${JSON.stringify(srcFields)}\nTARGET ${tgtSys}.${tgtEnt}: ${JSON.stringify(tgtFields)}`
  });
}

// Step 2 — propose a full mapping
async function proposeMaps(source = {}, target = {}, step1 = {}, deps = {}) {
  const chatFn = deps.chat || chat;
  const srcFields = Array.isArray(source?.fields) ? source.fields : [];
  const tgtFields = Array.isArray(target?.fields) ? target.fields : [];

  const out = await chatFn({
    system: SYS,
    schemaHint: MAP_HINT,
    user: `Context: ${JSON.stringify(step1)}\nFor EVERY target field produce one map. transform is a JS expression over src (source record) and h with helpers ${Object.keys(helpers).map(k=>`h.${k}`).join(', ')}. You MUST prefix helpers with h. (e.g. h.concat, h.date). Use null transform when a direct copy works. Use null source when nothing fits (or if using multiple fields in a transform). source MUST be exactly one of the SOURCE fields or null.\nSOURCE fields: ${srcFields.map(f => f?.name).filter(Boolean).join(', ')}\nTARGET fields: ${JSON.stringify(tgtFields)}`
  });
  return Array.isArray(out?.maps) ? out.maps : [];
}

// Step 3 — compile + execute transforms in a sandbox (no LLM)
function compile(maps) {
  if (!Array.isArray(maps)) return [];
  return maps.map(m => {
    if (!m || typeof m !== 'object') {
      return { target: 'unknown', run: () => ({ __err: 'Invalid map entry' }) };
    }
    const target = typeof m.target === 'string' ? m.target : 'unknown';
    const expr = m.transform || (m.source ? `src[${JSON.stringify(m.source)}]` : 'null');
    let script;
    try {
      script = new vm.Script(`(${expr})`);
    } catch (err) {
      return {
        target,
        run: () => ({ __err: `Compile error: ${err.message}` })
      };
    }
    return {
      target,
      run: src => {
        try {
          const sandbox = Object.create(null);
          sandbox.src = src;
          sandbox.h = helpers;
          const context = vm.createContext(sandbox);
          return script.runInContext(context, { timeout: 500 });
        } catch (e) {
          return { __err: e.message };
        }
      }
    };
  });
}

function apply(compiled, records) {
  if (!Array.isArray(compiled) || !Array.isArray(records)) return [];
  return records.map(src => {
    const out = {};
    for (const c of compiled) {
      if (c && typeof c.run === 'function' && typeof c.target === 'string') {
        if (c.target === '__proto__') {
          Object.defineProperty(out, c.target, {
            value: c.run(src),
            writable: true,
            enumerable: true,
            configurable: true
          });
        } else {
          out[c.target] = c.run(src);
        }
      }
    }
    return out;
  });
}

// Step 4 — validate against expected fixtures (no LLM)
function validate(spec, sampleSource, expectedTarget) {
  if (!spec || !Array.isArray(spec.maps)) {
    return {
      pass: false,
      recordsTested: 0,
      fieldErrors: [{ target: '*', expected: 'valid spec with maps', got: spec, record: -1 }],
      runtimeErrors: ['Invalid spec: missing maps array']
    };
  }
  const sample = Array.isArray(sampleSource) ? sampleSource : [];
  const expected = Array.isArray(expectedTarget) ? expectedTarget : [];
  const got = apply(compile(spec.maps), sample);
  const fieldErrors = [];
  const runtimeErrors = [];

  got.forEach((rec, i) => {
    const expRec = expected[i] || {};
    for (const [k, v] of Object.entries(rec)) {
      if (v && typeof v === 'object' && v.__err) {
        runtimeErrors.push(`${k}@${i}: ${v.__err}`);
      } else if (k in expRec && JSON.stringify(v) !== JSON.stringify(expRec[k])) {
        fieldErrors.push({ target: k, expected: expRec[k], got: v, record: i });
      }
    }
    for (const k of Object.keys(expRec)) {
      if (!(k in rec)) {
        fieldErrors.push({ target: k, expected: expRec[k], got: undefined, record: i, missing: true });
      }
    }
  });

  return {
    pass: fieldErrors.length === 0 && runtimeErrors.length === 0,
    recordsTested: got.length,
    fieldErrors,
    runtimeErrors
  };
}

// Step 5 — repair loop (max 2 rounds), fed ONLY the failing fields
async function repair(spec, result, deps = {}) {
  const chatFn = deps.chat || chat;
  const fieldErrors = Array.isArray(result?.fieldErrors) ? result.fieldErrors : [];
  const runtimeErrors = Array.isArray(result?.runtimeErrors) ? result.runtimeErrors : [];
  const failing = m =>
    fieldErrors.some(e => e.target === m.target) ||
    runtimeErrors.some(e => typeof e === 'string' && e.startsWith(m.target + '@'));
  const failingMaps = (spec?.maps || []).filter(failing);
  if (failingMaps.length === 0) return spec;

  const out = await chatFn({
    system: SYS,
    schemaHint: MAP_HINT,
    user: `These maps failed. Fix ONLY these targets. Helpers: ${Object.keys(helpers).map(k=>`h.${k}`).join(', ')}. Remember to prefix helpers with h.!\nSource fields: ${spec?.source?.fields?.map(f => `${f.name}(${f.type}) e.g. ${JSON.stringify(f.sample)}`).join('; ') || ''}\nFailures: ${JSON.stringify(fieldErrors)}\nRuntime: ${JSON.stringify(runtimeErrors)}\nCurrent maps: ${JSON.stringify(failingMaps)}`
  });

  const rawMaps = Array.isArray(out?.maps) ? out.maps : [];
  const fixed = new Map(rawMaps.filter(m => m && typeof m.target === 'string').map(m => [m.target, m]));
  if (spec && Array.isArray(spec.maps)) {
    spec.maps = spec.maps.map(m => fixed.get(m.target) || m);
    spec.version = (spec.version || 1) + 1;
  }
  return spec;
}

async function buildIntegration(
  { sourceSystem, sourceEntity, sourceRecords, targetSystem, targetEntity, targetRecords } = {},
  deps = {}
) {
  const chatFn = deps.chat || chat;
  const pickModelFn = deps.pickModel || pickModel;

  const srcRecs = Array.isArray(sourceRecords) ? sourceRecords : [];
  const tgtRecs = Array.isArray(targetRecords) ? targetRecords : [];

  const source = schemaFromRecords(sourceSystem || 'Source', sourceEntity || 'entity', srcRecs);
  const target = schemaFromRecords(targetSystem || 'Target', targetEntity || 'entity', tgtRecs);
  const step1 = await describeSchemas(source, target, { chat: chatFn });
  let spec = assertSpec({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    model: await pickModelFn(),
    source,
    target,
    maps: await proposeMaps(source, target, step1, { chat: chatFn }),
    unmapped: [],
    version: 1
  });
  let result = validate(spec, srcRecs, tgtRecs);
  for (let i = 0; i < 2 && !result.pass; i++) {
    spec = assertSpec(await repair(spec, result, { chat: chatFn }));
    result = validate(spec, srcRecs, tgtRecs);
  }
  const mappedTargets = new Set((spec.maps || []).map(m => m.target));
  const missingTargets = (target.fields || []).filter(f => !mappedTargets.has(f.name)).map(f => f.name);
  const nullMapped = (spec.maps || [])
    .filter(m => (!m.source && !m.transform) || m.transform === 'null')
    .map(m => m.target);
  spec.unmapped = Array.from(new Set([...nullMapped, ...missingTargets]));
  return { spec, result };
}

module.exports = {
  buildIntegration,
  validate,
  compile,
  apply,
  helpers,
  describeSchemas,
  proposeMaps,
  repair,
  SYS,
  MAP_HINT
};
