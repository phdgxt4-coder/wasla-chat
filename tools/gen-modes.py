import re, os, sys, colorsys

SRC_DIR=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public')
FILES=['redesign.css','modern.css','chat-ui.css','gate.css','entry.css','publish.css','site-theme.css','intro.css','perf.css']

LIGHT=dict(bg='#f4f1ea',bg2='#faf8f3',card='#fffdf9',line='#e5ded2',field='#d8d1c5',av='#eee9df',ink='#192826',muted='#697873',faint='#87948d',gold='#b77b45',accent='#176f63',accent2='#2b8b79',accent_ink='#fffdf9',danger='#b84b4b')
DARK=dict(bg='#09111e',bg2='#0d1828',card='#121f33',line='#263952',field='#344a65',av='#20334e',ink='#edf3fa',muted='#a9b8ca',faint='#8396ad',gold='#e2bd75',accent='#52d9c4',accent2='#29bba8',accent_ink='#052b25',danger='#ff888f')
MODES={
 'gold':dict(bg='#0D0B07',bg2='#120F0A',card='#1A1610',line='#3A3120',field='#241E14',av='#2A2318',ink='#F6EBD0',muted='#B8A67E',faint='#8E7F5F',gold='#E8C86A',accent='#D4AF37',accent2='#B9962C',accent_ink='#1A1405',danger='#FF8A80',scheme='dark'),
 'ocean':dict(bg='#0A1A2F',bg2='#0E2038',card='#12294A',line='#1F3C66',field='#16345C',av='#183255',ink='#EAF3FF',muted='#9DB6D6',faint='#7C97B9',gold='#8FD0F5',accent='#38BDF8',accent2='#0EA5E9',accent_ink='#04202F',danger='#FF8A8A',scheme='dark'),
 'emerald':dict(bg='#F1F7F3',bg2='#F7FBF8',card='#FFFFFF',line='#D3E4DA',field='#DCEAE2',av='#E6F0EA',ink='#10231A',muted='#4C6358',faint='#546A5F',gold='#0F7B4F',accent='#0F7B4F',accent2='#0B6540',accent_ink='#FFFFFF',danger='#B3261E',scheme='light'),
 'rose':dict(bg='#FFF4F2',bg2='#FFF9F8',card='#FFFFFF',line='#F2D6D6',field='#F7E3E1',av='#FBE9E7',ink='#2B1618',muted='#7A5457',faint='#856063',gold='#D9485F',accent='#D9485F',accent2='#B93A4F',accent_ink='#FFFFFF',danger='#B3261E',scheme='light'),
}

def parse_hex(c):
    c=c.lstrip('#')
    if len(c)==3: c=''.join(ch*2 for ch in c)
    if len(c)==8: c=c[:6]
    return tuple(int(c[i:i+2],16) for i in (0,2,4))

def hexof(rgb): return '#%02X%02X%02X'%rgb

SRC=[]
for pal in (LIGHT,DARK):
    for k,v in pal.items():
        SRC.append((k,parse_hex(v)))

ROLES={
 'box-shadow': {'accent','accent2','gold','accent_ink','line','bg','danger'},
 'color': {'ink','muted','faint','accent','gold','accent_ink','danger','accent2'},
 'background': {'bg','bg2','card','field','av','line','accent','accent2','gold','accent_ink','danger','ink'},
 'background-color': {'bg','bg2','card','field','av','line','accent','accent2','gold','accent_ink','danger','ink'},
 'background-image': {'bg','bg2','card','field','av','line','accent','accent2','gold','accent_ink','danger','ink'},
 'border': {'line','field','card','accent','gold','danger','accent2'},
 'border-color': {'line','field','card','accent','gold','danger','accent2'},
 'border-top': {'line','field','card','accent','gold','danger','accent2'},
 'border-bottom': {'line','field','card','accent','gold','danger','accent2'},
 'border-inline': {'line','field','card','accent','gold','danger','accent2'},
 'outline': {'line','accent','gold','danger'},
 'outline-color': {'line','accent','gold','danger'},
 'fill': {'ink','muted','faint','accent','gold','danger'},
 'stroke': {'ink','muted','faint','accent','gold','danger'},
}
def nearest(rgb, prop=''):
    allow=ROLES.get(prop) or ROLES.get(prop.split('-')[0])
    best=None;bd=1e18
    for k,c in SRC:
        if allow and k not in allow: continue
        d=sum((a-b)**2 for a,b in zip(rgb,c))
        if d<bd: bd=d;best=k
    return best,bd

