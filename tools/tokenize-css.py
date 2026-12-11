#!/usr/bin/env python3
"""Phase A: يحوّل ألوان الباليتة المكتوبة بإيد جوه ملفات الـCSS لمتغيرات (--t-*)، ويوحّد
محددات الثيمات على data-scheme (light/dark) بدل ما كل ثيم يتكرر لوحده.

- اللون بيتحوّل بس لو قريب جدًا من لون في باليتة قديمة معروفة (نفس جدول tools/gen-modes.py)،
  وبنفس دوره (خلفية/نص/حد)، فالألوان الزخرفية والصور والفيديو بتفضل زي ما هي.
- الأبيض والأسود الصريحين مش بيتلمسوا (نص فوق صور/فيديو، ظلال).
- مفيش قاعدة بتتمسح: القواعد الخاصة بزمرد/ورد كثيمات فاتحة بتتقفل على
  [data-scheme="light"][data-theme="..."] فتبطل تشتغل من غير ما تتشال.

الاستخدام: python3 tools/tokenize-css.py [--write] [--report]
"""
import re, os, sys, json

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
SKIP = {'modes.css', 'gate.css', 'intro.css', 'ui.css', 'tokens.css', 'games.css'}

def hx(c):
    c = c.lstrip('#')
    if len(c) == 3: c = ''.join(ch * 2 for ch in c)
    if len(c) == 4: c = ''.join(ch * 2 for ch in c[:3])
    if len(c) == 8: c = c[:6]
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))

# الباليتات القديمة (من tools/gen-modes.py + palette.css + chat/profile accents)
OLD = {
 'light': dict(bg='#f4f1ea', bg2='#faf8f3', card='#fffdf9', line='#e5ded2', field='#d8d1c5', av='#eee9df', ink='#192826', muted='#697873', faint='#87948d', gold='#b77b45', accent='#176f63', accent2='#2b8b79', accent_ink='#fffdf9', danger='#b84b4b'),
 'dark': dict(bg='#09111e', bg2='#0d1828', card='#121f33', line='#263952', field='#344a65', av='#20334e', ink='#edf3fa', muted='#a9b8ca', faint='#8396ad', gold='#e2bd75', accent='#52d9c4', accent2='#29bba8', accent_ink='#052b25', danger='#ff888f'),
 'gold': dict(bg='#0D0B07', bg2='#120F0A', card='#1A1610', line='#3A3120', field='#241E14', av='#2A2318', ink='#F6EBD0', muted='#B8A67E', faint='#8E7F5F', gold='#E8C86A', accent='#D4AF37', accent2='#B9962C', accent_ink='#1A1405', danger='#FF8A80'),
 'ocean': dict(bg='#0A1A2F', bg2='#0E2038', card='#12294A', line='#1F3C66', field='#16345C', av='#183255', ink='#EAF3FF', muted='#9DB6D6', faint='#7C97B9', gold='#8FD0F5', accent='#38BDF8', accent2='#0EA5E9', accent_ink='#04202F', danger='#FF8A8A'),
 'emerald': dict(bg='#F1F7F3', bg2='#F7FBF8', card='#FFFFFF', line='#D3E4DA', field='#DCEAE2', av='#E6F0EA', ink='#10231A', muted='#4C6358', faint='#546A5F', gold='#0F7B4F', accent='#0F7B4F', accent2='#0B6540', accent_ink='#FFFFFF', danger='#B3261E'),
 'rose': dict(bg='#FFF4F2', bg2='#FFF9F8', card='#FFFFFF', line='#F2D6D6', field='#F7E3E1', av='#FBE9E7', ink='#2B1618', muted='#7A5457', faint='#856063', gold='#D9485F', accent='#D9485F', accent2='#B93A4F', accent_ink='#FFFFFF', danger='#B3261E'),
 'pal-light': dict(bg='#f3efe6', ink='#1b1a17', muted='#5f5a50', card='#fffdf8', line='#e2dccf', field='#f8f5ee', accent='#0f6f66', danger='#b3261e', av='#ebe5d8'),
 'pal-dark': dict(bg='#0b111b', ink='#eef2f8', muted='#9aa6b8', card='#121a27', line='#253044', field='#0e1521', accent='#2fc6b3', accent_ink='#04201c', danger='#ff9a92', av='#1a2333'),
 'pal-ocean': dict(bg='#071420', ink='#eaf4fb', muted='#93aabd', card='#0d1e2e', line='#1f3a52', field='#0a1826', accent='#4cb8f0', accent_ink='#03192a', av='#13293d'),
 'pal-gold': dict(bg='#0c0a07', ink='#f5ecda', muted='#b3a588', card='#16120c', line='#3a3020', field='#100d08', accent='#d6a842', accent_ink='#1a1204', av='#221b10'),
 'pal-em': dict(bg='#eef3ee', card='#fbfdfb', line='#d6e2d8', field='#f3f8f4', accent='#1d6b47', av='#e1ebe3'),
 'pal-rose': dict(bg='#f8eef0', card='#fffbfc', line='#ecd8dc', field='#fbf3f5', accent='#9d3a52', av='#f1e0e4'),
 'sec': dict(accent='#3fb6e8'),
}
# أبيض صريح في الباليتات الفاتحة (card/accent_ink) بنشيله من المطابقة: الأبيض الصريح بيتساب.
SRC = []
for pal in OLD.values():
    for k, v in pal.items():
        rgb = hx(v)
        if rgb in ((255, 255, 255), (0, 0, 0)): continue
        SRC.append((k, rgb))

