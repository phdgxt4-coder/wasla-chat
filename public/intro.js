(function(){
  var s=document.getElementById('splash');
  if(!s)return;
  // الدخولية في الفتح البارد بس: لو التطبيق كان مفتوح ورجع من قائمة التطبيقات (أو الصفحة اتعملها refresh)
  // مش بتتعاد. sessionStorage بتفضل مع الجلسة المفتوحة وبتمسح لما التطبيق يتقفل ويتفتح من جديد.
  var SEEN='wasla_intro_seen', force=/[?&]intro=1(&|$)/.test(location.search), seen=false;
  // لينك دايركت على حاجة معيّنة (نشر، تاب، شات، بوست): مفيش وقت للدخولية، الشاشة تتشال أول ما التطبيق يبان.
  var deep=/[?&](publish|tab|u|post)=/.test(location.search)&&!force;
  try{seen=sessionStorage.getItem(SEEN)==='1'}catch(_){}
  var skip=(seen&&!force)||deep;
  try{if(!skip)sessionStorage.setItem(SEEN,'1')}catch(_){}
  var inn=document.getElementById('inner'),i,e;
  for(i=0;i<14;i++){e=document.createElement('i');e.className='star';
    e.style.cssText='left:'+(5+Math.random()*90)+'%;top:'+(3+Math.random()*30)+'%;animation-delay:'+(-Math.random()*3)+'s';inn.appendChild(e)}
  for(i=0;i<26;i++){e=document.createElement('i');e.className='star';
    e.style.cssText='left:'+(3+Math.random()*94)+'%;top:'+(2+Math.random()*34)+'%;animation-delay:'+(-Math.random()*3)+'s;transform:scale('+(.6+Math.random()*1.1)+')';s.appendChild(e)}
  /* ===== حركة الشخصيتين والشريط ===== */
  var $=function(i){return document.getElementById(i)},svg=$('embs'),mp=$('mp'),Lp=mp.getTotalLength();
  mp.style.strokeDasharray=Lp+' '+Lp;mp.style.strokeDashoffset=Lp;
  function nearest(x,y,a,b){var best=1e9,bl=a;for(var l=a;l<=b;l+=3){var p=mp.getPointAtLength(l),d=Math.hypot(p.x-x,p.y-y);if(d<best){best=d;bl=l}}return bl}
  var fc=nearest(705,362,Lp*.3,Lp*.8)/Lp, fx=nearest(518,288,0,fc*Lp)/Lp;   // الوصول للشخص التاني / أول مرور في النص
  var T0=240,D1=320,D2=240,hd=$('hd'),cross=document.querySelector('.cross'),lit=false,crossed=false,t0=null;
  function ease(u){return u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2}
  function out(u){return 1-Math.pow(1-u,3)}
  function setP(p){mp.style.strokeDashoffset=Lp*(1-p);var q=mp.getPointAtLength(p*Lp);hd.setAttribute('cx',q.x);hd.setAttribute('cy',q.y)}
  function fade(el,from,to,ms,t){var u=Math.min(Math.max((t)/ms,0),1);el.setAttribute('opacity',from+(to-from)*u)}
  function lightUp(){if(lit)return;lit=true;svg.classList.add('lit')}
  function frame(now){
    if(!document.getElementById('pd'))return; // المقدمة اتشالت من الصفحة: الحركة تقف من غير خطأ
    if(t0===null)t0=now;var t=now-t0;
    fade($('pd'),0,1,360,t-120);
    fade($('dr'),0,1,360,t-120);
    var p=0;
    if(t>T0){p=t<T0+D1?fc*ease((t-T0)/D1):(t<T0+D1+D2?fc+(1-fc)*out((t-T0-D1)/D2):1)}
    setP(p);
    hd.setAttribute('opacity',p>0&&p<1?Math.min(1,(t-T0)/200):Math.max(0,1-(t-T0-D1-D2)/300));
    if(!crossed&&p>=fx){crossed=true;cross.classList.add('go')}
    if(t>=T0+D1){            // اتوصلوا: الشخصيتين تنوّر
      var u=Math.min((t-T0-D1)/240,1);
      $('pl').setAttribute('opacity',u);$('pd').setAttribute('opacity',1-u);$('dr').setAttribute('opacity',1-u);
      var f=u<1?Math.sin(u*Math.PI):Math.max(0,.35-(t-T0-D1-240)/560*.35);
      $('fa').setAttribute('opacity',f);$('fb').setAttribute('opacity',f);
      lightUp()}
    if(t<T0+D1+D2+280)requestAnimationFrame(frame);else svg.classList.add('done')}
  if(skip){/* رجوع للتطبيق: من غير حركة، والشاشة تتشال أول ما شاشة حقيقية تبان */
    try{setP(1);$('pl').setAttribute('opacity',1);$('pd').setAttribute('opacity',0);$('dr').setAttribute('opacity',0);$('fa').setAttribute('opacity',0);$('fb').setAttribute('opacity',0);hd.setAttribute('opacity',0);svg.classList.add('done','lit')}catch(_){}
  }
  else if(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches){setP(1);$('pl').setAttribute('opacity',1);hd.setAttribute('opacity',0);svg.classList.add('done')}
  else requestAnimationFrame(frame);
  var done=false, ready=false, born=Date.now();
  function vis(id){var n=document.getElementById(id);return !!n&&!n.classList.contains('hidden')&&n.offsetParent!==null}
  function entryUp(){return vis('auth')||vis('app')||vis('unlock')}
  function close(){if(done)return;done=true;s.classList.add('out');setTimeout(function(){s.remove()},1000)}
  // The opening stays until a real screen (sign-up, login, unlock or the app) is on screen. It never fades into a blank.
  function check(){
    if(done)return;
    if(vis('app')){try{localStorage.setItem('wasla_member','1')}catch(e){}}
    if(deep){if(entryUp())close();return}
    if(!ready&&Date.now()-born<30000)return;
    if(!entryUp()&&Date.now()-born<30000)return;
    // شاشة الدخول هي الأصل: اللي عنده حساب يدخل على طول، واللي معندوش بيدوس "سجّل دلوقتي".
    // (قبل كده أول زيارة كانت بتفتح التسجيل لوحدها، فصاحب حساب قديم كان بيكتب اسمه في فورم التسجيل ويشوف "الاسم متاخد".)
    close();
  }
  setInterval(check,250);
  if(skip){ready=true;check()}
  else document.querySelector('.sw').addEventListener('animationend',function(){setTimeout(function(){ready=true;check()},240)});
  setTimeout(function(){ready=true},skip?600:2400);
  s.addEventListener('click',function(){ready=true;check()});
})();
