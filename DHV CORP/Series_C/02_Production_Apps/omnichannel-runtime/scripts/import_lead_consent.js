#!/usr/bin/env node
'use strict';

/**
 * import_lead_consent.js
 *
 * Dry-run-by-default importer that turns lead-intake rows carrying affirmative,
 * versioned SMS consent into consent grants with source IMPORT.
 *
 * Usage:
 *   node scripts/import_lead_consent.js --file <LEAD_INTAKE.jsonl> --tenant <id> [--dry-run|--apply]
 *
 * Row shape (produced by buildLead in APP/api/lead-intake.js):
 *   { smsConsent, consentTextVersion, consentText, phone, received_at }
 *
 * Guarantees:
 *   - Never prints an unmasked phone number.
 *   - Skips consentTextVersion === 'unversioned' with a SKIPPED:UNVERSIONED report line.
 *   - Dry run prints WOULD_GRANT lines and leaves the consent repository empty.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SOURCE_IMPORT = 'IMPORT';
const UNVERSIONED = 'unversioned';

function parseArgs(argv) {
  const args = { dryRun: true, file: null, tenant: null };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--file') {
      args.file = argv[i + 1];
      i += 1;
    } else if (token === '--tenant') {
      args.tenant = argv[i + 1];
      i += 1;
    } else if (token === '--dry-run') {
      args.dryRun = true;
    } else if (token === '--apply') {
      args.dryRun = false;
    }
  }
  return args;
}

function maskPhone(phone) {
  if (typeof phone !== 'string' || phone.length === 0) {
    return '[redacted]';
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) {
    return '[redacted]';
  }
  const last4 = digits.slice(-4);
  return `***-***-${last4}`;
}

function readJsonl(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const rows = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line.length === 0) {
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (err) {
      throw new Error(`Invalid JSON on line ${i + 1} of ${filePath}`);
    }
    rows.push({ index: i + 1, row: parsed });
  }
  return rows;
}

function buildGrant(row, tenant) {
  const phone = typeof row.phone === 'string' ? row.phone : '';
  const phoneHash = crypto.createHash('sha256').update(phone).digest('hex');
  return {
    tenant,
    phoneHash,
    phoneMasked: maskPhone(phone),
    source: SOURCE_IMPORT,
    consentTextVersion: row.consentTextVersion,
    consentText: row.consentText,
    receivedAt: row.received_at,
    grantedAt: new Date().toISOString(),
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.file) {
    process.stderr.write('ERROR: --file <LEAD_INTAKE.jsonl> is required\n');
    process.exitCode = 1;
    return;
  }
  if (!args.tenant) {
    process.stderr.write('ERROR: --tenant <id> is required\n');
    process.exitCode = 1;
    return;
  }

  const filePath = path.resolve(args.file);
  if (!fs.existsSync(filePath)) {
    process.stderr.write(`ERROR: file not found: ${filePath}\n`);
    process.exitCode = 1;
    return;
  }

  const rows = readJsonl(filePath);
  const grants = [];
  let granted = 0;
  let skippedUnversioned = 0;
  let skippedNoConsent = 0;

  for (const entry of rows) {
    const row = entry.row || {};
    if (row.smsConsent !== true) {
      skippedNoConsent += 1;
      continue;
    }
    if (row.consentTextVersion === UNVERSIONED) {
      skippedUnversioned += 1;
      process.stdout.write(
        `SKIPPED:UNVERSIONED line=${entry.index} phone=${maskPhone(row.phone)}\n`
      );
      continue;
    }
    const grant = buildGrant(row, args.tenant);
    grants.push(grant);
    granted += 1;
    if (args.dryRun) {
      process.stdout.write(
        `WOULD_GRANT line=${entry.index} phone=${grant.phoneMasked} version=${grant.consentTextVersion}\n`
      );
    } else {
      process.stdout.write(
        `GRANTED line=${entry.index} phone=${grant.phoneMasked} version=${grant.consentTextVersion}\n`
      );
    }
  }

  if (!args.dryRun) {
    const repo = getConsentRepository();
    for (const grant of grants) {
      repo.push(grant);
    }
  }

  process.stdout.write(
    `SUMMARY dryRun=${args.dryRun} granted=${granted} skippedUnversioned=${skippedUnversioned} skippedNoConsent=${skippedNoConsent}\n`
  );
}

const consentRepository = [];

function getConsentRepository() {
  return consentRepository;
}

if (require.main === module) {
  main();
}

module.exports = {
  parseArgs,
  maskPhone,
  readJsonl,
  buildGrant,
  getConsentRepository,
  main,
};