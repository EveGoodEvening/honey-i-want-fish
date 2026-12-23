"""Mesh kit of the wreck and the trench: sheets that can be torn, tubes, boxes, lathes, cloth, sky-visibility baking.

Everything is in game space (x, y up, z, metres). A vertex carries: uv in metres, tint (paint colour), layer of the tile array,
ao (cavities), vis (share of the open sky it sees: the hold must be dark, the engine's ambient light knows no walls), wear (rust eating the paint), grow (life).
Q is the level of detail being built: every shape is generated again for each lod, so nothing collapses."""
import bpy, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import lib
from mathutils import Vector
from mathutils.bvhtree import BVHTree

LAYERS = ['paint', 'rust', 'planks', 'bone', 'vent', 'net', 'basalt']
TINT = {'bare': (.5, .5, .5), 'blue': (.10, .30, .42), 'red': (.44, .13, .09), 'white': (.80, .78, .70), 'cream': (.74, .64, .44), 'green': (.16, .34, .25), 'dark': (.16, .17, .18), 'orange': (.86, .34, .08), 'yellow': (.80, .58, .12), 'black': (.055, .055, .06), 'glass': (.25, .52, .40), 'bronze': (.20, .185, .115)}
Q = 0
STEP = (1.22, 2.2, 4.2)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
A3 = lambda *v: np.array(v, float)
unit = lambda v: np.asarray(v, float) / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
_g = np.random.default_rng(5).random((32, 32, 32))


def noise(P, f=1.0, s=0.0):
    """Value noise 0..1 at points [.., 3]."""
    p = np.asarray(P, float) * f + s * 7.31 + 100; i = np.floor(p).astype(int); t = p - i; t = t * t * (3 - 2 * t); i &= 31; j = (i + 1) & 31
    g = lambda a, b, c: _g[a, b, c]
    x0, y0, z0 = i[..., 0], i[..., 1], i[..., 2]; x1, y1, z1 = j[..., 0], j[..., 1], j[..., 2]; u, v, w = t[..., 0], t[..., 1], t[..., 2]; L = lambda a, b, k: a + (b - a) * k
    return L(L(L(g(x0, y0, z0), g(x1, y0, z0), u), L(g(x0, y1, z0), g(x1, y1, z0), u), v), L(L(g(x0, y0, z1), g(x1, y0, z1), u), L(g(x0, y1, z1), g(x1, y1, z1), u), v), w)


def fbm(P, f=1.0, s=0.0, o=3): return sum(noise(P, f * 2 ** k, s + k) * .5 ** k for k in range(o)) / sum(.5 ** k for k in range(o))


def rot(x=0, y=0, z=0):
    """Degrees; roll about x, then pitch about z, then heading about y."""
    a, b, c = (math.radians(q) for q in (x, y, z)); X = A3([1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]); Y = A3([math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]); Z = A3([math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1])
    return Y @ Z @ X


def vnormals(P, F):
    """Smooth over identical positions (uv seams do not show)."""
    k = np.round(P, 4) + 0.0; _u, ix = np.unique(k, axis=0, return_inverse=True); ix = ix.ravel(); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); n = np.zeros((ix.max() + 1, 3))
    for c in range(3): np.add.at(n, ix[F[:, c]], fn)
    return unit(n[ix])


class Mesh:
    def __init__(s): s.D = {k: [] for k in 'PNUTLWGF'}; s.k = 0
    def add(s, P, F, U, layer='paint', tint='bare', wear=.4, grow=1.0, N=None):
        P = np.asarray(P, float); F = np.asarray(F, int).reshape(-1, 3); m = len(P)
        if not len(F): return
        N = vnormals(P, F) if N is None else N; t = TINT[tint] if isinstance(tint, str) else tint; B = lambda x, *q: np.broadcast_to(np.asarray(x, float), (m, *q)).copy()
        for k, v in zip('PNUTLWGF', (P, N, np.asarray(U, float), B(t, 3), np.full(m, LAYERS.index(layer)), B(wear), B(grow), F + s.k)): s.D[k].append(v)
        s.k += m
    def get(s): return {k: np.concatenate(v) for k, v in s.D.items()}
    @property
    def tris(s): return sum(len(f) for f in s.D['F'])
    def merge(s, o, R=np.eye(3), t=(0, 0, 0), k=1.0):
        if not o.k: return
        D = o.get()
        for a, v in (('P', D['P'] * k @ R.T + np.array(t, float)), ('N', D['N'] @ R.T), ('U', D['U'] * k), ('T', D['T']), ('L', D['L']), ('W', D['W']), ('G', D['G']), ('F', D['F'] + s.k)): s.D[a].append(v)
        s.k += o.k


