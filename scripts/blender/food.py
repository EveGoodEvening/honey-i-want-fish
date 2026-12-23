"""Cooked food for the galley. scripts/blender/run.sh food [preview [bake]] [only=d1,d3] [fast]

Dishes are empties d1..d6 (y = 0 is the table), their finishing touches g1..g6; children share meshes, so repeats cost nothing.
Materials: `food` = one baked atlas, `steak` = the biggest one (painted by steaktex.py), `bits` / `ice` = vertex colours only (strands, crumbs, rice, noodles).
The two fish keep the scanned shape of the game's own bream and grouper (CC BY, credited): cut, sunk and re-coloured here. Input: the
game GLBs unpacked by scripts/assets/unpack.mjs. Everything else is modelled from scratch.
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from galleylib import *
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
import steaktex

PREVIEW = 'preview' in A; FAST = 'fast' in A; ONLY = next((a[5:].split(',') for a in A if a.startswith('only=')), None); want = lambda k: ONLY is None or k in ONLY
DISH = {}; ATLAS = []; clamp = lambda x, a=0.0, b=1.0: np.minimum(np.maximum(x, a), b); ss = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(clamp((x - a) / (b - a)))
MIRROR = []
def mirror(o, name):
    """Left hand of a right-handed thing. Shares its UVs; remade from the baked mesh at the end."""
    q = bpy.data.objects.new(name, flip(o.data, name)); sc.collection.objects.link(q); MIRROR.append((o.data, q.data)); return q
def flip(me, name): m = me.copy(); m.name = name; m.transform(Matrix.Diagonal((1, -1, 1, 1))); m.flip_normals(); return m
def lerp(a, b, t): return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * np.asarray(t, float)[..., None]


def group(k):
    if k not in DISH: e = bpy.data.objects.new(k, None); sc.collection.objects.link(e); DISH[k] = e
    return DISH[k]
def place(o, k, at=(0, 0, 0), rot=(0, 0, 0), scale=1.0, copy=False):
    """Put o into dish k. copy: another node on the same mesh."""
    if copy: q = bpy.data.objects.new(o.name, o.data); sc.collection.objects.link(q); o = q
    R_ = Euler(rot).to_matrix().to_4x4(); C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); s = scale if hasattr(scale, '__len__') else (scale,) * 3; o.matrix_world = C @ Matrix.Translation(at) @ R_ @ Matrix.Diagonal((*s, 1)) @ C.inverted(); o.parent = group(k); return o


# ---------------------------------------------------------------- vertex-coloured small stuff
def bitsmat(name, rough):
    g = G(name); g.done(g.attr('c')[0], rough); return g.m
bitsmat('bits', 0.34); bitsmat('ice', 0.12)
def bits(name, parts, mat='bits', angle=100): # 100: thin strands stay smooth, a third of the vertices to download
    """parts [(verts, faces, colour or per-vertex colours)] -> one mesh with a colour attribute."""
    o = merge(name, [(v, f) for v, f, _ in parts], mat, angle=angle, fix=False); col = np.vstack([np.broadcast_to(np.asarray(c, float), (len(v), 3)) for v, _, c in parts]); a = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.hstack([clamp(col), np.ones((len(col), 1))]).ravel()); o.data.color_attributes.active_color = a; o.data.color_attributes.render_color_index = 0; o['bits'] = 1; return o
def xf(part, at=(0, 0, 0), rot=(0, 0, 0), s=1.0): v, f, c = part; return np.array(v, float) * s @ np.array(Euler(rot).to_matrix()).T + np.array(at), f, c
def lump(size, n=1, jit=0.25):
    """Crumb. n = 1: pushed-about octahedron, n = 2: rounder, for pieces large enough to be looked at."""
    if n > 1:
        g = (1 + 5 ** 0.5) / 2; v = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]) / 1.9; f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        m = {}; v = [q for q in v]; F = []
        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in m: q = (v[a] + v[b]) / 2; v.append(q / np.linalg.norm(q)); m[k] = len(v) - 1
            return m[k]
        for a, b, c in f: x, y, z = mid(a, b), mid(b, c), mid(c, a); F += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        return np.array(v) * rng.uniform(1 - jit, 1 + jit, (len(v), 1)) * size * 0.5, F
    v = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float) * rng.uniform(1 - jit, 1 + jit, (6, 3)) * size * 0.5; return v, [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
def torus(R_, r, n=8, k=4, flat=1.6): t = np.linspace(0, 2 * math.pi, n + 1)[:-1]; return sweep(np.stack([np.cos(t) * R_, 0 * t, np.sin(t) * R_ * rng.uniform(0.75, 1)], 1), r, n=n, k=k, flat=flat, smooth=False, loop=True, caps=False)


class Heights:
    """Highest surface of some objects on a 2 mm grid; strands and crumbs settle on it and raise it."""
    def __init__(s, obs, hx, hz, base=0.0, cell=0.002):
        bpy.context.view_layer.update(); V, F, o = [], [], 0
        for q in obs: M_ = q.matrix_world; V += [M_ @ v.co for v in q.data.vertices]; F += [tuple(i + o for i in f.vertices) for f in q.data.polygons]; o = len(V)
        T = BVHTree.FromPolygons(V, F) if V else None; s.hx, s.hz, s.c = hx, hz, cell; s.nx, s.nz = int(2 * hx / cell), int(2 * hz / cell); s.h = np.full((s.nx, s.nz), base); s.base = base
        if T:
            for i in range(s.nx):
                for j in range(s.nz):
                    r = T.ray_cast(p(-hx + (i + .5) * cell, 1.0, -hz + (j + .5) * cell), Vector((0, 0, -1)))
                    if r[0] is not None: s.h[i, j] = max(base, r[0].z)
        for op in (np.minimum, np.maximum): # opening: a fin standing on edge is no shelf for a strand to climb
            for _ in range(int(0.007 / cell)): q = np.pad(s.h, 1, mode='edge'); s.h = op.reduce([q[1:-1, 1:-1], q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]])
    def ix(s, x, z): return np.clip(((np.asarray(x) + s.hx) / s.c).astype(int), 0, s.nx - 1), np.clip(((np.asarray(z) + s.hz) / s.c).astype(int), 0, s.nz - 1)
    def at(s, x, z): return s.h[s.ix(x, z)]
    def raise_(s, x, z, y): i, j = s.ix(x, z); np.maximum.at(s.h, (i, j), y)
def strand(H, x, z, r, stiff=6, spring=0.0, pack=0.5):
    """Lays a planar curve on H: follows it like a limp thing of radius r, then becomes part of it."""
    y = H.at(x, z) + r
    for _ in range(stiff): m = y.copy(); m[1:-1] = (y[:-2] + 2 * y[1:-1] + y[2:]) / 4; y = np.maximum(m, H.at(x, z) + r * 0.6)
    t = np.linspace(-1, 1, len(x)); y = y + spring * np.abs(t) ** 3; q = H.at(x, z); H.raise_(x, z, q + np.minimum(y + r - q, 0.006) * pack); return np.stack([x, y, z], 1)
def curl(c, a, L, k0, k1, n=12):
    """Planar curve through c, heading a, curvature running from k0 to k1."""
    s = np.linspace(-0.5, 0.5, n) * L; th = a + np.cumsum(np.linspace(k0, k1, n)) * L / n; x, z = np.cumsum(np.cos(th)) * L / n, np.cumsum(np.sin(th)) * L / n; return c[0] + x - x.mean(), c[1] + z - z.mean()
WHITE, GREEN, DEEP = (0.74, 0.78, 0.55), (0.20, 0.42, 0.055), (0.055, 0.19, 0.022)
def nest(H, n, cx, cz, sx, sz, kinds, clear=None):
    """Shredded spring onion, chilli and ginger in a loose heap. kinds: weights for (green, white, chilli, ginger)."""
    P = []; w = np.array(kinds, float); w /= w.sum()
    for i in range(n):
        k = rng.choice(4, p=w); x0, z0 = cx + rng.normal(0, 0.42) * sx, cz + rng.normal(0, 0.42) * sz; a = rng.uniform(0, 6.28); L = rng.uniform(0.045, 0.075) if k < 2 else rng.uniform(0.028, 0.045) if k == 2 else rng.uniform(0.022, 0.036); c0, c1 = rng.choice((-1, 1)) * np.array((rng.uniform(15, 60), rng.uniform(45, 130))) if k < 2 else (rng.uniform(-22, 22),) * 2; x, z = curl((x0, z0), a, L, c0, c1, 11 if k < 2 else 5); r = (0.00085, 0.0009, 0.0010, 0.00075)[k]; q = strand(H, x, z, r, 7, rng.uniform(0, 0.010) if k < 2 else 0.001); t = np.linspace(0, 1, len(x))
        v, f = sweep(q, r * 1.25, k=4, flat=0.6, smooth=False); j = np.repeat(t, 4)
        if k == 0: c = lerp(lerp(GREEN, DEEP, j), WHITE, clamp(1 - j * rng.uniform(1.6, 5)) ** 2)
        elif k == 1: c = lerp(WHITE, (0.45, 0.60, 0.20), clamp(j * 1.2 - 0.3))
        elif k == 2: c = lerp((0.62, 0.018, 0.010), (0.45, 0.012, 0.008), rng.uniform(0, 1, len(j)))
        else: c = lerp((0.80, 0.62, 0.24), (0.86, 0.74, 0.42), j)
        P.append((v, f, c * rng.uniform(0.8, 1.12)))
    return P
def scatter(H, n, spot, size, cols, pack=0.6, kind='lump', sink=0.25):
    P = []
    for _ in range(n):
        x, z = spot(); y = float(H.at(x, z)); s = size * rng.uniform(0.6, 1.35); c = np.array(cols[rng.integers(len(cols))]) * rng.uniform(0.82, 1.15)
        if kind == 'ring': v, f = torus(s, s * 0.30, flat=1.5); P.append(xf((v, f, c), (x, y + s * 0.35, z), rng.uniform(-0.5, 0.5, 3))); H.raise_(x, z, y + s * 0.4 * pack)
        else: v, f = lump(s); P.append(xf((v, f, c), (x, y + s * (0.5 - sink), z), rng.uniform(0, 6.28, 3))); H.raise_(x, z, y + s * pack)
    return P
def leaf(L, w, col, lobes=0, n=7, bend=0.3):
    """Small flat leaf along +x, creased; lobes > 0 gives the coriander outline."""
    t = np.linspace(0, 1, n); hw = w * np.sin(np.pi * t ** 0.8) * (1 + 0.55 * np.abs(np.sin(t * math.pi * lobes)) if lobes else 1); y = L * bend * (t - t * t * 1.6); v = np.vstack([np.stack([t * L, y + hw * 0.25, -hw], 1), np.stack([t * L, y, 0 * t], 1), np.stack([t * L, y + hw * 0.25, hw], 1)]); f = [(i + n * j, i + 1 + n * j, i + 1 + n * (j + 1), i + n * (j + 1)) for i in range(n - 1) for j in range(2)]; return v, f, lerp(np.array(col) * 0.7, np.array(col) * 1.15, np.concatenate([t * 0 + 1, t * 0, t * 0 + 1]))
def sprig(H, x, z, a, s=1.0):
    """Coriander: a stalk with three trilobed leaves."""
    P = []; th = a; y = float(H.at(x, z)) + 0.002; tip = np.array((x + math.cos(th) * 0.022 * s, y + 0.006 * s, z + math.sin(th) * 0.022 * s)); v, f = sweep([(x, y, z), (x + math.cos(th) * 0.012 * s, y + 0.004 * s, z + math.sin(th) * 0.012 * s), tip], 0.0006 * s, n=5, k=4); P.append((v, f, (0.24, 0.40, 0.09)))
    for b in (-0.95, 0, 0.95):
        for e in (-0.55, 0, 0.55): P.append(xf(leaf(0.0125 * s * (1 if e == 0 else 0.8), 0.0036 * s, (0.075, 0.24, 0.026), 2), tip + (math.cos(th + b) * 0.004 * s, 0.001, math.sin(th + b) * 0.004 * s), (rng.uniform(-0.3, 0.3), -(th + b + e), rng.uniform(0, 0.3))))
    return P


def pool(rx, rz, y, col, edge, seed=0, h=0.0011):
    """Thin sauce with a wandering, darker rim, lying in the well of a plate."""
    def F(u, v): a = u * 2 * math.pi; w = 1 + 0.10 * np.sin(a * 3 + seed) + 0.07 * np.sin(a * 5 + seed * 2.1) + 0.04 * np.sin(a * 11 + seed); return np.stack([np.cos(a) * rx * w * v, y + h * (1 - v ** 6), np.sin(a) * rz * w * v], 1), lerp(col, edge, ss(v, .35, 1.0) * (0.75 + 0.25 * np.sin(a * 7 + seed)))
    v, f, c = grid(F, 49, 8); return v, f, c


# ---------------------------------------------------------------- whole fish
def trimmed(B, y, side, n=9):
    """Least squares that lets go of what stands above the surface (fins): weights fall for points on that side."""
    w = np.ones(len(y))
    for _ in range(n): c = np.linalg.lstsq(B * w[:, None], y * w, rcond=None)[0]; e = (y - B @ c) * side; w = np.where(e > 0.0006, 0.03, 1.0)
    return c
def groove(cuts, x, z):
    """Knife cuts seen from above: q = 0 on the line, 1 at its lips. Works on arrays; the shader below repeats it."""
    q = np.full(len(x), 9.0); d = np.zeros(len(x))
    for cx, cz, an, l, w in cuts:
        c_, s_ = math.cos(an), math.sin(an); du, dv = (x - cx) * c_ + (z - cz) * s_, -(x - cx) * s_ + (z - cz) * c_; dv = dv + du * du * 3.0; e = clamp(1 - (du / l) ** 2); k = np.where(np.abs(du) < l, np.abs(dv) / (w * np.sqrt(e) + 1e-6), 9.0); d = np.where(k < q, e ** 0.35, d); q = np.minimum(q, k)
    return q, d
def flat_uv(o):
    """Seen from above and from below: two whole islands, so scales and cuts run through unbroken. What lies under a fin goes to small islands of its own."""
    me = o.data; uv = me.uv_layers.new(name='UVMap'); me.uv_layers.active = uv; T_ = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(f.vertices) for f in me.polygons]); rest = []; dens = np.array([1.0] * len(me.polygons)); base = np.empty(len(me.polygons)); me.attributes['dens'].data.foreach_get('value', base)
    for f in me.polygons:
        up = f.normal.z > 0; d = Vector((0, 0, 1 if up else -1)); hit = T_.ray_cast(f.center + d * 3e-4, d)[0]
        if hit is not None and abs(f.normal.z) > 0.05: rest.append(f.index); dens[f.index] = 0.5
        else:
            if not up: dens[f.index] = 0.30
            for l in f.loop_indices: v = me.vertices[me.loops[l].vertex_index].co; uv.data[l].uv = (v.x + (0 if up else 1.0), v.y if up else -v.y)
    me.attributes['dens'].data.foreach_set('value', base * dens); lib.activate(o)
    if rest: me.polygons.foreach_set('select', [False] * len(me.polygons)); me.vertices.foreach_set('select', [False] * len(me.vertices)); me.edges.foreach_set('select', [False] * len(me.edges)); [setattr(me.polygons[i], 'select', True) for i in rest]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003); bpy.ops.object.mode_set(mode='OBJECT')
    print('FLAT', o.name, len(me.polygons), 'hidden', len(rest), flush=True)
c5_ = lambda g, n: g.math('SUBTRACT', n, 0.5)
def fish(name, raw, L, style, eye, cuts, keep):
    """Lies on its right side, head to -x, belly to the diner; y = 0 under it. cuts: [(x, z, angle, half length, half width)]."""
    old = set(sc.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(lib.ROOT, '.assets-raw', 'blender', 'unpacked', raw + '.glb')); new = [o for o in sc.objects if o not in old]; o = next(q for q in new if q.type == 'MESH' and (q.name.startswith('lod0') or (q.parent and q.parent.name.startswith('lod0')))); bpy.context.view_layer.update(); o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix(); img = next(n.image for n in o.active_material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image.colorspace_settings.name == 'sRGB')
    nim = next((n.image for n in o.active_material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image.colorspace_settings.name != 'sRGB'), None)
    for q in new:
        if q is not o: bpy.data.objects.remove(q)
    V = verts(o); ax = int(np.argmax(np.ptp(V, 0))); lat = 0 if ax == 2 else 2; s = (V[:, ax] - V[:, ax].min()) / np.ptp(V[:, ax]); a, b = np.ptp(V[(s > .08) & (s < .14), lat]), np.ptp(V[(s > .86) & (s < .92), lat]); sg = -1 if a > b else 1 # thick end = head
    f = np.zeros(3); f[ax] = sg; u = np.array((0, 1.0, 0)); r = np.cross(f, u); k = L / np.ptp(V[:, ax]); W = np.stack([-(V @ f), -(V @ r), -(V @ u)], 1) * k; W[:, 0] -= (W[:, 0].max() + W[:, 0].min()) / 2; body = np.abs(W[:, 0]) < L * 0.2; W[:, 2] -= (np.percentile(W[body, 2], 3) + np.percentile(W[body, 2], 97)) / 2; put(o, W); o.name = o.data.name = name
    o.data.uv_layers[0].name = 'raw'; m = o.modifiers.new('s', 'SUBSURF'); m.subdivision_type = 'SIMPLE'; m.levels = 2; lib.apply_modifiers(o); W = verts(o); x = W[:, 0] / L
    # where the body ends and fins begin: outline of the part that is thicker than a fin, smooth along the fish
    X_ = np.linspace(-0.40, 0.30, 36); lo_, hi_ = [], []
    for a, b in zip(X_, X_[1:]): q = W[(x >= a) & (x < b)]; t = np.abs(q[:, 1]) > np.percentile(np.abs(q[:, 1]), 97) * 0.30; lo_.append(q[t, 2].min()); hi_.append(q[t, 2].max())
    c_ = (X_[1:] + X_[:-1]) / 2; P_ = lambda x: np.stack([x ** i for i in range(6)], 1); zl, zh = trimmed(P_(c_), np.array(lo_), -1), trimmed(P_(c_), np.array(hi_), 1); xc = np.clip(x, -0.40, 0.30); zl, zh = P_(xc) @ zl, P_(xc) @ zh; on = ss(x, -0.36, -0.28) * (1 - ss(x, 0.24, 0.30)); v = (W[:, 2] - (zl + zh) / 2) / np.maximum((zh - zl) / 2, 1e-4)
    B = lambda x, v: np.stack([(x * 3) ** i * (1 - clamp(v ** 2, 0, 1)) ** p_ for i in range(6) for p_ in (0.5, 1.0)] + [(x * 3) ** i * v * (1 - clamp(v ** 2, 0, 1)) for i in range(3)], 1); inside = (np.abs(v) < 0.93) & (x > -0.36) & (x < 0.30)
    for sd in (1, -1): # flank fins are pressed flat on the skin, on both sides: as cooks do, and nothing stands in the way of the knife
        t = inside & (W[:, 1] * sd > 0.0015); q = trimmed(B(x[t], v[t]), W[t, 1] * sd, 1); fit = B(x, v) @ q; e = W[:, 1] * sd - fit; av = np.abs(v); d = np.maximum(e - 0.0008, 0) * (av < 1) * on * 0.96 * (1 - ss(av, .72, .90)); d = np.maximum(d, (e - 0.0045 - 0.0065 * ss(av, .80, 1.0)) * on); W[:, 1] -= sd * np.maximum(d, 0); fit1 = fit if sd == 1 else fit1
    over = np.maximum(W[:, 2] - zh - 0.004, 0) * on; W[:, 2] -= over * 0.52; W[:, 1] *= 1 - 0.5 * ss(over, 0, 0.01) # belly fins trimmed short
    # the cuts: skin parts, the opening sinks, its lips curl up a little
    q, d = groove(cuts, W[:, 0], W[:, 2]); top = ss(W[:, 1] - (fit1 - 0.006), 0, 0.003) * inside; w = cuts[0][4]; W[:, 1] -= top * d * (1 - ss(q, 0.0, 1.0)) * w * (0.95 if style == 'steam' else 0.62); W[:, 1] += top * d * np.exp(-((q - 1.22) / 0.26) ** 2) * w * (0.22 if style == 'steam' else 0.18)
    lo = np.percentile(W[:, 1], 2); W[:, 1] = np.maximum(W[:, 1], lo + (W[:, 1] - lo) * 0.10) - lo; tail = ss(W[:, 0], L * 0.28, L * 0.5); W[:, 1] = W[:, 1] * (1 - (0.68 if style == 'steam' else 0.15) * ss(W[:, 0], L * 0.27, L * 0.35)) + tail ** 2 * L * 0.022; put(o, W) # a fin is a sheet, not a paddle; print('FISH', name, 'head', sg, 'size', np.ptp(W, 0).round(3), 'outline', zl.min().round(3), zh.max().round(3), flush=True)
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = keep / tris(o); lib.apply_modifiers(o); o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); at = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', verts(o).ravel()) # rest position: the pattern must not slide when the fish is laid on the plate
    g = G('skin_' + name); RP = g.attr('UVc')[1]
    def pos(sc_, loc=(0, 0, 0)): q = g.n('Mapping'); g.l(RP, q.inputs[0]); q.inputs[1].default_value = loc; q.inputs[3].default_value = sc_; return q.outputs[0]
    uv = g.n('UVMap', uv_map='raw'); t = g.n('TexImage', image=img); g.l(uv.outputs[0], t.inputs[0]); T = t.outputs[0]; X = g.xyz(RP); lum = g.n('RGBToBW'); g.l(T, lum.inputs[0]); lum = lum.outputs[0]; n1 = g.noise(pos((26, 26, 26)), 1, 5, 0.62); n2 = g.noise(pos((210, 210, 210)), 1, 4, 0.6); mask = 0.0; rim = 0.0; deep = 0.0; shade = 0.0
    for x, z, an, l, w in cuts:
        c_, s_ = math.cos(an), math.sin(an); dx, dz = g.math('SUBTRACT', X[0], x), g.math('SUBTRACT', X[2], z); du = g.add(g.mul(dx, c_), g.mul(dz, s_)); dv = g.add(g.add(g.mul(dx, -s_), g.mul(dz, c_)), g.mul(du, du, 3.0)); e = g.math('SQRT', g.math('MAXIMUM', g.math('SUBTRACT', 1.0, g.math('POWER', g.math('ABSOLUTE', g.math('DIVIDE', du, l)), 2.0)), 0.0)); q = g.math('DIVIDE', g.math('ABSOLUTE', dv), g.add(g.mul(e, w), 1e-5)); q = g.add(q, g.mul(g.math('SUBTRACT', n2, 0.5), 0.22)); mask = g.math('MAXIMUM', mask, g.step(q, 1.08, 0.98)); deep = g.math('MAXIMUM', deep, g.step(q, 0.42, 0.0)); shade = g.math('MAXIMUM', shade, g.mul(g.step(q, 1.0, 0.9), g.step(dv, 0.0007, -0.0004))); rim = g.math('MAXIMUM', rim, g.mul(g.step(q, 1.42, 1.08), g.step(q, 0.90, 1.04)))
    ups = g.step(g.xyz(g.n('NewGeometry').outputs['Normal'])[2], -0.2, 0.1); mask = g.mul(mask, ups); rim = g.mul(rim, ups); deep = g.mul(deep, ups)
    flake = g.math('SINE', g.add(g.mul(X[0], 1500.0), g.add(g.mul(X[2], 700.0), g.add(g.mul(n1, 30.0), g.mul(n2, 7.0))))); fl = g.step(flake, -1.0, 0.7)
    if style == 'steam':
        back = g.step(g.add(X[2], g.mul(g.math('SUBTRACT', n1, 0.5), 0.030)), 0.020, -0.032); base = g.mix(1.0, T, (1.45, 0.72, 0.56), 'MULTIPLY'); c = g.mix(0.45, base, (0.66, 0.155, 0.095)); c = g.mix(g.mul(back, 0.82), c, (0.56, 0.050, 0.030)); c = g.mix(g.mul(g.step(X[2], 0.012, 0.042), 0.45), c, (0.72, 0.38, 0.27)); c = g.mix(g.step(n2, 0.58, 0.72, 0, 0.35), c, (0.55, 0.10, 0.06))
        flesh = g.mix(fl, (1.0, 0.85, 0.72), (1.0, 0.97, 0.91)); flesh = g.mix(g.mul(shade, 0.60), flesh, (0.74, 0.50, 0.36)); flesh = g.mix(g.mul(deep, 0.60), flesh, (0.62, 0.34, 0.21)); soy = g.step(g.noise(pos((17, 17, 17), (4, 4, 4)), 1, 4), 0.50, 0.72); c = g.mix(g.mul(soy, 0.28), c, (0.42, 0.13, 0.04)); rough = 0.46
        # scales in staggered rows, faint on the back of the head, none on fins and snout; a dark gill edge, a sunken ring round the eye, dry thin fins
        row = g.math('DIVIDE', X[2], 0.0040); sc_ = g.voro(g.vec(g.add(g.math('DIVIDE', X[0], 0.0046), g.mul(row, 0.5)), row, 0.0), 1.0, 'F1', 0.16)[0]; body_ = g.mul(g.step(X[0], -0.062, -0.040), g.step(X[0], 0.086, 0.070)); scale_ = g.mul(g.step(sc_, 0.62, 0.10), body_); c = g.mix(g.mul(g.step(sc_, 0.40, 0.62), body_, 0.34), c, (0.50, 0.15, 0.09)); c = g.mix(g.mul(scale_, 0.20), c, (0.80, 0.46, 0.34))
        gx, gz = g.add(X[0], 0.098), g.add(X[2], 0.004); gr = g.math('SQRT', g.add(g.mul(gx, gx), g.mul(gz, gz))); gill = g.mul(g.step(g.math('ABSOLUTE', g.math('SUBTRACT', gr, g.add(0.0475, g.mul(n1, 0.006)))), 0.0026, 0.0006), g.step(g.math('ABSOLUTE', gz), 0.034, 0.020), g.step(gx, 0.0, 0.02)); c = g.mix(g.mul(gill, 0.75), c, (0.23, 0.040, 0.025))
        ox, oz = g.math('SUBTRACT', X[0], eye[0]), g.math('SUBTRACT', X[2], eye[1]); er_ = g.math('SQRT', g.add(g.mul(ox, ox), g.mul(oz, oz))); c = g.mix(g.mul(g.step(er_, eye[2] * 1.75, eye[2] * 0.95), 0.8), c, (0.30, 0.085, 0.055))
        fin = g.step(g.add(X[0], g.mul(c5_(g, n1), 0.02)), 0.080, 0.094); ray = g.math('SINE', g.mul(g.math('ARCTAN2', X[2], g.math('SUBTRACT', X[0], 0.060)), 70.0)); fc = g.mix(g.step(ray, -0.4, 0.8), (0.50, 0.205, 0.145), (0.74, 0.44, 0.34)); fc = g.mix(g.step(X[0], 0.104, 0.126), fc, (0.80, 0.56, 0.45)); c = g.mix(g.mul(fin, 0.85), c, fc); hs = g.add(g.mul(scale_, 0.95), g.add(g.mul(gill, -1.0), g.mul(fin, ray, 0.30)))
    else:
        tone = g.add(g.mul(n1, 0.75), g.mul(lum, 1.1)); c = g.mix(g.step(tone, 0.25, 0.85), (0.060, 0.014, 0.004), (0.47, 0.150, 0.028)); c = g.mix(g.step(n2, 0.60, 0.74, 0, 0.6), c, (0.030, 0.008, 0.003)); c = g.mix(g.mul(g.step(n1, 0.55, 0.75), 0.5), c, (0.62, 0.24, 0.045)); flesh = g.mix(fl, (0.58, 0.29, 0.085), (0.88, 0.64, 0.35)); flesh = g.mix(g.mul(deep, 0.75), flesh, (0.26, 0.075, 0.015)); rough = 0.15; hs = 0.0
    c = g.mix(g.mul(rim, 0.65), c, (0.52, 0.13, 0.07) if style == 'steam' else (0.045, 0.012, 0.004)); c = g.dark(c, 0.012, 0.3); c = g.mix(mask, c, flesh); nm = None
    if nim: tn = g.n('TexImage', image=nim); g.l(uv.outputs[0], tn.inputs[0]); q = g.n('NormalMap', uv_map='raw'); q.inputs[0].default_value = 1.0 if style == 'steam' else 1.1; g.l(tn.outputs[0], q.inputs[1]); nm = q.outputs[0]
    h = g.add(g.add(g.mul(fl, mask, 0.9 if style == 'steam' else 0.45), g.mul(g.mul(hs, g.inv(mask)), 0.8) if style == 'steam' else 0.0), g.mul(n2, 0.35 if style == 'steam' else 0.9)); g.done(c, g.add(rough, g.add(g.mul(mask, 0.14), g.mul(n2, 0.14))), 0, g.bump(h, 0.0011, 0.7, nm)); o.data.materials.clear(); o.data.materials.append(g.m)
    bpy.context.view_layer.update(); T_ = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); ex, ez, er = eye; hit = T_.ray_cast(p(ex, 0.5, ez), Vector((0, 0, -1))); y = hit[0].z if hit[0] else 0.02 # a cooked eye is white and stands out
    if 'eyew' not in M: g = G('eyew'); X = g.xyz(g.pos()); g.done(g.mix(g.step(g.noise(g.pos((300, 300, 300)), 1, 2), 0.35, 0.65), (0.66, 0.60, 0.50), (0.84, 0.81, 0.74)), 0.16)
    e = lathe('eye', [(er * math.cos(t), er * 0.52 * math.sin(t)) for t in np.linspace(-0.3, math.pi / 2 - 0.12, 6)] + [(0, er * 0.52)], 'eyew', (ex, y - er * 0.10, ez), 18); o['w'] = 1.0; e['w'] = 1.0; e.data.uv_layers.new(name='raw'); o = join(name, [o, e]); flat_uv(o); o['fish'] = 1; ATLAS.append(o); return o

# ---------------------------------------------------------------- materials for the atlas
def crust(name, cols, rough=0.3, bump=0.0008, scale=60, wet=0.0):
    """Colour attribute `c` broken up by noise: shells, meat, sauce."""
    g = G(name); a = g.attr('c')[0]; n = g.noise(g.pos((scale,) * 3), 1, 6, 0.62); f = g.noise(g.pos((scale * 9,) * 3), 1, 3, 0.6); c = g.mix(1.0, a, g.mix(g.step(n, 0.3, 0.7), cols[0], cols[1]), 'MULTIPLY'); c = g.mix(g.step(f, 0.60, 0.70, 0, 0.5), c, cols[2]); c = g.dark(c, 0.008, 0.5); return g.done(c, g.add(rough, g.mul(f, 0.15)), 0, g.bump(g.add(n, g.mul(f, 0.6)), bump, 0.8))
def tinted(o, C): a = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.hstack([clamp(C), np.ones((len(C), 1))]).ravel()); return o
def grid(F, nu, nv):
    """F(u, v) arrays -> points, colours. Returns verts, faces, colours."""
    U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); P, C = F(U.ravel(), V.ravel()); return P, [(j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1) for j in range(nv - 1) for i in range(nu - 1)], C


def lobster():
    """One half of a spiny lobster, cut face up, head to -x: hollow head with roe and gills, a row of swelling tail segments, jointed legs, whips."""
    crust('shell', ((0.60, 0.45, 0.42), (1.15, 1.0, 0.9), (0.80, 0.20, 0.07)), 0.16, 0.0012, 70); crust('meat', ((0.90, 0.86, 0.80), (1.06, 1.05, 1.02), (0.90, 0.70, 0.46)), 0.15, 0.0009, 80); L = 0.158; X = [0, .05, .12, .22, .34, .44, .49, .53, .60, .72, .84, .94, 1.0]; N = 6
    back = lambda u: np.interp(u, X, [.005, .014, .024, .032, .034, .033, .029, .027, .028, .027, .024, .018, .012]); belly = lambda u: np.interp(u, X, [.003, .011, .018, .022, .023, .021, .016, .013, .013, .013, .012, .010, .008]); dep = lambda u: np.interp(u, X, [.005, .014, .024, .031, .033, .030, .026, .023, .024, .022, .019, .014, .008])
    seg = lambda u: np.where(u > .5, (u - .5) / .5 * N % 1, 0.0); tail = lambda u: ss(u, .485, .505)
    def shell(u, v):
        t = (v * 2 - 1) * 1.56; b, e, d = back(u), belly(u), dep(u); c, h = (e - b) / 2, (e + b) / 2; q = seg(u); lap = np.where(u > .5, 0.17 * q ** 2.2 - 0.05, 0.03 * np.sin(u * 60) + 0.05 * ss(u, .42, .485)); k = 1 + lap; spine = np.where(u < .47, 0.0016 * clamp(np.sin(u * 95) * np.sin(t * 9 + np.floor(u * 15) * 1.7) - 0.35) * 2.5, 0)
        P = np.stack([-0.5 * L + u * L, 0.0040 - np.cos(t) * (d * k + spine) + 0.0045 * (1 - np.abs(np.cos(t))), c + np.sin(t) * (h * k + spine)], 1); C = lerp((0.58, 0.032, 0.012), (0.88, 0.15, 0.03), ss(q, .35, 1.0) * (u > .5) + 0.30 * (np.sin(u * 31) > .4) * (u < .5)); C = lerp(C, (0.93, 0.55, 0.26), (u > .5) * ss(np.abs(np.sin(t * 2.0 + 0.6)), .93, 1.0) * 0.5); return P, lerp(C, (0.90, 0.40, 0.18), ss(np.abs(np.sin(t)), .94, 1.0) * 0.6)
    def meat(u, v): # tail: each segment a cushion of its own, split off the shell on the back side
        u = .485 + u * .50; w = v * 2 - 1; q = seg(u); b, e = back(u) * 0.90, belly(u) * 0.88; z = -b + (b + e) * v; bulge = np.sin(clamp(q, .02, .98) * math.pi) ** 0.45; ends = ss(u, .485, .53) * (1 - ss(u, .95, .985) * 0.5); y = (1 - np.abs(w) ** 3.2) * (0.0035 + 0.0062 * bulge) * ends + 0.0012 * np.sin(w * 7 + np.floor((u - .5) * 12) * 2.1) * ends - 0.0034 * np.exp(-((w - .30) / .06) ** 2) * ends - 0.0045 * ss(np.abs(w), .86, 1.0) - 0.0060 * (1 - ends) + rng.normal(0, 0.00016, len(u)); P = np.stack([-0.5 * L + u * L, y, z], 1)
        C = lerp((0.93, 0.82, 0.62), (0.97, 0.92, 0.80), bulge); C = lerp(C, (0.90, 0.34, 0.13), ss(np.abs(w), .70, .97) * 0.85); C = lerp(C, (0.93, 0.56, 0.32), ss(np.sin(u * 160 + np.sin(w * 5) * 2.0), .5, 1.0) * 0.35); return P, lerp(C, (0.62, 0.36, 0.18), (1 - bulge) ** 2 * 0.7)
    def head(u, v): # sunken: orange roe in the middle, pale gills combed along the shell
        u = .02 + u * .475; w = v * 2 - 1; b, e = back(u) * 0.91, belly(u) * 0.89; z = -b + (b + e) * v; f = ss(u, 0, .10) * (1 - ss(u, .47, .495)); gill = ss(np.abs(w), .52, .66) * ss(u, .13, .20); comb = 0.5 + 0.5 * np.sin(u * 330); y = -0.0062 * f * (1 - w ** 6) + (0.0042 * np.sin(u * 58 + w * 3) * np.sin(w * 6 + u * 17) + 0.0022 * np.sin(u * 131) * np.cos(w * 13)) * f * (1 - gill) + gill * comb * 0.0026 + 0.001; P = np.stack([-0.5 * L + u * L, y, z], 1); roe = lerp((0.74, 0.24, 0.025), (0.50, 0.36, 0.07), ss(np.sin(u * 41 + w * 4), -.3, .7)); return P, lerp(roe, lerp((0.58, 0.42, 0.28), (0.88, 0.78, 0.60), comb), gill * 0.9)
    v, f, c = grid(shell, 91, 19); part = [tinted(obj('shell', v, f, 'shell', 45, 1.0, fix=False), c)]
    for F, a, b in ((meat, 61, 19), (head, 45, 21)): v, f, c = grid(F, a, b); part.append(tinted(obj('meat', v, [q[::-1] for q in f], 'meat', 60, 1.6, fix=False), c))
    for i, a in enumerate((-0.78, -0.40, 0.02, 0.42, 0.80)): # tail fan: broad blades that overlap, ribbed, paler and frayed at the rim
        q = 0.040 - abs(i - 2) * 0.0025; hw = lambda u: 0.0105 * (0.30 + 0.70 * ss(u, 0, .62)) * np.sqrt(clamp(1 - (clamp((u - .72) / .30)) ** 2.4)); F = lambda u, v: (lambda w, s_: (np.stack([0.5 * L - 0.008 + np.cos(a) * u * q - np.sin(a) * s_, -0.007 + 0.0028 * np.cos(w * 1.4) + 0.0007 * np.cos(w * 16) + u * u * 0.003 + (i % 2) * 0.0018 - abs(a) * 0.002, -0.004 + np.sin(a) * u * q + np.cos(a) * s_], 1), lerp(lerp((0.55, 0.030, 0.012), (0.86, 0.13, 0.03), 0.5 + 0.5 * np.cos(w * 16)), (0.90, 0.42, 0.18), ss(u, .80, 1.0))))(v * 2 - 1, (v * 2 - 1) * hw(u)); v, f, c = grid(F, 11, 9); part.append(tinted(obj('fan', v, f, 'shell', 60, 0.8, fix=False), c))
    def leg(pts, r0, k=6): # joints are knuckles: thick at the end of one tube, thin at the start of the next
        V, F, C, o = [], [], [], 0
        for j, (a, b) in enumerate(zip(pts, pts[1:])): a, b = np.array(a, float), np.array(b, float); R0 = r0 * (1 - j * 0.24); t = np.array((0, .12, .5, .88, 1.0)); mid = np.array((0, 0.0015 * (j == 1), 0)); q = a + (b - a) * t[:, None] + mid * np.sin(t * math.pi)[:, None]; last = j == len(pts) - 2; v, f = sweep(q, [R0 * .72, R0 * .95, R0 * .80, R0 * (.92 if not last else .35), R0 * (.66 if not last else .10)], n=5, k=k, smooth=False); V.append(v); F += [tuple(i + o for i in x) for x in f]; o += len(v); C.append(lerp(lerp((0.66, 0.050, 0.014), (0.40, 0.022, 0.010), np.array(j % 2 * 0.6)), (0.92, 0.42, 0.15), np.repeat(clamp(np.abs(t - .5) * 2) ** 6, k) * 0.8))
        return tinted(obj('limb', np.vstack(V), F, 'shell', 40, 0.7), np.vstack(C))
    for i in range(5): x = -0.044 + i * 0.0088; a = -0.62 + i * 0.27 + rng.normal(0, .05); q = 1.0 - abs(i - 1.6) * 0.06; d = np.array((math.sin(a), 0, math.cos(a))); S = np.array((x, -0.010, 0.015)); lift = rng.uniform(-0.002, 0.003); part.append(leg([S, S + d * 0.017 * q + (0, 0.009 + lift, 0), S + d * 0.041 * q + (0.004 * a, 0.002 + lift, 0), S + d * 0.057 * q + (0.010 * a, -0.013, 0), S + d * 0.066 * q + (0.013 * a, -0.0215, 0)], 0.0034))
    def whip(pts, r, n): v, f = sweep(pts, r, n=n, k=5); j = np.repeat(np.linspace(0, 1, n), 5); return tinted(obj('whip', v, f, 'shell', 60, 0.5), lerp(lerp((0.62, 0.05, 0.015), (0.88, 0.30, 0.10), j), (0.40, 0.02, 0.01), (np.repeat(np.arange(n), 5) % 3 == 0) * 0.6))
    H0 = np.array((-0.5 * L + 0.010, 0.0, -0.008)); part.append(leg([H0, H0 + (-0.014, 0.006, -0.002), H0 + (-0.026, 0.012, 0.002)], 0.0046)); part.append(whip([H0 + (-0.025, 0.012, 0.001), H0 + (-0.052, 0.026, 0.012), H0 + (-0.078, 0.030, 0.045), H0 + (-0.080, 0.018, 0.085), H0 + (-0.062, 0.002, 0.112)], [0.0019, 0.0013, 0.0009, 0.0005], 30))
    for k in (0, 1): part.append(whip([H0 + (-0.004, 0.003, 0.004), H0 + (-0.020, 0.010 + k * 0.006, 0.008 + k * 0.006), H0 + (-0.034, 0.010 + k * 0.010, 0.018 + k * 0.004)], [0.0009, 0.0007, 0.0003], 9))
    part.append(leg([H0 + (0.004, 0.001, -0.004), H0 + (0.000, 0.0075, -0.006)], 0.0022)); part.append(lathe('leye', [(0, -0.003), (0.0030, -0.001), (0.0032, 0.001), (0.002, 0.0027), (0, 0.0032)], 'black', H0 + (0.0, 0.0085, -0.006), 12, w=0.5)); return part


def flesh(name, lean, fat, sinew=0.3, marble=0.0, grade=None):
    """Raw tuna. Coordinates (attribute UVc, metres) run through the cut face, so a block looks the same outside and where the knife went. sinew: thin curved
    lines that fade in and out; marble: branching threads of fat; grade: (colour of the fatty side, from, to along the face). Blue-red: orange is salmon."""
    g = G(name); P = g.attr('UVc')[1]; X = g.xyz(P); c5 = lambda n: g.math('SUBTRACT', n, 0.5); q = lambda sc_, loc=(0, 0, 0): (lambda m: (g.l(P, m.inputs[0]), setattr(m.inputs[1], 'default_value', loc), setattr(m.inputs[3], 'default_value', sc_), m.outputs[0])[-1])(g.n('Mapping')); n1 = g.noise(q((34, 34, 34)), 1, 3); n2 = g.noise(q((260, 260, 260)), 1, 4, 0.6); n3 = g.noise(q((60, 24, 40), (3, 1, 2)), 1, 2)
    t = g.add(g.add(g.add(g.mul(X[1], 1.0), g.mul(X[0], 0.42)), g.add(g.mul(X[2], 0.3), g.mul(X[0], X[0], 11.0))), g.add(g.mul(c5(n1), 0.024), g.mul(c5(n2), 0.0016))); f = g.math('FRACT', g.math('DIVIDE', t, 0.0142)); d = g.mul(g.math('MINIMUM', f, g.inv(f)), 14.2); s = g.mul(g.step(d, 0.62, 0.14), g.step(n3, 0.40, 0.62)); fib = g.noise(g.vec(g.mul(X[0], 90.0), g.mul(t, 700.0), g.mul(X[2], 90.0)), 1, 3, 0.6)
    vein = lambda sc_, w, lo: g.mul(g.step(g.math('ABSOLUTE', c5(g.noise(q(sc_), 1, 3, 0.55, 0.6))), w, w * 0.15), g.step(g.noise(q((70, 70, 70), (sc_[0], 2, 5)), 1, 2), lo, lo + 0.22))
    c = g.mix(g.step(n1, 0.3, 0.7), tuple(a * 0.80 for a in lean), lean); hold = 1.0
    if grade: k = g.step(g.add(X[1], g.mul(c5(n1), 0.026)), grade[1], grade[2]); c = g.mix(k, c, grade[0]); hold = g.add(0.25, g.mul(k, 0.75))
    c = g.mix(g.mul(g.step(fib, 0.45, 0.75), 0.16), c, fat)
    if marble: m_ = g.math('MAXIMUM', vein((120, 62, 90), 0.050, 0.38), g.mul(vein((270, 150, 200), 0.075, 0.30), 0.75)); c = g.mix(g.mul(m_, marble, hold), c, fat)
    c = g.mix(g.mul(s, sinew), c, tuple(min(1, a * 1.06) for a in fat)); return g.done(c, g.add(0.26, g.mul(fib, 0.16)), 0, g.bump(g.add(g.mul(s, 0.4), g.mul(fib, 0.5)), 0.00035, 0.6))
def slice_(name, mat, L=0.062, W=0.031, T=0.0092, droop=0.006, seed=0, n=15, k=22):
    """Hand-cut slice: rounded slab, long along z, drooping at both ends, with the knife's slight wave."""
    r = np.random.default_rng(seed); R_, U = [], []; ph = r.uniform(0, 6)
    for t in np.linspace(-1, 1, n):
        e = (1 - abs(t) ** 7 * 0.9) ** 0.5 if abs(t) < 1 else 0.32; row, uv = [], []; w = W * 0.5 * (1 - 0.10 * t) * (0.55 + 0.45 * e); h = T * 0.5 * e
        for a in np.linspace(0, 2 * math.pi, k, endpoint=False): c, s = math.cos(a), math.sin(a); x = math.copysign(abs(c) ** 0.32, c) * w; y = math.copysign(abs(s) ** 0.42, s) * h; row.append((x + 0.0012 * math.sin(t * 3 + ph), y - droop * t * t + 0.0006 * math.sin(t * 5 + x * 160 + ph), t * L * 0.5 + 0.10 * x)); uv.append((x + seed * 0.13, t * L * 0.5 + y * 0.6, 0))
        R_.append(row); U += uv
    v, f = bridge(R_); o = obj(name, v, f, mat, 50, 1.25); at = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', np.array(U).ravel()); ATLAS.append(o); return o


