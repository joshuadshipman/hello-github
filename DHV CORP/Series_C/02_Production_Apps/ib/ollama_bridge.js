'use strict';
const fs = require('node:fs'); const path = require('node:path');
const HOST = 'http://127.0.0.1:11434';
const MODELS = { primary: 'mistral:7b-instruct', fallback: 'qwen2.5-coder:7b' };
const LOG = path.resolve('data/integration_builder/usage.jsonl');
for (const k of ['OPENAI_API_KEY','ANTHROPIC_API_KEY','GROQ_API_KEY','CEREBRAS_API_KEY']) delete process.env[k];

async function installed() {
  const r = await fetch(`${HOST}/api/tags`); if (!r.ok) throw new Error('ollama down');
  return (await r.json()).models.map(m => m.name);
}
async function pickModel() {
  const have = await installed();
  if (have.includes(MODELS.primary)) return MODELS.primary;
  if (have.includes(MODELS.fallback)) return MODELS.fallback;
  throw new Error(`no local model; run: ollama pull ${MODELS.primary}`);
}
/** chat(): JSON-mode, temperature 0, loopback only. Returns parsed object. */
async function chat({ system, user, model, schemaHint, retries = 2 }) {
  model = model || await pickModel();
  const t0 = Date.now();
  const body = { model, stream: false, format: 'json', options: { temperature: 0, num_ctx: 8192 },
    messages: [{ role: 'system', content: system + (schemaHint ? `\nReturn ONLY JSON matching: ${schemaHint}` : '') },
               { role: 'user', content: user }] };
  const url = new URL(`${HOST}/api/chat`);
  if (url.hostname !== '127.0.0.1') throw new Error('egress blocked');           // zero-spend guard
  const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) });
  const j = await r.json();
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, JSON.stringify({ ts: new Date().toISOString(), model, prompt_tokens: j.prompt_eval_count, eval_tokens: j.eval_count, ms: Date.now() - t0, cost_usd: 0 }) + '\n');
  try { return JSON.parse(j.message.content); }
  catch (e) {
    if (retries > 0) return chat({ system, user: user + '\n\nPrevious output was not valid JSON. Output valid JSON only.', model, schemaHint, retries: retries - 1 });
    throw e;
  }
}
module.exports = { chat, pickModel, installed, MODELS, HOST };
