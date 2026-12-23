"""Texture array of the reef, layers 0-13 and 15: small high-poly scenes rendered straight down, or painted height fields. All tile."""
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np, bpy, lib
from mathutils.kdtree import KDTree
from reeflib import *

N = 512
ONLY = lib.args()
R = np.random.default_rng
yy, xx = np.mgrid[0:N, 0:N]; X, Y = (xx + .5) / N, (yy + .5) / N


def clear():
    lib.reset()


def rot_to(d):
    """Rotation taking +Z to each unit d [k, 3]."""
    d = d / np.linalg.norm(d, axis=1, keepdims=True); x = np.cross(np.where(np.abs(d[:, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]]), d); x /= np.linalg.norm(x, axis=1, keepdims=True); return np.stack([x, np.cross(d, x), d], -1)


def instances(tV, tF, tC, pos, M, tint):
    V = np.einsum('kij,vj->kvi', M, tV) + pos[:, None]; C = tC[None] * tint[:, None]; k = len(pos); F = tF[None] + (np.arange(k) * len(tV))[:, None, None]
    return V.reshape(-1, 3), C.reshape(-1, 3), F.reshape(-1, 3)


def lathe(prof, col, sides=10):
    a = np.arange(sides) / sides * 2 * math.pi; r, z = np.array(prof).T; V = np.stack([r[:, None] * np.cos(a), r[:, None] * np.sin(a), np.broadcast_to(z[:, None], (len(r), sides))], -1).reshape(-1, 3)
    F = [];
    for i in range(len(r) - 1):
        for j in range(sides): p, q = i * sides + j, i * sides + (j + 1) % sides; F += [(p, q, q + sides), (p, q + sides, p + sides)]
    return V, np.array(F), np.repeat(np.array(col, float), sides, 0)


def wrap(pos, m=.12):
    """Copies of the points near the border so the tile is periodic; returns positions and source ids."""
    out, ids = [], []
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            q = pos + [ox, oy, 0]; k = (q[:, 0] > -m) & (q[:, 0] < 1 + m) & (q[:, 1] > -m) & (q[:, 1] < 1 + m); out.append(q[k]); ids.append(np.nonzero(k)[0])
    return np.concatenate(out), np.concatenate(ids)


def heightmesh(h, col):
    """The ground of a tile, one cell larger than the camera on each side."""
    n = h.shape[0]; e = 40; ix = np.arange(-e, n + e, 3); H = h[np.ix_(ix % n, ix % n)]; C = col[np.ix_(ix % n, ix % n)]; w = len(ix); gx, gy = np.meshgrid((ix + .5) / n, (ix + .5) / n); V = np.stack([gx, gy, H], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(w - 1), np.arange(w - 1), indexing='ij'); q = (i * w + j).ravel(); return V, np.r_[np.c_[q, q + 1, q + w + 1], np.c_[q, q + w + 1, q + w]], C.reshape(-1, 3)


def shoot(name, parts, dist, aok=1.0, spp=24):
    V, F, C, k = [], [], [], 0
    for v, f, c in parts: V.append(v); F.append(f + k); C.append(c); k += len(v)
    V, F, C = np.concatenate(V), np.concatenate(F), np.concatenate(C); me = bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel()); me.loops.add(len(F) * 3); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, len(F) * 3, 3, dtype=np.int32)); me.update(calc_edges=True); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[C, np.ones(len(V))].astype(np.float32).ravel()); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    o = ortho(N, (.5, .5, 3), (0, 0, 0), 1, 'cna', dist, spp); A = np.clip(o['a'][..., :1], 0, 1) ** aok; save_tile(name, o['c'][..., :3] * A, o['n'][..., :3]); return o