def steakmats():
    """Two bake materials, cut face and rim, fed with the pictures painted by steaktex. Node MASK (browning) goes to the red channel of the ORM map; the game burns it in while it fries."""
    for name, (C, H, R, *q) in (('steak', steaktex.top()), ('rim', steaktex.side())):
        h, w = H.shape; img = []
        for t, a in (('c', C), ('d', np.stack([H, R, q[0] if q else H * 0], 2))): i = bpy.data.images.new(f'{name}_{t}_src', w, h, alpha=False, float_buffer=True); i.colorspace_settings.name = 'Non-Color'; i.pixels.foreach_set(np.dstack([a, np.ones((h, w))]).astype(np.float32).ravel()); i.update(); img.append(i)
        g = G(name); uv = g.n('UVMap', uv_map='st').outputs[0]; t = [g.n('TexImage', image=i, extension='EXTEND') for i in img]; [g.l(uv, n.inputs[0]) for n in t]; d = g.xyz(t[1].outputs[0]); v = g.n('Math', operation='MINIMUM'); v.name = 'MASK'; g.l(d[2], v.inputs[0]); v.inputs[1].default_value = 1.0
        pm = g.n('Mix', data_type='RGBA'); pm.name = 'SHOWN'; pm.inputs[0].default_value = 0.0; g.l(v.outputs[0], pm.inputs[0]) if PREVIEW else None; g.l(t[0].outputs[0], pm.inputs[6]); pm.inputs[7].default_value = (0.060, 0.022, 0.008, 1); g.done(pm.outputs[2], d[1], 0, g.bump(d[0], 0.0075 if name == 'steak' else 0.0030, 0.85))
