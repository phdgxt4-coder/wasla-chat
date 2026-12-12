'use strict';
const { createHash } = require('node:crypto');
const MAX_BANK = 15000;
const PLAYABLE_MIN = 150;
function install(db) {
  db.run(`CREATE TABLE IF NOT EXISTS million_questions (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    fingerprint TEXT UNIQUE,
    difficulty INTEGER NOT NULL,
    category TEXT NOT NULL
  )`);
  db.run('CREATE INDEX IF NOT EXISTS million_question_tier ON million_questions (difficulty, category)');
  db.run(`CREATE TABLE IF NOT EXISTS million_question_terms (
    term TEXT NOT NULL,
    question_id TEXT NOT NULL REFERENCES million_questions(id) ON DELETE CASCADE,
    PRIMARY KEY (term,question_id)
  ) WITHOUT ROWID`);
  db.run(`CREATE TABLE IF NOT EXISTS million_import_runs (
    id INTEGER PRIMARY KEY,
    added INTEGER NOT NULL,
    duplicate INTEGER NOT NULL,
    over_cap INTEGER NOT NULL,
    at INTEGER NOT NULL
  )`);
}
function parseBank(raw) {
  if (!Array.isArray(raw) || raw.length < 100 || raw.length > 200) throw Error('invalid_bank');
  const ids = new Set(), prompts = new Set(), counts = [0, 0, 0];
  const result = raw.map(q => {
    if (!q || typeof q.id !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(q.id) || ids.has(q.id) ||
        typeof q.prompt !== 'string' || !/\p{Script=Arabic}/u.test(q.prompt) || q.prompt.length > 220 || prompts.has(q.prompt) ||
        typeof q.category !== 'string' || !q.category || q.category.length > 32 || ![1, 2, 3].includes(q.difficulty) ||
        !Array.isArray(q.choices) || q.choices.length !== 4 || new Set(q.choices).size !== 4 ||
        q.choices.some(s => typeof s !== 'string' || !s.trim() || s.length > 90) ||
        !Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3 ||
        typeof q.source !== 'string' || q.source.length > 500 || !q.source.startsWith('https://')) throw Error('invalid_bank');
    ids.add(q.id); prompts.add(q.prompt); counts[q.difficulty - 1]++;
    const { id, prompt, category, difficulty, choices, answer, source } = q;
    return { id, prompt, category, difficulty, choices, answer, source };
  });
  return result;
}
function normalize(text) {
  return text.normalize('NFKC').replace(/[٠-٩۰-۹]/g, ch=>String(ch.charCodeAt(0) - (ch >= '۰' ? 0x6f0 : 0x660)))
    .replace(/[\p{M}ـ]/gu, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
const filler = new Set(['ما','هو','هي','من','اين','اي','كم','الذي','التي','في','على','عام','سنه','عن','ل','ال','اسم','ماهي','رقم','المدينه','المضيفه','دوره','الالعاب','الاولمبيه','الصيفيه','عاصمه','عنصر','الرمز','الكيميائي','العدد','الذري']);
function fingerprint(text) { return createHash('sha256').update(text).digest('hex'); }
function signature(text) {
  const norm=normalize(text);
  const tokens=new Set(norm.split(' ').filter(t=>!filler.has(t)));
  const trigrams=new Set(Array.from({length:Math.max(0,norm.length-2)},(_,i)=>norm.slice(i,i+3)));
  return { norm, tokens, trigrams, id: fingerprint(norm), nums: (norm.match(/\d+/g)||[]).join(' ') };
}
function similarity(a,b) {
  if (!a.size || !b.size) return 0;
  let overlap=0; for (const x of a) if (b.has(x)) overlap++;
  return overlap/(a.size+b.size-overlap);
}
function near(a,b) {
  if(a.norm===b.norm)return true;
  if(a.nums!==b.nums)return false;
  const words=similarity(a.tokens,b.tokens);
  return words>=.84 || (words>=.65 && similarity(a.trigrams,b.trigrams)>=.83);
}
function count(db) { return db.get('SELECT COUNT(*) AS n FROM million_questions').n; }
function ready(db) {
  return count(db) >= PLAYABLE_MIN && db.all('SELECT difficulty, COUNT(*) AS n FROM million_questions GROUP BY difficulty').filter(r=>r.n>=6).length === 3;
}
function selection(db) {
  return [1,2,3].flatMap(d=>db.all('SELECT payload FROM million_questions WHERE difficulty = ? ORDER BY random() LIMIT 40',d).map(r=>JSON.parse(r.payload)));
}
function statistics(db) {
  return {count:count(db), distribution:db.all('SELECT category,difficulty,COUNT(*) AS n FROM million_questions GROUP BY category,difficulty'),
    duplicate:db.get('SELECT COALESCE(SUM(duplicate),0) AS n FROM million_import_runs').n};
}
function importBank(db, raw) {
  let batch;
  try { batch = parseBank(raw); } catch (_) { return { code: 'invalid_bank' }; }
  return db.tx(()=>{
    const initial = count(db);
    if (initial >= MAX_BANK) return { code: 'bank_full' };
    let added=0, duplicate=0, overCap=0;
    for (const q of batch) {
      const s=signature(q.prompt);
      if (db.get('SELECT id FROM million_questions WHERE id = ? OR fingerprint = ?',q.id,s.id)) { duplicate++; continue; }
      const candidates = new Map();
      for(const word of s.tokens) {
        for(const item of db.all(`SELECT q.id, q.payload FROM million_question_terms t
          JOIN million_questions q ON q.id=t.question_id WHERE t.term = ?`,word)) candidates.set(item.id,item.payload);
      }
      if ([...candidates.values()].some(raw=>near(s,signature(JSON.parse(raw).prompt)))) { duplicate++; continue; }
      if(initial+added>=MAX_BANK){overCap++;continue;}
      db.run('INSERT INTO million_questions (id,payload,fingerprint,difficulty,category) VALUES (?,?,?,?,?)',q.id,JSON.stringify(q),s.id,q.difficulty,q.category);
      for(const word of s.tokens) db.run('INSERT INTO million_question_terms (term,question_id) VALUES (?,?)',word,q.id);
      added++;
    }
    db.run('INSERT INTO million_import_runs (added,duplicate,over_cap,at) VALUES (?,?,?,?)',added,duplicate,overCap,Date.now());
    return { added, duplicate, overCap, count:initial+added };
  });
}
module.exports = { install, parseBank, selection, ready, statistics, importBank, count, MAX_BANK, PLAYABLE_MIN };