M = Mesh()      # solid geometry goes here …
NET = Mesh()    # … nets here (cut out, both sides) …
COL = []        # … and what the diver bumps into here, [n, 3, 3]
COARSE = False


class ship:
    """Everything built inside is in ship space and lands at its resting pose."""
    def __init__(s, R=np.eye(3), t=(0, 0, 0)): s.R, s.t = np.asarray(R), np.array(t, float)
    def __enter__(s):
        global M, NET, COL
        s.old = M, NET, COL; M, NET, COL = Mesh(), Mesh(), []; return s
    def __exit__(s, *e):
        global M, NET, COL
        m, n, c = M, NET, COL; M, NET, COL = s.old; M.merge(m, s.R, s.t); NET.merge(n, s.R, s.t); COL += [x @ s.R.T + s.t for x in c]
    def world(s, p): return np.asarray(p, float) @ s.R.T + s.t


def clip(uv, F, val):
    """Cuts triangles along val = 0 and keeps the positive side."""
    s = val[F] > 0; n = s.sum(1); out = [F[n == 3]]; uv, val = list(uv), list(val); E = {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in E: t = val[a] / (val[a] - val[b]); E[k] = len(uv); uv.append(uv[a] + (uv[b] - uv[a]) * t); val.append(0.0)
        return E[k]
    T = []
    for f, q, c in zip(F[(n == 1) | (n == 2)], s[(n == 1) | (n == 2)], n[(n == 1) | (n == 2)]):
        i = int(np.argmax(q)) if c == 1 else int(np.argmin(q)); a, b, d = (int(f[(i + j) % 3]) for j in range(3))
        if c == 1: T.append((a, mid(a, b), mid(a, d)))
        else: p, r = mid(a, b), mid(a, d); T += [(p, b, d), (p, d, r)]
    F = np.concatenate([out[0], np.array(T, int).reshape(-1, 3)]); u, ix = np.unique(F, return_inverse=True); return np.array(uv)[u], ix.reshape(-1, 3), np.array(val)[u]


def lattice(u0, u1, v0, v1, nu, nv):
    u, v = np.meshgrid(np.linspace(u0, u1, nu + 1), np.linspace(v0, v1, nv + 1), indexing='ij'); i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij'); q = (i * (nv + 1) + j).ravel(); w = nv + 1; odd = ((i + j) % 2).ravel().astype(bool)
    A = np.c_[q, q + 1, q + w + 1, q, q + w + 1, q + w]; B = np.c_[q, q + 1, q + w, q + 1, q + w + 1, q + w]; return np.stack([u.ravel(), v.ravel()], 1), np.where(odd[:, None], A, B).reshape(-1, 3)


def jag(P, amp, f=2.6, s=0): return 0 if COARSE else (fbm(P, f, s, 3) - .5) * 2.6 * amp


def sheet(surf, box, size, step=.4, cut=None, thick=.05, layer='paint', tint='bare', wear=.35, uv=None, ref=None, inner=None, curl=0.0, col=True, colstep=.85, rim='rust', wearcut=.45, seen=True, smooth=True):
    """A plate. surf(u, v) -> points; box (u0, u1, v0, v1); size: metres along u and v; cut(P) > 0 is kept (metres from the edge); inner: kwargs of its back; curl: how far torn lips bend out."""
    global COARSE
    n = lambda st: (max(1, round(size[0] / st)), max(1, round(size[1] / st)))
    def build(st):
        q, F = lattice(*box, *n(st)); P = surf(q[:, 0], q[:, 1]); val = np.full(len(P), 9.0)
        if cut is not None:
            q, F, val = clip(q, F, cut(P)); P = surf(q[:, 0], q[:, 1])
        return q, F, P, val
    if col: COARSE = True; _q, F, P, _v = build(colstep); COARSE = False; COL.append(P[F])
    if not seen: return
    q, F, P, val = build(step * STEP[Q]);
    if not len(F): return
    N = vnormals(P, F)
    if ref is not None and np.sum(N * (P - np.asarray(ref(P) if callable(ref) else ref, float))) < 0: F = F[:, ::-1]; N = -N
    if curl: P = P + N * (curl * np.clip(1 - val / .6, 0, 1) ** 2 * (noise(P, 1.4, 3) * 2.2 - .5))[:, None]; N = vnormals(P, F)
    U = uv(q[:, 0], q[:, 1], P) if uv else (q - np.array([box[0], box[2]])) * np.array([size[0] / (box[1] - box[0]), size[1] / (box[3] - box[2])])
    w = np.clip(wear + (fbm(P, .55, 2) - .5) * .9 + (wearcut * np.exp(-val / .35) if cut is not None else 0), 0, 1)
    M.add(P, F, U, layer, tint, w, 1.0, N)
    if thick:
        k = dict(layer=layer, tint=tint); k.update(inner or {}); B = P - N * thick; M.add(B, F[:, ::-1], U, k['layer'], k['tint'], np.clip(w + k.get('wear', .1), 0, 1), k.get('grow', 1.0), -N)
        e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); key = np.sort(e, 1) @ np.array([len(P), 1]); _x, ix, c = np.unique(key, return_index=True, return_counts=True); e = e[ix[c == 1]]
        if len(e): a, b = e[:, 0], e[:, 1]; m = len(e); R = np.concatenate([P[a], P[b], B[b], B[a]]); i = np.arange(m); M.add(R, np.r_[np.c_[i, i + m * 2, i + m], np.c_[i, i + m * 3, i + m * 2]], np.concatenate([U[a], U[b], U[b] + thick, U[a] + thick]), rim, 'bare', .9)


