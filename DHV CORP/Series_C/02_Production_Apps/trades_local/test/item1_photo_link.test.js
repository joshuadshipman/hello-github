const test=require('node:test'),assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const L=path.join(__dirname,'..');
const mk=()=>fs.mkdtempSync(path.join(os.tmpdir(),'tl1-'));
const DRIVE=[null,'My name is John Smith','123 Elm Street, Dallas Texas','I have a burst pipe and water is actively leaking under the sink','It is an emergency, I need someone out today','As soon as possible please','the first one','Sure, you can text me the link','Yes that is correct'];
function run(consentText){
  const {createStore}=require(path.join(L,'store.js')),W=require(path.join(L,'session_wrapper.js'));
  const store=createStore(mk());
  const call=W.createCall(store,{from:'+12145550111',did:'+17543342877',baseUrl:'http://127.0.0.1:8787'});
  const t=DRIVE.slice();t[7]=consentText;
  for(const x of t){W.turn(call,x||'');if(call.session.isComplete)break;}
  return {store,call};
}
test('consent -> one-time link generated and SMS queued to stub outbox',()=>{
  const {store,call}=run('Sure, you can text me the link');
  assert.strictEqual(call.session.inCallSmsDispatched,true);
  const ob=store.readOutbox();assert.strictEqual(ob.length,1);
  assert.strictEqual(ob[0].transmitted,false);assert.strictEqual(ob[0].provider,'stub-file');
  assert.strictEqual(ob[0].to,'+12145550111');
  assert.match(ob[0].body,/http:\/\/127\.0\.0\.1:8787\/upload-photo\?t=[A-Za-z0-9_-]{20,}/);
  assert.ok(ob[0].body.includes(call.session.claimRef));
  const tok=ob[0].body.match(/t=([A-Za-z0-9_-]+)/)[1];
  const P=require(path.join(L,'photo_link.js'));
  assert.strictEqual(P.checkToken(store,tok).ref,call.session.claimRef);
});
test('no consent -> no link and no SMS',()=>{
  const {store,call}=run('No thanks, no texts');
  assert.ok(!call.session.inCallSmsDispatched);assert.strictEqual(store.readOutbox().length,0);
});
test('token is one-time and expires',()=>{
  const {createStore}=require(path.join(L,'store.js')),P=require(path.join(L,'photo_link.js'));
  const store=createStore(mk());
  const a=P.issueLink(store,'SVC-PLB-1',{baseUrl:'http://x',now:1000,ttlMs:5000});
  assert.ok(P.checkToken(store,a.token,2000));
  assert.strictEqual(P.checkToken(store,a.token,9000),null);
  const b=P.issueLink(store,'SVC-PLB-2',{baseUrl:'http://x',now:1000,ttlMs:5000});
  P.consumeToken(store,b.token);
  assert.strictEqual(P.checkToken(store,b.token,2000),null);
});
