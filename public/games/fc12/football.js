// كورة وصلة — ماتش كورة أركيد جوّه شاشة الألعاب.
// WebGL خام من غير أي مكتبة خارجية: العالم كله (الملعب والخطوط والجول) بيتجمع في بافر واحد،
// والكورة واللاعبين بافرات صغيرة بتتحرك كل فريم. يعني ٦-٧ draw calls في الماتش.
(function () {
  if (window.WaslaFootball) return;
  // نص اللعبة بيتبع لغة التطبيق نفسها (عربي افتراضي، وإنجليزي لو الشخص غيّرها).
  const TXT = {
    ar: { you: 'أنت', cpu: 'الكمبيوتر', goal: 'هدف!', conceded: 'جول عليك', over: 'انتهت المباراة', again: 'العب تاني', shoot: 'شوط', back: 'رجوع', draw: 'تعادل', win: 'كسبت!', lose: 'خسرت', noGL: 'المتصفح ده مش بيدعم WebGL، جرّب متصفح تاني.', hint: 'عصا للحركة، تمرير، بينية، جري — وامسك الشوط تجمّع قوة', turn: 'قلّب الموبايل بالعرض', pass: 'تمرير', sprint: 'جري', through: 'بينية' },
    en: { you: 'You', cpu: 'CPU', goal: 'GOAL!', conceded: 'They scored', over: 'Full time', again: 'Play again', shoot: 'Shoot', back: 'Back', draw: 'Draw', win: 'You win!', lose: 'You lost', noGL: 'This browser has no WebGL. Try another browser.', hint: 'Stick to move, Pass, Through, Sprint — hold Shoot for power', turn: 'Turn the phone sideways', pass: 'Pass', sprint: 'Run', through: 'Through' },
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
  const A = { goal: null, ball: null, grass: null, snd: {} };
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
  function program2(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS2));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS2));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link2: ' + gl.getProgramInfoLog(p));
    return p;
  }
  // mesh مصوّر: positions + uv + colors مع index buffer (draw call واحد)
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
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const CT = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const start = (bv.byteOffset || 0) + (a.byteOffset || 0);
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
  function mergeBounds(m) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m.p.length; i += 3) for (let k = 0; k < 3; k++) {
      if (m.p[i + k] < mn[k]) mn[k] = m.p[i + k];
      if (m.p[i + k] > mx[k]) mx[k] = m.p[i + k];
    }
    return { mn, mx };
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

  // ---------- حالة الماتش ----------
  // ١١ ضد ١١: كل لاعب عنده دوره ومكانه في الخطة، والفريق كله بيتحرك مع الكورة.
  const FORM = [
    { role: 'gk', x: 0, f: 0.03 },
    { role: 'def', x: -8.5, f: 0.24 }, { role: 'def', x: -3, f: 0.30 }, { role: 'def', x: 3, f: 0.30 }, { role: 'def', x: 8.5, f: 0.24 },
    { role: 'mid', x: -7, f: 0.52 }, { role: 'mid', x: -2.5, f: 0.58 }, { role: 'mid', x: 2.5, f: 0.58 }, { role: 'mid', x: 7, f: 0.52 },
    { role: 'att', x: -3.5, f: 0.78 }, { role: 'att', x: 3.5, f: 0.78 },
  ];
  function mkPlayer(team, i) {
    const f = FORM[i];
    return { team, idx: i, role: f.role, x: f.x, z: 0, vx: 0, vz: 0, face: team ? 0 : Math.PI, home: { x: f.x, z: 0 }, cd: 0 };
  }
  function homeOf(p, ball) {
    const f = FORM[p.idx];
    // team 0 بيدافع على جول +z وبيهاجم -z، وteam 1 العكس
    const dir = p.team === 0 ? 1 : -1;
    let z = dir * (PL - 2 * PL * f.f);
    let x = f.x * (p.team === 0 ? 1 : -1);
    // الفريق كله بيميل ناحية الكورة
    z += clamp(ball.z * 0.42, -9, 9);
    x += clamp(ball.x * 0.22, -4, 4);
    return { x: clamp(x, -PW + 1, PW - 1), z: clamp(z, -PL + 1.5, PL - 1.5) };
  }
  function newState() {
    const you = [], foe = [];
    for (let i = 0; i < 11; i++) { you.push(mkPlayer(0, i)); foe.push(mkPlayer(1, i)); }
    return {
      team: you, foes: foe, you: you[9], me: 9,
      ball: { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0 },
      score: { you: 0, ai: 0 }, time: 120, over: false, freeze: 0, flash: '', flashT: 0,
      charge: 0, charging: false, joy: { x: 0, z: 0 }, lastTouch: 0, sprint: false, stamina: 1,
      owner: null, noc: 0, stats: { shots: 0, passes: 0, goals: 0 }, log: [],
    };
  }
  function kickoff(s, toYou) {
    s.ball = { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0 };
    for (const p of s.team.concat(s.foes)) {
      const h = homeOf(p, s.ball);
      p.x = h.x; p.z = h.z; p.vx = 0; p.vz = 0; p.cd = 0;
      p.face = p.team === 0 ? Math.PI : 0;
    }
    s.you = s.team[s.me];
    s.charge = 0; s.charging = false; s.owner = null;
    s.ball.vz = toYou ? 1.5 : -1.5;
    playSnd('whistle-kickoff', 0.45);
  }
  function movePlayer(p, ix, iz, dt, speed) {
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    p.vx = lerp(p.vx, ix * speed, 1 - Math.pow(0.0016, dt));
    p.vz = lerp(p.vz, iz * speed, 1 - Math.pow(0.0016, dt));
    // محدش يطلع بره الملعب: اللاعب بيفضل جوّه الخطوط طول الوقت.
    p.x = clamp(p.x + p.vx * dt, -PW + PR * 0.6, PW - PR * 0.6);
    p.z = clamp(p.z + p.vz * dt, -PL + PR * 0.6, PL - PR * 0.6);
    if (Math.hypot(ix, iz) > 0.08) p.face = Math.atan2(ix, iz);
  }
  function goalOf(team) { return team === 0 ? -PL : PL; }   // الجول اللي الفريق بيهاجمه
  function ownGoalOf(team) { return team === 0 ? PL : -PL; }
  function step(s, dt) {
    if (s.over) return;
    s.time = Math.max(0, s.time - dt);
    if (s.time === 0) { s.over = true; playSnd('whistle-fulltime', 0.7); return; }
    if (s.flashT > 0) s.flashT -= dt;
    if (s.freeze > 0) { s.freeze -= dt; if (s.freeze <= 0) kickoff(s, false); return; }
    const b = s.ball, all = s.team.concat(s.foes);

    // أنت: الجري بيزوّد السرعة وبيسحب من اللياقة
    const moving = Math.hypot(s.joy.x, s.joy.z) > 0.15;
    const sprinting = s.sprint && moving && s.stamina > 0.02;
    s.stamina = clamp(s.stamina + (sprinting ? -0.42 : 0.26) * dt, 0, 1);
    movePlayer(s.you, s.joy.x, s.joy.z, dt, sprinting ? 10.4 : 7.6);

    // مين ماسك الكورة؟
    let nearest = null, nd = 1e9;
    for (const q of all) {
      const d = Math.hypot(b.x - q.x, b.z - q.z);
      if (d < nd) { nd = d; nearest = q; }
    }
    if (s.noc > 0) s.noc -= dt;
    if (s.owner && Math.hypot(b.x - s.owner.x, b.z - s.owner.z) > 2.2) s.owner = null;
    const bSpeed = Math.hypot(b.vx, b.vz);
    if (!s.owner && nearest && b.y < 1.35) {
      // الحارس بيمسك الكور البطيئة بس؛ الشوتات القوية بتعدّي منه
      // الحارس بيمسك الكور البطيئة، والكورة السريعة بيسعفها أحيانًا بس
      const gkSave = nearest.role === 'gk' && nd < 1.15 && (bSpeed < 9 || Math.random() < dt * 0.8);
      if (gkSave || (s.noc <= 0 && nd < 1.05 && bSpeed < 13)) { s.owner = nearest; s.owner.cd = 0.25; }
    }
    const o = s.owner;
    // التحام: أي خصم قريب من الكورة ممكن ياخدها
    if (o) {
      for (const q of all) {
        if (q.team === o.team || q.role === 'gk') continue;
        if (Math.hypot(b.x - q.x, b.z - q.z) < 0.95 && Math.random() < dt * 2.2) {
          const nx = (b.x - q.x) || 0.01, nz = (b.z - q.z) || 0.01, nl = Math.hypot(nx, nz);
          s.owner = q; q.cd = 0.3;
          b.vx = nx / nl * 2.4; b.vz = nz / nl * 2.4;
          break;
        }
      }
    }

    // كل لاعب مش ماسك الكورة: يرجع لمكانه، أو يضغط على اللي ماسكها
    for (const team of [s.team, s.foes]) {
      const ownerIsMate = s.owner && s.owner.team === team[0].team;
      let press = null, pd = 1e9;
      for (const q of team) {
        if (q === s.you || q === s.owner || q.role === 'gk') continue;
        const d = Math.hypot(b.x - q.x, b.z - q.z);
        if (d < pd) { pd = d; press = q; }
      }
      for (const q of team) {
        if (q === s.you || q === s.owner) continue;
        if (q.cd > 0) q.cd -= dt;
        const h = homeOf(q, b);
        q.home.x = h.x; q.home.z = h.z;
        const gzOwn = ownGoalOf(q.team), gz = goalOf(q.team);
        if (q.role === 'gk') {
          const tx = clamp(b.x * 0.45, -GW / 2 + 0.7, GW / 2 - 0.7);
          const tz = gzOwn - Math.sign(gzOwn) * 1.1;
          const dd = Math.hypot(b.x - q.x, b.z - q.z);
          if (dd < 1.25 && !s.owner && Math.hypot(b.vx, b.vz) < 9) {
            // الحارس بيطلّع الكورة بعيد لفريقه
            const dir = q.team === 0 ? -1 : 1;
            b.vx = (Math.random() - 0.5) * 8; b.vz = dir * 16; b.vy = 5;
            s.owner = null; s.lastTouch = q.team === 0 ? 1 : 2;
            playSnd('kick', 0.5);
          }
          const dx = tx - q.x, dz = tz - q.z, dl = Math.hypot(dx, dz) || 1;
          if (dl > 0.2) movePlayer(q, dx / dl, dz / dl, dt, 6.4); else movePlayer(q, 0, 0, dt, 6.4);
          continue;
        }
        if (q === press && (!ownerIsMate || !s.owner)) {
          // يضغط على الكورة من الناحية اللي جوه الملعب
          const dx = b.x - q.x, dz = b.z - q.z, dl = Math.hypot(dx, dz) || 1;
          movePlayer(q, dx / dl, dz / dl, dt, 7.1);
          continue;
        }
        // مركزه في الخطة، وميل بسيط ناحية الكورة
        let tx = h.x, tz = h.z;
        if (ownerIsMate && q.role === 'att') tz += (gz > 0 ? 2.5 : -2.5);
        const dx = tx - q.x, dz = tz - q.z, dl = Math.hypot(dx, dz) || 1;
        if (dl > 0.3) movePlayer(q, dx / dl, dz / dl, dt, 6.6);
        else movePlayer(q, 0, 0, dt, 6.6);
      }
    }

    // اللي ماسك الكورة: بيسوقها كل فريم، وكل شوية يقرر يمرر أو يشوط
    if (s.owner && s.owner !== s.you) {
      const p = s.owner, gz = goalOf(p.team);
      p.cd -= dt;
      if (p.cd <= 0) {
        p.cd = 0.42;
        const distGoal = Math.hypot(b.x - 0, b.z - gz);
        if (p.role === 'gk') {
          const dir = p.team === 0 ? -1 : 1;
          b.vx = (Math.random() - 0.5) * 8; b.vz = dir * 16; b.vy = 5;
          s.owner = null; p.mx = 0; p.mz = 0; s.noc = 0.5; playSnd('kick', 0.5);
        } else {
          let best = null, bs = -1e9;
          for (const m of (p.team === 0 ? s.team : s.foes)) {
            if (m === p || m.role === 'gk') continue;
            const d = Math.hypot(m.x - b.x, m.z - b.z);
            if (d < 4 || d > 26) continue;
            const forward = (gz > 0 ? m.z - b.z : b.z - m.z);
            let sc = forward * 0.55 - d * 0.32;
            for (const e of (p.team === 0 ? s.foes : s.team)) {
              if (Math.hypot(e.x - m.x, e.z - m.z) < 2.2) { sc -= 2.5; break; }
            }
            if (m === s.you) sc += 2.5;
            if (sc > bs) { bs = sc; best = m; }
          }
          // مسافة الأقرب من الخصوم: لو متغطي بيمرر، لو فاضي بيسوق
          let oppD = 99, aheadOpp = 99;
          for (const e of (p.team === 0 ? s.foes : s.team)) {
            const d = Math.hypot(e.x - p.x, e.z - p.z);
            if (d < oppD) oppD = d;
            if ((gz > 0 ? e.z > p.z : e.z < p.z) && Math.abs(e.x - p.x) < 3.2) aheadOpp = Math.min(aheadOpp, d);
          }
          const canShoot = distGoal < 15 || (distGoal < 24 && Math.random() < 0.22);
          const wantDribble = aheadOpp > 3.6 && oppD > 2.6;
          if (canShoot && Math.random() < 0.88) {
            const aimX = clamp((Math.random() - 0.5) * (GW / 2), -GW / 2 + 0.6, GW / 2 - 0.6);
            const dx = aimX - b.x, dz = gz - b.z, dl = Math.hypot(dx, dz) || 1;
            const sp = 17 + Math.random() * 5;
            b.vx = dx / dl * sp; b.vz = dz / dl * sp; b.vy = 1.0 + Math.random() * 1.4;
            s.owner = null; p.mx = 0; p.mz = 0; s.lastTouch = p.team === 0 ? 1 : 2; s.noc = 0.45;
            if (s.stats) s.stats.shots++;
            if (s.log) { s.log.push(['shot', p.team, Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10, Math.round(aimX * 10) / 10]); if (s.log.length > 40) s.log.shift(); }
            playSnd('kick', 0.6);
          } else if (best && bs > -2 && (!wantDribble || oppD < 2.4)) {
            const tx = best.x + best.vx * 0.3, tz = best.z + best.vz * 0.3;
            const dx = tx - b.x, dz = tz - b.z, dl = Math.hypot(dx, dz) || 1;
            const sp = Math.min(21, 7 + dl * 0.75);
            b.vx = dx / dl * sp; b.vz = dz / dl * sp; b.vy = 0.5 + dl * 0.04;
            s.owner = null; p.mx = 0; p.mz = 0; s.lastTouch = p.team === 0 ? 1 : 2; s.noc = 0.45;
            if (s.stats) s.stats.passes++;
            playSnd('kick', 0.45);
          } else {
            // يسوق ناحية المرمى، وبيلف حوالين أقرب خصم، ومش بيروح على الخط
            const gx = clamp(b.x * 0.25, -GW / 2 + 1, GW / 2 - 1);
            let ax = gx - p.x, az = gz - p.z, al = Math.hypot(ax, az) || 1;
            ax /= al; az /= al;
            let near = null, nd2 = 5;
            for (const e of (p.team === 0 ? s.foes : s.team)) {
              const d = Math.hypot(e.x - p.x, e.z - p.z);
              if (d < nd2) { nd2 = d; near = e; }
            }
            if (near) {
              const sx = p.x - near.x, sz = p.z - near.z, sl = Math.hypot(sx, sz) || 1;
              ax += sx / sl * 0.9; az += sz / sl * 0.25;
            }
            if (p.x > PW - 3) ax -= 1.2;
            if (p.x < -PW + 3) ax += 1.2;
            const l2 = Math.hypot(ax, az) || 1;
            p.mx = ax / l2; p.mz = az / l2;
          }
        }
      }
      if (s.owner === p) movePlayer(p, p.mx || 0, p.mz || 0, dt, 7.9);
    }
    // تصادم اللاعبين
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], c = all[j];
      const dx = a.x - c.x, dz = a.z - c.z, d2 = dx * dx + dz * dz;
      if (d2 > 0.0001 && d2 < (PR * 2) * (PR * 2)) {
        const d = Math.sqrt(d2), push = (PR * 2 - d) / 2, nx = dx / d, nz = dz / d;
        a.x += nx * push; a.z += nz * push; c.x -= nx * push; c.z -= nz * push;
      }
    }

    // الكورة: لو في حد ماسكها بتبقى قدامه، ولو سايبة بتطير وتنطط
    if (s.owner) {
      const p = s.owner, fx = Math.sin(p.face), fz = Math.cos(p.face);
      const tx = p.x + fx * (PR + BR + 0.1), tz = p.z + fz * (PR + BR + 0.1);
      const k = Math.min(1, dt * 16);
      b.x += (tx - b.x) * k; b.z += (tz - b.z) * k;
      b.x = clamp(b.x, -PW + BR, PW - BR); b.z = clamp(b.z, -PL + BR, PL - BR);
      b.y = BR; b.vx = p.vx * 0.85; b.vz = p.vz * 0.85; b.vy = 0;
    } else {
      b.vy -= GRAV * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < BR) {
        b.y = BR;
        if (b.vy < -0.6) { b.vy = -b.vy * 0.52; b.vx *= 0.86; b.vz *= 0.86; }
        else { b.vy = 0; }
        const k = Math.pow(0.55, dt);
        b.vx *= k; b.vz *= k;
      } else { b.vx *= Math.pow(0.99, dt * 60); b.vz *= Math.pow(0.99, dt * 60); }
      if (Math.abs(b.z) > PL - BR) {
        const inMouth = Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH;
        if (!inMouth) { b.z = Math.sign(b.z) * (PL - BR); b.vz = -b.vz * 0.55; }
        else if (Math.abs(b.z) > PL + 1.5) { b.z = Math.sign(b.z) * (PL + 1.5); b.vz = -b.vz * 0.2; }
      }
      if (Math.abs(b.x) > PW - BR) {
        const inGoalMouth = Math.abs(b.z) > PL - 2.1 && Math.abs(b.x) < GW / 2;
        if (!inGoalMouth) { b.x = Math.sign(b.x) * (PW - BR); b.vx = -b.vx * 0.55; }
      }
    }
    // جول؟ فريقك بيهاجم جول -z (goalOf(0))، والكمبيوتر بيهاجم +z
    if (b.z < -PL + BR * 0.4 && Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH) {
      s.score.you++; if (s.stats) s.stats.goals++; if (s.log) s.log.push(['goal-you', Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10]);
      s.flash = T.goal; s.flashT = 1.8; s.freeze = 1.6; s.owner = null;
      playSnd('cheer', 0.85); return;
    }
    if (b.z > PL - BR * 0.4 && Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH) {
      s.score.ai++; if (s.log) s.log.push(['goal-ai', Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10]);
      s.flash = T.conceded; s.flashT = 1.8; s.freeze = 1.6; s.owner = null;
      playSnd('cheer', 0.6); return;
    }
  }
  // شوطة زي بيس: امسك تجمّع قوة، سيب تشوط — القوة بتزوّد السرعة والارتفاع
  function shoot(s) {
    const p = s.you, b = s.ball;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 2.4) { s.charge = 0; s.charging = false; return; }
    const gz = goalOf(0);
    const toGoal = Math.atan2(0 - b.x, gz - b.z);
    const da = Math.atan2(Math.sin(toGoal - p.face), Math.cos(toGoal - p.face));
    const aim = Math.abs(da) < 1.15 ? p.face + da * 0.75 : p.face;
    const pw = 0.35 + s.charge * 0.65;
    b.vx = Math.sin(aim) * (13 + 12 * pw);
    b.vz = Math.cos(aim) * (13 + 12 * pw);
    b.vy = 0.6 + s.charge * 3.4;
    s.owner = null; s.lastTouch = 1; s.noc = 0.45;
    s.charge = 0; s.charging = false;
    playSnd('kick', 0.5 + s.charge * 0.4);
  }
  // اختيار الزميل زي بيس: العصا بتحدد الاتجاه، ولو العصا في النص بنختار الأحسن قدام
  function pickMate(s, lead) {
    const b = s.ball, p = s.you;
    const jx = s.joy.x, jz = s.joy.z, jl = Math.hypot(jx, jz);
    const useStick = jl > 0.25;
    let best = null, bs = -1e9;
    for (const m of s.team) {
      if (m === p || m.role === 'gk') continue;
      const dx = m.x - b.x, dz = m.z - b.z, d = Math.hypot(dx, dz) || 0.01;
      if (d < 3.5) continue;
      let sc;
      if (useStick) {
        // زاوية العصا أهم من المسافة: أقرب زميل في اتجاه العصا
        const dot = (dx * jx + dz * jz) / (d * jl);
        if (dot < 0.2) continue;
        sc = dot * 4 - d * 0.06;
      } else {
        const forward = -PL - m.z;
        sc = forward * 0.5 - d * 0.8;
      }
      if (sc > bs) { bs = sc; best = m; }
    }
    return best;
  }
  function kickTo(s, b, tx, tz, sp, vy) {
    const dx = tx - b.x, dz = tz - b.z, dl = Math.hypot(dx, dz) || 1;
    b.vx = dx / dl * sp; b.vz = dz / dl * sp; b.vy = vy;
    s.owner = null; s.lastTouch = 1; s.noc = 0.45;
    playSnd('kick', 0.5);
  }
  // تمرير أرضي لأقرب زميل في اتجاه العصا
  function pass(s) {
    const p = s.you, b = s.ball;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 2.8) return;
    const m = pickMate(s, false);
    const tx = m ? m.x + m.vx * 0.25 : 0;
    const tz = m ? m.z + m.vz * 0.25 : -PL;
    const d = Math.hypot(tx - b.x, tz - b.z);
    kickTo(s, b, tx, tz, Math.min(20, 8 + d * 0.7), 0.35 + d * 0.03);
  }
  // بينية: كورة في المساحة قدام الزميل اللي في اتجاه العصا
  function through(s) {
    const p = s.you, b = s.ball;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 2.8) return;
    const m = pickMate(s, true);
    const lead = 8;
    const tx = m ? m.x + m.vx * 0.4 + (m.x - b.x) * 0.15 : 0;
    const tz = m ? m.z + m.vz * 0.4 - lead : -PL - 4;
    const d = Math.hypot(tx - b.x, tz - b.z);
    kickTo(s, b, tx, tz, Math.min(23, 12 + d * 0.5), 0.3);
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
    + '.fb-foot{position:relative;z-index:2;margin-top:auto;display:flex;align-items:flex-end;justify-content:space-between;padding:0 16px calc(18px + env(safe-area-inset-bottom));gap:12px;direction:ltr}'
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
    + '.fb-hint{position:absolute;z-index:2;left:0;right:0;top:calc(58px + env(safe-area-inset-top));text-align:center;color:#9fb0c2;font-size:12px;pointer-events:none;padding:0 14px}'
    + '#fbStage{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);transform-origin:center center;overflow:hidden}'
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
    + '.fb-stage.short .fb-foot{padding:0 14px calc(10px + env(safe-area-inset-bottom))}'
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
  let el = null, gl = null, prog = null, prog2 = null, loc = {}, loc2 = {}, buf = {}, st = null, raf = 0, last = 0, mounted = false;
  let cam = { eye: [0, 20, 30], at: [0, 0, 2] };

  function markup() {
    const d = document.createElement('div');
    d.id = 'fbOverlay';
    d.innerHTML = '<div id="fbStage" class="fb-stage"><canvas id="fbCanvas"></canvas>'
      + '<div class="fb-hud"><button class="fb-back" type="button" aria-label="' + T.back + '">→</button>'
      + '<div class="fb-score"><span>' + T.you + ' <b id="fbYou">0</b></span><span style="opacity:.5">-</span><span class="ai"><b id="fbAI">0</b> ' + T.cpu + '</span></div>'
      + '<div class="fb-time" id="fbTime">2:00</div></div>'
      + '<div class="fb-turn hidden" id="fbTurn">' + T.turn + '</div>'
      + '<div class="fb-flash" id="fbFlash"></div>'
      + '<div class="fb-hint">' + T.hint + '</div>'
      + '<div class="fb-foot"><div class="fb-joy" id="fbJoy"><i id="fbKnob"></i></div>'
      + '<div class="fb-pad"><div class="fb-power" id="fbPower"><i id="fbPowerFill"></i></div>'
      + '<button class="fb-btn fb-sprint" id="fbSprint" type="button">' + T.sprint + '</button>'
      + '<button class="fb-btn fb-through" id="fbThrough" type="button">' + T.through + '</button>'
      + '<button class="fb-btn fb-pass" id="fbPass" type="button">' + T.pass + '</button>'
      + '<button class="fb-btn fb-shoot" id="fbShoot" type="button">' + T.shoot + '</button></div></div>'
      + '<div class="fb-over hidden" id="fbOver"><div class="fb-card"><h3 id="fbOverT">' + T.over + '</h3><p id="fbOverS"></p><button type="button" id="fbAgain">' + T.again + '</button></div></div></div>';
    return d;
  }

  function initGL(canvas) {
    gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('no webgl');
    prog = program(gl);
    prog2 = program2(gl);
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
    gl.enableVertexAttribArray(loc.p); gl.enableVertexAttribArray(loc.n); gl.enableVertexAttribArray(loc.c);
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
    // كاميرا البث: من على الخط، الملعب ماشي من الشمال لليمين، وبتتحرك مع الكورة.
    const follow = clamp(st.ball.z * 0.78, -PL * 0.62, PL * 0.62);
    cam.eye[0] = lerp(cam.eye[0], 22, 0.1);
    cam.eye[1] = lerp(cam.eye[1], 9.5, 0.1);
    cam.eye[2] = lerp(cam.eye[2], follow, 0.06);
    cam.at[0] = lerp(cam.at[0], 0, 0.1);
    cam.at[1] = lerp(cam.at[1], 0.4, 0.1);
    cam.at[2] = lerp(cam.at[2], follow + st.ball.z * 0.04, 0.06);
    cam.eye[0] += aspect > 2.2 ? 0 : 0;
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
    for (const q of st.team) { model(mm, q.x, 0, q.z, q.face, 1.12); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.you, 1); }
    for (const q of st.foes) { model(mm, q.x, 0, q.z, q.face, 1.12); gl.uniformMatrix4fv(loc.M, false, mm); drawMesh(buf.ai, 1); }
    if (A.ball) {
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
    if (f) { f.textContent = st.flashT > 0 ? st.flash : ''; f.classList.toggle('on', st.flashT > 0); }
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
      if (k === 'p' && e.type === 'keydown') pass(st);
      if (k === 'o' && e.type === 'keydown') through(st);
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
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      // الكاميرا جانبية: يمين/شمال الشاشة = طول الملعب، وفوق/تحت = عرضه
      if (st) { st.joy.x = dy / max; st.joy.z = -dx / max; }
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
    const pb = el.querySelector('#fbPass'), spb = el.querySelector('#fbSprint'), tb = el.querySelector('#fbThrough');
    if (pb) pb.addEventListener('pointerdown', ev => { if (st && !st.over) pass(st); ev.preventDefault(); });
    if (tb) tb.addEventListener('pointerdown', ev => { if (st && !st.over) through(st); ev.preventDefault(); });
    if (spb) {
      const on = ev => { if (st) st.sprint = true; ev.preventDefault(); };
      const off = () => { if (st) st.sprint = false; };
      spb.addEventListener('pointerdown', on);
      spb.addEventListener('pointerup', off);
      spb.addEventListener('pointercancel', off);
      spb.addEventListener('lostpointercapture', off);
    }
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
    fetch(BASE + 'assets/ball.glb').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('ball')))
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
        return Promise.all(parts.map(pt => loadImage(pt.url).then(im => { URL.revokeObjectURL(pt.url); return uploadUV(pt.one, makeTex(im, false)); })))
          .then(meshes => { A.ball = meshes; });
      })
      .catch(() => { /* كورة الكود البسيطة بيفضل شغالة */ });
  }

  // ---------- فتح وقفل ----------
  // اللعبة بالعرض: بنلف المسرح لو التليفون واقف، وبنحاول نقفل الشاشة على العرض.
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
    const turn = el.querySelector('#fbTurn');
    if (turn) turn.classList.toggle('hidden', !portrait);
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
    pass: function () { if (st) pass(st); }, through: function () { if (st) through(st); },
    // بيحرّك الماتش من غير رسم — للاختبار السريع بس
    sim: function (secs) { const dt = 1 / 60; for (let t = 0; t < secs && st && !st.over; t += dt) step(st, dt); return st; },
    assets: function () { return { goal: !!A.goal, ball: !!A.ball, grass: !!A.grass, sounds: Object.keys(A.snd) }; },
    shoot: function () { if (st && !st.over) shoot(st); },
  };
})();
