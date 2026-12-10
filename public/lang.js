/* App language: Arabic or English. Runs before the page paints, like theme.js.
   The saved choice wins; otherwise the phone's language decides (English when it starts with "en");
   otherwise Arabic. app.js wires the settings buttons through window.WaslaLang. */
(() => {
  const KEY = 'wasla-lang';
  const LANGS = {
    ar: { tag: 'ar-EG', dir: 'rtl', label: 'العربي' },
    en: { tag: 'en-GB', dir: 'ltr', label: 'English' }
  };
  const DICT = {
    ar: {
      'tab.explore': 'استكشاف', 'tab.reels': 'ريلز', 'tab.post': 'نشر', 'tab.chat': 'الشات', 'tab.me': 'أنا', 'games.title': 'ألعاب', 'vc.title': 'فيديو مباشر', 'games.empty': 'مفيش ألعاب لسه',
      'games.emptyNote': 'قريب هنضيف ألعاب تلعبها مع أصحابك من هنا.', 'games.sub': 'العب لوحدك أو مع أصحابك، من غير تنزيل', 'games.play': 'العب', 'settings.gAcct': 'حسابك', 'settings.gApp': 'التطبيق', 'settings.gSafe': 'الخصوصية والأمان', 'settings.gHelp': 'المساعدة',
      'settings.title': 'الإعدادات', 'settings.appearance': 'المظهر',
      'settings.themeNote': 'اختار الألوان اللي تريح عينك. اختيارك بيتحفظ على الجهاز ده.',
      'settings.language': 'اللغة', 'settings.languageNote': 'اختار لغة التطبيق. اختيارك بيتحفظ على الجهاز ده.'
    },
    en: {
      'tab.explore': 'Explore', 'tab.reels': 'Reels', 'tab.post': 'Post', 'tab.chat': 'Chats', 'tab.me': 'Me', 'games.title': 'Games', 'vc.title': 'Video chat', 'games.empty': 'No games yet',
      'games.emptyNote': 'We will add games you can play with your friends here soon.', 'games.sub': 'Play alone or with friends, nothing to install', 'games.play': 'Play', 'settings.gAcct': 'Your account', 'settings.gApp': 'App', 'settings.gSafe': 'Privacy and security', 'settings.gHelp': 'Help',
      'settings.title': 'Settings', 'settings.appearance': 'Appearance',
      'settings.themeNote': 'Pick the colours that suit your eyes. Your choice is saved on this device.',
      'settings.language': 'Language', 'settings.languageNote': 'Pick the app language. Your choice is saved on this device.'
    }
  };
  let code = 'ar';

  function savedChoice() {
    try {
      const v = localStorage.getItem(KEY);
      return LANGS[v] ? v : null;
    } catch (e) {
      return null; // private browsing may block storage
    }
  }
  function phoneChoice() {
    const tag = String((typeof navigator !== 'undefined' && navigator.language) || '').toLowerCase();
    return tag.startsWith('en') ? 'en' : 'ar';
  }
  function t(key) {
    return (DICT[code] && DICT[code][key]) || DICT.ar[key] || key;
  }
  function translate() {
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of document.querySelectorAll('[data-i18n-title]')) el.setAttribute('title', t(el.dataset.i18nTitle));
    for (const button of document.querySelectorAll('[data-lang-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.langChoice === code));
    }
    const label = document.getElementById('langCurrent');
    if (label) label.textContent = LANGS[code].label;
  }
  function apply(lang, persist) {
    const next = LANGS[lang] ? lang : 'ar';
    const changed = next !== code;
    code = next;
    const root = document.documentElement;
    root.lang = code;
    root.dir = LANGS[code].dir;
    if (persist) {
      try { localStorage.setItem(KEY, code); } catch (e) { /* storage may be blocked */ }
    }
    translate();
    if (changed && typeof document.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      document.dispatchEvent(new CustomEvent('wasla:lang', { detail: code }));
    }
  }

  code = savedChoice() || 'ar'; // المنتج عربي بس: مفيش لغة من الموبايل غير لما الشخص يختار بنفسه.
  apply(code, false);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', translate);
  else translate();

  window.WaslaLang = {
    current: () => code,
    set: (lang) => apply(lang, true),
    t,
    tag: () => LANGS[code].tag
  };
})();
