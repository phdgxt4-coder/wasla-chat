// Upload spreading across Cloudinary accounts: pair per account, round robin, quota fallback,
// and a slice of each account kept for normal members.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

let failures = 0;
function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}

process.env.CLOUDINARY_ACCOUNTS = JSON.stringify([
  { cloud: 'acc1', preset: 'wasla_app' },
  { cloud: 'acc2', preset: 'wasla-app' },
  { cloud: 'acc3', preset: 'wasla_app' },
]);
process.env.CLOUDINARY_ACCOUNT_CAP_BYTES = '1000';
process.env.CLOUDINARY_RESERVE_PERCENT = '10';

const hosts = require('../src/video-hosts/index.js');
const cloudinary = require('../src/video-hosts/cloudinary.js');

const raw = new Database(':memory:');
const db = {
  exec: (sql) => raw.exec(sql),
  run: (sql, ...p) => raw.prepare(sql).run(...p),
  get: (sql, ...p) => raw.prepare(sql).get(...p),
  all: (sql, ...p) => raw.prepare(sql).all(...p),
};

// stub the network: every upload reports the cloud it landed on, unless that cloud is set to fail
const calls = [];
let failNext = null; // { cloud, status, message }
global.fetch = async (url, opts) => {
  const cloud = String(url).split('/v1_1/')[1].split('/')[0];
  calls.push({ cloud, preset: opts.body.get('upload_preset') });
  if (failNext && failNext.cloud === cloud) {
    const body = { error: { message: failNext.message } };
    const f = failNext;
    failNext = null;
    return { ok: false, status: f.status, text: async () => JSON.stringify(body) };
  }
  return { ok: true, status: 200, text: async () => JSON.stringify({ secure_url: `https://res.cloudinary.com/${cloud}/video/upload/v1/x.mp4`, bytes: 100, public_id: 'x' }) };
};

// --- accounts are stored as a cloud + preset pair ---
const list = hosts.accounts();
ok(list.length === 3, 'the three accounts are read from the environment');
ok(list[1].cloud === 'acc2' && list[1].preset === 'wasla-app', 'each account keeps its own preset name');

hosts.init(db);
ok(hosts.rows().length === 3, 'the accounts are stored in the database');

// --- uploads spread evenly ---
const buf = Buffer.from('fake video bytes');
const a1 = await hosts.upload(buf, {});
const a2 = await hosts.upload(buf, {});
const a3 = await hosts.upload(buf, {});
const a4 = await hosts.upload(buf, {});
ok([a1.account, a2.account, a3.account].sort().join(',') === 'acc1,acc2,acc3', 'three uploads land on three different accounts');
ok(a4.account === a1.account, 'the fourth upload goes back to the first account');
const presets = calls.slice(0, 3).map(c => c.cloud + '=' + c.preset).sort().join(',');
ok(presets === 'acc1=wasla_app,acc2=wasla-app,acc3=wasla_app', 'each upload uses that account\'s own preset');

// --- a quota failure moves to the next account and rests the full one ---
const before = hosts.rows().find(r => r.name === 'acc2').used_bytes;
failNext = { cloud: 'acc2', status: 400, message: 'Upload denied: quota exceeded' };
const a5 = await hosts.upload(buf, {});
ok(a5.account !== 'acc2', 'a full account is skipped and the upload lands somewhere else');
const acc2 = hosts.rows().find(r => r.name === 'acc2');
ok(acc2.blocked_until > Date.now(), 'the full account is rested until its quota renews');
ok(acc2.used_bytes === before, 'nothing is counted against the full account');
ok(!hosts.candidates(false).some(r => r.name === 'acc2'), 'the rested account is out of the rotation');

// --- a normal error does not rest the account, it just tries the next one ---
failNext = { cloud: 'acc3', status: 500, message: 'boom' };
const a6 = await hosts.upload(buf, {});
ok(a6.account === 'acc1', 'a broken account is skipped for this upload only');
ok(hosts.rows().find(r => r.name === 'acc3').blocked_until === 0, 'a broken account is not rested');

// --- the reserve: bulk import stops at 90% of each account, members can still use the rest ---
for (let i = 0; i < 40; i++) { try { await hosts.upload(buf, { reserve: true }); } catch (_) {} }
const rowsNow = hosts.rows();
ok(rowsNow.filter(r => r.name !== 'acc2').every(r => r.used_bytes >= 900), 'bulk import fills each account up to the 90% line');
ok(rowsNow.filter(r => r.name !== 'acc2').every(r => r.used_bytes <= 900), 'bulk import never crosses the line kept for members');
let threw = false;
try { await hosts.upload(buf, { reserve: true }); } catch (e) { threw = e.code === 'all_video_hosts_failed'; }
ok(threw, 'bulk import fails cleanly once every account reached its reserve line');
const memberUp = await hosts.upload(buf, {});
ok(!!memberUp.account, 'a normal member upload still goes through on the space left for them');
ok(memberUp.account !== 'acc2', 'the rested account stays out even for members');

// --- a new account is picked up on the next sync ---
process.env.CLOUDINARY_ACCOUNTS = JSON.stringify([
  { cloud: 'acc1', preset: 'wasla_app' },
  { cloud: 'acc2', preset: 'wasla-app' },
  { cloud: 'acc3', preset: 'wasla_app' },
  { cloud: 'acc4', preset: 'wasla_app' },
]);
hosts.sync();
ok(hosts.rows().length === 4, 'a newly added account is stored without any manual step');
const fresh = await hosts.upload(buf, {});
ok(fresh.account === 'acc4', 'the new empty account is used first');

console.log(failures ? `\n${failures} video host checks failed` : '\nall video host checks passed');
process.exit(failures ? 1 : 0);