def steak(name='steak'):
    """Rim swept along the outline, cut face triangulated inside it. One square map: the face from above, below it the rim in three strips. The underside borrows the picture of the face."""
    T, HX, HZ = steaktex.T, steaktex.HX, steaktex.HZ; O, N, K, S, L = steaktex.outline(177); n = len(O); _, H, *_ = steaktex.top(690); w = 0.994 / (2 * HX); ph = steaktex.fbm; lum = ph(S * 7 + 5, S * 0 + 3, 5, 2)
    H = np.pad(H, 3, mode='edge'); H = sum(H[3 + a:H.shape[0] - 3 + a, 3 + b:H.shape[1] - 3 + b] for a in range(-3, 4) for b in range(-3, 4)) / 49
    def Y(x, z): # the meat swells between its septa; level where bowls and the little pan stand
        q = 1.0
        for cx, cz, r in ((0.10, -0.235, .15), (-0.24, 0.21, .15), (0.33, 0.20, .15)): q = q * ss(np.hypot(x - cx, z - cz), r * .75, r * 1.25)
        i, j = np.clip(((z + HZ) / (2 * HZ) * H.shape[0]).astype(int), 0, H.shape[0] - 1), np.clip(((x + HX) / (2 * HX) * H.shape[1]).astype(int), 0, H.shape[1] - 1); return T + q * (0.006 * np.sin(x * 9 + 1) * np.sin(z * 11) + 0.020 * (H[i, j] - 0.62) + 0.010 * (ph(x * 5 + 20, z * 5 + 20, 9, 2) - .5))
    V, F, top_ = [], [], []; rows = ((0.012, 0.0), (0.003, 0.006), (-0.001, 0.020), (-0.005, 0.045), (-0.006, 0.070), (-0.002, 0.094), (0.002, 0.108), (0.0075, 0.1165)); edge = O - N * (0.014 + 0.004 * lum)[:, None]; yt = Y(edge[:, 0], edge[:, 1]) - 0.0035
    for d, y in rows: q = O - N * (d + 0.004 * (lum - .5) * (y > .09))[:, None]; V += [(a, y + (yt[j] - T + .0035) * ss(np.array(y), .06, .12), b) for j, (a, b) in enumerate(q)]
    V += [(a, yt[j], b) for j, (a, b) in enumerate(edge)]; m = len(rows) + 1; ys = [y for _, y in rows] + [T]
    for i in range(m - 1): F += [((i, j), (i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)) for j in range(n)]
    loop = [Vector(q) for q in edge]; X, Z = np.meshgrid(np.arange(-HX, HX, 0.0185), np.arange(-HZ, HZ, 0.0160)); X[::2] += 0.00925; X, Z = X.ravel() + rng.uniform(-.002, .002, X.size), Z.ravel() + rng.uniform(-.002, .002, X.size); ins = np.zeros(len(X), bool); near = np.full(len(X), 9.0)
    for a, b in zip(edge, np.roll(edge, -1, 0)): ins ^= ((a[1] > Z) != (b[1] > Z)) & (X < (b[0] - a[0]) * (Z - a[1]) / (b[1] - a[1] + 1e-12) + a[0]); near = np.minimum(near, np.hypot(X - a[0], Z - a[1]))
    def fill(pts, ring, more): # ring: numbers of the vertices that bound it
        co, _, fc, ov, *_ = delaunay_2d_cdt([Vector(q) for q in pts], [], [list(range(len(ring)))], 1, 1e-6); idx = []
        for c, src in zip(co, ov):
            k = min(src) if src else len(pts)
            if k < len(ring): idx.append(ring[k])
            else: V.append((c.x, more(c.x, c.y), c.y)); idx.append(len(V) - 1)
        return [[idx[i] for i in f] for f in fc]
    q = ins & (near > .011); top_ = fill(list(edge) + list(zip(X[q], Z[q])), [(m - 1) * n + j for j in range(n)], lambda x, z: float(Y(np.array(x), np.array(z)))); low = O - N * 0.012; faces = [f for _, f in F] + top_; o = obj(name, V, faces, 'steak', 70, 1.0, fix=False)
    A_ = np.array(V); up = lambda f: np.cross(A_[f[1]] - A_[f[0]], A_[f[2]] - A_[f[0]])
    if up(top_[0])[1] < 0: faces = [f for _, f in F] + [f[::-1] for f in top_]
    c = A_[list(faces[0])].mean(0); nn = up(faces[0]); k = F[0][0][1]; flipr = nn[0] * N[k, 0] + nn[2] * N[k, 1] < 0; faces = [f[::-1] if flipr else f for f in faces[:len(F)]] + faces[len(F):]; bpy.data.objects.remove(o); o = obj(name, V, faces, 'steak', 70, 1.0, fix=False); o.data.materials.append(M['rim']); me = o.data; uv = me.uv_layers.new(name='UVMap'); st = me.uv_layers.new(name='st'); per = n // 3
    planar = lambda x, z: ((.003 + (x + HX) * w, .334 + (z + HZ) * w), ((x + HX) / (2 * HX), (z + HZ) / (2 * HZ)))
    for f in me.polygons:
        if f.index >= len(F):
            for l in f.loop_indices: v = A_[me.loops[l].vertex_index]; uv.data[l].uv, st.data[l].uv = planar(v[0], v[2])
        else:
            f.material_index = 1; i, j = F[f.index][0]; strip = min(j // per, 2)
            for l in f.loop_indices: v = me.loops[l].vertex_index; r, k = v // n, v % n; k = n if k == 0 and j == n - 1 else k; s_ = S[k] if k < n else L; a, b = S[strip * per], S[(strip + 1) * per] if strip < 2 else L; uv.data[l].uv = (.003 + .994 * (s_ - a) / (b - a), .008 + strip * .108 + .092 * ys[r] / T); st.data[l].uv = (s_ / L, min(ys[r] / T, .998))
    me.uv_layers.active = uv; uv.active_render = True; V0, V = V, []; V += [(a, 0.0, b) for a, b in low]; fb = fill(list(low), list(range(n)), lambda x, z: 0.0); B_ = np.array(V); fb = [f[::-1] if np.cross(B_[f[1]] - B_[f[0]], B_[f[2]] - B_[f[0]])[1] > 0 else f for f in fb]; u = obj(name + 'b', V, fb, 'steak', 60, 1.0, fix=False); ub = u.data.uv_layers.new(name='UVMap'); us = u.data.uv_layers.new(name='st')
    for l in u.data.loops: v = B_[l.vertex_index]; ub.data[l.index].uv, us.data[l.index].uv = planar(v[0], v[2])
    u.data.uv_layers.active = ub; ub.active_render = True; return o, u


def squidmat():
    """Squid flower: shallow cuts crosswise, flat rhombs between them, sauce in the cuts, a mauve edge where the skin was. UVc = metres along and across the sheet, side."""
    g = G('squid'); X = g.xyz(g.attr('UVc')[1]); E = g.attr('edge')[2]; n1 = g.noise(g.pos((70, 70, 70)), 1, 4, 0.6); n2 = g.noise(g.pos((420, 420, 420)), 1, 3, 0.6); c5 = lambda n: g.math('SUBTRACT', n, 0.5); out = g.step(X[2], 0.4, 0.6); D = 0.0068
    line = lambda k: (lambda f: g.mul(g.math('MINIMUM', f, g.inv(f)), D))(g.math('FRACT', g.math('DIVIDE', g.add(g.add(X[0], g.mul(X[1], k)), 1.0), D))); d = g.add(g.math('MINIMUM', line(0.85), line(-0.85)), g.mul(c5(n2), 0.0005)); cut = g.mul(g.step(d, 0.00125, 0.00025), out); lip = g.mul(g.step(d, 0.0021, 0.0011), out)
    c = g.mix(g.step(n1, 0.30, 0.70), (0.80, 0.63, 0.44), (0.90, 0.79, 0.62)); c = g.mix(g.mul(lip, 0.30), c, (0.66, 0.40, 0.18)); c = g.mix(g.mul(cut, 0.90), c, (0.38, 0.155, 0.040)); c = g.mix(g.mul(g.step(n1, 0.54, 0.72), g.inv(cut), 0.55), c, (0.60, 0.30, 0.095)); c = g.mix(g.mul(g.inv(out), g.step(n1, 0.35, 0.65), 0.45), c, (0.74, 0.47, 0.34)); c = g.mix(g.mul(g.step(E, 0.0030, 0.0004), 0.62), c, (0.50, 0.215, 0.215)); return g.done(c, g.add(0.20, g.mul(n2, 0.16)), 0, g.bump(g.add(g.mul(cut, -1.0), g.mul(n2, 0.14)), 0.0010, 0.9))
def squidpiece(i):
    """Thick sheet with round edges that rolled up in the heat, cuts outwards."""
    Lx, Lz, r0, T_ = ((0.050, 0.038, 0.0118, 0.0048), (0.046, 0.034, 0.0105, 0.0045), (0.046, 0.042, 0.0190, 0.0050))[i]; P, F, U, E, o = [], [], [], [], 0; D = 0.0068
    for side, n, m in ((1, 40, 27), (0, 20, 14)):
        for a in np.linspace(0, 1, n):
            for b in np.linspace(0, 1, m):
                u, v = a * Lx, (b - 0.5) * Lz * (1 - 0.16 * (2 * a - 1) ** 4 - 0.10 * a); ed = min(a, 1 - a) * Lx, min(b, 1 - b) * Lz; k = [1 - (1 - min(1, e / 0.0024)) ** 2 for e in ed]; k = math.sqrt(k[0] * k[1]); f1, f2 = (u + v * 0.85 + 1) / D % 1, (u - v * 0.85 + 1) / D % 1; d = min(f1, 1 - f1, f2, 1 - f2) * D; h = (T_ / 2 - 0.0012 * (1 - min(1, d / 0.0014))) * k if side else -T_ / 2 * k
                R_ = r0 * (0.90 + 0.30 * a + 0.12 * (2 * b - 1) ** 2); th = u / (r0 * 1.05) + 0.3; rr = R_ + h; P.append((math.cos(th) * rr, math.sin(th) * rr, v * (1 + 0.06 * math.sin(th)))); U.append((u, v, side)); E.append(min(ed))
        for a in range(n - 1):
            for b in range(m - 1): q = [o + (a + x) * m + b + y for x, y in ((0, 0), (0, 1), (1, 1), (1, 0))]; F.append(q[::-1] if side else q)
        o += n * m
    P = np.array(P); P -= (P.max(0) + P.min(0)) / 2; o = obj(f'sq{i}', P, F, 'squid', 70, 1.9, fix=False); a = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', np.array(U, float).ravel()); a = o.data.attributes.new('edge', 'FLOAT', 'POINT'); a.data.foreach_set('value', np.array(E, float)); return o
def tentacles():
    Q = []
    for i in range(8):
        a = i / 8 * 6.283; L = rng.uniform(0.030, 0.044); cv = rng.uniform(1.0, 2.4) * rng.choice((-1, 1)); pt = [(math.cos(a) * 0.0035, 0, math.sin(a) * 0.0035)]; h = 0.5
        for s in range(7): h -= 0.30; b = a + cv * s / 7; pt.append(np.array(pt[-1]) + np.array((math.cos(b) * math.cos(h), math.sin(h) * 0.9, math.sin(b) * math.cos(h))) * L / 7)
        v, f = sweep(pt, [0.0034, 0.0028, 0.0020, 0.0009], n=14, k=7); j = np.repeat(np.linspace(0, 1, 14), 7); side = np.tile(np.arange(7), 14) % 7; Q.append((v, f, lerp(lerp((0.74, 0.34, 0.16), (0.42, 0.090, 0.045), j), (0.92, 0.70, 0.44), (side < 3) * 0.7 * ((np.repeat(np.arange(14), 7) % 2) * 0.6 + 0.4))))
    v, f = sweep([(0, 0.010, 0), (0, 0.004, 0), (0, -0.002, 0)], [0.0045, 0.0070, 0.0048], n=6, k=10); Q.append((v, f, (0.76, 0.42, 0.21))); return Q
def chip(w, l, t, bend, outer, inner):
    """Piece of pepper or onion: curved, glossy outside, pale inside."""
    n, m = 8, 6; P, C = [], []
    for s in (0, 1):
        for a in np.linspace(-1, 1, n):
            for b in np.linspace(-1, 1, m): e = min(1 - abs(a), 1 - abs(b)); th = a * w * 0.5 * bend; R_ = 1 / bend + (t if s == 0 else 0) * (0.35 + 0.65 * min(1, e * 6)); P.append((math.sin(th) * R_ * (1 - 0.12 * b), math.cos(th) * R_ - 1 / bend, b * l * 0.5 * (1 - 0.10 * a * a))); C.append(lerp(inner, outer, np.array(1.0 if s == 0 else 0.0)))
    F = [([s * n * m + (a + x) * m + b + y for x, y in ((0, 0), (0, 1), (1, 1), (1, 0))])[::1 if s == 0 else -1] for s in (0, 1) for a in range(n - 1) for b in range(m - 1)] + [[a * m + b, (a + 1) * m + b, n * m + (a + 1) * m + b, n * m + a * m + b] for a in range(n - 1) for b in (0, m - 1)] + [[a * m + b, a * m + b + 1, n * m + a * m + b + 1, n * m + a * m + b] for b in range(m - 1) for a in (0, n - 1)]; return np.array(P), F, np.array(C)


def pile(k, kinds, plate_, r, frames=170):
    """Drops pieces on a plate with rigid bodies (10x scale, bullet dislikes millimetres) inside a ring that is then lifted."""
    S = 10.0; bpy.ops.rigidbody.world_add(); w = sc.rigidbody_world; w.substeps_per_frame = 20; w.solver_iterations = 30; w.point_cache.frame_end = frames + 5; body = []
    def rb(o, kind, shape): lib.activate(o); bpy.ops.rigidbody.object_add(type=kind); b = o.rigid_body; b.collision_shape = shape; b.friction = 0.75; b.use_margin = True; b.collision_margin = 0.004; b.linear_damping = 0.15; b.angular_damping = 0.4; return b
    pl = lathe('tmpplate', plate_, 'bits', n=48); pl.scale = (S,) * 3; rb(pl, 'PASSIVE', 'MESH'); wall = lathe('tmpwall', [(r, -0.01), (r * 1.25, 0.5), (r * 1.25 + 0.02, 0.5), (r + 0.02, -0.01)], 'bits', n=32, close=True); wall.scale = (S,) * 3; rb(wall, 'PASSIVE', 'MESH'); wall.rigid_body.kinematic = True; wall.keyframe_insert('location', frame=int(frames * 0.62)); wall.location.z = 8; wall.keyframe_insert('location', frame=int(frames * 0.85)); wall.location.z = 0; y = 0.05; lst = [m for m, n in kinds for _ in range(n)]; rng.shuffle(lst)
    for m in lst: o = bpy.data.objects.new(m.name, m.data); sc.collection.objects.link(o); a, q = rng.uniform(0, 6.28), r * 0.62 * math.sqrt(rng.uniform()); y += 0.0075; o.location = p(math.cos(a) * q, y, math.sin(a) * q) * S; o.rotation_euler = rng.uniform(0, 6.28, 3); o.scale = (S,) * 3; b = rb(o, 'ACTIVE', 'CONVEX_HULL'); b.mass = 0.02; body.append(o)
    for f in range(1, frames): sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); G_ = [o.evaluated_get(dg).matrix_world.copy() for o in body]; bpy.ops.rigidbody.world_remove(); out = []
    for o, m in zip(body, G_):
        t, q, _ = m.decompose()
        if (Vector((t.x, t.y)).length / S) > plate_[4][0] * 1.0 or t.z < 0: bpy.data.objects.remove(o); continue
        o.matrix_world = Matrix.LocRotScale(t / S, q, None); o.parent = group(k); out.append(o)
    for o in (pl, wall): bpy.data.objects.remove(o)
    sc.frame_set(1); print('PILE', k, len(out), 'of', len(lst), flush=True); return out


