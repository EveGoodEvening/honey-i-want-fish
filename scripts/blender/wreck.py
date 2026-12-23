"""The wreck of day 3 and 4: a 26 m steel side trawler, 好运来 8, broken in two just ahead of her wheelhouse. An original design.

Ship space: x forward, y up from the keel, z to starboard. Both halves are built there and laid down on the real sea bed (wrecklib.bed),
so the output is in world axes round PLACES.wreck with y = 0 at the bed's height there. She is sunk to the turn of the bilge: the floor of the hold is the sea bed.
Out: .assets-raw/blender/wreck.glb (hull_lod0-2, net_lod0-1) and src/world/wreck.json (walls to bump into, dens, light shafts).
   run.sh wreck preview    only lod0 with Cycles stills in .smoke/wreckp/   ·   run.sh wreck    everything (then: node scripts/assets/wreck.mjs)"""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(__file__))
import wrecklib as W
from wrecklib import *

PREVIEW = 'preview' in lib.args()
lib.reset()
ground = bed(-26, -128)
T0 = time.time()
say = lambda *a: print('%5.0fs' % (time.time() - T0), *a, flush=True)

# ---------------------------------------------------------------- lines of the ship
BEAM = 3.35
deckY = lambda X: 3.9 + .0095 * np.maximum(0, X - 1) ** 2 + .0055 * np.maximum(0, -3 - X) ** 2
HB = lambda X: .86 + 1.62 * sm(6.95, 7.6, X)  # bulwark, stepping up to the forecastle
FO = 1.74  # height of the forecastle deck over the main deck


