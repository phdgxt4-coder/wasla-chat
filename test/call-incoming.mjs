// مكالمة داخلة على متصفح موبايل: هل الشيت بيظهر وفيه قبول؟ وكمان حالة الصفحة اللي مفيهاش
// #callSheet: هل بتعمل رنة من غير أي واجهة (ده اللي بيحصل لو الصفحة قديمة/كاش قديم)؟
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(p=>existsSync(p));
if (!CHROME || !existsSync(CHROME)) { console.log('call-incoming: skipped (no Chromium)'); process.exit(0); }
const DATA_DIR = mkdtempSync(join(tmpdir(),'wasla-inc-'));
const PASS = 'inc1234pass';
const PORT = 49600 + Math.floor(Math.random()*300);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = (()=>{const p=process.env.SHOTS_DIR||'/downloads/call-incoming-shots';try{mkdirSync(p,{recursive:true});return p;}catch(e){const q=join(tmpdir(),'wasla-inc-shots');mkdirSync(q,{recursive:true});return q;}})();
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let server=null, chrome=null, failures=0;
const ok=(c,l)=>{console.log((c?'PASS ':'FAIL ')+l); if(!c) failures++;};
const timer=setTimeout(()=>{console.error('timed out');process.exit(1);},150000); timer.unref();