# ================================================================ dishes
PLATTER = [(0, 0.0068), (0.098, 0.0068), (0.112, 0.0098), (0.142, 0.0225), (0.146, 0.0238)]; PLATE = [(0, 0.0068), (0.082, 0.0070), (0.098, 0.0105), (0.123, 0.0235), (0.127, 0.0245)]
plain('black', (0.012, 0.010, 0.010), 0.15, 0.1)
def oval(o): V = verts(o); V[:, 0] *= 1.47; return put(o, V)

if want('d1'):
    # one large fish fills the platter
    cut = [(-0.024, -0.001, 1.15, 0.032, 0.0056), (0.008, -0.002, 1.15, 0.031, 0.0060), (0.040, -0.002, 1.15, 0.023, 0.0048)]; b1 = fish('bream', 'redseabream', 0.25, 'steam', (-0.0925, -0.0125, 0.0060), cut, 14000); f1 = [place(b1, 'd1', (0.002, 0.0245, 0.000), (0.27, 0.05, 0), 1.42)]
    base = oval(lathe('tmp', PLATTER, 'bits', n=48)); H = Heights(f1 + [base], 0.22, 0.14, 0.0068); bpy.data.objects.remove(base); N_ = nest(H, 96, 0.010, -0.018, 0.085, 0.022, (5, 3, 1.3, 1.1))
    N_ += sprig(H, 0.052, -0.004, 0.6, 1.35) + sprig(H, -0.040, -0.010, 2.6, 1.25); place(bits('nest1', N_), 'g1'); place(bits('jus1', [pool(0.140, 0.088, 0.0068, (0.105, 0.030, 0.007), (0.035, 0.009, 0.003), 1.3)]), 'd1')