def lines():
    X = np.linspace(-12.5, 13.5, 261); a = np.linspace(0, math.pi / 2, 220); D = deckY(X)[:, None]; yk = (1.6 * sm(-8, -12.5, X))[:, None]; n = (3.1 - 1.6 * sm(3, 12, X) - 1.0 * sm(-7, -12, X))[:, None]
    s = np.sin(a)[None] ** (2 / n); y = yk + (D - yk) * (1 - np.cos(a)[None] ** (2 / n)); h = y / D; t = np.clip((X - 4) / 9.5, 0, 1)[:, None]; q = np.clip((-X - 5.5) / 7, 0, 1)[:, None]
    b = BEAM * np.maximum(1 - t ** (1.6 + 1.1 * h), 0) ** (1.2 - .48 * h) * np.maximum(1 - q ** 3.4, 0) ** .5; z = s * b; x = np.where(X[:, None] > 4, 4 + (X[:, None] - 4) * (8.0 + .30 * y) / 9.5, np.where(X[:, None] < -5.5, -5.5 + (X[:, None] + 5.5) * (7 - 1.6 * np.clip((2.6 - y) / 2.6, 0, 1) ** 1.5) / 7, X[:, None]))
    P = np.stack([x, y, z], -1); g = np.concatenate([np.zeros((len(X), 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1); v = np.linspace(0, 1, 81); out = np.zeros((len(X), 81, 4))
    for i in range(len(X)):  # v = 0.5 is the waterline, where the red bottom paint ends
        gw = np.interp(2.15, y[i], g[i]); G = np.where(v < .5, v * 2 * gw, gw + (v - .5) * 2 * (g[i, -1] - gw))
        for c in range(3): out[i, :, c] = np.interp(G, g[i], P[i, :, c])
        out[i, :, 3] = G
    return out


TAB = lines()


def look(X, v):
    fx = np.clip((np.asarray(X, float) + 12.5) / .1, 0, 259.999); fv = np.clip(np.asarray(v, float) * 80, 0, 79.999); fx, fv = np.broadcast_arrays(fx, fv); i, j = fx.astype(int), fv.astype(int); a, b = (fx - i)[..., None], (fv - j)[..., None]; return (TAB[i, j] * (1 - a) + TAB[i + 1, j] * a) * (1 - b) + (TAB[i, j + 1] * (1 - a) + TAB[i + 1, j + 1] * a) * b


def hull(X, v, side=1): return look(X, v)[..., :3] * A3(1, 1, side)


def strake(X, h, side=1):
    """Plating above the deck edge; h in metres."""
    p = look(X, 1.0)[..., :3].copy(); k = np.minimum(1, p[..., 2] / .5); p[..., 1] += h; p[..., 2] += (.06 + .30 * sm(6, 12, X)) * h * k; p[..., 0] += .30 * h * np.clip((np.asarray(X) - 4) / 9.5, 0, 1); return p * A3(1, 1, side)


def deck(X, s, up=0.0):
    p = look(X, 1.0)[..., :3].copy(); p[..., 1] += .11 * (1 - np.asarray(s) ** 2) - .03 + up; p[..., 2] *= s; return p


def ybeam(X, y):
    """Half breadth inside the hull at height y."""
    q = look(np.full(81, float(X)), np.linspace(0, 1, 81)); return np.interp(y, q[:, 1], q[:, 2])


# ---------------------------------------------------------------- damage. All in ship space, metres from the edge, > 0 is kept
small = lambda d: np.full(np.shape(d), 9.0) if W.COARSE else d  # too small to swim through: the diver meets a wall
ell = lambda a, b, ca, cb, ra, rb: (np.hypot((a - ca) / ra, (b - cb) / rb) - 1) * min(ra, rb)
HATCH = (1.1, 4.9, 1.42)


def tear_bow(P): return P[:, 0] + 2.35 + .45 * np.sin(P[:, 1] * 1.7 + P[:, 2] * .8) + jag(P, .5, 1.5, 1) + jag(P, .16, 5, 2)
def tear_stern(P): return -3.75 - P[:, 0] + .5 * np.sin(P[:, 1] * 1.3 + 1 - P[:, 2] * .6) + jag(P, .5, 1.5, 3) + jag(P, .16, 5, 4)
def gash(P): return ell(P[:, 0], P[:, 1], 2.35, 2.75, 2.0, 1.28) + jag(P, .42, 1.3, 5) + jag(P, .14, 5, 6)
def rust_holes(P, L): return np.min([small(ell(P[:, 0], P[:, a], x, y, r, r * k) + jag(P, .16, 3.5, 7)) for a, x, y, r, k in L], 0)


def cut_deck_bow(P):
    h = rect(P[:, 0], P[:, 2], (HATCH[0] + HATCH[1]) / 2, 0, (HATCH[1] - HATCH[0]) / 2, HATCH[2], .05); return np.min([tear_bow(P) + jag(P * A3(.4, 1, 3), .3, 2.2, 9), h, rust_holes(P, [(2, -.5, -1.7, .55, .8), (2, 5.9, 1.9, .5, 1.1), (2, .2, 2.0, .34, 1.4)])], 0)


# ---------------------------------------------------------------- parts
def plating(x0, x1, cut, holes=lambda P, s: np.full(len(P), 9.0)):
    n = x1 - x0
    for s in (1, -1):
        both = lambda P, s=s: np.minimum(cut(P), holes(P, s)); ref = lambda P: A3(1, 0, 0) * P + A3(0, 2.6, 0); uv = lambda a, b, P: np.c_[a + 13, look(a, b)[:, 3]]
        kw = dict(cut=both, ref=ref, uv=uv, thick=.055, curl=.34, step=.46); sheet(lambda a, b, s=s: hull(a, b, s), (x0, x1, 0, .5), (n, 3.2), tint='red', wear=.42, inner=dict(tint='cream', wear=.2), **kw); sheet(lambda a, b, s=s: hull(a, b, s), (x0, x1, .5, 1), (n, 1.9), tint='blue', wear=.25, inner=dict(tint='cream', wear=.10), **kw)
        def port(P, s=s):  # freeing ports along the deck
            if W.COARSE or W.Q > 1: return both(P)
            u = P[:, 0]; v = P[:, 1] - deckY(u); return np.where(u > 6.6, both(P), np.minimum(both(P), rect((u + 60.8) % 2.1, v, 1.05, .23, .34, .09, .05)))
        top = lambda a, b, s=s: strake(a, b * HB(a), s); sheet(top, (x0, x1, 0, 1), (n, 1.1 if x1 < 5 else 1.7), cut=port, ref=ref, uv=lambda a, b, P: np.c_[a + 13, 6 + b * HB(a)], thick=.045, curl=.2, step=.3, tint='white' if x1 < 5 else 'blue', wear=.28, inner=dict(tint='cream', wear=.1), colstep=.7)
        # rubbing strake, bulwark rail and stanchions follow the same broken line
        a = np.linspace(x0, x1, round(n / (.35 * STEP[W.Q]))); P = hull(a, np.full(len(a), 1.0), s); k = both(P) > .1; run(P, k, lambda p: rib(p, A3(0, 0, s), .13, .09, 'paint', 'dark', .7)); P = strake(a, HB(a), s); k = both(P) > .12; run(P, k, lambda p: rib(p, A3(0, 1, 0), .17, .055, 'paint', 'white', .6))
        if W.Q < 2:
            for u in np.arange(math.ceil(x0 / .9) * .9, min(x1, 6.7), .9 if W.Q == 0 else 1.8):
                p, q = strake(u, .0, s), strake(u, HB(u), s)
                if min(both(np.array([p, q]))) > .15: o = A3(0, 0, -s * .06); bar(p + o * 6, q + o * 1.2, .05, .05, layer='paint', tint='cream', wear=.6)


def run(P, k, f):
    """Calls f on every unbroken stretch."""
    i = 0
    while i < len(P):
        if not k[i]: i += 1; continue
        j = i
        while j < len(P) and k[j]: j += 1
        if j - i > 1: f(P[i:j])
        i = j


def ribs(x0, x1, cut, holes, beams):
    if W.Q > 1: return
    for X in np.arange(x0, x1, .74 * (1 if W.Q == 0 else 2)):
        for s in (1, -1):
            v = np.linspace(.10, .985, 15 if W.Q == 0 else 8); P = hull(np.full(len(v), X), v, s); In = unit(A3(X, 2.9, 0) - P) * A3(0, 1, 1); q = P + In * .05; bend = holes(q, s) if holes else np.full(len(q), 9.0); q = q - In * (np.exp(-np.maximum(bend, 0) / .5) * .22)[:, None]; run(q, np.minimum(cut(q), bend) > -.12 + .3 * float(noise(A3(X, s, 0), 3)), lambda p: rib(p, unit(A3(p[:, 0].mean(), 2.9, 0) - p) * A3(0, 1, 1), .07, .13))
        z = float(look(X, 1.0)[2]) - .08; y = float(deckY(X)) - .10
        for a, b in beams(X, z):
            m = np.array([(X, y, a), (X, y, b)]);
            if min(cut(m)) < 0: continue
            c = (a + b) / 2; box((X, y - .08, c), (.045, .085, (b - a) / 2), wear=.85, layer='rust', long=2); box((X, y - .165, c), (.085, .012, (b - a) / 2), layer='rust', long=2, wear=.85)


def splinters(L, r):
    """Snapped deck planks sticking out over a broken edge: (x, y, z, direction, length)."""
    if W.Q > 1: return
    for x, y, z, dx, l in L: tilt = r.uniform(-14, 6); box((x + dx * l / 2, y - .02 + math.sin(math.radians(tilt)) * l / 2, z), (l / 2, .024, .066), rot(r.uniform(-6, 6), r.uniform(-7, 7), tilt * dx), layer='planks', tint='bare', wear=.8)


def crate(c, R, k=1.0):
    """Slatted fish box."""
    R = np.asarray(R); put = lambda p, h: box(R @ (A3(*p) * k) + c, np.array(h) * k, R, layer='planks', wear=.7)
    if W.Q > 1: put((0, .17, 0), (.42, .17, .27)); return
    for i in range(5): put((0, .02, -.22 + i * .11), (.42, .012, .045))
    for y in (.09, .21, .33):
        for s in (1, -1): put((0, y, s * .27), (.42, .045, .011)); put((s * .41, y, 0), (.011, .045, .26))
    for a in (1, -1):
        for b in (1, -1): put((a * .385, .19, b * .245), (.022, .19, .022))


def drum(c, R, tint='blue', k=1.0): p = [(1e-4, 0), (.27, 0), (.285, .02), (.285, .02), (.283, .27), (.295, .285), (.283, .30), (.283, .58), (.295, .595), (.283, .61), (.285, .86), (.285, .86), (.27, .88), (.255, .855), (1e-4, .85)]; lathe(p, c, R, 22, 'paint', tint, .62, col=True, k=k, wob=.05)


def tyre(c, R): ring(c, .27, .11, R, 20, 9, layer='paint', tint='black', wear=.05)


def bottle(c, R, tint): lathe([(1e-4, 0), (.036, 0), (.038, .02), (.038, .15), (.033, .18), (.014, .215), (.013, .27), (.016, .272), (.016, .285), (1e-4, .285)], c, R, 10, 'paint', tint, .0, grow=.4)


def anchor(c, R, k=1.0):
    R = np.asarray(R); g = lambda p: R @ (A3(*p) * k) + c; bar(g((0, 1.75, 0)), g((0, .1, 0)), .13 * k, .17 * k, up=R @ A3(1, 0, 0), layer='rust', wear=.9, bevel=.02); ring(g((0, 1.86, 0)), .13 * k, .032 * k, R @ rot(x=90), 14, 7); box(g((0, .06, 0)), A3(.30, .13, .15) * k, R, layer='rust', wear=.9, bevel=.03)
    for s in (1, -1):  # flukes sweep out and up, thick at the crown, sharp at the bill
        a = np.linspace(0, 1, 7); X = .20 + .34 * a ** .8; Y = .02 + .98 * a; w = .17 * (1 - a ** 2.2) + .012; d = .11 * (1 - a) + .012; P = []
        for i in range(7): P += [(s * X[i], Y[i], w[i]), (s * (X[i] + d[i]), Y[i] - d[i] * .3, 0), (s * X[i], Y[i], -w[i]), (s * (X[i] - d[i] * .7), Y[i], 0)]
        P = np.array([g(p) for p in P]); F = [f for i in range(6) for j in range(4) for f in ((i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4), (i * 4 + j, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j))]; F = np.array(F); f = F[:, ::-1] if s > 0 else F; V = P[f.ravel()]; M_add(V, np.arange(len(V)).reshape(-1, 3), V[:, :2] @ np.eye(2) + 5)


def M_add(V, F, U, layer='rust', tint='bare', wear=.9): W.M.add(V, F, U, layer, tint, wear)


def chain(P, k=1.0):
    P = np.asarray(P, float); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; st = .165 * k
    if W.Q > 0: tube(P[::1 + W.Q], .045 * k, 5); return
    n = int(d[-1] / st); a = np.linspace(0, 2 * math.pi, 7)[:-1]
    for i in range(n):
        s = (i + .5) * st; c = np.array([np.interp(s, d, P[:, j]) for j in range(3)]); t = unit(np.array([np.interp(s + .05, d, P[:, j]) - np.interp(s - .05, d, P[:, j]) for j in range(3)])); x = unit(np.cross(t, A3(.1, 1, .07))); y = np.cross(t, x); x, y = (x, y) if i % 2 else (unit(x * .3 + y), unit(y * .3 - x)); L = np.stack([c + t * (math.cos(q) * .115 * k + math.copysign(.02 * k, math.cos(q))) + x * math.sin(q) * .062 * k for q in np.r_[a, a[:1]]]); tube(L, .026 * k, 4, cap=False, up=y)


def wire(a, b, sag=.2, r=.016, n=9, **k): a, b = A3(*a), A3(*b); t = np.linspace(0, 1, n if W.Q < 2 else 3)[:, None]; tube(a + (b - a) * t - A3(0, 1, 0) * sag * 4 * t * (1 - t), r, 5, cap=False, wear=.8, **k)


# ---------------------------------------------------------------- the forward half
def port_holes(P, s): return np.minimum(gash(P), rust_holes(P, [(1, 8.75, 3.1, .46, .95)])) if s > 0 else rust_holes(P, [(1, 4.3, 3.0, .5, .8), (1, -.4, 2.6, .42, 1.3), (1, 5.6, 2.2, .3, 1.)])


def bow():
    r = np.random.default_rng(3); plating(-2.9, 13.5, tear_bow, port_holes)
    sheet(deck, (-2.9, 7.6, -1, 1), (10.5, 6.4), step=.34, cut=cut_deck_bow, ref=A3(3, 0, 0), thick=.07, layer='planks', wear=.6, uv=lambda a, b, P: np.c_[P[:, 0] + 13, P[:, 2] + 4], inner=dict(layer='rust', tint='bare'), rim='planks', colstep=.7)
    inh = lambda X: HATCH[0] - .15 < X < HATCH[1] + .15; ribs(-1.9, 6.4, tear_bow, port_holes, lambda X, z: [(-z, -HATCH[2] - .02), (HATCH[2] + .02, z)] if inh(X) else [(-z, z)]); splinters([(tear_x(z) + .15, 3.95, z, -1, r.uniform(.2, .95)) for z in np.arange(-2.9, 3, .143) if r.random() < .6], r)
    # hatch: coaming, a few boards left on it, one hanging into the hold
    x0, x1, z = HATCH; y = 4.02
    for a, b in (((x0, z), (x1, z)), ((x0, -z), (x1, -z)), ((x0, -z), (x0, z)), ((x1, -z), (x1, z))): bar((a[0], y + .10, a[1]), (b[0], y + .10, b[1]), .06, .72, layer='paint', tint='red', wear=.55, col=True); bar((a[0], y + .47, a[1]), (b[0], y + .47, b[1]), .13, .05, layer='rust')
    for i in range(3): box((x1 - .22 - i * .43, y + .52, r.uniform(-.05, .1)), (.205, .035, 1.5), rot(y=r.uniform(-3, 3)), layer='planks', wear=.7, long=2)
    box((2.2, 2.75, -1.35), (.2, .035, 1.5), rot(x=-58, y=8), layer='planks', wear=.7, long=2); box((1.0, 1.32, .8), (.2, .035, 1.45), rot(x=6, y=62), layer='planks', long=2)
    # hold: stanchions with the slotted boards of the fish pens, bulkhead with a hole into the forepeak
    for X, zz in ((-.3, -1.5), (5.3, -1.5), (5.3, 1.5)): box((X, 2.4, zz), (.06, 1.45, .06), wear=.7, col=True)
    if W.Q < 2:
        for i in range(5): bar((-.3, 1.2 + i * .24, -1.5), (5.3, 1.2 + i * .24 - (.5 if i == 4 else 0), -1.5 - (.3 if i == 4 else 0)), .035, .2, layer='planks', wear=.6) if i < 2 or i == 4 else None
    COLp((-.3, 1.0, -1.5), (5.6, 0, 0), (0, .72, 0))
    bulk = lambda v, s: np.stack([np.full(len(v), 6.45), look(np.full(len(v), 6.45), v)[:, 1], look(np.full(len(v), 6.45), v)[:, 2] * s * .985], 1); sheet(bulk, (0.02, 1, -1, 1), (4.4, 5.6), cut=lambda P: ell(P[:, 1], P[:, 2], 2.35, .75, 1.05, .85) + jag(P, .25, 1.6, 11), ref=A3(20, 2, 0), tint='cream', wear=.5, step=.36, curl=-.12, uv=lambda a, b, P: P[:, [2, 1]] + 4)
    for q in ((-.9, 1.25, 2.1, 20, 8), (.0, 1.2, 2.25, -35, -7), (4.7, 1.12, 2.35, 80, 5), (4.9, 1.45, -2.2, 12, 24)): crate(A3(*q[:3]), rot(q[4], q[3], q[4] * .6))
    drum(A3(4.0, 1.15, -2.35), rot(x=86, y=30), 'orange', .9)
    forepeak(r)
    # forecastle: deck, front wall with its door gone, windlass, bollards, hatch
    fd = lambda X, s: strake(X, np.full(np.shape(X), FO)) * np.stack([np.ones_like(s), np.ones_like(s), s], -1) + np.stack([0 * s, .06 * (1 - s ** 2), 0 * s], -1); sheet(fd, (7.45, 13.35, -1, 1), (5.9, 5.0), cut=lambda P: rust_holes(P, [(2, 9.0, -1.3, .45, 1.2)]), ref=A3(9, 0, 0), tint='green', wear=.55, step=.42, uv=lambda a, b, P: P[:, [0, 2]] + A3(13, 4), inner=dict(tint='cream'))
    wall = lambda h, s: strake(np.full(len(h), 7.5), h) * np.stack([np.ones_like(s), np.ones_like(s), s], -1); sheet(wall, (-.02, FO, -1, 1), (FO, 6.4), cut=lambda P: rect(P[:, 2], P[:, 1], .8, 5.05, .62, .82), ref=A3(20, 5, 0), tint='white', wear=.42, step=.25, uv=lambda a, b, P: P[:, [2, 1]] + 4, colstep=.5)
    box((7.2, 4.95, 1.75), (.03, .84, .40), rot(y=62, x=4), tint='white', wear=.6, col=True)  # the door, off one hinge
    for s in (-1, 1): porthole((7.47, 5.25, -1.0 - .45 * (s + 1)), (-1, 0, 0))
    y = 6.62; box((10.1, y + .14, 0), (.55, .16, .75), tint='green', wear=.7, bevel=.03, col=True); tube([(10.1, y + .55, -1.05), (10.1, y + .55, 1.05)], .06, 10)
    for zz, q in ((-.75, .27), (.75, .27)): lathe([(.16, -.13), (q, -.13), (q, -.10), (.17, -.04), (.17, .04), (q, .10), (q, .13), (.1, .13)], (10.1, y + .55, zz), rot(x=90), 18, 'rust')
    for zz in (-.36, .36): box((10.1, y + .42, zz), (.2, .3, .07), tint='green', wear=.75, bevel=.02)
    for X, zz in ((11.7, .62), (11.7, -.62), (8.4, 1.9), (8.4, -1.9)): q = strake(X, FO)[1]; [lathe([(.09, 0), (.09, .30), (.12, .33), (.12, .38), (1e-4, .40)], (X + e, q + .02, zz), None, 10, 'rust') for e in (-.17, .17)]
    # anchor hard up in the starboard hawse; the port cable has run out over the sand
    for s in (1, -1): p, n = skin(11.35, 1.15, s); lathe([(.12, -.02), (.21, -.02), (.25, .03), (.21, .07), (.13, .05)], p, basis(n), 16, 'rust', wear=.8)
    p, n = skin(11.3, .62, 1); t = unit(skin(11.35, 1.1, 1)[0] - skin(11.25, .1, 1)[0]); x = unit(np.cross(t, n)); anchor(p + n * .20 - t * 1.05, np.stack([x, t, np.cross(x, t)], 1), .92)
    # her name
    for s in (1, -1):
        L = 3.05
        def place(x, y, s=s):
            X = 7.95 + x if s > 0 else 7.95 + L - x; p, n = skin(X, .72 + y, s); return p + n * .014, n
        text('好运来 8', .62, place, tint='white', wear=.2)
    for X, h in ((5.9, .15), (-.9, .05)): p, n = skin(X, h, 1); tyre(p + n * .13, basis(n)); wire(p + n * .1 + A3(0, .27, 0), strake(X, HB(X)) + A3(0, .04, 0), 0, .018, 3)
    # foremast with crosstree and lamp, the derrick swung out aft, rigging
    m0, m1 = A3(6.75, 4.0, 0), A3(6.35, 12.4, .05); tube(np.linspace(m0, m1, 9), [.17, .16, .13, .09], 12, 'paint', 'cream', .6, col=True); mp = lambda y: m0 + (m1 - m0) * (y - 4) / 8.4
    bar(mp(10.4) + A3(0, 0, -1.1), mp(10.4) + A3(0, 0, 1.1), .08, .1, layer='paint', tint='cream', wear=.6); lathe([(.05, 0), (.10, .02), (.10, .2), (.12, .22), (.03, .30)], mp(12.4), None, 10, 'rust'); box(mp(9.0) + A3(.22, 0, 0), (.16, .05, .16), layer='rust')
    for i in range(12 if W.Q == 0 else 0): q = mp(5.2 + i * .42); bar(q + A3(-.2, 0, -.16), q + A3(-.2, 0, .16), .025, .025)
    b0, b1 = BOOM; tube(np.linspace(b0, b1, 7), [.085, .12, .115, .075], 10, 'paint', 'cream', .7, col=True); lathe([(.09, -.12), (.17, -.1), (.17, .1), (.09, .12)], b1 - A3(0, .22, 0), rot(x=90), 12, 'rust')
    wire(mp(11.9), b1, .35); wire(mp(12.2), strake(13.2, HB(13.2)) * A3(1, 1, 0), .15); wire(mp(10.4) + A3(0, 0, 1.1), strake(5.6, HB(5.6), 1), .06); wire(mp(10.4) + A3(0, 0, 1.1), strake(4.7, HB(4.7), 1), .08); wire(mp(10.4) + A3(0, 0, -1.1), strake(5.6, HB(5.6), -1), .06)
    q = mp(11.2); tube(spline([q, q + A3(-.5, -2.2, -.5), q + A3(-.7, -5.0, -1.0), q + A3(-.3, -6.9, -1.6)], 14 if W.Q < 2 else 5), .016, 5, cap=False)  # a parted shroud


def floor_y(X, z): w = BOW.world((X, 1.2, z)); return 1.2 + float(ground(w[0], w[2])) - w[1]


def forepeak(r):
    """Behind the bulkhead: where two men slept over the chain locker. The upper bunk has come down on the lower one."""
    f = lambda X, z, dy=0.0: A3(X, floor_y(X, z) + dy, z); b = lambda X, y: float(ybeam(X, y)) - .24
    # the chain runs down from the hawse into a heap
    a = np.linspace(0, 2 * math.pi * 2.6, 30); q = np.stack([9.75 + np.cos(a) * (.50 - .013 * a), .05 + .017 * a + .03 * np.sin(a * 2.3), np.sin(a) * (.40 - .010 * a) + .05], 1); q[:, 1] += floor_y(9.75, 0); chain(np.vstack([q, spline([q[-1], (9.95, 2.2, .1), (10.25, 3.1, .12), (10.45, 3.95, .1)], 9)[1:]]), .92)
    lathe([(1e-4, .30), (.18, .27), (.42, .10), (.62, -.05)], f(9.75, .05), None, 14, 'rust', wear=.95, wob=.25, col=True)
    # bunks on the port side
    X0, X1 = 7.0, 8.75; y0 = floor_y(8, -1.2); z1 = -.92; zb = lambda X, y: -b(X, y)
    for X in (X0, X1): tube([(X, y0 - .1, z1), (X, y0 + 1.75, z1)], .03, 7, 'paint', 'cream', .6, col=True)
    tube([(X0, y0 + 1.7, z1), (X0 + .9, y0 + 1.66, z1 + .02)], .025, 6, 'paint', 'cream', .7)
    for lvl, n, drop in ((.42, 5, 0), (1.18, 4, .62)):
        y = y0 + lvl; za = zb(7.9, y); w = (z1 - za) / n; tilt = lambda X: -drop * max(0, (X - X0) / (X1 - X0)); bar((X0, y, z1), (X1, y + tilt(X1), z1), .03, .15, layer='planks', wear=.6)
        for i in range(n):
            if drop and i == 2: continue
            z = za + (i + .5) * w; bar((X0 + r.uniform(-.04, .04), y - .05, z), (X1 - r.uniform(0, .1) - (.5 if drop and i == 1 else 0), y - .05 + tilt(X1), z), w * .86, .028, layer='planks', wear=.65)
    COLp((X0, y0, z1), (X1 - X0, 0, 0), (0, .5, 0)); COLp((X0, y0 + .45, z1), (X1 - X0, 0, 0), (0, 0, zb(7.9, y0 + .45) - z1)); COLp((X0, y0 + 1.2, z1), (X1 - X0, -.62, 0), (0, 0, zb(7.9, y0 + 1.2) - z1))
    # what is left of a mattress, slid half off
    P = lambda u, v: np.stack([7.15 + u, y0 + .50 + .035 * np.sin(u * 7) - np.where(v > .62, (v - .62) * .75, 0) + .03 * np.cos(v * 9), zb(7.9, y0 + .5) + .06 + np.minimum(v, .62 + (v - .62) * .35)], 1); sheet(P, (0, 1.35, 0, .98), (1.35, .98), step=.13, thick=.07, layer='paint', tint='cream', wear=-.2, ref=lambda P: P - A3(0, 1, 0), rim='planks', col=False, wearcut=0)
    # shelf to starboard, gear on hooks, a boot
    y = 2.75; zs = b(8.0, y); box((7.75, y, zs - .13), (.55, .018, .14), layer='planks', wear=.6, long=0); [box((X, y - .1, zs - .12), (.015, .09, .11), layer='rust') for X in (7.35, 8.15)]
    for X, t in ((7.4, 'green'), (7.52, 'glass'), (7.95, 'orange')): bottle(A3(X, y + .02, zs - .14), np.eye(3), t)
    lathe([(1e-4, 0), (.07, 0), (.07, 0), (.075, .11), (.075, .11), (.05, .13), (1e-4, .13)], (7.72, y + .02, zs - .12), None, 12, 'paint', 'red', .4)
    for i in range(5): ring(A3(6.62, 2.5 - i * .012, -1.55), .25 - .008 * (i % 3), .026, rot(z=90 + i * 3 - 6), 18, 6, layer='planks', wear=.4, grow=.5)  # rope on the bulkhead
    for i in range(4): ring(f(8.95, .62, .05 + i * .05), .27 - .02 * (i % 2), .03, rot(x=i * 2, y=i * 40), 18, 6, layer='planks', wear=.4, grow=.5)
    c = f(8.4, .15, .06); Rb = rot(x=82, y=35); lathe([(1e-4, 0), (.055, 0), (.06, .02), (.055, .12), (.062, .24), (.075, .36), (.068, .36), (.05, .14), (1e-4, .1)], c, Rb, 12, 'paint', 'yellow', .1, grow=.4); ball(c + Rb @ A3(0, .045, .09), .062, 'paint', 'yellow', .1, 9, (.9, .7, 1.7))


BOOM = (A3(6.55, 5.3, .1), A3(-3.5, 9.2, 1.7))
tear_x = lambda z: -2.35 - .45 * math.sin(3.95 * 1.7 + z * .8)


def COLp(o, a, b): o, a, b = A3(*o), A3(*a), A3(*b); W.COL.append(np.array([(o, o + a, o + a + b), (o, o + a + b, o + b)]))


def skin(X, h, s):
    """Point and outward normal of the bulwark plating."""
    X, h = np.broadcast_arrays(np.asarray(X, float), np.asarray(h, float)); p = strake(X, h, s); n = unit(np.cross(strake(X + .05, h, s) - strake(X - .05, h, s), strake(X, h + .05, s) - strake(X, h - .05, s))); return p, n * np.sign(n[..., 2:3] * s)


def basis(n): n = unit(np.asarray(n, float)); x = unit(np.cross(n, (0, 0, 1) if abs(n[2]) < .9 else (1, 0, 0))); return np.stack([x, n, np.cross(x, n)], 1)


def porthole(c, n, r=.17):
    R = basis(n); c = A3(*c); lathe([(r, .0), (r + .055, .0), (r + .06, .03), (r + .01, .045), (r - .01, .02)], c + A3(*n) * .01, R, 16, 'rust', wear=.7); lathe([(1e-4, .012), (r + .02, .012)][::-1], c + A3(*n) * .004, R, 16, 'paint', 'black', .0, grow=.2)


# ---------------------------------------------------------------- the after half
def stern():
    r = np.random.default_rng(8); hole = lambda P, s: rust_holes(P, [(1, -7.6, 3.1, .42, 1.2), (1, -9.8, 2.9, .3, 1)]) if s > 0 else rust_holes(P, [(1, -6.2, 2.8, .5, .9)]); plating(-12.5, -3.2, tear_stern, hole)
    pit = lambda P: np.minimum(tear_stern(P) + jag(P * A3(.4, 1, 3), .3, 2.2, 12), rect(P[:, 0], P[:, 2], -5.3, 0, 1.15, 1.35, .3) + jag(P, .22, 2, 13)); sheet(deck, (-12.4, -3.2, -1, 1), (9.2, 6.4), step=.34, cut=lambda P: np.minimum(pit(P), rust_holes(P, [(2, -10.9, 1.5, .4, 1.1)])), ref=A3(-8, 0, 0), thick=.07, layer='planks', wear=.6, uv=lambda a, b, P: np.c_[P[:, 0] + 13, P[:, 2] + 4], inner=dict(layer='rust', tint='bare'), rim='planks', colstep=.7)
    ribs(-9.2, -3.9, tear_stern, hole, lambda X, z: [(-z, -1.4), (1.4, z)] if -6.5 < X < -4.1 else [(-z, z)]); splinters([(-6.4 + r.uniform(-.1, .1), 4.0, z, 1, r.uniform(.15, .7)) for z in np.arange(-1.3, 1.3, .143) if r.random() < .6] + [(-3.85, 3.95, s * z, 1, r.uniform(.2, .8)) for z in np.arange(1.5, 3, .143) for s in (1, -1) if r.random() < .5], r)
    # engine room: bulkhead, engine, day tank, pipes
    bulk = lambda v, s: np.stack([np.full(len(v), -9.4), look(np.full(len(v), -9.4), v)[:, 1], look(np.full(len(v), -9.4), v)[:, 2] * s * .985], 1); sheet(bulk, (0.02, 1, -1, 1), (4.4, 5.6), ref=A3(-20, 2, 0), tint='cream', wear=.45, step=.6, uv=lambda a, b, P: P[:, [2, 1]] + 4)
    box((-7.75, 1.85, .1), (1.25, .75, .42), tint='green', wear=.55, bevel=.04, col=True); box((-7.75, 1.2, .1), (1.35, .25, .62), layer='rust', col=True)
    for i in range(5): box((-8.7 + i * .47, 2.68, .1), (.18, .12, .24), tint='green', wear=.7, bevel=.03); tube(spline([(-8.7 + i * .47, 2.62, .35), (-8.7 + i * .47, 2.66, .62), (-8.7 + i * .47, 2.86, .72)], 5), .05, 8)
    tube([(-9.2, 2.9, .74), (-6.7, 2.9, .74)], .1, 10); tube(spline([(-9.0, 2.9, .74), (-9.15, 3.2, .8), (-9.15, 4.0, .85)], 6), .1, 10); lathe([(1e-4, -.09), (.52, -.09), (.52, .09), (.40, .10), (.36, .03), (1e-4, .03)], (-6.42, 1.75, .1), rot(z=90), 22, 'rust', wear=.8)
    lathe([(1e-4, -.95), (.40, -.92), (.46, -.8), (.46, .8), (.40, .92), (1e-4, .95)], (-7.8, 2.45, -2.05), rot(z=90), 18, 'paint', 'cream', .55, col=True)
    for y, zz in ((3.35, 2.55), (3.2, 2.62), (3.5, -2.5)): tube([(-9.3, y, zz), (-4.4, y - .06, zz)], .035, 7)
    # deckhouse
    x0, x1, zh, y0, y1 = -9.6, -4.35, 2.25, 3.88, 6.12; mid = A3((x0 + x1) / 2, 5, 0); inn = dict(tint='cream', wear=.05); H = dict(ref=mid, tint='white', wear=.30, step=.3, thick=.05, inner=inn, colstep=.55)
    P0 = lambda P, s: x1 - .15 - P[:, 0] + jag(P, .35, 1.7, 15 + s) if s > 0 else np.full(len(P), 9.0)
    for s in (1, -1):
        panel((x0, y0, s * zh), (1, 0, 0), (0, 1, 0), x1 - x0, y1 - y0, cut=lambda u, v, P, s=s: np.minimum(rect(u, v, 1.15, 1.02, .56, .94), P0(P, s)), **H)
        for X in (-7.2, -6.1, -5.0): porthole((X, 5.25, s * (zh + .005)), (0, 0, s)) if not (s > 0 and X == -5.0) else None
    panel((x0, y0, -zh), (0, 0, 1), (0, 1, 0), 2 * zh, y1 - y0, cut=lambda u, v, P: rect(u, v, 1.4, 1.02, .58, .92), **H); porthole((x0 - .005, 5.3, .9), (-1, 0, 0))
    panel((x1, y0, -zh), (0, 0, 1), (0, 1, 0), 2 * zh, y1 - y0, cut=lambda u, v, P: np.maximum(.95 - u, np.maximum(v - 1.75, u - 3.75)) + jag(P, .3, 1.6, 18), curl=.2, **H)
    trunk = lambda P: rect(P[:, 0], P[:, 2], -7.2, -.85, .78, .72); sheet(lambda a, b: np.stack([a, np.full(len(a), y1), b], 1), (x0 - .3, x1 + .3, -2.5, 2.5), (5.85, 5.0), cut=lambda P: np.min([trunk(P), x1 + .05 - P[:, 0] + jag(P, .35, 1.5, 19)], 0), step=.34, ref=mid, thick=.08, tint='green', wear=.5, inner=dict(tint='cream', wear=.1), colstep=.6, uv=lambda a, b, P: P[:, [0, 2]] + A3(13, 4))
    # wheelhouse: five plates and a roof, every pane long gone
    a0, a1, zw, h = -8.25, -5.05, 1.85, 2.1; f = unit(A3(.17, 1, 0)); mid = A3(-6.6, 7, 0); H = dict(ref=mid, tint='white', wear=.26, step=.22, thick=.05, inner=inn, colstep=.5); win = []
    c3 = lambda u, v, P: np.min([rect(u, v, q, 1.40, .485, .46, .1) for q in (.68, 1.85, 3.02)], 0); panel((a1, y1, -zw), (0, 0, 1), f, 2 * zw, h * 1.015, cut=c3, **H); win += [(A3(a1, y1, -zw), A3(0, 0, 1), f, q, 1.40, .485, .46) for q in (.68, 1.85, 3.02)]
    for s in (1, -1):
        w = a1 - a0; o = A3(a0, y1, s * zw); panel(o, (1, 0, 0), (0, 1, 0), w + .35, h, cut=lambda u, v, P: np.min([rect(u, v, .82, .98, .55, .90), rect(u, v, 2.3, 1.40, .56, .44, .1), w + .172 * v - u], 0), **H); win.append((o, A3(1, 0, 0), A3(0, 1, 0), 2.3, 1.40, .56, .44)); win.append((o, A3(1, 0, 0), A3(0, 1, 0), .82, .98, .55, .90))
    panel((a0, y1, -zw), (0, 0, 1), (0, 1, 0), 2 * zw, h, cut=lambda u, v, P: rect(u, v, 2.75, 1.4, .5, .36, .1), **H); win.append((A3(a0, y1, -zw), A3(0, 0, 1), A3(0, 1, 0), 2.75, 1.4, .5, .36))
    if W.Q < 2:
        for o, a, b, cu, cv, hw, hh in win: t = np.linspace(0, 2 * math.pi, 25)[:-1]; e = 6.0; q = np.stack([np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / e) * hw, np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / e) * hh], 1); L = o + np.outer(cu + q[:, 0], a) + np.outer(cv + q[:, 1], b); L = np.r_[L, L[:1]]; tube(L, .034, 6, 'rust', cap=False, up=np.cross(a, b))
    ry = y1 + h; roof = lambda a, b: np.stack([a, ry + .07 * (1 - (b / 2.2) ** 2), b], 1); sheet(roof, (a0 - .35, a1 + .95, -2.2, 2.2), (4.5, 4.4), cut=lambda P: rust_holes(P, [(2, -7.3, .85, .52, .9), (2, -5.6, -1.2, .26, 1.2)]), step=.34, ref=mid, thick=.09, tint='white', wear=.42, inner=inn, uv=lambda a, b, P: P[:, [0, 2]] + A3(13, 4))
    for s in (1, -1): bar((a0 - .35, ry - .02, s * 2.2), (a1 + .95, ry - .02, s * 2.2), .05, .16, layer='paint', tint='blue', wear=.5)
    bar((a1 + .95, ry - .02, -2.2), (a1 + .95, ry - .02, 2.2), .05, .16, layer='paint', tint='blue', wear=.5)
    # on the roof: radar, lamp mast, horn, searchlight
    lathe([(.16, 0), (.12, .35), (.17, .37), (.17, .52), (1e-4, .54)], (-6.1, ry + .05, .1), None, 12, 'paint', 'white', .4); box((-6.1, ry + .68, .1), (.09, .075, .85), rot(y=34, x=5), tint='white', wear=.4, bevel=.02); tube([(-7.8, ry, -.6), (-7.95, ry + 2.1, -.75)], [.055, .035], 8, 'paint', 'cream', .6); bar((-7.9, ry + 1.6, -1.2), (-7.9, ry + 1.6, -.2), .04, .04)
    for q in ((-7.9, ry + 1.63, -1.15), (-7.9, ry + 1.63, -.25), (-7.95, ry + 2.1, -.75)): lathe([(.04, 0), (.075, .02), (.075, .15), (.05, .19), (1e-4, .2)], q, None, 8, 'paint', 'glass', .1)
    lathe([(.05, 0), (.17, .1), (.19, .24), (.17, .26), (1e-4, .2)], (-4.95, ry + .3, 1.3), rot(z=-80, y=20), 14, 'rust'); tube([(-4.95, ry, 1.3), (-4.95, ry + .3, 1.3)], .03, 6); lathe([(.03, 0), (.045, .25), (.13, .42), (.14, .43), (.03, .3)], (-5.0, ry + .12, -.9), rot(z=-90), 12, 'rust')
    # funnel, vent cowls, boat deck rails, ladder, life ring
    lathe([(.46, 0), (.46, .8), (.46, .8), (.46, 1.2), (.46, 1.2), (.44, 1.75), (.47, 1.78), (.47, 1.86), (.38, 1.86), (.36, 1.2)], (-9.0, y1, 1.0), None, 20, 'paint', 'red', .5, col=True, wob=.03); lathe([(.468, .8), (.468, 1.2)], (-9.0, y1, 1.0), None, 20, 'paint', 'white', .45)
    for X, zz, q in ((-8.85, -1.9, 1.0), (-4.75, 2.1, .8)): p = spline([(X, y1, zz), (X, y1 + .65 * q, zz), (X + .1, y1 + .85 * q, zz), (X + .32, y1 + .9 * q, zz)], 9); tube(p, [.12 * q, .12 * q, .14 * q, .24 * q], 12, 'paint', 'white', .5, cap=False); lathe([(1e-4, 0), (.225 * q, 0)][::-1], p[-1] - A3(.03, 0, 0), basis((1, .12, 0)), 12, 'paint', 'black', 0)
    if W.Q < 2:
        for s in (1, -1):
            for u in np.linspace(-9.7, -8.3, 3): tube([(u, y1, s * 2.42), (u, y1 + .95, s * 2.42)], .022, 6)
            for v in (.5, .95): wire((-9.7, y1 + v, s * 2.42), (-8.3, y1 + v, s * 2.42), .0 if s < 0 else .16, .02, 6)
        for u in (-9.55, -9.2): tube([(u, 4.0, -2.42), (u, y1 + .9, -2.42)], .022, 6)
        for i in range(7): bar((-9.55, 4.2 + i * .33, -2.42), (-9.2, 4.2 + i * .33, -2.42), .025, .025)
    ring((-5.75, 5.05, 2.36), .30, .075, rot(x=90), 22, 9, layer='paint', tint='orange', wear=.05)
    # inside: console, wheel, telegraph, chair; galley with its stove and the wok
    box((-5.38, y1 + .45, 0), (.26, .45, 1.6), rot(z=0), tint='green', wear=.42, bevel=.03, col=True); box((-5.42, y1 + .93, 0), (.30, .03, 1.62), layer='planks', wear=.5, long=2)
    for i, zz in enumerate((-1.15, -.75, .7, 1.15)): lathe([(.10, 0), (.12, .0), (.12, .04), (.09, .045), (1e-4, .03)], (-5.62, y1 + 1.0, zz), rot(z=60), 12, 'rust' if i % 2 else 'paint', 'bare' if i % 2 else 'black', .2)
    c = A3(-5.92, y1 + .92, -.05); R = rot(z=82); ring(c, .36, .028, R, 24, 7, layer='planks'); [tube([c - R @ A3(math.cos(q), 0, math.sin(q)) * .47, c + R @ A3(math.cos(q), 0, math.sin(q)) * .47], .018, 6, 'planks') for q in (0, math.pi / 3, 2 * math.pi / 3)]; tube([c, c + A3(.4, -.05, 0)], .05, 8); lathe([(.07, 0), (.06, .75), (.15, .8), (.16, 1.0), (.1, 1.08), (1e-4, 1.1)], (-5.85, y1, 1.1), None, 12, 'paint', 'yellow', .35)
    lathe([(.2, 0), (.05, .05), (.05, .55), (.24, .57), (.25, .66), (1e-4, .68)], (-6.9, y1 + .02, .95), rot(x=74, y=20), 12, 'rust'); box((-8.75, 4.42, -1.75), (.45, .42, .38), tint='dark', wear=.6, bevel=.02, col=True); wok(A3(-8.72, 5.0, -1.75), rot(x=12, z=-9)); box((-8.7, 4.35, 1.75), (.6, .04, .35), layer='planks', wear=.5)
    for q in ((-8.4, 4.42, 1.7), (-8.75, 4.42, 1.6)): bowl(A3(*q), rot(x=r.uniform(-8, 8)))
    # after deck: net drum, gallows, hatch
    for zz in (-1.35, 1.35): box((-10.75, 4.75, zz), (.32, .72, .05), rot(z=0), tint='green', wear=.7, bevel=.02, col=True); lathe([(1e-4, -.03), (.74, -.03), (.76, 0), (.74, .03), (1e-4, .03)], (-10.75, 5.15, zz * .9), rot(x=90), 24, 'rust', wear=.8)
    lathe([(.22, -1.2), (.56, -1.15), (.62, -.5), (.60, .2), (.55, .9), (.22, 1.2)], (-10.75, 5.15, 0), rot(x=90), 20, 'net', (.42, .40, .33), .5, wob=.16)
    for s in (1, -1): tube(np.linspace(A3(-11.35, 4.1, s * 2.05), A3(-11.95, 7.7, s * 1.75), 5), .11, 10, 'paint', 'yellow', .55, col=True); bar((-11.6, 4.2, s * 2.0), (-10.6, 4.25, s * 2.0), .1, .1); lathe([(.05, -.07), (.16, -.06), (.16, .06), (.05, .07)], (-11.95, 7.3, s * 1.1), rot(x=90), 12, 'rust')
    tube([(-11.95, 7.7, -1.9), (-11.95, 7.7, 1.9)], .10, 10, 'paint', 'yellow', .55); p, n = skin(-8.4, .1, 1); tyre(p + n * .13, basis(n)); wire(p + n * .1 + A3(0, .27, 0), strake(-8.4, HB(-8.4)) + A3(0, .04, 0), 0, .018, 3)


def wok(c, R): lathe([(1e-4, -.12), (.12, -.105), (.22, -.06), (.30, .02), (.31, .025), (.30, .035), (.215, -.045), (.12, -.088), (1e-4, -.10)], c, R, 22, 'rust', wear=.8, grow=.3); [ring(c + R @ A3(s * .33, .03, 0), .05, .011, R, 10, 6) for s in (1, -1)]
def bowl(c, R): lathe([(.045, 0), (.05, .012), (.05, .012), (.095, .055), (.108, .075), (.1, .073), (.05, .02), (1e-4, .018)], c, R, 16, 'paint', 'white', .12, grow=.3)


# ---------------------------------------------------------------- thrown over the sand, in world axes
def on(x, z, dy=0.0): return A3(x, float(ground(x, z)) + dy, z)


def pot(c, R, k=1.0):
    """Crab pot: three hoops, uprights and netting."""
    R = np.asarray(R); g = lambda p: R @ (np.asarray(p, float) * k) + c
    for y, r in ((0, .42), (.19, .42), (.38, .33)): ring(g((0, y, 0)), r * k, .014 * k, R, 18, 6, wear=.7)
    for i in range(6): a = i * 1.047; tube([g((.42 * math.cos(a), 0, .42 * math.sin(a))), g((.42 * math.cos(a), .19, .42 * math.sin(a))), g((.33 * math.cos(a), .38, .33 * math.sin(a)))], .011 * k, 5, cap=False)
    a = np.linspace(0, 2 * math.pi, 17); prof = [(.0, 0), (.42, 0), (.42, .19), (.33, .38), (.13, .36)]; P = np.array([[g((r * math.cos(t), y, r * math.sin(t))) for r, y in prof] for t in a]); net(P, (2.6, 1.2), (.5, .5, .5), .0)


def debris():
    r = np.random.default_rng(21); g0 = len(W.M.D['G'])
    # trawl doors: one leaning on the bow, one flat
    def door(c, R):
        for i in range(5): box(R @ A3(0, -.5 + i * .25, 0) + c, (1.05, .118, .035), R, layer='planks', wear=.6)
        for x in (-1.0, -.35, .35, 1.0): box(R @ A3(x, 0, .05) + c, (.05, .63, .016), R, layer='rust')
        box(R @ A3(0, -.66, 0) + c, (1.12, .05, .06), R, layer='rust', bevel=.02); ring(R @ A3(.3, .1, .16) + c, .13, .025, R @ rot(z=90), 12, 6); W.COL.append(np.array([[R @ A3(*p) + c for p in t] for t in (((-1.05, -.7, 0), (1.05, -.7, 0), (1.05, .62, 0)), ((-1.05, -.7, 0), (1.05, .62, 0), (-1.05, .62, 0)))]))
    door(on(6.2, 4.35, .58), rot(x=-24, y=12)); door(on(-3.2, 7.2, .1), rot(x=-82, y=35, z=3))
    # the trawl winch, torn from its bed
    c, R = on(-2.4, 4.3, .42), rot(x=16, y=-38, z=7); g = lambda *p: R @ A3(*p) + c; box(g(0, -.42, 0), (.75, .09, 1.15), R, tint='green', wear=.65, bevel=.02, col=True); tube([g(0, .15, -1.25), g(0, .15, 1.25)], .065, 10)
    for zz in (-.62, .62):
        lathe([(.12, -.42), (.52, -.42), (.52, -.42), (.52, -.38), (.52, -.38), (.30, -.36), (.36, -.2), (.37, .2), (.30, .36), (.52, .38), (.52, .38), (.52, .42), (.52, .42), (.12, .42)], g(0, .15, zz), R @ rot(x=90), 40 if W.Q == 0 else 26, 'rust', wear=.8, col=True)
    box(g(0, .05, 0), (.22, .42, .12), R, tint='green', wear=.6, bevel=.03); box(g(.5, -.1, .1), (.26, .24, .3), R, tint='green', wear=.7, bevel=.03); q = spline([g(-.3, .3, .62), on(-3.6, 5.2, .03), on(-4.8, 6.4, .03), on(-6.3, 6.0, .02), on(-7.6, 7.3, .02)], 26 if W.Q < 2 else 8); tube(q, .022, 6, cap=False)
    # the port cable
    h = BOW.world(skin(11.35, 1.15, -1)[0]); x, zz = h[0], h[2]; P = [h, h + A3(.45, -1.4, -.75)] + [on(x + a, zz + b, .05) for a, b in ((.9, -1.4), (1.8, -1.9), (3.0, -1.5), (3.9, -.5), (5.1, -.2), (6.0, -1.1))]; chain(spline(P, 60), 1.0); a = P[-1]; anchor(on(a[0] + .2, a[2] - .1, .12), rot(x=-80, y=30), .9)
    # propeller, half buried off the stern
    c, R = on(-13.6, .6, .34), rot(x=58, y=25); lathe([(.1, -.2), (.17, -.12), (.17, .1), (.07, .26), (1e-4, .28)], c, R, 24, 'paint', 'bronze', .16)
    for i in range(4):
        n, m = (15, 8) if W.Q == 0 else (6, 4); u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(-1, 1, m), indexing='ij'); rad = .14 + .72 * u; w = .34 * np.sqrt(np.clip(1 - (u * 1.35 - .42) ** 2, .02, 1)) * v; pitch = .95 - .55 * u; X = np.stack([rad * np.cos(w * np.cos(pitch) / rad), w * np.sin(pitch), rad * np.sin(w * np.cos(pitch) / rad)], -1) @ (R @ rot(y=i * 90)).T + c; q, F = lattice(0, .8, 0, .6, n - 1, m - 1); X = X.reshape(-1, 3); edge = .06 + .34 * np.maximum(np.abs(v), sm(.8, 1, u)).ravel() ** 7; W.M.add(X, F, q, 'paint', 'bronze', edge); W.M.add(X - R @ A3(0, .02, 0), F[:, ::-1], q, 'paint', 'bronze', edge)  # bronze does not flake: only the rims are eaten
    # small things between the halves and down the slope
    for x, z, a, t, b in ((-1.9, 6.6, 20, 6, 'blue'), (8.7, 5.4, 70, 84, 'orange'), (-9.8, 7.4, 140, 86, 'blue'), (2.2, 9.2, 10, 88, 'green'), (3.6, -6.4, 60, 80, 'blue')): drum(on(x, z, .02 if t < 45 else .2), rot(x=t, y=a), b)
    for x, z, a, t in ((.9, 5.3, 30, 6), (1.9, 6.0, -20, -9), (-5.6, 4.7, 65, 12), (-8.6, 6.0, 5, -5), (9.9, 3.9, 40, 18), (-.6, 8.2, 80, 100)): crate(on(x, z, -.02), rot(t, a, t * .4), 1.05)
    for x, z, a, t in ((4.4, 6.9, 0, 5), (5.2, 7.5, 30, 14), (4.7, 7.6, 60, 95), (-10.6, 5.4, 10, 8)): pot(on(x, z, .0 if t < 60 else .42), rot(x=t, y=a), 1.15)
    for i in range(9): x, z = 1 + r.normal(0, 5), 6 + r.normal(0, 2.2); bottle(on(x, z, .03), rot(x=r.uniform(70, 100), y=r.uniform(0, 360)), ('green', 'glass', 'orange')[i % 3])
    for i in range(11): x, z = r.normal(0, 7), 5.5 + r.normal(0, 2.5); R = rot(r.uniform(-9, 9), r.uniform(0, 360), r.uniform(-8, 8)); box(on(x, z, .02), (r.uniform(.4, 1.3), .024, .07), R, layer='planks', wear=.7) if i % 3 else box(on(x, z, .03), (r.uniform(.3, .7), .02, r.uniform(.2, .5)), R, tint=('blue', 'white', 'red')[i % 3], wear=.75)
    bowl(on(-4.6, 3.9, .0), rot(x=14)); wok(on(-4.1, 4.2, .1), rot(x=-14, z=20)); tyre(on(3.1, 5.2, .08), rot(x=10)); lathe([(.05, .30), (.12, .28), (.15, .15), (.2, .03), (.23, 0), (.2, 0), (.1, .22)], on(-.2, 5.6, .1), rot(x=70, y=30), 18, 'paint', 'yellow', .3)  # her bell
    for q in range(g0, len(W.M.D['G'])): W.M.D['G'][q] *= .3  # the crust tile has its patterns a hand wide: on something the size of a winch they look like a leopard skin