def panel(o, a, b, w, h, cut=None, **k):
    """Flat plate from corner o along unit vectors a (w metres) and b (h metres). cut(u, v) in metres."""
    o, a, b = A3(*o), unit(A3(*a)), unit(A3(*b)); f = (lambda P: cut((P - o) @ a, (P - o) @ b, P)) if cut else None
    sheet(lambda u, v: o + np.outer(u, a) + np.outer(v, b), (0, w, 0, h), (w, h), cut=f, **k)


def rect(u, v, cu, cv, hw, hh, r=.08):
    """Metres outside a rounded window."""
    x, y = np.abs(u - cu) - hw + r, np.abs(v - cv) - hh + r; return np.hypot(np.maximum(x, 0), np.maximum(y, 0)) + np.minimum(np.maximum(x, y), 0) - r


def frames(P, up=None):
    T = unit(np.gradient(P, axis=0)); a = A3(*(up if up is not None else ((0, 1, 0) if abs(T[0][1]) < .9 else (1, 0, 0)))); X = np.zeros_like(P); X[0] = unit(np.cross(a, T[0]))
    for i in range(1, len(P)): X[i] = unit(X[i - 1] - T[i] * (X[i - 1] @ T[i])) if up is None else unit(np.cross(a, T[i]))
    return T, X, np.cross(T, X)


def spline(pts, n):
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for t in np.linspace(0, len(P) - 3, n): i = min(int(t), len(P) - 4); f = t - i; a, b, c, d = P[i:i + 4]; out.append(.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)


