'use strict';

/**
 * AgentAngel Number Provisioning Service (OMNI-SEC-023)
 * =====================================================
 * Purchases and configures a Twilio phone number for dedicated specialist routing.
 *
 * Requirements:
 * - Lazy-require 'twilio' inside the function execution to prevent crash on module import.
 * - If Twilio credentials are missing (TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN):
 *     - If dry-run is active (process.env.PROVISION_DRY_RUN === '1' or opts.dryRun === true),
 *       return { status: 'dry_run', phoneNumber: null }.
 *     - Otherwise, throw Error('TWILIO credentials not configured — provisioning unavailable').
 * - Never fabricate or invent mock phone numbers or SIDs.
 *
 * @param {string} areaCode - Target 3-digit US area code (e.g. '469')
 * @param {string} specialistType - Specialist vertical (e.g. 'Legal', 'Trades', 'Claims')
 * @param {string} webhookUrl - Voice webhook URL to route incoming calls
 * @param {Object} [opts={}] - Optional provisioning options (e.g. { dryRun: true })
 * @returns {Promise<Object>} Result descriptor containing status and phoneNumber
 */
async function provisionAgentNumber(areaCode, specialistType, webhookUrl, opts = {}) {
  const options = (typeof opts === 'object' && opts !== null) ? opts : {};
  const isDryRun = (process.env.PROVISION_DRY_RUN === '1') || (options.dryRun === true);

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    if (isDryRun) {
      return {
        status: 'dry_run',
        phoneNumber: null
      };
    }
    throw new Error('TWILIO credentials not configured — provisioning unavailable');
  }

  if (isDryRun) {
    return {
      status: 'dry_run',
      phoneNumber: null
    };
  }

  let client = (typeof options.client === 'object' && options.client !== null)
    ? options.client
    : null;

  if (!client) {
    // Lazy-require twilio only when no injected client is provided
    let twilio;
    try {
      twilio = require('twilio');
    } catch (err) {
      throw new Error(`Failed to load twilio SDK: ${err.message}`);
    }
    client = twilio(accountSid, authToken);
  }

  const local = await client.availablePhoneNumbers('US').local.list({
    areaCode: areaCode,
    limit: 1
  });

  if (!local || local.length === 0) {
    throw new Error(`No numbers available in area code ${areaCode}.`);
  }

  const availableNumber = local[0];

  const incomingPhoneNumber = await client.incomingPhoneNumbers.create({
    phoneNumber: availableNumber.phoneNumber,
    voiceUrl: webhookUrl,
    friendlyName: `AgentAngel - ${specialistType} Line`
  });

  return {
    sid: incomingPhoneNumber.sid,
    phoneNumber: incomingPhoneNumber.phoneNumber,
    friendlyName: incomingPhoneNumber.friendlyName,
    status: 'provisioned_live'
  };
}

module.exports = { provisionAgentNumber };
