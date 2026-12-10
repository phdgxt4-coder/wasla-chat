# خريطة المميزات ← الكود (Feature Matrix)

آخر تحديث: 2026-12-10. الجدول ده مكتوب من قراءة الكود الفعلي على `main` (مش من الـ README)، ومن تشغيل الاختبارات بمتصفح Chromium حقيقي.
المفتاح: «شغالة» = اتأكدنا منها بالاختبار. «لايف» = اتأكدنا إنها متقدمة على الموقع (`/healthz` + فتح الصفحة). «ناقص» = مش متنفذ ومكتوب ليه.

ملاحظات عامة:
- السيرفر كله في عملية Node واحدة: `server.js` (Express 5 + ws + SQLite) والوحدات في `src/`.
- الواجهة صفحة واحدة: `public/index.html` + `public/app.js`، والأقسام الكبيرة في ملفات لوحدها (`groups.js`، `stories.js`، `explore.js`، `reels.js`، `publish.js`، `gcall.js`، `vc.js`، `admin-panel.js`).
- الستايل طبقتين: مشتركة (`tokens.css`، `redesign.css`، `modern.css`، `modes.css` للثيمات الستة) وهوية كل قسم (`sections.css`).
- أي قسم بيعدّي على السيرفر بيتأكد من صاحب الطلب (`requireUser` / عضوية الجروب / دور الأدمن) — اتفحص في `test/phase0-security.mjs` و`test/security-fixes.mjs`.
- فحص الملفات (`test/assets-integrity.mjs`) بيتأكد إن كل ملف بتطلبه الصفحات موجود فعلاً.

## الحسابات والدخول

| الميزة | الشاشة / المدخل | الواجهة | السيرفر | API | الجداول | الخصوصية والصلاحيات | الاختبارات | الحالة |
|---|---|---|---|---|---|---|---|---|
| تسجيل باسم مستخدم وباسورد | `#auth` | `app.js` (`submitAuth`)، `entry.css` | `server.js`، `src/auth.js` (scrypt) | `POST /api/signup` | `users`، `sessions` | حد تسجيل لكل IP (20/ساعة) | e2e، account-rules، sessions | شغالة، لايف |
| دخول + «تذكرني» 30 يوم | `#auth` | `app.js` | `server.js` | `POST /api/login`، `POST /api/logout` | `sessions` (الرمز متخزن hash) | كوكي HttpOnly/SameSite/Secure؛ ٥ غلط من نفس الجهاز = وقف مؤقت ربع ساعة، سقف ٥٠ للاسم من كل الأجهزة، بيضيق تحت هجوم عام | sessions، phase0-security | شغالة، لايف |
| الجهاز الموثوق (مايتقفلش بسبب هجوم على الاسم) | `#auth` | — | `server.js` (`rememberDevice`، `loginByDevice`) | `POST /api/login` (كوكي `wasla_td` على `/api`) | `trusted_devices` (جديد، هاش بس، CASCADE) | 10 غلط/ربع ساعة للجهاز؛ كوكي مزوّرة أو لحساب تاني مالهاش تأثير؛ «تذكرني» مقفولة = مش موثوق؛ تغيير الباسورد بيلغي الثقة | login-throttle، sessions | شغالة، لايف |
| ربط الإيميل والتأكيد | الإعدادات ← الحساب | `app.js` | `src/accounts.js`، `src/mail.js` | `POST /api/account/email/start`، `POST /api/account/email/confirm` | `email_codes` | حد لكل IP ولكل حساب | mail، account-rules | شغالة (Gmail/Brevo من متغيرات البيئة) |
| نسيت الباسورد | `#resetBox` | `app.js` | `src/accounts.js` | `/api/password/reset/start`، `/api/password/reset/confirm`، `/api/password/change` | `email_codes` | كود مؤقت + حد محاولات | security-fixes | شغالة |
| مفتاح الاسترجاع | الإعدادات ← الأمان | `app.js`، `keywrap.js` | `src/accounts.js` | `/api/me/recovery-key`، `/api/password/recovery/challenge`، `/api/password/recovery/confirm`، `/api/keys` | `users.recovery_key` (ملفوف على الجهاز) | المفتاح بيتعمل على الجهاز، السيرفر شايل نسخة مقفولة بس | phase0-security | شغالة |
| الأجهزة وتسجيل الخروج منها | الإعدادات ← الأجهزة | `app.js` | `src/accounts.js` | `GET /api/me/sessions`، `DELETE /api/me/sessions/:id` | `sessions` | جلسات صاحب الحساب بس | sessions | شغالة |
| حذف الحساب | الإعدادات ← الحساب | `app.js` | `src/accounts.js` | `DELETE /api/account` | كل الجداول المرتبطة | تأكيد بالباسورد؛ عملية صريحة من صاحب الحساب | account-rules | شغالة. إيميل التحذير قبل الحذف: ناقص (محتاج قرار: فترة سماح ولا لأ) |