if want('d2'):
    cut = [(-0.052, -0.004, 1.1, 0.033, 0.0068), (-0.012, -0.004, 1.1, 0.035, 0.0070), (0.028, -0.004, 1.1, 0.030, 0.0064), (0.066, -0.004, 1.1, 0.022, 0.0052)]; b2 = fish('grouper', 'sevenband', 0.375, 'braise', (-0.1365, -0.017, 0.0065), cut, 11000); place(b2, 'd2', (0.0, 0.0085, 0.0), (0.04, 0.04, 0)); base = oval(lathe('tmp', PLATTER, 'bits', n=48)); H = Heights([b2, base], 0.21, 0.14, 0.0068); bpy.data.objects.remove(base)
    N_ = nest(H, 62, 0.002, -0.014, 0.085, 0.016, (6, 3, 2.0, 0.6)); N_ += scatter(H, 46, lambda: (rng.uniform(-0.17, 0.17), rng.uniform(-0.085, 0.085)), 0.0036, [GREEN, (0.35, 0.55, 0.12), WHITE], kind='ring'); N_ += sprig(H, -0.055, 0.012, 2.2, 1.35) + sprig(H, 0.045, -0.012, 0.3, 1.25) + sprig(H, -0.040, -0.006, 0.9, 1.1)
    gar = []
    for i in range(13):
        a = -0.75 + i * 0.242 + rng.normal(0, .1) + (1.6 if i > 6 else 0); x, z = math.cos(a) * rng.uniform(0.115, 0.15), math.sin(a) * rng.uniform(0.068, 0.086); v, f = lump(0.0135, 2, 0.05)
        if H.at(x, z) > 0.014: continue
        v = v * (1.25, 0.8, 0.8); gar.append(xf((v, f, lerp((0.50, 0.23, 0.055), (0.80, 0.54, 0.21), clamp(v[:, 1] / 0.005 * 0.5 + 0.5))), (x, float(H.at(x, z)) + 0.0035, z), (0, rng.uniform(0, 6), 0)))
    for i in range(13):
        a = rng.uniform(0, 6.28); x, z = math.cos(a) * rng.uniform(0.11, 0.16), math.sin(a) * rng.uniform(0.066, 0.088)
        if H.at(x, z) > 0.014: continue
        v, f = sweep([(-0.013, 0, 0), (0, 0.001, 0), (0.013, 0, 0)], [0.0050, 0.0056, 0.0050], n=5, k=9); gar.append(xf((v, f, (0.60, 0.62, 0.30)), (x, float(H.at(x, z)) + 0.004, z), (0, rng.uniform(0, 6), 0)))
    place(bits('jus2', [pool(0.146, 0.088, 0.0068, (0.11, 0.026, 0.005), (0.035, 0.008, 0.002), 2.2, 0.0016)]), 'd2'); place(bits('aroma2', gar), 'd2'); place(bits('nest2', N_), 'g2')
