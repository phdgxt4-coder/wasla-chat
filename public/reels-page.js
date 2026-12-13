

var $=function(s){return document.querySelector(s)};
var feed=$("#feed"),nf=new Intl.NumberFormat("ar-EG",{notation:"compact"});
var I={
heart:'<svg viewBox="0 0 24 24"><path d="M12 20.500s-8-4.900-8-10.600A4.400 4.400 0 0 1 12 7.600a4.400 4.400 0 0 1 8 2.300c0 5.700-8 10.600-8 10.600z"/></svg>',
cm:'<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>',
bk:'<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
sh:'<svg viewBox="0 0 24 24"><path d="M4 12v7h16v-7M12 3v12M7 8l5-5 5 5"/></svg>',
pl:'<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
nt:'<svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/></svg>',
play:'<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
pause:'<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'};
var state=[],active=-1,paused=false,tab="all",ME=null,watchT=null,watched={};
// جوه التطبيق (embed=1): الشاشة بتشيل زر الرجوع وشريط التنقل بتاعها، والتطبيق هو اللي بيتحكم فيها.
var EMBED=/[?&]embed=1/.test(location.search);
if(EMBED){
  var bk0=document.getElementById("back");if(bk0)bk0.style.display="none";
  var nv0=document.getElementById("nav");if(nv0)nv0.style.display="none";
  document.documentElement.classList.add("embed");
  // الفريم نفسه بقى بالظبط مساحة العرض، فالريل بيملا الشاشة من غير أي رفع أو قص.
  document.documentElement.classList.add("full");
}

function toast(t){var el=$("#toast");el.textContent=t;el.classList.add("show");clearTimeout(toast.h);toast.h=setTimeout(function(){el.classList.remove("show")},1800)}
function flash(r,k){var f=r.querySelector(".flash");if(!f)return;f.innerHTML=k==="p"?I.pause:I.play;f.classList.add("show");clearTimeout(f.h);f.h=setTimeout(function(){f.classList.remove("show")},500)}

