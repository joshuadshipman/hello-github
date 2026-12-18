#!/usr/bin/env node
'use strict';

/**
 * Usage:
 *   node cli.js ask "How much does AgentAngel cost?" [--category pricing] [--knowledge custom.json]
 *   node cli.js search "emergency dispatch protocol" [--limit 3]
 *   node cli.js digest
 */

const fs = require('fs');
const path = require('path');
const { InternalQABot } = require('./qa_bot');

function parse(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      o[k] = v;
    } else {
      o._.push(a);
    }
  }
  return o;
}

function main(argv) {
  const a = parse(argv);
  const cmd = a._[0];
  const knowledgePath = a.knowledge
    ? path.resolve(a.knowledge)
    : path.join(__dirname, 'knowledge.default.json');

  if (!fs.existsSync(knowledgePath)) {
    process.stderr.write(`Error: Knowledge base file not found at ${knowledgePath}\n`);
    return 2;
  }

  let knowledgeData;
  try {
    knowledgeData = JSON.parse(fs.readFileSync(knowledgePath, 'utf8'));
  } catch (err) {
    process.stderr.write(`Error parsing knowledge base JSON: ${err.message}\n`);
    return 2;
  }

  const bot = new InternalQABot(knowledgeData);
  let out;

  if (cmd === 'ask') {
    const question = a._[1] || a.q || a.question;
    if (!question) {
      process.stderr.write('Error: Please provide a question to ask.\nUsage: node cli.js ask "question text"\n');
      return 2;
    }
    const filter = {};
    if (a.category) filter.category = a.category;
    out = bot.ask(question, filter);
  } else if (cmd === 'search') {
    const query = a._[1] || a.q || a.query;
    if (!query) {
      process.stderr.write('Error: Please provide a search query.\nUsage: node cli.js search "search query"\n');
      return 2;
    }
    const filter = {};
    if (a.category) filter.category = a.category;
    if (a.limit) filter.limit = parseInt(a.limit, 10);
    out = bot.search(query, filter);
  } else if (cmd === 'digest') {
    out = bot.digest();
  } else {
    process.stderr.write('Usage: node cli.js <ask|search|digest> [options]\n');
    return 2;
  }

  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
  return out.ok === false ? 1 : 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { main, parse };
