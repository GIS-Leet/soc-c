/* 한 해의 끝 — 두 지구 (2026-12-27)
   <canvas id="yearEnd" data-end="2027-01-01T00:00:00+09:00"> 가 있으면 그린다.
   올해의 지구에 다음 해의 지구가 다가온다. 두 지구 사이의 틈은 남은 시간으로 정해지고(끝나는 순간에 맞닿는다),
   페이지를 열면 다음 해의 지구가 멀리서 다가와 지금 남은 만큼의 틈에서 선다.

   그림은 WebGL 한 장이다. 조각 셰이더가 구 두 개를 직접 계산하므로 화면이 커도 흐려지지 않는다.
   쓰는 자료
     · 낮: NASA Blue Marble Next Generation, 접속한 달(assets/earth/earth-MM.webp — 예전 지구와 같은 파일)
     · 밤: NASA Earth Observatory 「Earth at Night 2012」(퍼블릭 도메인)에서 뽑은 사본 assets/earth/earth-night.webp
           R = 도시 불빛, G = 땅(1) · 바다(0). 바다에만 햇빛 반사가 생기게 하는 데 쓴다
     · 구름: 관측 자료가 아니라 계산으로 만든 무늬 assets/earth/earth-cloud.webp (scripts/build-earth-cloud.py)
   WebGL이 없으면 yearend:fallback 을 알리고, 페이지가 예전 지구(globe.js)로 대신한다. */
