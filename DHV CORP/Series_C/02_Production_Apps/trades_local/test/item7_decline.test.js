const test=require('node:test'),assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const L=path.join(__dirname,'..');
const SP=()=>require(path.join(L,'shop_call.js')),PR=()=>require(path.join(L,'shop_profile.js')),W=()=>require(path.join(L,'session_wrapper.js'));
const CLAIM=/sent to your phone|via text|we texted|texted you|dispatched to your mobile|enviada? por texto/i;
const SCRIPT=(sms)=>[null,'My name is John Smith','123 Elm Street, Dallas Texas','I have a burst pipe and water is actively leaking under the sink','It is an emergency, I need someone out today','As soon as possible please','the second one',sms,'Yes that is correct'];
const mk=()=>require(path.join(L,'store.js')).createStore(fs.mkdtempSync(path.join(os.tmpdir(),'tl7-')));
const now=()=>Date.parse('2026-10-05T17:00:00Z');
test('BASE wrapper (old layer) still emits the false claim on decline - proves the defect',()=>{
  const c=W().createCall(mk(),{from:'+12145550111',baseUrl:'http://127.0.0.1:1',now});const said=[];
  for(const x of SCRIPT('No thanks, I would rather not get a text')){said.push(W().turn(c,x||'').text);if(c.session.isComplete)break;}
  assert.strictEqual(c.session.ticket.smsConsent,false);assert.ok(said.some(s=>CLAIM.test(s)),'defect present in engine');
});
test('NEW layer: decline produces no "we texted you" claim and no SMS queued',()=>{
  const store=mk();const c=SP().createShopCall(store,{profile:PR().load('rivera'),from:'+12145550111',baseUrl:'http://127.0.0.1:1',now});const said=[];
  for(const x of SCRIPT('No thanks, I would rather not get a text')){said.push(SP().turn(c,x||'').text);if(c.session.isComplete)break;}
  assert.ok(c.session.isComplete);assert.strictEqual(c.session.ticket.smsConsent,false);
  for(const s of said)assert.doesNotMatch(s,CLAIM);
  assert.strictEqual(store.readOutbox().length,0);
  assert.match(said[said.length-1],/Maria Rivera/,'shop handoff used');
});
test('NEW layer: consent given keeps the text claim true (SMS queued)',()=>{
  const store=mk();const c=SP().createShopCall(store,{profile:PR().load('rivera'),from:'+12145550111',baseUrl:'http://127.0.0.1:1',now});const said=[];
  for(const x of SCRIPT('Sure, you can text me the link')){said.push(SP().turn(c,x||'').text);if(c.session.isComplete)break;}
  assert.strictEqual(store.readOutbox().length,1);assert.match(said[said.length-1],/text/i);
});
