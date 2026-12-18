/**
 * Auto Claims Specialist — Photo Upload API Route
 * ===============================================
 * Receives vehicle damage photo uploads from callers via SMS/Web link,
 * attaches them to the caller's FNOL reference file card (REF-XXXXX),
 * and updates the live executive dashboard.
 */

const querystring = require('querystring');

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch(e) { body = querystring.parse(body); }
  }

  const refNumber = body.ref || req.query.ref || "REF-98402";
  const photoUrl = body.photoUrl || body.imageUrl || "https://agentangel.io/assets/vehicle_damage_sample.jpg";
  const caption = body.caption || "Caller Vehicle Damage Upload";

  global.fnolCallStore = global.fnolCallStore || [];
  let session = global.fnolCallStore.find(s => s.referenceNumber === refNumber);
  
  if (!session) {
    session = {
      callSid: `CALL-SMS-${Date.now()}`,
      fromNumber: "+17543342877",
      startTime: new Date().toISOString(),
      referenceNumber: refNumber,
      isCatEvent: false,
      status: "COMPLETED",
      photos: [],
      acordFields: {
        lossType: "Auto Vehicle Damage",
        location: "Photo Submission",
        policeReport: "Attached to File",
        faultStatus: "Under Review"
      },
      transcript: []
    };
    global.fnolCallStore.unshift(session);
  }

  session.photos.push({
    url: photoUrl,
    caption: caption,
    uploadedAt: new Date().toISOString()
  });

  return res.status(200).json({
    status: "SUCCESS",
    message: `Photo successfully attached to intake reference file ${refNumber}`,
    referenceNumber: refNumber,
    photoCount: session.photos.length
  });
};
