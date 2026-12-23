"""The bottom of the trench, day 6: a whale that lies on its back, a field of black smokers at the foot of the wall, stacks of basalt columns fifty metres high.
World axes round (126, bed, 12); heights come from terrain.js. Everything tall stays close to the wall, where the megalodon has no room anyway.
Out: .assets-raw/blender/deep.glb (bones, vents, columns, southwall, northwall _lod0-2) and src/world/deep.json (walls, vent mouths).   run.sh deep [preview]"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(__file__))
import wrecklib as W
from wrecklib import *

PREVIEW = 'preview' in lib.args(); lib.reset(); CX, CZ = 126, 12; ground = bed(CX, CZ, 60); T0 = time.time(); on = lambda x, z, dy=0.0: A3(x, float(ground(x, z)) + dy, z)
say = lambda *a: print('%5.0fs' % (time.time() - T0), *a, flush=True)
B = dict(layer='bone', wear=.5); MOUTHS = []


def loft(rows, layer='bone', col=False, wear=.5):
    """Closed skin over cross-sections [n, k, 3]."""
    P = np.asarray(rows, float); n, k = P.shape[:2]; P = np.concatenate([P, P[:, :1]], 1); w = k + 1; i, j = np.meshgrid(np.arange(n - 1), np.arange(k), indexing='ij'); q = (i * w + j).ravel(); F = np.r_[np.c_[q, q + 1, q + w + 1], np.c_[q, q + w + 1, q + w]]; d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P.mean(1), axis=0), axis=1))]; g = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1); U = np.stack([np.repeat(d[:, None], w, 1), g], -1); V = P.reshape(-1, 3); c = P.mean(1)[:, None]
    N = vnormals(V, F)
    if np.sum(N * (P - c).reshape(-1, 3)) < 0: F = F[:, ::-1]
    W.M.add(V, F, U.reshape(-1, 2), layer, 'bare', wear)
    for e in (0, n - 1): m = P[e].mean(0); f = np.array([(0, a + 1, a + 2) for a in range(k)]); v = np.vstack([m[None], P[e]]); W.M.add(np.r_[v, v], np.r_[f, f[:, ::-1] + len(v)], np.r_[v, v][:, :2] * 0 + 1 + np.r_[v, v][:, [0, 2]] % 4, layer, 'bare', wear)
    if col: s = P[:: max(1, n // 6), :: max(1, k // 6)]; a, b = s.shape[:2]; W.COL.append(np.array([t for i in range(a - 1) for j in range(b - 1) for t in ((s[i, j], s[i, j + 1], s[i + 1, j + 1]), (s[i, j], s[i + 1, j + 1], s[i + 1, j]))]))


def whale():
    r = np.random.default_rng(2); S = 1.18
    spine = spline([(4.2, .55, 0), (1.5, .5, .15), (-1.5, .42, .1), (-5, .36, -.35), (-8.5, .28, -1.2), (-12, .16, -2.6), (-15, .02, -4.6)], 200); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(spine, axis=0), axis=1))]; at = lambda s: np.array([np.interp(s, d, spine[:, c]) for c in range(3)]); L = d[-1]; s = 0; k = 0; H = ground(16, 26)
    put = lambda p: (lambda q: q + A3(0, float(ground(q[0], q[2])), 0))(rot(y=28) @ (np.asarray(p, float) * S) * 1 + A3(16, 0, 26)); Rw = rot(y=28)
    while s < L - .2:
        t = s / L; z = .36 * (1 - .15 * abs(t - .25)) * (1 - .72 * max(0, t - .45) / .55); c = at(s); T = unit(at(s + .05) - at(max(0, s - .05))); X = unit(np.cross((0, 1, 0), T)); Y = np.cross(T, X); R = Rw @ np.stack([X, T, Y], 1) @ rot(x=r.uniform(-6, 6), z=r.uniform(-9, 9)); p = put(c + A3(0, r.uniform(-.05, .02), 0)); h = z * .62
        lathe([(1e-4, -h), (z * .95, -h), (z, -h * .85), (z * .78, -h * .3), (z * .78, h * .3), (z, h * .85), (z * .95, h), (1e-4, h)], p, R, 14, k=S, **B)
        if t < .8:  # side processes; the tall spines are under the sand
            for q in (1, -1): a = R @ A3(q * z * .7, 0, 0) * S; b = R @ A3(q * z * (2.6 - t), r.uniform(-.1, .1), -.12) * S; tube(np.linspace(p + a, p + b, 4), [z * .34, z * .22, z * .27, z * .16], 7, flat=.42, up=R @ A3(0, 0, 1), **B)
        if .02 < t < .40 and k % 1 == 0:
            u = (t - .02) / .38; big = .72 + .5 * math.sin(math.pi * min(1, u * 1.15 + .12))
            for q in (1, -1):
                if r.random() < .12: continue
                cut = 1 if r.random() > .25 else r.uniform(.45, .8); lean = r.uniform(-.09, .09) + .22 * u; P = np.array([(.30, .05), (.95, .12), (1.66, .80), (1.86, 1.65), (1.60, 2.50), (.92, 3.10)]) * big; P = spline(np.c_[P[:, 0] * q, P[:, 1], P[:, 1] * lean], 15); P = P[: max(4, round(15 * cut))]; V = p + (P @ np.stack([Rw @ X, A3(0, 1, 0), Rw @ T])) * S * 1.05; tube(V, [.11, .15, .135, .125, .12, .07], 8, flat=.6, up=Rw @ T, col=True, **B)
        s += z * 1.38; k += 1
    for i in range(7): a = r.uniform(0, 6.28); q = put((r.uniform(-4, 5), .04, r.choice([-1, 1]) * r.uniform(2.6, 3.8))); P = spline([(0, 0, 0), (.7, .06, .3), (1.4, .1, .35), (2.1, .0, .1)], 9) @ rot(y=math.degrees(a)).T + q; tube(P, [.09, .10, .08, .04], 8, flat=.6, **B)  # fallen ribs
    # skull, rolled on its side a little ahead of the spine
    R = Rw @ rot(x=24, y=9, z=-3); o = put((5.4, .55, .1)); rows = []
    for t in np.r_[0, .012, np.linspace(.03, 1, 26 if W.Q == 0 else 12 if W.Q == 1 else 6)]:
        w = np.interp(t, [0, .025, .06, .14, .24, .30, .42, .7, 1], [.12, .62, .92, 1.22, 1.30, .92, .62, .36, .10]); h = np.interp(t, [0, .025, .07, .18, .3, .5, .8, 1], [.10, .44, .63, .74, .55, .32, .20, .07]); y = .55 * math.sin(math.pi * min(1, t * .9)) + (.10 if t < .3 else 0); a = np.linspace(0, 2 * math.pi, 21)[:-1]; ridge = 1 + .22 * np.exp(-((a - math.pi / 2) / .3) ** 2) - .25 * np.exp(-((np.abs(np.cos(a)) - .55) / .16) ** 2) * (np.sin(a) > 0) * (1 if t > .12 else 0)
        rows.append(np.stack([np.full(20, t * 5.3), y + np.sin(a) * h * ridge, np.cos(a) * w * (1 - .15 * np.maximum(0, np.sin(a)))], 1) @ R.T * S + o)
    loft(rows, col=True)
    for q in (1, -1):
        if W.Q < 2: ring(R @ A3(1.35, .35, q * 1.12) * S + o, .24 * S, .10, R @ rot(x=90 - q * 8), 16, 7, **B)
        P = spline([(.5, -.35, q * 1.35), (1.7, -.42, q * 1.95), (3.2, -.40, q * 1.75), (4.6, -.3, q * .95), (5.6, -.15, q * .12)], 16) + (A3(.5, -.1, 1.1) if q > 0 else 0); P = P @ Rw.T * S + o; P[:, 1] = np.maximum(P[:, 1], ground(P[:, 0], P[:, 2]) + .10); tube(P, [.12, .24, .20, .17, .10], 10, flat=.62, col=True, **B)
    for q in (1, -1):  # shoulder blade and flipper
        c = put((3.6, .02, q * 3.0)); a = np.linspace(.35, 2.6, 9); sheet(lambda u, v, c=c, q=q: c + np.stack([np.cos(u) * v, .12 + .10 * np.sin(u * 2) + 0 * v, np.sin(u) * v * q], 1) @ Rw.T * S, (.4, 2.5, .12, 1.25), (1.6, 1.1), step=.22, thick=.05, layer='bone', rim='bone', wear=.5, col=False)
        e = put((2.9, .1, q * 3.4)); [tube(np.linspace(e + Rw @ A3(-j * .55, 0, q * (j * .28 + i * .16)), e + Rw @ A3(-j * .55 - .46, 0, q * (j * .28 + .22 + i * .17)), 4), [.085, .055, .055, .08], 7, **B) for j in range(1, 5) for i in range(4 if j > 1 else 2)]
    c = put((-6.4, .55, -.1)); a = np.linspace(0, 1, 9); lath = [np.stack([np.full(12, 0) + np.cos(b := np.linspace(0, 2 * math.pi, 13)[:-1]) * .105 * (1 - t) ** .8 + .03 * t, np.full(12, t * .24), np.sin(b) * .035 * (1 - t) ** .8], 1) @ (rot(x=150, y=40, z=20)).T + c for t in np.linspace(0, .97, 8)]; loft(lath)  # somebody left a tooth in it


def chimney(x, z, h, r0, seed, mouth=False):
    r = np.random.default_rng(seed); n = max(6, round(h * (4.2, 2.2, 1.2)[W.Q])); prof = []
    for i in range(n + 1): t = i / n; f = 1 + .13 * math.sin(i * 1.1 + seed) + r.uniform(-.09, .12); prof.append((max(.08, r0 * (1 - .72 * t ** .8) * f), t * h))
    lean = rot(x=r.uniform(-5, 5), z=r.uniform(-5, 5)); p = on(x, z, -.5); top = prof[-1]; prof += [(top[0] * .62, h + .03), (top[0] * .5, h - .35)]; lathe(prof, p, lean, 18, 'vent', wear=.5, wob=r0 * 1.25, wsc=(1.15 / r0 ** .5, .22, 1.15 / r0 ** .5), col=h > 2)  # hot water runs up and down: fluted, not stacked
    if mouth: MOUTHS.append([*(round(float(q), 2) for q in p + lean @ A3(0, h, 0)), round(top[0], 2)])
    if W.Q < 2 and h > 4:  # flanges: shelves where hot water pooled and set
        for i in range(1 + (h > 9)): t = r.uniform(.2, .6); a = r.uniform(0, 6.28); q = p + lean @ A3(math.cos(a) * r0 * .55, t * h, math.sin(a) * r0 * .55); lathe([(1e-4, -.34), (.3, -.25), (.62, -.05), (.72, .03), (.66, .07), (1e-4, .02)], q, lean, 13, 'vent', wear=.5, wob=.3, k=r.uniform(.8, 1.5) * r0 / 1.1)


def vents():
    MOUTHS.clear(); r = np.random.default_rng(6); x0, z0 = 3.0, 6.0
    sheet(lambda u, v: (lambda P: np.c_[P[:, 0], ground(P[:, 0], P[:, 1]) - .25 + 2.3 * np.clip(1 - v, 0, 1) ** 1.6 * (.6 + .8 * fbm(np.c_[P, P[:, 0] * 0], .5, 3)), P[:, 1]])(np.c_[x0 + np.cos(u) * v * 8.5, z0 + np.sin(u) * v * 9.5]), (0, 2 * math.pi, .02, 1), (38, 8.5), step=.8, thick=0, layer='vent', ref=lambda P: P - A3(0, 1, 0), wear=.5, colstep=2.2, uv=lambda a, b, P: P[:, [0, 2]] + 24)
    for dx, dz, h, q, m in ((0, 0, 15, 1.9, 1), (1.7, 1.6, 10.5, 1.3, 1), (-1.6, 1.5, 8.2, 1.2, 0), (2.0, -1.9, 7.4, 1.1, 1), (-1.4, -2.2, 5.2, .9, 0), (5.2, 4.4, 6.2, .9, 1), (5.9, 5.3, 3.8, .7, 0), (4.4, -6.6, 4.8, .8, 1), (3.6, -7.3, 2.7, .6, 0), (7.4, -1.6, 2.4, .6, 0), (7.9, -1.0, 3.4, .55, 0), (-4.8, 5.2, 3.4, .8, 0)): chimney(x0 + dx, z0 + dz, h, q, int(abs(dx * 13 + dz * 7) * 10) % 99 + 1, m)
    for i in range(26 if W.Q == 0 else 12 if W.Q == 1 else 0): a = r.uniform(0, 6.28); d = r.uniform(4, 11); chimney(x0 + math.cos(a) * d, z0 + math.sin(a) * d, r.uniform(.7, 1.9), r.uniform(.2, .45), i + 100)
    for i in range(16 if W.Q < 2 else 0): a = r.uniform(0, 6.28); d = r.uniform(3, 12); q = on(x0 + math.cos(a) * d, z0 + math.sin(a) * d, .1); s = r.uniform(.25, .8); ball(q, s, 'vent', 'bare', .5, 10, (1, r.uniform(.5, .8), r.uniform(.6, 1.2)), wob=.7)


def voronoi(x0, z0, rx, rz, a, r, seed):
    """Cooling cracks: cells with four to seven sides, no two alike. -> [(centre, corners [k, 2], neighbour behind each side)]"""
    S = [(x0 + i * a * 1.5 + r.uniform(-.42, .42) * a, z0 + (j + .5 * (i & 1)) * a * 1.732 + r.uniform(-.42, .42) * a) for i in range(-13, 14) for j in range(-13, 14)]; S = np.array([p for p in S if r.random() > .10]); out = {}  # a seed that is missing: its neighbours grow into one thick column
    for i, c in enumerate(S):
        if math.hypot((c[0] - x0) / rx, (c[1] - z0) / rz) + (float(noise(A3(c[0], 0, c[1]), .35, seed)) - .5) * .35 > 1: continue
        P = [(c + np.array(q) * a * 4, -1) for q in ((-1, -1), (1, -1), (1, 1), (-1, 1))]  # corner, neighbour behind the side that starts there
        for n in np.argsort(((S - c) ** 2).sum(1))[1:22]:
            m, d = (S[n] + c) / 2, S[n] - c; h = [(p - m) @ d for p, _ in P]; Q = []
            for t in range(len(P)):
                u = (t + 1) % len(P); p, e = P[t]
                if h[t] <= 0: Q.append((p, e))
                if (h[t] <= 0) != (h[u] <= 0): q = p + (P[u][0] - p) * h[t] / (h[t] - h[u]); Q.append((q, int(n) if h[t] <= 0 else e))
            P = Q
        out[i] = (c, np.array([p for p, _ in P]), [e for _, e in P])
    return out


def pillar(c, R, low, top, seed, tint, tilt=(0, 0), grow=.55, base=None, place=lambda P: P, col=True):
    """One column: drums of stone with a groove at every joint, chipped arrises, a head that has snapped off. low[k]: how deep side k can be seen; base: closed below as well.
    Stone only ever swells out from the cell, so two neighbours overlap and no light gets between them."""
    r = np.random.default_rng(seed); n = len(R); E = np.roll(R, -1, 0) - R; L = np.linalg.norm(E, axis=1); O = np.c_[E[:, 1], -E[:, 0]] / np.maximum(L, 1e-6)[:, None]; O *= np.sign(((R + E / 2 - c) * O).sum(1))[:, None]; rad = np.linalg.norm(R - c, axis=1).mean(); inr = ((R - c) * O).sum(1).min() * .85; y0 = min(low); J = [y0]; per = np.r_[0, np.cumsum(L)]; uo = r.uniform(1, 5, 2)
    while J[-1] < top - .5: J.append(J[-1] + r.choice([1.1, 2.2, 3.6, 5.6], p=[.2, .3, .3, .2]) * r.uniform(.8, 1.25) * (1 if J[-1] + ground.y0 > -58 or base else 1.7))
    J = J[:-1] if len(J) > 1 and top - J[-2] < 1.1 else J[:-1] or J; J = J + [top]; m = len(J) - 1; sw, off, tl, sh = r.uniform(.015, .10, m), r.uniform(0, 6.28, m), r.normal(0, .10, (m + 1, 2)), r.uniform(.82, 1.16, m); chip = (.10 + r.random(n) ** 3 * .5) * rad; bul = r.uniform(.02, .085, (m, n)); tilt = np.array(tilt, float)
    lev = []  # (height, drum, swelling 0..1, shade, joint)
    if W.Q == 0:
        for h in range(m): g = min(.10, (J[h + 1] - J[h]) * .2); lev += [(J[h], h, 0, .30, h), (J[h] + g, h, 1, 1, h), (J[h + 1] - g, h, 1, 1.05, h + 1)]
    else:
        st = (1, 1, 4)[W.Q]; lev = [(J[h], h, .8, .9, h) for h in range(0, m, st)]
    lev.append((top, m - 1, .72, 1.12, m)); V, T, U, G = [], [], [], []; fine = W.Q == 0; w = 4 if fine else 2
    for y, h, s, shade, j in lev:
        o = np.array([math.cos(off[h]), math.sin(off[h])]) * sw[h] * inr * s; C1 = c + (R - c) * (1 + sw[h] * s) + o; last = y == top
        for k in range(n):
            a, b = C1[k], C1[(k + 1) % n]; q = O[k] * bul[h, k] * s; pts = [a, a + (b - a) * .14 + q, a + (b - a) * .86 + q, b] if fine else [a, b]; hh = [k, None, None, (k + 1) % n] if fine else [k, (k + 1) % n]
            for i, p in enumerate(pts):
                d = p - c; ch = (chip[hh[i]] if hh[i] is not None else (chip[k] * .3 + chip[(k + 1) % n] * .1 if i == 1 else chip[k] * .1 + chip[(k + 1) % n] * .3)) if last else 0; yy = y + (d @ tilt - ch if last else d @ tl[j] * (0 if j == 0 else 1)); V.append((p[0], yy, p[1])); T.append(np.array(tint) * shade * sh[h] * (.8 if fine and i in (0, 3) else 1)); U.append((uo[0] + per[k] + L[k] * (i / (w - 1)), yy * .8 + uo[1])); G.append(grow)
    V = np.array(V); N = len(lev); row = n * w; F = []
    for k in range(n):
        s0 = max([0] + [i for i in range(N) if lev[i][0] <= low[k]])
        for i in range(s0, N - 1):
            for t in range(w - 1): a = i * row + k * w + t; F += [(a, a + row, a + 1), (a + 1, a + row, a + row + 1)]
    F = np.array(F); f0 = F[0]
    def face(V, F, ref):  # wound so that it looks away from ref
        q = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); m = V[F].mean(1) - ref(V[F].mean(1)); f = (q * m).sum(1) < 0; F = F.copy(); F[f] = F[f][:, ::-1]; return F
    F = face(V, F, lambda m: np.c_[np.full(len(m), c[0]), m[:, 1], np.full(len(m), c[1])]); T = np.clip(T, 0, 1); W.M.add(place(V), F, U, 'basalt', T, .5, G)
    # the head: a rough break, not a lid
    for e in ((1, 0) if base else (1,)):
        ring = V[-row:] if e else V[:row]; ring = ring.reshape(n, w, 3)[:, :w - 1].reshape(-1, 3); k = len(ring); mid = ring.mean(0); rr = r.normal(0, .085 * rad, (k, 1)) * A3(0, 1, 0)
        if fine: inn = mid + (ring - mid) * r.uniform(.55, .82, (k, 1)) + rr + A3(0, .02 * rad if e else -.05, 0); X = np.vstack([ring, inn, mid[None] + A3(0, r.normal(0, .10) * rad, 0)]); i = np.arange(k); q = (i + 1) % k; H = np.r_[np.c_[i, q, i + k], np.c_[q, q + k, i + k], np.c_[i + k, q + k, np.full(k, 2 * k)]]
        else: X = np.vstack([ring, mid[None] + A3(0, .22 * rad if e else 0, 0)]); i = np.arange(k); H = np.c_[i, (i + 1) % k, np.full(k, k)]
        H = face(X, H, lambda m: np.array([[c[0], (J[0] + top) / 2, c[1]]])) if n else H; W.M.add(place(X), H, X[:, [0, 2]] - c + 4 + uo[0], 'basalt', np.clip(np.array(tint) * 1.12, 0, 1), .5, min(1, grow * 1.7))
    if W.Q == 0 and col:
        S1 = c + (R - c) * 1.06; Y = lambda k, y: A3(S1[k, 0], y + ((S1[k] - c) @ tilt if y == top else 0), S1[k, 1]); q = []
        for k in range(n):
            b = (k + 1) % n; d = max(1, math.ceil((top - low[k]) / 11)); ys = [low[k] + (top - low[k]) * i / d for i in range(d + 1)]
            for p0, p1 in zip(ys, ys[1:]): q += [(Y(k, p0), Y(k, p1), Y(b, p0)), (Y(b, p0), Y(k, p1), Y(b, p1))]
        for e in ((top, y0) if base else (top,)): q += [(Y(0, e), Y(k, e), Y(k + 1, e)) for k in range(1, n - 1)]
        q = np.array(q); W.COL.append(place(q.reshape(-1, 3)).reshape(-1, 3, 3))


def shard(r, a): k = r.integers(4, 8); t = np.sort((np.arange(k) + r.uniform(-.28, .28, k)) * 2 * math.pi / k); return np.c_[np.cos(t), np.sin(t)] * a * r.uniform(.82, 1.12, (k, 1))


def stack(x0, z0, rx, rz, depth, a, seed):
    """A bundle of basalt columns, its highest heads at `depth` metres under the sea. One flank has fallen; on the others single columns are snapped, missing or leaning out.
    A side is only made where the neighbour is lower, so fifty metres of rock cost little."""
    r = np.random.default_rng(seed); Y = depth - ground.y0; cells = voronoi(x0, z0, rx, rz, a, r, seed); C = {}; n0, c0, p0 = len(W.M.D['P']), len(W.COL), len(PERCH); fall = r.uniform(0, 6.28); deep_ = lambda y: float(sm(-82, -28, y + ground.y0)) * .8 + .15
    for i, (c, R, nb) in cells.items():
        u = r.random(8); e = math.hypot((c[0] - x0) / rx, (c[1] - z0) / rz); g = float(ground(*c)); t = math.atan2(c[1] - z0, c[0] - x0); T = Y - 1.5 * e * e - 16 * min(1, e + .15) * float(sm(.30, .85, noise(A3(c[0], 0, c[1]), .38, seed + 3))) - u[1] ** 4 * 7; T = g + (T - g) * (1 - .72 * float(sm(.1, 1.0, math.cos(t - fall) * e)) * (.8 + .4 * u[2]))
        if e > .5 and u[0] < .42: T = g + (T - g) * (.12 + .75 * u[3] ** .8)  # snapped: some low, beside others that stand to their full height, or the outline turns into stairs
        if T - g > 1.2: snap = .20 if u[4] < .65 else .52; C[i] = (T, (u[5] - .5) * 2 * snap, (u[6] - .5) * 2 * snap, u[7], g, e)
    for i, (T, tx, tz, u, g, e) in C.items():
        c, R, nb = cells[i]; f0 = g - 1.5 - 2.6 * min(1.5, e); low = [max(f0, C[n][0] - 1.6) if n in C else f0 for n in nb]; low = [min(l, T - .3) if l < T + .7 else T - .3 for l in low]; k0 = .60 + .40 * u; pillar(c, R, low, T, seed * 1000 + i, (k0, k0 * .97, k0 * .90), (tx, tz), deep_(T))
        if W.Q == 0 and T + ground.y0 > -47 and u < .6 and abs(tx) + abs(tz) < .4: PERCH.append([round(float(c[0]), 2), round(T, 2), round(float(c[1]), 2)])
    # it grew out of a flow that sagged while it set: the whole bundle leans, bends and spreads towards its foot
    b0 = float(ground(x0, z0)); r2 = np.random.default_rng(seed + 50); lx, lz = r2.uniform(-.03, .03, 2); cx, cz = r2.uniform(2.0, 3.4) * r2.choice([-1, 1]), r2.uniform(1.2, 2.6) * r2.choice([-1, 1])
    def lean(P): d = P[..., 1] - b0; f = 1 + .22 * np.clip(1 - d / (Y - b0), 0, 1.2) ** 1.6; P[..., 0] = x0 + (P[..., 0] - x0) * f + lx * d + cx * (d / 45) ** 2 * np.sign(d); P[..., 2] = z0 + (P[..., 2] - z0) * f + lz * d + cz * (d / 45) ** 2 * np.sign(d); return P
    for L in (W.M.D['P'][n0:], W.COL[c0:]):
        for P in L: lean(P)
    if W.Q == 0: PERCH[p0:] = [[round(float(q), 2) for q in lean(np.array(p, float))] for p in PERCH[p0:]]
    # columns that came away and lean against the bundle, and what broke off round the foot
    lay = lambda q, L, w, Rt, s, g, col=True: pillar(np.zeros(2), shard(np.random.default_rng(s), w), [-L / 2] * len(shard(np.random.default_rng(s), w)), L / 2, s, (.8, .78, .73), r3.normal(0, .3, 2), g, True, lambda P: P @ Rt.T + q, col); r3 = np.random.default_rng(seed + 90)
    for i in range(5): t = fall + r3.normal(0, 1.1); L = r3.uniform(7, 15); d = 1.22 + .035 * L; q = on(x0 + math.cos(t) * rx * d, z0 + math.sin(t) * rz * d, L * .42); z = r3.uniform(9, 22); Rt = rot(y=-math.degrees(t)) @ rot(z=z) @ rot(y=r3.uniform(0, 90)); lay(q, L, a * r3.uniform(.7, 1.0), Rt, seed * 77 + i, deep_(q[1]))
    for i in range(22 if W.Q < 2 else 10): t = r3.uniform(0, 6.28) if i % 3 else fall + r3.normal(0, .6); d = r3.uniform(1.2, 2.3); L = r3.uniform(.7, 4.6) if i < 10 else r3.uniform(.5, 1.6); w = a * r3.uniform(.55, 1.0); q = on(x0 + math.cos(t) * rx * d, z0 + math.sin(t) * rz * d, w * .45); lay(q, L, w, rot(x=r3.uniform(68, 108), y=r3.uniform(0, 360)), seed * 99 + i, deep_(q[1]), i < 10)
    if W.Q == 0: t = lean(A3(x0, Y, z0)); PILLARS.append([round(float(x0 + t[0]) / 2, 1), round(float(z0 + t[2]) / 2, 1), round(float(ground(x0, z0)), 1), round(Y, 1), round(max(rx, rz) * .92 + 1, 1)])


PERCH = []; PILLARS = []


def columns():
    """What the fight sees: a stack that stands free in the trench and ends level with the diver, two lower ones at its foot."""
    stack(-5.0, -15.0, 5.2, 6.2, -21, .86, 9); stack(1.5, -24.5, 3.6, 4.4, -40, .72, 12); stack(-11.0, -24.0, 3.2, 3.0, -50, .72, 15)


def southwall(): stack(-17.5, 32.0, 4.4, 7.0, -20, .92, 21)
def northwall(): stack(-18.0, -42.0, 4.4, 7.5, -25, .92, 33)  # buttresses of the reef wall


obs = []; C = []
for q in ((0,) if PREVIEW else (0, 1, 2)):
    for f in (whale, vents, columns, southwall, northwall):
        W.Q = q; W.M, W.NET, W.COL = Mesh(), Mesh(), []; f(); D = W.M.get(); tree = tree_of(D); ao, vis = light(D, tree, ground, 40, 1.6)
        if f in (whale, vents): D['G'] = D['G'] * .45
        if q == 0: C += W.COL
        n = {'whale': 'bones'}.get(f.__name__, f.__name__); obs.append(to_object(f'{n}_lod{q}', D, ao, np.clip(vis * 1.1, 0, 1))); say(f'{n}_lod{q}', len(D['P']), 'verts', W.M.tris, 'tris')
    if q == 0: json_m = [list(m) for m in MOUTHS]
C = np.concatenate(C); C = C[C[:, :, 1].max(1) > ground(C[:, :, 0].mean(1), C[:, :, 2].mean(1)) - .1]; V, ix = np.unique(np.round(C.reshape(-1, 3) * 100).astype(int), axis=0, return_inverse=True); ix = ix.reshape(-1, 3)
if not PREVIEW: json.dump(dict(at=[CX, CZ], v=V.ravel().tolist(), f=ix.ravel().tolist(), mouths=json_m, pillars=PILLARS, perch=PERCH), open(os.path.join(lib.ROOT, 'src/world/deep.json'), 'w'), separators=(',', ':')); lib.export('deep', obs)
say('walls', len(ix)); [setattr(o, 'hide_render', True) for o in obs[5:]]
q, F = lattice(-50, 50, -58, 50, 100, 108); s = Mesh(); s.add(np.c_[q[:, 0], ground(q[:, 0], q[:, 1]), q[:, 1]], F, (q + 60) / 2, 'bone', 'bare', 0); to_object('sand', s.get()); y = lambda x, z, d: (x, float(ground(x, z)) + d, z)
PV = [(y(24, -10, 5), y(1, -13, 6), 45), ((-26, 62, 6), (-6, 56, -14), 75), ((8, 52, -4), (-5, 46, -15), 70), ((-9, 60, -3), (-6, 55, -13), 70), (y(8, 4, 3), y(-4, -14, 10), 75), (y(33, 38, 5), y(15, 27, 1), 45)]
preview(os.path.join(lib.ROOT, '.smoke/wfix/deep'), PV)
