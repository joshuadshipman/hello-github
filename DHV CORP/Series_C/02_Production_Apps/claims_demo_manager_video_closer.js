#!/usr/bin/env node
/**
 * CLAIMS DEMO MANAGER-SHAREABLE VIDEO CLOSER & OUTPUT REPLAY GENERATOR
 * =====================================================================
 * Implements JD's directive:
 * "We still need a better closing for the claims which would be maybe a video that
 *  we can give the link to a video they can send to their manager or we can send
 *  their manager a video of what the person just did — their output — so that the
 *  manager doesn't have to sit through and actually do a demo unless they want to.
 *  But they can see the concept directly and then they can start talking to their peers about it."
 */

function buildManagerShareableCloserPacket(callData = {}) {
  const callId = callData.callId || 'DEMO-' + Date.now().toString(36).toUpperCase();
  const callerName = callData.callerName || 'Claims Tester';
  const track = callData.track || 'CARRIER_108';
  const baseUrl = callData.baseUrl || 'https://aiagentangel.com/dev';

  const managerReplayUrl = `${baseUrl}/claims-demo-output.html?replay=${encodeURIComponent(callId)}&mode=manager_exec_brief&track=${encodeURIComponent(track)}`;

  const spokenClosingScript =
    `Before we wrap up, I have compiled everything we just captured into a 45-second Executive Output Video and Preliminary Claim Packet. ` +
    `I just texted the link to your phone so you can forward it directly to your Claims Manager, VP, or peers. ` +
    `They don't have to sit through a live call—they can click that link and immediately see the Preliminary ACORD form, ` +
    `the 72-point CS coaching scorecard with separated Red Flags, the 5-photo EXIF verification, and the true-scale collision diagram from your test right now.`;

  const smsToTesterBody =
    `[AIAgentAngel Claims Demo Output] Here is the 45-sec Manager Executive Replay of the test call you just completed (${callId}). ` +
    `Forward this link to your Manager or VP so they can inspect the generated ACORD packet, 108/72 Scorecard & Collision Diagram in 1 click without dialing in: ${managerReplayUrl}`;

  const managerForwardEmailSubject = `45-Sec Output Replay: Live AI FNOL & AxiRate Audit Test (${callId})`;
  const managerForwardEmailBody = [
    `Hi — I just ran a 90-second live voice test on AIAgentAngel and wanted you to see the output packet it generated automatically.`,
    ``,
    `You don't need to dial in or sit through a demo call. Click the 45-second Manager Output Replay below to see what the system produced from my test:`,
    `👉 ${managerReplayUrl}`,
    ``,
    `Included in this output view:`,
    `1. Preliminary ACORD FNOL Packet (Texas Insurance Code §4101 compliant)`,
    `2. AxiRate 72-Point Live CS Scorecard + Separated Flag-Only Red Flags (SIU/BI/Attorney)`,
    `3. 5-Photo EXIF GPS/Timestamp Verification Matrix`,
    `4. True-Scale TxDOT CR-3 Collision Reconstruction Diagram`
  ].join('\n');

  return {
    callId,
    callerName,
    track,
    managerReplayUrl,
    spokenClosingScript,
    smsToTesterBody,
    managerForwardEmailSubject,
    managerForwardEmailBody,
    generatedAt: new Date().toISOString()
  };
}

module.exports = { buildManagerShareableCloserPacket };
