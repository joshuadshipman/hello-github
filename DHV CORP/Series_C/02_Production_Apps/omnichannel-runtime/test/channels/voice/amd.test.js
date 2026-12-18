'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  CLASSIFICATIONS,
  DISPOSITIONS,
  MACHINE_VALUES,
  classifyAnsweredBy,
  isMachine,
  isHumanOrUnknown,
  buildVoicemailScript,
  buildVoicemailTwiML,
  handleAmdResult
} = require('../../../src/channels/voice/amd');

test('amd: All five machine values, in any letter case, classify as MACHINE', () => {
  const machineTestCases = [
    'machine_start',
    'machine_end_beep',
    'machine_end_silence',
    'machine_end_other',
    'fax'
  ];

  for (const raw of machineTestCases) {
    // lowercase
    assert.equal(classifyAnsweredBy(raw), CLASSIFICATIONS.MACHINE, `${raw} should classify as MACHINE`);
    assert.equal(isMachine(raw), true, `${raw} should be recognized as machine`);
    assert.equal(isHumanOrUnknown(raw), false);

    // UPPERCASE
    const upper = raw.toUpperCase();
    assert.equal(classifyAnsweredBy(upper), CLASSIFICATIONS.MACHINE, `${upper} should classify as MACHINE`);
    assert.equal(isMachine(upper), true, `${upper} should be recognized as machine`);

    // MixedCase
    const mixed = raw.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('_');
    assert.equal(classifyAnsweredBy(mixed), CLASSIFICATIONS.MACHINE, `${mixed} should classify as MACHINE`);
    assert.equal(isMachine(mixed), true, `${mixed} should be recognized as machine`);

    // with surrounding whitespace
    assert.equal(classifyAnsweredBy(`  ${raw}  `), CLASSIFICATIONS.MACHINE);
  }
});

test('amd: human in any letter case classifies as HUMAN', () => {
  const humanCases = ['human', 'HUMAN', 'Human', '  human  ', 'HuMaN'];
  for (const val of humanCases) {
    assert.equal(classifyAnsweredBy(val), CLASSIFICATIONS.HUMAN);
    assert.equal(isMachine(val), false);
    assert.equal(isHumanOrUnknown(val), true);
  }
});

test('amd: unknown, empty string, null, and undefined classify as UNKNOWN', () => {
  const unknownCases = [
    'unknown',
    'UNKNOWN',
    'Unknown',
    '',
    '   ',
    null,
    undefined,
    'unrecognized_value',
    123,
    {},
    []
  ];

  for (const val of unknownCases) {
    assert.equal(classifyAnsweredBy(val), CLASSIFICATIONS.UNKNOWN);
    assert.equal(isMachine(val), false);
    assert.equal(isHumanOrUnknown(val), true);
  }
});

test('amd: MACHINE TwiML contains exactly one <Say> with the script and one <Hangup>, in that order', () => {
  const twiml = buildVoicemailTwiML({
    businessName: 'Apex Disaster Recovery',
    callbackNumber: '+15551234567'
  });

  // Exactly one <Say> opening and closing
  const sayOpenMatches = twiml.match(/<Say[\s>]/g) || [];
  const sayCloseMatches = twiml.match(/<\/Say>/g) || [];
  assert.equal(sayOpenMatches.length, 1, 'Must contain exactly one <Say> tag');
  assert.equal(sayCloseMatches.length, 1, 'Must contain exactly one </Say> tag');

  // Exactly one <Hangup>
  const hangupMatches = twiml.match(/<Hangup\s*\/>/g) || [];
  assert.equal(hangupMatches.length, 1, 'Must contain exactly one <Hangup/> tag');

  // In that order: <Say> precedes <Hangup>
  const sayIndex = twiml.indexOf('<Say');
  const hangupIndex = twiml.indexOf('<Hangup');
  assert.ok(sayIndex !== -1, '<Say> must be present');
  assert.ok(hangupIndex !== -1, '<Hangup> must be present');
  assert.ok(sayIndex < hangupIndex, '<Say> must precede <Hangup>');

  // Contains business name and callback number, but no sensitive details
  assert.ok(twiml.includes('Apex Disaster Recovery'));
  assert.ok(twiml.includes('+15551234567'));
  assert.equal(twiml.includes('SSN'), false);
  assert.equal(twiml.includes('claim'), false);
  assert.equal(twiml.includes('policy'), false);
});

