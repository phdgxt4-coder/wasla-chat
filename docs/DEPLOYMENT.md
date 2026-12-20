# النشر (وصلة)

آخر تحديث: 2026-12-10.

## الطريقة

- Railway بيبني من `Dockerfile` (Node 22 bookworm-slim) تلقائيًا مع كل push على `main` في `phdgxt4-coder/wasla-chat`.
- الدومين: https://wasla-chat-production.up.railway.app — ماتغيرش.
- `npm start` = `node server.js`. البورت من `PORT`.
- التأكد من النشر: `GET /healthz` بيرجّع `build` = أول 12 حرف من `RAILWAY_GIT_COMMIT_SHA`. كل مرحلة في `PROGRESS.md` بتتسجل بعد ما الرقم ده يطابق الـcommit.
- مفيش صلاحية Railway CLI من بيئة الشغل، فالتأكيد بيتم بـ`/healthz` وفتح الموقع في متصفح حقيقي.

## قواعد الرفع

- مفيش force-push ولا reset على `main`. قبل أي push: `git fetch` و`git log HEAD..origin/main` (في شغل تاني بيترفع على نفس الفرع، زي لعبة FC).
- ملفات الفيديو `public/gate-fire.mp4` و`public/gate/fire.mp4` و`public/gate/scene0.mp4` على Git LFS؛ بتظهر متعدلة محليًا وماتترفعش.
- لما ملف من ملفات الواجهة الأساسية يتغير، بيتعلى رقم `V` في `public/sw.js` عشان الأجهزة تاخد النسخة الجديدة.

## متغيرات البيئة (الأسماء بس)

- الأساس: `PORT` `HOST` `DATA_DIR` `UPLOAD_DIR` `NODE_ENV` `COOKIE_SECURE` `ALLOWED_ORIGINS` `PUBLIC_HOST` `SESSION_DAYS`
- الأدمن: `ADMIN_PATH` `ADMIN_USERS` `MUSIC_ADMIN_USERNAME`
- البريد (واحد بس بيشتغل، `MAIL_PROVIDER` بيختار): `GMAIL_USER` `GMAIL_APP_PASSWORD` `BREVO_API_KEY` `MAILJET_API_KEY` `MAILJET_SECRET_KEY` `SMTP2GO_API_KEY` `SENDGRID_API_KEY` `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASS` `MAIL_FROM`. اللايف دلوقتي: `gmail` (من `/healthz`).
- الإشعارات: `VAPID_PUBLIC` `VAPID_PRIVATE` `VAPID_SUBJECT` و`FCM_SERVICE_ACCOUNT` (لأندرويد).
- المكالمات: `TURN_URLS` + (`TURN_SECRET` أو `TURN_USER`/`TURN_PASS`). من غيرهم بيستخدم STUN من Google بس؛ ده بيشتغل على أغلب الشبكات بس مش ورا NAT صعب. حساب TURN المجاني من Metered متسجل في Railway، واتأكدنا على اللايف (2026-12-11 18:25، بحساب داخل): `GET /api/calls/ice` بيرجع `turn: true` مع سيرفرات `turn:` على 80 و443 و`turns:` على 443 جنب STUN، يعني المكالمات ليها مسار relay ورا NAT صعب وعلى شبكات الموبايل. اللي يتتابع هو حد الباقة الشهرية في Metered. (القياس القديم بتاع 2026-12-10 كان `turn: false` قبل ما البيانات تتسجل.)
- المساعد (ZYNEX): فيه مفتاح `BOT_ANSWERS_ENABLED` (افتراضي `0`) بيوقف ردود الموديل كلها ويخلي المساعد يرد بسطر واحد «المساعد بيتحدّث دلوقتي. هرجع أرد عليك بعد شوية.» من غير أي استدعاء خارجي ولا عدّاد. ردوده بتيجي من مسار إجابة ZYNEX (`ZYNEX_ANSWER_URL`، الافتراضي `https://thulathi-ai.vercel.app/api/answer`) بشخصية `ZYNEX_PERSONA` (الافتراضي `max` = ماكس) وبصوت `ZYNEX_VOICE` (الافتراضي `helper`، يعني رد مساعد عادي مش باحث بمصادر)، كل رد بيسجّل سطر `bot timing` في اللوج فيه queueMs/typingMs/historyMs/upstreamMs/postMs/totalMs عشان أي بطء يتقاس من غير تخمين. السؤال نفسه بيتبعت لوحده في `q` (من غير أي حشو)، وآخر تبادلين من نفس محادثة المساعد (من نفس العضو بس، لحد ٤ رسايل × ٦٠٠ حرف) بيتبعتوا في حقل `history` بصيغة `[{role:'user'|'assistant', content}]`؛ مسار ZYNEX بيحط الـhistory في مفتاح الكاش فمحادثتين مختلفتين مايتشاركوش نفس الرد. وكل طلب بيتبعت معاه سطر سياق واحد (`context`، افتراضيًا: إنه المساعد الرسمي جوه تطبيق وصلة، تطبيق شات مصري، واسم التطبيق «وصلة»، ويمكن تغييره بـ`ZYNEX_CONTEXT`) و`store:false` عشان رسايل الأعضاء ما تتحفظش كمعرفة عند ZYNEX. مفيش أي مفتاح ليه في Wasla ولا في Railway، فمفيش تفعيل فوترة مطلوب. إرسال الرسائل بيحتاج موافقة العضو داخل محادثة المساعد، وكل رسالة محدودة بـ1200 حرف و8 رسائل/ساعة لكل حساب، وسقف يومي صلب `BOT_DAILY_CAP` (الافتراضي 40) محفوظ في جدول `bot_usage` فإعادة التشغيل مش بتفتحه. اسم المساعد الظاهر `BOT_NAME` (الافتراضي ZYNEX) والحساب نفسه `wasla_bot` مايتغيرش. لو المسار وقع أو اتأخر أكتر من 35 ثانية (`ZYNEX_TIMEOUT_MS`، الحد الأدنى 5 ثواني والأقصى 60)، العضو بياخد رسالة تعذّر قصيرة ومفيش تفاصيل داخلية بتطلع.
- النسخ الاحتياطي: `SUPABASE_URL` `SUPABASE_SERVICE_KEY` `BACKUP_BUCKET` `BACKUP_KEEP`.
- الفيديو: إعدادات Cloudinary في `src/video-hosts/cloudinary.js`.

## أندرويد

- `apk/wasla.apk`: تطبيق الغلاف (WebView) 1.7، versionCode 8، موقّع (META-INF/CERT.RSA). بيتقدم من `/app/wasla.apk`، ورقمه وبصمته في `apk/version.json` (بيتقدم من `/app/version.json`).
- اتأكد على اللايف 2026-12-10: SHA-256 للملف اللي نازل من `/app/wasla.apk` = `b4e3e44c…71f2` = اللي في `version.json`.
- `test/assets-integrity.mjs` بيفشل لو البصمة في `version.json` مختلفة عن الملف أو لو الملف مؤشر LFS.
- `android/`: مشروع التطبيق الأصلي (Gradle، versionName 0.x، نسخة dev في `apk/wasla-native-dev.apk`). مفاتيح التوقيع مش في الريبو ومحدش اخترعها؛ بناء نسخة موقّعة جديدة محتاج مفتاح صاحب المشروع.
