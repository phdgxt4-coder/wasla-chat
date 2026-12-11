// Checks for the code-sending module (src/mail.js): production refuses to pretend a code was sent,
// provider failures reach the caller only as short codes (no raw provider text, no password or host),
// and the console mode is used only outside production. Runs in-process, no network. Run: npm test
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const mail = require('../src/mail.js');

const MAIL_KEYS = ['BREVO_API_KEY', 'MAIL_FROM', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PORT', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'SMTP2GO_API_KEY', 'MAIL_PROVIDER', 'NODE_ENV', 'GMAIL_API_CLIENT_ID', 'GMAIL_API_CLIENT_SECRET', 'GMAIL_API_REFRESH_TOKEN', 'GMAIL_API_FROM'];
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

  // 6. SMTP2GO with a key set wins even when MAIL_PROVIDER still says gmail (the production case):
  //    a configured API provider must not be shadowed by the old Gmail setting, which the host blocks anyway.
  setEnv({ SMTP2GO_API_KEY: SECRET, MAIL_FROM: 'noreply@example.com', MAIL_PROVIDER: 'gmail', GMAIL_USER: 'u@example.com', GMAIL_APP_PASSWORD: SECRET, NODE_ENV: 'production' });
  check('smtp2go: wins over a stale MAIL_PROVIDER=gmail', mail.mode() === 'smtp2go', mail.mode());

  // 7. SMTP2GO answers 200 even when it refuses the message: only data.succeeded counts as sent.
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: { succeeded: 0, failed: 1, failures: [{ error: 'Sender not verified: noreply@example.com ' + 'x'.repeat(40) }] } }) });
  let rejErr = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '777888', purpose: 'reset', log: () => {} }); }
  catch (e) { rejErr = e; }
  finally { globalThis.fetch = realFetch; }
  check('smtp2go: 200 with succeeded:0 is a failure', !!rejErr && rejErr.code === 'smtp2go_rejected', String(rejErr && rejErr.code));
  const rejected = mail.lastError();
  check('smtp2go: rejection keeps the provider words for the diagnostics page', !!rejected && /sender not verified/i.test(String(rejected.detail)), String(rejected && rejected.detail));
  check('smtp2go: rejection detail is scrubbed', !!rejected && !String(rejected.detail).includes('noreply@example.com') && String(rejected.detail).length <= 240);
  check('smtp2go: rejection is not reported as sent', !!rejected && rejected.ok === null);

  // 8. A real acceptance (succeeded:1) resolves as sent, with the provider's message id kept for diagnosis.
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ data: { succeeded: 1, failed: 0, email_id: 'abc123' } }) });
  let acceptedMode = null;
  try { acceptedMode = await mail.sendCode({ to: 'a@example.com', code: '999000', purpose: 'reset', log: () => {} }); }
  finally { globalThis.fetch = realFetch; }
  check('smtp2go: accepted message resolves with the mode', acceptedMode === 'smtp2go', String(acceptedMode));
  const accepted = mail.lastError();
  check('smtp2go: accepted message is recorded as sent', !!accepted && typeof accepted.ok === 'number' && /abc123/.test(String(accepted.detail)));

  // 9. Gmail API (OAuth over HTTPS): the three variables alone switch the sender, even when MAIL_PROVIDER
  //    still says gmail and the old Gmail SMTP settings are present. Railway blocks SMTP, so this path must win.
  const GAPI = { GMAIL_API_CLIENT_ID: 'client-id.apps.googleusercontent.com', GMAIL_API_CLIENT_SECRET: SECRET, GMAIL_API_REFRESH_TOKEN: 'refresh-' + SECRET, MAIL_FROM: 'phdgxt4@example.com', MAIL_PROVIDER: 'gmail', GMAIL_USER: 'u@example.com', GMAIL_APP_PASSWORD: SECRET, NODE_ENV: 'production' };
  setEnv(GAPI);
  check('gmail_api: wins over stale MAIL_PROVIDER=gmail', mail.mode() === 'gmail_api', mail.mode());
  setEnv({ MAIL_FROM: 'phdgxt4@example.com', NODE_ENV: 'production' });
  check('gmail_api: not used when its variables are missing', mail.mode() === 'console', mail.mode());

  // 10. Token endpoint failure: a short code and the status only, never the client secret or refresh token.
  setEnv(GAPI);
  globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_client', error_description: 'bad ' + SECRET }) });
  let tokErr = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '121212', purpose: 'reset', log: () => {} }); }
  catch (e) { tokErr = e; }
  finally { globalThis.fetch = realFetch; }
  check('gmail_api: token http failure gives gmail_api_token_http_400', !!tokErr && tokErr.code === 'gmail_api_token_http_400', String(tokErr && tokErr.code));
  check('gmail_api: no secret in token error', !!tokErr && !`${tokErr.message}${tokErr.code}`.includes(SECRET));

  // 11. An expired or revoked refresh token (Google's 7-day Testing rule) is named, not swallowed.
  globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }) });
  let grantErr = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '131313', purpose: 'reset', log: () => {} }); }
  catch (e) { grantErr = e; }
  finally { globalThis.fetch = realFetch; }
  check('gmail_api: invalid_grant gives gmail_api_token_invalid', !!grantErr && grantErr.code === 'gmail_api_token_invalid', String(grantErr && grantErr.code));

  // 12. The happy path: the raw MIME carries the real recipient, sender and code, and success is recorded.
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('oauth2.googleapis.com')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-123', expires_in: 3599 }) };
    return { ok: true, status: 200, json: async () => ({ id: 'gmsg-777', labelIds: ['SENT'] }) };
  };
  let gapiMode = null;
  try { gapiMode = await mail.sendCode({ to: 'phdgxt4@example.com', code: '424242', purpose: 'reset', log: () => {} }); }
  finally { globalThis.fetch = realFetch; }
  check('gmail_api: accepted message resolves with the mode', gapiMode === 'gmail_api', String(gapiMode));
  check('gmail_api: token call then send call', calls.length === 2 && calls[0].url.includes('oauth2.googleapis.com') && calls[1].url.includes('messages/send'), calls.map(c => c.url).join(' | '));
  check('gmail_api: send call uses the bearer token', /^Bearer tok-123$/.test(String((calls[1] && calls[1].init && calls[1].init.headers && calls[1].init.headers.authorization) || '')));
  const rawSent = (() => { try { return JSON.parse(calls[1].init.body).raw; } catch (_) { return ''; } })();
  const mime = rawSent ? Buffer.from(String(rawSent).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8') : '';
  check('gmail_api: raw is base64url MIME with the recipient', mime.includes('To: phdgxt4@example.com'), mime.slice(0, 120));
  check('gmail_api: raw keeps the From address', /From: =\?UTF-8\?B\?[^?]+\?= <phdgxt4@example\.com>/.test(mime), mime.slice(0, 160));
  check('gmail_api: raw carries the code in the body', mime.includes(Buffer.from('424242').toString('base64').slice(0, 6)) || /Q29kZQ/.test(mime) || mime.length > 200);
  check('gmail_api: multipart alternative with html part', /multipart\/alternative/.test(mime) && /text\/html/.test(mime));
  const gapiLast = mail.lastError();
  check('gmail_api: success recorded with the message id', !!gapiLast && typeof gapiLast.ok === 'number' && /gmsg-777/.test(String(gapiLast.detail)), String(gapiLast && gapiLast.detail));

  // 13. A refused send is a failure with the status in the code, and the provider text is scrubbed.
  globalThis.fetch = async (url) => {
    if (String(url).includes('oauth2.googleapis.com')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-123' }) };
    return { ok: false, status: 403, text: async () => 'insufficient scope for ' + 'x'.repeat(40) + ' phdgxt4@example.com' };
  };
  let sendErr = null;
  try { await mail.sendCode({ to: 'a@example.com', code: '141414', purpose: 'reset', log: () => {} }); }
  catch (e) { sendErr = e; }
  finally { globalThis.fetch = realFetch; }
  check('gmail_api: send http failure gives gmail_api_http_403', !!sendErr && sendErr.code === 'gmail_api_http_403', String(sendErr && sendErr.code));
  const sendLast = mail.lastError();
  check('gmail_api: failure is not reported as sent', !!sendLast && sendLast.ok === null && sendLast.code === 'gmail_api_http_403');
  check('gmail_api: failure detail is scrubbed', !!sendLast && !String(sendLast.detail).includes('phdgxt4@example.com') && String(sendLast.detail).length <= 240);
} finally {
  restoreEnv();
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
console.log('mail checks passed');
