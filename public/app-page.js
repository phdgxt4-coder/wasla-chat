'use strict';

(() => {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return;
  document.getElementById('apkDownload')?.remove();
  const meta = document.getElementById('downloadMeta');
  if (meta) meta.textContent = 'على الآيفون، افتح وصلة من سفاري ثم اضغط مشاركة ← أضف إلى الشاشة الرئيسية عشان تستخدمها كتطبيق.';
})();

(async () => {
  const info = document.getElementById('apkIntegrity');
  if (!info) return;
  try {
    const response = await fetch('/app/version.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error('version unavailable');
    const release = await response.json();
    const hash = typeof release.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(release.sha256)
      ? release.sha256.toLowerCase()
      : null;
    const pieces = [];
    if (release.versionName) pieces.push(`الإصدار ${String(release.versionName).slice(0, 32)}`);
    if (typeof release.publishedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(release.publishedAt)) {
      pieces.push(`تاريخ الملف ${release.publishedAt}`);
    }
    info.replaceChildren();
    info.append(document.createTextNode(pieces.join(' · ') || 'معلومات الإصدار'));
    if (hash) {
      info.append(document.createElement('br'), document.createTextNode('SHA-256: '));
      const code = document.createElement('code');
      code.textContent = hash;
      info.append(code);
    } else {
      info.append(document.createElement('br'), document.createTextNode('بصمة SHA-256 غير متاحة لهذا الإصدار.'));
    }
  } catch (_) {
    info.textContent = 'تعذر تحميل معلومات الإصدار وبصمته الآن.';
  }
})();
