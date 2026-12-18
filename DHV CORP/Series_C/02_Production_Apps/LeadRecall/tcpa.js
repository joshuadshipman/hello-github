// TCPA compliance gates — code, not policy. Kept in a standalone module so the
// keyword matcher and quiet-hours window are unit-testable without booting the server.

// Standard carrier opt-out/help keywords. Twilio Advanced Opt-Out should ALSO be
// enabled on the number/messaging service; this module is our own send-side and
// receive-side enforcement so an opted-out lead is never messaged again by us.
const OPT_OUT_WORDS = ['STOP', 'STOPALL', 'STOP ALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT', 'OPT OUT'];
const OPT_IN_WORDS = ['START', 'YES', 'UNSTOP'];
const HELP_WORDS = ['HELP', 'INFO'];

const normalizeKeyword = (body) => (body || '').trim().toUpperCase();
const isOptOut = (body) => OPT_OUT_WORDS.includes(normalizeKeyword(body));
const isOptIn = (body) => OPT_IN_WORDS.includes(normalizeKeyword(body));
const isHelp = (body) => HELP_WORDS.includes(normalizeKeyword(body));

// Quiet hours: no marketing SMS 9pm–8am (TCPA safe window is 8am–9pm recipient-local).
// v1 limitation: recipient timezones are unknown, so one business timezone
// (QUIET_HOURS_TZ, default America/Chicago) governs every send.
const QUIET_START = parseInt(process.env.QUIET_HOURS_START || '21', 10); // 9pm
const QUIET_END = parseInt(process.env.QUIET_HOURS_END || '8', 10);      // 8am
const QUIET_TZ = process.env.QUIET_HOURS_TZ || 'America/Chicago';

const isQuietHours = (now = new Date()) => {
    const hour = parseInt(new Intl.DateTimeFormat('en-US', {
        hour: 'numeric', hour12: false, timeZone: QUIET_TZ
    }).format(now), 10) % 24;
    return QUIET_START > QUIET_END
        ? (hour >= QUIET_START || hour < QUIET_END)   // window crosses midnight (default 21→8)
        : (hour >= QUIET_START && hour < QUIET_END);
};

module.exports = {
    OPT_OUT_WORDS, OPT_IN_WORDS, HELP_WORDS,
    normalizeKeyword, isOptOut, isOptIn, isHelp,
    isQuietHours, QUIET_START, QUIET_END, QUIET_TZ
};
