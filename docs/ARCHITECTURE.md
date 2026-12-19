# معمارية وصلة (Wasla) — خريطة المرحلة 0

آخر تحديث: 2026-12-06. المستند ده خريطة معمارية مستخرجة من قراءة الكود الفعلي على `main`، مش افتراضات.

## 1. نظرة عامة

- تطبيق Node.js واحد (Express 5 + ws + better-sqlite3) بيقدّم الواجهة والـAPI والويب سوكت من نفس العملية.
- الواجهة SPA ثابتة في `public/` بتتحمّل من نفس السيرفر، مع Service Worker (PWA) وتطبيق أندرويد (مجلد `apk/`).
- النشر: Railway يبني من `Dockerfile` تلقائياً مع كل push على `main`؛ الصورة كمان جاهزة لـ Hugging Face Spaces (بورت 7860).
- التخزين: SQLite في `DATA_DIR` (على Railway `/app/data`) مع Volume دائم، والرفوعات في `UPLOAD_DIR`.
- Node 22.13+ مطلوب (يوجد احتياطي node:sqlite لو better-sqlite3 تعذّر بناؤه).

## 2. خريطة الوحدات

### server.js (نقطة التشغيل، ~4200 سطر)
- تركيب Express: هيدرز أمان + CSP + ضغط (brotli) + راوتر `/api` + ملفات ثابتة + صفحات (`/app`, `/reels`, `/publish`, `/download`, `/about`).
- جلسات بكوكي HttpOnly/SameSite، ومعرّف الجلسة بيتخزن مجزّأً (hashed) في جدول `sessions` بقاعدة SQLite.
- WebSocket على `/ws`: فحص Origin + مصادقة الكوكي قبل `handleUpgrade`، ويرفض غير المصادقين.
- Health check على `/healthz` (بيعرّف كوميت النشر عبر `RAILWAY_GIT_COMMIT_SHA`).

### src/ (منطق السيرفر)
| الملف | المسؤولية |
|---|---|
| db.js | فتح SQLite (WAL، foreign_keys، busy_timeout=5000)، إنشاء الجداول، الفهارس، ترحيلات أعمدة آمنة (columnExists) |
| auth.js | scrypt للباسورد مع ملح عشوائي، مقارنة زمنية ثابتة (timingSafeEqual)، إصدار/تحقق الجلسات |
| accounts.js | حذف الحساب، ربط الإيميل، مفتاح الاسترجاع، تسجيل الخروج من الأجهزة |
| admin.js | صلاحيات الأدمن (فحص دور خادمي)، البلاغات، إجراءات الإشراف |
| groups.js | المجموعات المشفرة: أعضاء، دعوات، إدارة، جدران، رسائل نصية مشفرة |
| secret.js | الغرف السرية: تدوير مفتاح عند إخراج عضو |
| uploads.js | حفظ الرفوعات: توقيع ملف (magic bytes)، حدود حجم، أسماء آمنة |
| validate.js | قواعد المدخلات (المرآة الخادمية لقواعد الواجهة) |
| mail.js + mail-template.js | إرسال أكواد التأكيد/الاستعادة عبر Brevo أو SMTP مع قوالب |
| push.js | Web Push + تسجيل توكن FCM لتطبيق أندرويد |
| zynex.js | مسار إجابة ZYNEX (المساعد): آخر رسالة من العضو بس + شخصية ماكس، ومفيش مفتاح في Wasla |
| gemini.js | قديم: اكتشاف نماذج Gemini وتوليد ردود؛ مبقى مش مستخدم في مسار المساعد |
| tags.js | الهاشتاجات والترندات |
| photo-dimensions.js | قراءة أبعاد الصور من الهيدر لتفادي layout shift |
| page-shell.js | هيكل الصفحات + أنماط inline لتقليل الطلبات الحاجبة |
| video-hosts/ + video-format.js | التحقق من مستضيفين الفيديو (Cloudinary وغيره) وتنسيقاته |
| tiktok-probe.js | فحص روابط الفيديو المستوردة |
| routes/notifications.js | `GET /api/notifications` و`POST /api/notifications/read` (API بس؛ الواجهة اتشالت بقرار المالك) |
| routes/calls.js | `GET /api/calls/ice`: STUN دايمًا + TURN من البيئة لو موجود |

### تقسيم server.js تدريجيًا
كل مجموعة مسارات بتتنقل لـ`src/routes/<اسم>.js` بدالة `mount(app, deps)`، بتتركّب في نفس المكان اللي كانت فيه (الترتيب محفوظ)،
والاعتماديات بتتبعت صريحة (`db`، `requireUser`، ...). مفيش تغيير في السلوك، والاختبارات بتتشغل بعد كل نقلة.
المرحلة الأولى (2026-12-10): الإشعارات وICE. اللي جاي بالترتيب: القصص، المحفوظات واللايكات، الاستكشاف، الحساب والباسورد.

