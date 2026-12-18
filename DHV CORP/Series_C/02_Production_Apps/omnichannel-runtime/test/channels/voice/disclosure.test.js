"use strict";

// windowsHide: true

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const {
  ensureDisclosure,
  recordingAllowed,
  DISCLOSURE_SENTENCES
} = require("../../../src/channels/voice/disclosure");

test("Voice Recording Disclosure & Controls (OMNI-VOX-030)", async (suite) => {
  await suite.test("Code Invariants: ZERO process.env and ZERO console.*", () => {
    const filePath = path.resolve(__dirname, "../../../src/channels/voice/disclosure.js");
    const code = fs.readFileSync(filePath, "utf8");

    assert.equal(
      code.match(/process\.env/g),
      null,
      "disclosure.js must contain zero process.env occurrences"
    );
    assert.equal(
      code.match(/console\./g),
      null,
      "disclosure.js must contain zero console.* occurrences"
    );
  });

  await suite.test("DoD: The four disclosure sentences are character-for-character the required strings", () => {
    assert.equal(
      DISCLOSURE_SENTENCES.en.recorded,
      "You are speaking with an A I assistant on a recorded line."
    );
    assert.equal(
      DISCLOSURE_SENTENCES.en.unrecorded,
      "You are speaking with an A I assistant."
    );
    assert.equal(
      DISCLOSURE_SENTENCES.es.recorded,
      "Está hablando con un asistente de inteligencia artificial en una línea grabada."
    );
    assert.equal(
      DISCLOSURE_SENTENCES.es.unrecorded,
      "Está hablando con un asistente de inteligencia artificial."
    );
  });

  await suite.test("DoD: grep -c of the recorded line sentence in disclosure.js is exactly 1", () => {
    const filePath = path.resolve(__dirname, "../../../src/channels/voice/disclosure.js");
    const code = fs.readFileSync(filePath, "utf8");
    const target = "You are speaking with an A I assistant on a recorded line.";

    let count = 0;
    let pos = 0;
    while ((pos = code.indexOf(target, pos)) !== -1) {
      count++;
      pos += target.length;
    }
    assert.equal(count, 1, "The sentence must appear exactly once in disclosure.js");
  });

  await suite.test("DoD: recordingAllowed({ settings: {} }) and recordingAllowed(undefined) are both false", () => {
    assert.equal(recordingAllowed({ settings: {} }), false);
    assert.equal(recordingAllowed(undefined), false);
    assert.equal(recordingAllowed(null), false);
    assert.equal(recordingAllowed({}), false);
    assert.equal(recordingAllowed({ settings: { recording_enabled: false } }), false);
    assert.equal(recordingAllowed({ settings: { recording_enabled: true } }), true);
  });

  await suite.test("DoD: With recording off, no returned text matches /record/i (en) or /graba/i (es)", () => {
    const cases = [
      { greeting: "", locale: "en" },
      { greeting: "Thank you for calling Agent Angel.", locale: "en" },
      { greeting: "You are speaking with an A I assistant on a recorded line. How can I help?", locale: "en" },
      { greeting: "This call is on a recorded line. Please state your name.", locale: "en" },
      { greeting: "", locale: "es" },
      { greeting: "Gracias por llamar a Agent Angel.", locale: "es" },
      { greeting: "Está hablando con un asistente de inteligencia artificial en una línea grabada. ¿En qué le ayudo?", locale: "es" },
      { greeting: "Línea grabada para calidad. Diga su nombre.", locale: "es" }
    ];

    for (const c of cases) {
      const res = ensureDisclosure(c.greeting, c.locale, { recording: false });
      if (c.locale === "en") {
        assert.equal(
          /record/i.test(res),
          false,
          `English unrecorded result must not match /record/i: ${res}`
        );
      } else {
        assert.equal(
          /graba/i.test(res),
          false,
          `Spanish unrecorded result must not match /graba/i: ${res}`
        );
      }
    }
  });

  await suite.test("ensureDisclosure: Prepend logic and deduplication when elements already present", () => {
    // 1. English with recording: prepends when greeting lacks disclosure
    const enRec = ensureDisclosure("Thank you for calling.", "en", { recording: true });
    assert.equal(
      enRec,
      "You are speaking with an A I assistant on a recorded line. Thank you for calling."
    );

    // 2. English with recording: does not duplicate if already present
    const alreadyEnRec = ensureDisclosure(
      "You are speaking with an A I assistant on a recorded line. Thank you for calling.",
      "en",
      { recording: true }
    );
    assert.equal(
      alreadyEnRec,
      "You are speaking with an A I assistant on a recorded line. Thank you for calling."
    );

    // 3. Spanish with recording: prepends when greeting lacks disclosure
    const esRec = ensureDisclosure("Gracias por llamar.", "es", { recording: true });
    assert.equal(
      esRec,
      "Está hablando con un asistente de inteligencia artificial en una línea grabada. Gracias por llamar."
    );

    // 4. Spanish with recording: does not duplicate if already present
    const alreadyEsRec = ensureDisclosure(
      "Está hablando con un asistente de inteligencia artificial en una línea grabada. Gracias por llamar.",
      "es",
      { recording: true }
    );
    assert.equal(
      alreadyEsRec,
      "Está hablando con un asistente de inteligencia artificial en una línea grabada. Gracias por llamar."
    );

    // 5. Empty greeting returns exact disclosure sentence
    assert.equal(
      ensureDisclosure("", "en", { recording: true }),
      "You are speaking with an A I assistant on a recorded line."
    );
    assert.equal(
      ensureDisclosure("", "en", { recording: false }),
      "You are speaking with an A I assistant."
    );
    assert.equal(
      ensureDisclosure("", "es", { recording: true }),
      "Está hablando con un asistente de inteligencia artificial en una línea grabada."
    );
    assert.equal(
      ensureDisclosure("", "es", { recording: false }),
      "Está hablando con un asistente de inteligencia artificial."
    );
  });
});