if want('d3'):
    LP = lobster()
    for q in LP: # open sheets: a normal that looks inwards bakes as if it lay in the dark
        k = q.name.split('.')[0]; up = sum(f.normal.z * f.area for f in q.data.polygons)
        if k in ('meat', 'head', 'fan') and up < 0 or k == 'shell' and up > 0: q.data.flip_normals(); print('FLIP', q.name, flush=True)
    lob = join('lobster', LP); lob['w'] = 0.95; ATLAS.append(lob); H = Heights([], 0.21, 0.13, 0.0068); ND = [] # glass noodles first
    for _ in range(170):
        x, z = curl((rng.normal(0, 0.085), rng.normal(0, 0.040)), rng.uniform(0, 6.28), rng.uniform(0.09, 0.17), rng.uniform(-70, 70), rng.uniform(-70, 70), 14); e = (x / 0.165) ** 2 + (z / 0.094) ** 2
        if e.max() > 1: continue
        q = strand(H, x, z, 0.0011, 5, 0, 0.45); v, f = sweep(q, 0.0012, k=4, smooth=False); ND.append((v, f, lerp((0.70, 0.62, 0.44), (0.80, 0.76, 0.62), np.array(rng.uniform()))))
    place(bits('jus3', [pool(0.140, 0.086, 0.0068, (0.66, 0.36, 0.07), (0.46, 0.20, 0.03), 0.7)]), 'd3'); nd = place(bits('noodles', ND), 'd3'); lobs = []
    H = Heights([lob], 0.10, 0.06, -0.012, 0.0015); GOLD = [(0.92, 0.70, 0.30), (0.88, 0.58, 0.18), (0.96, 0.84, 0.54)]; BROWN = [(0.60, 0.27, 0.055), (0.42, 0.155, 0.030), (0.78, 0.44, 0.11)]; GA = GOLD + BROWN[2:]; GC = []
    for x, z, n in [(rng.uniform(-0.052, 0.066), -0.005 + rng.normal(0, 0.0085), int(rng.uniform(5, 26))) for _ in range(24)]: GC += scatter(H, n, lambda: (x + rng.normal(0, 0.0032), z + rng.normal(0, 0.0032)), rng.uniform(0.0026, 0.0040), GOLD if rng.uniform() < .62 else BROWN, 0.85) # heaps, some of them caught by the heat, not an even sprinkle
    gc = bits('garlic', GC); J = scatter(H, 15, lambda: (rng.uniform(-0.05, 0.066), -0.004 + rng.normal(0, 0.010)), 0.0029, [GREEN, (0.32, 0.55, 0.11), DEEP], kind='ring') + scatter(H, 8, lambda: (rng.uniform(-0.05, 0.066), -0.004 + rng.normal(0, 0.010)), 0.0028, [(0.60, 0.02, 0.01), (0.72, 0.05, 0.02)]); sc3 = bits('rings3', J) # one half dressed, then repeated
    twin = {o: mirror(o, o.name + 'R') for o in (lob, gc, sc3)} # the other half of each animal
    for i, x in enumerate((-0.130, -0.046, 0.044, 0.128)):
        at = ((x, 0.036 + 0.003 * (i % 2), 0.000 + (0.012, -0.004, 0.006, -0.006)[i]), (0.05 * (-1) ** i, -math.pi / 2 + (-0.26, 0.02, -0.10, 0.20)[i], (0.10, 0.16, 0.08, 0.13)[i]), (1.0, 0.96, 1.03, 0.97)[i])
        for o, k in ((lob, 'd3'), (gc, 'd3'), (sc3, 'g3')): q = place(twin[o] if i % 2 else o, k, *at, copy=i > 1); lobs += [q] if o is lob else []
    H = Heights(lobs + [nd], 0.24, 0.16, 0.0068); inside = lambda: (rng.uniform(-0.115, 0.115), rng.uniform(-0.06, 0.07))
    place(bits('crumb3', scatter(H, 80, inside, 0.0032, GA)), 'd3'); place(bits('nest3', scatter(H, 14, inside, 0.0029, [GREEN, DEEP], kind='ring') + sprig(H, -0.088, 0.055, 1.2, 1.3) + sprig(H, 0.088, 0.058, 2.2, 1.3)), 'g3')
