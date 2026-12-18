// Replays a .vercelignore (gitignore-style globs) against file paths, case-sensitive AND case-insensitive.
// Vercel CLI builds its matcher with the `ignore` npm package, whose default is ignorecase:true.
// usage: node vercelignore_replay.js <.vercelignore> <path>...
const fs = require('fs');
const [ignoreFile, ...paths] = process.argv.slice(2);
const rules = fs.readFileSync(ignoreFile, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));

function toRe(rule, ci) {
  const trimmed = rule.replace(/^\//, '').replace(/\/$/, '');
  const anchored = trimmed.includes('/');
  const body = trimmed
    .split('**').map(part => part
      .split('').map(ch => ch === '*' ? '[^/]*' : ch === '?' ? '[^/]' : ch.replace(/[.+^${}()|[\]\\]/, '\\$&'))
      .join(''))
    .join('.*');
  return new RegExp((anchored ? '^' : '(^|/)') + body + '(/|$)', ci ? 'i' : '');
}

let dropped = 0;
for (const p of paths) {
  const res = {};
  for (const ci of [false, true]) {
    const hit = rules.find(r => toRe(r, ci).test(p));
    res[ci ? 'ci' : 'cs'] = hit ? 'IGNORED by "' + hit + '"' : 'ships';
  }
  console.log(p + '\n   case-sensitive:   ' + res.cs + '\n   case-insensitive: ' + res.ci);
  if (res.cs !== 'ships' || res.ci !== 'ships') dropped++;
}
console.log('paths dropped in at least one mode: ' + dropped + ' of ' + paths.length);