test('amd: tenant voicemail script customization and placeholder substitution', () => {
  const customScript = 'Hello from {businessName}. Please reach back at {callbackNumber}.';
  const twiml = buildVoicemailTwiML({
    businessName: 'Guardian HVAC',
    callbackNumber: '+19725550199',
    tenantScript: customScript
  });

  assert.ok(twiml.includes('Hello from Guardian HVAC. Please reach back at +19725550199.'));
  assert.ok(twiml.includes('<Hangup/>'));
});

test('amd: Spanish locale support for voicemail script and disclosure', () => {
  const twimlEs = buildVoicemailTwiML({
    businessName: 'Servicios Rápidos',
    callbackNumber: '+18005551122',
    locale: 'es'
  });

  assert.ok(twimlEs.includes('Servicios Rápidos'));
  assert.ok(twimlEs.includes('+18005551122'));
  assert.ok(twimlEs.includes('Hola, le llamamos de Servicios Rápidos'));
  assert.ok(twimlEs.includes('<Hangup/>'));
});

test('amd: handleAmdResult for MACHINE leaves voicemail with disposition VOICEMAIL_LEFT', () => {
  const result = handleAmdResult({
    answeredBy: 'machine_end_beep',
    businessName: 'Rapid Roofing',
    callbackNumber: '+15552345678'
  });

  assert.equal(result.classification, CLASSIFICATIONS.MACHINE);
  assert.equal(result.disposition, DISPOSITIONS.VOICEMAIL_LEFT);
  assert.equal(result.action, 'LEAVE_VOICEMAIL');
  assert.equal(result.treatedAs, CLASSIFICATIONS.MACHINE);

  // TwiML has Say and Hangup in order
  assert.ok(result.twiml.includes('<Say'));
  assert.ok(result.twiml.includes('Rapid Roofing'));
  assert.ok(result.twiml.includes('<Hangup/>'));
  assert.ok(result.twiml.indexOf('<Say') < result.twiml.indexOf('<Hangup'));
});

test('amd: handleAmdResult for HUMAN continues to stream with AI disclosure', () => {
  const result = handleAmdResult({
    answeredBy: 'human',
    streamUrl: 'wss://api.agentangel.io/twilio/voice/stream',
    recording: true
  });

  assert.equal(result.classification, CLASSIFICATIONS.HUMAN);
  assert.equal(result.disposition, DISPOSITIONS.HUMAN_ANSWERED);
  assert.equal(result.action, 'CONTINUE_TO_STREAM');
  assert.equal(result.treatedAs, CLASSIFICATIONS.HUMAN);
  assert.ok(result.disclosure.includes('You are speaking with an A I assistant on a recorded line.'));
  assert.ok(result.twiml.includes('<Connect><Stream'));
  assert.ok(result.twiml.includes('wss://api.agentangel.io/twilio/voice/stream'));
});

test('amd: handleAmdResult for UNKNOWN is treated as HUMAN with AI disclosure', () => {
  const result = handleAmdResult({
    answeredBy: 'unknown',
    streamUrl: 'wss://api.agentangel.io/twilio/voice/stream',
    recording: false
  });

  assert.equal(result.classification, CLASSIFICATIONS.UNKNOWN);
  assert.equal(result.disposition, DISPOSITIONS.HUMAN_ANSWERED);
  assert.equal(result.action, 'CONTINUE_TO_STREAM');
  assert.equal(result.treatedAs, CLASSIFICATIONS.HUMAN);
  assert.ok(result.disclosure.includes('You are speaking with an A I assistant.'));
  assert.equal(result.disclosure.includes('recorded line'), false);
  assert.ok(result.twiml.includes('<Connect><Stream'));
});

test('amd: DoD constraint - grep -ci "createMessage|sms" on amd.js returns 0', () => {
  const sourcePath = path.resolve(__dirname, '../../../src/channels/voice/amd.js');
  const content = fs.readFileSync(sourcePath, 'utf8');

  // Must have 0 occurrences of createMessage or sms (case-insensitive)
  const pattern = /createMessage|sms/i;
  const match = content.match(pattern);
  assert.equal(match, null, `Found forbidden term in amd.js: ${match ? match[0] : ''}`);
});

test('amd.js: clean room invariants - zero process.env and zero console.*', () => {
  const sourcePath = path.resolve(__dirname, '../../../src/channels/voice/amd.js');
  const content = fs.readFileSync(sourcePath, 'utf8');

  assert.equal(content.includes('process.env'), false, 'amd.js must not reference process.env');
  assert.equal(/console\.(log|warn|error|info|debug)/.test(content), false, 'amd.js must not contain console.*');
});