BOW = ship(rot(x=-9, y=6, z=.8), (.8, -1.08, -.6)); STERN = ship(rot(x=13, y=-30, z=4), (-2.0, -1.2, 2.0))


def build(q):
    W.Q = q; W.M, W.NET, W.COL = Mesh(), Mesh(), []
    with BOW: bow()
    a = W.M.tris
    with STERN: stern()
    b = W.M.tris; debris(); say('bow', a, 'stern', b - a, 'debris', W.M.tris - b); return W.M, W.NET, W.COL


def nets(tree):
    """Hung and dropped once, then shared by the lods."""
    out = []; r = np.random.default_rng(4); b0, b1 = BOW.world(BOOM[0]), BOW.world(BOOM[1]); u = unit(b1 - b0); L = np.linalg.norm(b1 - b0)
    n, m = 26, 32; P = np.zeros((n, m, 3)); w, h = 4.4, 6.6  # hauled up at the end of the derrick, it now hangs into the gap
    for i in range(n):
        s = i / (n - 1); top = b0 + u * (L - 1.7 + 1.6 * s) - A3(0, .1, 0) + A3(.05, 0, .42) * math.sin(i * 1.57)
        for j in range(m): d = j / (m - 1); P[i, j] = top + A3(0, -h * d, 0) + A3(.05, 0, .30) * math.sin(i * 1.57 + d * 1.2) * d
    out.append((P, (w, h), [(i, 0) for i in range(0, n)]))
    n, m = 28, 34; P = np.zeros((n, m, 3)); w, h = 4.6, 7.6; a, b = STERN.world(A3(-12.05, 7.6, -1.7)), STERN.world(A3(-12.05, 7.6, 1.7)); back = unit(STERN.R @ A3(-1, 0, 0) * A3(1, 0, 1))  # from the gallows over the stern
    for i in range(n):
        for j in range(m): d = j / (m - 1); P[i, j] = a + (b - a) * i / (n - 1) + back * (.12 + d * 3.2 + .3 * math.sin(i * 1.3) * (.3 + d)) - A3(0, d * 6.6, 0)
    out.append((P, (w, h), [(i, 0) for i in range(0, n, 2)] + [(n - 1, 0)]))
    n, m = 30, 24; P = np.zeros((n, m, 3)); w, h = 5.0, 3.6; c = on(8.3, 6.2)  # a heap with its floats, beside the bow
    for i in range(n):
        for j in range(m): P[i, j] = c + A3((i / n - .5) * 3.4 + .25 * math.sin(j * 1.1), 1.0 + .35 * math.sin(i * .9) * math.cos(j * .8), (j / m - .5) * 2.4 + .3 * math.sin(i * 1.3))
    out.append((P, (w, h), []))
    R = []
    for k, (P, size, pins) in enumerate(out): n, m = P.shape[:2]; R.append((relaxed(P, size, pins, tree, k), size)); say('net', k)
    return R


