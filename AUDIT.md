# أوديت وصلة: حالة كل بند بالدليل

آخر تحديث: 2026-12-06 13:12 (توقيت القاهرة)
الكوميت اللايف وقت القياس: `a971898`
طريقة القياس: متصفح حقيقي على الموقع اللايف، عرض 390 (و768 حيث مكتوب)، بكليكات حقيقية على حساب `@amr`. أي رقم هنا مقاس، ومش تقدير.

الحالات: **LIVE-BROKEN** = المشكلة موجودة على اللايف / **ALREADY-FIXED** = اتصلحت والقياس بيوري كده / **OPEN** = لسه متصلحتش / **NOT-APPLICABLE** = مش منطبقة.

| البند | الحالة | الدليل | الكوميت |
| --- | --- | --- | --- |
| A1 — اسم صاحب الريل وزر المتابعة في سطر واحد | OPEN (على قرار) | القياس اللايف 390: الاسم 331→376 والزر 228→295، مفيش تراكب ولا ازدحام. الأوديت بيقول المطلوب stacked، وعمر اشتكى من التراكب قبل كده، فبقى سطر واحد بمسافة 8px | `88d70d8` |
| A2 — الكابشن والهاشتاج فوق الفيديو، والهاشتاج سطر لوحده | ALREADY-FIXED | الفيديو cover لكل النسب، والطبقات فوق بعض بمسافات مقيسة 390: الكابشن 732-762، عرض المزيد 768-790، الصوت 796-820، شريط التقدّم 833-836. مفيش تراكب، و"عرض المزيد" `display:block` سطر لوحده | `88d70d8` + `f8b8330` |
| A3 — فتح النشر من جوه الريلز بيغطي التاب بار | ALREADY-FIXED | `fit()` بقى يدوّر على `.tabbar` في الشل كله مش تحت `#app` بس (التاب بار بيتنقل جوه `#reels`). القياس اللايف 390 والريلز مفتوح: آخر الأوفرلاي **776** = أول التاب بار **776**، والتاب بار ظاهر. A10 لسه شغال (اللينك الدايركت بيفتح نفس الأوفرلاي) | `6a2c26f` |
| A4 — إطار الريل مش بارتفاع الشل ناقص التاب بار | ALREADY-FIXED | القياس اللايف 390 و768: آخر الإطار = أول التاب بار، الفرق 0px | `9e5a6bc` |
| A5 — السايدبار عند 768 بيتشال من الجريد ويلزق تحت | CLOSED (مش بيتكرر) + إصلاح حقيقي | اتقاس على live عند 768×1024: `#app` جريد `88px 678px`، الشريط في العمود 1 على اليمين (RTL) بـ88px، والبANE جنبه 678px. مفيش «زلق تحت». اللي كان باين فعلاً: سكرول أفقي وهمي في قايمة المحادثات (RTL padding quirk) اتشال بـ`overflow-x:hidden`. | `c630a76` |
| A6 — سكيليتون + `width`/`height` لصور البوست | DONE | السيرفر بيقرا مقاس الصورة من هيدرها (`uploads.imageSize`) وبيحفظه في `posts.photo_w/photo_h`، و`viewPost` بيرجّعه، و`buildPost` بيرسم `width`/`height`. اتأكد على live ببوست تجريبي 640×480: الـ`img` طلع `width=640 height=480` و`naturalWidth=640` واتشال بعدها. الصور القديمة (قبل التغيير) لسه من غير مقاس لأن المقاس ماكانش محفوظ. | `c630a76` |
| A7 — الأغنية على الريل | DONE (اتأكد على البيلد الحالي) | اتعمل ريل تجريبي بأغنية (music 44) واتنشر من صفحة النشر: `/api/videos` رجّع `music.url=/api/music/44` واسم «يومين وليله · وصلة»، وفي `/reels.html` بعد دوسة حقيقية الأغنية اشتغلت: `paused=false`, `muted=false`, `currentTime` 2.78 ← 6.03 خلال 3 ثواني، `readyState=4`. ملاحظة: أول تشغيل من غير لمسة حقيقية بيتقفل بالـautoplay policy زي أي أغنية في المتصفح. البوست التجريبي اتشال. | `c630a76` |
| A8 — تعديل `modern.css` | ALREADY-FIXED (موضّح) | الملفين اللي في الكوميتات هما ملفات عمر نفسه، مش تعديل مني: `e2d1f98` نسخته 20298 بايت، و`9b05168` نسخته الأحدث 30298 بايت. المقارنة سيلكتور بسيلكتور: 0 سيلكتور من اللي عندنا ناقص، و82 سيلكتور جديد | `9b05168` |
| A9 — مفيش `PROGRESS.md` ولا `AUDIT.md` | ALREADY-FIXED | الملفين موجودين في الريبو من الكوميت ده، وبيتحدّثوا كل جولة | هذا الكوميت |
| A10 — `/publish` كدايركت لينك صفحة كاملة 200 | ALREADY-FIXED | اللايف: `GET /publish` بقى `302` → `/?publish=1`، والتطبيق بيفتح أوفرلاي النشر جواه وبنضّف اللينك. الـ iframe بس هو اللي بياخد `/publish?embed=1`. متأكد بمتصفح حقيقي عند 390: فتحت `/publish` دايركت فطلع الأوفرلاي جوه الشل والتاب بار باين | `015f3a4` |
| A11 — الإلغاء في مرحلة "بيجهّز الفيديو" مش بيعمل حاجة | ALREADY-FIXED | اللايف 390 بفيديو 1920×1080 (16.8MB): دوست انشر → الحالة "ضغط الفيديو 4%" → دوست إلغاء → "بنلغي…" → بعد ما التحضير خلص: "الرفع اتلغى"، الزرار رجع "انشر"، الإلغاء اختفى، ومفيش بوست اتعمل (أحدث فيديو عندي id 223 من 18:45، مش من التجربة). لو الرفع بدأ فعلًا بيبعت abort للـ xhr. وكمان: الإلغاء عند 100% كان بيسيب بوست منشور — اتصلح في الكلاينت (`3204a4b`) والسيرفر (`6a90fb1`)، واتأكد لايف إن مفيش بوست بيتعمل بعد الإلغاء | `3879d6a` + `e9e34ac` + `3204a4b` + `6a90fb1` |
| A12 — المتابعة في الريلز بتستنى السيرفر | ALREADY-FIXED (متأكد بكليك لايف) | اللايف 390 على ريل لحساب تاني: الزرار اتقلب في **1ms** والـAPI بيرد في **108ms** — يعني الحالة اتغيّرت قبل رد السيرفر. "أتابعه" → "متابعة" (اتأكد بعدها من السيرفر)، والكليك التاني رجّعه "أتابعه". ولو الطلب فشل بترجع الحالة القديمة، وعلامة + بتتخفي مش بتتشال | `e1c2455` |
| A13 — الإرسال الـoptimistic ماتجربش برسالة حقيقية | ALREADY-FIXED (متأكد برسالة حقيقية) | اللايف 390 في محادثة @wasla_bot: زمن رد الـAPI 168ms، والفقاعة ظهرت في **3ms** بعد دوس الإرسال — يعني اترسمت قبل السيرفر. الرسالة اتسحبت بعد التجربة (messages 46 و47) | — |
| A14 — المرحلة الرابعة (3G / جهاز ضعيف / شات 200 رسالة / فيديو 60 ثانية / كولد ستارت) | شغال — 3 من 5 متقيسين | 3G + CPU×6 عند 390: أول محتوى 5.6s، أكبر محتوى 7.8s، التطبيق قابل للاستخدام 12.2s (من غير تقييد 1.5s). شات 180 رسالة: كان بيقف عند 50 — اتصلح (`1582ec3`) واتأكد لايف 390 و768 (50→100→150→180 والسكرول ثابت). ريل 60 ثانية: بيشتغل على نت عادي (0→8.6s في 9s، readyState 4) وكان على 3G مابيجيبش ميتاداتا لأن الـ30 فيديو كانوا بيتطلبوا مع بعض — اتصلح (`1ac6b30`): طلبين بدل 30 والميتاداتا عند 11.6s. **الباقي: كولد ستارت بعد 10 دقايق، وتقليل وزن الأصول** | `1582ec3` + `1ac6b30` |
| A15 — الاختبارات مش متسجّلة في الريبو | ALREADY-FIXED | `npm test` = 554 PASS / 0 FAIL على `cec7e16`، والرقم مسجّل في `PROGRESS.md` وبيتحدّث كل جولة | هذا الكوميت |