### public/ (الواجهة)
- `index.html` (~104KB) + `app.js` (~168KB): شيل التطبيق الرئيسي (شات، فيد، بروفايل، إعدادات).
- `groups.js` (~57KB) واجهة المجموعات، `stories.js` (~43KB) القصص والموسيقى، `reels-page.js` الريلز.
- `redesign.css` (~86KB) + `modern.css` + `chat-ui.css` + `entry.css` + `perf.css`: الطبقات البصرية والريسبونسف.
- `sw.js` كاش PWA، `push.js` اشتراك الإشعارات، `keywrap.js` أدوات مفاتيح التشفير للعميل.
- التشفير من طرف لطرف بيحصل في المتصفح: المفاتيح بتتعمل على الجهاز، والسيرفر بيخزن نصوصاً مشفرة فقط (`PUT /api/keys`).

## 3. قاعدة البيانات (SQLite)

- جداول أساسية: users, sessions, messages, chat_reads, posts, post_comments, post_tags, stories, story_views, follows, follow_requests, blocks, notifications, email_codes, reports, music_tracks, watched_videos, explore_signals, search_history, chat_groups, group_members, group_messages, secret_codes.
- فهارس مركّبة موجودة على المسارات الساخنة: `messages(from_id,to_id,id)`، `posts(id)`، `post_comments(post_id,id)`، `notifications(user_id,read,id)`، `follows(followee_id)`، `stories(expires_at)`، وغيرها.
- PRAGMA: WAL + foreign_keys=ON + busy_timeout=5000.
- الترحيلات: إضافة أعمدة بشكل شرطي عند الإقلاع (بدون destructive migrations).
- الحد المعماري: SQLite بملف واحد يعني نسخة تطبيق واحدة (single instance). التوسع الأفقي يتطلب نقل الحالة (DB + uploads + pub/sub للويب سوكت).

## 4. الإعدادات (بدون قيم سرية)

PORT, HOST, DATA_DIR, UPLOAD_DIR, NODE_ENV, COOKIE_SECURE, SESSION_DAYS, ALLOWED_ORIGINS, BOT_ENABLED, BOT_ANSWERS_ENABLED, BOT_NAME, ZYNEX_ANSWER_URL, ZYNEX_PERSONA, ZYNEX_VOICE, ZYNEX_CONTEXT, BOT_DAILY_CAP, MUSIC_ADMIN_USERNAME، ومتغيرات البريد (BREVO_API_KEY/MAIL_FROM أو SMTP_* أو GMAIL_*). المساعد (ZYNEX) بيتكلم مع مسار إجابة ZYNEX على HTTPS ومن غير أي مفتاح في Wasla؛ بيتبعت آخر رسالة من العضو بس، والسقف اليومي محفوظ في جدول `bot_usage`.

## 5. تدفقات أساسية

- المصادقة: تسجيل/دخول → scrypt → كوكي جلسة (30 يوم كحد أقصى مع "تذكرني") → كل طلب API بيتحقق من الجلسة، وكل privileged endpoint بيفحص الدور خادمياً.
- رسالة خاصة: العميل يشفّر → POST → تخزين نص مشفر + إشعار/push للمستلم → العميل يفك على جهازه. تعديل/حذف/تفاعلات/مؤقتات مسح لكل شات.
- مجموعة: مفتاح جماعي على الأجهزة، تدوير عند طرد عضو، دعوة برابط بموافقة الأدمن.
- رفع: توكن رفع + إلغاء + فحص توقيع الملف + حدود حجم + صور بتتصغر على العميل.

## 6. الاختبارات والتشغيل

- `npm test` يشغّل 33 ملف اختبار (~554 تأكيد) على نسخة محلية حقيقية من السيرفر (e2e, sessions, groups, security-fixes, rate-limit, migrations...).
- قاعدة العمل المسجلة في PROGRESS.md: لا دفع قبل نجاح `npm test`، كل بند في كوميت مستقل، بلا force push.

## 7. الاختناقات وحدود التوسع (قياس مرجعي من AUDIT.md على اللايف)

- بلا تقييد شبكة: أول محتوى ~1.5s. على 3G+CPU ×6: أول محتوى 5.6s وأكبر محتوى 7.8s (تحسينات شغالة).
- استجابة API المقيسة: 108–168ms للعمليات الشائعة، والواجهة optimistic (3ms) للإرسال والمتابعة.
- الشات بيجيب الرسايل على دفعات (50 ثم تحميل تدريجي) بدل تحميل كل شيء.
- الحد الأكبر: بنية single-instance (SQLite + ws في نفس العملية). هدف 1000 مستخدم متزامن محتمل على Railway بخطة كافية لكنه يحتاج قياس حمل فعلي قبل أي إعلان.

## 8. المراحل القادمة المقترحة

1. أساس أمان: مراجعة Argon2id/scrypt params، سياسات جلسات الأدمن، ترويسات أمان إضافية، تقرير فجوات CSRF.
2. موثوقية قاعدة البيانات: مراجعة استعلامات الفيد والبحث مقابل الفهارس، pooling غير مطلوب مع better-sqlite3 لكن يلزم حد أقصى لطول الاستعلام.
3. تجهيز CI يشغّل `npm test` على كل PR عشان أي تعديل كود يتختبر قبل دمجه في main (شرط أساسي لكل المراحل الباقية).
