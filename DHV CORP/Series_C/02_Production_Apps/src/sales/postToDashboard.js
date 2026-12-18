'use strict';

const fs = require('fs');
const path = require('path');

const LEADS_PATH = path.join(__dirname, '..', '..', 'data', 'outreach_queue', 'leads.json');
const FOLLOW_UP_MS = 7 * 24 * 60 * 60 * 1000;

function sanitizeField(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function readLeads(leadsPath) {
  if (!fs.existsSync(leadsPath)) return [];
  const raw = fs.readFileSync(leadsPath, 'utf8').trim();
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('leads.json is not a JSON array');
  return parsed;
}

function writeLeadsAtomic(leadsPath, leads) {
  const dir = path.dirname(leadsPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `leads.tmp-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tmpPath, JSON.stringify(leads, null, 2), 'utf8');
  fs.renameSync(tmpPath, leadsPath);
}

function createLeadRecord({ callId, agentId }, opts = {}) {
  if (!callId || typeof callId !== 'string') {
    throw new Error('Missing required field: callId');
  }
  if (!agentId || typeof agentId !== 'string') {
    throw new Error('Missing required field: agentId');
  }

  const cleanCallId = sanitizeField(callId);
  const cleanAgentId = sanitizeField(agentId);
  const now = opts.now instanceof Date ? opts.now : new Date();
  const createdAt = now.toISOString();
  const followUpAt = new Date(now.getTime() + FOLLOW_UP_MS).toISOString();

  const lead = {
    callId: cleanCallId,
    agentId: cleanAgentId,
    createdAt,
    followUpAt,
    status: 'pending',
  };

  const leadsPath = opts.leadsPath || LEADS_PATH;
  const leads = readLeads(leadsPath);
  const existingIndex = leads.findIndex((entry) => entry && entry.callId === cleanCallId);
  if (existingIndex >= 0) {
    leads[existingIndex] = lead;
  } else {
    leads.push(lead);
  }
  writeLeadsAtomic(leadsPath, leads);

  return lead;
}

function postToDashboard(payload, opts = {}) {
  const lead = createLeadRecord(payload, opts);
  return lead;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const value = argv[i + 1];
      args[key] = value;
      i += 1;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  try {
    const lead = postToDashboard({ callId: args.callId, agentId: args.agentId });
    console.log(`Lead record created for call ${lead.callId}`);
    process.exit(0);
  } catch (err) {
    console.error(`Failed to create lead record: ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { postToDashboard, createLeadRecord, readLeads, writeLeadsAtomic, LEADS_PATH };