async function api(path,opts){
  opts=opts||{};opts.credentials="same-origin";
  if(opts.body&&typeof opts.body!=="string"){opts.headers={"content-type":"application/json"};opts.body=JSON.stringify(opts.body)}
  var r=await fetch(path,opts);
  if(r.status===401){location.replace("/");throw new Error("auth")}
  var d=null;try{d=await r.json()}catch(e){d=null}
  if(!r.ok)throw new Error((d&&d.error)||"err");
  return d;
}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]})}
function tagsOf(body){
  // سلسلة الهاشتاجات اللي ورا بعض بتتعزل كجزيرة LTR واحدة: كل هاشتاج لوحده كان بيسيب ترتيبها مقلوب جوه فقرة RTL.
  return esc(body).replace(/(?:#[\p{L}\p{N}_]+(?:\s+|$))+/gu,function(run){
    var tags=run.trim().split(/\s+/).map(function(t){return '<span class="tags">'+t+'</span>'}).join(' ');
    return '<span class="tagrun" dir="ltr">'+tags+'</span>'+(/\s$/.test(run)?' ':'');
  });
}
// الرقم تحت الزر بيظهر بس لما يكون فيه رقم فعلاً. صفر = مفيش عنصر خالص (مش "٠" صغيرة باينة كأنها نقطة).
function num(v,extra){
  var n=Number(v)||0;
  return n>0?('<span class="n'+(extra?' '+extra:'')+'">'+nf.format(n)+'</span>'):'';
}
function setN(btn,v,extra){
  if(!btn)return;
  var n=Number(v)||0;
  var el=btn.querySelector('.n');
  if(!n){if(el)el.remove();return}
  if(!el){el=document.createElement('span');el.className='n'+(extra?' '+extra:'');btn.appendChild(el)}
  el.textContent=nf.format(n);
}
function reelHtml(p,idx){
  var a=p.author||{},u=a.username||"",nm=a.name||u,mine=!!p.mine;
  var fol=!!a.following;
  var music=p.music&&p.music.name?(p.music.name+(p.music.artist?" · "+p.music.artist:"")):("الصوت الأصلي · "+nm);
  var av=a.avatar?'<img src="'+esc(a.avatar)+'" alt="">':esc(nm.charAt(0));
  return '<section class="reel" data-i="'+idx+'" data-f="'+(fol?1:0)+'" data-pid="'+p.id+'">'+
    '<video class="bgv" data-src="'+esc(p.video)+'" muted playsinline loop preload="none" aria-hidden="true"></video>'+
    '<video data-src="'+esc(p.video)+'" loop playsinline preload="none"></video>'+
    '<div class="player-state" role="status" aria-live="polite" aria-atomic="true"><span class="player-spinner"></span><span class="player-message">جارٍ تحميل الفيديو…</span><button type="button" data-a="retry" aria-label="إعادة محاولة تشغيل الفيديو">إعادة المحاولة</button></div>'+
    '<div class="player-time" aria-hidden="true"></div>'+
    '<div class="shade"></div><div class="flash"></div>'+
    '<div class="rail">'+
      '<div class="av'+(fol?" fol":"")+'"><div class="pic">'+av+'</div>'+
        (mine||fol?"":'<button class="plus" data-a="fol" aria-label="متابعة">'+I.pl+'</button>')+
      '</div>'+
      '<button class="act'+(p.liked?" on":"")+'" data-a="like" aria-label="إعجاب"><span class="ic">'+I.heart+'</span>'+num(p.likes)+'</button>'+
      '<button class="act" data-a="cm" aria-label="التعليقات"><span class="ic">'+I.cm+'</span>'+num(p.comments,'cn')+'</button>'+
      '<button class="act'+(p.saved?" on":"")+'" data-a="save" aria-label="حفظ"><span class="ic">'+I.bk+'</span><span>حفظ</span></button>'+
      '<button class="act" data-a="share" aria-label="مشاركة"><span class="ic">'+I.sh+'</span>'+num(p.shares)+'</button>'+
    '</div>'+
    '<div class="info"><div class="who"><span class="un">@'+esc(u)+'</span>'+
      (mine?'':'<button class="fbtn'+(fol?" on":"")+'" data-a="fol">'+(fol?"أتابعه":"متابعة")+'</button>')+
      '</div>'+
      '<div class="cap" data-a="more">'+tagsOf(p.body||"")+'</div>'+
      '<button class="capmore" data-a="more">عرض المزيد</button>'+
      '<div class="music">'+I.nt+'<span>'+esc(music)+'</span></div></div>'+
    '<div class="bar" role="progressbar" aria-label="تقدم الفيديو" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div></section>';
}
function paint(list,tts){
  list=list||[];tts=tts||[];
  state=list.concat(tts);active=-1;paused=false;
  feed.innerHTML=state.length?state.map(function(x,i){return x&&x.tt?ttHtml(x,i):reelHtml(x,i)}).join(""):'<div class="empty">مفيش فيديوهات هنا لسه.</div>';
  feed.querySelectorAll(".cap").forEach(function(c){if(c.scrollHeight>c.clientHeight+2){c.classList.add("can");var b=c.parentNode.querySelector(".capmore");if(b)b.classList.add("show")}});
  feed.querySelectorAll(".reel").forEach(function(el){io.observe(el)});
  var first=feed.querySelector(".reel");if(first)setActive(+first.dataset.i);
}
var io=new IntersectionObserver(function(es){
  es.forEach(function(e){if(e.isIntersecting&&e.intersectionRatio>=.6)setActive(+e.target.dataset.i)});
},{root:feed,threshold:[.6]});
function reel(i){return feed.querySelector('.reel[data-i="'+i+'"]')}
// الضغط الطويل على الريل كان بيفتح قائمة المتصفح (حفظ الصورة/فتح في تاب جديد) فوق الفيديو،
// وده بيبان كأن المشغّل باظ. بنمنع قائمة السياق على الريل نفسه بس، والباقي زي ما هو.
feed.addEventListener('contextmenu',function(e){var t=e.target;if(t&&(t.tagName==='VIDEO'||(t.closest&&t.closest('.reel')))){e.preventDefault();return false}},false);
function vid(i){var r=reel(i);return r&&r.querySelector("video:not(.bgv)")}
function isMainVideo(t){return !!(t&&t.tagName==='VIDEO'&&!t.classList.contains('bgv'))}
// الفيديو بيتعرض كامل جوه الشاشة: الطولي بيملا زي ما هو، والمربع/العرضي بيتحط كامل ورا خلفية مموّهة منه.
// مفيش قص خالص: كل ريل بيتعرض كامل بشكله الحقيقي، والخلفية المموّهة بتملا اللي فاضل.
function fitReel(v){
  var r=v&&v.closest('.reel');if(!r)return;
  r.classList.add('fitbg');
}
window.addEventListener('resize',function(){feed.querySelectorAll('video:not(.bgv)').forEach(function(v){if(v.videoWidth)fitReel(v)})});
function ttFrame(i){var r=reel(i);return r&&r.querySelector("iframe")}
// مشغّل تيك توك الرسمي: الفيديو بيتعرض من رابطه، مش من ملف عندنا. الإطار بيملا الشاشة زي أي ريل.
function ttSrc(id){
  return 'https://www.tiktok.com/player/v1/'+encodeURIComponent(String(id))+
    '?loop=1&music_info=1&description=1&play_button=1&progress_bar=1&fullscreen_button=0&timestamp=0&volume_control=0&rel=0&closed_caption=1&lang=ar';
}
function ttHtml(x,idx){
  // الفيديو بيتعرض من رابطه في مشغّل تيك توك الرسمي، مفيش أي ملف عندنا ومفيش أي واجهة زيادة عليه.
  return '<section class="reel tt" data-i="'+idx+'" data-vid="'+esc(x.id)+'" data-h="'+esc(x.h||"")+'">'+
    '<iframe title="تيك توك" data-src="'+esc(ttSrc(x.id))+'" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" scrolling="no" frameborder="0" allowfullscreen></iframe>'+
    '</section>';
}
// بنحمّل بس اللي بيتفرج عليه واللي جنبه، وبنسيب الباقي فاضي عشان الصفحة ماتنزلش ٣٠ مشغّل مرة واحدة.
function ttLoad(i,auto){
  var f=ttFrame(i);if(!f)return;
  var src=f.dataset.src+(auto?'&autoplay=1':'&autoplay=0');
  if(f.getAttribute('src')!==src)f.setAttribute('src',src);
}
function playerState(v,type){
  var r=v&&v.closest('.reel'),box=r&&r.querySelector('.player-state');if(!box)return;
  box.classList.toggle('loading',type==='loading');box.classList.toggle('error',type==='error');
  var msg=box.querySelector('.player-message');if(msg)msg.textContent=type==='error'?'مش قادرين نشغّل الفيديو.':'جارٍ تحميل الفيديو…';
}
function timeText(value){
  var n=Number(value);if(!Number.isFinite(n)||n<0)return'0:00';
  var sec=Math.floor(n);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
}
function updateProgress(v){
  var r=v&&v.closest('.reel');if(!r||Number(r.dataset.i)!==active)return;
  var duration=Number(v.duration),current=Number(v.currentTime)||0;
  // الريلز المستوردة بتعلن مدة أصغر من الحقيقي لحد ما الميتاداتا تكتمل، فالساعة كانت بتطلع "0:23 / 0:10".
  // بناخد أطول مدة موثوقة (duration أو نهاية الـseekable) وبنقفل الموضع عليها، وبنخفي الساعة قبل الميتاداتا.
  var ready=v.readyState>=1;
  var seekEnd=0;try{if(v.seekable&&v.seekable.length)seekEnd=Number(v.seekable.end(v.seekable.length-1))||0}catch(e){}
  if(Number.isFinite(seekEnd)&&seekEnd>duration)duration=seekEnd;
  var known=ready&&Number.isFinite(duration)&&duration>0;
  if(known&&current>duration)current=duration;
  var ratio=known?Math.max(0,Math.min(1,current/duration)):0;
  var bar=r.querySelector('.bar'),fill=bar&&bar.querySelector('i');
  if(fill)fill.style.transform='scaleX('+ratio+')';
  if(bar){bar.setAttribute('aria-valuenow',String(Math.round(ratio*100)));bar.setAttribute('aria-valuetext',known?timeText(current)+' / '+timeText(duration):'')}
  var label=r.querySelector('.player-time');if(label){label.textContent=known?timeText(current)+' / '+timeText(duration):'';label.classList.toggle('show',known)}
}
['loadstart','waiting','stalled'].forEach(function(name){feed.addEventListener(name,function(e){if(isMainVideo(e.target))playerState(e.target,'loading')},true)});
['loadeddata','canplay','playing'].forEach(function(name){feed.addEventListener(name,function(e){if(isMainVideo(e.target))playerState(e.target,'ready')},true)});
// المدة الحقيقية بتوصل بعد أول راسم، فلازم نعيد رسم الساعة لما تتغير.
['loadedmetadata','durationchange','progress','canplay'].forEach(function(name){feed.addEventListener(name,function(e){if(isMainVideo(e.target))updateProgress(e.target)},true)});
feed.addEventListener('error',function(e){if(isMainVideo(e.target))playerState(e.target,'error')},true);
feed.addEventListener('timeupdate',function(e){if(!isMainVideo(e.target))return;updateProgress(e.target);var rr=e.target.closest('.reel'),bb=rr&&rr.querySelector('video.bgv');if(bb&&rr.classList.contains('fitbg')){if(Math.abs((bb.currentTime||0)-(e.target.currentTime||0))>0.6){try{bb.currentTime=e.target.currentTime}catch(x){}}if(bb.paused&&!e.target.paused){var bp2=bb.play();if(bp2&&bp2.catch)bp2.catch(function(){})}}},true);
function prime(i){
  // بنطلب الفيديو اللي بيتفرج عليه واللي جنبه بس. قبل كده الـ30 كلهم كانوا بيطلبوا مع بعض،
  // وعلى نت ضعيف (3G) الطلبات كانت بتزحم بعضها والفيديو الظاهر نفسه ماكانش بيوصل.
  var rs=feed.querySelectorAll(".reel");
  for(var k=0;k<rs.length;k++){
    var j=+rs[k].dataset.i,v=rs[k].querySelector("video:not(.bgv)"),fr=rs[k].querySelector("iframe");
    if(fr){if(Math.abs(j-i)<=1)ttLoad(j,j===i);else fr.removeAttribute("src");continue}
    if(!v)continue;
    if(Math.abs(j-i)<=1){if(!v.getAttribute("src")&&v.dataset.src){playerState(v,'loading');v.preload="auto";v.setAttribute("src",v.dataset.src)}
      var bg=rs[k].querySelector("video.bgv");if(bg&&j===i&&!bg.getAttribute("src")&&bg.dataset.src)bg.setAttribute("src",bg.dataset.src)}
    else if(v.getAttribute("src")){try{v.pause()}catch(e){}v.dataset.resumeTime=String(v.currentTime||0);v.removeAttribute('src');v.preload='none';try{v.load()}catch(e){}}
  }
}
function setActive(i){
  if(i===active)return;
  var pv=vid(active);if(pv){pv.pause();var pb=pv.closest('.reel').querySelector('video.bgv');if(pb){try{pb.pause()}catch(e){}}}
  active=i;paused=false;prime(i);
  feed.querySelectorAll(".bar i").forEach(function(b){b.style.transform="scaleX(0)"});
  var nv=vid(i);if(nv)updateProgress(nv);
  var ap=document.querySelector('.app');if(ap)ap.classList.toggle('tton',!!(state[i]&&state[i].tt));
  startReel(i);
}
/* أغنية الريل: بتشتغل مع صوت الفيديو نفسه، من music_start ولحد music_len، وبتلف على المقطع. */
var musicEls={};
function musicFor(p){
  if(!p||!p.music||!p.music.url)return null;
  var key=String(p.id),st=Math.max(0,Number(p.music.start)||0),ln=Math.max(1,Number(p.music.len)||30);
  var a=musicEls[key];
  if(!a){
    a=new Audio(p.music.url);a.preload="auto";a.setAttribute("data-start",String(st));a.setAttribute("data-len",String(ln));
    a.addEventListener("timeupdate",function(){if(a.currentTime>=st+ln-0.15){try{a.currentTime=st}catch(e){}}});
    musicEls[key]=a;
  }
  try{a.currentTime=st}catch(e){}
  return a;
}
function startReel(i){
  var r=reel(i);if(!r)return;
  if(state[i]&&state[i].tt){WA.claim("reel:"+i,[]);ttLoad(i,true);return}
  var v=r.querySelector("video:not(.bgv)");
  if(v)fitReel(v);
  var bgv=r.querySelector("video.bgv");
  if(bgv&&r.classList.contains("fitbg")&&v){
    if(!bgv.getAttribute("src")&&bgv.dataset.src)bgv.setAttribute("src",bgv.dataset.src);
    try{bgv.currentTime=Number(v.currentTime)||0}catch(e){}
    var bp=bgv.play();if(bp&&bp.catch)bp.catch(function(){});
  }
  var au=musicFor(state[i]);
  WA.claim("reel:"+i,[v,au,bgv]);WA.play();
  var pid=+r.dataset.pid;
  if(pid&&!watched[pid]){
    clearTimeout(watchT);
    watchT=setTimeout(function(){watched[pid]=1;api('/api/posts/'+pid+'/watched',{method:'POST'}).catch(function(){})},1500);
  }
}
function togglePause(r){if(WA.justUnlocked())return;if(!WA.active()){paused=false;WA.reclaim();return}paused=WA.toggle();flash(r,paused?"p":"y")}

