# النسخ الاحتياطي (Wasla)

النسخة الاحتياطية الكاملة (الداتابيز + كل ملفات الرفع) بتتسحب من السيرفر وتتحفظ في
**Google Drive بتاع gggchjckfj2@gmail.com**، في مجلد باسم `Wasla backups/<التاريخ>`.
مفيش أي نسخة قديمة بتتمسح.

## ليه السحب مش الرفع؟

- الفوليوم ٥٠٠ ميجا، وملفات الرفع لوحدها ~٢١٣ ميجا. مفيش مساحة إن السيرفر يعمل أرشيف محلي كامل،
  فـ`src/backup.js` بيسجّل `uploadsSkipped: 'low_disk'` وبيحفظ لقطة الداتابيز بس.
- Firebase Storage محتاج bucket على خطة Blaze (مدفوعة). المشروع على الخطة المجانية، فمفيش bucket
  (Google بيرد `NoSuchBucket`). عشان كده الرفع لـFirebase متقفل.
- فالسيرفر بيعرض النسخة على stream (من غير ملف مؤقت)، واللي بيسحب هو اللي بيرفعها على Drive
  وبعد ما يتأكد إنها وصلت، بيبعت إيصال للسيرفر عشان `/healthz` يقول الحقيقة.

## المسارات (مخفية، محتاجة هيدر `X-Backup-Token`)

التوكن = `HMAC_SHA256(key=ADMIN_PATH, msg='wasla-backup-pull-v1')` بالنظام الست عشري (٦٤ حرف).
مش توكن اللوحة نفسه، وبيتبعت في هيدر مش في المسار عشان ميجيش في اللوجات.
أي طلب من غير التوكن الصح بيرجع 404 زي أي صفحة مش موجودة.

| المسار | بيرجع |
| --- | --- |
| `GET /backup-pull/manifest` | عدد وأحجام ملفات الرفع، بصمة قائمة الملفات (`listSha256`)، حجم الداتابيز، وحالة آخر نسخة |
| `GET /backup-pull/db` | لقطة متسقة من الداتابيز (`VACUUM INTO`) على stream + هيدرات `X-Backup-Sha256` و`X-Backup-Name` |
| `GET /backup-pull/uploads` | أرشيف `tar` لكل مجلد الرفع على stream + هيدرات `X-Backup-Files` و`X-Backup-Bytes` و`X-Backup-List-Sha256` |
| `POST /backup-pull/receipt` | الوكيل بيقول إن النسخة وصلت واتأكدت؛ بيتحفظ في `data/backup-receipts.json` |

سحب الـuploads مسموح مرة كل ٣٠ ثانية وسحب واحد في نفس الوقت (429 لو اتعدى).

## خطوات السحب (اللي بيعملها وكيل النسخ كل يوم)

```bash
B=https://wasla-chat-production.up.railway.app
H="X-Backup-Token: $BACKUP_PULL_TOKEN"      # التوكن من الـvault، مش في الكود

# 1) الأعداد والأحجام قبل السحب
curl -fsS -H "$H" "$B/backup-pull/manifest" -o manifest.json

# 2) الداتابيز (البصمة في الهيدر)
curl -fsS -H "$H" -D db.headers "$B/backup-pull/db" -o wasla.db

# 3) ملفات الرفع كأرشيف
curl -fsS -H "$H" -D up.headers "$B/backup-pull/uploads" -o wasla-uploads.tar
```

بعد كده: ارفع `wasla.db` و`wasla-uploads.tar` و`manifest.json` على Drive في مجلد
`Wasla backups/<YYYY-MM-DD>/`، ونزّل ملف واحد تاني من Drive وقارن البصمة، وبعدها:

```bash
curl -fsS -X POST -H "$H" -H 'content-type: application/json' \
  -d '{"target":"google-drive","folderName":"Wasla backups/2026-12-10","folderId":"<id>","dbSha256":"<sha>","uploadsSha256":"<sha>","uploadsFiles":123,"uploadsBytes":213489657,"verified":true}' \
  "$B/backup-pull/receipt"
```

## الحالة في `/healthz`

```json
"offsite": {"ok": false, "lastLandedAt": "...", "ageHours": 20.4, "staleAfterHours": 36,
            "message": "offsite backup did NOT land since ... (48h ago)"}
```

`ok: false` معناها آخر نسخة مؤكدة أقدم من ٣٦ ساعة، أو مفيش نسخة وصلت أصلًا.

## الاسترجاع

1. نزّل `wasla-<stamp>.db` من مجلد اليوم اللي عايزه.
2. وقّف الخدمة، خد نسخة من `data/wasla.db` الحالية (احتياطي قبل أي استرجاع)، وحط الملف مكانه باسم `wasla.db`.
3. نزّل `wasla-<stamp>-uploads.tar` وفكّه جوه `data/` (`tar -xf ... -C data/`) — بيرجع مجلد `uploads/` كامل.
4. شغّل الخدمة. `scripts/restore.mjs` موجود لاسترجاع لقطة الداتابيز لو حبيت تستخدمه.

## مساحة Drive

كل نسخة ~٢١٤ ميجا. Drive المجاني ١٥ جيجا مشتركة مع Gmail وDrive، يعني ~٧٠ نسخة كاملة.
لو المساحة قرّبت تخلص، لازم يتقال للمالك قبلها (الوكيل بيقرا حصة Drive كل يوم من `google-drive about`).

## تشغيل النسخة الاحتياطية (معلومات اتجربت فعليًا في 2026-12-10)

المرجع الكامل في `docs/backup/RUNBOOK.md` والسكربت في `docs/backup/pull-backup.sh`.

1. **التوكن**: `BACKUP_PULL_TOKEN = hex(HMAC_SHA256(key=ADMIN_PATH, msg="wasla-backup-pull-v1"))`. `ADMIN_PATH` متغير بيئة في خدمة Railway، بيتقري بتوكن Railway من الـvault. مفيش أي سر مكتوب في الريبو.
2. **حد الرفع على Drive**: أداة الرفع بترفض أي ملف أكبر من 26214400 بايت، وأرشيف الميديا 204 ميجا. لازم يتقسم بـ`split -b 20M -d -a 2` ويتكتب `parts-sha256.txt` جنبه.
3. **بوابة البصمة**: `pull-backup.sh` بيحتفظ بـ`state.json` وبيتخطى أرشيف الميديا لو `listSha256` في المانيفست زي آخر تشغيل. البديل لو الملف ضاع: قارن `files` و`bytes` من المانيفست بـ`offsite.uploadsFiles` و`offsite.uploadsBytes` في `/healthz`.
4. **مجلدات Drive**: المجلد الأب "Wasla backups" بمعرّف `1RQqgw7PtjWymifCHX7LKBTrNtVJIOWtu`. كل يوم ليه مجلد جديد بتاريخه جواه، و`RESTORE.md` بيتنسخ في مجلد كل يوم.
5. **حاجتين شكلهما فشل ومش فشل**: `/healthz` بيرجع `backup: null` لحوالي دقيقة بعد كل نشر، وسحب الميديا مرتين في أقل من 30 ثانية بيرجع 429 بالتصميم.
