// أول فتح في نافذة نشر: أول /api/me بيرجع 502 وأول سكربت ميزة بيفشل.
// التطبيق لازم يكمل لوحده (إعادة محاولة) بدل ما يقف على شاشة التحميل.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(p=>existsSync(p));
if (!CHROME || !existsSync(CHROME)) { console.log('skipped (no Chromium)'); process.exit(0); }
const DATA_DIR = mkdtempSync(join(tmpdir(),'wasla-flr-'));
const PASS = 'flr1234pass';
const PORT = 49500 + Math.floor(Math.random()*90);
const PROXY_PORT = PORT + 500;
const BASE = `http://127.0.0.1:${PROXY_PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let server=null, chrome=null, failures=0;
const ok=(c,l)=>{console.log((c?'PASS ':'FAIL ')+l); if(!c) failures++;};
const timer=setTimeout(()=>{console.error('timed out');process.exit(1);},120000); timer.unref();

function startServer(){return new Promise((resolve,reject)=>{
  const env={...process.env,PORT:String(PORT),HOST:'127.0.0.1',DATA_DIR,UPLOAD_DIR:join(DATA_DIR,'uploads'),BOT_ENABLED:'0',GMAIL_USER:'',GMAIL_APP_PASSWORD:'',BREVO_API_KEY:'',MAIL_FROM:'',SMTP_HOST:'',SMTP_USER:'',SMTP_PASS:''};
  server=spawn(process.execPath,[join(ROOT,'server.js')],{env,stdio:['ignore','pipe','pipe']});
  let out=''; server.stdout.on('data',d=>{out+=d; if(out.includes('شغالة'))resolve();}); server.stderr.on('data',d=>{out+=d;});
  setTimeout(()=>reject(new Error('server did not start: '+out.slice(-200))),20000).unref();
});}
function startChrome(){return new Promise((resolve,reject)=>{
  chrome=spawn(CHROME,['--headless=new','--no-sandbox','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','--mute-audio','--remote-debugging-port=0',`--user-data-dir=${join(DATA_DIR,'chrome')}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let err=''; chrome.stderr.on('data',d=>{err+=d;const m=err.match(/DevTools listening on (ws:\/\/\S+)/);if(m)resolve(m[1]);});
  setTimeout(()=>reject(new Error('browser did not start')),20000).unref();
});}
function connect(url){const ws=new WebSocket(url);let id=0;const pending=new Map();const events=[];
  ws.on('message',m=>{const d=JSON.parse(String(m)); if(d.method) events.push(d); if(d.id&&pending.has(d.id)){const{res,rej}=pending.get(d.id);pending.delete(d.id);d.error?rej(new Error(d.error.message)):res(d.result);}});
  const opened=new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
  const send=(method,params={})=>{const i=++id;ws.send(JSON.stringify({id:i,method,params}));return new Promise((res,rej)=>pending.set(i,{res,rej}));};
  const evaluate=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('page: '+(r.exceptionDetails.exception?.description||''));return r.result.value;};
  return {opened,send,evaluate,events,close:()=>ws.close()};}