def tube(P, r, sides=8, layer='rust', tint='bare', wear=.6, cap=True, col=False, flat=1.0, up=None, uvs=1.0, grow=1.0, net=False):
    P = np.asarray(P, float); n = len(P); r = np.broadcast_to(np.asarray(r, float), (n,)) if np.ndim(r) == 0 or len(np.atleast_1d(r)) == n else np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r)
    s = max(3, round(sides / (1, 1.5, 2.5)[Q])); T, X, Y = frames(P, up); a = np.linspace(0, 2 * math.pi, s + 1); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    V = P[:, None] + (X[:, None] * np.cos(a)[None, :, None] + Y[:, None] * np.sin(a)[None, :, None] * flat) * r[:, None, None]; w = s + 1; i, j = np.meshgrid(np.arange(n - 1), np.arange(s), indexing='ij'); q = (i * w + j).ravel(); F = np.r_[np.c_[q, q + 1, q + w + 1], np.c_[q, q + w + 1, q + w]]
    U = np.stack(np.broadcast_arrays(d[:, None] * uvs, (a / (2 * math.pi) * max(.12, 2 * math.pi * r.max()))[None]), -1); (NET if net else M).add(V.reshape(-1, 3), F, U.reshape(-1, 2), layer, tint, wear + (fbm(V.reshape(-1, 3), 1.5, 4) - .5) * .5, grow)
    if cap and not net:
        for e, o in ((0, 1), (n - 1, 0)): c = V[e, :-1]; f = np.array([(0, k, k + 1) if o else (0, k + 1, k) for k in range(1, s - 1)]); M.add(c, f, np.c_[(c - P[e]) @ X[e], (c - P[e]) @ Y[e]], layer, tint, wear, grow)
    if col:
        R = max(r.max(), .06); a = np.arange(3) * 2.0944; k = max(1, n // 12); I = sorted({*range(0, n, k), n - 1}); V = P[I][:, None] + (X[I][:, None] * np.cos(a)[None, :, None] + Y[I][:, None] * np.sin(a)[None, :, None]) * R; COL.append(np.array([t for i in range(len(I) - 1) for j in range(3) for t in ((V[i, j], V[i, (j + 1) % 3], V[i + 1, (j + 1) % 3]), (V[i, j], V[i + 1, (j + 1) % 3], V[i + 1, j]))]))


def box(c, h, R=None, layer='paint', tint='bare', wear=.45, col=False, bevel=.0, grow=1.0, long=None):
    """Box with half sizes h. bevel: a narrow chamfer that catches the light. long: axis the planks run along."""
    h = np.asarray(h, float); R = np.eye(3) if R is None else R; b = min(bevel, h.min() * .6) if Q == 0 else 0
    for ax in range(3):
        i, j = [(1, 2), (2, 0), (0, 1)][ax]
        for s in (1, -1):
            v = np.zeros((4, 3)); v[:, ax] = s * h[ax]; v[:, i] = (h[i] - b) * A3(-1, 1, 1, -1); v[:, j] = (h[j] - b) * A3(-1, -1, 1, 1); f = [(0, 1, 2), (0, 2, 3)] if s > 0 else [(0, 2, 1), (0, 3, 2)]
            L = int(np.argmax(h)) if long is None else long; o = [k for k in (i, j) if k != L][0]; e = L if ax != L else (i if o == j else j); U = np.c_[v[:, e], v[:, o]] + noise(np.asarray(c, float), 3) * 5; M.add(v @ R.T + c, f, U, layer, tint, wear, grow)
    if b:
        S = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        for ax in range(3):
            i, j = [(1, 2), (2, 0), (0, 1)][ax]
            for si in (1, -1):
                for sj in (1, -1):
                    v = np.zeros((4, 3)); v[:, ax] = (h[ax] - b) * A3(-1, 1, 1, -1); v[:2, i] = si * h[i]; v[:2, j] = sj * (h[j] - b); v[2:, i] = si * (h[i] - b); v[2:, j] = sj * h[j]; n = np.zeros(3); n[i], n[j] = si, sj; f = np.array([(0, 1, 2), (0, 2, 3)])
                    if np.cross(v[1] - v[0], v[2] - v[0]) @ n < 0: f = f[:, ::-1]
                    M.add(v @ R.T + c, f, v[:, [ax, i]], layer, tint, min(1, wear + .3), grow)
        del S
    if col:
        v = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * h @ R.T + c; COL.append(v[np.array([(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)])])


def bar(a, b, w, h, up=(0, 1, 0), **k):
    """Box from a to b, w wide, h high."""
    a, b = A3(*a), A3(*b); T = unit(b - a); X = unit(np.cross(A3(*up), T)) if abs(T @ unit(A3(*up))) < .98 else unit(np.cross((1, 0, 0), T)); Y = np.cross(T, X); box((a + b) / 2, (np.linalg.norm(b - a) / 2, h / 2, w / 2), np.stack([T, Y, -X], 1), **{'long': 0, **k})


def lathe(prof, at=(0, 0, 0), R=None, n=20, layer='rust', tint='bare', wear=.55, col=False, k=1.0, grow=1.0, wob=0.0, wsc=(1, 1, 1)):
    """prof [(radius, y)] bottom to top seen from outside; sharp corners: repeat the point."""
    s = max(5, round(n / STEP[Q])); a = np.linspace(0, 2 * math.pi, s + 1); R = np.eye(3) if R is None else R; seg, cur = [], [prof[0]]
    for p, q in zip(prof, prof[1:]):
        if p == q: seg.append(cur); cur = [q]
        else: cur.append(q)
    seg.append(cur); y = 0
    for g in seg:
        g = np.array(g, float) * k
        if len(g) < 2: continue
        V = np.stack([g[:, :1] * np.cos(a), np.repeat(g[:, 1:], s + 1, 1), g[:, :1] * np.sin(a)], -1); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(g, axis=0), axis=1))]; m = len(g); w = s + 1; i, j = np.meshgrid(np.arange(m - 1), np.arange(s), indexing='ij'); q = (i * w + j).ravel(); F = np.r_[np.c_[q, q + w + 1, q + 1], np.c_[q, q + w, q + w + 1]]; U = np.stack(np.broadcast_arrays((a * max(g[:, 0].max(), .05))[None], y + d[:, None]), -1).reshape(-1, 2); y += d[-1]; V = V.reshape(-1, 3)
        if wob: V = V + (fbm(V * np.array(wsc, float), 2.0, 8)[:, None] - .5) * wob * unit(V * A3(1, 0, 1))
        P = V @ R.T + np.array(at, float); ar = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1); M.add(P, F[ar > 1e-9], U, layer, tint, wear, grow)
    if col: g = np.array(prof, float) * k; r = g[:, 0].max() * .95; y0, y1 = g[:, 1].min(), g[:, 1].max(); b = np.arange(6) * math.pi / 3; ring = lambda h: np.stack([r * np.cos(b), np.full(6, h), r * np.sin(b)], 1) @ R.T + np.array(at, float); A, B = ring(y0), ring(y1); COL.append(np.array([t for i in range(6) for t in ((A[i], A[(i + 1) % 6], B[(i + 1) % 6]), (A[i], B[(i + 1) % 6], B[i]))] + [(e[0], e[i], e[i + 1]) for e in (A, B) for i in range(1, 5)]))