window.addEventListener("message",function(e){
  if(e.origin!==location.origin||e.source!==window.parent||!e.data)return;
  var d=e.data;
  if(d.wasla==="stop"){WA.stop()}
  else if(d.wasla==="resume"){if(active>=0)startReel(active)}
  else if(d.wasla==="reel"){var i=state.findIndex(function(x){return Number(x.id)===Number(d.id)});if(i>=0){feed.scrollTo(0,i*feed.clientHeight);setActive(i)}}
  else if(d.wasla==="at"){var k=Number(d.i);if(k>=0&&k<state.length){setTimeout(function(){var r=reel(k);if(r)feed.scrollTo(0,r.offsetTop);if(k===active){paused=false;startReel(k)}else{setActive(k)}},60)}}
});
// ترتيب مختلف كل جلسة، وثابت طول الجلسة عشان الريفريش ما يلغبطش اللي بيتفرج عليه.
function ttShuffle(list){
  var key='wasla_tt_order',order=null;
  try{order=JSON.parse(sessionStorage.getItem(key)||'null')}catch(e){order=null}
  if(!order||order.length!==list.length){
    order=list.map(function(_,i){return i});
    for(var i=order.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=order[i];order[i]=order[j];order[j]=t}
    try{sessionStorage.setItem(key,JSON.stringify(order))}catch(e){}
  }
  return order.map(function(i){return list[i]});
}
async function load(which){
  var q=which==="fol"?'/api/videos?limit=20&scope=following':'/api/videos?limit=30';
  var list=[];
  try{var d=await api(q);list=d.videos||[]}catch(e){}
  var tts=[];
  // قايمة أرقام فيديوهات تيك توك: ملف ثابت بنقراه من المتصفح، مفيش أي ملف فيديو عندنا.
  try{var t=await api('/tiktok-reels.json');tts=ttShuffle(Array.isArray(t)?t:[]).slice(0,30).map(function(x){x.tt=1;return x})}catch(e){}
  if(!list.length&&!tts.length){feed.innerHTML='<div class="empty">مش قادرين نجيب الفيديوهات دلوقتي.</div>';return []}
  paint(list,tts);return list;
}
async function like(r,s){
  var d=await api('/api/posts/'+s.id+'/like',{method:'POST'});
  var a=r.querySelector('[data-a="like"]');
  a.classList.toggle("on",!!d.liked);setN(a,d.likes);
}
async function save(r,s){
  var d=await api('/api/posts/'+s.id+'/save',{method:'POST'});
  var a=r.querySelector('[data-a="save"]');
  a.classList.toggle("on",!!d.saved);toast(d.saved?"اتحفظ":"اتشال من المحفوظات");
}
// بنرسم حالة المتابعة على طول (زي اللايك) وبعدين بنأكد من السيرفر، ولو فشل بنرجّعها.
function paintFollow(r,on,requested){
  var av=r.querySelector(".av");if(av)av.classList.toggle("fol",on);
  var b=r.querySelector(".fbtn");if(b){b.classList.toggle("on",on);b.textContent=on?(requested?"طلب مرسل":"أتابعه"):"متابعة"}
  var plus=r.querySelector(".plus");if(plus)plus.style.display=on?"none":"";
}
async function follow(r,s){
  var b=r.querySelector(".fbtn");
  var wasOn=!!(b&&b.classList.contains("on"));
  var wasText=b?b.textContent:"";
  paintFollow(r,!wasOn,false);
  try{
    var d=await api('/api/follow/'+encodeURIComponent(s.author.username),{method:'POST'});
    var on=!!(d.followed||d.requested);
    paintFollow(r,on,!!d.requested);
    toast(d.requested?"طلب المتابعة اتبعت":(on?"بقيت بتتابع "+s.author.name:"اتلغت المتابعة"));
  }catch(e){
    paintFollow(r,wasOn,false);
    if(b&&wasText)b.textContent=wasText;
    toast("المتابعة مش متاحة دلوقتي");
  }
}
function openCm(s,r){
  $("#shT").textContent="التعليقات · "+nf.format(s.comments||0);
  var l=$("#list");l.innerHTML='<div class="c"><div class="p">…</div><div><span>بنجيب التعليقات</span></div></div>';
  $("#sheet").classList.add("open");$("#scrim").classList.add("open");
  api('/api/posts/'+s.id+'/comments').then(function(d){
    l.innerHTML="";
    var list=d.comments||[];
    if(!list.length)l.innerHTML='<div class="c"><div><span>مفيش تعليقات لسه، خليك أول واحد يعلّق.</span></div></div>';
    list.forEach(function(c){addC(l,(c.author&&(c.author.name||c.author.username))||"",c.body||"")});
    $("#sheet").dataset.pid=s.id;$("#sheet").dataset.ri=r.dataset.i;
  }).catch(function(){l.innerHTML='<div class="c"><div><span>التعليقات مش متاحة دلوقتي.</span></div></div>'});
}
function addC(l,n,t){
  var d=document.createElement("div");d.className="c";
  var p=document.createElement("div");p.className="p";p.textContent=(n||"?").charAt(0);
  var w=document.createElement("div");var b=document.createElement("b");b.textContent=n||"";
  var x=document.createElement("span");x.textContent=t;w.appendChild(b);w.appendChild(x);
  d.appendChild(p);d.appendChild(w);l.appendChild(d);l.scrollTop=l.scrollHeight;
}
function closeCm(){$("#sheet").classList.remove("open");$("#scrim").classList.remove("open")}
function openShare(s,r){
  $("#sheet").classList.add("share");$("#shT").textContent="مشاركة الريل";
  var l=$("#list");l.innerHTML="";
  var link=location.origin+"/?post="+s.id;
  [["إرسال في الشات",function(){if(EMBED){try{window.parent.postMessage({wasla:"share",id:s.id},location.origin)}catch(e){}closeCm()}else{location.href="/?shareReel="+s.id}}],
   ["نسخ الرابط",function(){navigator.clipboard.writeText(link).then(function(){toast("اللينك اتنسخ")},function(){toast("تعذّر نسخ الرابط")})}],
   ["بلّغ عن الريل",function(){api('/api/report/'+encodeURIComponent(s.author.username),{method:'POST',body:{reason:'video'}}).then(function(){closeCm();toast("وصلنا بلاغك")},function(){toast("مش متاح دلوقتي")})}],
   ["احظر @"+s.author.username,function(){api('/api/block/'+encodeURIComponent(s.author.username),{method:'POST'}).then(function(){closeCm();toast("اتحظر");setTimeout(function(){load(tab)},400)},function(){toast("مش متاح دلوقتي")})}]
  ].forEach(function(o){var b=document.createElement("button");b.className="opt";b.textContent=o[0];b.onclick=o[1];l.appendChild(b)});
  $("#sheet").classList.add("open");$("#scrim").classList.add("open");
}
var WA=(function(){
  var cur=null,epoch=0,want=false,uP=false,muted=false,blocked=false,unAt=0,me=Math.random().toString(36).slice(2);
  // التنبيه بيظهر مرة أو مرتين بسرعة ويختفي لوحده، ومش بيفضل فوق الفيديو.
  var pillN=0,pillT=0;
  function pill(on){
    var p=document.getElementById("pill");if(!p)return;
    if(!on){clearTimeout(pillT);p.classList.remove("show");return}
    if(pillN>=2){p.classList.remove("show");return}
    pillN++;p.classList.add("show");
    clearTimeout(pillT);pillT=setTimeout(function(){p.classList.remove("show")},2400);
  }
  // الخلفية المموّهة نفس فيديو الريل، فلو اتفتح صوتها بيسمع الصوت مرتين ورا بعضه.
  // لازم تفضل مكتومة دايمًا: muted + volume 0، ومش بنلمس الاتنين في أي مسار تاني.
  function isBg(e){return !!(e&&e.tagName==="VIDEO"&&e.classList&&e.classList.contains("bgv"))}
  function muteBg(e){if(!isBg(e))return;try{e.muted=true;e.defaultMuted=true;e.volume=0}catch(x){}}
  function stop(){var c=cur;if(!c)return;c.els.forEach(function(e){try{e.pause()}catch(x){}});cur=null;want=false}
  function claim(o,list){epoch++;stop();if(EMBED){try{window.parent.postMessage({wasla:"audio"},location.origin)}catch(x){}}cur={o:o,els:list.filter(Boolean)};want=true;uP=false;return epoch}
  function play(){
    var my=epoch,c=cur;if(!c)return;
    c.els.forEach(function(e){
      muteBg(e);e.muted=isBg(e)?true:muted;var p=e.play();
      if(p&&p.then)p.then(function(){if(my!==epoch)e.pause();else pill(false)},function(err){
        if(my!==epoch)return;
        if(err&&err.name==="NotAllowedError"){blocked=true;pill(true);e.muted=true;e.play().catch(function(){})}
      });
    });
  }
  function toggle(){if(!cur)return false;uP=!uP;if(uP)cur.els.forEach(function(e){try{e.pause()}catch(x){}});else play();return uP}
  function setMuted(v){muted=v;if(cur)cur.els.forEach(function(e){muteBg(e);e.muted=isBg(e)?true:v})}
  function gesture(){if(blocked){blocked=false;unAt=Date.now();pill(false);if(cur&&want&&!uP)play()}}
  ["pointerdown","touchend","keydown"].forEach(function(t){document.addEventListener(t,gesture,{passive:true,capture:true})});
  document.addEventListener("play",function(ev){var t=ev.target;if(!t||t.tagName!=="VIDEO")return;if(!cur||cur.els.indexOf(t)<0)t.pause()},true);
  document.addEventListener("visibilitychange",function(){if(document.hidden){if(cur)stop()}else if(cur&&want&&!uP)play()});
  return {active:function(){return !!cur},claim:claim,play:play,stop:stop,toggle:toggle,setMuted:setMuted,isMuted:function(){return muted},justUnlocked:function(){return Date.now()-unAt<700}};
})();
window.addEventListener("pagehide",function(){WA.stop()});
WA.reclaim=function(){if(active>=0)startReel(active)};

