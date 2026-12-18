const test=require('node:test'),assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const L=path.join(__dirname,'..');
const PNG=Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(64,1)]);
function post(port,url,filename,ctype,buf){return new Promise(res=>{
  const b='----tlb';const body=Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="photo"; filename="${filename}"\r\nContent-Type: ${ctype}\r\n\r\n`),buf,Buffer.from(`\r\n--${b}--\r\n`)]);
  const r=http.request({host:'127.0.0.1',port,path:url,method:'POST',headers:{'content-type':'multipart/form-data; boundary='+b,'content-length':body.length}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});r.on('error',()=>res({status:0,body:''}));r.end(body);});}
function get(port,url){return new Promise(res=>http.get({host:'127.0.0.1',port,path:url},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));}));}
async function setup(){
  const {createStore}=require(path.join(L,'store.js')),P=require(path.join(L,'photo_link.js')),S=require(path.join(L,'server.js'));
  const store=createStore(fs.mkdtempSync(path.join(os.tmpdir(),'tl2-')));
  store.saveTicket({ref:'SVC-PLB-9',callerName:'T'});
  const srv=S.createServer(store,{maxBytes:200000});await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  return {store,P,srv,port:srv.address().port};
}
test('GET page, POST valid png stores under per-ticket folder and attaches to ticket; token one-time',async()=>{
  const {store,P,srv,port}=await setup();
  const {token}=P.issueLink(store,'SVC-PLB-9',{baseUrl:''});
  const g=await get(port,'/upload-photo?t='+token);assert.strictEqual(g.status,200);assert.match(g.body,/<form/);
  const r=await post(port,'/upload-photo?t='+token,'leak.png','image/png',PNG);assert.strictEqual(r.status,200);
  const t=store.getTicket('SVC-PLB-9');assert.strictEqual(t.photos.length,1);
  const f=path.join(store.ticketDir('SVC-PLB-9'),t.photos[0].file);assert.ok(fs.existsSync(f));assert.ok(f.includes('SVC-PLB-9'));
  const again=await post(port,'/upload-photo?t='+token,'leak.png','image/png',PNG);assert.strictEqual(again.status,403);
  srv.close();
});
test('rejects wrong type, spoofed type, oversize, bad token',async()=>{
  const {store,P,srv,port}=await setup();
  const mkt=()=>P.issueLink(store,'SVC-PLB-9',{baseUrl:''}).token;
  assert.strictEqual((await post(port,'/upload-photo?t='+mkt(),'a.exe','application/octet-stream',Buffer.from('MZ....'))).status,415);
  assert.strictEqual((await post(port,'/upload-photo?t='+mkt(),'a.png','image/png',Buffer.from('<html>not an image</html>'))).status,415);
  assert.strictEqual((await post(port,'/upload-photo?t='+mkt(),'big.png','image/png',Buffer.concat([PNG,Buffer.alloc(300000)]))).status,413);
  assert.strictEqual((await post(port,'/upload-photo?t=bogus','a.png','image/png',PNG)).status,403);
  assert.ok(!(store.getTicket('SVC-PLB-9').photos||[]).length);
  srv.close();
});
