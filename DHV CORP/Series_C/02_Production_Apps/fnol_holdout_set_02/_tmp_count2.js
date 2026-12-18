const fs = require('fs');
const path = require('path');
const callSet = JSON.parse(fs.readFileSync(path.join(__dirname, 'CALL_SET_02.json'), 'utf8'));
const negSrc = fs.readFileSync(path.join(__dirname, 'verify_parsing_gate_negative_control.js'), 'utf8');
const m = negSrc.match(/KNOWN_BAD_PHRASES\s*=\s*\[([\s\S]*?)\n\];/);
const knownBadCount = m ? (m[1].match(/^\s*"(?:[^"\\]|\\.)*",?\s*$/gm) || []).length : 0;
let goldFieldCount = 0;
for (const call of callSet.calls) {
  const gold = call.goldExtraction || {};
  for (const v of Object.values(gold)) {
    if (typeof v === 'string' && v.length > 0) goldFieldCount++;
  }
}
console.log('callCount', callSet.calls.length);
console.log('knownBad', knownBadCount, 'gold', goldFieldCount, 'total', knownBadCount + goldFieldCount);