def ball(c, r, layer='paint', tint='orange', wear=.25, n=10, sq=(1, 1, 1), **k): a = np.linspace(-math.pi / 2, math.pi / 2, max(4, round(n / STEP[Q] * .7))); lathe([(max(1e-5, math.cos(t)) * r, math.sin(t) * r) for t in a], c, np.diag(sq).astype(float), n, layer, tint, wear, **k)


def cloth(P, pins, ground, steps=260, tree=None, stiff=8, wind=(0, 0, 0), thick=.05, seed=0, rest=None):
    """Position based cloth on a grid [n, m, 3]: hangs from its pins, lies on `ground(x, z)` and on the triangles of `tree`."""
    P = P.copy(); O = P.copy() if rest is None else rest; r = np.random.default_rng(seed); P += r.normal(0, .012, P.shape); n, m = P.shape[:2]; pin = np.zeros((n, m), bool)
    for i, j in pins: pin[i, j] = True
    pairs = [((slice(0, -1), slice(None)), (slice(1, None), slice(None))), ((slice(None), slice(0, -1)), (slice(None), slice(1, None))), ((slice(0, -1), slice(0, -1)), (slice(1, None), slice(1, None))), ((slice(0, -1), slice(1, None)), (slice(1, None), slice(0, -1)))]
    R0 = [np.linalg.norm(O[a] - O[b], axis=-1) for a, b in pairs]; w = np.where(pin, 0.0, 1.0); V = np.zeros_like(P); keep = P.copy()
    for t in range(steps):
        V = V * .965 + (A3(0, -.0052, 0) + A3(*wind) * .0004)[None, None] * w[..., None]; old = P.copy(); P = P + V
        for _k in range(stiff):
            for (a, b), l in zip(pairs, R0):
                d = P[b] - P[a]; q = np.linalg.norm(d, axis=-1); wa, wb = w[a], w[b]; c = np.where(q > l, (q - l), (q - l) * .3) / np.maximum(q, 1e-9) / np.maximum(wa + wb, 1e-9); D = np.zeros_like(P); C = np.zeros((n, m)); D[a] += d * (c * wa)[..., None]; D[b] -= d * (c * wb)[..., None]; C[a] += 1; C[b] += 1; P = P + D / np.maximum(C, 1)[..., None] * 1.25
            P[pin] = keep[pin]
        g = ground(P[..., 0], P[..., 2]) + thick; low = P[..., 1] < g; P[..., 1] = np.maximum(P[..., 1], g); P[low] = old[low] * .85 + P[low] * .15; P[..., 1] = np.maximum(P[..., 1], g)
        if tree is not None and t % 2 == 0:
            for i in range(n):
                for j in range(m):
                    if pin[i, j]: continue
                    a, b = Vector(old[i, j]), Vector(P[i, j]); d = b - a; h = tree.ray_cast(a, d.normalized(), d.length + thick) if d.length > 1e-6 else (None,)
                    if h[0] is not None: nn = h[1] if h[1].dot(d) < 0 else -h[1]; P[i, j] = np.array(h[0] + nn * thick) * .5 + np.array(a) * .5
                    else:
                        c, nn, _i, dd = tree.find_nearest(b, thick)
                        if c is not None and dd < thick: o = (b - c); o = o.normalized() if o.length > 1e-6 else nn; P[i, j] = np.array(c + o * thick)
        V = np.clip(P - old, -.07, .07)
    return P


