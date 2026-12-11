// التحدي الأونلاين: غرفة، كود، جاهزية، بداية، نقط، نتيجة، ومكافأة بسقف يومي.
// Online challenge: room, code, ready, start, scoring, result, and the capped daily reward.
import { newDb, user, game, rules, ok, eq, done } from './lib.mjs';

const T = 1765400000000;
let clock = T;
rules.setClock(() => clock);
const tick = (ms) => { clock += ms; rules.setClock(() => clock); };

const { db } = newDb();
const g = game(db);
const ch = g.challenge;
const A = user(db, 'Alex_42', 'Alex_42');
const B = user(db, 'Sam-7', 'Sam-7');

function sock(name) {
  const s = { name, out: [] };
  s.send = (str) => { try { s.out.push(JSON.parse(str)); } catch (e) { /* ignore */ } };
  s.last = (type) => [...s.out].reverse().find((m) => m.type === type) || null;
  s.clear = () => { s.out = []; };
  return s;
}
const sa = sock('A'); const sb = sock('B');
const send = (s, me, type, extra) => ch.handle(s, me, Object.assign({ type: 'bustan:' + type }, extra || {}));

console.log('== الغرفة والكود ==');
{
  send(sa, A, 'create');
  const room = sa.last('bustan:room');
  ok(!!room, 'الغرفة اتعملت');
  const code = room.room.code;
  eq(code.length, 4, 'الكود ٤ حروف');
  ok(/^[A-HJ-NP-Z2-9]+$/.test(code), 'الكود من الأبجدية اللي مفيهاش 0/O/1/I', code);
  eq(room.room.players.length, 1, 'مقعد واحد');
  eq(room.room.hostId, A.id, 'اللي عمل الغرفة هو المضيف');

  send(sb, B, 'join', { code: 'ZZZZ' });
  eq(sb.last('bustan:err').code, 'no_room', 'كود غلط بيترفض');

  send(sb, B, 'join', { code });
  const r2 = sb.last('bustan:room');
  eq(r2.room.players.length, 2, 'اللاعب التاني دخل');
  eq(r2.room.canStart, false, 'مش هيبدأ قبل الجاهزية');
  eq(sa.last('bustan:room').room.players.length, 2, 'المضيف شاف اللاعب التاني');

  send(sb, B, 'start');
  eq(sb.last('bustan:err').code, 'host_only', 'غير المضيف مايبدأش');
  send(sa, A, 'start');
  eq(sa.last('bustan:err').code, 'need_ready', 'البداية محتاجة جاهزية الاتنين');
  send(sa, A, 'ready', { ready: true });
  send(sb, B, 'ready', { ready: true });
  eq(sa.last('bustan:room').room.canStart, true, 'لما الاتنين جاهزين البداية متاحة');
}

console.log('\n== القوة المتساوية ==');
let ma, mb, matchId;
{
  send(sa, A, 'start');
  ma = sa.last('bustan:match').match;
  mb = sb.last('bustan:match').match;
  ok(!!ma && !!mb, 'الاتنين استلموا حالة الماتش');
  matchId = ma.id;
  eq(ma.plot, 16, 'الملعب ٤×٤ للاتنين');
  eq(mb.plot, 16, 'ونفس الحجم للتاني');
  eq(ma.seeds, mb.seeds, 'نفس حزام البذور وأوقات النضج والقيم');
  eq(ma.seeds.map((s) => s.growMs), [8000, 14000, 20000], 'أوقات النضج ٨ و١٤ و٢٠ ثانية');
  eq(ma.me.orders, mb.me.orders, 'نفس الطلبات ونفس القيم');
  eq(ma.me.tiles.map((t) => t.c), mb.me.tiles.map((t) => t.c), 'نفس البلاطات الفاضية');
  eq(ma.endsAt - ma.startedAt, 180000, 'الماتش ٣ دقايق');
  eq(ma.startedAt, mb.startedAt, 'نفس وقت البداية للاتنين');
  eq(ma.me.id !== mb.me.id, true, 'الهويات مختلفة بس القواعد واحدة');
}