## الشات الخاص (مشفر من طرف لطرف)

| الميزة | الواجهة | السيرفر | API / WebSocket | الجداول | الخصوصية | الاختبارات | الحالة |
|---|---|---|---|---|---|---|---|
| محادثة لحظية مشفرة | `app.js`، `chat-rows.js`، `chat-ui.css` | `server.js` (ws `/ws`) | ws: `message`، `typing_start/stop`، `ack`، `msg_queued` | `messages` (نص مشفر بس) | المفتاح الخاص على الجهاز؛ السيرفر مابيشوفش النص | e2e، outbox، jump-new-ui | شغالة، لايف |
| ترتيب الرسايل السريعة + طابور + إعادة | `app.js` (`S.sealChain`، `onSendError`) | `server.js` (`ws.dmQueue`) | `msg_queued`، `rate_limited` + `retryMs` | — | — | jump-new-ui (٣٠ رسالة بالترتيب) | شغالة، لايف |
| ترتيب الاستلام (فك التشفير بالدور) + منع التكرار | `app.js` (`S.inChain`، `onIncomingNow`) | — | ws: `message` | — | — | jump-new-ui (30 رسالة ورا بعض بالترتيب، كمان تحت ضغط) | شغالة، لايف |
| «رسايل جديدة ↓» | `jump-new.js` | — | — | — | — | jump-new-ui | شغالة، لايف |
| رد، تعديل، حذف، تفاعل | `app.js` | `server.js` | `/api/messages/:id`، `/:id/react`، `/:id/like`، `/:id/hide`، `/:id/pin` | `messages`، `reactions`، `hidden_messages` | صاحب الرسالة بس يعدل/يحذف | msg-actions، chat-actions-ui | شغالة |
| صور مشفرة | `app.js`، `media.js` | `src/uploads.js` | `POST /api/photo/ticket`، `POST /api/photo` | `message_photos`، `blobs` | الصورة بتتشفر على الجهاز قبل الرفع | chat-album، photo-size | شغالة |
| رسايل صوتية مشفرة | `audio.js` | `server.js` | `POST /api/voice`، `GET /api/voice/:name` | `blobs` | مشفرة على الجهاز | hidden-audio | شغالة |
| حذف تلقائي | قايمة المؤقت | `server.js` | `/api/chats/:username/timer` | `chat_timers` | — | e2e | شغالة |
| تصدير الشات (ملف نصي) | قايمة المؤقت ← تصدير | `app.js` (`exportPeerChat`) | — | — | فك التشفير على الجهاز بس | phase0-security | شغالة، لايف |
| تثبيت ومقروء | `app.js` | `server.js` | `/api/chats/:username/read`، `/api/messages/:id/pin` | `chat_pins`، `chat_reads` | — | presence-ui | شغالة |
| «محادثة جديدة» | `#chatStart` (بيفتح البحث في الاستكشاف) | — | — | — | — | screens-audit | شغالة (2026-12-10) |

## الجروبات

| الميزة | الواجهة | السيرفر | API / WebSocket | الجداول | الخصوصية | الاختبارات | الحالة |
|---|---|---|---|---|---|---|---|
| جروب مشفر + دعوات + أدمن | `groups.js` | `src/groups.js` | `/api/groups/*` (26 مسار) | `chat_groups`، `group_members`، `group_keys`، `group_messages` | العضوية بتتفحص في كل طلب؛ المفتاح بيتغير لما عضو يخرج | groups، group-settings، group-username | شغالة، لايف |
| سجل الشات للعضو الجديد | إعدادات الجروب | `src/groups.js` | `/api/groups/:id/history` | `group_keys` | الأدمن بيبعت المفاتيح ملفوفة للعضو | phase0-security | شغالة |
| فيديو في الجروب | `groups.js` | `server.js` | `POST /api/chatvideo` | `blobs` | عضو بس | phase0-security | شغالة، لايف |
| تحديد كذا رسالة + تحويل | `groups.js` | `src/groups.js` | — | `group_messages.forwarded` (عمود مضاف) | — | phase0-security | شغالة، لايف |
| ترتيب النصوص المتبعتة ورا بعض | `groups.js` (`G.sendChain`) | — | — | — | — | groups | شغالة |
| مكالمة صوتية جماعية (لحد ٦) | `gcall.js` | `src/gcalls.js` | ws: `gcall_join/leave/signal/mute/ring/state/peer/ended` | — | العضوية بتتفحص مع كل إشارة | gcall-ui (٣ أجهزة بتتصل فعلاً) | شغالة، لايف |
| تفاعلات ومقروء | `groups.js` | `src/groups.js` | `/api/groups/*` | `group_reactions`، `group_reads` | — | groups | شغالة |

