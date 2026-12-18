'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  classifyKeyword,
  isOptOutKeyword,
  isOptInKeyword,
  isHelpKeyword,
  normalizeMessage,
  KEYWORD_CLASSES,
  STOP_KEYWORDS,
  HELP_KEYWORDS,
  START_KEYWORDS
} = require('../../src/consent/keywords');

test('Consent Keyword Classifier (OMNI-SMS-003)', async (suite) => {
  await suite.test('Invariants: zero module imports and zero process.env', () => {
    const srcPath = path.resolve(__dirname, '../../src/consent/keywords.js');
    const content = fs.readFileSync(srcPath, 'utf8');

    // DoD check: keywords.js must have zero require() calls
    const requireMatches = content.match(/require\(/g) || [];
    assert.equal(requireMatches.length, 0, 'keywords.js must contain zero require( calls');

    // Invariant: zero process.env
    assert.equal(content.includes('process.env'), false, 'keywords.js must contain zero process.env');
  });

  await suite.test('DoD: Table-driven test suite with >=30 distinct cases', () => {
    const TEST_CASES = [
      // 1-10: Legacy PA/LeadRecall/tcpa.js OPT_OUT_WORDS
      { input: 'STOP', expected: 'STOP', desc: 'Exact STOP' },
      { input: 'STOPALL', expected: 'STOP', desc: 'Exact STOPALL' },
      { input: 'STOP ALL', expected: 'STOP', desc: 'Exact STOP ALL with space' },
      { input: 'UNSUBSCRIBE', expected: 'STOP', desc: 'Exact UNSUBSCRIBE' },
      { input: 'CANCEL', expected: 'STOP', desc: 'Exact CANCEL' },
      { input: 'END', expected: 'STOP', desc: 'Exact END' },
      { input: 'QUIT', expected: 'STOP', desc: 'Exact QUIT' },
      { input: 'REVOKE', expected: 'STOP', desc: 'Exact REVOKE' },
      { input: 'OPTOUT', expected: 'STOP', desc: 'Exact OPTOUT' },
      { input: 'OPT OUT', expected: 'STOP', desc: 'Exact OPT OUT with space' },

      // 11-13: Legacy PA/LeadRecall/tcpa.js OPT_IN_WORDS
      { input: 'START', expected: 'START', desc: 'Exact START' },
      { input: 'YES', expected: 'START', desc: 'Exact YES' },
      { input: 'UNSTOP', expected: 'START', desc: 'Exact UNSTOP' },

      // 14-15: Legacy PA/LeadRecall/tcpa.js HELP_WORDS
      { input: 'HELP', expected: 'HELP', desc: 'Exact HELP' },
      { input: 'INFO', expected: 'HELP', desc: 'Exact INFO' },

      // 16-21: Spanish keywords
      { input: 'ALTO', expected: 'STOP', desc: 'Spanish ALTO' },
      { input: 'PARAR', expected: 'STOP', desc: 'Spanish PARAR' },
      { input: 'BAJA', expected: 'STOP', desc: 'Spanish BAJA' },
      { input: 'AYUDA', expected: 'HELP', desc: 'Spanish AYUDA' },
      { input: 'INICIAR', expected: 'START', desc: 'Spanish INICIAR' },
      { input: 'SUBSCRIBE', expected: 'START', desc: 'English SUBSCRIBE' },

      // 22-29: Case insensitivity and whitespace variations
      { input: 'stop', expected: 'STOP', desc: 'Lowercase stop' },
      { input: 'Stop', expected: 'STOP', desc: 'Titlecase Stop' },
      { input: '  cancel  ', expected: 'STOP', desc: 'Padded cancel' },
      { input: 'help', expected: 'HELP', desc: 'Lowercase help' },
      { input: 'ayuda', expected: 'HELP', desc: 'Lowercase ayuda' },
      { input: 'start', expected: 'START', desc: 'Lowercase start' },
      { input: 'yes', expected: 'START', desc: 'Lowercase yes' },
      { input: '  opt   out  ', expected: 'STOP', desc: 'Multiple spaces opt   out' },

      // 30-37: Punctuation stripping
      { input: 'STOP!', expected: 'STOP', desc: 'Exclamation STOP!' },
      { input: 'Stop.', expected: 'STOP', desc: 'Period Stop.' },
      { input: '¿AYUDA?', expected: 'HELP', desc: 'Spanish question marks ¿AYUDA?' },
      { input: '¡ALTO!', expected: 'STOP', desc: 'Spanish exclamation marks ¡ALTO!' },
      { input: 'opt-out', expected: 'STOP', desc: 'Hyphenated opt-out' },
      { input: 'stop-all', expected: 'STOP', desc: 'Hyphenated stop-all' },
      { input: '#STOP', expected: 'STOP', desc: 'Hashtag #STOP' },
      { input: '"HELP"', expected: 'HELP', desc: 'Quoted "HELP"' },

      // 38-48: Natural language sentences and non-matching inputs (must return NONE)
      { input: 'stop calling me please', expected: 'NONE', desc: 'Natural language stop calling me please' },
      { input: 'please help me with my claim', expected: 'NONE', desc: 'Conversational please help me' },
      { input: 'can you stop by tomorrow', expected: 'NONE', desc: 'Conversational can you stop by' },
      { input: 'yes please schedule the inspection', expected: 'NONE', desc: 'Conversational yes please' },
      { input: 'info on my deductible', expected: 'NONE', desc: 'Conversational info on my deductible' },
      { input: 'I want to start a new claim', expected: 'NONE', desc: 'Conversational I want to start' },
      { input: 'unsub', expected: 'NONE', desc: 'Partial abbreviation unsub' },
      { input: 'hello', expected: 'NONE', desc: 'Greeting hello' },
      { input: '', expected: 'NONE', desc: 'Empty string' },
      { input: '   ', expected: 'NONE', desc: 'Whitespace only' },
      { input: null, expected: 'NONE', desc: 'Null input' },
      { input: undefined, expected: 'NONE', desc: 'Undefined input' },
      { input: 12345, expected: 'NONE', desc: 'Numeric input' }
    ];

    // Assert minimum table size of 30 cases
    assert.ok(TEST_CASES.length >= 30, `Test table must contain >= 30 cases, got ${TEST_CASES.length}`);

    // Run table tests
    for (const testCase of TEST_CASES) {
      const result = classifyKeyword(testCase.input);
      assert.equal(
        result,
        testCase.expected,
        `Failed for case "${testCase.desc}": input "${testCase.input}" expected "${testCase.expected}", got "${result}"`
      );
    }
  });

  await suite.test('DoD: classifyKeyword("stop calling me please") strictly returns NONE', () => {
    assert.equal(classifyKeyword('stop calling me please'), 'NONE');
    assert.equal(classifyKeyword('STOP CALLING ME PLEASE'), 'NONE');
    assert.equal(classifyKeyword('Stop calling me, please!'), 'NONE');
  });

  await suite.test('Legacy tcpa.js equivalence check', () => {
    // Equivalent lists from PA/LeadRecall/tcpa.js
    const LEGACY_OPT_OUT = [
      'STOP', 'STOPALL', 'STOP ALL', 'UNSUBSCRIBE',
      'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT', 'OPT OUT'
    ];
    const LEGACY_OPT_IN = ['START', 'YES', 'UNSTOP'];
    const LEGACY_HELP = ['HELP', 'INFO'];

    for (const word of LEGACY_OPT_OUT) {
      assert.equal(classifyKeyword(word), KEYWORD_CLASSES.STOP, `Legacy opt-out word ${word} must classify as STOP`);
      assert.equal(isOptOutKeyword(word), true);
    }

    for (const word of LEGACY_OPT_IN) {
      assert.equal(classifyKeyword(word), KEYWORD_CLASSES.START, `Legacy opt-in word ${word} must classify as START`);
      assert.equal(isOptInKeyword(word), true);
    }

    for (const word of LEGACY_HELP) {
      assert.equal(classifyKeyword(word), KEYWORD_CLASSES.HELP, `Legacy help word ${word} must classify as HELP`);
      assert.equal(isHelpKeyword(word), true);
    }
  });

  await suite.test('Spanish keywords classification check', () => {
    assert.equal(classifyKeyword('alto'), 'STOP');
    assert.equal(classifyKeyword('ALTO'), 'STOP');
    assert.equal(classifyKeyword('parar'), 'STOP');
    assert.equal(classifyKeyword('PARAR'), 'STOP');
    assert.equal(classifyKeyword('baja'), 'STOP');
    assert.equal(classifyKeyword('BAJA'), 'STOP');

    assert.equal(classifyKeyword('ayuda'), 'HELP');
    assert.equal(classifyKeyword('AYUDA'), 'HELP');

    assert.equal(classifyKeyword('iniciar'), 'START');
    assert.equal(classifyKeyword('INICIAR'), 'START');
  });

  await suite.test('normalizeMessage edge cases and invariants', () => {
    assert.equal(normalizeMessage(''), '');
    assert.equal(normalizeMessage(null), '');
    assert.equal(normalizeMessage(undefined), '');
    assert.equal(normalizeMessage({}), '');
    assert.equal(normalizeMessage('   Hello, World!   '), 'HELLO WORLD');
    assert.equal(normalizeMessage('opt-out'), 'OPT OUT');
    assert.equal(normalizeMessage('opt_out'), 'OPT OUT');
    assert.equal(normalizeMessage('¡Hola! ¿Cómo estás?'), 'HOLA CÓMO ESTÁS');
  });
});