if want('d4'):
    squidmat(); kinds = [(squidpiece(i), n) for i, n in ((0, 7), (1, 7), (2, 2))] + [(bits('tent', tentacles()), 2)] + [(bits(n_, [chip(*q)], angle=30), k) for n_, k, q in (('pepg', 13, (0.021, 0.017, 0.0028, 46.0, (0.055, 0.24, 0.022), (0.46, 0.60, 0.24))), ('pepr', 14, (0.020, 0.016, 0.0028, 48.0, (0.60, 0.022, 0.010), (0.80, 0.22, 0.10))), ('oni', 13, (0.022, 0.017, 0.0020, 50.0, (0.80, 0.74, 0.68), (0.72, 0.62, 0.62))))]; pl4 = pile('d4', kinds, PLATE, 0.064, 150); ATLAS += [next(o for o in pl4 if o.data == m.data) for m, _ in kinds[:3]]
    for m, _ in kinds: bpy.data.objects.remove(m)
    H = Heights(pl4, 0.12, 0.12, 0.0068); inr = lambda R_: (lambda a, q: (math.cos(a) * q, math.sin(a) * q))(rng.uniform(0, 6.28), R_ * math.sqrt(rng.uniform())); K = scatter(H, 60, lambda: inr(0.070), 0.0021, [(0.86, 0.74, 0.50), (0.80, 0.64, 0.38)]) + scatter(H, 34, lambda: inr(0.080), 0.0036, [GREEN, (0.35, 0.55, 0.12)], kind='ring') + scatter(H, 40, lambda: inr(0.085), 0.0034, [(0.84, 0.62, 0.28), (0.72, 0.42, 0.13)])
    for _ in range(9): x, z = inr(0.070); v, f = sweep([(-0.009, 0, 0), (0, 0.0015, 0), (0.009, 0, 0)], [0.0034, 0.0040, 0.0030], n=5, k=8); K.append(xf((v, f, (0.40, 0.022, 0.012)), (x, float(H.at(x, z)) + 0.003, z), rng.uniform(-0.4, 0.4, 3) + (0, rng.uniform(0, 6), 0)))
    place(bits('jus4', [pool(0.082, 0.080, 0.0069, (0.50, 0.22, 0.045), (0.20, 0.055, 0.010), 0.4)]), 'd4')
    place(bits('nest4', K + nest(H, 16, 0, 0, 0.04, 0.04, (5, 2, 1, 0)) + sprig(H, 0.004, 0.002, 1.0, 1.35)), 'g4')