COLOR_RE=re.compile(r'#[0-9a-fA-F]{3,8}\b|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+\s*)?\)')

def split_rgba(v):
    v=v.strip()
    if v.startswith('#'): return parse_hex(v),1.0,v
    m=re.match(r'rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)',v)
    if not m: return None
    r,g,b=[int(float(x)) for x in m.groups()[:3]]
    a=float(m.group(4)) if m.group(4) is not None else 1.0
    return (r,g,b),a,v

def remap(v,prop,mode):
    parsed=split_rgba(v)
    if not parsed: return v
    rgb,a,raw=parsed
    if a==0: return v
    if rgb==(0,0,0): return v                      # keep pure black (media, shadows)
    if max(rgb)<18 and a<1: return v               # faint black shadows
    tok,dist=nearest(rgb,prop)
    if dist>32000 and a<1: return v                # far-away translucent decoration, leave it
    tgt=MODES[mode].get(tok)
    if not tgt: return v
    t=parse_hex(tgt)
    if prop=='color' and tok=='card': t=parse_hex(MODES[mode]['ink'])
    if a>=0.999: return hexof(t)
    return 'rgba(%d, %d, %d, %s)'%(t[0],t[1],t[2],('%.2f'%a).rstrip('0').rstrip('.'))

RULE_RE=re.compile(r'([^{}]+)\{([^{}]*)\}',re.S)

def rules_with_colors(path):
    s=open(path,encoding='utf-8',errors='replace').read()
    out=[]
    # strip comments
    s=re.sub(r'/\*.*?\*/','',s,flags=re.S)
    for m in RULE_RE.finditer(s):
        sel=m.group(1).strip().split('}')[-1].strip()
        body=m.group(2)
        if not COLOR_RE.search(body): continue
        if sel.startswith('@') or sel=='' : continue
        decls=[]
        for d in body.split(';'):
            if ':' not in d: continue
            prop,val=d.split(':',1)
            prop=prop.strip(); val=val.strip()
            if not COLOR_RE.search(val): continue
            if prop.startswith('filter'):
                continue
            if prop.startswith('text-shadow'):
                continue
            decls.append((prop,val))
        if decls: out.append((sel,decls))
    return out

def scope_sel(sel,mode):
    """Scopes every selector in the list to the mode. A leading `html` is replaced, not prefixed:
    `html body .x` must become `html[data-theme="gold"] body .x`, because `html[...] html body .x`
    matches nothing (html can never be inside html) and the old palette survived through it."""
    out=[]
    for part in [x.strip() for x in sel.split(',') if x.strip()]:
        if MODES[mode]['scheme']=='dark' and 'data-theme="light"' in part: continue
        if MODES[mode]['scheme']!='dark' and 'data-theme="dark"' in part: continue
        p2=re.sub(r'html\[data-theme(="(dark|light)")?\]', 'html[data-theme="%s"]'%mode, part)
        if 'html[data-theme' in p2:
            out.append(p2); continue
        if re.match(r'^html(?![\w-])', p2):
            out.append('html[data-theme="%s"]'%mode + p2[4:])
        else:
            out.append('html[data-theme="%s"] %s'%(mode,p2))
    return ','.join(out)

