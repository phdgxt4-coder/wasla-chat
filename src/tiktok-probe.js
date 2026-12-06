'use strict';
// قياس سحب فيديو من تيك توك من السيرفر نفسه.
// قراءة بس: مفيش رفع لفيديو، مفيش بوست، مفيش كتابة في قاعدة البيانات.
// الغرض الوحيد: نعرف بالأرقام هل السحب المجاني من غير بروكسي ولا API مدفوع بينجح ولا لأ، ونسبة المنع كام.
const { spawn } = require('child_process');

const HOSTS = ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com'];
const UA_MOBILE = 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FULL_HEADERS = {
  'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'accept-language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
  'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'none',
  'sec-fetch-user': '?1',
  'upgrade-insecure-requests': '1',
};
const MAX_BYTES = 8 * 1024 * 1024;
const REQ_TIMEOUT_MS = 12000;
const MAX_REDIRECTS = 3;
const MAX_LINKS = 5;
const RUN_DEADLINE_MS = 75000;
const USER_RE = /^[A-Za-z0-9._]{2,32}$/;
const ID_RE = /^\d{6,25}$/;

function hostAllowed(host) {
  const h = String(host || '').toLowerCase();
  return HOSTS.indexOf(h) >= 0 || h.endsWith('.tiktok.com');
}

// بيرجع {kind:'video', id} أو {kind:'profile', user} أو {kind:'short', url} أو {error:'bad_link'}.
// أي لينك مش تيك توك بيترفض هنا، فمفيش أي طلب شبكة لموقع تاني.
function parseLink(line) {
  const raw = String(line == null ? '' : line).trim();
  if (!raw) return { error: 'bad_link' };
  const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http:\/\//i, 'https://') : 'https://' + raw;
  let u;
  try { u = new URL(withScheme); } catch (_) { return { error: 'bad_link' }; }
  if (u.protocol !== 'https:') return { error: 'bad_link' };
  if (!hostAllowed(u.hostname)) return { error: 'bad_link' };
  const host = u.hostname.toLowerCase();
  const p = u.pathname;
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    const code = p.replace(/^\/+/, '');
    return code ? { kind: 'short', url: 'https://' + host + '/' + code } : { error: 'bad_link' };
  }
  const vm = p.match(/^\/v\/(\d{6,25})\.html\/?$/);
  if (vm) return { kind: 'video', id: vm[1] };
  const vid = p.match(/\/@([A-Za-z0-9._]{2,32})\/video\/(\d{6,25})\/?$/);
  if (vid && USER_RE.test(vid[1]) && ID_RE.test(vid[2])) return { kind: 'video', id: vid[2], user: vid[1] };
  const prof = p.match(/^\/@([A-Za-z0-9._]{2,32})\/?$/);
  if (prof && USER_RE.test(prof[1])) return { kind: 'profile', user: prof[1] };
  return { error: 'bad_link' };
}

function cookieHeader(jar) {
  return Object.keys(jar).map(k => k + '=' + jar[k]).join('; ');
}
function eatCookies(jar, res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of list) {
    const kv = String(c).split(';')[0];
    const i = kv.indexOf('=');
    if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  }
}

