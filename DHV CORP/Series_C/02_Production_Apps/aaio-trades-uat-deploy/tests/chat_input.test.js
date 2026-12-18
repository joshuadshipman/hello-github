'use strict';

/**
 * Unit Test Suite for Homepage Chat Function Input Validation (OMNI-SEC-022)
 *
 * Requirements:
 * 1. message must be a string of 1..2000 chars; otherwise return 400.
 * 2. history must be an array of at most 20 items, each {role: "user"|"model", parts:[{text<=2000}]};
 *    otherwise return 400. Any other role is rejected.
 * 3. Clean-room compliance: 0 process.env, 0 console.*.
 * 4. REMAINING RISKS documentation asserted:
 *    - no rate limiting or auth on this function
 *    - @google/generative-ai is not declared in APP/package.json
 *    - no live page calls it
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  validateChatInput,
  validateMessage,
  validateHistory,
  MAX_MESSAGE_LENGTH,
  MIN_MESSAGE_LENGTH,
  MAX_HISTORY_LENGTH,
  MAX_PART_TEXT_LENGTH,
  ALLOWED_ROLES,
  REMAINING_RISKS
} = require('../lib/chat_input');

const chatHandler = require('../api/chat');

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    ended: false,
    body: null,
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      this.ended = true;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    }
  };
}

describe('Homepage Chat Input Validation (OMNI-SEC-022)', () => {
  describe('Message Field Validation (1..2000 chars)', () => {
    it('accepts valid string message of boundary lengths (1 and 2000 chars)', () => {
      assert.strictEqual(validateMessage('a').valid, true);
      assert.strictEqual(validateMessage('Hello, world!').valid, true);
      assert.strictEqual(validateMessage('x'.repeat(2000)).valid, true);
    });

    it('rejects missing, undefined, null, or empty string message', () => {
      assert.strictEqual(validateMessage(undefined).valid, false);
      assert.strictEqual(validateMessage(null).valid, false);
      assert.strictEqual(validateMessage('').valid, false);
    });

    it('rejects non-string message types (number, boolean, object, array)', () => {
      assert.strictEqual(validateMessage(12345).valid, false);
      assert.strictEqual(validateMessage(true).valid, false);
      assert.strictEqual(validateMessage({ text: 'hi' }).valid, false);
      assert.strictEqual(validateMessage(['hello']).valid, false);
    });

    it('rejects message exceeding 2000 characters', () => {
      const overLong = 'a'.repeat(2001);
      const res = validateMessage(overLong);
      assert.strictEqual(res.valid, false);
      assert.strictEqual(res.error, 'invalid_message_length');
    });
  });

  describe('History Field Validation (max 20 items, {role, parts})', () => {
    it('accepts undefined, null, or empty array history', () => {
      assert.strictEqual(validateHistory(undefined).valid, true);
      assert.strictEqual(validateHistory(null).valid, true);
      assert.strictEqual(validateHistory([]).valid, true);
    });

    it('accepts valid history with up to 20 items and allowed roles ("user", "model")', () => {
      const validHistory = [
        { role: 'user', parts: [{ text: 'Hello' }] },
        { role: 'model', parts: [{ text: 'Hi! How can I help you?' }] }
      ];
      assert.strictEqual(validateHistory(validHistory).valid, true);

      const twentyItems = [];
      for (let i = 0; i < 20; i++) {
        twentyItems.push({
          role: i % 2 === 0 ? 'user' : 'model',
          parts: [{ text: `Turn ${i} with text` }]
        });
      }
      assert.strictEqual(validateHistory(twentyItems).valid, true);
    });

    it('accepts part text up to exactly 2000 characters', () => {
      const boundaryHistory = [
        { role: 'user', parts: [{ text: 'x'.repeat(2000) }] }
      ];
      assert.strictEqual(validateHistory(boundaryHistory).valid, true);
    });

    it('rejects non-array history (string, number, object)', () => {
      assert.strictEqual(validateHistory('some history').valid, false);
      assert.strictEqual(validateHistory(42).valid, false);
      assert.strictEqual(validateHistory({ turn: 1 }).valid, false);
    });

    it('rejects history exceeding 20 items', () => {
      const twentyOneItems = [];
      for (let i = 0; i < 21; i++) {
        twentyOneItems.push({
          role: 'user',
          parts: [{ text: `Turn ${i}` }]
        });
      }
      const res = validateHistory(twentyOneItems);
      assert.strictEqual(res.valid, false);
      assert.strictEqual(res.error, 'history_too_long');
    });

    it('rejects any role other than "user" or "model" (e.g. "assistant", "system", "admin")', () => {
      const invalidRoles = ['assistant', 'system', 'admin', 'bot', 'human', ''];
      for (const role of invalidRoles) {
        const history = [{ role, parts: [{ text: 'test' }] }];
        const res = validateHistory(history);
        assert.strictEqual(res.valid, false, `Role "${role}" must be rejected`);
        assert.strictEqual(res.error, 'invalid_history_role');
      }
    });

    it('rejects history item missing parts or with empty parts array', () => {
      assert.strictEqual(validateHistory([{ role: 'user' }]).valid, false);
      assert.strictEqual(validateHistory([{ role: 'user', parts: [] }]).valid, false);
      assert.strictEqual(validateHistory([{ role: 'user', parts: 'not-array' }]).valid, false);
    });

    it('rejects part missing text or with non-string text', () => {
      assert.strictEqual(validateHistory([{ role: 'user', parts: [{}] }]).valid, false);
      assert.strictEqual(validateHistory([{ role: 'user', parts: [{ text: 123 }] }]).valid, false);
      assert.strictEqual(validateHistory([{ role: 'user', parts: [{ text: null }] }]).valid, false);
    });

    it('rejects part text exceeding 2000 characters', () => {
      const history = [
        { role: 'user', parts: [{ text: 'x'.repeat(2001) }] }
      ];
      const res = validateHistory(history);
      assert.strictEqual(res.valid, false);
      assert.strictEqual(res.error, 'part_text_too_long');
    });
  });

  describe('Full Payload Validation via validateChatInput', () => {
    it('validates a complete valid chat payload', () => {
      const payload = {
        message: 'I need help filing an insurance claim',
        history: [
          { role: 'user', parts: [{ text: 'Hello' }] },
          { role: 'model', parts: [{ text: 'Welcome to AgentAngel' }] }
        ]
      };
      assert.strictEqual(validateChatInput(payload).valid, true);
    });

    it('rejects non-object payload', () => {
      assert.strictEqual(validateChatInput(null).valid, false);
      assert.strictEqual(validateChatInput('invalid').valid, false);
      assert.strictEqual(validateChatInput([]).valid, false);
    });
  });

  describe('api/chat.js HTTP Endpoint Input Guard Integration', () => {
    it('returns 400 when message is missing or empty', async () => {
      const req = {
        method: 'POST',
        headers: { 'x-forwarded-for': '127.0.0.1' },
        body: { persona: 'claims', message: '' }
      };
      const res = createMockRes();
      await chatHandler(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.ok(res.body.error);
    });

    it('returns 400 when message exceeds 2000 characters', async () => {
      const req = {
        method: 'POST',
        headers: { 'x-forwarded-for': '127.0.0.1' },
        body: { persona: 'claims', message: 'a'.repeat(2001) }
      };
      const res = createMockRes();
      await chatHandler(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.strictEqual(res.body.error, 'invalid_message_length');
    });

    it('returns 400 when history item has invalid role (e.g. "assistant")', async () => {
      const req = {
        method: 'POST',
        headers: { 'x-forwarded-for': '127.0.0.1' },
        body: {
          persona: 'claims',
          message: 'Can I file a claim?',
          history: [{ role: 'assistant', parts: [{ text: 'How can I help?' }] }]
        }
      };
      const res = createMockRes();
      await chatHandler(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.strictEqual(res.body.error, 'invalid_history_role');
    });

    it('returns 400 when history exceeds 20 items', async () => {
      const history = [];
      for (let i = 0; i < 21; i++) {
        history.push({ role: 'user', parts: [{ text: `msg ${i}` }] });
      }
      const req = {
        method: 'POST',
        headers: { 'x-forwarded-for': '127.0.0.1' },
        body: { persona: 'claims', message: 'test', history }
      };
      const res = createMockRes();
      await chatHandler(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.strictEqual(res.body.error, 'history_too_long');
    });

    it('returns 400 when history part text exceeds 2000 characters', async () => {
      const req = {
        method: 'POST',
        headers: { 'x-forwarded-for': '127.0.0.1' },
        body: {
          persona: 'claims',
          message: 'test',
          history: [{ role: 'user', parts: [{ text: 'y'.repeat(2001) }] }]
        }
      };
      const res = createMockRes();
      await chatHandler(req, res);
      assert.strictEqual(res.statusCode, 400);
      assert.strictEqual(res.body.error, 'part_text_too_long');
    });
  });

  describe('Clean-Room Invariants & Remaining Risks Documentation', () => {
    it('asserts 0 process.env access and 0 console.* logging in lib/chat_input.js', () => {
      const filePath = path.resolve(__dirname, '../lib/chat_input.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.strictEqual(
        content.includes('process.env'),
        false,
        'lib/chat_input.js must not contain process.env'
      );
      assert.strictEqual(
        /\bconsole\.(log|warn|error|info|debug)\b/.test(content),
        false,
        'lib/chat_input.js must not contain console.* logging'
      );
    });

    it('asserts 0 process.env access and 0 console.* logging in api/chat.js', () => {
      const filePath = path.resolve(__dirname, '../api/chat.js');
      const content = fs.readFileSync(filePath, 'utf8');
      assert.strictEqual(
        content.includes('process.env'),
        false,
        'api/chat.js must not contain process.env'
      );
      assert.strictEqual(
        /\bconsole\.(log|warn|error|info|debug)\b/.test(content),
        false,
        'api/chat.js must not contain console.* logging'
      );
    });

    it('asserts REMAINING RISKS documentation is explicitly present in lib/chat_input.js and api/chat.js', () => {
      const requiredStatements = [
        'no rate limiting or auth on this function',
        '@google/generative-ai is not declared in APP/package.json',
        'no live page calls it'
      ];

      const inputPath = path.resolve(__dirname, '../lib/chat_input.js');
      const inputContent = fs.readFileSync(inputPath, 'utf8').toLowerCase();

      const apiPath = path.resolve(__dirname, '../api/chat.js');
      const apiContent = fs.readFileSync(apiPath, 'utf8').toLowerCase();

      for (const statement of requiredStatements) {
        assert.ok(
          inputContent.includes(statement.toLowerCase()),
          `lib/chat_input.js must state: "${statement}"`
        );
        assert.ok(
          apiContent.includes(statement.toLowerCase()),
          `api/chat.js must state: "${statement}"`
        );
      }
    });

    it('asserts exports of lib/chat_input.js are frozen', () => {
      const chatInputModule = require('../lib/chat_input');
      assert.ok(Object.isFrozen(chatInputModule), 'module exports must be frozen');
      assert.ok(Object.isFrozen(chatInputModule.ALLOWED_ROLES), 'ALLOWED_ROLES must be frozen');
      assert.ok(Object.isFrozen(chatInputModule.REMAINING_RISKS), 'REMAINING_RISKS must be frozen');
    });
  });
});