def gen():
    """v2 (المرحلة A): الملفات الأساسية بقت بتستعمل متغيرات --t-* (tools/tokenize-css.py) وقيم الثيمات
    في public/tokens.css (tools/theme-tokens.py)، فمفيش داعي ننسخ كل قاعدة لكل ثيم بألوان ثابتة.
    الملف ده بقى فيه الملحق بس: قواعد التلوين اللي الأساس مايعرفهاش للثيمات الملونة."""
    COLORED = ('gold','ocean','emerald','rose')
    parts=['/* أوضاع الألوان: ملحق للثيمات الملونة. ملف مولّد من tools/gen-modes.py — مفيش تعديل يدوي. */\n']
    # توكنز modern.css (الزجاج والخطوط) من قيم الثيم الحالي
    parts.append('html[data-scheme="dark"]{--m-line:var(--t-line);--m-glass:rgba(var(--t-bg-rgb), .82);--m-track:var(--t-av);'
                 '--m-accent-soft:rgba(var(--t-accent-rgb), .13);--m-accent-line:rgba(var(--t-accent-rgb), .34);'
                 '--m-surface:linear-gradient(180deg,var(--t-card),var(--t-bg2));--m-card:linear-gradient(180deg,var(--t-card),var(--t-bg2))}\n')
    P='html:is(%s) body ' % ','.join('[data-theme="%s"]'%m for m in COLORED)
    ai='var(--t-on-accent)'; ai_rgb='var(--t-on-accent-rgb)'
    parts.append(
      P+'.row.mine .bubble,'+P+'#chatCol .mine .bubble,'+P+'#grpMsgs .mine .bubble{background:var(--t-accent)!important;border:1px solid var(--t-accent)!important;color:%s!important}\n'%ai
      + P+'.row.mine .bubble .txt,'+P+'.row.mine .bubble .meta,'+P+'.row.mine .bubble .msg-acts{color:%s!important}\n'%ai
      + P+'.row.mine .bubble .meta,'+P+'.row.mine .bubble .meta .time{color:rgba(%s, .86)!important}\n'%ai_rgb
      + P+'.row.mine .bubble .tick,'+P+'.row.mine .bubble .like,'+P+'.row.mine .bubble .like .n{color:rgba(%s, .5)!important}\n'%ai_rgb
      # علامات الرسالة على فقاعة «بتاعتي»: الفقاعة بلون الأكسنت، فأي علامة بلون الأكسنت عليها بتختفي.
      + P+'.row.mine .bubble .tick.sent,'+P+'.row.mine .bubble .tick.pending{color:rgba(%s, .78)!important}\n'%ai_rgb
      + P+'.row.mine .bubble .tick.fail{color:var(--t-danger)!important}\n'
      + P+'.row.theirs .bubble,'+P+'#chatCol .row.theirs .bubble,'+P+'#grpMsgs .row.theirs .bubble{background:var(--t-card)!important;border:1px solid var(--t-line)!important;color:var(--t-ink)!important}\n'
      + P+'.row.theirs .bubble .txt{color:var(--t-ink)!important}\n'
      + P+'.row.theirs .bubble .meta{color:var(--t-muted)!important}\n'
      # أزرار البروفايل: كانت بتاخد لون الأكسنت كنص على خلفية الصفحة (تباين 1.07 في الذهبي).
      + P+'#paneMe .prof-actions .mini,'+P+'#profHost .prof-actions .mini{background:var(--t-accent)!important;color:%s!important;border:1px solid var(--t-accent)!important}\n'%ai
      + P+'#paneMe .prof-actions .mini.ghost,'+P+'#profHost .prof-actions .mini.ghost{background:var(--t-card)!important;color:var(--t-ink)!important;border:1px solid var(--t-line)!important}\n'
      + P+'#paneMe .prof-actions label,'+P+'#profHost .prof-actions label{background:var(--t-card)!important;color:var(--t-ink)!important;border:1px solid var(--t-line)!important}\n'
      # زر «أضف قصة» كان نصه أبيض على خلفية بيضاء في الاستكشاف
      + P+'#paneFeed .story.add b,'+P+'#paneFeed .story.add small,'+P+'#paneFeed .story b{color:var(--t-ink)!important}\n')
    # أسماء المرسلين في الجروبات: 6 درجات من نفس هيو الأكسنت، مقروءة على الخلفية الداكنة.
    def name_ramp(hexv):
        h = hexv.lstrip('#')
        r,g,b = (int(h[i:i+2],16)/255 for i in (0,2,4))
        hh,ll,ss = colorsys.rgb_to_hls(r,g,b)
        out=[]
        for off in (0, 16, -16, 32, -32, 8):
            nh=(hh + off/360.0) % 1.0
            rr,gg,bb = colorsys.hls_to_rgb(nh, max(ll, 0.66), ss * 0.92)
            out.append('#%02X%02X%02X' % (round(rr*255), round(gg*255), round(bb*255)))
        return out
    for mode in COLORED:
        ramp=name_ramp({'gold':'#D4AF37','ocean':'#38BDF8','emerald':'#34D399','rose':'#F472B6'}[mode])  # أكسنت الجدول المعتمد
        parts.append('html[data-theme="%s"]{%s}\n' % (mode, ';'.join('--grp-name-%d:%s'%(i,c) for i,c in enumerate(ramp))))
    open(os.path.join(SRC_DIR,'modes.css'),'w',encoding='utf-8').write(''.join(parts))
    print('modes.css bytes', os.path.getsize(os.path.join(SRC_DIR,'modes.css')))

gen()
