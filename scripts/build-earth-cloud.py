# 첫 화면 「한 해의 끝」(design-system/year-end.js)이 지구에 씌우는 구름 무늬를 굽는다 → assets/earth/earth-cloud.webp
#
# 관측 자료가 아니다. 계산으로 만든 무늬다(씨앗을 고정해 돌릴 때마다 같은 그림이 나온다).
#   · 구 위의 3차원 잡음이라 경도 ±180° 이음매와 극의 쏠림이 없다
#   · 중위도 저기압의 소용돌이(북반구 반시계 · 남반구 시계 방향), 열대 저기압 몇 개
#   · 위도별 덮임: 적도 수렴대와 중위도 폭풍대에 몰리고 아열대 고압대는 갠다(대기 대순환을 따름)
#
# 쓰는 법(저장소 루트에서, numpy · Pillow 필요):
#   python scripts/build-earth-cloud.py                 → assets/earth/earth-cloud.webp (2048x1024, 품질 70)
#   python scripts/build-earth-cloud.py 미리보기.png 1024 → 다른 이름 · 크기로 시험
import sys, math
import numpy as np
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else 'assets/earth/earth-cloud.webp'
W = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
H = W // 2
SEED = 20261231
rng = np.random.default_rng(SEED)

perm = rng.permutation(256).astype(np.int32)
perm = np.concatenate([perm, perm, perm])
grads = rng.normal(size=(256, 3)).astype(np.float32)
grads /= np.linalg.norm(grads, axis=1, keepdims=True)


def perlin(x, y, z):
    xi = np.floor(x).astype(np.int32); yi = np.floor(y).astype(np.int32); zi = np.floor(z).astype(np.int32)
    xf = (x - xi).astype(np.float32); yf = (y - yi).astype(np.float32); zf = (z - zi).astype(np.float32)
    u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
    w = zf * zf * zf * (zf * (zf * 6 - 15) + 10)
    xi &= 255; yi &= 255; zi &= 255

    def g(ix, iy, iz, dx, dy, dz):
        h = perm[perm[perm[ix] + iy] + iz] & 255
        gg = grads[h]
        return gg[..., 0] * dx + gg[..., 1] * dy + gg[..., 2] * dz

    x1 = (xi + 1) & 255; y1 = (yi + 1) & 255; z1 = (zi + 1) & 255
    n000 = g(xi, yi, zi, xf, yf, zf);         n100 = g(x1, yi, zi, xf - 1, yf, zf)
    n010 = g(xi, y1, zi, xf, yf - 1, zf);     n110 = g(x1, y1, zi, xf - 1, yf - 1, zf)
    n001 = g(xi, yi, z1, xf, yf, zf - 1);     n101 = g(x1, yi, z1, xf - 1, yf, zf - 1)
    n011 = g(xi, y1, z1, xf, yf - 1, zf - 1); n111 = g(x1, y1, z1, xf - 1, yf - 1, zf - 1)
    a = n000 + (n100 - n000) * u; b = n010 + (n110 - n010) * u
    c = n001 + (n101 - n001) * u; d = n011 + (n111 - n011) * u
    lo = a + (b - a) * v; hi = c + (d - c) * v
    return (lo + (hi - lo) * w) * 1.6          # 대략 -1 ~ 1


def fbm(x, y, z, octs, f0, gain=0.5, lac=2.03, off=0.0):
    s = np.zeros_like(x, dtype=np.float32); a = 1.0; f = f0; tot = 0.0
    for o in range(octs):
        s += a * perlin(x * f + off + o * 17.3, y * f + off * 0.7 + o * 5.1, z * f + off * 1.3 + o * 9.7)
        tot += a; a *= gain; f *= lac
    return s / tot


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# 저기압 소용돌이 — 중위도에 몰려 있고, 북반구는 반시계 · 남반구는 시계 방향
cyc = []
for i in range(9):
    lat = rng.uniform(36, 62); lon = rng.uniform(-180, 180)
    cyc.append((lat, lon, rng.uniform(8, 15), rng.uniform(0.8, 1.6)))
for i in range(11):
    lat = -rng.uniform(38, 64); lon = rng.uniform(-180, 180)
    cyc.append((lat, lon, rng.uniform(9, 17), -rng.uniform(0.8, 1.7)))
for i in range(3):                                   # 열대 저기압 몇 개(작고 단단하다)
    lat = rng.uniform(10, 22) * rng.choice([-1, 1]); lon = rng.uniform(-180, 180)
    cyc.append((lat, lon, rng.uniform(3.5, 5.5), math.copysign(rng.uniform(2.2, 3.2), lat)))