def relaxed(P, size, pins, tree, seed):
    """cloth() takes its rest lengths from a flat sheet of the given size, not from the bunched start."""
    n, m = P.shape[:2]; O = np.stack(np.broadcast_arrays(np.linspace(0, size[0], n)[:, None], np.zeros((1, 1)), np.linspace(0, size[1], m)[None]), -1); return cloth(P, pins, ground, 170, tree, 6, seed=seed, rest=O)


def hang(R):
    for P, size in R:
        s = 1 if W.Q == 0 else 2; n, m = P.shape[:2]; i = sorted({*range(0, n, s), n - 1}); j = sorted({*range(0, m, s), m - 1}); y = P[..., 1] - ground(P[..., 0], P[..., 2]); net(P[np.ix_(i, j)], size, (.5, .5, .5), (np.clip(y / 3, 0, 1) * np.linspace(0, 1, m)[None])[np.ix_(i, j)].ravel())
        if W.Q < 2:
            tube(P[:, 0], .022, 6, cap=False); tube(P[:, -1], .018, 5, 'planks', cap=False)
            for k in range(1, n, 4): ball(P[k, -1] + A3(0, .05, 0), .085, tint='orange' if k % 3 else 'white', n=9)


build(1); D1 = W.M.get(); say('lod1', W.M.tris); NETS = nets(tree_of(D1)); obs = []; HULL = []
for q in ((0,) if PREVIEW else (0, 1, 2)):
    m, nt, col = build(q)
    if q < 2: W.M, W.NET = m, nt; hang(NETS)
    if q == 0: C = np.concatenate(col)
    D = m.get(); tree = tree_of(D); TREE0 = tree if q == 0 else TREE0; ao, vis = light(D, tree, ground, 40 if PREVIEW else 72); obs.append(to_object(f'hull_lod{q}', D, ao, vis)); say(f'hull_lod{q}', len(D['P']), 'verts', m.tris, 'tris')
    if q < 2: E = nt.get(); a, v = light(E, tree, ground, 40); E['G'] = E['G'] * 1.0; obs.append(to_object(f'net_lod{q}', E, a, v)); say(f'net_lod{q}', nt.tris, 'tris')