if want('d5'):
    flesh('akami', (0.335, 0.010, 0.026), (0.60, 0.16, 0.17), 0.44); flesh('chutoro', (0.50, 0.038, 0.080), (0.86, 0.54, 0.56), 0.34, 0.42, ((0.72, 0.235, 0.280), -0.022, 0.030)); flesh('otoro', (0.76, 0.290, 0.325), (0.93, 0.78, 0.78), 0.42, 0.90); SL = {k: [slice_(f'{k}{i}', k, seed=i * 3 + j, droop=0.005 + 0.002 * i) for i in range(2)] for j, k in enumerate(('akami', 'chutoro', 'otoro'))}; D0 = 0.034
    # crushed ice, heaped on the deck
    H = Heights([], 0.29, 0.10, D0); hw = lambda x: 0.084 * (1 - max(0, 1 - (x + 0.275) / 0.23) ** 2.3); mound = lambda x, z: D0 + 0.018 * max(0, 1 - (z / max(hw(x), 1e-3)) ** 4) * (0.75 + 0.25 * math.sin(x * 30 + 1)); I_ = []
    F = lambda u, v: (lambda x, w: (np.stack([x, np.array([mound(a, b) for a, b in zip(x, w)]) - 0.002 + rng.uniform(-0.0021, 0.0021), w], 1), np.broadcast_to((0.86, 0.94, 1.0), (len(x), 3))))(-0.135 + u * 0.345, (v - .5) * 2 * np.array([hw(-0.135 + q * 0.345) for q in u])); v, f, c = grid(F, 56, 21); I_.append((v, f, c)); H.raise_(v[:, 0], v[:, 2], v[:, 1])
    ico = (lambda v, f: (np.array(v[:12]) , f))(*lump(2.0, 2, 0.0)); TF = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(800): x = rng.uniform(-0.132, 0.206); z = rng.uniform(-1, 1) * hw(x) * 0.93; v = ico[0] * rng.uniform(0.82, 1.18, (12, 1)) * rng.uniform(0.75, 1.25, 3) * rng.choice((0.0026, 0.0038, 0.0052, 0.0068), p=(.32, .34, .23, .11)); I_.append(xf((v, TF, lerp((0.80, 0.91, 1.0), (0.97, 0.99, 1.0), np.array(rng.uniform()))), (x, mound(x, z) + rng.uniform(-0.0025, 0.0010), z), rng.uniform(0, 6.28, 3))) # crushed, edges already melted round
    ice = place(bits('ice', I_, 'ice', angle=180), 'd5'); H = Heights([ice], 0.29, 0.10, D0); DK = []
    def daikon(cx, cz, sx, sz, n):
        for _ in range(n): x, z = curl((cx + rng.normal(0, 0.4) * sx, cz + rng.normal(0, 0.4) * sz), rng.uniform(0, 6.28), rng.uniform(0.04, 0.08), rng.uniform(-75, 75), rng.uniform(-75, 75), 9); q = strand(H, x, z, 0.0008, 4, 0.002, 1.1); v, f = sweep(q, 0.0008, k=3, smooth=False); DK.append((v, f, lerp((0.76, 0.78, 0.74), (0.90, 0.91, 0.87), np.array(rng.uniform()))))
    for cx in (-0.066, 0.046, 0.150): daikon(cx, -0.040, 0.044, 0.014, 60)
    place(bits('daikon', DK, angle=180), 'd5')
    g = G('shiso'); X = g.xyz(g.attr('UVc')[1]); u, w = X[0], g.math('ABSOLUTE', X[1]); vein = g.math('MAXIMUM', g.step(w, 0.035, 0.01), g.step(g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', g.mul(g.math('SUBTRACT', u, g.mul(w, 0.45)), 7.0)), 0.5)), 0.09, 0.03)); n = g.noise(g.pos((190, 190, 190)), 1, 4); c = g.mix(g.step(n, 0.3, 0.7), (0.028, 0.125, 0.018), (0.075, 0.235, 0.035)); g.done(g.mix(g.mul(vein, 0.6), c, (0.24, 0.42, 0.13)), 0.42, 0, g.bump(g.math('SUBTRACT', g.mul(n, 0.5), vein), 0.0011, 0.9))
    def shiso(name):
        nu, nv = 25, 9; P, U = [], []
        for v in np.linspace(-1, 1, nv):
            for u in np.linspace(0, 1, nu): h = 0.030 * math.sin(math.pi * u ** 0.75) ** 0.8 * (1 + (0.10 * (1 if int(u * 24) % 2 else -1) if abs(v) > 0.99 else 0)); P.append((u * 0.072 - 0.036, 0.0045 * abs(v) + 0.003 * math.sin(u * 9 + v * 2) + 0.007 * u * u, v * h)); U.append((u, v, 0))
        o = obj(name, P, [(j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1) for j in range(nv - 1) for i in range(nu - 1)], 'shiso', 60, 0.9, fix=False); a = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', np.array(U).ravel()); ATLAS.append(o); return o
    sh = shiso('shiso')
    for i, (x, z, a, t) in enumerate(((-0.118, -0.034, 1.9, 0.55), (-0.022, -0.045, 1.35, 0.7), (0.095, -0.045, 1.75, 0.7), (0.196, -0.030, 1.1, 0.55))): place(sh, 'd5', (x, float(H.at(x, z)) + 0.016, z), (0.12, a, t), 1.0, copy=i > 0)
    def row(k, dish, x0, z0, n, yaw):
        for i in range(n): x, z = x0 + i * 0.0200 * math.cos(yaw), z0 - i * 0.0200 * math.sin(yaw); y = float(np.max(H.at(np.linspace(x - 0.008, x + 0.008, 5), np.linspace(z - 0.02, z + 0.02, 5)))); s = SL[k][i % 2]; place(s, dish, (x, min(y, D0 + 0.026) + 0.0115, z), (0.10 + rng.normal(0, 0.03), yaw + rng.normal(0, 0.035), 0.50 + rng.normal(0, 0.03)), (1, 1, 1 if i % 3 else 0.96), copy=bool(s.parent))
    row('akami', 'd5', -0.108, 0.010, 5, 0.10); row('chutoro', 'd5', 0.004, 0.012, 5, 0.10); row('otoro', 'g5', 0.112, 0.012, 5, 0.10)
    g = G('lemon'); X = g.xyz(g.attr('UVc')[1]); r, th = X[0], X[1]; seg_ = g.math('ABSOLUTE', g.math('SINE', g.mul(th, 4.5))); pulp = g.mul(g.step(r, 0.84, 0.80), g.step(seg_, 0.10, 0.24), g.step(r, 0.06, 0.12)); fib = g.noise(g.vec(g.mul(r, 5.0), g.mul(th, 34.0), 0.0), 1, 3); c = g.mix(pulp, (0.86, 0.80, 0.58), g.mix(fib, (0.80, 0.52, 0.03), (0.92, 0.76, 0.20))); c = g.mix(g.step(r, 0.93, 0.96), c, (0.86, 0.56, 0.02)); g.done(c, 0.22, 0, g.bump(g.add(pulp, g.mul(fib, 0.5)), 0.0009, 0.8))
    def lemon(name, R_=0.021, T=0.0042):
        P, F, U = [], [], []; n = 22
        for y in (T, 0.0):
            for r in (0.0, 0.5, 0.94, 1.0): P += [(math.cos(a) * r * R_, y - (0.0007 if r == 1.0 and y else -0.0007 if r == 1.0 else 0), math.sin(a) * r * R_) for a in np.linspace(0, math.pi, n)]; U += [(r, a, 0) for a in np.linspace(0, math.pi, n)]
        F = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in (0, 1, 2, 4, 5, 6) for i in range(n - 1)] + [(3 * n + i, 3 * n + i + 1, 7 * n + i + 1, 7 * n + i) for i in range(n - 1)]
        for a, b in ((0, 1), (1, 2), (2, 3)): F += [(a * n, b * n, (b + 4) * n, (a + 4) * n), (a * n + n - 1, b * n + n - 1, (b + 4) * n + n - 1, (a + 4) * n + n - 1)]
        o = obj(name, P, F, 'lemon', 40, 1.0); a = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', np.array(U).ravel()); ATLAS.append(o); return o
    le = lemon('lemonslice'); place(le, 'd5', (-0.052, 0.070, 0.052), (0.9, 0.3, 0)); place(le, 'd5', (-0.040, 0.071, 0.050), (0.8, 0.1, 0.1), copy=True); place(le, 'g5', (0.118, 0.069, 0.054), (0.9, -0.1, 0), copy=True)
    W_ = [(v, f, c) for v, f, c in [grid(lambda u, v: (lambda a, h: (np.stack([np.cos(a) * 0.0125 * (1 - h) ** 0.75 * (1 + 0.07 * np.sin(a * 5 + h * 3)), h * 0.0165 + 0.0008 * np.sin(a * 7), np.sin(a) * 0.0125 * (1 - h) ** 0.75 * (1 + 0.07 * np.sin(a * 5 + h * 3))], 1), lerp((0.27, 0.43, 0.10), (0.46, 0.60, 0.20), 0.5 + 0.5 * np.sin(a * 9 + h * 14))))(u * 2 * math.pi, v), 25, 9)]]; y = float(H.at(0.050, 0.055)); fw = [xf((v, [q[::-1] for q in f], c), (0.050, y - 0.001, 0.056)) for v, f, c in W_]
    def mum(at, s=1.0):
        Q = []
        for k, n, L_, t in ((0, 15, 0.0150, 0.25), (1, 13, 0.0120, 0.65), (2, 10, 0.0085, 1.05)): Q += [xf(leaf(L_ * s, 0.0031 * s, (0.86, 0.55 + 0.05 * k, 0.03), 0, 5, 0.35), np.array(at) + (0, 0.001 * k * s, 0), (0, i / n * 6.283 + k * 0.2, t)) for i in range(n)]
        v, f = lump(0.007 * s, jit=0.08); return Q + [(v + np.array(at) + (0, 0.004 * s, 0), f, (0.62, 0.36, 0.02))]
    place(bits('trim5', fw + mum((-0.108, float(H.at(-0.108, 0.048)) + 0.004, 0.050), 1.15)), 'd5'); place(bits('mum5', mum((0.186, float(H.at(0.186, 0.050)) + 0.004, 0.050), 1.25)), 'g5')
    # the block the slices come from: lean at one end, belly at the other
    g = G('saku'); a = g.xyz(g.attr('UVc')[1]); m1, m2 = M['akami'], M['otoro']; flesh('saku_', (0.42, 0.014, 0.028), (0.84, 0.50, 0.49), 0.30, 0.34, ((0.70, 0.215, 0.225), 0.000, 0.034)); R_, U = [], []
    for t in np.concatenate([np.linspace(0, .45, 7), np.linspace(.45, 1, 58)[1:]]): e = 1; row_ = [(t * 0.185, math.copysign(abs(math.sin(q)) ** 0.35, math.sin(q)) * 0.0215 * e + 0.0215 + 0.0015 * math.sin(t * 5), math.copysign(abs(math.cos(q)) ** 0.30, math.cos(q)) * 0.031 * e) for q in np.linspace(0, 2 * math.pi, 28, endpoint=False)]; R_.append(row_); U += [(y, z, x * 0.22) for x, y, z in row_] # ends as wide as the middle: rings pressed on a knife plane would frame a narrower end in the colour of the outside
    v, f = bridge(R_); o = obj('saku', v, f, 'saku_', 45, 1.0); at = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', np.array(U).ravel()); ATLAS.append(o); place(o, 'c5')
if want('d6'):
    steakmats(); st, sb = steak(); place(st, 'd6'); place(sb, 'd6'); H = Heights([st], 0.70, 0.46, 0.0, 0.004); print('SEATS', [round(float(H.at(x, z)), 4) for x, z in ((0.10, -0.235), (-0.24, 0.21), (0.33, 0.20))], flush=True); K = []
    for x, z, a, s in ((-0.17, 0.03, 0.4, 3.4), (-0.15, 0.07, 2.4, 3.0), (-0.21, 0.06, 1.4, 2.8), (0.34, -0.12, 0.3, 2.8), (0.37, -0.09, 2.0, 2.5)): K += sprig(H, x, z, a, s)
    def on(rx, rz, e): # anywhere on the meat, not in the open belly
        while True:
            a, q = rng.uniform(0, 6.28), rng.uniform() ** e; x, z = math.cos(a) * rx * q, math.sin(a) * rz * q
            if min(float(H.at(x + d, z)) for d in (-.02, 0, .02)) > 0.09: return x, z
    K += scatter(H, 340, lambda: on(0.58, 0.36, 0.5), 0.0050, [(0.05, 0.03, 0.02), (0.12, 0.07, 0.04), (0.80, 0.78, 0.72), (0.86, 0.66, 0.30)]) + scatter(H, 100, lambda: on(0.50, 0.32, 0.8), 0.0078, [GREEN, (0.35, 0.55, 0.12), WHITE], kind='ring'); place(bits('nest6', K), 'g6')
if want('rice') or ONLY is None:
    RC = []; dome = lambda q: 0.0525 + 0.0215 * (1 - (q / 0.049) ** 2.2); v, f, c = grid(lambda u, v: (lambda a, r: (np.stack([np.cos(a) * r, dome(r) - 0.002, np.sin(a) * r], 1), np.broadcast_to((0.74, 0.71, 0.63), (len(a), 3))))(u * 2 * math.pi, v * 0.0505), 29, 9); RC.append((v, f, c))
    for i in range(620):
        q = 0.0505 * ((i + .5) / 620) ** 0.40; a = i * 2.39996 + rng.normal(0, 0.1); d = np.array(Euler((rng.uniform(-0.35, 0.35), rng.uniform(0, 6.28), rng.uniform(-0.35, 0.35))).to_matrix()) @ np.array((1.0, 0, 0)); c = np.array((math.cos(a) * q, dome(q) + rng.uniform(-0.0006, 0.0010), math.sin(a) * q)); v, f = sweep([c - d * 0.0031, c, c + d * 0.0031], [0.0007, 0.00135, 0.0007], n=3, k=4, smooth=False); RC.append((v, f, lerp((0.84, 0.82, 0.76), (0.95, 0.94, 0.90), np.array(rng.uniform()))))
    place(bits('ricefill', RC, angle=180), 'rice')

bpy.context.view_layer.update(); allo = [o for o in sc.objects if o.type == 'MESH']; seen = {}
for o in allo: seen.setdefault(o.data.name, [tris(o), 0]); seen[o.data.name][1] += 1
print('TRIS', seen, 'drawn', sum(a * b for a, b in seen.values()), 'stored', sum(a for a, _ in seen.values()), flush=True)
if PREVIEW:
    kids = lambda k: [o for o in allo if o.parent and o.parent.name == k]
    for k, (eye, look, fov) in {'d1': ((0.08, 0.24, 0.34), (0, 0.02, 0.01), 30), 'd2': ((0.12, 0.34, 0.42), (0, 0.02, 0.0), 32), 'd3': ((0.12, 0.26, 0.36), (0, 0.02, 0.0), 32), 'd4': ((0.08, 0.17, 0.24), (0, 0.025, 0.0), 30), 'd5': ((0.14, 0.28, 0.40), (0.02, 0.05, 0.0), 32), 'd6': ((0.4, 0.62, 1.15), (0, 0.04, 0.0), 40), 'rice': ((0.06, 0.18, 0.18), (0, 0.055, 0.0), 26)}.items():
        if not kids(k): continue
        for o in allo: o.hide_render = o.parent is None or o.parent.name not in (k, k.replace('d', 'g'))
        tmp = [box('floor', (-2, -0.01, -2), (2, 0, 2), 'ground' if 'ground' in M else (plain('ground', (0.12, 0.05, 0.025), 0.4) and 'ground'), 0)]
        if k in ('d1', 'd2', 'd3'): glaze('por', (0.74, 0.73, 0.70)) if 'por' not in M else None; tmp.append(oval(lathe('pl', PLATTER + [(0.1465, 0.0225), (0.114, 0.004), (0, 0.001)], 'por', n=72)))
        if k == 'd4': glaze('por2', (0.40, 0.50, 0.42)); tmp.append(lathe('pl', PLATE + [(0.1275, 0.023), (0.09, 0.003), (0, 0.001)], 'por2', n=72))
        shot('food-' + k, eye, look, fov, (1100, 700), 28, lights=[((-0.35, 0.7, -0.45), (0, 0, 0), 5 if k != 'd6' else 13, (1, 0.80, 0.60), 0.18 if k != 'd6' else 0.5), ((0.9, 0.5, 0.5), (0, 0, 0), 3 if k != 'd6' else 7, (0.8, 0.88, 1), 0.5)], world=((0.55, 0.5, 0.45), 0.30))
        if k in ('d1', 'd2') and 'top' in A: shot('top-' + k, (0, 0.9, 0.001), (0, 0, 0), 24, (1100, 700), 16)
        for o in tmp: bpy.data.objects.remove(o)
    if 'bake' not in A: sys.exit(0)
    for o in allo: o.hide_render = False
    for k in ('steak', 'rim'):
        if k in M: t = M[k].node_tree; [t.links.remove(l) for l in list(t.nodes['SHOWN'].inputs[0].links)]

# ---------------------------------------------------------------- atlas: bake every mesh once, at rest, away from the others
one = {}
for o in ATLAS: one[o.data.name] = o
keep = {o: (o.parent, o.matrix_world.copy()) for o in one.values()}
for n, o in one.items(): o.parent = None; o.matrix_world = Matrix()
if ONLY is None:
    for o in one.values():
        if 'fish' in o: q = o.data.uv_layers['UVMap']; o.data.uv_layers.active = q; q.active_render = True
    S = 1024 if FAST else 2048
    if ONLY is None or 'd6' in ONLY: M['steak'].name = 'steak_src'; atlas('steak', [st], 1024, 1024, 0.45, True, None, 0.5, metals=False, mask=True); sb.data.materials.clear(); sb.data.materials.append(st.data.materials[0]); [q.data.uv_layers.remove(q.data.uv_layers['st']) for q in (st, sb)]
    pack(list(one.values()), 60, 0.003, [o for o in one.values() if 'fish' in o]); atlas('food', list(one.values()), S, S, 0.35, True, None, 0.5, metals=False)
    for o in one.values():
        if 'raw' in o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers['raw'])
        for a in ('UVc', 'edge'):
            if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
        for a in list(o.data.color_attributes): o.data.color_attributes.remove(a)
for o, (par, mw) in keep.items(): o.parent = par; o.matrix_world = mw
for a, b in MIRROR: # the twins take over what was baked
    m = flip(a, b.name + '_'); [setattr(o, 'data', m) for o in allo if o.data == b]
lib.export('galley_food', list(DISH.values()) + allo)
