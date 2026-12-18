'use strict';

/**
 * SMS reminder cadence engine adapter / alias (OMNI-SMS-023).
 * Re-exports the canonical sequence engine interface.
 */

const sequences = require('./sequences');

module.exports = {
  ...sequences,
  createReminderCadenceEngine: sequences.createSequenceEngine,
  ReminderCadenceEngine: sequences.SmsSequenceEngine,
};