def net(P, size, tint=(.5, .5, .5), wear=.5):
    n, m = P.shape[:2]; q, F = lattice(0, size[0], 0, size[1], n - 1, m - 1); NET.add(P.reshape(-1, 3), F, q, 'net', tint, wear, 1.0)


def tree_of(D): return BVHTree.FromPolygons([tuple(p) for p in D['P']], [tuple(int(k) for k in f) for f in D['F']])


def light(D, tree, ground, rays=72, reach=1.1):
    """-> ao, vis per vertex. Rays that reach the sea bed count only where that patch of bed itself lies open."""
    k = np.arange(rays) + .5; y = 1 - 2 * k / rays; ph = k * 2.399963; dirs = np.c_[np.sqrt(1 - y * y) * np.cos(ph), y, np.sqrt(1 - y * y) * np.sin(ph)]; W0 = np.where(dirs[:, 1] > 0, .35 + .65 * dirs[:, 1], .16 + .1 * (1 + dirs[:, 1])); P, N = D['P'], D['N']; key = np.round(np.c_[P, N * 2], 1 if len(P) > 9e4 else 2); _u, ix, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); ao, vis = np.ones(len(ix)), np.ones(len(ix)); up = Vector((.12, .97, .2)); DV = [Vector(d) for d in dirs]; bed = {}
    for q, i in enumerate(ix):
        c = dirs @ N[i]; ok = np.nonzero(c > .04)[0]; o = Vector(P[i] + N[i] * .025); s = t = a = b = 0.0; g0 = ground(P[i, 0], P[i, 2])
        for r in ok:
            w = c[r]; h = tree.ray_cast(o, DV[r], 34)[3]; t += w * W0[r]; b += w; dy = dirs[r, 1]; hg = (o.y - g0) / -dy if dy < -1e-3 else 1e9; hg = max(hg, 0)
            if h is None or hg < h:
                if hg < 34:
                    pg = o + DV[r] * hg; kk = (round(pg.x * 2), round(pg.z * 2)); e = bed.get(kk)
                    if e is None: e = bed[kk] = 1.0 if tree.ray_cast(Vector((pg.x, pg.y + .1, pg.z)), up, 34)[3] is None else .12
                    s += w * W0[r] * e; h = hg
                else: s += w * W0[r]; h = 99
            else: s += w * W0[r] * .05
            if h < reach: a += w * (1 - h / reach) ** .7
        ao[q] = 1 - a / max(b, 1e-6); vis[q] = s / max(t, 1e-6)
    inv = inv.ravel(); return ao[inv], vis[inv]


UVS = 64.0  # uvs are stored / 64 so they fit 0..1


