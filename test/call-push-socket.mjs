// المكالمة الداخلة لازم تطلع إشعار على المتصفح حتى لو فيه سوكت مفتوح (تاب في الخلفية).
// الاختبار بيحط اشتراك Web Push وهمي على endpoint محلي ويشوف السيرفر بعت ولا لأ.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(p=>existsSync(p));
const DATA_DIR = mkdtempSync(join(tmpdir(),'wasla-cpush-'));
const PASS = 'cpush1234pass';
const PORT = 49900 + Math.floor(Math.random()*90);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = (()=>{const p=process.env.SHOTS_DIR||'/downloads/call-incoming-shots';try{mkdirSync(p,{recursive:true});return p;}catch(e){return tmpdir();}})();
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let server=null, chrome=null, failures=0;
const ok=(c,l)=>{console.log((c?'PASS ':'FAIL ')+l); if(!c) failures++;};
const timer=setTimeout(()=>{console.error('timed out');process.exit(1);},150000); timer.unref();

// endpoint وهمي بيستقبل الـ push
const pushes=[];
// شهادة مؤقتة للـ sink عشان الـ endpoint لازم يبقى https
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
  '-keyout',join(DATA_DIR,'k.pem'),'-out',join(DATA_DIR,'c.pem')],{stdio:'ignore'});
const { readFileSync } = await import('node:fs');
const sink = createServer({key:readFileSync(join(DATA_DIR,'k.pem')),cert:readFileSync(join(DATA_DIR,'c.pem'))},(req,res)=>{
  let n=0; req.on('data',c=>{n+=c.length;}); req.on('end',()=>{
    pushes.push({path:req.url, ttl:req.headers.ttl, urgency:req.headers.urgency, bytes:n});
    res.writeHead(201,{'content-length':0}); res.end();
  });
});
await new Promise(r=>sink.listen(0,'127.0.0.1',r));
const SINK = 'https://127.0.0.1:'+sink.address().port+'/ep';