// طلب واحد بس، بمهلة، وبحد أقصى للحجم، وبإعادة توجيه بتتحقق من نفس قائمة النطاقات.
// بيرجع {status, ct, bytes, text, finalUrl, redirects} أو {error}.
async function fetchPage(url, opts, fetchImpl) {
  const o = opts || {};
  const chain = [];
  let cur = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let parsed;
    try { parsed = new URL(cur); } catch (_) { return { error: 'bad_url', redirects: chain }; }
    if (parsed.protocol !== 'https:') return { error: 'not_https', redirects: chain };
    if (!hostAllowed(parsed.hostname)) return { error: 'host_not_allowed', redirects: chain };
    const ac = new AbortController();
    // المهلة بتتقاس على الوقت الفاضل من المهلة الكلية كمان، مش على الطلب لوحده.
    let budget = REQ_TIMEOUT_MS;
    if (o.deadline) {
      const left = o.deadline - Date.now();
      if (left <= 0) return { error: 'deadline', redirects: chain };
      budget = Math.min(REQ_TIMEOUT_MS, left);
    }
    const timer = setTimeout(() => ac.abort(), budget);
    let res;
    try {
      const headers = Object.assign({ 'user-agent': o.ua || UA_MOBILE }, o.headers || {});
      if (o.jar && Object.keys(o.jar).length) headers.cookie = cookieHeader(o.jar);
      res = await fetchImpl(cur, { redirect: 'manual', signal: ac.signal, headers });
    } catch (e) {
      clearTimeout(timer);
      return { error: 'fetch_failed', detail: String((e && e.name) || 'error'), redirects: chain };
    }
    clearTimeout(timer);
    if (o.jar && res.headers.getSetCookie) eatCookies(o.jar, res);
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      let next;
      try { next = new URL(loc, cur); } catch (_) { return { error: 'bad_redirect', redirects: chain }; }
      if (!hostAllowed(next.hostname)) return { error: 'redirect_left_hosts', redirects: chain };
      chain.push({ status: res.status, host: next.hostname });
      cur = next.href;
      continue;
    }
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_BYTES) return { error: 'too_large', status: res.status, redirects: chain };
    // القراءة محدودة وهي بتقرا: لو السيرفر كدب في content-length أو مبعتش واحد، بنقطع عند الحد
    // بدل ما نقرا الميجابايتات كلها في الذاكرة وبعدين نرفض.
    let text = '';
    try { text = await readCapped(res, MAX_BYTES); } catch (e) {
      const tooBig = e && e.message === 'too_large';
      return { error: tooBig ? 'too_large' : 'read_failed', status: res.status, redirects: chain };
    }
    return { status: res.status, ct: res.headers.get('content-type') || '', bytes: text.length, text, finalUrl: cur, redirects: chain };
  }
  return { error: 'too_many_redirects', redirects: chain };
}

async function readCapped(res, cap) {
  const body = res && res.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks = [];
    let bytes = 0;
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      const v = step.value || new Uint8Array(0);
      bytes += v.length;
      if (bytes > cap) {
        try { await reader.cancel(); } catch (_) { /* the stream is being dropped anyway */ }
        throw new Error('too_large');
      }
      chunks.push(Buffer.from(v));
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  const t = await res.text();
  if (t.length > cap) throw new Error('too_large');
  return t;
}

function looksBlocked(html) {
  const head = String(html || '').slice(0, 120000);
  if (/tiktok-verify-page|verify-bar|id="captcha|Security check|Please verify/i.test(head)) return true;
  // 10204 = تيك توك بيطلب تحقق/بيحد الطلبات بدل ما يبعت بيانات الفيديو.
  const payload = readPayload(head);
  const scope = payload && payload.__DEFAULT_SCOPE__;
  const vd = scope && (scope['webapp.video-detail'] || scope['webapp.reflow.video.detail']);
  return !!(vd && typeof vd.statusCode === 'number' && vd.statusCode !== 0);
}

function readPayload(html) {
  const m = String(html || '').match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (_) { return null; }
}

// حقول الفيديو من صفحة الفيديو: الميديا نفسها، ومين صاحبها، وعدد المشاهدات.
function videoFacts(html) {
  const out = { playAddr: null, author: null, views: null, statusCode: null };
  const direct = String(html || '').match(/"playAddr":"(https:[^"]+)"/);
  if (direct) out.playAddr = direct[1].replace(/\\u002F/g, '/');
  const payload = readPayload(html);
  const scope = payload && payload.__DEFAULT_SCOPE__;
  if (scope) {
    const vd = scope['webapp.video-detail'] || scope['webapp.reflow.video.detail'];
    if (vd && typeof vd.statusCode === 'number') out.statusCode = vd.statusCode;
    const it = vd && vd.itemInfo && vd.itemInfo.itemStruct;
    if (it) {
      if (!out.playAddr && it.video) out.playAddr = it.video.playAddr || it.video.downloadAddr || null;
      out.author = (it.author && it.author.uniqueId) || null;
      out.views = it.stats ? it.stats.playCount : null;
    }
  }
  if (!out.playAddr) {
    const alt = String(html || '').match(/"downloadAddr":"(https:[^"]+)"/);
    if (alt) out.playAddr = alt[1].replace(/\\u002F/g, '/');
  }
  if (out.playAddr) {
    try { out.mediaHost = new URL(out.playAddr).hostname; } catch (_) { out.playAddr = null; }
  }
  // صفحة تحقق أو statusCode مش صفر معناها إن اللي رجع مش بيانات الفيديو، حتى لو فيها playAddr سايب.
  out.blocked = looksBlocked(html) || (out.statusCode !== null && out.statusCode !== 0);
  if (out.blocked) { out.playAddr = null; out.mediaHost = null; }
  return out;
}

