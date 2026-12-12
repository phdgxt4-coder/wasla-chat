import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const s=require('../src/games/million/sim');
const repo=require('../src/games/million/questions');
// Generated fictional fixture: not the production questions or answer bank.
const bank=repo.parseBank(Array.from({length:150},(_,i)=>({ id:`fixture-${i}`, prompt:`عنصر اختبار ${i}`, category:`فئة ${i%5}`, difficulty:1+Math.floor(i/50), source:'https://example.invalid/fixture', choices:['أ','ب','ج','د'], answer:i%4 })));
const host={id:11,name:'مريم'};
const player={id:23,name:'علي'};
const fixed=n=>0;
const one=(mode='solo',pick=fixed)=>s.newMatch('QX5KJ',mode,host,1000,bank,pick);
const answer=(g,id,choice,now)=>s.act(g,id,{token:g.q.token,type:'answer',choice},now);
const help=(g,id,type,now)=>s.act(g,id,{token:g.q.token,type},now);

test('150 unique, sourced Arabic questions with one correct answer and four distinct choices',()=>{
 assert.equal(bank.length,150);
 assert.equal(new Set(bank.map(q=>q.prompt)).size,150);
 assert.equal(new Set(bank.map(q=>q.id)).size,150);
 for(const q of bank){assert.match(q.prompt,/\p{Script=Arabic}/u);assert.match(q.source,/^https:\/\//);assert.equal(new Set(q.choices).size,4);assert.ok(q.answer>=0&&q.answer<4);}
});
test('15 different questions in ascending difficulty and a million-point solo win',()=>{
 const g=one();let t=1000;assert.equal(s.start(g,host.id,false,t),null);
 for(let i=0;i<15;i++){
  assert.equal(g.q.entry.difficulty,Math.floor(i/5)+1);
  assert.equal(answer(g,host.id,g.q.correct,++t),null);
  assert.equal(s.view(g,host.id,t).correct,g.q.correct);
  assert.equal(g.players[0].points,s.POINTS[i]);
  t+=s.REVEAL_MS;s.tick(g,t);
 }
 assert.equal(g.phase,'done');assert.equal(g.usedQuestions.size,15);assert.equal(g.players[0].points,1_000_000);
});
test('duel synchronizes each question and does not leak answers until both lock',()=>{
 const g=one('duel');assert.equal(s.start(g,host.id,false,1000),'waiting_for_opponent');
 assert.equal(s.addOpponent(g,player),true);assert.equal(s.start(g,player.id,false,1000),'not_host');assert.equal(s.start(g,host.id,false,1000),null);
 assert.deepEqual(s.view(g,host.id,1000).question,s.view(g,player.id,1000).question);
 assert.equal(s.addOpponent(g,{id:27,name:'ضيف'}),false);
 const wrong=(g.q.correct+1)%4;
 assert.equal(answer(g,host.id,g.q.correct,3000),null);
 const v=s.view(g,player.id,3000);assert.equal(v.answer,null);assert.ok(!Object.hasOwn(v,'correct'));assert.ok(!Object.hasOwn(v,'answers'));
 assert.ok(!JSON.stringify(v).includes('geonames.org'));assert.ok(!Object.hasOwn(v.question,'entry'));
 assert.equal(answer(g,host.id,wrong,3001),'already_answered');
 assert.equal(answer(g,87,g.q.correct,3300),'not_in_room');
 assert.equal(answer(g,player.id,wrong,3400),null);assert.equal(g.phase,'reveal');
 assert.deepEqual(s.view(g,player.id,3400).answers,[g.q.correct,wrong]);
 assert.ok(g.players[0].points>g.players[1].points);
});
test('lifelines are private and once-only; swapping cannot replay a question or old token',()=>{
 const g=one();s.start(g,host.id,false,1000);
 assert.equal(help(g,host.id,'half',1200),null);assert.equal(g.players[0].removed.length,2);assert.ok(!g.players[0].removed.includes(g.q.correct));
 assert.equal(answer(g,host.id,g.players[0].removed[0],1230),'bad_choice');
 assert.equal(help(g,host.id,'half',1250),'used_lifeline');
 assert.equal(help(g,host.id,'audience',1310),null);assert.equal(g.players[0].poll.reduce((a,b)=>a+b),100);
 const token=g.q.token;const previous=g.q.entry.id;
 assert.equal(help(g,host.id,'swap',1400),null);assert.notEqual(g.q.token,token);assert.notEqual(g.q.entry.id,previous);assert.equal(g.q.entry.difficulty,1);
 assert.equal(s.act(g,host.id,{type:'answer',choice:g.q.correct,token},1550),'question_closed');
 assert.equal(help(g,host.id,'swap',1600),'used_lifeline');
});
test('clock, safety and reconnect remain server owned',()=>{
 const g=one();assert.equal(s.start(g,host.id,false,1000),null);
 let t=1000;
 for(let i=0;i<5;i++){answer(g,host.id,g.q.correct,++t);t+=s.REVEAL_MS;s.tick(g,t);}
 assert.equal(g.index,5);assert.equal(g.players[0].points,1000);
 assert.equal(answer(g,host.id,g.q.correct,g.deadlineAt),'question_closed');
 s.tick(g,g.revealUntilAt+10000);assert.equal(g.phase,'done');assert.equal(g.players[0].points,1000);
});
test('bot is labeled and does not answer immediately or disclose its plan',()=>{
 const g=one('duel');s.start(g,host.id,true,1000);
 assert.equal(s.view(g,host.id,1000).players[1].bot,true);
 answer(g,host.id,g.q.correct,1050);s.tick(g,3550);
 assert.equal(g.phase,'question');assert.equal(g.players[1].answer,null);
 assert.ok(!('plan' in s.view(g,host.id,3550).players[1]));
 s.tick(g,4600);assert.equal(g.phase,'reveal');assert.ok(g.players[1].answer);
});

test('admin-gated import is atomic, refuses duplicates, and match reads hide the bank',async()=>{
 const {openDatabase}=require('../src/db');
 const express=require('express');
 const {mount}=require('../src/games/million');
 const admin=require('../src/admin');
 const db=openDatabase(':memory:');
 const app=express();app.use(express.json());
 const token='local-test-token-for-million-seed';
 const previousPath=process.env.ADMIN_PATH, previousUsers=process.env.ADMIN_USERS;
 process.env.ADMIN_PATH=token;process.env.ADMIN_USERS='qa_boss';
 const users={boss:{id:1,name:'مدير',username:'qa_boss'},guest:{id:2,name:'ضيف',username:'guest'},third:{id:3,name:'زائر',username:'third'}};
 const requireUser=(req,res,next)=>{req.me=users[req.get('x-test-user')];if(!req.me)return res.status(401).json({error:'login'});next();};
 mount(app,{db,requireUser});admin.mount(app,{db,requireUser});
 const instance=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});
 const origin=`http://127.0.0.1:${instance.address().port}`;
 const adminPath=`/a/${token}/api/million/bank`;
 const api='/api/games/million';
 const request=async(path,who,body)=>{
  const response=await fetch(origin+path,{headers:{'x-test-user':who||'','Content-Type':'application/json',...(who==='token'?{'x-admin-token':token}:{})},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
  const data=await response.json().catch(()=>null);
  return [response.status,data];
 };
 try{
  assert.deepEqual(await request(api+'/status','guest'),[200,{ready:false}]);
  assert.equal((await request(api+'/open','guest',{mode:'solo'}))[0],503);
  assert.equal((await request(adminPath,'guest',{questions:bank}))[0],404);
  assert.equal((await request(adminPath,'',{questions:bank}))[0],404);
  assert.equal((await request('/a/incorrect/api/million/bank','boss',{questions:bank}))[0],404);
  assert.equal((await request(adminPath,'boss',{questions:bank.slice(0,99)}))[0],400);
  assert.deepEqual(await request(adminPath,'boss'),[200,{ok:true,count:0,distribution:[],duplicate:0}]);
  assert.equal((await request(api+'/admin/bank','boss',{questions:bank}))[0],404);
  assert.deepEqual(await request(api+'/admin/bank','token',{questions:bank}),[201,{ok:true,added:150,duplicate:0,overCap:0,count:150}]);
  assert.deepEqual(await request(adminPath,'boss',{questions:bank}),[200,{ok:true,added:0,duplicate:150,overCap:0,count:150}]);
  const dupe=bank.map((q,i)=>({...q,id:'variant-'+i,prompt:q.prompt+'؟'}));
  assert.equal((await request(adminPath,'boss',{questions:dupe}))[1].duplicate,150);
  assert.deepEqual(await request(api+'/status','guest'),[200,{ready:true}]);
  let [code,created]=await request(api+'/open','guest',{mode:'duel'});assert.equal(code,200);
  const room=created.match.code;
  assert.equal((await request(api+'/match/'+room,'third'))[0],404);
  assert.equal((await request(api+'/join','third',{code:room}))[0],200);
  assert.equal((await request(api+'/match/'+room+'/start','third',{}))[0],409);
  let [started,m]=await request(api+'/match/'+room+'/start','guest',{});assert.equal(started,200);
  const other=(await request(api+'/active','third'))[1];
  assert.deepEqual(m.match.question,other.match.question);assert.ok(!('correct' in m.match));assert.ok(!('answer' in m.match.question));
  const result=(await request(api+'/match/'+room+'/act','guest',{type:'answer',token:m.match.question.token,choice:0,points:999999}))[1];
  assert.equal(result.match.phase,'question');assert.equal(result.match.players[0].points,0);
  assert.equal((await request(api+'/match/'+room+'/act','guest',{type:'answer',token:m.match.question.token,choice:0}))[0],409);
  const closed=(await request(api+'/match/'+room+'/act','third',{type:'answer',token:m.match.question.token,choice:1}))[1];
  assert.equal(closed.match.phase,'reveal');assert.equal(typeof closed.match.correct,'number');
 }finally{await new Promise(r=>instance.close(r));db.close();for(const [k,v] of [['ADMIN_PATH',previousPath],['ADMIN_USERS',previousUsers]]) {if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
