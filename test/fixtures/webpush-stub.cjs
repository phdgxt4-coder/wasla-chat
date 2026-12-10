// بديل لمكتبة web-push في الاختبارات بس: بيسجّل كل إشعار في ملف بدل ما يبعته لأي سيرفر بره.
const Module = require('module');
const fs = require('fs');
const LOG = process.env.WEBPUSH_LOG;
const orig = Module._load;
Module._load = function (req, parent, isMain) {
  if (req === 'web-push') {
    return {
      generateVAPIDKeys: () => ({ publicKey: 'B' + 'x'.repeat(86), privateKey: 'y'.repeat(43) }),
      setVapidDetails: () => {},
      sendNotification: (sub, payload, opts) => {
        fs.appendFileSync(LOG, JSON.stringify({ endpoint: sub.endpoint, payload: JSON.parse(payload), ttl: opts && opts.TTL }) + '\n');
        return Promise.resolve({ statusCode: 201 });
      },
    };
  }
  return orig.apply(this, arguments);
};