## حاجة مش في اللستة: بوستر الفيديو

كان الكارت بيطلع أسود. السبب مقاس ومثبت: كلاوديناري بيرفض طلب الصورة من المتصفح (Referer)، ونفس الرابط بيرجع 200 `image/jpeg` 28023 بايت من غير Referer. اتحل براوت `/api/poster/:postId` (سيرفر بيجيب الفريم ويرجّعه same-origin بكاش + ETag + كاش ديسك + بلاسهولدر عند الفشل). القياس اللايف بعد النشر: 30/30 كارت `naturalWidth 576 × 1024`، وكارت كامل في الشاشة من 131 لـ 714 وفيه فريم حقيقي.

## إزاي نتحقق من أي بند

- الكوميت اللايف: `curl -s "https://wasla-chat-production.up.railway.app/healthz?diag=1"` → `rail.RAIL_GIT_COMMIT_SHA`
- الاختبارات: `npm test`
- القياس البصري: متصفح حقيقي، عرض 390 و768، على حساب `@amr`، والصور بتتحفظ مع التقرير.

| A16 — شات أطول من 50 رسالة (تاريخ مش مقروء) | FIXED | قبل: آخر 50 رسالة بس، مفيش `scroll` listener على `#msgs`. بعد (`1582ec3`): `loadOlder` بتجيب `before=<id>` وبتضيف فوق وبتثبّت السكرول، مع سطر تحميل. لايف 390: 50→100→150→180 و`scrollTop` بعد كل صفحة = `scrollHeight` القديم (6895 مقابل 6908)؛ ونفس الشيء 768 | `1582ec3` |
| A17 — ريلز بتطلب الـ30 فيديو مرة واحدة | FIXED | `reels-page.js` كان بيرسم `src` + `preload="metadata"` لكل الريل. على 3G الريل الظاهر ماكانش بيجيب ميتاداتا (`duration=0` بعد 10s). بعد (`1ac6b30`): `data-src` + `prime(i)` للريل الحالي واللي جنبه. لايف 390 + 3G: طلبين بدل 30، ميتاداتا عند 11.6s، `duration=60` | `1ac6b30` |

