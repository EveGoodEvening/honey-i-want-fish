"""Growth forms of the reef: <kind>_lod<i> meshes for one shared material (texture array, see reef_tiles.py) + far-card impostors.

run.sh corals [kinds…]  previews go to .assets-raw/blender/reef/p-<kind>-*.png; with `final` as an argument the GLB is written.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np, bpy, lib
from reeflib import *

TAU = 2 * math.pi
ARG = lib.args(); FINAL = 'final' in ARG; ONLY = [a for a in ARG if a != 'final']
rng = np.random.default_rng
KINDS = {}


def kind(name, **o):
    def d(f): KINDS[name] = (f, o); return f
    return d


def bez(p, d, l, up, n, r, wob=.12):
    """A growing tip: walks from p along d, drifting towards `up`."""
    P = [np.array(p, float)]; d = unit(d); st = l / (n - 1)
    for _ in range(n - 1): d = unit(d + np.array([0, 0, up]) / (n - 1) + r.normal(0, wob, 3)); P.append(P[-1] + d * st)
    return np.array(P), d


def perp(d, r):
    a = r.normal(0, 1, 3); a -= d * (a @ d); return unit(a)


# ---------------------------------------------------------------- Acropora: staghorn
def stag_skeleton(seed, stems, R0, H):
    """[(points, r0, r1, level)] arborescent colony; every tip ends free in the light."""
    r = rng(seed); B = []; ends = []
    for i in range(stems):
        a = i * 2.4 + r.random() * .6; q = R0 * math.sqrt((i + .5) / stems); p = (math.cos(a) * q * .55, math.sin(a) * q * .55, -.05); d = (math.cos(a) * q / R0 * .95, math.sin(a) * q / R0 * .95, 1)
        P, e = bez(p, d, H * r.uniform(.55, .95), .25, 5, r); rad = .020 * r.uniform(.85, 1.15); B.append((P, rad, rad * .62, 0))
        for k in range(r.integers(3, 6)):
            t = r.uniform(.25, .95); m = P[0] + 0; f = t * 4; j = min(int(f), 3); m = P[j] + (P[j + 1] - P[j]) * (f - j); dd = unit(P[j + 1] - P[j]); s = unit(dd * .8 + perp(dd, r) * .95 + [0, 0, .25]); Q, e2 = bez(m, s, H * r.uniform(.28, .55) * (1.15 - t * .4), .45, 4, r); r1 = rad * .78 * (1 - .3 * t); B.append((Q, r1, r1 * .6, 1))
            for _ in range(r.integers(1, 4)):
                f = r.uniform(.3, .95) * 3; j = min(int(f), 2); m = Q[j] + (Q[j + 1] - Q[j]) * (f - j); dd = unit(Q[j + 1] - Q[j]); s = unit(dd * .8 + perp(dd, r) + [0, 0, .3]); W, _e = bez(m, s, H * r.uniform(.12, .28), .4, 3, r); r2 = r1 * .8; B.append((W, r2, r2 * .62, 2))
    return B


def root(g, P, a, lv, c, s):  # trunks go on below the origin: on a slope or a hollow no cut end may show
    if lv == 0: tube(g, [P[0] - (P[1] - P[0]) * .2 - [0, 0, .22], P[0]], [a * 1.15, a], s, 'acro', c, None, 1, 9, 0, 0)


def stag(seed, stems, R0, H):
    B = stag_skeleton(seed, stems, R0, H); r = rng(seed + 9); base, tip, dead = np.array((.40, .37, .33)), np.array((.66, .67, .68)), np.array((.24, .25, .17)); out = []
    def cols(P): lo = np.clip(P[0][2] / H, 0, 1); a = dead + (base - dead) * smooth(.02, .35, lo); return a, base + (tip - base) * .9
    g = Geo()  # lod0: round branches with free side corallites on the skyline
    for P, a, b, lv in B:
        c0, c1 = cols(P); tube(g, P, np.linspace(a, b, len(P)), 7 if lv < 2 else 6, 'acro', c0, c1, 1, 9, r.random(), .9); root(g, P, a, lv, c0, 7)
        if lv: 
            for _ in range(2): j = r.integers(1, len(P)); d = unit(P[j] - P[j - 1]); s = perp(d, r); m = P[j - 1] + (P[j] - P[j - 1]) * r.random(); tube(g, [m + s * b * .5, m + s * b * 2.1 + d * b * 1.7], [b * .55, b * .4], 4, 'acro', c1 * .85, tip, .5, 9, 0, .5)
    out.append(g); g = Geo()
    for P, a, b, lv in B: c0, c1 = cols(P); Q = P if lv == 0 else P[[0, len(P) // 2, -1]] if lv == 1 else P[[0, -1]]; tube(g, Q, np.linspace(a, b, len(Q)) * 1.05, 4, 'acro', c0, c1, 1, 9, 0, .9); root(g, P, a, lv, c0, 4)
    out.append(g); g = Geo()
    for i, (P, a, b, lv) in enumerate(B):
        if lv == 2 and i % 2: continue
        c0, c1 = cols(P); Q = P[[0, 2, -1]] if lv == 0 else P[[0, -1]]; tube(g, Q, np.linspace(a, b, len(Q)) * 1.35, 3, 'acro', c0, c1 * .95, 1, 9, 0, .8)
    out.append(g); return out


@kind('stagA', tint=(1.0, .86, .62), card=0, dist=.35)
def _(): return stag(3, 13, .34, .62)
@kind('stagB', tint=(.86, .86, .95), card=1, dist=.35)
def _(): return stag(21, 13, .44, .42)


# ---------------------------------------------------------------- Acropora: table
def outline(seed, k=.10):
    r = rng(seed); ph = r.random(6) * TAU; am = np.array([.0, .10, .07, .055, .035, .03]) * k / .10; f = np.array([1, 2, 3, 5, 8, 13]); n1, n2 = r.random(2) * TAU
    def R(a): a = np.asarray(a, float); s = 1 + sum(m * np.sin(q * a + p) for m, q, p in zip(am, f, ph)); return s * (1 - .20 * np.exp(-((np.angle(np.exp(1j * (a - n1)))) / .13) ** 2) - .13 * np.exp(-((np.angle(np.exp(1j * (a - n2)))) / .08) ** 2))
    return R


class Tier:
    """One plate: centre c, radius r; height field z(x, y) shared by the plate, its rim and its branchlets."""
    def __init__(s, seed, c, r, dish, tilt): s.R = outline(seed); s.c, s.r, s.dish, s.tilt, s.sd = np.array(c, float), r, dish, tilt, seed; s.w = rng(seed + 3).random(4) * TAU
    def top(s, a, q):
        x, y = np.cos(a) * q * s.R(a) * s.r, np.sin(a) * q * s.R(a) * s.r; z = s.dish * q ** 2.2 * s.r + .035 * s.r * (np.sin(a * 3 + s.w[0]) + .7 * np.sin(a * 7 + s.w[1])) * q ** 2 + x * s.tilt[0] + y * s.tilt[1]; return np.stack(np.broadcast_arrays(x + s.c[0], y + s.c[1], z + s.c[2]), -1)
    def tint(s, a, q):
        r = rng(s.sd + 40); d = np.array((.23, .24, .17)); c = np.array((.43, .41, .36))[None] + np.array((.09, .10, .11))[None] * smooth(.62, 1, np.ravel(q))[:, None]; x, y = np.ravel(np.cos(a) * q), np.ravel(np.sin(a) * q)
        for _ in range(3): px, py = r.uniform(-.75, .75, 2); m = smooth(.26, .12, np.hypot(x - px, y - py) + .05 * np.sin(x * 23) + .05 * np.sin(y * 19)); c = c + (d - c) * m[:, None]
        return c
    def plate(s, g, nr, na, ur, thick):
        a = np.linspace(0, TAU, na + 1)[None]; q = np.r_[0, np.linspace(.12, 1, nr - 1)][:, None] ** .8; P = s.top(a, q); grid(g, P, P[..., :2] / .36, 'tabletop', s.tint(np.broadcast_to(a, P.shape[:2]), np.broadcast_to(q, P.shape[:2])).reshape(*P.shape[:2], 3), flip=True)
        q = np.linspace(.10, 1, ur)[:, None]; P = s.top(a, q); P[..., 2] -= (thick * (1 - q * .82) * s.r); U = np.stack(np.broadcast_arrays(a / TAU * round(6 * s.r + 1), q * s.r * 1.6), -1); grid(g, P, U, 'under', (.58, .54, .49))
    def twigs(s, n, seed, lo=.12):
        r = rng(seed); i = np.arange(n) + .5; q = np.sqrt(lo ** 2 + (1 - lo ** 2) * i / n) * .985; a = i * 2.399963 + r.normal(0, .12, n); q = np.clip(q + r.normal(0, .012, n), 0, 1); return a, q, s.top(a, q), s.tint(a, q), r


def table(tiers, seed):
    out = []; tip = np.array((.64, .64, .62)); tot = sum(t.r ** 2 for t in tiers)
    for lod, (nr, na, ur, tw, rim) in enumerate(((8, 40, 5, 950, 110), (5, 28, 4, 430, 60), (4, 18, 3, 0, 18), (3, 11, 2, 0, 0))):
        g = Geo(); r = rng(seed)
        for t in tiers:
            t.plate(g, nr, max(9, round(na * t.r ** .5)), ur, .085)
            if tw:  # upright branchlets: the thing that makes a table a table
                a, q, P, C, _r = t.twigs(round(tw * t.r ** 2 / tot ** .5), seed); w = .0125 * (1, 1.32)[lod]; h = .050 * (1, 1.05)[lod]
                for k in range(len(a)):
                    d = unit(np.array([math.cos(a[k]) * .55 * q[k], math.sin(a[k]) * .55 * q[k], 1]) + r.normal(0, .16, 3)); hh = h * r.uniform(.7, 1.35) * (1.1 - .3 * q[k]); p = P[k]
                    if lod == 0: tube(g, [p - d * .012, p + d * hh * .72], [w, w * .72], 3 + k % 2, 'acro', C[k] * .8, C[k] * .4 + tip * .6, .6, 8, r.random(), 1.6)
                    else: tube(g, [p - d * .012, p + d * hh * .3], [w, w * .85], 3, 'acro', C[k] * .8, C[k] * .5 + tip * .5, .6, 8, r.random(), 2.2)
            m = round(rim * t.r)
            for k in range(m):  # growing edge: fingers reaching out and up
                a = (k + r.uniform(-.35, .35)) / m * TAU; p = t.top(a, .93); d = unit(np.array([math.cos(a + r.normal(0, .2)), math.sin(a + r.normal(0, .2)), r.uniform(.12, .55)])); l = .085 * r.uniform(.7, 1.3) * (1, 1.05, 1.0)[lod]; w = .0125 * (1, 1.6, 3.0)[lod]; C = t.tint(np.array([a]), np.array([1.]))[0]
                tube(g, [p - [0, 0, .012], p + d * l * .5, p + d * l] if lod == 0 else [p - [0, 0, .012], p + d * l], [w, w * .9, w * .62] if lod == 0 else [w, w * .62], (5, 3, 3)[lod], 'acro', C, tip, 1, 8, r.random(), .8)
        b = tiers[0]; f = b.c + [.04, .02, 0]; R1 = np.array([.21, .13, .11, .16, .27]) * b.r; z = np.array([-.12, .10, .55, .78, .90]) * b.c[2]; P = np.c_[np.linspace(-.05, f[0], 5) - b.c[0] * .0, np.linspace(.03, f[1], 5), z]; tube(g, P if lod < 2 else P[[0, 2, 4]], R1 if lod < 2 else R1[[0, 2, 4]], (12, 8, 6, 5)[lod], 'under', (.34, .33, .29), (.40, .37, .33), 2, 1.6, 0, 0)
        for t in tiers[1:]:  # upper tiers rise from the lower plate
            q = np.array([[t.c[0] * .55, t.c[1] * .55, b.c[2] - .02], [t.c[0] * .85, t.c[1] * .85, (b.c[2] + t.c[2]) / 2], [t.c[0], t.c[1], t.c[2] - .015]]); tube(g, q if lod < 3 else q[[0, 2]], (np.array([.12, .09, .22]) if lod < 3 else np.array([.12, .18])) * t.r ** .5, (9, 6, 5, 4)[lod], 'under', (.36, .34, .30), (.40, .37, .33), 1, 1.6, 0, 0)
        out.append(g)
    return out


@kind('tableA', tint=(1.0, .84, .60), dist=.6, floor=.26)
def _(): return table([Tier(5, (0, 0, .40), 1.0, .10, (.02, -.03))], 5)
@kind('tableB', tint=(.92, .92, .74), dist=.55, floor=.26)
def _(): return table([Tier(11, (0, 0, .24), .88, .08, (.03, .02)), Tier(17, (-.26, .20, .45), .60, .12, (-.05, .02)), Tier(23, (.24, -.22, .62), .42, .15, (.04, -.07))], 11)


# ---------------------------------------------------------------- bushy Acropora / Pocillopora, finger coral
def dome_dirs(n, seed, zmin=-.12):
    r = rng(seed); i = np.arange(n) + .5; z = 1 - (1 - zmin) * i / n; a = i * 2.399963; s = np.sqrt(1 - z * z); D = np.c_[s * np.cos(a), s * np.sin(a), z] + r.normal(0, .05, (n, 3)); return D / np.linalg.norm(D, axis=1, keepdims=True), r


def core(g, R, sq, nu, nv, layer, c, seed, rep=3, amp=.06):
    a = np.linspace(0, TAU, nv + 1)[None]; t = np.linspace(.02, 1, nu)[:, None] * math.pi * .56; w = 1 + amp * np.sin(a * 5 + seed) * np.sin(t * 5) + amp * .7 * np.sin(a * 3 - seed + t * 4); P = np.stack(np.broadcast_arrays(np.cos(a) * np.sin(t) * R * w, np.sin(a) * np.sin(t) * R * w, np.cos(t) * R * sq * w), -1); grid(g, P, np.stack(np.broadcast_arrays(a / TAU * rep, t / math.pi * rep * .8), -1), layer, c, flip=True)


def bush(seed, R, sq, n, rad, fork, layer, base, tip):
    out = []
    for lod, (m, s) in enumerate(((n, 5), (round(n * .85), 3), (round(n * .5), 3), (0, 0))):
        g = Geo(); core(g, R * (.78, .80, .82, .98)[lod], sq, (5, 5, 5, 4)[lod], (12, 10, 9, 7)[lod], 'tabletop', np.array(base) * (.75, .8, 1.0, 1.4)[lod], seed, 4, .10)
        if m:
            D, r = dome_dirs(m, seed)
            for d in D:
                k = r.uniform(.88, 1.08) * (1 + .10 * math.sin(d[0] * 5 + seed) * math.cos(d[1] * 4 - seed) + .07 * math.sin(d[0] * 11 + d[1] * 9)); d2 = unit(d * [1, 1, 1] + [0, 0, .28] + r.normal(0, .10, 3)); p0 = d * R * .62 * [1, 1, sq]; p1 = d * R * .84 * k * [1, 1, sq]; w = rad * (1, 1.35, 1.75)[lod]
                if lod: tube(g, [d * R * (.62, .70, .74)[lod] * [1, 1, sq], p1 + d2 * R * .2 * k], [w, w * .85], s, layer, base, tip, 1, 7, r.random(), .9); continue
                tube(g, [p0, p1], [w, w * .95], s, layer, np.array(base) * .8, base, 1, 7, r.random(), 0)
                x = perp(d2, r)
                for q in (1, -1)[:fork]: e = unit(d2 + x * .48 * q * (fork > 1)); l = R * .22 * r.uniform(.75, 1.2); tube(g, [p1 - d * w * .4, p1 + e * l * .6, p1 + e * l], [w * .92, w * .85, w * .6], s, layer, base, tip, 1, 7, r.random(), .9)
        out.append(g)
    return out


@kind('bushA', tint=(1.0, .80, .66), dist=.2)
def _(): return bush(4, .36, .62, 140, .0165, 2, 'acro', (.46, .43, .39), (.70, .68, .66))
@kind('bushB', tint=(.95, .74, .76), dist=.2)
def _(): return bush(9, .30, .80, 105, .024, 2, 'porites', (.44, .41, .39), (.66, .63, .61))


@kind('finger', tint=(1.0, .88, .58), dist=.3)
def _():
    out = []; n = 34
    for lod, (rings, s) in enumerate(((7, 9), (3, 6), (3, 4), (2, 3))):
        g = Geo(); r = rng(12); core(g, .34, .30, 4, (14, 10, 8, 7)[lod], 'porites', (.34, .32, .27), 3, 3); tube(g, [(0, 0, -.34), (0, 0, .03)], [.30, .34], (14, 10, 8, 7)[lod], 'porites', (.26, .25, .20), (.32, .30, .25), 3, 3, 0, 0)
        for i in range(n):
            a = i * 2.4; q = .33 * math.sqrt((i + .5) / n); h = (.36 - q * .42) * r.uniform(.72, 1.25); P, _d = bez((math.cos(a) * q, math.sin(a) * q, 0), (math.cos(a) * q * 1.5, math.sin(a) * q * 1.5, 1), h, .3, rings, r, .07); w = .036 * r.uniform(.8, 1.2); ph = r.random(3) * TAU; fork = r.random() < .5
            if lod == 3 and i % 2: continue
            t = np.linspace(0, 1, rings); R = w * (.85 + .22 * t) * (1, 1, 1.05, 1.5)[lod]; tube(g, P, R, s, 'porites', (.33, .31, .26), (.60, .58, .52), 1, 5, r.random(), .75, lump=(lambda A, T, ph=ph: .10 * np.sin(A * 2 + ph[0] + T * 5) + .08 * np.sin(A * 3 + ph[1] - T * 9)) if lod < 2 else None)
            if fork and lod < 2: m = P[rings // 2]; x = perp(np.array([0, 0, 1.]), r); tube(g, [m, m + x * w * 1.1 + [0, 0, h * .14], m + x * w * 1.7 + [0, 0, h * .34]], [w * .7, w * .85, w * .8], s, 'porites', (.38, .36, .30), (.58, .56, .50), 1, 5, r.random(), .75)
        out.append(g)
    return out


# ---------------------------------------------------------------- massive corals: domes that end in the rock
def dome(g, R, sq, nu, nv, layer, c, tip, seed, o=(0, 0, 0), rep=.30, amp=.07, deep=.16):
    """Lumpy half ball with a buried skirt. UVs unroll from the pole, so there is no seam and little stretch."""
    a = np.linspace(0, TAU, nv + 1)[None]; t = np.r_[np.linspace(.004, 1, nu) ** .9 * math.pi * .52][:, None]; r = rng(seed); p = r.random(5) * TAU; d = np.stack(np.broadcast_arrays(np.cos(a) * np.sin(t), np.sin(a) * np.sin(t), np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .82), -1)
    w = 1 + amp * (np.sin(d[..., 0] * 4.1 + p[0]) * np.sin(d[..., 1] * 3.7 + p[1]) + .6 * np.sin(d[..., 0] * 7.3 + d[..., 2] * 5 + p[2]) * np.sin(d[..., 1] * 8.1 + p[3])) - amp * .8 * np.exp(-((d[..., 0] * math.cos(p[4]) + d[..., 1] * math.sin(p[4]) + .18) / .10) ** 2); P = d * w[..., None] * R * [1, 1, sq]; e = P[-1:] * [.94, .94, 1] - [0, 0, deep]; P = np.r_[P, e]
    U = np.stack([np.cos(a) * np.r_[t, [[t[-1, 0] + deep / R]]], np.sin(a) * np.r_[t, [[t[-1, 0] + deep / R]]]], -1) * R / rep; N_ = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)); N_[0] = (0, 0, 1); N_ /= np.maximum(np.linalg.norm(N_, axis=2, keepdims=True), 1e-9); N_ *= np.sign((N_ * np.r_[d, d[-1:]]).sum(-1, keepdims=True) + 1e-9); N_[:, [0, -1]] = (N_[:, [0]] + N_[:, [-1]]) / 2
    C = np.array(c) + (np.array(tip) - np.array(c)) * smooth(-.1, .75, np.r_[d[..., 2], d[-1:, :, 2] - 1])[..., None]; C[-1] *= .55; grid(g, P + np.array(o), U, layer, C, flip=True, N=N_)


@kind('dome', tint=(1.0, .92, .58), dist=.3, floor=.2)
def _():  # brain coral, one big head and two that budded beside it
    out = []
    for nu, nv in ((12, 34), (7, 20), (5, 11), (3, 7)):
        g = Geo(); [dome(g, R, sq, max(3, round(nu * k)), max(6, round(nv * k)), 'brain', (.38, .37, .32), (.56, .55, .50), sd, o, .22) for R, sq, sd, o, k in ((.42, .78, 3, (0, 0, 0), 1), (.21, .80, 8, (.44, .17, -.02), .62), (.16, .85, 5, (-.20, .44, -.02), .55))]; out.append(g)
    return out


@kind('lobes', tint=(1.0, .90, .58), dist=.25, floor=.2)
def _():  # Porites lobata: fused knolls, highest in the middle
    out = []; r = rng(17); L_ = [(0, 0, .26, 1.0)] + [(math.cos(i * 2.4) * q, math.sin(i * 2.4) * q, R, s) for i, (q, R, s) in enumerate(zip(np.linspace(.22, .46, 9), r.uniform(.13, .21, 9), r.uniform(.75, 1.1, 9)))]
    for lod, (nu, nv) in enumerate(((8, 18), (5, 11), (4, 7), (3, 5))):
        g = Geo(); [dome(g, R * (1 + .06 * (lod == 3)), sq, nu, nv, 'porites', (.33, .32, .27), (.60, .58, .52), i + 2, (x, y, .05 * (1 - math.hypot(x, y) / .5)), .34, .09, .18) for i, (x, y, R, sq) in enumerate(L_) if lod < 3 or i % 2 == 0]; out.append(g)
    return out


# ---------------------------------------------------------------- plating corals
def whorl(seed, plates, rmax, tilt0, tilt1, h, ruffle, span):
    out = []
    for lod, (nu, nv) in enumerate(((7, 16), (4, 9), (3, 5), (2, 4))):
        g = Geo(); r = rng(seed)
        for i in range(plates):
            f = i / max(1, plates - 1); a0 = i * 2.4 + r.normal(0, .3); R = rmax * (1 - .62 * f) * r.uniform(.85, 1.1); ti = tilt0 + (tilt1 - tilt0) * f + r.normal(0, .06); sp = span * r.uniform(.8, 1.15); z0 = h * f; ph = r.random(3) * TAU; ru = r.uniform(.7, 1.3)
            if lod == 3 and i % 2: continue
            v = np.linspace(-1, 1, nv)[None]; u = np.linspace(.0, 1, nu)[:, None]; a = a0 + v * sp * (.65 + .35 * u); edge = (1 - .16 * np.abs(v) ** 3) * (1 + .07 * np.sin(v * 5 + ph[0]) + .045 * np.sin(v * 13 + ph[1])); q = R * (.10 + .90 * u) * edge
            z = z0 + q * math.tan(ti) * (.7 + .3 * u) + ruffle * ru * R * u ** 2.2 * (np.sin(v * 6.5 + ph[2]) + .6 * np.sin(v * 14 + ph[1])) - .05 * (1 - u); P = np.stack(np.broadcast_arrays(np.cos(a) * q, np.sin(a) * q, z), -1)
            U = np.stack(np.broadcast_arrays(v * sp * R / .5, u * R / .42), -1); c = np.array((.40, .38, .33)) + np.array((.26, .27, .27)) * (np.broadcast_to(u, P.shape[:2]) ** 7)[..., None]; grid(g, P, U, 'plate', c, flip=True)
            B = P.copy(); B[..., 2] -= .016 * (1 - .65 * u) + .004; grid(g, B, U * 1.0, 'plate', np.array((.40, .38, .33)) + np.array((.17, .17, .16)) * (np.broadcast_to(u, P.shape[:2]) ** 1.6)[..., None])
            if lod < 2: E = np.stack([P[-1], (P[-1] + B[-1]) / 2 + (P[-1] - P[-2]) * .06, B[-1]]); grid(g, E, np.stack([np.repeat(U[None, -1, :, 0], 3, 0), np.repeat(np.array([0, .02, .04])[:, None], nv, 1)], -1), 'porites', (.68, .68, .66), flip=False)
        # the heart: a shallow scalloped cup grown from the same tissue, so no stalk or hole shows from above
        a = np.linspace(0, TAU, (22, 13, 8, 6)[lod])[None]; u = np.linspace(.0, 1, (6, 4, 3, 2)[lod])[:, None]; ph = r.random(3) * TAU; q = rmax * .34 * u * (1 + .13 * np.sin(a * 3 + ph[0]) + .07 * np.sin(a * 7 + ph[1])); z = h * .62 + rmax * (.05 * (1 - u) ** 2 + .30 * math.tan(min(tilt1, .75)) * u ** 1.7 + .055 * u * u * np.sin(a * 5 + ph[2])); P = np.stack(np.broadcast_arrays(np.cos(a) * q, np.sin(a) * q, z), -1); N_ = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)); N_[0] = (0, 0, 1); N_ /= np.maximum(np.linalg.norm(N_, axis=2, keepdims=True), 1e-9); N_ *= np.sign(N_[..., 2:] + 1e-9)
        c = np.array((.40, .38, .33)) + np.array((.26, .27, .27)) * (np.broadcast_to(u, P.shape[:2]) ** 7)[..., None]; grid(g, P, P[..., :2] / .30, 'porites', c, flip=True, N=N_); B = P.copy(); B[..., 2] -= .018 - .01 * u; grid(g, B, P[..., :2] / .30, 'plate', (.42, .39, .34))
        tube(g, [(0, 0, -.22), (0, 0, h * .30), (0, 0, h * .60)], [rmax * .30, rmax * .17, rmax * .13], (9, 6, 5, 4)[lod], 'porites', (.32, .30, .26), None, 1, 2, 0, 0); out.append(g)
    return out


@kind('lettuce', tint=(1.0, .84, .62), dist=.3, floor=.5)
def _(): return whorl(6, 13, .46, .16, 1.0, .20, .075, 1.05)
@kind('shelf', tint=(.86, .80, .82), dist=.35, floor=.5)
def _(): return whorl(31, 8, .62, .03, .48, .25, .055, 1.25)


# ---------------------------------------------------------------- sponges
def holdfast(g, R, s, layer, c0, c1, seed, deep=.36, top=.055):
    """Fused root: spreads over the rock and reaches far below the origin, so a colony on a slope has no open underside."""
    lump = lambda A, T: .10 * np.sin(A * 3 + seed) + .07 * np.sin(A * 5 + seed * 2 + T * 3); tube(g, [(0, 0, -deep), (0, 0, -.10), (0, 0, 0), (0, 0, top)], [R * .95, R * 1.18, R * 1.12, R * .82], s, layer, c0, c1, 3, 2.4, 0, .35, lump=lump)


@kind('tubes', tint=(1.0, .74, .42), dist=.35)
def _():
    out = []
    for lod, (n, s, inn) in enumerate(((10, 14, 4), (6, 9, 3), (4, 6, 2), (3, 5, 0))):
        g = Geo(); r = rng(4)
        holdfast(g, .15, (14, 9, 6, 5)[lod], 'sponge', (.30, .28, .27), (.40, .38, .36), 4)
        for i in range(8):
            a = i * 2.4 + .3; q = .035 + .115 * math.sqrt(i / 8); H = (.86 - .5 * i / 8) * r.uniform(.72, 1.15); w = .058 * r.uniform(.85, 1.2); P, d = bez((math.cos(a) * q, math.sin(a) * q, -.05), (math.cos(a) * .30 * (i > 0), math.sin(a) * .30 * (i > 0), 1), H, .12, n, r, .05); t = np.linspace(0, 1, n); ph = r.random(4) * TAU
            R = w * (.72 + .5 * t - .1 * t ** 6 + .07 * np.sin(t * 13 + ph[0]) + .05 * np.sin(t * 27 + ph[1])); lump = (lambda A, T, ph=ph: .05 * np.sin(A * 3 + T * 6 + ph[2]) + .04 * np.sin(A * 7 + ph[3] - T * 4) * (lod < 1)); ring, d = tube(g, P, R, s, 'sponge', (.36, .34, .33), (.56, .55, .53), 1, 3.2, r.random(), 0, lump=lump)
            lip(g, ring, d, [(0, 1, .56), (w * .16, .92, .62), (w * .10, .78, .50), (-w * .9, .70, .16), (-w * 2.6, .6, .03), (-w * 2.7, .02, .02)] if lod == 0 else [(0, 1, .56), (w * .08, .80, .5), (-w * 1.5, .66, .05), (-w * 1.6, .02, .03)] if lod < 3 else [(0, 1, .3), (-w * .5, .02, .03)], 'sponge', 1)
        out.append(g)
    return out


@kind('barrel', tint=(.92, .66, .50), dist=.6)
def _():
    out = []
    for lod, (n, s) in enumerate(((13, 60), (7, 26), (5, 12), (4, 8))):
        g = Geo(); r = rng(8); holdfast(g, .165, (22, 12, 7, 5)[lod], 'sponge', (.28, .27, .26), (.36, .34, .32), 8, top=.03); t = np.linspace(0, 1, n); R = .40 * (.50 + 1.02 * t - .62 * t ** 2.6 + .03 * np.sin(t * 17)); H = .95; P = np.c_[.05 * np.sin(t * 3), .03 * np.sin(t * 4 + 1), t * H - .06]
        rid = lambda A, T: (.085 * np.abs(np.sin(A * 9 + .5 * np.sin(A * 2) + .35 * np.sin(T * 9))) ** .7 + .03 * np.sin(A * 5 + T * 7) if lod == 0 else .05 + .05 * np.sin(A * 9) * (lod == 1)); ring, d = tube(g, P, R, s, 'sponge', (.34, .33, .32), (.55, .53, .50), 4, 2.2, 0, 0, lump=rid)
        lip(g, ring, d, [(0, 1, .55), (.03, .95, .60), (.025, .84, .52), (-.10, .74, .30), (-.35, .56, .09), (-.62, .34, .03), (-.63, .02, .02)] if lod < 2 else [(0, 1, .55), (.02, .86, .5), (-.35, .56, .07), (-.36, .02, .03)], 'sponge', 4); out.append(g)
    return out


# ---------------------------------------------------------------- gorgonians: one bent sheet, the net is in the alpha
def sheet(g, W, H, nu, nv, layer, yaw, bow, off, c, sw, seed):
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); r = rng(seed); ph = r.random(3) * TAU; x = (u - .5) * W; y = bow * (np.abs(u - .5) * 2) ** 2 * W * .5 + .035 * W * np.sin(v * 5 + ph[0]) + .03 * W * np.sin(u * 7 + v * 3 + ph[1]); cy, sy = math.cos(yaw), math.sin(yaw); P = np.stack([x * cy - y * sy + off[0], x * sy + y * cy + off[1], v * H - .03 + off[2]], -1); grid(g, P, np.stack([u, v], -1), layer, np.array(c) * (.72 + .28 * v)[..., None], sw * v ** 1.5, flip=False)


def fan(layer, sheets, trunk, seed):
    out = []
    for lod, (nu, nv) in enumerate(((9, 9), (5, 5), (3, 3))):
        g = Geo(); r = rng(seed)
        for k, (W, H, yaw, bow, off) in enumerate(sheets[: 3 if lod < 2 else 2]): sheet(g, W, H, nu, nv, layer, yaw, bow, off, (.5, .5, .5), .30 * H, seed + k)
        if lod < 2:
            for k, (W, H, yaw, bow, off) in enumerate(sheets):  # holdfast and the first thick limbs are real
                for s in (-1, 0, 1): P, _d = bez((off[0], off[1], -.05), (s * .55 * math.cos(yaw), s * .55 * math.sin(yaw), 1), H * (.26, .34, .26)[s + 1], .1, 4, r, .05); tube(g, P, np.linspace(trunk, trunk * .3, 4) * (1 if s == 0 else .75), (7, 4)[lod], 'tissue', (.38, .30, .28), (.46, .40, .38), 1, 4, 0, .5, sway=(0, .03))
        out.append(g)
    return out


@kind('fan', tint=(.95, .60, .62), cut=1, dist=.25)
def _(): return fan('fan', [(1.15, 1.1, 0, .22, (0, 0, 0)), (.62, .66, .35, -.2, (.10, .07, -.02))], .020, 3)
@kind('whip', tint=(1.0, .46, .34), cut=1, dist=.25)
def _(): return fan('whip', [(1.05, 1.05, 0, .15, (0, 0, 0)), (.80, .85, .9, .2, (.02, .03, 0)), (.75, .75, -.8, .1, (-.03, .02, 0))], .016, 7)


# ---------------------------------------------------------------- soft corals, anemone
def ico(n=1):
    t = (1 + 5 ** .5) / 2; V = [unit(v) for v in [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]]; F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(n):
        m = {}; G = []
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in m: m[k] = len(V); V.append(unit(V[a] + V[b]))
            return m[k]
        for a, b, c in F: x, y, z = mid(a, b), mid(b, c), mid(c, a); G += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        F = G
    return np.array(V), np.array(F)


ICO = {n: ico(n) for n in (0, 1)}


def tuft(g, c, up, rad, n, tris, len_, w, tn, sw, r, core=True, spin=0.):
    """A bundle of polyps: a small fleshy head bristling with tapered buds. Bud normals follow the head, so the light wraps it like fur, not like a ball."""
    V, F = ICO[0]
    if core: g.add(V * rad * (1 + .10 * np.sin(V[:, :1] * 7 + spin)) + c, V, np.c_[V[:, 0] * .30 + V[:, 1] * .13, V[:, 2] * .30 + V[:, 1] * .13] + r.random(2), F, 'polyp', tn * .74, sw)
    k = np.arange(n) + .5; z = 1 - 1.62 * k / n; a = k * 2.399963 + spin; q = np.sqrt(1 - z * z); D = np.c_[np.cos(a) * q, np.sin(a) * q, z]; Z = up; X = perp(Z, r); Y = np.cross(Z, X); D = D[:, :1] * X + D[:, 1:2] * Y + D[:, 2:] * Z
    b = np.arange(tris) / tris * TAU; t0 = r.random(2)
    for d in D:
        d = unit(d + r.normal(0, .12, 3)); x = perp(d, r); y = np.cross(d, x); l = len_ * r.uniform(.7, 1.3); R = np.cos(b)[:, None] * x + np.sin(b)[:, None] * y; P = np.r_[c + d * rad * .82 + R * w, c + d * (rad * .82 + l) + R * w * .62, [c + d * (rad * .82 + l * 1.22)]]; N_ = np.r_[R * .55 + d, R * .45 + d, [d]]; i = np.arange(tris); i1 = (i + 1) % tris; F2 = np.r_[np.c_[i, i1, i1 + tris], np.c_[i, i1 + tris, i + tris], np.c_[i + tris, i1 + tris, np.full(tris, 2 * tris)]] if tris > 3 else np.r_[np.c_[i, i1, np.full(3, 6)]]
        V_ = (P - c) / rad; U = np.c_[V_[:, 0] + .4 * V_[:, 1], V_[:, 2] + .4 * V_[:, 1]] * .22 + t0; cc = tn * r.uniform(.86, 1.14); g.add(P, N_, U, F2, 'polyp', np.r_[np.repeat([cc * .80], tris, 0), np.repeat([cc * 1.08], tris, 0), [cc * 1.30]], sw)


@kind('softtree', tint=(1.0, .56, .60), dist=.16, floor=.2)
def _():  # Dendronephthya: pale watery trunk, bundles of polyps held out on thin twigs
    out = []
    for lod in range(3):
        g = Geo(); r = rng(15)
        for m in range(3):
            o = np.array([(0, 0), (.13, .06), (-.10, .10)][m] + (0,), float); H = (.62, .44, .38)[m]; P, d = bez(o + [0, 0, -.02], (o[0] * 2, o[1] * 2, 1), H, .1, 7, r, .06); w = .040 * H / .62; tube(g, P if lod == 0 else P[::3], np.linspace(w, w * .30, 7)[:: 1 if lod == 0 else 3], (10, 6, 4)[lod], 'tissue', (.66, .63, .62), (.74, .68, .67), 3, 2, 0, .6, sway=(0, .10 * H)); tube(g, [P[0] * .6 - [0, 0, .30], P[0] * .9 - [0, 0, .06], P[0] + [0, 0, .035]], [w * 1.5, w * 1.75, w * .98], (10, 6, 4)[lod], 'tissue', (.44, .42, .41), (.66, .63, .62), 3, 2, 0, 0)
            nb = 20; e_ = H / .5; q = rng(90 + m)  # the twigs draw from their own stream: every lod grows the same tree
            for i in range(nb):
                f = min(1, .30 + .72 * (i + .5) / nb); j = min(int(f * 6), 5); a = i * 2.4 + m; l = (.165 * (1.16 - f) + .030) * e_ * q.uniform(.75, 1.2) * (i < nb - 1)+ .012 * (i == nb - 1); b = P[j] + (P[j + 1] - P[j]) * (f * 6 - j); e = b + np.array([math.cos(a) * l, math.sin(a) * l, l * q.uniform(.15, .6)]); s = .10 * H * f; u = unit(e - b + [0, 0, .3 * l]); tn = np.array((.60, .55, .55)) * q.uniform(.84, 1.14); R = .027 * e_ * q.uniform(.85, 1.25); sd = q.normal(0, 1, (3, 3)); sp = q.random() * 6
                if lod < 2: tube(g, [b, (b + e) / 2 + [0, 0, -.06 * l], e] if lod == 0 else [b, e], [w * .34, w * .24, w * .20] if lod == 0 else [w * .34, w * .22], (5, 3)[lod], 'tissue', (.68, .63, .62), (.66, .58, .58), 1, 3, 0, 0, sway=(s, s))
                if lod == 2:
                    if i % 2 == 0: V, F = ICO[0]; g.add(V * R * 2.7 * (1 + .22 * np.sin(V[:, :1] * 9 + i)) + e, V, np.c_[V[:, 0] * .5 + V[:, 1] * .2, V[:, 2] * .5 + V[:, 1] * .2], F, 'polyp', tn * 1.05, s)
                    continue
                if lod == 1: tuft(g, e - u * l * .14, u, R * 1.42, 16, 3, .0085 * e_, .0165 * e_, tn, s, r, spin=sp); continue
                for k in range(3):  # three heads per twig, the outer one largest
                    c = e + (sd[k] - u * (sd[k] @ u)) * R * .62 * (k > 0) - u * l * (0, .24, .42)[k] * .8; tuft(g, c, unit(u + sd[k] * .2), R * (1, .84, .74)[k], 24, 3, .0052 * e_, .0108 * e_, tn, s, r, spin=sp + k)
        out.append(g)
    return out


@kind('leather', tint=(1.0, .90, .70), dist=.14, floor=.2)
def _():  # Sinularia / Lobophytum: a fleshy mound whose top rises in rows of blunt lobes
    out = []
    for lod, (nu, nv, k, s) in enumerate(((7, 22, 1, 7), (5, 14, .7, 4), (4, 9, .42, 3))):
        g = Geo(); r = rng(31)
        for m, (ox, oy, R, sq, n) in enumerate(((0, 0, .27, .52, 46), (.33, .14, .19, .60, 26), (.05, -.33, .16, .62, 20), (-.30, .13, .13, .66, 14))):
            dome(g, R, sq, nu, max(7, round(nv * (R / .27) ** .5)), 'polyp', (.36, .33, .29), (.44, .41, .36), m + 40, (ox, oy, 0), .20, .10, .16); ph = r.random() * TAU; N_ = max(6, round(n * k))
            for i in range(N_):
                q = math.sqrt((i + .4) / N_) * 1.12; a = i * 2.399963 + .35 * math.sin(i * 1.7) + ph; d = np.array([math.cos(a) * math.sin(q), math.sin(a) * math.sin(q), math.cos(q)]); p = d * [1, 1, sq ** .5 * abs(math.cos(q)) ** -.18 if math.cos(q) > .2 else sq] * R * [1, 1, sq ** .5] + [ox, oy, 0]; e = unit(d * [1, 1, .6] + [0, 0, .55] + r.normal(0, .12, 3)); l = .20 * R * r.uniform(.7, 1.5) * (1.25 - .4 * q) + .012; w = .105 * R * r.uniform(.85, 1.25) / k ** .55
                tube(g, [p - e * w * 1.2, p + e * l * .55, p + e * l] if lod == 0 else [p - e * w * 1.2, p + e * l], [w * 1.15, w, w * .86] if lod == 0 else [w * 1.1, w * .85], s, 'polyp', (.40, .37, .32), (.62, .60, .55), 1, 4, r.random(), .8, sway=(0, .05 * l / .06 * .3))
        out.append(g)
    return out


@kind('anemone', tint=(1.0, .86, .66), dist=.12)
def _():
    out = []
    for lod, (n, s, rg) in enumerate(((150, 5, 5), (90, 3, 3), (46, 3, 2))):
        g = Geo(); r = rng(6); tube(g, [(0, 0, -.07), (0, 0, .03), (0, 0, .085)], [.15, .135, .185], (14, 9, 6)[lod], 'tissue', (.44, .30, .34), (.46, .36, .36), 3, 5, 0, .12)
        for i in range(n):
            f = (i + .5) / n; q = .18 * math.sqrt(f); a = i * 2.399963 + r.normal(0, .1); o = np.array([math.cos(a), math.sin(a), 0]); L_ = r.uniform(.13, .20) * (.75 + .45 * f); P, _d = bez(o * q + [0, 0, .085 - .03 * f], o * (.25 + 1.5 * f ** 1.6) + [0, 0, 1], L_, r.uniform(-.55, .25) * f, rg, r, .20); t = np.linspace(0, 1, rg); w = .0085 * (1, 1.45, 2.2)[lod]; R = w * (1 - .35 * t) * (1 + .5 * smooth(.72, .92, t)); z = np.clip(P[-1][2] - .05, .02, 1)
            tube(g, P, R, s, 'tissue', (.40, .34, .28), (.70, .66, .60), 1, 4, r.random(), .9, sway=(.0, .16 * L_ / .16 * .55))
        out.append(g)
    return out


# ---------------------------------------------------------------- kelp, seagrass, brown algae
def blade(g, p, d, up, L_, w, row, n, c, sw, curl, r, lay='kelp'):
    """One alpha-cut leaf: a drooping ruffled strip. row 0-3 = blade in the tile."""
    d = unit(d); s = unit(np.cross(d, up)); u = np.linspace(0, 1, n); h = np.cross(s, d); C = np.array(p) + d * (u * L_)[:, None] + np.array([0, 0, 1.]) * (-curl * L_ * u ** 2)[:, None] + s * (.07 * L_ * np.sin(u * 3 + r.random() * 6) * u)[:, None]; tw = r.normal(0, .5) * u + r.normal(0, .5); ph = r.random() * 6; e = .10 * w * np.sin(u * 8 + ph)
    X = s * np.cos(tw)[:, None] + h * np.sin(tw)[:, None]; P = np.stack([C - X * w / 2 + h * e[:, None], C + X * w / 2 - h * e[:, None]], 1); U = np.stack([np.stack([u, np.full(n, (row + .04) / 4)], -1), np.stack([u, np.full(n, (row + .96) / 4)], -1)], 1); Nn = np.cross(X, np.gradient(C, axis=0)); Nn /= np.linalg.norm(Nn, axis=1, keepdims=True); Nn = Nn * np.sign(Nn[:, 2:3] + 1e-6) + [0, 0, .5]; grid(g, P, U, lay, np.array(c), np.stack([sw + .10 * u * L_] * 2, 1), N=np.stack([Nn] * 2, 1))


def frond(seed, H, stipes, period=None):
    """Giant kelp. Blades sit on gas floats along rope-like stipes; the canopy trails with the current."""
    out = []
    for lod in range(3):
        g = Geo(); r = rng(seed)
        for s in range(stipes):
            o = np.array([r.uniform(-.28, .28), r.uniform(-.28, .28)]); h = H * r.uniform(.72, 1); ph = r.random(4) * TAU; at = lambda t: np.array([o[0] * (1 - .3 * t) + .20 * math.sin(t * 5 + ph[0]) + .5 * t * t * math.cos(ph[2]), o[1] * (1 - .3 * t) + .20 * math.cos(t * 4 + ph[1]) + .5 * t * t * math.sin(ph[2]), t * h]); sway = lambda t: (t * h / 11) ** 1.35 * 2.6
            if lod < 2:
                m = (16, 8)[lod]; T = np.linspace(0, 1, m); P = np.array([at(t) for t in T]); tube(g, P, np.linspace(.017, .008, m) * (1, 1.5)[lod], (4, 3)[lod], 'tissue', (.40, .34, .16), (.52, .46, .22), 1, 1, 0, .5); q = g.P[-1][:, 2] / h; g.S[-1] = np.array([sway(max(0, z)) for z in q])
                nb = (58, 40)[lod]
                for i in range(nb):
                    t = .05 + .95 * (i + .5) / nb; p = at(t); a = i * 2.4 + r.normal(0, .3); d = np.array([math.cos(a), math.sin(a), r.uniform(.25, .8)]); L_ = r.uniform(.60, 1.05) * (1.1 - .3 * t) * (1, 1.2)[lod]; w = L_ * r.uniform(.19, .26) * (1, 1.25)[lod]; c = np.array((.50, .48, .42)) * (.62 + .5 * t); sw = sway(t); b = p + unit(d) * .085
                    if lod == 0: fl = Geo(); tube(fl, [p, p + unit(d) * .02, p + unit(d) * .045, p + unit(d) * .075], [.004, .014, .019, .011], 5, 'tissue', (.60, .52, .24), (.66, .58, .28), 1, 3, 0, .8, sway=(sw, sw)); g.merge(fl)
                    blade(g, b if lod == 0 else p, d, (0, 0, 1), L_, w, i % 4, (8, 4)[lod], c, sw, r.uniform(.25, .7), r)
            else:  # far: two crossed ribbons with the baked column texture, following the same stipe
                m = 7; T = np.linspace(0.02, 1, m); C = np.array([at(t) for t in T])
                for y in (0, 1):
                    a = ph[3] + y * math.pi / 2; x = np.array([math.cos(a), math.sin(a), 0]) * .72; U = np.stack([np.stack([np.zeros(m), T * h / 1.6], -1), np.stack([np.ones(m), T * h / 1.6], -1)], 1); grid(g, np.stack([C - x, C + x], 1), U, 'kelpfar', (np.array((.5, .5, .5)) * (.62 + .5 * T)[:, None])[:, None], np.array([[sway(t)] * 2 for t in T]), N=np.tile(unit((math.sin(a), -math.cos(a), .8)), (m, 2, 1)))
        out.append(g)
    return out


@kind('kelpA', tint=(1.0, .92, .62), cut=1, ao=0)
def _(): return frond(2, 11, 3)
@kind('kelpB', tint=(1.0, .92, .62), cut=1, ao=0)
def _(): return frond(9, 9.5, 4)


@kind('grass', tint=(.86, 1.0, .66), cut=1, ao=0)
def _():
    out = []; n = 66
    for lod in (0, 1):  # crossed cards show as an X from above, so they only stand in far away
        g = Geo(); r = rng(5)
        for i in range(n):
            a = i * 2.4; q = .58 * math.sqrt((i + .5) / n) * r.uniform(.85, 1.1); h = r.uniform(.20, .56); b = r.random() * TAU; w = .0075 * r.uniform(.8, 1.4); k = 3 + (i % 3 == 0 and lod == 0); t = np.linspace(0, 1, k); w *= (1, 1.75)[lod]; le = r.uniform(.05, .20); C = np.c_[math.cos(a) * q + math.cos(b) * le * t ** 2, math.sin(a) * q + math.sin(b) * le * t ** 2, t * (h + .07) - .07]; X = np.array([-math.sin(b), math.cos(b), 0]) * (w * (1 - .8 * t ** 4))[:, None]; u = np.array([.01, .11]) if i % 2 else np.array([.11, .01]); U = np.stack([np.stack([np.full(k, u[0]), .02 + .95 * t], -1), np.stack([np.full(k, u[1]), .02 + .95 * t], -1)], 1); N_ = np.tile(unit((math.cos(b) * .5, math.sin(b) * .5, .8)), (k, 2, 1)); c = np.array((.5, .5, .5)) * (.42 + .75 * t)[:, None]
            if lod == 0 or i % 5 < 3: grid(g, np.stack([C - X, C + X], 1), U, 'grass', c[:, None], np.stack([.42 * t ** 1.6 * h] * 2, 1), N=N_)
        out.append(g)
    for m in (2,):
        g = Geo()
        for i in range(m):
            a = i / m * math.pi + .2; x = np.array([math.cos(a), math.sin(a), 0]) * .56; o = np.array([-math.sin(a), math.cos(a), 0]) * (.14 * (i % 2 * 2 - 1) if m > 2 else 0); z = np.linspace(0, 1, 2); P = np.stack([np.stack([-x + o + [0, 0, .64 * q - .08], x + o + [0, 0, .64 * q - .08]]) for q in z]); U = np.stack([np.stack([np.full(2, .15), np.array([.01, .99])], -1), np.stack([np.full(2, .99), np.array([.01, .99])], -1)], 1); grid(g, P, U, 'grass', (np.array((.5, .5, .5)) * np.array([[.55], [1.15]]))[:, None], np.stack([.2 * z] * 2, 1), N=np.tile(unit((math.sin(a) * .4, -math.cos(a) * .4, .9)), (2, 2, 1)))
        out.append(g)
    return out


@kind('algae', tint=(.92, .84, .52), cut=1, ao=0)
def _():  # knee-high brown algae: fills the cracks between the corals
    out = []
    for lod, (n, k) in enumerate(((40, 5), (22, 3), (9, 2))):
        g = Geo(); r = rng(14)
        for i in range(n): a = i * 2.4; f = (i + .5) / n; o = np.array([math.cos(a), math.sin(a), 0]); L_ = r.uniform(.14, .32); blade(g, o * .13 * math.sqrt(f) + [0, 0, -.015], o * (.25 + .9 * f) + [0, 0, 1], (math.sin(a), -math.cos(a), .2), L_, L_ * .19 * (1, 1.4, 2.6)[lod], i % 4, k, np.array((.46, .44, .40)) * (.7 + .5 * r.random()), 0, .45 + .6 * f, r); 
        g.S = [s * 1.6 for s in g.S]; out.append(g)
    return out


# ---------------------------------------------------------------- ground cover
@kind('rubble', tint=(.95, .92, .84), dist=.1, floor=.3)
def _():  # a drift of broken reef: grit, stumps, snapped plates, a few fist-sized lumps, everything sunk in the sand and overgrown by pink-grey film
    out = []
    for lod, (n, s) in enumerate(((150, 5), (60, 3))):
        g = Geo(); r = rng(3); H = r.normal(0, .15, (4, 2)) * [1.6, .8]; V, F = ICO[0]
        for i in range(n):
            r = rng(1000 + i); j = i; q = H[j % 4] + r.normal(0, .15, 2) * [1.3, .8]; b = r.random() * TAU; k = j % 13; e = max(0., 1.1 - .9 * math.hypot(*q)); c = np.array(((.56, .52, .50), (.46, .44, .39), (.64, .60, .56), (.54, .45, .46))[j % 4]) * r.uniform(.8, 1.12); u = np.array([math.cos(b), math.sin(b), 0]); o = np.array([q[0], q[1], 0.])
            if k in (0, 5):  # lump of old reef
                w = r.uniform(.028, .072) * (.5 + .6 * e); S = np.array([1, r.uniform(.6, 1), r.uniform(.45, .75)]) * w; J = 1 + r.normal(0, .16, (12, 1)); g.add(V * S * J + o + [0, 0, S[2] * r.uniform(-.25, .25)], V, np.c_[V[:, 0] + .5 * V[:, 2], V[:, 1] + .5 * V[:, 2]] * w * 2.4 + r.random(2), F, 'crust' if j % 3 == 0 else 'porites', c * 1.12)
            elif k in (2, 9):  # shard of a table or plate, lying nearly flat
                m = 6; a = np.sort(r.random(m)) * TAU; w = r.uniform(.035, .085) * (.5 + .6 * e); t = r.normal(0, .22, 2); R = np.c_[np.cos(a) * w, np.sin(a) * w * r.uniform(.45, .8)]; z = R @ t + r.uniform(.002, .010); T_ = np.c_[R + q, z]; h = .011; C_ = np.r_[T_, T_ - [0, 0, h * 2], [[q[0], q[1], z.mean() + .003]]]; Fs = [(12, x, (x + 1) % m) for x in range(m)] + [f for x in range(m) for f in ((x, x + m, (x + 1) % m + m), (x, (x + 1) % m + m, (x + 1) % m))]; nu = unit((-t[0], -t[1], 1)); D = np.c_[R / w, np.zeros(m)]; g.add(C_, np.r_[D * .5 + nu, D, [nu]], C_[:, :2] / .22, np.array(Fs), 'porites' if j % 2 else 'plate', c * 1.1)
            else:  # stumps and grit of staghorn
                z = r.random() ** (2.2 if j < 100 else 9); l = (.018 + .085 * z) * (.55 + .5 * e); w = (.006 + .005 * r.random() + .008 * z) * (1, 1.5)[lod]; d = unit(u + [0, 0, r.normal(0, .20)]); p = o + [0, 0, w * r.uniform(-.55, .45)]; P = [p - d * l / 2, p + d * l / 2] if lod else [p - d * l / 2, p + r.normal(0, .10, 3) * l * [1, 1, .2], p + d * l / 2]; tube(g, P, [w * .8, w, w * .6] if not lod else [w, w * .7], (3 if z < .25 else s), 'porites' if j % 3 else 'acro', c * 1.12, None, 1, 4 if j % 3 else 8, r.random(), 0 if z < .25 else .5)
        out.append(g)
    return out


# ================================================================ build
def scene(): lib.reset(); return bpy.context.scene


def cards(name, A, slot, size):
    """Orthographic portraits of lod0 from three sides -> tile quarter; returns the crossed quads that show them."""
    scene(); means = np.array([load_tile(n)['c'].reshape(-1, 3).mean(0) if os.path.exists(os.path.join(DIR, n + '.npz')) else (.5, .5, .5) for n in LAYERS[:14]]); B = [x.copy() for x in A]; B[3] = np.clip(B[3] * 2 * means[A[5]], 0, 1); to_object('i', B); P = A[0]; R = np.hypot(P[:, 0], P[:, 1]).max() * 1.02; H = P[:, 2].max() * 1.03; o = ortho(size, (0, -10, H / 2), (math.pi / 2, 0, 0), 2 * R, 'cn', spp=48, h=H); c, a = unpremul(o['c']); n = o['n'][..., :3] / np.maximum(o['n'][..., 3:], 1e-4); return c, a, n, R, H


def resize(a, h, w): y, x = (np.arange(h) + .5) * a.shape[0] / h, (np.arange(w) + .5) * a.shape[1] / w; return a[y.astype(int)][:, x.astype(int)]


def far_tile(layer, items):
    n = 512; c = np.zeros((n, n, 3)); al = np.zeros((n, n)); nr = np.full((n, n, 3), .5); nr[..., 2] = 1
    for slot, (C, a, N, R, H) in items.items():
        x0, y0 = (slot % 2) * 256, (slot // 2) * 256; C, a, N = bleed(C, a), a, bleed(N, a); w = 244; m = (slice(y0 + 6, y0 + 6 + w), slice(x0 + 6, x0 + 6 + w)); k = C.shape[1] / w
        box = lambda q: np.stack([np.stack([q[int(i * q.shape[0] / w):max(int(i * q.shape[0] / w) + 1, int((i + 1) * q.shape[0] / w)), int(j * k):int((j + 1) * k)].mean((0, 1)) for j in range(w)]) for i in range(w)]); c[y0:y0 + 256, x0:x0 + 256] = C.mean((0, 1)); c[m] = box(C); al[m] = np.clip(box(a[..., None])[..., 0] * 1.5, 0, 1); nr[m] = box(N)
    save_tile(layer, c, nr, al)


def far_cards(R, H, slot, layer, n=3):
    g = Geo(); x0, y0 = (slot % 2) * .5, (slot // 2) * .5; e = 6 / 512; w = 244 / 512
    for i in range(n): a = i / n * math.pi; x = np.array([math.cos(a), math.sin(a), 0]) * R; P = np.array([[-x, x], [-x + [0, 0, H], x + [0, 0, H]]]); U = np.array([[[x0 + e, y0 + e], [x0 + e + w, y0 + e]], [[x0 + e, y0 + e + w], [x0 + e + w, y0 + e + w]]]); grid(g, P, U, layer, (.52, .52, .52), 0, N=np.array([[unit((math.sin(a) * .6, -math.cos(a) * .6, .7))] * 2] * 2))
    return g


def kelp_far():
    """One 1.6 m piece of a stipe, periodic in height."""
    scene(); g = Geo(); r = rng(4); m = 30
    for oz in (-1, 0, 1):
        r = rng(4)
        for i in range(m): a = i * 2.4; p = np.array([.02 * math.cos(a), .02 * math.sin(a), (i + .5) / m * 1.6 + oz * 1.6]); d = np.array([math.cos(a), math.sin(a), r.uniform(.2, .7)]); L_ = r.uniform(.48, .64); blade(g, p, d, (0, 0, 1), L_, L_ * .30, i % 4, 7, (.5, .5, .5), 0, r.uniform(.3, .7), r)
    tube(g, [(0, 0, -.5), (0, 0, 2.2)], [.014, .014], 5, 'tissue', (.45, .38, .18)); A = g.arrays(); to_object('k', A); T = load_tile('kelp'); n = 512
    im = bpy.data.images.new('kt', n, n, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.dstack([T['c'], T['a']]).astype(np.float32).ravel()); out = {}
    # emission x alpha by hand: the layer texture is needed here, a tint per vertex is not enough
    def mat(k):
        q = bpy.data.materials.new(k); q.use_nodes = True; nt = q.node_tree; nt.nodes.clear(); new = nt.nodes.new; o, e, tr, mx, t, vc = new('ShaderNodeOutputMaterial'), new('ShaderNodeEmission'), new('ShaderNodeBsdfTransparent'), new('ShaderNodeMixShader'), new('ShaderNodeTexImage'), new('ShaderNodeVertexColor'); t.image = im; vc.layer_name = 'Color'; ln = nt.links.new; uvn = new('ShaderNodeUVMap'); uvn.uv_map = 'uv'; x16 = new('ShaderNodeVectorMath'); x16.operation = 'SCALE'; x16.inputs['Scale'].default_value = 16; ln(uvn.outputs[0], x16.inputs[0]); ln(x16.outputs[0], t.inputs[0]); ln(t.outputs['Alpha'], mx.inputs[0]); ln(tr.outputs[0], mx.inputs[1]); ln(e.outputs[0], mx.inputs[2]); ln(mx.outputs[0], o.inputs[0])
        if k == 'c': ln(t.outputs['Color'], e.inputs[0])
        else: a = new('ShaderNodeNewGeometry'); x = new('ShaderNodeVectorTransform'); x.vector_type = 'NORMAL'; x.convert_from = 'WORLD'; x.convert_to = 'CAMERA'; v = new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = (.5, .5, -.5); v.inputs[2].default_value = (.5, .5, .5); ln(a.outputs['Normal'], x.inputs[0]); ln(x.outputs[0], v.inputs[0]); ln(v.outputs[0], e.inputs[0])
        return q
    import reeflib; old = reeflib._pass_material; reeflib._pass_material = lambda k, d, f: mat(k); bpy.context.scene.cycles.transparent_max_bounces = 16; o = ortho(512, (0, -5, .8), (math.pi / 2, 0, 0), 1.2, 'cn', spp=48, h=1.6); reeflib._pass_material = old; c, a = unpremul(o['c']); N_ = o['n'][..., :3] / np.maximum(o['n'][..., 3:], 1e-4); h, w = a.shape; f = lambda q: resize(q, 512, 512); a = f(a); c = bleed(f(c), a); save_tile('kelpfar', c, mix((.5, .5, 1), bleed(f(N_), a), .3), np.clip(a * 1.35, 0, 1))


def preview(name, mats):
    """Cycles look at every lod with the real textures: p-<kind>-<lod>-<view>.png."""
    sc = bpy.context.scene; sc.view_settings.view_transform = 'Standard'; obs = [o for o in sc.objects if o.type == 'MESH']
    for i, o in enumerate(obs): o.data.materials.append(mats); o.hide_render = True
    for i, o in enumerate(obs): o.hide_render = False; lib.sheet(os.path.join(DIR, f'p-{name}-{i}'), views=((-60, 12), (-60, 50)) if i == 0 else ((-60, 25),), res=560 if i == 0 else 300, samples=20, objects=[o], zoom=1.25); o.hide_render = True


def look_material(tint):
    """Same maths as src/world/flora.js: layer texture x tint x 2 (sRGB decoded), alpha cut."""
    m = bpy.data.materials.new('look'); m.use_nodes = True; nt = m.node_tree; new, ln = nt.nodes.new, nt.links.new; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .8; uv = new('ShaderNodeUVMap'); uv.uv_map = 'uv'; at = new('ShaderNodeAttribute'); at.attribute_name = '_DAT'; sp = new('ShaderNodeSeparateXYZ'); ln(at.outputs['Vector'], sp.inputs[0]); n = len(LAYERS); S = 512
    def strip(k):
        im = bpy.data.images.new('strip' + k, S * n, S, alpha=True); im.colorspace_settings.name = 'sRGB' if k == 'c' else 'Non-Color'; px = np.ones((S, S * n, 4), np.float32); px[..., :3] = .5
        for i, l in enumerate(LAYERS):
            if os.path.exists(os.path.join(DIR, l + '.npz')): T = load_tile(l); px[:, i * S:(i + 1) * S, :3] = T[k]; px[:, i * S:(i + 1) * S, 3] = T['a']
        im.pixels.foreach_set(px.ravel()); t = new('ShaderNodeTexImage'); t.image = im; t.interpolation = 'Closest'; return t
    s2 = new('ShaderNodeSeparateXYZ'); x16 = new('ShaderNodeVectorMath'); x16.operation = 'SCALE'; x16.inputs['Scale'].default_value = 16; ln(uv.outputs[0], x16.inputs[0]); ln(x16.outputs[0], s2.inputs[0]); l16 = new('ShaderNodeMath'); l16.operation = 'MULTIPLY_ADD'; ln(sp.outputs[1], l16.inputs[0]); l16.inputs[1].default_value = 16; l16.inputs[2].default_value = -.5; fr = new('ShaderNodeMath'); fr.operation = 'FRACT'; ln(s2.outputs[0], fr.inputs[0]); ad = new('ShaderNodeMath'); ad.operation = 'ADD'; ln(fr.outputs[0], ad.inputs[0]); ln(l16.outputs[0], ad.inputs[1]); dv = new('ShaderNodeMath'); dv.operation = 'DIVIDE'; ln(ad.outputs[0], dv.inputs[0]); dv.inputs[1].default_value = n; cb = new('ShaderNodeCombineXYZ'); ln(dv.outputs[0], cb.inputs[0]); ln(s2.outputs[1], cb.inputs[1]); c, nn = strip('c'), strip('n'); ln(cb.outputs[0], c.inputs[0]); ln(cb.outputs[0], nn.inputs[0])
    vc = new('ShaderNodeVertexColor'); vc.layer_name = 'Color'; k1 = new('ShaderNodeVectorMath'); k1.operation = 'MULTIPLY'; ln(c.outputs[0], k1.inputs[0]); ln(vc.outputs[0], k1.inputs[1]); k2 = new('ShaderNodeVectorMath'); k2.operation = 'MULTIPLY'; ln(k1.outputs[0], k2.inputs[0]); k2.inputs[1].default_value = tuple(2 * q for q in tint); ln(k2.outputs[0], b.inputs['Base Color']); ln(c.outputs['Alpha'], b.inputs['Alpha']); nm = new('ShaderNodeNormalMap'); nm.uv_map = 'uv'; ln(nn.outputs[0], nm.inputs['Color']); ln(nm.outputs[0], b.inputs['Normal']); return m


if FINAL or 'kelpfar' in ONLY or not ONLY: kelp_far()
built = {}; far = {0: {}, 1: {}}
for name, (f, o) in KINDS.items():
    if ONLY and name not in ONLY: continue
    G = [g.arrays() for g in f()]
    if o.get('ao', 1):
        for i, A in enumerate(G): ao(A, (56, 40, 28, 20)[i], o.get('dist', .3), strength=.86, floor=o.get('floor', .05), occluder=G[0] if i and len(G[0][6]) < 15000 and name not in ('tubes', 'barrel') else None, lift=(.004, .02, .04, .06)[i] * o.get('dist', .3) * 2)
    if 'card' in o: s = o['card']; c = cards(name, G[0], s, 488); far[s // 4][s % 4] = c; G.append(far_cards(c[3], c[4], s % 4, 'far' + str(s // 4)).arrays())
    built[name] = (G, o); print('KIND', name, [len(A[6]) for A in G], 'r', round(float(np.linalg.norm(G[0][0], axis=1).max()), 2))
for k in far:
    if far[k]: far_tile('far' + str(k), far[k])
for name, (G, o) in built.items():
    if FINAL: break
    scene(); [to_object(f'{name}_lod{i}', A) for i, A in enumerate(G)]; preview(name, look_material(o['tint']))
if FINAL:
    scene(); obs = [to_object(f'{n}_lod{i}', A) for n, (G, o) in built.items() for i, A in enumerate(G)]; m = bpy.data.materials.new('flora'); [ob.data.materials.append(m) for ob in obs]; lib.export('flora', obs)