out = np.zeros((H, W), dtype=np.float32)
CH = 64
lon = ((np.arange(W, dtype=np.float32) + 0.5) / W * 2 - 1) * math.pi
for y0 in range(0, H, CH):
    ys = np.arange(y0, min(H, y0 + CH), dtype=np.float32)
    lat = (0.5 - (ys + 0.5) / H) * math.pi
    LAT, LON = np.meshgrid(lat, lon, indexing='ij')
    px = np.cos(LAT) * np.cos(LON); py = np.sin(LAT); pz = np.cos(LAT) * np.sin(LON)
    al = np.abs(LAT) * 180 / math.pi
    sgn = np.sign(LAT)

    # 1) 소용돌이로 자리를 비튼다(로드리게스 회전)
    boost = np.zeros_like(px)
    for (clat, clon, sig, amp) in cyc:
        cl = math.radians(clat); co = math.radians(clon)
        cx, cy, cz = math.cos(cl) * math.cos(co), math.sin(cl), math.cos(cl) * math.sin(co)
        dot = np.clip(px * cx + py * cy + pz * cz, -1, 1)
        th = np.arccos(dot) * 180 / math.pi
        fall = np.exp(-(th / sig) ** 2)
        ang = amp * fall
        ca, sa = np.cos(ang), np.sin(ang)
        kx = cy * pz - cz * py; ky = cz * px - cx * pz; kz = cx * py - cy * px       # c × p
        nx = px * ca + kx * sa + cx * dot * (1 - ca)
        ny = py * ca + ky * sa + cy * dot * (1 - ca)
        nz = pz * ca + kz * sa + cz * dot * (1 - ca)
        px, py, pz = nx, ny, nz
        boost += np.exp(-(th / (sig * 1.25)) ** 2) * (1 - 0.75 * np.exp(-(th / (sig * 0.16)) ** 2))   # 가운데(눈)는 비운다

    # 2) 큰 흐름으로 한 번 더 휜다
    wx = fbm(px, py, pz, 3, 1.5, off=11.1); wy = fbm(px, py, pz, 3, 1.5, off=37.9); wz = fbm(px, py, pz, 3, 1.5, off=71.3)
    qx = px + wx * 0.30; qy = py + wy * 0.20; qz = pz + wz * 0.30
    w2x = fbm(qx, qy, qz, 2, 5.0, off=3.3); w2y = fbm(qx, qy, qz, 2, 5.0, off=53.1); w2z = fbm(qx, qy, qz, 2, 5.0, off=91.7)
    qx += w2x * 0.075; qy += w2y * 0.05; qz += w2z * 0.075

    # 3) 동서로 늘어진 결 — 큰 덩어리, 뭉게 무늬, 가는 줄
    sy = qy * 1.75
    base = fbm(qx, sy, qz, 7, 2.4, gain=0.55)
    bill = 1 - np.abs(fbm(qx, sy, qz, 5, 9.0, gain=0.5, off=23.0)) * 2.0          # 뭉게뭉게한 알갱이
    wisp = fbm(qx, qy * 3.4, qz, 4, 14.0, gain=0.55, off=47.0)                      # 가는 줄(권운)
    big = fbm(px, py, pz, 3, 1.15, off=5.5)                                        # 넓게 개거나 덮이는 곳

    # 4) 위도별 덮임 — 적도 수렴대(조금 북쪽), 중위도 폭풍대(남반구가 더 짙다), 아열대는 갠다
    cov = (-0.10
           + 0.36 * np.exp(-((LAT * 180 / math.pi - 6) / 7.5) ** 2)
           + 0.30 * np.exp(-((al - 52) / 15) ** 2) * np.where(sgn < 0, 1.25, 1.0)
           - 0.26 * np.exp(-((al - 24) / 9.5) ** 2)
           - 0.10 * smooth(72, 88, al))
    field = base * 1.05 + cov + big * 0.40 + boost * 0.20
    d = smooth(-0.02, 0.78, field)
    tex = np.clip(bill, 0, 1)
    d = d * (0.42 + 0.58 * tex) + d * d * 0.22                                   # 속에도 결이 있고, 두꺼운 곳만 희다
    # 가장자리는 가는 줄로 풀어 낸다
    d = np.clip(d + wisp * 0.20 * smooth(-0.15, 0.25, field) * (1 - d), 0, 1)
    # 흩어진 작은 구름밭(무역풍대의 적운, 층적운) — 옅고 잘다
    sm = fbm(qx, qy * 1.3, qz, 5, 13.0, gain=0.58, off=61.0)
    sm2 = fbm(qx, qy, qz, 3, 4.2, off=83.0)
    small = smooth(0.10, 0.50, sm + sm2 * 0.9 + cov * 0.55 + 0.02) * 0.62
    cell = 1 - np.abs(fbm(qx, qy, qz, 3, 34.0, gain=0.5, off=29.0)) * 2.4          # 잔 알갱이
    small = small * np.clip(0.35 + 0.65 * cell, 0, 1)
    d = 1 - (1 - np.clip(d, 0, 1)) * (1 - small)
    out[y0:y0 + ys.size] = d
    print(f'\r{y0 + ys.size}/{H}', end='', flush=True)

out = np.clip(out, 0, 1) ** 1.05
print('\n덮임 평균', float(out.mean()), ' 0.5 넘는 비율', float((out > 0.5).mean()))
im = Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'L')
if OUT.lower().endswith('.webp'): im.save(OUT, 'WEBP', quality=70, method=6)
else: im.save(OUT)
