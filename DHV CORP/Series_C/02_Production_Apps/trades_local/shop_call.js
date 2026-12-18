'use strict';
// NEW layer over session_wrapper.js (which wraps the untouched engine). Adds per-shop profile text, the quote step,
// and fixes the engine closing line that claims a text was sent when the caller declined texts.
const W = require('./session_wrapper.js'), PR = require('./shop_profile.js'), Q = require('./quote.js');

function createShopCall(store, opts = {}) {
  const call = W.createCall(store, opts);
  call.profile = PR.validate(opts.profile); call.offerPath = opts.offerPath; call.quote = null; call.quoteSaid = false; call.greeted = false;
  return call;
}
// remove any claim that a text/link was sent; replace with truthful wording
function fixSmsClaims(text) {
  return text
    .replace(/,? and sent to your phone via text/gi, '. No text message was sent because you chose not to receive texts')
    .replace(/,? and dispatched to your mobile phone via text and email confirmation/gi, '. No text or email confirmation was sent because you chose not to receive texts')
    .replace(/,? and dispatched to your mobile phone with your (?:<[^>]+>)?live(?:<\/phoneme>)? dashboard link( and schedule)?/gi, '')
    .replace(/Would you like us to text you[^?]*\?/gi, '')
    .replace(/\s{2,}/g, ' ').trim();
}
function turn(call, speech) {
  const prof = call.profile, s = call.session;
  const r = W.turn(call, speech);
  let text = r.text;
  if (!call.greeted) { // first turn: shop greeting replaces the generic first sentence; recording/AI disclosure sentence is kept
    call.greeted = true;
    const rest = text.replace(/^[^.]*\.\s*/, '');
    const open = PR.isOpen(prof, call.now());
    text = prof.greeting + ' ' + rest + (open ? '' : ' ' + prof.afterHours.text);
    return Object.assign({}, r, { text });
  }
  if (call.appointment && !call.quoteSaid) { // quote step right after the caller picks a window
    call.quoteSaid = true; call.quote = Q.buildQuote({ offerPath: call.offerPath });
    const qt = call.quote.text; // insert right after the confirmed window, before the engine's next question
    text = /^Great, I have you down for [^.]*\./.test(text) ? text.replace(/^(Great, I have you down for [^.]*\.)/, (m) => m + ' ' + qt) : text + ' ' + qt;
  }
  if (r.complete) {
    if (s.ticket.smsConsent !== true) text = fixSmsClaims(text);
    text = text.replace(/(?:Transferring you over to|Passing you over to) Matthew[^]*$/i, prof.handoff);
    if (s.claimRef) {
      const t = call.store.getTicket(s.claimRef) || { ref: s.claimRef };
      call.store.saveTicket(Object.assign(t, { shopId: prof.shopId, shopName: prof.shopName, quote: call.quote, smsDeclined: s.ticket.smsConsent !== true }));
    }
  }
  return Object.assign({}, r, { text });
}
module.exports = { createShopCall, turn, fixSmsClaims };
