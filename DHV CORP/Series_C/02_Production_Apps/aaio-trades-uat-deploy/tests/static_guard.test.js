'use strict';

/**
 * Unit Test Suite for Static Asset Guard (OMNI-SEC-027)
 * ======================================================
 * Tests path blocking against sensitive server files and data leakage.
 *
 * Rules verified:
 * - Blocked directories: /data/**, /api/**, /lib/**, /tests/**, /node_modules/**, /assets/archive_migration/**
 * - Blocked dotfiles: /.env, /.git/**, etc.
 * - Blocked extensions: *.jsonl, *.md, *.ps1, *.mjs
 * - Blocked files: server.js, package.json, package-lock.json, Dockerfile, compose.yaml
 * - Blocked root-level *.js and *.json
 * - Allowed public assets: /, /index.html, /assets/js/lead-capture.js, /widget/demo_widget.js, CSS, PNG
 * - Directory traversal defenses (%2e%2e, ..)
 * - Middleware contract: 404 on blocked path, next() on allowed path
 * - Clean-room compliance: zero process.env, zero console.*
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { isBlockedPath, staticGuardMiddleware } = require('../lib/static_guard');

describe('Static Asset Guard (OMNI-SEC-027)', () => {
  describe('isBlockedPath Table-Driven Rule Evaluation', () => {
    const blockedCases = [
      // Sensitive directories
      { path: '/data/leads/LEAD_INTAKE.jsonl', reason: '/data/** directory' },
      { path: '/data/secret.txt', reason: '/data/** directory' },
      { path: '/data', reason: '/data directory itself' },
      { path: '/api/chat.js', reason: '/api/** directory' },
      { path: '/lib/static_guard.js', reason: '/lib/** directory' },
      { path: '/tests/static_guard.test.js', reason: '/tests/** directory' },
      { path: '/node_modules/express/package.json', reason: '/node_modules/** directory' },
      { path: '/assets/archive_migration/legacy.html', reason: '/assets/archive_migration/** directory' },

      // Dotfiles
      { path: '/.env', reason: 'Root dotfile' },
      { path: '/.env.local', reason: 'Dotfile variant' },
      { path: '/.git/config', reason: 'Git repository directory' },
      { path: '/assets/.hidden/secret.png', reason: 'Nested dotfile' },

      // Blocked extensions
      { path: '/leads.jsonl', reason: '.jsonl extension' },
      { path: '/assets/data.jsonl', reason: 'Nested .jsonl extension' },
      { path: '/README.md', reason: '.md extension' },
      { path: '/docs/architecture.md', reason: 'Nested .md extension' },
      { path: '/scripts/deploy.ps1', reason: '.ps1 extension' },
      { path: '/module.mjs', reason: '.mjs extension' },

      // Specific protected files
      { path: '/server.js', reason: 'server.js file' },
      { path: '/package.json', reason: 'package.json file' },
      { path: '/package-lock.json', reason: 'package-lock.json file' },
      { path: '/Dockerfile', reason: 'Dockerfile' },
      { path: '/dockerfile', reason: 'dockerfile case-insensitive' },
      { path: '/compose.yaml', reason: 'compose.yaml' },

      // Root-level *.js and *.json files
      { path: '/provision_number.js', reason: 'Root level .js file' },
      { path: '/app.js', reason: 'Root level .js file' },
      { path: '/config.json', reason: 'Root level .json file' },

      // Directory traversal attacks
      { path: '/%2e%2e/data/leads/LEAD_INTAKE.jsonl', reason: 'Encoded traversal to data' },
      { path: '/assets/..%2fpackage.json', reason: 'Encoded traversal to package.json' },
      { path: '/assets/../server.js', reason: 'Literal traversal to server.js' },
      { path: '/public/../../.env', reason: 'Multiple traversal to .env' }
    ];

    for (const { path: testPath, reason } of blockedCases) {
      it(`blocks sensitive path "${testPath}" (${reason})`, () => {
        assert.equal(
          isBlockedPath(testPath),
          true,
          `Expected "${testPath}" to be BLOCKED (${reason})`
        );
      });
    }

    const allowedCases = [
      { path: '/', reason: 'Root index route' },
      { path: '/index.html', reason: 'Public landing page' },
      { path: '/index', reason: 'Index route without extension' },
      { path: '/assets/js/lead-capture.js', reason: 'Client-side script in assets/js/' },
      { path: '/widget/demo_widget.js', reason: 'Client-side widget in widget/' },
      { path: '/assets/css/style.css', reason: 'CSS stylesheet' },
      { path: '/assets/HeadsetHaloStaryGreyBackPlatnium.png', reason: 'Brand image asset' },
      { path: '/favicon.ico', reason: 'Favicon' },
      { path: '/privacy.html', reason: 'Public legal page' },
      { path: '/terms.html', reason: 'Public terms page' }
    ];

    for (const { path: testPath, reason } of allowedCases) {
      it(`allows public asset "${testPath}" (${reason})`, () => {
        assert.equal(
          isBlockedPath(testPath),
          false,
          `Expected "${testPath}" to be ALLOWED (${reason})`
        );
      });
    }
  });

  describe('staticGuardMiddleware Express Integration', () => {
    it('responds with 404 when requested path is blocked', () => {
      let statusCalledWith = null;
      let sentBody = null;
      let nextCalled = false;

      const req = { path: '/package.json' };
      const res = {
        status(code) {
          statusCalledWith = code;
          return this;
        },
        send(body) {
          sentBody = body;
          return this;
        }
      };
      const next = () => {
        nextCalled = true;
      };

      staticGuardMiddleware(req, res, next);

      assert.equal(statusCalledWith, 404);
      assert.equal(sentBody, 'Not Found');
      assert.equal(nextCalled, false, 'next() must NOT be called on blocked path');
    });

    it('invokes next() when requested path is allowed public asset', () => {
      let statusCalledWith = null;
      let nextCalled = false;

      const req = { path: '/assets/js/lead-capture.js' };
      const res = {
        status(code) {
          statusCalledWith = code;
          return this;
        },
        send() {
          return this;
        }
      };
      const next = () => {
        nextCalled = true;
      };

      staticGuardMiddleware(req, res, next);

      assert.equal(statusCalledWith, null, 'res.status must not be called on allowed path');
      assert.equal(nextCalled, true, 'next() must be called on allowed path');
    });
  });

  describe('Clean-Room Invariants', () => {
    it('verifies lib/static_guard.js has zero process.env and zero console.*', () => {
      const code = fs.readFileSync(path.resolve(__dirname, '../lib/static_guard.js'), 'utf8');

      assert.equal((code.match(/process\.env/g) || []).length, 0, 'Must have zero process.env');
      assert.equal((code.match(/console\./g) || []).length, 0, 'Must have zero console.*');
      assert.equal(/\/\/\s*\.\.\./.test(code), false, 'Must not contain ellipsis tokens');
    });
  });
});
