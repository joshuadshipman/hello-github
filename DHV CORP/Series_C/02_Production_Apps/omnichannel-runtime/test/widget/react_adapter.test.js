'use strict';

/**
 * Unit Test Suite for React Adapter (OMNI-CHAT-026)
 * ==================================================
 * Authority: Law T3.1 / T4.2 / DoD OMNI-CHAT-026
 *
 * Requirements:
 * 1. Physical existence and non-empty content for AgentAngelChat.jsx and README.md.
 * 2. Text and AST-level tests asserting the export name is AgentAngelChat.
 * 3. Asserts that no network URL (http:// or https://) is hard-coded.
 * 4. Asserts props tenant, apiBase, locale, theme are accepted.
 * 5. Asserts cleanup on unmount logic is present (removes widget elements, resets window state).
 * 6. Asserts clean-room invariants: zero process.env, zero console.*, zero Math.random.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let acorn = null;
try {
  acorn = require('acorn');
} catch (_) {
  acorn = null;
}

const JSX_PATH = path.resolve(__dirname, '../../widget/react/AgentAngelChat.jsx');
const README_PATH = path.resolve(__dirname, '../../widget/react/README.md');

describe('React Adapter Core (OMNI-CHAT-026)', () => {
  it('verifies AgentAngelChat.jsx exists and has non-empty content', () => {
    assert.ok(fs.existsSync(JSX_PATH), `Missing component: ${JSX_PATH}`);
    const stat = fs.statSync(JSX_PATH);
    assert.ok(stat.size > 0, 'AgentAngelChat.jsx must not be empty');
  });

  it('asserts the export name is AgentAngelChat via text inspection', () => {
    const content = fs.readFileSync(JSX_PATH, 'utf8');

    // Named export check
    assert.ok(
      /export\s+(const|function)\s+AgentAngelChat\b/.test(content),
      'Must contain named export AgentAngelChat'
    );

    // Default export check
    assert.ok(
      /export\s+default\s+AgentAngelChat\b/.test(content),
      'Must contain default export AgentAngelChat'
    );
  });

  it('asserts the export name is AgentAngelChat via AST inspection', () => {
    const content = fs.readFileSync(JSX_PATH, 'utf8');
    if (!acorn) return;

    // Strip JSX tags to parse pure ES Module AST
    const stripped = content.replace(/<[^>]+>/g, 'null');
    const ast = acorn.parse(stripped, { ecmaVersion: 'latest', sourceType: 'module' });

    // Validate named export
    const namedExport = ast.body.find((node) => node.type === 'ExportNamedDeclaration');
    assert.ok(namedExport, 'AST must have ExportNamedDeclaration');
    assert.equal(namedExport.declaration.id.name, 'AgentAngelChat');

    // Validate default export
    const defaultExport = ast.body.find((node) => node.type === 'ExportDefaultDeclaration');
    assert.ok(defaultExport, 'AST must have ExportDefaultDeclaration');
    assert.equal(defaultExport.declaration.name, 'AgentAngelChat');
  });

  it('asserts that component accepts props tenant, apiBase, locale, theme', () => {
    const content = fs.readFileSync(JSX_PATH, 'utf8');

    assert.ok(content.includes('tenant'), 'Must accept tenant prop');
    assert.ok(content.includes('apiBase'), 'Must accept apiBase prop');
    assert.ok(content.includes('locale'), 'Must accept locale prop');
    assert.ok(content.includes('theme'), 'Must accept theme prop');

    if (acorn) {
      const stripped = content.replace(/<[^>]+>/g, 'null');
      const ast = acorn.parse(stripped, { ecmaVersion: 'latest', sourceType: 'module' });
      const namedExport = ast.body.find((node) => node.type === 'ExportNamedDeclaration');
      const fn = namedExport.declaration;
      assert.ok(fn.params && fn.params.length > 0, 'Function must declare props parameter');
      const paramPattern = fn.params[0];
      assert.equal(paramPattern.type, 'ObjectPattern', 'Props must be destructured object');

      const propNames = paramPattern.properties.map((p) => p.key.name);
      assert.ok(propNames.includes('tenant'), 'Destructured props must include tenant');
      assert.ok(propNames.includes('apiBase'), 'Destructured props must include apiBase');
      assert.ok(propNames.includes('locale'), 'Destructured props must include locale');
      assert.ok(propNames.includes('theme'), 'Destructured props must include theme');
    }
  });

  it('asserts that no network URL is hard-coded anywhere in the component', () => {
    const content = fs.readFileSync(JSX_PATH, 'utf8');

    assert.equal(
      content.includes('http://'),
      false,
      'Hardcoded http:// URL is prohibited in React adapter'
    );
    assert.equal(
      content.includes('https://'),
      false,
      'Hardcoded https:// URL is prohibited in React adapter'
    );
    assert.equal(
      content.includes('agentangel.io'),
      false,
      'Hardcoded domain name is prohibited in React adapter'
    );
  });

  it('asserts useEffect hook mounts vanilla widget with data attributes', () => {
    const content = fs.readFileSync(JSX_PATH, 'utf8');

    assert.ok(content.includes('useEffect'), 'Must use useEffect hook');
    assert.ok(content.includes('data-tenant'), 'Must set data-tenant attribute');
    assert.ok(content.includes('data-api-base'), 'Must set data-api-base attribute');
    assert.ok(content.includes('data-locale'), 'Must set data-locale attribute');
  });

  it('asserts cleanup on unmount logic removes widget elements and resets global state', () => {
    const content = fs.readFileSync(JSX_PATH, 'utf8');

    // Returns a cleanup function from useEffect
    assert.ok(
      /return\s*\(\)\s*=>/.test(content),
      'useEffect must return an unmount cleanup function'
    );

    // Removes injected script
    assert.ok(
      content.includes('removeChild'),
      'Cleanup must remove elements via removeChild'
    );

    // Removes widget host root
    assert.ok(
      content.includes('agentangel-chat-widget-root'),
      'Cleanup must target agentangel-chat-widget-root element'
    );

    // Resets loaded flag
    assert.ok(
      content.includes('__AgentAngelChatWidgetLoaded'),
      'Cleanup must reset global __AgentAngelChatWidgetLoaded flag'
    );
  });

  it('verifies clean-room invariants: zero process.env, zero console.*, zero Math.random', () => {
    const content = fs.readFileSync(JSX_PATH, 'utf8');

    assert.equal(
      (content.match(/process\.env/g) || []).length,
      0,
      'Must have zero process.env in component'
    );
    assert.equal(
      (content.match(/console\./g) || []).length,
      0,
      'Must have zero console.* calls in component'
    );
    assert.equal(
      (content.match(/Math\.random/g) || []).length,
      0,
      'Must have zero Math.random in component'
    );
  });

  it('verifies README.md documentation covers AgentAngelChat props and unmount lifecycle', () => {
    assert.ok(fs.existsSync(README_PATH), `Missing README: ${README_PATH}`);
    const content = fs.readFileSync(README_PATH, 'utf8');

    assert.ok(content.includes('AgentAngelChat'), 'README must document AgentAngelChat component');
    assert.ok(content.includes('tenant'), 'README must document tenant prop');
    assert.ok(content.includes('apiBase'), 'README must document apiBase prop');
    assert.ok(content.includes('locale'), 'README must document locale prop');
    assert.ok(content.includes('theme'), 'README must document theme prop');
    assert.ok(content.includes('unmount'), 'README must explain unmount cleanup behavior');
  });
});
