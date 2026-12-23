"""Mesh builders, bake materials and atlas baking shared by galley.py and food.py.

Everything is written in game space (x right, y up, z towards the diner, metres); p() turns it into Blender axes.
"""
import bpy, bmesh, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import lib
from mathutils import Vector, Matrix, Euler

A = lib.args()
sc = lib.reset()
p = lambda x, y, z: Vector((x, -z, y))
rng = np.random.default_rng(11)
M = {}  # name -> bake material
OUT = os.path.join(lib.ROOT, '.smoke', 'galley'); os.makedirs(OUT, exist_ok=True)


# ---------------------------------------------------------------- mesh builders
def obj(name, verts, faces, mat, angle=38, w=1.0, at=None, rot=None, fix=True):
    """verts in game space. w: texel density relative to the rest of its atlas."""
    V = np.array(verts, float).reshape(-1, 3)
    if rot is not None: V = V @ np.array(Euler(rot, 'XYZ').to_matrix()).T
    if at is not None: V = V + np.array(at, float)
    me = bpy.data.meshes.new(name); me.from_pydata(np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1).tolist(), [], [tuple(int(i) for i in f) for f in faces]); me.update()
    if fix:
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle))
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(M[mat] if isinstance(mat, str) else mat); o['w'] = w; return o


def bridge(rings, closed=True, caps=(True, True), loop=False):
    n = len(rings[0]); v = [q for r in rings for q in r]; f = []; m = len(rings)
    for i in range(m if loop else m - 1):
        j = (i + 1) % m
        for k in range(n if closed else n - 1): a, b = k, (k + 1) % n; f.append((i * n + a, i * n + b, j * n + b, j * n + a))
    if caps[0] and not loop: f.append(tuple(range(n))[::-1])
    if caps[1] and not loop: f.append(tuple((m - 1) * n + k for k in range(n)))
    return v, f


def lathe(name, prof, mat, at=(0, 0, 0), n=48, rot=None, w=1.0, sx=1.0, sz=1.0, angle=38, close=False):
    """prof [(radius, y)] bottom to top on the outside, then down the inside for hollow ware; r = 0 closes a pole."""
    v, f, rows = [], [], []
    for r, y in prof:
        if r < 1e-6: rows.append([len(v)]); v.append((0, y, 0)); continue
        rows.append(list(range(len(v), len(v) + n))); v += [(math.cos(a) * r * sx, y, math.sin(a) * r * sz) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    for a, b in list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if close else []):
        for k in range(n):
            q = [a[k % len(a)], a[(k + 1) % len(a)], b[(k + 1) % len(b)], b[k % len(b)]]; q = [x for i, x in enumerate(q) if x not in q[:i]]
            if len(q) > 2: f.append(q)
    return obj(name, v, f, mat, angle, w, at, rot)


def box(name, lo, hi, mat, bevel=0.002, seg=2, w=1.0, rot=None, at=None, wob=0.0):
    """Bevelled box between two corners. rot/at apply afterwards; wob bends the corners a little so nothing looks machined."""
    lo, hi = np.array(lo, float), np.array(hi, float); v = np.array([(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]); v += rng.normal(0, 1, v.shape) * wob
    o = obj(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, w=w, rot=rot, at=at)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; lib.apply_modifiers(o); o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); o.data.set_sharp_from_angle(angle=math.radians(50))
    o['w'] = w; return o


def spline(pts, n):
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for t in np.linspace(0, len(P) - 3, n):
        i = min(int(t), len(P) - 4); f = t - i; a, b, c, d = P[i:i + 4]; out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)


def sweep(pts, r, n=24, k=8, flat=1.0, caps=True, smooth=True, side=(0.0, 1.0, 0.0), loop=False):
    """Tube or strap along points -> (verts, faces). r: number or list; flat scales the thickness across `side`."""
    P = spline(pts, n) if smooth else np.array(pts, float); n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None] + 1e-12; s = np.array(side, float); rings = []
    if abs(T[0] @ s) > 0.92: s = np.array([1.0, 0.13, 0.1])
    R = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r) if hasattr(r, '__len__') else np.full(n, r)
    for q, t, rr in zip(P, T, R):
        s = s - t * (s @ t); s /= np.linalg.norm(s) + 1e-12; u = np.cross(t, s); rings.append([q + (u * math.cos(a) + s * math.sin(a) * flat) * rr for a in np.linspace(0, 2 * math.pi, k, endpoint=False)])
    return bridge(rings, caps=(caps, caps), loop=loop)


