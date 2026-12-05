// Checks for the code-sending module (src/mail.js): production refuses to pretend a code was sent,
// provider failures reach the caller only as short codes (no raw provider text, no password or host),
// and the console mode is used only outside production. Runs in-process, no network. Run: npm test
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const mail = require('../src/mail.js');

const MAIL_KEYS = ['BREVO_API_KEY', 'MAIL_FROM', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PORT', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'NODE_ENV'];
const saved = Object.fromEntries(MAIL_KEYS.map(k => [k, process.env[k]]));
function setEnv(vars) {
  for (const k of MAIL_KEYS) delete process.env[k];
  for (const [k, v] of Object.entries(vars)) process.env[k] = v;
}
function restoreEnv() {
  for (const k of MAIL_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}

let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra); }
}

const SECRET = 'mail-test-secret-value';
const HOST = '127.0.0.1';

try {
  // 1. Production with no sender configured: refused, never reported as sent.
  setEnv({ NODE_ENV: 'production' });
  check('production: not configured', mail.mode() === 'console' && mail.configured() === false);
  let refused = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '123456', purpose: 'reset', log: () => {} }); }
  catch (e) { refused = e; }
  check('production: sendCode refuses with not_configured', refused && refused.code === 'not_configured', String(refused && refused.code));

  // 2. Outside production with no sender: console mode, the code goes to the local log only.
  setEnv({});
  const lines = [];
  const used = await mail.sendCode({ to: 'a@example.com', code: '654321', purpose: 'link', log: l => lines.push(l) });
  check('dev: console mode used', used === 'console');
  check('dev: code written to local log only', lines.length === 1 && lines[0].includes('654321'));

  // 3. SMTP failure: the caller gets a short code, not the provider text, host or password.
  setEnv({ SMTP_HOST: HOST, SMTP_PORT: '1', SMTP_USER: 'mailer-user', SMTP_PASS: SECRET, MAIL_FROM: 'noreply@example.com', NODE_ENV: 'production' });
  check('smtp: mode is smtp', mail.mode() === 'smtp');
  let smtpErr = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '111222', purpose: 'reset', log: () => {} }); }
  catch (e) { smtpErr = e; }
  check('smtp: failure rejected', !!smtpErr);
  check('smtp: error is a short code', !!smtpErr && /^smtp_[A-Za-z0-9_]+$/.test(smtpErr.code), String(smtpErr && smtpErr.code));
  const text = smtpErr ? `${smtpErr.message} ${smtpErr.code} ${smtpErr.stack || ''}` : '';
  check('smtp: no password in error', !text.includes(SECRET));
  check('smtp: no host or user in error', !text.includes(HOST) && !text.includes('mailer-user'));
  check('smtp: code never echoed in error', !text.includes('111222'));

  // 4. Brevo failure with an unreachable endpoint: short code only, no raw network text.
  setEnv({ BREVO_API_KEY: SECRET, MAIL_FROM: 'noreply@example.com', NODE_ENV: 'production' });
  check('brevo: mode is brevo', mail.mode() === 'brevo');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('raw provider text ' + SECRET); };
  let brevoErr = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '333444', purpose: 'reset', log: () => {} }); }
  catch (e) { brevoErr = e; }
  finally { globalThis.fetch = realFetch; }
  check('brevo: network failure gives brevo_network', !!brevoErr && brevoErr.code === 'brevo_network', String(brevoErr && brevoErr.code));
  check('brevo: no raw text or key in error', !!brevoErr && !`${brevoErr.message}${brevoErr.code}`.includes(SECRET));

  // 5. Brevo HTTP error: only the status number is kept.
  globalThis.fetch = async () => ({ ok: false, status: 401, text: async () => 'bad key ' + SECRET });
  let httpErr = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '555666', purpose: 'reset', log: () => {} }); }
  catch (e) { httpErr = e; }
  finally { globalThis.fetch = realFetch; }
  check('brevo: http error keeps status only', !!httpErr && httpErr.code === 'brevo_http_401', String(httpErr && httpErr.code));
  check('brevo: http error has no body text', !!httpErr && !`${httpErr.message}`.includes(SECRET));
} finally {
  restoreEnv();
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
console.log('mail checks passed');