function startServer(){return new Promise((resolve,reject)=>{
  const env={...process.env,PORT:String(PORT),HOST:'127.0.0.1',DATA_DIR,UPLOAD_DIR:join(DATA_DIR,'uploads'),BOT_ENABLED:'0',NODE_TLS_REJECT_UNAUTHORIZED:'0',GMAIL_USER:'',GMAIL_APP_PASSWORD:'',BREVO_API_KEY:'',MAIL_FROM:'',SMTP_HOST:'',SMTP_USER:'',SMTP_PASS:''};
  server=spawn(process.execPath,[join(ROOT,'server.js')],{env,stdio:['ignore','pipe','pipe']});
  let out=''; server.stdout.on('data',d=>{out+=d; if(out.includes('شغالة'))resolve();}); server.stderr.on('data',d=>{out+=d;});
  setTimeout(()=>reject(new Error('server did not start')),20000).unref();
});}
function startChrome(){return new Promise((resolve,reject)=>{
  chrome=spawn(CHROME,['--headless=new','--no-sandbox','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','--mute-audio','--remote-debugging-port=0',`--user-data-dir=${join(DATA_DIR,'chrome')}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let err=''; chrome.stderr.on('data',d=>{err+=d;const m=err.match(/DevTools listening on (ws:\/\/\S+)/);if(m)resolve(m[1]);});
  setTimeout(()=>reject(new Error('browser did not start')),20000).unref();
});}
function connect(url){const ws=new WebSocket(url);let id=0;const pending=new Map();
  ws.on('message',m=>{const d=JSON.parse(String(m));if(d.id&&pending.has(d.id)){const{res,rej}=pending.get(d.id);pending.delete(d.id);d.error?rej(new Error(d.error.message)):res(d.result);}});
  const opened=new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
  const send=(method,params={})=>{const i=++id;ws.send(JSON.stringify({id:i,method,params}));return new Promise((res,rej)=>pending.set(i,{res,rej}));};
  const evaluate=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('page script failed: '+(r.exceptionDetails.exception?.description||''));return r.result.value;};
  const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});const p=join(SHOTS,name+'.png');writeFileSync(p,Buffer.from(r.data,'base64'));return p;};
  return {opened,send,evaluate,shot,close:()=>ws.close()};}
async function waitFor(c,expr,ms){const end=Date.now()+(ms||8000);while(Date.now()<end){if(await c.evaluate(expr).catch(()=>false))return true;await sleep(150);}return false;}
async function signup(name){const r=await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:name, email: String(name) + '@test.local',name,password:PASS})});assert.equal(r.status,201,'account '+name);completeTestGreetings(DATA_DIR);const m=(r.headers.get('set-cookie')||'').match(/wasla_sid=[^;]+/);assert.ok(m,'session '+name);return m[0];}
async function openTab(browserWs,cookie){const ver=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/version'))).json();
  const b=connect(ver.webSocketDebuggerUrl);await b.opened;
  const ctx=await b.send('Target.createBrowserContext',{});const t=await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});await sleep(300);
  const list=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
  const tg=list.find(x=>x.id===t.targetId);const c=connect(tg.webSocketDebuggerUrl);await c.opened;
  await c.send('Page.enable');await c.send('Runtime.enable');await c.send('Network.enable');
  await c.send('Network.setCookie',{name:'wasla_sid',value:cookie.split('=')[1],url:BASE+'/',path:'/'});
  await c.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await c.send('Page.navigate',{url:BASE+'/'});
  await waitFor(c,"document.readyState==='complete'",15000);
  if(await waitFor(c,"!document.querySelector('#unlock').classList.contains('hidden')",8000)){
    await c.evaluate("document.querySelector('#unlockPass').value="+JSON.stringify(PASS)+";document.querySelector('#unlockGo').click()");
    await waitFor(c,"document.querySelector('#unlock').classList.contains('hidden')",20000);
    await c.send('Page.navigate',{url:BASE+'/'});await waitFor(c,"document.readyState==='complete'",15000);
  }
  await waitFor(c,"!!window.S && !!S.ws && S.ws.readyState===1",15000);
  return c;}

try{
  await startServer();
  const a='pa'+Math.random().toString(36).slice(2,7), b='pb'+Math.random().toString(36).slice(2,7);
  const cA=await signup(a), cB=await signup(b);
  for(const [me,other] of [[cA,b],[cB,a]]) await fetch(BASE+'/api/contacts',{method:'POST',headers:{Cookie:me,'Content-Type':'application/json'},body:JSON.stringify({username:other})});
  const browserWs=await startChrome();
  const A=await openTab(browserWs,cA), B=await openTab(browserWs,cB);
  ok(true,'الاتنين فاتحين التطبيق والسوكت شغال');

  // اشتراك Web Push وهمي للطرف اللي بيتصل عليه
  const ecdh=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const p256dh=Buffer.from(ecdh.publicKey.export({type:'spki',format:'der'})).subarray(-65).toString('base64url');
  const auth=randomBytes(16).toString('base64url');
  const sub=await fetch(BASE+'/api/push/subscribe',{method:'POST',headers:{Cookie:cB,'Content-Type':'application/json'},body:JSON.stringify({subscription:{endpoint:SINK,keys:{p256dh,auth}}})});
  ok(sub.status===200||sub.status===201,'اشتراك Push اتسجل ('+sub.status+')');

  const before=pushes.length;
  await A.evaluate("S.chat="+JSON.stringify(b)+";callStart('audio');true");
  const rang=await waitFor(B,"!document.querySelector('#callSheet').classList.contains('hidden')",10000);
  ok(rang,'ب: الشيت ظهر في التاب');
  let got=0; for(let i=0;i<40;i++){ if(pushes.length>before){got=1;break;} await sleep(150); }
  console.log('pushes while socket live:', JSON.stringify(pushes.slice(before)));
  ok(got===1,'السيرفر بعت إشعار مكالمة والسوكت مفتوح');
  ok(pushes[before] && String(pushes[before].ttl)==='45','الإشعار TTL 45 ثانية');
  console.log('shot', await B.shot('incoming-push-390'));

  // قفل الإشعار لما المكالمة تخلص (رفض)
  const beforeEnd=pushes.length;
  await B.evaluate("document.querySelector('#csDecline').click();true");
  let ended=0; for(let i=0;i<40;i++){ if(pushes.length>beforeEnd){ended=1;break;} await sleep(150); }
  console.log('pushes after decline:', JSON.stringify(pushes.slice(beforeEnd)));
  ok(ended===1,'السيرفر بعت إشعار قفل المكالمة (TTL 0)');
  ok(pushes[beforeEnd] && String(pushes[beforeEnd].ttl)==='0','إشعار القفل TTL 0');
  A.close(); B.close();
}catch(e){console.error('failed: '+(e&&e.stack||e));failures++;}
finally{ if(chrome) chrome.kill('SIGKILL'); if(server) server.kill('SIGTERM'); try{sink.close();}catch(e){} await sleep(300); try{rmSync(DATA_DIR,{recursive:true,force:true});}catch(e){} }
console.log(failures?('FAILURES '+failures):'ALL PASS');
process.exit(failures?1:0);