def tube(name, pts, r, mat, w=1.0, at=None, rot=None, **kw): return obj(name, *sweep(pts, r, **kw), mat, w=w, at=at, rot=rot)


def merge(name, parts, mat, **kw):
    """Many (verts, faces) into one object: strands, crumbs, leaves."""
    V, F, o = [], [], 0
    for v, f in parts: V.append(np.array(v, float)); F += [tuple(i + o for i in q) for q in f]; o += len(v)
    return obj(name, np.vstack(V), F, mat, **kw)


def join(name, obs):
    lib.activate(obs[0])
    for o in obs: o.select_set(True)
    for o in obs: # a joined object keeps its own densities: store them on the faces
        a = o.data.attributes.new('dens', 'FLOAT', 'FACE'); a.data.foreach_set('value', [o.get('w', 1.0)] * len(o.data.polygons))
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = o.data.name = name; o['w'] = 1.0; return o


def verts(o):
    """Game-space copy of an object's vertices."""
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); a = a.reshape(-1, 3); return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)


def put(o, V): o.data.vertices.foreach_set('co', np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1).ravel()); o.data.update(); return o


def tris(o): return sum(len(q.vertices) - 2 for q in o.data.polygons)


# ---------------------------------------------------------------- shaders that get baked
class G:
    """Tiny node-graph helper."""
    def __init__(s, name): s.name = name; s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.b = s.t.nodes['Principled BSDF']
    def n(s, kind, **kw):
        q = s.t.nodes.new('ShaderNode' + kind)
        for k, v in kw.items(): setattr(q, k, v)
        return q
    def l(s, a, b): s.t.links.new(a, b)
    def set(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket): s.l(v, sock)
        else: sock.default_value = v if not isinstance(v, tuple) or len(v) != 3 or sock.type == 'VECTOR' else (*v, 1)
    def math(s, op, a, b=0.0, c=None, clamp=False):
        q = s.n('Math', operation=op, use_clamp=clamp); s.set(q.inputs[0], a); s.set(q.inputs[1], b)
        if c is not None: s.set(q.inputs[2], c)
        return q.outputs[0]
    def mul(s, *a):
        r = a[0]
        for b in a[1:]: r = s.math('MULTIPLY', r, b)
        return r
    def add(s, a, b): return s.math('ADD', a, b)
    def inv(s, a): return s.math('SUBTRACT', 1.0, a)
    def step(s, x, lo, hi, a=0.0, b=1.0):
        q = s.n('MapRange', interpolation_type='SMOOTHSTEP'); s.set(q.inputs[0], x)
        for i, v in enumerate((lo, hi, a, b)): q.inputs[i + 1].default_value = v
        return q.outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        q = s.n('Mix', data_type='RGBA', blend_type=mode); s.set(q.inputs[0], f); s.set(q.inputs[6], a); s.set(q.inputs[7], b); return q.outputs[2]
    def pos(s, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0)):
        """Game-space position, scaled per axis."""
        g = s.n('NewGeometry'); x = s.n('SeparateXYZ'); s.l(g.outputs['Position'], x.inputs[0]); c = s.n('CombineXYZ'); s.l(x.outputs[0], c.inputs[0]); s.l(x.outputs[2], c.inputs[1]); s.l(s.math('MULTIPLY', x.outputs[1], -1.0), c.inputs[2])
        q = s.n('Mapping'); s.l(c.outputs[0], q.inputs[0]); q.inputs[1].default_value = loc; q.inputs[2].default_value = rot; q.inputs[3].default_value = scale; return q.outputs[0]
    def noise(s, v, scale=1.0, detail=4, rough=0.55, dist=0.0):
        q = s.n('TexNoise'); s.l(v, q.inputs['Vector'])
        for k, x in (('Scale', scale), ('Detail', detail), ('Roughness', rough), ('Distortion', dist)): q.inputs[k].default_value = x
        return q.outputs[0]
    def voro(s, v, scale=1.0, feature='F1', rand=1.0):
        q = s.n('TexVoronoi', feature=feature); s.l(v, q.inputs['Vector']); q.inputs['Scale'].default_value = scale; q.inputs['Randomness'].default_value = rand; return q.outputs
    def rand(s, v): q = s.n('TexWhiteNoise', noise_dimensions='3D'); s.l(v, q.inputs['Vector']); return q.outputs[0]
    def xyz(s, v): q = s.n('SeparateXYZ'); s.l(v, q.inputs[0]); return q.outputs
    def vec(s, x, y, z):
        q = s.n('CombineXYZ')
        for i, a in enumerate((x, y, z)): s.set(q.inputs[i], a)
        return q.outputs[0]
    def attr(s, name): return s.n('Attribute', attribute_name=name).outputs
    def bump(s, h, dist, strength=1.0, prev=None):
        q = s.n('Bump'); s.set(q.inputs['Height'], h); q.inputs['Distance'].default_value = dist; q.inputs['Strength'].default_value = strength
        if prev is not None: s.l(prev, q.inputs['Normal'])
        return q.outputs[0]
    def edge(s, r):
        g = s.n('NewGeometry'); b = s.n('Bevel', samples=6); b.inputs[0].default_value = r; d = s.n('VectorMath', operation='DOT_PRODUCT'); s.l(b.outputs[0], d.inputs[0]); s.l(g.outputs['True Normal'], d.inputs[1]); return s.step(d.outputs['Value'], 0.998, 0.86)
    def ao(s, dist): q = s.n('AmbientOcclusion', samples=6); q.inputs['Distance'].default_value = dist; return q.outputs['AO']
    def dark(s, col, dist=0.02, amt=0.6): return s.mix(s.math('MULTIPLY', s.step(s.ao(dist), 0.95, 0.35), amt), col, (0.05, 0.035, 0.025), 'MIX')
    def done(s, col, rough, metal=0.0, nrm=None):
        s.set(s.b.inputs['Base Color'], col); s.set(s.b.inputs['Roughness'], rough); s.b.inputs['Metallic'].default_value = 0.0
        if nrm is not None: s.l(nrm, s.b.inputs['Normal'])
        s.m['metal'] = float(metal); M[s.name] = s.m; return s.m