// بروكسي بسيط: أول /api/me وأول /stories.js بيرجعوا 502 (زي نافذة النشر)، والباقي بيمشي عادي
const hits = { me: 0, stories: 0 };
const proxy = createHttpServer((req, res) => {
  const fail = (req.url.startsWith('/api/me') && hits.me++ === 0) || (req.url.startsWith('/stories.js') && hits.stories++ === 0);
  if (fail) { res.writeHead(502, { 'content-type': 'text/html' }); res.end('bad gateway'); return; }
  const up = httpRequest(ORIGIN + req.url, { method: req.method, headers: { ...req.headers, host: '127.0.0.1:' + PORT } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { try { res.writeHead(502); res.end('bad gateway'); } catch (e) {} });
  req.pipe(up);
});
await new Promise((r) => proxy.listen(PROXY_PORT, '127.0.0.1', r));

try{
  await startServer();
  const u='fr'+Math.random().toString(36).slice(2,7);
  const su=await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u, email: String(u) + '@test.local',name:u,password:PASS})});
  assert.equal(su.status,201,'حساب جديد');
  completeTestGreetings(DATA_DIR); // من غير بوابة: عايزين نقيس الفتح نفسه
  const cookie=(su.headers.get('set-cookie')||'').match(/wasla_sid=[^;]+/)[0];
  const browserWs=await startChrome();
  const ver=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/version'))).json();
  const b=connect(ver.webSocketDebuggerUrl); await b.opened;
  const ctx=await b.send('Target.createBrowserContext',{});
  const t=await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});
  await sleep(250);
  const list=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
  const tg=list.find(x=>x.id===t.targetId);
  const c=connect(tg.webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
  await c.send('Network.setCookie',{name:'wasla_sid',value:cookie.split('=')[1],url:BASE+'/',path:'/'});
  await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});

  // البروكسي بيرجع 502 لأول /api/me وأول /stories.js — من غير أي تدخل من المستخدم
  const t0=Date.now();
  await c.send('Page.navigate',{url:BASE+'/'});
  let reached=null, phase='';
  while (Date.now()-t0 < 40000) {
    const st=await c.evaluate(`(function(){var el=document.querySelector('#contacts')||document.querySelector('#chatCol');var r=el?el.getBoundingClientRect():null;var wait=document.querySelector('#sessionWait');var wvis=wait&&wait.getBoundingClientRect().height>0&&getComputedStyle(wait).display!=='none';var un=document.querySelector('#unlock');var uvis=un&&un.getBoundingClientRect().height>0&&getComputedStyle(un).display!=='none';return {app:!!(r&&r.width&&r.height),wait:wvis,unlock:!!uvis,txt:(document.querySelector('#sessionWaitText')||{}).textContent||''};})()`).catch(()=>null);
    if (st) { phase=JSON.stringify(st); if ((st.app||st.unlock) && !st.wait) { reached=Date.now()-t0; break; } }
    await sleep(120);
  }
  const reqs = {};
  for (const e of c.events) {
    if (e.method==='Network.requestWillBeSent') { const u=e.params.request.url.replace(BASE,''); if (/^\/api\/me|stories\.js/.test(u)) reqs[e.params.requestId]=u; }
  }
  const counts = Object.values(reqs).reduce((m,u)=>{ m[u]=(m[u]||0)+1; return m; },{});
  const st2 = c.events.filter(e=>e.method==='Network.responseReceived' && /\/api\/me|stories\.js/.test(e.params.response.url)).map(e=>e.params.response.url.replace(BASE,'')+' -> '+e.params.response.status+' '+(e.params.response.mimeType||''));
  const direct = await c.evaluate("fetch('/api/me',{credentials:'same-origin'}).then(function(r){return r.status+' '+(r.headers.get('content-type')||'');}).catch(function(e){return 'ERR '+e.message;})").catch(e=>String(e));
  console.log('responses:', JSON.stringify(st2), 'direct fetch:', direct);
  const diag = await c.evaluate("(function(){return {features:typeof window.WaslaFeatures, gate:typeof window.WaslaGate, me:!!(window.S&&S.me), wait:(document.querySelector('#sessionWaitText')||{}).textContent||'', retryHidden:!!(document.querySelector('#sessionRetry')||{}).classList&&document.querySelector('#sessionRetry').classList.contains('hidden'), html:(document.body.className||'').slice(0,80)};})()").catch(e=>String(e));
  const errs = c.events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.exception?.description||e.params.exceptionDetails.text).slice(0,4);
  console.log('diag:', JSON.stringify(diag), 'errors:', JSON.stringify(errs));
  console.log('state:', phase, 'requests:', JSON.stringify(counts), 'proxy hits:', JSON.stringify(hits));
  ok(hits.me >= 2, 'أول /api/me رجع 502 والتطبيق أعاد المحاولة لوحده (' + hits.me + ' نداء)');
  ok(reached !== null, 'الشاشة التالية ظهرت لوحدها رغم النافذة في ' + (reached||'-') + 'ms');
  // سكربت ميزة بيفشل مرة: WaslaFeatures.load لازم يعيد المحاولة لوحده
  const t2 = await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});
  await sleep(250);
  const l2 = await (await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
  const tg2 = l2.find(x=>x.id===t2.targetId);
  const c2 = connect(tg2.webSocketDebuggerUrl); await c2.opened;
  await c2.send('Page.enable'); await c2.send('Runtime.enable'); await c2.send('Network.enable');
  await c2.send('Page.navigate',{url:BASE+'/'});
  await sleep(2500);
  hits.stories = 0;
  const loadRes = await c2.evaluate("(async function(){ try { await window.WaslaFeatures.load(); return 'ok'; } catch (e) { return 'ERR '+e.message; } })()").catch(e=>'ERR '+e);
  ok(loadRes === 'ok', 'تحميل الميزات نجح رغم فشل أول /stories.js (' + loadRes + ')');
  ok(hits.stories >= 2, 'أول /stories.js رجع 502 واتعاد (' + hits.stories + ' محاولة)');
  c2.close();
  c.close(); b.close();
}catch(e){console.error('failed: '+(e&&e.stack||e));failures++;}
finally{ try{proxy.close();}catch(e){} if(chrome) chrome.kill('SIGKILL'); if(server) server.kill('SIGTERM'); await sleep(300); try{rmSync(DATA_DIR,{recursive:true,force:true});}catch(e){} }
console.log(failures?('FAILURES '+failures):'ALL PASS');
process.exit(failures?1:0);
