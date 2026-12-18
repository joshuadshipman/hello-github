'use strict';

const { parseGenericCsv, normalizeSpeaker } = require('./generic_csv');
const { parseGenericJson } = require('./generic_json');
const { parseTwilioTranscript } = require('./twilio_transcript');

module.exports = {
  parseGenericCsv,
  parseGenericJson,
  parseTwilioTranscript,
  normalizeSpeaker,
};
