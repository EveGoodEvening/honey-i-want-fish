"""Tiles of the wreck and the trench, 1024 px. Steel, rust, planks, bone and vent rock span 2 m, the net 1 m.
c = colour, n = normal xy + a third channel the shader uses: paint: when a flake falls off (0 first … 1 last, evenly spread) · net: alpha · others: roughness."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np, bpy, lib, reeflib
from reeflib import *

lib.reset()
reeflib.DIR = os.path.join(lib.OUT, 'wreck'); os.makedirs(reeflib.DIR, exist_ok=True)
N = 1024
ONLY = lib.args()
yy, xx = np.mgrid[0:N, 0:N]; X, Y = (xx + .5) / N, (yy + .5) / N
V = lambda *c: np.array(c, float)


def rank(h):
    """Any field -> the same field with an even histogram."""
    o = np.empty(h.size); o[np.argsort(h, axis=None)] = np.arange(h.size) / h.size; return o.reshape(h.shape)


def tear(d): return np.minimum(d % 1, 1 - d % 1)


def ridge(fx, fy, seed, o=4): return 1 - np.abs(pfbm(N, fx, fy, seed, o) - .5) * 4


def save(name, col, h, px, third, k=1.0):
    nrm, ao = relief(h, px); col = np.clip(col, 0, 1) * (1 - k + k * ao)[..., None]; nrm[..., 2] = np.clip(third, 0, 1)
    png(os.path.join(reeflib.DIR, name + '_c.png'), np.dstack([col, np.ones((N, N))])); png(os.path.join(reeflib.DIR, name + '_n.png'), np.dstack([nrm, np.ones((N, N))])); print('TILE', name, np.round(col.mean((0, 1)), 3), flush=True)


def warp(h, a, seed, f=6, o=5):
    dx = (pfbm(N, f, f, seed, o) - .5) * a * N; dy = (pfbm(N, f, f, seed + 9, o) - .5) * a * N
    return h[(yy + dy).astype(int) % N, (xx + dx).astype(int) % N]


def paint():
    # plates 2 m x 1 m, staggered half way: a rippled weld bead round each
    ph = np.abs(tear(Y * 2)) / 2; row = np.floor(Y * 2); pv = tear(X + row * .5); wob = (pnoise(N, 160, 160, 5) - .5)
    bead = lambda d, s: np.exp(-(d / .0042) ** 2) * (.75 + .25 * np.cos(s * 2 * math.pi * 150)) + 0 * wob; w = np.maximum(bead(ph, X), bead(pv, Y)); near = np.exp(-np.minimum(ph, pv) / .02)
    P = scatter(300, 3, 4); f1, f2, idx = (warp(q, .16, 15, 9) for q in worley(N, P, .12)); cr = f2 - f1; cell = np.random.default_rng(4).random(300)[idx]
    P2 = scatter(2600, 8, 8); g1, g2, id2 = (warp(q, .05, 16, 22) for q in worley(N, P2, .04)); cell2 = np.random.default_rng(5).random(2600)[id2]
    big = pfbm(N, 4, 4, 11, 4); mid = pfbm(N, 13, 13, 12, 4); drip = pfbm(N, 46, 5, 13, 4)
    chip = rank(big * 1.5 + mid * 1.1 + drip * .5 + cell * .22 + cell2 * .17 + np.minimum(cr * 9, .22) - near * .45 + pfbm(N, 60, 60, 14, 3) * .25)
    dirt = pfbm(N, 9, 9, 21, 5); streak = pfbm(N, 70, 4, 22, 4); blot = smooth(.5, .72, pfbm(N, 22, 22, 23, 5))
    l = .80 - .16 * smooth(.42, .7, dirt) - .16 * smooth(.45, .75, streak) - .10 * blot - .05 * smooth(.006, 0, cr) * smooth(.5, .65, mid); col = l[..., None] * mix(V(1, 1, 1), V(1., .93, .80), smooth(.4, .75, streak * .6 + dirt * .4))
    # barnacle scars: pale rings
    B = scatter(170, 31, 10); b1, _b2, bi = worley(N, B, .02); rr = .0035 + .006 * np.random.default_rng(6).random(170)[bi]; ring = np.exp(-((b1 - rr) / .0012) ** 2); col = mix(col, V(.86, .84, .78), ring * .55)
    blister = np.exp(-(worley(N, scatter(240, 41, 8), .03)[0] / .007) ** 2)
    h = w * 6 + blister * 2.2 + ring * 1.6 + (pfbm(N, 30, 30, 42, 5) - .5) * 5 - smooth(.005, 0, cr) * smooth(.5, .65, mid) * 1.2; save('paint', col, h, .55, chip, .8)


def rust():
    P = scatter(900, 13, 12); f1, f2, idx = worley(N, P, .06); cr = f2 - f1; lay = np.random.default_rng(3).random(900)[idx]
    a = pfbm(N, 6, 6, 51, 6); b = pfbm(N, 24, 24, 52, 5); st = pfbm(N, 64, 5, 53, 4); pit = smooth(.60, .74, pfbm(N, 70, 70, 54, 3)); fine = pfbm(N, 170, 170, 55, 2)
    col = mix(V(.20, .115, .08), V(.47, .255, .13), smooth(.34, .66, a * .55 + b * .45)); col = mix(col, V(.66, .40, .19), smooth(.55, .78, b * .5 + st * .5) * .75); col = mix(col, V(.15, .10, .085), smooth(.55, .7, pfbm(N, 9, 9, 57, 5)) * .7)
    col = mix(col, V(.58, .52, .42), smooth(.62, .8, pfbm(N, 16, 16, 58, 5)) * .45)  # thin lime film
    col *= (.82 + .3 * lay)[..., None] * (1 - .55 * pit)[..., None] * (.85 + .3 * fine)[..., None]
    h = lay * 3.2 * smooth(0, .01, cr) - pit * 4 + (b - .5) * 9 + (fine - .5) * 2.2; save('rust', col, h, .5, .72 + .28 * b)


def planks():
    nb = 14; v = Y * nb; k = np.floor(v).astype(int); f = v - k; r = np.random.default_rng(71); off = r.random(nb)[k]; tone = r.uniform(.74, 1.14, nb)[k]; warm = r.random(nb)[k]
    edge = np.minimum(f, 1 - f) * (2 / nb); butt = np.abs((X - off + .5) % 1 - .5) * 2; wear = pfbm(N, 5, 28, 72, 4)
    g = np.zeros((N, N)); sh = (off * N).astype(int); base = pfbm(N, 5, 150, 73, 4); coarse = pfbm(N, 3, 60, 74, 4); g = base[yy, (xx + sh * 3) % N] * .6 + coarse[(yy + sh) % N, xx] * .4
    gap = smooth(.0085, .003, edge + (wear - .5) * .008); joint = smooth(.007, .003, butt); crack = smooth(.62, .70, pfbm(N, 6, 240, 75, 2)) * smooth(.48, .62, pfbm(N, 5, 20, 76, 3))
    H = scatter(620, 77, 6); w1, _w, wi = worley(N, H, .012); worm = smooth(.0032, .0016, w1) * smooth(.45, .6, pfbm(N, 4, 6, 78, 3))
    nail = np.minimum(np.hypot((X - off + .5) % 1 - .5 - .018, (f - .25) / nb), np.hypot((X - off + .5) % 1 - .5 - .018, (f - .75) / nb)); nail = smooth(.0042, .003, nail)
    col = mix(V(.30, .235, .17), V(.56, .48, .37), smooth(.3, .7, g)); col = mix(col, col * V(1.12, .98, .82), warm); col *= tone[..., None]; col = mix(col, V(.33, .34, .22), smooth(.5, .75, pfbm(N, 6, 9, 79, 5)) * .5)
    col = mix(col, V(.35, .17, .09), smooth(.02, .0, np.abs((X - off + .5) % 1 - .5 - .018)) * .5); col = mix(col, V(.075, .06, .05), np.clip(gap + joint + crack * .8 + worm + nail * .6, 0, 1))
    h = (g - .5) * 7 - (gap + joint) * 7 - crack * 4 - worm * 5 + np.minimum(edge * 120, 1) * 2; save('planks', col, h, .5, .75 + .2 * g)


def bone():
    a = pfbm(N, 5, 5, 91, 5); g = pfbm(N, 6, 70, 92, 4); pore = smooth(.62, .74, pfbm(N, 60, 200, 93, 2)) * smooth(.36, .6, pfbm(N, 9, 9, 97, 4)); crk = smooth(.975, 1.0, ridge(4, 15, 94, 4)) * smooth(.5, .62, a) * .7; mat = smooth(.55, .74, pfbm(N, 8, 8, 95, 5))
    col = mix(V(.70, .64, .50), V(.86, .81, .68), smooth(.3, .7, g * .6 + a * .4)); col = mix(col, V(.44, .40, .27), smooth(.50, .78, pfbm(N, 7, 7, 96, 6)) * .8); col = mix(col, V(.80, .46, .30), mat * .28); col = mix(col, V(.20, .16, .11), np.clip(pore * .75 + crk, 0, 1))
    h = (g - .5) * 6 - pore * 5 - crk * 6 + (a - .5) * 14; save('bone', col, h, .55, .8 - .1 * g)


def vent():
    P = scatter(340, 101, 12); f1, f2, idx = (warp(q, .07, 108, 9) for q in worley(N, P, .1)); cell = np.random.default_rng(9).random(340)[idx]; cell = blur(cell, 4); knob = np.sqrt(np.clip(1 - (f1 / .045) ** 2, 0, 1)); a = pfbm(N, 6, 6, 102, 6); b = pfbm(N, 40, 40, 103, 4); fine = pfbm(N, 150, 150, 104, 2)
    h = knob * 16 * (.4 + .6 * cell) + (b - .5) * 14 + (fine - .5) * 4 + (a - .5) * 16
    col = mix(V(.105, .10, .10), V(.27, .245, .225), smooth(.35, .7, b * .5 + a * .5)); col = mix(col, V(.56, .34, .13), smooth(.50, .78, pfbm(N, 4, 4, 105, 6)) * .55); col = mix(col, V(.76, .72, .58), smooth(.54, .80, pfbm(N, 5, 5, 106, 6)) * (.15 + .25 * knob)); col = mix(col, V(.62, .58, .22), smooth(.62, .84, pfbm(N, 5, 5, 107, 6)) * .5)
    save('vent', col, h, .42, .7 + .3 * b)


def net():
    n = 18; u = X * n + (pfbm(N, 5, 5, 111, 3) - .5) * .5; v = Y * n + (pfbm(N, 5, 5, 112, 3) - .5) * .5  # diamonds: threads run along u + v and u - v
    p, q = (u + v), (u - v); d1 = np.abs((p + .5) % 1 - .5), (q % 1); d2 = np.abs((q + .5) % 1 - .5); d1 = d1[0]; r = .062 * (.8 + .5 * pfbm(N, 12, 12, 113, 3)); knot = np.hypot((p + .5) % 1 - .5, (q + .5) % 1 - .5)
    d = np.minimum(np.minimum(d1, d2) / r, knot / (.17 * (.8 + .4 * pfbm(N, 30, 30, 114, 2)))); fuzz = pfbm(N, 110, 110, 115, 3); d = d + (fuzz - .5) * .7; al = smooth(1.35, .65, d); H = np.sqrt(np.clip(1 - d * d, 0, 1))
    twist = .5 + .5 * np.sin((np.where(d1 < d2, q, p)) * 2 * math.pi * 7 + d * 2); col = mix(V(.20, .27, .22), V(.42, .50, .38), twist); col = mix(col, V(.36, .30, .17), smooth(.45, .7, pfbm(N, 7, 7, 116, 5)))
    c = bleed(np.clip(col, 0, 1) * (.55 + .45 * H)[..., None], al); save('net', c, blur(H, 1.2) * 5, .6, al, 0)


def basalt():
    """Side of a column; v runs along it. Cooling left bands across the face, a hand's breadth each; thirty years of silt, crust and small shells came later."""
    u = Y * 26 + (pfbm(N, 4, 4, 121, 4) - .5) * 5; k = np.floor(u).astype(int) % 26; f = u % 1; band = np.random.default_rng(12).random(26)[k]; step = smooth(0, .22, f) * smooth(1, .9, f); a = pfbm(N, 5, 5, 122, 6); b = pfbm(N, 30, 30, 123, 5); fine = pfbm(N, 150, 150, 124, 3); pit = smooth(.62, .74, pfbm(N, 90, 90, 125, 2)) * smooth(.40, .62, pfbm(N, 7, 7, 126, 4))
    P = scatter(46, 127, 9); f1, f2, idx = (warp(q, .13, 128, 9) for q in worley(N, P, .2)); chip = np.random.default_rng(13).random(46)[idx]; flake = blur(np.where(chip > .72, 1.0, 0.0), 2.5); crk = smooth(.008, .001, f2 - f1) * smooth(.45, .6, pfbm(N, 6, 6, 129, 4))
    col = mix(V(.30, .30, .305), V(.47, .455, .43), smooth(.32, .68, a * .5 + b * .35 + fine * .15)); col *= (.86 + .24 * band)[..., None]; col = mix(col, V(.21, .21, .22), flake * .45); col = mix(col, V(.52, .50, .44), smooth(.50, .76, pfbm(N, 9, 5, 130, 6)) * .55 * (.5 + .5 * step))  # silt film
    pink = smooth(.57, .64, pfbm(N, 11, 11, 131, 6)); col = mix(col, V(.47, .385, .375), pink * .50 * (.6 + .5 * b)); ol = smooth(.56, .70, pfbm(N, 8, 8, 132, 6)); col = mix(col, V(.36, .37, .27), ol * .5)
    B = scatter(420, 133, 6); d, _d, bi = worley(N, B, .01); rr = .0022 + .0052 * np.random.default_rng(14).random(420)[bi] ** 2; shell = smooth(1.15, .8, d / rr) * smooth(.46, .56, pfbm(N, 6, 6, 134, 4)); col = mix(col, V(.80, .76, .66), shell * .8); col = mix(col, V(.10, .10, .10), np.clip(crk * .9 + pit * .7, 0, 1))
    h = step * 5 + band * 4 + (a - .5) * 26 + (b - .5) * 13 + (fine - .5) * 5 - flake * 7 - pit * 6 - crk * 8 + shell * 4 + pink * 1.5; save('basalt', col, h, .5, .7 + .3 * b, .9)


for f in (paint, rust, planks, bone, vent, net, basalt):
    if not ONLY or f.__name__ in ONLY: f()