def acro():  # tubular corallites leaning towards the branch tip (+v)
    clear(); r = R(1); P = scatter(150, 3); k = len(P); s = .032 * r.uniform(.75, 1.25, k); d = np.c_[r.normal(0, .22, k), r.uniform(.7, 1.5, k), np.full(k, 1.)]
    v, f, c = lathe([(1.15, -.3), (1.05, .6), (.95, 1.4), (.86, 1.95), (.62, 2.0), (.5, 1.7), (.0, 1.35)], [(.50, .40, .28), (.62, .51, .37), (.74, .64, .48), (.90, .83, .70), (.86, .78, .64), (.50, .40, .29), (.30, .23, .16)], 12)
    pos, id = wrap(np.c_[P, np.zeros(k)]); M = rot_to(d) * s[:, None, None]; n = pfbm(N, 24, 8, 5); col = mix((.44, .35, .25), (.60, .50, .36), n)
    shoot('acro', [heightmesh((n - .5) * .02, col), (lambda q: (q[0], q[2], q[1]))(instances(v, f, c, pos, M[id], r.uniform(.88, 1.1, (k, 1))[id] * np.ones(3)))], .06, .9)


def knobbly(count, h, rad, cups, seed, cols):
    """Upright branchlets, each wrapped in small side cups: the top of an Acropora table seen from above."""
    r = R(seed); P = scatter(count, seed); tilt = np.c_[r.normal(0, .25, (count, 2)), np.ones(count)]; H = h * r.uniform(.65, 1.2, count); W = rad * r.uniform(.8, 1.15, count); pos, id = wrap(np.c_[P, np.zeros(count)], .1); M = rot_to(tilt); lo, mid, tip = cols; parts = []
    v, f, c = lathe([(1.25, -.1), (1.0, .4), (.85, .8), (.55, .95), (.36, .93), (.0, .86)], [lo, lo, mid, tip, tip, mid], 10); S = M * np.stack([W, W, H], -1)[:, None]; tn = r.uniform(.82, 1.12, (count, 1)) * np.ones(3); q = instances(v, f, c, pos, S[id], tn[id]); parts.append((q[0], q[2], q[1]))
    v, f, c = lathe([(1.0, -.4), (.95, .7), (.6, 1.15), (.45, .9), (.0, .7)], [mid, mid, tip, mid, lo], 7); cp, cd, ct = [], [], []
    for z in range(cups): a = z * 2.4 + r.random(count); t = .35 + .55 * z / cups; loc = np.stack([np.cos(a) * W * 1.0, np.sin(a) * W * 1.0, H * t], -1); cp.append(np.einsum('kij,kj->ki', M, loc) + np.c_[P, np.zeros(count)]); cd.append(np.einsum('kij,kj->ki', M, np.stack([np.cos(a), np.sin(a), np.full(count, .9)], -1))); ct.append(tn)
    cp, cd, ct = map(np.concatenate, (cp, cd, ct)); pos, id = wrap(cp, .1); q = instances(v, f, c, pos, (rot_to(cd) * rad * .34)[id], ct[id]); parts.append((q[0], q[2], q[1])); return parts


def tabletop():
    clear(); n = pfbm(N, 10, 10, 9); shoot('tabletop', [heightmesh((n - .5) * .03, mix((.30, .25, .18), (.46, .38, .27), n)), *knobbly(330, .11, .0235, 9, 4, ((.46, .37, .26), (.68, .57, .42), (.93, .87, .75)))], .10, .7)


