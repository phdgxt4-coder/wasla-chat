// كورة وصلة — ماتش كورة أركيد جوّه شاشة الألعاب.
// WebGL خام من غير أي مكتبة خارجية: العالم كله (الملعب والخطوط والجول) بيتجمع في بافر واحد،
// والكورة واللاعبين بافرات صغيرة بتتحرك كل فريم. يعني ٦-٧ draw calls في الماتش.
(function () {
  if (window.WaslaFootball) return;
  // نص اللعبة بيتبع لغة التطبيق نفسها (عربي افتراضي، وإنجليزي لو الشخص غيّرها).
  const TXT = {
    ar: { you: 'أنت', cpu: 'الكمبيوتر', goal: 'هدف!', conceded: 'جول عليك', over: 'انتهت المباراة', again: 'العب تاني', shoot: 'شوط', back: 'رجوع', draw: 'تعادل', win: 'كسبت!', lose: 'خسرت', noGL: 'المتصفح ده مش بيدعم WebGL، جرّب متصفح تاني.', hint: 'حرّك بالعصا وشوط بالزرار — أول واحد يجيب جول يكسب النقطة' },
    en: { you: 'You', cpu: 'CPU', goal: 'GOAL!', conceded: 'They scored', over: 'Full time', again: 'Play again', shoot: 'Shoot', back: 'Back', draw: 'Draw', win: 'You win!', lose: 'You lost', noGL: 'This browser has no WebGL. Try another browser.', hint: 'Drag the stick to move, tap Shoot to kick — first goal wins the point' },
  };
  let T = TXT.ar;
  function syncLang() {
    const code = (window.WaslaLang && window.WaslaLang.current && window.WaslaLang.current()) || 'ar';
    T = TXT[code] || TXT.ar;
  }
  const DEG = Math.PI / 180;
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
  // ضرب مصفوفتين بعمود-رئيسي (نفس ترتيب gl-matrix): out = a * b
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

  // ---------- بناء الأشكال: كل حاجة بتتجمّع في مصفوفات واحدة ----------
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
  Builder.prototype.cyl = function (cx, cy, cz, r, h, seg, col, rTop) {
    const rt = rTop == null ? r : rTop;
    for (let i=0;i<seg;i++) {
      const a0=i/seg*Math.PI*2, a1=(i+1)/seg*Math.PI*2;
      const p0=[cx+Math.cos(a0)*r, cy, cz+Math.sin(a0)*r], p1=[cx+Math.cos(a1)*r, cy, cz+Math.sin(a1)*r];
      const q0=[cx+Math.cos(a0)*rt, cy+h, cz+Math.sin(a0)*rt], q1=[cx+Math.cos(a1)*rt, cy+h, cz+Math.sin(a1)*rt];
      this.quad(p0,p1,q1,q0,col);
      this.tri([cx,cy+h,cz], q0, q1, col);
    }
  };
  Builder.prototype.sphere = function (cx, cy, cz, r, seg, rings, col, patch) {
    for (let j=0;j<rings;j++) {
      const t0=j/rings*Math.PI, t1=(j+1)/rings*Math.PI;
      for (let i=0;i<seg;i++) {
        const p0=i/seg*Math.PI*2, p1=(i+1)/seg*Math.PI*2;
        const A=[cx+r*Math.sin(t0)*Math.cos(p0), cy+r*Math.cos(t0), cz+r*Math.sin(t0)*Math.sin(p0)];
        const B=[cx+r*Math.sin(t0)*Math.cos(p1), cy+r*Math.cos(t0), cz+r*Math.sin(t0)*Math.sin(p1)];
        const C=[cx+r*Math.sin(t1)*Math.cos(p1), cy+r*Math.cos(t1), cz+r*Math.sin(t1)*Math.sin(p1)];
        const D=[cx+r*Math.sin(t1)*Math.cos(p0), cy+r*Math.cos(t1), cz+r*Math.sin(t1)*Math.sin(p0)];
        const k = patch ? patch(i, j, seg, rings) : 0;
        const c = k ? patch.dark : col;
        if (j>0) this.tri(A,B,C,c);
        if (j<rings-1) this.tri(A,C,D,c);
      }
    }
  };
  Builder.prototype.plane = function (x0, z0, x1, z1, y, col) { this.quad([x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1],col); };

  // ---------- WebGL ----------
  const VS = 'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;uniform mat4 uM;uniform mat4 uVP;varying vec3 vN;varying vec3 vC;varying vec3 vW;void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;vN=mat3(uM)*aN;vC=aC;gl_Position=uVP*w;}';
  const FS = 'precision mediump float;varying vec3 vN;varying vec3 vC;varying vec3 vW;uniform vec3 uEye;uniform vec3 uFog;uniform float uAlpha;void main(){vec3 n=normalize(vN);vec3 L=normalize(vec3(-0.42,0.86,0.35));float d=max(dot(n,L),0.0);float amb=0.46;float rim=pow(1.0-max(dot(n,normalize(uEye-vW)),0.0),2.0)*0.18;vec3 col=vC*(amb+d*0.78)+rim;float f=clamp((length(uEye-vW)-46.0)/40.0,0.0,1.0);col=mix(col,uFog,f*0.85);gl_FragColor=vec4(col,uAlpha);}';
  function compile(gl, type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function program(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    return p;
  }
  function upload(gl, b) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.p.concat(b.n, b.c)), gl.STATIC_DRAW);
    return { buf, count: b.p.length / 3 };
  }

  // ---------- أبعاد الملعب ----------
  const PW = 11;      // نص العرض (x)
  const PL = 20;      // نص الطول (z)
  const GW = 7.4;     // عرض الجول
  const GH = 2.45;    // ارتفاع العارضة
  const BR = 0.42;    // نص قطر الكورة
  const PR = 0.62;    // نص قطر اللاعب
  const GRAV = 15.5;
  const C = {
    grass1: [0.106, 0.353, 0.196], grass2: [0.125, 0.404, 0.227],
    out: [0.055, 0.184, 0.113], line: [0.93, 0.95, 0.94],
    post: [0.95, 0.96, 0.97], net: [0.78, 0.83, 0.86],
    ballW: [0.97, 0.97, 0.95], ballD: [0.16, 0.17, 0.2],
    you: [0.83, 0.68, 0.22], youD: [0.55, 0.43, 0.12],
    ai: [0.24, 0.44, 0.86], aiD: [0.14, 0.27, 0.56],
    skin: [0.72, 0.55, 0.42], dark: [0.07, 0.09, 0.13],
  };
  function buildWorld() {
    const b = new Builder();
    b.plane(-70, -70, 70, 70, -0.02, C.out);
    // مدرجات بسيطة حوالين الملعب: ٤ حواجز عالية بتقفل الأفق بدل ما الملعب يبان معلق في الفراغ
    const ST = [0.075, 0.095, 0.13], ST2 = [0.11, 0.14, 0.19];
    b.box(0, 3.4, -34, 64, 6.8, 1.2, ST);
    b.box(0, 3.4, 34, 64, 6.8, 1.2, ST);
    b.box(-34, 3.4, 0, 1.2, 6.8, 68, ST);
    b.box(34, 3.4, 0, 1.2, 6.8, 68, ST);
    b.box(0, 7.2, -34.6, 66, 0.8, 1.6, ST2);
    b.box(0, 7.2, 34.6, 66, 0.8, 1.6, ST2);
    b.box(-34.6, 7.2, 0, 1.6, 0.8, 70, ST2);
    b.box(34.6, 7.2, 0, 1.6, 0.8, 70, ST2);
    for (let i = 0; i < 10; i++) {
      const z0 = -PL + i * (PL * 2 / 10), z1 = z0 + PL * 2 / 10;
      b.plane(-PW, z0, PW, z1, 0, i % 2 ? C.grass1 : C.grass2);
    }
    const LW = 0.16, LY = 0.012;
    b.box(0, LY, -PL, PW * 2, 0.02, LW, C.line);
    b.box(0, LY, PL, PW * 2, 0.02, LW, C.line);
    b.box(-PW, LY, 0, LW, 0.02, PL * 2, C.line);
    b.box(PW, LY, 0, LW, 0.02, PL * 2, C.line);
    b.box(0, LY, 0, PW * 2, 0.02, LW, C.line);
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2, r = 3.2;
      b.box(Math.cos(a) * r, LY, Math.sin(a) * r, 0.14, 0.02, 0.14, C.line);
    }
    b.box(0, LY, -PL + 4.2, 9.4, 0.02, LW, C.line);
    b.box(-4.7, LY, -PL + 2.1, LW, 0.02, 4.2, C.line);
    b.box(4.7, LY, -PL + 2.1, LW, 0.02, 4.2, C.line);
    b.box(0, LY, PL - 4.2, 9.4, 0.02, LW, C.line);
    b.box(-4.7, LY, PL - 2.1, LW, 0.02, 4.2, C.line);
    b.box(4.7, LY, PL - 2.1, LW, 0.02, 4.2, C.line);
    for (const sz of [-1, 1]) {
      const z = sz * PL;
      for (const sx of [-1, 1]) b.cyl(sx * GW / 2, 0, z, 0.11, GH, 6, C.post);
      b.box(0, GH, z, GW + 0.22, 0.16, 0.16, C.post);
      const depth = sz * 1.9;
      for (let i = 0; i <= 6; i++) {
        const x = -GW / 2 + i * (GW / 6);
        b.box(x, GH * 0.5, z + depth * 0.5, 0.05, GH, 0.05, C.net);
      }
      for (let i = 1; i <= 4; i++) {
        const y = i * (GH / 4.6);
        b.box(0, y, z + depth * 0.5, GW, 0.045, 0.045, C.net);
        b.box(0, y, z + depth, GW, 0.045, 0.045, C.net);
      }
      for (const sx of [-1, 1]) b.box(sx * GW / 2, GH * 0.5, z + depth * 0.5, 0.05, GH, 0.05, C.net);
      b.plane(-GW / 2, z, GW / 2, z + depth, 0.02, [0.09, 0.2, 0.13]);
    }
    return b;
  }
  function buildBall() {
    const b = new Builder();
    const patch = (i, j, seg, rings) => ((Math.sin(i * 2.1) * Math.sin(j * 1.7) + Math.cos(i * 0.9 + j * 2.3)) > 0.55) ? 1 : 0;
    patch.dark = C.ballD;
    b.sphere(0, 0, 0, BR, 14, 9, C.ballW, patch);
    return b;
  }
  function buildPlayer(kit, kitD) {
    const b = new Builder();
    b.cyl(0, 0.06, 0, PR * 0.52, 0.62, 10, kitD);
    b.cyl(0, 0.6, 0, PR * 0.5, 0.5, 10, kit, PR * 0.36);
    b.sphere(0, 1.28, 0, 0.24, 10, 7, C.skin);
    b.box(-0.22, 0.06, 0.02, 0.16, 0.12, 0.34, C.dark);
    b.box(0.22, 0.06, 0.02, 0.16, 0.12, 0.34, C.dark);
    b.box(0, 0.86, -0.3, 0.16, 0.42, 0.16, kit);
    b.box(0, 0.86, 0.3, 0.16, 0.42, 0.16, kit);
    return b;
  }
  function buildShadow() {
    const b = new Builder();
    for (let i = 0; i < 16; i++) {
      const a0 = i / 16 * Math.PI * 2, a1 = (i + 1) / 16 * Math.PI * 2;
      b.tri([0, 0, 0], [Math.cos(a0), 0, Math.sin(a0)], [Math.cos(a1), 0, Math.sin(a1)], [0, 0, 0]);
    }
    return b;
  }

  // ---------- حالة الماتش ----------
  function newState() {
    return {
      you: { x: 0, z: 7, vx: 0, vz: 0, face: 0 },
      ai: { x: 0, z: -7, vx: 0, vz: 0, face: 0 },
      ball: { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0 },
      score: { you: 0, ai: 0 }, time: 120, over: false, freeze: 0, flash: '', flashT: 0,
      charge: 0, charging: false, joy: { x: 0, z: 0 }, lastTouch: 0,
    };
  }
  function kickoff(s, toYou) {
    s.ball = { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0 };
    s.you = { x: 0, z: 7, vx: 0, vz: 0, face: Math.PI };
    s.ai = { x: 0, z: -7, vx: 0, vz: 0, face: 0 };
    s.charge = 0; s.charging = false;
    s.ball.vz = toYou ? 1.5 : -1.5;
  }
  function movePlayer(p, ix, iz, dt, speed) {
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    p.vx = lerp(p.vx, ix * speed, 1 - Math.pow(0.0016, dt));
    p.vz = lerp(p.vz, iz * speed, 1 - Math.pow(0.0016, dt));
    p.x = clamp(p.x + p.vx * dt, -PW - 1.2, PW + 1.2);
    p.z = clamp(p.z + p.vz * dt, -PL - 1.2, PL + 1.2);
    if (Math.hypot(ix, iz) > 0.08) p.face = Math.atan2(ix, iz);
  }
  function step(s, dt) {
    if (s.over) return;
    s.time = Math.max(0, s.time - dt);
    if (s.time === 0) { s.over = true; return; }
    if (s.flashT > 0) s.flashT -= dt;
    if (s.freeze > 0) { s.freeze -= dt; if (s.freeze <= 0) kickoff(s, false); return; }

    // أنت
    movePlayer(s.you, s.joy.x, s.joy.z, dt, 7.6);
    // الكمبيوتر: بيجري ورا الكورة، ولو قريب منها بيشوط على الجول
    const b = s.ball;
    const dx = b.x - s.ai.x, dz = b.z - s.ai.z, d = Math.hypot(dx, dz) || 1;
    let tx = dx / d, tz = dz / d;
    if (d < 2.6) { tx = dx / d * 0.7 + (Math.random() - 0.5) * 0.12; tz = -0.85; }
    const aiSpeed = 6.9;
    movePlayer(s.ai, tx, tz, dt, aiSpeed);
    if (d < PR + BR + 0.12 && s.ai.vz < -0.2 && Math.random() < 0.35) {
      const aim = (Math.random() - 0.5) * 0.7;
      b.vx = Math.sin(aim) * 12 + dx * 1.2;
      b.vz = -Math.cos(aim) * 13.5;
      b.vy = 3.4;
      s.lastTouch = 1;
    }
    // تصادم اللاعبين
    const pdx = s.you.x - s.ai.x, pdz = s.you.z - s.ai.z, pd = Math.hypot(pdx, pdz);
    if (pd > 0 && pd < PR * 2) {
      const push = (PR * 2 - pd) / 2, nx = pdx / pd, nz = pdz / pd;
      s.you.x += nx * push; s.you.z += nz * push;
      s.ai.x -= nx * push; s.ai.z -= nz * push;
    }
    // الكورة: جاذبية، ارتداد، احتكاك
    b.vy -= GRAV * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.y < BR) {
      b.y = BR;
      if (b.vy < -0.6) { b.vy = -b.vy * 0.52; b.vx *= 0.86; b.vz *= 0.86; }
      else { b.vy = 0; }
      const k = Math.pow(0.42, dt);
      b.vx *= k; b.vz *= k;
    } else { b.vx *= Math.pow(0.985, dt * 60); b.vz *= Math.pow(0.985, dt * 60); }
    if (Math.abs(b.x) > PW - BR) {
      const inGoalMouth = Math.abs(b.z) > PL - 2.1 && Math.abs(b.x) < GW / 2;
      if (!inGoalMouth) { b.x = Math.sign(b.x) * (PW - BR); b.vx = -b.vx * 0.62; }
    }
    // لاعب لمس الكورة
    for (const p of [s.you, s.ai]) {
      const ddx = b.x - p.x, ddz = b.z - p.z, dd = Math.hypot(ddx, ddz);
      if (dd < PR + BR && b.y < 1.5) {
        const nx = ddx / (dd || 1), nz = ddz / (dd || 1);
        const ps = Math.hypot(p.vx, p.vz);
        const push = Math.max(ps * 1.15, 3.4);
        b.x = p.x + nx * (PR + BR); b.z = p.z + nz * (PR + BR);
        b.vx = nx * push + p.vx * 0.4; b.vz = nz * push + p.vz * 0.4;
        if (ps > 5.5) b.vy = Math.max(b.vy, 1.1);
      }
    }
    // جول؟
    if (b.z > PL - BR * 0.4 && Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH) {
      s.score.you++; s.flash = T.goal; s.flashT = 1.8; s.freeze = 1.5; return;
    }
    if (b.z < -PL + BR * 0.4 && Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH) {
      s.score.ai++; s.flash = T.conceded; s.flashT = 1.8; s.freeze = 1.5; return;
    }
    // كورة بره الملعب: رجّعها للنص
    if (Math.abs(b.z) > PL + 2.6 || Math.abs(b.x) > PW + 2.6) kickoff(s, false);
  }
  function shoot(s) {
    const p = s.you, b = s.ball;
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
    if (d > 2.4) return;
    const power = 0.55 + s.charge * 0.45;
    const aimX = Math.sin(p.face), aimZ = Math.cos(p.face);
    b.vx = aimX * 17 * power + dx * 1.4;
    b.vz = aimZ * 17 * power + dz * 1.4;
    b.vy = 2.6 + s.charge * 3.4;
    s.charge = 0;
  }

  // ---------- الشكل على الشاشة ----------
  const CSS = '#fbOverlay{position:fixed;inset:0;z-index:70;background:radial-gradient(120% 80% at 50% 0%,#0d2a1c 0%,#071019 60%,#050a10 100%);display:flex;flex-direction:column;touch-action:none;overscroll-behavior:none;-webkit-user-select:none;user-select:none;font-family:inherit}'
    + '#fbOverlay.hidden{display:none}'
    + '#fbCanvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}'
    + '.fb-hud{position:relative;z-index:2;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 12px 10px}'
    + '.fb-back{width:40px;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#f3e7c8;font-size:20px;line-height:1;display:grid;place-items:center}'
    + '.fb-score{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;font-weight:800;font-size:15px;color:#f6efdc;background:rgba(8,14,22,.55);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:7px 12px;backdrop-filter:blur(8px)}'
    + '.fb-score b{font-size:19px;color:#e7c766}.fb-score .ai b{color:#8fb4ff}'
    + '.fb-time{font-variant-numeric:tabular-nums;font-size:13px;color:#cfd8e3;background:rgba(8,14,22,.55);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:8px 10px}'
    + '.fb-flash{position:absolute;inset:0;z-index:3;display:grid;place-items:center;pointer-events:none;font-size:34px;font-weight:900;color:#ffe9a8;text-shadow:0 6px 30px rgba(0,0,0,.7);opacity:0;transition:opacity .2s}'
    + '.fb-flash.on{opacity:1}'
    + '.fb-foot{position:relative;z-index:2;margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between;padding:0 16px calc(18px + env(safe-area-inset-bottom));gap:12px}'
    + '.fb-joy{width:118px;height:118px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:radial-gradient(circle at 50% 50%,rgba(255,255,255,.09),rgba(255,255,255,.03));display:grid;place-items:center;touch-action:none}'
    + '.fb-joy i{width:52px;height:52px;border-radius:50%;background:linear-gradient(180deg,#e7c766,#b8942f);box-shadow:0 6px 18px rgba(0,0,0,.45);display:block;transform:translate(0,0)}'
    + '.fb-shoot{width:96px;height:96px;border-radius:50%;border:1px solid rgba(231,199,102,.55);background:radial-gradient(circle at 50% 35%,#f0d789,#a9832a);color:#20180a;font-weight:900;font-size:17px;box-shadow:0 10px 26px rgba(0,0,0,.45);touch-action:none}'
    + '.fb-shoot:active{transform:scale(.97)}'
    + '.fb-hint{position:absolute;z-index:2;left:0;right:0;bottom:calc(150px + env(safe-area-inset-bottom));text-align:center;color:#9fb0c2;font-size:12px;pointer-events:none}'
    + '.fb-over{position:absolute;inset:0;z-index:4;display:grid;place-items:center;background:rgba(4,8,14,.72);backdrop-filter:blur(6px)}'
    + '.fb-over.hidden{display:none}'
    + '.fb-card{background:linear-gradient(180deg,#141c28,#0b1119);border:1px solid rgba(231,199,102,.3);border-radius:20px;padding:22px 20px;text-align:center;max-width:300px;color:#f3e7c8}'
    + '.fb-card h3{margin:0 0 6px;font-size:20px}.fb-card p{margin:0 0 16px;color:#b9c6d4;font-size:14px}'
    + '.fb-card button{width:100%;padding:12px;border-radius:14px;border:0;background:linear-gradient(180deg,#f0d789,#b8942f);color:#20180a;font-weight:800;font-size:15px}';
  function inject() {
    if (document.getElementById('fbCss')) return;
    const st = document.createElement('style'); st.id = 'fbCss'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  let el = null, gl = null, prog = null, loc = {}, buf = {}, st = null, raf = 0, last = 0, mounted = false;
  let cam = { eye: [0, 20, 30], at: [0, 0, 2] };

  function markup() {
    const d = document.createElement('div');
    d.id = 'fbOverlay';
    d.innerHTML = '<canvas id="fbCanvas"></canvas>'
      + '<div class="fb-hud"><button class="fb-back" type="button" aria-label="' + T.back + '">→</button>'
      + '<div class="fb-score"><span>' + T.you + ' <b id="fbYou">0</b></span><span style="opacity:.5">-</span><span class="ai"><b id="fbAI">0</b> ' + T.cpu + '</span></div>'
      + '<div class="fb-time" id="fbTime">2:00</div></div>'
      + '<div class="fb-flash" id="fbFlash"></div>'
      + '<div class="fb-hint">' + T.hint + '</div>'
      + '<div class="fb-foot"><div class="fb-joy" id="fbJoy"><i id="fbKnob"></i></div><button class="fb-shoot" id="fbShoot" type="button">' + T.shoot + '</button></div>'
      + '<div class="fb-over hidden" id="fbOver"><div class="fb-card"><h3 id="fbOverT">' + T.over + '</h3><p id="fbOverS"></p><button type="button" id="fbAgain">' + T.again + '</button></div></div>';
    return d;
  }

  function initGL(canvas) {
    gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('no webgl');
    prog = program(gl);
    gl.useProgram(prog);
    loc = {
      p: gl.getAttribLocation(prog, 'aP'), n: gl.getAttribLocation(prog, 'aN'), c: gl.getAttribLocation(prog, 'aC'),
      M: gl.getUniformLocation(prog, 'uM'), VP: gl.getUniformLocation(prog, 'uVP'),
      eye: gl.getUniformLocation(prog, 'uEye'), fog: gl.getUniformLocation(prog, 'uFog'), alpha: gl.getUniformLocation(prog, 'uAlpha'),
    };
    gl.enableVertexAttribArray(loc.p); gl.enableVertexAttribArray(loc.n); gl.enableVertexAttribArray(loc.c);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.uniform3f(loc.fog, 0.03, 0.07, 0.1);
    buf.world = upload(gl, buildWorld());
    buf.ball = upload(gl, buildBall());
    buf.you = upload(gl, buildPlayer(C.you, C.youD));
    buf.ai = upload(gl, buildPlayer(C.ai, C.aiD));
    buf.shadow = upload(gl, buildShadow());
  }
  const m4 = mat4(), view = mat4(), proj = mat4(), vp = mat4(), mm = mat4();
  function drawMesh(mesh, alpha) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, 0, mesh.count * 12);
    gl.vertexAttribPointer(loc.c, 3, gl.FLOAT, false, 0, mesh.count * 24);
    gl.uniform1f(loc.alpha, alpha == null ? 1 : alpha);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
  function render(canvas) {
    const w = canvas.clientWidth || 390, h = canvas.clientHeight || 844;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.02, 0.05, 0.08, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = w / h;
    const fov = aspect > 1 ? 52 * DEG : 60 * DEG;
    cam.eye[0] = lerp(cam.eye[0], st.you.x * 0.3, 0.08);
    cam.eye[2] = lerp(cam.eye[2], 30 + clamp(st.ball.z, -6, 6) * 0.2, 0.05);
    cam.at[0] = lerp(cam.at[0], st.you.x * 0.18 + st.ball.x * 0.22, 0.1);
    cam.at[2] = lerp(cam.at[2], 2 + st.ball.z * 0.22, 0.08);
    perspective(proj, fov, aspect, 0.5, 120);
    lookAt(view, cam.eye, cam.at, [0, 1, 0]);
    mul(vp, proj, view);
    gl.uniformMatrix4fv(loc.VP, false, vp);
    gl.uniform3fv(loc.eye, new Float32Array(cam.eye));
    model(mm, 0, 0, 0, 0, 1); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.world, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const e of [{ p: st.you, s: 1.2 }, { p: st.ai, s: 1.2 }, { p: st.ball, s: BR * 2.1 }]) {
      model(mm, e.p.x, 0.02, e.p.z, 0, e.s); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.shadow, 0.34);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    model(mm, st.you.x, 0, st.you.z, st.you.face, 1.12); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.you, 1);
    model(mm, st.ai.x, 0, st.ai.z, st.ai.face, 1.12); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.ai, 1);
    model(mm, st.ball.x, st.ball.y, st.ball.z, 0, 1); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.ball, 1);
  }
  function hud() {
    const y = el.querySelector('#fbYou'), a = el.querySelector('#fbAI'), t = el.querySelector('#fbTime');
    if (y) y.textContent = String(st.score.you);
    if (a) a.textContent = String(st.score.ai);
    if (t) { const s = Math.ceil(st.time); t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
    const f = el.querySelector('#fbFlash');
    if (f) { f.textContent = st.flashT > 0 ? st.flash : ''; f.classList.toggle('on', st.flashT > 0); }
    if (st.over) {
      const card = el.querySelector('#fbOver');
      if (card.classList.contains('hidden')) {
        card.classList.remove('hidden');
        const win = st.score.you > st.score.ai, draw = st.score.you === st.score.ai;
        el.querySelector('#fbOverT').textContent = draw ? T.draw : (win ? T.win : T.lose);
        el.querySelector('#fbOverS').textContent = st.score.you + ' - ' + st.score.ai;
      }
    }
  }
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    if (!el || !gl) return;
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
    if (st.charging) st.charge = Math.min(1, st.charge + dt * 1.6);
    let acc = dt;
    while (acc > 0) { const h = Math.min(1 / 120, acc); step(st, h); acc -= h; }
    render(el.querySelector('#fbCanvas'));
    hud();
  }

  // ---------- التحكم ----------
  const keys = {};
  function onKey(e) {
    const k = e.key.toLowerCase();
    if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
    keys[k] = e.type === 'keydown';
    if (st && !st.over) {
      st.joy.x = (keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a ? 1 : 0);
      st.joy.z = (keys.arrowdown || keys.s ? 1 : 0) - (keys.arrowup || keys.w ? 1 : 0);
      if (k === ' ' && e.type === 'keydown' && !st.charging) { st.charging = true; st.charge = 0; }
      if (k === ' ' && e.type === 'keyup' && st.charging) { st.charging = false; shoot(st); }
    }
  }
  function bindInput() {
    const joy = el.querySelector('#fbJoy'), knob = el.querySelector('#fbKnob'), sb = el.querySelector('#fbShoot');
    let jid = null;
    const setJoy = ev => {
      const r = joy.getBoundingClientRect();
      let dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
      const max = r.width * 0.3, d = Math.hypot(dx, dy);
      if (d > max) { dx = dx / d * max; dy = dy / d * max; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      if (st) { st.joy.x = dx / max; st.joy.z = dy / max; }
    };
    joy.addEventListener('pointerdown', ev => { jid = ev.pointerId; try { joy.setPointerCapture(jid); } catch (e) {} setJoy(ev); ev.preventDefault(); });
    joy.addEventListener('pointermove', ev => { if (ev.pointerId === jid) { setJoy(ev); ev.preventDefault(); } });
    const end = ev => {
      if (ev.pointerId !== jid) return;
      jid = null; knob.style.transform = 'translate(0,0)';
      if (st) { st.joy.x = 0; st.joy.z = 0; }
    };
    joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end); joy.addEventListener('lostpointercapture', end);
    sb.addEventListener('pointerdown', ev => { if (st) { st.charging = true; st.charge = 0; } ev.preventDefault(); });
    sb.addEventListener('pointerup', ev => { if (st && st.charging) { st.charging = false; shoot(st); } ev.preventDefault(); });
    sb.addEventListener('pointercancel', () => { if (st) st.charging = false; });
  }

  // ---------- فتح وقفل ----------
  function onVis() {
    if (!mounted) return;
    if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; }
    else if (!raf && el) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function open() {
    if (mounted) return;
    mounted = true;
    syncLang();
    inject();
    el = markup();
    document.body.appendChild(el);
    try { initGL(el.querySelector('#fbCanvas')); }
    catch (e) {
      el.querySelector('#fbCanvas').outerHTML = '<div class="fb-hint" style="top:45%">' + T.noGL + '</div>';
    }
    st = newState();
    kickoff(st, true);
    bindInput();
    el.querySelector('.fb-back').onclick = close;
    el.querySelector('#fbAgain').onclick = () => {
      el.querySelector('#fbOver').classList.add('hidden');
      st = newState(); kickoff(st, true);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKey);
    document.addEventListener('visibilitychange', onVis);
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function close() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKey);
    document.removeEventListener('visibilitychange', onVis);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    el = null; gl = null; mounted = false; st = null;
  }
  // snapshot: بيرسم فريم ويرجّع لون بكسلات محددة — بيستخدمه الاختبار يتأكد إن الملعب بيتعرض فعلًا.
  function snapshot(pts) {
    if (!el || !gl) return null;
    const cv = el.querySelector('#fbCanvas');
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
  window.WaslaFootball = { open: open, close: close, state: function () { return st; }, snapshot: snapshot };
})();
