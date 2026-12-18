/**
 * DHV CORP — Series C Canonical SOT
 * Unified AxiRate Dual-Stream Call Evaluator
 * Evaluates both Stream 1 (AI Agent Angel) and Stream 2 (Human Employee QA) with identical rubric parity.
 * Authority: Law T0.1, Law T3.16
 */

'use strict';

const AXIRATE_RUBRIC = [
  { id: 'R01_GREETING', name: 'Greeting & Disclosure', max_points: 10 },
  { id: 'R02_EMPATHY', name: 'Empathy & De-escalation', max_points: 10 },
  { id: 'R03_VERIFICATION', name: 'Verification Accuracy', max_points: 10 },
  { id: 'R04_JARGON_PURGE', name: 'Jargon Purge (Plain Speech)', max_points: 5 },
  { id: 'R05_COMPLETENESS', name: 'Mandatory Field Completeness', max_points: 15 },
  { id: 'R06_FRICTION_RATE', name: 'Turn-Taking & Zero Crosstalk', max_points: 10 },
  { id: 'R07_OBJECTION_HANDLING', name: 'Objection & Price Handling', max_points: 10 },
  { id: 'R08_EMERGENCY_TRIAGE', name: 'Emergency Protocol Adherence', max_points: 10 },
  { id: 'R09_CLOSING_CLARITY', name: 'Closing Clarity & Reference #', max_points: 5 },
  { id: 'R10_SMS_CONFIRMATION', name: 'SMS Follow-up Dispatch (<15s)', max_points: 5 },
  { id: 'R11_DURATION_EFFICIENCY', name: 'Call Duration Efficiency (<3.5m)', max_points: 5 },
  { id: 'R12_CONVERSION_OUTCOME', name: 'Definitive Booking/Retainer Outcome', max_points: 5 }
];

class AxiRateDualStreamEvaluator {
  constructor() {
    this.rubric = AXIRATE_RUBRIC;
  }