// قائمة فيديوهات البروفايل زي ما الصفحة بترجعها، مش كل فيديوهات الحساب.
function profileFacts(html) {
  const payload = readPayload(html);
  const scope = payload && payload.__DEFAULT_SCOPE__;
  const ud = scope && scope['webapp.user-detail'];
  const list = (ud && Array.isArray(ud.itemList)) ? ud.itemList : [];
  const ids = String(html || '').match(/\/video\/\d{15,25}/g) || [];
  return {
    // النجاح من itemList بس: أي /video/<id> في الصفحة مش دليل إن الليستة اتقرأت.
    itemCount: list.length,
    linkedVideoIds: ids.length,
    top: list.map(x => ({ id: x.id, views: x.stats ? x.stats.playCount : null }))
      .sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 10),
  };
}

function mediaUrlOf(facts) { return facts && facts.playAddr ? facts.playAddr : null; }


// قياس yt-dlp: قياس بس ومش جزء من الصورة. بيتشغل لو YTDLP_BIN متظبط، وإلا بيرجع unavailable.
// مفيش shell: الوسيط الوحيد هو لينك مبني من رقم فيديو متحقق منه.
function runYtdlp(url, timeoutMs) {
  const bin = String(process.env.YTDLP_BIN || '').trim();
  if (!bin) return Promise.resolve({ strategy: 'ytdlp', available: false, ok: false, error: 'unavailable' });
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    let child;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      child = spawn(bin, ['--no-warnings', '--dump-json', '--skip-download', '--no-playlist', url], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (_) {
      return resolve({ strategy: 'ytdlp', available: true, ok: false, error: 'spawn_failed' });
    }
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) {}
      finish({ strategy: 'ytdlp', available: true, ok: false, error: 'timeout' });
    }, timeoutMs || 30000);
    child.stdout.on('data', (d) => { if (out.length < 200000) out += d; });
    child.stderr.on('data', () => {});
    child.on('error', () => { clearTimeout(timer); finish({ strategy: 'ytdlp', available: true, ok: false, error: 'spawn_failed' }); });
    child.on('close', (code) => {
      clearTimeout(timer);
      let formats = 0;
      let ok = false;
      if (code === 0 && out.trim()) {
        try {
          const j = JSON.parse(out.trim().split('\n')[0]);
          formats = (j.formats || []).length;
          ok = formats > 0;
        } catch (_) { ok = false; }
      }
      finish({ strategy: 'ytdlp', available: true, ok, media: ok, formats, error: ok ? null : 'extract_failed' });
    });
  });
}

// الفيديو جاهز بس لما الصفحة مش محجوبة وفعلاً فيها رابط ميديا.
function readyFacts(r) {
  if (!r || !r.text) return null;
  const f = videoFacts(r.text);
  return f.playAddr ? f : null;
}

function pastDeadline(ctx) { return !!(ctx && ctx.deadline && Date.now() > ctx.deadline); }

