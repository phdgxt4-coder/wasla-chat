import {createRequire} from 'node:module';import{readFileSync}from'node:fs';
const require=createRequire(import.meta.url),{pageShell}=require('../src/page-shell');
const html=pageShell(new URL('../public/',import.meta.url).pathname);
for(const name of ['redesign','modern','perf','entry','intro']){
 const css=readFileSync(new URL('../public/'+name+'.css',import.meta.url),'utf8');
 if(!html.includes('<style data-source="/'+name+'.css">'+css+'</style>'))throw Error('CSS bytes changed: '+name);
 if(html.includes('<link rel="stylesheet" href="/'+name+'.css">'))throw Error('duplicate '+name);
}
let pos=-1;for(const name of ['redesign','modern','perf','entry','intro']){const next=html.indexOf('data-source="/'+name+'.css"');if(next<=pos)throw Error('cascade order');pos=next;}
if(!html.includes('<script src="/theme.js"></script>'))throw Error('same-origin theme bootstrap missing');
if(html.indexOf('<script src="/theme.js"></script>')>html.indexOf('data-source="/redesign.css"'))throw Error('theme bootstrap moved after design styles');
console.log('PASS exact design bytes and cascade order preserved; five CSS requests removed and theme stays external for CSP');
