'use strict';

/**
 * test_plumbing_regional_and_sales_bot_lifecycle.js
 * ============================================================================
 * Deterministic End-to-End Test Suite for:
 *   1. Maine (207) vs. Dallas (214/469) vs. FL/MW/SW Regional & Demographic Profiles
 *   2. Stage 1: Pre-Dispatch Visual Photo & Equipment Data-Plate Job Packet
 *   3. Stage 2: Day 1 / Day 3 / Day 7 Unclosed Quote Follow-Up & Reply Conversion
 *   4. Stage 3 & 4: 24h Post-Job Check-In & Sentiment-Gated 5-Star Google Review Engine
 *   5. 8-Function Self-Selling Sales Bot Buyer Belief Evaluator (EN & ES)
 *   6. Live HTTP Endpoints on voice_webhook_server.js
 * ============================================================================
 */

const assert = require('assert');
const http = require('http');
const engine = require('./plumbing_regional_and_lifecycle_sales_engine');
const voiceServer = require('./voice_webhook_server');

function httpRequestJson(port, method, reqPath, payload = null) {
  return new Promise((resolve, reject) => {
    const bodyStr = payload ? JSON.stringify(payload) : '';
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: payload ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr)
      } : {}
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ statusCode: res.statusCode, body: JSON.parse(data) });
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function runTests() {
  const results = [];

  // T1: Maine (207) vs. Dallas (214/469) Regional & Demographic Plumbing Profiles
  {
    const maineRural = engine.resolveRegionalPlumbingProfile({
      fromNumber: '+12075550142',
      city: 'Bangor, ME',
      populationEstimate: 31500
    });
    assert.strictEqual(maineRural.state, 'ME');
    assert.strictEqual(maineRural.regionId, 'NORTHEAST_FREEZE_BASEMENT');
    assert.strictEqual(maineRural.demographicTier.tierId, 'RURAL_EXURBAN');
    assert.ok(maineRural.topCallTypes.some(t => /boiler/i.test(t)), 'Maine profile must include hydronic boiler calls');
    assert.ok(maineRural.topCallTypes.some(t => /frozen/i.test(t)), 'Maine profile must include frozen pipe calls');
    assert.ok(/Well/i.test(maineRural.waterSourceTypical), 'Rural Maine must default to private well water');
    assert.ok(/Septic/i.test(maineRural.wastewaterTypical), 'Rural Maine must default to septic system');

    const dallasSuburban = engine.resolveRegionalPlumbingProfile({
      fromNumber: '+12145550188',
      city: 'Plano, TX',
      populationEstimate: 285000
    });
    assert.strictEqual(dallasSuburban.state, 'TX');
    assert.strictEqual(dallasSuburban.regionId, 'SOUTH_CLAY_SLAB');
    assert.strictEqual(dallasSuburban.demographicTier.tierId, 'SUBURBAN_RESIDENTIAL');
    assert.ok(dallasSuburban.topCallTypes.some(t => /slab/i.test(t)), 'Dallas profile must include under-slab leak calls');
    assert.ok(dallasSuburban.topCallTypes.some(t => /attic/i.test(t)), 'Dallas profile must include attic water heater calls');

    const dallasMetro = engine.resolveRegionalPlumbingProfile({
      fromNumber: '+14695550199',
      city: 'Dallas, TX',
      populationEstimate: 1300000
    });
    assert.strictEqual(dallasMetro.demographicTier.tierId, 'URBAN_COMMERCIAL_METRO');

    results.push({ test: 'T1_MAINE_VS_DALLAS_REGIONAL_AND_DEMOGRAPHIC_PLUMBING_PROFILES', status: 'PASS' });
  }

  // T2: Stage 1 Pre-Dispatch Visual Photo & Equipment Data-Plate Job Packet
  {
    const mainePacket = engine.buildPreDispatchVisualJobPacket({
      fromNumber: '+12075550142',
      callerName: 'Sarah Jenkins',
      serviceAddress: '42 Pine St, Portland, ME'
    });
    assert.strictEqual(mainePacket.stage, 'STAGE_1_PRE_DISPATCH_VISUAL_PACKET');
    assert.strictEqual(mainePacket.regionId, 'NORTHEAST_FREEZE_BASEMENT');
    assert.strictEqual(mainePacket.requiredPhotos.length, 3);
    assert.ok(mainePacket.requiredPhotos.some(p => /boiler|tridicator/i.test(p)));

    const dallasPacketEs = engine.buildPreDispatchVisualJobPacket({
      fromNumber: '+12145550144',
      callerName: 'Carlos Mendoza',
      serviceAddress: '4410 Oak Lawn Ave, Dallas, TX',
      language: 'es'
    });
    assert.strictEqual(dallasPacketEs.regionId, 'SOUTH_CLAY_SLAB');
    assert.ok(/etiqueta de serie\/capacidad/i.test(dallasPacketEs.smsPrompt));
    assert.ok(dallasPacketEs.regionalDiagnosticQuestion.includes('ático'));

    results.push({ test: 'T2_STAGE_1_PRE_DISPATCH_VISUAL_PHOTO_AND_DATA_PLATE_PACKET', status: 'PASS' });
  }

  // T3: Stage 2 Automated Unclosed Quote Follow-Up (Day 1, Day 3, Day 7) & Customer Reply Handling
  {
    const seq = engine.createQuoteFollowUpSequence({
      quoteId: 'QTE-DAL-901',
      customerName: 'Mark Davis',
      shopName: "Joe's Plumbing North Dallas",
      city: 'Dallas',
      jobType: 'Attic 50-Gallon Gas Water Heater Replacement',
      amountUsd: 2150
    });
    assert.strictEqual(seq.touches.length, 3);
    assert.deepStrictEqual(seq.touches.map(t => t.day), [1, 3, 7]);

    const financeReply = engine.evaluateQuoteCustomerReply({
      sequence: seq,
      replyText: 'Do you guys have monthly payment options?'
    });
    assert.strictEqual(financeReply.action, 'SEND_FINANCING_AND_GOOD_BETTER_BEST_OPTIONS');
    assert.ok(financeReply.autoReplyEn.includes('0%-down monthly payment plans'));

    const bookReply = engine.evaluateQuoteCustomerReply({
      sequence: seq,
      replyText: 'Yes, BOOK me for Thursday please!'
    });
    assert.strictEqual(bookReply.action, 'QUOTE_ACCEPTED_BOOK_JOB');
    assert.strictEqual(bookReply.status, 'CONVERTED_TO_BOOKED_JOB');
    assert.strictEqual(bookReply.revenueRecoveredUsd, 2150);

    results.push({ test: 'T3_STAGE_2_UNCLOSED_QUOTE_FOLLOWUP_DAY_1_3_7_AND_CONVERSION', status: 'PASS' });
  }

  // T4: Stage 3 & 4 Post-Job 24h Quality Check-In & Sentiment-Gated 5-Star Google Review
  {
    const happyOutcome = engine.evaluatePostJobFollowUpAndReview({
      jobId: 'JOB-DAL-501',
      customerName: 'Mark Davis',
      shopName: "Joe's Plumbing North Dallas",
      techName: 'Master Tech Mike',
      city: 'Dallas',
      customerReplyText: 'Everything is GREAT, dry, and plenty of hot water!',
      starRating: 5
    });
    assert.strictEqual(happyOutcome.stage4Outcome, 'FIVE_STAR_GOOGLE_REVIEW_AND_REFERRAL_INVITE');
    assert.strictEqual(happyOutcome.publicReviewLinkSent, true);
    assert.strictEqual(happyOutcome.ownerAlertDispatched, false);

    const issueOutcome = engine.evaluatePostJobFollowUpAndReview({
      jobId: 'JOB-ME-502',
      customerName: 'Sarah Jenkins',
      shopName: 'Pine Tree Plumbing & Heating',
      techName: 'Master Tech Dan',
      city: 'Portland',
      customerReplyText: 'The valve is still dripping a little bit on the basement floor.',
      starRating: 2
    });
    assert.strictEqual(issueOutcome.stage4Outcome, 'PRIVATE_OWNER_VIP_ESCALATION_AND_WARRANTY_CHECK');
    assert.strictEqual(issueOutcome.publicReviewLinkSent, false, 'Must NEVER send public review link when customer reports a leak');
    assert.strictEqual(issueOutcome.ownerAlertDispatched, true);
    assert.strictEqual(issueOutcome.warrantyTicketCreated, true);

    results.push({ test: 'T4_STAGE_3_AND_4_POST_JOB_24H_CHECKIN_AND_SENTIMENT_GATED_GOOGLE_REVIEW', status: 'PASS' });
  }

  // T5: 8-Function Self-Selling Bot Buyer Belief Evaluator
  {
    assert.strictEqual(engine.EIGHT_SELF_SELLING_BOT_FUNCTIONS.length, 8);

    const regionalQ = engine.evaluateSelfSellingBotTurn({
      utterance: 'Does this bot actually know the difference between Maine plumbing and Dallas Texas plumbing?',
      fromNumber: '+12075550199',
      city: 'Portland, ME'
    });
    assert.strictEqual(regionalQ.matchedFunction, 'FN_03_REGIONAL_DEMOGRAPHIC_FLUENCY');
    assert.ok(regionalQ.spokenResponse.includes('Maine'));
    assert.ok(regionalQ.spokenResponse.includes('Dallas'));

    const lifecycleQ = engine.evaluateSelfSellingBotTurn({
      utterance: 'Can it get photos of the job, follow up on my quotes, and ask for Google reviews after the job?',
      fromNumber: '+12145550144',
      city: 'Dallas, TX'
    });
    assert.strictEqual(lifecycleQ.matchedFunction, 'FN_05_QUOTE_AND_POST_JOB_LIFECYCLE');
    assert.ok(lifecycleQ.spokenResponse.includes('Stage 1'));
    assert.ok(lifecycleQ.spokenResponse.includes('Stage 4'));

    results.push({ test: 'T5_EIGHT_FUNCTION_SELF_SELLING_BOT_BUYER_BELIEF_EVALUATOR', status: 'PASS' });
  }

  // T6: Live HTTP Endpoints on voice_webhook_server.js
  {
    const srv = voiceServer.server;
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    try {
      const getRes = await httpRequestJson(port, 'GET', '/api/plumbing/regional-profile?phone=2075550199&city=Bangor&pop=31000');
      assert.strictEqual(getRes.statusCode, 200);
      assert.strictEqual(getRes.body.ok, true);
      assert.strictEqual(getRes.body.profile.state, 'ME');
      assert.strictEqual(getRes.body.profile.regionId, 'NORTHEAST_FREEZE_BASEMENT');

      const postRes = await httpRequestJson(port, 'POST', '/api/plumbing/regional-lifecycle-demo', {
        fromNumber: '+12145550144',
        city: 'Dallas, TX',
        populationEstimate: 1300000,
        customerName: 'Elena Rostova',
        shopName: "Joe's Plumbing Uptown Dallas",
        jobType: 'Under-Slab Leak Detection & Reroute',
        amountUsd: 2650,
        customerReplyText: 'Everything is great and 100% dry!',
        utterance: 'How do you handle photos, quote follow up, and reviews?'
      });
      assert.strictEqual(postRes.statusCode, 200);
      assert.strictEqual(postRes.body.ok, true);
      assert.strictEqual(postRes.body.profile.regionId, 'SOUTH_CLAY_SLAB');
      assert.strictEqual(postRes.body.lifecycle.stage2Quote.touches.length, 3);
      assert.strictEqual(postRes.body.lifecycle.stage3And4Review.stage4Outcome, 'FIVE_STAR_GOOGLE_REVIEW_AND_REFERRAL_INVITE');
    } finally {
      await new Promise(resolve => srv.close(resolve));
    }

    results.push({ test: 'T6_LIVE_HTTP_ENDPOINTS_REGIONAL_PROFILE_AND_LIFECYCLE_DEMO', status: 'PASS' });
  }

  console.log(JSON.stringify({
    suite: 'test_plumbing_regional_and_sales_bot_lifecycle',
    total: results.length,
    passed: results.length,
    failed: 0,
    results
  }, null, 2));
}

runTests().catch(err => {
  console.error('[TEST FAILURE]', err);
  process.exit(1);
});
