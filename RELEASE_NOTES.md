# Release notes — Wasla

سجل مختصر للحاجات اللي بتتنشر، وليه. التاريخ بتوقيت القاهرة.

## 2026-12-12

### لينك وصلة يفتح في تطبيق الأندرويد
- `public/.well-known/assetlinks.json`: الملف اللي أندرويد بيقراه عشان يتأكد إن الدومين بتاعنا،
  وفيه اسم الحزمة `com.mora.wasla` وبصمة شهادة التوقيع.
- `server.js`: مسار صريح لـ`/.well-known/assetlinks.json`، لأن `express.static` بيعدّي على
  المجلدات اللي تبدأ بنقطة (`dotfiles: 'ignore'`).
- `AndroidManifest.xml`: `autoVerify="true"` على فلتر اللينكات.

**بصمة التوقيع (متأكد منها، مش من الذاكرة):**
```
A0:66:34:02:4E:F5:BA:19:73:75:F4:FE:FF:9A:C8:22:D2:99:9F:98:5D:FC:62:42:70:E4:68:58:50:9E:A1:EE
```
اتسحبت مرتين وطلعوا نفس القيمة: من الكياستور اللي في الخزنة (`Wasla Android keystore`, alias `wasla`)،
ومن الـAPK المنشور على الموقع (`/app/wasla.apk`, 25,803,727 بايت) بقراءة APK Signing Block مباشرة
(keytool بيقول "Not a signed jar file" لأن الـAPK موقّع v2 من غير توقيع JAR).
تطابقهم معناه إن أي APK جديد بنوقّعه بنفس الكياستور هيتقبل كصاحب نفس اللينكات.

### إيميلات التحقق وإعادة التعيين عبر Resend
- `src/mail.js`: مسار Resend بيتشيك عليه قبل gmail_api (`RESEND_API_KEY`).
- لسه محتاج المتغير على Railway عشان يشتغل؛ من غيره بيرجع لـgmail_api زي الأول.
