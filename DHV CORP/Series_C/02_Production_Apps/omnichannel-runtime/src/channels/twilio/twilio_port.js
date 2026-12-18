'use strict';

/**
 * Twilio client port.
 *
 * Every Twilio interaction in the runtime goes through this port so that production code
 * can be wired to the real Twilio REST client while tests use a deterministic fake.
 * No implementation in this module performs I/O.
 *
 * Methods:
 *   createCall({to, from, url, statusCallback, machineDetection})
 *       -> Promise<{sid: string, status: string}>
 *   updateCall(callSid, {twiml} | {url})
 *       -> Promise<{sid: string}>
 *   createMessage({to, from, body, mediaUrl[], statusCallback})
 *       -> Promise<{sid: string, status: string}>
 *   addConferenceParticipant(conferenceName, {to, from})
 *       -> Promise<{callSid: string}>
 *   removeConferenceParticipant(conferenceName, callSid)
 *       -> Promise<{callSid: string}>
 *   fetchMedia(url)
 *       -> Promise<{contentType: string, bytes: Buffer | Uint8Array}>
 *
 * @typedef {{
 *   createCall: (args: {to: string, from: string, url?: string, statusCallback?: string, machineDetection?: string}) => Promise<{sid: string, status: string}>,
 *   updateCall: (callSid: string, update: {twiml?: string, url?: string}) => Promise<{sid: string}>,
 *   createMessage: (args: {to: string, from: string, body?: string, mediaUrl?: string[], statusCallback?: string}) => Promise<{sid: string, status: string}>,
 *   addConferenceParticipant: (conferenceName: string, participant: {to: string, from: string}) => Promise<{callSid: string}>,
 *   removeConferenceParticipant: (conferenceName: string, callSid: string) => Promise<{callSid: string}>,
 *   fetchMedia: (url: string) => Promise<{contentType: string, bytes: Buffer | Uint8Array}>
 * }} TwilioPort
 */

const REQUIRED_METHODS = [
  'createCall',
  'updateCall',
  'createMessage',
  'addConferenceParticipant',
  'removeConferenceParticipant',
  'fetchMedia',
];

/**
 * Throws unless `port` implements every TwilioPort method. Returns the same instance on success.
 *
 * @param {unknown} port
 * @returns {TwilioPort}
 */
function assertTwilioPort(port) {
  if (port === null || typeof port !== 'object') {
    throw new TypeError('TwilioPort must be an object');
  }
  for (const method of REQUIRED_METHODS) {
    if (typeof port[method] !== 'function') {
      throw new TypeError(`TwilioPort must implement ${method}()`);
    }
  }
  return port;
}

module.exports = { assertTwilioPort, REQUIRED_METHODS };