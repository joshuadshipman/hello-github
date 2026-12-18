#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const GAP_CODES = {
  PROMPT_MISSING_ES: "PROMPT_MISSING_ES",
  SYSTEM_STRING_MISSING_ES: "SYSTEM_STRING_MISSING_ES",
  WIDGET_STRING_TABLE_MISSING_ES: "WIDGET_STRING_TABLE_MISSING_ES",
  KEYWORD_LIST_MISSING_ES: "KEYWORD_LIST_MISSING_ES",
  LEXICON_MISSING_ES: "LEXICON_MISSING_ES",
  RULE_CUE_LIST_MISSING_ES: "RULE_CUE_LIST_MISSING_ES",
};

const EN_SUFFIX = ".en.md";
const ES_SUFFIX = ".es.md";

function parseArgs(argv) {
  const args = { root: null };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--root") {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        args.root = next;
        i += 1;
      }
    } else if (token.startsWith("--root=")) {
      args.root = token.slice("--root=".length);
    }
  }
  return args;
}

function walk(dir, out, visited) {
  let real;
  try {
    real = fs.realpathSync(dir);
  } catch (err) {
    return out;
  }
  if (visited.has(real)) {
    return out;
  }
  visited.add(real);

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    let isDir = entry.isDirectory();
    let isFileEntry = entry.isFile();
    if (entry.isSymbolicLink()) {
      let stat;
      try {
        stat = fs.statSync(full);
      } catch (err) {
        continue;
      }
      isDir = stat.isDirectory();
      isFileEntry = stat.isFile();
    }
    if (isDir) {
      walk(full, out, visited);
    } else if (isFileEntry) {
      out.push(full);
    }
  }
  return out;
}

function classify(relPath) {
  const normalized = relPath.split(path.sep).join("/");
  const lower = normalized.toLowerCase();
  if (lower.startsWith("prompts/")) {
    return GAP_CODES.PROMPT_MISSING_ES;
  }
  if (lower.startsWith("system/") || lower.includes("/system/")) {
    return GAP_CODES.SYSTEM_STRING_MISSING_ES;
  }
  if (lower.startsWith("widgets/") || lower.includes("/widgets/")) {
    return GAP_CODES.WIDGET_STRING_TABLE_MISSING_ES;
  }
  if (lower.startsWith("keywords/") || lower.includes("/keywords/")) {
    return GAP_CODES.KEYWORD_LIST_MISSING_ES;
  }
  if (lower.startsWith("lexicon/") || lower.includes("/lexicon/")) {
    return GAP_CODES.LEXICON_MISSING_ES;
  }
  if (lower.startsWith("rules/") || lower.includes("/rules/")) {
    return GAP_CODES.RULE_CUE_LIST_MISSING_ES;
  }
  return null;
}

function findGaps(root) {
  const gaps = [];
  if (!root || !fs.existsSync(root)) {
    return gaps;
  }
  let rootStat;
  try {
    rootStat = fs.statSync(root);
  } catch (err) {
    return gaps;
  }
  if (!rootStat.isDirectory()) {
    return gaps;
  }
  const files = walk(root, [], new Set());
  const seen = new Set();
  for (const file of files) {
    const rel = path.relative(root, file);
    if (!rel.endsWith(EN_SUFFIX)) {
      continue;
    }
    const code = classify(rel);
    if (!code) {
      continue;
    }
    const esRel = rel.slice(0, rel.length - EN_SUFFIX.length) + ES_SUFFIX;
    const esAbs = path.join(root, esRel);
    if (!fs.existsSync(esAbs)) {
      const normalizedRel = rel.split(path.sep).join("/");
      const key = code + "::" + normalizedRel;
      if (!seen.has(key)) {
        seen.add(key);
        gaps.push({ code, path: normalizedRel });
      }
    }
  }
  gaps.sort((a, b) => {
    if (a.code === b.code) {
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    }
    return a.code < b.code ? -1 : 1;
  });
  return gaps;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root || process.cwd();
  const gaps = findGaps(root);
  if (gaps.length === 0) {
    process.exit(0);
  }
  for (const gap of gaps) {
    process.stdout.write(gap.code + " " + gap.path + "\n");
  }
  process.exit(1);
}

if (require.main === module) {
  main();
}

module.exports = { findGaps, GAP_CODES };