def wood(name, dark, light, axis='x', scale=1.0, rough=0.42, wear=0.4, plank=None, gap=(0.02, 0.012, 0.008), bump=0.0006, across='z'):
    """Long grain along `axis`; plank = board width across it, with a caulked gap."""
    g = G(name); i = 'xyz'.index(axis); j = 'xyz'.index(across); X = g.xyz(g.pos()); s = [150.0 * scale] * 3; s[i] = 5.0 * scale; warp = g.noise(g.pos(tuple(12.0 if k != i else 2.0 for k in range(3))), 1, 3, 0.5)
    off = 0.0; seam = None
    if plank:
        u = g.math('DIVIDE', X[j], plank); cell = g.math('FLOOR', u); off = g.rand(g.vec(cell, 3.0, 7.0)); f = g.math('FRACT', u); d = g.math('MULTIPLY', g.math('MINIMUM', f, g.inv(f)), plank); seam = g.step(d, 0.0016, 0.0006)
    Q = g.xyz(g.pos(tuple(s))); c = [g.add(Q[k], g.math('MULTIPLY', warp, 2.2 if k == i else 9.0)) for k in range(3)]
    if plank: c = [g.add(a, g.math('MULTIPLY', off, 53.0)) for a in c]
    grain = g.noise(g.vec(*c), 1, 5, 0.6, 0.4); fs = [1300.0 * scale] * 3; fs[i] = 30.0 * scale; pore = g.step(g.noise(g.pos(tuple(fs)), 1, 2, 0.45), 0.57, 0.70); pore = g.mul(pore, g.step(grain, 0.38, 0.6))
    col = g.mix(g.step(grain, 0.28, 0.72), dark, light); col = g.mix(g.math('MULTIPLY', pore, 0.55), col, tuple(x * 0.35 for x in dark))
    if plank: col = g.mix(1.0, col, g.mix(off, (0.72, 0.72, 0.74), (1.16, 1.12, 1.06)), 'MULTIPLY')
    stain = g.step(g.noise(g.pos((9, 9, 9), (3, 1, 4)), 1, 5, 0.62), 0.5, 0.75); col = g.mix(g.math('MULTIPLY', stain, 0.35 * wear), col, tuple(x * 0.45 for x in dark))
    worn = g.math('MULTIPLY', g.edge(0.004), g.step(g.noise(g.pos((70, 70, 70)), 1, 4), 0.35, 0.6)); col = g.mix(g.math('MULTIPLY', worn, wear), col, tuple(min(1, x * 1.35 + 0.05) for x in light)); col = g.dark(col, 0.03, 0.45)
    h = g.math('SUBTRACT', g.math('MULTIPLY', grain, 0.35), g.math('MULTIPLY', pore, 0.6)); r = g.add(g.math('MULTIPLY', pore, 0.25), g.add(rough, g.math('MULTIPLY', g.noise(g.pos((26, 26, 26)), 1, 4), 0.16 * wear)))
    if seam is not None: col = g.mix(seam, col, gap); h = g.math('SUBTRACT', h, g.math('MULTIPLY', seam, 2.2)); r = g.math('MAXIMUM', r, g.math('MULTIPLY', seam, 0.8))
    return g.done(col, r, 0, g.bump(h, bump, 0.8))