def under():  # fused radial branches seen from below, v = radius
    clear(); r = R(8); parts = [heightmesh((pfbm(N, 6, 6, 2) - .5) * .02 - .03, np.full((N, N, 3), (.10, .085, .07)))]; t = np.linspace(0, 1, 25); n = 15; W = r.uniform(-1, 1, (n, 3))
    for i in range(n):
        x = (i + .5 + .25 * W[i, 0]) / n + .022 * np.sin(2 * math.pi * (t * (1 + i % 2) + W[i, 1])); q = [np.c_[x, t, .012 * np.sin(2 * math.pi * (t * 2 + W[i, 2]))]]
        for m in range(4): y = (r.random() + m) / 4; q.append(np.c_[np.linspace(x[int(y * 24)], x[int(y * 24)] + 1 / n, 7), np.linspace(y, (y + .07), 7), np.full(7, -.004)])
        for z, p in enumerate(q):
            for ox in (-1, 0, 1):
                for oy in ((0,) if z == 0 else (0, -1)): g = Geo(); tube(g, p + [ox, oy, 0], np.full(len(p), .021 if z == 0 else .012), 9, 'under', cap=0); A = g.arrays(); parts.append((A[0], A[6], np.tile((.40, .33, .25), (len(A[0]), 1)) * r.uniform(.8, 1.1)))
    shoot('under', parts, .1, 1.1); T = load_tile('under'); k = smooth(.34, .0, T['c'].mean(-1)); n_ = T['n'].astype(float); save_tile('under', mix(T['c'], (.27, .22, .165), k * .85), mix(n_, (.5, .5, 1), k * .5))  # the gaps show the plate itself: brown, never black


def polyp():  # eight-tentacled polyps on fleshy skin
    clear(); r = R(5); k = 190; P = scatter(k, 12); v, f, c = lathe([(.42, -.2), (.34, .7), (.40, .95), (.16, .9), (0, .8)], [(.62, .50, .42), (.74, .62, .52), (.86, .76, .64), (.60, .45, .36), (.42, .30, .24)], 8); pos, id = wrap(np.c_[P, np.zeros(k)]); s = r.uniform(.022, .034, k); d = np.c_[r.normal(0, .3, (k, 2)), np.ones(k)]; M = rot_to(d) * s[:, None, None]; n = pfbm(N, 7, 7, 8); q = instances(v, f, c, pos, M[id], np.ones((len(id), 3))); parts = [heightmesh((n - .5) * .05, mix((.56, .42, .36), (.74, .60, .50), n)), (q[0], q[2], q[1])]
    v, f, c = lathe([(.13, 0), (.17, .45), (.12, .85), (.0, 1.0)], [(.68, .56, .47), (.78, .67, .57), (.88, .78, .68), (.92, .84, .75)], 5); pp, dd = [], []
    for j in range(8): a = j / 8 * 2 * math.pi + r.random(k) * .3; w = np.stack([np.cos(a), np.sin(a), np.full(k, .55)], -1); pp.append(np.c_[P, np.zeros(k)] + np.einsum('kij,kj->ki', M, np.stack([np.cos(a) * .3, np.sin(a) * .3, np.full(k, .85)], -1))); dd.append(np.einsum('kij,kj->ki', M, w))
    pp, dd = np.concatenate(pp), np.concatenate(dd); S = rot_to(dd) * np.tile(s, 8)[:, None, None] * 1.05; pos, id = wrap(pp); q = instances(v, f, c, pos, S[id], np.ones((len(id), 3))); parts.append((q[0], q[2], q[1])); shoot('polyp', parts, .05, .8)


def porites():  # tiny pits on lumpy tissue
    f1, f2, id = worley(N, scatter(1500, 2, 12), .06); r = R(2); big = pfbm(N, 5, 5, 3); pit = smooth(.004, .013, f1); h = pit * .9 + big * 5 + pfbm(N, 40, 40, 4) * .5; Nn, a = relief(h * 2.6, 1); c = mix((.46, .37, .26), (.74, .64, .48), pit * .8 + .2 * pnoise(N, 60, 60, 1)); c *= (.86 + .28 * big)[..., None] * (.93 + .14 * r.random(1500)[id])[..., None]; save_tile('porites', c * a[..., None] ** .8, Nn)