| A18 — وزن أصول أول تحميل (الهيرو 507KB + الإنترو 277KB) | FIXED (الوزن) / FCP ماتحسّنش | نسخ مصغّرة جديدة والأصل زي ما هو: الهيرو 507KB → 35.5KB (900w) / 79KB (1800w على DPR3)، الإنترو 277KB → 174KB، وإجمالي أول تحميل على اللايف 993KB → 446KB (‎-55%). تحقق بصري `AE` 0.24% من البكسلات. **FCP على 3G: 5.6s → 5.4–5.7s (مفيش تحسن)** لأن عنصر الـFCP هو السبلاش مش الهيرو. `appAt` 1.4s → 2.4s على نت عادي و`unlockMs` 624ms → 1330ms — **مش منسوب**، مسجل كسؤال مفتوح | `4b21518` + `5e47c75` |

## 2026-12-06 09:08 correction and verification
- Live SHA field is `rail.RAILWAY_GIT_COMMIT_SHA`, not the earlier misspelled lookup. There was no missing deployment SHA.
- Image references accidentally reverted by interrupted A/B work in `9d5c282` were restored in `df9ddb3`. Live 390/768 image loading and screenshots now inspected; originals unchanged. FCP improvement is not established.
- Single reels renderer in `7c0c72c`, verified deployed with `df9ddb3`: `reels-page.js` handles both modes, shell controller has no renderer/upload path. Live 390/768 video, tabbar, open/close/reopen and publish overlay checked. Initial video sources 2/30. Eleven new behavioral tests pass. Song picker checked at 768; upload cancellation and music mixed over video not re-tested in this round.

## 2026-12-06 09:20 QA correction
- Direct `?tab=reels` fixed by `d8387ce`, visually verified at 390/768 on deployed SHA. Uses the same renderer as standalone reels.
- `a0be9c0`: post delete confirmation is in-app, existing warning classes. Live 390/768 inspected, cancel and confirm both exercised. Account delete already has in-app password confirmation, unchanged.
- A11 active upload cancellation at 75% verified at 768 on throwaway account, posts unchanged at 197. Existing preparation-cancel evidence is separate.
- A7 this round: song on test reel 242 played, but video delivery failed in the cloud test browser while the identical uploaded video played in normal Chrome. Browser-environment artifact is the working explanation, not a proven renderer defect. Simultaneous music/video playback was NOT re-verified this round. Test reel and account both deleted, in that order; users 6 / posts 197 restored.
- A14 ten-minute tab-background attempt did not make document.visibilityState hidden, so it is invalid. Do not count it as a pass, and do not equate a desktop-browser resume test with a killed Android process.

