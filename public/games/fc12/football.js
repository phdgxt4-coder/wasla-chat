// كورة وصلة — ماتش كورة أركيد جوّه شاشة الألعاب.
// WebGL خام من غير أي مكتبة خارجية: العالم كله (الملعب والخطوط والجول) بيتجمع في بافر واحد،
// والكورة واللاعبين بافرات صغيرة بتتحرك كل فريم. يعني ٦-٧ draw calls في الماتش.
(function () {
  if (window.WaslaFootball) return;
  if (!window.WaslaFc12Sim) { try { console.error('fc12: sim.js missing'); } catch (e) {} return; }
  const SIM = window.WaslaFc12Sim;
  // نص اللعبة بيتبع لغة التطبيق نفسها (عربي افتراضي، وإنجليزي لو الشخص غيّرها).
  const TXT = {
    ar: { you: 'أنت', cpu: 'الكمبيوتر', goal: 'هدف!', conceded: 'جول عليك', over: 'انتهت المباراة', again: 'العب تاني', shoot: 'تسديد', back: 'رجوع', draw: 'تعادل', win: 'كسبت!', lose: 'خسرت', noGL: 'المتصفح ده مش بيدعم WebGL، جرّب متصفح تاني.', hint: 'عصا للحركة، تمرير، بينية، جري — وامسك تسديد تجمّع قوة', turn: 'قلّب الموبايل بالعرض', pass: 'تمرير', sprint: 'جري', through: 'بينية', online: 'أونلاين', create: 'اعمل ماتش', joinRoom: 'ادخل', code: 'الكود', waiting: 'استنى صاحبك يدخل بالكود…', host: 'انت صاحب الغرفة', guest: 'انت الضيف', netLost: 'الاتصال قطع', netBusy: 'مش لاقي غرفة، جرّب تاني', leave: 'اطلع من الغرفة' },
    en: { you: 'You', cpu: 'CPU', goal: 'GOAL!', conceded: 'They scored', over: 'Full time', again: 'Play again', shoot: 'Shoot', back: 'Back', draw: 'Draw', win: 'You win!', lose: 'You lost', noGL: 'This browser has no WebGL. Try another browser.', hint: 'Stick to move, Pass, Through, Sprint — hold Shoot for power', turn: 'Turn the phone sideways', pass: 'Pass', sprint: 'Run', through: 'Through', online: 'Online', create: 'Create match', joinRoom: 'Join', code: 'Code', waiting: 'Waiting for your friend to join…', host: 'You are the host', guest: 'You are the guest', netLost: 'Connection lost', netBusy: 'No room, try again', leave: 'Leave room' },
  };
  let T = TXT.ar;
  function syncLang() {
    const code = (window.WaslaLang && window.WaslaLang.current && window.WaslaLang.current()) || 'ar';
    T = TXT[code] || TXT.ar;
  }
  const DEG = Math.PI / 180;
  // كل حاجة اللعبة محتاجاها جوه فولدر واحد (fc12): الكود والموديلات والصور والأصوات.
  const BASE = (function () {
    try {
      const s = document.currentScript || document.querySelector('script[src*="fc12/football.js"]');
      if (s && s.src) return s.src.replace(/football\.js.*$/, '');
    } catch (e) { /* ignore */ }
    return '/games/fc12/';
  })();
  const A = { goal: null, ball: null, grass: null, player: null, playerOn: true, playerRot: 0, snd: {} };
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
  function modelS(out, tx, ty, tz, ry, sx, sy, sz) {
    const c = Math.cos(ry || 0), sn = Math.sin(ry || 0);
    out[0] = c * sx; out[1] = 0; out[2] = -sn * sx; out[3] = 0;
    out[4] = 0; out[5] = sy; out[6] = 0; out[7] = 0;
    out[8] = sn * sz; out[9] = 0; out[10] = c * sz; out[11] = 0;
    out[12] = tx; out[13] = ty; out[14] = tz; out[15] = 1;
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
  function Builder() { this.p = []; this.n = []; this.c = []; this.uv = []; }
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
  // نفس الـquad بس بيحمل uv معاه (للنجيلة المصوّرة)
  Builder.prototype.quadUV = function (a, b2, c, d, col) {
    const P = [a, b2, c, a, c, d];
    for (const v of P) { this.p.push(v[0], v[1], v[2]); this.n.push(0, 1, 0); this.c.push(col[0], col[1], col[2]); this.uv.push(v[3], v[4]); }
  };

  // ---------- WebGL ----------
  const VS = 'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;uniform mat4 uM;uniform mat4 uVP;varying vec3 vN;varying vec3 vC;varying vec3 vW;void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;vN=mat3(uM)*aN;vC=aC;gl_Position=uVP*w;}';
  const FS = 'precision mediump float;varying vec3 vN;varying vec3 vC;varying vec3 vW;uniform vec3 uEye;uniform vec3 uFog;uniform float uAlpha;void main(){vec3 n=normalize(vN);vec3 L=normalize(vec3(-0.42,0.86,0.35));float d=max(dot(n,L),0.0);float amb=0.46;float rim=pow(1.0-max(dot(n,normalize(uEye-vW)),0.0),2.0)*0.18;vec3 col=vC*(amb+d*0.78)+rim;float f=clamp((length(uEye-vW)-46.0)/40.0,0.0,1.0);col=mix(col,uFog,f*0.85);gl_FragColor=vec4(col,uAlpha);}';
  const VS2 = 'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;attribute vec2 aUV;uniform mat4 uM;uniform mat4 uVP;varying vec3 vN;varying vec3 vC;varying vec3 vW;varying vec2 vUV;void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;vN=mat3(uM)*aN;vC=aC;vUV=aUV;gl_Position=uVP*w;}';
  const FS2 = 'precision mediump float;varying vec3 vN;varying vec3 vC;varying vec3 vW;varying vec2 vUV;uniform sampler2D uTex;uniform vec3 uEye;uniform vec3 uFog;uniform float uAlpha;void main(){vec4 tx=texture2D(uTex,vUV);vec3 n=normalize(vN);vec3 L=normalize(vec3(-0.42,0.86,0.35));float d=max(dot(n,L),0.0);float amb=0.5;vec3 col=tx.rgb*vC*(amb+d*0.7);float f=clamp((length(uEye-vW)-46.0)/40.0,0.0,1.0);col=mix(col,uFog,f*0.85);gl_FragColor=vec4(col,uAlpha*tx.a);}';
  const VS4 = 'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;attribute vec2 aUV;attribute vec4 aT;uniform mat4 uM;uniform mat4 uVP;varying vec3 vN;varying vec3 vT;varying vec3 vB;varying vec3 vW;varying vec2 vUV;void main(){vec4 w=uM*vec4(aP,1.0);vW=w.xyz;mat3 R=mat3(uM);vec3 n=normalize(R*aN);vec3 t=normalize(R*aT.xyz);vN=n;vT=t;vB=cross(n,t)*aT.w;vUV=aUV;gl_Position=uVP*w;}';
  const FS4 = 'precision mediump float;varying vec3 vN;varying vec3 vT;varying vec3 vB;varying vec3 vW;varying vec2 vUV;uniform sampler2D uTex;uniform sampler2D uNorm;uniform sampler2D uRough;uniform vec3 uTint;uniform vec3 uEye;uniform vec3 uFog;uniform float uAlpha;uniform float uHasN;void main(){vec4 tx=texture2D(uTex,vUV);vec3 n=normalize(vN);if(uHasN>0.5){vec3 tn=texture2D(uNorm,vUV).xyz*2.0-1.0;n=normalize(normalize(vT)*tn.x+normalize(vB)*tn.y+n*tn.z);}float rough=texture2D(uRough,vUV).g;vec3 L=normalize(vec3(-0.42,0.86,0.35));vec3 V=normalize(uEye-vW);vec3 H=normalize(L+V);float d=max(dot(n,L),0.0);float shin=mix(140.0,10.0,rough);float spec=pow(max(dot(n,H),0.0),shin)*mix(0.5,0.04,rough);vec3 col=tx.rgb*uTint*(0.5+d*0.7)+vec3(spec);float f=clamp((length(uEye-vW)-46.0)/40.0,0.0,1.0);col=mix(col,uFog,f*0.85);gl_FragColor=vec4(col,uAlpha*tx.a);}';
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
  // شيدر اللاعب المجسّم: العضم بيحرّك الرؤوس (skin) والتكستشر بيتلوّن بلون الفريق.
  const VS3 = 'attribute vec3 aP;attribute vec3 aN;attribute vec2 aUV;attribute vec4 aJ;attribute vec4 aW;uniform mat4 uM;uniform mat4 uVP;uniform mat4 uJ[24];varying vec3 vN;varying vec3 vW;varying vec2 vUV;void main(){mat4 sk=uJ[int(aJ.x)]*aW.x+uJ[int(aJ.y)]*aW.y+uJ[int(aJ.z)]*aW.z+uJ[int(aJ.w)]*aW.w;vec4 lp=sk*vec4(aP,1.0);vec3 ln=mat3(sk)*aN;vec4 w=uM*lp;vW=w.xyz;vN=normalize(mat3(uM)*ln);vUV=aUV;gl_Position=uVP*w;}';
  const FS3 = 'precision mediump float;varying vec3 vN;varying vec3 vW;varying vec2 vUV;uniform sampler2D uTex;uniform vec3 uTint;uniform float uMix;uniform vec3 uEye;uniform vec3 uFog;uniform float uAlpha;void main(){vec4 tx=texture2D(uTex,vUV);vec3 n=normalize(vN);vec3 L=normalize(vec3(-0.42,0.86,0.35));float d=max(dot(n,L),0.0);float amb=0.5;vec3 base=mix(tx.rgb,tx.rgb*uTint*1.25,uMix);vec3 col=base*(amb+d*0.72);float f=clamp((length(uEye-vW)-46.0)/40.0,0.0,1.0);col=mix(col,uFog,f*0.85);gl_FragColor=vec4(col,uAlpha);}';
  function program3(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS3));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS3));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link3: ' + gl.getProgramInfoLog(p));
    return p;
  }
  function program2(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS2));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS2));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link2: ' + gl.getProgramInfoLog(p));
    return p;
  }
  // mesh مصوّر: positions + uv + colors مع index buffer (draw call واحد)
  function program4(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS4));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS4));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link4: ' + gl.getProgramInfoLog(p));
    return p;
  }
  function uploadUV(m, tex) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.p.concat(m.uv || [], m.c)), gl.STATIC_DRAW);
    const idx = m.idx && m.idx.length ? m.idx : Array.from({ length: m.p.length / 3 }, (_, i) => i);
    const ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    return { buf, ibuf, count: idx.length, vcount: m.p.length / 3, tex };
  }
  // تانجنت لكل رأس من الإحداثيات والـuv: بيربط خريطة النورمال بالمجسّم
  function tangents(m) {
    const n = m.p.length / 3, P = m.p, N = m.n, UV = m.uv, I = m.idx;
    const tx = new Float32Array(n), ty = new Float32Array(n), tz = new Float32Array(n), hd = new Float32Array(n);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i], b = I[i + 1], c = I[i + 2];
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
      const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      const uax = UV[a * 2], uay = UV[a * 2 + 1];
      const du1 = UV[b * 2] - uax, dv1 = UV[b * 2 + 1] - uay;
      const du2 = UV[c * 2] - uax, dv2 = UV[c * 2 + 1] - uay;
      let r = du1 * dv2 - du2 * dv1;
      if (Math.abs(r) < 1e-9) r = 1e-9;
      const fx = (e1x * dv2 - e2x * dv1) / r, fy = (e1y * dv2 - e2y * dv1) / r, fz = (e1z * dv2 - e2z * dv1) / r;
      const gx = (e2x * du1 - e1x * du2) / r, gy = (e2y * du1 - e1y * du2) / r, gz = (e2z * du1 - e1z * du2) / r;
      for (const k of [a, b, c]) {
        tx[k] += fx; ty[k] += fy; tz[k] += fz;
        const cx = N[k * 3 + 1] * gz - N[k * 3 + 2] * gy;
        const cy = N[k * 3 + 2] * gx - N[k * 3] * gz;
        const cz = N[k * 3] * gy - N[k * 3 + 1] * gx;
        hd[k] += (cx * fx + cy * fy + cz * fz) < 0 ? -1 : 1;
      }
    }
    const out = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      const nx = N[k * 3], ny = N[k * 3 + 1], nz = N[k * 3 + 2];
      let x = tx[k], y = ty[k], z = tz[k];
      const d = x * nx + y * ny + z * nz;
      x -= nx * d; y -= ny * d; z -= nz * d;
      let l = Math.hypot(x, y, z);
      if (l < 1e-6) { x = ny; y = -nx; z = 0; l = Math.hypot(x, y, z) || 1; }
      out[k * 4] = x / l; out[k * 4 + 1] = y / l; out[k * 4 + 2] = z / l; out[k * 4 + 3] = hd[k] < 0 ? -1 : 1;
    }
    return out;
  }
  function solidTex(r, g, b) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  // كورة بإضاءة كاملة: لون + نورمال + خشونة
  function uploadBall(m, tex, texN, texR) {
    const n = m.p.length / 3, T = tangents(m);
    const arr = new Float32Array(n * 12);
    for (let i = 0; i < n; i++) {
      const o = i * 12;
      arr[o] = m.p[i * 3]; arr[o + 1] = m.p[i * 3 + 1]; arr[o + 2] = m.p[i * 3 + 2];
      arr[o + 3] = m.n[i * 3]; arr[o + 4] = m.n[i * 3 + 1]; arr[o + 5] = m.n[i * 3 + 2];
      arr[o + 6] = m.uv[i * 2]; arr[o + 7] = m.uv[i * 2 + 1];
      arr[o + 8] = T[i * 4]; arr[o + 9] = T[i * 4 + 1]; arr[o + 10] = T[i * 4 + 2]; arr[o + 11] = T[i * 4 + 3];
    }
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(m.idx), gl.STATIC_DRAW);
    return { buf: b, ibuf: ib, count: m.idx.length, vcount: n, tex, texN, texR, hasN: texN ? 1 : 0 };
  }
  function makeTex(img, repeat) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    const pot = (img.width & (img.width - 1)) === 0 && (img.height & (img.height - 1)) === 0;
    if (pot) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    return t;
  }
  function loadImage(url) {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(url)); im.src = url; });
  }

  // ---------- قراءة glb (بدون أي مكتبة) ----------
  function glbParse(buf) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546C67) return null;
    let off = 12, js = null, bin = null;
    while (off + 8 <= buf.byteLength) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      if (type === 0x4E4F534A) js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
      else if (type === 0x004E4942) bin = new Uint8Array(buf, off + 8, len);
      off += 8 + len;
    }
    return js && bin ? { js, bin } : null;
  }
  function glbAccessor(g, i) {
    const a = g.js.accessors[i], bv = g.js.bufferViews[a.bufferView];
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }[a.type];
    const CT = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const start = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || 0;
    const bpe = CT.BYTES_PER_ELEMENT;
    if (stride && stride !== comps * bpe) {
      // الـaccessor متشابك مع غيره في نفس الـbufferView: بنفكّه هنا
      const out = new CT(a.count * comps);
      const dv = new DataView(g.bin.buffer, g.bin.byteOffset + start);
      const get = { 5126: 'getFloat32', 5125: 'getUint32', 5123: 'getUint16', 5121: 'getUint8' }[a.componentType];
      for (let v = 0; v < a.count; v++) for (let c = 0; c < comps; c++) out[v * comps + c] = dv[get](v * stride + c * bpe, true);
      return { arr: out, comps: comps, count: a.count };
    }
    return { arr: new CT(g.bin.buffer, g.bin.byteOffset + start, a.count * comps), comps: comps, count: a.count };
  }
  function mul4(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function nodeMatrix(nd) {
    if (nd.matrix) return new Float32Array(nd.matrix);
    const t = nd.translation || [0, 0, 0], r = nd.rotation || [0, 0, 0, 1], sc = nd.scale || [1, 1, 1];
    const x = r[0], y = r[1], z = r[2], w = r[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    return new Float32Array([
      (1 - (yy + zz)) * sc[0], (xy + wz) * sc[0], (xz - wy) * sc[0], 0,
      (xy - wz) * sc[1], (1 - (xx + zz)) * sc[1], (yz + wx) * sc[1], 0,
      (xz + wy) * sc[2], (yz - wx) * sc[2], (1 - (xx + yy)) * sc[2], 0,
      t[0], t[1], t[2], 1,
    ]);
  }
  // كل الـprimitives بتتجمّع في mesh واحد (positions + normals + colors) = draw call واحد لكل جول.
  function glbMerge(g, opts) {
    opts = opts || {};
    const out = { p: [], n: [], c: [], idx: [], uv: [], parts: [] };
    const id = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const scene = g.js.scenes ? g.js.scenes[g.js.scene || 0] : null;
    const roots = scene ? scene.nodes : (g.js.nodes || []).map((_, i) => i);
    const pushPrim = (pr, m, color) => {
      const pos = glbAccessor(g, pr.attributes.POSITION);
      const nrm = pr.attributes.NORMAL != null ? glbAccessor(g, pr.attributes.NORMAL) : null;
      const uv = pr.attributes.TEXCOORD_0 != null ? glbAccessor(g, pr.attributes.TEXCOORD_0) : null;
      const base = out.p.length / 3;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.arr[i * 3], y = pos.arr[i * 3 + 1], z = pos.arr[i * 3 + 2];
        out.p.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        if (nrm) {
          const nx = nrm.arr[i * 3], ny = nrm.arr[i * 3 + 1], nz = nrm.arr[i * 3 + 2];
          const ax = m[0] * nx + m[4] * ny + m[8] * nz, ay = m[1] * nx + m[5] * ny + m[9] * nz, az = m[2] * nx + m[6] * ny + m[10] * nz;
          const l = Math.hypot(ax, ay, az) || 1;
          out.n.push(ax / l, ay / l, az / l);
        } else out.n.push(0, 1, 0);
        if (uv) out.uv.push(uv.arr[i * 2], uv.arr[i * 2 + 1]);
        out.c.push(color[0], color[1], color[2]);
      }
      if (pr.indices != null) {
        const ix = glbAccessor(g, pr.indices);
        for (let i = 0; i < ix.count; i++) out.idx.push(base + ix.arr[i]);
      } else {
        for (let i = 0; i < pos.count; i++) out.idx.push(base + i);
      }
    };
    const walk = (ni, parent) => {
      const nd = g.js.nodes[ni];
      if (!nd) return;
      const m = mul4(parent, nodeMatrix(nd));
      if (nd.mesh != null) {
        for (const pr of g.js.meshes[nd.mesh].primitives) {
          const mat = pr.material != null ? g.js.materials[pr.material] : null;
          const f = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor;
          const col = f ? f : [0.82, 0.84, 0.86];
          const tint = opts.tint || 1;
          pushPrim(pr, m, [col[0] * tint, col[1] * tint, col[2] * tint]);
        }
      }
      (nd.children || []).forEach(c => walk(c, m));
    };
    roots.forEach(i => walk(i, id));
    return out;
  }
  // ---------- اللاعب المجسّم: قراءة العضم والحركة من الـglb ----------
  function glbSkin(g) {
    const nodes = g.js.nodes || [];
    let mi = -1;
    for (let i = 0; i < nodes.length; i++) if (nodes[i].mesh != null && nodes[i].skin != null) { mi = i; break; }
    if (mi < 0) return null;
    const pr = g.js.meshes[nodes[mi].mesh].primitives[0];
    const pos = glbAccessor(g, pr.attributes.POSITION);
    const nrm = pr.attributes.NORMAL != null ? glbAccessor(g, pr.attributes.NORMAL) : null;
    const uva = pr.attributes.TEXCOORD_0 != null ? glbAccessor(g, pr.attributes.TEXCOORD_0) : null;
    const jn = pr.attributes.JOINTS_0 != null ? glbAccessor(g, pr.attributes.JOINTS_0) : null;
    const wt = pr.attributes.WEIGHTS_0 != null ? glbAccessor(g, pr.attributes.WEIGHTS_0) : null;
    if (!jn || !wt) return null;
    const cnt = pos.count;
    const P = new Float32Array(cnt * 3), N = new Float32Array(cnt * 3), UV = new Float32Array(cnt * 2);
    const J = new Float32Array(cnt * 4), W = new Float32Array(cnt * 4);
    for (let i = 0; i < cnt; i++) {
      P[i * 3] = pos.arr[i * 3]; P[i * 3 + 1] = pos.arr[i * 3 + 1]; P[i * 3 + 2] = pos.arr[i * 3 + 2];
      if (nrm) { N[i * 3] = nrm.arr[i * 3]; N[i * 3 + 1] = nrm.arr[i * 3 + 1]; N[i * 3 + 2] = nrm.arr[i * 3 + 2]; }
      else { N[i * 3 + 1] = 1; }
      if (uva) { UV[i * 2] = uva.arr[i * 2]; UV[i * 2 + 1] = uva.arr[i * 2 + 1]; }
      let wsum = 0;
      for (let k = 0; k < 4; k++) {
        J[i * 4 + k] = jn.arr[i * 4 + k] || 0;
        W[i * 4 + k] = wt.arr[i * 4 + k] || 0; wsum += W[i * 4 + k];
      }
      if (wsum <= 0) { W[i * 4] = 1; } else if (Math.abs(wsum - 1) > 0.01) { for (let k = 0; k < 4; k++) W[i * 4 + k] /= wsum; }
    }
    let IDX;
    if (pr.indices != null) { const ix = glbAccessor(g, pr.indices); IDX = new Uint16Array(ix.count); for (let i = 0; i < ix.count; i++) IDX[i] = ix.arr[i]; }
    else { IDX = new Uint16Array(cnt); for (let i = 0; i < cnt; i++) IDX[i] = i; }
    const skin = g.js.skins[nodes[mi].skin];
    const joints = skin.joints.slice();
    let ibm = null;
    if (skin.inverseBindMatrices != null) { const a = glbAccessor(g, skin.inverseBindMatrices); ibm = new Float32Array(a.arr); }
    if (!ibm) { ibm = new Float32Array(joints.length * 16); for (let i = 0; i < joints.length; i++) { ibm[i * 16] = 1; ibm[i * 16 + 5] = 1; ibm[i * 16 + 10] = 1; ibm[i * 16 + 15] = 1; } }
    // الحركة: قنوات لكل عظمة (translation/rotation/scale) بمفاتيحها
    const tracks = {};
    let dur = 0;
    const anim = (g.js.animations && g.js.animations[0]) || null;
    if (anim) {
      for (const c of anim.channels) {
        const sm = anim.samplers[c.sampler];
        const ti = glbAccessor(g, sm.input), vo = glbAccessor(g, sm.output);
        const t = ti.arr, v = vo.arr, cps = vo.comps;
        dur = Math.max(dur, t[t.length - 1]);
        (tracks[c.target.node] || (tracks[c.target.node] = {}))[c.target.path] = { t: t, v: v, c: cps };
      }
    }
    return { P, N, UV, J, W, IDX, joints, ibm, tracks, nodes, dur: dur > 0 ? dur : 1, count: cnt, tris: IDX.length / 3 };
  }
  // ترتيب العقد: الأب قبل الابن
  function glbOrder(g) {
    const nodes = g.js.nodes || [];
    const parent = new Array(nodes.length).fill(-1);
    nodes.forEach((nd, i) => (nd.children || []).forEach(c => { parent[c] = i; }));
    const order = [], seen = new Array(nodes.length).fill(false);
    const walk = i => { if (seen[i]) return; if (parent[i] >= 0) walk(parent[i]); seen[i] = true; order.push(i); };
    nodes.forEach((_, i) => walk(i));
    return { parent, order };
  }
  function sampleTrack(tr, t) {
    const T = tr.t, V = tr.v, c = tr.c, n = T.length;
    if (n === 1) return [V[0], V[1], V[2], V[3]].slice(0, c);
    let i = 0;
    while (i < n - 2 && T[i + 1] < t) i++;
    const t0 = T[i], t1 = T[i + 1], u = t1 > t0 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 0;
    const out = new Array(c);
    for (let k = 0; k < c; k++) out[k] = V[i * c + k] * (1 - u) + V[(i + 1) * c + k] * u;
    if (c === 4) {
      const l = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
      for (let k = 0; k < 4; k++) out[k] /= l;
    }
    return out;
  }
  // مصفوفات العضم لوقت معيّن من الحركة (world × inverseBind)
  function skinPose(sd, h, t, out) {
    const world = new Float32Array(h.order.length * 16);
    for (const i of h.order) {
      const nd = sd.nodes[i] || {};
      let tr = nd.translation || [0, 0, 0], rt = nd.rotation || [0, 0, 0, 1], sc = nd.scale || [1, 1, 1];
      const tk = sd.tracks[i];
      if (tk) {
        if (tk.translation) tr = sampleTrack(tk.translation, t);
        if (tk.rotation) rt = sampleTrack(tk.rotation, t);
        if (tk.scale) sc = sampleTrack(tk.scale, t);
      }
      const local = nodeMatrix({ translation: tr, rotation: rt, scale: sc });
      const pi = h.parent[i];
      const m = pi >= 0 ? mul4(world.subarray(pi * 16, pi * 16 + 16), local) : local;
      world.set(m, i * 16);
    }
    for (let j = 0; j < sd.joints.length; j++) {
      const wi = sd.joints[j];
      const w = world.subarray(wi * 16, wi * 16 + 16);
      const b = sd.ibm.subarray(j * 16, j * 16 + 16);
      const m = mul4(w, b);
      out.set(m, j * 16);
    }
    return out;
  }
  function mergeBounds(m) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m.p.length; i += 3) for (let k = 0; k < 3; k++) {
      if (m.p[i + k] < mn[k]) mn[k] = m.p[i + k];
      if (m.p[i + k] > mx[k]) mx[k] = m.p[i + k];
    }
    return { mn, mx };
  }

  // ---------- أبعاد الملعب ----------
  // أبعاد الملعب بتيجي من المحرّك نفسه عشان السيرفر والمتصفح يبقوا على نفس الأرقام
  const { PW, PL, GW, GH, BR, PR } = SIM.consts;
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
    return b;
  }
  // جول احتياطي بسيط لو موديل الـglb ماجاش أو فشل تحميله — اللعبة بتكمل عادي.
  function buildGoalFallback() {
    const b = new Builder();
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
  // نجيلة بتتكسر على الملعب: ١٠ شرايط، uv متكررة عشان الصورة ماتتمطش.
  function buildGrass() {
    const b = new Builder();
    const TILE_X = 6, TILE_Z = 10;
    for (let i = 0; i < 10; i++) {
      const z0 = -PL + i * (PL * 2 / 10), z1 = z0 + PL * 2 / 10;
      const col = i % 2 ? [1, 1, 1] : [0.86, 0.9, 0.86];
      const v0 = i / 10 * TILE_Z, v1 = (i + 1) / 10 * TILE_Z;
      b.quadUV([-PW, 0.004, z0, 0, v0], [PW, 0.004, z0, TILE_X, v0], [PW, 0.004, z1, TILE_X, v1], [-PW, 0.004, z1, 0, v1], col);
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

  // ---------- حالة الماتش (المحرّك في sim.js، بيشتغل هنا وفي السيرفر) ----------
  const SIMH = { snd: function (n, v) { playSnd(n, v); } };
  function newState() { return SIM.create(); }

  // ---------- أونلاين: غرفة على سيرفر Wasla (اللي فيه السوكيت) ----------
  const net = { ws: null, code: '', side: 0, online: false, acc: 0, pShoot: 0, pPass: false, pThrough: false, lastFl: 0 };
  function netSay(t) { const m = el && el.querySelector('#fbNetMsg'); if (m) m.textContent = t; }
  function netPanel(show) { const p = el && el.querySelector('#fbNetP'); if (p) p.classList.toggle('hidden', !show); }
  function netOpen() {
    if (net.ws && net.ws.readyState <= 1) return Promise.resolve(net.ws);
    return new Promise((res, rej) => {
      let ws;
      try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); }
      catch (e) { rej(e); return; }
      net.ws = ws;
      const to = setTimeout(() => { try { ws.close(); } catch (e) {} rej(new Error('timeout')); }, 9000);
      ws.onopen = () => { clearTimeout(to); res(ws); };
      ws.onerror = () => { clearTimeout(to); rej(new Error('ws')); };
      ws.onmessage = ev => { let m = null; try { m = JSON.parse(ev.data); } catch (e) { return; } if (m && (m.type || m.t)) netOn(m); };
      ws.onclose = () => { clearTimeout(to); net.ws = null; if (net.online) { net.online = false; netSay(T.netLost); } };
    });
  }
  function netSend(o) { try { if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(o)); } catch (e) { /* ignore */ } }
  function netPlace(pl) {
    if (!Array.isArray(pl) || pl.length < 66) return;
    for (let i = 0; i < 22; i++) {
      const q = (i < 11 ? st.team : st.foes)[i < 11 ? i : i - 11];
      if (!q) continue;
      q.x = pl[i * 3]; q.z = pl[i * 3 + 1]; q.face = pl[i * 3 + 2];
    }
  }
  function netScore(sc) {
    if (!Array.isArray(sc)) return;
    st.score.you = net.side === 1 ? sc[1] : sc[0];
    st.score.ai = net.side === 1 ? sc[0] : sc[1];
  }
  function netStart() {
    st = newState(); st.twoHuman = true; st.over = false;
    if (net.side === 1) { st.you = st.foes[9]; st.ai = st.team[9]; }
    net.online = true; net.acc = 0; net.lastFl = 0;
    netPanel(false);
    const ov = el.querySelector('#fbOver'); if (ov) ov.classList.add('hidden');
    netSay('');
  }
  function netOn(m) {
    const type = m.type || m.t;
    if (type === 'fc12:room') {
      net.code = m.code || ''; net.side = m.side === 1 ? 1 : 0;
      const c = el.querySelector('#fbCodeEl'); if (c) c.textContent = net.code;
      const box = el.querySelector('#fbCodeBox'); if (box) box.classList.remove('hidden');
      const lv = el.querySelector('#fbLeave'); if (lv) lv.classList.remove('hidden');
      netSay(net.side === 0 ? T.waiting : '');
      return;
    }
    if (type === 'fc12:start') { netStart(); return; }
    if (type === 'fc12:snap') {
      if (!net.online) return;
      netPlace(m.p); netScore(m.sc);
      if (Array.isArray(m.b)) { st.ball.x = m.b[0]; st.ball.y = m.b[1]; st.ball.z = m.b[2]; }
      if (typeof m.tm === 'number') st.time = m.tm;
      if (m.fl && m.fl !== net.lastFl) { net.lastFl = m.fl; st.flash = m.fl === 'conceded' ? 'conceded' : 'goal'; st.flashT = 1; playSnd('cheer', 0.8); }
      else if (!m.fl) net.lastFl = 0;
      if (m.ov) st.over = true;
      return;
    }
    if (type === 'fc12:end') { netScore(m.sc); st.over = true; net.online = false; netSay(''); return; }
    if (type === 'fc12:error') { netSay(m.code === 'full' ? T.netBusy : T.netBusy); netPanel(true); return; }
    if (type === 'fc12:left') { if (net.online) { net.online = false; netSay(T.netLost); } return; }
  }
  function netLeave() {
    if (net.ws && net.code) netSend({ type: 'fc12:leave' });
    net.online = false; net.code = ''; net.side = 0; net.pShoot = 0; net.pPass = false; net.pThrough = false;
    const box = el.querySelector('#fbCodeBox'); if (box) box.classList.add('hidden');
    const lv = el.querySelector('#fbLeave'); if (lv) lv.classList.add('hidden');
    netPanel(false); netSay('');
    const ov = el.querySelector('#fbOver'); if (ov) ov.classList.add('hidden');
    st = newState(); kickoff(st, true);
  }
  // أزرار الماتش في وضع الأونلاين بتتبعت للسيرفر بدل ما تتلعب محليًا
  function netTap(kind, charge) {
    if (!net.online) return false;
    if (kind === 'shoot') net.pShoot = Math.max(0.15, Math.min(1, charge || 0));
    else if (kind === 'pass') net.pPass = true;
    else net.pThrough = true;
    return true;
  }
  function kickoff(s, toYou) { SIM.kickoff(s, toYou, SIMH); }
  function step(s, dt) { SIM.step(s, dt, SIMH); }
  function shoot(s) { SIM.shoot(s, SIMH); }
  function pass(s) { SIM.pass(s, SIMH); }
  function through(s) { SIM.through(s, SIMH); }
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
    + '.fb-foot{position:absolute;left:0;right:0;bottom:0;z-index:3;display:flex;align-items:flex-end;justify-content:space-between;padding:0 14px calc(10px + env(safe-area-inset-bottom));gap:12px;direction:ltr;pointer-events:none}.fb-foot>*{pointer-events:auto}'
    + '.fb-joy{width:118px;height:118px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:radial-gradient(circle at 50% 50%,rgba(255,255,255,.09),rgba(255,255,255,.03));display:grid;place-items:center;touch-action:none}'
    + '.fb-joy i{width:52px;height:52px;border-radius:50%;background:linear-gradient(180deg,#e7c766,#b8942f);box-shadow:0 6px 18px rgba(0,0,0,.45);display:block;transform:translate(0,0)}'
    + '.fb-pad{position:relative;width:196px;height:176px;flex:0 0 auto}'
    + '.fb-btn{position:absolute;border-radius:50%;border:1px solid rgba(231,199,102,.55);color:#20180a;font-weight:900;box-shadow:0 10px 26px rgba(0,0,0,.45);touch-action:none;font-family:inherit}'
    + '.fb-btn:active{transform:scale(.96)}'
    + '.fb-shoot{right:0;bottom:0;width:88px;height:88px;font-size:17px;background:radial-gradient(circle at 50% 35%,#f0d789,#a9832a)}'
    + '.fb-pass{right:96px;bottom:2px;width:62px;height:62px;font-size:13px;background:radial-gradient(circle at 50% 35%,#cfe0f2,#7d93ab);border-color:rgba(200,220,240,.5)}'
    + '.fb-through{right:104px;bottom:76px;width:56px;height:56px;font-size:12px;background:radial-gradient(circle at 50% 35%,#d8e6f6,#6c86a4);border-color:rgba(200,220,240,.45)}'
    + '.fb-power{position:absolute;right:176px;bottom:4px;width:9px;height:84px;border-radius:5px;background:rgba(6,12,18,.6);border:1px solid rgba(255,255,255,.18);overflow:hidden;opacity:0;transition:opacity .12s}'
    + '.fb-power.on{opacity:1}'
    + '.fb-power i{position:absolute;left:0;right:0;bottom:0;height:0%;background:linear-gradient(0deg,#57d47c,#f0d789 55%,#e2604a)}'
    + '.fb-sprint{right:6px;bottom:96px;width:54px;height:54px;font-size:12px;background:radial-gradient(circle at 50% 35%,#b7e6b0,#4f8a52);border-color:rgba(180,230,180,.45);color:#0d1a10}'
    + '.fb-net{position:absolute;z-index:3;left:10px;top:calc(10px + env(safe-area-inset-top));padding:7px 12px;border-radius:12px;border:1px solid rgba(231,199,102,.5);background:rgba(8,14,22,.86);color:#f3e7c8;font:800 12px inherit;font-family:inherit}'
    + '.fb-netp{position:absolute;z-index:6;left:50%;top:50%;transform:translate(-50%,-50%);width:min(320px,86vw);background:linear-gradient(180deg,#141c28,#0b1119);border:1px solid rgba(231,199,102,.35);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:10px;color:#f3e7c8}'
    + '.fb-netp.hidden{display:none}'
    + '.fb-netp h4{margin:0;font-size:15px}'
    + '.fb-netp button{border-radius:12px;border:0;background:linear-gradient(180deg,#f0d789,#b8942f);color:#20180a;font-weight:800;font-size:14px;padding:11px;font-family:inherit}'
    + '.fb-netp .fb-join{display:flex;gap:8px}'
    + '.fb-netp input{flex:1;min-width:0;border-radius:12px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:#f3e7c8;font:800 16px inherit;font-family:inherit;padding:10px;text-align:center;letter-spacing:3px;text-transform:uppercase}'
    + '.fb-netp p{margin:0;font-size:12.5px;color:#9fb0c2;min-height:16px}'
    + '.fb-netp .fb-netx{position:absolute;right:8px;top:6px;background:transparent;color:#9fb0c2;font-size:20px;padding:4px 8px}'
    + '.fb-code{font:900 26px inherit;font-family:inherit;letter-spacing:6px;text-align:center;color:#f0d789}'
    + '.fb-hint{position:absolute;z-index:2;left:0;right:0;top:calc(58px + env(safe-area-inset-top));text-align:center;color:#9fb0c2;font-size:12px;pointer-events:none;padding:0 14px}'
    + '#fbStage{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);transform-origin:center center;overflow:hidden}'
    + '.fb-rot{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;pointer-events:none;background:rgba(5,9,14,.66);color:#f3e7c8;font-weight:800;font-size:19px;line-height:1.8;text-align:center;padding:28px}'
    + '.fb-rot i{display:block;font-style:normal;font-size:34px;margin-bottom:6px;transform:rotate(90deg)}'
    + '.fb-turn{position:absolute;z-index:5;left:50%;top:calc(56px + env(safe-area-inset-top));transform:translateX(-50%);background:rgba(8,14,22,.88);border:1px solid rgba(231,199,102,.45);color:#f3e7c8;font-size:13px;font-weight:700;padding:8px 14px;border-radius:12px;pointer-events:none;white-space:nowrap}'
    + '.fb-turn.hidden{display:none}'
    + '.fb-hint.hidden{display:none}'
    + '.fb-stage.short .fb-joy{width:96px;height:96px}.fb-stage.short .fb-joy i{width:44px;height:44px}'
    + '.fb-stage.short .fb-pad{width:170px;height:152px}'
    + '.fb-stage.short .fb-shoot{width:74px;height:74px;font-size:15px}'
    + '.fb-stage.short .fb-pass{right:82px;width:54px;height:54px;font-size:12px}'
    + '.fb-stage.short .fb-through{right:88px;bottom:66px;width:48px;height:48px;font-size:11px}'
    + '.fb-stage.short .fb-sprint{right:4px;bottom:82px;width:46px;height:46px;font-size:11px}'
    + '.fb-stage.short .fb-power{right:150px;height:70px}'
    + '.fb-stage.short .fb-foot{padding:0 12px calc(8px + env(safe-area-inset-bottom))}'
    + '.fb-stage.short .fb-hint{top:calc(52px + env(safe-area-inset-top));font-size:11px}'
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
  let el = null, gl = null, prog = null, prog2 = null, prog3 = null, prog4 = null, loc = {}, loc2 = {}, loc3 = {}, loc4 = {}, buf = {}, st = null, raf = 0, last = 0, mounted = false;
  let cam = { eye: [0, 20, 30], at: [0, 0, 2] };

  function markup() {
    const d = document.createElement('div');
    d.id = 'fbOverlay';
    d.innerHTML = '<div id="fbStage" class="fb-stage"><canvas id="fbCanvas"></canvas>'
      + '<div class="fb-hud"><button class="fb-back" type="button" aria-label="' + T.back + '">→</button>'
      + '<div class="fb-score"><span>' + T.you + ' <b id="fbYou">0</b></span><span style="opacity:.5">-</span><span class="ai"><b id="fbAI">0</b> ' + T.cpu + '</span></div>'
      + '<div class="fb-time" id="fbTime">2:00</div></div>'
      + '<button class="fb-net" id="fbNetBtn" type="button">' + T.online + '</button>'
      + '<div class="fb-netp hidden" id="fbNetP"><button class="fb-netx" id="fbNetClose" type="button" aria-label="' + T.back + '">×</button>'
      + '<h4>' + T.online + '</h4>'
      + '<button type="button" id="fbCreate">' + T.create + '</button>'
      + '<div class="fb-join"><input id="fbCode" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="' + T.code + '"><button type="button" id="fbJoin">' + T.joinRoom + '</button></div>'
      + '<div class="fb-code hidden" id="fbCodeBox"><span id="fbCodeEl"></span></div>'
      + '<button type="button" class="hidden" id="fbLeave">' + T.leave + '</button>'
      + '<p id="fbNetMsg"></p></div>'
      + '<div class="fb-turn hidden" id="fbTurn">' + T.turn + '</div>'
      + '<div class="fb-flash" id="fbFlash"></div>'
      + '<div class="fb-hint">' + T.hint + '</div>'
      + '<div class="fb-foot"><div class="fb-joy" id="fbJoy"><i id="fbKnob"></i></div>'
      + '<div class="fb-pad"><div class="fb-power" id="fbPower"><i id="fbPowerFill"></i></div>'
      + '<button class="fb-btn fb-sprint" id="fbSprint" type="button">' + T.sprint + '</button>'
      + '<button class="fb-btn fb-through" id="fbThrough" type="button">' + T.through + '</button>'
      + '<button class="fb-btn fb-pass" id="fbPass" type="button">' + T.pass + '</button>'
      + '<button class="fb-btn fb-shoot" id="fbShoot" type="button">' + T.shoot + '</button></div></div>'
      + '<div class="fb-over hidden" id="fbOver"><div class="fb-card"><h3 id="fbOverT">' + T.over + '</h3><p id="fbOverS"></p><button type="button" id="fbAgain">' + T.again + '</button></div></div></div>'
      + '<div class="fb-rot hidden" id="fbRot"><span>' + T.turn + '</span></div>';
    return d;
  }

  function initGL(canvas) {
    gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('no webgl');
    prog = program(gl);
    prog2 = program2(gl);
    try { prog3 = program3(gl); } catch (e) { prog3 = null; }
    try { prog4 = program4(gl); } catch (e) { prog4 = null; }
    gl.useProgram(prog);
    loc = {
      p: gl.getAttribLocation(prog, 'aP'), n: gl.getAttribLocation(prog, 'aN'), c: gl.getAttribLocation(prog, 'aC'),
      M: gl.getUniformLocation(prog, 'uM'), VP: gl.getUniformLocation(prog, 'uVP'),
      eye: gl.getUniformLocation(prog, 'uEye'), fog: gl.getUniformLocation(prog, 'uFog'), alpha: gl.getUniformLocation(prog, 'uAlpha'),
    };
    loc2 = {
      p: gl.getAttribLocation(prog2, 'aP'), n: gl.getAttribLocation(prog2, 'aN'), c: gl.getAttribLocation(prog2, 'aC'), uv: gl.getAttribLocation(prog2, 'aUV'),
      M: gl.getUniformLocation(prog2, 'uM'), VP: gl.getUniformLocation(prog2, 'uVP'),
      eye: gl.getUniformLocation(prog2, 'uEye'), fog: gl.getUniformLocation(prog2, 'uFog'), alpha: gl.getUniformLocation(prog2, 'uAlpha'), tex: gl.getUniformLocation(prog2, 'uTex'),
    };
    if (prog4) {
      loc4 = {
        p: gl.getAttribLocation(prog4, 'aP'), n: gl.getAttribLocation(prog4, 'aN'), uv: gl.getAttribLocation(prog4, 'aUV'), t: gl.getAttribLocation(prog4, 'aT'),
        M: gl.getUniformLocation(prog4, 'uM'), VP: gl.getUniformLocation(prog4, 'uVP'),
        eye: gl.getUniformLocation(prog4, 'uEye'), fog: gl.getUniformLocation(prog4, 'uFog'), alpha: gl.getUniformLocation(prog4, 'uAlpha'),
        tex: gl.getUniformLocation(prog4, 'uTex'), norm: gl.getUniformLocation(prog4, 'uNorm'), rough: gl.getUniformLocation(prog4, 'uRough'),
        tint: gl.getUniformLocation(prog4, 'uTint'), hasN: gl.getUniformLocation(prog4, 'uHasN'),
      };
    }
    if (prog3) {
      loc3 = {
        p: gl.getAttribLocation(prog3, 'aP'), n: gl.getAttribLocation(prog3, 'aN'), uv: gl.getAttribLocation(prog3, 'aUV'),
        j: gl.getAttribLocation(prog3, 'aJ'), w: gl.getAttribLocation(prog3, 'aW'),
        M: gl.getUniformLocation(prog3, 'uM'), VP: gl.getUniformLocation(prog3, 'uVP'), J: gl.getUniformLocation(prog3, 'uJ'),
        eye: gl.getUniformLocation(prog3, 'uEye'), fog: gl.getUniformLocation(prog3, 'uFog'), tex: gl.getUniformLocation(prog3, 'uTex'),
        tint: gl.getUniformLocation(prog3, 'uTint'), mix: gl.getUniformLocation(prog3, 'uMix'), alpha: gl.getUniformLocation(prog3, 'uAlpha'),
      };
    }
    gl.enableVertexAttribArray(loc.p); gl.enableVertexAttribArray(loc.n); gl.enableVertexAttribArray(loc.c);
    if (loc3.p != null) { gl.enableVertexAttribArray(loc3.p); gl.enableVertexAttribArray(loc3.n); gl.enableVertexAttribArray(loc3.uv); gl.enableVertexAttribArray(loc3.j); gl.enableVertexAttribArray(loc3.w); }
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.uniform3f(loc.fog, 0.03, 0.07, 0.1);
    buf.world = upload(gl, buildWorld());
    buf.goalFB = upload(gl, buildGoalFallback());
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
  function drawUV(mesh, alpha) {
    gl.useProgram(prog2);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    const stride = mesh.vcount * 20;
    gl.vertexAttribPointer(loc2.p, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribPointer(loc2.uv, 2, gl.FLOAT, false, 0, mesh.vcount * 12);
    gl.vertexAttribPointer(loc2.c, 3, gl.FLOAT, false, 0, mesh.vcount * 20);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibuf);
    gl.uniformMatrix4fv(loc2.M, false, mm);
    gl.uniformMatrix4fv(loc2.VP, false, vp);
    gl.uniform3fv(loc2.eye, new Float32Array(cam.eye));
    gl.uniform1f(loc2.alpha, alpha == null ? 1 : alpha);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mesh.tex);
    gl.uniform1i(loc2.tex, 0);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, 0, mesh.vcount * 12);
    gl.vertexAttribPointer(loc.c, 3, gl.FLOAT, false, 0, mesh.vcount * 20);
  }
  function uploadSkin(gl, sd) {
    const cnt = sd.count, stride = 16;
    const arr = new Float32Array(cnt * stride);
    for (let i = 0; i < cnt; i++) {
      const o = i * stride;
      arr[o] = sd.P[i * 3]; arr[o + 1] = sd.P[i * 3 + 1]; arr[o + 2] = sd.P[i * 3 + 2];
      arr[o + 3] = sd.N[i * 3]; arr[o + 4] = sd.N[i * 3 + 1]; arr[o + 5] = sd.N[i * 3 + 2];
      arr[o + 6] = sd.UV[i * 2]; arr[o + 7] = sd.UV[i * 2 + 1];
      arr[o + 8] = sd.J[i * 4]; arr[o + 9] = sd.J[i * 4 + 1]; arr[o + 10] = sd.J[i * 4 + 2]; arr[o + 11] = sd.J[i * 4 + 3];
      arr[o + 12] = sd.W[i * 4]; arr[o + 13] = sd.W[i * 4 + 1]; arr[o + 14] = sd.W[i * 4 + 2]; arr[o + 15] = sd.W[i * 4 + 3];
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sd.IDX, gl.STATIC_DRAW);
    return { buf, ibuf, count: sd.IDX.length, stride: stride * 4 };
  }
  function drawBallLit(mesh) {
    gl.useProgram(prog4);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.vertexAttribPointer(loc4.p, 3, gl.FLOAT, false, 48, 0);
    gl.vertexAttribPointer(loc4.n, 3, gl.FLOAT, false, 48, 12);
    gl.vertexAttribPointer(loc4.uv, 2, gl.FLOAT, false, 48, 24);
    gl.vertexAttribPointer(loc4.t, 4, gl.FLOAT, false, 48, 32);
    gl.enableVertexAttribArray(loc4.p); gl.enableVertexAttribArray(loc4.n);
    gl.enableVertexAttribArray(loc4.uv); gl.enableVertexAttribArray(loc4.t);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibuf);
    gl.uniformMatrix4fv(loc4.M, false, mm);
    gl.uniformMatrix4fv(loc4.VP, false, vp);
    gl.uniform3fv(loc4.eye, new Float32Array(cam.eye));
    gl.uniform3f(loc4.fog, 0.03, 0.07, 0.1);
    gl.uniform1f(loc4.alpha, 1);
    gl.uniform3f(loc4.tint, 2.4, 2.4, 2.4);
    gl.uniform1f(loc4.hasN, mesh.hasN ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mesh.tex); gl.uniform1i(loc4.tex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mesh.texN || A.flatN || (A.flatN = solidTex(128, 128, 255))); gl.uniform1i(loc4.norm, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, mesh.texR || A.flatR || (A.flatR = solidTex(180, 180, 180))); gl.uniform1i(loc4.rough, 2);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 48, 0);
    gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, 48, 12);
    gl.vertexAttribPointer(loc.c, 3, gl.FLOAT, false, 48, 0);
  }
  function drawSkinned(mesh, jm, tint, mix) {
    gl.useProgram(prog3);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    const st = mesh.stride;
    gl.vertexAttribPointer(loc3.p, 3, gl.FLOAT, false, st, 0);
    gl.vertexAttribPointer(loc3.n, 3, gl.FLOAT, false, st, 12);
    gl.vertexAttribPointer(loc3.uv, 2, gl.FLOAT, false, st, 24);
    gl.vertexAttribPointer(loc3.j, 4, gl.FLOAT, false, st, 32);
    gl.vertexAttribPointer(loc3.w, 4, gl.FLOAT, false, st, 48);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibuf);
    gl.uniformMatrix4fv(loc3.M, false, mm);
    gl.uniformMatrix4fv(loc3.VP, false, vp);
    gl.uniformMatrix4fv(loc3.J, false, jm);
    gl.uniform3fv(loc3.eye, new Float32Array(cam.eye));
    gl.uniform3f(loc3.fog, 0.03, 0.07, 0.1);
    gl.uniform3fv(loc3.tint, new Float32Array(tint));
    gl.uniform1f(loc3.mix, mix);
    gl.uniform1f(loc3.alpha, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mesh.tex);
    gl.uniform1i(loc3.tex, 0);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, st, 0);
    gl.vertexAttribPointer(loc.n, 3, gl.FLOAT, false, st, 12);
    gl.vertexAttribPointer(loc.c, 3, gl.FLOAT, false, st, 48);
  }
  // ضيف الأونلاين بيشوف الملعب من الجهة التانية، فمحاوره معكوسة
  function camFlip() { return (net.online && net.side === 1) ? -1 : 1; }
  function render(canvas) {
    const w = canvas.clientWidth || 390, h = canvas.clientHeight || 844;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.02, 0.05, 0.08, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const aspect = w / h;
    const fov = 54 * DEG;
    // كاميرا ورا الكورة زي بيس: قريبة ومن فوق شوية، والجول اللي بتهاجمه باين قدّامك.
    const fl = camFlip();
    const bz = clamp(st.ball.z, -PL, PL), bx = clamp(st.ball.x, -PW, PW);
    cam.eye[0] = lerp(cam.eye[0], bx * 0.62, 0.1);
    cam.eye[1] = lerp(cam.eye[1], 9.2, 0.1);
    cam.eye[2] = lerp(cam.eye[2], (bz + 13) * fl, 0.09);
    cam.at[0] = lerp(cam.at[0], bx * 0.8, 0.1);
    cam.at[1] = lerp(cam.at[1], 0.6, 0.1);
    cam.at[2] = lerp(cam.at[2], (bz - 9) * fl, 0.09);
    perspective(proj, fov, aspect, 0.5, 120);
    lookAt(view, cam.eye, cam.at, [0, 1, 0]);
    mul(vp, proj, view);
    gl.uniformMatrix4fv(loc.VP, false, vp);
    gl.uniform3fv(loc.eye, new Float32Array(cam.eye));
    model(mm, 0, 0, 0, 0, 1); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.world, 1);
    if (A.grass) { model(mm, 0, 0, 0, 0, 1); drawUV(A.grass, 1); }
    // الجول: موديله لو اتحمّل، وإلا الجول البسيط المبني في الكود
    for (const sz of [-1, 1]) {
      if (A.goal) {
        modelS(mm, 0, 0, sz * PL, sz > 0 ? Math.PI : 0, A.goal.sx, A.goal.sy, A.goal.sz);
        gl.uniformMatrix4fv(loc.M, false, mm);
        drawMesh(A.goal.mesh, 1);
      } else {
        modelS(mm, 0, 0, 0, 0, 1, 1, 1);
        gl.uniformMatrix4fv(loc.M, false, mm);
        drawMesh(buf.goalFB, 1);
      }
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const everyone = st.team.concat(st.foes);
    for (const e of everyone.map(q => ({ p: q, s: 1.2 })).concat([{ p: st.ball, s: BR * 2.1 }])) {
      model(mm, e.p.x, 0.02, e.p.z, 0, e.s); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.shadow, 0.34);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (A.player && prog3 && A.playerOn) {
      // اللاعب المجسّم بيتحرك بالعضم: كل لاعب ليه فازه في دورة الجري حسب اللي قطعه
      const dur = A.player.sd.dur || 1;
      for (const q of everyone) {
        const px = q._px == null ? q.x : q._px, pz = q._pz == null ? q.z : q._pz;
        const dist = Math.hypot(q.x - px, q.z - pz);
        q._px = q.x; q._pz = q.z;
        if (q._ph == null) q._ph = (q.z * 0.37 + q.x * 0.11) % dur;
        if (dist > 0.0008 || !q._jm) {
          q._ph = (q._ph + dist * 2.6) % dur;
          q._jm = skinPose(A.player.sd, A.player.h, q._ph, q._jm || new Float32Array(A.player.sd.joints.length * 16));
        }
        model(mm, q.x, 0, q.z, q.face + A.playerRot, 1);
        drawSkinned(A.player.mesh, q._jm, st.team.indexOf(q) >= 0 ? C.you : C.ai, 0.78);
      }
    } else {
      for (const q of st.team) { model(mm, q.x, 0, q.z, q.face, 1.12); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.you, 1); }
      for (const q of st.foes) { model(mm, q.x, 0, q.z, q.face, 1.12); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.ai, 1); }
    }
    if (A.ball && prog4) {
      for (const part of A.ball) {
        model(mm, st.ball.x, st.ball.y, st.ball.z, 0, A.ballScale);
        gl.uniformMatrix4fv(loc.M, false, mm);
        drawBallLit(part);
      }
    } else if (A.ball) {
      for (const part of A.ball) {
        model(mm, st.ball.x, st.ball.y, st.ball.z, 0, A.ballScale);
        gl.uniformMatrix4fv(loc.M, false, mm);
        drawUV(part, 1);
      }
    } else {
      model(mm, st.ball.x, st.ball.y, st.ball.z, 0, 1); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.ball, 1);
    }
  }
  function hud() {
    const y = el.querySelector('#fbYou'), a = el.querySelector('#fbAI'), t = el.querySelector('#fbTime');
    if (y) y.textContent = String(st.score.you);
    if (a) a.textContent = String(st.score.ai);
    if (t) { const s = Math.ceil(st.time); t.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
    const f = el.querySelector('#fbFlash');
    if (f) { f.textContent = st.flashT > 0 ? (st.flash === 'goal' ? T.goal : st.flash === 'conceded' ? T.conceded : st.flash) : ''; f.classList.toggle('on', st.flashT > 0); }
    const pw = el.querySelector('#fbPower'), pwf = el.querySelector('#fbPowerFill');
    if (pw && pwf) { pw.classList.toggle('on', !!st.charging); pwf.style.height = Math.round((st.charging ? st.charge : 0) * 100) + '%'; }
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
    // بنعوّض الوقت اللي فات لو الجهاز بطيء: خطوات فيزيا ثابتة لحد ربع ثانية في الفريم،
    // فالفريم الطويل مايحصلش فيه قفزة، والجهاز البطيء مايبقاش بيبطّأ اللعب.
    const raw = (ts - last) / 1000 || 0.016; last = ts;
    const dt = Math.min(0.25, raw);
    if (st.charging) st.charge = Math.min(1, st.charge + dt * 1.6);
    if (net.online) {
      net.acc += dt;
      if (net.acc >= 0.1) {
        net.acc = 0;
        netSend({ type: 'fc12:input', i: { jx: st.joy.x, jz: st.joy.z, sprint: st.sprint, shoot: net.pShoot, pass: net.pPass, through: net.pThrough } });
        net.pShoot = 0; net.pPass = false; net.pThrough = false;
      }
    } else {
      let acc = dt;
      while (acc > 0) { const h = Math.min(1 / 120, acc); step(st, h); acc -= h; }
    }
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
      const fl = camFlip();
      st.joy.x = fl * ((keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a ? 1 : 0));
      st.joy.z = fl * ((keys.arrowdown || keys.s ? 1 : 0) - (keys.arrowup || keys.w ? 1 : 0));
      if (k === ' ' && e.type === 'keydown' && !st.charging) { st.charging = true; st.charge = 0; }
      if (k === ' ' && e.type === 'keyup' && st.charging) { st.charging = false; if (!netTap('shoot', st.charge)) shoot(st); }
      if (k === 'p' && e.type === 'keydown' && !netTap('pass')) pass(st);
      if (k === 'o' && e.type === 'keydown' && !netTap('through')) through(st);
      if (k === 'shift') st.sprint = e.type === 'keydown';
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
      // في الوضع الرأسي المسرح بيلف 90 درجة، فبنحوّل حركة الصباع لمحاور المسرح نفسه
      const portrait = window.innerHeight > window.innerWidth;
      const lx = portrait ? dy : dx, ly = portrait ? -dx : dy;
      knob.style.transform = 'translate(' + lx + 'px,' + ly + 'px)';
      // الكاميرا ورا الجول بتاعنا: فوق = قدّام، يمين = يمين الشاشة
      if (st) { const fl = camFlip(); st.joy.x = fl * lx / max; st.joy.z = fl * ly / max; }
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
    sb.addEventListener('pointerup', ev => { if (st && st.charging) { st.charging = false; if (!netTap('shoot', st.charge)) shoot(st); } ev.preventDefault(); });
    sb.addEventListener('pointercancel', () => { if (st) st.charging = false; });
    const pb = el.querySelector('#fbPass'), spb = el.querySelector('#fbSprint'), tb = el.querySelector('#fbThrough');
    if (pb) pb.addEventListener('pointerdown', ev => { if (st && !st.over && !netTap('pass')) pass(st); ev.preventDefault(); });
    if (tb) tb.addEventListener('pointerdown', ev => { if (st && !st.over && !netTap('through')) through(st); ev.preventDefault(); });
    if (spb) {
      const on = ev => { if (st) st.sprint = true; ev.preventDefault(); };
      const off = () => { if (st) st.sprint = false; };
      spb.addEventListener('pointerdown', on);
      spb.addEventListener('pointerup', off);
      spb.addEventListener('pointercancel', off);
      spb.addEventListener('lostpointercapture', off);
    }
    const nb = el.querySelector('#fbNetBtn'), cp = el.querySelector('#fbCreate'), jb = el.querySelector('#fbJoin');
    const ci = el.querySelector('#fbCode'), nc = el.querySelector('#fbNetClose');
    if (nb) nb.onclick = () => { netPanel(true); netSay(''); };
    if (nc) nc.onclick = () => netPanel(false);
    const lb = el.querySelector('#fbLeave'); if (lb) lb.onclick = () => netLeave();
    if (ci) ci.addEventListener('input', () => { ci.value = ci.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
    if (cp) cp.onclick = () => { netSay('…'); netOpen().then(() => netSend({ type: 'fc12:create' })).catch(() => netSay(T.netLost)); };
    if (jb) jb.onclick = () => {
      const c = (ci && ci.value || '').trim().toUpperCase();
      if (c.length < 4) { netSay(T.code); return; }
      netSay('…');
      netOpen().then(() => netSend({ type: 'fc12:join', code: c })).catch(() => netSay(T.netLost));
    };
  }

  // ---------- تحميل الأصول (كل حاجة لوحدها: لو واحدة فشلت اللعبة بتكمل) ----------
  function playSnd(name, vol) {
    const a = A.snd[name];
    if (!a) return;
    try { a.currentTime = 0; a.volume = vol == null ? 0.75 : vol; const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* ignore */ }
  }
  function loadAssets() {
    for (const k of ['kick', 'whistle-kickoff', 'whistle-fulltime', 'cheer']) {
      try { const a = new Audio(BASE + 'assets/' + k + '.mp3'); a.preload = 'auto'; A.snd[k] = a; } catch (e) { /* ignore */ }
    }
    loadImage(BASE + 'assets/grass.jpg')
      .then(im => { if (gl) A.grass = uploadUV(buildGrass(), makeTex(im, true)); })
      .catch(() => { /* النجيلة المصوّرة اختيارية */ });
    fetch(BASE + 'assets/goal.glb').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('goal')))
      .then(buf => {
        const g = glbParse(buf);
        if (!g || !gl) return;
        const merged = glbMerge(g);
        if (!merged.idx.length) return;
        const bb = mergeBounds(merged);
        const w = bb.mx[0] - bb.mn[0], h = bb.mx[1] - bb.mn[1];
        if (!(w > 0) || !(h > 0)) return;
        A.goal = {
          mesh: upload(gl, merged),
          sx: GW / w, sy: GH / h, sz: (GW / w) * 0.55,
          y: -bb.mn[1] * (GH / h),
        };
      })
      .catch(() => { /* الجول المبني في الكود بيفضل شغال */ });
    fetch(BASE + 'assets/player-run-low.glb').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('player')))
      .then(buf => {
        const g = glbParse(buf);
        if (!g || !gl || !prog3) return;
        const sd = glbSkin(g);
        if (!sd) return;
        const mesh = uploadSkin(gl, sd);
        const mat = g.js.materials && g.js.materials[0];
        const texRef = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorTexture;
        const img = texRef != null ? g.js.images[g.js.textures[texRef.index].source] : null;
        const done = tex => { A.player = { sd: sd, h: glbOrder(g), mesh: { buf: mesh.buf, ibuf: mesh.ibuf, count: mesh.count, stride: mesh.stride, tex: tex } }; };
        if (img && img.bufferView != null) {
          const bv = g.js.bufferViews[img.bufferView];
          const blob = new Blob([new Uint8Array(g.bin.buffer, g.bin.byteOffset + (bv.byteOffset || 0), bv.byteLength)], { type: img.mimeType || 'image/png' });
          const u = URL.createObjectURL(blob);
          loadImage(u).then(im => { URL.revokeObjectURL(u); done(makeTex(im, false)); }).catch(() => done(makeTex(null, false)));
        } else done(makeTex(null, false));
      })
      .catch(() => { /* اللاعب المكعّب بيفضل شغال لو الملف ماجاش */ });
    fetch(BASE + 'assets/ball-tex.glb').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('ball')))
      .then(buf => {
        const g = glbParse(buf);
        if (!g || !gl) return;
        const merged = glbMerge(g);
        const bb = mergeBounds(merged);
        const rad = Math.max(bb.mx[0] - bb.mn[0], bb.mx[1] - bb.mn[1]) / 2 || 1;
        const parts = [];
        for (const pr of g.js.meshes[0].primitives) {
          const one = glbMerge({ js: { ...g.js, nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0, meshes: [{ primitives: [pr] }] }, bin: g.bin }, { tint: 2.4 });
          if (!one.idx.length) continue;
          const tex = pr.material != null && g.js.materials[pr.material] && g.js.materials[pr.material].pbrMetallicRoughness.baseColorTexture;
          if (tex == null) continue;
          const img = g.js.images[g.js.textures[tex.index].source];
          const bv = g.js.bufferViews[img.bufferView];
          const blob = new Blob([new Uint8Array(g.bin.buffer, g.bin.byteOffset + (bv.byteOffset || 0), bv.byteLength)], { type: img.mimeType || 'image/png' });
          const u = URL.createObjectURL(blob);
          parts.push({ one, url: u });
        }
        if (!parts.length) return;
        A.ballScale = BR / rad;
        const lit = Promise.all([
          loadImage(BASE + 'assets/ball-normal.jpg').then(im => makeTex(im, false)).catch(() => null),
          loadImage(BASE + 'assets/ball-rough.jpg').then(im => makeTex(im, false)).catch(() => null),
        ]);
        return Promise.all(parts.map(pt => Promise.all([loadImage(pt.url), lit]).then(([im, l]) => {
          URL.revokeObjectURL(pt.url);
          return uploadBall(pt.one, makeTex(im, false), l[0], l[1]);
        })))
          .then(meshes => { A.ball = meshes; });
      })
      .catch(() => { /* كورة الكود البسيطة بيفضل شغالة */ });
  }

  // ---------- فتح وقفل ----------
  // اللعبة بالعرض: بنلف المسرح لو التليفون واقف، وبنحاول نقفل الشاشة على العرض.
  let started = false;
  function startHintClear() {
    const done = () => { if (started) return; started = true; layoutStage(); };
    if (!el) return;
    el.addEventListener('pointerdown', done, { once: true, passive: true });
    el.addEventListener('keydown', done, { once: true });
  }
  function layoutStage() {
    if (!el) return;
    const stage = el.querySelector('#fbStage');
    if (!stage) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const portrait = vh > vw;
    const w = portrait ? vh : vw, h = portrait ? vw : vh;
    stage.style.width = w + 'px';
    stage.style.height = h + 'px';
    stage.style.transform = 'translate(-50%,-50%)' + (portrait ? ' rotate(90deg)' : '');
    stage.classList.toggle('short', h < 470);
    // تلميح اللف بيبقى بره المسرح الملفوف عشان يتقرأ، واللي جوّه بيتشال خلاص
    const turn = el.querySelector('#fbTurn');
    if (turn) turn.classList.add('hidden');
    const rot = el.querySelector('#fbRot');
    if (rot) rot.classList.toggle('hidden', !portrait || started);
    // وهو واقف بنقول له يقلّب بس، ومش بنكدّس سطرين فوق بعض
    const tip = el.querySelector('.fb-hint');
    if (tip) tip.classList.toggle('hidden', portrait);
  }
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
    layoutStage();
    startHintClear();
    window.addEventListener('resize', layoutStage);
    window.addEventListener('orientationchange', layoutStage);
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
    loadAssets();
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function close() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKey);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', layoutStage);
    window.removeEventListener('orientationchange', layoutStage);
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
  window.WaslaFootball = {
    open: open, close: close, state: function () { return st; }, snapshot: snapshot,
    shoot: function () { if (st) shoot(st); }, pass: function () { if (st) pass(st); }, through: function () { if (st) through(st); },
    // بيحرّك الماتش من غير رسم — للاختبار السريع بس
    online: function () { return { online: net.online, side: net.side, code: net.code, ws: !!net.ws }; },
    skinDebug: function () {
      if (!A.player) return null;
      const sd = A.player.sd, h = A.player.h;
      const jm = skinPose(sd, h, 0, new Float32Array(sd.joints.length * 16));
      let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < sd.count; i += 7) {
        const p = [sd.P[i * 3], sd.P[i * 3 + 1], sd.P[i * 3 + 2]];
        const o = [0, 0, 0];
        for (let k = 0; k < 4; k++) {
          const j = sd.J[i * 4 + k], w = sd.W[i * 4 + k];
          if (!w) continue;
          const m = jm.subarray(j * 16, j * 16 + 16);
          for (let r = 0; r < 3; r++) o[r] += w * (m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
        }
        for (let r = 0; r < 3; r++) { mn[r] = Math.min(mn[r], o[r]); mx[r] = Math.max(mx[r], o[r]); }
      }
      const i0 = 0;
      return { mn: mn.map(v => Math.round(v * 100) / 100), mx: mx.map(v => Math.round(v * 100) / 100), j0: Array.from(jm.subarray(0, 16)).map(v => Math.round(v * 1000) / 1000), count: sd.count, jmLen: jm.length, P0: [sd.P[0], sd.P[1], sd.P[2]], J0: [sd.J[0], sd.J[1], sd.J[2], sd.J[3]], W0: [sd.W[0], sd.W[1], sd.W[2], sd.W[3]], N0: [sd.N[0], sd.N[1], sd.N[2]], UV0: [sd.UV[0], sd.UV[1]] };
    },
    setPlayer: function (on) { A.playerOn = !!on; return A.playerOn; },
    player: function () { return A.player ? { loaded: true, tris: A.player.sd.tris, joints: A.player.sd.joints.length, dur: A.player.sd.dur, keys: Object.keys(A.player.sd.tracks).length } : { loaded: false }; },
    sim: function (secs) { const dt = 1 / 60; for (let t = 0; t < secs && st && !st.over; t += dt) step(st, dt); return st; },
    assets: function () { return { goal: !!A.goal, ball: !!A.ball, grass: !!A.grass, sounds: Object.keys(A.snd) }; },
    shoot: function () { if (st && !st.over) shoot(st); },
  };
})();
