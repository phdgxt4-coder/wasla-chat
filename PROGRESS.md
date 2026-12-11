# حالة الشغل على وصلة (Wasla)

آخر تحديث: 2026-12-11 (توقيت القاهرة)
آخر بناء لكود التطبيق اتأكد عبر `/healthz`: `286646d297fb` (نشر Wasla مع واجهة موافقة Gemini؛ تفاصيل التحقق تحت).
الاختبارات الحالية: شوف «تسوية النسخ» وآخر تشغيل كامل تحت.

## تسوية النسخ (2026-12-10، 7 مساءً)

- `origin/main` = النسخة المحلية = اللايف = `2395df18888e` (`/healthz`). مفيش تغييرات مرفوعة ناقصة، ومفيش تغييرات على اللايف مش في الريبو.
- `69bdcac22ebd` اللي كان مكتوب فوق كان سطر قديم في رأس الملف ماتحدثش، مش نسخة تانية. `1d2319cff7ec` هو المرحلة 4، و`2395df18888e` بعده مباشرة (إصلاح فورم الدخول).
- commit الأمان `cc184309fb8c` لسه جزء من تاريخ `main` (اتأكدنا بـ `git merge-base --is-ancestor`).
- سجل النشر على Railway: مفيش صلاحية مباشرة من هنا، فالتأكيد بيتم بمقارنة `build` في `/healthz` بالـ commit.
- تلات ملفات فيديو (`public/gate-fire.mp4` و`public/gate/fire.mp4` و`public/gate/scene0.mp4`) بتظهر «متعدلة» محلياً بسبب Git LFS بس (الملف حقيقي والريبو متوقع مؤشر). مش تعديل فعلي ومابيترفعش.

## جدول متابعة note_9-1

