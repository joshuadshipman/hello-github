'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { InternalQABot } = require('../qa_bot');
const { main } = require('../cli');

const sampleDocs = [
  {
    id: 'DOC-1',
    title: 'Refund Policy and Guarantee',
    category: 'billing',
    tags: ['refund', 'money-back', 'guarantee', '30-day'],
    summary: 'Details our 30-day unconditional refund guarantee.',
    content: 'All customers are eligible for a 100% money-back refund within 30 days of initial purchase with no questions asked.'
  },
  {
    id: 'DOC-2',
    title: 'Plumbing Dispatch Routing',
    category: 'operations',
    tags: ['plumbing', 'dispatch', 'emergency', 'trades'],
    summary: 'Rules for dispatching plumbing technicians to urgent calls.',
    content: 'Plumbing calls flagged as urgent or emergency are immediately escalated to the on-call plumber via SMS within 60 seconds.'
  }
];

test('InternalQABot: Document ingestion and tokenization', () => {
  const bot = new InternalQABot(sampleDocs);
  assert.strictEqual(bot.documents.length, 2);
  const doc = bot.documents.find(d => d.id === 'DOC-1');
  assert.ok(doc);
  assert.ok(doc.tf['refund'] > 0);
  assert.strictEqual(doc.category, 'billing');
});

test('InternalQABot: Semantic search retrieval ranking', () => {
  const bot = new InternalQABot(sampleDocs);
  const res = bot.search('money-back guarantee refund');
  assert.strictEqual(res.ok, true);
  assert.ok(res.matches.length >= 1);
  assert.strictEqual(res.matches[0].id, 'DOC-1');
  assert.ok(res.matches[0].score > 0.5);
});

test('InternalQABot: Ask question with factual citation grounding', () => {
  const bot = new InternalQABot(sampleDocs);
  const answerRes = bot.ask('What is our refund guarantee?');
  assert.strictEqual(answerRes.ok, true);
  assert.strictEqual(answerRes.found, true);
  assert.ok(answerRes.confidence > 0.5);
  assert.ok(answerRes.answer.includes('DOC-1'));
  assert.ok(answerRes.sources.length >= 1);
  assert.strictEqual(answerRes.sources[0].id, 'DOC-1');
});

test('InternalQABot: Ask unanswerable question returns found=false gracefully', () => {
  const bot = new InternalQABot(sampleDocs);
  const answerRes = bot.ask('quantum physics interstellar telescope optics');
  assert.strictEqual(answerRes.ok, true);
  assert.strictEqual(answerRes.found, false);
  assert.strictEqual(answerRes.confidence, 0);
  assert.strictEqual(answerRes.sources.length, 0);
});

test('InternalQABot: Category filtering', () => {
  const bot = new InternalQABot(sampleDocs);
  const filtered = bot.search('emergency', { category: 'billing' });
  assert.strictEqual(filtered.matches.length, 0);

  const matched = bot.search('emergency', { category: 'operations' });
  assert.strictEqual(matched.matches.length, 1);
  assert.strictEqual(matched.matches[0].id, 'DOC-2');
});

test('InternalQABot: Digest generation', () => {
  const bot = new InternalQABot(sampleDocs);
  const dig = bot.digest();
  assert.strictEqual(dig.ok, true);
  assert.strictEqual(dig.totalDocuments, 2);
  assert.ok(dig.categories['billing']);
  assert.ok(dig.categories['operations']);
});

test('InternalQABot: CLI invocation test', () => {
  const defaultCatalog = path.join(__dirname, '..', 'knowledge.default.json');
  assert.ok(fs.existsSync(defaultCatalog), 'knowledge.default.json must exist');

  // Verify CLI main ask function
  const code = main(['ask', 'pricing tiers']);
  assert.strictEqual(code, 0);

  // Verify CLI digest
  const digestCode = main(['digest']);
  assert.strictEqual(digestCode, 0);
});