def to_object(name, D, ao=None, vis=None):
    P, N, U, F = D['P'], D['N'], D['U'], D['F']; me = bpy.data.meshes.new(name); g = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    me.vertices.add(len(P)); me.vertices.foreach_set('co', g(P).astype(np.float32).ravel()); me.loops.add(len(F) * 3); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, len(F) * 3, 3, dtype=np.int32)); me.update(calc_edges=True); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); f = F.ravel()
    U = U + 8 - np.floor(U.min(0) / 8) * 8 - 8; assert U.min() >= 0 and U.max() < UVS, (name, U.min(0), U.max(0)); U = U / UVS; U[:, 1] = 1 - U[:, 1]  # the exporter flips v
    me.uv_layers.new(name='uv').data.foreach_set('uv', U[f].astype(np.float32).ravel()); m = len(P); ao = np.ones(m) if ao is None else ao; vis = np.ones(m) if vis is None else vis
    grow = np.clip(D['G'] * vis * (.45 + .55 * sm(-.2, .8, N[:, 1])) * (.55 + .9 * fbm(P, .45, 6)), 0, 1)
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[np.sqrt(np.clip(D['T'], 0, 1)), (D['L'] + .5) / 8].astype(np.float32).ravel()); me.color_attributes.active_color = ca
    d = me.attributes.new('_DAT', 'FLOAT_COLOR', 'POINT'); d.data.foreach_set('color', np.clip(np.c_[ao, vis, D['W'], grow], 0, 1).astype(np.float32).ravel()); me.normals_split_custom_set_from_vertices(g(N).astype(np.float32)); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def bed(cx, cz, half=40, step=1.0):
    """The game's own sea bed round a place, straight from terrain.js -> f(x, z) relative to the height at (cx, cz)."""
    import subprocess, json
    n = int(half * 2 / step) + 1; js = f"import {{ height as h }} from './src/world/terrain.js'; const o = []; for (let j = 0; j < {n}; j++) for (let i = 0; i < {n}; i++) o.push(+h({cx - half} + i * {step}, {cz - half} + j * {step}).toFixed(3)); console.log(JSON.stringify(o))"
    H = np.array(json.loads(subprocess.run(['node', '--input-type=module', '-e', js], cwd=lib.ROOT, capture_output=True, text=True, check=True).stdout)).reshape(n, n); H0 = H[n // 2, n // 2]; H = H - H0
    def f(x, z):
        u, v = np.clip((np.asarray(x, float) + half) / step, 0, n - 1.001), np.clip((np.asarray(z, float) + half) / step, 0, n - 1.001); i, j = np.floor(u).astype(int), np.floor(v).astype(int); a, b = u - i, v - j; return (H[j, i] * (1 - a) + H[j, i + 1] * a) * (1 - b) + (H[j + 1, i] * (1 - a) + H[j + 1, i + 1] * a) * b
    f.y0 = float(H0); return f


def preview(path, views, res=(960, 540), spp=14):
    """Quick Cycles stills with the real tiles. views: [(eye, look, fov)] in game space."""
    sc = bpy.context.scene; g = lambda q: Vector((q[0], -q[2], q[1])); D = os.path.join(lib.OUT, 'wreck'); mats = {}
    def material(kind):
        m = bpy.data.materials.new(kind); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .8; new = lambda t, **k: [n := nt.nodes.new('ShaderNode' + t), [setattr(n, a, v) for a, v in k.items()]][0]; lk = nt.links.new
        ca = new('VertexColor', layer_name='Color'); da = new('VertexColor', layer_name='_DAT'); sq = new('Gamma'); sq.inputs[1].default_value = 2; lk(ca.outputs[0], sq.inputs[0]); sep = new('SeparateColor'); lk(da.outputs[0], sep.inputs[0]); uv = new('UVMap', uv_map='uv'); mp = new('Mapping'); s = UVS / (1 if kind == 'net' else 2); mp.inputs[3].default_value = (s, s, 1); lk(uv.outputs[0], mp.inputs[0])
        def tile(n, suf): i = new('TexImage'); i.image = bpy.data.images.load(os.path.join(D, f'{n}_{suf}.png'), check_existing=True); i.image.colorspace_settings.name = 'sRGB' if suf == 'c' else 'Non-Color'; lk(mp.outputs[0], i.inputs[0]); return i.outputs[0]
        def mix(f, a, c, mode='MIX'): n = new('Mix', data_type='RGBA', blend_type=mode); lk(f, n.inputs[0]) if not isinstance(f, float) else setattr(n.inputs[0], 'default_value', f); lk(a, n.inputs[6]); lk(c, n.inputs[7]); return n.outputs[2]
        col = tile(kind, 'c')
        if kind == 'paint': th = new('SeparateColor'); lk(tile('paint', 'n'), th.inputs[0]); gt = new('Math', operation='GREATER_THAN'); lk(th.outputs[2], gt.inputs[0]); lk(sep.outputs[2], gt.inputs[1]); col = mix(gt.outputs[0], tile('rust', 'c'), mix(1.0, col, sq.outputs[0], 'MULTIPLY'))
        lk(col, b.inputs['Base Color'])
        if kind == 'net': t = new('SeparateColor'); lk(tile('net', 'n'), t.inputs[0]); lk(t.outputs[2], b.inputs['Alpha'])
        return m
    for o in sc.objects:
        if o.type != 'MESH' or o.hide_render or o.data.materials: continue
        L = np.empty(len(o.data.vertices) * 4, np.float32); o.data.color_attributes['Color'].data.foreach_get('color', L); L = np.floor(L[3::4] * 8).astype(int); v = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', v); pl = L[v[::3]]
        for l in LAYERS:
            if l not in mats: mats[l] = material(l)
            o.data.materials.append(mats[l])
        o.data.polygons.foreach_set('material_index', pl.astype(np.int32))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.sensor_fit = 'VERTICAL'; cam.data.clip_start = .05; sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4; sun.data.angle = .05; sc.collection.objects.link(sun); sun.rotation_euler = g((-.56, -.71, -.43)).to_track_quat('-Z', 'Y').to_euler()
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.45, .6, .68, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7; sc.world = w; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4; sc.render.resolution_x, sc.render.resolution_y = res
    for i, (e, l, fov) in enumerate(views): e, l = g(e), g(l); cam.location = e; cam.rotation_euler = (l - e).to_track_quat('-Z', 'Y').to_euler(); cam.data.angle = math.radians(fov); sc.render.filepath = f'{path}-{i}.png'; bpy.ops.render.render(write_still=True)
    for o in (cam, sun): bpy.data.objects.remove(o)


def rib(P, A, w, h, layer='rust', tint='bare', wear=.75, grow=1.0, sides=(1, 1, 1, 1)):
    """Rectangular section swept along P; A points away from what it is fixed to, h high along A, w wide."""
    P = np.asarray(P, float); A = unit(np.broadcast_to(np.asarray(A, float), P.shape)); T = unit(np.gradient(P, axis=0)); W = unit(np.cross(T, A)) * w / 2; H = A * h; d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; n = len(P); q = np.arange(n - 1); c = [P - W, P - W + H, P + W + H, P + W]
    for k in range(4):
        if not sides[k]: continue
        a, b = c[k], c[(k + 1) % 4]; l = h if k in (0, 2) else w; M.add(np.concatenate([a, b]), np.r_[np.c_[q, q + n + 1, q + n], np.c_[q, q + 1, q + n + 1]][:, ::-1], np.c_[np.r_[d, d], np.r_[np.zeros(n), np.full(n, l)]], layer, tint, wear, grow)
    for e, s in ((0, 1), (n - 1, -1)):
        if any(sides): M.add(np.array([x[e] for x in c]), [(0, 1, 2), (0, 2, 3)][:: 1] if s > 0 else [(0, 2, 1), (0, 3, 2)], [(0, 0), (h, 0), (h, w), (0, w)], layer, tint, wear, grow)


def ring(c, r, t, R=None, n=20, m=8, **k): a = np.linspace(0, 2 * math.pi, max(8, round(n / STEP[Q])) + 1); R = np.eye(3) if R is None else R; tube(np.stack([np.cos(a) * r, np.zeros_like(a), np.sin(a) * r], 1) @ R.T + np.array(c, float), t, m, cap=False, up=R @ A3(0, 1, 0), **k)


def text(s, height, place, font='/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', **k):
    """Letters as a thin skin. place(x, y) -> points, x and y in metres from the lower left corner."""
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = s; cu.font = bpy.data.fonts.load(font, check_existing=True); cu.size = height; cu.resolution_u = 1; cu.offset = height * .012; o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); me = o.to_mesh(); me.calc_loop_triangles()
    P = np.array([v.co[:2] for v in me.vertices]); F = np.array([t.vertices[:] for t in me.loop_triangles]); P = P - P.min(0); V, N = place(P[:, 0], P[:, 1]); f = np.cross(V[F[0, 1]] - V[F[0, 0]], V[F[0, 2]] - V[F[0, 0]])
    if f @ N[F[0, 0]] < 0: F = F[:, ::-1]
    M.add(V, F, P + 3, 'paint', k.get('tint', 'white'), k.get('wear', .4), .3, N); o.to_mesh_clear(); bpy.data.objects.remove(o); return P.max(0)
