'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  speakStream,
  splitSentences,
  ABBREVIATIONS
} = require('../../../src/channels/voice/speech_stream');

function createTurnGuard() {
  let turnId = 0;
  return {
    current() {
      return turnId;
    },
    isStale(id) {
      return id !== turnId;
    },
    bump() {
      turnId += 1;
      return turnId;
    }
  };
}

test('splitSentences with final: true splits correctly per DoD specification', () => {
  const result = splitSentences('Dr. Smith will call you. Thanks!', { final: true });
  assert.deepEqual(result.sentences, ['Dr. Smith will call you.', 'Thanks!']);
  assert.equal(result.rest, '');
});

test('splitSentences with final: false keeps trailing fragment under 12 chars in rest', () => {
  const result = splitSentences('Dr. Smith will call you. Thanks!', { final: false });
  assert.deepEqual(result.sentences, ['Dr. Smith will call you.']);
  assert.equal(result.rest, 'Thanks!');
});

test('splitSentences does not split on abbreviations (Dr., Mr., Mrs., Ms., etc.)', () => {
  const text = 'Mr. and Mrs. Smith visited Dr. Jones at 5 p.m. yesterday.';
  const res = splitSentences(text, { final: true });
  assert.deepEqual(res.sentences, ['Mr. and Mrs. Smith visited Dr. Jones at 5 p.m. yesterday.']);
  assert.equal(res.rest, '');
});

test('splitSentences buffers fragments under 12 characters when final is false', () => {
  const res1 = splitSentences('No.', { final: false });
  assert.deepEqual(res1.sentences, []);
  assert.equal(res1.rest, 'No.');

  const res2 = splitSentences('No. I agree with you completely.', { final: false });
  assert.deepEqual(res2.sentences, ['No. I agree with you completely.']);
  assert.equal(res2.rest, '');
});

test('splitSentences handles multiple sentences across delimiters (. ? !)', () => {
  const text = 'Is this the first question? Yes, it certainly is! And here is the conclusion.';
  const res = splitSentences(text, { final: true });
  assert.deepEqual(res.sentences, [
    'Is this the first question?',
    'Yes, it certainly is!',
    'And here is the conclusion.'
  ]);
  assert.equal(res.rest, '');
});

test('splitSentences handles empty and non-string inputs safely', () => {
  assert.deepEqual(splitSentences(''), { sentences: [], rest: '' });
  assert.deepEqual(splitSentences(null), { sentences: [], rest: '' });
  assert.deepEqual(splitSentences(undefined), { sentences: [], rest: '' });
});

test('with stream pausing after first sentence, pump.play called once before stream continues', async () => {
  let streamResume;
  const streamGate = new Promise((resolve) => {
    streamResume = resolve;
  });

  async function* pausingStream() {
    yield { delta: 'Dr. Smith will call you tomorrow morning.' };
    await streamGate;
    yield { delta: ' Please have your documents ready.' };
  }

  const plays = [];
  let s1StartedResolve;
  const s1StartedPromise = new Promise((resolve) => {
    s1StartedResolve = resolve;
  });

  const fakePump = {
    play: async (buf) => {
      plays.push(buf);
      if (plays.length === 1 && s1StartedResolve) {
        s1StartedResolve();
      }
      return { completed: true };
    }
  };

  const fakeTts = {
    synthesize: async (text) => Buffer.from(text)
  };

  const speakPromise = speakStream({
    llmStream: pausingStream(),
    tts: fakeTts,
    pump: fakePump
  });

  await s1StartedPromise;

  assert.equal(plays.length, 1);
  assert.equal(plays[0].toString(), 'Dr. Smith will call you tomorrow morning.');

  streamResume();

  const res = await speakPromise;
  assert.equal(res.completed, true);
  assert.equal(plays.length, 2);
  assert.equal(plays[1].toString(), 'Please have your documents ready.');
});