| المهمة | التنفيذ | الاختبارات | الرفع على GitHub | نشر Railway | التحقق على اللايف |
|---|---|---|---|---|---|
| المرحلة 0: سد الثغرات | خلص | phase0-security + 65/66 | `54a3e79` | اتنشر | `/healthz` = `54a3e79b5f0a` |
| المرحلة 1: فيديو في الجروب، تحديد وتحويل، تصدير الشات، سجل الشات للعضو الجديد، مهلة الإرسال | خلص | phase0-security أجزاء 6-7 | `8fc9497` | اتنشر | `/healthz` = `8fc949708309`؛ `/api/calls/ice` و`/api/chatvideo` = 401 من غير جلسة؛ `gcall.js` و`groups.js` الجداد متقدمين |
| المرحلة 2: مكالمة صوتية جماعية (لحد ٦) + مسار ICE/TURN | خلص | phase0-security جزء 8 | `8fc9497` | اتنشر | `/healthz` = `8fc949708309`؛ `/api/calls/ice` و`/api/chatvideo` = 401 من غير جلسة؛ `gcall.js` و`groups.js` الجداد متقدمين |
| المرحلة 3: تصدير الشات الفردي، صيغة الفويس في الجروب، كارت الإعدادات، خانات 16px، شيل الإنجليزي، اختبارين متصفح جداد | خلص | 66/67 بكروميوم حقيقي + gcall-ui + screens-audit | `69bdcac` | اتنشر | `/healthz` = `69bdcac22ebd`؛ على 390: placeholder عربي، الخط 16px، مفيش سكرول بالعرض، زرار المكالمة والتصدير موجودين |
| المرحلة 4: زرار «رسايل جديدة ↓»، ترتيب الرسايل السريعة، طابور السيرفر بدل الرفض | خلص | jump-new-ui (٣٠ رسالة ورا بعض: كلهم وصلوا، بالترتيب، ولا واحدة «فشلت») | [1d2319c](https://github.com/phdgxt4-coder/wasla-chat/commit/1d2319cff7ec) | اتنشر، `/healthz` build = 1d2319cff7ec | `jump-new.js` بيتقدم 200 ومتحمّل في الصفحة |
| تسوية النسخ + فحص الملفات + إصلاح games-screen | خلص | assets-integrity + games-screen + 70/70 | [a51b7f7](https://github.com/phdgxt4-coder/wasla-chat/commit/a51b7f7ce3e1) | اتنشر | `/healthz` = `a51b7f7ce3e1` |
| هوية لكل قسم (sections.css) + FEATURE_MATRIX | خلص (أول دفعة) | screens-audit + 70/70 | [d86cd41](https://github.com/phdgxt4-coder/wasla-chat/commit/d86cd41789ef) | اتنشر | `/healthz` = `d86cd41789ef`؛ تسجيل حساب اختبار حقيقي، الشات والألعاب والملف بالتصميم الجديد، 0 أخطاء JS |
| عنوان التحية في الثيمات الملونة + أزرار الملف الثانوية | خلص | screens-audit (فحص جديد للثيمات الست) + games-screen + chat-recovery | [3483b1c](https://github.com/phdgxt4-coder/wasla-chat/commit/3483b1c4040e) | اتنشر | `/healthz` = `3483b1c4040e`؛ في المتصفح على الثيم الدهبي: الإعدادات بس أساسي، وعنوان التحية `background-clip: text` في الست ثيمات |
| سياسة الخصوصية = الكود + ثيم صفحات الخصوصية والمساعدة وعن وصلة | خلص | privacy-consistency (جديد) + e2e | [bdc7a9d](https://github.com/phdgxt4-coder/wasla-chat/commit/bdc7a9deeb9b) | اتنشر | `/healthz` = `bdc7a9deeb9b` |
| حدود الدخول + بصمة الـAPK + المستندات (DATABASE, SECURITY, DEPLOYMENT, TESTING, PROJECT_STRUCTURE) | خلص | login-throttle (جديد، 15/15) + assets-integrity (105) | [c6901cc](https://github.com/phdgxt4-coder/wasla-chat/commit/c6901ccba048) | اتنشر، `/healthz` = `c6901ccba048` | على اللايف: تزوير `X-Real-IP` ماشالش الحظر؛ بصمة `/app/wasla.apk` = `version.json` |
| الإعدادات بمجموعات + صفحة 404 عربية (نفس الرد للمسارات المخفية) + كارت القصة الفاتح | خلص | not-found (جديد) + screens-audit (360/390/1280) + تشغيل كامل 70/72 والاتنين الباقيين (force-update وkeyboard-composer، مهلة «app opens» تحت الضغط) عدّوا لوحدهم | [f224a79](https://github.com/phdgxt4-coder/wasla-chat/commit/f224a79b4613) | اتنشر، `/healthz` = `f224a79b4613` | على اللايف: بصمة رد 404 لصفحة مش موجودة = `/a/<توكن غلط>` = `/sg/<غرفة مش موجودة>`؛ الإعدادات بأربع مجموعات على الثيم الدهبي |
| اختبار حمل معزول 50 → 1000 | خلص (محلي بس) | `scripts/loadtest.mjs`: 2500 رسالة على 1000 اتصال، 0 ضياع، 0 تكرار، 0 خارج الترتيب، ack p95 = 78ms | (الـcommit ده) | — | مااتشغلش على الإنتاج عن قصد؛ الحدود في `docs/LOAD_TEST.md` |
| إعادة التصميم الجذرية لكل الشاشات | اتعمل فحص آلي (8 شاشات × 8 عروض × فاتح/غامق) واتصلح اللي طلع؛ إعادة رسم كل شاشة من الأول لسه | screens-audit | — | — | — |
| ملف المتطلبات الموحد docs/REQUIREMENTS_MASTER.md (كل مصادر note_9-1 مصنفة: أساسي/عالي/اختياري/مرفوض/متعارض) | خلص | — | `c5851cee76f0` | اتنشر | — (مستند) |
| المرحلة A: ألوان الثيمات الستة من الجدول المعتمد (tokens.css)، الداكن افتراضي لأي حد ماختارش، مكوّنات ui.css/ui.js (سحب اللوح لتحت يقفله)، modes.css من 195KB لـ5.6KB | خلص | الحزمة الكاملة 79/80 (force-update بيقع تحت الضغط بس ونجح لوحده ٣ مرات)؛ screens-audit 6 ثيمات × 360/390/1280/844x390 | `c5851cee76f0` + `90f6c61dbf5c` | اتنشر (sw v86) | `/healthz` = `90f6c61dbf5c`؛ الرئيسية والنشر والمساعدة والخصوصية وعن وصلة بالثيم الصح في الداكن/الفاتح/الذهبي، مفيش أخطاء سكربت ولا سكرول بالعرض |
| المرحلة A (تصحيح): نصوص مختفية في الفاتح (عناوين وأسئلة صفحات المساعدة/الخصوصية/404) + كلام لوحة الصورة في الدخول على الكمبيوتر؛ فحص تباين جديد لكل نص ظاهر في كل الثيمات + الصفحات التلاتة اتضافت لفحص الشاشات | خلص | screens-audit (فحص التباين الجديد عدّى في كل الشاشات والثيمات) | (في الـcommit ده) | | |
| شخصية بصرية (مرحلة 1): كل زرار ليه دور (أساسي/ثانوي/خطر/نجاح/اجتماعي/إبداعي/تنقل/وسائط) في personality.css، رد فعل للضغط واللايك والمتابعة (نقط بتطير)، الهدهد رسول وصلة بـ7 وضعيات أصلية (tools/mascot.py) في الحالات الفاضية للشات والاستكشاف والمحفوظات والألعاب وصفحة 404 | خلص | الحزمة الكاملة 79/79؛ screens-audit (8 عروض 320→1920 × فاتح/غامق، تباين 3:1) كله عدّى | [a886e6c](https://github.com/phdgxt4-coder/wasla-chat/commit/a886e6c) (ودمج 7b33ad8) | اتنشر، `/healthz` = `7b33ad85f9a3` | على اللايف: personality.css وui.js مطابقين للمستودع، الـ7 رسومات 200، sw = v89، صفحة 404 الهدهد اتحمل في 390/1280 |
| اختبار force-update بيقع تحت ضغط الحزمة الكاملة («شاشة التطبيق فتحت») | مفتوح: محتاج تتبّع السبب | بينجح لوحده | — | — | — |
| TURN مجاني (حساب Metered) | محتاج حساب من صاحب المشروع | — | — | — | — |
| التحية: مفيش زرار تخطي | قرار قديم من صاحب المشروع (gate.js: «الصوت لازم يوصل آخره عشان الحساب يفتح»)، بتقفل لوحدها بعد حوالي 21 ثانية. ده بيتعارض مع «ماتحبسش المستخدم» في الرسالة الأخيرة، فمحتاج قرار: يفضل كده ولا زرار تخطي بعد كام ثانية | — | — | — | — |
| حذف الحسابات غير النشطة | الكود جاهز (17 يوم + تحذير قبلها بـ7) بس مقفول على `dry` في server.js؛ تفعيله قرار صاحب المشروع | account-rules | — | — | سياسة الخصوصية بتقول إن مفيش حذف تلقائي |
| تصميم شاشة النشر «استوديو» + المتابعين + المحفوظات | خلص | publish-page، features، e2e، page-shell، feature-loader، section-shots | `6976fc8272eb` | اتنشر | `/healthz` = `6976fc8272eb`، sw v71 |
| نوافذ التأكيد والتحويل (لوح من تحت على الموبايل) + Escape | خلص | chat-actions-ui، e2e، features | `ad1cf8b01d8b` | اتنشر | اتشاف ضمن البيلدات اللي بعده |
| فحص الشاشات بالعرض (844×390 و1024×768) | خلص | screens-audit: 54 شاشة، 0 مشاكل | `663cc328b6ed` | — (اختبار بس) | — |
| الإعدادات: خط فاصل موحّد وكروت بحد رفيع | خلص | screens-audit، features | `9f3a81cfe0a0` | اتنشر | ضمن البيلدات اللي بعده |
| الدخول: الجهاز الموثوق مايتقفلش بسبب هجوم على الاسم | خلص | login-throttle (22 فحص)، sessions، security-fixes، migrations، phase0-security، e2e | `621921162592` | اتنشر | ضمن البيلدات اللي بعده |
| TURN: فحص البيئة | اتفحص على اللايف: `turn:false`، STUN واحد، مفيش بيانات TURN | — | `02c50a77afa4` (توثيق) | — | `GET /api/calls/ice` بحساب التجربة |
| اختبار حمل 50/100/250/500/1000 (معزول) | خلص: 0 ضياع، 0 تكرار، 0 ترتيب غلط؛ ack p95 عند 1000 = 248ms | scripts/loadtest.mjs | `02c50a77afa4` (docs/LOAD_TEST.md) | — | — |
| تقسيم server.js: المرحلة الأولى (الإشعارات وICE لـsrc/routes) | خلص من غير تغيير سلوك | phase0-security، reel-notify، features، e2e، privacy-consistency | `02c50a77afa4` | اتنشر | — |
| عارض القصص على الشاشات العريضة: الصفحة ورا بتغمق | خلص | section-shots | `c956dc2bc2f7` | اتنشر | `/healthz` = `c956dc2bc2f7`، sw v74، المحفوظات والنشر اتشافوا على اللايف |
| ترتيب الرسايل عند المستلم: فك التشفير بالدور + منع التكرار بالـid | خلص (اتكشف من jump-new-ui تحت ضغط الحزمة الكاملة: 1,4,5,6,2,3) | jump-new-ui ×4 (منها مرة مع e2e وfeatures بالتوازي)، outbox، chat-actions-ui | (الكوميت ده) | | |
| الحزمة الكاملة (74 ملف) | 72 نجحوا من أول مرة؛ privacy-consistency (قراءة src/routes) وjump-new-ui (الترتيب) اتصلحوا وعدّوا | npm test | | | |
| التعليقات: فقاعات باسم و@، خانة كبسولة، Enter يبعت، تأكيد مسح من وصلة بدل confirm المتصفح | خلص | section-shots (comments) | `8f38b9f84578` | اتنشر (sw v77) | — |
| لوح المرفقات: شبكة 4 أعمدة ملونة، Escape يقفل، 520px على الكمبيوتر | خلص | section-shots (attach) | `9cdc81264421` | اتنشر (sw v78) | — |
| إجراءات الرسالة: الإيموجي سطر واحد بيتسحب، زراير 44px، المسح بلون الخطر | خلص | section-shots (msgacts) | `ab39a382cfd9` | اتنشر | — |
| جرد الشاشات docs/SCREENS.md + FEATURE_MATRIX (هوية كل قسم) | خلص | — | `d549b5444311` | اتنشر (sw v79) | `/healthz` = `d549b5444311`؛ حساب التجربة wasla_qa_1210 اتمسح بعدها (الدخول بيرجع invalid_credentials) |
| الموبايل بالعرض: فلاتر المحادثات كانت مضغوطة تحت «محادثة جديدة»؛ زرار «نشر» في شريط الريلز كان دايرة مليانة وكلمتها باهتة | خلص | screens-audit (فاتح/غامق/ذهبي، 390 و844×390 و1280) | `406aee7751f2` | اتنشر (sw v80) | `/healthz` = `406aee7751f2` |
| المكالمات: نغمة رنين للوارد وانتظار للصادر ومشغول، اهتزاز، إشعار متصفح للمكالمة الواردة والفائتة، «مكالمة فائتة»/«مردّش»/«رفض المكالمة»، وفك حالة «مشغول» لما المتصل يقفل بدري | خلص | call-sounds، call-webpush، call-ui، call-server، vc-call، call-push | `9f91c34c93fb` | اتنشر (sw v82) | `/healthz` = `9f91c34c93fb` |
| البلاغات: شاشة بلاغ بأسباب بدل نافذة المتصفح، بلاغ على المنشور والتعليق (أعمدة إضافية post_id وcomment_id)، قائمة بلاغات الأدمن فيها النوع والمقتطف و«خلّصته» | خلص | content-report، features، security-fixes، e2e | `9f91c34c93fb` | اتنشر | `/api/posts/1/report` بدون جلسة = 401، `/report.css` = 200 |
| أهداف لمس 44px (تبويبات/فلاتر الاستكشاف والأقسام)، صياغة مصري، تحديث سياسة الخصوصية لإشعارات المكالمات، docs/GAP_ANALYSIS.md | خلص | screens-audit، privacy-consistency، assets-integrity | `9f91c34c93fb` | اتنشر | فحص لايف 390/1280 فاتح وغامق: الخطأ الوحيد 401 لفحص الجلسة وانت مش داخل (متوقع) |
| دمج commits المالك (مساعد Gemini `5074482`، `dee31dc`) بدون force-push؛ حل تعارض package.json وprivacy.html مع الحفاظ على الاتنين | خلص | gemini، privacy-consistency، race-game وكل اختبارات المكالمات والبلاغات | `9f91c34c93fb` | اتنشر | `/healthz` = `9f91c34c93fb` |
| المكالمات: إعادة تفاوض ICE تلقائي لما الشبكة تقطع أو تتغير (لحد مرتين) بدل ما تفضل «الاتصال بيه ضاع» | خلص | vc-call (ufrag جديد + فضلت connected + الفيديو شغال)، call-ui، call-server | `22830b7597ef` | اتنشر (sw v83) | لايف `a568f5578999` (فيه الـ commit ده + PR المالك #13): `vc.js` فيه iceRestart |
| لوحة الإدارة: تبويب «البلاغات» بعداد المفتوح + «خلّصته» + «احذف المنشور»، وكل ده في السجل؛ وإصلاح المساحة البيضا تحت التبويبات على الموبايل | خلص | admin-ui (390/1280 فاتح وغامق، 404 لغير الأدمن، السجل) | `22830b7597ef` | اتنشر | `/a/<غلط>/api/reports` = 404 |
| تشغيل كامل بعد الدمج (78 ملف اختبار) | خلص | 62 نجحوا في التشغيل الكامل؛ 16 وقعوا لأن ديسك جهاز الاختبار اتملى (فولدرات مؤقتة قديمة)، وبعد مسحها الـ16 نجحوا كلهم لوحدهم | `a568f5578999` | — | مفيش اختبار متعطّل |
| عطل تشغيل بعد PR #15: app.js بيربط #botConsentRevoke اللي اتشال فالتطبيق بيقف عند «بنتأكد من جلسة دخولك…» | اتصلح بـ PR المالك #16؛ ضفت اختبار dom-ids بيمسك أي ربط لعنصر مش موجود + sw v84 عشان الأجهزة تاخد الإصلاح | dom-ids (بيفشل على النسخة المكسورة وبينجح دلوقتي)، call-ui، force-update | `e53d3fb9bc15` | اتنشر (sw v84) | `/healthz` = `e53d3fb9bc15`؛ الصفحة اللايف من غير أخطاء جافاسكريبت 390/1280 فاتح وغامق |

## 2026-12-10 — سياسة الأمان (CSP) في صفحة الدخول

- فحص اللايف في متصفح حقيقي طلّع خطأ في الكونسول: `onsubmit="return false"` على فورم الدخول بيتمنع من سياسة الأمان (`script-src 'self'`). الكود كان بيعمل `preventDefault` أصلاً، فالسطر ده كان بيعمل خطأ بس. اتشال من غير ما نضعف السياسة.

## 2026-12-10 — المرحلة 4: رسايل سريعة ورا بعض

- عطل حقيقي اتلقى بالاختبار: ٣٠ رسالة ورا بعض في الشات الفردي، وصل منهم ١٣ بس، والباقي فضل في صندوق الصادر وبعد ١٥ ثانية اتعلم «فشلت». السبب: حد السوكيت (٤٠ حدث في ١٠ ثواني، والكتابة بتتحسب) كان بيرد `rate_limited` من غير `cid`.
- الحل على السيرفر: رسايل الشات اللي بتعدّي الحد بتستنى في طابور لكل اتصال (سقف ٥٠) بنفس ترتيبها وبتتنفذ أول ما يفضى مكان، ومعاها `msg_queued` للجهاز عشان يمد مهلة التأكيد. لو الطابور اتملى، الرفض بقى فيه `cid` و`retryMs` والجهاز بيعيد لوحده (لحد ٦ مرات).
- عطل تاني: الترتيب. التشفير async فرسالة ٢ كانت ساعات توصل بعد ٣ و٤. الفردي بقى بيشفّر بالدور، والجروب بيبعت النصوص بالدور.
- زرار «رسايل جديدة ↓» (`public/jump-new.js`) في الفردي والجروب: لو انت فوق بتقرا، مابنشدكش لتحت، والزرار بيعد الجديد (من الطرف التاني بس)، وتحميل الرسايل الأقدم مابيتحسبش.

## 2026-12-10 — ملاحظة مهمة عن الاختبارات

- اختبارات المتصفح (call-ui، composer-layout، football-game وغيرهم) كانت بتتخطى نفسها بصمت لما كروميوم مش في `/usr/bin`. اتشغلت كلها بـ`CHROME_BIN=~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`: 66 من 67 عدّت، والفاشل الوحيد `games-screen` (قديم، `ball.glb`).
- `test/gcall-ui.mjs`: ٣ تابات كروميوم بميك وهمي، الجرس، الانضمام، WebRTC `connected` بين كل اتنين، الصوت واصل، الميك، الخروج، والتباين ≥ 4.5 في الست أوضاع.
- `test/screens-audit.mjs`: الدخول، 404، الشات، الجروبات، الاستكشاف، أنا، الإعدادات، الريلز × 320/360/390/430/768/1024/1280/1920 × فاتح/غامق. طلع: خانات الدخول 15.5px، كلمة Spam، placeholder إنجليزي، كارت الإعدادات فاضي لما الإعدادات تتفتح من الراوت، وخطأ في intro.js. كله اتصلح والفحص بقى نضيف.

## 2026-12-10 — المرحلة 1 و2: ميزات الجروب والمكالمة الجماعية

- فيديو في الجروب: `POST /api/chatvideo` (لازم جلسة، 30 ميجا افتراضي `CHAT_VIDEO_MAX`، 20 في الساعة، فحص المساحة). الفيديو بيتشفّر على الجهاز قبل الرفع، والسيرفر بيشيل بايتات مقفولة بس. الملف بيتربط برسالة واحدة (`attached=1`)، ومابيشتغلش لوحده ولا بصوت أوتوماتيك. بيظهر في تاب الوسائط.
- عمود إضافي `group_messages.forwarded` (مفيش حذف). وضع «تحديد» للرسايل (نسخ / تحويل لجروب تاني)، والتحويل بيعيد التشفير لمفتاح الجروب التاني وبيتعلم «↪ محوّلة».
- «صدّر الشات كملف نصي» من إعدادات الجروب: كل الرسايل بتتسحب وتتفك على الجهاز وبتنزل `.txt`؛ ولا حرف واضح بيوصل السيرفر.
- كل طلب للسيرفر ليه مهلة (20 ثانية، 120 للملفات)، والرسالة مش بتتعلم «اتبعتت» غير لما السيرفر يرد؛ غير كده بتبقى «فشلت» وتقدر تعيدها.
- مكالمة الجروب الصوتية: `src/gcalls.js` + `public/gcall.js` (بيتحمّل لما يتحتاج بس). زرار سماعة في راس الجروب، جرس للأعضاء، نقطة خضرا لو فيه مكالمة شغالة. كل جهاز متوصل بالباقيين مباشرة، والسيرفر بيعدّي رسايل الاتفاق بين المشاركين في نفس المكالمة بس، وبيتأكد من العضوية مع كل رسالة. الحد ٦.
- `GET /api/calls/ice` (لازم جلسة): STUN مجاني دايماً، و TURN لو اتحط `TURN_URLS` مع `TURN_SECRET` (باسورد مؤقت ٦ ساعات) أو `TURN_USER`/`TURN_PASS`. مكالمة الفيديو الفردية بقت بتستعمله برضه.

## 2026-12-10 — المرحلة 0: سد الثغرات المؤكدة (من note_9-1)

- الرفع المقطّع: فحص المساحة الفاضية قبل البدء وفي كل جزء (507 `storage_full`)، حد لكل حساب (رفعين مفتوحين و100 ميجا) وحد عام (400 ميجا) قابلين للتغيير من البيئة، والأجزاء بتتمسح مع أي خطأ. حد JSON العام نزل من 25 ميجا لـ1 ميجا، والمسارات اللي محتاجة أكبر (القصص 5 ميجا، موسيقى القصص 28 ميجا) ليها حدها لوحدها.
- «ماتظهرش السجل للأعضاء الجداد» بقت متطبقة على السيرفر: عمودين إضافيين `group_members.history_from` و`join_epoch` (مفيش حذف). الرسايل والملفات اللي قبل الانضمام مابتتبعتش، ومفاتيح الفترات القديمة مابتتقبلش. مسار جديد `POST /api/groups/:id/members/:username/history` للأدمن بس، وزرار «ابعت سجل الشات» في قايمة الأعضاء: جهاز الأدمن بيلف المفاتيح القديمة والسيرفر بيرفع الفلتر.
- مفتاح الاسترجاع مابقاش بيوصل السيرفر: `reset/confirm` بيرفض `recoveryKey` (400 `use_device_recovery`). المسار الجديد `/api/password/recovery/challenge` و`/confirm`: الجهاز بيفتح النسخة المقفولة بالمفتاح، بيثبت امتلاك المفتاح الخاص بـECDH مع مفتاح مؤقت من السيرفر، وبيبعت المفتاح ملفوف بالباسورد الجديد. ده كمان طريق الاسترجاع للحسابات اللي مالهاش إيميل (زرار «معايا مفتاح الاسترجاع»). الأسماء اللي مش موجودة بتاخد رد بنفس الشكل وثابت.
- حد الدخول: بقى مربوط بـ`X-Real-IP` اللي Railway بيحطه (والرجوع لـ`req.ip`). ٥ غلطات من نفس المكان على نفس الاسم = 429 قبل ما الباسورد يتراجع، وسقف ٥٠ للاسم من كل الأماكن، وعدّاد عام (٣٠٠ فشل/ربع ساعة) بيضيّق الحدود. صاحب الحساب من مكان تاني مابيتقفلش. ده بيغيّر القاعدة القديمة «الباسورد الصح دايمًا بيدخل» من نفس المكان المقفول بس.
- `/p/:id` لزائر مش داخل بيرجع نفس الصفحة سواء المنشور موجود أو لأ. `/api/stats/blob-page` مقفولة افتراضياً (`BLOB_PAGE=1` يفتحها). توكنات الإشعارات واشتراكات المتصفح بقت مربوطة بالجلسة؛ حساب تاني مايقدرش ياخدها طول ما الجلسة شغالة (409 `token_in_use`)، والخروج بيفكها.
- الاختبار: `test/phase0-security.mjs` (أول حاجة في `npm test`). 65 من 66 مجموعة عدّت محليًا؛ `test/games-screen.mjs` فاشل من قبل التغيير ده (بيدوّر على `assets/ball.glb` واللعبة بقت بتستعمل `ball-tex.glb`)، ماتلمسش.
- اتنشر واتأكد على اللايف: `/healthz` بيرجع `54a3e79b5f0a`. `/api/stats/blob-page` = 404، `/p/1` و`/p/99999999` نفس الصفحة 401، `reset/confirm` بمفتاح = `use_device_recovery`، JSON 2 ميجا = 413، ٥ غلطات دخول ثم 429، وتغيير `X-Real-IP` من العميل مابيعدّيش الحد (Railway بيكتب الهيدر بنفسه).

## 2026-12-10 — FC 1/2 أونلاين: غرفة بكود بين لاعبين (المرحلة 2)

- السيرفر: `src/fc12-rooms.js` — غرفة بكود 4 حروف، لاعبين اتنين، السيرفر هو اللي بيلعب الماتش (20 هرتز) وبيبعت سنابشوت 10 هرتز، و`fc12:end` بالنهاية من عنده. `server.js` فيه `fc12Handle` + حلقة 50ms + حد رسايل لكل اتصال. اختبار `test/fc12-rooms.mjs` (23 فحص).
- المتصفح: زرار «أونلاين» جوه اللعبة → «اعمل ماتش» يطلع كود، أو اكتب الكود و«ادخل». صاحب الغرفة side 0 والضيف side 1. التحكم بيتبعت `fc12:input` كل 100ms (عصا، جري، شوت بالقوة، تمرير، بينية)، والحركة والنتيجة بتيجي من سنابشوت السيرفر بدل المحاكاة المحلية. نفس الـ22 لاعب ونفس الكاميرا والتحكم.
- اختبار `test/football-game.mjs` بقى بيعمل ماتش أونلاين حقيقي: حسابين على سيرفر مؤقت، صفحة كروميوم حقيقية عند 390 كصاحب غرفة + عميل WebSocket تاني كضيف، ويتأكد إن الكود 4 حروف، الضيف side 1، السنابشوت فيه 22 لاعب، والنتيجة على الشاشة = نتيجة السيرفر.

## 2026-12-10 — FC 1/2: اللاعب المجسّم بيتحرك على الملعب (skin + Run_03)

- الأصل: `player-rigged-char1.glb` فيه الحركة الحقيقية `Armature|Run_03|baselayer` (25 مفتاح، 0.83 ثانية، 24 عظمة). نسخة `-v2-clip0` مفيهاش غير وضع ثابت (مفتاح واحد) فمش بتجري.
- الحجم: سبب الثقل كان تكستشر 4096×4096 PNG (15.5 ميجا). صغّرناه لـ1024 JPEG → `player-run-small.glb` 1.87 ميجا، وبعد تبسيط الشبكة → `player-run-low.glb` 652 كيلو و7,593 مثلث، بنفس العضم والحركة.
- المحرّك: `glbSkin` بيقرأ POSITION/NORMAL/UV/JOINTS_0/WEIGHTS_0 والعضم والحركة (وبيفكّ الـaccessors المتشابكة بـbyteStride)، و`skinPose` بتحسب 24 مصفوفة عضم لكل لاعب حسب فازه في دورة الجري، وشيدر جديد `prog3` بيحرّك الرؤوس بالعضم ويلوّن قميص الفريق (ذهبي / أزرق). لو الملف ماجاش، اللاعب المكعّب القديم بيفضل شغال.
- الاختبار: `test/football-game.mjs` بقى بيتأكد إن الموديل بيتحمّل (24 عظمة، 0.83 ثانية، 20+ عقدة متحركة)، وإن الوضع المحسوب أرقامه سليمة ومش NaN، وإن طول اللاعب بين 1.1 و2 متر، وإن الرجلين مفتوحتين في وضع الجري.

## قواعد الشغل

- أي دفعة على `main` بتنشر على اللايف. مفيش دفعة قبل ما `npm test` يعدّي.
- قبل كل دفعة: `fetch` + `rebase` على `origin/main`، ومفيش force push، ومفيش رجوع لتغيير مش مني.
- لو حصل تعارض في نفس السطور مع الوكيل التاني: البند يتوقف ويتبلّغ بالملف والسطور، وأكمل بند تاني.
- كل بند لوحده في كوميت لوحده، عشان يسهل تتبعه أو رجوعه.

## قاعدة النشر (اقرأها قبل أي نشر)

- **كل نشر لازم يتبعت بـ `commitSha` صريح. ممنوع أي نشر من غير sha.**
- على خدمة `wasla-chat`، النشر من غير sha (`serviceInstanceDeployV2` من غير `commitSha`) بيحلّ على الكوميت `982fe65` (5 ديسمبر) مش على رأس `main`، والبناء ده بيكراش-لووب: عند `982fe65` سطر `src/db.js:75` بيعمل `CREATE INDEX messages_to_status ON messages(to_id, status)`، والعمود `status` اتمسح بعد كده في شغل الخصوصية، فالإقلاع بيموت بـ `SqliteError: no such column: status` (بيتبلّغ على `src/db.js:42`) والموقع بيرجع 502.
- الحادثة: 2026-12-09 06:43 القاهرة. رجّعناها بنشر مثبّت على `70b33f94256e` الساعة 06:47.
- بعد أي نشر: اتأكد إن `/healthz` بيرجّع `.build` مساوي للـ sha اللي بعتّه.

## كوميتات الجولة (من الأقدم للأحدث)

| الكوميت | إيه اتعمل | الدليل |
| --- | --- | --- |
| `e2d1f98` | تطبيق طبقة تصميم عمر (modern.css) على التطبيق والريلز والنشر + sw v5 | لايف |
| `98fe825` | أوفرلاي النشر بيملا ارتفاع الشل (مفيش فراغ ميت تحت الكومبوزر) | لايف 390/768 |
| `686e366` | أوفرلاي النشر بيقف جنب شريط التابات في الشاشات العريضة | لايف 768 |
| `11c9764` | مالك صوت واحد بين الشل وصفحة الريلز، وأغنية الريل بتشتغل من `music_start` لمدة `music_len` | لايف |
| `e2d1f98` + `9b05168` | ملف `modern.css` الأحدث من عمر (30298 بايت، سوبرسِت كامل: 0 سيلكتور ناقص + 82 جديد) + sw v7 بكاش ميديا محدود + perf.css/perf.js | مقارنة الملفات سيلكتور بسيلكتور |
| `88d70d8` | الفيديو بيملا الشل بـ cover (شال الشريط الأبيض)، الأرقام الصفرية اختفت، اسم صاحب الريل وزر المتابعة في سطر واحد، الكابشن/عرض المزيد/الصوت/شريط التقدّم مترتّبين فوق بعض | قياس لايف 390: 732-762 / 768-790 / 796-820 / 833-836، مفيش تراكب |
| `f8b8330` | كل نسبة فيديو (بورتريه/لاندسكيب/مربع) بتملا الشل بـ cover بدل contain | قياس لايف 390 و768 على التلات نسب |
| `9e5a6bc` | الريل بيملا العرض كامل جوه التطبيق (تابلت كمان) بلا أعمدة سودا، تنبيه الصوت بيظهر ويختفي، مكان السكرول محفوظ لكل تاب، كاش للبروفايل، سكيليتون للاستكشاف، فيديوهات الاستكشاف ماتسحبش ميتاداتا | لايف 768: الريل بعرض الشاشة كامل |
| `857e705` | البروفايل بيتسكرول لآخر بوست، أي أفاتار بيفتح بروفايل صاحبه، أول محاولة بوستر | لايف 390: كونتينر البروفايل اتسكرول لآخره |
| `e0a0a27` | الاسم مابيفتحش البروفايل خلاص (كارت البوست والتعليقات والريلز) — الصورة بس | لايف: الكارت والاسم مش زرار |
| `3a3f8f0` | بوستر أول فريم لكل كارت فيديو (Cloudinary `so_0/*.jpg`) | الكود لايف، بس الصورة نفسها مابتحمّلش في المتصفح |
| `78773a0` | كارت الفيديو = `<img class="post-poster">` فوق `<video preload="none">` + زرار تشغيل | لايف: 30/30 كارت عندهم src، بس `naturalWidth = 0` وارتفاع 16px |
| `015f3a4` | `/publish` دايركت بقى 302 → `/?publish=1` والتطبيق بيفتح أوفرلاي النشر جواه؛ الصفحة المستقلة للـ embed بس | لايف: 302 + أوفرلاي مفتوح عند 390 |
| `3879d6a` + `e9e34ac` | الإلغاء شغال في مرحلة تحضير الفيديو (`state.cancelled`)، وشريط الحالة بيفضل "بنلغي…" | لايف 390: فيديو 1080p → إلغاء عند 4% → "الرفع اتلغى" ومفيش بوست |
| `e1c2455` | المتابعة في الريلز بقت فورية زي اللايك (بترجع لو الطلب فشل) | لايف 390 على ريل حساب تاني: القلب في 1ms والـAPI 108ms |
| `cec7e16` | **راوت `/api/poster/:postId`**: السيرفر بيجيب أول فريم من كلاوديناري (بدون Referer) ويرجّعه same-origin بكاش سنة + ETag + كاش على الديسك + بلاسهولدر عند أي فشل | لايف 390: 30/30 كارت `naturalWidth 576 × 1024`، كارت كامل في الشاشة (131→714) وفيه فريم حقيقي |
| `74fbdd6` | صف الجروب في الشات بيبدأ من اليمين، ذيول الفقاعات متطابقة، ومفيش سكرول أفقي جوه المحادثة | لايف 768 و390 |
| `e9f1806` | أفاتار الفقاعة بقى فيه حرف مقروء في كل الثيمات (كان لونه زي الدايرة)، والاسم الإيموجي بياخد الحرف كامل | لايف 390 |
| `be6d3ea` | الفقاعة بتاخد عرض نصها هي (كانت متقصورة على 80% من عمود الاسم فالكلمة القصيرة كانت بتتقطع) | لايف 390 و768: «الوو» سطر واحد 67px |
| `0fea690` | نص الزرار الدهبي في وسطه البصري (الصندوق كان متمركز بس حبر العربي بيملا أعلاه) | لايف 390 و768: حفظ و«تغيير اسم المستخدم» |
| `f27f90c` | معاينة الشات بتقول نوع آخر رسالة (صورة / رسالة صوتية / ريل / منشور / رابط) بدل ما توري معرّف ملف أو لينك طويل | لايف 390 و768: عمرو «صورة»، مورا «رابط» |
| `492af97` | مشغّل الرسالة الصوتية بيعرض المدة اللي اتسجلت مع الرسالة بدل مدة عنصر الصوت (ملف WebM من المتسجل مابيعلنش مدته، فرسالة ٤ ثواني كانت تقرا 0:00 / 8:42:32، والسكرول كان بيقفز لآخر الملف) | لايف 492af97: 0:01 / 0:04 و0:02 / 0:04 وقت التشغيل (بعرض 600، مش 390/768) |
| `852f744` | فلاتر الاستكشاف بتلتف على سطر تاني بدل ما آخر شيب (الروابط) يتقطع عند حرف الشاشة - خمس شيب 434px في صندوق 368px | لايف 390: أربعة في سطر و«الروابط» تحتهم، مفيش قطع؛ 768: الخمسة في سطر واحد |
| `277fd9d` | الريلز خرجت من فيد الاستكشاف: الفيد بنى على السطح (`surface`) مش على علامة لكل بوست، فالاستيراد بينزل ريلز افتراضيًا ومحتاجش أي سكربت. صفحات البوستات (/p/:id) وتبويب الريلز زي ما هما | لايف 277fd9d: الاستكشاف فاضي (0 بوست) عند 390 و768، /p/659 بيفتح ويشتغل، تبويب الريلز شغال |

## آخر حاجة اتحلّت: بوستر الفيديو

المشكلة: كلاوديناري بيرفض طلبات الصور اللي جاية من المتصفح (Referer)، مع إن نفس الرابط بيرجع 200 `image/jpeg` 28023 بايت من غير Referer. فالكارت كان بيطلع أسود/16px.

الحل: الراوت بياخد `postId` بس وبيجيب `video_url` من الداتابيز، فمستحيل يبقى open proxy. مسموح بس حسابات كلاوديناري بتاعتنا، وبس مسار `/video/upload`، وبيرفض أي `..` في المسار الأصلي (كان فيه تسريب اتقفل قبل النشر). كاش على الديسك في `data/.posters`، فالتاني مش بيلمس كلاوديناري. أي فشل → بلاسهولدر SVG بحالة 200 عشان الكارت مايعطّلش الصفحة.

اختبارات: `test/posters.mjs` (13 تأكيد) متضافة لـ `npm test`.

## اللي جاي بالترتيب

1. `A13` — ✅ اتأكد برسالة حقيقية: الفقاعة ظهرت في 3ms والـAPI بيرد في 168ms، والرسالة اتسحبت بعدها. تجربة الإرسال الـoptimistic برسالة حقيقية على حساب تجريبي.
2. `A7` — مسار أغنية الريل من `/api/videos` لحد التشغيل، وإثبات ريل واحد بيشغّل الصوت.
3. `A3` — ✅ اتصلح واتأكد لايف 390 (آخر الأوفرلاي 776 = أول التاب بار 776)، وA10 لسه شغال.
4. ~~`A3`~~ — أوفرلاي النشر من جوه الريلز بيكسّر التاب بار.
4. `A5` — السايدبار عند 768 بيتشال من الجريد ويلزق تحت لما الريلز يفتح.
5. `A14` — 3G throttle، بروفايل أندرويد ضعيف، شات 200 رسالة، فيديو 60 ثانية، كولد ستارت بعد 10 دقايق في الخلفية.
6. `A6` (الباقي) — `width`/`height` لصور البوست.
7. قياس أداء: تبديل التابات بعد شيل أنيميشن الدخول المكرر، فيرتوالايزيشن للفيد الطويل، FPS حقيقي على فيد فيه محتوى، تحميل الريلز عند الفتح بس.

## تنظيف بقايا التجارب (اتعمل بالكامل)

- **228–236** (ريلز حساب التجربة): اتمسحوا في ترانزاكشن براوت مؤقت محمي بتوكن (كوميت `c68c5b1`)، والراوت نفسه اتشال في `dadb196` والمسار بيرجع 404 دلوقتي.
- **227**: بوست اتخلق من تجربة إلغاء الرفع عند 100% — اتمسح بملكية @amr.
- **237** و **238**: نفس الحالة في تجربتين تانيتين — اتمسحوا برضه.
- النتيجة: عدد بوستات @amr رجع **196** (زي ما كان)، ومفيش أي بوست id > 223، وإجمالي البوستات 197.
- الدرس المسجّل: أمسح البوستات قبل الحساب، مش بعده.

## إصلاح اتكشف من التنظيف

الإلغاء عند 100% كان بيسيب بوست منشور على السيرفر رغم إن الشاشة بتقول "الرفع اتلغى" (الكلاينت بيبعت abort بعد ما الطلب خلص). اتصلح بحاجتين: الكلاينت بيمسح البوست اللي اتعمل لو الإلغاء جه بعد الرد (`3204a4b`)، والسيرفر بقى بيرفض إنشاء البوست أصلًا لو التوكن اتلغى عبر `/api/uploads/:token/cancel` (`6a90fb1`). اتأكدت لايف: إلغاء عند 100% → "الرفع اتلغى" ومفيش بوست جديد (196 زي ما هي).

- كل الأرقام اللي فوق مقاسة على اللايف بعرض 390 (و768 حيث مكتوب) بكليكات حقيقية، مش تقديرات.
- `AUDIT.md` فيه حالة كل بند من بنود الأوديت بالدليل.

## سياسة كلاوديناري: مفيش كاش ولا بروكسي

- بوستر الفيديو بقى **تحويل 302** لرابط أول فريم على `res.cloudinary.com` — المتصفح بيجيب الصورة من الـCDN بتاعهم مباشرة. مفيش سحب على سيرفرنا ولا كاش على الديسك (اتشال في نفس الكوميت)، ومجلد `data/.posters` القديم بيتكنس عند التشغيل.
- مفيش توقيع (signed delivery) ممكن دلوقتي: الحسابات متسجلة كـ unsigned upload presets في `CLOUDINARY_ACCOUNTS`، ومفيش `api_secret` في البيئة. لو الحاجة بقت مطلوبة، لازم يتضاف سر لكل حساب.
- **ملاحظة سياسة مهمة (بند 4.1)**: الكود بيختار حساب الرفع حسب المساحة المتاحة — `src/video-hosts/index.js` بيرتّب الحسابات بـ `cap`/`reservePercent` و`limitFor` وبيحوّل للتالي لما واحد يقرب يمتلي. ده يعتبر تدوير بين حسابات، وهو خطر سياسة. مفيش حاجة تانية في المشروع بتعتمد على التدوير، ومحتاجين خطة "حصة واحدة" مدعومة (حساب واحد بخطة مدفوعة أو تخزين تاني).

### 2026-12-06 — السيرفس وركر مابقاش يلمس كلاوديناري
- `public/sw.js`: طلع بره `isMediaRequest` أي دومين مش بتاعنا، فمفيش كاش ميديا لـ`res.cloudinary.com` قدام الـCDN (بند 4.2 في سياسة كلاوديناري).
- كاش الميديا اتسمّى `wasla-media-v2` عشان `wasla-media-v1` يتمسح أوتوماتيك عند التفعيل.
- سبب الـ504 اللي كنا فاكرينه من كلاوديناري: الوركر نفسه كان بيرجّع `new Response('', {status: 504})` لما `fetch` يفشل. ده كان بيطلع بوستر أسود في التطبيق على أي نت ضعيف. دلوقتي البوستر بيتبعت من `/api/poster/:id` كتحويل 302 والمتصفح بيجيبه من كلاوديناري مباشرة.



### 2026-12-06 — وزن الأصول (`4b21518` + `5e47c75`)

**القاعدة:** ملفات عمر الأصلية زي ما هي في الريبو (`assets/wasla-cafe.jpg` 507KB، `intro/*.webp`). اللي بيتخدم نسخ أخف بنفس الشكل.

| الأصل | قبل | بعد | إمتى بيتخدم |
| --- | --- | --- | --- |
| `assets/wasla-cafe.jpg` (3000×1688) | 507KB | **35.5KB** (`wasla-cafe-900.webp`) / **79KB** (`wasla-cafe-1800.webp`) | الهيرو بـ`srcset` + `sizes=100vw`؛ على موبايل DPR3 المتصفح بيختار 1800w |
| صور الإنترو (8 ملفات) | 277KB | **174KB** (`*.min.webp` بنفس المقاسات) | السبلاش وشاشة الدخول |
| غلاف البروفايل الافتراضي (`#profCover`) | 507KB | 79KB | نفس الصورة بنسخة أخف |

- الهيرو بقى `fetchpriority="low"` (السبلاش مغطي أول 3 ثواني، فمش لازم يزاحم `app.js`)، وكل صور الإنترو `decoding="async"`.
- **التحقق البصري:** صورتين لنفس الشاشة قبل/بعد (بعد شيل السبلاش عشان نجومه العشوائية) — `magick compare -metric AE` = **2768 بكسل من 1,148,000 (0.24%)**، فرق ضغط بس.
- **الوزن على اللايف (أول تحميل، 390):** إجمالي النقل **993KB → 446KB** (‎-547KB، ‎-55%)، وعدد الطلبات 46 → 45.
- **أول محتوى (FCP) عند 390 على 3G + CPU×6:** 5.6s قبل → **5.4–5.7s بعد (متوسط 3 قياسات)** — **ماتحسّنش**. السبب: عنصر الـFCP هو السبلاش (CSS + صور الإنترو)، والهيرو مش هو اللي بيرسم أول حاجة.
- **ملاحظة أمانة:** "التطبيق جاهز" (بعد فتح الباسورد) اتقاس 1.4s قبل و**2.4s بعد** على نت عادي، و`unlockMs` 624ms → 1330ms. مش قادر أنسب الفرق بثقة: مش ممكن تكون الصور (البايتس قلت)، والاحتمالات هي تنافس على الـmain thread وقت فك ترميز الصور أو حمل على الكونتينر نفسه. **مسجل كسؤال مفتوح، مش كتحسين.**
- اللي اتحسن بشكل قاطع: على 3G قبل التغيير الهيرو 507KB ماكانش بيوصل أصلاً في مدة القياس، ودلوقتي صورة الخلفية بتظهر فعلاً.

**كوميتات:** `4b21518` (النسخ المصغّرة + `srcset`) و`5e47c75` (أولوية الهيرو + فك ترميز غير متزامن للإنترو).

### 2026-12-06 — A14 جولة الضغط (الجزء الأول)

**القياس:** متصفح حقيقي على اللايف، 390 (و768 حيث مكتوب)، بروفايل أندرويد ضعيف (`Emulation.setCPUThrottlingRate = 6`) و3G بطيء (400kbps / 400ms RTT) عبر CDP.

**التحميل البارد:**
- من غير تقييد: أول محتوى 448ms، أكبر محتوى 796ms، التطبيق كامل 1.5 ثانية، واشتقاق مفتاح الشات (PBKDF2 600k) 624ms.
- 3G + جهاز ضعيف: أول محتوى **5.6 ثانية**، أكبر محتوى **7.8 ثانية**، شاشة الباسورد 10.5 ثانية، التطبيق قابل للاستخدام **12.2 ثانية**، أول بوست في الفيد 12.8 ثانية، 8 تاسكات طويلة وإجمالي حجب 337ms.
- الوزن: `assets/wasla-cafe.jpg` لوحده 507KB (3000×1688) بـ`fetchpriority=high`، صور الإنترو ~250KB، و`app.js` 8.7 ثانية على 3G. **لسه متصلحش** (محتاج تصغير الأصول مع الحفاظ على الشكل).

**شات فيه 180+ رسالة — كان مكسور واتصلح (`1582ec3`):**
- قبل: الشات بيرسم آخر 50 رسالة بس. مفيش `scroll` listener على `#msgs`، و`loadHistory` بتطلب `limit=50` مرة واحدة. تاريخ أي شات طويل مش مقروء.
- بعد: `loadOlder` بتجيب الصفحة اللي قبل الأقدم على `before=<id>` (السيرفر بيسمح 100، بنطلب 50)، وبتضيفهم فوق وبتظبط `scrollTop` بنفس الفرق، و`showOlderLoading` بتوري سطر "بنجيب الرسايل الأقدم…" بنفس كلاسات الرسايل الموجودة (مفيش CSS جديد).
- الدليل لايف 390: 50 → 100 → 150 → 180 رسالة بالكامل، و`scrollTop` بعد كل تحميل = `scrollHeight` القديم بالظبط (6895 مقابل 6908، و6896 مقابل 13803-6908). ونفس الأرقام عند 768 (7899 مقابل 7926). آخر صفحة بتوقف عند 180 ومبتكررش.

**ريل 60 ثانية (720×1280، 8.6MB، مرفوع على اللايف):**
- على نت عادي 390: بيشتغل، `currentTime` 0 → 8.6 في 9 ثواني، `readyState=4`، متخزن 38 ثانية، الفيديو 390×844 كامل الشل، شريط التابات ظاهر.
- على 3G قبل الإصلاح: الريل الظاهر ماكانش بيجيب حتى الميتاداتا (`duration=0`، `readyState=0` بعد 10 ثواني) لأن الصفحة كانت بتطلب الـ30 فيديو كلهم مرة واحدة (`preload="metadata"` + `src` لكل واحد).

**تحميل الريلز — اتصلح (`1ac6b30`):**
- `public/reels-page.js` بقى بيرسم `data-src` و`preload="none"`، و`prime(i)` بتطلب الريل اللي بيتفرج عليه واللي جنبه بس، وبتوقف اللي بعيد.
- الدليل لايف 390 + 3G: عدد طلبات الفيديو **2 بدل 30**، والميتاداتا وصلت عند 11.6 ثانية و`duration=60`. لسه بيبفر لأن الملف 8.6MB على 400kbps؛ مسار النشر في التطبيق بيضغط الفيديو قبل الرفع، فده أقصى حالة.

**ملاحظات مفتوحة:**
- فيه نسختين للريلز: `reels.html` بيحمّل `reels-page.js`، و`reels.js` (اللي فيه منطق التحميل القريب) بيتحمّل في الشل ومش مستخدم للعرض. محتاج توحيد.
- `?tab=reels` مش بيفتح الريلز (`showTab` مفيهاش تاب reels).
- كولد ستارت بعد 10 دقايق في الخلفية لسه ماتقاسش.

**التنظيف:** البوست 241 (الريل التجريبي) اتمسح **قبل** الحساب التجريبي، وبعدها الحساب اتمسح. النتيجة: posts 197 (زي البداية). فاضل حساب تجربة يتيم `tst7z01ha` من تشغيل اتقطع، من غير بوستات — صاحب الموقع قرر يسيبه.

### 2026-12-06 — A5 / A6 / A7
- A5: اتقاس على live عند 768×1024، الشريط الجانبي في الجريد (88px) على اليمين والبANE 678px، مفيش زلق تحت. اللي اتصلح فعلاً: سكرول أفقي وهمي في قايمة المحادثات بسبب padding في RTL.
- A6: مقاس صور البوست بيتقرا من هيدر الملف (`uploads.imageSize`) وبيتخزن في `posts.photo_w/photo_h` وبيترسم `width`/`height`. الصور القديمة من غير مقاس.
- A7: ريل تجريبي بأغنية اشتغل فعلاً (currentTime بيتقدم على /api/music/44). البوست اتشال.

### 2026-12-06 09:08 Cairo: corrections and single reels renderer
- Correction: the live commit field is `rail.RAILWAY_GIT_COMMIT_SHA`. Earlier scripts omitted WAY and incorrectly reported a missing commit. Deployment metadata was present.
- Correction: interrupted local A/B work accidentally restored old image references in documentation commit `9d5c282`. `df9ddb3` restores the optimized references without changing the original assets. Verified deployed SHA `df9ddb3c5e64009536f567636e8e8a73555970a0` and live requests for 900w at width 390 and 1800w at width 768 (DPR2). Actual live screenshots inspected at both widths, all images loaded. Original hero and eight intro source files compared byte-for-byte with `03e67e2`, unchanged.
- `7c0c72c`: removed the duplicate renderer and upload path from `reels.js`. It now only controls the shell iframe. Both standalone and embedded reels use `reels-page.js`. Added resume on reopen and origin/source checks. Eleven behavioral tests added, full npm test passed before push.
- Live evidence on `df9ddb3`: iframe starts at about:blank before opening; no legacy reelsFeed; 30 slide nodes but only 2 video src attributes on initial open. At 768, first video readyState 4, currentTime 0 -> 5.50, playing. Closing paused videos; reopening resumed. Screenshots inspected at 390 and 768, video fills the shell with the tabbar visible.
- Publish overlay from reels inspected at both widths. At 390 overlay bottom 776 equals tabbar top 776. Song picker opened and showed the library at 768. No publish/send/delete was performed on the owner's account. Cancellation under active upload and mixed music playback were NOT re-tested this round and must not be reported re-verified.
- Earlier A18 pixel-difference arithmetic was inconsistent; treat it as an approximate compression comparison, not proof of identical pixels. Live visual inspection at both widths is now complete. Earlier claims of FCP improvement remain unsupported.

### 2026-12-06 09:13 Cairo: reels deeplink
- `d8387ce`: `showTab('reels')` opens the single renderer. Verified live deployed SHA `d8387cee26b92b91372d89b310deeca95be09c48` at `/?tab=reels`, both 390x844 and 768x1024, with actual screenshots inspected. No empty nonexistent pane. Full npm test passed before push.

### 2026-12-06 09:20 Cairo: confirmation and isolated QA cleanup
- `a0be9c0`: post deletion now asks in-app using existing warn-box/warn-row classes. Cancel is focused by default, Escape cancels, Tab stays between the two choices. No CSS restyle. Full npm test passed. Verified live screenshots at 390/768, cancel kept test post 242, confirmation deleted it.
- Real upload cancellation: temporary account qa0909wasla, 8.676MB/60-second synthetic video, UI showed 75% upload, cancel returned to publish with cancellation status; posts remained 197. Verified at 768, prior preparation-cancel evidence remains separate.
- Then published test reel 242 with music 44. The song played unmuted (readyState 4, time 3.3 -> 27.1s), but video request in this browser route failed with media error 4. The exact uploaded file played in separate local Chrome (readyState 4, 5.97s elapsed). Treat this as browser-environment-specific evidence, not a confirmed renderer defect or a verified mix. This round does not re-close A7.
- Cleanup order verified: deleted post 242 via new UI, profile returned posts=0, then deleted qa0909wasla via existing in-app password confirmation. Removed temporary credential. Live counts returned to users=6, posts=197, stories=0, groups=2. Existing orphan account intentionally untouched.
- Background-tab attempt invalid: cloud page visibility remained visible despite selecting another tab. No ten-minute-background or Android cold-restart claim is supported by that attempt.

### 2026-12-06 09:25 Cairo: A6 startup metadata backfill
- `55d6eb7` deployed, verified exact live SHA. Startup scans photo posts missing either dimension, validates local upload filenames, rejects symlinks, reads at most256KiB per file, updates layout metadata only. Images and posts are never rewritten or deleted. Missing/corrupt files are skipped, existing good metadata preserved.
- Eight regression checks pass: legacy dimensions, partial metadata, existing metadata, non-photo exclusion, invalid/missing/corrupt/symlink handling, original bytes, repeat-run idempotency, row count. Full npm test exit0 before push.
- Live `/healthz?diag=1`: `photoDimensions.boot={scanned:0,updated:0,skipped:0}`, `missing=0`. Production has no old-photo candidates to exercise. This proves startup integration and no pending dimensions, NOT a successful production repair of a preexisting photo. Local old-file fixture verifies that repair path.
- Live app screenshots inspected at390/768 after deploy, no new layout issue attributed to this server-only change. Counts remain users6/posts197/stories0/groups2.

### 2026-12-06 09:25 Cairo: final isolated cold-load measurements
- Signed-out Chrome,390x844,DPR3,Slow3G400kbps/400ms,CPU6, three separate browser contexts to prevent service-worker/cache reuse. Initial attempts reusing contexts served cached assets and were discarded.
- FCP:5624,5604,5620ms (median5620ms). LCP:10656,10656,8120ms (median10656ms). Transferred:437455,437465,437459 bytes,35 resource requests. TBT:678,575,888ms. No captured JS errors. Hero uses1800w compressed copy.
- This is a signed-out landing-page measurement, NOT time to authenticated usable chat. Compared with earlier ~5.6s FCP, no supported FCP improvement. Fewer image bytes remains the demonstrated win. Earlier authenticated app/unlock timings are separate and cannot be compared directly with this signed-out run.

### 2026-12-06 09:36 Cairo: first-paint request bottleneck
- Prepaint trace: five render-blocking stylesheets began~0.73s, redesign.css finished5.45s, FCP5.62s. Thirty-one asset requests already started before paint, including hidden app/groups/stories code, intro artwork and hero.
- `b4f8691` embeds the exact five stylesheet contents in the original order plus the unchanged small theme bootstrap. Design files are untouched. Six blocking requests removed; exact-byte/order test added, full suite exit0.
- Deployed SHA verified. Live screenshots inspected390/768: complete images, loaded fonts, no horizontal overflow. Separate before/after screenshots inspected with same source/style content; visible layout retained.
- SAME isolated signed-out390/DPR3 Slow3G400kbps/400ms+CPU6 harness, three runs: before FCP5624/5604/5620ms, after1508/1524/1524ms. Median5620 ->1524ms (~73% earlier first paint). LCP median10656 ->10480ms, essentially unchanged. This is earlier first paint, NOT a faster authenticated chat/unlock claim.
- Resource request count35 ->29, resource-only bytes437.5KB ->404.2KB. IMPORTANT: Performance resource entries exclude the HTML document, and CSS moved into that document. Do NOT claim these figures as total-byte savings. Full document-inclusive transfer comparison remains to be measured.
- Remaining cold-start bottleneck: large splash artwork/hero and full app script tree compete after first paint. No artwork or feature was dropped. Defer/lazy strategy is the next experiment, only after logging this verified round.
- Ten-minute hidden/frozen attempt: visibility verified hidden at09:20:46, but the retained browser process did not survive idle until09:30:50. Test incomplete, neither a product pass nor failure. Real Android process death/authenticated reconnect still unverified.

### 2026-12-06 09:39 Cairo: phone background check
- Parent flagged weak skyline visibility in390 capture versus768. Live390 checked after full load: background pseudo-element display:block, url bg.min.webp,cover center-bottom,390x844,opacity0.46 inherited from original rain rule. No phone-width rule hides it. The portrait center crop and card hide most towers; side lights remain visible. Same390 result before inlining, and03e67e2 entry.css differs only by compressed asset URL. Not a new performance regression or unloaded-image capture. No crop/opacity restyle applied.
- Document-inclusive transfer measured in two completed isolated post-inline runs:457420/457416 bytes (HTML53202/53206 bytes plus resources404218/404210). Third run timed out, so do not invent a three-run total-weight median. Earlier resource-only weights remain unsuitable as total-byte comparisons.

### 2026-12-06 09:47 Cairo: optional-feature deferral
- `f9c92c2` deployed. stories/groups/reels-shell/publish-shell no longer load for signed-out login/unlock. One ordered loader gates authenticated entry before interactive tabs/socket. Failed load stays on existing retry screen; retries skip already loaded pieces and concurrent entry shares one promise. Seven loader regression checks pass; full suite exit0. SW v8 no longer prefetches stories/groups/reels-shell at install. Original CSS/artwork untouched.
- Live authenticated verification: loader ready=true, socket1,3 contacts, stories initialized/create tile rendered, groups tab shows real group list. Reels tab and direct ?tab=reels work, first video ready4/time8.71s. Publish opens/closes over reels, tabbar visible390/768. Chat list intact at768. No content was sent/edited/deleted. Console empty. Actual screenshots inspected390/768 for reels/publish and signed-out login. Counts6users/197posts/0stories/2groups unchanged.
- SAME isolated signed-out390/DPR3 Slow3G400kbps/400ms+CPU6, three runs each:
  - Before FCP1516/1500/1500ms, median1500. After1520/1496/1512ms, median1512. No FCP improvement in this round.
  - Before LCP10424/5940/10492ms, median10424. After10012/9856/9968ms, median9968. Small~0.46s difference with variable LCP; do not claim a decisive visible LCP win.
  - Before document53202/53214/53205bytes, median53205; after53194/53190/53187, median53190.
  - Before total including HTML457417/457431/457414bytes, median457417; after432080/432083/432081, median432081. Reduction25336bytes(~5.5%), resource requests29 ->26 (four scripts deferred, one small loader added). Captured JS errors0.
- Timed-out/deploy-transition trials excluded. These are initial signed-out figures, not total bytes after eventual login or authenticated-ready time. Features still must download once before authenticated app entry. Ten-minute background/process-death test remains incomplete.

### 2026-12-06 10:05 Cairo: AVIF twins for the hero and intro art
- `2d44550` deployed. Nine `.avif` files sit beside the existing WebP copies at identical pixel dimensions: no artwork was redrawn, no size was changed, no markup touched. A middleware in `server.js` swaps `.webp` -> `.avif` only when the request advertises `image/avif`, always sends `Vary: Accept`, and leaves every other browser on the WebP file. Same URLs, same `srcset`, same layout.
- On disk 280,890 -> 171,557 bytes (-109,333, -38.9%). Per asset before -> after: loop 74,180 -> 24,580; chars-lit 21,820 -> 7,154; chars-dark 13,160 -> 5,097; bg 19,080 -> 15,604; brand 16,188 -> 10,979; tagline 16,056 -> 11,177; swoosh 4,032 -> 2,880; hero-1800 80,804 -> 65,453; hero-900 35,570 -> 28,633. `emblem.min` stays WebP (its AVIF came out larger).
- Quality checked before wiring: each AVIF composited over the splash background and compared with its WebP twin. SSIM loop 0.9980, chars-lit 0.9994, chars-dark 0.9997, brand 0.9988, tagline 0.9992, swoosh 0.9985, bg 0.9961, hero-1800 0.9893, hero-900 0.9871. The loop pair (the 67% cut) was inspected at 1:1: no banding, glow and grain intact.
- SAME isolated signed-out 390/DPR3 Slow3G 400kbps/400ms + CPUx6 harness, three runs: totalTransferBytes 432080 -> 329684/329684/329676, median **329684 (-102,396 bytes, -23.7%)**. documentBytes 53194 -> 53190. FCP 1520 -> 1532/1540/1532, median 1532 (flat, the splash is CSS). LCP 10012 -> 5160/4436/4616, median **4616 (-5396ms, -54%)**. TBT 2530/575/499, median 575 against a 454 baseline (run 1 is an outlier). Requests 26 -> 26. JS errors 0.
- Live verify at 390 and 768: every image decodes (`missing=[]`), fonts loaded, `scrollWidth` equals the viewport, screenshots inspected. Auth-screen pixel diff against the previous live build: 390 max 21 / 0.07% of pixels >4; 768 max 19 / 0.10% - compression noise only.
- Honest note: 330KB against the "roughly half of 432KB" target (216KB) is 76% of the way. LCP moved a lot; FCP did not. Next: take the intro artwork off the critical path, then split app code.
- New `test/avif-variants.mjs` (26 assertions): every AVIF has a same-size WebP twin and is lighter; the server answers `image/avif` only with the right Accept header, always varies on it, and falls back to WebP. Full suite ALL PASS.

### 2026-12-06 10:16 Cairo: brotli on the wire, splash-art priority dropped
- Edge proven first: Railway's proxy only gzips. Asking for `Accept-Encoding: br` alone returns the plain 235,804-byte document; with gzip in the list it answers gzip (52,889). So the origin now brotli-compresses the entry document and every text file in `public/` once at startup and serves those bytes with `Content-Encoding: br` + `Vary: Accept-Encoding`; anything that does not advertise br falls through untouched. Live proof after `37d2eac`: `/` 52,889 -> 42,974 bytes and `/app.js` 42,057 -> 34,247, both `content-encoding: br`, both passed through by the edge unchanged (the body the client receives is byte-identical after decoding, checked by test).
- Same isolated signed-out 390/DPR3 Slow3G+CPU6 harness, three runs: totalTransferBytes 329,684 -> **309,122 (-20,562, -6.2%)**. documentBytes 53,190 -> 43,274. FCP 1532 -> 1284/1284/1260, median **1284 (-248ms)**. Requests 26. JS errors 0.
- New probe for the user-facing moment (50ms poll until `#aUser` is visible, same harness): the login form is up at 7030/7033/7096ms, ~7.0s. On the pre-brotli build the hard floor was 8.227s because that is when `/api/me` finished, so the form now appears about 1.2s earlier.
- **LCP correction, and it matters:** on this page the LCP candidate alternates between the splash background (~4.4s) and the auth section after its font-swap repaint (~7.95-8.2s). Two of three runs record the section at ~7.95s; one records only the splash background. The "-54% LCP" logged at 10:02 was therefore an under-read on a run where only the splash background was counted, not a real 5.4s win. The honest LCP statement for this page is "4.4s to 8.2s depending on which element the browser counts"; the stable number to quote is the login-form time.
- `f053c79` tried `fetchpriority="low"` on the four splash `<img>`s so the app and fonts win the bandwidth. Measured: login 7142/6831/7138ms against 7096/7174/7104ms without it - no improvement, bytes unchanged. Reverted in `264819f`. The ceiling was measured too: with all splash art blocked outright the form appears at 5.39/5.48/5.39s and total drops to 229,551 bytes, so the art really does cost ~1.65s - but 68KB of it is SVG `<image>` (loop 24.9, chars 12.9, emblem 10.3) which `fetchpriority` cannot touch, and the four `<img>`s are not what holds the bandwidth.
- Net state: 309KB against the 216KB half target. What is left is splash art (owner's call), fonts (58.7KB) and app.js (34.2KB after brotli).

### 2026-12-06 10:44 Cairo: the Cairo faces now arrive before the login screen
- Problem measured, not guessed: the four faces were requested only when the auth screen laid out its text at ~6.6s, so the last one landed at 7.3-7.9s and swapped in after the screen was already up.
- Three variants measured on the same harness before choosing: all four preloaded -> form at 7506/7811/7702ms (worse, +0.6s); Arabic only -> 6753/6812/6839; Arabic + Latin regular -> 7029/6803/6781. Shipped the third (`1cd6930` then `7bac2d0` then `aad6751`): the two Arabic faces plus the Latin regular, which is what the login screen actually paints. Latin bold stays on demand because preloading it is what cost the 0.6s.
- Baseline (brotli build, no preloads) form at 7030/7033/7096ms, median **7096**. Now 7029/6803/6781, median **6803** (-293ms). Total bytes unchanged: 309,122 -> 309,183 (+61 bytes of preload markup).
- Subsetting, measured and **not shipped**: these are already Google's per-block subsets (Arabic 393 glyphs/13.3KB, Latin 255/15.0KB). Cutting to only the characters the app uses saves 4.4KB total, and all of it is Arabic presentation forms, which are what makes pasted text from other apps render. The Latin files cannot shrink without dropping the GPOS table (13.8KB of a 33.7KB TTF) which is kerning, i.e. spacing would change. So the 58.7KB is close to its floor and I left the font files byte-identical.
- Live check 390 and 768, signed out and signed in with a temporary account (created, posted one Arabic caption with diacritics and Arabic-Indic digits, screenshotted, then post deleted before the account, counts back to 6 users / 197 posts): splash, unlock screen, explore feed with the caption and a reel caption all render correctly, `document.fonts` reports 400 and 700 loaded and 600 unloaded, CLS 0.0052, no horizontal overflow.
- Side observation, not a regression: emoji in an existing post (👾 U+1F47E) render as empty boxes in this headless browser because no emoji font is installed there; on a phone the system emoji font covers it, and Cairo never had emoji glyphs.

### 2026-12-06 10:49 Cairo: resume and reconnect, measured without keeping a tab alive
- The old ten-minute test failed because it needed a browser tab to survive idle. This one does not: the session cookie and the saved chat key live in the browser context, so a fresh page in the same context is the same thing a phone does when it kills the app and reopens it.
- Resume (page closed, 15s with no tab, new page, same storage, 390 DPR2): no unlock prompt at all (the saved key was reused), app visible **1516ms**, contacts **1614ms**, socket open **1714ms**. First visit on the same device, with the chat password typed, was 3732ms wall to the same point.
- Reconnect: the live socket was closed on purpose; the app showed «بنعيد الاتصال…» and opened a new socket **839ms later** (first backoff step is 500ms), then cleared the banner.
- What this cannot prove, stated plainly: a real Android process kill; and a network-loss reconnect, because CDP offline emulation did **not** tear down the established WebSocket (0 closes after 10s offline), so the reconnect was forced by closing the socket from the page - same client path (`onclose` -> backoff -> `connect`), but a clean close rather than a network error. The queued-message flush during a gap was not verified: the automated send did not fire.
- Temporary account created for the test and deleted afterwards; live counts back to 6 users / 197 posts. Nothing of his was touched.

### 2026-12-06 13:00 Cairo: the intro now finishes instead of being cut off (`7a25881`)
- What was actually happening, measured: the intro's absolute timings (logo 3.7s, tagline 4.3s, swoosh 4.7s) ran past the moment the app became ready. On a normal connection the reveal started at **3.69s** while the swoosh only finished at **~5.6s**; on the slow harness the login form appeared at 6.55s while the swoosh was still running at **7.53s**. So the finale was always cut.
- Change: the whole timeline scaled by ~0.4 - pull 7s -> 2.4s, background fade 1.4s -> 0.6s, logo 3.7s -> 1.48s, tagline 4.3s -> 1.72s, swoosh 4.7s -> 1.88s, character animation 600/800/600ms -> 240/320/240ms, ready fallback 3200ms -> 2400ms. Same artwork, same keyframes, same layout, one commit so a single revert restores the old pacing.
- Normal connection, 390 DPR3, no throttle, 3 runs: reveal starts **3.69s -> 2.88s** (-0.81s), splash fully gone **4.71s -> 3.88s** (-0.83s), login form ready at 0.66s in both. Animation ends at 2.63s, before the reveal for the first time.
- Same isolated 390/DPR3 Slow3G+CPU6 harness: login form **6576 -> 6551ms** (noise, the app is the limiter there), total bytes 309,183 -> 309,169, swoosh end **7530 -> 4149ms**.
- Screenshots inspected at 390 and 768, mid-animation (1.0s) and final state (2.2s): loop, logo, tagline, swoosh, dots, skyline and waves all present and in place.
- Honest note: the floor I could measure was 3.2s (the ready fallback), not 6.2s. The gain on a normal phone is ~0.8s of perceived wait plus an intro that is no longer truncated; on a slow link the form itself still decides.

### 2026-12-06 13:08 Cairo: A7 was my own artifact, and A14 numbers refreshed
- A7 (music over a reel): the earlier "the song never plays" was wrong. The reels list is shuffled per account and capped at 20, so my test reel usually was not on screen; the player was showing someone else's reel, which has no music. With the reel pinned by deep link (`/reels?post=<id>`) the read while it was the active reel was: video `paused=false, muted=false, t=2.21, readyState=4`, and `WaslaReelAudio()` `{playing:true, post:253, t:2.2, start:0, len:8}` - song and video audio running together. The music element is created once, `play()` resolves with no error, and it stops when the active reel changes, which is the intended single-audio rule.
- A14 refreshed on the current build (`a971898`), 390 DPR3, Slow3G 400kbps/400ms + CPUx6, three isolated runs with a real session: unlock screen **6.87s**, app visible after the password **9.4s**, contacts rendered **9.8s**, socket open **9.9s**, FCP 1.86s, LCP 4.76s, total bytes 312KB, no JS errors. The old audit line said "app usable 12.2s".
- Still open on A14: the 200-message chat run and the 60s reel run, both of which need seeding (200 messages / a 60s upload) and did not fit this run.

### 2026-12-06 13:12 Cairo: A14 chat and 60s reel runs on the current build
- 200-message chat (`a971898`, 390 DPR2, real session): the conversation opened with 50 messages and each scroll to the top added 50 more - 50 -> 100 -> 150 -> 200 -> 250 -> 300 -> 350 (the bot answers too), every page inside ~1.2s, and the scroll position stayed on the same message instead of jumping to the bottom. Seeding had to respect the socket's own limit: 40 messages per 10 seconds, which is why the first pass only landed 40.
- 60s reel (`a971898`, 390 DPR2, Slow3G 400kbps/400ms + CPUx6): a 60s 360x640 clip published as a reel plays - duration 60s, readyState 3, `paused=false`, currentTime advancing 0.2 -> 0.7, 326KB transferred at that point (it streams, it does not wait for the whole 6.8MB). Metadata arrives at 12.8s, against 11.6s in the older run - same order, no regression.
- Test reel deleted before its account, the seeded chat account deleted too; live counts back to 7 users / 197 posts (the 7th is the unknown account the parent is investigating, untouched).
- Note for the record: I have no Railway access (no token, no CLI), so the deploy-log check the parent asked for is not something I can do.

### 2026-12-06 13:20 Cairo: A1 decided by measurement (one row, no code change), and the unlock number explained
- A1 asked whether the reel author name and the follow button should stack. Measured on the live site at 390 and 768 with four name widths, straight from the real DOM: `@amr`, `@abdelrahman_elmasry1` (the longest name that fits the 20-char field in practice), and the worst case `@wwwwwwwwwwwwwwwwwwww` / `@WWWWWWWWWWWWWWWWWWWW`.
- Result: one row in every case. `.who` is 32px tall in all four (no wrap), the button is whole and inside the viewport in all four, and the 8px gap between name and button never moves. At 390 the longest realistic name is 268px wide and is not clipped at all (183 to 376); the wide-glyph worst case fills the column (292px, 84 to 376) and the name ellipsizes to leave the button intact at 66px. No case crowds the button or breaks the line, so stacking would only add a second line that never helps. Nothing shipped: the current CSS (`88d70d8`) already does the right thing, and the audit's "should be stacked" line is corrected instead.
- Also re-checked the owner's one hard rule: tapping the name does nothing (`same: true`, element is a `SPAN`, no `data-a` on its parent). Only the avatar opens a profile.
- Screenshots inspected: `/downloads/a1-390-{short,max19,wide20}.png` plus the earlier before/after pair at 390; same three at 768. Temp account created and deleted, `cleanup 200`.
- The unlock number that sat unexplained in the A18 row is now written into AUDIT.md with its decomposition: PBKDF2 (259ms at 600k iterations for new accounts, 149ms at 310k for old ones), `/api/me` (~105ms normal, 430-510ms on 3G), then the five parallel startup fetches (~95ms each normal). Enter-to-app measures 0.78s normal and 1.25-1.83s on the 3G harness, so the old 1330ms reading was the slow harness, not a cost added by the asset work.

### 2026-12-06 13:30 Cairo: the stories/feed deferral was built, measured, and reverted
- What was built (`b97461d`): app entry no longer asks for `/api/stories` and `/api/feed`. They start when the explore tab is actually opened (or when `?tab=explore` is the landing tab), with a guard so bouncing between tabs cannot fire a second request, and the feed's existing skeleton now shows instead of the "no posts yet" line while the first fetch is in flight. For stories, `stories.js` draws the tray's create card before the fetch, so the rail keeps its real height and has a live tap target (it opens the create sheet) while `/api/stories` is out.
- Why it was reverted (`b7070f5`): the numbers did not move. Same harness (390 DPR3, Slow3G 400kbps/400ms, CPUx6, cache disabled), 3 runs before and 6 after, timed from the password Enter: app visible 1250 -> 1259ms (median), chat contacts rendered 1700 -> 1681ms, socket open 1837 -> 1718ms. The spread inside each set is +-250ms, so the -119ms on the socket is not a gain.
- The request timeline says why it cannot help: the startup fetches are latency-bound, not bandwidth-bound. contacts, groups, stories, feed and notifications already fire in parallel within 35ms of each other, and each one's own round trip measured 414-550ms before and 416-498ms after - removing two of them changes nothing for the three chat waits on. The feed JSON is a few KB; the weight is in post images that load after render.
- Reverted build verified live (`b7070f5`) at 390 and 768: entry requests stories and feed again, explore renders its post, the "لحظات واصلة" rail and no horizontal overflow, and the chat tab still opens on its contact row. Screenshots inspected: `/downloads/revert-explore-390.png` and `-768.png`. Temp account deleted; live counts unchanged at 7 users / 197 posts.
- So the "defer the optional fetches" lever is closed as measured-not-worth-it, not as unimplemented. What is left on A14 is real: the unlock path itself (PBKDF2 + `/api/me` + the three remaining startup requests), not the number of parallel requests.

### 2026-12-06 13:39 Cairo: web push for the browser path (`4ccaebe`)
- What shipped: a `push_subs` table keyed by endpoint (user_id, p256dh, auth, ua, created_at, last_used_at), `GET /api/push/key`, `POST /api/push/subscribe` (upsert by endpoint, malformed rejected 400), `POST /api/push/unsubscribe`, `GET /api/push/state`. VAPID keys come from the environment if set, otherwise one pair is generated once and kept in the database so restarts and redeploys keep existing subscriptions valid. The send happens in the one place a message is stored, and only when the recipient has no live socket, so an open app is never notified twice. Dead endpoints (404/410) delete their row instead of retrying. Deleting an account now drops its subscriptions with the rest of its data.
- The payload carries the sender's name and "بعتلك رسالة" and nothing else, because real chats store ciphertext the server cannot read. `sw.js` gained a `push` handler (RTL, tag per sender) and a `notificationclick` handler that focuses an open Wasla window and navigates it to `/?tab=chat&u=<sender>`, or opens a new one. `public/push.js` asks only after the first message is sent or received, never at signup, and after a denial it stops asking and writes one plain line in settings saying where to switch it back on.
- Server side verified live: key 87 chars, subscribe 200 then `devices: 1`, malformed subscription 400, unsubscribe 200 then `devices: 0`, account delete 200.
- Installability verified live in Chrome: `Page.getAppManifest` returns the manifest with zero errors, the service worker is active at scope `/`, and `PushManager` exists. The only installability error reported is `in-incognito`, which is the test context, not the site.
- NOT verified, and the first thing to check next: the real round trip. Headless Chrome answers `Notification.requestPermission()` with "denied" even with `Browser.grantPermissions`, so no subscription could be created, no push could be delivered and no notification could be tapped. The notification landing is also unverified: my one attempt at `/?tab=chat&u=<user>` ended on the chat list rather than in the conversation, so treat the deep link as built-but-untested until a real browser confirms it.

### 2026-12-06 13:44 Cairo: the notification deep link is fixed and verified (`5415128`)
- The bug: `openChat()` takes a username string, and my first version handed it the contact object, so the screen had nothing to open. Also my first assertion looked at `#chatHead`, an id that does not exist, which is why the first attempt read as broken twice over. Fixed to pass `peer.username` and to only open a real contact.
- Verified live at 390 and 768 with a real session: `/?tab=chat&u=<known>` lands inside that conversation (header shows the sender, composer ready) and the url is cleaned back to `/`. `/?tab=chat&u=<unknown>` leaves him on the chat list with his conversations intact, so an unknown sender is not a dead end.
- Round trip, attempted once in a headed Chrome under xvfb with `overridePermissions`: notification permission came back **granted**, and then `pushManager.subscribe()` failed with "Registration failed - permission denied", meaning the push service registration is refused in this sandbox (this Chrome has no FCM credentials). So no subscription and no delivery here. Per instruction, stopped there; the last mile is verified on his phone.

### 2026-12-06 16:52 Cairo: secret rooms carry messages again, and a joiner only reads from their own epoch (`62422a5`)
- Root cause, found before any code: `src/admin.js` creates a secret group and its admin member but writes no `group_keys`, and nothing else ever bootstraps epoch 1. So every member held no key, the composer had nothing to seal with, and a message either never left or arrived as a bubble nobody could open. That is why text did not arrive and photos and voice did not send.
- What shipped: the group detail route now reports `secret` and the members whose key is missing, and pings the key holders (`group_event: need_keys`) when someone opens the room without the current epoch, so a holder hands it over instead of the newcomer staring at a locked screen. `POST /api/groups/:id/keys` bootstraps the current epoch once (refuses when any key exists), `POST /api/groups/:id/keys/:username` gifts keys to one member, and both rotation and gifting wrap only members who published a public key. The composer no longer leaves a dead bubble when the key is not on the device yet: it says the room's key is being prepared and reloads.
- The privacy boundary the owner set is kept, not widened: `/api/secret/join` now flags `needs_rotation`, so the next message starts a fresh epoch and a newcomer holds only that epoch. Older messages and media show as "الرسالة دي مش مفتوحة على الجهاز ده" instead of a "..." placeholder that never resolves. Gifting a newcomer the old epochs would have changed what the existing members were promised, so it is deliberately not done.
- Also fixed on the way, both visible in group media: group photos now use the existing `.photo` sizing instead of an unstyled class that let a tall image run under the composer, voice gets a width, and the list re-pins to the newest message once media loads instead of leaving the view up the history.
- Verified on a local server running this build (`:3998`, test `ADMIN_PATH`): text both ways in a secret room; photo and voice both ways (B rendered 1 photo and 1 audio element); a late joiner C holds only epoch 3 and sees 4 older items locked plus the post-join message readable; `npm test` ALL PASS.
- Normal-group regression, same build: A created a normal group with B, sent 3 texts and a photo, B saw all 4, B replied, A saw 5 in order with no duplicates and no reordering. C joined by invite link, A approved in the members sheet, and C then saw the full 5-message history including the photo, which is exactly what was asked for normal groups. A's own view was identical before and after C joined, at 390 and 768.
- Screenshots inspected: `/downloads/normal-390-a.png`, `normal-390-c.png`, `normal-768-a.png`, `secret-fix-390-b-media.png`, `secret-fix-390-c.png`, `secret-768-a.png`.
- Not proven: the live URL (the push went in at 16:47 and Railway had not picked it up by 16:52), and audible voice playback inside the app. The player rendered but still read 0:00 / 0:00 in the automated screenshots, where the page had not loaded the audio metadata yet; the same file plays and reports 1.008s in an isolated Chrome check, so this is a load-timing question, not a broken file.
- 17:03 Cairo, live: the push that "went in at 16:47" had actually gone to the `secret-groups-keys` branch, not `main`, so Railway had nothing to deploy. Fixed by fast-forwarding `main` and pushing again (`bb9a730`); the deploy landed at 17:03 (`started: 2026-12-06T15:03:05Z`).
- Live pass at 390 and 768 on `bb9a730`, with two temporary accounts: created a group, sent text and a photo, the other member received both (2 items, 1 photo), replied, and the creator saw 3 in order with the photo and the reply; the photo is bounded at 260px and the list stays on the newest message at both widths. Screenshots inspected: `/downloads/live-group-390-b.png`, `live-group-768-a.png`. Both temp accounts deleted (200, login after 401) and the live counts are back to 7 users / 197 posts / 2 groups.
- Caveat on that live pass: it covers the group flow and the media path, not the secret-room-only branches (`need_keys`, the epoch boundary, the locked line), because a secret room can only be created through his admin link. Those were proven on a local server running the same commit.

### 2026-12-06 17:10 Cairo: B closed, group history for a new joiner (live, `13cc6f8`)
- Normal group, live at 390 and 768: A created a group with B, sent three texts and a photo, B saw all four, replied, and a third account C joined by invite link, was approved by A in the members sheet, and then saw the full five-item history including the photo with nothing locked. A's own list was identical before and after C joined: same order, no duplicates, no reordering.
- Secret group, same commit, on a local server (a secret room can only be created through his admin link): C holds only the epoch that started after they joined. The four older items show "الرسالة دي مش مفتوحة على الجهاز ده" and the post-join message reads normally. Old epochs are deliberately not re-wrapped for a newcomer, which is the boundary he set; nothing was widened.
- Screenshots inspected: `/downloads/live-b-390-c.png`, `live-b-768-c.png` (live), `secret-fix-390-c.png` (the bounded secret-room case).
- Cleanup: three temp accounts deleted (200 each, login after 401), counts back to 7 users / 197 posts / 2 groups.

### 2026-12-06 17:19 Cairo: C, a reel sent into a group (`d3227bd`)
- The owner's own words for this one (his message at 16:03): "يبقي ينفع ابعت ريلز جوه الجروبات زي الشات العادي برضو". The private chat already had reel messages (`kind: 'reel'`, sealed `{r: <postId>}`, rendered by `reelCard`), so groups now do the same thing instead of a second mechanism.
- What shipped: group messages accept `kind: 'reel'` with no upload at all, because the message references an existing video post and is sealed with the room key; the same `reelCard` renders it; a reel in an epoch the device cannot open shows the locked line; and the reel share sheet now lists groups under the contacts. Sending a reel into a room that is not open yet loads the room first (`d3227bd` fixed the first live attempt, where the send was dropped because the detail was not in memory).
- On the "must not block" requirement: nothing is uploaded when a reel goes to a group, so there is no upload to block the composer. Verified on live by sending a normal text message immediately after the reel in the same room.
- Live, 390 and 768, two temporary accounts: the share sheet listed the group next to the contact, the reel arrived in the room as one card with a working video element (not the broken state), the other member saw the same card, and a text message sent right after went through. Screenshots inspected: `/downloads/live-reel-390-b.png`, `live-reel-768-a.png`.
- Small defect seen in that screenshot, not introduced here: the reel card shows a broken-image glyph in its top-left corner, because the poster URL it derives from the Cloudinary video fails. The private chat uses the same card, so it has the same glyph. Worth fixing next, separately from C.
- `npm test`: the group suite passes. One check in `test/e2e.mjs` fails with "fetch failed (other side closed)" after the password-reset section; it fails identically on the commit before this work (`279896e` in a clean worktree), so it is pre-existing, not caused by C.
- Cleanup: four temp accounts deleted (200 each, login after 401), live counts back to 7 users / 197 posts / 2 groups.

### 2026-12-06 17:24 Cairo: the reel-card broken-image glyph is not fixed yet (`517ad18`)
- First attempt: `reelCard` now sets the video's poster only when the preloaded image really has pixels (`naturalWidth`/`naturalHeight` above zero), so a poster URL that returns a page instead of an image can never be attached.
- Verified live at 390 and 768 in both a group and a private chat: the card renders, the poster attribute is the Cloudinary `so_0` JPEG (which answers 200, `image/jpeg`, 576x1024), and the DOM has no `img` inside the card at all, zero broken images, no broken-card state.
- But the glyph is still visible in the screenshot, in the same top-left corner. So it is not an `img` and not the poster attribute: something else in or over the media box draws it. Not fixed yet; next pass is an element hit-test at that corner on the live card, plus a screenshot taken well after load to rule out a load-time artifact.
- Screenshots: `/downloads/live-poster-390-group.png` (glyph visible), `live-poster-390-dm.png`, `live-poster-768-group.png`, `live-poster-768-dm.png`.
- Cleanup: two temp accounts deleted (200 each, login after 401), live counts back to 7 users / 197 posts / 2 groups.
- 17:27: the poster change is backed out (`8d7b06a`), because the glyph is not the poster. Reproduced on a blank page with no app code, a single `<video>` and the same Cloudinary files: with a poster in the markup, with the poster set after load, and with no poster at all, the white broken-image mark appears in the video's top-left in both headless and headed Chrome. `readyState` is 4, `video.error` is null, the poster is a valid 200 `image/jpeg`, the mp4 is a 200 `video/mp4;codecs=avc1`, and a hit-test at that corner returns the `VIDEO` element itself with no img anywhere in the stack. So the mark is Chrome drawing on the media element in this environment, not an element the app can remove. Next: test the video element's attribute set and the same file in a plain `<video controls>` to see whether it is this Chromium's codec path, and check what his phone actually shows before spending more on it.

### 2026-12-06 17:46 Cairo: D, one composer for a person and a group, and a secret room that looks like one (`7b1682b`)
- Part 1, the send flow. The group composer was a different animal: emoji buttons, a plain field, a plain "ابعت", and no recording bar at all, so a voice note in a group started silently and could not be cancelled. It now uses the private composer's own markup and classes (`.composer`, `.mic`, `.send`, the input pill, the `rec-bar` with a live timer, cancel and send), wired to the group's recorder. No new CSS, no new tokens.
- Proven on live at 390 and 768: the group composer reports the same classes as the private one (`composer`, `rec-bar`, `mic`, `send`); starting a recording shows the bar and a running timer (0:02); cancelling closes the bar and sends nothing (0 messages, 0 audio); recording again and pressing send delivers one voice message (1 message, 1 audio).
- Part 2, the secret room look, exactly as approved: a lock mark and a "غرفة سرية" eyebrow above the name, the header underlined with the existing gold token, one line under the title saying the messages are only readable on a device that holds the key, and the same lock beside the send button. Nothing else changed; the glass look and the colour language are untouched.
- A secret room and a normal room side by side at 390 and 768, both looked at: `/downloads/d-side-390.png`, `/downloads/d-side-768.png`. The difference reads at a glance without shouting: gold eyebrow, gold hairline, the note, the lock at the composer; the normal room is plain.
- Live comparison of the two composers at 390: `/downloads/live-d-side-390.png`. They are the same structure and the same order. One difference I am not hiding: the private chat's mic carries the accent fill and the group's does not, because that rule is scoped to the private chat's element id, not its class. Same flow, slightly different emphasis.
- Secret rooms cannot be created on the live site without his admin link, so the secret-room half is proven on a local server running the same commit, and the live pass covers the composer and the recording flow in a normal group.
- `npm test`: the group suite passes; the one `test/e2e.mjs` check that fails is the same pre-existing "fetch failed (other side closed)" seen on the base commit.
- Cleanup: both temp accounts deleted (200 each, login after 401), `groupsEmpty` is 0, so no empty room was left behind. The live counts read 9 users / 3 groups / 197 posts at the end: two accounts and a group appeared during my window and are not mine.

### 2026-12-06 18:11 Cairo: header cleanup, one mic rule, rotation on removal, and the mail failure named (`e275293`, `123e6b7`, `f97fe6b`, `85bb076`, `f90b9c6`)
- Header: the note sentence under the room name is deleted from the markup (`#grpNote` no longer exists), and the white line is the room's own name. The room he screenshotted is stored with the name "غرفة سرية", which is why the label printed twice; the white line now hides only when the name is empty or identical to the label. Proven with a secret room named "أوضة الأسرار" (name in white) and one named "غرفة سرية" (gold label once).
- Composer: the lock beside send is gone (`#grpLock` no longer exists). The eyebrow lock stays.
- Mic: one rule, `.composer .mic:not(.rec)`, so the private and group mics are identical. It needs `!important` because `html[data-theme="dark"] #chatCol .mic` wins on id specificity; the recording red state is excluded by the selector.
- Live 390 and 768 on `f90b9c6`: both mics report the same gradient and the same icon colour, the room title is the room's name, and neither `#grpNote` nor `#grpLock` exists in the DOM. Screenshots `/downloads/live-mic-group-390.png`, `live-mic-private-390.png`, `live-mic-group-768.png`.
- Secret rooms: joining no longer rotates (`src/secret.js` used to set `needs_rotation = 1` on join). A newcomer is handed every epoch the room still has: the server's `missing` list now covers any epoch a member lacks, the gift route accepts a backfill without the current epoch, and the client sends every epoch it holds. Removal still rotates, and the secret panel's revoke route now sets the flag too (it did not before).
- Proof: member A sends "السر الأول" in a secret room, member B joins with a code afterwards, B reads the pre-join message decrypted (`/downloads/rot-joiner-390.png`). API check: `needsRotation` false after both joins, true after a revoke.
- Server cannot read the text: same text in a secret and a normal room is stored as ciphertext in `group_messages.text` (`8mfk32Xop5V7...` and `DeyRui/21APk...`), and `group_keys.wrapped` is wrapped to each member's public key. Encryption happens on the client before send; nothing in the group path encrypts server-side.
- Email codes on production: Brevo is configured and the key is valid, but Brevo refuses with `403 permission_denied`, "Your SMTP account is not yet activated". Not auth, not connection, not sender, not rate limit. `/healthz?diag=1` now reports the mail mode and the last failure code and Brevo's short text, with no key and no address.
- `npm test`: 651 pass, 0 fail. Every temp account used on production was deleted (200 each).
- Still open: the "green dots" in his empty-room screenshot are not in production's served CSS (no dot pattern, no canvas layer, blank empty room at 390); the dots are unreproduced and his screenshot or the admin link is needed. FCM receive side is built and tested locally but not committed yet.
- 18:13: the FCM receive side is live (`4b86e2d`), and the public failure text is scrubbed (`e22b6ab`). `POST /api/push/register` takes the cookie session plus `{token, platform:"android", app:"1.3"}` and stores the token against that user in a new `device_tokens` table (one row per token, upserted, with platform, app, ua and last_seen_at). `POST /api/push/unregister` drops the caller's own token, `GET /api/push/state` reports the count. One place prunes a dead token (`dropToken`), and account deletion drops that user's tokens. Nothing is sent: the Firebase service-account key is not on the server. Live proof on `e22b6ab`: register 200 (`devices: 1`), state `tokens: 1`, bad platform 400, no cookie 401, unregister 200, `tokens: 0`, account deleted 200.
- The health page's mail failure text is cleaned before it is stored: addresses become `[address]` and any 32+ character token becomes `[redacted]`, so a public URL cannot carry an address or a key.

### 2026-12-06 19:45 Cairo: reels stop when you leave and come back to the same video, and the app reopens where he was (`b58581e`, `9993cb4`)
- What he reported: leaving a playing reel for a chat keeps the audio going, coming back shows a different video, and closing the app loses the screen he was on.
- Real causes, from the code and from production, not theory:
  1. The reels player was never torn down on navigation. `public/reels.js` hid the overlay and only asked the iframe to stop through a `postMessage` guarded by `frame.dataset.on === '1'`, and nothing paused the media directly, so a hidden player could keep its audio.
  2. The reel index was not lost, the scroll was. Hiding the overlay is `display:none`, and Chrome drops the scroll position of a hidden scroller: the feed measured 0 after the hide (reproduced on live before the fix, `scroll: 0`), so the observer re-selected the first reel and the parent had no idea which one he had left.
  3. Nothing was persisted for the current screen at all. `showTab` kept the tab in memory only, `openChat` kept the peer in memory only, and the boot path read nothing but the URL query.
- Fixes: `close()` now asks the iframe where it is (`WaslaReelPos`) before hiding, pauses the iframe's `video`/`audio` elements directly as well as messaging it, and `openAt` sends `{wasla:'at', i}` on return so the feed scrolls back and the same reel resumes. The iframe also stops its player on `visibilitychange` when hidden. `public/app.js` keeps `wasla:route` in `localStorage` (`{tab}`, `{tab:'chat',peer}`, `{tab:'chat',group}`), `groups.js` writes the open room into it, logout clears it, and `enterApp` restores it unless the URL carries an explicit `?tab=`, `?u=` or `?publish=`.
- Live proof on `9993cb4` at 390 and at 768, signed in as @amr:
  - 390: reel index 5 (post 209) playing; tap الشات -> 0 playing videos, 0 playing audio, overlay hidden; tap ريلز -> back at index 5, post 209, playing again (t went 3s -> 8s, so it resumed the same reel, not a restart).
  - 768: same run with index 2 (post 102): before `{i:2,id:102}` playing, away 0 videos and 0 audio, after `{i:2,id:102}` playing.
- Live proof of the screen restore: a full page load (the same thing the phone does when the app is closed and reopened) lands back in the chat that was open (@phdgxt4, 4 bubbles rendered, الشات tab on) and back in the open group (عمرو) with the room's own content. Screenshots `/downloads/cloud-browser-20261206-174820.png`.
- Empty room: `renderMessages` now renders one quiet line, `لسه مفيش رسايل هنا. اكتب أول رسالة.`, using the existing `.empty-list` class and no new CSS. Live at 390 (`/downloads/cloud-browser-20261206-174833.png`) and at 768 (`/downloads/cloud-browser-20261206-174853.png`).
- The group he screenshotted is stored as a single Arabic letter: group 22, name `ع`, 3 members. The header is not garbled and the member line under it is `3 عضو`. A real Arabic room name (group 12, `عمرو`) renders correctly at 390 in the same header, so there is no bidi or font bug to fix. Type changes on that line are design and were left alone.
- Upload volume measured read-only through `/healthz?diag=1&` (counts and bytes only, no file names, `adff43c`): 56 files, 230,390,830 bytes. 44 `.mus` voice notes at 229,470,851 bytes and 12 `.jpg` at 919,979 bytes.

### 2026-12-06 19:56 Cairo: upload backup, measured, not built (nothing changed on the server)
- Volume, read-only from `/healthz?diag=1` at 18:51 (counts and bytes only): 56 files, 230,390,830 bytes. 44 `.mus` music tracks at 229,470,851 bytes, 12 `.jpg` at 919,979 bytes. No voice notes on disk (voice is encrypted `.bin` capped at 400 KB, none present) and no `.aud` story audio.
- The database `wasla.db` sits on the same volume and is not inside `uploads`, so an uploads-only mirror would leave the most valuable data unbacked. The diag page now answers `admin_only` to a non-admin request, so the DB size could not be read.
- Cloudinary: six clouds, each with only a cloud name and an unsigned preset (`bxmfhe3o`/`wasla_video`; `uhdgvzww`, `uu8dpszj`, `uhh3gted`, `sdifzwrb`/`wasla_app`; `n6tggq2f`/`wasla-app`). No API key or secret on the server, so usage cannot be read and nothing uploaded could be listed or deleted. Free plan is 25 monthly credits.
- Firebase: Cloud Storage now requires Blaze (a card) even inside the free 5 GB; Spark returns 402/403. Source: https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024
- Railway volume backups exist and can be scheduled, but are gated to paid plans (https://docs.railway.com/volumes/backups).
- Free and reachable today: his own Google Drive (15 GB, needs a one-time account connection, covers DB and uploads), a private GitHub repo with the vault token (uploads only, privacy cost, history growth), a Telegram bot (50 MB per file, 56 messages a night).
- Decision left with the parent: connect Drive for a nightly backup including the database, or a private-repo uploads-only mirror. Nothing was uploaded or changed.

## Reel upload keeps running in the background (17c968e)
- The publish iframe stays alive (hidden) when he leaves it mid-upload; a circular ring (#pubRing) shows the real XHR upload.onprogress percentage. Tap the ring to return. Network or session failure shows a red "!" ring plus a plain message; he taps and presses publish again (restarts that upload, the file stays selected).
- Live proof at 390 (as @amr): a slow-link simulation of upload.onprogress (real post still sent) kept climbing 30% to 60% while he went explore then chat, then the post landed (id 260, deleted afterwards). On the real link a 17 MB file finishes under 0.25 s, so a real climb cannot be sampled.
- Not done: true resume from a partial offset (needs a chunked server endpoint).

## Groups phase 1 (34a200c): info screen from the video
- Group info is now a screen with avatar, name, count, description link, search / share / mute buttons and two tabs (members, settings). Members tab: search, add, admin badge, promote and demote, remove, join requests. Settings tab: disappearing messages (off/24h/7d/90d, a sweep marks old messages deleted every 5 minutes), who may share the invite link (all/admins, enforced server side), whether new members see earlier messages (enforced by which epoch keys the admin's device wraps), invite link (new link, copy, share, close), rename, description, group photo (192px jpeg, max ~90KB stored in the db), @username, public/private, similar group, leave. Start-of-chat card above the messages when the room has messages (the empty room stays one quiet line).
- Server: new columns invite_perm, history_perm, avatar, ttl on chat_groups, muted on group_members; PUT settings validated; DELETE admins/:username (never the last admin); PUT mute. test/group-settings.mjs, full npm test exit 0.
- Live at 390 as @amr in group 22: start card, info screen, both tabs rendered and screenshots inspected. Not yet checked at 768. Not built: system lines ("X was added"), report, clear chat, QR code (no generator), join without approval (impossible: the key must be wrapped by a member device), calls/lock/translation (out by decision).

## Reels: watched reels come back (cause and fix)
- Cause: watched state was already stored per account on the server (watched_videos), but /api/videos only excluded videos watched in a DIFFERENT login session. A phone keeps the same session cookie across refresh and reopening the app, so everything he watched in this session stayed in the pool; the order is seeded by account id + session, so it was the same order every refresh, which put the same reels first again.
- Fix: no exclusion. Unseen reels first (same stable shuffle), then seen reels oldest-watched first; the feed never empties. A reel counts as watched after 1.5 s on screen (was 2 s). test/reels-watched.mjs rewritten for this.

## Groups phase 2a (9de2fce): reply, copy, pin, long-press, mentions
- Long-press (450 ms, or a tap) on a bubble opens the action panel: رد / نسخ / تثبيت (admins only) / امسح عندي / امسح عند الكل.
- Reply: the quote rides inside the encrypted payload as `q:{f,t}` next to `t`, so the server still stores ciphertext only. A reply bar above the composer shows who you are answering and can be cancelled; the bubble renders `.gi-quote` with the sender name and the quoted line.
- Pin: new column `chat_groups.pinned_id` (integer, the message number only, never text) and `PUT /api/groups/:id/pin`, admin-only. `pinnedId` comes back on `GET /api/groups/:id`; the bar under the header shows 📌 plus the decrypted line on each device and taps to scroll to the message. Unpin is the same button, `messageId: 0`.
- Mentions: typing `@` above the composer shows up to five member chips from the room's own member list; tapping one completes the username.
- Server tests in `test/group-settings.mjs` (member cannot pin, admin pins, members see the number, a foreign message id is refused, unpin clears it); full `npm test` exit 0.
- Live proof as @amr in group 12 (solo room), at 390: the action panel showed the five buttons; تثبيت raised the pin bar with "📌test pin one"; رد raised the reply bar and the sent message rendered `.gi-quote` with "amr / test pin one". At 768 the room renders with the header, start card, bubbles and composer intact (`/downloads/cloud-browser-20261206-195637.png`).
- Test messages "test pin one" and "reply two" were unpinned and deleted for all afterwards; the pin bar is hidden again.
- Not built yet: polls, event card, media/files tabs, group wallpaper, forward, save, system lines, report, clear chat.

## Chat stability: catch up after a dropped socket (ca8c376)
- What was wrong: if the websocket dropped, anything sent during the outage never showed up, even after reconnecting. Nothing re-fetched the difference; only the visibility handler did, and only for the 1:1 chat.
- Fix: on every socket open, the client re-syncs the open 1:1 chat and the open group (`window.WaslaGroups.refresh`), and `loadMessages` keeps messages that have no server id yet (a message still being sent is not wiped by the re-sync).
- Live proof at 390 as @amr: killed the socket, posted from a second tab during the outage (missing, as expected), reconnected -> the missed message appeared, nothing duplicated. Backgrounded simulation (socket killed while hidden, message sent, then visible) -> appeared on return, no duplicates. Ordering: 6 messages 120 ms apart stayed in order with unique ids, and a full reload showed the same 6 in the same order; 20 more in 4.8 s gave 30 rows still in order. Scroll: 30 rows / 2551 px stays pinned to the bottom, scrolling to the top works.
- Not proven: live push of another person's message while both are connected (only one account available), a real network drop, iOS backgrounding.

## Groups: forward (49fa3e2)
- The message sheet now has تحويل next to رد and نسخ. It opens a list of my rooms (pending invites excluded); picking one re-encrypts the text with that room's key and posts it there, so the message is sealed twice by two different room keys and the server never sees either copy.
- Live proof at 390 as @amr: the sheet listed both rooms (ع, عمرو), picking عمرو posted the copy next to the source. Test messages deleted and hidden afterwards; the room is back to its one-line empty state.
- Not built in this sheet yet: حفظ, and forwarding a photo or voice note (only text carries the payload right now).

## Groups: group wallpaper, admin-only (2f8ccfc, 26df71a)
- A "خلفية الجروب" section in the group settings tab with the line "بتتغير عند كل الأعضاء": eight presets plus "افتراضي". Only an admin can tap one (the settings endpoint was already admin-gated); a plain member sees the same section read-only with "المشرف بس هو اللي بيغيّرها".
- What is stored is a token (`p1`..`p8`, or null) in a new `chat_groups.wallpaper` column, validated server side. No CSS, no images and no user text reach the server, so the wallpaper cannot carry a payload.
- The message area takes the gradient on every device the moment the group details are re-read (the settings save already broadcasts a members event).
- Live proof at 390 and at 768 as @amr: the section appears with nine swatches, tapping one applied `gw-p3` and the area turned the brown gradient, the header/start card/bubbles/composer stayed readable (`/downloads/cloud-browser-20261206-202519.png` at 390 and `/downloads/cloud-browser-20261206-202615.png` at 768). Reset to "افتراضي" afterwards and the class is gone.
- The first set of gradients was too dark to read as a wallpaper on the dark theme, so the presets were brightened (26df71a) and re-proven.

## Groups: media tab (55d8cc3)
- The group info screen now has three tabs: الأعضاء / الوسائط / الإعدادات. الوسائط shows the room's photos as a three-column grid (last 36, newest first, each decrypted on the device through the same `openMedia` path the bubbles use) and its voice notes as players, with a count line "N صورة · M رسالة صوتية" and a quiet line when the room has none.
- It only reads messages already loaded for the open room (the last 100), so an old room's full archive is not paged yet.
- Live at 390 as @amr: sent a real encrypted photo to group 12, the tab listed "1 صورة · 0 رسالة صوتية" and the thumbnail decoded at 400x400 (`/downloads/cloud-browser-20261206-203126.png`). The test photo was deleted for all and hidden afterwards; the room is back to its empty state.
- At 768 the tab renders the same way: grid 482 px wide, cells 157 px, photo decoded (`/downloads/cloud-browser-20261206-203210.png`).
- الملفات is still not built: group file uploads do not exist yet, so the tab would always be empty.

## Fix: tapping a chat row opens the chat, not the profile (7ac6448)
- In محادثاتي the whole row was wired to open the other person's profile, so a tap on the name/row went to the profile and the only way into the chat was the bubble side. The row tap now opens the chat; the profile opens from the avatar only.
- Live proof at 390 as @amr: tapping the row (name area) opens the conversation, tapping the avatar opens the profile. Same at 768.

## TikTok probe: correctness fixes, route stays dormant (623c449)
- Blocked detection: `videoFacts` blocked now wins over a bare status code, so an attempt is not reported as fine when the page is the block page. `profileFacts` only reads `itemList`. A missing profile is `not_found` rather than blocked.
- The denominator excludes `skipped`, `bad_link` and `not_found`, so the block rate is over attempts that actually loaded something.
- The response streams: the cap is applied by `readCapped` and called from the fetch path instead of being defined and never used. A deadline now covers `fetchPage` and the yt-dlp call. Panel output is escaped. `no-store` on the JSON.
- One probe run with the real `ADMIN_PATH` (2 @nasa links): links 2, media_ready 0, blocked 1, no_list 1, denominator 2, block_rate 100%, 1711 ms. Video page 200/10204 three times, yt-dlp unavailable in the container, profile itemList empty.
- Known inconsistency left open: the per-attempt `blocked` flag can read false while the status code is 10204, because `videoFacts` and `looksBlocked` disagree. Not urgent per the owner; the rate itself already excludes those.
- The TikTok import tool itself is cancelled by the owner. The route and files stay behind the admin gate, dormant, and are not being developed further.

## Fix: settings screen was unreachable (ad1bd95)
- The settings screen (الحساب، المظهر، الملف الشخصي، الخصوصية، المحظورين، الأمان، الأجهزة، عن وصلة، تسجيل الخروج، حذف الحساب نهائيًا) was fully built but nothing could open it: the boot route did not accept `?tab=settings` and there was no button in the UI.
- The boot route now accepts `settings`, and the profile screen has an الإعدادات button next to the name.
- Live proof at 390 as @amr: `?tab=settings` opens `paneSettings` with both تسجيل الخروج and حذف الحساب present; from the أنا tab the الإعدادات button opens the same pane. At 768 the whole list renders correctly (`/downloads/cloud-browser-20261206-210219.png`).

## Fix: chat wallpaper covered only a thin band (87fe80c)
- The wallpaper layer itself was the full height of the chat, but the messages container paints its own opaque background from `redesign.css` (`html[data-theme="dark"] #chatCol .msgs`), and that rule outranks the `has-wp` override because it carries an extra element selector, so it wins the specificity tie. The only place the wallpaper showed was the ~31px gap between the header and the top of the message list, which is the thin band Amr saw.
- `chat-ui.css` now uses `html body .chat-in.has-wp #msgs, html body .chat-in.has-wp .msgs{background:transparent;background-image:none}` so the override outranks the theme rule. Header, nav and composer are untouched.
- Live proof at 390 as @amr with a real image wallpaper: layer height 638 = full chat height, messages background rgba(0,0,0,0), wallpaper visible behind the bubbles (`/downloads/cloud-browser-20261206-223922.png`, before: `-223610.png`). Same at 768 (`-223935.png`).

## Fix: group info panel bled over the chat (5a5bf6c)
- The panel was a centered rounded card on a translucent backdrop, so the conversation showed above it and the composer showed below it.
- It is now one opaque full-height sheet: backdrop opaque, box full width/height with no rounding, a fixed header row, and only the body scrolls (`#grpMembersBody` overflow-y auto, overscroll contained).
- Live proof at 390: panel 390x844 opaque rgb(11,18,32), body content 784 > viewport 739 and scrolls (`/downloads/cloud-browser-20261206-224213.png`, before: `-224014.png`).

## Group roles: admin owner / مشرف / عضو, enforced on the server (03cca75)
- Three levels in `src/groups.js`. Only admin changes group settings (name, photo, wallpaper, username, description, public, invite/history/ttl, link) and only admin assigns or removes a role. Admin is a single owner: the grant route now sets `mod` and refuses to touch the admin row, and the demote route only takes `mod` back to `member`. Moderators can pin, delete other people's messages and add members. Removing a member, settings and roles stay admin-only. The admin can never be removed or demoted.
- UI: solid "أدمن" badge on the owner with no actions on that row, "مشرف" badge with شيل الإشراف / شيله on moderators, خليه مشرف / شيله on plain members. Moderators get the add-member box, pin and امسح عند الكل; the settings tab stays admin-only.
- Live proof at 390 as a plain member (@amr in group 22 where @phdgxt is admin): settings PUT 403, grant role 403, remove member 403, pin 403; member list returns `phdgxt:admin, amr:member`.
- Not exercised live: the moderator level, because granting it needs the admin account (@phdgxt, the owner's). Also "mute" currently only exists as muting the group for yourself; there is no per-member mute for a moderator yet.

## Wallpaper: whole image, no crop, and the preview is the real frame (a6b5917, 0b99dbe)
- The chat wallpaper was `background-size:cover`, so a landscape or portrait photo was cut to fill the area. It is now `contain`: the whole picture is visible, and the space around it is filled by a blurred, slightly scaled copy of the same picture (`.wp-layer u`), with the sharp layer on top (`.wp-layer i`). The dim slider still works on top of both.
- The picker preview used a fixed 158px box with `cover`, which is why the preview and the chat never matched. The preview now takes the chat area's own aspect ratio at open time (`aspect-ratio` set from `.chat-in`), shows the same `contain` fit, and carries the same blurred fill. Measured at 390: preview 362x677 ratio 0.535 and chat 390x729 ratio 0.535.
- Live proof at 390 with a landscape 1200x600 image (four colour quadrants plus a white border, so any crop is obvious): the picker preview shows all four quadrants and the border (`/downloads/cloud-browser-20261206-225736.png`), and the chat shows the same whole image with the blurred fill above and below (`-225740.png`).
- The Android app is a WebView shell around the same site (`apk/wasla.apk`), so it inherits this. A rebuild of the APK is not something I can do here; the CSS/JS it loads is the same files.

## Wallpaper system line: no revert button, one line per change (ef9e693)
- The "رجّع القديمة" button and its whole revert implementation are gone; the line only says who changed the wallpaper and when.
- A save action can no longer emit twice (`_wpBusy` guard), and an identical change repeated within 10 seconds is dropped.
- Live at 390 in the chat with @phdgxt: two different wallpaper changes produced exactly two lines, the identical repeat produced none, and no revert button appears anywhere in the line (`/downloads/cloud-browser-20261206-225758.png`).

## Group wallpaper from the gallery (d286a8d)
- `PUT /api/groups/:id` now accepts either a preset code `p1`..`p8` or a `data:image/jpeg;base64,` image up to 240000 characters, the same shape the group avatar already uses, and it stays admin-only.
- The settings tab gets a "صورة من المعرض" button that shrinks the picked photo to at most 1080px and ~220KB of JPEG and sets it for the whole group, plus a swatch showing the current image.
- Rendering: `#grpMsgs.gw-img` shows the whole image (`contain`) over a blurred copy (`::before`, `z-index:-1`, `isolation:isolate`), so a portrait or landscape photo is never cut.
- Verified at 390: the group chat renders a real portrait image complete with the blurred fill (`/downloads/cloud-browser-20261206-225834.png`), and a non-admin PUT of a wallpaper returns 403. The upload path itself was not exercised live because it needs the group's admin account (@phdgxt, the owner's); @amr is a plain member in the only group he has.

## Gate background: the clip is trimmed to its clean window (3e2929a)
- The first crop (bottom 288px removed) was not enough: the TikTok mark fades in at the top-left of the frame from 0.0s to 5.0s, and the clip ends on a TikTok end card from 61.5s.
- `gate-fire.mp4` is now the 6.0s-61.5s window of the source, cropped to 576x736, no audio, 55.5s, 7.7MB. A per-frame scan of all 1,665 frames finds no mark (best match 0.47, pure noise; the mark scores 0.8+ when present).
- The gate unlocks on the 21-second song, not on the video, so a shorter loop is fine.

## Greeting gate verified live at 390 (f0e24a6, 2be212e)
- Full-screen gate on the real viewport with the fire background, hero line "دي تحية لعمك مورا", play button with a filling ring and a live time.
- Tapped play: ring fills and the time runs (`/downloads/cloud-browser-20261206-233902.png`). At 21s the gate clears straight into the chat list with no extra step (`/downloads/cloud-browser-20261206-233920.png`), and `GET /api/greeting` returns `{pending:null}` afterwards, so the completion is server-side, not local storage.
- Reloaded the page afterwards: the gate does not come back.

## Wallpaper crop editor (da6802a)
- Chat wallpaper sheet and group wallpaper both get: drag to move, pinch or the "الحجم" slider to zoom (100-300%), and "رجّع الصورة كاملة" to reset to whole-image contain, which stays the default when nobody touches it.
- The frame is the chat area's own aspect ratio, and the render uses the same geometry function (`WaslaCrop.geom`) as the preview, so what is framed is what lands.
- Chat stores the crop in the encrypted wallpaper payload (`w.c` + `w.ar`); groups store it in a new `chat_groups.wallpaper_crop` column, validated server-side (z 1-3, x/y 0-1, ar 0.05-20), cleared whenever the wallpaper is a preset or removed.
- Verified at 390: the sheet renders the crop section and the geometry paints a real frame at 160% zoom and an offset centre (`/downloads/cloud-browser-20261206-234813.png`). Not yet exercised: picking a photo through the gallery input, saving, and seeing the crop on the peer's side; and the group crop save round-trip.

## Gate back to the card design (c8363ff, bd56f73, c3cdab2, f770b70)
- Owner changed his mind on his own gate file: the card design from 01:38 is the only gate now. Dark glass card over the de-watermarked fire clip (`public/gate/fire.mp4`, 480w, 3.85 MB, encoded from `gate-fire.mp4`), muted and looping behind the veil. His scene cycler, the audio-reactive layers, the particles, the waveform panel and the scene randomness are out; his HTML file and the clip stay in the repo, unwired.
- Live at 390 (`/downloads/cloud-browser-20261207-002050.png`) and 360 (`-001653.png`). Server lock, the signup-tap audio start, the standalone page and the timer-from-playback are unchanged.
- Bug fixed: when the audio began on the signup tap, the gate never got a start stamp, so every completion returned `not_started` and the gate stayed up after the song ended. The mount now stamps when the audio is already playing.
- Bug fixed: the sign-up form could submit natively before `app.js` was wired, which put the password in the URL. `onsubmit="return false"` on `#authForm` closes that.
- No pause control: after the first tap the ring is progress only (`pointer-events:none`, static speaker glyph). The server counts listened time (`greetings.heard_ms` plus `started_at`), with a new `/pause` that banks the heard time and a `/start` that resumes it, so an interruption outside the user's control stops the clock too. Verified live: start, 3s, pause, complete -> `not_finished`; resume, 19s, complete -> `ok`.
- Full playthrough re-verified on production after the change: 21s, gate closes by itself, app opens.

## Reels play from their links (7596f2e)
- The TikTok player was never going to render: our own CSP had no `frame-src`, so it fell back to `default-src 'self'` and Chrome refused to frame `www.tiktok.com` (grey error box). Added `frame-src 'self' https://www.tiktok.com`. Verified live at 390 and 768: the first tiktok reel loads its `player/v1` iframe and the video plays inside `/reels` (`/downloads/cloud-browser-20261207-005511.png`, `-005525.png`).
- The player brings TikTok's own header, follow button, like/comment/share rail and bottom nav; that chrome is TikTok's, not ours. The overlay I had added stays removed - the reels look is the owner's.
- Still owed on reels: `/api/reels/tiktok` reads `src/tiktok-reels.json`, which moved to `public/`; the endpoint now returns total 0. Nothing on the client uses it, so it is dead weight to delete, not a bug in the feed.

## Gate is the neon frame card (3bf61b2, 428b292)
- Built from the owner's own reference (`/downloads/image-1be22d62.jpg`): gradient neon frame with the top notch and gold corner brackets, `وصلة` wordmark, gold title, concentric teal/gold rings with gold ticks, a waveform band across the middle, the speaker disc, the time and a progress bar. The fire clip still plays muted behind the card; a still background would stay still.
- The sub line "اسمعها للآخر عشان تدخل" is gone for good, not hidden.
- The speaker is decoration: the first tap starts the song, after that the disc takes no taps at all (`pointer-events:none`), so nothing the owner taps can mute or stop the audio. There is no seek and no pause control - the lock is still heard time on the server.
- Rings and waveform are driven by the real audio: `AudioContext` + `AnalyserNode` on `/greeting.mp3`, opened inside the signup tap (`prime()`) or the first tap on the disc. Ring pulse, halo and the 56 bars all move with the level. If a browser refuses the audio graph, the gate falls back to the idle line and still works.
- The title is `greetings.title`, i.e. whatever the owner types in the admin greeting box when he sends a greeting (server already stored it, `src/admin.js` `/greeting/send`); the fallback is `دي تحية لعمك مورا`. Nothing to set on the client.
- Verified live: 390 idle (`/downloads/cloud-browser-20261207-010610.png`), 390 playing with the waveform and ring moving (`-010621.png`), 768 playing (`-010628.png`), and the full 21s playthrough still closes the gate and opens the app on its own.
- Test account created for this check: `gateprobe4` (221) - no posts, delete at cleanup.

## Session persistence and the false reconnect banner
- Session persistence was already real: the session cookie is 30 days and the chat key lives in IndexedDB, so a new tab (what a phone does when it reopens the app) lands straight inside the app - no password, no unlock screen. Verified live as `amr14probe`.
- What was wrong was the login screen: "تذكرني على هذا الجهاز لمدة 30 يومًا" was unticked by default while the server always issued a 30-day cookie. It is ticked by default now, and the server honours an explicit untick with a session-only cookie (`req.body.remember !== false`), so a shared device still behaves the way the hint says. Verified by response header: unticked has no `Max-Age`, absent or ticked has `Max-Age=2592000`.
- The reconnect banner after the gate was our own doing: `enterApp()` opened the socket while the greeting was still pending, the server refuses `/ws` until it is heard, so the socket kept failing behind the gate, the backoff climbed to 15s and the app showed "بنعيد الاتصال…" as soon as the gate closed. The socket now waits for the gate (`WaslaGate.show({onDone})`, with a 32s fallback), and the banner only says "بنعيد الاتصال…" if a connection had actually been established once - before that it says "بنتصل…".
- Verified live on a brand-new account (`gateprobe5`, signed up through the UI at 390): the gate mounts with the song already playing from the signup tap, no banner while it is up, and after the 21s the app opens on استكشاف with the socket connected and no banner (`/downloads/cloud-browser-20261207-011414.png`).
- Login screen with the tick, at 390: `/downloads/cloud-browser-20261207-011303.png`.

## Read receipts
- The sender now sees a second tick when the other side opens the chat. One tick means it reached the server, two teal ticks mean the reader's cursor passed it.
- Server: `advanceReadCursor` returns how far the reader got and `/api/chats/:username/read` pushes `{type:'read', by, upTo}` to the other side's sockets; the history response carries `readUpTo` so already-read messages show both ticks after a reload. The unread badge uses the same `chat_reads` row, so nothing new was stored.
- Client: `ticksFor` renders ✓ / ✓✓ / ◷ / !, `msgSig` includes the read state so a re-render keeps it, a `read` socket event paints the open chat in place, and `patchMsg` now stamps the server id on the row (without that the just-sent message never matched).
- Verified live at 390 with two accounts: `gateprobe5` sends, `amr14probe` opens the chat, the sender's own message flips from ✓ to ✓✓ without a reload (`/downloads/cloud-browser-20261207-012017.png`).
- Still to do on this: group chats use `groups.js` and have their own tick code (`!`/`◷` only), so group read receipts are not covered yet.

## Docs pass, first tap on signup
- README corrected where it had gone stale: it still said the chat has no read receipts (it does now), it said posts take no video (they do), and the sessions section now says «تذكرني» is on by default and that unticking gives a session cookie, which is what the server actually does.
- Added the greeting gate and the reels feed to the feature list, with where the reel ids live and the note that the reels look is a front-end job.
- The first tap on signup is not dead: on a brand-new account created through the UI, the gate comes up with the song already at 0:05, i.e. the same tap that created the account started the audio. Seen twice tonight (gateprobe4 and gateprobe5 flows).

## Resumable chunked upload for large videos
- Server: `POST /api/uploads/init` (size, mime) gives an id and a 2MB part size; `PUT /api/uploads/:id/:n` writes one part under `DATA_DIR/chunks/<id>/`; `GET /api/uploads/:id` reports which parts landed; `POST /api/posts/video?...&upload=<id>` assembles the parts in order and runs the same publishing path as before. Asking to publish with a part missing is refused (`incomplete`), and a second `init` with the same size returns the same id with the parts it already has, which is what makes it resume. Parts are dropped after the post is created, and anything untouched is swept after 6 hours.
- Client: `uploadSmart` sends files over 6MB through `uploadChunked` (2MB slices, each retried up to 4 times with backoff, real progress), everything smaller stays one request. Wired in both the in-app composer and the standalone publish page.
- Verified: with a real 5.3MB mp4 over the API - init, two parts, re-init returned the same id with `have:[0,1]`, publishing without the last part gave 400 `incomplete`, after the third part the post was created with a Cloudinary link (201). In the live page, the client uploader pushed a 7MB blob as four parts with progress 0 -> 29 -> 57 -> 86 -> 99 and only the final publish was refused (415, the blob was not a real video).
- Not yet done: a full publish of a real >6MB video through the composer UI. The wiring is in place and the chunk path is proven on both sides, but I have not driven that exact flow end to end.
- Test post from the API check (id 262, gateprobe5) was deleted; the account shows 0 posts again.

## Chat wallpaper round-trip
- Pick from the gallery in the wallpaper sheet paints the preview, the zoom slider changes the fitted size (792 -> 951px on a 390-wide screen), «رجّع الصورة كاملة» clears it back to empty, and «تطبيق» sends it as a message.
- Both sides get it: the sender's own bubble turns into a system row «@user غيّر خلفية الشات», and the other account opening the same chat sees the photo as the chat background (`/downloads/cloud-browser-20261207-014809.png` sender after reload, `-014854.png` receiver).
- It survives a reload because the wallpaper rides in the encrypted message, not in localStorage (there is no `wasla:wp:` key on either account).
- Group wallpaper not checked yet: it needs an admin to promote the second account inside the group.

## Test accounts removed
- Deleted six accounts I created: gateprobe4, gateprobe5, amr9probe, amr11probe, amr13probe, amr14probe. Posts were deleted first (all were at 0) and each login now answers 401.
- amr9probe was held by the greeting gate (`403 greeting_required` on delete) until the greeting was actually played through the server: start, wait past the 21s clip, complete.
- Left alone: greetprobe1, gateprobe2, gateprobe3, amr6probe, amr7probe - no password on file, the owner needs to decide.

## A real >6MB video through the composer, end to end
- Closed the gap left by the chunked-upload work: a real 7.2MB (7,578,899 byte) webm was recorded in the page, put into the publish composer through its own file input, and published. It went over the 6MB line, so it took the chunked path, and the post came back with a Cloudinary link (`.../f_mp4,vc_h264,q_auto/v1796608522/uygf2tnwr14uirofdvwb.webm`).
- Seen playing in the app, not just created: the post renders on the profile with its poster frame and plays (`/downloads/cloud-browser-20261207-015704.png` at 390, playing 0:10/0:20; `-015707.png` at 768, playing at 0:14).
- The publish page is reached as `/publish?embed=1&type=reel`; from inside the app shell it loads in an iframe (`#publishFrame`) and the type switch closes the overlay, so driving it top-level is the reliable way.
- Test posts and the probe account were removed right after: both posts deleted, profile at 0, account deleted, login now 401.

## Gate rebuilt to match his picture (card by card)
- He said the live gate was not like his reference, and he was right: the first pass had a thin cyan hairline, flat gold text, thin rings, a bar-spectrum waveform, a teal speaker and a still background.
- Rebuilt in `public/gate.js` + `public/gate.css` against `/downloads/image-1be22d62.jpg`: double neon outline (3px gradient cyan to gold with layered glow) plus a thin gold inner line, gold filigree in all four corners, bracket ears on both sides, glowing top notch, a bigger gold title in Lalezar (self-hosted at `/fonts/lalezar-arabic-400.woff2`, because the CSP is font-src 'self' and the old build only ever fell back to Cairo), nine concentric rings with gold ticks, sparkles and light rays, a smooth gold/cyan wave line instead of vertical bars, a dark disc with a gold 3D speaker, gold time, and a progress bar with a knob. The background is the fire clip with a canvas ember/spark layer over it, and the veil is lighter so the flames read through the card.
- Rules he set still hold: no instruction line, the speaker is decorative and never mutes, rings and the wave are driven by a real AudioContext on `/greeting.mp3`, the title is the server text (`greetings.title`, fallback «دي تحية لعمك مورا»), and there is no pause or skip - the gate still only opens at 95% of the clip, confirmed by playing it through to the end on a fresh account.
- Screenshot at 390 against his image: `/downloads/cloud-browser-20261207-090603.png` (gate playing, 0:07) and the side-by-side `/downloads/gate-compare-final.png`.
- Still not identical: his ring cluster is tighter and more teal, his title has a heavier 3D extrusion, his card is a little taller (his picture also has the transport row we deliberately leave out), and his fire is warmer than the clip we have.

## The red «حصلت مشكلة في السيرفر» toast behind the gate
- Cause: the app booted and called contacts/groups/stories/feed/bell while the greeting was still pending, and the server refuses every API in that state (`403 greeting_required`). The client had no message for that code, so it fell back to the generic server error.
- Fix: those loads now wait for the gate (`startAppData` runs on the gate's onDone, or on the 32s fallback), `greeting_required` maps to no message, and `toast('')` does nothing. Seen on two fresh accounts afterwards: no red toast behind the gate, and the app is populated as soon as it opens.

## كود دخول الجروب السري بقى ظاهر للأدمن (طلب المالك)
- عمود `join_code` على `chat_groups` (migration في `src/db.js`). اللوحة بتعرض لكل جروب سري سطر «كود دخول الجروب» مع الكود وزرار «انسخ الكود» و«غيّر الكود» و«اقفل الكود»، ولما يكون مقفول بتعرض «مقفول» وزرار «ولّد كود للجروب».
- الـAPI: `POST /a/<token>/api/secret/:id/joincode` بيولّد كود جديد ويخزنه، و`DELETE` بيقفله، و`GET /a/<token>/api/secret` بيرجّع `joinCode`. مفيش أي رد بيوصل للعضو فيه الكود: `/api/secret/info` لسه بيرجّع الاسم بس.
- الدخول بقى يقبل كود الجروب زي الكود الشخصي بالظبط: `/api/secret/join` بيقارن الكود بالكود الشخصي الأول (زي ما هو)، ولو مفيش تطابق بيقارنه بكود الجروب ويضيف العضو. الكود الشخصي (مرة واحدة) لسه شغال.
- إثبات على نسخة محلية من نفس الكوميت المرفوع، في Chrome على 390 و768 (`/downloads/panel-390.png`، `/downloads/panel-768.png`): الكود ظاهر، والزرارات اتدوست فعلاً — «ولّد كود» على جروب مقفول طلّع كود، «غيّر الكود» غيّره، «اقفل الكود» رجّعه «مقفول» والرسالة «الكود اتقفل». واختبار API: الدخول بكود الجروب ضاف العضو (200 والجروب ظهر في `/api/groups`)، وبعد القفل نفس الكود رد `400 bad_code`.
- اللي مش متأكد منه: شاشة اللوحة على الإنتاج. `ADMIN_PATH` في متغيرات Railway ومش معايا، ومش بدخل على حساب المالك، فالشكل النهائي على الإنتاج لازم يتشاف من جلسة الأدمن بتاعته.

## التحية بتوصل على السوكت في نفس اللحظة
- السيرفر بيبعت `{type:'greeting'}` لكل مستقبل بعد ما يحفظ التحية على طول (`src/admin.js`). الكلاينت عنده `case 'greeting'` في `onEvent` بينده `showGreetingNow()`: بيقفل السوكت، بيطلّع البوابة، وبعد ما تخلص بيرجع يوصّل ويعيد تحميل الكونتاكتس والقصص والفيد والبيل. لو مش فاتح التطبيق، التحية بتفضل مستنية وبتطلع أول فتحة (السيرفر بيرفض كل API بـ`403 greeting_required`).
- إثبات محلي end-to-end بسيرفر حقيقي وعميل ws حقيقي: الأدمن بعت تحية والمستقبل فاتح → السوكت استلم `hello,greeting` في أقل من ثانية، والتحية فضلت مستنية لأول فتحة (200 فيها الـid والعنوان)، وكل API تاني رد 403 لحد ما تتسمع.
- إثبات لايف: حساب جديد `probe3912` على 390 طلعتله البوابة أول فتحة (`/downloads/cloud-browser-20261207-100005.png`)، مفيش توست أحمر، وبعد ما سمعها التطبيق فتح عادي (`-100035.png`)، و768 (`-100042.png`). الحساب اتحذف والباسورد بقى 401.
- النص التاني (تحية تطلع على شاشة واحد فاتح التطبيق) محتاج إرسال من لوحة الأدمن، يعني جلسة المالك.

## حاجتين اتصلحوا في السكة
- توكن اللوحة لو فيه شرطة أو `_` كان بيكسر اللوحة كلها: الصفحة كانت بتبني لينك `panel.js` من التوكن بعد شيل كل حاجة مش حرف/رقم، و`panel.js` كان بيشيلها تاني، فكل طلبات اللوحة كانت بتروح 404 والصفحة تطلع فاضية. بقى التوكن متعمول له `encodeURIComponent` في الـsrc ومحتفظ بيه زي ما هو في `panel.js`.
- زرار النسخ في اللوحة بقى فيه fallback بـtextarea مخفي و`execCommand` لما الـclipboard API يترفض، عشان «انسخ الكود» يشتغل على الموبايل.

## الشات بشكل صورة المالك (d91efd8)
- طبقة جديدة آخر `public/chat-ui.css` (كلها `!important` لأن redesign/modern بيستخدموا `html[data-theme]` و`#chatCol`): خلفية #050505، فقاعة الوارد #141416 بحد رفيع، فقاعة الصادر ذهبي #C6A15B بكتابة غامقة، الوقت جوه الفقاعة، الزاوية اللي ناحية الصورة أقل استدارة.
- الهيدر: صورة دائرية بالحروف + الاسم عريض + سطر رمادي تحته (عدد الأعضاء في الجروب / بيكتب في الفردي)، وأيقونتين دايرين على الطرف. في الجروبات اتضاف `#grpAv` و`#grpInviteBtn` (بيفتح إعدادات الدعوة في بانل الجروب)، وزرار «الأعضاء» النص بقى أيقونة معلومات.
- اسم المرسل فوق الفقاعة بلون من بالِت حسب اليوزر + حبة لقب (أدمن/مشرف) من `G.detail.members`، وصورة دائرية جنب الفقاعة من تحت بشارة صغيرة — في `groups.js` (نفس الشكل للجروبات السرية).
- الاقتباس: خط ذهبي على الجنب + اسم بالذهبي (`.gi-quote` و`.quote`).
- الكمبوزر: حبة غامقة، المشبك بقى أيقونة مشبك، وزرار الإرسال دايرة ذهبية بسهم — نفس الزرارين ونفس الوظائف.
- مفيش سلوك اتغيّر: القراية، الخلفية، الاقتباس، المرفقات، بانل الجروب، التفاعلات.
- الدليل: جروب حقيقي محليًا على 390 (3 حسابات + اقتباس) `/downloads/group-390.png`؛ ولايف على الإنتاج بعد الدبلوي: جروب 390 `/downloads/cloud-browser-20261207-110520.png`، جروب 768 `-110526.png`، فردي 768 `-110540.png`، وفردي 390 `-110154.png`.
- لسه مفتوح: الزرار العايم «+» — اللي في الشات فعلًا هو `#attachBtn` (مدخل المرفقات) مش زرار نشر، فالسؤال راح للمالك قبل ما يتخفي.
- التنظيف: حسابات الإنتاج (look31979, grpa911, grpb911) اتحذفت، وكل واحد ريلوجينه 401.

## علامات القراية في الجروبات (aee5e33)
- نفس منطق الفردي بالظبط على نفس الجدول المخزّن: `group_reads(user_id, group_id, last_message_id)`. اتضاف `readUpToFor(groupId,userId)` = أقل مؤشر قراية بين باقي الأعضاء، وبيتبعت مع `GET /api/groups/:id/messages` زي `readUpTo` في الفردي.
- `POST /api/groups/:id/read` بقى يبعت `{type:'group_read', groupId, by, upTo}` لباقي الأعضاء على السوكت، فعلامة اللي بعت بتتغيّر في نفس اللحظة.
- الكلاينت (`groups.js`): ساعة ◷ وهي بتتبعت، ✓ اتبعتت، ✓✓ لما كل الأعضاء يقرروا (نفس `.tick` المستخدم في الفردي ونفس الألوان، و`✓✓` بلون غامق يبان على الفقاعة الذهبية). مفيش أي لمس للستايل المعتمد.
- إثبات محلي بـ3 حسابات: بعد الإرسال ✓، وبعد ما B فتح بس فضلت ✓ (لأن C لسه)، وبعد ما C فتح كمان بقت ✓✓.
- إثبات لايف على الإنتاج بحسابين (rra921/rrb921): 390 قبل القراية ✓ (`cloud-browser-20261207-111152.png`)، وبعد ما الطرف التاني فتح الجروب ✓✓ على 390 (`-111228.png`) و768 (`-111236.png`).
- التنظيف: الحسابين اتحذفوا وريلوجينهم 401.

## معاينة اللينك (Open Graph) — `2f2c723`
- صورة `public/og-wasla.png` 1200×630 بهوية الذهبي وخط القاهرة، على مسار ثابت، و17 ميتا (og + twitter) بعد `<title>` في `index.html` بروابط مطلقة.
- لايف: الصورة `200` و`content-type: image/png` و`259688` بايت، والـCSP بتسمح بـ`img-src 'self'`، والصفحة بترجّع الميتا كاملة لـuser-agent بتاع بوت (`WhatsApp/2.23`).

## لوحة التحية: «0 حساب» — `71b5379` + `2b6a4fc`
- **السبب:** مش استعلام ولا جلسة. الـ`<select id="gMode">` الافتراضي كان «مستخدم واحد»، وخانة الاسم فاضية، فاللوحة كانت بتبعت `usernames: []` وترجع `count: 0` — يعني «0 حساب» و«مفيش مستلمين» على أي حساب أدمن، مش على حساب المالك.
- الإصلاح: الافتراضي بقى «كل الموجودين على المنصة»، و«مستخدم واحد» من غير اسم بقى يقول «اكتب اسم المستخدم» و«أكتر من مستخدم» من غير اختيار يقول «اختار مستخدم واحد على الأقل». الاستعلام كمان بقى `COALESCE(is_bot,0)=0` مع استثناء `deleted-account` و`wasla_bot` صراحة، ورد المعاينة بقى فيه `totals` فاللوحة تقول «0 من N» لو العدد صفر فعلًا.
- `/healthz?diag=1` بقى يقبل أي حد في `ADMIN_USERS` (كان `MUSIC_ADMIN_USERNAME` بس، فالمالك كان بياخد `admin_only` وهو أدمن اللوحة).
- دليل محلي بنفس الكود: `preview all` → `count: 3` و`totals {users:4, real:3}`، `one` + اسم → `count: 1`، وإرسال لـ`sara` → `sent: 1` وصف `greetings` اتعمل بـ`played_at: null` (يعني هتشوف جيت التحية أول فتحة).
- `/healthz` بقى بيرجّع `build` (أول 12 حرف من كوميت Railway) عشان أي حد يتأكد إن اللايف على الكوميت الصح.

## الأوضاع الستة: إصلاح مولّد الـCSS + رفع نسخة الـSW
- **باج في المولّد:** أي سيلكتور يبدأ بـ`html` كان بيتحول لـ`html[data-theme="gold"] html body …` — سيلكتور ميّت (مستحيل `html` جوه `html`)، فقواعد `modern.css` اللي بتبدأ بـ`html body` كانت بتفضل بألوان البالِتة القديمة. الدليل: تاب الريلز في الوضع الذهبي كان لونه تركواز `rgba(75,215,196,.13)` (بكسل 25,41,33) بدل الذهبي. اتصلح في `scope_sel()` وبقى يستبدل `html` بدل ما يضيف قبله، ويتعامل مع كل سيلكتور في القايمة لوحده. `modes.css` بقى 191044 بايت و0 سيلكتور ميّت و**0 قاعدة** بتلمس `light`/`dark`.
- الـ`sw.js` ات bumped لـ`wasla-v11` (كان v10 على main)، وإلا المتصفح اللي زار قبل كده كان هيفضل يخدم `index.html` و`modes.css` القديمين من الكاش.
- بعد الإصلاح: تاب الريلز في الذهبي بقى `rgba(212,175,55,.13)` (بكسل 42,36,15) بدل التركواز.

## أرقام وتباين ومولّد الأوضاع (جولة 14:0x)
- **الأرقام كانت بتطلع نقط:** `fmtCount` كان بيحوّل الأرقام لأرقام عربية-هندية (`arNum`)، والصفر العربي (٠) بيبان كنقطة صغيرة في كروت البروفايل. بقى يطلع أرقام لاتينية في كل الأوضاع.
- **تباين مقاس مش بالعين:** سكربت `/tmp/wl-scripts/contrast.mjs` بيمشي على الشاشات في كل وضع ويحسب نسبة تباين WCAG لكل نص (4.5 للعادي، 3 للكبير) ويطلع الفاشل. اللي طلع واتصلح:
  - أزرار البروفايل (`#paneMe .prof-actions .mini`) كانت نص أكسنت على خلفية الصفحة — **1.07:1** في الذهبي (زر «تابع»/«المحفوظات»). بقت خلفية أكسنت + نص `accent-ink` (≥7:1).
  - زر «أضف قصة» في الاستكشاف كان **1:1** (أبيض على أبيض) — بقى بلون النص الأساسي.
  - النص الثانوي في الزمرد والورد كان **3.69/3.83:1** — `faint` اتغمّق لـ`#546A5F` و`#856063` (بقى 4.7-6.0:1 على الخلفية والكروت).
- **لوحة التحية:** الرد بقى فيه `mode` اللي السيرفر فهمه، واللوحة بتكتبه على الشاشة («كل الموجودين»/«مستخدم واحد»)، والوضع بيتبعت في الكويري كمان (`?mode=all`) فلو جسم الطلب ماوصلش منقعش على «مستخدم واحد» بصفر. وفوتر اللوحة بقى يعرض نسخة الكوميت.
- **البريد:** `MAIL_PROVIDER=brevo|smtp|gmail` بيختار المزوّد صراحةً من غير حذف مفاتيح قديمة (Brevo بيرجع 403 permission_denied: حساب SMTP مش مفعّل).

## لافتة ربط الإيميل + سطر الـSpam
- لافتة في شاشة المحادثات بتظهر لأي حساب مش رابط إيميل: «اربط إيميلك عشان تقدر ترجع حسابك لو نسيت كلمة السر» + زر «اربط دلوقتي» (بيفتح الإعدادات → الحساب ويفوكس خانة الإيميل) + «بعدين» (بتخفيها على الجهاز ده، محفوظة في `localStorage` لكل حساب).
- سطر «لو ملقيتش الرسالة، بص في مجلد الـSpam وعلّم عليها Not spam» اتضاف في شاشة كود الربط وفي قسم الحساب في الإعدادات.
- تحقق محلي 390: اللافتة ظاهرة (rect 364×62 فوق القايمة)، «بعدين» بتخفيها، وبعد ريفريش فضلت مخفية.

## رسايل الإيميل الواضحة + الدخولية في الفتح البارد — `c00ddba`
- **سبب فشل كود ربط الإيميل على الإنتاج:** `POST /api/account/email/start` بيرجّع `{"error":"mail_failed"}` 502 لكل عنوان — الوهمي `gggchjckfj@gmail.com` والعنوان السليم زي بعض — و`bad_email` 400 للشكل الغلط و`email_taken` 409 للمتربط بحساب تاني. يعني العنوان مش السبب: الإرسال نفسه واقع. `GET /api/account` بيرجّع `mailReady: true` (مزوّد متظبط) فالرفض من المزوّد. السبب الدقيق في `/healthz?diag=1` → `mail.mode` + `mail.last.code` (بريفو 403 / جيميل EAUTH / not_configured).
- **تصحيح للي قلته قبل كده:** رد `{"sent":true}` من `/api/password/reset/start` مش دليل إن الإيميل بيتبعت — المسار ده مش بيستنى الإرسال أصلًا، فبيرد «اتبعت» في كل الحالات.
- **رسايل تحت الخانة** بدل التوست اللي بيختفي: غلطة دومين قبل الإرسال («الإيميل فيه غلطة؟ تقصد name@gmail.com؟» — gmial/gmail.con/hotmial/outlok/yaho/iclod…)، شكل غلط، «متربط بحساب تاني»، «حاولت كتير استنى N دقيقة» (المدة من `retryAfterSec`)، وإرسال واقع «المشكلة عندنا مش في عنوانك». وعنوان وهمي بشكل سليم مفيش خدمة بريد بتعرف تكشفه وقت الإرسال (جيميل بيقبل وبعدين يعمل bounce)، فالسطر الصادق + تلميح الـSpam + «اتخطى دلوقتي» هو أقصى اللي ينفع.
- **`phdgxt4@gmail.com` بترجع `email_taken` على الإنتاج** — الإيميل مربوط بحساب تاني حي، فالمالك مش قادر يربطه من حسابه لحد ما الحساب التاني يتشال من لوحة الإدارة (مش حساب عملته أنا، فمش بلمسه).
- **الدخولية في الفتح البارد بس:** `sessionStorage: wasla_intro_seen` (و`?intro=1` بيفرضها للاختبار). قياس على الإنتاج 390: فتح بارد → الحركة بتشتغل والشاشة تتقفل عند 3.75s؛ إعادة فتح نفس التاب (زي الرجوع من قايمة التطبيقات) → تتقفل عند 1.7s من غير حركة.
- **`«Not spam»`** كانت الأقواس معكوسة في السطرين (bidi)؛ بقت `<bdi dir="ltr">Not spam</bdi>`.
- **تحقق لايف 390 و768** بحساب حقيقي اتعمل من الواجهة على الإنتاج: رسالة «متربط بحساب تاني» ظاهرة في الإعدادات، ورسالة «الإرسال واقع» ظاهرة في 768. الحسابات التجريبية (mailp213344, linkp18832, linkvis4169) اتشالت وكلها بترجع 401.

## حالة البريد بقت مقروءة من برّه — `1c5c513`
- `/healthz` (الرد العام، من غير توكن) بقى فيه `mail: {mode, lastCode, lastAt}` — اسم المزوّد وكود آخر خطأ ووقته بس. مفيش مفتاح ولا نص رسالة بريفو ولا عنوان بريد. `/healthz?diag=1` لسه محتاج أدمن (401 من غير جلسة).
- **النتيجة على الإنتاج:** `{"mode":"brevo","lastCode":"brevo_http_403"}` — يعني الإرسال لسه رايح لبريفو (مش جيميل)، وبريفو رافض بـ403 permission_denied: المرسل/الدومين مش متوثّق. ده سبب فشل كود الإيميل لكل العناوين، ومالوش علاقة بعنوان المستخدم.
- الحل من ناحية السيرفر: `MAIL_PROVIDER=gmail` + وجود `GMAIL_USER` و`GMAIL_APP_PASSWORD` (app password من غير مسافات). لو المفاتيح مش موجودة، الفرض على gmail بيرجع لبريفو تاني.
- تحقق محلي بنفس الكود: سيرفر بـSMTP على بورت مقفول → `{"mode":"smtp","lastCode":"smtp_ESOCKET"}` بعد محاولة إرسال فاشلة.

## البريد: gmail على Railway = ETIMEDOUT (الشبكة قافلة SMTP) — `4f6d0da`
- بعد ما اتسجل `MAIL_PROVIDER=gmail`: `/healthz` بقى `{"mode":"gmail","lastCode":null}`، وأول إرسال حقيقي رجع `mail_failed` بعد **10.3s** و`lastCode: gmail_ETIMEDOUT`، والتاني في **0.24s** بـ`gmail_unreachable`.
- **مفيش EAUTH خالص:** الاتصال بـsmtp.gmail.com على 465 و587 بيتعلق لحد المهلة، فالباسورد عمره ما اتجرب. نفس الكود من شبكة مفتوحة رجّع `gmail_EAUTH` في 224ms بباسورد غلط — يعني الكود سليم والمشكلة في شبكة Railway.
- **الخلاصة: جيميل SMTP مش ممكن على Railway.** المسار الشغال الوحيد هو HTTPS (بريفو) بعد توثيق الدومين/المرسل، أو خدمة بريد بالـAPI.
- اتصلح كمان: الطلب كان بيقعد معلق **دقيقتين** من غير رد (مفيش مهل على ترانسپورت جيميل). بقى: مهل 5s، محاولة 587 لو 465 مسدود، وقفل 5 دقايق بعد فشل شبكة (`gmail_unreachable`) عشان المحاولات اللي بعدها تفشل فورًا.

## مزوّدات بريد بالـAPI على HTTPS: SMTP2GO و Mailjet جاهزين — `ded825b` + `3a72a43`
- بريفو وقّف الإرسال نهائيًا (مراجعة امتثال: «Your sending is paused because a compliance review found that our Terms of use are not met»)، وجيميل مستحيل على Railway (ETIMEDOUT). فالمسار الشغال لازم يكون HTTPS.
- اتضاف في `src/mail.js` (كلهم بمهلة 12s وكود خطأ قصير + `lastDetail` من كلام المزوّد بعد التنقية):
  - **SMTP2GO**: `MAIL_PROVIDER=smtp2go` + `SMTP2GO_API_KEY` + `MAIL_FROM` → `POST https://api.smtp2go.com/v3/email/send`. الخطة المجانية دايمة: 1,000/شهر و200/يوم، من غير كارت، وبتقبل توثيق مرسل واحد من غير دومين (سقف 25/ساعة لو مفيش دومين).
  - **Mailjet**: `MAIL_PROVIDER=mailjet` + `MAILJET_API_KEY` + `MAILJET_SECRET_KEY` + `MAIL_FROM` → `POST https://api.mailjet.com/v3.1/send` (Basic auth). مجاني 6,000/شهر وبيقبل Validate a Sender Address.
  - **SendGrid**: مسار موجود بس الخطة المجانية اتلغت لحسابات جديدة (تجربة 60 يوم من 25 مارس 2025) — مش خيار دايم.
- تحقق محلي بمفاتيح وهمية: `smtp2go_http_403` في 326ms (رسالتهم عن صيغة المفتاح `api-[A-Za-z0-9]{32}`)، `mailjet_http_401` في 460ms، `sendgrid_http_401` في 126ms — الطلبات بتخرج وترجع على HTTPS تمام.
- wake كل 5 دقايق على `/healthz`: أول ما `mode` يبقى مزوّد شغال، اختبار إرسال حقيقي بحساب فحص + تنظيفه.

## Next
- The app shows "بنعيد الاتصال…" right after the gate closes on a brand-new account (seen on one run, not on the last).
- Session persistence, then the four errors (reels playback, read receipts, dead first tap on signup, crop/gallery round-trip), watermark frames, reels admin panel at 390, resumable chunked upload, docs audit.
- Cleanup: greetprobe1, gateprobe2 (211), gateprobe3, amr6probe (213), amr7probe (214), amr9probe, amr11probe, amr13probe, amr14probe. amr10probe never got created.


### 2026-12-07 23:04 Cairo: مؤشرات قراءة مستقلة لكل محادثة — نشر بطلب المالك رغم فشل الاختبارات
- السبب: قيمة `readUpTo` المفردة في واجهة الشات كانت تُستخدم بين المحادثات، ما قد يعرض علامة قراءة من محادثة أخرى بعد التبديل إليها.
- التغيير: أضيف `public/read-cursors.js` بمخزن مستقل لكل peer وتحديث رتيب لا يرجع مع الأحداث المتأخرة؛ رُبط بـ`public/app.js` عند وصول الحدث وفتح المحادثة وتحميل التاريخ، وأضيف للأصول المحفوظة في Service Worker (`wasla-v16`).
- التحقق: `node test/read-cursors.mjs` ينجح. اختبار E2E ينجح حتى فحص حدث القراءة الحقيقي، ويثبت أن الحدث يحتوي `by,type,upTo` فقط بلا محتوى رسالة.
- النشر: دُفع commit الميزة `eda113e2986c` إلى `main` بطلب المالك رغم فشل الاختبار الكامل. تحقق `/healthz` من `build=eda113e2986c` و`ok=true`، والصفحة الرئيسية و`/read-cursors.js` و`/sw.js` ترجع HTTP 200؛ ملف الواجهة يشير إلى الوحدة وService Worker يحمل `wasla-v16`.
- الحاجز وقت كتابة هذا السجل: `npm test` كان يتوقف في `test/e2e.mjs` عند إعادة تسجيل الدخول بعد logout القديم (`POST /api/login` → `UND_ERR_SOCKET: other side closed`). تم تحديد سببه وإصلاحه لاحقًا، وأُعيد تشغيل المجموعة كاملة بنجاح؛ راجع سجل 23:41 أدناه. نجاح الاختبارات لا يعني تحققًا شاملًا لكل ميزات المنتج.
- أزيلت سجلات `LOGIN-TRACE` المؤقتة من `server.js`، ولم يتبق تغيير إنتاجي في الخادم لهذه الميزة.

### 2026-12-07 23:41 Cairo: إصلاح استقرار اختبارات E2E
- السبب: مؤقّت `SIGKILL` في `stopServer()` كان يقرأ المتغير العام `server` بعد إعادة تشغيله، فيمكن أن يقتل الخادم الجديد بدل العملية القديمة.
- الإصلاح: حفظ مرجع العملية القديمة قبل تصفير `server` واستهدافها وحدها بإنهاء الطوارئ؛ أضيف helper لطلبات HTTP المحلية يفرض `Connection: close` ويُستهلك محتوى الاستجابات المباشرة اللازمة لتفادي إعادة استخدام sockets قديمة.
- تصحيح اختبارات قديمة لتوافق السلوك الموثّق دون تغيير الإنتاج: جلسة التسجيل الافتراضية 30 يومًا، منع تخفيض دور مالك المجموعة بـ403، إبقاء `theme.js` خارجيًا same-origin وفق CSP، وحقول `/healthz` العامة المنقّحة.
- التحقق: `node test/e2e.mjs` نجح كاملًا، ثم `npm test` بعد rebase على `e1c2909` انتهى برمز خروج 0. لا يوجد تغيير في منطق الإنتاج أو سجلات `LOGIN_DEBUG`.

### 2026-12-08 — حدود الرسايل في الجروبات (`حد السبام`)
- راوت `/api/groups/:id/messages` (HTTP) ماكانش عليه أي حد، بعكس الشات الفردي (السوكيت محدود 40 إطار/10 ثواني) والبوستات (20/10 دقايق) والتعليقات والفويس.
- اتضاف `makeLimiter` جوه `mount` في `src/groups.js`: **60 رسالة في الدقيقة للحساب**، والرد `429 too_many`.
- `npm test`: 0 FAIL.

### 2026-12-08 — نسخة احتياطية تلقائية (`src/backup.js`)
- لقطة متسقة من `wasla.db` بـ`VACUUM INTO` (ومعاها أرشيف `tar.gz` للـuploads)، محفوظة في `DATA_DIR/backups` بآخر 7 نسخ.
- رفع على Firebase Storage لما `FIREBASE_SA_JSON` موجود (JWT موقّع RS256 → OAuth → `upload/storage/v1`)، وبيدوّر على الباكِت `*.firebasestorage.app` وبعده `*.appspot.com`.
- بيتشغل تلقائي كل 24 ساعة بعد أول دقيقة، وكمان زرار من لوحة الأدمن: `POST /a/<token>/backup` و`GET /a/<token>/backup/status`.
- `/healthz` بقى يوري أسماء ملفات آخر نسخة وأحجامها بس (مفيش مسارات داخلية).
- الاختبار المحلي: لقطة 409,600 بايت اتعملت بنجاح، والرفع اتخطى (`no_firebase_key`) لحد ما المفتاح يوصل.

### 2026-12-08 — Mailjet هو المزوّد الحالي + بداية المنشور الصوتي
- `src/mail.js`: `MAILJET_CREDENTIALS` (أو MAILJET_API_KEY+SECRET) بيكسب على مسارات brevo/gmail القديمة، فتبديل المزوّد بقى بمفتاح واحد. `npm test` 0 FAIL.
- بداية المنشور الصوتي (باك إند بس، من غير واجهة لسه): عمود `posts.audio_dur`، و`POST /api/posts/audio` (حد 10 ميجا / 5 دقايق، رفع على نفس مستضيف الفيديو، والمنشور kind='audio' بيظهر في الفيد)، و`viewPost` بيرجّع `audio:{url,dur}`.

## 2026-12-08 — منشور صوتي (مسجّل على اللايف)
- `7757f2b` واجهة المنشور الصوتي: زرار «🎙️ صوت» في الكومبوزر، قراءة طول الملف قبل الرفع، مشغّل في الفيد (تشغيل/إيقاف، −10/+10، شرايط، مدة).
- `1cb2b39` المدة المعروضة من السيرفر مش من المتصفح (كانت بتوري 0:06 بدل 0:21).
- `117f862` تباين شرايط الصوت على الكارت (currentColor بشفافية) — كانت رمادي غامق مش باين.
- تحقق لايف على 390 و768: المنشور ظهر بكارت فيه 0:21 و−10/+10 والشرايط بتتعبّى مع التشغيل (`audio-post-390.png`, `audio-post-768.png`).
- سبب تعطّل النشر قبل كده: CI فاشل في `security-fixes` بسبب مفتاح `lastOk` الجديد في /healthz → اتصلح في `c70b9a4`.

## 2026-12-08 — التباين الكامل + حدود السبام
- قياس آلي لكل نص ظاهر في الست أوضاع (gold/dark/ocean/light/emerald/rose) بنسبة التباين الحقيقية مقابل الخلفية الفعلية (مع تجاهل الخلفيات المتدرجة اللي بتغلط القياس).
- `aebb0e1` نصوص صغيرة أغمق في الأوضاع الفاتحة (كانت 3.1–4.1)، وأفاتار الحكايات أخضر غامق، وحرف الأفاتار أبيض على الخلفيات الغامقة.
- `ee941f1` روز: الأحمر الغامق للنصوص على الأسطح الفاتحة (كان 3.5–4.1).
- `4e81ebf` اسم «إنشاء قصة» بلون النص بدل الأبيض.
- `b2b8acf` أفاتار الحكايات: الأخضر الغامق (#15803D) بدل الفاتح.
- النتيجة: **0 مخالفة** في الست أوضاع بعد الإصلاحات (كان 7–20 مخالفة لكل وضع).
- `cc00373` حدود سبام: ٦٠ رسالة شات/دقيقة لكل حساب (مش لكل اتصال)، و٦٠ متابعة/إلغاء في الساعة. متحقق لايف: ٦٠ متابعة عدّت و٥ رجعوا 429.
- `500c10f` الوضع الفاتح: الشريط السفلي ورأس الشات وصندوق الكتابة بقوا بلون الكارت (كانوا `rgba(10,18,32,.82)` جايين من modern.css وبيغلبوا التعديل).
- `chat-ui` الجديد: شريط «بوت وصلة» فوق الرسائل كان بلون الخلفية الفاتح وسط الشات الغامق → بقى غامق (`#050505`).
- متحقق لايف على 390 و768: الشريط السفلي `rgb(255,253,249)` في الوضع الفاتح، والشات كله غامق متسق بدون شريط فاتح.
- `help.html` جديد: شاشة مساعدة وأسئلة شائعة (الحساب، النشر، القصص، الريلز، الشات والتشفير، الخصوصية، مشاكل شائعة) + صف «المساعدة والأسئلة الشائعة» في الإعدادات قبل «عن وصلة».
- `/p/:id` جديد: صفحة منشور قابلة للمشاركة، قراءة فقط، بتفتح للأعضاء بس (غير المسجل بيشوف دعوة لتسجيل الدخول)، وبتعرض النص/الصورة/الفيديو/الصوت واسم صاحب المنشور.
- رسائل الأخطاء: اتضاف ١٩ كود جديد بجُمل عربية واضحة (الباسورد غلط، الحساب مقفول مؤقتًا، حد القصص، فيديو/صوت مش مقبول، ملف مش موجود، مش مسموح بالتعديل، لينك منتهي، محتوى محذوف…) بدل الرسالة العامة.
- الإعدادات: اتشال صف «عن وصلة وسياسة الخصوصية» المكرر؛ بقى صف واحد «عن وصلة» وفيه لينك سياسة الخصوصية جوّاه.
- شاشة الدخول: اتضاف سطر موافقة تحت الفورم: «باستخدامك وصلة أنت موافق على سياسة الخصوصية وقواعد الاستخدام في المساعدة» بلينكات فعلية.
- شاشة الدخول: مسافة بين «معندكش حساب؟» و«سجّل دلوقتي» (كانوا لازقين).
- تسجيل صوت للمنشور: زرار «🎙️ سجّل صوتك» في الكومبوزر بيسجّل من مايك الجهاز (MediaRecorder) وينشر التسجيل كمنشور صوتي، مع شريط حالة «بنسجل 0:12» وإمكانية مسح التسجيل. نشر الأغنية زي ما هو.
- التشغيل: أي انتقال لتاب تاني أو فتح بروفايل بيوقف أي صوت/فيديو شغال (كان بيكمل).
- شاشة النشر الحقيقية (/publish): اتضاف «🎙️ سجّل صوتك» + اختيار ملف صوت، وبينشر عبر /api/posts/audio مع المدة. (الزرار القديم في الكومبوزر القديم كان مش ظاهر للمستخدم.)
- شاشة النشر: بعد التسجيل بيظهر «▶ اسمع التسجيل» — يسمع صوته قبل النشر (تشغيل/إيقاف)، والمعاينة بتوقف أي أغنية شغالة، وبتقف لو خرج من الشاشة أو ضغط انشر.
- المعاينة قبل النشر — متحققة لايف 390/768: الضغط على «▶ اسمع التسجيل» بيشغّل التسجيل فعلًا (الزمن وقف 1.13s/1.15s)، والزرار بيتحول لـ«⏸ وقّف المعاينة»، واختيار أغنية والتسجيل شغال بيوقف التسجيل فورًا (صفر صوت شغال)، وقفل شاشة النشر بيشيل الشاشة ومفيش صوت بيكمل.
- الريلز — أعلى ١٠ فيديوهات بالمشاهدات لـ٧ حسابات: اتضاف ٤٠ فيديو جديد (رقم الفيديو + الحساب + الوصف + عدد المشاهدات) في `public/tiktok-reels.json` لحسابات ahmednagy1010، ashrafzamka، ebn_the_ofekal، hassanspeakiing، i8h8c، larpmde، mm552924046. الإجمالي ٢٩٤ → ٣٣٤، مفيش أي حذف.
- الريلز تفضل روابط/أرقام بس: المشغل الرسمي `https://www.tiktok.com/player/v1/<id>` في iframe، مفيش أي ملف مرفوع ولا كلاوديناري.
- الريلز — كمالة الـ٢٩ حساب: إعادة قراءة أعلى ١٠ بالمشاهدات لكل حساب وتحديث `public/tiktok-reels.json` (كان استيراد قديم مش أعلى ١٠ فعلاً). الإجمالي ٢٩٤ → ٤٣١، اتضاف ١٣٧ فيديو على ٣ دفعات (ca9e501، 6430eb7، 0c2bc3a + لينك @eng_moah). مفيش أي حذف.
- 2026-12-08: native reel conversion (first three). Posts 271/273/274 published under @amr from tikwm-resolved mp4s (ahmednagy1010 7715875977053621525, i8h8c 7715854056538787079, ebn_the_ofekal 7670874065938304264). Verified playing in our player at 390 and 768, no TikTok frame. Removed their three link entries from public/tiktok-reels.json.
- 2026-12-08: reels player now fits the whole video. Non-vertical clips use object-fit:contain with a blurred muted copy of the same video behind the bands; portrait clips stay edge to edge as before. Verified 390 and 768. Commits 56efb27, 1130061, 386ded1.
- 2026-12-08: the three native reels were republished with the black padding cropped out (posts 275/276/277 replace 271/273/274, which were deleted). Every file from now on goes through cropdetect then crop before upload.
- 2026-12-08: reels player never crops. Every clip is object-fit:contain at its true shape with a blurred muted copy of itself behind the bands; the aspect threshold is gone. Verified with numbers at 390 and 768 on a 576x1024 and a 1024x576 clip. Commit b70be2b.
- 2026-12-08: bulk reel backfill started. 11 published as amr (posts 278-288) from the first 12 prepared files; one 18 MB file failed with 502 video_upload_failed and stays in the list. Entries are removed from public/tiktok-reels.json as each post verifies.
- 2026-12-08: CI green again. The reels progress-bar test now asserts the relationship (bar bottom equals nav height, caption above it) instead of a hardcoded px, and the video-host quota is off the public /healthz response and only in the owner diag. Suite: all security checks passed.


### 2026-12-08 22:42 Cairo: إصلاحات استعادة الشات قبل النشر
- دمج سجل المحادثة يحافظ على الصفحات الأقدم، والرسائل الواردة أثناء جلب التاريخ، والرسائل التي لم يصل تأكيدها، مع اعتماد نسخة الخادم عند تكرار المعرّف أو `cid`.
- علامة القراءة لا تتقدم إلا للمحادثة المفتوحة والمرئية وعند آخر الرسائل؛ إذا وصلت رسالة أخرى أثناء طلب القراءة، يعاد الطلب بعد انتهائه.
- بعد عودة WebSocket، تعاد محاولة الرسائل غير المؤكدة مرة واحدة من دون تكرار عناصر طابور الإرسال. إعادة إرسال صورة محفوظة بالـ`cid` نفسه تعيد التأكيد المحفوظ حتى لو كان ملفها مرتبطًا بالفعل، وحتى لو حُذفت الرسالة التي اقتبستها لاحقًا.
- أزيل زر الصورة المكرر وبقي زر مرفقات واحد، مع قواعد لمس متجاوبة للهاتف والتابلت وتحديث كاش Service Worker إلى `wasla-v43`.
- التحقق بعد إعادة تأسيس `main` على `origin/main` عند `25dc368`: اختبارات الشات المستهدفة نجحت، وفحوص صياغة JavaScript و`git diff --check` نجحت، ثم انتهت مجموعة `npm test` كاملة برمز خروج 0. يتضمن اختبار الخادم إعادة إرسال صورة بعد حذف الرسالة المقتبسة.


### 2026-12-08 22:50 Cairo: إصلاح استعادة الشات منشور ومتحقق من الإنتاج
- دُفع commit `3fb2214` إلى `main` بعد نجاح `npm test` على أحدث رأس مدمج. Railway نشر البناء `3fb2214e826b`، و`/healthz` رجع `ok: true` ومعرّف البناء نفسه.
- الصفحة المنشورة تشير إلى `/chat-recovery.js`، والوحدة تُقدَّم من الموقع، وService Worker يحمل الإصدار `wasla-v43`.
- متصفح الساندبوكس فتح صفحة الدخول العامة فقط؛ لم تتوفر جلسة مسجلة لعرض محادثة حقيقية عند 390 و768، لذلك لم أعتبر الواجهة داخل المحادثة متحققة بصريًا على الإنتاج. لم تُرسل رسائل ولم تتغير بيانات حساب.

### 2026-12-09 00:28 Cairo: خمسة من قائمة الإصلاحات + مشغّل صفحة المنشور
- الاستكشاف: `/api/feed` كان يستبعد كل منشور `surface='reels'`، وكل المنشورات على الموقع ريلز، فكان بيرجع صفر منشورات. صار الريلز يظهر في الاستكشاف ككارت بصورة وزر تشغيل، والتشغيل نفسه في تاب الريلز عند اللمس. الهيكل الرمادي للتحميل بقى لأول تحميل بس، والفاضي بيبان برسالته. commit `8b19613`.
- لينك المنشور `/p/:id`: صفحة الزائر بقى فيها زر "سجّل دخولك" يحمل `?next=/p/<id>` ويرجع للمنشور بعد الدخول، ولينك منشور غير موجود بيقول "مش موجود" للكل. commit `38d1f83`.
- هيدر الجروب: قواعد الثيمات كانت بتحط `background:#...!important` على أفاتار الهيدر فتقتل صورة الجروب؛ بقت `background-color` فقط. والحرف الأول بياخد الإيموجي كامل بدل نصف surrogate. commit `980fa7b`.
- كارت الدخول: الشريط الذهبي اللامع في النص بقى لمسة خفيفة من لون الثيم في الأربع ثيمات، وعنوان الكارت بقى بلون الكارت بدل `#1A1405` الغامق على خلفية غامقة. commits `e810dac`, `b400b56`.
- كارت الإعدادات: زر "الإعدادات" في البروفايل كان بينادي `showTab` مباشرة ويتخطى `openSettings` اللي بيملأ الاسم والصورة والإيميل. commit `3f64ee6`.
- صفحة المنشور: مشغّل خاص بدل أدوات المتصفح (زر تشغيل دايرة، شريط تقدم رفيع، وقت، كتم، تكبير)، بدون تشغيل تلقائي. الملف `/post-player.js` لأن سياسة الأمان بتمنع السكربت المدمج، والوقت معزول LTR عشان مايتقلبش في صفحة RTL. commits `8c993a1`, `8c2b426`, `1991dfc`.
- متبقٍ: تخطيط محادثة الجروب على 768 — الرسائل ملزوقة شمال في شاشة RTL ونصف الشاشة فاضي، وقائمة الرسائل فيها سكرول أفقي 56px (809 داخل 753).

### 2026-12-09 02:20 Cairo: دايلوج إنشاء الجروب - الباك دروب مش عيب، والتغيير اترجع
- شاشة "إنشاء جروب" اتفحصت على البناء اللايف 390 و768: الدايلوج `.grp-dlg` ثابت على الشاشة كلها (768×1024) و`elementFromPoint` بيرجّع الدايلوج نفسه في كل الأركان، بـ`z-index` 60 (قبل) أو 160 (بعد). يعني السكريم كان فوق شريط التابات أصلاً، والعيب "مفيش باك دروب" مش موجود.
- قاعدة `z-index:160` اللي اتضافت كانت no-op (`.screen` عامل stacking context بـ`z-index:1` فشريط التابات جوّاه)، فاترجعت بدل ما تفضل شغل ميت. commit `3148460`.
- لو اللي اتشاف فعلاً إن التعتيم خفيف: السكريم `rgba(13,11,7,.6)` على ثيم غامق، والزيادة في الشفافية هي الإصلاح الصح لو اتطلب.

### 2026-12-09 02:28 Cairo: أيقونة الحالة الفاضية + شيل "متصل/غير متصل" نهائيًا
- الحالة الفاضية للشات (768 بس): المربع الذهبي كان `#chatEmpty::before` فاضي. بقى عنصر حقيقي `.ce-badge` فيه SVG (فقاعة شات وعليها علامة صح، 34px، لون من `--m-accent-line`)، وكل قواعد الثيمات اللي كانت على `::before` بقت على العنصر، فالمظهر لكل الثيمات زي ما هو. commit `40646d9`، متحقق لايف 768 (المربع 54×54 والأيقونة جوّاه) و390 (مفيش حالة فاضية أصلاً، القايمة زي ما هي).
- الخصوصية: شيلنا الاتصال/الانقطاع بالكامل. السيرفر مابقاش فيه `presenceSnapshot` ولا `broadcastPresence`، و`hello` بقى `{type,me{username,name}}` بس، وعند الإغلاق مفيش أي بث. الكلاينت شال `case 'presence'` و`S.online`، وهيدر الشات بقى سطر فرعي فاضي إلا وقت الكتابة أو وصف البوت، وقواعد الـCSS الميتة اتشالت. commit `4d28fa7`.
- الإثبات: سوكيت تاني على اللايف لست ثواني استقبل فريم واحد بس (`hello` بمفاتيح `type,me`) ومفيش أي مفتاح `online`؛ و`#peerState` فاضي على 390 و768.
- ملاحظة للتوثيق: لوحة الإدارة فيها عمود "آخر ظهور" من نشاط الجلسات — للأدمن بس، مش ظاهر لأي مستخدم تاني.

### 2026-12-09 02:34 Cairo: 641-760px بقى بيسلك زي الموبايل + درس قياس العرض
- سبب كاذب في تقريري السابق: قياسات "768" كانت على عرض 760 CSS (768 ناقص 8px سكرول بار)، وده تحت نقطة 761px، فقواعد التابلت ماشتغلتش والبانلين اتعرضوا فوق بعض. القياس الصح بياخد viewport 776 عشان clientWidth يطلع 768.
- الإصلاح الحقيقي: بلوك الموبايل (بانل واحد في المرة، الشات بيحل محل القايمة، الرجوع بيرجّعها) كان لحد 640px بس. اتضاف نفس البلوك لـ641-760. commit `ef56021`.
- متحقق لايف: عند 760 (القايمة بس ← لمس عمر ← الشات بدل القايمة ← رجوع رجّع القايمة)، وعند 390 نفس السلوك، وعند 768 التخطيط عمودين زي ما هو (side 280 + chat 398) و`#peerState` فاضي.
- قاعدة جديدة: كل شوت 768 بياخد viewport 776 وبيتبلّغ بعرض الـclient الحقيقي.

### 2026-12-09 03:38 Cairo: صفحة الريلز - تاب بار التطبيق، ثيم الشل، ساعة سليمة، كابشن، وقائمة الضغط الطويل
- الشريط السفلي في /reels بقى نفس تاب بار التطبيق (استكشاف/ريلز/نشر/الشات/أنا، نفس الأيقونات والأسماء) وبيوصل بـ?tab= و?publish=1، وزرار الرجوع اتشال. commit `c6ed45f`.
- المسرح بقى بعرض الشاشة على 761px+ بدل عمود 480، والفيديو object-fit:contain مع خلفية مموّهة منه في الأشرطة. commit `c6ed45f`.
- الثيم: الصفحة ماكانتش بتحمّل theme.js ولا modes.css وكانت بتاخد --acc تيل من :root، فكانت تيل في تطبيق ذهبي. بقت #D4AF37 على gold. commit `8d7e503`.
- الساعة: كانت بتترسم قبل الميتاداتا (مدة غير مؤكدة) وفي نفس الوقت كانت بتنقلب بصريًا لأنها LTR جوه صفحة RTL، فكانت تبان "0:23 / 0:10". دلوقتي dir=ltr + unicode-bidi:isolate، وبتستنى readyState وتاخد أطول مدة موثوقة (duration أو seekable) وتقفل الموضع عليها وتعيد الرسم على loadedmetadata/durationchange. commit `8d7e503`, `3107cb9`.
- الكابشن: الهاشتاجات اللاتينية معزولة (unicode-bidi:isolate) وline-height 1.7، فمفيش تراكب ولا خروج عن الحافة. commit `8d7e503`.
- الضغط الطويل على الفيديو كان بيفتح قائمة المتصفح؛ اتلغت على الريل بس (contextmenu preventDefault)، متحقق بإيفنت حقيقي defaultPrevented=true. commit `d38d9e8`.
- متبقٍ/متعطّل: شريط عارض القصص — /api/stories بيرجع صفر قصص ومفيش حلقات، فالعارض مش بيتفتح ومفيش إثبات ممكن. محتاج قصة واحدة من أي حساب.
- قاعدة قياس جديدة: create-tab about:blank ← focus-tab ← set-viewport ← navigate، وكل شوت بيتبلّغ بعرض الـclient الحقيقي.
- معلومات الجروب: الرابط الطويل اللي كان بيطلع بره الشيت من الجهتين هو وصف الجروب `.gi-desc` مش خانة الدعوة (`#grpLinkOut` خانة تاب الإعدادات). اتقفل بـ`overflow-wrap:anywhere` + `padding-inline:18px` للهيد. متحقق 390 (وصف 318px عند x=36، تلات سطور) و768 (سطر واحد 511px، وزرار اخرج من الجروب 740px ظاهر فوق اقفل). commit `ddaeb21`.
- اللغة: الافتراضي بقى عربي مهما كانت لغة الموبايل (`savedChoice() || 'ar'`)، وص_row اللغة اتخفي (`#langSettings[hidden]` + CSS). متحقق 390: بدون `wasla-lang` الصفحة rtl وعربي، والrow `display:none`. سكرين شوت قايمة الإعدادات نفسها لسه مطلوب. commit `021eb75`.
- "النقط اللي في الشات": مش عطل. الرسايل في جروب 25 كلها `kind:"text"`، والفقاعتين اللي شكلهم أرقام عربية في أقواس هما أربع نقطتين ونقطتين ASCII (U+002E) — التأكيد بكروب 7x. مسار فك التشفير الفاشل بيطبع "الرسالة دي مش مفتوحة على الجهاز ده" مش نقط، فمفيش نوع رسالة ناقص رندر.
- كمبوزر /publish: الصفحة كلها كانت فاتحة لأن `publish.html` ماكانش بيحمّل `modes.css` (الوحيد اللي فيه بالِت الذهبي)، فكانت واخدة `--bg #f4f1ea` و`--accent` تيل رغم إن theme.js بيحط `data-theme="gold"`. اتضاف اللينك، وبقت كل قواعد publish.css (كلها متغيرات) تمشي على ثيم التطبيق. متحقق 390 و768 (client 776): `--bg #0D0B07`، `--accent #D4AF37`، خلفية الخانة rgb(36,30,20). commit `ddd3dfc`.

### 2026-12-09 04:06 Cairo: الإشعارات — التاريخ تحت النص، وأفاتار الحساب 404
- `.noti-item` بقى `display:grid` (`auto minmax(0,1fr)`) والأفاتار بيمتد على الصفين، والتاريخ `small` بقى سطر تحته بدل ما يتزنق جنب النص ويتقص. تنت الـunread بقى ذهبي شفاف `rgba(212,175,55,.10)`. commit `7c9f2c3`.
- متحقق لايف على build `7c9f2c3` (healthz): عند 390 (client 390) و768 (viewport 776, client 768) — 23 صف، `display:grid`، صفر صفوف فيها قص (`smallClipped`/`spanClipped` = false)، ارتفاع الصف 65px لسطر نص واحد و97px لسطرين، كارت الشيت 390 و520 عرض، والتاريخ `smallTop` تحت `spanTop` في الاتنين.
- عطل جديد اتلقط في نفس الشوت: أفاتار صاحب الحساب `@phdgxt4` مش موجود على السيرفر — `/uploads/eafd8d02142525742650040a5f06e9fa.jpg` بيرجع 404 (content-length 21, application/json)، فالـ7 صفوف بتاعته بتعرض أيقونة صورة مكسورة. متصلحش: محتاج الصورة تترفع من البانل.

### 2026-12-09 04:15 Cairo: البحث — الحساب نفسه بقى بيظهر في النتايج
- المشكلة الحقيقية: `/api/explore/search` كان بيستبعد حسابك نفسه (`u.id != ?`)، وصاحب الحساب اسمه `amr`، فاللي بيدوّر على اسمه بياخد «مفيش نتايج» ويفتكر البحث باظ. أي حساب تاني بيتلاقي عادي (اتأكد بـ`taha`، `phd`، `am` كلهم رجعوا نتايج). commit `85c65a1`.
- صفك في النتايج مبقاش فيه زرار «متابعة» ولا «×» (متابعة نفسك كانت هتشتغل فعلاً وتعمل صف متابعة لنفسك). المقارنة بتتعمل في العميل من `A().state.me`، من غير أي تغيير في شكل الـAPI. commit `3f020a2`.
- متحقق لايف على `3f020a2`: عند 390 (client 390) وعند 776 (client 776 — صفحة الاستكشاف ماعندهاش سكرول بار، فمفيش 8px ناقصين زي الشات): البحث عن `amr` بيرجع صف واحد `amr · @amr · 3 متابع`، والأزرار جواه: اسم الحساب بس، مفيش متابعة ولا ×.
- ملاحظة للمستقبل: إضافة حقل `self` في رد `/api/explore/search` كسرت 7 اختبارات في `test/e2e.mjs` (كلها بتقرا كود من لوج السيرفر) من غير سبب واضح، فرجعتها وحلّيت الموضوع في العميل. `npm test` نضيف 851 PASS بعد التغييرين.

### 2026-12-09 04:32 Cairo: الدخولية على اللينك الدايركت، وشاشة الإعدادات على العرضين
- السبلاش الست ثواني: `/publish` مش صفحة، هو redirect لـ`/?publish=1` جوه التطبيق، والـ`intro.js` كان بيقفل الدخولية بعد `ready` (2400ms من أول ما يشتغل) مش بعد ما الشاشة الحقيقية تبان. القياس قبل الإصلاح (فتح بارد، 390): التطبيق جاهز عند **1778ms** وأوفرلاي النشر ظاهر عند **1979ms**، والسبلاش فاضل على الشاشة لحد **4295ms** — يعني ثانيتين ونص انتظار زيادة عن اللازم، وعلى نت الموبايل بتوصل ستة. بعد الإصلاح: أي لينك فيه `publish`/`tab`/`u`/`post` بيتعامل كـdeep link — الدخولية بتتشال أول ما `#app` يبان (مقاس: سبلاش موجود عند 386ms، مش موجود والتطبيق ظاهر عند 552ms على تاب سخن، والحد على تاب بارد هو جاهزية التطبيق ~1.8s). الفتح العادي (من غير لينك) لسه بيعرض الدخولية زي ما هي (مقاس: لسه موجودة عند 410ms واتشالت عند 4126ms). commit `0ec5d25`.
- `/reels` نفسه مفيش فيه سبلاش خالص: الصفحة مستقلة، مقاس لايف — صفر عناصر `#splash`، والنص (تاب بار + تبويبات المتابَعون/لك) ظاهر عند **391ms** من بداية التحميل. الست ثواني اللي شافها كانت بتاعة التطبيق (باب `/publish` والتابات)، مش صفحة الريلز.
- شاشة الإعدادات اتصوّرت على العرضين: 390 (client 390) و768 (client 776). صف «اللغة» مش موجود: `#langSettings` موجود في الـDOM بـ`hidden` و`display:none` وارتفاع 0، والقايمة اللي ظاهرة: الحساب، المظهر (ذهبي)، الملف الشخصي، الخصوصية، المحظورين، الأمان، الأجهزة، المساعدة والأسئلة الشائعة، عن وصلة.
- عطل جديد اتلقط في نفس الشاشة: كارت البروفايل فوق قايمة الإعدادات فاضي تمامًا على العرضين — دايرة الأفاتار فاضية ومفيش اسم ولا @handle جواه، مع إن الهيدر فوقه مكتوب فيه `@amr`. (نفس سبب أفاتار `/uploads/eafd8d02142525742650040a5f06e9fa.jpg` اللي بيرجع 404، بس الاسم نفسه كمان مش بيتكتب.) متصلحش.
- إعادة تصوير 768: شاشة الشات اتصوّرت على 776 (عمودين، القايمة يمين، empty state في النص). الباقي من إعادة التصوير: /reels 768، ومحادثة جروب مفتوحة 768.

### 2026-12-09 04:38 Cairo: كارت البروفايل في الإعدادات بقى بيتفلّى، والأفاتار المكسور بقى بيرجع لحرف
- السبب الحقيقي لكارت الإعدادات الفاضي: `openSettings()` هي اللي بتكتب الاسم والإيميل والأفاتار، وكانت بتتنادى من الدوس بس (`#openSettings`، `#acctBtn`). أي دخول من لينك دايركت `?tab=settings` كان بينادي `showTab('settings')` بس، فالكارت بيفضل فاضي تمامًا. اتصلح: لينك `settings` بقى بينادي `openSettings()`. commit `f99bc2a`.
- الأفاتار كان بيتحط كـCSS background بمجرد ما `/api/profile` يرجّع لينك، من غير ما يتأكد إن الملف بيتحمّل؛ فلو الملف 404 الدايرة تفضل فاضية. دلوقتي بيتحط بعد `Image.onload` بس، وغير كده الحرف الأول بيفضل مكانه. الـURL المتخزن والملف المكسور ماتلمسوش. commit `f99bc2a`.
- `avatarNode` (كل صفوف الإشعارات والقوايم والبحث) بقى بيبدّل الصورة المكسورة بالحرف الأول بدل أيقونة الصورة المكسورة. commit `f99bc2a`.
- كمان: `?tab=explore` الدايركت كان بيعرض الهوم من غير ما يوصّل خانة البحث (نفس نوع العطل) — بقى بينادي `WaslaExplore.start()`.
- متحقق لايف على `f99bc2a`: الإعدادات عند 390 و768 (client 776) — الكارت فيه الاسم `amr` والأفاتار والإيميل «مش متربط بإيميل»، وصف اللغة لسه مخفي. `/reels` عند 768 (client 776): فيديو كامل العرض فوق شريط التابات، الكابشن والاسم ظاهرين. شاشة الشات عند 768 (client 776): عمودين والقايمة يمين.
- لسه: محادثة جروب مفتوحة عند 768.

### 2026-12-09 04:42 Cairo: كابشن الريل — النص المتخزن سليم، العطل في العرض
- النص المتخزن (مقروء من الـDOM بعد الرسم، logical order): `ام فور رز بلبن مطور؟#PUBGMOBILE #pubgmnextstarprogram #PUBGMS33 #ابوريان_ببجي #ببجي` — عربي بعده هاشتاجات لاتينية بعده هاشتاجات عربية، ترتيبه صح ومفيش أي تخبيص من الاستيراد. `capDir` = rtl.
- اللي بيحصل في الرسم: الهاشتاج اللاتيني الطويل جوه فقرة RTL بيتقلب ويطلع بره الحافة، وسطر الكابشن بيتراكب مع «عرض المزيد» وسطر «الصوت الأصلي · amr» عند 390 (باين في الشوت). يعني عزل bidi + مساحة للكابشن، مش بيانات.
- محادثة جروب مفتوحة عند 768 (client 776): اتفتحت من تاب «الجروبات» — الهيدر فيه ٥ عضو وأيقونات معلومات ولينك، ورسايل مورا، ولينك «انضم لمجموعة وصلة على واتساب»، والفقاعات فيها نقط حقيقية. الجروب اسمه حرف عربي واحد `ا`، فاختياره بالاسم صعب؛ اتعرف بمحاولة تانية.

### 2026-12-09 04:44 Cairo: عزل الهاشتاجات في كابشن الريل (متدفع، لسه ماتأكدش لايف)
- `tagsOf` في `public/reels-page.js` كان بيغلّف الهاشتاج بس لو قبله مسافة أو بداية سطر (`/(^|\s)(#…)/`). في الكابشن المتخزن أول هاشتاج ملزوق في آخر كلمة عربية (`مطور؟#PUBGMOBILE`)، فماكانش بيتغلّف، وبيفضل سلسلة لاتينية خام جوه فقرة RTL — ودي اللي بتقلب ترتيب السطر وتطلّعه بره الحافة.
- الإصلاح: كل هاشتاج بيتغلّف في `<span class="tags">` (فيه `unicode-bidi:isolate` أصلاً) مهما كان اللي قبله. `npm test` نضيف 851 PASS. **محتاج تأكيد لايف على 390 و776، ولسه محتاج مساحة للكابشن فوق «عرض المزيد» وسطر الصوت عشان مفيش تراكب.**

### 2026-12-09 04:53 Cairo: كابشن الريل اتأكد على 390 و776 (554bb0a)
- بعد ما كل هاشتاج اتعزل لوحده، لسه ترتيب السلسلة كان مقلوب جوه فقرة RTL. الحل النهائي: سلسلة الهاشتاجات اللي ورا بعض بتتعزل كجزيرة LTR واحدة (`<span class="tagrun" dir="ltr">`) وكل هاشتاج جواها `.tags` بـ`unicode-bidi:isolate`. commit `554bb0a`.
- متحقق لايف على `554bb0a`: 390 — ريل ببجي: 5 هاشتاجات في جزيرة واحدة، كل حاجة جوه الصندوق (`minX 92` مقابل حد 84، `maxRight 376` مقابل 376)، والترتيب على السطر محفوظ زي المتخزن (`pubgmnextstarprogram` عند 92 قبل `PUBGMS33` عند 285). 776 — ريل GTA: 7 هاشتاجات في جزيرة واحدة، جوه الصندوق (`minX 166`، `maxRight 762`)، والترتيب تصاعدي زي المتخزن (`#rockstargames` 166 ← `#rdr2` 724)، ومفيش تراكب بين «عرض المزيد» وسطر الصوت.

### 2026-12-10 10:32 Cairo: الجرس والإشعارات الداخلية اتشالوا، ومكانهم أيقونة ألعاب
- طلبه في واتساب: «الغي مكان الاشعارات ده والغي الاشعارات داخل التطبيق نهائي وخلي مكانها وش العاب يظبط علي العاب ولما تدوس عليها تفتح العاب شاشه العاب ونبقي نشوف هنحط العاب اي».
- اتشال من الواجهة: `#bellBtn` و`#bellDot` من الشريط العلوي، شيت `#notiSheet` و`#notiList` و`#notiClose`، وكل كود الجرس في `app.js` (`refreshBell`, `openNoti`, `NOTI_TEXT`, حدث السوكت `notification`، والـ`setInterval` كل ٣٠ ثانية)، وCSS الشيت من `modern.css` و`redesign.css` و`modes.css`.
- اتضاف مكانه في نفس الخانة: `#gamesBtn` بنفس كلاس `icon-btn` (نفس المقاس 44×44 والحدود)، أيقونة دراع تحكم، `aria-label` و`title` بالعربي، وبيفتح تاب `games`.
- شاشة `#paneGames`: عنوان «ألعاب» (بيتبع لغة التطبيق)، `#gamesGrid` فاضي جاهز، وحالة فاضية «مفيش ألعاب لسه». الألعاب تتضاف في `const GAMES = []` في `app.js` بشكل `{ id, name, desc, icon, open() }` والشاشة بترسمها لوحدها.
- اللي اتساب: مسار `/api/notifications` و`/api/notifications/read` على السيرفر وجدول الإشعارات (البوش لسه مش مبني، والصفوف دي هتحتاجه بعدين)، وصف «الإشعارات» في الإعدادات (ده بوش المتصفح مش الإشعارات الداخلية)، وشرحه في `help.html`.
- اختبار جديد `test/games-screen.mjs` (٢١ فحص على الملفات: مفيش جرس ولا شيت ولا كود قديم، والأيقونة والشاشة والقايمة موجودين)، واتضاف لسلسلة `npm test`. السلسلة كلها: exit 0، 883+ PASS، مفيش FAIL.

### 2026-12-10 11:05 Cairo: FC 1/2 — أول ماتش كورة ٣د جوّه شاشة الألعاب (Phase 1)
- اسم اللعبة من صاحبه: **FC 1/2** بالسلاش زي ما هو مكتوب، ولعبة أصلية بتاعتنا (ملعب ولاعبين وشكل من عندنا، مش نسخة من Dream League ولا EA FC).
- `public/games/football.js` (٢٨ كيلو، WebGL خام، مفيش أي مكتبة ولا CDN): ملعب ٢٢×٤٠، كورة بفيزيا حقيقية (جذب/ارتداد/احتكاك)، لاعبين اتنين، جول بعرض ٧٫٤ وارتفاع ٢٫٤٥، نتيجة ومؤقت ٢ دقيقة، وماتش بيخلص لما الوقت يخلص.
- الأداء: العالم كله (الملعب + الخطوط + الجول + المدرجات) في بافر ثابت واحد، والكورة واللاعبين بافرات صغيرة بتتحرك كل فريم — يعني ٧ draw calls في الماتش. مفيش محرك كبير ومفيش textures.
- التحكم: عصا لمس تحت الشمال، زرار «شوط» تحت اليمين (تضغط تجمّع القوة وتسيب تشوط)، وكمان WASD/الأسهم + مسافة على الكيبورد. الكمبيوتر بيجري ورا الكورة وبيشوط على جولك.
- التحميل: اللعبة مسجّلة في `GAMES` في `app.js` بكارت «FC 1/2»، وكودها بيتحمّل بـ`loadGameScript` أول ما حد يفتحها بس — باقي التطبيق مش بيدفع تمنها. القفل بيرجّع كل حاجة زي ما كانت (`closeOverlays` بيقفل اللعبة)، واللعبة بتوقف الرسم لو الصفحة بقت مخفية.
- نص اللعبة بيتبع لغة التطبيق (عربي/إنجليزي).
- اختبار جديد `test/football-game.mjs` (٢٥ فحص على كروميوم حقيقي بـSwiftShader، سيرفر مؤقت وقاعدة لوحدها): الكارت اسمه FC 1/2، الكود مش متحمّل قبل الفتح، الكانفس بيعرض ملعب أخضر فعلي (قراءة بكسل)، العصا والزرار جوه الشاشة عند 390 وعند 768، الكورة بتتحرك والجول بيتحسب والنتيجة على الشاشة بتطابق حالة اللعبة، والرجوع بيرجّع الشات شغال.
- اللي لسه ناقص (Phase 1): مفيش لاعيبة GLB (هنستخدم موديلاته لو جابها)، مفيش صوت، ومفيش ١ ضد ١ أونلاين — ده Phase 2 على نفس الـWebSocket.

### 2026-12-10 11:31 Cairo: FC 1/2 في فولدر لوحده + الجول والنجيلة والأصوات + اللعب بالعرض
- اللعبة اتنقلت لـ`public/games/fc12/` ومعاها كل حاجة محتاجاها: `football.js`، `assets/goal.glb`، `assets/ball.glb`، `assets/grass.jpg`، أربع أصوات، و`README.md` عربي/إنجليزي بيشرح كل ملف. `app.js` بينادي `/games/fc12/football.js` بنفس `loadGameScript`.
- الأصول من صاحب المشروع: موديل الجول (glTF، ٩٦ primitive اتجمّعوا في mesh واحد = draw call واحد لكل جول)، صورة نجيلة ٢٠٤٨ نزّلتها لـ١٠٢٤ (٣٤٧ كيلو بدل ٢٫٢ ميجا) وبتتكرر ٦×١٠ على الملعب، وكورة الموديل الأصلي (٣١٫٥ ألف رأس) مقصوصة على خريطة اللون الأساسي بس بحجم ٢٥٦ (٩٤٩ كيلو بدل ٦٫١ ميجا) — من غير normal ولا roughness. أربع أصوات ٢٦٢ كيلو.
- الأصوات متسمّية على اللي بتعمله فعلًا (بالتحليل: مدة، غلاف الطاقة، التردد الغالب، نسبة عبور الصفر): `kick` (٣٫٢٥ث، ضربة ١٠٢ هرتز)، `whistle-kickoff` (١٫٤ث، صفارة ٣٫٤ كيلو بأكتر من نفخة)، `whistle-fulltime` (٠٫٥٩ث، صفارة ٣٫٩ كيلو)، `cheer` (٤٫٣٢ث، ضجيج عريض ١١٧ هرتز). متوصّلين بأحداث حقيقية: ضربة الكورة، بداية الماتش بعد كل جول، آخر الماتش، والجول.
- كل أصل اختياري: التحميل كله `.catch`، ولو الموديل فشل بيفضل الجول والكورة المبنيين في الكود.
- اللعب بالعرض: `#fbStage` بيلف ٩٠° لما الشاشة واقفة (فالكانفس بيترسم ٨٤٤×٣٩٠ جوّه تليفون ٣٩٠)، وبيطلب `screen.orientation.lock('landscape')` وfullscreen لو المتصفح بيسمح، وبيفكهم لما تقفل. الكاميرا في العرض أقرب وأوطى، والعصا وزرار الشوط بيصغّروا على الشاشات القصيرة.
- الباج اللي كان: اللاعبين والكورة كانوا بيطلعوا بره الملعب. اتصلّح: اللاعبين بيتقفلوا جوّه الخطوط، والكورة بترتد من خط المرمى ومن الشبكة، والكمبيوتر بقى يطلّع الكورة لجوه الملعب من نصه بدل ما تتزنق في الركن.
- كمان: سطر التعليمات اتنقل تحت الشريط فوق (كان فوق الجول ومش مقروء)، وزرار شوط بقى أصغر على ٣٩٠.
- المستودع المستقل: https://github.com/phdgxt4-coder/fc12 (PRIVATE، أول كوميت 0bbdaf3، ٩ ملفات ١٫٨٦ ميجا، وسكان للأسرار مالقاش حاجة).

### 2026-12-10 12:13 Cairo: FC 1/2 — ١١ ضد ١١ بخطة وتمرير وتسجيل (Stage 1) + أرشيف الأصول
- ٢٢ لاعب على الملعب: ١١ ضد ١١، خطة ٤-٤-٢ للفريقين وحارس لكل فريق. الخطة بتزحف مع الكورة، أقرب لاعب بيضغط على حامل الكورة، والباقي بيرجع لمركزه في الخطة.
- حامل الكورة بيسوقها وهي ملزوقة قدامه، وكل ٠٫٤٢ث بيقرر: يشوط لو المسافة للجول أقل من ١٥م (وساعات من بعيد لحد ٢٤م)، يمرر لأحسن زميل قدامه لو متغطي، أو يكمل سوق لو قدامه مساحة. التحام على القرب بيغيّر ملكية الكورة، وفي تصادم بين اللاعبين.
- الحارس بيمسك البطيء بس (أقل من ٩ م/ث) وبيطلع الكورة لفريقه؛ الشوتات القوية بتعدّي. الجول بيتحسب للفريق الصح: فريقك بيهاجم جول -z والكمبيوتر +z (كان معكوس واتصلّح).
- بالقياس: ٣ ماتشات محاكاة ٢ دقيقة = ١-٢، ٣-٢، ٣-٠، بـ٢٦–٣٨ شوت و٤٣–٧٠ تمريرة للماتش.
- لايف على الإنتاج: بناء `68f388edfc18`، على 844×390 (تليفون ٣٩٠ بالعرض) دخلت من الألعاب → FC 1/2 وسبت ماتش كامل يلعب: خلص ٠-٢. فريم عند 0:51 بيبان فيه «أنت 0 - 1 الكمبيوتر»، يعني جول حقيقي جوّه ماتش حقيقي على الإنتاج. الجولين كانوا للكمبيوتر — أنا ماجبتش جول بإيدي في الماتش ده.
- اختبار `test/football-game.mjs` زاد: ١١ لاعب لكل فريق، حارسين، والفرقتين منتشرين على أكتر من ٢٥م. السلسلة الكاملة وصلت ٩٢٩ PASS / ٠ FAIL لحد games-screen، وبعدها الـtimeout قطع آخر سويت (football-game) فشغّلته لوحده ونجح.
- أرشيف الأصول: كل اللي المستخدم بعته بقى باسم وصفي جوّه `public/games/fc12/assets/` ومعاه `README.md` بيشرح كل ملف. الأصول اللي اللعبة بتحمّلها في الجذر، والنسخ الأصلية في `assets/source/` (الجول، النجيلة الأصلية ٢٫٢م، كورة المصدر ٦٫١م + ٨ خرائط متسمّية، اللاعب المسلّك ١٧٫٢م بحركة Run_03، اللاعب المسلّك الجديد `player-rigged-char1-v2-clip0.glb` ١٤٫٨م بحركة clip0 و٢٥٢٨٨ رأس، المجسّم الثابت ١٨٫٤م للمرجع، و`unidentified-node0.glb` ١٦٫٨م اللي اتأكد إنه مش استاد). ملاحظة: `wasla-chat` مستودع عام و`public/` بيتقدّم زي ما هو، فأصول المصدر دي قابلة للتحميل من أي حد عنده اللينك.
- اتصلّح كمان: سطر التعليمات اتقصّر عشان مايتقطعش على ٨٤٤، وكارت اللعبة في `app.js` بقى «ماتش كورة ١١ ضد ١١ — ٢٢ لاعب على الملعب» بدل «ماتش أركيد واحد ضد واحد».
- اللي بعده: Stage 2 — ماتش أونلاين ١ ضد ١ بين اتنين حقيقيين على WebSocket اللي على Railway (غرفة بكود/لينك)، وبعدها اللاعب المسلّك على الملعب، وصفحة ome.tv.
### 2026-12-10 12:10 Cairo: RC 1/2 — سباق عربيات جوّه شاشة الألعاب (Phase 1: عربية واحدة على تراك)
- طلبه في واتساب: «عايز اعمل لعبة سباق عربيات اونلاين ضد بعض بس»، وأكد إنها **جنب** لعبة الكورة مش بدلها. الفولدر مستقل تمامًا عن `public/games/fc12/`.
- `public/games/rc12/race.js` (٣٥ كيلو، WebGL خام، مفيش أي مكتبة ولا CDN ولا صورة ولا صوت من برّه): حلبة مقفولة بتتولّد من نقاط تحكم بـCatmull-Rom، عرض الأسفلت ١٦ م، طولها ~٧٠٠ م، أسفلت وكرب وخطوط وخط بداية شطرنج ونجيلة كلهم في بافر واحد = ٣ draw calls في السباق (التراك + العربية + السما).
- العربية: فيزيا أركيد (بنزين/فرامل/دركسيون، أقصى ١٦٥ كم/س على الأسفلت و٦٠ على النجيلة، لزوق أقل برّه التراك، وترجع على التراك لو بعدت أكتر من ٢٦ م). الفيزيا بخطوات ١/١٢٠ ثابتة عشان تبقى زي بعضها على أي فريم ريت.
- اللفة بتتحسب من أقرب نقطة على خط منتصف التراك: عدّاد «لفة ١/٣»، مؤقّت السباق، وأحسن لفة. السباق ٣ لفات وبعدها كارت نتيجة (الوقت الكلي + أحسن لفة).
- التحكم باللمس: بنزين وفرامل على اليمين، دركسيون شمال/يمين على الشمال (كلهم ٦٢–٧٨ بكسل على ٣٩٠، وبيصغّروا على الشاشات القصيرة). على الكمبيوتر: الأسهم/WASD، مسافة فرامل، R يعيد بعد النهاية.
- الشاشة: اللعبة بالعرض زي الكورة — المسرح بيلف ٩٠° لما الموبايل واقف وبيظهر «قلّب الموبايل بالعرض»، والكانفس بيترسم بالـdevicePixelRatio (بحد أقصى ٢).
- اختبار جديد `test/race-game.mjs` (٢٤ فحص على كروميوم حقيقي بـSwiftShader، سيرفر مؤقت وقاعدة لوحدها): الكارت «RC 1/2» موجود والكود مش متحمّل قبل الفتح، القائمة بتظهر، العدّ التنازلي بيشتغل، العربية بتمشي بالبنزين (٨٨+ كم/س) وبتتقدّم على التراك، الدركسيون بيلفها، لفة كاملة بتتحسب ووقتها بيتسجّل، كل الأزرار جوه الشاشة عند ٣٩٠×٨٤٤ وعند ٨٤٤×٣٩٠، والرجوع بيرجّع شاشة الألعاب.
- اللي لسه (Phase 2): الاتنين ضد بعض أونلاين (غرفة بكود عبر WebSocket بتاع وصلة) — لسه مش موجود.

### 2026-12-10 12:19 Cairo: FC 1/2 — تحكم بيس (عصا + شوط بقوة + تمرير + بينية + جري)
- الأزرار بقت زي بيس بالظبط على اليمين، في كلستر تحت الإبهام: شوط كبير تحت (٨٨px، ٧٤px على الشاشات القصيرة)، تمرير شماله، بينية فوق التمرير، وجري فوق الشوط. مفيش أزرار في صف واحد.
- الشوط بقوة: امسك تجمّع قوة في بار رأسي جانب زرار الشوط (أخضر ← أصفر ← أحمر)، سيب تشوط. القوة بتزوّد السرعة (١٣ لـ٢٥ م/ث) والارتفاع (٠٫٦ لـ٤ م/ث)، والقوة الابتدائية بقت ٣٥٪ مش ٥٥٪.
- التمرير والبينية بيختاروا الزميل باتجاه العصا مش بالأقرب: لو العصا مرفوعة، بنختار أقرب زميل في اتجاهها (زاوية قبل مسافة)، ولو العصا في النص بنرجع للأحسن قدام. البينية بتكبّر الكورة في المساحة قدام الزميل بحوالي ٨ متر وبسرعة أعلى.
- كيبورد للتجربة: مسافة = شوط، P = تمرير، O = بينية، Shift = جري.
- اتقاس على 844×390: الشوط [756..830]، التمرير [694..748]، البينية [694..742]، الجري [780..826] — كله جوّه الشاشة. وعلى 390×844 (الشاشة ملفوفة ٩٠°): كله جوّه الشاشة كمان.
- `test/football-game.mjs` بينجح بعد التغيير، والكارت بقى «ماتش كورة ١١ ضد ١١» وسطر التعليمات اتقصّر في نفس الدفعة.
### 2026-12-10 12:25 Cairo: RC 1/2 — الاتنين ضد بعض أونلاين (Phase 2)
- غرفة بكود على WebSocket بتاع وصلة نفسه، من غير أي خدمة جديدة ولا فلوس: `race_create` (السيرفر بيولّد كود ٤ حروف من غير 0/O/1/I)، `race_join` (لاعبين اتنين بس، والغرفة المليانة بترفض)، `race_start` (بداية واحدة للاتنين بعدّ متناسق)، `race_state` (حالة كل عربية ~٨/ثانية)، `race_finish`، `race_ready` (سباق تاني)، و`race_leave`.
- السيرفر بيحكم الغرفة وترتيب النهاية، والفيزيا بتاعة كل عربية في متصفح صاحبها؛ عربية الخصم بتتحرك على آخر حالة وصلت مع تعويض التأخير (interpolation).
- رسايل السباق ليها ميزانية لوحدها (٢٤٠/١٠ث) جنب حد الشات القديم (٤٠/١٠ث).
- الواجهة: «العب مع صاحبك» في القائمة، «اعمل غرفة» بيعرض الكود، «انضم» بمدخل كود ٤ حروف، ومركز السباق (١/٢) في الشريط، وكارت نتيجة بترتيب الاتنين وأوقاتهم، وزرار «سباق تاني».
- اختبارين جداد: `test/race-server.mjs` (١٩ فحص على السوكيت) و`test/race-online.mjs` (كروميوم حقيقي، حسابين وتابين).

### 2026-12-10 12:24 Cairo: أوم تي في — صفحة جوّه وصلة بتعمل embed لـome.tv + زرار تاب جديد
- صفحة `public/omtv.html` على `/omtv` (راوت في `server.js` جنب `/reels`)، وكارت «أوم تي في» في شاشة الألعاب في `app.js` بيفتحها.
- الفريم: `<iframe src="https://ome.tv/">` بـ`allow="camera; microphone; fullscreen; display-capture; autoplay; encrypted-media; clipboard-write"` و`allowfullscreen`. معاه زرار «افتح في تاب جديد» في الهيدر وآخر واحد تحت الفريم (`target="_blank" rel="noopener noreferrer"`)، وسطر بيقول إن المتصفح ممكن يمنع الكاميرا جوّه الفريم.
- ome.tv مابيرجّعش `X-Frame-Options` ولا `Content-Security-Policy` (اتأكدت من الهيدرز: HTTP 200، HSTS بس)، فالتضمين مش محجوب من ناحية الموقع.
- اختبار `test/games-screen.mjs` زاد ٧ فحوص: الصفحة موجودة، الفريم بيحمّل ome.tv، الـallow فيه الأربع صلاحيات، allowfullscreen، زرار التاب الجديد، راوت `/omtv`، والكارت في القايمة.
- **النتيجة على اللايف (بناء da04d27d8e7b، 844×390):** الفريم بيفضل فاضي — بيسيب مكانه أيقونة «صفحة مش قادرة تتحمّل». ome.tv نفسها بتفتح عادي في تاب لوحدها في نفس المتصفح (٤٥ ريسورس، الصفحة كاملة). اتأكدت من الهيدرز: ome.tv و m.ome.tv (اللي بيحصلها 301 من ome.tv على الموبايل) مابيرجّعوش `X-Frame-Options` ولا CSP، والـHTML مفيهاش frame-bust ظاهر — يعني المنع بيحصل في التنفيذ مش في الهيدر. فالصفحة اتعدّلت: كارت بيشرح إن ome.tv مابتتقبلش التضمين، وزرار «افتح ome.tv في تاب جديد» هو الحل الأساسي، والفريم بقى بيتحمّل بس لو المستخدم دوس «جرّب تعرضها هنا».

### 2026-12-10 12:34 Cairo: FC 1/2 — محرّك الماتش اتفصل في sim.js (أساس الأونلاين)
- الفيزيا والذكاء والتمرير والشوط وكل قواعد الماتش اتنقلوا من `football.js` لـ`public/games/fc12/sim.js` كـUMD: نفس الملف بيتحمّل في المتصفح (`window.WaslaFc12Sim`) وبيتعمل `require` منه في السيرفر (`module.exports`).
- `football.js` بقى بيرسم وبيستقبل اللمس بس، وبيستدعي المحرّك بـhooks للصوت (`SIM.step(st, dt, {snd})`). أبعاد الملعب بقت بتيجي من `SIM.consts` عشان السيرفر والمتصفح على نفس الأرقام.
- `app.js` بيحمّل `sim.js` الأول وبعده `football.js`. لو `sim.js` مش موجود، اللعبة بتقف برسالة في الكونسول بدل ما تكسر التطبيق.
- `flash` بقى بينزل من المحرّك كمفتاح (`goal`/`conceded`) والترجمة في الواجهة، عشان المحرّك يبقى بلا نصوص.
- اتأكدت من المحرّك على Node لوحده: `require('sim.js')` → ٢٢ لاعب، ماتش ١٠ ثواني = جول ٠-١ والساعة بتعدّ. و`test/football-game.mjs` بينجح زي الأول بعد الفصل.

### 2026-12-10 12:38 Cairo: أوم تي في بقى دوسة واحدة على ome.tv (و/omtv فاضلة خطة بديلة)
- طلب المستخدم: الكارت في شاشة الألعاب يفتح ome.tv على طول من غير صفحة في النص. فالكارت بقى `<a class="game-card" href="https://ome.tv/" target="_blank" rel="noopener noreferrer">` بدل زرار، ودوسة واحدة بتفتح ome.tv في تاب جديد.
- `renderGames` بترسم لينك لو الكارت عنده `href`، وزرار لو عنده `open` — باقي الألعاب زي ما هي.
- صفحة `/omtv` (بالفريم وزرار التاب الجديد) فاضلة زي ما هي كخطة بديلة للمتصفحات اللي بتمنع فتح التاب، بس مش المسار العادي.
- `test/games-screen.mjs` اتحدّث: الكارت بيفتح ome.tv على طول، والكارت بيترسم كـlink بـ`target=_blank` و`rel=noopener`.

### 2026-12-10 12:41 Cairo: FC 1/2 أونلاين — غرف السيرفر على سوكيت وصلة (المرحلة ٢، نص السيرفر)
- `src/fc12-rooms.js`: غرفة بكود ٤ حروف من حروف واضحة (من غير 0/O/1/I)، اتنين بس في الغرفة، والتالت بيترفض. السيرفر بيلعب الماتش بنفس محرّك `public/games/fc12/sim.js` (٢٠ خطوة/ثانية) وبيبعت سنابشوت ١٠ مرات/ثانية (نتيجة، ساعة، كورة، ٢٢ لاعب بإحداثياتهم، مين ماسك الكورة، الفلاش).
- المدخلات: كل طرف بيبعت عصاه وجريه وشوته/تمريره/بينيته، والسيرفر هو اللي بينفّذها على لاعبه هو. الأحداث اللي بتحصل مرة واحدة (شوت/تمرير/بينية) بتتفضّى بعد التنفيذ فمابتتكررش.
- النتيجة ملك السيرفر: لما الساعة تخلص، السيرفر بيبعت `fc12:end` بالنتيجة والفايز، ومحفوظة في الغرفة. أي حد يقدر يبعت أي حاجة في المدخلات — النتيجة مش بتتغير.
- المحرّك بقى يدعم لاعبين حقيقيين: `twoHuman` + `you2`/`joy2`/`sprint2`، والدالة `kick(s, side, kind)` بتنفّذ الشوت/التمرير/البينية لصاحب الغرفة أو للخصم.
- في `server.js`: `fc12:create` / `fc12:join` / `fc12:input` / `fc12:leave` جنب رسايل الشات، وميزانية رسايل خاصة للمدخلات (٤٠ في الثانية للاتصال) عشان ماتتصادمش مع حد الشات، والغرفة بتتفضّى لما السوكيت يقفل، وloop كل ٥٠ مللي بيبعت السنابشوت.
- `test/fc12-rooms.mjs` (٢٣ فحص من غير متصفح) اتضاف لسلسلة `npm test`: الكود، الانضمام، رفض التالت، ٢٢ لاعب، الساعة، تحرك الطرفين في اتجاه عصيهم، الشوت مرة واحدة، الجول على السيرفر، رسالة النهاية، والغرفة الفاضية بتتشال.
- اللي فاضل: واجهة الأونلاين في اللعبة (إنشاء غرفة/دخول بكود، ومين صاحب الغرفة ومين الضيف) + تجربة حقيقية بعميلين على الإنتاج.

### 2026-12-10 12:45 Cairo: فيديو مباشر جوّه وصلة — كاميرا وغرفة بكود (المرحلة الأولى)
- صفحة `public/vc.html` + `public/vc.js` على راوت `/vc` في `server.js`، وأيقونة `vcBtn` في الشريط العلوي جنب أيقونة الألعاب، وكارت «فيديو مباشر» في شاشة الألعاب (`app.js` + `GAMES`).
- الكاميرا: `getUserMedia` (كاميرا + ميك، echo cancellation)، صورتك هي الشاشة قبل المكالمة، و`playsinline muted` عشان تشتغل على الموبايل من غير فل سكرين.
- **صلاحية الكاميرا:** الهيدر `Permissions-Policy` كان بيقفل الكاميرا على الموقع كله (`camera=()`). بقى `camera=(self)` على `/vc` و`/omtv` بس. من غير التعديل ده المتصفح بيرفض الكاميرا (NotAllowedError) ويرجّع صوت بس.
- الغرفة: كود ٥ حروف من غير 0/O/1/I، الضيف بيدخل بالكود أو بلينك `?code=`. لو الضيف خرج، غرفة صاحبها بتفضل مفتوحة بنفس الكود؛ لو صاحب الغرفة خرج بتتقفل.
- الاتصال: `RTCPeerConnection` بـ`stun:stun.l.google.com:19302` و`stun1`، رسايل `vc_create` / `vc_join` / `vc_signal` (SDP + ICE) / `vc_leave` / `vc_chat` / `vc_react` / `vc_report` / `vc_block` على نفس `/ws`، بميزانية ٢٠٠ رسالة/١٠ث لوحدها. السيرفر بيمرّر بس — الصورة والصوت مش بيمرّوا منه ومش بيتسجّلوا.
- الشكل: التاني فوق وصورتك تحت، سطر حالة + اسم، عدّاد مكالمة، صف إيموجي وزرار شات على فيديو التاني، وزرار بلاغ، وأزرار مايك/كاميرا/قلب/اقفل تحت. بالعرض الفيديوهين جنب بعض.
- البلاغ بيدخل جدول `reports` بنفس `reportByUser` (٥ في الساعة)، والحظر بيدخل جدول `blocks`.
- اختبارين: `test/vc-page.mjs` و`test/vc-call.mjs` (كروميوم حقيقي بكاميرا وميك وهميين، حسابين وتابين).

### 2026-12-10 12:50 Cairo: الفيديو المباشر — المرحلة التانية (شخص جديد + تخطي)
- طابور على السيرفر: `vc_wait` بتضيفك للطابور، وأول ما حد تاني يدخل بيتجوّزوا على طول (اللي استنى الأول هو اللي بيبعت العرض). `vc_next` بتسيب اللي قدامك وترجع الطابور.
- `vc_unwait` للإلغاء. اللي يتخطى أو اللي اتخطى بيرجع الطابور لوحده، ومفيش مقابل تاني بين نفس الاتنين في أول دقيقتين (`vcLastPeer`) عشان «تخطي» ميرجعكش لنفس الشخص.
- الواجهة: زرار «شخص جديد» في شاشة البداية، شاشة انتظار «بندور على حد…»، وزرار «تخطي» في المكالمة. الحظر بيمنع الاتنين من إنهم يتقابلوا في الطابور كمان.
- الاختبار: `test/vc-call.mjs` زاد قسم كامل — الاتنين يدخلوا الطابور، يتقابلوا، الاتصال يوصل، «تخطي» يرجّعهم الطابور من غير ما يتقابلوا تاني، والإلغاء يرجّع لشاشة البداية.

### 2026-12-10 17:15 Cairo: إعادة إرسال الألبوم ما بتكدبش + healthz أنضف
- `f988226`: `retryAlbum` بقى ما بيعلّمش الرسالة ناجحة أول ما يرمي الإطار على السوكت. الإرسال بيمشي في `resendAlbum`: لو السوكت مقفول بيفضل فاشل ويقول للمستخدم، ولو مفتوح بيرمي الإطار وبيستنى `armAck` بنفس الـ`ACK_MS` (15 ثانية) وبيرجع فاشل لو مفيش تأكيد. إرسال الألبوم الأول بقى بيستعمل 15 ثانية بدل 12.
- إثبات لايف: ألبوم ٣ صور من `@qa_wasla_a` لـ`@qa_wasla_b` وصل، الرسالة `id 929` على السيرفر، والتلات صور بتتحمّل عند المستلم بعرض 390.
- `cc8533b`: `/healthz` العام بقى `ok, build, mem, keepalive, mail, fcm` بس. بلوكات النسخ الاحتياطي والنسخة الخارجية اتشالت (أسماء ملفات وبصمات واسم مجلد Drive)، والبريد بقى `mode, lastOk, lastCode, lastAt` من غير `lastDetail`. `test/security-fixes.mjs` بيثبّت الشكل الجديد وفيه سطرين بيفشلوا لو أي بلوك نسخ احتياطي رجع للرد العام.


### 2026-12-10 — Gemini لبوت Wasla (الكود دُفع ونُشر؛ رد Gemini الحي غير متحقق)
- أضيف مزوّد Gemini على الخادم فقط: المفتاح يُقرأ من بيئة الخادم، واختيار النموذج يتم من النماذج المتاحة عبر `ListModels` ضمن قائمة سماح؛ لا أدوات ولا وصول لقاعدة البيانات أو سجلات التطبيق. سياق المحادثة معزول، وإرسال رسائل البوت النصية إلى Gemini مشروط بموافقة صريحة قابلة للإلغاء.
- أضيفت حدود الإدخال والمعدل (1200 حرف، 8 رسائل/ساعة للحساب و80/يوم إجمالاً داخل العملية)، وتعليمات نظام محدودة لمقاومة حقن التعليمات، ومعالجة آمنة للأخطاء. لا تُرسل المرفقات أو المحادثات الأخرى أو بيانات الحساب. حُدّثت بطاقة الإفصاح وسياسة الخصوصية والمساعدة والوثائق.
- قفل التكلفة `GEMINI_FREE_TIER_CONFIRMED=0` افتراضياً؛ لا يُرسل طلب توليد قبل تأكيد مالك الخدمة أن مفتاح Google محصور بالخطة المجانية دون تفعيل فوترة مدفوعة.
- الاختبارات المحلية: إعادة التشغيل الثانية لـ`npm test` اجتازت بالكامل، بما فيها اختبارات 30 رسالة مرتبة واختبارات Gemini الوحدوية. المحاولة الأولى تعثرت مرة واحدة بسبب `EADDRINUSE` عابر في اختبار Brotli؛ الاختبار المنفرد ثم الإعادة الكاملة اجتازا. `npm run test:gemini-live` تخطّى التنفيذ وفق قفل التكلفة؛ لم يُرسل طلب Gemini حقيقي، وهذا ليس إثباتاً لنجاح API.
- قبل هذه التغييرات، `/healthz` أعاد HTTP 200 وبصمة بناء `f93d06e46580` (فحص 2026-12-10 21:15 القاهرة). هذا فحص للبناء السابق فقط؛ نشر هذه المرحلة والتحقق من مطابقة بصمتها لم يحدثا عند تدوين هذا السجل.
- تحديث بعد `rebase` على `origin/main` عند `c956dc2`: upstream نقل مسار ICE إلى `src/routes/calls.js`، لذلك عُدّل `test/privacy-consistency.mjs` ليفحص الوحدة الجديدة. بعد الإصلاح اجتازت `npm test` بالكامل؛ واختبار `npm run test:gemini-live` تخطّى التنفيذ بسبب قفل التكلفة، فلا يوجد طلب Gemini حي مؤكد.
- فحص اللايف قبل الدفع (2026-12-10 22:48 القاهرة): `/healthz` أعاد HTTP 200 و`build=e3ee4e6b9ead`. هذه بصمة الخدمة القائمة وليست بصمة commit Gemini؛ لم تُدفع أو تُنشر تغييرات Gemini وقت هذا الفحص.
- بعد إعادة التأسيس على `origin/main` عند `e3ee4e6` والاحتفاظ بطابور الرسائل العالمي مع منع التكرار: اجتازت `npm test` بالكامل، بما فيها `jump-new-ui` (30 رسالة بالترتيب) و`privacy-consistency` واختبارات Gemini الوحدوية. `npm run test:gemini-live` تخطّى كما هو مصمم؛ لم يُجرَ اتصال Google حي.
- تحقق النشر بعد الدفع إلى `origin/main` (2026-12-10، 23:20 القاهرة): `/healthz` أعاد HTTP 200 و`build=dee31dc2af20` مطابقاً لـHEAD وقت الفحص. رجعت `privacy.html` و`help.html` و`about.html` و`app.js` و`index.html` كلها HTTP 200؛ طابقت ملفات `app.js` وسياسة الخصوصية والمساعدة وعن وصلة الملفات المحلية بايتاً ببايت. `index.html` تُقدَّم مع CSS مضمّن بتحويل بدء التشغيل القائم، والنسخة الحية تحتوي `botConsentPanel` وزري الموافقة والإلغاء المطابقين لمصدر الواجهة.
- لم يُرسل أي طلب حقيقي إلى Gemini: `GEMINI_FREE_TIER_CONFIRMED=0` وقفل التكلفة بقي مغلقاً. لم يُتحقق مستقلاً من وجود/صلاحية `GEMINI_API_KEY` داخل Railway، لذلك لا يوجد إثبات لرد بوت حي أو لنجاح اتصال Google؛ فحص الصفحات و`/healthz` يثبت نشر البناء فقط.
- إعادة التحقق النهائية قبل الدفع: كشف التشغيل الأول لـ`npm test` صدّاً عشوائياً للحارس في اختبار هدف FC 1/2؛ تكرر الإخفاق منفرداً. عُدّل إعداد الاختبار وحده لإبعاد الحارس عن التسديدة الاصطناعية (لا تغيير لمحرك اللعبة أو سلوك الإنتاج). `node test/football-game.mjs` اجتاز مرتين متتاليتين، ثم اجتازت الحزمة الكاملة `npm test` بخروج 0 و`git diff --check` بلا أخطاء. `npm run test:gemini-live` تخطّى بأمان كما هو متوقع؛ لم يُرسل طلب Google حقيقي.
- تحقق نهائي بعد الدفع (2026-12-11، 00:46 القاهرة): `/healthz` أعاد HTTP 200 و`build=286646d297fb` مطابقاً لـHEAD. الصفحات `privacy.html` و`help.html` و`about.html` و`app.js` و`index.html` أعادت HTTP 200؛ تطابقت ملفات JavaScript والوثائق الأربع بايتاً ببايت، واحتوت الصفحة الحية على `botConsentPanel` و`botConsentAccept` وصف الإلغاء الجديد في الإعدادات `botRevokeRow`/`botRevokeBtn` ونص «إلغاء موافقة مساعد وصلة». اجتازت `npm test` بالكامل على قاعدة `4fbc245` قبل الدفع. لم يُرسل طلب Gemini إلى Google ولم يُتحقق مستقلاً من وجود المفتاح أو من رد البوت الحي.

## 2026-12-11 — تدقيق مركز الألعاب (المرحلة 0)

- جرد الويب وجد ثلاث تجارب فعلية: FC 1/2، RC 1/2، ومطابقة الفيديو العشوائية `/vc` تحت البطاقة `omtv`. جرد Android وجد نموذجًا إضافيًا `FcView`/`Fc.kt` غير موصول بواجهة التطبيق. التفاصيل والواجهة والتحكم والتنفيذ والعيوب وفرص التحسين في `docs/GAMES_AUDIT.md`.
- خط الأساس بعد `npm ci`: اجتازت مجموعة `npm test` كاملة (exit 0). اختبارات المتصفح تستخدم Chromium/SwiftShader أو أجهزة وسائط وهمية، وليست أجهزة هاتف فعلية.
- فحص الإنتاج: `/healthz` = HTTP 200، build `a30eaf2b0bde`. الواجهة العامة تطلب تسجيل الدخول؛ لم تُختبر المباريات الحية لغياب جلسة اختبار مصرح بها. إعداد TURN الإنتاجي غير متاح للفحص من الشيفرة وحدها.
- عيوب مثبتة ستُعالج في المراحل التالية: توجيه تمرير الضيف في FC، تسرب الغرف عند تكرار إنشاء غرفة FC، XSS باسم متسابق RC، وقبول نتيجة/تقدم سباق يرسلهما العميل دون تحقق كافٍ.

---

## مركز الألعاب — خمس ألعاب (طلب المالك ١١ ديسمبر ٢٠٢٦، ١٤:٣٨ واتساب)

الترتيب إجباري: ارسم وخمّن ← الإشارة الحمرا والخضرا ← مزرعتي ← Food Rush ← Crazy Airlines. لعبة واحدة في المرة،
وكل لعبة بتتنشر وتتأكد على الإنتاج قبل اللي بعدها.

### المرحلة ٠ — مراجعة المستودع (١١ ديسمبر)

- **البنية الموجودة:** Express + `ws` + SQLite (better-sqlite3 أو `node:sqlite`). كل اللعب اللحظي على سوكيت واحد `/ws`،
  والمصادقة بكوكي الجلسة `wasla_sid` (وسوكيت مش بيفتح قبل ما العضو يسمع بوابة التحية).
- **ألعاب موجودة بالفعل:** FC 1/2 (كورة ١١ ضد ١١، `public/games/fc12/` + `src/fc12-rooms.js`، والسيرفر بيشغّل الماتش)،
  RC 1/2 (سباق عربيتين بكود، `public/games/rc12/race.js` + غرف `race_*` جوه `server.js`)، وomtv (تحويل لـ `/vc`).
  شاشة الألعاب `#paneGames` + قايمة `GAMES` في `public/app.js`، وكل لعبة بتتحمّل أول ما تتفتح بس.
- **الأنماط القابلة لإعادة الاستخدام:** ملف محرّك مشترك بين المتصفح والسيرفر (`fc12/sim.js`)، غرفة بكود على نفس السوكيت،
  `loadGameScript()`، وميزانية رسايل منفصلة لكل نوع (`race_`، `fc12:`) عشان اللعب ميتحسبش على الشات.
- **اللي محتاج تغيير:** سجل غرف مشترك للألعاب الجديدة، جدول نتايج، ومساحة أسماء رسايل لكل لعبة (`dg:`).
- **أوامر الاختبار:** `npm test` (سلسلة ملفات `test/*.mjs`)، واختبارات المتصفح بتشتغل على `/usr/bin/google-chrome` وبتتخطى نفسها لو مش موجود.
- **النشر:** أي دفع على `main` بينشر على Railway مباشرة؛ التحقق من `/healthz` + الملفات المنشورة.
- **تعارضات محتملة:** شاشة الألعاب مشغولة بكروت موجودة؛ أي كارت جديد بيتضاف في القايمة بس، من غير لمس الشات أو الريلز أو البروفايل.

### اللعبة ١ — ارسم وخمّن (Draw & Guess)

| البند | الحالة |
| --- | --- |
| البحث في المراجع | تم على المستوى العام: نوع اللعبة معروف (رسم + تخمين + أدوار). فيديو يوتيوب المرجعي **متفتحش** من غير متصفح حسّاس للمحتوى، فمفيش ادعاء إنه اتشاف؛ القواعد بُنيت من وصف المالك نفسه. |
| التصميم | IN PROGRESS ← اتنفذ: هوية ورق بنفسجي، لوبي، كانفس، أدوات، نتيجة. |
| الواجهة | IMPLEMENTED — `public/games/dg/draw.js` (واجهة + كانفس)، `play.js` (فردي)، `net.js` (أونلاين). |
| الخادم | IMPLEMENTED — `src/games/draw-guess.js` (حكم الماتش)، `src/games/rooms.js` (سجل الغرف المشترك). |
| اللعب الفردي | IMPLEMENTED — ٤ جولات، الدور بيتبدّل، اختيار من ٣ كلمات، صعوبة ٣ مستويات. |
| ذكاء الخصم | IMPLEMENTED — بيفلتر بنك الكلمات على الشكل والحروف المكشوفة، مش بياخد الإجابة؛ بيرسم بخطوط أصلية (١٩ كلمة). |
| الأونلاين | IMPLEMENTED — غرفة بكود ٤ حروف، لوبي، جاهز، بدء من صاحب الغرفة، مزامنة خطوط، إعادة اتصال بمهلة ٤٥ ثانية، rematch. |
| قاعدة البيانات | جدول جديد `game_results` (بيتضاف بس، مفيش تعديل على جداول موجودة) + `/api/games/stats`. |
| فحوص الأمان | الكلمة للراسم بس، النقط والساعة والأدوار على السيرفر، الراسم مبيخمّنش، اللي مش الراسم مبيختارش، اللي بره الغرفة مرفوض، تنضيف الخطوط + ميزانية رسايل. |
| اختبارات وظيفية | `test/draw-guess-rooms.mjs` — ٣٤ فحص على سيرفر حقيقي (من غير متصفح). |
| اختبارات متصفح | `test/draw-guess-ui.mjs` — كروم حقيقي: فردي ٤ جولات لحد النتيجة، غرفة أونلاين بلاعبين، رسم بيوصل على السوكيت، عرض ٣٢٠/٣٩٠/٧٦٨. |
| اختبار الموبايل | بيتم في نفس الاختبار بعرض ٣٢٠ و٣٩٠ و٧٦٨ (سكرول أفقي = صفر). |
| حالة النشر | DEPLOYED / VERIFIED IN PRODUCTION — التفاصيل تحت. |

### تحديث أدوات الرسم (١١ ديسمبر، بعد ملاحظة المالك «الرسم مش كامل مش زي ويبلي»)

| البند | الحالة |
| --- | --- |
| لوحة ألوان | IMPLEMENTED — ١٤ لون + منتقي لون حر |
| سُمكات | IMPLEMENTED — ٤ سُمكات بنقطة معاينة بمقاسها |
| ممحاة | IMPLEMENTED — `destination-out` على بافر منفصل، بتشيل البكسل فعلًا |
| دهان | IMPLEMENTED — تعبئة منطقة متصلة على بافر ٧٢٠×٧٢٠ (نفس النتيجة على كل الأجهزة) |
| تراجع/إعادة | IMPLEMENTED — عمق ٨٠ عملية على السيرفر، ومزامنة للاعبين |
| مسح بتأكيد | IMPLEMENTED — دوسة تسليح ثم دوسة تأكيد خلال ٣.٥ ثانية |
| تخطيط الأدوات | IMPLEMENTED — صفّين: ألوان بتتسحب، وتسع أدوات أيقونات بتوصل كلها على ٣٢٠ من غير سحب، والشريط تحت الكانفس مش فوقه |
| اللمس | IMPLEMENTED — مؤشر واحد، مفيش سحب للصفحة، مفيش تلطيخ بعد رفع الصباع، والقلم بيسُمك بالضغط |
| الاختبار | `test/draw-guess-tools.mjs` — ٣٨ فحص على ٣٩٠ و٣٢٠ بلمس حقيقي جوه جولة أونلاين، مع فحص بكسلات البافر |

**اللي اتحط في الملفات:**


- `public/games/dg/engine.js` — محرّك القواعد المشترك (بنك ١٠٣ كلمة في ٧ فئات، تطبيع عربي، تلميحات، نقط، ذكاء الخصم، رسومات).
- `public/games/dg/draw.js` / `play.js` / `net.js` / `README.md`.
- `src/games/draw-guess.js`، `src/games/rooms.js`.
- `server.js` — مساحة `dg:` على السوكيت بميزانيتها، ساعة اللعبة (٢٥٠ مللي)، تنظيف عند القفل، تسجيل النتايج، و`/api/games/stats`.
- `src/db.js` — جدول `game_results` + فهرسه.
- `public/app.js` — كارت «ارسم وخمّن» في قايمة الألعاب (أول كارت).
- `public/games.css` — هوية الكارت (ورق بنفسجي).
- `test/draw-guess-rooms.mjs`، `test/draw-guess-ui.mjs`، و`package.json` بيشغّلهم جوه `npm test`.

## دفعة تحسين «ارسم وخمّن» — ١١ ديسمبر ٢٠٢٦ (بعد ملاحظات صاحب المنتج)

الملاحظات اللي جت من اللعب الحقيقي: كلمات فصحى مش عامية، مفيش إشارة لما التخمين يبقى قريب، مفيش صوت،
شاشة نتيجة فقيرة، ورسم المشاهد بيوصل «خشن» ولما اتفرج عليه لقى **نقط متفرقة بدل خط متصل**.

| البند | الحالة |
| --- | --- |
| بنك كلمات عامية | DONE — ٢٢٦ كلمة في ٩ فئات (كشري، توك توك، كوبايه، طعميه، عيش، ميكروباص)، مفيش تكرار، وكل كلمة اتأكدنا إنها قابلة للتطبيق |
| تلميحات الحروف | DONE — بتفتح حرف من نص الكلمة عند ٤٢٪ و٦٢٪ و٨٠٪ و٩٢٪ من وقت الجولة، مع سطر في الشات لكل حرف |
| «قربت» | DONE — مسافة حروف على الكلمة المطبّعة؛ الإشارة بتروح للخمّان لوحده (٢ = قريب، ٣ = حرف واحد فرق) ومش بتسرّب للباقي |
| صوت | DONE — `public/games/dg/sound.js`: نغمات WebAudio متولّدة (صح/غلط/قربت/آخر ٥ ثواني/نهاية)، مفيش ملفات ولا ترخيص، وفيها كتم محفوظ |
| شاشة النتيجة | DONE — نقط كل لاعب + تاريخ الجولات (الكلمة، مين رسمها، مين عرفها) + «لعبة تانية» بضغطة |
| نقل الخط | DONE — دفعة كل ٤٥ مللي، النقط الأقرب من بكسل بتتلغي، دفعة أقصاها ٢٤ نقطة |
| رسم الخط عند المشاهد | DONE — الزيادة بترسم الجزء الجديد بس على البافر، منحنى تربيعي عبر أنصاف النقط، أطراف وجوانب مدوّرة، **مفيش إعادة رسم كاملة للشاشة** (إعادة الرسم الكاملة بقت للتراجع/الإعادة/المسح/الدهان بس) |
| ميزانية الرسايل | DONE — `dg:` من ٢٤٠ لـ٤٥٠ رسالة كل ١٠ ثواني: الميزانية القديمة كانت بتقطّع دفعات الخط لما اللاعب يخمّن في نفس الوقت، وده سبب النقط المتفرقة |

**الدليل (محلي، متصفحين منفصلين بلاعبين حقيقيين):**

- `test/draw-guess-mirror.mjs` — يقارن الكانفسين خلية بخلية على شبكة ٤٤×٤٤: بعد خط طويل بطيء IoU **٠٫٩٦٧**، وبعد شخبطة سريعة **٠٫٩٧٤**؛ المشاهد عمل **٢٦** زيادة على الخط و**٠** إعادة رسم كاملة؛ صفر أخطاء في الصفحة.
- ملاحظة صريحة: كروم في وضع الهيدلس بيجمّع أحداث الماوس ويوصلها دفعة واحدة في آخر الخط، فإيقاع الحركة نفسه بيتقاس على الموقع بعد النشر، مش هنا.
- `test/draw-guess-words.mjs` (جديد) — ٢٦ فحص على البنك والتلميحات و«قربت».
- `test/draw-guess-rooms.mjs` و`test/draw-guess-tools.mjs` — خضر بعد التغيير.

**ملفات الدفعة:** `public/games/dg/{engine,draw,net,play,sound}.js`، `src/games/draw-guess.js`، `server.js` (الميزانية بس)،
`public/app.js` (تحميل ملف الصوت)، `test/draw-guess-{words,mirror}.mjs`، `package.json`.