## المحتوى العام (مش مشفر من طرف لطرف — زي ما سياسة الخصوصية بتقول)

| الميزة | الواجهة | السيرفر | API | الجداول | الخصوصية | الاختبارات | الحالة |
|---|---|---|---|---|---|---|---|
| منشورات (نص، صور، فيديو، لينكات) | `publish.js`، `publish-layer.js`، `post-player.js` | `server.js`، `src/uploads.js`، `src/image-variants.js` | `/api/posts/*` (16)، `/api/feed` | `posts`، `post_photos`، `post_tags` | الحسابات الخاصة والمحظورين مستبعدين | publish-page، posters، avif-variants | شغالة |
| لايك وتعليق وحفظ | `app.js` | `server.js` | `/api/posts/*`، `/api/comments/*`، `/api/saved` | `post_likes`، `post_comments`، `comment_likes`، `post_saves` | — | e2e | شغالة |
| الاستكشاف الذكي | `explore.js`، `#paneExplore` | `server.js` | `/api/explore/*` (11)، `/api/users` | `explore_signals`، `explore_prefs`، `explore_hidden`، `search_history` | الخاص والمحظور مستبعد | no-hashtags-explore، tags | شغالة |
| القصص (24 ساعة) + أغاني | `stories.js` | `server.js` | `/api/stories/*`، `/api/music/*` | `stories`، `story_views`، `music_tracks` | — | music-seed | شغالة |
| الريلز (تيك توك + فيديوهات وصلة) | `reels.js`، `reels-page.js`، `reels.html` | `server.js`، `src/tiktok-probe.js` | `/api/reels`، `/api/videos`، `/api/watched` | `watched_videos` | فيديوهات تيك توك بتتعرض بمشغلهم الرسمي ومكتوب إنها من تيك توك | reels-* (6 اختبارات)، tiktok-link | شغالة |
| المتابعة والحسابات الخاصة | `app.js` | `server.js` | `/api/follow`، `/api/follow-requests/*` | `follows`، `follow_requests` | — | reels-follow | شغالة |
| البروفايل والغلاف | `#paneMe`، `#profScreen` | `server.js` | `/api/profile/:username` (+ followers/following)، `/api/me/profile`، `/api/me/avatar`، `/api/me/cover`، `/api/me/privacy` | `users` | — | screens-audit | شغالة (تصميم جديد 2026-12-10) |
| إشعارات + Push | `push.js` | `src/push.js`، `src/fcm.js` | `/api/notifications`، `/api/push/*` | `notifications`، `push_subs`، `device_tokens` | الاشتراك مربوط بالجلسة | msg-push، call-push، reel-notify | شغالة |
| حظر وبلاغ | `app.js` | `server.js`، `src/admin.js` | `/api/block`، `/api/report` | `blocks`، `reports` | حد بلاغات لكل حساب ولكل IP | report-rate-limit | شغالة |

## المكالمات

| الميزة | الواجهة | السيرفر | WebSocket / API | الاختبارات | الحالة |
|---|---|---|---|---|---|
| مكالمة فيديو فردية `/vc` | `vc.html`، `vc.js`، `call.css` | `server.js` | ws: `call_invite/accept/decline/cancel/end/...`؛ `GET /api/calls/ice` | vc-call، vc-page، call-ui، call-server | شغالة؛ من غير TURN ممكن ماتوصلش على بعض شبكات الموبايل |
| مطابقة عشوائية (omtv) | كارت في الألعاب | `server.js` | ws | vc-page | شغالة |
| TURN | — | `GET /api/calls/ice` بيقرا `TURN_URLS` + (`TURN_SECRET` أو `TURN_USER`/`TURN_PASS`) | — | phase0-security | جاهز في الكود؛ ناقص حساب TURN مجاني من صاحب الموقع |

## الألعاب

| الميزة | الواجهة | السيرفر | الأصول | الاختبارات | الحالة |
|---|---|---|---|---|---|
| قايمة الألعاب | `#paneGames` (`renderGames` في `app.js`) | — | — | games-screen، screens-audit | شغالة (تصميم جديد: وصف + «العب») |
| FC 1/2 كورة | `public/games/fc12/football.js` | `src/fc12-rooms.js` | `assets/goal.glb`، `ball-tex.glb`، `player-run-low.glb`، `grass.jpg`، 4 أصوات. `ball.glb` القديم لسه في الفولدر ومش مستخدم | football-game، fc12-rooms، games-screen (بيفحص كل أصل اللعبة بتطلبه) | شغالة |
| RC 1/2 سباق | `public/games/rc12/` | `server.js` (ws `race_*`) | — | race-game، race-online، race-server | شغالة |

