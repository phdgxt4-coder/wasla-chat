'use strict';
// One-off maintenance task for the demo media that ships with the app in music/.
// The seed in server.js copies each repo file to <UPLOAD_DIR>/<md5(filename)>.mus and adds a
// music_tracks row. This task audits what is on disk and in the database, writes a manifest,
// and (in purge mode) removes only files that nothing in the database points at.
//
// audit mode: never writes to the database, never deletes anything.
// purge mode: deletes a file only when it has zero references AND its source file is gone from
// the repo (otherwise the next deploy would seed it again).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// The server passes its own small wrapper (db.all/get/run); a raw better-sqlite3 handle is also accepted.
const qAll = (db, sql, ...a) => (typeof db.all === 'function' ? db.all(sql, ...a) : db.prepare(sql).all(...a));
const qRun = (db, sql, ...a) => (typeof db.run === 'function' ? db.run(sql, ...a) : db.prepare(sql).run(...a));

const AUDIO_EXT = new Set(['.mp3', '.m4a', '.ogg', '.oga', '.wav', '.aac', '.flac', '.opus', '.weba', '.webm', '.mka', '.mp2', '.mpga', '.3gp', '.amr', '.aif', '.aiff', '.wma', '.caf', '.ac3']);
const MANIFEST_NAME = 'demo-media-manifest.json';

function seededNames(musicDir) {
  const out = new Map(); // file name on disk -> repo source name
  let list = [];
  try { list = fs.readdirSync(musicDir); } catch (e) { return out; }
  for (const name of list) {
    if (!AUDIO_EXT.has(path.extname(name).toLowerCase())) continue;
    out.set(crypto.createHash('md5').update(name).digest('hex') + '.mus', name);
  }
  return out;
}

function columns(db, table) {
  try { return new Set(qAll(db, `PRAGMA table_info(${table})`).map(r => r.name)); } catch (e) { return new Set(); }
}

function sha256File(p) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(p, 'r');
  const buf = Buffer.allocUnsafe(1 << 20);
  try {
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      h.update(buf.subarray(0, n));
    }
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

// Every place this app can point at a file, by the app's own column names.
function references(db, track, fileName) {
  const refs = [];
  const postCols = columns(db, 'posts');
  if (postCols.has('music_track_id') && track && track.id) {
    for (const r of qAll(db, 'SELECT id, user_id, kind, created_at FROM posts WHERE music_track_id = ?', track.id)) {
      refs.push({ where: 'posts.music_track_id', post_id: r.id, user_id: r.user_id, kind: r.kind, created_at: r.created_at });
    }
  }
  const storyCols = columns(db, 'stories');
  if (storyCols.has('music_track_id') && track && track.id) {
    for (const r of qAll(db, 'SELECT id, user_id, created_at, expires_at FROM stories WHERE music_track_id = ?', track.id)) {
      refs.push({ where: 'stories.music_track_id', story_id: r.id, user_id: r.user_id, created_at: r.created_at, expires_at: r.expires_at, expired: r.expires_at < Date.now() });
    }
  }
  const simple = [
    ['posts', 'file'], ['post_photos', 'file'], ['messages', 'file'], ['message_photos', 'name'],
    ['stories', 'file'], ['stories', 'audio_file'], ['users', 'avatar'], ['users', 'cover'],
  ];
  for (const [table, col] of simple) {
    const cols = columns(db, table);
    if (!cols.has(col)) continue;
    try {
      const rows = qAll(db, `SELECT rowid AS rid FROM ${table} WHERE ${col} = ? LIMIT 5`, fileName);
      for (const r of rows) refs.push({ where: `${table}.${col}`, rowid: r.rid });
    } catch (e) { refs.push({ where: `${table}.${col}`, error: e.message }); }
  }
  return refs;
}

