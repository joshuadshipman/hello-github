const fs = require('fs');
const callSet = JSON.parse(fs.readFileSync('CALL_SET_02.json', 'utf8'));
const negControlSrc = fs.readFileSync('verify_parsing_gate_negative_control.js', 'utf8');
const knownBadMatch = negControlSrc.match(/KNOWN_BAD_PHRASES\s*=\s*\[([\s\S]*?)\n\];/);
const knownBadCount = knownBadMatch
  ? (knownBadMatch[1].match(/^\s*"(?:[^"\\]|\\.)*",?\s*$/gm) || []).length
  : 0;
let goldFieldCount = 0;
for (const call of callSet.calls) {
  const gold = call.goldExtraction || {};
  for (const value of Object.values(gold)) {
    if (typeof value === 'string' && value.length > 0) goldFieldCount++;
  }
}
console.log('knownBad', knownBadCount, 'goldFields', goldFieldCount, 'expected', knownBadCount + goldFieldCount);
