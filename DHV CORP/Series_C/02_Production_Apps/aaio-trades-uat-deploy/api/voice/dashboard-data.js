/**
 * Auto Claims Specialist — Live Dashboard Telemetry API Route
 * ==========================================================
 * Serves real-time FNOL call cards, transcripts, CAT adjuster routing flags,
 * reference numbers, and photo attachments for executive dashboards.
 */

const https = require('https');

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');

  let calls = global.fnolCallStore || [];

  // Fallback demo/UAT data if in-memory store is empty on fresh container reboot
  if (calls.length === 0) {
    calls = [
      {
        callSid: "CALL-UAT-469-891",
        fromNumber: "+17543342877",
        startTime: new Date(Date.now() - 300000).toISOString(),
        referenceNumber: "REF-98402",
        isCatEvent: false,
        status: "COMPLETED",
        photos: [
          { url: "https://agentangel.io/assets/vehicle_damage_sample.jpg", caption: "Rear Bumper Impact Point" }
        ],
        acordFields: {
          lossType: "Auto Accident - Rear End Collision",
          location: "Main St & 5th Ave Intersection",
          policeReport: "Police Officer Filed Report #4092",
          faultStatus: "Other driver admitted failing to brake at red light"
        },
        transcript: [
          { role: "agent", text: "Thank you for calling AgentAngel Auto Claims Specialist. Are you calling to report a new vehicle accident, and is anyone injured?" },
          { role: "caller", text: "I was stopped at a red light on 5th Ave when a delivery van hit my rear bumper. No injuries." },
          { role: "agent", text: "Understood. I am recording your loss details. Can you describe where the accident happened and which vehicles were involved?" },
          { role: "caller", text: "Main Street and 5th Ave. Rear bumper and trunk lid are crushed." },
          { role: "agent", text: "Thank you. Did the other driver admit fault or were police called to the scene?" },
          { role: "caller", text: "Police filed report 4092. Other driver admitted he wasn't looking." },
          { role: "agent", text: "Thank you. I have captured your complete notice of loss. I am sending a text message with a photo upload link. Your intake reference number is REF-98402. An adjuster will review your reference file and generate your official claim number." }
        ]
      },
      {
        callSid: "CALL-CAT-SURGE-902",
        fromNumber: "+12145550199",
        startTime: new Date(Date.now() - 1200000).toISOString(),
        referenceNumber: "REF-44910",
        isCatEvent: true,
        status: "COMPLETED",
        photos: [
          { url: "https://agentangel.io/assets/hail_damage_sample.jpg", caption: "Severe Hail Denting & Windshield Crack" }
        ],
        acordFields: {
          lossType: "Catastrophe Hail & Wind Damage",
          location: "Dallas North Tollway & Spring Valley",
          policeReport: "N/A (Severe Hail Storm)",
          faultStatus: "Comprehensive Weather Claim (CAT Surge)"
        },
        transcript: [
          { role: "agent", text: "Thank you for calling AgentAngel Auto Claims Specialist. Are you calling to report a new vehicle accident, and is anyone injured?" },
          { role: "caller", text: "Severe hail storm just smashed my windshield and dented the hood and roof." },
          { role: "agent", text: "Understood. I have flagged this loss as a Catastrophe Surge event and assigned it to our specialized CAT Adjuster queue." }
        ]
      }
    ];
  }

  return res.status(200).json({
    totalCalls: calls.length,
    catEventsCount: calls.filter(c => c.isCatEvent).length,
    activeNumber: "+17543342877",
    calls: calls
  });
};