test('after turn guard bumped during sentence 1, no later sentence reaches pump.play and TTS abort signal aborted', async () => {
  const guard = createTurnGuard();
  const turnId = guard.current();

  const plays = [];
  let s2AbortSignal = null;

  let s2SynthStartedResolve;
  const s2SynthStartedPromise = new Promise((resolve) => {
    s2SynthStartedResolve = resolve;
  });

  const fakePump = {
    play: async (buf) => {
      plays.push(buf);
      if (plays.length === 1) {
        await s2SynthStartedPromise;
        guard.bump();
        return { completed: false };
      }
      return { completed: true };
    },
    cancel: () => {}
  };

  const fakeTts = {
    synthesize: async (text, { signal }) => {
      if (text.includes('second')) {
        s2AbortSignal = signal;
        if (s2SynthStartedResolve) {
          s2SynthStartedResolve();
        }
      }
      return Buffer.from(text);
    }
  };

  async function* stream() {
    yield { delta: 'First sentence of the reply.' };
    yield { delta: ' This is the second sentence of the reply.' };
  }

  const res = await speakStream({
    llmStream: stream(),
    tts: fakeTts,
    pump: fakePump,
    turnGuard: guard,
    turnId
  });

  assert.equal(res.completed, false);
  assert.equal(plays.length, 1, 'no later sentence reaches pump.play');
  assert.ok(s2AbortSignal, 'TTS signal was captured for sentence 2');
  assert.equal(s2AbortSignal.aborted, true, 'TTS abort signal is aborted');
});

test('synthesizes sentence N+1 while N plays with max 1 look-ahead', async () => {
  const synthCalls = [];
  let s1PlayDoneResolve;
  const s1PlayDonePromise = new Promise((r) => { s1PlayDoneResolve = r; });

  const fakePump = {
    play: async (buf) => {
      const text = buf.toString();
      if (text === 'Sentence number one.') {
        // Wait until look-ahead synthesis of S2 has occurred
        await s1PlayDonePromise;
      }
      return { completed: true };
    }
  };

  let s2SynthDoneResolve;
  const s2SynthDonePromise = new Promise((r) => { s2SynthDoneResolve = r; });

  const fakeTts = {
    synthesize: async (text) => {
      synthCalls.push(text);
      if (text === 'Sentence number two.') {
        if (s2SynthDoneResolve) s2SynthDoneResolve();
      }
      return Buffer.from(text);
    }
  };

  async function* stream() {
    yield { delta: 'Sentence number one. ' };
    yield { delta: 'Sentence number two. ' };
    yield { delta: 'Sentence number three.' };
  }

  const speakPromise = speakStream({
    llmStream: stream(),
    tts: fakeTts,
    pump: fakePump
  });

  // Wait until S2 synthesis is recorded while S1 is still playing
  await s2SynthDonePromise;

  // At this moment, S1 is playing on pump, S2 was synthesized (look-ahead = 1).
  // S3 must NOT have been synthesized yet!
  assert.deepEqual(synthCalls, ['Sentence number one.', 'Sentence number two.']);

  // Now finish S1 playback
  s1PlayDoneResolve();

  await speakPromise;

  // After S1 finishes and S2 plays, S3 is synthesized and played
  assert.deepEqual(synthCalls, [
    'Sentence number one.',
    'Sentence number two.',
    'Sentence number three.'
  ]);
});

test('falls back to non-streaming generate when llm.stream is absent', async () => {
  const fakeLlm = {
    generate: async () => {
      return { text: 'Dr. Smith will call you. Thanks!' };
    }
  };

  const plays = [];
  const fakePump = {
    play: async (buf) => {
      plays.push(buf.toString());
      return { completed: true };
    }
  };

  const fakeTts = {
    synthesize: async (text) => Buffer.from(text)
  };

  const res = await speakStream({
    llm: fakeLlm,
    tts: fakeTts,
    pump: fakePump
  });

  assert.equal(res.completed, true);
  assert.deepEqual(plays, ['Dr. Smith will call you.', 'Thanks!']);
});

test('stops immediately when turnGuard is already stale', async () => {
  const guard = { isStale: () => true };
  let synthCalled = false;
  let playCalled = false;

  const res = await speakStream({
    llmStream: [{ delta: 'Hello world here.' }],
    tts: { synthesize: async () => { synthCalled = true; return Buffer.alloc(0); } },
    pump: { play: async () => { playCalled = true; return { completed: true }; } },
    turnGuard: guard,
    turnId: 99
  });

  assert.equal(res.completed, false);
  assert.equal(synthCalled, false);
  assert.equal(playCalled, false);
});

test('speakStream throws TypeError when tts or pump is missing', async () => {
  await assert.rejects(
    () => speakStream({ pump: { play: () => {} } }),
    /tts must implement synthesize/
  );
  await assert.rejects(
    () => speakStream({ tts: { synthesize: () => {} } }),
    /pump must implement play/
  );
});
