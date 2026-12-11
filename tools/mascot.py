#!/usr/bin/env python3
"""هدهد وصلة — الشخصية الأصلية للتطبيق.
الهدهد هو الطائر اللي بيوصّل الرسايل في التراث العربي، فهو ساعي بريد وصلة.
السكربت ده بيرسم الأوضاع كلها كـSVG خفيفة في public/art/ (رسم أصلي، مش مأخوذ من أي مكتبة).

الأوضاع:
  hoopoe-letter  — شايل جواب في منقاره: الشات فاضي («ابدأ أول محادثة»)
  hoopoe-search  — بيبص في عدسة: الاستكشاف/البحث مالقاش حاجة
  hoopoe-lost    — ماسك خريطة وعلامة استفهام: صفحة 404
  hoopoe-sleep   — نايم: مفيش إشعارات/محفوظات
  hoopoe-cheer   — جناحاته مفرودة وحواليه احتفال: نجاح (نشر، حفظ المفتاح)
  hoopoe-play    — ماسك دراع: الألعاب
  hoopoe-mark    — الراس بس: تحميل وعلامات صغيرة

الاستخدام: python3 tools/mascot.py
"""
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'art')

# ألوان الهدهد الطبيعية: قرفة، بطن فاتح، أجنحة مخططة أسود/أبيض. شغالة على الفاتح والغامق.
C = {
    'body': '#E8945A', 'body2': '#D97B3F', 'belly': '#F6C79A', 'ink': '#2A1C14',
    'white': '#FFF8EE', 'beak': '#3A281D', 'leg': '#6B4A35', 'shadow': 'rgba(0,0,0,.16)',
    'paper': '#FFF4E2', 'paper2': '#F3D9B5', 'seal': '#E2465E', 'lens': '#9FE6DD', 'teal': '#2DD4BF',
    'gold': '#F2B233', 'violet': '#A78BFA', 'pink': '#F472B6',
}

def crest(x, y, s=1.0, up=True):
    """تاج الريش: ٥ ريشات قرفة بأطراف سودا وخط أبيض تحت السواد."""
    out = []
    angles = [-62, -40, -18, 6, 30] if up else [-80, -70, -60, -50, -40]
    for i, a in enumerate(angles):
        L = (30 + (4 if i in (1, 2) else 0)) * s
        out.append(
            f'<g transform="translate({x} {y}) rotate({a})">'
            f'<path d="M0 0 C {-5*s} {-L*0.45} {-4*s} {-L*0.8} 0 {-L} C {4*s} {-L*0.8} {5*s} {-L*0.45} 0 0Z" fill="{C["body"]}"/>'
            f'<path d="M{-3.2*s} {-L*0.74} C {-2*s} {-L*0.86} {-1*s} {-L*0.95} 0 {-L} C {1*s} {-L*0.95} {2*s} {-L*0.86} {3.2*s} {-L*0.74}Z" fill="{C["ink"]}"/>'
            f'<path d="M{-3.6*s} {-L*0.68} L {3.6*s} {-L*0.68}" stroke="{C["white"]}" stroke-width="{1.6*s}" stroke-linecap="round"/>'
            '</g>')
    return ''.join(out)

def wing(tx, ty, rot=0, spread=False):
    """الجناح: شكل ورقة فيه خطوط أسود وأبيض (علامة الهدهد)."""
    clip = 'wclip%d' % (abs(int(tx * 10 + ty)) + (7 if spread else 0))
    shape = 'M0 0 C 18 -10 44 -6 58 10 C 44 22 18 26 0 16 C -4 10 -4 5 0 0Z'
    stripes = ''.join(f'<rect x="{14 + i*10}" y="-14" width="5" height="44" fill="{C["white"]}"/>' for i in range(5))
    return (f'<g transform="translate({tx} {ty}) rotate({rot})">'
            f'<clipPath id="{clip}"><path d="{shape}"/></clipPath>'
            f'<path d="{shape}" fill="{C["ink"]}"/>'
            f'<g clip-path="url(#{clip})">{stripes}</g>'
            f'<path d="{shape}" fill="none" stroke="{C["ink"]}" stroke-width="1.5"/>'
            '</g>')