def metal(name, col, rough=0.3, wear=0.3, tarnish=None, metal=1.0, dirt=0.5, brush=None):
    g = G(name); c = g.mix(g.step(g.noise(g.pos((22, 22, 22)), 1, 5, 0.6), 0.35, 0.7), col, tarnish or tuple(x * 0.72 for x in col)); sx = brush or (420, 60, 420)
    sc_ = g.math('MAXIMUM', g.step(g.noise(g.pos(sx, rot=(0.3, 0.2, 0.15)), 1, 2, 0.4), 0.66, 0.72), g.step(g.noise(g.pos(sx[::-1], rot=(0.1, 0.5, 0.7)), 1, 2, 0.4), 0.66, 0.72))
    c = g.mix(g.math('MULTIPLY', sc_, wear * 0.5), c, tuple(min(1, x * 1.3) for x in col)); c = g.dark(c, 0.012, dirt); r = g.add(g.add(rough, g.math('MULTIPLY', g.noise(g.pos((60, 60, 60)), 1, 5, 0.65), 0.22 * wear)), g.math('MULTIPLY', sc_, 0.12 * wear)); return g.done(c, r, metal, g.bump(sc_, 0.0002, 0.3))


def glaze(name, col, rough=0.12, speck=0.0, rim=None, spots=(0.18, 0.1, 0.05), bump=0.0004):
    """Glazed ceramic: slow tone drift, iron specks, thin glaze on the rims."""
    g = G(name); c = g.mix(g.step(g.noise(g.pos((14, 14, 14)), 1, 4), 0.3, 0.7), tuple(x * 0.9 for x in col), tuple(min(1, x * 1.05) for x in col))
    if rim: c = g.mix(g.math('MULTIPLY', g.edge(0.0022), 0.9), c, rim)
    if speck: c = g.mix(g.math('MULTIPLY', g.step(g.noise(g.pos((900, 900, 900)), 1, 1), 0.70, 0.76), speck), c, spots)
    c = g.dark(c, 0.015, 0.25); return g.done(c, g.add(rough, g.math('MULTIPLY', g.noise(g.pos((40, 40, 40)), 1, 4), 0.1)), 0, g.bump(g.noise(g.pos((60, 60, 60)), 1, 3), bump, 0.6))


def plain(name, col, rough=0.5, var=0.15, scale=30, metal=0.0, bump=0.0003, dirt=0.3):
    g = G(name); n = g.noise(g.pos((scale,) * 3), 1, 5, 0.6); c = g.mix(g.step(n, 0.3, 0.7), tuple(x * (1 - var) for x in col), tuple(min(1, x * (1 + var)) for x in col)); c = g.dark(c, 0.012, dirt); return g.done(c, g.add(rough - 0.06, g.math('MULTIPLY', n, 0.14)), metal, g.bump(g.noise(g.pos((scale * 9,) * 3), 1, 4), bump, 0.6))


# ---------------------------------------------------------------- atlas baking
def select(obs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]


