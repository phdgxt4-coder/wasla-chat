'use strict';
// متجر العملات: الحاجة الوحيدة اللي بتتصرف عليها العملات اللي بتتكسب من الألعاب.
// كل حاجة هنا شكل بس: إطار للبروفايل أو خلفية شات. مفيش فلوس حقيقية، ومفيش أي ميزة لعب
// بتتأثر، فمفيش تفوق بين لاعب ولاعب.
const wallet = require('./wallet');

const CATALOG = [
  {
    id: 'frame-gold',
    kind: 'frame',
    name: 'إطار ذهبي',
    desc: 'حلقة ذهبية حوالين صورتك في البروفايل والشات',
    price: 300,
  },
  {
    id: 'frame-neon',
    kind: 'frame',
    name: 'إطار نيون',
    desc: 'حلقة نيون بتلمع حوالين صورتك',
    price: 600,
  },
  {
    id: 'bg-stars',
    kind: 'chatbg',
    name: 'خلفية نجوم',
    desc: 'خلفية شات بنجوم، بتظهر في كل محادثاتك اللي مش حاطط لها خلفية',
    price: 600,
  },
  // شارات: رمز صغير جنب الاسم في المحادثة والبروفايل. شكل بس، مش ميزة لعب.
  {
    id: 'badge-star',
    kind: 'badge',
    name: 'شارة نجمة',
    desc: 'نجمة ذهبية جنب اسمك',
    price: 450,
    glyph: '★',
    minLevel: 1,
  },
  {
    id: 'badge-fire',
    kind: 'badge',
    name: 'شارة لهب',
    desc: 'لهب جنب اسمك — للمستوى ٣ وأعلى',
    price: 900,
    glyph: '🔥',
    minLevel: 3,
  },
  {
    id: 'badge-crown',
    kind: 'badge',
    name: 'شارة تاج',
    desc: 'تاج جنب اسمك — للمستوى ٥ وأعلى',
    price: 1500,
    glyph: '👑',
    minLevel: 5,
  },
  // ألقاب: بتظهر تحت الاسم في البروفايل. لقب الإدارة دايمًا بيكسب لو موجود.
  {
    id: 'title-nile',
    kind: 'title',
    name: 'لقب ابن النيل',
    desc: 'لقب تحت اسمك في البروفايل',
    price: 700,
    label: 'ابن النيل',
    tone: 'teal',
    minLevel: 2,
  },
  {
    id: 'title-night',
    kind: 'title',
    name: 'لقب فارس الليل',
    desc: 'لقب تحت اسمك في البروفايل',
    price: 1200,
    label: 'فارس الليل',
    tone: 'gold',
    minLevel: 4,
  },
];

// كل نوع غرض بيتخزن في عمود واحد في shop_equipped.
const COLUMN = { frame: 'frame', chatbg: 'chat_bg', badge: 'badge', title: 'stitle' };

const byId = (id) => CATALOG.find((i) => i.id === String(id || '')) || null;

// اللي حد لابسه دلوقتي، بشكل جاهز للعرض: شارة (رمز) ولقب ({label, tone}).
// دي بتتقرا في البروفايل والمحادثة، ومش بتلمس عمود users.title بتاع الإدارة.
function decor(db, userId) {
  const id = Number(userId) || 0;
  if (!id) return { badge: null, title: null };
  let eq = null;
  try { eq = db.get('SELECT badge, stitle FROM shop_equipped WHERE user_id = ?', id); } catch (e) { return { badge: null, title: null }; }
  if (!eq) return { badge: null, title: null };
  const b = eq.badge ? byId(eq.badge) : null;
  const t = eq.stitle ? byId(eq.stitle) : null;
  return {
    badge: b && b.glyph ? b.glyph : null,
    title: t && t.label ? { id: t.id, label: t.label, tone: t.tone || 'gold' } : null,
  };
}

// نفس الحاجة لكذا حساب مرة واحدة (قايمة المحادثات) بكويري واحد.
function decorMap(db, userIds) {
  const ids = [...new Set((userIds || []).map(Number).filter((n) => n > 0))];
  const out = new Map();
  if (!ids.length) return out;
  const marks = ids.map(() => '?').join(',');
  let rows = [];
  try {
    rows = db.all(`SELECT user_id, badge, stitle FROM shop_equipped WHERE user_id IN (${marks})`, ...ids);
  } catch (e) { return out; }
  for (const r of rows) {
    const b = r.badge ? byId(r.badge) : null;
    const t = r.stitle ? byId(r.stitle) : null;
    out.set(Number(r.user_id), {
      badge: b && b.glyph ? b.glyph : null,
      title: t && t.label ? { id: t.id, label: t.label, tone: t.tone || 'gold' } : null,
    });
  }
  return out;
}

function install(db) {
  db.run(`CREATE TABLE IF NOT EXISTS shop_owned (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    bought_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, item_id)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS shop_equipped (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    frame TEXT,
    chat_bg TEXT,
    badge TEXT,
    stitle TEXT,
    updated_at INTEGER NOT NULL
  )`);
  // قاعدة قديمة اتعملت قبل الشارات والألقاب: نزوّد الأعمدة بدل ما نعيد بناء الجدول.
  for (const col of ['badge', 'stitle']) {
    try { db.run(`ALTER TABLE shop_equipped ADD COLUMN ${col} TEXT`); } catch (e) { /* العمود موجود */ }
  }
}