def bird(eyes='open', beak_open=False, wings='fold', body_shift=0):
    """الجسم الأساسي، بيبص ناحية الشمال (اتجاه المحتوى في العربي)."""
    bx = body_shift
    parts = []
    parts.append(f'<ellipse cx="{84+bx}" cy="146" rx="38" ry="5.5" fill="{C["shadow"]}"/>')
    # الديل: أسود بشريط أبيض
    parts.append(f'<g transform="translate({118+bx} 104) rotate(28)"><path d="M0 0 L 30 -6 L 34 10 L 2 14Z" fill="{C["ink"]}"/>'
                 f'<path d="M18 -3.5 L 21 12" stroke="{C["white"]}" stroke-width="4"/></g>')
    # الرجلين
    parts.append(f'<path d="M{78+bx} 128 L {74+bx} 144 M{92+bx} 128 L {94+bx} 144" stroke="{C["leg"]}" stroke-width="3.4" stroke-linecap="round"/>'
                 f'<path d="M{68+bx} 144 h 12 M{89+bx} 144 h 12" stroke="{C["leg"]}" stroke-width="3" stroke-linecap="round"/>')
    # الجسم
    parts.append(f'<path d="M{50+bx} 98 C {50+bx} 70 {72+bx} 58 {92+bx} 62 C {116+bx} 66 {128+bx} 88 {122+bx} 108 C {116+bx} 126 {96+bx} 134 {78+bx} 130 C {60+bx} 126 {50+bx} 114 {50+bx} 98Z" fill="{C["body"]}"/>')
    parts.append(f'<path d="M{56+bx} 104 C {60+bx} 120 {74+bx} 128 {88+bx} 127 C {74+bx} 120 {66+bx} 108 {66+bx} 92 C {60+bx} 94 {56+bx} 98 {56+bx} 104Z" fill="{C["belly"]}"/>')
    if wings == 'fold':
        parts.append(wing(80 + bx, 88, 12))
    elif wings == 'up':
        # جناح واحد مرفوع لفوق من ورا الضهر (التاني مطوي) عشان الراس تفضل باينة
        parts.append(wing(98 + bx, 80, -52, True))
        parts.append(wing(80 + bx, 92, 8))
    # الراس
    hx, hy = 58 + bx, 58
    parts.append(crest(hx + 6, hy - 14, 1.0))
    parts.append(f'<circle cx="{hx}" cy="{hy}" r="20" fill="{C["body"]}"/>')
    parts.append(f'<path d="M{hx-14} {hy+10} C {hx-6} {hy+18} {hx+10} {hy+18} {hx+18} {hy+8}" stroke="{C["body2"]}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>')
    # المنقار الطويل المقوّس
    if beak_open:
        parts.append(f'<path d="M{hx-17} {hy+1} C {hx-30} {hy+2} {hx-40} {hy+6} {hx-48} {hy+12} C {hx-38} {hy+4} {hx-28} {hy-1} {hx-17} {hy-4}Z" fill="{C["beak"]}"/>'
                     f'<path d="M{hx-17} {hy+3} C {hx-28} {hy+8} {hx-36} {hy+14} {hx-42} {hy+20}" stroke="{C["beak"]}" stroke-width="2.6" fill="none" stroke-linecap="round"/>')
    else:
        parts.append(f'<path d="M{hx-17} {hy+2} C {hx-30} {hy+3} {hx-42} {hy+8} {hx-50} {hy+15} C {hx-40} {hy+5} {hx-28} {hy-2} {hx-17} {hy-3}Z" fill="{C["beak"]}"/>')
    # العين
    if eyes == 'open':
        parts.append(f'<circle cx="{hx-6}" cy="{hy-3}" r="5.2" fill="{C["ink"]}"/><circle cx="{hx-7.6}" cy="{hy-4.8}" r="1.8" fill="#fff"/>')
    elif eyes == 'closed':
        parts.append(f'<path d="M{hx-11} {hy-3} q 5 4 10 0" stroke="{C["ink"]}" stroke-width="2.4" fill="none" stroke-linecap="round"/>')
    elif eyes == 'happy':
        parts.append(f'<path d="M{hx-11} {hy-2} q 5 -6 10 0" stroke="{C["ink"]}" stroke-width="2.6" fill="none" stroke-linecap="round"/>')
    # خد وردي صغير
    parts.append(f'<ellipse cx="{hx+4}" cy="{hy+7}" rx="4.5" ry="2.6" fill="{C["seal"]}" opacity=".28"/>')
    return ''.join(parts)

def svg(body, title, vb='0 0 160 160'):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{title}">'
            f'<title>{title}</title>{body}</svg>\n')

def letter(x, y, rot=-10):
    return (f'<g transform="translate({x} {y}) rotate({rot})">'
            f'<rect x="-15" y="-10" width="30" height="21" rx="3" fill="{C["paper"]}" stroke="{C["paper2"]}" stroke-width="1.5"/>'
            f'<path d="M-15 -9 L 0 2 L 15 -9" fill="none" stroke="{C["paper2"]}" stroke-width="1.6" stroke-linejoin="round"/>'
            f'<circle cx="0" cy="2" r="4" fill="{C["seal"]}"/></g>')