def plate():  # montipora / turbinaria: papillae ridges running outwards (v), pale growth bands
    f1, f2, id = worley(N, scatter(620, 7, 12, (1, .45)), .12, (1, .45)); w = pfbm(N, 9, 3, 6); h = smooth(.022, .002, f1) * 3.2 + pfbm(N, 26, 6, 1) * 3 + w * 4; Nn, a = relief(h * 1.7, 1); band = .5 + .5 * np.sin(2 * math.pi * (Y * 6 + w * .8)); c = mix((.46, .36, .26), (.80, .69, .52), np.clip(smooth(.022, .004, f1) * .6 + w * .35 + band * .15, 0, 1)); save_tile('plate', c * a[..., None], Nn)


def sponge():  # ropey walls: vertical cords, felted skin, ostia of every size
    r = R(3); w = pfbm(N, 5, 4, 4); rid = np.abs(np.sin(math.pi * (X * 9 + (pfbm(N, 5, 4, 9) - .5) * 2.6))) ** .7; rid *= .55 + .45 * smooth(.3, .6, pfbm(N, 8, 5, 19)); f1, f2, id = worley(N, scatter(900, 9, 8), .08); size = (r.random(900) ** 2.2 * 1.5 + .25)[id]; pit = smooth(.002, .013 * 1.0, f1 / size - .003); fuzz = pfbm(N, 90, 90, 5, 2); felt = pfbm(N, 30, 45, 6, 4)
    h = rid * 6 + pit * 2.2 + w * 9 + fuzz * 1.8 + felt * 5; Nn, a = relief(h * 1.3, 1); c = mix((.40, .30, .23), (.86, .74, .60), np.clip(rid * .34 + pit * .22 + felt * .5 + fuzz * .15 - .1, 0, 1)); save_tile('sponge', c * a[..., None], Nn)


def tissue():  # soft skin: anemone columns, kelp stipes, trunks
    n = pfbm(N, 6, 4, 11); st = pfbm(N, 60, 3, 12, 3); Nn, a = relief((n * 6 + st * 3) * 1.2, 1); save_tile('tissue', mix((.60, .52, .42), (.86, .79, .68), np.clip(n * .5 + st * .5, 0, 1)) * a[..., None], Nn)


def warped(f, amp, seed, freq=5):
    """Look `f` up at noise-displaced places: turns blobs into the frayed, creeping outlines living crusts have."""
    u = (pfbm(N, freq, freq, seed, 6) - .5) * amp + (pfbm(N, freq * 5, freq * 5, seed + 7, 4) - .5) * amp * .22; v = (pfbm(N, freq, freq, seed + 3, 6) - .5) * amp + (pfbm(N, freq * 5, freq * 5, seed + 9, 4) - .5) * amp * .22
    return f[(yy + (v * N).astype(int)) % N, (xx + (u * N).astype(int)) % N]


def crust():  # what covers every old rock: coralline pinks over turf, sheets of encrusting coral, bare limestone
    big, mid, fine = pfbm(N, 5, 5, 41), pfbm(N, 14, 14, 13), pfbm(N, 48, 48, 3, 4); turf = pfbm(N, 110, 110, 8, 2); h = big * 9 + mid * 6 + fine * 3 + turf * 1.6
    c = mix((.27, .245, .17), (.52, .47, .33), np.clip(turf * .75 + mid * .6 - .15, 0, 1))  # turf and silt
    lime = smooth(.54, .66, warped(pfbm(N, 9, 9, 77), .1, 5)); c = mix(c, mix((.50, .46, .39), (.70, .65, .56), fine), lime * .7)
    for sd, fr, th, lo, hi, amt in ((21, 6, .56, (.44, .28, .30), (.72, .50, .52), .85), (33, 9, .60, (.38, .25, .31), (.62, .45, .52), .75), (57, 11, .64, (.55, .33, .18), (.80, .54, .32), .8)):  # coralline: knobbly, cracked, pale rim
        f = warped(pfbm(N, fr, fr, sd, 3), .14, sd); m = smooth(th, th + .025, f); knob = pfbm(N, 34, 34, sd + 2, 3); rim = m * smooth(th + .075, th + .02, f); c = mix(c, mix(lo, hi, np.clip(knob * 1.3 - .15 + rim * .45, 0, 1)), m * amt * (.75 + .25 * fine)); h = h + m * 2.6 + m * knob * 5
    f1, f2, id = worley(N, scatter(1500, 14, 8), .05); pores = smooth(.003, .012, f1)
    for sd, fr, th, lo, hi in ((71, 5, .60, (.36, .32, .20), (.66, .60, .42)), (83, 6, .63, (.40, .30, .24), (.72, .58, .46))):  # sheets of small-polyped coral, thick enough to throw an edge
        f = warped(pfbm(N, fr, fr, sd, 3), .10, sd); m = smooth(th, th + .012, f); c = mix(c, mix(lo, hi, np.clip(pores * .7 + mid * .35 + m * smooth(th + .04, th, f) * .3, 0, 1)), m); h = h + m * 7 + m * pores * 1.6
    Nn, a = relief(h * 1.25, 1); save_tile('crust', c * a[..., None], Nn)


