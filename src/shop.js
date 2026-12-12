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
];

const byId = (id) => CATALOG.find((i) => i.id === String(id || '')) || null;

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
    updated_at INTEGER NOT NULL
  )`);
}

function stateOf(db, userId) {
  const w = wallet.balance(db, userId);
  const owned = new Set(db.all('SELECT item_id FROM shop_owned WHERE user_id = ?', userId).map((r) => r.item_id));
  const eq = db.get('SELECT frame, chat_bg FROM shop_equipped WHERE user_id = ?', userId) || { frame: null, chat_bg: null };
  return {
    coins: w.coins,
    level: w.level,
    equipped: { frame: eq.frame || null, chatbg: eq.chat_bg || null },
    items: CATALOG.map((i) => ({
      id: i.id,
      kind: i.kind,
      name: i.name,
      desc: i.desc,
      price: i.price,
      owned: owned.has(i.id),
      equipped: (i.kind === 'frame' ? eq.frame : eq.chat_bg) === i.id,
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
      db.run('INSERT INTO shop_equipped (user_id, frame, chat_bg, updated_at) VALUES (?, NULL, NULL, ?) ON CONFLICT(user_id) DO UPDATE SET frame = NULL, chat_bg = NULL, updated_at = excluded.updated_at', req.me.id, Date.now());
      return res.json({ ok: true, ...stateOf(db, req.me.id) });
    }
    const item = byId(id);
    if (!item) return res.status(400).json({ ok: false, error: 'bad_item' });
    const owned = db.get('SELECT 1 ok FROM shop_owned WHERE user_id = ? AND item_id = ?', req.me.id, item.id);
    if (!owned) return res.status(403).json({ ok: false, error: 'not_owned' });
    const col = item.kind === 'frame' ? 'frame' : 'chat_bg';
    db.run(
      `INSERT INTO shop_equipped (user_id, frame, chat_bg, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET ${col} = excluded.${col}, updated_at = excluded.updated_at`,
      req.me.id,
      item.kind === 'frame' ? item.id : null,
      item.kind === 'chatbg' ? item.id : null,
      Date.now()
    );
    res.json({ ok: true, ...stateOf(db, req.me.id) });
  });

  return { mounted: true, CATALOG };
}

module.exports = { mount, install, CATALOG, stateOf };