## 2026-12-06 09:25 A6 and performance
- A6 backfill deployed `55d6eb7`: bounded local-header scan, safe filenames/no symlinks, metadata-only writes, missing/corrupt files skipped. Eight tests pass, full suite exit0. Live boot scanned0/updated0/skipped0, missing0. No production legacy photo candidate exists in this dataset; repair path verified with local old-file fixtures. Live390/768 inspected after deploy.
- Final isolated signed-out landing measurements at390,DPR3,Slow3G400kbps/400ms+CPU6: FCP5.624/5.604/5.620s, LCP10.656/10.656/8.120s, transfer~437.5KB,35 requests, no captured JS errors. FCP did NOT improve versus earlier~5.6s. This is not authenticated app-ready time. Cache-contaminated trial runs discarded.

## 2026-12-06 09:36 first-paint improvement
- `b4f8691` deployed and verified390/768. Five unchanged design stylesheets and unchanged theme bootstrap embedded in original order. Exact-byte/order tests pass, full suite exit0. No restyle.
- Isolated390/DPR3 Slow3G+CPU6 median FCP5.620 ->1.524s (three runs each), LCP10.656 ->10.480s (effectively unchanged). Earlier first paint only, not authenticated usable-app timing. Resource requests35 ->29.
- Resource-only transfer437.5 ->404.2KB excludes navigation HTML. CSS moved into HTML, so this is NOT evidence of total-byte savings. Document-inclusive weights remain open.
- Ten-minute hidden/frozen test incomplete due retained browser process loss during idle. Do not call cold start/resume passed. Real Android kill/restart and authenticated reconnect remain unverified.

## 2026-12-06 09:47 optional-feature deferral
- `f9c92c2` live390/768 inspected. Stories/groups/reels-shell/publish-shell load in order before authenticated interactive entry, not on signed-out login. Retry-safe loader,7 regression checks,full suite exit0. Authenticated startup/socket/contacts/groups/stories/reels/direct-reels/publish navigation checked read-only. No account/content mutations.6users/197posts unchanged.
- Three isolated390/DPR3 Slow3G+CPU6 runs: median FCP1.500 ->1.512s (no gain); LCP10.424 ->9.968s (small/variable, no decisive visible win). Median document bytes53205 ->53190; total including document457417 ->432081bytes(~5.5% less); resource requests29 ->26; JS errors0. Eventual login still downloads deferred feature code, so do not call this a total authenticated-session byte reduction.

| A19 — وزن أول شاشة: الهيرو وصور الإنترو على AVIF | FIXED (الوزن) / LCP اتحسن | نفس اللينكات ونفس المقاسات: ملفات `.avif` جنب الـWebP، والسيرفر بيبعت الـAVIF بس لو المتصفح بيقبلها (`Vary: Accept`) وإلا بيفضل WebP. على الديسك 280,890 → 171,557 بايت (-38.9%). لايف 390 DPR3 + Slow3G + CPU×6، 3 قياسات: إجمالي النقل **432,080 → 329,684 بايت (-23.7%)**، FCP 1520 → 1532 (ثابت)، **LCP 10,012 → 4,616ms (-54%)**، الطلبات 26 → 26، أخطاء JS 0. تحقق بصري: SSIM لكل أصل ≥0.987 وفرق الشاشة 0.07% من البكسلات | `2d44550` |

| A20 — ضغط brotli من السيرفر | FIXED | الـedge بتاع Railway بيعمل gzip بس (طلب `Accept-Encoding: br` لوحده بيرجّع المستند خام 235,804 بايت). السيرفر بقى بيعمل brotli للمستند وكل ملفات النص ويبعتها بـ`Content-Encoding: br` + `Vary`، والـedge بيمرّرها زي ما هي. لايف: المستند 52,889 → 42,974 بايت، `app.js` 42,057 → 34,247. إجمالي النقل 329,684 → **309,122 بايت (-6.2%)**، FCP 1532 → **1284ms**، وفورم الدخول بيظهر عند **~7.0s** بدل أرضية 8.227s قبل كده (وقت ما `/api/me` كان بيخلص). **تصحيح:** رقم LCP في الجولة اللي فاتت (-54%) كان قراءة ناقصة لأن عنصر الـLCP بيتبدّل بين خلفية السبلاش (~4.4s) وشاشة الدخول بعد تبديل الخطوط (~8.0s) | `37d2eac` |
| A21 — ترتيب أولوية صور السبلاش | NOT-APPLICABLE | `fetchpriority="low"` على أربع صور `<img>` في السبلاش: فورم الدخول 7142/6831/7138ms مقابل 7096/7174/7104ms من غيره، مفيش تحسن والبايتس زي ما هي. اتشال في `264819f`. السقف المقاس: لو الصور اتقفلت خالص الفورم بيظهر عند 5.39s والإجمالي ينزل لـ229,551 بايت، بس 68KB منها SVG `<image>` مش بيتأثر بالـfetchpriority | `f053c79` + `264819f` |