def brain():  # Platygyra: a labyrinth is band-passed noise; fine septa run down every ridge
    r = R(31); q = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None]) * N; f = np.fft.irfft2(np.fft.rfft2(r.random((N, N))) * np.exp(-((q - 13) / 2.6) ** 2), s=(N, N)); f /= f.std(); w = np.tanh((f + .42) * 1.5)
    gx, gy = np.roll(f, -1, 1) - np.roll(f, 1, 1), np.roll(f, -1, 0) - np.roll(f, 1, 0); l = np.maximum(np.hypot(gx, gy), 1e-6); gx, gy = gx / l, gy / l; fine = blur(r.random((N, N)), 1.1); sep = sum(fine[(yy + np.round(gy * t).astype(int)) % N, (xx + np.round(gx * t).astype(int)) % N] for t in range(-6, 7)); sep = np.clip((sep - sep.mean()) / sep.std() * .25 + .5, 0, 1)
    slope = 1 - np.abs(w); h = w * 6.5 + sep * (.7 + 1.6 * slope) + pfbm(N, 4, 4, 5) * 6; Nn, a = relief(h * 1.1, 1); c = mix((.50, .43, .30), (.74, .63, .46), smooth(-1, .6, w)); c = mix(c, (.84, .75, .58), smooth(.80, .98, w) * .4) * (.80 + .34 * sep)[..., None] * (.88 + .24 * pfbm(N, 5, 5, 8))[..., None]; save_tile('brain', c * a[..., None] ** .8, Nn)


