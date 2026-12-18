const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  escapeXml,
  connectStream,
  say,
  dial,
  conference,
  hangup,
  response
} = require('../../../src/channels/voice/twiml.js');

test('twiml: source module contains zero require calls', () => {
  const sourcePath = path.resolve(__dirname, '../../../src/channels/voice/twiml.js');
  const source = fs.readFileSync(sourcePath, 'utf8');
  const requireMatches = source.match(/\brequire\s*\(/g);
  assert.equal(requireMatches, null, 'twiml.js must contain zero require calls');
});

test('twiml: escapeXml escapes &, <, >, ", and apostrophe', () => {
  const input = `Tom & Jerry <cartoons> "fun" 'show'`;
  const expected = 'Tom &amp; Jerry &lt;cartoons&gt; &quot;fun&quot; &apos;show&apos;';
  assert.equal(escapeXml(input), expected);
});

test('twiml: escapeXml handles edge cases (null, undefined, numbers, booleans)', () => {
  assert.equal(escapeXml(null), '');
  assert.equal(escapeXml(undefined), '');
  assert.equal(escapeXml(0), '0');
  assert.equal(escapeXml(123), '123');
  assert.equal(escapeXml(false), 'false');
  assert.equal(escapeXml(true), 'true');
});

test('twiml: DoD assertion - response(connectStream(...)) exact match', () => {
  const actual = response(connectStream({
    url: 'wss://voice.example.com/s',
    parameters: { auth: 'a.b' }
  }));
  const expected = '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://voice.example.com/s"><Parameter name="auth" value="a.b"/></Stream></Connect></Response>';
  assert.equal(actual, expected);
});

test('twiml: connectStream with no parameters', () => {
  const actual = connectStream({ url: 'wss://voice.example.com/stream' });
  assert.equal(actual, '<Connect><Stream url="wss://voice.example.com/stream"/></Connect>');
});

test('twiml: connectStream with multiple parameters as object', () => {
  const actual = connectStream({
    url: 'wss://voice.example.com/s',
    parameters: {
      auth: 'token-xyz',
      tenant_id: 't-123',
      conversation_id: 'c-456'
    }
  });
  assert.equal(
    actual,
    '<Connect><Stream url="wss://voice.example.com/s"><Parameter name="auth" value="token-xyz"/><Parameter name="tenant_id" value="t-123"/><Parameter name="conversation_id" value="c-456"/></Stream></Connect>'
  );
});

test('twiml: connectStream with parameters as array and optional attributes', () => {
  const actual = connectStream({
    url: 'wss://voice.example.com/s',
    name: 'audio-stream',
    track: 'both_tracks',
    statusCallback: 'https://example.com/callback',
    statusCallbackMethod: 'POST',
    parameters: [
      { name: 'mode', value: 'live' }
    ]
  });
  assert.equal(
    actual,
    '<Connect><Stream url="wss://voice.example.com/s" name="audio-stream" track="both_tracks" statusCallback="https://example.com/callback" statusCallbackMethod="POST"><Parameter name="mode" value="live"/></Stream></Connect>'
  );
});

test('twiml: say builder with defaults and options', () => {
  assert.equal(say('Hello world'), '<Say>Hello world</Say>');
  assert.equal(
    say('Hello world', { voice: 'alice', language: 'en-US' }),
    '<Say voice="alice" language="en-US">Hello world</Say>'
  );
  assert.equal(
    say('Repeat message', { loop: 2 }),
    '<Say loop="2">Repeat message</Say>'
  );
});

test('twiml: say builder escapes special characters', () => {
  const unsafeText = '<greeting> & "welcome" to John\'s!';
  assert.equal(
    say(unsafeText),
    '<Say>&lt;greeting&gt; &amp; &quot;welcome&quot; to John&apos;s!</Say>'
  );
});

test('twiml: dial builder with phone number and options', () => {
  const actual = dial({
    number: '+15551234567',
    callerId: '+15559876543',
    timeout: 20,
    action: '/dial/callback'
  });
  assert.equal(
    actual,
    '<Dial callerId="+15559876543" timeout="20" action="/dial/callback">+15551234567</Dial>'
  );
});

test('twiml: dial builder with string target or children', () => {
  assert.equal(dial('+15551234567'), '<Dial>+15551234567</Dial>');
  const conferenceVerb = conference({ name: 'support-room', beep: false });
  const actual = dial({ callerId: '+15559876543' }, conferenceVerb);
  assert.equal(
    actual,
    '<Dial callerId="+15559876543"><Conference beep="false">support-room</Conference></Dial>'
  );
});

test('twiml: conference builder with options and defaults', () => {
  const actual = conference({
    name: 'boardroom',
    startOnEnter: true,
    endOnExit: true,
    beep: false,
    statusCallback: 'https://example.com/conf-status'
  });
  assert.equal(
    actual,
    '<Conference startConferenceOnEnter="true" endConferenceOnExit="true" beep="false" statusCallback="https://example.com/conf-status">boardroom</Conference>'
  );

  const defaultConf = conference({ name: 'lobby' });
  assert.equal(defaultConf, '<Conference beep="false">lobby</Conference>');

  const stringConf = conference('casual-chat');
  assert.equal(stringConf, '<Conference beep="false">casual-chat</Conference>');
});

test('twiml: hangup builder', () => {
  assert.equal(hangup(), '<Hangup/>');
});

test('twiml: response builder flattens verbs and wraps in XML', () => {
  assert.equal(response(), '<?xml version="1.0" encoding="UTF-8"?><Response></Response>');

  const composed = response(
    say('Transferring your call...'),
    dial({ callerId: '+15551112222', number: '+15553334444' }),
    hangup()
  );
  assert.equal(
    composed,
    '<?xml version="1.0" encoding="UTF-8"?><Response><Say>Transferring your call...</Say><Dial callerId="+15551112222">+15553334444</Dial><Hangup/></Response>'
  );

  const arrayComposed = response([say('One'), say('Two')]);
  assert.equal(
    arrayComposed,
    '<?xml version="1.0" encoding="UTF-8"?><Response><Say>One</Say><Say>Two</Say></Response>'
  );
});

test('twiml: no builder output contains raw XML characters from input', () => {
  const malicious = `<evil>&"test'</evil>`;
  const s = say(malicious);
  assert.ok(!s.includes('<evil>'));
  assert.ok(!s.includes('&"'));
  assert.ok(!s.includes("'</evil>"));
  assert.ok(s.includes('&lt;evil&gt;&amp;&quot;test&apos;&lt;/evil&gt;'));

  const c = conference({ name: malicious, statusCallback: `https://example.com?a=1&b=2"` });
  assert.ok(!c.includes('?a=1&b=2"'));
  assert.ok(c.includes('?a=1&amp;b=2&quot;'));

  const st = connectStream({
    url: `wss://example.com?token=1&key="x'`,
    parameters: {
      badKey: `<script>`,
      "bad&attr": `'value"`
    }
  });
  assert.ok(!st.includes('?token=1&key="x\''));
  assert.ok(!st.includes('<script>'));
  assert.ok(!st.includes('bad&attr'));
  assert.ok(!st.includes('\'value"'));
});
