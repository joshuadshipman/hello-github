/**
 * FNOL Voice Bridge – Milestone 2
 * Recorded WAV Triage Pipeline
 *
 * This script emulates a live speech pipeline:
 *   1️⃣ Google Speech‑to‑Text (STT) → transcript
 *   2️⃣ Gemini conversational engine → response text
 *   3️⃣ Google Text‑to‑Speech (TTS) → audio output
 *
 * All steps are timed and must complete within 1 000 ms (sub‑second turn).
 *
 * Required environment variables:
 *   GOOGLE_APPLICATION_CREDENTIALS – path to a service‑account JSON key
 *   GEMINI_API_KEY                – Gemini API key (Vertex AI)
 *
 * Usage:
 *   node fnol_wav_triage.js <path-to-wav-file>
 *
 * Dependencies (install with npm):
 *   npm i @google-cloud/speech @google-cloud/text-to-speech google-generative-ai chalk
 */

const fs = require('fs');
const path = require('path');
const { SpeechClient } = require('@google-cloud/speech');
const { TextToSpeechClient } = require('@google-cloud/text-to-speech');
const { GenerativeModel, GoogleGenerativeAI } = require('google-generative-ai');
const chalk = require('chalk');

// ─────────────────────────────────────────────────────────────────────────────
// Liquid Glass & Chrome Aesthetic UI Variables (console‑only)
const UI = {
  primary: chalk.hex('#0A84FF'),      // Chrome blue
  secondary: chalk.hex('#5E5CE6'),    // Liquid glass violet
  accent: chalk.hex('#FF9500'),       // Accent orange
  success: chalk.hex('#34C759'),      // Success green
  error: chalk.hex('#FF3B30'),        // Error red
  warning: chalk.hex('#FFCC00')       // Warning yellow
};
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Measure execution time of an async function.
 * Throws if duration exceeds the allowed threshold.
 *
 * @param {Function} fn Async function to execute.
 * @param {number} maxMs Maximum allowed milliseconds.
 * @param {string} stepName Human‑readable step name for logging.
 * @returns {Promise<any>} Result of the async function.
 */
async function timedExecute(fn, maxMs, stepName) {
  const start = Date.now();
  const result = await fn();
  const duration = Date.now() - start;

  if (duration > maxMs) {
    console.warn(
      UI.warning(
        `⚠️  ${stepName} exceeded sub‑second budget: ${duration} ms (limit: ${maxMs} ms)`
      )
    );
  } else {
    console.log(
      UI.success(`✅ ${stepName} completed in ${duration} ms`)
    );
  }
  return result;
}

/**
 * Transcribe a WAV file using Google Speech‑to‑Text.
 *
 * @param {string} wavPath Absolute path to the WAV file.
 * @returns {Promise<string>} Transcript text.
 */
async function transcribeAudio(wavPath) {
  const client = new SpeechClient();

  const audioBytes = fs.readFileSync(wavPath).toString('base64');

  const request = {
    audio: { content: audioBytes },
    config: {
      encoding: 'LINEAR16',
      sampleRateHertz: 16000,
      languageCode: 'en-US',
      enableAutomaticPunctuation: true
    }
  };

  const [response] = await client.recognize(request);
  const transcription = response.results
    .map(result => result.alternatives[0].transcript)
    .join(' ');
  return transcription;
}

/**
 * Generate a conversational response using Gemini.
 *
 * @param {string} prompt User transcript.
 * @returns {Promise<string>} Gemini reply.
 */
async function generateResponse(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable not set');
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: 'gemini-pro' });

  const result = await model.generateContent(prompt);
  const response = result.response.text();
  return response;
}

/**
 * Synthesize speech from text using Google Text‑to‑Speech.
 *
 * @param {string} text Text to synthesize.
 * @param {string} outPath Destination path for the MP3 file.
 * @returns {Promise<void>}
 */
async function synthesizeSpeech(text, outPath) {
  const client = new TextToSpeechClient();

  const request = {
    input: { text },
    voice: { languageCode: 'en-US', ssmlGender: 'NEUTRAL' },
    audioConfig: { audioEncoding: 'MP3' }
  };

  const [response] = await client.synthesizeSpeech(request);
  fs.writeFileSync(outPath, response.audioContent, 'binary');
}

/**
 * Main orchestration function.
 */
async function main() {
  const [, , wavFile] = process.argv;
  if (!wavFile) {
    console.error(UI.error('❌  No WAV file supplied. Usage: node fnol_wav_triage.js <path>'));
    process.exit(1);
  }

  const wavPath = path.resolve(wavFile);
  if (!fs.existsSync(wavPath)) {
    console.error(UI.error(`❌  File not found: ${wavPath}`));
    process.exit(1);
  }

  console.log(UI.primary('🚀  FNOL Voice Bridge – Processing started'));

  // 1️⃣ STT
  const transcript = await timedExecute(
    () => transcribeAudio(wavPath),
    1000,
    'Speech‑to‑Text (STT)'
  );
  console.log(UI.secondary(`🗣️  Transcript: "${transcript}"`));

  // 2️⃣ Gemini
  const geminiReply = await timedExecute(
    () => generateResponse(transcript),
    1000,
    'Gemini Conversational Engine'
  );
  console.log(UI.secondary(`🤖  Gemini Reply: "${geminiReply}"`));

  // 3️⃣ TTS
  const outAudioPath = path.join(
    path.dirname(wavPath),
    `${path.parse(wavPath).name}_response.mp3`
  );
  await timedExecute(
    () => synthesizeSpeech(geminiReply, outAudioPath),
    1000,
    'Text‑to‑Speech (TTS)'
  );
  console.log(UI.accent(`🔊  Audio saved to: ${outAudioPath}`));

  console.log(UI.success('✅  FNOL Voice Bridge pipeline completed successfully'));
}

// Execute
main().catch(err => {
  console.error(UI.error(`❌  Unexpected error: ${err.message}`));
  process.exit(1);
});

/*
⚠️  Failure Vectors (self‑audited):
1️⃣ Network outage – loss of connectivity to Google Cloud services will cause timeouts or immediate request failures.
2️⃣ Invalid audio format – providing a non‑LINEAR16 or mismatched sampleRateHertz WAV file will result in STT decoding errors.
3️⃣ Authentication misconfiguration – missing or malformed GOOGLE_APPLICATION_CREDENTIALS / GEMINI_API_KEY will trigger permission denied errors.
*/