async function probeVideo(id, ctx, user) {
  const canonical = 'https://www.tiktok.com/@' + (user || 'i') + '/video/' + id;
  const attempts = [];
  const cold = await fetchPage(canonical, { deadline: ctx.deadline }, ctx.fetchImpl);
  attempts.push(classify('page_cold', cold));
  let f = readyFacts(cold);
  if (f) return { ok: true, attempts, facts: f };
  if (pastDeadline(ctx)) return { ok: false, attempts, facts: null, url: canonical, reason: 'deadline' };
  const jar = {};
  await fetchPage('https://www.tiktok.com/', { jar, deadline: ctx.deadline }, ctx.fetchImpl);
  const warm = await fetchPage(canonical, { jar, deadline: ctx.deadline, headers: { referer: 'https://www.tiktok.com/' } }, ctx.fetchImpl);
  attempts.push(classify('page_warm', warm));
  f = readyFacts(warm);
  if (f) return { ok: true, attempts, facts: f };
  if (pastDeadline(ctx)) return { ok: false, attempts, facts: null, url: canonical, reason: 'deadline' };
  const full = await fetchPage(canonical, { ua: UA_DESKTOP, deadline: ctx.deadline, headers: Object.assign({ referer: 'https://www.tiktok.com/' }, FULL_HEADERS) }, ctx.fetchImpl);
  attempts.push(classify('page_headers', full));
  f = readyFacts(full);
  if (f) return { ok: true, attempts, facts: f };
  const left = ctx.deadline ? Math.max(1000, ctx.deadline - Date.now()) : 30000;
  const yt = await runYtdlp(canonical, left);
  attempts.push(yt);
  if (yt.ok) return { ok: true, attempts, facts: null, via: 'ytdlp' };
  const blockedAny = attempts.some(a => a.blocked);
  // 404/410 معناها الفيديو نفسه مش موجود، مش إن تيك توك منعنا. الخلط بينهم بيظلم نسبة المنع.
  const gone = attempts.some(a => a.status === 404 || a.status === 410);
  if (!blockedAny && gone) return { ok: false, attempts, facts: null, url: canonical, notFound: true };
  return { ok: false, attempts, facts: null, url: canonical };
}

function classify(strategy, r) {
  const facts = r && r.text ? videoFacts(r.text) : null;
  return {
    strategy,
    status: (r && r.status) || null,
    bytes: (r && r.bytes) || null,
    error: (r && r.error) || null,
    blocked: r && r.text ? looksBlocked(r.text) : false,
    statusCode: facts ? facts.statusCode : null,
    media: facts ? !!facts.playAddr : false,
  };
}

async function probeProfile(user, ctx) {
  const attempts = [];
  const url = 'https://www.tiktok.com/@' + user;
  const mobile = await fetchPage(url, { deadline: ctx.deadline }, ctx.fetchImpl);
  const mf = mobile && mobile.text ? profileFacts(mobile.text) : null;
  attempts.push({ strategy: 'profile_mobile', status: (mobile && mobile.status) || null, bytes: (mobile && mobile.bytes) || null,
    error: (mobile && mobile.error) || null, blocked: mobile && mobile.text ? looksBlocked(mobile.text) : false,
    items: mf ? mf.itemCount : null, linked: mf ? mf.linkedVideoIds : null });
  if (mf && mf.itemCount > 0) return { ok: true, attempts, facts: mf, url };
  if (pastDeadline(ctx)) return { ok: false, attempts, facts: mf, url, reason: 'deadline' };
  const desk = await fetchPage(url, { ua: UA_DESKTOP, deadline: ctx.deadline, headers: FULL_HEADERS }, ctx.fetchImpl);
  const df = desk && desk.text ? profileFacts(desk.text) : null;
  attempts.push({ strategy: 'profile_desktop', status: (desk && desk.status) || null, bytes: (desk && desk.bytes) || null,
    error: (desk && desk.error) || null, blocked: desk && desk.text ? looksBlocked(desk.text) : false,
    items: df ? df.itemCount : null, linked: df ? df.linkedVideoIds : null });
  if (df && df.itemCount > 0) return { ok: true, attempts, facts: df, url };
  return { ok: false, attempts, facts: df || mf, url };
}