  evaluateCall(callData, streamType = 'STREAM_1_AI_AGENT') {
    if (!['STREAM_1_AI_AGENT', 'STREAM_2_HUMAN_EMPLOYEE'].includes(streamType)) {
      throw new Error(`Invalid streamType: ${streamType}. Must be STREAM_1_AI_AGENT or STREAM_2_HUMAN_EMPLOYEE.`);
    }

    const transcript = (callData.transcript || '').toLowerCase();
    const durationSeconds = Number(callData.duration_seconds || 180);
    const scores = {};
    let totalScore = 0;

    // R01: Greeting & Disclosure
    const hasGreeting = /\b(hello|thank you for calling|agent angel|this is)\b/i.test(transcript);
    const hasDisclosure = /\b(recorded|intake|quality)\b/i.test(transcript);
    scores['R01_GREETING'] = (hasGreeting ? 5 : 0) + (hasDisclosure ? 5 : 0);

    // R02: Empathy
    const hasEmpathy = /understand|sorry to hear|help you right away|take care of that|no problem/i.test(transcript);
    scores['R02_EMPATHY'] = hasEmpathy ? 10 : 4;

    // R03: Verification
    const hasAddress = Boolean(callData.address || /\b(street|drive|ave|avenue|road|dr|st|blvd|lane)\b/i.test(transcript));
    const hasPhone = Boolean(callData.caller_phone || /\d{3}[-.]?\d{3}[-.]?\d{4}/.test(transcript));
    scores['R03_VERIFICATION'] = (hasAddress ? 5 : 0) + (hasPhone ? 5 : 0);

    // R04: Jargon Purge
    const hasJargon = /subrogation|indemnification|adjudication|tpa fnol|hvac seer2 r410a/i.test(transcript);
    scores['R04_JARGON_PURGE'] = hasJargon ? 1 : 5;

    // R05: Completeness (Name, Issue, Location, Time Window)
    let completePoints = 0;
    if (callData.caller_name || /my name is|this is [a-z]+/i.test(transcript)) completePoints += 4;
    if (callData.issue_description || /leak|broken|repair|clog|accident|crash|damage/i.test(transcript)) completePoints += 4;
    if (hasAddress) completePoints += 4;
    if (callData.preferred_window || /morning|afternoon|today|tomorrow|asap|urgent/i.test(transcript)) completePoints += 3;
    scores['R05_COMPLETENESS'] = completePoints;

    // R06: Friction / Crosstalk
    const interruptions = Number(callData.interruptions_detected || 0);
    scores['R06_FRICTION_RATE'] = Math.max(0, 10 - (interruptions * 3));

    // R07: Objection Handling
    const hadPriceQuestion = /\b(how much|cost|price|estimate)\b/i.test(transcript);
    if (hadPriceQuestion) {
      const handledPrice = /dispatch fee|standard rate|flat fee|quote on site|no surprise/i.test(transcript);
      scores['R07_OBJECTION_HANDLING'] = handledPrice ? 10 : 3;
    } else {
      scores['R07_OBJECTION_HANDLING'] = 10;
    }

    // R08: Emergency Protocol
    const isEmergency = /\b(leak\w*|burst|flood\w*|fire|sparks?|sparking|blood|bleeding|er|emergency room|ambulance)\b/i.test(transcript);
    if (isEmergency) {
      const triageDone = /\b(shut off|main (water )?valve|breaker|evacuate|paramedics?|safety|safe)\b/i.test(transcript);
      scores['R08_EMERGENCY_TRIAGE'] = triageDone ? 10 : 2;
    } else {
      scores['R08_EMERGENCY_TRIAGE'] = 10;
    }

    // R09: Closing Clarity
    const hasRefNum = Boolean(callData.confirmation_id || /confirmation|reference|job #|claim #/i.test(transcript));
    scores['R09_CLOSING_CLARITY'] = hasRefNum ? 5 : 2;

    // R10: SMS Confirmation
    const smsSent = Boolean(callData.sms_sent_seconds && callData.sms_sent_seconds <= 15);
    scores['R10_SMS_CONFIRMATION'] = smsSent ? 5 : (callData.sms_sent ? 3 : 0);

    // R11: Duration Efficiency (<210 seconds = 3.5 min)
    scores['R11_DURATION_EFFICIENCY'] = durationSeconds <= 210 ? 5 : (durationSeconds <= 300 ? 3 : 1);

    // R12: Conversion Outcome
    const booked = Boolean(callData.booked || /appointment set|technician scheduled|retainer sent|claim logged/i.test(transcript));
    scores['R12_CONVERSION_OUTCOME'] = booked ? 5 : 0;

    // Calculate total
    for (const r of this.rubric) {
      totalScore += (scores[r.id] || 0);
    }

    const evaluation = {
      call_id: callData.call_id || 'call_' + Math.random().toString(36).substring(2, 9),
      stream_type: streamType,
      evaluator_version: 'AxiRate_v2.0_Canonical',
      timestamp: new Date().toISOString(),
      overall_score: totalScore,
      rating: totalScore >= 90 ? 'ELITE' : (totalScore >= 75 ? 'STANDARD' : 'AT_RISK'),
      breakdown: scores,
      defects_detected: this.extractDefects(scores),
      action_recommendation: totalScore >= 85 ? 'Approved for direct dispatch' : 'Supervisor review required'
    };

    return evaluation;
  }

  extractDefects(scores) {
    const defects = [];
    if (scores['R01_GREETING'] < 8) defects.push('DEFECT_WEAK_GREETING_OR_DISCLOSURE');
    if (scores['R04_JARGON_PURGE'] < 3) defects.push('DEFECT_TECHNICAL_JARGON_USED');
    if (scores['R05_COMPLETENESS'] < 10) defects.push('DEFECT_INCOMPLETE_INTAKE_FIELDS');
    if (scores['R08_EMERGENCY_TRIAGE'] < 8) defects.push('DEFECT_FAILED_EMERGENCY_SHUTOFF_PROTOCOL');
    if (scores['R12_CONVERSION_OUTCOME'] === 0) defects.push('DEFECT_MISSED_APPOINTMENT_CONVERSION');
    return defects;
  }
}

module.exports = { AxiRateDualStreamEvaluator, AXIRATE_RUBRIC };
