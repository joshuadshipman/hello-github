'use strict';

/**
 * Unit Test Suite for Simulated Claims Surfaces Demonstration Labels (OMNI-CHAT-002)
 *
 * Requirements:
 * 1. Native node:test suite reading target file texts.
 * 2. Asserts assets/webchat_widget.js contains the notice inside the header between
 *    id="aa-modal-status" and id="aa-modal-close-btn".
 * 3. Asserts negligence_audit.html contains the notice between <!-- MAIN WORKSPACE -->
 *    and <div class="workspace-grid">.
 * 4. Asserts claims.html contains the notice directly above the simulated demo section.
 * 5. Asserts each of the three files contains:
 *    - '<div class="sim-notice" data-simulation="true">Demonstration data — not live results' exactly once
 *    - 'Datos de demostración — no son resultados en vivo' exactly once.
 * 6. Clean-room invariants: zero process.env, zero console.*.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const WIDGET_PATH = path.resolve(__dirname, '../assets/webchat_widget.js');
const NEGLIGENCE_PATH = path.resolve(__dirname, '../negligence_audit.html');
const CLAIMS_PATH = path.resolve(__dirname, '../claims.html');

const NOTICE_OPENING = '<div class="sim-notice" data-simulation="true">Demonstration data — not live results';
const NOTICE_ES = 'Datos de demostración — no son resultados en vivo';

describe('Simulated Claims Surfaces Demonstration Labels (OMNI-CHAT-002)', () => {
  it('asserts webchat_widget.js contains the notice between aa-modal-status and aa-modal-close-btn', () => {
    assert.ok(fs.existsSync(WIDGET_PATH), `Widget file missing: ${WIDGET_PATH}`);
    const content = fs.readFileSync(WIDGET_PATH, 'utf8');

    assert.ok(
      content.includes(NOTICE_OPENING),
      'webchat_widget.js must contain notice opening and English text'
    );
    assert.ok(
      content.includes(NOTICE_ES),
      'webchat_widget.js must contain Spanish disclaimer text'
    );

    const statusIdx = content.indexOf('id="aa-modal-status"');
    const closeBtnIdx = content.indexOf('id="aa-modal-close-btn"');
    const noticeIdx = content.indexOf(NOTICE_OPENING);

    assert.ok(statusIdx > -1, 'id="aa-modal-status" must exist in webchat_widget.js');
    assert.ok(closeBtnIdx > -1, 'id="aa-modal-close-btn" must exist in webchat_widget.js');
    assert.ok(
      noticeIdx > statusIdx && noticeIdx < closeBtnIdx,
      'Notice in webchat_widget.js must be located after id="aa-modal-status" and before id="aa-modal-close-btn"'
    );
  });

  it('asserts negligence_audit.html contains the notice between <!-- MAIN WORKSPACE --> and workspace-grid', () => {
    assert.ok(fs.existsSync(NEGLIGENCE_PATH), `Negligence audit file missing: ${NEGLIGENCE_PATH}`);
    const content = fs.readFileSync(NEGLIGENCE_PATH, 'utf8');

    assert.ok(
      content.includes(NOTICE_OPENING),
      'negligence_audit.html must contain notice opening and English text'
    );
    assert.ok(
      content.includes(NOTICE_ES),
      'negligence_audit.html must contain Spanish disclaimer text'
    );

    const workspaceCommentIdx = content.indexOf('<!-- MAIN WORKSPACE -->');
    const workspaceGridIdx = content.indexOf('<div class="workspace-grid">');
    const noticeIdx = content.indexOf(NOTICE_OPENING);

    assert.ok(workspaceCommentIdx > -1, '<!-- MAIN WORKSPACE --> must exist in negligence_audit.html');
    assert.ok(workspaceGridIdx > -1, '<div class="workspace-grid"> must exist in negligence_audit.html');
    assert.ok(
      noticeIdx > workspaceCommentIdx && noticeIdx < workspaceGridIdx,
      'Notice in negligence_audit.html must be located after <!-- MAIN WORKSPACE --> and before <div class="workspace-grid">'
    );
  });

  it('asserts claims.html contains the notice directly above the simulated demo section', () => {
    assert.ok(fs.existsSync(CLAIMS_PATH), `Claims file missing: ${CLAIMS_PATH}`);
    const content = fs.readFileSync(CLAIMS_PATH, 'utf8');

    assert.ok(
      content.includes(NOTICE_OPENING),
      'claims.html must contain notice opening and English text'
    );
    assert.ok(
      content.includes(NOTICE_ES),
      'claims.html must contain Spanish disclaimer text'
    );

    const noticeIdx = content.indexOf(NOTICE_OPENING);
    if (content.includes('id="wt-content-1"') && content.includes('<div class="mock-terminal">')) {
      const wtIdx = content.indexOf('id="wt-content-1"');
      const terminalIdx = content.indexOf('<div class="mock-terminal">');
      assert.ok(
        noticeIdx > wtIdx && noticeIdx < terminalIdx,
        'Notice in claims.html must be located between id="wt-content-1" and <div class="mock-terminal">'
      );
    } else {
      const demoIdx = content.indexOf('id="telepathy-demo"');
      assert.ok(demoIdx > -1, 'Simulated demo section id="telepathy-demo" must exist in claims.html');
      assert.ok(
        noticeIdx < demoIdx,
        'Notice in claims.html must be placed directly above the simulated demo section'
      );
    }
  });

  it('asserts exact-count invariant: each of the three files contains the notice strings exactly once', () => {
    const files = [
      { name: 'webchat_widget.js', path: WIDGET_PATH },
      { name: 'negligence_audit.html', path: NEGLIGENCE_PATH },
      { name: 'claims.html', path: CLAIMS_PATH }
    ];

    for (const file of files) {
      const content = fs.readFileSync(file.path, 'utf8');
      const enMatches = (content.match(/<div class="sim-notice" data-simulation="true">Demonstration data — not live results/g) || []).length;
      const esMatches = (content.match(/Datos de demostración — no son resultados en vivo/g) || []).length;

      assert.equal(
        enMatches,
        1,
        `Expected ${file.name} to contain the notice opening string exactly once, got ${enMatches}`
      );
      assert.equal(
        esMatches,
        1,
        `Expected ${file.name} to contain the Spanish disclaimer string exactly once, got ${esMatches}`
      );
    }
  });
});