## الإعدادات والإدارة والصفحات

| الميزة | الواجهة | السيرفر | API | الاختبارات | الحالة |
|---|---|---|---|---|---|
| الإعدادات (حساب، مظهر، بروفايل، خصوصية، محظورين، أمان، أجهزة، مساعدة، عن وصلة، خروج) | `#paneSettings` | `server.js`، `src/accounts.js` | `/api/me/*` | screens-audit | شغالة |
| الثيمات الستة (فاتح، غامق، ذهبي، محيط، زمردي، وردي) | `theme.js`، `modes.css` | — | — | screens-audit (فاتح/غامق) | شغالة |
| اللغة (عربي/إنجليزي) | `lang.js` | — | — | lang | شغالة |
| لوحة الإدارة | `admin-panel.js` | `src/admin.js` | `/api/admin/*`، `/api/stats/*` (11) | security-fixes | شغالة؛ إعادة تصميم التبويبات: لسه |
| رسالة الترحيب (ميديا الأدمن) | `gate.html`، `gate.js`، `gate.css` | `server.js` | `/api/greeting/*` | greeting-fixture | شغالة |
| المقدمة القصيرة | `intro.js`، `intro.css` | — | — | screens-audit | شغالة |
| الخصوصية والمساعدة وعن وصلة | `privacy.html`، `help.html`، `about.html` | `src/page-shell.js` | — | page-shell | شغالة |
| تطبيق أندرويد | `apk/`، `android/` | `server.js` (`/app/wasla.apk`، `/app/version.json`) | — | force-update | الـ APK موجود؛ بناء نسخة جديدة محتاج مفتاح التوقيع (مش متاح هنا) |
| النسخ الاحتياطي | — | `src/backup*.js`، `scripts/backup.mjs`، `scripts/restore.mjs` | `/backup-pull/*` (بمفتاح سري) | backup-pull، offsite-roundtrip | شغالة |

## اللي مش موجود عن قصد

- محرك امتحانات «التفوق»: مش جزء من وصلة (قرار صاحب الموقع 2026-12-10).
- أي خدمة مدفوعة.


## إعادة التصميم (ديسمبر 2026): هوية كل قسم

| القسم | الهوية | الملفات | الاختبارات |
|---|---|---|---|
| الدخول | هادي وواثق، كارت واحد | `auth.css` | screens-audit، e2e |
| الشات الفردي والجروبات | مركّز وسريع: فقاعات واضحة، كبسولة إيموجي، شيبس إجراءات، مرفقات ببلاطات ملونة، نوافذ تأكيد من تحت | `chat.css`، `palette.css` | chat-actions-ui، chat-recovery، jump-new-ui، groups |
| الاستكشاف (الفيد) | اكتشاف ديناميكي: شريط منقّط، بحث عايم، تابات بخط تحت، شيبس فلتر، تعليقات بفقاعات | `explore.css` | no-hashtags-explore، features، screens-audit |
| القصص | بصرية ومؤقتة: عارض ملء الشاشة، والصفحة ورا بتغمق على الشاشات العريضة | `stories.js`، `explore.css` | section-shots |
| الريلز | غامر: مسرح فيديو، والعمود الجانبي لازق في الفيديو بالعرض | `reels.html` | reels، screens-audit |
| البروفايل | معبّر: غلاف كامل، صورة كبيرة فوق الغلاف، شبكة مربعة، لوح المتابعين | `profile.css` | screens-audit، section-shots |
| المحفوظات | مجموعة صور مربعة + حالات فاضي/تحميل/خطأ حقيقية | `profile.css`، `app.js` (`openSaved`) | section-shots |
| النشر | استوديو: بلاطات نوع بأيقونة، ورقة كتابة كبيرة، أدوات شيبس، بيتبع الثيم | `publish.css`، `publish.html` | publish-page |
| الألعاب | مرح: بلاطات مرسومة (ملعب، أسفلت، نقط) | `games.css` | games-screen |
| الإعدادات | نضيفة ومنظمة: مجموعات بعنوان، كروت بحد رفيع، خط فاصل واحد | `sections.css` | screens-audit |
| الإدارة | احترافية وبيانات: شريط جانبي، فاتح/غامق، سجل إجراءات، نسخة احتياطية | `src/admin.js` | admin-ui |

قرار المالك اللي اتساب زي ما هو: جرس الإشعارات الداخلية اتشال في `ca37cd6` ومكانه أيقونة الألعاب؛ الـAPI (`src/routes/notifications.js`) باقي ومفيش بيانات اتمسحت.