ROLES = {
 'color': {'ink', 'muted', 'faint', 'accent', 'gold', 'accent_ink', 'danger', 'accent2'},
 'background': {'bg', 'bg2', 'card', 'field', 'av', 'line', 'accent', 'accent2', 'gold', 'accent_ink', 'danger'},
 'border': {'line', 'field', 'card', 'accent', 'gold', 'danger', 'accent2', 'av'},
 'outline': {'line', 'accent', 'gold', 'danger'},
 'fill': {'ink', 'muted', 'faint', 'accent', 'gold', 'danger', 'accent_ink'},
 'stroke': {'ink', 'muted', 'faint', 'accent', 'gold', 'danger', 'line'},
 'box-shadow': {'accent', 'accent2', 'gold', 'line', 'danger'},
 'caret-color': {'accent'},
 'accent-color': {'accent'},
 'text-decoration-color': {'accent', 'muted', 'line'},
}
def role_for(prop):
    p = prop.strip().lower()
    if p.startswith('--'): return None  # متغير: هنقرر من الاسم
    for k in ROLES:
        if p == k or p.startswith(k + '-') or (k == 'border' and p.startswith('border')) or (k == 'background' and p.startswith('background')):
            return ROLES[k]
    return 'skip'

VAR_ROLE = [  # أسماء متغيرات موجودة → دورها
 (re.compile(r'^--(w-)?(bg|bg2)$'), {'bg', 'bg2'}),
 (re.compile(r'^--(w-)?(ink)$'), {'ink'}),
 (re.compile(r'^--(w-)?(muted|faint)$'), {'muted', 'faint'}),
 (re.compile(r'^--(w-)?(card)$'), {'card'}),
 (re.compile(r'^--(w-)?(line)$'), {'line'}),
 (re.compile(r'^--(w-)?(field|seg|av)$'), {'field', 'av', 'card', 'bg2'}),
 (re.compile(r'^--((w|c|p|m)-)?(acc|accent|accent-?2|r1|sec)$'), {'accent', 'accent2', 'gold'}),
 (re.compile(r'^--((w|c|p)-)?(acc-ink|accent-ink)$'), {'accent_ink'}),
 (re.compile(r'^--(w-)?(err|danger)$'), {'danger'}),
]
def role_for_var(name):
    for rx, r in VAR_ROLE:
        if rx.match(name): return r
    return 'skip'

THRESH = 420  # مربع المسافة (حوالي 12 لكل قناة)
TOKEN = {'bg': 'bg', 'bg2': 'bg2', 'card': 'card', 'field': 'field', 'av': 'av', 'line': 'line', 'ink': 'ink', 'muted': 'muted',
         'faint': 'faint', 'gold': 'gold', 'accent': 'accent', 'accent2': 'accent2', 'accent_ink': 'on-accent', 'danger': 'danger'}

def nearest(rgb, allow):
    best, bd = None, 1e18
    for k, c in SRC:
        if allow and k not in allow: continue
        d = sum((a - b) ** 2 for a, b in zip(rgb, c))
        if d < bd: bd, best = d, k
    return best, bd

COLOR_RE = re.compile(r'#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+%?\s*)?\)')

stats = {'changed': 0, 'kept': 0, 'files': {}}

