// المحفظة المشتركة: رصيد واحد لكل حساب، دفتر واحد، وكل عملية بمعرّف فريد مايتدفعش مرتين.
import Database from 'better-sqlite3';
import W from '../src/wallet.js';

let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };

const db = new Database(':memory:');
db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT)');
db.exec("INSERT INTO users (id, username) VALUES (1, 'a'), (2, 'b')");
W.install(db);

// ١) أول كريديت بيدفع
let r = W.credit(db, 1, { game: 'bustan', reason: 'harvest', opId: 'h1', coins: 10, xp: 3 });
ok(r.paid === true && r.coins === 10 && r.xp === 3, 'الكريديت الأول بيدفع: ' + JSON.stringify(r));

// ٢) نفس العملية تاني مابتديش حاجة
r = W.credit(db, 1, { game: 'bustan', reason: 'harvest', opId: 'h1', coins: 10, xp: 3 });
ok(r.paid === false && r.coins === 10 && r.xp === 3, 'نفس العملية مرتين مابتدفعش تاني: ' + JSON.stringify(r));

// ٣) عملية تانية بتزيد
r = W.credit(db, 1, { game: 'bustan', reason: 'sell', opId: 's1', coins: 5 });
ok(r.paid === true && r.coins === 15, 'عملية جديدة بتزيد الرصيد: ' + JSON.stringify(r));

// ٤) حساب تاني رصيده لوحده، ونفس الـop_id مسموح ليه
r = W.credit(db, 2, { game: 'rlg', reason: 'win', opId: 'h1', coins: 7 });
ok(r.paid === true && r.coins === 7, 'نفس المعرّف لحساب تاني بيتدفع له: ' + JSON.stringify(r));

// ٥) الدفتر بيجمع للرصيد بالظبط
const sum = db.prepare('SELECT COALESCE(SUM(d_coins),0) c, COALESCE(SUM(d_xp),0) x FROM wallet_ledger WHERE user_id = 1').get();
const bal = W.balance(db, 1);
ok(sum.c === bal.coins && sum.x === bal.xp, 'الدفتر بيساوي الرصيد: ' + JSON.stringify({ sum, bal }));

// ٦) المستوى من النقط
ok(W.levelFor(0) === 1 && W.levelFor(30) === 2 && W.levelFor(89) === 2 && W.levelFor(90) === 3, 'المستوى بيتحسب من النقط صح');

// ٧) ترحيل أرصدة المزرعة القديمة مرة واحدة وبالقيمة نفسها
db.exec('CREATE TABLE farm_state (user_id INTEGER PRIMARY KEY, coins INTEGER, xp INTEGER)');
db.exec("INSERT INTO farm_state (user_id, coins, xp) VALUES (1, 130, 6), (2, 120, 0)");
const before1 = W.balance(db, 1), before2 = W.balance(db, 2);
const m1 = W.migrateFarm(db);
const after1 = W.balance(db, 1), after2 = W.balance(db, 2);
ok(m1.migrated === 2, 'الترحيل بيمشي على كل صفوف المزرعة: ' + JSON.stringify(m1));
ok(after1.coins === before1.coins + 130 && after1.xp === before1.xp + 6, 'رصيد المزرعة وصل زي ما هو: ' + JSON.stringify({ before1, after1 }));
ok(after2.coins === before2.coins + 120, 'رصيد التاني وصل زي ما هو: ' + JSON.stringify({ before2, after2 }));
const m2 = W.migrateFarm(db);
const again1 = W.balance(db, 1);
ok(m2.migrated === 0 && again1.coins === after1.coins, 'الترحيل التاني مابيدفعش تاني: ' + JSON.stringify({ m2, again1 }));

// ٨) الدفتر لسه بيساوي الرصيد بعد الترحيل
const s2 = db.prepare('SELECT COALESCE(SUM(d_coins),0) c FROM wallet_ledger WHERE user_id = 1').get();
ok(s2.c === again1.coins, 'الدفتر بيساوي الرصيد بعد الترحيل: ' + s2.c + ' = ' + again1.coins);

db.close();
console.log(fails ? 'FAILURES: ' + fails : 'wallet.test: all passed');
process.exit(fails ? 1 : 0);