def pack(obs, angle=60, margin=0.003, keep=()):
    """One packed UV atlas; per-face 'dens' (or the object's w) scales the islands. keep: objects whose UVs are already good."""
    todo = [o for o in obs if o not in keep]
    if todo: select(todo); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin); bpy.ops.object.mode_set(mode='OBJECT')
    select(obs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for o in obs:
        me = o.data; uv = me.uv_layers.active.data; a = np.empty(len(uv) * 2, np.float32); uv.foreach_get('uv', a); a = a.reshape(-1, 2); w = np.full(len(me.polygons), o.get('w', 1.0), np.float32)
        if 'dens' in me.attributes: me.attributes['dens'].data.foreach_get('value', w)
        n = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', n); a *= np.repeat(w, n)[:, None]; uv.foreach_set('uv', a.ravel())
    select(obs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin=margin); bpy.ops.object.mode_set(mode='OBJECT')


def px(i): a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(-1, 4)


def image(name, w, h, data, srgb=False):
    o = bpy.data.images.new(name, w, h, alpha=False); o.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; o.pixels.foreach_set(np.asarray(data, np.float32).ravel()); o.pack(); return o


def bake(obs, kind, w, h, spp, alone=None, name='x', **kw):
    """Bakes one pass of all objs into one image. alone: hide everything else while baking (movables share the origin)."""
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; img = bpy.data.images.new(f'{name}_{kind.lower()}', w, h, alpha=False, float_buffer=kind == 'LIGHT'); img.colorspace_settings.name = 'sRGB' if kind == 'DIFFUSE' else 'Non-Color'; tmp = []; mats = {s.material for o in obs for s in o.material_slots}
    for m in mats:
        nt = m.node_tree; nd = nt.nodes.new('ShaderNodeTexImage'); nd.image = img; nt.nodes.active = nd; tmp.append((nt, nd, None))
        if kind == 'EMIT': em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (m['metal'],) * 3 + (1,); nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs[0]); 'MASK' in nt.nodes and nt.links.new(nt.nodes['MASK'].outputs[0], em.inputs[0]); tmp[-1] = (nt, nd, em)
    every = [o for o in sc.objects if o.type == 'MESH']; was = {o.name: o.hide_render for o in every}
    for i, o in enumerate(obs):
        if alone:
            for x in every: x.hide_render = x is not o
        select([o]); bpy.ops.object.bake(type='DIFFUSE' if kind == 'LIGHT' else kind, margin=6, use_clear=i == 0, **(dict(pass_filter={'COLOR'}) if kind == 'DIFFUSE' else kw))
    for x in every: x.hide_render = was[x.name]
    for nt, nd, em in tmp:
        nt.nodes.remove(nd)
        if em: nt.nodes.remove(em); nt.links.new(nt.nodes['Principled BSDF'].outputs[0], nt.nodes['Material Output'].inputs[0])
    print('BAKED', name, kind, flush=True); return img


def atlas(name, obs, w, h, ao=0.5, alone=True, extra=None, nsize=1.0, spp=5, metals=True, mask=False):
    """Colour (with some AO), normal, roughness + metalness; extra: image that travels as the emissive slot (lightmap).
    mask: node MASK of the material goes into the free red channel."""
    C = bake(obs, 'DIFFUSE', w, h, spp, alone, name); N = bake(obs, 'NORMAL', int(w * nsize), int(h * nsize), 8, alone, name); R = bake(obs, 'ROUGHNESS', w // 2, h // 2, 4, alone, name); E = px(bake(obs, 'EMIT', w // 2, h // 2, 1, alone, name))[:, 0] if metals else 0
    if ao:
        O = bake(obs, 'AO', w // 2, h // 2, 40, alone, name); a = px(O)[:, 0].reshape(h // 2, w // 2).repeat(2, 0).repeat(2, 1).ravel(); c = px(C).copy(); c[:, :3] *= (1 - ao + ao * a)[:, None]; C = image(name + '_c', w, h, c, True)
    r = px(R).copy(); orm = np.ones_like(r); orm[:, 1] = r[:, 0]; orm[:, 2] = E; orm[:, 0] = px(bake(obs, 'EMIT', w // 2, h // 2, 8, alone, name + 'mask'))[:, 0] if mask else 1; orm = image(name + '_orm', w // 2, h // 2, orm); m = lib.final_material(obs[0], C, N, orm, name=name)
    if extra is not None:
        nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = extra; nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.0
    for o in obs:
        o.data.materials.clear(); o.data.materials.append(m); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons)); o.data.update()
        for a in ('dens',):
            if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
    return m


# ---------------------------------------------------------------- previews
def shot(name, eye, look, fov=32, res=(960, 540), spp=20, lights=None, world=((0.42, 0.5, 0.58), 0.35)):
    """Cycles still from a game-space camera. lights: [(pos, look, watts, colour, size)] area lights."""
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.sensor_fit = 'VERTICAL'; cam.data.angle = math.radians(fov); cam.data.clip_start = 0.01; aim(cam, eye, look); tmp = [cam]
    for q, t, e, c, s in lights or [((-0.6, 1.3, -0.5), (0, 0, 0), 14, (1, 0.74, 0.5), 0.12), ((1.4, 0.7, -1.0), (0, 0, 0), 9, (0.6, 0.75, 1), 0.4)]:
        l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA')); l.data.energy = e; l.data.color = c; l.data.size = s; sc.collection.objects.link(l); aim(l, q, t); tmp.append(l)
    old = sc.world; W = bpy.data.worlds.new('w'); W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (*world[0], 1); W.node_tree.nodes['Background'].inputs[1].default_value = world[1]; sc.world = W
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = res; sc.view_settings.view_transform = 'AgX'; sc.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True); sc.world = old
    for o in tmp: bpy.data.objects.remove(o)


def aim(o, eye, look): e, t = p(*eye), p(*look); o.location = e; o.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
