'use strict';
/** @typedef {{name:string,type:'string'|'number'|'boolean'|'date'|'array'|'object',required:boolean,sample:any,description?:string}} Field */
/** @typedef {{system:string,entity:string,fields:Field[]}} EntitySchema */
/** @typedef {{target:string,source:string|null,transform:string|null,confidence:number,rationale:string}} FieldMap
 *  transform = JS expression over `src` (source record) and `h` (helpers), e.g. "h.date(src.loss_dt)" */
/** @typedef {{id:string,createdAt:string,model:string,source:EntitySchema,target:EntitySchema,maps:FieldMap[],unmapped:string[],version:number}} IntegrationSpec */
/** @typedef {{pass:boolean,recordsTested:number,fieldErrors:{target:string,expected:any,got:any,record:number}[],runtimeErrors:string[]}} ValidationResult */

const TYPES = new Set(['string','number','boolean','date','array','object']);

// Anchored on both ends: a multi-turn correction like "5/6/2024 no wait 5/7" merely
// *starts* with a date-shaped prefix and must not be classified as a clean 'date' field.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$|^\d{1,2}\/\d{1,2}\/\d{2,4}$/;

function inferField(name, v) {
  const t = v == null ? 'string'
    : Array.isArray(v) ? 'array'
    : typeof v === 'object' ? 'object'
    : typeof v === 'number' ? 'number'
    : typeof v === 'boolean' ? 'boolean'
    : DATE_RE.test(String(v)) ? 'date' : 'string';
  return { name, type: t, required: v != null, sample: v };
}
// Multi-turn/interrupted-speech callers routinely drop a field on turn 1 (null) and
// supply it on turn 2+; basing a field's whole type on only the first record seen would
// silently mistype it. Scan all records and infer from the first NON-null sample, and
// only mark a field required if every record that mentions it has a non-null value.
function schemaFromRecords(system, entity, records) {
  const byName = new Map();
  const seenNull = new Set();
  for (const r of records || []) {
    for (const [k, v] of Object.entries(r || {})) {
      if (v == null) {
        seenNull.add(k);
        continue;
      }
      if (!byName.has(k)) byName.set(k, inferField(k, v));
    }
  }
  // Fields that were only ever seen as null (never a real value) still need an entry.
  for (const r of records || []) {
    for (const [k, v] of Object.entries(r || {})) {
      if (v == null && !byName.has(k)) byName.set(k, inferField(k, v));
    }
  }
  for (const f of byName.values()) if (seenNull.has(f.name)) f.required = false;
  return { system, entity, fields: [...byName.values()] };
}
function assertSpec(spec) {
  for (const m of spec.maps) {
    if (typeof m.target !== 'string') throw new Error('map.target missing');
    // Noisy/garbled adversarial turns can hand back a non-finite confidence (NaN,
    // Infinity, or a string); `NaN < 0`/`NaN > 1` are both false, so that case would
    // otherwise slip through silently instead of tripping the gate.
    if (typeof m.confidence !== 'number' || !Number.isFinite(m.confidence) || m.confidence < 0 || m.confidence > 1) {
      throw new Error(`bad confidence on ${m.target}`);
    }
    if (m.source && !spec.source.fields.some(f => f.name === m.source)) {
      m.source = null; // null out hallucinated expressions so validation catches it instead of crashing
    }
  }
  for (const f of spec.target.fields) if (!TYPES.has(f.type)) throw new Error(`bad type ${f.type}`);
  return spec;
}
module.exports = { schemaFromRecords, assertSpec, inferField };
