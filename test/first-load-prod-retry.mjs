// إثبات إن إعادة المحاولة بتشتغل على الإنتاج: بنقطع أول /api/me من المتصفح نفسه
// (زي نافذة نشر) وبعدها بنفك القطع، والتطبيق لازم يكمّل لوحده من غير ريفريش.
import { existsSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const BASE = process.env.BASE || 'https://wasla-chat-production.up.railway.app';
const CHROME = ['/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>existsSync(p));
const DD = mkdtempSync(join(tmpdir(),'flp-'));
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let fails = 0; const ok=(c,l)=>{console.log((c?'PASS ':'FAIL ')+l); if(!c) fails++;};

const ch = spawn(CHROME,['--headless=new','--no-sandbox','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','--mute-audio','--remote-debugging-port=0',`--user-data-dir=${join(DD,'c')}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
const wsUrl = await new Promise((res)=>{let e='';ch.stderr.on('data',d=>{e+=d;const m=e.match(/DevTools listening on (ws:\/\/\S+)/);if(m)res(m[1]);});});
function connect(url){const ws=new WebSocket(url);let id=0;const pending=new Map();const events=[];
  ws.on('message',m=>{const d=JSON.parse(String(m)); if(d.method) events.push(d); if(d.id&&pending.has(d.id)){const{res,rej}=pending.get(d.id);pending.delete(d.id);d.error?rej(new Error(d.error.message)):res(d.result);}});
  const opened=new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
  const send=(method,params={})=>{const i=++id;ws.send(JSON.stringify({id:i,method,params}));return new Promise((res,rej)=>pending.set(i,{res,rej}));};
  const evaluate=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('page: '+(r.exceptionDetails.exception?.description||''));return r.result.value;};
  return {opened,send,evaluate,events};}

const u = 'fp' + Date.now().toString(36).slice(-6);
const su = await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u, email: String(u) + '@test.local',name:u,password:'fp1234pass'})});
const cookie = (su.headers.get('set-cookie')||'').match(/wasla_sid=[^;]+/);
console.log('signup', u, su.status, cookie?'cookie ok':'NO COOKIE');
const ver = await (await fetch(wsUrl.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/version'))).json();
const b = connect(ver.webSocketDebuggerUrl); await b.opened;
const ctx = await b.send('Target.createBrowserContext',{});
const t = await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});
await sleep(250);
const list = await (await fetch(wsUrl.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
const c = connect(list.find(x=>x.id===t.targetId).webSocketDebuggerUrl); await c.opened;
await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
await c.send('Network.setCookie',{name:'wasla_sid',value:cookie[0].split('=')[1],url:BASE+'/',path:'/'});
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});

// نقطع أول /api/me من المتصفح (زي ما بيحصل في نافذة النشر)
await c.send('Network.setBlockedURLs',{urls:['*/api/me*']});
const t0 = Date.now();
await c.send('Page.navigate',{url:BASE+'/'});
let advanced=null, phase='', gateSeen=false, unblocked=false;
while (Date.now()-t0 < 50000) {
  const st = await c.evaluate(`(function(){var g=document.querySelector('.greet-gate');var u=document.querySelector('#unlock');var w=document.querySelector('#sessionWait');var vis=function(e){if(!e)return false;var r=e.getBoundingClientRect();return !!(r.width&&r.height)&&getComputedStyle(e).display!=='none';};return {gate:vis(g),unlock:vis(u),wait:vis(w),txt:(document.querySelector('#sessionWaitText')||{}).textContent||''};})()`).catch(()=>null);
  if (st) {
    phase=JSON.stringify(st);
    if (st.gate) gateSeen = true;
    // البوابة بتقفل بعد الأغنية (٢١ ثانية) وبعدها الصفحة بتعمل replace('/') والتطبيق بيبدأ
    if (gateSeen && !st.gate && !unblocked) { await sleep(600); await c.send('Network.setBlockedURLs',{urls:[]}); unblocked=true; }
    if ((st.unlock || st.gate) && !st.wait && gateSeen && !st.gate) { advanced=Date.now()-t0; break; }
  }
  await sleep(150);
}
const meReqs = c.events.filter(e=>e.method==='Network.requestWillBeSent' && /\/api\/me/.test(e.params.request.url)).length;
const meResp = c.events.filter(e=>e.method==='Network.responseReceived' && /\/api\/me/.test(e.params.response.url)).map(e=>e.params.response.status);
console.log('state:', phase, 'api/me requests:', meReqs, 'responses:', JSON.stringify(meResp), 'advanced at', advanced);
ok(meReqs >= 2, 'المتصفح طلب /api/me أكتر من مرة لوحده (' + meReqs + ')');
ok(advanced !== null, 'الشاشة التالية ظهرت بدون ريفريش في ' + (advanced||'-') + 'ms');
ok(meResp.includes(200), 'في الآخر /api/me رجع 200 (' + JSON.stringify(meResp) + ')');
console.log(fails ? ('FAILURES '+fails) : 'ALL PASS');
ch.kill('SIGKILL');
process.exit(fails?1:0);
