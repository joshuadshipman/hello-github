const engine = require('./claims_intake_engine');
const session = engine.createSession('MOCK-TEST-DR17', '+17549990710');
session.language = 'es';
session.lossType = 'collision';
session.turnCount = 3;
session.hasGreeted = true;
session.narrativeHeard = true;
session.askedSlots = ['vehicle', 'location', 'timeOfLoss', 'lossDetail', 'otherParty', 'injury', 'police', 'vehicleLocation'];
session.fnolData = {
  language: 'es', callerName: 'Carlos Gomez', policyNumber: 'POL 88392',
  vehicleInfo: 'Ford F150 2024', locationOfLoss: 'calle Principal y avenida Elm',
  timeOfLoss: 'hoy por la tarde', lossTypeDetail: 'colision sin otro vehiculo',
  otherVehicleInvolved: false, injuryStatus: false, policeReport: 'None (No)',
  vehicleCurrentLocation: 'en mi casa'
};

const result = engine.evaluateTurn(session, 'Sin otros detalles, prefiero mensaje de texto.', { language: 'es' });
const spoken = result.speechChunks.map(c => c.text).join(' ');

let ok = true;
if (result.isFinal) { ok = false; console.error('FAIL: call closed without asking summaryConfirm'); }
if (session.pendingSlot !== 'summaryConfirm') { ok = false; console.error('FAIL: pendingSlot=' + session.pendingSlot); }
if (!/resumen|detalles correctos/i.test(spoken)) { ok = false; console.error('FAIL: no summary recited: ' + spoken); }

if (ok) { console.log('PASS: ' + spoken); process.exit(0); } else { process.exit(1); }