feed.addEventListener("click",function(e){
  var r=e.target.closest(".reel");if(!r)return;
  var s=state[+r.dataset.i];if(!s)return;
  var a=e.target.closest("[data-a]");
  if(a){
    var k=a.dataset.a;
    if(k==="retry"){
      var ri=+r.dataset.i,rv=vid(ri);playerState(rv,'loading');
      if(rv){try{rv.pause();rv.currentTime=0}catch(x){}try{rv.load()}catch(x){}}
      if(ri===active){paused=false;startReel(ri)}else setActive(ri);
      return;
    }
    if(k==="like"){like(r,s).catch(function(){toast("التفاعل مش متاح دلوقتي")});return}
    if(k==="fol"){follow(r,s);return}
    if(k==="cm"){openCm(s,r);return}
    if(k==="save"){save(r,s).catch(function(){toast("الحفظ مش متاح دلوقتي")});return}
    if(k==="share"){openShare(s,r);return}
    if(k==="more"){
      var cap=r.querySelector(".cap"),btn=r.querySelector(".capmore");
      var open=cap.classList.toggle("open");btn.textContent=open?"أقل":"عرض المزيد";return;
    }
  }
  togglePause(r);
});
$("#scrim").onclick=closeCm;$("#shX").onclick=closeCm;
$("#snd").onclick=function(){
  var t=$("#inp").value.trim();if(!t)return;
  var pid=$("#sheet").dataset.pid;if(!pid)return;
  api('/api/posts/'+pid+'/comments',{method:'POST',body:{body:t}}).then(function(){
    addC($("#list"),(ME&&ME.name)||"أنا",t);$("#inp").value="";
    var s=state.find(function(x){return String(x.id)===String(pid)});
    if(s){s.comments=(s.comments||0)+1;var r=reel(active);if(r)setN(r.querySelector('[data-a="cm"]'),s.comments,'cn')}
    $("#shT").textContent="التعليقات · "+nf.format((s&&s.comments)||0);
  },function(){toast("التعليق مش متاح دلوقتي")});
};
$("#inp").addEventListener("keydown",function(e){if(e.key==="Enter"){$("#snd").click()}});
$("#mute").onclick=function(){
  WA.setMuted(!WA.isMuted());
  var m=WA.isMuted();
  $("#muteIc").innerHTML=m?'<path d="M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6"/>':'<path d="M11 5 6 9H3v6h3l5 4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>';
  toast(m?"الصوت مكتوم":"الصوت شغّال");
};
document.querySelectorAll(".tab").forEach(function(b){b.onclick=function(){
  tab=b.dataset.t;
  document.querySelectorAll(".tab").forEach(function(x){x.setAttribute("aria-selected",x===b)});
  WA.stop();paint([]);load(tab);
};});
// نفس شريط تابات التطبيق بالظبط (نفس الترتيب ونفس الأيقونات ونفس الأسماء)، بدل شريط الصفحة القديم.
(function(){
  var P={
    explore:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2.2 5.3-5.3 2.2 2.2-5.3z"/>',
    reels:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5l5 2.5-5 2.5z"/>',
    neu:'<path d="M12 5v14M5 12h14"/>',
    chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
    me:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'};
  var L=[["explore","استكشاف","/?tab=explore"],["reels","ريلز",""],["neu","نشر","/?publish=1"],["chat","الشات","/?tab=chat"],["me","أنا","/?tab=me"]];
  $("#nav").innerHTML=L.map(function(x){
    var k=x[0],ic='<svg viewBox="0 0 24 24" aria-hidden="true">'+P[k]+'</svg>';
    return '<button class="nv" data-k="'+k+'" data-href="'+x[2]+'"'+(k==="reels"?' aria-current="page"':'')+' aria-label="'+x[1]+'">'+(k==="neu"?'<span class="pl">'+ic+'</span>':ic+'<span>'+x[1]+'</span>')+'</button>';
  }).join("");
  $("#nav").onclick=function(e){var b=e.target.closest(".nv");if(!b)return;var h=b.dataset.href;if(h)location.href=h};
})();
(function(){
  var st=document.createElement("style");
  st.textContent=".av .pic img{width:100%;height:100%;object-fit:cover;border-radius:50%}";
  document.head.appendChild(st);
})();
api('/api/me').then(function(d){
  ME=d.user||null;
  load('all').then(function(){
    var want=+(new URLSearchParams(location.search).get('post')||0);
    if(want){
      var idx=state.findIndex(function(p){return +p.id===want});
      if(idx>=0){var r=reel(idx);if(r)feed.scrollTop=r.offsetTop}
    }
  });
},function(){location.replace('/')});

/* فيديو طولي (9:16) يملا الشاشة، والمربع/العرضي يتعرض كامل بخلفية متدرجة */
// كل ريل بيملا الشل بالكامل مهما كانت نسبة الفيديو: مفيش أي شريط فاضي فوق أو تحت.
feed.addEventListener("loadedmetadata",function(e){var v=e.target;if(v&&v.tagName==="VIDEO"){
  if(v.videoWidth&&!v.classList.contains("bgv"))fitReel(v);
  var saved=Number(v.dataset.resumeTime),duration=Number(v.duration);
  if(Number.isFinite(saved)&&saved>0&&Number.isFinite(duration)&&duration>0){try{v.currentTime=Math.min(saved,Math.max(0,duration-.1))}catch(x){}delete v.dataset.resumeTime}
  updateProgress(v);
}},true);

/* حالة صوت الريل الحالي (للفحص): الأغنية شغالة ولا لأ ومن أنهي بوست. */
// مكان الريل الحالي (للتطبيق): بيرجّعه لنفس الفيديو اللي كان مفتوح قبل ما يخرج.
window.WaslaReelPos=function(){var p=state[active];return {i:active,id:p&&!p.tt?+p.id:0}};
window.WaslaReelAudio=function(){
  var k=Object.keys(musicEls);
  for(var i=0;i<k.length;i++){var a=musicEls[k[i]];if(a&&!a.paused)return{playing:true,post:+k[i],t:Number(a.currentTime.toFixed(1)),start:+a.getAttribute("data-start"),len:+a.getAttribute("data-len")}}
  return {playing:false};
};