| A22 — الخطوط بتوصل بعد شاشة الدخول | FIXED | أربع ملفات Cairo كانت بتتطلب لما شاشة الدخول ترسم نصها عند ~6.6s، فآخر ملف كان بيوصل 7.3-7.9s ويبدّل الخط بعد ما الشاشة ظهرت. اتقاسوا 3 بدائل: الأربعة preload = 7506/7811/7702ms (أسوأ)، العربي بس = 6753/6812/6839، العربي + اللاتيني العادي = 7029/6803/6781. المشحون هو الثالث. **فورم الدخول 7096 → 6803ms**، الإجمالي زي ما هو (309,122 → 309,183 بايت). التقليل (subset) اتقاس ومتشحنش: الملفات أصلاً مقسّمة من Google، والتقليل بيوفّر 4.4KB كلها أشكال عرض عربية، واللاتيني مش ممكن يقل من غير ما نسيب الـGPOS (كورننج) | `aad6751` |

| A14 (ب) — الاستئناف بعد ما التطبيق يتقفل | FIXED (على المتصفح) | بدل ما نستنى تاب يفضل عايش 10 دقايق: نفس الـbrowser context، الصفحة تتقفل، 15 ثانية من غير تاب، صفحة جديدة. النتيجة: مفيش شاشة باسورد (المفتاح المحفوظ اتعاد استخدامه)، التطبيق ظاهر عند **1516ms**، الكونتاكتس **1614ms**، والسوكيت اتفتح **1714ms**. أول زيارة على نفس الجهاز (بكتابة الباسورد) 3732ms لنفس النقطة. **مش مثبت:** قتل العملية على أندرويد حقيقي، وإعادة الاتصال بعد انقطاع شبكة (CDP offline ماقفلش الـWebSocket أصلاً)، وتفريغ الرسائل المتراكمة | — |

| A23 — الإنترو بيتقطع قبل ما يخلص | FIXED | التوقيتات كانت مطلقة (لوجو 3.7s، تاجلاين 4.3s، سؤوش 4.7s) وبتعدّي لحظة جاهزية التطبيق: على نت عادي الكشف كان بيبدأ 3.69s والسؤوش بيخلص ~5.6s، وعلى الهارنس البطيء الفورم بيظهر 6.55s والسؤوش لسه شغال 7.53s. اتضغط التايم لاين ×0.4 (pull 2.4s، لوجو 1.48s، تاجلاين 1.72s، سؤوش 1.88s، ready 2400ms). **نت عادي: الكشف 3.69 → 2.88s، اختفاء السبلاش 4.71 → 3.88s**. هارنس 3G+CPU×6: الفورم 6576 → 6551ms (مفيش تغيير، التطبيق هو الحد) والسؤوش 7530 → 4149ms | `7a25881` |

| A14 (أ) — الأرقام على البيلد الحالي | محدّث | 390 DPR3 + Slow3G + CPU×6، 3 قياسات مع جلسة حقيقية: شاشة الباسورد **6.87s**، التطبيق بعد الباسورد **9.4s**، الكونتاكتس **9.8s**، السوكيت **9.9s**، FCP 1.86s، LCP 4.76s، إجمالي 312KB، صفر أخطاء JS. الرقم القديم في الأوديت كان "التطبيق قابل للاستخدام 12.2s" | `a971898` |

| A14 (ج) — شات 200 رسالة وفيديو 60 ثانية | محدّث | شات: 50 رسالة عند الفتح وكل سحب لفوق بيضيف 50 (50→100→150→200→250→300→350 مع ردود البوت)، كل صفحة في ~1.2s والسكرول بيفضل على نفس الرسالة. سقف الإرسال في السوكيت 40 رسالة/10 ثواني. ريل 60 ثانية على 3G+CPU×6: الميتاداتا عند 12.8s، المدة 60s، `paused=false` والوقت بيمشي 0.2→0.7، والنقل 326KB (بيتفرّج بالتدريج مش بعد تحميل 6.8MB) | `a971898` |
