const test=require('node:test'),assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const L=path.join(__dirname,'..');
const A=()=>require(path.join(L,'appointment.js'));
test('offerWindows returns two distinct future windows',()=>{
  const now=Date.parse('2026-10-05T03:10:00Z');const o=A().offerWindows(now,{emergency:true});
  assert.strictEqual(o.length,2);assert.ok(o[0].start>now&&o[1].start>=o[0].end);assert.ok(o[0].label&&o[1].label);
});
test('parseChoice',()=>{
  const o=A().offerWindows(Date.now(),{});
  assert.strictEqual(A().parseChoice('the first one please',o),0);assert.strictEqual(A().parseChoice('number 2',o),1);
  assert.strictEqual(A().parseChoice('the later one',o),1);assert.strictEqual(A().parseChoice('hmm not sure',o),null);
});
test('bot offers two windows, stores chosen start on ticket, writes .ics',()=>{
  const {createStore}=require(path.join(L,'store.js')),W=require(path.join(L,'session_wrapper.js'));
  const store=createStore(fs.mkdtempSync(path.join(os.tmpdir(),'tl3-')));
  const now=Date.parse('2026-10-05T03:10:00Z');
  const call=W.createCall(store,{from:'+12145550111',baseUrl:'http://127.0.0.1:1',now:()=>now});
  let said=[];
  for(const x of [null,'My name is John Smith','123 Elm Street, Dallas Texas','I have a burst pipe and water is actively leaking under the sink','It is an emergency, I need someone out today','As soon as possible please','the second one','Sure, you can text me the link','Yes that is correct']){
    said.push(W.turn(call,x||'').text);if(call.session.isComplete)break;}
  const offered=call.offers;assert.strictEqual(offered.length,2);
  assert.ok(said.some(s=>s.includes(offered[0].label)&&s.includes(offered[1].label)),'speech names both windows');
  const t=store.getTicket(call.session.claimRef);
  assert.strictEqual(t.appointment.start,new Date(offered[1].start).toISOString());
  const ics=path.join(store.dir,'ics',call.session.claimRef+'.ics');assert.ok(fs.existsSync(ics));
  const txt=fs.readFileSync(ics,'utf8');
  assert.match(txt,/BEGIN:VCALENDAR/);assert.match(txt,/\r\nDTSTART:\d{8}T\d{6}Z\r\n/);assert.match(txt,/LOCATION:123 Elm Street/);assert.match(txt,/END:VEVENT/);
  assert.ok(txt.includes('DTSTART:'+new Date(offered[1].start).toISOString().replace(/[-:]|\.\d{3}/g,'')));
});
