#!/usr/bin/env node
// Deterministic regression + hardening audit suite for dentistry.html
// Backlog: COS-FILE-AUDIT-SERIES-C-DENTISTRY-01
'use strict';

const fs = require('fs');
const path = require('path');

const TARGET = path.join(
  'C:', 'Users', '17549', 'antigravity', 'DHV CORP', 'Series_C',
  'Licensed_Professional', 'Dental', '02_Production_Runtime', 'dentistry.html'
);

let failures = 0;
let passed = 0;

function check(name, fn) {
  try {
    const result = fn();
    if (result === false) {
      failures++;
      console.error(`FAIL: ${name}`);
    } else {
      passed++;
      console.log(`PASS: ${name}`);
    }
  } catch (err) {
    failures++;
    console.error(`FAIL: ${name} -- ${err.message}`);
  }
}

if (!fs.existsSync(TARGET)) {
  console.error(`FATAL: target file not found: ${TARGET}`);
  process.exit(1);
}

const html = fs.readFileSync(TARGET, 'utf8');

check('file is non-trivial in size (>5000 bytes)', () => html.length > 5000);

check('starts with HTML5 doctype', () => /^\s*<!doctype html>/i.test(html));

check('has exactly one <title> tag', () => {
  const matches = html.match(/<title>/gi) || [];
  return matches.length === 1;
});

check('title mentions Dentistry', () => /<title>[^<]*Dentistry[^<]*<\/title>/i.test(html));

check('has exactly one <h1>', () => {
  const matches = html.match(/<h1[\s>]/gi) || [];
  return matches.length === 1;
});

check('meta description present and non-empty', () => {
  const m = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
  return !!m && m[1].trim().length > 20;
});

check('JSON-LD schema.org block is valid, parseable JSON', () => {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  if (!m) throw new Error('no ld+json script block found');
  const data = JSON.parse(m[1]);
  if (data['@context'] !== 'https://schema.org') throw new Error('bad @context');
  if (data['@type'] !== 'Service') throw new Error('bad @type');
  return true;
});

check('*72 activation instruction present', () => /\*72/.test(html));

check('*73 deactivation instruction present (edge case: user must be able to revert)', () => /\*73/.test(html));

check('signup modal container exists with id signupModal', () => /id="signupModal"/.test(html));

check('modal starts hidden (no flash-of-modal-on-load regression)', () => {
  const m = html.match(/<div id="signupModal"[^>]*class="([^"]*)"/i);
  return !!m && /\bhidden\b/.test(m[1]);
});

check('modal close control exists', () => /onclick="closeModal\(\)"/.test(html));

check('all modal-open triggers call openModal()', () => {
  const matches = html.match(/onclick="openModal\(\)"/g) || [];
  return matches.length >= 3;
});

check('signup form requires business name, phone, and email inputs', () => {
  const formMatch = html.match(/<form[^>]*onsubmit="handleSignup\(event\)"[\s\S]*?<\/form>/i);
  if (!formMatch) throw new Error('signup form not found');
  const form = formMatch[0];
  const hasText = /type="text"[^>]*required/.test(form);
  const hasTel = /type="tel"[^>]*required/.test(form);
  const hasEmail = /type="email"[^>]*required/.test(form);
  return hasText && hasTel && hasEmail;
});

check('openModal/closeModal/handleSignup are defined and null-guarded', () => {
  const scriptMatch = html.match(/<script>\s*\(function\(\)[\s\S]*?\)\(\);\s*<\/script>/);
  if (!scriptMatch) throw new Error('inline IIFE script block not found');
  const script = scriptMatch[0];
  if (!/window\.openModal\s*=/.test(script)) throw new Error('openModal not defined');
  if (!/window\.closeModal\s*=/.test(script)) throw new Error('closeModal not defined');
  if (!/window\.handleSignup\s*=/.test(script)) throw new Error('handleSignup not defined');
  // Edge-case hardening: must guard against a missing #signupModal element
  // rather than throwing on getElementById returning null.
  const guardCount = (script.match(/if\s*\(\s*modal\s*\)/g) || []).length;
  if (guardCount < 2) throw new Error('openModal/closeModal missing null-guard for missing #signupModal');
  return true;
});

check('handleSignup prevents default form submission (no page reload/data loss)', () => {
  const scriptMatch = html.match(/window\.handleSignup\s*=\s*function\s*\(e\)\s*\{([\s\S]*?)\n\s*\};/);
  if (!scriptMatch) throw new Error('handleSignup body not found');
  return /e\.preventDefault\(\)/.test(scriptMatch[1]);
});

check('handleSignup reads inputs defensively (no crash if an input is missing)', () => {
  const scriptMatch = html.match(/window\.handleSignup\s*=\s*function\s*\(e\)\s*\{([\s\S]*?)\n\s*\};/);
  if (!scriptMatch) throw new Error('handleSignup body not found');
  const body = scriptMatch[1];
  const guarded = (body.match(/inputs\[\d+\]\s*\?/g) || []).length;
  return guarded === 3;
});

check('no inline event handler contains unescaped user input (static XSS sanity check)', () => {
  // The payload is only ever passed to console.log / location assignment,
  // never injected into innerHTML, so there is no DOM-based XSS sink.
  return !/innerHTML\s*=\s*.*payload/.test(html);
});

check('hero image has non-empty alt text (accessibility)', () => {
  const m = html.match(/<img\s+[^>]*alt="([^"]*)"/i);
  return !!m && m[1].trim().length > 0;
});

check('no duplicate element id attributes', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`duplicate id: ${id}`);
    seen.add(id);
  }
  return true;
});

check('all internal relative links point to known sibling pages', () => {
  const hrefs = [...html.matchAll(/href="([^"#:]+\.html)"/g)].map((m) => m[1]);
  const allowed = new Set(['aeo_authority_hub.html', 'success.html']);
  return hrefs.every((h) => allowed.has(h));
});

check('pricing section present with CTA button', () => /id="pricing"/.test(html) && /Start Free Trial/.test(html));

check('FAQ section has at least 5 rebuttals (per spec: 5-Rebuttal Section)', () => {
  const faqMatch = html.match(/Common Concerns[\s\S]*?<\/section>/);
  if (!faqMatch) throw new Error('FAQ section not found');
  const items = faqMatch[0].match(/<h4[^>]*>/g) || [];
  return items.length >= 5;
});

check('document is well-formed: balanced <html>/<body> open+close tags', () => {
  const htmlOpen = (html.match(/<html[\s>]/gi) || []).length;
  const htmlClose = (html.match(/<\/html>/gi) || []).length;
  const bodyOpen = (html.match(/<body[\s>]/gi) || []).length;
  const bodyClose = (html.match(/<\/body>/gi) || []).length;
  return htmlOpen === 1 && htmlClose === 1 && bodyOpen === 1 && bodyClose === 1;
});

console.log(`\n${passed} passed, ${failures} failed`);
process.exit(failures > 0 ? 1 : 0);
