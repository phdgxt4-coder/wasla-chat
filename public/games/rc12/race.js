// RC 1/2 — سباق عربيات أركيد جوّه شاشة الألعاب بتاعة وصلة.
// WebGL خام من غير أي مكتبة خارجية: التراك والخطوط والكربات بيتجمّعوا في بافر واحد،
// والعربيات بافرات صغيرة بتتحرك كل فريم. يعني ٣ draw calls في السباق.
(function () {
  'use strict';
  if (window.WaslaRace) return;

  // نص اللعبة بيتبع لغة التطبيق نفسها (عربي افتراضي، وإنجليزي لو الشخص غيّرها).
  const TXT = {
    ar: {
      title: 'RC 1/2', sub: 'سباق عربيات', solo: 'تجربة فردية', online: 'العب مع صاحبك',
      hint: 'بنزين وفرامل على اليمين، والدركسيون على الشمال',
      turn: 'قلّب الموبايل بالعرض عشان تلعب',
      noGL: 'المتصفح ده مش بيدعم WebGL، جرّب متصفح تاني.',
      lap: 'لفة', of: 'من', best: 'أحسن لفة', kmh: 'كم/س', go: 'يلا!', over: 'خلص السباق',
      total: 'الوقت الكلي', again: 'سباق تاني', menu: 'القائمة', back: 'رجوع',
      gas: 'بنزين', brake: 'فرامل', left: 'شمال', right: 'يمين',
      online: 'العب مع صاحبك', create: 'اعمل غرفة', joinBtn: 'انضم', codePh: 'كود الغرفة',
      waiting: 'ده كود الغرفة — قوله لصاحبك ومستني يدخل', joining: 'بندخل الغرفة...',
      noRoom: 'الكود مش موجود، راجع الأربع حروف', roomFull: 'الغرفة فيها اتنين خلاص',
      ownRoom: 'ده الكود بتاعك، ابعت لصاحبك يدخل بيه', netLost: 'الاتصال قطع',
      peerLeft: 'خصمك خرج من الغرفة', youDone: 'خلصت — مستني الخصم', pos: 'المركز',
      peerWord: 'الخصم', rematch: 'سباق تاني', netErr: 'حصلت مشكلة، جرّب تاني', code: 'الكود',
    },
    en: {
      title: 'RC 1/2', sub: 'Car racing', solo: 'Time trial', online: 'Race a friend',
      hint: 'Gas and brake on the right, steering on the left',
      turn: 'Turn the phone sideways to play',
      noGL: 'This browser has no WebGL. Try another browser.',
      lap: 'Lap', of: 'of', best: 'Best lap', kmh: 'km/h', go: 'GO!', over: 'Race finished',
      total: 'Total', again: 'Race again', menu: 'Menu', back: 'Back',
      gas: 'Gas', brake: 'Brake', left: 'Left', right: 'Right',
      online: 'Race a friend', create: 'Create a room', joinBtn: 'Join', codePh: 'Room code',
      waiting: 'This is the room code — send it to your friend, waiting for them', joining: 'Joining...',
      noRoom: 'No room with that code', roomFull: 'That room already has two players',
      ownRoom: 'That is your own code, send it to your friend', netLost: 'Connection lost',
      peerLeft: 'Your opponent left the room', youDone: 'Finished — waiting for your opponent', pos: 'Place',
      peerWord: 'Opponent', rematch: 'Race again', netErr: 'Something went wrong, try again', code: 'Code',
    },
  };
  let T = TXT.ar;
  function syncLang() {
    const code = (window.WaslaLang && window.WaslaLang.current && window.WaslaLang.current()) || 'ar';
    T = TXT[code] || TXT.ar;
  }
  const DEG = Math.PI / 180;
  // كل حاجة اللعبة محتاجاها جوه فولدر واحد (rc12): الكود والـREADME.
  const BASE = (function () {
    try {
      const s = document.currentScript || document.querySelector('script[src*="rc12/race.js"]');
      if (s && s.src) return s.src.replace(/race\.js.*$/, '');
    } catch (e) { /* ignore */ }
    return '/games/rc12/';
  })();

  // ---------- رياضيات صغيرة ----------
  function mat4() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
  function perspective(out, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    out[0]=f/aspect; out[1]=0; out[2]=0; out[3]=0;
    out[4]=0; out[5]=f; out[6]=0; out[7]=0;
    out[8]=0; out[9]=0; out[10]=(far+near)*nf; out[11]=-1;
    out[12]=0; out[13]=0; out[14]=2*far*near*nf; out[15]=0;
    return out;
  }
  function lookAt(out, eye, center, up) {
    let zx=eye[0]-center[0], zy=eye[1]-center[1], zz=eye[2]-center[2];
    let l=Math.hypot(zx,zy,zz)||1; zx/=l; zy/=l; zz/=l;
    let xx=up[1]*zz-up[2]*zy, xy=up[2]*zx-up[0]*zz, xz=up[0]*zy-up[1]*zx;
    l=Math.hypot(xx,xy,xz)||1; xx/=l; xy/=l; xz/=l;
    const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
    out[0]=xx; out[1]=yx; out[2]=zx; out[3]=0;
    out[4]=xy; out[5]=yy; out[6]=zy; out[7]=0;
    out[8]=xz; out[9]=yz; out[10]=zz; out[11]=0;
    out[12]=-(xx*eye[0]+xy*eye[1]+xz*eye[2]);
    out[13]=-(yx*eye[0]+yy*eye[1]+yz*eye[2]);
    out[14]=-(zx*eye[0]+zy*eye[1]+zz*eye[2]);
    out[15]=1;
    return out;
  }
  function mul(out, a, b) {
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      out[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    }
    return out;
  }
  function model(out, tx, ty, tz, ry, s) {
    const c=Math.cos(ry||0), sn=Math.sin(ry||0), k=s==null?1:s;
    out[0]=c*k; out[1]=0; out[2]=-sn*k; out[3]=0;
    out[4]=0; out[5]=k; out[6]=0; out[7]=0;
    out[8]=sn*k; out[9]=0; out[10]=c*k; out[11]=0;
    out[12]=tx; out[13]=ty; out[14]=tz; out[15]=1;
    return out;
  }
  function clamp(v,a,b){ return v<a?a:v>b?b:v; }
  function lerp(a,b,t){ return a+(b-a)*t; }

  // ---------- بناء الأشكال ----------
  function Builder() { this.p = []; this.n = []; this.c = []; }
  Builder.prototype.tri = function (a, b, c, col) {
    const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
    const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    let nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
    const l=Math.hypot(nx,ny,nz)||1; nx/=l; ny/=l; nz/=l;
    for (const v of [a,b,c]) { this.p.push(v[0],v[1],v[2]); this.n.push(nx,ny,nz); this.c.push(col[0],col[1],col[2]); }
  };
  Builder.prototype.quad = function (a, b, c, d, col) { this.tri(a,b,c,col); this.tri(a,c,d,col); };
  Builder.prototype.box = function (cx, cy, cz, sx, sy, sz, col) {
    const x0=cx-sx/2, x1=cx+sx/2, y0=cy-sy/2, y1=cy+sy/2, z0=cz-sz/2, z1=cz+sz/2;
    const v=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]];
    const f=[[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[4,5,1,0],[3,2,6,7]];
    for (const q of f) this.quad(v[q[0]],v[q[1]],v[q[2]],v[q[3]],col);
  };
  Builder.prototype.cyl = function (cx, cy, cz, r, h, seg, col) {
    for (let i=0;i<seg;i++) {
      const a0=i/seg*Math.PI*2, a1=(i+1)/seg*Math.PI*2;
      const p0=[cx+Math.cos(a0)*r, cy, cz+Math.sin(a0)*r], p1=[cx+Math.cos(a1)*r, cy, cz+Math.sin(a1)*r];
      const q0=[cx+Math.cos(a0)*r, cy+h, cz+Math.sin(a0)*r], q1=[cx+Math.cos(a1)*r, cy+h, cz+Math.sin(a1)*r];
      this.quad(p0,p1,q1,q0,col);
      this.tri([cx,cy+h,cz], q0, q1, col);
    }
  };
  Builder.prototype.plane = function (x0, z0, x1, z1, y, col) { this.quad([x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1],col); };

  // ---------- WebGL ----------
  const VS = 'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;uniform mat4 uM;uniform mat4 uVP;varying vec3 vN;varying vec3 vC;varying vec3 vW;void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;vN=mat3(uM)*aN;vC=aC;gl_Position=uVP*w;}';
  const FS = 'precision mediump float;varying vec3 vN;varying vec3 vC;varying vec3 vW;uniform vec3 uEye;uniform vec3 uFog;void main(){vec3 n=normalize(vN);vec3 L=normalize(vec3(-0.38,0.88,0.3));float d=max(dot(n,L),0.0);vec3 col=vC*(0.52+d*0.68);float f=clamp((length(uEye-vW)-70.0)/90.0,0.0,1.0);col=mix(col,uFog,f*0.9);gl_FragColor=vec4(col,1.0);}';
  const SKY_VS = 'attribute vec2 aP;varying float vY;void main(){vY=aP.y*0.5+0.5;gl_Position=vec4(aP,0.999,1.0);}';
  const SKY_FS = 'precision mediump float;varying float vY;uniform vec3 uTop;uniform vec3 uBot;void main(){gl_FragColor=vec4(mix(uBot,uTop,clamp(vY*1.35,0.0,1.0)),1.0);}';
  function compile(gl, type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function makeProgram(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    return p;
  }
  function makeSky(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, SKY_VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, SKY_FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('sky link: ' + gl.getProgramInfoLog(p));
    return p;
  }
  function upload(gl, b) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.p.concat(b.n, b.c)), gl.STATIC_DRAW);
    return { buf, count: b.p.length / 3 };
  }

  // ---------- التراك ----------
  // حلبة مقفولة: نقاط تحكم بيمرّ عليها Catmull-Rom، والعرض ١٦ متر.
  const CTRL = [
    [0, 0], [62, -6], [108, -34], [128, -82], [110, -128], [64, -146], [22, -128],
    [-14, -148], [-62, -162], [-108, -142], [-130, -96], [-118, -46], [-74, -16], [-34, 2],
  ];
  const HALF_W = 8;          // نص عرض الأسفلت
  const SEG_PER = 16;        // عدد العينات بين كل نقطتي تحكم
  const LAPS = 3;

  function buildTrack() {
    const pts = [], n = CTRL.length;
    for (let i = 0; i < n; i++) {
      const p0 = CTRL[(i - 1 + n) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
      for (let j = 0; j < SEG_PER; j++) {
        const t = j / SEG_PER, t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        pts.push([x, z]);
      }
    }
    const m = pts.length;
    const tan = [], cum = [0];
    for (let i = 0; i < m; i++) {
      const a = pts[(i - 1 + m) % m], b = pts[(i + 1) % m];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const L = Math.hypot(tx, tz) || 1;
      tan.push([tx / L, tz / L]);
    }
    for (let i = 1; i <= m; i++) {
      const a = pts[i - 1], b = pts[i % m];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    return { pts, tan, cum, m, len: cum[m], half: HALF_W };
  }

  // جانب التراك عند العينة i: (+1 يعني ناحية الشمال، -1 يمين)
  function side(tr, i, off) {
    const p = tr.pts[i], t = tr.tan[i];
    return [p[0] + t[1] * off, p[1] - t[0] * off];
  }

  const C_GRASS = [0.20, 0.42, 0.24];
  const C_GRASS2 = [0.18, 0.39, 0.22];
  const C_ROAD = [0.235, 0.245, 0.265];
  const C_ROAD2 = [0.215, 0.225, 0.245];
  const C_LINE = [0.88, 0.90, 0.93];
  const C_KERB = [0.72, 0.20, 0.18];

  function buildWorld(tr) {
    const b = new Builder();
    // الأرض: شوية مستطيلات كبيرة بلونين عشان تبان الحركة
    b.plane(-520, -520, 520, 520, -0.06, C_GRASS);
    for (let i = 0; i < tr.m; i += 2) {
      const p = tr.pts[i];
      if ((i / 2) % 2) continue;
      b.plane(p[0] - 30, p[1] - 30, p[0] + 30, p[1] + 30, -0.05, C_GRASS2);
    }
    const h = tr.half;
    for (let i = 0; i < tr.m; i++) {
      const j = (i + 1) % tr.m;
      const L0 = side(tr, i, h), R0 = side(tr, i, -h);
      const L1 = side(tr, j, h), R1 = side(tr, j, -h);
      // الأسفلت
      b.quad([L0[0], 0.01, L0[1]], [R0[0], 0.01, R0[1]], [R1[0], 0.01, R1[1]], [L1[0], 0.01, L1[1]], (i % 8 < 4) ? C_ROAD : C_ROAD2);
      // خطوط البياض على الحدين
      const lw = 0.36;
      const a0 = side(tr, i, h - 0.08), a1 = side(tr, j, h - 0.08), a2 = side(tr, j, h - 0.08 - lw), a3 = side(tr, i, h - 0.08 - lw);
      b.quad([a0[0], 0.03, a0[1]], [a1[0], 0.03, a1[1]], [a2[0], 0.03, a2[1]], [a3[0], 0.03, a3[1]], C_LINE);
      const b0 = side(tr, i, -h + 0.08), b1 = side(tr, j, -h + 0.08), b2 = side(tr, j, -h + 0.08 + lw), b3 = side(tr, i, -h + 0.08 + lw);
      b.quad([b0[0], 0.03, b0[1]], [b1[0], 0.03, b1[1]], [b2[0], 0.03, b2[1]], [b3[0], 0.03, b3[1]], C_LINE);
      // خط أبيض متقطّع في نص التراك (كل ١٢ متر)
      if (i % 8 === 0) {
        const j2 = (i + 3) % tr.m;
        const m0 = side(tr, i, 0.14), m1 = side(tr, i, -0.14), m2 = side(tr, j2, -0.14), m3 = side(tr, j2, 0.14);
        b.quad([m0[0], 0.025, m0[1]], [m3[0], 0.025, m3[1]], [m2[0], 0.025, m2[1]], [m1[0], 0.025, m1[1]], C_LINE);
      }
      // الكرب الأحمر/الأبيض بره الخط
      const kerbCol = (i % 6 < 3) ? C_KERB : C_LINE;
      const c0 = side(tr, i, h + 0.7), c1 = side(tr, j, h + 0.7), c2 = side(tr, j, h), c3 = side(tr, i, h);
      b.quad([c0[0], 0.015, c0[1]], [c1[0], 0.015, c1[1]], [c2[0], 0.015, c2[1]], [c3[0], 0.015, c3[1]], kerbCol);
      const d0 = side(tr, i, -h - 0.7), d1 = side(tr, j, -h - 0.7), d2 = side(tr, j, -h), d3 = side(tr, i, -h);
      b.quad([d0[0], 0.015, d0[1]], [d1[0], 0.015, d1[1]], [d2[0], 0.015, d2[1]], [d3[0], 0.015, d3[1]], kerbCol);
    }
    // خط البداية/النهاية: شطرنج عبر الأسفلت عند العينة صفر
    const cells = 12;
    for (let k = 0; k < cells; k++) {
      const o0 = -h + (2 * h) * (k / cells), o1 = -h + (2 * h) * ((k + 1) / cells);
      const e0 = side(tr, 0, o0), e1 = side(tr, 0, o1);
      const f0 = side(tr, 1, o0), f1 = side(tr, 1, o1);
      const col = (k % 2) ? [0.93, 0.94, 0.96] : [0.09, 0.10, 0.12];
      b.quad([e0[0], 0.04, e0[1]], [e1[0], 0.04, e1[1]], [f1[0], 0.04, f1[1]], [f0[0], 0.04, f0[1]], col);
    }
    return b;
  }

  // عربية واحدة: بودي + كابينة + ٤ عجل + جناح
  function buildCar(bodyCol) {
    const b = new Builder();
    const glass = [0.10, 0.14, 0.20];
    const dark = [0.07, 0.07, 0.08];
    const tyre = [0.10, 0.10, 0.11];
    b.box(0, 0.55, 0, 1.92, 0.5, 4.2, bodyCol);          // البودي
    b.box(0, 0.78, -0.15, 1.55, 0.42, 1.85, glass);      // الكابينة
    b.box(0, 0.52, 2.05, 1.85, 0.26, 0.3, dark);         // المقدمة
    b.box(0, 0.95, 1.9, 1.8, 0.09, 0.34, bodyCol);       // جناح أمامي
    b.box(0, 1.06, -1.95, 1.78, 0.09, 0.36, bodyCol);    // جناح خلفي
    b.box(-0.72, 0.86, -1.95, 0.1, 0.34, 0.1, dark);
    b.box(0.72, 0.86, -1.95, 0.1, 0.34, 0.1, dark);
    for (const sx of [-1, 1]) for (const sz of [-1.32, 1.32]) {
      b.box(sx * 0.98, 0.36, sz, 0.34, 0.62, 0.66, tyre);
    }
    b.box(0, 0.62, -2.08, 0.9, 0.16, 0.1, [0.75, 0.14, 0.12]); // النور الخلفي
    b.plane(-1.15, -2.4, 1.15, 2.4, 0.02, [0.12, 0.14, 0.12]);  // ظل تحت العربية
    return b;
  }

  // ---------- الحالة ----------
  function newCar(x, z, h, col, isYou) {
    return { x, z, h, v: 0, steer: 0, lat: 0, off: false, prog: 0, prevS: 0, lap: 0,
      best: 0, lapStart: 0, finished: false, time: 0, col, isYou: !!isYou, mesh: null, bob: 0 };
  }
  function startState(mode) {
    const st = { mode: mode || 'solo', menu: false, count: 3.4, running: false, over: false,
      time: 0, laps: LAPS, cars: [], you: null, peer: null, result: null, msg: '' };
    const p0 = tr.pts[0], t0 = tr.tan[0];
    const head = Math.atan2(t0[0], t0[1]);
    // العربية بتقف على خط البداية، شوية ورا الخط عشان أول لفة تتحسب صح
    const back = side(tr, tr.m - 2, 0);
    st.you = newCar(back[0], back[1], head, [0.85, 0.22, 0.18], true);
    st.cars = [st.you];
    return st;
  }

  // ---------- فيزيا العربية ----------
  const MAX_ON = 46, MAX_OFF = 17;
  function stepCar(c, inp, dt) {
    const gas = clamp(inp.gas || 0, 0, 1);
    const brake = clamp(inp.brake || 0, 0, 1);
    const steerIn = clamp(inp.steer || 0, -1, 1);
    c.steer += clamp(steerIn - c.steer, -dt * 7, dt * 7);
    const onRoad = !c.off;
    const maxV = onRoad ? MAX_ON : MAX_OFF;
    let v = c.v;
    if (gas > 0) v += (onRoad ? 15.5 : 6.5) * gas * dt * (v < 0 ? 2.4 : 1);
    if (brake > 0) {
      if (v > 0.4) v -= 30 * brake * dt;
      else v = Math.max(-9, v - 9 * brake * dt);
    }
    // مقاومة الهوا والدحرجة
    const drag = 0.0019 * v * Math.abs(v) + (onRoad ? 0.75 : 4.2);
    if (v > 0) v = Math.max(0, v - drag * dt);
    else if (v < 0) v = Math.min(0, v + drag * dt);
    if (v > maxV) v -= (v - maxV) * dt * 3.2;
    // الدوران: أسرع مع السرعة لحد معيّن، وأقل على السرعات العالية
    const grip = onRoad ? 1 : 0.55;
    const sp = Math.abs(v);
    const yaw = c.steer * 2.05 * grip * Math.min(1, sp / 5.5) * (1 - 0.42 * Math.min(1, sp / maxV)) * (v < 0 ? -1 : 1);
    c.h += yaw * dt;
    c.v = v;
    c.x += Math.sin(c.h) * v * dt;
    c.z += Math.cos(c.h) * v * dt;
  }

  // أقرب نقطة على خط منتصف التراك
  function nearest(x, z) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < tr.m; i++) {
      const p = tr.pts[i];
      const dx = x - p[0], dz = z - p[1];
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; bi = i; }
    }
    return { i: bi, d: Math.sqrt(bd), s: tr.cum[bi] };
  }
  // المسافة الجانبية عن منتصف التراك (بإشارة)
  function lateral(i, x, z) {
    const p = tr.pts[i], t = tr.tan[i];
    return (x - p[0]) * t[1] - (z - p[1]) * t[0];
  }

  function updateTrackInfo(c) {
    const n = nearest(c.x, c.z);
    c.lat = Math.abs(lateral(n.i, c.x, c.z));
    c.off = c.lat > tr.half + 0.4;
    const s = n.s;
    if (c.prevS > tr.len * 0.7 && s < tr.len * 0.3) { c.lap++; onLap(c); }
    else if (c.prevS < tr.len * 0.3 && s > tr.len * 0.7) c.lap = Math.max(0, c.lap - 1);
    c.prevS = s;
    c.prog = c.lap * tr.len + s;
    // بره التراك بكتير: رجّعه على الأسفلت
    if (c.lat > tr.half + 26) {
      const p = tr.pts[n.i], t = tr.tan[n.i];
      c.x = p[0]; c.z = p[1]; c.h = Math.atan2(t[0], t[1]); c.v = 0;
      c.prevS = s;
    }
  }
  function onLap(c) {
    if (!st || !c.isYou) return;
    const t = st.time;
    const lapTime = t - c.lapStart;
    if (lapTime > 1 && (c.best === 0 || lapTime < c.best)) c.best = lapTime;
    c.lapStart = t;
    if (c.lap >= st.laps) {
      c.finished = true;
      c.time = t;
      if (st.mode === 'online') {
        st.youDone = true;
        netSend({ type: 'race_finish', time: Math.round(t * 100) / 100 });
        const hint = el && el.querySelector('#rcHint');
        if (hint) { hint.classList.remove('hidden'); hint.textContent = T.youDone; }
      } else {
        st.over = true;
        st.running = false;
        st.result = { total: t, best: c.best };
      }
    }
  }

  // ---------- الإدخال ----------
  const keys = {};
  let touch = { gas: 0, brake: 0, steer: 0 };
  let manual = null; // للاختبار: override
  function readInput() {
    if (manual) return manual;
    if (st && st.youDone) return { gas: 0, brake: 0, steer: 0 };
    const kGas = (keys.arrowup || keys.w) ? 1 : 0;
    const kBrake = (keys.arrowdown || keys.s || keys[' ']) ? 1 : 0;
    const kSteer = ((keys.arrowright || keys.d) ? 1 : 0) - ((keys.arrowleft || keys.a) ? 1 : 0);
    return { gas: Math.max(kGas, touch.gas), brake: Math.max(kBrake, touch.brake), steer: clamp(kSteer + touch.steer, -1, 1) };
  }
  function onKey(e) {
    const k = String(e.key || '').toLowerCase();
    if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
    keys[k] = e.type === 'keydown';
    if (k === 'r' && e.type === 'keydown' && st && st.over) startRace(st.mode);
  }

  // ---------- الشكل على الشاشة ----------
  const CSS = '#rcOverlay{position:fixed;inset:0;z-index:70;background:#0a1119;display:flex;flex-direction:column;touch-action:none;overscroll-behavior:none;-webkit-user-select:none;user-select:none;font-family:inherit}'
    + '#rcOverlay.hidden{display:none}'
    + '#rcStage{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);transform-origin:center center;overflow:hidden;background:#0a1119}'
    + '#rcCanvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}'
    + '.rc-hud{position:absolute;z-index:2;left:0;right:0;top:0;display:flex;align-items:flex-start;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 12px 0;direction:ltr}'
    + '.rc-back{width:40px;height:40px;flex:none;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(8,14,22,.6);color:#f3e7c8;font-size:20px;line-height:1;display:grid;place-items:center;backdrop-filter:blur(6px)}'
    + '.rc-info{display:flex;align-items:center;gap:10px;background:rgba(8,14,22,.58);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:7px 11px;color:#e8eef6;font-size:13px;font-variant-numeric:tabular-nums;backdrop-filter:blur(6px)}'
    + '.rc-info b{font-size:15px;color:#ffe9a8}'
    + '.rc-info .rc-best{color:#9fe0a8}'
    + '.rc-speed{margin-left:auto;display:flex;align-items:baseline;gap:4px;background:rgba(8,14,22,.58);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:6px 11px;color:#e8eef6;font-variant-numeric:tabular-nums;backdrop-filter:blur(6px)}'
    + '.rc-speed b{font-size:20px;line-height:1}'
    + '.rc-speed span{font-size:11px;opacity:.7}'
    + '.rc-count{position:absolute;inset:0;z-index:3;display:grid;place-items:center;pointer-events:none;font-size:76px;font-weight:900;color:#ffe9a8;text-shadow:0 8px 30px rgba(0,0,0,.75)}'
    + '.rc-count.hidden{display:none}'
    + '.rc-rot{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;pointer-events:none;background:rgba(5,9,14,.66);color:#f3e7c8;font-weight:800;font-size:19px;line-height:1.8;text-align:center;padding:28px}'
    + '.rc-rot i{display:block;font-style:normal;font-size:34px;margin-bottom:6px;transform:rotate(90deg)}'
    + '.rc-turn{position:absolute;z-index:5;left:50%;top:calc(58px + env(safe-area-inset-top));transform:translateX(-50%);background:rgba(8,14,22,.9);border:1px solid rgba(231,199,102,.45);color:#f3e7c8;font-size:13px;font-weight:700;padding:8px 14px;border-radius:12px;white-space:nowrap}'
    + '.rc-turn.hidden{display:none}'
    + '.rc-foot{position:absolute;z-index:2;left:0;right:0;bottom:0;display:flex;align-items:flex-end;justify-content:space-between;padding:0 16px calc(16px + env(safe-area-inset-bottom));gap:12px;direction:ltr;pointer-events:none}'
    + '.rc-steer,.rc-pedals{display:flex;align-items:flex-end;gap:12px;pointer-events:auto}'
    + '.rc-btn{border:1px solid rgba(255,255,255,.18);border-radius:50%;background:rgba(14,22,32,.72);color:#e8eef6;font-family:inherit;font-weight:900;font-size:22px;display:grid;place-items:center;touch-action:none;backdrop-filter:blur(6px);box-shadow:0 8px 22px rgba(0,0,0,.4)}'
    + '.rc-btn:active,.rc-btn.on{transform:scale(.96);background:rgba(231,199,102,.85);color:#20180a}'
    + '.rc-left,.rc-right{width:74px;height:74px}'
    + '.rc-gas{width:92px;height:92px;font-size:14px;background:radial-gradient(circle at 50% 32%,rgba(120,220,140,.9),rgba(38,120,66,.85));color:#06140a;border-color:rgba(150,240,170,.5)}'
    + '.rc-brake{width:64px;height:64px;font-size:12px;background:radial-gradient(circle at 50% 32%,rgba(240,150,140,.85),rgba(130,40,34,.85));color:#1a0605;border-color:rgba(240,170,160,.45)}'
    + '.rc-hint{position:absolute;z-index:2;left:0;right:0;bottom:calc(122px + env(safe-area-inset-bottom));text-align:center;color:#9fb0c2;font-size:12px;padding:0 20px;pointer-events:none}'
    + '.rc-menu{position:absolute;inset:0;z-index:6;display:grid;place-items:center;background:radial-gradient(120% 80% at 50% 0%,rgba(16,40,60,.86),rgba(4,8,14,.94));backdrop-filter:blur(4px)}'
    + '.rc-menu.hidden{display:none}'
    + '.rc-card{background:linear-gradient(180deg,#141c28,#0b1119);border:1px solid rgba(231,199,102,.3);border-radius:20px;padding:22px 20px;text-align:center;width:min(320px,86vw);color:#f3e7c8}'
    + '.rc-card h3{margin:0;font-size:26px;letter-spacing:.02em}'
    + '.rc-card p{margin:4px 0 16px;color:#9fb0c2;font-size:13px}'
    + '.rc-card button{width:100%;padding:13px;border-radius:14px;border:0;background:linear-gradient(180deg,#f0d789,#b8942f);color:#20180a;font-weight:800;font-size:15px;font-family:inherit;margin-top:8px}'
    + '.rc-card button.ghost{background:rgba(255,255,255,.08);color:#e8eef6;border:1px solid rgba(255,255,255,.16)}'
    + '.rc-net{margin-top:10px;padding-top:12px;border-top:1px solid rgba(255,255,255,.1)}'
    + '.rc-net.hidden{display:none}'
    + '.rc-joinrow{display:flex;gap:8px;margin-top:8px}'
    + '.rc-joinrow input{flex:1;min-width:0;padding:12px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#f3e7c8;font:inherit;font-size:18px;font-weight:800;letter-spacing:.28em;text-align:center;text-transform:uppercase}'
    + '.rc-joinrow button{width:auto;margin-top:0;padding:12px 16px}'
    + '.rc-note{color:#9fb0c2;font-size:12px;margin:10px 0 0;line-height:1.5}'
    + '.rc-pos{color:#8fb4ff;font-weight:800}'
    + '.rc-pos.hidden{display:none}'
    + '.rc-over{position:absolute;inset:0;z-index:6;display:grid;place-items:center;background:rgba(4,8,14,.74);backdrop-filter:blur(6px)}'
    + '.rc-over.hidden{display:none}'
    + '.rc-stage-short .rc-left,.rc-stage-short .rc-right{width:62px;height:62px;font-size:19px}'
    + '.rc-stage-short .rc-gas{width:78px;height:78px;font-size:13px}'
    + '.rc-stage-short .rc-brake{width:56px;height:56px;font-size:11px}'
    + '.rc-stage-short .rc-hint{bottom:calc(102px + env(safe-area-inset-bottom));font-size:11px}';

  function inject() {
    if (document.getElementById('rcCss')) return;
    const s = document.createElement('style'); s.id = 'rcCss'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  let el = null, gl = null, prog = null, skyProg = null, skyBuf = null, skyLoc = {}, loc = {}, worldMesh = null, carMeshes = {};
  let raf = 0, last = 0, mounted = false, tr = null, st = null;
  const cam = { eye: [0, 7, 14], at: [0, 0, 0], fov: 62 };
  const M = mat4(), VP = mat4(), P0 = mat4(), V0 = mat4(), ID = mat4();

  function markup() {
    const d = document.createElement('div');
    d.id = 'rcOverlay';
    d.innerHTML = '<div id="rcStage" class="rc-stage"><canvas id="rcCanvas"></canvas>'
      + '<div class="rc-hud"><button class="rc-back" id="rcBack" type="button" aria-label="' + T.back + '">→</button>'
      + '<div class="rc-info"><span id="rcLap">' + T.lap + ' 0/' + LAPS + '</span><span id="rcTime">0:00.0</span><span class="rc-best" id="rcBest">—</span><span class="rc-pos hidden" id="rcPos"></span></div>'
      + '<div class="rc-speed"><b id="rcKmh">0</b><span>' + T.kmh + '</span></div></div>'
      + '<div class="rc-count hidden" id="rcCount">3</div>'
      + '<div class="rc-turn hidden" id="rcTurn">' + T.turn + '</div>'
      + '<div class="rc-foot"><div class="rc-steer">'
      + '<button class="rc-btn rc-left" id="rcLeft" type="button" aria-label="' + T.left + '">‹</button>'
      + '<button class="rc-btn rc-right" id="rcRight" type="button" aria-label="' + T.right + '">›</button>'
      + '</div><div class="rc-pedals">'
      + '<button class="rc-btn rc-brake" id="rcBrake" type="button" aria-label="' + T.brake + '">' + T.brake + '</button>'
      + '<button class="rc-btn rc-gas" id="rcGas" type="button" aria-label="' + T.gas + '">' + T.gas + '</button>'
      + '</div></div>'
      + '<div class="rc-hint" id="rcHint">' + T.hint + '</div>'
      + '<div class="rc-menu" id="rcMenu"><div class="rc-card"><h3>' + T.title + '</h3><p>' + T.sub + '</p>'
      + '<button type="button" id="rcSolo">' + T.solo + '</button>'
      + '<button type="button" class="ghost" id="rcOnline">' + T.online + '</button>'
      + '<div class="rc-net hidden" id="rcNet">'
      + '<button type="button" id="rcCreate">' + T.create + '</button>'
      + '<div class="rc-joinrow"><input id="rcCodeIn" type="text" inputmode="latin" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="4" placeholder="' + T.codePh + '" aria-label="' + T.codePh + '">'
      + '<button type="button" id="rcJoin">' + T.joinBtn + '</button></div>'
      + '<p class="rc-note" id="rcNetNote"></p></div></div></div>'
      + '<div class="rc-over hidden" id="rcOver"><div class="rc-card"><h3 id="rcOverT">' + T.over + '</h3>'
      + '<p id="rcOverS"></p><button type="button" id="rcAgain">' + T.again + '</button>'
      + '<button type="button" class="ghost" id="rcToMenu">' + T.menu + '</button></div></div>'
      + '</div>'
      + '<div class="rc-rot hidden" id="rcRot"><span>' + T.turn + '</span></div>';
    return d;
  }

  function initGL(canvas) {
    gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('no webgl');
    prog = makeProgram(gl);
    loc = {
      aP: gl.getAttribLocation(prog, 'aP'), aN: gl.getAttribLocation(prog, 'aN'), aC: gl.getAttribLocation(prog, 'aC'),
      M: gl.getUniformLocation(prog, 'uM'), VP: gl.getUniformLocation(prog, 'uVP'),
      eye: gl.getUniformLocation(prog, 'uEye'), fog: gl.getUniformLocation(prog, 'uFog'),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    skyProg = makeSky(gl);
    skyLoc = { aP: gl.getAttribLocation(skyProg, 'aP'), top: gl.getUniformLocation(skyProg, 'uTop'), bot: gl.getUniformLocation(skyProg, 'uBot') };
    skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  }
  function bindAttribs(mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    const n = mesh.count;
    gl.enableVertexAttribArray(loc.aP); gl.vertexAttribPointer(loc.aP, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(loc.aN); gl.vertexAttribPointer(loc.aN, 3, gl.FLOAT, false, 0, n * 12);
    gl.enableVertexAttribArray(loc.aC); gl.vertexAttribPointer(loc.aC, 3, gl.FLOAT, false, 0, n * 24);
  }
  function draw(mesh) { bindAttribs(mesh); gl.drawArrays(gl.TRIANGLES, 0, mesh.count); }

  const SKY_TOP = [0.42, 0.63, 0.87];
  const SKY = [0.86, 0.92, 0.96];   // لون الأفق، وده كمان لون الضباب
  function render(canvas) {
    if (!gl) return;
    const w = canvas.width, h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(SKY[0], SKY[1], SKY[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // سما متدرّجة: من أزرق فوق لونه فاتح عند الأفق
    if (skyProg) {
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(skyProg);
      gl.uniform3fv(skyLoc.top, SKY_TOP);
      gl.uniform3fv(skyLoc.bot, SKY);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
      gl.enableVertexAttribArray(skyLoc.aP);
      gl.vertexAttribPointer(skyLoc.aP, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.DEPTH_TEST);
    }
    perspective(P0, cam.fov * DEG, w / h, 0.5, 900);
    lookAt(V0, cam.eye, cam.at, [0, 1, 0]);
    mul(VP, P0, V0);
    gl.useProgram(prog);
    gl.uniformMatrix4fv(loc.VP, false, VP);
    gl.uniform3fv(loc.eye, cam.eye);
    gl.uniform3fv(loc.fog, SKY);
    gl.uniformMatrix4fv(loc.M, false, ID);
    if (worldMesh) draw(worldMesh);
    if (st) for (const c of st.cars) {
      const mesh = carMeshes[c.colKey || 'you'];
      if (!mesh) continue;
      model(M, c.x, 0, c.z, c.h, 1);
      gl.uniformMatrix4fv(loc.M, false, M);
      draw(mesh);
    }
  }

  function fmt(t) {
    if (!t) return '—';
    const m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function updateHud() {
    const c = st && st.you;
    if (!c) return;
    const lapEl = el.querySelector('#rcLap');
    if (lapEl) lapEl.textContent = T.lap + ' ' + Math.min(st.laps, c.finished ? st.laps : c.lap + 1) + '/' + st.laps;
    const tEl = el.querySelector('#rcTime');
    if (tEl) tEl.textContent = fmt(st.running || st.over ? st.time : 0);
    const bEl = el.querySelector('#rcBest');
    if (bEl) bEl.textContent = c.best ? fmt(c.best) : '—';
    const kEl = el.querySelector('#rcKmh');
    if (kEl) kEl.textContent = String(Math.round(Math.abs(c.v) * 3.6));
    const pEl = el.querySelector('#rcPos');
    if (pEl) {
      const online = st.mode === 'online';
      pEl.classList.toggle('hidden', !online);
      if (online) pEl.textContent = T.pos + ' ' + ((!st.peer || c.prog >= st.peer.prog) ? '1' : '2') + '/2';
    }
    const cnt = el.querySelector('#rcCount');
    if (cnt) {
      const on = st.count > 0 && !st.menu && !st.over;
      cnt.classList.toggle('hidden', !on);
      if (on) cnt.textContent = st.count > 0.4 ? String(Math.ceil(st.count - 0.4)) : T.go;
    }
    if (st.over && st.result) {
      const card = el.querySelector('#rcOver');
      if (card && card.classList.contains('hidden')) {
        card.classList.remove('hidden');
        const s = el.querySelector('#rcOverS');
        if (s) s.textContent = T.total + ': ' + fmt(st.result.total) + '  ·  ' + T.best + ': ' + fmt(st.result.best);
      }
    }
  }

  // الكاميرا: ورا العربية وبتلف معاها، وبتقرب شوية مع السرعة
  function updateCam(dt) {
    const c = st.you;
    if (!c) return;
    const fx = Math.sin(c.h), fz = Math.cos(c.h);
    const dist = 7.2 + Math.min(1.8, Math.abs(c.v) * 0.045);
    const height = 3.0 + Math.min(0.8, Math.abs(c.v) * 0.016);
    const ex = c.x - fx * dist, ez = c.z - fz * dist;
    const k = 1 - Math.exp(-dt * 9);
    cam.eye[0] = lerp(cam.eye[0], ex, k);
    cam.eye[1] = lerp(cam.eye[1], height, k);
    cam.eye[2] = lerp(cam.eye[2], ez, k);
    cam.at[0] = lerp(cam.at[0], c.x + fx * 11, k);
    cam.at[1] = lerp(cam.at[1], 1.15, k);
    cam.at[2] = lerp(cam.at[2], c.z + fz * 11, k);
    cam.fov = 60 + Math.min(10, Math.abs(c.v) * 0.22);
  }

  function step(dt, realDt) {
    if (!st) return;
    if (st.menu) { updateCam(dt); return; }
    if (st.count > 0) {
      // العدّ التنازلي بالوقت الحقيقي مش بخطوة الفيزيا: على جهاز بطيء (٥ فريم في الثانية)
      // كان الـ3.4 ثانية بياخدوا 14 ثانية. الفيزيا لسه بالخطوة المحدودة.
      st.count -= (realDt || dt);
      updateCam(dt);
      if (st.count <= 0) { st.running = true; st.time = 0; st.you.lapStart = 0; layoutStage(); }
      return;
    }
    if (st.over) { updateCam(dt); return; }
    st.time += dt;
    // فيزيا بخطوات صغيرة عشان تبقى ثابتة على أي فريم ريت
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (const c of st.cars) {
        if (c.isRemote) continue; // عربية الخصم بتيجي من الشبكة
        const inp = c.isYou ? readInput() : (c.remoteInput || { gas: 0, brake: 0, steer: 0 });
        stepCar(c, inp, h);
      }
    }
    for (const c of st.cars) if (!c.isRemote) updateTrackInfo(c);
    peerUpdate(dt);
    netTick();
    updateCam(dt);
  }

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    if (!el || !gl) return;
    const cv = el.querySelector('#rcCanvas');
    if (!cv) return;
    const raw = (ts - last) / 1000 || 0.016;
    last = ts;
    // نفس فكرة FC: خطوات ثابتة ١/٦٠ بتعوّض الفريم الطويل، بس بسقف ربع ثانية عشان مايحصلش قفزة
    let acc = Math.min(0.25, raw);
    let guard = 0;
    while (acc > 1e-4 && guard < 32) { const h = Math.min(1 / 60, acc); step(h, h); acc -= h; guard++; }
    render(cv);
    updateHud();
  }

  // ---------- اللعب أونلاين: غرفة بكود على سوكيت وصلة ----------
  // السيرفر ماسك الغرفة والكود وترتيب النهاية؛ الفيزيا هنا في المتصفح، وكل واحد بيبعت حالته ٨ مرات في الثانية.
  const NET = { ws: null, open: false, room: '', role: '', peerName: '', sendAt: 0 };
  function netUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
  function netSend(obj) {
    if (NET.ws && NET.ws.readyState === 1) { try { NET.ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ } }
  }
  function netClose() {
    if (NET.ws) { try { netSend({ type: 'race_leave' }); NET.ws.close(); } catch (e) { /* ignore */ } }
    NET.ws = null; NET.open = false; NET.room = ''; NET.role = ''; NET.peerName = '';
  }
  function netNote(txt) {
    const n = el && el.querySelector('#rcNetNote');
    if (n) n.textContent = txt || '';
  }
  function netOpen() {
    return new Promise((resolve, reject) => {
      if (NET.ws && NET.open) return resolve(true);
      let ws;
      try { ws = new WebSocket(netUrl()); } catch (e) { return reject(e); }
      NET.ws = ws;
      const timer = setTimeout(() => { try { ws.close(); } catch (e) { /* ignore */ } reject(new Error('timeout')); }, 9000);
      ws.onopen = () => { NET.open = true; clearTimeout(timer); resolve(true); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('socket')); };
      ws.onclose = () => {
        NET.open = false;
        if (st && st.mode === 'online' && !st.over && !st.youDone) {
          st.menu = true;
          showMenu(true);
          netNote(T.netLost);
        }
      };
      ws.onmessage = ev => { let m; try { m = JSON.parse(String(ev.data)); } catch (e) { return; } try { netOn(m); } catch (e) { /* ignore */ } };
    });
  }
  function netOn(m) {
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'race_room') {
      NET.room = m.code; NET.role = m.role || 'host';
      const note = el && el.querySelector('#rcNetNote');
      if (note) {
        note.textContent = T.waiting + ' — ';
        const cd = document.createElement('b');
        cd.style.fontSize = '20px'; cd.style.letterSpacing = '.2em';
        cd.textContent = String(m.code);
        note.appendChild(cd);
      }
      return;
    }
    if (m.type === 'race_start') {
      NET.room = m.code || NET.room; NET.role = m.role || NET.role; NET.peerName = m.peer || '';
      startOnline(m.startAt);
      return;
    }
    if (m.type === 'race_peer') {
      if (st && st.peer) st.peerTarget = { x: m.x, z: m.z, h: m.h, v: m.v, prog: m.prog, lap: m.lap, t: performance.now() };
      return;
    }
    if (m.type === 'race_done') { if (st) { st.youDone = true; st.myTime = m.time; } return; }
    if (m.type === 'race_peer_done') { if (st) st.peerDone = { name: m.name, time: m.time }; return; }
    if (m.type === 'race_result') { showResult(m.order); return; }
    if (m.type === 'race_peer_left') { if (st) { st.peerLeft = true; st.peer = null; st.cars = [st.you]; } netNote(T.peerLeft); return; }
    if (m.type === 'race_error') {
      const map = { no_room: T.noRoom, room_full: T.roomFull, own_room: T.ownRoom };
      netNote(map[m.code] || T.netErr);
      return;
    }
  }
  function startOnline(startAt) {
    st = startState('online');
    const t0 = tr.tan[tr.m - 2];
    const head = Math.atan2(t0[0], t0[1]);
    const a = side(tr, tr.m - 2, 3.4), b = side(tr, tr.m - 2, -3.4);
    st.you.x = a[0]; st.you.z = a[1]; st.you.h = head; st.you.colKey = 'you';
    const peer = newCar(b[0], b[1], head, [0.24, 0.44, 0.86], false);
    peer.colKey = 'peer'; peer.isRemote = true; peer.name = NET.peerName || T.peerWord;
    st.peer = peer;
    st.peerTarget = null;
    st.cars = [st.you, peer];
    st.menu = false; st.over = false; st.running = false; st.youDone = false;
    st.count = clamp((Number(startAt) - Date.now()) / 1000, 0.4, 6);
    if (!isFinite(st.count)) st.count = 3.4;
    touch = { gas: 0, brake: 0, steer: 0 };
    manual = null;
    const over = el.querySelector('#rcOver');
    if (over) over.classList.add('hidden');
    showMenu(false);
    netNote('');
    cam.eye = [st.you.x - Math.sin(head) * 7.4, 3.2, st.you.z - Math.cos(head) * 7.4];
    cam.at = [st.you.x + Math.sin(head) * 8, 1.1, st.you.z + Math.cos(head) * 8];
  }
  // عربية الخصم بتتحرك على آخر حالة وصلت من الشبكة (مع تعويض التأخير)
  function peerUpdate(dt) {
    if (!st || !st.peer || !st.peerTarget) return;
    const tg = st.peerTarget;
    const age = Math.min(0.45, Math.max(0, (performance.now() - tg.t) / 1000));
    const tx = tg.x + Math.sin(tg.h) * tg.v * age;
    const tz = tg.z + Math.cos(tg.h) * tg.v * age;
    const k = 1 - Math.exp(-dt * 14);
    st.peer.x = lerp(st.peer.x, tx, k);
    st.peer.z = lerp(st.peer.z, tz, k);
    let dh = tg.h - st.peer.h;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    st.peer.h += dh * k;
    st.peer.v = tg.v;
    st.peer.prog = tg.prog;
    st.peer.lap = tg.lap;
  }
  function netTick() {
    if (!st || st.mode !== 'online' || !st.running || st.youDone) return;
    const now = performance.now();
    if (now - NET.sendAt < 125) return;
    NET.sendAt = now;
    const c = st.you;
    netSend({ type: 'race_state', x: Math.round(c.x * 100) / 100, z: Math.round(c.z * 100) / 100,
      h: Math.round(c.h * 1000) / 1000, v: Math.round(c.v * 100) / 100,
      prog: Math.round(c.prog * 10) / 10, lap: c.lap });
  }
  function showResult(order) {
    if (!st) return;
    st.over = true; st.running = false;
    st.result = { order: order || [] };
    const card = el.querySelector('#rcOver');
    const title = el.querySelector('#rcOverT');
    const body = el.querySelector('#rcOverS');
    if (title) title.textContent = T.over;
    // نتيجة بتتبني بعناصر DOM ونص صريح: اسم اللاعب عمره ما بيتحط جوه HTML
    // (الاسم بيجي من البروفايل، فكان ممكن يتستغل كـ XSS على الخصم).
    if (body) {
      body.textContent = '';
      (order || []).forEach((o, i) => {
        const line = document.createElement('div');
        line.textContent = '\u2066' + (i + 1) + '.\u2069 ' + String((o && o.name) || '') + ' — ' + fmt(o && o.time);
        body.appendChild(line);
      });
    }
    if (card) card.classList.remove('hidden');
  }

  // ---------- الفتح والقفل ----------
  let touched = false;
  function touchHintClear() {
    if (!el) return;
    el.addEventListener('pointerdown', () => { if (!touched) { touched = true; layoutStage(); } }, { once: true, passive: true });
  }
  function layoutStage() {
    if (!el) return;
    const stage = el.querySelector('#rcStage');
    const cv = el.querySelector('#rcCanvas');
    if (!stage || !cv) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const portrait = vh > vw;
    const w = portrait ? vh : vw, h = portrait ? vw : vh;
    stage.style.width = w + 'px';
    stage.style.height = h + 'px';
    stage.style.transform = 'translate(-50%,-50%)' + (portrait ? ' rotate(90deg)' : '');
    stage.classList.toggle('rc-stage-short', h < 470);
    // التلميح بره المسرح الملفوف عشان يتقرأ، وبيفضل لحد ما السباق يبدأ
    const turn = el.querySelector('#rcTurn');
    if (turn) turn.classList.add('hidden');
    const rot = el.querySelector('#rcRot');
    if (rot) rot.classList.toggle('hidden', !portrait || touched || !!(st && st.running));
    const hint = el.querySelector('#rcHint');
    if (hint) hint.classList.toggle('hidden', portrait);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
  }

  function bindHold(id, on, off) {
    const b = el.querySelector(id);
    if (!b) return;
    const start = ev => { on(); b.classList.add('on'); try { b.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } ev.preventDefault(); };
    const end = ev => { off(); b.classList.remove('on'); if (ev) ev.preventDefault(); };
    b.addEventListener('pointerdown', start);
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
    b.addEventListener('lostpointercapture', end);
  }
  function bindInput() {
    bindHold('#rcGas', () => { touch.gas = 1; }, () => { touch.gas = 0; });
    bindHold('#rcBrake', () => { touch.brake = 1; }, () => { touch.brake = 0; });
    bindHold('#rcLeft', () => { touch.steer = -1; }, () => { if (touch.steer < 0) touch.steer = 0; });
    bindHold('#rcRight', () => { touch.steer = 1; }, () => { if (touch.steer > 0) touch.steer = 0; });
  }

  function showMenu(on) {
    const m = el.querySelector('#rcMenu');
    if (m) m.classList.toggle('hidden', !on);
    if (st) st.menu = on;
  }

  function startRace(mode) {
    st = startState(mode);
    st.cars = [st.you];
    st.you.colKey = 'you';
    touch = { gas: 0, brake: 0, steer: 0 };
    manual = null;
    const over = el.querySelector('#rcOver');
    if (over) over.classList.add('hidden');
    showMenu(false);
    const c = st.you;
    cam.eye = [c.x - Math.sin(c.h) * 7.4, 3.2, c.z - Math.cos(c.h) * 7.4];
    cam.at = [c.x + Math.sin(c.h) * 8, 1.1, c.z + Math.cos(c.h) * 8];
  }

  function open() {
    if (mounted) return;
    mounted = true;
    syncLang();
    inject();
    el = markup();
    document.body.appendChild(el);
    layoutStage();
    touchHintClear();
    window.addEventListener('resize', layoutStage);
    window.addEventListener('orientationchange', layoutStage);
    try { initGL(el.querySelector('#rcCanvas')); }
    catch (e) {
      const cv = el.querySelector('#rcCanvas');
      if (cv) cv.outerHTML = '<div class="rc-hint" style="top:45%">' + T.noGL + '</div>';
    }
    tr = buildTrack();
    if (gl) {
      worldMesh = upload(gl, buildWorld(tr));
      carMeshes.you = upload(gl, buildCar([0.85, 0.22, 0.18]));
      carMeshes.peer = upload(gl, buildCar([0.24, 0.44, 0.86]));
    }
    st = startState('solo');
    st.menu = true;
    st.you.colKey = 'you';
    showMenu(true);
    bindInput();
    el.querySelector('#rcBack').onclick = close;
    el.querySelector('#rcSolo').onclick = () => startRace('solo');
    el.querySelector('#rcAgain').onclick = () => {
      const over = el.querySelector('#rcOver');
      if (over) over.classList.add('hidden');
      if (st && st.mode === 'online') { netSend({ type: 'race_ready' }); netNote(T.waiting); return; }
      startRace(st ? st.mode : 'solo');
    };
    // أونلاين: غرفة بكود
    const onlineBtn = el.querySelector('#rcOnline'), netBox = el.querySelector('#rcNet');
    if (onlineBtn) onlineBtn.onclick = () => {
      if (netBox) netBox.classList.toggle('hidden');
      netNote('');
      netOpen().catch(() => netNote(T.netErr));
    };
    const createBtn = el.querySelector('#rcCreate');
    if (createBtn) createBtn.onclick = () => {
      netOpen().then(() => { netSend({ type: 'race_create' }); netNote(T.waiting); }).catch(() => netNote(T.netErr));
    };
    const codeIn = el.querySelector('#rcCodeIn'), joinBtn = el.querySelector('#rcJoin');
    if (codeIn) codeIn.addEventListener('input', () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
    if (joinBtn) joinBtn.onclick = () => {
      const code = ((codeIn && codeIn.value) || '').trim().toUpperCase();
      if (code.length !== 4) return netNote(T.noRoom);
      netOpen().then(() => { netSend({ type: 'race_join', code }); netNote(T.joining); }).catch(() => netNote(T.netErr));
    };
    el.querySelector('#rcToMenu').onclick = () => {
      const over = el.querySelector('#rcOver');
      if (over) over.classList.add('hidden');
      st = startState('solo'); st.menu = true; st.you.colKey = 'you';
      showMenu(true);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', onVis);
    const c = st.you;
    cam.eye = [c.x - Math.sin(c.h) * 7.4, 3.2, c.z - Math.cos(c.h) * 7.4];
    cam.at = [c.x + Math.sin(c.h) * 8, 1.1, c.z + Math.cos(c.h) * 8];
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function onVis() {
    if (!mounted) return;
    if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; }
    else if (!raf && el) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function close() {
    netClose();
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKey);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', layoutStage);
    window.removeEventListener('orientationchange', layoutStage);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    el = null; gl = null; mounted = false; st = null; worldMesh = null; carMeshes = {};
  }

  // snapshot: بيرسم فريم ويرجّع لون بكسلات محددة — الاختبار بيستخدمه يتأكد إن التراك بيتعرض فعلًا.
  function snapshot(pts) {
    if (!el || !gl) return null;
    const cv = el.querySelector('#rcCanvas');
    if (!cv) return null;
    render(cv);
    const out = [];
    for (const p of (pts || [[0.5, 0.5]])) {
      const px = new Uint8Array(4);
      gl.readPixels(Math.round(cv.width * p[0]), Math.round(cv.height * (1 - p[1])), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      out.push([px[0], px[1], px[2], px[3]]);
    }
    return out;
  }

  window.WaslaRace = {
    open, close,
    start: startRace,
    drive: function (inp) { manual = inp || null; },
    state: function () {
      if (!st) return null;
      const c = st.you;
      return {
        mode: st.mode, menu: !!st.menu, running: !!st.running, over: !!st.over, count: Math.max(0, st.count),
        time: st.time, lap: c.lap, laps: st.laps, best: c.best, kmh: Math.round(Math.abs(c.v) * 3.6),
        x: c.x, z: c.z, h: c.h, prog: c.prog, trackLen: tr ? tr.len : 0, off: c.off,
        cars: st.cars.length, result: st.result,
        net: { room: NET.room, role: NET.role, connected: !!NET.open },
        online: st.mode === 'online' ? {
          room: NET.room, role: NET.role, connected: !!NET.open, youDone: !!st.youDone,
          peer: st.peer ? { x: st.peer.x, z: st.peer.z, prog: st.peer.prog, lap: st.peer.lap } : null,
          peerDone: st.peerDone || null, peerLeft: !!st.peerLeft,
        } : null,
      };
    },
    snapshot,
    // خطّافات للاختبار: العربية الحية ونقاط التراك (عشان الاختبار يجرّب لفة كاملة بسرعة).
    car: function () { return st ? st.you : null; },
    track: function () { return tr ? { len: tr.len, samples: tr.m, half: tr.half, pts: tr.pts, tan: tr.tan, cum: tr.cum } : null; },
  };
})();
