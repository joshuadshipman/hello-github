'use strict';
// Per-shop profiles: one JSON per shop in ./profiles. Pure local file reads.
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'profiles');
const REQ = ['shopId', 'shopName', 'serviceArea', 'hours', 'afterHours', 'ownerContact', 'greeting', 'handoff'];
function validate(p) {
  for (const k of REQ) if (p == null || p[k] == null || p[k] === '') throw new Error('profile missing ' + k);
  if (!/^\d\d:\d\d$/.test(p.hours.open) || !/^\d\d:\d\d$/.test(p.hours.close) || !Array.isArray(p.hours.days)) throw new Error('profile hours malformed');
  return p;
}
function loadAll(dir) { return fs.readdirSync(dir || DIR).filter(f => f.endsWith('.json')).map(f => validate(JSON.parse(fs.readFileSync(path.join(dir || DIR, f), 'utf8')))); }
function load(shopId, dir) { const p = loadAll(dir).find(x => x.shopId === shopId); if (!p) throw new Error('no such shop ' + shopId); return p; }
// true when `ms` falls inside the shop's open hours in its own timezone
function isOpen(p, ms) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: p.timezone || 'America/Chicago', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const g = (t) => f.find(x => x.type === t).value;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday')), hm = g('hour') + ':' + g('minute');
  return p.hours.days.includes(day) && hm >= p.hours.open && hm < p.hours.close;
}
module.exports = { load, loadAll, validate, isOpen, DIR };
