const test=require('node:test'),assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const L=path.join(__dirname,'..');
const mk=()=>require(path.join(L,'store.js')).createStore(fs.mkdtempSync(path.join(os.tmpdir(),'tl5-')));
const SP=()=>require(path.join(L,'shop_call.js')),PR=()=>require(path.join(L,'shop_profile.js'));
test('three sample profiles load and validate',()=>{
  const all=PR().loadAll();assert.strictEqual(all.length>=3,true);
  for(const p of all)for(const k of ['shopName','serviceArea','hours','afterHours','ownerContact','greeting','handoff'])assert.ok(p[k],p.shopId+' missing '+k);
  assert.throws(()=>PR().validate({shopName:'x'}));
});
test('two shops produce different greetings and handoffs',()=>{
  const now=()=>Date.parse('2026-10-05T17:00:00Z');
  const a=SP().createShopCall(mk(),{profile:PR().load('rivera'),from:'+12145550111',now}),b=SP().createShopCall(mk(),{profile:PR().load('lonestar'),from:'+12145550112',now});
  const ga=SP().turn(a,'').text,gb=SP().turn(b,'').text;
  assert.match(ga,/Rivera Plumbing and Drain/);assert.match(gb,/Lone Star Rooter/);assert.notStrictEqual(ga,gb);
  assert.doesNotMatch(ga,/Agent Angel Plumbing Specialist/);assert.match(ga,/AI assistant/,'AI disclosure kept');
});
test('after-hours rule shows in greeting only outside hours, per shop',()=>{
  const sat=()=>Date.parse('2026-10-04T03:30:00Z'); // Sat 22:30 Chicago prior evening Sunday? 2026-10-03 22:30 CDT (Sat)
  const a=SP().createShopCall(mk(),{profile:PR().load('rivera'),from:'+12145550111',now:sat});
  assert.match(SP().turn(a,'').text,/on-call technician/);
  const day=()=>Date.parse('2026-10-05T17:00:00Z'); // Mon noon CDT
  const c=SP().createShopCall(mk(),{profile:PR().load('rivera'),from:'+12145550111',now:day});
  assert.doesNotMatch(SP().turn(c,'').text,/on-call technician/);
});
