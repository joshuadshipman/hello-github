'use strict';

/**
 * chat_semantic_cache_preseed_admission.test.js — regression for CACHE-01
 * A preseeded/cached answer may only be served when it asserts nothing beyond the caller's own words.
 * Repro: "my car was rear-ended yesterday" -> cache_front (semantic_preseed:c3) asserted "at a red light".
 */

const fs = require('fs');
const path = require('path');
const cache = require('./chat_semantic_cache');

let passed = 0;
let total = 0;
function check(name, ok, detail) {
  total++;
  if (ok) { passed++; console.log(`  ✅ [PASS] ${name}`); }
  else { console.error(`  ❌ [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

const served = (persona, msg, history) => {
  const r = cache.findSemanticMatch(persona, msg, null, history);
  return r ? r.response : null;
};

(async () => {
  console.log('Running CACHE-01 preseed admission regression...');

  // 1. Exact backlog repro: no red-light assertion the caller never gave
  const r1 = served('claims', 'my car was rear-ended yesterday');
  check('repro: "rear-ended yesterday" is not answered with a red-light detail',
    !r1 || !/red light/i.test(r1), `served: ${r1}`);

  // 2. Caller who did give the detail still gets the fast path
  const r2 = served('claims', 'I was rear-ended at a red light on Main street');
  check('caller who said red light on Main still gets preseed c3', !!r2 && /red light/i.test(r2), `served: ${r2}`);

  // 3. Name/phone echo seeds: not served unless the caller supplied them
  const r3 = served('claims', 'please queue my intake');
  check('no preseed asserts a name/phone the caller never gave (claims)', !r3 || !/Jane Doe|555-0199/.test(r3), `served: ${r3}`);
  const r4 = served('plumbing', 'please queue this for the owner');
  check('no preseed asserts a name/phone the caller never gave (plumbing)', !r4 || !/John Smith|555-0122/.test(r4), `served: ${r4}`);
  const r5 = served('claims', 'my name is Jane Doe, phone 555-0199');
  check('caller who gave name+phone still gets preseed c6', !!r5 && /Jane Doe/.test(r5) && /555-0199/.test(r5), `served: ${r5}`);

  // 4. Invariant over every seed keyword: any name/phone/red-light detail in the served reply is in the caller's message
  const violations = [];
  for (const [persona, seeds] of Object.entries(cache.PRESEEDED_CACHE)) {
    for (const seed of seeds) {
      for (const kw of seed.keywords) {
        const resp = served(persona, kw);
        if (!resp) continue;
        const phones = resp.match(/\b\d{3}-\d{4}\b/g) || [];
        const names = [...resp.matchAll(/Thank you, ([A-Z][a-z]+ [A-Z][a-z]+)/g)].map(m => m[1]);
        for (const tok of [...phones, ...names]) {
          if (!kw.toLowerCase().includes(tok.toLowerCase())) violations.push(`${persona}/${seed.id} kw="${kw}" asserts "${tok}"`);
        }
        if (/red light/i.test(resp) && !/red light/i.test(kw)) violations.push(`${persona}/${seed.id} kw="${kw}" asserts "red light"`);
      }
    }
  }
  check('invariant: no seed keyword alone yields a reply asserting unsupplied facts', violations.length === 0, violations.join('; '));

  // 5. End-to-end: queryChatbot on the repro must not serve the unsupported cache_front reply (LLM stubbed, $0)
  const rel = ['../../../_Shared/utilities/llm_router.js', '../../_Shared/utilities/llm_router.js'].map(p => path.resolve(__dirname, p)).find(p => fs.existsSync(p));
  const router = require(rel);
  require('./chat_persona_loader').loadPersona = () => 'stub persona';
  router.generate = async () => ({ text: 'Sorry to hear that. Was anyone hurt, and where did it happen?', provider: 'stub' });
  cache.clearCache();
  const q = await cache.queryChatbot({ persona: 'claims', message: 'my car was rear-ended yesterday', history: [] });
  check('queryChatbot on repro does not assert a red-light detail the caller never gave',
    !/red light/i.test(q.response), `provider=${q.provider} response=${q.response}`);
  cache.clearCache();

  console.log(`\nResults: PASS ${passed}/${total}`);
  process.exit(passed === total ? 0 : 1);
})();