function run({ db, dataDir, uploadDir, musicDir, mode, log }) {
  const say = typeof log === 'function' ? log : (m, x) => console.log(m, x === undefined ? '' : x);
  const names = seededNames(musicDir || path.join(__dirname, '..', 'music'));
  const manifest = { at: new Date().toISOString(), mode, musicDir: musicDir || path.join(__dirname, '..', 'music'), dataDir, uploadDir, seededInRepo: names.size, files: [], totals: {} };
  const tracks = qAll(db, 'SELECT * FROM music_tracks');
  const byFile = new Map(tracks.map(t => [t.file, t]));
  const seen = new Set();
  const candidates = [];

  for (const [fileName, sourceName] of names) {
    const track = byFile.get(fileName) || null;
    seen.add(fileName);
    candidates.push({ fileName, sourceName, track, source: 'repo-seed' });
  }
  // Files that look seeded but whose source is gone from the repo, and tracks marked from_repo.
  for (const t of tracks) {
    if (seen.has(t.file)) continue;
    if (t.from_repo === 1) candidates.push({ fileName: t.file, sourceName: null, track: t, source: 'db-from_repo' });
  }

  let bytesTotal = 0, bytesReferenced = 0, deleted = 0, bytesDeleted = 0, kept = 0;
  for (const c of candidates) {
    const p = path.join(uploadDir, c.fileName);
    const exists = fs.existsSync(p);
    const size = exists ? fs.statSync(p).size : 0;
    const refs = references(db, c.track, c.fileName);
    const referenced = refs.length > 0;
    const inRepo = !!c.sourceName;
    const entry = {
      file: c.fileName,
      source: c.sourceName,
      track_id: c.track ? c.track.id : null,
      title: c.track ? c.track.title : null,
      artist: c.track ? c.track.artist : null,
      from_repo: c.track ? c.track.from_repo : null,
      exists,
      size,
      sha256: exists ? sha256File(p) : null,
      referenced,
      references: refs,
      repo_source_present: inRepo,
      action: 'keep',
      reason: referenced ? 'referenced' : (inRepo ? 'still in the repo, a deploy would seed it again' : (exists ? 'unreferenced' : 'already gone')),
    };
    bytesTotal += size;
    if (referenced) bytesReferenced += size;

    if (mode === 'purge' && exists && !referenced && !inRepo) {
      try {
        fs.unlinkSync(p);
        if (c.track) qRun(db, 'DELETE FROM music_tracks WHERE id = ?', c.track.id);
        entry.action = 'deleted';
        deleted++;
        bytesDeleted += size;
      } catch (e) {
        entry.action = 'keep';
        entry.reason = 'delete failed: ' + e.message;
      }
    }
    if (entry.action !== 'deleted') kept++;
    manifest.files.push(entry);
    const refNote = refs.length ? ' [' + refs.map(r => r.where + (r.post_id ? '#' + r.post_id : r.story_id ? '#' + r.story_id : r.rowid ? '#' + r.rowid : '')).join(',') + ']' : '';
    say(`demo-media ${mode}: ${entry.action} ${entry.file} ${size}B refs=${refs.length}${refNote}${entry.reason ? ' (' + entry.reason + ')' : ''}`);
  }

  manifest.totals = {
    candidates: candidates.length,
    deleted,
    bytesDeleted,
    kept,
    bytesTotal,
    bytesReferenced,
    freeBefore: freeBytes(uploadDir),
    freeAfter: freeBytes(uploadDir),
  };
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, MANIFEST_NAME), JSON.stringify(manifest, null, 2));
  } catch (e) { say('demo-media manifest write failed', e.message); }
  say('demo-media summary ' + JSON.stringify(manifest.totals));
  // The manifest also goes to the logs in base64 chunks so it can be kept outside the volume.
  const packed = Buffer.from(JSON.stringify(manifest)).toString('base64');
  const CHUNK = 3000;
  const parts = Math.ceil(packed.length / CHUNK);
  for (let i = 0; i < parts; i++) say(`demo-media manifest ${i + 1}/${parts} ${packed.slice(i * CHUNK, (i + 1) * CHUNK)}`);
  return manifest;
}

function freeBytes(dir) {
  try { const st = fs.statfsSync(dir); return st.bavail * st.bsize; } catch (e) { return null; }
}

module.exports = { run, seededNames };