def convert(lit, allow, prop=''):
    lit_s = lit.strip()
    if lit_s.startswith('#'):
        if len(lit_s) in (5, 9): return lit  # فيها شفافية بالـhex، نسيبها
        rgb, a = hx(lit_s), 1.0
    else:
        m = re.match(r'rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)(%?)\s*)?\)', lit_s)
        if not m: return lit
        rgb = tuple(int(float(x)) for x in m.groups()[:3])
        a = float(m.group(4)) / (100 if m.group(5) else 1) if m.group(4) is not None else 1.0
    if rgb in ((255, 255, 255), (0, 0, 0)) or a == 0: return lit
    tok, d = nearest(rgb, allow)
    if tok is None or d > THRESH:
        stats['kept'] += 1
        return lit
    stats['changed'] += 1
    name = TOKEN[tok]
    # النص والأزرار المليانة بياخدوا نسخة الأكسنت اللي بتعدّي AA في الفاتح (accent2 من الجدول)
    if name in ('accent', 'gold'):
        if prop in ('color', 'fill', 'stroke', 'caret-color', 'text-decoration-color'): name = 'accent-text'
        elif prop.startswith('background'): name = 'accent-fill'
        else: name = 'accent'
    if a >= 0.999: return 'var(--t-%s)' % name
    return 'rgba(var(--t-%s-rgb), %s)' % (name, ('%.3f' % a).rstrip('0').rstrip('.'))

# ---------- محددات الثيمات ----------
def norm_selectors(sel):
    s = sel
    def is_group(m):
        names = set(re.findall(r'data-theme="([a-z]+)"', m.group(0)))
        if names == {'light', 'emerald', 'rose'}: return '[data-scheme="light"]'
        if names == {'dark', 'gold', 'ocean'}: return '[data-scheme="dark"]'
        if names <= {'dark', 'gold', 'ocean'} and len(names) > 1: return '[data-scheme="dark"]'
        return m.group(0)
    s = re.sub(r':is\(\s*\[data-theme="[a-z]+"\](?:\s*,\s*\[data-theme="[a-z]+"\])*\s*\)', is_group, s)
    s = re.sub(r'\[data-theme="dark"\]', '[data-scheme="dark"]', s)
    s = re.sub(r'\[data-theme="light"\]', '[data-scheme="light"]', s)
    # زمرد وورد كانوا ثيمات فاتحة؛ تعديلاتهم الخاصة بالفاتح بتتقفل (مش بتتمسح)
    s = re.sub(r'\[data-theme="(emerald|rose)"\]', r'[data-scheme="light"][data-theme="\1"]', s)
    return s

RULE_RE = re.compile(r'([^{}]*)\{([^{}]*)\}', re.S)

def process_block(css):
    out, pos = [], 0
    # نمشي على القواعد من غير ما نكسر @media: بنعالج أي "selector { decls }" ملوش أقواس جوه
    for m in RULE_RE.finditer(css):
        out.append(css[pos:m.start()])
        sel, body = m.group(1), m.group(2)
        # الجزء اللي قبل السليكتور ممكن يكون فيه "@media (...) {" اتقفل قبل كده، فبنفصل آخر سليكتور بس
        head, _, last = sel.rpartition('}')
        selector = last
        lead = ''
        # تعليقات قبل السليكتور
        cm = re.match(r'(\s*(?:/\*.*?\*/\s*)*)(.*)$', selector, re.S)
        if cm: lead, selector = cm.group(1), cm.group(2)
        is_at = selector.strip().startswith('@')
        new_sel = selector if is_at else norm_selectors(selector)
        # الألوان
        def fix_decl(d):
            if ':' not in d: return d
            if d.strip().startswith('/*'): return d
            prop, val = d.split(':', 1)
            p = prop.strip()
            if p.startswith('--'):
                allow = role_for_var(p)
            else:
                allow = role_for(p)
            if allow == 'skip' or p.startswith('filter') or p.startswith('text-shadow') or p.startswith('mask'):
                return d
            if 'url(' in val: return d
            nv = COLOR_RE.sub(lambda mm: convert(mm.group(0), allow, '' if p.startswith('--') else p.lower()), val)
            return prop + ':' + nv
        new_body = ';'.join(fix_decl(d) for d in body.split(';')) if not is_at else body
        out.append(head + ('}' if _ else ''))
        out.append(lead + new_sel + '{' + new_body + '}')
        pos = m.end()
    out.append(css[pos:])
    return ''.join(out)

def main():
    write = '--write' in sys.argv
    files = sorted(f for f in os.listdir(ROOT) if f.endswith('.css') and f not in SKIP)
    for f in files:
        p = os.path.join(ROOT, f)
        src = open(p, encoding='utf-8').read()
        b = stats['changed']
        dst = process_block(src)
        stats['files'][f] = stats['changed'] - b
        if write and dst != src:
            open(p, 'w', encoding='utf-8').write(dst)
    print(json.dumps(stats, ensure_ascii=False))

if __name__ == '__main__':
    main()
