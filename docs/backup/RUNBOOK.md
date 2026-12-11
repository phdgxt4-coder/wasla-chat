# RUNBOOK — النسخة الاحتياطية الليلية لوصلة

ده اللي بيعمله وكيل المهام المجدول كل يوم بالليل (بتوقيت القاهرة). متجرّب فعليًا في ١٠ ديسمبر ٢٠٢٦
والنسخة الأولى وصلت واتأكدت.

## الفكرة

لقطة الداتابيز كل يوم، وأرشيف ملفات الرفع بس لما بصمة قائمة الملفات تتغير. كل حاجة في Google Drive
بتاع gggchjckfj2@gmail.com في مجلد `Wasla backups/<YYYY-MM-DD>/`، ومفيش نسخة قديمة بتتمسح.
آخر خطوة: إيصال للسيرفر عشان `/healthz` يقول آخر نسخة وصلت امتى.

## 1) التوكن

`BACKUP_PULL_TOKEN` = `HMAC_SHA256(key=ADMIN_PATH, msg='wasla-backup-pull-v1')` بصيغة hex (٦٤ حرف).

الطريق اللي بيشتغل من غير أي موافقة من المستخدم: توكن Railway في الـvault باسم
**"Railway token wasla user-facing project"** (عليه sandbox access)، و`ADMIN_PATH` متغير بيئة في الخدمة.

```bash
# في صندوق الملفات
tools vault write-file --name 'Railway token wasla user-facing project' --key password --return-channel whatsapp --json
# بيرجّع path — حطه في RAILWAY_TOKEN_FILE
```

لو المستخدم سمح بـsandbox access لعنصر الـvault **"Wasla backup pull token"**، يبقى مفيش Railway خالص:
`tools vault write-file --name 'Wasla backup pull token' --key password ...` وبعدها `BACKUP_PULL_TOKEN=$(cat <path>)`.

لو Railway CLI مش موجود: `cd /tmp/rw && npm install @railway/cli` (مرة واحدة، ~٢٠ ثانية).

## 2) السحب

```bash
cd /tmp/wasla-nightly
RAILWAY_TOKEN_FILE=<path> RAILWAY_CLI=/tmp/rw/node_modules/.bin/railway OUT=/downloads/wasla-backup ./pull-backup.sh
```

بيعمل: مانيفست → لقطة داتابيز ويتأكد إن بصمة الهيدر = بصمة الملف → (لو البصمة اتغيرت) أرشيف tar
ويتأكد إن عدد الملفات جواه = المانيفست → يحفظ الحالة في `state.json` ويطبع سطر JSON فيه المسارات والبصمات.
أي عدم تطابق = خروج بكود خطأ، ومش بيكمل.

## 3) الرفع على Drive

**مهم: أداة الرفع بترفض أي ملف أكبر من ٢٥ ميجا** (`file exceeds 26214400 byte limit`). الأرشيف ~٢٠٤ ميجا،
فبيتقسم ٢٠ ميجا للجزء:

```bash
cd /downloads/wasla-backup
rm -rf parts && mkdir parts
split -b 20M -d -a 2 wasla-<stamp>-uploads.tar parts/wasla-<stamp>-uploads.tar.part
(cd parts && sha256sum * > ../parts-sha256.txt)
cat parts/* | cmp - wasla-<stamp>-uploads.tar && echo REASSEMBLY_IDENTICAL
```

بعدها:

1. مجلد اليوم: `tools google-drive create-folder --name '<YYYY-MM-DD>' --parent-id 1RQqgw7PtjWymifCHX7LKBTrNtVJIOWtu`
   (المجلد الأب اسمه "Wasla backups"). لو موجود، استخدمه.
2. ارفع: ملف `.db`، و`manifest-<stamp>.json`، و`parts-sha256.txt`، وكل الأجزاء لو فيه أرشيف،
   و`RESTORE.md` (من `/tmp/wasla-drive/RESTORE.md` أو انسخه من مجلد 2026-12-10) لو المجلد جديد.
3. لكل جزء: `tools google-drive upload --file-path <part> --parent-id <folder> --name <basename> --json`
   (١١ جزء بياخدوا ~٢٥ ثانية، يعني ممكن تعملهم ٥-٦ في كل نداء bash).

## 4) التحقق (مش اختياري)

1. `tools google-drive download --file-id <db id>` وبعدين في صندوق الملفات:
   `sha256sum` للملفين — لازم يساوي `db_sha256` من السكربت.
2. لو فيه أرشيف: نزّل كل الأجزاء، `cat`، و`sha256sum` لازم يساوي `uploads_sha256` من السكربت،
   وبعدين `tar -xf` واتأكد إن عدد الملفات = `files` من المانيفست.
3. `tools google-drive list-folder --folder-id <folder> --json` — الأحجام لازم تطابق اللي رفعته.

## 5) الإيصال (اللي بيخلي /healthz صادق)

```bash
curl -fsS -X POST -H "X-Backup-Token: $BACKUP_PULL_TOKEN" -H 'content-type: application/json' \
  -d '{"target":"google-drive","folderName":"Wasla backups/<date>","folderId":"<id>","dbSha256":"<sha>","uploadsSha256":"<sha أو null>","uploadsFiles":<n>,"uploadsBytes":<n>,"verified":true}' \
  https://wasla-chat-production.up.railway.app/backup-pull/receipt
```

من غير الإيصال `/healthz` بيفضل يقول `did NOT land` — وده مقصود: النسخة مش محسوبة واصلة غير لما حد يتأكد منها.

## 6) المساحة

`tools google-drive about --json` قبل الرفع. الفاضي ~١٤.٥ جيجا (١٠ ديسمبر). كل نسخة كاملة ~٢٠٤ ميجا.
لو الفاضي أقل من ١.٥ جيجا: ارفع الداتابيز بس وبلّغ المالك إن المساحة قرّبت تخلص.

## 7) لو فشل حاجة

- 404 من السيرفر: التوكن غلط أو النسخة القديمة لسه شغالة.
- 429: سحب تاني بسرعة — استنى ٣٠ ثانية.
- عدد ملفات tar مش مطابق: السحب اتقطع، اعمله تاني بـ`FORCE_UPLOADS=1`.
- أي فشل: بلّغ بالأرقام (المطلوب كام، اللي وصل كام) والخطوة اللي وقفت. متسيبش اليوم يعدي ساكت:
  لو عدّت ٣٦ ساعة من غير إيصال، `/healthz` بيقول `ok: false` — وده اللي بيخلي الفشل يبان.

## 8) تدريب استعادة المزرعة

شروط النجاح: بعد الاستعادة، `GET /api/games/bustan/state` بيرجّع نفس البلاطات والمخزن والعملات، و`farm_ledger` فيه نفس عدد الحركات، و`farm_state_quarantine` فاضي. أي اختلاف يبقى الاستعادة فشلت.
