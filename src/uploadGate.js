'use strict';
// جسم الرفع الكبير (فيديو ٦٠ ميجا، فيديو الشات ٣٠ ميجا، صوت ١٢ ميجا) بيتقرا كله في الذاكرة قبل ما
// الطلب يشتغل، فرفعين كبار مع بعض بياكلوا رام لحد ما البروسيس يقع والموقع كله يقف.
// البوابة دي بتسمح بعدد محدود منهم في نفس اللحظة، وبتحرر المكان أول ما الطلب يخلص أو يتقطع.
// الرد 503 مع Retry-After، وبتتحط قبل قارئ الجسم عشان نرفض من غير ما نقرا البايتات أصلاً.
const MAX = Math.max(1, Number(process.env.MAX_LARGE_UPLOADS) || 2);

function create({ max = MAX } = {}) {
  let active = 0;
  function gate(req, res, next) {
    if (active >= max) {
      res.setHeader('Retry-After', '10');
      return res.status(503).json({ error: 'uploads_busy', retry_after: 10 });
    }
    active += 1;
    let released = false;
    const release = () => { if (released) return; released = true; active -= 1; };
    res.on('finish', release);
    res.on('close', release);
    next();
  }
  return { gate, max, get active() { return active; } };
}

module.exports = { create, MAX };
