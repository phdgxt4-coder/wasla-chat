'use strict';
// إعدادات ICE للمكالمات: STUN من Google دايمًا، وTURN لو متسجل في البيئة
// (TURN_URLS + TURN_SECRET أو TURN_USER/TURN_PASS). مفيش بيانات TURN متخزنة في الكود.
// اتنقل من server.js زي ما هو من غير أي تغيير في السلوك.
const crypto = require('crypto');

function mount(app, { requireUser }) {
  app.get('/api/calls/ice', requireUser, (req, res) => {
    const ice = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
    const urls = String(process.env.TURN_URLS || '').split(',').map(x => x.trim()).filter(x => /^turns?:/.test(x)).slice(0, 6);
    let turn = false;
    if (urls.length && process.env.TURN_SECRET) {
      const username = Math.floor(Date.now() / 1000 + 6 * 3600) + ':u' + req.me.id;
      const credential = crypto.createHmac('sha1', String(process.env.TURN_SECRET)).update(username).digest('base64');
      ice.push({ urls, username, credential }); turn = true;
    } else if (urls.length && process.env.TURN_USER && process.env.TURN_PASS) {
      ice.push({ urls, username: String(process.env.TURN_USER), credential: String(process.env.TURN_PASS) }); turn = true;
    }
    res.json({ iceServers: ice, turn });
  });
}

module.exports = { mount };
