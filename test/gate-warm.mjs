// البوابة المستقلة: هل بنسخّن شل التطبيق أثناء الأغنية؟ وهل البوابة بتفتح زي ما هي؟
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>existsSync(p));
if (!CHROME || !existsSync(CHROME)) { console.log('skipped (no Chromium)'); process.exit(0); }
const DATA_DIR = mkdtempSync(join(tmpdir(),'wasla-warm-'));
const PASS = 'warm1234pass';
const PORT = 49200 + Math.floor(Math.random()*90);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let server=null, chrome=null, failures=0;
const ok=(c,l)=>{console.log((c?'PASS ':'FAIL ')+l); if(!c) failures++;};
const timer=setTimeout(()=>{console.error('timed out');process.exit(1);},120000); timer.unref();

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
function connect(url){const ws=new WebSocket(url);let id=0;const pending=new Map();const events=[];
  ws.on('message',m=>{const d=JSON.parse(String(m)); if(d.method){ d.__at=Date.now(); events.push(d);} if(d.id&&pending.has(d.id)){const{res,rej}=pending.get(d.id);pending.delete(d.id);d.error?rej(new Error(d.error.message)):res(d.result);}});
  const opened=new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
  const send=(method,params={})=>{const i=++id;ws.send(JSON.stringify({id:i,method,params}));return new Promise((res,rej)=>pending.set(i,{res,rej}));};
  const evaluate=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('page: '+(r.exceptionDetails.exception?.description||''));return r.result.value;};
  return {opened,send,evaluate,events};}

try{
  await startServer();
  const u='wm'+Math.random().toString(36).slice(2,7);
  const su=await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u, email: String(u) + '@test.local', name:u, password:PASS})});
  const cookie=(su.headers.get('set-cookie')||'').match(/wasla_sid=[^;]+/)[0];
  const wsUrl=await startChrome();
  const ver=await(await fetch(wsUrl.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/version'))).json();
  const b=connect(ver.webSocketDebuggerUrl); await b.opened;
  const ctx=await b.send('Target.createBrowserContext',{});
  const t=await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});
  await sleep(250);
  const list=await(await fetch(wsUrl.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
  const c=connect(list.find(x=>x.id===t.targetId).webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
  await c.send('Network.setCookie',{name:'wasla_sid',value:cookie.split('=')[1],url:BASE+'/',path:'/'});
  await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  const t0=Date.now();
  await c.send('Page.navigate',{url:BASE+'/'});
  let gateAt=null, closedAt=null, unlockAt=null;
  while (Date.now()-t0 < 45000) {
    const st=await c.evaluate("(function(){var g=document.querySelector('.greet-gate');var u=document.querySelector('#unlock');var vis=function(e){if(!e)return false;var r=e.getBoundingClientRect();return !!(r.width&&r.height)&&getComputedStyle(e).display!=='none';};var a=document.querySelector('audio');return {gate:vis(g),unlock:vis(u),t:a?Math.round(a.currentTime*10)/10:null};})()").catch(()=>null);
    if (st) {
      if (st.gate && gateAt===null) gateAt=Date.now()-t0;
      if (gateAt!==null && !st.gate && closedAt===null) closedAt=Date.now()-t0;
      if (st.unlock) { unlockAt=Date.now()-t0; break; }
    }
    await sleep(120);
  }
  const reqs = c.events.filter(e=>e.method==='Network.requestWillBeSent').map(e=>({url:e.params.request.url.replace(BASE,''), at:e.__at||null}));
  const warm = reqs.filter(r=>/^\/(app\.js|features\.js|redesign\.css|modern\.css|chat\.css|sections\.css)$/.test(r.url)).map(r=>({url:r.url, at:r.at?r.at-t0:null}));
  console.log('gate at', gateAt, 'closed at', closedAt, 'unlock at', unlockAt);
  console.log('warm requests:', JSON.stringify(warm.slice(0,10)));
  ok(gateAt!==null, 'البوابة ظهرت');
  // بعد البوابة التطبيق بيكمّل: يا شاشة تجهيز المفاتيح (#unlock)، أو شاشة تأكيد إيميل
  // (#auth + خطوة الكود) لأن التسجيل بقى بيطلب إيميل. المهم إن الجلسة فضلت سليمة
  // وإن التطبيق مابقاش واقف على شاشة "بنتأكد من جلسة دخولك".
  const meNow = await c.evaluate("fetch('/api/me',{credentials:'same-origin'}).then(r=>r.status)").catch(()=>0);
  const screenNow = await c.evaluate("(function(){var v=[];document.querySelectorAll('.screen').forEach(function(e){var r=e.getBoundingClientRect();if(r.width&&getComputedStyle(e).display!=='none'&&!e.classList.contains('hidden'))v.push(e.id);});return v.join(',');})()").catch(()=>'');
  ok(unlockAt!==null || (meNow===200 && screenNow && screenNow!=='sessionWait'), 'البوابة فتحت والتطبيق كمّل ('+(unlockAt!==null?'شاشة المفاتيح':'الجلسة سليمة على '+screenNow)+')');
  ok(warm.length >= 3, 'ملفات الشل اتطلبت أثناء الأغنية (' + warm.length + ' ملف)');
  // السخّانة لازم تكون قبل ما البوابة تقفل (الأغنية ٢١ ثانية)، والتحميل الحقيقي بعدها
  const duringSong = warm.filter(r=>r.at!==null && closedAt!==null && r.at < closedAt);
  ok(duringSong.length >= 3, 'الملفات اتسخّنت قبل ما البوابة تقفل (' + duringSong.length + ' من ' + warm.length + ')');
  console.log(failures?('FAILURES '+failures):'ALL PASS');
}catch(e){console.error('failed: '+(e&&e.stack||e));failures++;}
finally{ if(chrome) chrome.kill('SIGKILL'); if(server) server.kill('SIGTERM'); await sleep(300); try{rmSync(DATA_DIR,{recursive:true,force:true});}catch(e){} }
process.exit(failures?1:0);
