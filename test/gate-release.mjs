// بوابة التحية: حساب جديد لازم يسمع الأغنية لآخرها والباب يفتح.
// الاختبار بيسجّل حساب جديد، بيفتح /، وبيتابع نداءات /api/greeting/* وحالة الصوت والشاشة.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(p=>existsSync(p));
if (!CHROME || !existsSync(CHROME)) { console.log('skipped (no Chromium)'); process.exit(0); }
const DATA_DIR = mkdtempSync(join(tmpdir(),'wasla-gate-'));
const PASS = 'gate1234pass';
const PORT = 49300 + Math.floor(Math.random()*90);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = (()=>{const p=process.env.SHOTS_DIR||'/downloads/gate-shots';try{mkdirSync(p,{recursive:true});return p;}catch(e){return tmpdir();}})();
const WAIT = Number(process.env.GATE_WAIT_MS || 40000);
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
let server=null, chrome=null, failures=0;
const ok=(c,l)=>{console.log((c?'PASS ':'FAIL ')+l); if(!c) failures++;};
const timer=setTimeout(()=>{console.error('timed out');process.exit(1);},WAIT+60000); timer.unref();

function startServer(){return new Promise((resolve,reject)=>{
  const env={...process.env,PORT:String(PORT),HOST:'127.0.0.1',DATA_DIR,UPLOAD_DIR:join(DATA_DIR,'uploads'),BOT_ENABLED:'0',GMAIL_USER:'',GMAIL_APP_PASSWORD:'',BREVO_API_KEY:'',MAIL_FROM:'',SMTP_HOST:'',SMTP_USER:'',SMTP_PASS:''};
  server=spawn(process.execPath,[join(ROOT,'server.js')],{env,stdio:['ignore','pipe','pipe']});
  let out=''; server.stdout.on('data',d=>{out+=d; if(out.includes('شغالة'))resolve();}); server.stderr.on('data',d=>{out+=d;});
  setTimeout(()=>reject(new Error('server did not start: '+out.slice(-300))),20000).unref();
});}
function startChrome(){return new Promise((resolve,reject)=>{
  chrome=spawn(CHROME,['--headless=new','--no-sandbox','--hide-scrollbars','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0',`--user-data-dir=${join(DATA_DIR,'chrome')}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  let err=''; chrome.stderr.on('data',d=>{err+=d;const m=err.match(/DevTools listening on (ws:\/\/\S+)/);if(m)resolve(m[1]);});
  setTimeout(()=>reject(new Error('browser did not start')),20000).unref();
});}
function connect(url){const ws=new WebSocket(url);let id=0;const pending=new Map();const events=[];
  ws.on('message',m=>{const d=JSON.parse(String(m)); if(d.method) events.push(d); if(d.id&&pending.has(d.id)){const{res,rej}=pending.get(d.id);pending.delete(d.id);d.error?rej(new Error(d.error.message)):res(d.result);}});
  const opened=new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej);});
  const send=(method,params={})=>{const i=++id;ws.send(JSON.stringify({id:i,method,params}));return new Promise((res,rej)=>pending.set(i,{res,rej}));};
  const evaluate=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error('page script failed: '+(r.exceptionDetails.exception?.description||''));return r.result.value;};
  const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});const p=join(SHOTS,name+'.png');writeFileSync(p,Buffer.from(r.data,'base64'));return p;};
  return {opened,send,evaluate,shot,events,close:()=>ws.close()};}

try{
  await startServer();
  const u='gt'+Math.random().toString(36).slice(2,7);
  const su=await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u, email: String(u) + '@test.local',name:u,password:PASS})});
  assert.equal(su.status,201,'حساب جديد');
  const cookie=(su.headers.get('set-cookie')||'').match(/wasla_sid=[^;]+/)[0];
  const u2='gh'+Math.random().toString(36).slice(2,7);
  const su2=await fetch(BASE+'/api/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:u2, email: String(u2) + '@test.local',name:u2,password:PASS})});
  const cookie2=(su2.headers.get('set-cookie')||'').match(/wasla_sid=[^;]+/)[0];
  const browserWs=await startChrome();
  const ver=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/version'))).json();
  const b=connect(ver.webSocketDebuggerUrl); await b.opened;
  const ctx=await b.send('Target.createBrowserContext',{});
  const t=await b.send('Target.createTarget',{url:'about:blank',browserContextId:ctx.browserContextId});
  await sleep(300);
  const list=await(await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
  const tg=list.find(x=>x.id===t.targetId);
  const c=connect(tg.webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
  await c.send('Network.setCookie',{name:'wasla_sid',value:cookie.split('=')[1],url:BASE+'/',path:'/'});
  await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  await c.send('Page.navigate',{url:BASE+'/'});
  await sleep(3000);

  const onGate=await c.evaluate("!!document.querySelector('.greet-gate') || document.documentElement.getAttribute('data-gate')==='1'");
  ok(onGate,'حساب جديد واقف على البوابة');

  const started=Date.now();
  let released=false, last=null;
  while(Date.now()-started<WAIT){
    last=await c.evaluate(`(function(){
      var a=document.querySelector('audio');
      return {url:location.pathname+location.search,
        gate:!!document.querySelector('.greet-gate'),
        app:!!(document.querySelector('#contacts')||document.querySelector('#chatCol')||document.querySelector('#paneSettings')),
        t:a?Math.round(a.currentTime*10)/10:null, d:a?a.duration:null, paused:a?a.paused:null, ended:a?a.ended:null};
    })()`);
    if(last.app && !last.gate){released=true;break;}
    await sleep(1000);
  }
  console.log('final state', JSON.stringify(last), 'after', Math.round((Date.now()-started)/1000)+'s');
  ok(released,'البوابة فتحت والتطبيق ظهر');

  // سيناريو التبويب في الخلفية: الصفحة بتبعت /pause لما التاب يتخفي، لكن كروم بيكمّل تشغيل
  // الصوت في التاب المخفي. الساعة على السيرفر بتقف والصوت بيكمّل — هل البوابة بتفتح؟
  if (process.env.GATE_HIDDEN_TEST === '1') {
    const c2 = await (async () => {
      const ctx2 = await b.send('Target.createBrowserContext', {});
      const t2 = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx2.browserContextId });
      await sleep(300);
      const l2 = await (await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
      const tg2 = l2.find(x => x.id === t2.targetId);
      const cc = connect(tg2.webSocketDebuggerUrl); await cc.opened;
      await cc.send('Page.enable'); await cc.send('Runtime.enable'); await cc.send('Network.enable');
      await cc.send('Network.setCookie', { name: 'wasla_sid', value: cookie2.split('=')[1], url: BASE + '/', path: '/' });
      await cc.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await cc.send('Page.navigate', { url: BASE + '/' });
      return cc;
    })();
    await sleep(6000);
    // نفس اللي بيحصل لما التاب يتخفي: نداء /pause من غير ما الصوت يقف
    const gid = await c2.evaluate("(async()=>{const j=await (await fetch('/api/greeting',{cache:'no-store'})).json();return j.pending?j.pending.id:null;})()");
    const pr = await c2.evaluate("fetch('/api/greeting/"+gid+"/pause',{method:'POST'}).then(r=>r.status)");
    console.log('simulated hidden-tab pause at ~6s, /pause ->', pr);
    let rel = false, st = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) {
      st = await c2.evaluate("(function(){var a=document.querySelector('audio');return {gate:!!document.querySelector('.greet-gate'),app:!!(document.querySelector('#contacts')||document.querySelector('#chatCol')),t:a?Math.round(a.currentTime*10)/10:null,d:a?a.duration:null,ended:a?a.ended:null};})()");
      if (st.app && !st.gate) { rel = true; break; }
      await sleep(1000);
    }
    console.log('hidden-tab scenario final', JSON.stringify(st), 'after', Math.round((Date.now()-t0)/1000)+'s');
    ok(rel, 'الصوت كمّل للآخر مع ساعة السيرفر واقفة: البوابة بتفتح');
    const comp = c2.events.filter(e=>e.method==='Network.responseReceived' && /\/api\/greeting\/.*complete/.test(e.params.response.url)).map(e=>e.params.response.status);
    console.log('complete statuses (hidden scenario):', JSON.stringify(comp));
    console.log('shot', await c2.shot('gate-hidden'));
    c2.close();
  }

  // سيناريو واقعي: المستخدم راح لتاب تاني ٣ ثواني ورجع والصوت شغال.
  if (process.env.GATE_SWITCH_TEST === '1') {
    const u3 = 'gs' + Math.random().toString(36).slice(2, 7);
    const su3 = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u3, email: String(u3) + '@test.local', name: u3, password: PASS }) });
    const cookie3 = (su3.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
    const ctx3 = await b.send('Target.createBrowserContext', {});
    const t3 = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx3.browserContextId });
    await sleep(300);
    const l3 = await (await fetch(browserWs.replace('ws://','http://').replace(/\/devtools\/browser\/.*$/,'/json/list'))).json();
    const tg3 = l3.find(x => x.id === t3.targetId);
    const c3 = connect(tg3.webSocketDebuggerUrl); await c3.opened;
    await c3.send('Page.enable'); await c3.send('Runtime.enable'); await c3.send('Network.enable');
    await c3.send('Network.setCookie', { name: 'wasla_sid', value: cookie3.split('=')[1], url: BASE + '/', path: '/' });
    await c3.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await c3.send('Page.navigate', { url: BASE + '/' });
    await sleep(6000);
    const other3 = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx3.browserContextId });
    await b.send('Target.activateTarget', { targetId: other3.targetId });
    await sleep(3000);
    const hiddenState = await c3.evaluate("({vis:document.visibilityState,paused:(document.querySelector('audio')||{}).paused})");
    console.log('while switched away:', JSON.stringify(hiddenState));
    await b.send('Target.activateTarget', { targetId: t3.targetId });
    let rel3 = false, st3 = null;
    const t03 = Date.now();
    while (Date.now() - t03 < 45000) {
      st3 = await c3.evaluate("(function(){var a=document.querySelector('audio');return {gate:!!document.querySelector('.greet-gate'),app:!!(document.querySelector('#contacts')||document.querySelector('#chatCol')),t:a?Math.round(a.currentTime*10)/10:null,ended:a?a.ended:null};})()");
      if (st3.app && !st3.gate) { rel3 = true; break; }
      await sleep(1000);
    }
    console.log('switch-away scenario final', JSON.stringify(st3), 'after', Math.round((Date.now()-t03)/1000)+'s from return');
    ok(rel3, 'راح لتاب تاني ٣ ثواني ورجع: البوابة فتحت');
    c3.close();
  }

  // سجل نداءات التحية
  const reqs=c.events.filter(e=>e.method==='Network.responseReceived' && /\/api\/greeting\//.test(e.params.response.url))
    .map(e=>({url:e.params.response.url.replace(BASE,''), status:e.params.response.status}));
  console.log('greeting calls', JSON.stringify(reqs));
  const completions=reqs.filter(r=>/complete/.test(r.url));
  ok(completions.some(r=>r.status===200),'نداء /complete رجع 200 (' + JSON.stringify(completions.slice(-3)) + ')');
  console.log('shot', await c.shot('gate-final'));
  c.close(); b.close();
}catch(e){console.error('failed: '+(e&&e.stack||e));failures++;}
finally{ if(chrome) chrome.kill('SIGKILL'); if(server) server.kill('SIGTERM'); await sleep(300); try{rmSync(DATA_DIR,{recursive:true,force:true});}catch(e){} }
console.log(failures?('FAILURES '+failures):'ALL PASS');
process.exit(failures?1:0);
