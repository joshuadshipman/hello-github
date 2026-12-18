'use strict';

/**
 * Unit Test Suite for Demo Widget Simulation Label (OMNI-CHAT-001)
 *
 * Requirements:
 * 1. Native node:test suite reading widget file text.
 * 2. Asserts English simulation label string exists.
 * 3. Asserts Spanish simulation label string exists.
 * 4. Asserts setAttribute('data-simulation', 'true') exists.
 * 5. Asserts id="aa-demo-sim-label" exists in panel header.
 * 6. Asserts title attribute exists on id="aa-demo-trigger".
 * 7. Invariant: package.json untouched, zero ambient process.env, zero console.*.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const WIDGET_PATH = path.resolve(__dirname, '../widget/demo_widget.js');

describe('Demo Widget Simulation Label (OMNI-CHAT-001)', () => {
  const widgetContent = fs.readFileSync(WIDGET_PATH, 'utf8');

  it('asserts English simulation label string exists in widget file', () => {
    const enString = 'Simulated demo — scripted, not a live agent';
    assert.ok(
      widgetContent.includes(enString),
      `Expected widget to contain English simulation label: "${enString}"`
    );
  });

  it('asserts Spanish simulation label string exists in widget file', () => {
    const esString = 'Demostración simulada — guion, no es un agente en vivo';
    assert.ok(
      widgetContent.includes(esString),
      `Expected widget to contain Spanish simulation label: "${esString}"`
    );
  });

  it('asserts setAttribute("data-simulation", "true") exists on widget root', () => {
    assert.ok(
      widgetContent.includes("setAttribute('data-simulation', 'true')") ||
      widgetContent.includes('setAttribute("data-simulation", "true")'),
      "Expected setAttribute('data-simulation', 'true') in widget source"
    );
  });

  it('asserts id="aa-demo-sim-label" exists for persistent panel header label', () => {
    assert.ok(
      widgetContent.includes('id="aa-demo-sim-label"') ||
      widgetContent.includes("id='aa-demo-sim-label'"),
      'Expected element with id="aa-demo-sim-label" in widget markup'
    );
  });

  it('asserts title attribute exists on id="aa-demo-trigger"', () => {
    const triggerMatch = widgetContent.match(/<[^>]*id=["']aa-demo-trigger["'][^>]*>/) ||
                         widgetContent.match(/<[^>]*title=["'][^"']*["'][^>]*id=["']aa-demo-trigger["'][^>]*>/);
    assert.ok(triggerMatch, 'Expected element with id="aa-demo-trigger" in widget template');
    const triggerTag = triggerMatch[0];
    assert.ok(
      triggerTag.includes('title='),
      `Expected title attribute on trigger element, got: ${triggerTag}`
    );
    assert.ok(
      triggerTag.includes('Simulated demo — scripted, not a live agent'),
      'Expected title attribute to contain simulation warning text'
    );
  });
});