function startServer(){return new Promise((resolve,reject)=>{
  const env={...process.env,PORT:String(PORT),HOST:'127.0.0.1',DATA_DIR,UPLOAD_DIR:join(DATA_DIR,'uploads'),BOT_ENABLED:'0',GMAIL_USER:'',GMAIL_APP_PASSWORD:'',BREVO_API_KEY:'',MAIL_FROM:'',SMTP_HOST:'',SMTP_USER:'',SMTP_PASS:''};
  server=spawn(process.execPath,[join(ROOT,'server.js')],{env,stdio:['ignore','pipe','pipe']});
  let out=''; server.stdout.on('data',d=>{out+=d; if(out.includes('شغالة'))resolve();}); server.stderr.on('data',d=>{out+=d;});
  setTimeout(()=>reject(new Error('server did not start')),20000).unref();
});}
function startChrome(){return new Promise((resolve,reject)=>{
  chrome=spawn(CHROME,['--headless=new','--no-sandbox','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','--mute-audio','--remote-debugging-port=0',`--user-data-dir=${join(DATA_DIR,'chrome')}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let err=''; chrome.stderr.on('data',d=>{err+=d;const m=err.match(/DevTools listening on (ws:\/\/\S+)/);if(m)resolve(m[1]);});
  setTimeout(()=>reject(new Error('browser did not start')),20000).unref();
});}
function connect(url){const ws=new WebSocket(url);let id=0;const pending=new Map();const exceptions=[];
  ws.on('message',m=>{const d=JSON.parse(String(m));if(d.method==='Runtime.exceptionThrown')exceptions.push(d.params.exceptionDetails.exception?.description||'page error');if(d.id&&pending.has(d.id)){const{res,rej}=pending.get(d.id);pending.delete(d.id);d.error?rej(new Error(d.error.message)):res(d.result);}});
  const opened=new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
  const send=(method,params={})=>{const i=++id;ws.send(JSON.stringify({id:i,method,params}));return new Promise((res,rej)=>pending.set(i,{res,rej}));};
  const evaluate=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('page script failed: '+(r.exceptionDetails.exception?.description||''));return r.result.value;};
  const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});const p=join(SHOTS,name+'.png');writeFileSync(p,Buffer.from(r.data,'base64'));return p;};
  return {opened,send,evaluate,exceptions,shot,close:()=>ws.close()};}
async function waitFor(c,expr,ms){const end=Date.now()+(ms||8000);while(Date.now()<end){if(await c.evaluate(expr).catch(()=>false))return true;await sleep(150);}return false;}
async function signup(name){const r=await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:name, email: String(name) + '@test.local',name,password:PASS})});assert.equal(r.status,201,'account '+name);completeTestGreetings(DATA_DIR);const m=(r.headers.get('set-cookie')||'').match(/wasla_sid=[^;]+/);assert.ok(m,'session '+name);return m[0];}
async function openTab(browserWs,cookie,label){const ver=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/version'))).json();
  const b=connect(ver.webSocketDebuggerUrl);await b.opened;
  const ctx=await b.send('Target.createBrowserContext',{});const t=await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});await sleep(300);
  const list=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
  const tg=list.find(x=>x.id===t.targetId);const c=connect(tg.webSocketDebuggerUrl);await c.opened;
  await c.send('Page.enable');await c.send('Runtime.enable');await c.send('Network.enable');
  await c.send('Network.setCookie',{name:'wasla_sid',value:cookie.split('=')[1],url:BASE+'/',path:'/'});
  await c.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await c.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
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
  const a='ia'+Math.random().toString(36).slice(2,7), b='ib'+Math.random().toString(36).slice(2,7);
  const cA=await signup(a), cB=await signup(b);
  for(const [me,other] of [[cA,b],[cB,a]]) await fetch(BASE+'/api/contacts',{method:'POST',headers:{Cookie:me,'Content-Type':'application/json'},body:JSON.stringify({username:other})});
  const browserWs=await startChrome();
  const A=await openTab(browserWs,cA,'A'), B=await openTab(browserWs,cB,'B');
  ok(true,'الاتنين فاتحين التطبيق على 390×844 والسوكت شغال');

  // مكالمة صوتية من A لـ B
  await A.evaluate("S.chat="+JSON.stringify(b)+";callStart('audio');true");
  const bRang=await waitFor(B,"!document.querySelector('#callSheet').classList.contains('hidden')",10000);
  const bState=await B.evaluate("(function(){var sh=document.querySelector('#callSheet');var acc=document.querySelector('#csAccept');return {visible:!!sh&&!sh.classList.contains('hidden'),state:(document.querySelector('#csState')||{}).textContent||'',accept:!!acc&&!acc.classList.contains('hidden'),decline:!!document.querySelector('#csDecline')};})()");
  console.log('B incoming', JSON.stringify(bState));
  ok(bRang && bState.visible, 'ب: شيت المكالمة الواردة ظهر على 390');
  ok(bState.accept, 'ب: زرار القبول ظاهر');
  ok(/واردة/.test(bState.state), 'ب: النص بيقول مكالمة واردة');
  console.log('shot', await B.shot('incoming-390'));
  ok(B.exceptions.length===0,'ب: مفيش أخطاء JS ('+B.exceptions.length+')');

  // اقفل المكالمة
  await B.evaluate("document.querySelector('#csDecline').click();true");
  await sleep(1200);
  ok(await A.evaluate("document.querySelector('#callSheet').classList.contains('hidden')"),'أ: الشيت اتقفل بعد الرفض');

  // الحالة اللي بتعمل صوت من غير واجهة: صفحة مفيهاش #callSheet
  await B.evaluate("window.__osc=0;(function(){var P=window.AudioContext&&window.AudioContext.prototype;if(!P)return;var o=P.createOscillator;P.createOscillator=function(){window.__osc++;return o.apply(this,arguments);};})();document.querySelector('#callSheet').remove();true");
  await A.evaluate("callStart('audio');true");
  await sleep(3000);
  const noSheet=await B.evaluate("({sheet:!!document.querySelector('#callSheet'),osc:window.__osc||0})");
  console.log('B without #callSheet', JSON.stringify(noSheet));
  ok(noSheet.sheet===false && noSheet.osc===0, 'من غير #callSheet: مفيش رنة من غير واجهة (كانت بتعمل صوت لوحدها)');
  c1: A.close(); B.close();
}catch(e){console.error('failed: '+(e&&e.stack||e));failures++;}
finally{ if(chrome) chrome.kill('SIGKILL'); if(server) server.kill('SIGTERM'); await sleep(300); try{rmSync(DATA_DIR,{recursive:true,force:true});}catch(e){} }
console.log(failures?('FAILURES '+failures):'ALL PASS');
process.exit(failures?1:0);