function stateOf(db, userId) {
  const w = wallet.balance(db, userId);
  const owned = new Set(db.all('SELECT item_id FROM shop_owned WHERE user_id = ?', userId).map((r) => r.item_id));
  const eq = db.get('SELECT frame, chat_bg, badge, stitle FROM shop_equipped WHERE user_id = ?', userId)
    || { frame: null, chat_bg: null, badge: null, stitle: null };
  const lv = w.level;
  return {
    coins: w.coins,
    level: lv,
    equipped: {
      frame: eq.frame || null,
      chatbg: eq.chat_bg || null,
      badge: eq.badge || null,
      title: eq.stitle || null,
    },
    items: CATALOG.map((i) => ({
      id: i.id,
      kind: i.kind,
      name: i.name,
      desc: i.desc,
      price: i.price,
      glyph: i.glyph || null,
      minLevel: i.minLevel || 1,
      locked: lv < (i.minLevel || 1),
      owned: owned.has(i.id),
      equipped: (COLUMN[i.kind] ? eq[COLUMN[i.kind]] : null) === i.id,
    })),
  };
}

function mount(app, { db, requireUser }) {
  install(db);
  // جداول المحفظة بتتعمل من وحدات الألعاب؛ بنحاول هنا كمان لو الوحدة اتنادت لوحدها في الاختبارات.
  try { wallet.install(db); } catch (e) { /* موجودة بالفعل أو الغلاف مش بيدعم exec */ }

  // اللي الواجهة بتحتاجه عشان ترسم المتجر: الأغراض وأسعارها، اللي معاك، واللي لابسه.
  app.get('/api/shop', requireUser, (req, res) => {
    res.json({ ok: true, ...stateOf(db, req.me.id) });
  });

  // الشراء: خصم واحد بس لكل غرض لكل حساب (op_id ثابت)، فمستحيل يتخصم مرتين.
  app.post('/api/shop/buy', requireUser, (req, res) => {
    const item = byId(req.body && req.body.id);
    if (!item) return res.status(400).json({ ok: false, error: 'bad_item' });
    const lv = wallet.balance(db, req.me.id).level;
    if (lv < (item.minLevel || 1)) return res.status(403).json({ ok: false, error: 'level_locked', needLevel: item.minLevel, ...stateOf(db, req.me.id) });
    const already = db.get('SELECT 1 ok FROM shop_owned WHERE user_id = ? AND item_id = ?', req.me.id, item.id);
    if (already) return res.status(409).json({ ok: false, error: 'already_owned', ...stateOf(db, req.me.id) });
    const paid = wallet.spend(db, req.me.id, {
      game: 'shop',
      reason: 'buy:' + item.id,
      opId: 'shop:' + item.id,
      coins: item.price,
    });
    if (!paid || paid.ok !== true) {
      const code = paid && paid.error === 'insufficient' ? 'insufficient' : 'duplicate';
      return res.status(code === 'insufficient' ? 400 : 409).json({ ok: false, error: code, coins: paid && paid.coins, level: paid && paid.level });
    }
    db.run('INSERT OR IGNORE INTO shop_owned (user_id, item_id, bought_at) VALUES (?, ?, ?)', req.me.id, item.id, Date.now());
    res.json({ ok: true, ...stateOf(db, req.me.id) });
  });

  // اللبس: لازم تكون شاري الغرض. id فاضي أو null معناها شيل اللي لابسه من النوع ده.
  app.post('/api/shop/equip', requireUser, (req, res) => {
    const id = req.body && req.body.id ? String(req.body.id) : '';
    if (!id) {
      db.run('INSERT INTO shop_equipped (user_id, frame, chat_bg, badge, stitle, updated_at) VALUES (?, NULL, NULL, NULL, NULL, ?) ON CONFLICT(user_id) DO UPDATE SET frame = NULL, chat_bg = NULL, badge = NULL, stitle = NULL, updated_at = excluded.updated_at', req.me.id, Date.now());
      return res.json({ ok: true, ...stateOf(db, req.me.id) });
    }
    const item = byId(id);
    if (!item) return res.status(400).json({ ok: false, error: 'bad_item' });
    const owned = db.get('SELECT 1 ok FROM shop_owned WHERE user_id = ? AND item_id = ?', req.me.id, item.id);
    if (!owned) return res.status(403).json({ ok: false, error: 'not_owned' });
    const col = COLUMN[item.kind];
    if (!col) return res.status(400).json({ ok: false, error: 'bad_item' });
    // كل نوع غرض بياخد عموده، وغيره بيفضل زي ما هو، فمثلاً الإطار مش بيتشال لما تلبس شارة.
    db.run(
      `INSERT INTO shop_equipped (user_id, ${col}, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET ${col} = excluded.${col}, updated_at = excluded.updated_at`,
      req.me.id,
      item.id,
      Date.now()
    );
    res.json({ ok: true, ...stateOf(db, req.me.id) });
  });

  return { mounted: true, CATALOG };
}

module.exports = { mount, install, CATALOG, stateOf, decor, decorMap };