def seg_field(segs, reach):
    """Distance to and thickness of a set of 2D capsules (tile units): height = rounded profile of the union."""
    h = np.zeros((N, N)); own = np.zeros((N, N))
    for x0, y0, x1, y1, r0, r1 in segs:
        a, b = max(0, int((min(x0, x1) - reach) * N)), min(N, int((max(x0, x1) + reach) * N) + 1); c, d = max(0, int((min(y0, y1) - reach) * N)), min(N, int((max(y0, y1) + reach) * N) + 1)
        if a >= b or c >= d: continue
        px, py = X[c:d, a:b] - x0, Y[c:d, a:b] - y0; dx, dy = x1 - x0, y1 - y0; t = np.clip((px * dx + py * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1); D = np.hypot(px - t * dx, py - t * dy); rr = r0 + (r1 - r0) * t; q = 1 - D / rr; v = np.maximum(q, -3)
        old = own[c:d, a:b]; m = (v > h[c:d, a:b]) if False else (np.sqrt(np.clip(1 - (D / rr) ** 2, 0, 1)) * rr > old); own[c:d, a:b] = np.where(m, np.sqrt(np.clip(1 - (D / rr) ** 2, 0, 1)) * rr, old)
    return own


def colonize(shape, seed, step, kill, reach, dens, base=(.5, .015)):
    """Space colonisation: veins that fill `shape(x, y)` without crossing, like a gorgonian does."""
    r = R(seed); A = r.random((dens, 2)); A = A[shape(A[:, 0], A[:, 1])]; nodes = [np.array(base)]; par = [-1]; dirs = [np.array([0, 1.])]
    for _ in range(400):
        Q = np.array(nodes); d = np.linalg.norm(A[:, None] - Q[None], axis=2); near = d.argmin(1); dm = d[np.arange(len(A)), near]; keep = dm > kill; A = A[keep]; near = near[keep]; dm = dm[keep]
        if not len(A): break
        ok = dm < reach; grown = 0
        for i in np.unique(near[ok]):
            m = A[ok][near[ok] == i] - Q[i]; v = unit((m / np.linalg.norm(m, axis=1, keepdims=True)).mean(0) + dirs[i] * .45 + r.normal(0, .12, 2)); p = Q[i] + v * step
            if np.linalg.norm(Q - p, axis=1).min() < step * .55: continue
            nodes.append(p); par.append(i); dirs.append(v); grown += 1
        if not grown: break
    n = len(nodes); w = np.zeros(n)
    for i in range(n - 1, 0, -1): w[i] = max(w[i], 1); w[par[i]] += w[i]
    return np.array(nodes), par, w


def fan_shape(x, y): x = (x - .5) * 1.12; a = np.arctan2(x, y); q = np.hypot(x, y); return q < (.93 + .05 * np.sin(a * 5 + 1) + .035 * np.sin(a * 13)) * np.where(np.abs(a) < .55, 1, 1 - (np.abs(a) - .55) * .62)


def fan():  # gorgonian: a coarse tree in a fine net
    Q, par, w = colonize(fan_shape, 5, .013, .02, .16, 1500); segs = [(*Q[par[i]], *Q[i], .0021 + .0016 * w[par[i]] ** .42, .0021 + .0016 * w[i] ** .42) for i in range(1, len(Q))]; tree = seg_field(segs, .03)
    r = R(9); P = scatter(3000, 5, 10, (1, .72)); kd = KDTree(len(P)); [kd.insert((p[0], p[1] * .72, 0), i) for i, p in enumerate(P)]; kd.balance(); W = np.stack([pfbm(N, 9, 9, 1), pfbm(N, 9, 9, 2)], -1) * .03; f = np.zeros((N, N))
    for j in range(N):
        for i in range(N): a = kd.find_n((X[j, i] + W[j, i, 0], (Y[j, i] + W[j, i, 1]) * .72, 0), 2); f[j, i] = a[1][2] - a[0][2]
    # thin net alpha as a distance ramp: stays crisp under magnification and thins out towards the rim
    q = np.hypot(X - .5, Y); inside = blur(fan_shape(X, Y).astype(float), 5); net = smooth(.0062, .0016, f) * smooth(.45, .62, inside); al = np.maximum(net * .95, smooth(.0001, .0016, tree)); h = np.maximum(net * .0022, tree) * N; Nn, a = relief(h * 1.1, 1)
    k = smooth(.0, .006, tree); c = mix((.80, .66, .56), (.62, .44, .36), k) * (.8 + .4 * pfbm(N, 14, 14, 6))[..., None] * (.75 + .25 * smooth(.0, .5, q))[..., None]; save_tile('fan', bleed(c, al), Nn, al)


def whip():  # open branching gorgonian, polyps along the twigs
    Q, par, w = colonize(lambda x, y: fan_shape(x, y) & (np.hypot(x - .5, y) > .1), 15, .011, .017, .2, 2600); segs = [(*Q[par[i]], *Q[i], .0036 + .0013 * w[par[i]] ** .42, .0036 + .0013 * w[i] ** .42) for i in range(1, len(Q))]; f = seg_field(segs, .04); bead = pfbm(N, 128, 128, 3, 1); al = smooth(.0002, .0026, f - .0012 * bead); Nn, a = relief((f + .0014 * bead * al) * N * 1.2, 1); c = mix((.92, .72, .62), (.66, .42, .34), smooth(.005, .012, f)) * (.78 + .36 * bead)[..., None]; save_tile('whip', bleed(c, al), Nn, al)


def kelp():  # four blades, base at u = 0, each a quarter of the tile high
    c = np.zeros((N, N, 3)); al = np.zeros((N, N)); h = np.zeros((N, N))
    for b in range(4):
        m = slice(b * N // 4, (b + 1) * N // 4); u = X[m]; v = (Y[m] * 4 - b - .5) * 2; n1, n2 = pfbm(N, 4, 6, 40 + b)[m], pfbm(N, 9, 40, 50 + b)[m]; bend = .1 * np.sin(u * 5 + b * 2); w = .80 * np.sin(math.pi * np.clip(u * .93 + .045, 0, 1) ** .72) ** .8 * (1 + .07 * np.sin(u * 40 + b)) + .02
        teeth = .06 * np.abs(((u * 34 + b * .3) % 1) - .5) * (w > .2); d = w - teeth - np.abs(v - bend) - .12 * smooth(.35, .75, pfbm(N, 13, 13, 60 + b)[m]) * smooth(.3, .9, u); al[m] = smooth(-.01, .05, d); cor = np.sin((v - bend) * 13 / np.maximum(w, .15) + n1 * 7 + u * 4); h[m] = (n2 * 5 + cor * .7 + n1 * 5) ; t = np.clip(.5 + .07 * cor + (n1 - .5) * .8, 0, 1)
        k = mix((.50, .38, .14), (.80, .67, .28), t); k = mix(k, (.88, .77, .42), smooth(.10, .02, d) * .5); spot = smooth(.68, .8, pfbm(N, 22, 22, 70 + b)[m]); k = mix(k, (.42, .30, .16), spot * .6 * smooth(.2, .8, u)); c[m] = k * (.90 + .2 * n2)[..., None]
    Nn, a = relief(h * .9, 1); save_tile('kelp', bleed(c * a[..., None], al), Nn, al)


def grass():  # u < 1/8: one solid blade; the rest: a tuft for the far cards
    r = R(4); c = np.zeros((N, N, 3)); al = np.zeros((N, N)); h = np.zeros((N, N)); vein = pfbm(N, 64, 3, 5, 2)
    # old blades go brown at the tip and grey with epiphytes
    m = X < .125; g = mix((.33, .36, .19), (.55, .57, .33), np.clip(Y * .8 + (vein - .5) * .7 + .1, 0, 1)); g = mix(g, (.50, .39, .24), smooth(.50, .95, Y + (pfbm(N, 12, 12, 8) - .5) * .9) * .9); g = mix(g, (.62, .60, .53), smooth(.30, .95, Y) * smooth(.40, .66, pfbm(N, 34, 22, 9, 3)) * .6); c[m] = g[m]; al[m] = 1; h[m] = vein[m] * 6
    for k in range(78):
        x0 = .56 + r.normal(0, .13); L_ = r.uniform(.45, .97); lean = (x0 - .56) * .7 + r.normal(0, .07); w = r.uniform(.006, .010); t = np.clip(Y / L_, 0, 1); cx = x0 + lean * t ** 1.8; d = w * (1 - t ** 5 * .9) - np.abs(X - cx); q = (d > 0) & (Y < L_) & ~(X < .14); sh = .74 + .32 * k / 78
        c[q] = (g * sh)[q] ; al = np.maximum(al, smooth(-.0015, .0015, d) * (Y < L_) * (X > .14)); h[q] = (d / w)[q] * 3
    Nn, a = relief(h, 1); save_tile('grass', bleed(c, al), Nn, al)


for f in (acro, tabletop, under, porites, plate, sponge, fan, whip, kelp, grass, polyp, tissue, crust, brain):
    if not ONLY or f.__name__ in ONLY: f()
