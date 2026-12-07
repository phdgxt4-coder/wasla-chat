// Shared by the test files. A new account has a one-time greeting that must be played
// before its gated API calls and its chat socket open. This plays it the way the app does:
// start it, let the clip run its full length, then complete it.
// Accounts given together share one wait, so call this once per batch of new accounts.
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(base, method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  return { status: r.status, data };
}

// cookies: session cookies of accounts that were just created. Accounts with no pending greeting are skipped.
export async function passGreetings(base, cookies) {
  const plays = [];
  for (const cookie of cookies) {
    if (!cookie) continue;
    const g = await api(base, 'GET', '/api/greeting', undefined, cookie);
    if (!g.data || !g.data.pending) continue;
    const id = g.data.pending.id;
    const s = await api(base, 'POST', `/api/greeting/${id}/start`, undefined, cookie);
    if (s.status !== 200 || !(s.data && s.data.durMs > 0)) throw new Error('greeting did not start');
    plays.push({ cookie, id, durMs: s.data.durMs });
  }
  if (!plays.length) return 0;
  await sleep(Math.max(...plays.map(p => p.durMs)) + 500);
  for (const p of plays) {
    const c = await api(base, 'POST', `/api/greeting/${p.id}/complete`, { posMs: p.durMs, durMs: p.durMs }, p.cookie);
    if (c.status !== 200) throw new Error('greeting did not complete');
  }
  return plays.length;
}