def poses():
    P = {}
    P['hoopoe-letter'] = svg(bird(beak_open=True) + letter(14, 74, -18), 'هدهد وصلة شايل جواب')
    P['hoopoe-search'] = svg(bird() +
        f'<g transform="translate(20 92) rotate(-25)"><rect x="-3" y="10" width="6" height="22" rx="3" fill="{C["beak"]}"/>'
        f'<circle cx="0" cy="0" r="13" fill="{C["lens"]}" fill-opacity=".45" stroke="{C["beak"]}" stroke-width="4"/>'
        f'<path d="M-6 -4 q 3 -5 8 -5" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>',
        'هدهد وصلة بيدوّر')
    P['hoopoe-lost'] = svg(bird() +
        f'<g transform="translate(22 104) rotate(-8)"><path d="M-18 -14 L -6 -18 L 6 -14 L 18 -18 L 18 14 L 6 18 L -6 14 L -18 18Z" fill="{C["paper"]}" stroke="{C["paper2"]}" stroke-width="1.6" stroke-linejoin="round"/>'
        f'<path d="M-6 -18 V 14 M6 -14 V 18" stroke="{C["paper2"]}" stroke-width="1.4"/>'
        f'<path d="M-12 6 q 6 -12 12 -4 t 10 -6" stroke="{C["seal"]}" stroke-width="2" fill="none" stroke-dasharray="3 3"/></g>'
        f'<text x="118" y="40" font-family="Cairo, sans-serif" font-size="34" font-weight="900" fill="{C["teal"]}">؟</text>',
        'هدهد وصلة تايه')
    P['hoopoe-sleep'] = svg(bird(eyes='closed') +
        f'<g font-family="Cairo, sans-serif" font-weight="900" fill="{C["violet"]}"><text x="96" y="34" font-size="18">z</text><text x="110" y="22" font-size="13">z</text><text x="121" y="12" font-size="9">z</text></g>',
        'هدهد وصلة نايم')
    conf = ''.join(f'<rect x="{x}" y="{y}" width="6" height="10" rx="2" fill="{c}" transform="rotate({r} {x} {y})"/>'
                   for x, y, c, r in [(20, 30, C['gold'], 20), (132, 26, C['pink'], -25), (30, 120, C['teal'], 35), (140, 70, C['violet'], 10), (110, 14, C['teal'], -40), (12, 70, C['pink'], 60)])
    P['hoopoe-cheer'] = svg(conf + bird(eyes='happy', beak_open=True, wings='up'), 'هدهد وصلة فرحان')
    P['hoopoe-play'] = svg(bird(eyes='happy') +
        f'<g transform="translate(26 100) rotate(-12)"><rect x="-20" y="-11" width="40" height="22" rx="11" fill="#3B3F58"/>'
        f'<path d="M-11 -4 v 8 M-15 0 h 8" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>'
        f'<circle cx="9" cy="-2" r="2.6" fill="{C["gold"]}"/><circle cx="14" cy="3" r="2.6" fill="{C["pink"]}"/></g>',
        'هدهد وصلة بيلعب')
    # الراس بس (للتحميل والعلامات الصغيرة)
    head = bird().split('<circle cx="58" cy="58" r="20"')[0]
    hx, hy = 58, 58
    mark = (crest(hx + 6, hy - 14, 1.0) + f'<circle cx="{hx}" cy="{hy}" r="20" fill="{C["body"]}"/>'
            f'<path d="M{hx-17} {hy+2} C {hx-30} {hy+3} {hx-42} {hy+8} {hx-50} {hy+15} C {hx-40} {hy+5} {hx-28} {hy-2} {hx-17} {hy-3}Z" fill="{C["beak"]}"/>'
            f'<circle cx="{hx-6}" cy="{hy-3}" r="5.2" fill="{C["ink"]}"/><circle cx="{hx-7.6}" cy="{hy-4.8}" r="1.8" fill="#fff"/>'
            f'<ellipse cx="{hx+4}" cy="{hy+7}" rx="4.5" ry="2.6" fill="{C["seal"]}" opacity=".28"/>')
    P['hoopoe-mark'] = svg(mark, 'هدهد وصلة', vb='2 0 96 84')
    return P

def main():
    os.makedirs(OUT, exist_ok=True)
    for name, s in poses().items():
        p = os.path.join(OUT, name + '.svg')
        open(p, 'w', encoding='utf-8').write(s)
        print(name, len(s.encode()), 'bytes')

if __name__ == '__main__':
    main()