// ملخص الأرقام: كام لينك اتجرب، وكام واحد طلع منه ملف قابل للتنزيل، وكام واحد تيك توك منعه.
function summarize(items) {
  const s = {
    links: items.length,
    media_ready: 0,
    blocked: 0,
    no_list: 0,
    bad_link: 0,
    skipped: 0,
    not_found: 0,
    error: 0,
    strategies: {},
  };
  for (const it of items) {
    if (it.result === 'media_ready') s.media_ready++;
    else if (it.result === 'blocked') s.blocked++;
    else if (it.result === 'no_list') s.no_list++;
    else if (it.result === 'bad_link') s.bad_link++;
    else if (it.result === 'skipped') s.skipped++;
    else if (it.result === 'not_found') s.not_found++;
    else s.error++;
    for (const a of it.attempts || []) {
      const k = a.strategy;
      if (!s.strategies[k]) s.strategies[k] = { tried: 0, ok: 0, blocked: 0 };
      s.strategies[k].tried++;
      if (a.media) s.strategies[k].ok++;
      if (a.blocked) s.strategies[k].blocked++;
    }
  }
  // اللي اتخطى واللينك الغلط والفيديو المش موجود مالهمش علاقة بالمنع، فمابيدخلوش المقام.
  s.denominator = Math.max(0, s.links - s.skipped - s.bad_link - s.not_found);
  s.block_rate_percent = s.denominator ? Math.round((100 * (s.blocked + s.no_list + s.error)) / s.denominator) : null;
  return s;
}

async function runProbe(links, opts) {
  const o = opts || {};
  const total = Number(o.deadlineMs) > 0 ? Number(o.deadlineMs) : RUN_DEADLINE_MS;
  const started = Date.now();
  const ctx = { fetchImpl: o.fetchImpl || globalThis.fetch, deadline: started + total };
  const items = [];
  const list = (Array.isArray(links) ? links : []).slice(0, MAX_LINKS);
  for (const line of list) {
    if (Date.now() - started > total) { items.push({ line, result: 'skipped', reason: 'deadline', attempts: [] }); continue; }
    const parsed = parseLink(line);
    if (parsed.error) { items.push({ line, result: 'bad_link', attempts: [] }); continue; }
    if (parsed.kind === 'short') {
      const hop = await fetchPage(parsed.url, { deadline: ctx.deadline }, ctx.fetchImpl);
      const resolved = hop && hop.finalUrl ? parseLink(hop.finalUrl) : { error: 'bad_link' };
      if (resolved.error) { items.push({ line, result: 'bad_link', attempts: [{ strategy: 'short_resolve', status: hop.status || null, error: hop.error || null }] }); continue; }
      Object.assign(parsed, resolved);
    }
    if (parsed.kind === 'video') {
      const r = await probeVideo(parsed.id, ctx, parsed.user);
      const result = r.ok ? 'media_ready' : (r.notFound ? 'not_found' : (r.reason === 'deadline' ? 'skipped' : 'blocked'));
      items.push({ line, kind: 'video', id: parsed.id, result, attempts: r.attempts });
    } else if (parsed.kind === 'profile') {
      const r = await probeProfile(parsed.user, ctx);
      const anyItems = !!(r.facts && r.facts.itemCount > 0);
      const result = anyItems ? 'media_ready' : (r.attempts.some(a => a.blocked) ? 'blocked' : (r.reason === 'deadline' ? 'skipped' : 'no_list'));
      items.push({ line, kind: 'profile', user: parsed.user, result, attempts: r.attempts });
    }
  }
  return { summary: summarize(items), items, ms: Date.now() - started };
}

module.exports = { parseLink, runProbe, summarize, videoFacts, profileFacts, looksBlocked, hostAllowed, runYtdlp, fetchPage, MAX_LINKS, MAX_BYTES, REQ_TIMEOUT_MS, RUN_DEADLINE_MS };