console.log('\n== الحكم على السيرفر ==');
{
  send(sa, A, 'act', { op: 'harvest', tile: 0, op_id: 'act-0000001' });
  eq(sa.last('bustan:err').code, 'tile_empty', 'حصاد بلاطة فاضية بيترفض');
  send(sa, A, 'act', { op: 'plant', tile: 0, crop: 'wheat', op_id: 'act-0000002' });
  eq(sa.last('bustan:match').match.me.tiles[0].c, 'wheat', 'الزرع اتقبل');
  send(sa, A, 'act', { op: 'harvest', tile: 0, op_id: 'act-0000003' });
  eq(sa.last('bustan:err').code, 'tile_growing', 'الحصاد قبل النضج بيترفض (الساعة ساعة السيرفر)');
  // نفس الزرع بمفتاح متكرر مابيتنفذش تاني
  const seedsBefore = sa.last('bustan:match').match.me.seeds.wheat;
  send(sa, A, 'act', { op: 'plant', tile: 1, crop: 'wheat', op_id: 'act-0000002' });
  eq(sa.last('bustan:match').match.me.seeds.wheat, seedsBefore, 'نفس op_id مابياخدش بذرة تانية');
  tick(8100);
  send(sa, A, 'act', { op: 'harvest', tile: 0, op_id: 'act-0000004' });
  const afterHarvest = sa.last('bustan:match').match;
  eq(afterHarvest.me.tiles[0].c, null, 'البلاطة اتفرغت');
  ok(afterHarvest.me.basket.wheat + afterHarvest.me.score > 0, 'الحصاد حط وحدتين في السلة أو سلّم طلب على طول');
  // نكمّل الطلب اللي محتاج قمح: بنزرع ونحصد لحد ما الطلب يتسلّم، والسيرفر هو اللي بيحسب.
  const need = afterHarvest.me.orders[0];
  let guard = 0;
  while (guard++ < 5 && sa.last('bustan:match').match.me.score === 0) {
    const st = sa.last('bustan:match').match;
    const free = st.me.tiles.filter((t) => !t.c).slice(0, 5);
    for (const t of free) send(sa, A, 'act', { op: 'plant', tile: t.i, crop: need.item, op_id: 'fill' + guard + '-' + t.i + '0000' });
    tick(21000);
    for (const t of free) send(sa, A, 'act', { op: 'harvest', tile: t.i, op_id: 'pick' + guard + '-' + t.i + '0000' });
  }
  const scored = sa.last('bustan:match').match;
  ok(scored.me.score > 0, 'الطلبات بتتسلّم والنقط بتزيد', JSON.stringify({ score: scored.me.score, need }));
  eq(scored.me.orders.length, 3, 'دولاب الطلبات فضل ٣');
  // ساعة الجهاز مالهاش دعوة: السيرفر هو اللي قرر النضج، والوقت اللي راجع هو وقته هو.
  eq(afterHarvest.now, T + 8100, 'الوقت اللي راجع من السيرفر هو وقت السيرفر');
  eq(sa.last('bustan:match').match.endsIn > 0, true, 'باقي وقت الماتش محسوب على ساعة السيرفر');
}