(function yearEnd(){
  const cv = document.getElementById('yearEnd');
  if (!cv) return;
  const SRC = (document.currentScript && document.currentScript.src) || location.href;
  const END = new Date(cv.dataset.end || '2027-01-01T00:00:00+09:00').getTime();
  const WINDOW = 30 * 86400000;          // 끝나기 30일 전부터 틈이 좁아진다
  let dead = false;
  const fail = () => { if (dead) return; dead = true; cv.hidden = true; document.dispatchEvent(new CustomEvent('yearend:fallback')); };

  const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'default' });
  if (!gl) { fail(); return; }
  const hi = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const PREC = hi && hi.precision > 0 ? 'highp' : 'mediump';

  const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
  const FS = `
precision ${PREC} float;
uniform vec2 uRes;
uniform vec3 uA, uB;                 // 중심 xy(화면 높이 = 2), 반지름
uniform vec3 uSunA, uSunB;
uniform float uLonA, uLonB, uCloudA, uCloudB, uClose, uPx, uSeed, uCloudOn, uAuxOn;
uniform sampler2D uDay, uAux, uCloud;
const float PI = 3.14159265;

/* 한 지구의 빛: 해, 해 질 녘, 하늘(대기), 도시 불빛, 맞은편 지구에서 오는 빛.
   mono = 땅을 색이 아니라 밝기로 읽는 정도, atm = 대기의 세기, glint = 바다 반사의 세기, gain = 해의 밝기 */
struct Look { vec3 sun; vec3 dusk; vec3 sky; vec3 lamp; vec3 other; float mono; float atm; float glint; float gain; };

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

vec2 toUV(vec3 n, float tilt, float lon0){
  float st = sin(tilt), ct = cos(tilt);
  float Y = n.y * ct + n.z * st, Z = n.z * ct - n.y * st;
  return vec2(fract((atan(n.x, Z) + lon0) / (2. * PI) + 0.5), 0.5 - asin(clamp(Y, -1., 1.)) / PI);
}

/* 구 하나의 겉모습. 값은 모두 선형 빛(마지막에 한 번 톤을 눌러 화면 색으로 바꾼다).
   uvS 는 해 쪽으로 조금 옮긴 자리 — 구름의 그림자와 굴곡에 쓴다.
   mu = 해 고도의 사인. 해가 낮으면 빛이 대기를 길게 지나 붉어지고, 해가 진 쪽에는 도시 불빛이 켜진다 */
vec3 world(vec3 n, vec2 uv, vec2 uvS, float cshift, vec3 S, vec3 O, float close, Look k){
  vec3 alb = pow(texture2D(uDay, uv).rgb, vec3(2.2));
  float lum = dot(alb, vec3(0.30, 0.56, 0.14));
  alb = mix(alb, vec3(lum * 1.7 + 0.010), k.mono);
  vec4 aux = texture2D(uAux, uv);
  float lamp = aux.r * uAuxOn, land = mix(1., aux.g, uAuxOn);
  float cl  = texture2D(uCloud, vec2(uv.x + cshift, uv.y)).r * uCloudOn;
  float clS = texture2D(uCloud, vec2(uvS.x + cshift, uvS.y)).r * uCloudOn;

  float mu = dot(n, S);
  vec3 light = mix(k.dusk, k.sun, smoothstep(-0.02, 0.14, mu)) * k.gain;
  float lam = clamp((mu + 0.03) / 1.03, 0., 1.);
  vec3 c = alb * pow(lam, 0.86) * 2.4 * light * (1. - 0.50 * clS * (1. - cl));      // 구름 그림자가 땅에 진다

  // 바다에 비친 해 — 작은 점 하나와 그 둘레 바다의 넓고 옅은 윤기. 땅과 구름 위에는 생기지 않는다
  vec3 Hv = normalize(S + vec3(0., 0., 1.));
  float nh = max(dot(n, Hv), 0.);
  float sea = (1. - land) * (1. - cl) * (1. - cl) * smoothstep(0., 0.10, mu);
  c += light * (pow(nh, 900.) * 0.55 + pow(nh, 26.) * 0.040) * sea * k.glint;

  // 구름 — 해 쪽이 더 두꺼우면 그늘이 져서 덩어리의 굴곡이 드러난다
  float relief = clamp(1. + (cl - clS) * 2.2, 0.42, 1.35);
  vec3 cloudC = vec3(0.94) * pow(clamp((mu + 0.04) / 1.04, 0., 1.), 0.78) * 1.75 * light * relief;
  c = mix(c, cloudC, smoothstep(0.02, 0.80, cl) * 0.95);

  // 밤 — 도시 불빛(구름 밑에서는 흐려진다)과 아주 옅은 바탕
  float night = smoothstep(0.06, -0.10, mu);
  c += k.lamp * lamp * lamp * 3.2 * night * (1. - 0.80 * cl);
  c += alb * vec3(0.008, 0.011, 0.018) + cl * vec3(0.0014, 0.0019, 0.0028);

  // 맞은편 지구에서 오는 빛 — 가까울수록 세다
  float ol = max(dot(n, O), 0.), olw = ol * sqrt(ol);
  c += (alb * 1.3 + cl * 0.20 + 0.003) * k.other * ol * ol * olw * close * 0.30;

  // 대기 — 비스듬히 볼수록(가장자리) 두껍게 보인다. 가운데는 거의 맑다
  float path = 1. - exp(-0.075 / (n.z + 0.055));
  float vis = smoothstep(-0.16, 0.24, mu);
  vec3 sky = mix(k.dusk, k.sky, smoothstep(-0.06, 0.24, mu));
  c = c * (1. - path * 0.50 * vis) + sky * path * vis * k.atm;
  c += k.other * pow(1. - n.z, 5.) * olw * close * 0.55;
  return c;
}
/* 가장자리 밖으로 번지는 대기. 안쪽 끝값(path 0.745)과 이어지게 맞췄다 */
vec3 halo(vec2 d, float r, vec3 S, vec3 O, float close, Look k){
  vec3 n = vec3(d / r, 0.);
  float h = max(r - 1., 0.), mu = dot(n, S);
  float vis = smoothstep(-0.16, 0.24, mu);
  vec3 sky = mix(k.dusk, k.sky, smoothstep(-0.06, 0.24, mu));
  float ol = max(dot(n, O), 0.), olw = ol * sqrt(ol);
  return sky * vis * k.atm * (exp(-h / 0.009) * 0.70 + exp(-h / 0.045) * 0.045)
       + k.other * olw * close * (exp(-h / 0.010) * 0.50 + exp(-h / 0.060) * 0.030);
}

void main(){
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.y);
  vec2 ab = uB.xy - uA.xy; float dist = length(ab); vec2 dir = ab / dist;
  vec3 toB = normalize(vec3(dir, 0.22)), toA = normalize(vec3(-dir, 0.22));

  // 올해의 지구: 흰 해, 파란 하늘 / 다음 해의 지구: 같은 지구가 붉은 해 아래 놓인 모습
  vec3 redL = vec3(1.00, 0.17, 0.08), blueL = vec3(0.20, 0.40, 0.90) * 0.18;
  Look LA = Look(vec3(1.00, 0.965, 0.92), vec3(1.00, 0.56, 0.30), vec3(0.26, 0.50, 1.00), vec3(1.00, 0.74, 0.42), redL, 0.0, 0.90, 1.0, 1.0);
  Look LB = Look(vec3(1.00, 0.13, 0.06), vec3(0.90, 0.06, 0.02), vec3(1.00, 0.14, 0.06), vec3(1.00, 0.46, 0.18), blueL, 0.72, 0.62, 0.0, 0.62);

  /* 바탕 — 사이트 바탕색보다 조금 깊은 검정, 가장자리로 갈수록 더 어둡다 */
  vec3 col = vec3(0.00164, 0.00276, 0.00245);
  col *= 1. - 0.55 * smoothstep(0.5, 1.9, length(p * vec2(0.6, 0.85)));

  /* 별 — 칸마다 하나가 있을 수도 없을 수도. 거의 다 먼지처럼 흐리고, 밝은 별은 드물다 */
  float cs = max(20., uRes.y / 36.);
  vec2 cell = floor(gl_FragCoord.xy / cs), fr = gl_FragCoord.xy / cs - cell;
  if (hash(cell) > 0.62){
    vec2 sp = vec2(hash(cell + 17.3), hash(cell + 41.7)) * 0.8 + 0.1;
    float m = hash(cell + 93.1);
    float mag = pow(m, 9.) * 0.50 + 0.009 + 0.012 * step(0.7, m);
    float rad = (0.50 + mag * 0.9) * max(1., uRes.y / 1000.) / cs;
    float sd = length(fr - sp);
    col += mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.72), hash(cell + 5.9)) * mag * exp(-sd * sd / (rad * rad));
  }

  /* 맞닿을 자리 — 평소에는 거의 보이지 않고, 마지막 몇 시간에만 달아오른다 */
  float gap = max(dist - uA.z - uB.z, 0.);
  vec2 mid = uA.xy + dir * (uA.z + 0.5 * gap);
  vec2 q = p - mid; float along = dot(q, dir), across = dot(q, vec2(-dir.y, dir.x));
  float haze = exp(-(along * along) / (0.03 + gap * gap * 0.5) - (across * across) / 0.16);
  vec3 glow = redL * haze * uClose * uClose * 0.010;
  glow += vec3(1.00, 0.42, 0.22) * pow(uClose, 14.) * 0.30 * exp(-dot(q, q) / 0.012);

  vec2 dA = (p - uA.xy) / uA.z, dB = (p - uB.xy) / uB.z;
  float rA = length(dA), rB = length(dB);
  glow += halo(dA, rA, uSunA, toB, uClose, LA);
  glow += halo(dB, rB, uSunB, toA, uClose, LB);
  col += glow;

  if (rA < 1.){
    vec3 n = vec3(dA, sqrt(max(1. - rA * rA, 0.)));
    vec3 nS = normalize(n + uSunA * 0.020);
    vec3 c = world(n, toUV(n, 0.349, uLonA), toUV(nS, 0.349, uLonA), uCloudA, uSunA, toB, uClose, LA);
    col = mix(col, c, clamp((1. - rA) * uA.z / (1.5 * uPx), 0., 1.));
  }
  if (rB < 1.){
    vec3 n = vec3(dB, sqrt(max(1. - rB * rB, 0.)));
    vec3 nS = normalize(n + uSunB * 0.020);
    float cr = cos(0.30), sr = sin(0.30);                                   // 다른 쪽으로 기울어진 축
    vec3 nt = vec3(n.x * cr - n.y * sr, n.x * sr + n.y * cr, n.z);
    vec3 ntS = vec3(nS.x * cr - nS.y * sr, nS.x * sr + nS.y * cr, nS.z);
    vec3 c = world(n, toUV(nt, 0.42, uLonB), toUV(ntS, 0.42, uLonB), uCloudB, uSunB, toA, uClose, LB);
    col = mix(col, c, clamp((1. - rB) * uB.z / (1.5 * uPx), 0., 1.));
  }

  /* 톤 누르기 → 화면 색 → 대비 조금 → 필름 입자(어두운 번짐에 띠가 생기지 않게) */
  col = 1. - exp(-col * 1.25);
  col = pow(col, vec3(1. / 2.2));
  col = mix(col, col * col * (3. - 2. * col), 0.30);
  col += (hash(gl_FragCoord.xy + uSeed) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.);
}`;

  function sh(type, src){
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) { fail(); return; }
  const pr = gl.createProgram();
  gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { fail(); return; }
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ['uRes', 'uA', 'uB', 'uSunA', 'uSunB', 'uLonA', 'uLonB', 'uCloudA', 'uCloudB', 'uClose', 'uPx', 'uSeed', 'uCloudOn', 'uAuxOn', 'uDay', 'uAux', 'uCloud'])
    U[n] = gl.getUniformLocation(pr, n);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);

  /* ── 텍스처 세 장: 0 낮, 1 밤(불빛 · 땅), 2 구름. 뒤의 둘은 늦게 와도 되게 빈 것으로 시작한다 ── */
  function tex(unit){
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  tex(0); tex(1); tex(2);
  gl.uniform1i(U.uDay, 0); gl.uniform1i(U.uAux, 1); gl.uniform1i(U.uCloud, 2);
  const pot = (n) => (n & (n - 1)) === 0;
  function loadImage(name, unit, format, done, bad){
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      if (dead) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, im); } catch (e) { if (bad) bad(); return; }
      if (!(pot(im.naturalWidth) && pot(im.naturalHeight))) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      done();
    };
    im.onerror = () => { if (bad) bad(); };
    im.src = new URL('../assets/earth/' + name, SRC).href;
  }

  /* ── 자리 — 가로 화면은 왼쪽 아래와 오른쪽 위, 세로 화면은 아래와 위. 글자 표시도 같은 계산을 쓴다 ── */
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function layout(w, h, extra){
    const asp = w / h, t = clamp((asp - 0.62) / (1.45 - 0.62), 0, 1), L = (a, b) => a + (b - a) * t;
    const left = Math.max(0, END - Date.now());
    const g01 = Math.pow(clamp(left / WINDOW, 0, 1), 0.75);
    const rA = L(0.44, 0.70), rB = L(0.58, 0.95), th = L(68, 24) * RAD;
    const ax = L(-0.17, -0.50) * asp, ay = L(-0.47, -0.30);
    const gap = L(0.70, 1.10) * g01 + (extra || 0);
    const d = rA + rB + gap, dx = Math.cos(th), dy = Math.sin(th);
    return { t, asp, rA, rB, ax, ay, bx: ax + d * dx, by: ay + d * dy, dx, dy, gap, left, close: 1 - g01,
             la: L(138, 152) * RAD, lb: L(184, 256) * RAD };       // 연도를 적는 자리(가장자리 바깥, 중심에서 본 각도)
  }
  const toPx = (L, x, y, w, h) => [(x / L.asp * 0.5 + 0.5) * w, (0.5 - y / 2) * h];

  /* ── 글자 표시(연도 둘, 낱말, 남은 시간) — 다음 해의 지구가 다 다가온 뒤의 자리에 놓는다 ── */
  const marks = document.querySelector('.ye-marks');
  const elA = document.getElementById('yeA'), elB = document.getElementById('yeB');
  const elT = document.getElementById('yeLeft');
  const elNote = document.getElementById('yeNote'), elWord = document.getElementById('yeWord');   // 낱말(Goodbye)과 남은 시간을 묶은 덩이
  const two = (n) => String(n).padStart(2, '0');
  const TOP = 74, EDGE = 18;                 // 위쪽 메뉴 띠와 화면 가장자리를 비우는 거리

  /* 낱말 덩이의 자리 — 틈에 들어가면 틈 한가운데. 안 들어가면 두 지구에서 떨어져 있으면서 틈에 가장 가까운 자리
     (같은 거리라면 읽기 시작하는 왼쪽 위를 먼저 고른다) */
  function notePlace(L, w, h, nw, nh){
    const [ax, ay] = toPx(L, L.ax, L.ay, w, h), [bx, by] = toPx(L, L.bx, L.by, w, h);
    const ra = L.rA * h / 2, rb = L.rB * h / 2, pad = 26;
    const d = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / d, uy = (by - ay) / d;
    const away = (cx, cy, r, x, y) => Math.hypot(Math.max(Math.abs(cx - x) - nw / 2, 0), Math.max(Math.abs(cy - y) - nh / 2, 0)) - r;
    const clear = (x, y) => Math.min(away(ax, ay, ra, x, y), away(bx, by, rb, x, y));
    const x0 = EDGE + nw / 2, x1 = w - EDGE - nw / 2, y0 = TOP + nh / 2, y1 = h - EDGE - nh / 2;
    const g = ra + (d - ra - rb) / 2, gx = ax + ux * g, gy = ay + uy * g;
    if (clear(gx, gy) >= pad && gx >= x0 && gx <= x1 && gy >= y0 && gy <= y1) return [gx, gy];
    let best = null, cost = Infinity, far = null, most = -Infinity;
    for (let y = y0; y <= y1; y += 5) for (let x = x0; x <= x1; x += 5){
      const c = clear(x, y);
      if (c > most) { most = c; far = [x, y]; }
      if (c < pad) continue;
      const side = (x - gx) * -uy + (y - gy) * ux;                         // 0보다 크면 오른쪽 아래
      const k = Math.hypot(x - gx, y - gy) + (side > 0 ? 70 : 0);
      if (k < cost) { cost = k; best = [x, y]; }
    }
    return best || far || [gx, gy];
  }

  let placed = '';
  function labels(L, w, h){
    if (elWord){
      /* 낱말은 하루에 한 글자씩 또렷해진다 — 마지막 날에는 한 글자만 남고, 끝나는 순간에 다 찬다 */
      const n = elWord.children.length, on = L.left <= 0 ? n : clamp(n - Math.ceil(L.left / 86400000), 0, n);
      if (elWord.dataset.on !== String(on)) { elWord.dataset.on = on; for (let i = 0; i < n; i++) elWord.children[i].classList.toggle('on', i < on); }
    }
    if (elT){
      const s = Math.floor(L.left / 1000);
      elT.hidden = L.left <= 0;
      const days = Math.floor(s / 86400);
      const txt = `${days ? days + '일 ' : ''}${two(Math.floor(s % 86400 / 3600))}:${two(Math.floor(s % 3600 / 60))}:${two(s % 60)}`;
      if (elT.textContent !== txt) elT.textContent = txt;
    }
    // 자리는 틈이나 화면 크기가 달라졌을 때만 다시 잡는다
    const note = elNote || elT, key = [w, h, L.gap.toFixed(4), note ? note.offsetWidth : 0, note ? note.offsetHeight : 0].join(' ');
    if (key === placed) return;
    placed = key;
    const put = (el, x, y) => { el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`; };
    const taken = [];                                   // 이미 놓은 글자 덩이 [가운데 x, y, 너비, 높이]
    if (note){
      const [x, y] = notePlace(L, w, h, note.offsetWidth, note.offsetHeight);
      put(note, x, y); taken.push([x, y, note.offsetWidth, note.offsetHeight]);
    }
    /* 연도는 지구 가장자리 바로 바깥에 — 화면 안에 들어오고, 맞은편 지구와 다른 글자를 건드리지 않는 첫 각도를 쓴다 */
    const year = (el, cx, cy, r, ox, oy, or, angs) => {
      if (!el) return;
      const ew = el.offsetWidth, eh = el.offsetHeight;
      const [px, py] = toPx(L, cx, cy, w, h), [qx, qy] = toPx(L, ox, oy, w, h);
      const at = (ang) => { const rp = r * h / 2 + 16 + ew * 0.5 * Math.abs(Math.cos(ang)) + eh * 0.5 * Math.abs(Math.sin(ang)); return [px + Math.cos(ang) * rp, py - Math.sin(ang) * rp]; };
      const ok = ([x, y]) => x - ew / 2 >= EDGE && x + ew / 2 <= w - EDGE && y - eh / 2 >= TOP && y + eh / 2 <= h - EDGE
        && Math.hypot(Math.max(Math.abs(qx - x) - ew / 2, 0), Math.max(Math.abs(qy - y) - eh / 2, 0)) > or * h / 2 + 12
        && taken.every(([tx, ty, tw, th]) => Math.abs(tx - x) > (tw + ew) / 2 + 48 || Math.abs(ty - y) > (th + eh) / 2 + 48);
      let pos = null;
      for (const deg of angs){ const c = at(deg * RAD); if (ok(c)) { pos = c; break; } }
      if (!pos){ const c = at(angs[0] * RAD); pos = [clamp(c[0], EDGE + ew / 2, w - EDGE - ew / 2), clamp(c[1], TOP + eh / 2, h - EDGE - eh / 2)]; }
      put(el, pos[0], pos[1]); taken.push([pos[0], pos[1], ew, eh]);
    };
    year(elA, L.ax, L.ay, L.rA, L.bx, L.by, L.rB, [L.la / RAD, 300, 270, 200, 110, 60]);
    year(elB, L.bx, L.by, L.rB, L.ax, L.ay, L.rA, [L.lb / RAD, 256, 184, 300, 220, 150]);
  }

  /* ── 그리기 ── */
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const unit = (v) => { const m = Math.hypot(v[0], v[1], v[2]); return [v[0] / m, v[1] / m, v[2] / m]; };
  const SUN_A = unit([-0.86, -0.48, 0.17]);      // 올해의 지구: 반 넘게 낮
  const SUN_B = unit([-0.78, -0.50, -0.36]);     // 다음 해의 지구: 해가 조금 뒤에 있어 초승달 꼴로만 빛난다
  let W = 0, H = 0, t0 = 0, lastDraw = 0, cloudOn = 0, cloudAt = 0, auxOn = 0, auxAt = 0, shown = false;
  function size(){
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; gl.viewport(0, 0, W, H); }
  }
  function draw(now){
    size();
    const sec = (now - t0) / 1000;
    // 처음 4.5초 — 멀리서 다가와 지금의 틈에서 선다
    const k = reduce ? 1 : Math.min(1, sec / 4.5), extra = 1.25 * Math.pow(1 - k, 3);
    const cw = cv.clientWidth, ch = cv.clientHeight, L = layout(cw, ch, extra);
    const spin = reduce ? 0 : sec;
    const fade = (at) => reduce ? 1 : clamp((now - at) / 2200, 0, 1);
    gl.uniform2f(U.uRes, W, H);
    gl.uniform3f(U.uA, L.ax, L.ay, L.rA);
    gl.uniform3f(U.uB, L.bx, L.by, L.rB);
    gl.uniform3f(U.uSunA, SUN_A[0], SUN_A[1], SUN_A[2]);
    gl.uniform3f(U.uSunB, SUN_B[0], SUN_B[1], SUN_B[2]);
    gl.uniform1f(U.uLonA, (128 - spin * 360 / 420) * RAD);          // 7분에 한 바퀴, 서에서 동으로 — 머무는 동안 아시아가 보인다
    gl.uniform1f(U.uLonB, (105 - spin * 360 / 560) * RAD);
    gl.uniform1f(U.uCloudA, 0.375 + spin / 5200);                            // 구름은 땅보다 조금 빨리 흐른다
    gl.uniform1f(U.uCloudB, 0.745 + spin / 6400);
    gl.uniform1f(U.uClose, L.close * (1 - Math.pow(1 - k, 2) * 0.85));
    gl.uniform1f(U.uPx, 2 / H);
    gl.uniform1f(U.uSeed, reduce ? 0 : Math.floor(sec * 12) * 7.13);
    gl.uniform1f(U.uCloudOn, cloudOn ? fade(cloudAt) : 0);
    gl.uniform1f(U.uAuxOn, auxOn ? fade(auxAt) : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    labels(extra ? layout(cw, ch, 0) : L, cw, ch);
    if (!shown && k >= 0.8 && marks) { shown = true; marks.classList.add('is-set'); }     // 거의 다 다가왔을 때 글자가 나타난다
  }
  function loop(now){
    if (dead) return;
    if (!t0) t0 = now;
    // 다가오는 동안은 매 프레임, 선 뒤에는 초당 30번이면 충분하다(자전이 아주 느리다)
    if (now - t0 < 5200 || now - lastDraw > 30) { lastDraw = now; draw(now); }
    requestAnimationFrame(loop);
  }
  function start(){
    cv.classList.add('is-on');
    if (reduce) {
      t0 = performance.now(); draw(t0);
      setInterval(() => { if (!dead && !document.hidden) draw(performance.now()); }, 1000);
      addEventListener('resize', () => draw(performance.now()));
    }
    else requestAnimationFrame(loop);
  }
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail(); });

  const mm = String(new Date().getMonth() + 1).padStart(2, '0');
  loadImage('earth-' + mm + '.webp', 0, gl.RGB, () => {
    start();
    loadImage('earth-night.webp', 1, gl.RGB, () => { auxOn = 1; auxAt = performance.now(); });
    loadImage('earth-cloud.webp', 2, gl.LUMINANCE, () => { cloudOn = 1; cloudAt = performance.now(); });
  }, fail);
})();
