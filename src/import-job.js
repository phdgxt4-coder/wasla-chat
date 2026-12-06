'use strict';
// استيراد فيديوهات لصفحة الأدمن: صندوق واحد، وظيفة في الخلفية، ونشر تحت حساب واحد.
// الحدود: مفيش أسرار في الكود، مفيش API مدفوع، مفيش بروكسي، ومفيش مسح لمحتوى حد تاني.
const dns = require('dns');
const express = require('express');
const videoFormat = require('./video-format');
const videoHosts = require('./video-hosts');

const MAX_LINES = 20;
const MAX_BYTES = 50 * 1024 * 1024;
const DOWNLOAD_MS = 60000;
// الفشل المؤقت (تيك توك منع) بيترجع بعد فترات متباعدة، وبعد آخر محاولة الحالة بتبقى "متوقف" مع زرار استكمال.
const RETRY_DELAYS_MS = [15 * 60e3, 60 * 60e3, 3 * 3600e3, 6 * 3600e3];
const TOP_N = 10;

function init(db) {
  db.run(`CREATE TABLE IF NOT EXISTS import_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    line TEXT NOT NULL,
    kind TEXT NOT NULL,
    ref TEXT,
    parent_id INTEGER,
    status TEXT NOT NULL,
    detail TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_try_at INTEGER NOT NULL DEFAULT 0,
    post_id INTEGER,
    media_id INTEGER,
    source_url TEXT,
    creator TEXT,
    views INTEGER,
    bytes INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  db.run('CREATE INDEX IF NOT EXISTS import_items_status ON import_items(status, next_try_at)');
  db.run('CREATE INDEX IF NOT EXISTS import_items_parent ON import_items(parent_id)');
  db.run(`CREATE TABLE IF NOT EXISTS imported_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tiktok_id TEXT,
    source_url TEXT,
    creator TEXT,
    url TEXT NOT NULL,
    host TEXT,
    bytes INTEGER,
    post_id INTEGER,
    created_at INTEGER NOT NULL
  )`);
  db.run('CREATE UNIQUE INDEX IF NOT EXISTS imported_media_tiktok ON imported_media(tiktok_id) WHERE tiktok_id IS NOT NULL');
  // عمود اعتماد الصوت للريلز المستوردة. إضافة بس، ومش بتلمس أي عمود موجود.
  const cols = db.all('PRAGMA table_info(posts)').map(c => c.name);
  if (cols.indexOf('sound_credit') === -1) db.run('ALTER TABLE posts ADD COLUMN sound_credit TEXT');
}

// ---------- حدود الشبكة ----------
function isPrivateAddress(ip) {
  const s = String(ip || '');
  if (!s) return true;
  if (s === '::1' || s === '::' || /^fe80:/i.test(s) || /^fc/i.test(s) || /^fd/i.test(s)) return true;
  const v4 = s.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

async function assertPublicHost(url, resolve) {
  let u;
  try { u = new URL(url); } catch (_) { throw Object.assign(new Error('bad_url'), { code: 'bad_url' }); }
  if (u.protocol !== 'https:') throw Object.assign(new Error('not_https'), { code: 'not_https' });
  const host = u.hostname.toLowerCase();
  if (!host || /^\d+\.\d+\.\d+\.\d+$/.test(host)) throw Object.assign(new Error('ip_host'), { code: 'ip_host' });
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) throw Object.assign(new Error('bad_host'), { code: 'bad_host' });
  const addrs = await resolve(host);
  if (!addrs.length || addrs.some(isPrivateAddress)) throw Object.assign(new Error('private_host'), { code: 'private_host' });
  return u.href;
}

// تنزيل ملف بمهلة وحد أقصى للحجم. مفيش كتابة على القرص: البافر كامل قبل أي نشر.
async function downloadBytes(url, deps) {
  const safe = await assertPublicHost(url, deps.resolve);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), DOWNLOAD_MS);
  try {
    const res = await deps.fetchImpl(safe, { redirect: 'follow', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; wasla-import)' } });
    if (!res || !res.body || typeof res.body.getReader !== 'function') throw Object.assign(new Error('no_body'), { code: 'no_body' });
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      const buf = Buffer.from(step.value || []);
      total += buf.length;
      if (total > MAX_BYTES) { try { await reader.cancel(); } catch (_) {} throw Object.assign(new Error('too_large'), { code: 'too_large' }); }
      chunks.push(buf);
    }
    return Buffer.concat(chunks);
  } catch (e) {
    if (e && e.name === 'AbortError') throw Object.assign(new Error('timeout'), { code: 'timeout' });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}



// ---------- قراءة لينكات تيك توك ----------
// الوحدة دي مستقلة عن ملف القياس: نفس قواعد القبول، مكتوبة هنا، عشان تعديل هناك ميكسرش الاستيراد.
const TIKTOK_HOSTS = ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com'];
const PAGE_TIMEOUT_MS = 20000;
const PAGE_MAX_BYTES = 8 * 1024 * 1024;
const PAGE_MAX_REDIRECTS = 3;

function tiktokHost(host) {
  const h = String(host || '').toLowerCase();
  return TIKTOK_HOSTS.indexOf(h) >= 0 || h.endsWith('.tiktok.com');
}

// نفس أشكال اللينك اللي في أداة القياس: فيديو، بروفايل، أو لينك قصير.
function classifyLink(line) {
  const raw = String(line == null ? '' : line).trim();
  if (!raw) return { error: 'bad_link' };
  const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http:\/\//i, 'https://') : 'https://' + raw;
  let u;
  try { u = new URL(withScheme); } catch (_) { return { error: 'bad_link' }; }
  if (u.protocol !== 'https:' || !tiktokHost(u.hostname)) return { error: 'bad_link' };
  const host = u.hostname.toLowerCase();
  const p = u.pathname;
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    const code = p.replace(/^\/+/, '');
    return code ? { kind: 'short', url: 'https://' + host + '/' + code } : { error: 'bad_link' };
  }
  const vm = p.match(/^\/v\/(\d{6,25})\.html\/?$/);
  if (vm) return { kind: 'video', id: vm[1] };
  const vid = p.match(/\/@([A-Za-z0-9._]{2,32})\/video\/(\d{6,25})\/?$/);
  if (vid) return { kind: 'video', id: vid[2], user: vid[1] };
  const prof = p.match(/^\/@([A-Za-z0-9._]{2,32})\/?$/);
  if (prof) return { kind: 'profile', user: prof[1] };
  return { error: 'bad_link' };
}

// طلب صفحة تيك توك بمهلة واحدة للطلب كله، وحد للحجم، وتحويلات جوّه نفس النطاقات بس.
async function fetchTikTokPage(url, opts) {
  const o = opts || {};
  const deadline = Date.now() + (o.timeoutMs || PAGE_TIMEOUT_MS);
  const maxBytes = o.maxBytes || PAGE_MAX_BYTES;
  let cur = url;
  for (let hop = 0; hop <= PAGE_MAX_REDIRECTS; hop++) {
    if (Date.now() > deadline) return { error: 'timeout' };
    let parsed;
    try { parsed = new URL(cur); } catch (_) { return { error: 'bad_url' }; }
    if (parsed.protocol !== 'https:' || !tiktokHost(parsed.hostname)) return { error: 'host_not_allowed' };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), Math.max(1, deadline - Date.now()));
    let res;
    try {
      res = await o.fetchImpl(cur, { redirect: 'manual', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36', 'accept-language': 'ar,en;q=0.9' } });
    } catch (e) {
      clearTimeout(timer);
      return { error: e && e.name === 'AbortError' ? 'timeout' : 'fetch_failed' };
    }
    const loc = res.headers && res.headers.get ? res.headers.get('location') : null;
    if (res.status >= 300 && res.status < 400 && loc) {
      clearTimeout(timer);
      let next;
      try { next = new URL(loc, cur); } catch (_) { return { error: 'bad_redirect' }; }
      if (!tiktokHost(next.hostname)) return { error: 'redirect_left_hosts' };
      cur = next.href;
      continue;
    }
    let text = '';
    try { text = await res.text(); } catch (_) { clearTimeout(timer); return { error: 'read_failed' }; }
    clearTimeout(timer);
    if (String(text).length > maxBytes) return { error: 'too_large' };
    return { status: res.status, text: String(text), finalUrl: cur };
  }
  return { error: 'too_many_redirects' };
}

// ---------- قراءة صفحة تيك توك ----------
// بنقرا الحمولة اللي الصفحة بتحملها بنفسها. النص الحر مش دليل: صفحة تحقق فيها نص playAddr
// بتتحسب منع، مش ميديا.
const BLOCK_CODES = [10204];

function readPayload(html) {
  const m = String(html || '').match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (_) { return null; }
}

function pageBlocked(html) {
  const head = String(html || '').slice(0, 120000);
  if (/tiktok-verify-page|verify-bar|id="captcha|Security check|Please verify/i.test(head)) return true;
  const scope = readPayload(head) && readPayload(head).__DEFAULT_SCOPE__;
  const vd = scope && (scope['webapp.video-detail'] || scope['webapp.reflow.video.detail']);
  return !!(vd && typeof vd.statusCode === 'number' && BLOCK_CODES.indexOf(vd.statusCode) >= 0);
}

// بيرجع {url, author, views} أو null لو الصفحة مش حاملة فيديو.
function mediaOf(html) {
  if (pageBlocked(html)) return null;
  const scope = readPayload(html) && readPayload(html).__DEFAULT_SCOPE__;
  const vd = scope && (scope['webapp.video-detail'] || scope['webapp.reflow.video.detail']);
  const it = vd && vd.itemInfo && vd.itemInfo.itemStruct;
  if (!it || !it.video) return null;
  const url = it.video.playAddr || it.video.downloadAddr || null;
  if (!url) return null;
  return { url, author: (it.author && it.author.uniqueId) || null, views: it.stats ? it.stats.playCount : null };
}

// فيديوهات البروفايل زي ما الصفحة بترجعها، الأعلى مشاهدات الأول.
function listOf(html) {
  const scope = readPayload(html) && readPayload(html).__DEFAULT_SCOPE__;
  const ud = scope && scope['webapp.user-detail'];
  const list = (ud && Array.isArray(ud.itemList)) ? ud.itemList : [];
  return list.map(x => ({ id: x.id, views: x.stats ? x.stats.playCount : null }))
    .sort((a, b) => (b.views || 0) - (a.views || 0));
}

// ---------- الصفوف ----------
const now = (deps) => (deps && deps.now ? deps.now() : Date.now());

function insertItem(db, row, t) {
  const info = db.run(
    `INSERT INTO import_items (line, kind, ref, parent_id, status, detail, attempts, next_try_at, source_url, creator, views, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, 0, 0, ?, ?, ?, ?, ?)`,
    row.line, row.kind, row.ref || null, row.parent_id || null, row.status || 'queued',
    row.source_url || null, row.creator || null, row.views == null ? null : row.views, t, t
  );
  return Number(info.lastInsertRowid);
}

// بيحوّل نص الصندوق لصفوف. كل سطر بيتقرا لوحده، والمكرر بيتسجل ومش بيتنفذ تاني.
function enqueue(db, text, opts) {
  const deps = (opts && opts.deps) || {};
  const t = now(deps);
  const lines = String(text || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, MAX_LINES);
  const out = [];
  for (const line of lines) {
    const seen = db.get('SELECT id FROM import_items WHERE line = ? AND status <> ?', line, 'taken_down');
    if (seen) { out.push({ line, status: 'dup', id: seen.id }); continue; }
    const parsed = classifyLink(line);
    if (parsed.error) {
      const direct = /^https:\/\/[^\s]+\.(mp4|m4v|mov|webm)(\?|$)/i.test(line);
      if (!direct) { out.push({ line, status: 'bad_link', id: insertItem(db, { line, kind: 'unknown', status: 'bad_link' }, t) }); continue; }
      out.push({ line, status: 'queued', id: insertItem(db, { line, kind: 'direct', source_url: line }, t) });
      continue;
    }
    if (parsed.kind === 'profile') { out.push({ line, status: 'queued', id: insertItem(db, { line, kind: 'profile', ref: parsed.user }, t) }); continue; }
    if (parsed.kind === 'video') { out.push({ line, status: 'queued', id: insertItem(db, { line, kind: 'video', ref: parsed.id, creator: parsed.user || null, source_url: line }, t) }); continue; }
    out.push({ line, status: 'queued', id: insertItem(db, { line, kind: 'short', ref: parsed.url, source_url: parsed.url }, t) });
  }
  return out;
}

function setStatus(db, id, status, patch, deps) {
  const t = now(deps);
  const p = patch || {};
  db.run(
    `UPDATE import_items SET status = ?, detail = ?, next_try_at = ?, post_id = COALESCE(?, post_id),
       media_id = COALESCE(?, media_id), attempts = COALESCE(?, attempts), bytes = COALESCE(?, bytes),
       creator = COALESCE(?, creator), views = COALESCE(?, views), source_url = COALESCE(?, source_url), updated_at = ?
     WHERE id = ?`,
    status, p.detail == null ? null : String(p.detail).slice(0, 300), p.next_try_at == null ? 0 : p.next_try_at,
    p.post_id == null ? null : p.post_id, p.media_id == null ? null : p.media_id, p.attempts == null ? null : p.attempts,
    p.bytes == null ? null : p.bytes, p.creator == null ? null : p.creator, p.views == null ? null : p.views,
    p.source_url == null ? null : p.source_url, t, id
  );
}

// الكابشن: كلام صاحب الفيديو، وبعده سطر اعتماد واضح لصاحبه الأصلي.
function captionFor(item) {
  const text = String(item.caption || '').trim();
  const credit = item.creator ? 'المصدر: @' + item.creator : '';
  if (!credit) return text.slice(0, 200);
  const room = 200 - credit.length - 1;
  return (text ? text.slice(0, Math.max(0, room)) + '\n' : '') + credit;
}

// نشر: التحقق من البايتات، الرفع لمستضيف الفيديو، وبعد كده بس يتعمل البوست. أي فشل قبل كده = مفيش بوست.
async function publishBytes(db, item, buf, deps) {
  const mime = videoFormat.sniffVideo(buf);
  if (!mime) throw Object.assign(new Error('bad_video'), { code: 'bad_video' });
  const up = await deps.upload(buf, { mimetype: mime, filename: videoFormat.filenameFor(mime), reserve: true });
  if (!up || !up.url) throw Object.assign(new Error('upload_failed'), { code: 'upload_failed' });
  const media = db.run(
    'INSERT INTO imported_media (tiktok_id, source_url, creator, url, host, bytes, post_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)',
    item.ref || null, item.source_url || item.line || null, item.creator || null, up.url, up.provider || null, buf.length, now(deps)
  );
  const mediaId = Number(media.lastInsertRowid);
  if (deps.autoPublish === false) {
    return { mediaId, postId: null, status: 'ready' };
  }
  const owner = db.get('SELECT id FROM users WHERE username = ? AND is_bot = 0', deps.owner);
  if (!owner) throw Object.assign(new Error('owner_missing'), { code: 'owner_missing' });
  const info = db.run(
    "INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at, sound_credit) VALUES (?, 'video', ?, NULL, ?, ?, 'reels', ?, ?)",
    owner.id, captionFor(item), up.url, up.provider || null, now(deps), item.creator || null
  );
  const postId = Number(info.lastInsertRowid);
  db.run('UPDATE imported_media SET post_id = ? WHERE id = ?', postId, mediaId);
  return { mediaId, postId, status: 'published' };
}

// إلغاء النشر: بنشيل البوست نفسه، والملف بيفضل على مستضيفه.
function unpublish(db, itemId, deps) {
  const item = db.get('SELECT * FROM import_items WHERE id = ?', itemId);
  if (!item) return { ok: false, error: 'not_found' };
  if (item.post_id) db.run('DELETE FROM posts WHERE id = ?', item.post_id);
  if (item.media_id) db.run('UPDATE imported_media SET post_id = NULL WHERE id = ?', item.media_id);
  setStatus(db, itemId, 'unpublished', { post_id: null, detail: 'اتشال من الريلز، الملف لسه متخزن' }, deps);
  return { ok: true, status: 'unpublished' };
}

// مسح نهائي من التطبيق: البوست بيتشال والصف بيتقفل. الملف على مستضيف الفيديو مش بيتمسح،
// لأن مفيش مفتاح API على السيرفر، والواجهة بتقول ده بالنص.
function takedown(db, itemId, deps) {
  const item = db.get('SELECT * FROM import_items WHERE id = ?', itemId);
  if (!item) return { ok: false, error: 'not_found' };
  if (item.post_id) db.run('DELETE FROM posts WHERE id = ?', item.post_id);
  if (item.media_id) db.run('UPDATE imported_media SET post_id = NULL WHERE id = ?', item.media_id);
  setStatus(db, itemId, 'taken_down', { post_id: null, detail: 'اتشال من التطبيق، الملف لسه متخزن عند المستضيف' }, deps);
  return { ok: true, status: 'taken_down' };
}

function republish(db, itemId, deps) {
  const item = db.get('SELECT * FROM import_items WHERE id = ?', itemId);
  if (!item) return { ok: false, error: 'not_found' };
  if (!item.media_id) return { ok: false, error: 'no_media' };
  const media = db.get('SELECT * FROM imported_media WHERE id = ?', item.media_id);
  if (!media || !media.url) return { ok: false, error: 'no_media' };
  const owner = db.get('SELECT id FROM users WHERE username = ? AND is_bot = 0', deps.owner);
  if (!owner) return { ok: false, error: 'owner_missing' };
  const info = db.run(
    "INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at, sound_credit) VALUES (?, 'video', ?, NULL, ?, ?, 'reels', ?, ?)",
    owner.id, captionFor(item), media.url, media.host || null, now(deps), item.creator || media.creator || null
  );
  const postId = Number(info.lastInsertRowid);
  db.run('UPDATE imported_media SET post_id = ? WHERE id = ?', postId, media.id);
  setStatus(db, itemId, 'published', { post_id: postId }, deps);
  return { ok: true, status: 'published', post_id: postId };
}

// محاولة واحدة لصف واحد. بيرجع الحالة الجديدة.
async function processItem(db, item, deps) {
  const t = now(deps);
  setStatus(db, item.id, 'working', {}, deps);
  try {
    if (item.kind === 'profile') {
      const page = await fetchTikTokPage('https://www.tiktok.com/@' + item.ref, { fetchImpl: deps.fetchImpl });
      if (!page || page.error) throw Object.assign(new Error(page && page.error || 'fetch_failed'), { code: page && page.error === 'timeout' ? 'timeout' : 'fetch_failed' });
      const list = listOf(page.text).slice(0, TOP_N);
      if (!list.length) return setStatus(db, item.id, 'blocked', { detail: 'تيك توك مارجّعش ليستة الفيديوهات' }, deps), 'blocked';
      let added = 0;
      for (const v of list) {
        const ref = String(v.id || '');
        if (!ref) continue;
        const seen = db.get('SELECT id FROM import_items WHERE ref = ? AND kind = ?', ref, 'video');
        if (seen) continue;
        insertItem(db, { line: 'https://www.tiktok.com/@' + (item.ref || 'i') + '/video/' + ref, kind: 'video', ref, parent_id: item.id, creator: item.ref || null, views: v.views, source_url: 'https://www.tiktok.com/@' + (item.ref || 'i') + '/video/' + ref }, t);
        added++;
      }
      setStatus(db, item.id, 'expanded', { detail: 'اتضاف ' + added + ' فيديو' }, deps);
      return 'expanded';
    }

    let buf = null;
    let creator = item.creator || null;
    let views = item.views == null ? null : item.views;
    if (item.kind === 'direct') {
      buf = await downloadBytes(item.source_url || item.line, deps);
    } else if (item.kind === 'video' || item.kind === 'short') {
      const target = item.kind === 'short' ? item.source_url : item.line;
      const page = await fetchTikTokPage(target, { fetchImpl: deps.fetchImpl });
      if (!page || page.error) throw Object.assign(new Error(page && page.error || 'fetch_failed'), { code: page && page.error === 'timeout' ? 'timeout' : 'fetch_failed' });
      const media = mediaOf(page.text);
      if (!media) {
        const blocked = pageBlocked(page.text);
        const attemptsCount = (item.attempts || 0) + 1;
        if (blocked && attemptsCount < RETRY_DELAYS_MS.length) {
          const wait = RETRY_DELAYS_MS[attemptsCount - 1];
          setStatus(db, item.id, 'waiting', { attempts: attemptsCount, next_try_at: now(deps) + wait, detail: 'تيك توك منع، محاولة تانية بعد ' + Math.round(wait / 60000) + ' دقيقة' }, deps);
          return 'waiting';
        }
        setStatus(db, item.id, blocked ? 'blocked' : 'failed', { attempts: attemptsCount, detail: blocked ? 'تيك توك منع' : 'الصفحة مش حاملة فيديو' }, deps);
        return blocked ? 'blocked' : 'failed';
      }
      creator = media.author || creator;
      if (media.views != null) views = media.views;
      buf = await downloadBytes(media.url, deps);
    } else {
      setStatus(db, item.id, 'failed', { detail: 'نوع مش معروف' }, deps);
      return 'failed';
    }

    const itemForCaption = Object.assign({}, item, { creator });
    const out = await publishBytes(db, itemForCaption, buf, deps);
    setStatus(db, item.id, out.status, { post_id: out.postId, media_id: out.mediaId, bytes: buf.length, creator, views }, deps);
    return out.status;
  } catch (e) {
    const code = (e && e.code) || 'error';
    const retriable = code === 'timeout' || code === 'fetch_failed' || code === 'upload_failed';
    const attemptsCount = (item.attempts || 0) + 1;
    if (retriable && attemptsCount < RETRY_DELAYS_MS.length) {
      setStatus(db, item.id, 'waiting', { attempts: attemptsCount, next_try_at: now(deps) + RETRY_DELAYS_MS[attemptsCount - 1], detail: code }, deps);
      return 'waiting';
    }
    setStatus(db, item.id, 'failed', { attempts: attemptsCount, detail: code }, deps);
    return 'failed';
  }
}

// الوظيفة في الخلفية: صف واحد في المرة، ومفيش اتنين بيشتغلوا على نفس الصف.
async function tick(db, deps) {
  const t = now(deps);
  db.run("UPDATE import_items SET status = 'queued' WHERE status = 'working' AND updated_at < ?", t - 10 * 60 * 1000);
  const item = db.get("SELECT * FROM import_items WHERE status IN ('queued','waiting') AND next_try_at <= ? ORDER BY id LIMIT 1", t);
  if (!item) return null;
  return processItem(db, item, deps);
}

function startWorker(db, deps, intervalMs) {
  let stopped = false;
  let running = false;
  const loop = async () => {
    if (stopped || running) return;
    running = true;
    try { await tick(db, deps); } catch (_) { /* الفشل متسجل على الصف نفسه */ } finally { running = false; }
  };
  const timer = setInterval(loop, intervalMs || 15000);
  if (timer.unref) timer.unref();
  loop();
  return { stop: () => { stopped = true; clearInterval(timer); } };
}

// ---------- المسارات ----------
const STATUS_LABELS = {
  queued: 'في الطابور', working: 'بيشتغل', waiting: 'مستني محاولة تانية', published: 'اتنشر',
  ready: 'جاهز للنشر', expanded: 'اتفرع لفيديوهات', blocked: 'تيك توك منع', failed: 'فشل',
  dup: 'متستورد قبل كده', bad_link: 'الرابط مش مفهوم', unpublished: 'متشال من الريلز', taken_down: 'اتمسح من التطبيق',
};

function mount(app, opts) {
  const db = opts.db;
  const gate = opts.gate;
  const base = opts.base;
  const deps = Object.assign({
    fetchImpl: globalThis.fetch,
    upload: videoHosts.upload,
    resolve: async (host) => (await dns.promises.lookup(host, { all: true })).map(a => a.address),
    owner: String(process.env.WASLA_IMPORT_USER || 'amr'),
    autoPublish: true,
  }, opts.deps || {});

  const fs = require('fs');
  const path = require('path');
  const PAGE = fs.readFileSync(path.join(__dirname, '..', 'public', 'import-page.html'), 'utf8');
  const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'import-page.js'), 'utf8');

  app.get(base + '/import', gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(PAGE.replace(/__BASE__/g, base));
  });
  app.get(base + '/import/ui.js', gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/javascript').send(UI);
  });

  const json = (res, body) => { res.setHeader('Cache-Control', 'no-store'); res.json(body); };

  app.post(base + '/import/links', gate, (req, res) => {
    const text = String((req.body && req.body.links) || '');
    if (!text.trim()) return res.status(400).json({ error: 'no_links' });
    const out = enqueue(db, text, { deps });
    json(res, { items: out });
  });

  app.get(base + '/import/items', gate, (req, res) => {
    const rows = db.all('SELECT * FROM import_items ORDER BY id DESC LIMIT 100');
    const media = db.all('SELECT id, tiktok_id, url, host, post_id, bytes FROM imported_media ORDER BY id DESC LIMIT 100');
    json(res, { items: rows.map(r => Object.assign({}, r, { label: STATUS_LABELS[r.status] || r.status })), media });
  });

  // رفع ملف من نفس الصندوق: نفس التحقق ونفس النشر، بس البايتات جاية من جهاز الأدمن.
  app.post(base + '/import/upload', gate, express.raw({ type: () => true, limit: '50mb' }), async (req, res) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length < 2048) return res.status(400).json({ error: 'bad_video' });
    if (!videoFormat.sniffVideo(buf)) return res.status(415).json({ error: 'bad_video' });
    const name = String((req.query && req.query.name) || 'upload.mp4').slice(0, 80);
    const id = insertItem(db, { line: name, kind: 'file', status: 'working' }, now(deps));
    const item = db.get('SELECT * FROM import_items WHERE id = ?', id);
    try {
      const out = await publishBytes(db, item, buf, deps);
      setStatus(db, id, out.status, { post_id: out.postId, media_id: out.mediaId, bytes: buf.length }, deps);
      json(res, { ok: true, id, status: out.status, post_id: out.postId });
    } catch (e) {
      setStatus(db, id, 'failed', { detail: (e && e.code) || 'error' }, deps);
      res.status(400).json({ error: (e && e.code) || 'error' });
    }
  });

  app.post(base + '/import/items/:id/retry', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    const item = db.get('SELECT * FROM import_items WHERE id = ?', id);
    if (!item) return res.status(404).json({ error: 'not_found' });
    if (item.status === 'published' || item.status === 'ready') return res.status(400).json({ error: 'already_done' });
    setStatus(db, id, 'queued', { attempts: 0, next_try_at: 0, detail: 'استكمال يدوي' }, deps);
    json(res, { ok: true, status: 'queued' });
  });

  app.post(base + '/import/items/:id/unpublish', gate, (req, res) => {
    const out = unpublish(db, Number(req.params.id) || 0, deps);
    if (!out.ok) return res.status(404).json(out);
    json(res, out);
  });

  app.post(base + '/import/items/:id/publish', gate, (req, res) => {
    const out = republish(db, Number(req.params.id) || 0, deps);
    if (!out.ok) return res.status(404).json(out);
    json(res, out);
  });

  app.post(base + '/import/items/:id/takedown', gate, (req, res) => {
    const out = takedown(db, Number(req.params.id) || 0, deps);
    if (!out.ok) return res.status(404).json(out);
    json(res, out);
  });

  return { tick: () => tick(db, deps), startWorker: (ms) => startWorker(db, deps, ms) };
}

module.exports = {
  init, enqueue, tick, processItem, startWorker, mount,
  publishBytes, unpublish, takedown, republish, downloadBytes, assertPublicHost, isPrivateAddress, classifyLink, fetchTikTokPage, mediaOf, listOf, pageBlocked,
  STATUS_LABELS, RETRY_DELAYS_MS, MAX_LINES, MAX_BYTES, TOP_N,
};