# ---------------------------------------------------------------- walls, dens, shafts
above = lambda t: t[:, :, 1].max(1) > ground(t[:, :, 0].mean(1), t[:, :, 2].mean(1)) - .15
C = C[above(C)]; V, ix = np.unique(np.round(C.reshape(-1, 3) * 100).astype(int), axis=0, return_inverse=True); ix = ix.reshape(-1, 3); ix = ix[(ix[:, 0] != ix[:, 1]) & (ix[:, 1] != ix[:, 2]) & (ix[:, 0] != ix[:, 2])]
flat = lambda s, X, z: [round(float(q), 2) for q in s.world((X, 1.2, z))[[0, 2]]]
crawl = [flat(BOW, *p) for p in ((-1.2, -1.95), (3.6, -2.7), (5.6, 2.3), (1.9, 4.1), (9.0, 2.9), (4.6, -4.2), (10.6, -2.0))] + [flat(STERN, *p) for p in ((-4.6, -2.4), (-6.0, 2.3), (-8.3, 4.2), (-11.0, 3.4), (-6.5, -4.3))] + [[-2.9, 5.7], [6.6, 5.5], flat(BOW, 8.55, .62)]
moray = [[*(round(float(q), 2) for q in s.world(p)), round(math.atan2(*(s.R @ A3(*d))[[0, 2]]), 2)] for s, p, d in ((BOW, (6.2, 2.0, -1.6), (-1, 0, .6)), (BOW, (4.3, 2.75, -2.75), (0, 0, 1)), (STERN, (-7.6, 1.6, 1.4), (1, 0, .7)), (STERN, (-9.6, 2.9, 3.0), (0, 0, 1)))]
def opening(s, c, u, v): return [round(float(q), 2) for k, p in enumerate((c, u, v)) for q in ((s.world(p) if k == 0 else s.R @ A3(*p)))]
shafts = [opening(BOW, (2.35, 4.5, 0), (1.15, 0, 0), (0, 0, 1.3)), opening(BOW, (2.35, 2.9, 3.2), (1.7, 0, 0), (0, .95, 0)), opening(BOW, (-.5, 3.95, -1.7), (.45, 0, 0), (0, 0, .4)), opening(BOW, (5.9, 4.0, 1.9), (.4, 0, 0), (0, 0, .45)), opening(BOW, (9.0, 6.6, -1.3), (.4, 0, 0), (0, 0, .4)), opening(BOW, (8.75, 3.15, float(ybeam(8.75, 3.15))), (.34, 0, 0), (0, .30, 0)), opening(STERN, (-7.3, 8.3, .85), (.45, 0, 0), (0, 0, .42)), opening(STERN, (-5.0, 7.55, 0), (0, 0, 1.5), (0, .4, 0)), opening(STERN, (-6.8, 7.5, 1.85), (.6, 0, 0), (0, .4, 0)), opening(STERN, (-4.6, 5.0, 0), (0, 0, 1.3), (0, .7, 0))]
box_ = lambda s, a, b: dict(m=[round(float(q), 4) for q in s.R.T.ravel()], t=[round(float(q), 3) for q in s.t], a=a, b=b)  # insides, for whatever wants to know it is indoors
rooms = [box_(BOW, (-2.0, .5, -3.1), (6.4, 3.9, 3.1)), box_(BOW, (7.6, 3.9, -2.4), (11.5, 5.6, 2.4)), box_(STERN, (-9.3, .5, -3.1), (-4.2, 3.9, 3.1)), box_(STERN, (-9.5, 3.9, -2.2), (-4.5, 6.1, 2.2)), box_(STERN, (-8.2, 6.15, -1.8), (-5.1, 8.2, 1.8)), box_(BOW, (6.5, .5, -2.4), (11.2, 3.9, 2.4))]
wells = [box_(BOW, (HATCH[0] - .25, 3.8, -HATCH[2] - .25), (HATCH[1] + .25, 4.8, HATCH[2] + .25))]  # inside the coaming and on its rail, from where weed would trail into the hold
# how much sky each patch of sand still sees: the ground shader dims its ambient light with this, or the floor of the hold glows
NR, RS = 144, .25; gx, gz = np.meshgrid(np.arange(NR), np.arange(NR), indexing='ij'); gx = (gx - NR / 2 + .5) * RS; gz = (gz - NR / 2 + .5) * RS; gy = ground(gx, gz) + .06; k = np.arange(26) + .5; cy = np.sqrt(1 - k / 26); ph = k * 2.39996; dirs = [Vector((math.sqrt(1 - c * c) * math.cos(a), c, math.sqrt(1 - c * c) * math.sin(a))) for c, a in zip(cy, ph)]; T0_ = TREE0
roof = np.array([[sum(T0_.ray_cast(Vector((gx[i, j], gy[i, j], gz[i, j])), d, 16)[3] is None for d in dirs) / 26 if abs(gz[i, j]) < 11 else 1 for i in range(NR)] for j in range(NR)]); roof = (roof + np.roll(roof, 1, 0) + np.roll(roof, 1, 1) + np.roll(roof, (1, 1), (0, 1))) / 4
import base64; roof = base64.b64encode(np.round(np.clip(roof, 0, 1) * 255).astype(np.uint8).tobytes()).decode(); say('roof')
json.dump(dict(v=V.ravel().tolist(), f=ix.ravel().tolist(), crawl=crawl, moray=moray, shafts=shafts, rooms=rooms, wells=wells, roof=roof), open(os.path.join(lib.ROOT, 'src/world/wreck.json') if not PREVIEW else '/dev/null', 'w'), separators=(',', ':')); say('walls', len(ix), 'tris', len(V), 'points')
if not PREVIEW: lib.export('wreck', obs)
if 'preview' in lib.args() or 'stills' in lib.args():
    for o in obs[2:]: o.hide_render = True
    g = 60; q, F = lattice(-30, 30, -30, 30, g, g); s = Mesh(); s.add(np.c_[q[:, 0], ground(q[:, 0], q[:, 1]), q[:, 1]], F, q + 32, 'bone', 'bare', 0); to_object('sand', s.get()); views = [((17, 7, 19), (0, 2, 0), 40), ((2, 4, 17), (-1, 2.4, 0), 45), ((-14, 5, 14), (-4, 3, 0), 45), ((21, 3, 5), (9, 3, 0), 40), ((-3.6, 1.6, 4.5), (4, 1.3, -1.2), 70), ((-1.2, 2.2, 5.2), (-7, 3.8, -1.5), 60), ((3, 13, -15), (0, 2, 0), 45), ((5, 1.6, 8.5), (2.5, 1.5, 0), 60), (tuple(BOW.world((6.75, 2.75, .6))), tuple(BOW.world((9.3, 1.9, -.5))), 85), (tuple(BOW.world((10.2, 3.0, -.3))), tuple(BOW.world((7.2, 2.0, .2))), 85)]
    pick = [int(a) for a in lib.args() if a.isdigit()]; preview(os.path.join(lib.ROOT, '.smoke/wreckp/prev'), [views[i] for i in pick] if pick else views); say('stills')
