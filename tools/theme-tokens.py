#!/usr/bin/env python3
"""بيولّد ألوان الثيمات الستة في public/tokens.css من جدول التصميم المعتمد (PDF الثيمات، صفحة 10)
وبيطبع تقرير تباين WCAG لكل ثيم. التعديل في الجدول هنا بس، مش في الـCSS.

الاستخدام: python3 tools/theme-tokens.py [--write]
"""
import os, sys, re

# bg / surface / surface2 / text / muted / accent / accent2 / on-accent — حرفيًا من الجدول المعتمد
TABLE = {
    'dark':    ('#0A1112', '#121C1E', '#182628', '#EAF4F3', '#8FA6A4', '#2DD4BF', '#14B8A6', '#04211E'),
    'light':   ('#F2F7F6', '#FFFFFF', '#E6EFEE', '#0F1F1E', '#5E7573', '#0D9488', '#0F766E', '#FFFFFF'),
    'gold':    ('#0D0B07', '#17130A', '#221C0E', '#F3EBD6', '#A89868', '#D4AF37', '#B8902B', '#1A1405'),
    'ocean':   ('#08111F', '#0F1B2E', '#16263D', '#E6F0FB', '#8AA3C0', '#38BDF8', '#0EA5E9', '#04202E'),
    'emerald': ('#07120D', '#0D1E16', '#132A1F', '#E4F5EC', '#86A996', '#34D399', '#10B981', '#032416'),
    'rose':    ('#140A10', '#20111A', '#2B1824', '#FBE9F1', '#B592A3', '#F472B6', '#EC4899', '#2E0A1C'),
}
LIGHT = {'light'}
# ثابتين في كل الثيمات (الجدول). في الفاتح بنستعمل درجة أغمق للنص بس عشان AA على الأبيض.
STATUS_DARK = {'success': '#34D399', 'warning': '#F59E0B', 'danger': '#F87171'}
STATUS_LIGHT_TEXT = {'success': '#047857', 'warning': '#B45309', 'danger': '#DC2626'}

def rgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
def hexs(c): return '#%02X%02X%02X' % tuple(max(0, min(255, round(x))) for x in c)
def mix(a, b, t):
    A, B = rgb(a), rgb(b); return hexs(tuple(A[i] + (B[i] - A[i]) * t for i in range(3)))
def lum(h):
    def ch(v):
        v /= 255; return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = rgb(h); return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True); return (la + 0.05) / (lb + 0.05)

def tokens(name):
    bg, s1, s2, tx, mu, ac, ac2, on = TABLE[name]
    light = name in LIGHT
    t = {
        'bg': bg, 'bg2': mix(bg, s1, .5), 'card': s1, 'surface': s1, 'surface2': s2, 'field': s2, 'av': s2,
        'line': mix(s2, tx, .10 if light else .09), 'ink': tx, 'muted': mu, 'faint': mu if light else mix(mu, bg, .18),
        'accent': ac, 'accent2': ac2, 'on-accent': on, 'gold': ac,
        # النص بلون الأكسنت والأزرار المليانة: في الفاتح accent2 (أغمق) عشان يعدّي AA مع الأبيض
        'accent-text': ac2 if light else ac, 'accent-fill': ac2 if light else ac,
    }
    st = STATUS_LIGHT_TEXT if light else STATUS_DARK
    t.update(st)
    for k in ('success', 'warning', 'danger'): t[k + '-solid'] = STATUS_DARK[k]
    return t

def block(name):
    t = tokens(name); light = name in LIGHT
    sel = 'html[data-theme="%s"]' % name
    if name == 'dark': sel = ':root, ' + sel  # الافتراضي المعتمد لأي حد ماختارش ثيم
    out = [sel + ' {', '  color-scheme: %s;' % ('light' if light else 'dark')]
    for k, v in t.items():
        out.append('  --t-%s: %s;' % (k, v))
        r = rgb(v); out.append('  --t-%s-rgb: %d, %d, %d;' % (k, *r))
    if light:
        out += ['  --t-border: rgba(15, 31, 30, .10);', '  --t-glass: rgba(255, 255, 255, .78);', '  --t-glass-line: rgba(15, 31, 30, .08);',
                '  --t-shadow-1: 0 1px 2px rgba(15, 31, 30, .06), 0 2px 8px rgba(15, 31, 30, .06);',
                '  --t-shadow-2: 0 8px 28px rgba(15, 31, 30, .12);', '  --t-scrim: rgba(15, 31, 30, .42);']
    else:
        out += ['  --t-border: rgba(255, 255, 255, .08);', '  --t-glass: rgba(255, 255, 255, .05);', '  --t-glass-line: rgba(255, 255, 255, .10);',
                '  --t-shadow-1: 0 1px 2px rgba(0, 0, 0, .30);', '  --t-shadow-2: 0 12px 36px rgba(0, 0, 0, .45);',
                '  --t-scrim: rgba(0, 0, 0, .55);']
    out += ['  --t-glow: rgba(var(--t-accent-rgb), .28);', '}']
    return '\n'.join(out)

def report():
    rows = []
    for n in TABLE:
        t = tokens(n)
        rows.append((n, contrast(t['ink'], t['bg']), contrast(t['muted'], t['bg']), contrast(t['muted'], t['card']),
                     contrast(t['faint'], t['card']), contrast(t['accent-text'], t['card']), contrast(t['on-accent'], t['accent-fill']),
                     contrast(t['danger'], t['card'])))
    print('theme     ink/bg muted/bg muted/card faint/card acc-text/card on-acc/fill danger/card')
    for r in rows: print('%-9s ' % r[0] + ' '.join('%9.2f' % x for x in r[1:]))
    return rows

def main():
    rows = report()
    bad = [(r[0], i) for r in rows for i, x in enumerate(r[1:]) if x < 4.5]
    if bad: print('أقل من 4.5:', bad)
    css = '/* BEGIN theme-tokens (متولّد من tools/theme-tokens.py — ماتعدلش هنا) */\n' + '\n'.join(block(n) for n in TABLE) + '\n/* END theme-tokens */'
    if '--write' in sys.argv:
        p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'tokens.css')
        src = open(p, encoding='utf-8').read()
        if '/* BEGIN theme-tokens' in src:
            src = re.sub(r'/\* BEGIN theme-tokens.*?/\* END theme-tokens \*/', lambda m: css, src, flags=re.S)
        else:
            src = src.rstrip() + '\n\n' + css + '\n'
        open(p, 'w', encoding='utf-8').write(src)
        print('اتكتب', p)

if __name__ == '__main__':
    main()
