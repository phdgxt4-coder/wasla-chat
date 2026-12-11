// قياس أول فتح للتطبيق على الإنتاج: /api/me، فحص التحية، أول دفعة بيانات، والسوكت.
// بيسجّل توقيت كل نداء ومتى ظهر التطبيق فعلاً، وبيطبع أي طلب معلّق.
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const BASE = process.env.BASE || 'https://wasla-chat-production.up.railway.app';
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>existsSync(p));
const RUNS = Number(process.env.RUNS || 3);
const LIMIT_MS = Number(process.env.LIMIT_MS || 45000);
const DD = mkdtempSync(join(tmpdir(),'fl-'));
const sleep = ms => new Promise(r=>setTimeout(r,ms));

function startChrome(){return new Promise((resolve,reject)=>{
  const ch = spawn(CHROME,['--headless=new','--no-sandbox','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','--mute-audio','--remote-debugging-port=0',`--user-data-dir=${join(DD,'chrome')}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let err=''; ch.stderr.on('data',d=>{err+=d;const m=err.match(/DevTools listening on (ws:\/\/\S+)/);if(m)resolve({ch,ws:m[1]});});
  setTimeout(()=>reject(new Error('browser did not start')),20000).unref();
});}
function connect(url){const ws=new WebSocket(url);let id=0;const pending=new Map();const events=[];
  ws.on('message',m=>{const d=JSON.parse(String(m)); if(d.method) events.push(d); if(d.id&&pending.has(d.id)){const{res,rej}=pending.get(d.id);pending.delete(d.id);d.error?rej(new Error(d.error.message)):res(d.result);}});
  const opened=new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
  const send=(method,params={})=>{const i=++id;ws.send(JSON.stringify({id:i,method,params}));return new Promise((res,rej)=>pending.set(i,{res,rej}));};
  const evaluate=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('page: '+(r.exceptionDetails.exception?.description||''));return r.result.value;};
  return {opened,send,evaluate,events,close:()=>ws.close()};}

async function run(wsUrl, cookie, label, fresh) {
  const ver = await (await fetch(wsUrl.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/version'))).json();
  const b = connect(ver.webSocketDebuggerUrl); await b.opened;
  const ctx = await b.send('Target.createBrowserContext',{});
  const t = await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});
  await sleep(200);
  const list = await (await fetch(wsUrl.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
  const tg = list.find(x=>x.id===t.targetId);
  const c = connect(tg.webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
  if (cookie) await c.send('Network.setCookie',{name:'wasla_sid',value:cookie.split('=')[1],url:BASE+'/',path:'/'});
  await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  const t0 = Date.now();
  await c.send('Page.navigate',{url:BASE+'/'});
  let seen = null, text = null, lastPhase = '';
  const timeline = [];
  while (Date.now()-t0 < LIMIT_MS) {
    const st = await c.evaluate(`(function(){
      var vis=function(el){ if(!el) return false; var r=el.getBoundingClientRect(); var cs=getComputedStyle(el); return !!(r.width&&r.height)&&cs.display!=='none'&&cs.visibility!=='hidden'; };
      var gate=document.querySelector('.greet-gate');
      var appScreen=document.querySelector('#appScreen')||document.querySelector('#app');
      var wait=document.querySelector('#sessionWait');
      var auth=document.querySelector('#authScreen');
      var phase = vis(gate)?'gate': (vis(wait)?'sessionWait': (vis(auth)?'auth': (appScreen&&vis(appScreen)?'app':'other')));
      return {phase:phase, wait:(document.querySelector('#sessionWaitText')||{}).textContent||'', gateText:(document.querySelector('.greet-card')||{}).innerText?String((document.querySelector('.greet-card')||{}).innerText).slice(0,40):'', url:location.pathname};
    })()`).catch(()=>null);
    if (st) {
      text = st;
      if (st.phase !== lastPhase) { timeline.push({at: Date.now()-t0, phase: st.phase, wait: st.wait.slice(0,40), url: st.url}); lastPhase = st.phase; }
      if (st.phase === 'app') { seen = Date.now()-t0; break; }
    }
    await sleep(120);
  }
  // توقيت كل طلب
  const reqs = {};
  for (const e of c.events) {
    if (e.method === 'Network.requestWillBeSent') {
      const u = e.params.request.url.replace(BASE,'');
      if (!/^\/api\/|\/(stories|groups|reels|publish-layer|app|features)\.js|^\/$|^\/index\.html/.test(u)) continue;
      reqs[e.params.requestId] = { url: u, start: e.params.timestamp };
    }
    if (e.method === 'Network.loadingFinished' && reqs[e.params.requestId]) {
      reqs[e.params.requestId].end = e.params.timestamp;
      reqs[e.params.requestId].ms = Math.round((e.params.timestamp - reqs[e.params.requestId].start)*1000);
    }
    if (e.method === 'Network.loadingFailed' && reqs[e.params.requestId]) {
      reqs[e.params.requestId].failed = e.params.errorText;
    }
  }
  const rows = Object.values(reqs).map(r=>({url:r.url, ms:r.ms ?? null, failed:r.failed||null}));
  const pendingRows = rows.filter(r=>r.ms==null);
  console.log(`\n== ${label} (${fresh?'حساب جديد':'نفس الحساب'}) → ${seen!=null?('التطبيق ظهر في '+seen+'ms'):('ماوصلش خلال '+LIMIT_MS+'ms')}`);
  console.log('   آخر حالة:', JSON.stringify(text));
  console.log('   التايم لاين:', JSON.stringify(timeline));
  console.log('   أبطأ الطلبات:', JSON.stringify(rows.filter(r=>r.ms!=null).sort((a,b)=>b.ms-a.ms).slice(0,8)));
  if (pendingRows.length) console.log('   طلبات ما خلصتش:', JSON.stringify(pendingRows));
  const errs = c.events.filter(e=>e.method==='Runtime.exceptionThrown').map(e=>e.params.exceptionDetails.exception?.description||e.params.exceptionDetails.text).slice(0,3);
  if (errs.length) console.log('   أخطاء JS:', JSON.stringify(errs));
  c.close(); b.close();
  return {seen, rows, text};
}

const {ch, ws} = await startChrome();
try {
  const results = [];
  for (let i=0;i<RUNS;i++) {
    let cookie = process.env.COOKIE || null;
    if (i===0 || !cookie) {
      const u = 'fl' + Date.now().toString(36).slice(-5) + Math.floor(Math.random()*90);
      const r = await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u, email: String(u) + '@test.local',name:u,password:'fl1234pass'})});
      const setc = r.headers.get('set-cookie')||'';
      const m = setc.match(/wasla_sid=[^;]+/);
      console.log('signup', u, r.status, m?'cookie ok':'NO COOKIE');
      cookie = m ? m[0] : null;
      results.push(await run(ws, cookie, 'run'+(i+1), true));
    } else {
      results.push(await run(ws, cookie, 'run'+(i+1), false));
    }
  }
  console.log('\nالخلاصة:', JSON.stringify(results.map(r=>r.seen)));
} finally { ch.kill('SIGKILL'); }
process.exit(0);
