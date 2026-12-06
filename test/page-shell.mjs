import {createRequire} from 'node:module';import{readFileSync}from'node:fs';
const require=createRequire(import.meta.url),{pageShell}=require('../src/page-shell');
const html=pageShell(new URL('../public/',import.meta.url).pathname);
for(const name of ['redesign','modern','perf','entry','intro']){
 const css=readFileSync(new URL('../public/'+name+'.css',import.meta.url),'utf8');
 if(!html.includes('<style data-source="/'+name+'.css">'+css+'</style>'))throw Error('CSS bytes changed: '+name);
 if(html.includes('<link rel="stylesheet" href="/'+name+'.css">'))throw Error('duplicate '+name);
}
let pos=-1;for(const name of ['redesign','modern','perf','entry','intro']){const next=html.indexOf('data-source="/'+name+'.css"');if(next<=pos)throw Error('cascade order');pos=next;}
if(html.includes('src="/theme.js"'))throw Error('blocking theme request');
if(!html.includes(readFileSync(new URL('../public/theme.js',import.meta.url),'utf8')))throw Error('theme changed');
console.log('PASS exact design bytes and cascade order preserved, six blocking requests removed');
