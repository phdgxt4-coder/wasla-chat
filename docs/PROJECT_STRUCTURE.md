# هيكل المشروع (وصلة)

آخر تحديث: 2026-12-10. الملفات ماتنقلتش بالجملة؛ أي فصل بيحصل تدريجي مع اختباراته.

```
server.js            نقطة التشغيل: Express + ws + كل راوتات /api (حوالي 4200 سطر)
src/                 منطق السيرفر المفصول
  db.js              فتح SQLite، الجداول، الترحيلات بالإضافة
  auth.js            scrypt، الجلسات، makeLimiter
  accounts.js        حذف الحساب، دورة الحسابات غير النشطة (dry)
  admin.js           صلاحيات وأدوات الأدمن
  groups.js secret.js gcalls.js   الجروبات والغرف السرية والمكالمات الجماعية
  mail.js mail-template.js        البريد (أكتر من مزوّد)
  push.js fcm.js                  إشعارات المتصفح وأندرويد
  uploads.js image-variants.js photo-dimensions.js video-format.js video-hosts/
  backup.js backup-pull.js backup-offsite.js
  tags.js titles.js validate.js page-shell.js config-signing.js tiktok-probe.js bot.js fc12-rooms.js
public/              الواجهة (SPA) + PWA
  index.html app.js  الشاشة الرئيسية ومنطقها
  lang.js theme.js   اللغة والثيم (قبل الرسم)
  explore.js reels.js reels-page.js stories.js publish.js publish-layer.js groups.js gcall.js vc.js
  chat-rows.js chat-recovery.js jump-new.js keywrap.js media.js audio.js links.js post-player.js
  gate.js intro.js   التحية والإنترو
  admin-panel.js     لوحة الأدمن
  sw.js pwa.js push.js force-update.js perf.js features.js
  tokens.css modes.css modern.css redesign.css responsive.css sections.css chat-ui.css call.css gate.css intro.css entry.css publish.css perf.css site-theme.css doc-pages.css
  privacy.html help.html about.html app.html reels.html publish.html vc.html gate.html
  games/ assets/ icons/ intro/ gate/ fonts/ download/
music/               مكتبة الأغاني + tracks.json
apk/                 تطبيق أندرويد المنشور + version.json
android/             مشروع التطبيق الأصلي
scripts/             backup.mjs restore.mjs sign-config.mjs demo-media-audit.js
test/                73 ملف اختبار (شوف docs/TESTING.md)
docs/                المستندات (ARCHITECTURE, FEATURE_MATRIX, DATABASE, SECURITY, DEPLOYMENT, TESTING, BACKUP ...)
```

## الهوية لكل قسم

- `tokens.css` + `modes.css`: الهوية المشتركة والثيمات الست (light, dark, gold, ocean, emerald, rose).
- `sections.css`: هوية كل قسم (لون `--hue` خاص للشات والاستكشاف والريلز والملف والألعاب والإعدادات والجروبات والنشر، ممزوج بلون الثيم).

## الخطوة الجاية في الفصل

- `server.js` لسه كبير. الفصل بيتعمل راوت ورا راوت لملفات `src/routes/*` مع تشغيل `npm test` كامل قبل كل نقلة؛ مفيش نقل اتعمل لسه في المرحلة دي.
