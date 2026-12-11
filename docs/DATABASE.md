# قاعدة البيانات (وصلة)

آخر تحديث: 2026-12-10. مستخرج من `src/db.js` و`src/accounts.js` و`scripts/` على `main`.

## المحرك والمكان

- SQLite عبر `better-sqlite3` (واحتياطي `node:sqlite` على Node 22.13+). وضع WAL، `foreign_keys=ON`، `busy_timeout=5000`.
- الملف: `DATA_DIR/wasla.db`. على Railway `DATA_DIR=/app/data` على Volume دائم (500 ميجا). الرفوعات في `UPLOAD_DIR`.
- مكان القاعدة ومسار الـVolume ماتغيروش في أي مرحلة من مراحل note_9-1.

## الجداول (44)

### جداول مزرعة «بستان» (٦)

`farm_state`, `farm_ledger`, `farm_op`, `farm_visit`, `farm_match`, `farm_state_quarantine` — كلها `ON DELETE CASCADE` على `users(id)`.
`farm_state` صف واحد لكل حساب فيه البلاطات والمخزن والعملات والمستوى والتطوير، و`farm_ledger` سجل كل حركة،
و`farm_op` بيمنع تكرار نفس الإجراء لما الشبكة تعيد الإرسال، و`farm_visit` زيارات الأصحاب، و`farm_match` التحديات،
و`farm_state_quarantine` صفوف اتشالت من اللعب لحد ما تتراجع.


`users` `sessions` `email_codes` `blocks` `contacts` `follows` `follow_requests` `messages` `message_photos` `message_likes` `reactions` `hidden_messages` `chat_reads` `chat_pins` `chat_timers` `chat_groups` `group_members` `group_keys` `group_messages` `group_reactions` `group_reads` `secret_codes` `secret_blocks` `posts` `post_photos` `post_likes` `post_comments` `comment_likes` `post_saves` `post_tags` `stories` `story_views` `notifications` `push_subs` `device_tokens` `reports` `explore_prefs` `explore_signals` `explore_hidden` `search_history` `watched_videos` `music_tracks` `greetings` `greeting_sends` `app_settings` `blobs`

- محتوى الرسايل الخاصة ورسايل الجروب بيتخزن مشفّر (نص مشفّر من الجهاز)؛ السيرفر مابيخزنش مفاتيح خاصة ولا نص صريح.
- المنشورات والتعليقات والقصص مش مشفّرة طرف لطرف (موضّح في سياسة الخصوصية).

## قاعدة التعديل: إضافة بس

- كل الجداول بتتعمل بـ`CREATE TABLE IF NOT EXISTS`.
- الأعمدة الجديدة متعرفة في `USER_COLUMNS` و`POST_COLUMNS` و`MESSAGE_COLUMNS` و`STORY_COLUMNS`، وعند التشغيل بيتضاف بـ`ALTER TABLE ... ADD COLUMN` أي عمود ناقص بس. مفيش مسح بيانات.
- استثناء قديم واحد (قبل note_9-1، commit `abeed26`): لو لسه عمود `messages.status` (حالة القراءة لكل رسالة) موجود في قاعدة قديمة، بيتشال لأسباب خصوصية، وفشله مابيوقفش التشغيل. على اللايف ده اتنفذ من زمان فالسطر مابيعملش حاجة. مفيش أي حذف جديد اتضاف.
- أي تعديل جاي: نسخة احتياطية الأول (`node scripts/backup.mjs`)، تجربة الترحيل على نسخة من القاعدة الحقيقية (مش قاعدة فاضية)، وبعدين النشر.

## النسخ الاحتياطي والاستعادة

- `scripts/backup.mjs`: لقطة متسقة من SQLite + كل الرفوعات لمجلد بتاريخ.
- `scripts/restore.mjs <مجلد> [--force]`: استعادة (وقف السيرفر الأول).
- النسخة الخارجية: سحب على stream (`src/backup-pull.js`) لـGoogle Drive، وSupabase اختياري (`src/backup-offsite.js`). التفاصيل في `docs/BACKUP.md`.

## دورة حياة الحساب
صفوف المزرعة والسجل والزيارات والماتشات بتفضل طول عمر الحساب: مفيش تجميع ومفيش مسح تلقائي، وأي قرار حذف لصاحب المشروع.

- `src/accounts.js` فيه قاعدة الحسابات غير النشطة (17 يوم، وتحذير بالبريد قبلها بـ7 أيام للحسابات اللي ليها بريد).
- في `server.js` الفحص ثابت على `ACCOUNT_SWEEP = 'dry'`: بيعد بس، مابيبعتش بريد ومابيمسحش. مفيش متغير بيئة يقدر يفعّله؛ لازم قرار من صاحب المشروع وتعديل في الكود وتحديث سياسة الخصوصية (اختبار `privacy-consistency` بيفشل لو اتفعّل من غير ما الصفحة تذكر المدة).
- حذف الحساب من الإعدادات بيطلب الباسورد وبيمسح كل حاجة الحساب يملكها (`deleteAccount`).