console.log('\n== النتيجة والمكافأة ==');
{
  tick(181000);
  send(sa, A, 'ping');
  const doneMsg = sa.last('bustan:match');
  eq(doneMsg.match.status, 'done', 'الماتش خلص على أول قراءة بعد النهاية (مفيش مؤقت)');
  ok(!!doneMsg.match.result, 'النتيجة اتحسبت');
  const res = doneMsg.match.result;
  eq(res.players.length, 2, 'النتيجة فيها اللاعبين');
  eq(res.winnerId, A.id, 'اللي نقط أكتر كسب');
  const rows = db.all('SELECT * FROM farm_match WHERE match_id = ?', matchId);
  eq(rows.length, 2, 'صف نتيجة لكل لاعب');
  eq(rows.find((r) => r.user_id === A.id).place, 1, 'الأول مركزه ١');
  eq(rows.find((r) => r.user_id === B.id).place, 2, 'التاني مركزه ٢');
  eq(rows.find((r) => r.user_id === A.id).reward_coins, 120, 'مكافأة الفوز ١٢٠');
  eq(rows.find((r) => r.user_id === B.id).reward_coins, 50, 'مكافأة الخسارة ٥٠');

  // الماتش مابيكتبش في مزرعة حد: مفيش صف مزرعة اتغيّر.
  eq(db.get('SELECT COUNT(*) n FROM farm_state').n, 0, 'الماتش مالمسش أي صف مزرعة');

  // المطالبة
  const cA = { id: A.id, username: A.username, name: A.name };
  const cB = { id: B.id, username: B.username, name: B.name };
  const first = g.actions.claimMatch(cA, { match_id: matchId, op_id: 'claim-000001' });
  eq(first.coins, 120, 'المطالبة صرفت ١٢٠');
  eq(first.farm.coins, 240, 'الرصيد ١٢٠ إنشاء + ١٢٠ مكافأة = ٢٤٠');
  eq(first.xp, 15, 'و١٥ نقطة XP');
  const again = g.actions.claimMatch(cA, { match_id: matchId, op_id: 'claim-000002' });
  eq(again.already, true, 'المطالبة التانية already');
  eq(db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ? AND idempotency_key = ?', A.id, 'match:' + matchId).n, 1, 'صف سجل واحد بس للمكافأة');
  const bClaim = g.actions.claimMatch(cB, { match_id: matchId, op_id: 'claim-000003' });
  eq(bClaim.coins, 50, 'الخسران خد ٥٠');
  // السقف اليومي: ٢٥٠ عملة في اليوم. اللاعب A خد ١٢٠، فماتش تاني بـ١٢٠ يخليه ٢٤٠، وتالت يتقص.
  eq(db.get('SELECT SUM(delta_coins) s FROM farm_ledger WHERE user_id = ? AND reason LIKE ?', A.id, 'challenge_%').s, 120, 'مجموع مكافآت اليوم ١٢٠');
}

console.log('\n== الرجوع للغرفة ==');
{
  ch.leaveRoom(sa, A.id, 'closed');
  send(sb, B, 'ping');
  ok(!!sb.last('bustan:match'), 'التاني لسه بيشوف الماتش بعد ما الأول قطع');
  send(sa, A, 'join', { code: sa.last('bustan:room') ? sa.last('bustan:room').room.code : '' });
  const back = sa.last('bustan:match');
  ok(back && back.match.id === matchId, 'اللي رجع بيلاقي نفس الماتش');
}

console.log('\n== السقف اليومي ==');
{
  // ماتش تاني بـ١٢٠، وبعده ماتش تالت بـ١٢٠: التالت لازم يتقص عند السقف.
  const C = user(db, 'cap1', 'cap1');
  const D = user(db, 'cap2', 'cap2');
  for (let i = 0; i < 2; i++) {
    const room = ch.registry.create({ userId: C.id, username: C.username, name: C.name, ws: sock('c') });
    ch.registry.join(room.room.code, { userId: D.id, username: D.username, name: D.name, ws: sock('d') });
    const m = ch.startMatch(room.room, clock);
    m.players[0].score = 30; m.players[1].score = 10; // C بيكسب الماتش
    tick(181000);
    ch.finalize(m, clock);
    const r = g.actions.claimMatch({ id: C.id, username: C.username, name: C.name }, { match_id: m.id, op_id: 'capop' + i + '0000' });
    if (i === 0) eq(r.coins, 120, 'أول ماتش: ١٢٠ كاملة');
    if (i === 1) { eq(r.coins, 120, 'تاني ماتش: ١٢٠ كاملة (٢٤٠ أقل من السقف)'); }
  }
  const room = ch.registry.create({ userId: C.id, username: C.username, name: C.name, ws: sock('c3') });
  ch.registry.join(room.room.code, { userId: D.id, username: D.username, name: D.name, ws: sock('d3') });
  const m3 = ch.startMatch(room.room, clock);
  m3.players[0].score = 40; m3.players[1].score = 5;
  tick(181000);
  ch.finalize(m3, clock);
  const third = g.actions.claimMatch({ id: C.id, username: C.username, name: C.name }, { match_id: m3.id, op_id: 'capop9000' });
  eq(third.coins, 10, 'تالت ماتش: ١٠ بس (السقف ٢٥٠ في اليوم)');
  eq(third.capped, true, 'المكافأة اتقصت وده ظاهر في الرد');
  const sum = db.get('SELECT SUM(delta_coins) s FROM farm_ledger WHERE user_id = ? AND reason LIKE ?', C.id, 'challenge_%').s;
  eq(sum, 250, 'مجموع مكافآت التحدي في اليوم ٢٥٠ بالظبط');
}

done('online.test');
