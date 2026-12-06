import vm from 'node:vm';import{readFileSync}from'node:fs';
const code=readFileSync(new URL('../public/features.js',import.meta.url),'utf8');
let requests=[],fail=false;const window={};const document={createElement(){return{remove(){}}},body:{appendChild(s){requests.push(s.src);queueMicrotask(()=>{if(fail){s.onerror();return}const key={'/stories.js':'WaslaStories','/groups.js':'WaslaGroups','/reels.js':'WaslaReels','/publish-layer.js':'WaslaPublish'}[s.src];window[key]={};s.onload()})}}};
vm.runInNewContext(code,{window,document,Promise,Error});
const check=(c,l)=>{if(!c)throw Error(l);console.log('PASS '+l)};
check(requests.length===0,'signed-out loader makes no optional requests');
const a=window.WaslaFeatures.load(),b=window.WaslaFeatures.load();check(a===b,'concurrent startup shares one loading promise');await a;
check(requests.join(',')==='/stories.js,/groups.js,/reels.js,/publish-layer.js','feature order retained before app opens');check(window.WaslaFeatures.isReady(),'ready only after every dependency loads');await window.WaslaFeatures.load();check(requests.length===4,'repeat startup does not double-wire features');
const retryWindow={};window.WaslaFeatures=null;for(const k of ['WaslaStories','WaslaGroups','WaslaReels','WaslaPublish'])delete window[k];vm.runInNewContext(code,{window,document,Promise,Error});fail=true;await window.WaslaFeatures.load().catch(()=>{});check(!window.WaslaFeatures.isReady(),'network failure does not expose half-wired app');fail=false;await window.WaslaFeatures.load();check(window.WaslaFeatures.isReady(),'failed startup can retry safely');
