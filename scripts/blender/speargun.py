"""Wooden band speargun, original design. scripts/blender/run.sh speargun [preview]

Everything is written in the game's gun space: x right, y up, muzzle towards -z, metres, origin on the shaft axis above the grip
(p() turns it into Blender axes). Moving parts are separate objects; the rubbers are drawn by the game because they stretch.
Two atlases: wood 2048x512 (unrolled along the stock, so the grain runs straight) and parts 2048x2048.
"""
import bpy, bmesh, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import lib
from mathutils import Vector

A = lib.args(); PREVIEW = 'preview' in A
sc = lib.reset()
p = lambda x, y, z: Vector((x, -z, y))
rng = np.random.default_rng(5)


# ---------------------------------------------------------------- mesh builders
def obj(name, verts, faces, mat, angle=38):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle))
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(M[mat]); return o


def bridge(rings, closed=True, caps=(True, True)):
    n = len(rings[0]); v = [q for r in rings for q in r]; f = []
    for i in range(len(rings) - 1):
        for k in range(n if closed else n - 1):
            a, b = i * n + k, i * n + (k + 1) % n; f.append((a, b, b + n, a + n))
    if caps[0]: f.append(tuple(range(n))[::-1])
    if caps[1]: f.append(tuple((len(rings) - 1) * n + k for k in range(n)))
    return v, f


def lathe(name, prof, at, axis, mat, n=24, caps=(True, True)):
    """prof: [(along axis, radius)]; at and axis in gun space."""
    ax = Vector(axis).normalized(); u = ax.orthogonal().normalized(); w = ax.cross(u); at = Vector(at)
    rings = [[p(*(at + ax * t + (u * math.cos(a) + w * math.sin(a)) * r)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)] for t, r in prof]
    return obj(name, *bridge(rings, caps=caps), mat)


def ring(name, prof, at, axis, mat, n=24):
    """Closed profile swept round an axis: ferrules, muzzle eye."""
    return lathe(name, list(prof) + [prof[0]], at, axis, mat, n, (False, False))


def box(name, lo, hi, mat, bevel=0.0012, seg=2, taper=None):
    lo, hi = Vector(lo), Vector(hi); v = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    if taper: v = [taper(q) for q in v]
    o = obj(name, [p(*q) for q in v], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat)
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; lib.apply_modifiers(o)
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); o.data.set_sharp_from_angle(angle=math.radians(50)); return o


def spline(pts, n):
    """Catmull-Rom through gun-space points."""
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for t in np.linspace(0, len(P) - 3, n):
        i = min(int(t), len(P) - 4); f = t - i; a, b, c, d = P[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return np.array(out)


def tube(name, pts, r, mat, n=24, k=8, flat=1.0, caps=True, smooth=True):
    """Round or flattened (strap) sweep; r may be a list."""
    P = spline(pts, n) if smooth else np.array(pts, float); n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    side = np.array([1.0, 0, 0]); rings = []
    if abs(T[0] @ side) > 0.9: side = np.array([0, 1.0, 0])
    R = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(r)), r) if isinstance(r, (list, tuple)) else np.full(n, r)
    for q, t, rr in zip(P, T, R):
        s = side - t * (side @ t); s /= np.linalg.norm(s); side = s; u = np.cross(t, s)
        rings.append([p(*(q + (s * math.cos(a) + u * math.sin(a) * flat) * rr)) for a in np.linspace(0, 2 * math.pi, k, endpoint=False)])
    return obj(name, *bridge(rings, caps=(caps, caps)), mat)


def join(name, obs):
    lib.activate(obs[0])
    for o in obs: o.select_set(True)
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = o.data.name = name; return o


# ---------------------------------------------------------------- shaders that get baked
class G:
    """Tiny node-graph helper."""
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.b = s.t.nodes['Principled BSDF']; s.out = s.t.nodes['Material Output']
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
    def step(s, x, lo, hi, a=0.0, b=1.0):
        q = s.n('MapRange', interpolation_type='SMOOTHSTEP'); s.set(q.inputs[0], x); q.inputs[1].default_value = lo; q.inputs[2].default_value = hi; q.inputs[3].default_value = a; q.inputs[4].default_value = b; return q.outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        q = s.n('Mix', data_type='RGBA', blend_type=mode); s.set(q.inputs[0], f); s.set(q.inputs[6], a); s.set(q.inputs[7], b); return q.outputs[2]
    def pos(s, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0)):
        g = s.n('NewGeometry'); q = s.n('Mapping'); s.l(g.outputs['Position'], q.inputs[0]); q.inputs[1].default_value = loc; q.inputs[2].default_value = rot; q.inputs[3].default_value = scale; return q.outputs[0]
    def noise(s, v, scale=1.0, detail=4, rough=0.55, dist=0.0):
        q = s.n('TexNoise'); s.l(v, q.inputs['Vector']); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; q.inputs['Roughness'].default_value = rough; q.inputs['Distortion'].default_value = dist; return q.outputs[0]
    def xyz(s, v):
        q = s.n('SeparateXYZ'); s.l(v, q.inputs[0]); return q.outputs
    def bump(s, h, dist, strength=1.0, prev=None):
        q = s.n('Bump'); s.set(q.inputs['Height'], h); q.inputs['Distance'].default_value = dist; q.inputs['Strength'].default_value = strength
        if prev is not None: s.l(prev, q.inputs['Normal'])
        return q.outputs[0]
    def bevel(s, r):
        q = s.n('Bevel', samples=8); q.inputs[0].default_value = r; return q.outputs[0]
    def edge(s, r):
        """0..1 on convex/concave edges: how far the rounded normal leaves the true one."""
        g = s.n('NewGeometry'); d = s.n('VectorMath', operation='DOT_PRODUCT'); s.l(s.bevel(r), d.inputs[0]); s.l(g.outputs['True Normal'], d.inputs[1]); return s.step(d.outputs['Value'], 0.998, 0.86)
    def ao(s, dist): q = s.n('AmbientOcclusion', samples=8); q.inputs['Distance'].default_value = dist; return q.outputs['AO']
    def done(s, col, rough, metal=0.0, nrm=None):
        s.set(s.b.inputs['Base Color'], col); s.set(s.b.inputs['Roughness'], rough); s.b.inputs['Metallic'].default_value = 0.0; s.metal = metal
        if nrm is not None: s.l(nrm, s.b.inputs['Normal'])
        s.m['metal'] = float(metal); return s.m


def salt(g, col, amt=0.4, dist=0.006):
    """Dried salt and grey wear settling into corners."""
    k = g.math('MULTIPLY', g.step(g.ao(dist), 0.75, 0.35), g.step(g.noise(g.pos(), 260, 5), 0.42, 0.66)); return g.mix(g.math('MULTIPLY', k, amt), col, (0.52, 0.55, 0.54))


def scratches(g, scale=1.0, lo=0.70, hi=0.735):
    a = g.noise(g.pos((900 * scale, 30 * scale, 900 * scale), rot=(0.3, 0.2, 0.15)), 1, 2, 0.4); b = g.noise(g.pos((60 * scale, 800 * scale, 500 * scale), rot=(0.1, 0.5, 0.7)), 1, 2, 0.4)
    m = g.step(g.noise(g.pos(), 22, 2), 0.42, 0.62); return g.math('MULTIPLY', g.math('MAXIMUM', g.step(a, lo, hi), g.step(b, lo, hi)), m)


def wood(name, carbon=False):
    g = G(name); P = g.pos(); X = g.xyz(P)[0]; ax = g.math('ABSOLUTE', X)
    warp = g.noise(g.pos((14, 2.2, 14)), 1, 3, 0.5)
    ply = g.math('GREATER_THAN', ax, 0.0072) # outer plies are cut from another board
    q = g.n('Combine' + 'XYZ'); s = g.xyz(g.pos((170, 5.5, 170))); g.l(g.math('ADD', s[0], g.math('MULTIPLY', ply, 40.0)), q.inputs[0]); g.l(g.math('ADD', s[1], g.math('MULTIPLY', warp, 2.2)), q.inputs[1]); g.l(g.math('ADD', s[2], g.math('MULTIPLY', warp, 9.0)), q.inputs[2])
    grain = g.noise(q.outputs[0], 1, 5, 0.6, 0.35); fine = g.noise(g.pos((1500, 34, 1500)), 1, 3, 0.55); pore = g.step(g.noise(g.pos((2300, 70, 2300), (3, 1, 2)), 1, 2, 0.4), 0.60, 0.70); pore = g.math('MULTIPLY', pore, g.step(grain, 0.4, 0.62))
    base = g.mix(g.step(grain, 0.28, 0.72), (0.085, 0.031, 0.011), (0.46, 0.225, 0.080)); base = g.mix(g.math('MULTIPLY', g.step(fine, 0.35, 0.75), 0.35), base, (0.58, 0.32, 0.13)); base = g.mix(g.math('MULTIPLY', ply, 0.0), base, base)
    core = g.mix(g.step(grain, 0.3, 0.7), (0.085, 0.026, 0.013), (0.24, 0.085, 0.036)); base = g.mix(ply, core, base) # mahogany core between teak cheeks
    lam = g.math('MULTIPLY', g.step(ax, 0.0060, 0.0063), g.step(ax, 0.0075, 0.0072)); base = g.mix(lam, base, (0.018, 0.012, 0.009)) # wenge pin-stripes on the glue lines
    base = g.mix(g.math('MULTIPLY', pore, 0.62), base, (0.045, 0.02, 0.01)); base = g.mix(g.math('MULTIPLY', g.step(g.noise(g.pos((9, 3, 9)), 1, 3), 0.40, 0.7), 0.28), base, (0.10, 0.042, 0.018))
    ed = g.edge(0.0022); wear = g.math('MULTIPLY', ed, g.step(g.noise(g.pos(), 60, 4), 0.42, 0.66)); base = g.mix(g.math('MULTIPLY', wear, 0.55), base, (0.62, 0.42, 0.24)); sc_ = scratches(g, 0.7); base = g.mix(g.math('MULTIPLY', sc_, 0.35), base, (0.60, 0.43, 0.27)); base = salt(g, base, 0.35)
    rough = g.math('ADD', g.math('MULTIPLY', g.noise(g.pos((60, 12, 60)), 1, 3), 0.22), 0.30); rough = g.math('ADD', rough, g.math('MULTIPLY', g.math('MAXIMUM', wear, sc_), 0.2)); rough = g.math('ADD', rough, g.math('MULTIPLY', pore, 0.15))
    if not carbon:
        h = g.math('SUBTRACT', g.math('MULTIPLY', fine, 0.35), g.math('ADD', pore, g.math('MULTIPLY', lam, 0.5))); h = g.math('SUBTRACT', h, g.math('MULTIPLY', sc_, 0.6)); return g.done(base, rough, 0.0, g.bump(h, 0.00022, 1.0, g.bevel(0.0016)))
    # carbon skin: 2x2 twill of 3 mm tows, teak left showing in a strip beside the track
    c = g.pos(rot=(0, 0, math.radians(45))); s = g.xyz(P); u = g.math('MULTIPLY', g.math('ADD', s[1], s[2]), 470.0); v = g.math('MULTIPLY', g.math('SUBTRACT', s[1], s[2]), 470.0)
    iu, iv = g.math('FLOOR', u), g.math('FLOOR', v); fu, fv = g.math('FRACT', u), g.math('FRACT', v); over = g.math('LESS_THAN', g.math('FLOORED_MODULO', g.math('ADD', iu, iv), 4.0), 1.5)
    prof = lambda t: g.math('SUBTRACT', 1.0, g.math('POWER', g.math('ABSOLUTE', g.math('SUBTRACT', g.math('MULTIPLY', t, 2.0), 1.0)), 4.0)); hu, hv = prof(fu), prof(fv); hh = g.math('ADD', g.math('MULTIPLY', over, hu), g.math('MULTIPLY', g.math('SUBTRACT', 1.0, over), hv))
    cc = g.mix(over, (0.016, 0.017, 0.019), (0.040, 0.043, 0.047)); cc = g.mix(g.math('MULTIPLY', g.math('SUBTRACT', 1.0, hh), 0.7), cc, (0.006, 0.006, 0.007))
    top = g.math('MULTIPLY', g.math('LESS_THAN', ax, 0.0118), g.math('GREATER_THAN', s[2], -0.0065)); line = g.math('MULTIPLY', g.step(ax, 0.0112, 0.0114), g.math('MULTIPLY', g.step(ax, 0.0123, 0.0121), g.math('GREATER_THAN', s[2], -0.0065))); cc = g.mix(top, cc, base); cc = g.mix(line, cc, (0.34, 0.20, 0.07)); cc = g.mix(g.math('MULTIPLY', wear, 0.25), cc, (0.2, 0.2, 0.2)); cc = salt(g, cc, 0.25)
    r = g.mix(top, (0.30, 0.30, 0.30), rough); r = g.math('ADD', g.xyz(r)[0], g.math('MULTIPLY', sc_, 0.2)); return g.done(cc, r, 0.0, g.bump(g.math('MULTIPLY', hh, g.math('SUBTRACT', 1.0, top)), 0.00012, 0.7, g.bevel(0.0016)))


def metal(name, col, rough, brushed=(500, 30, 500), wearcol=(0.62, 0.64, 0.65), bev=0.0007, edgewear=0.6, knurl=False):
    g = G(name); br = g.noise(g.pos(brushed), 1, 3, 0.6); s = scratches(g); e = g.math('MULTIPLY', g.edge(bev), g.step(g.noise(g.pos(), 140, 4), 0.38, 0.6)); c = g.mix(g.step(g.noise(g.pos(), 45, 5), 0.35, 0.7), tuple(x * 0.72 for x in col), col)
    c = g.mix(g.math('MULTIPLY', e, edgewear), c, wearcol); c = g.mix(g.math('MULTIPLY', s, 0.4), c, wearcol); c = salt(g, c, 0.55)
    r = g.math('ADD', rough, g.math('MULTIPLY', g.math('SUBTRACT', br, 0.5), 0.35)); r = g.math('ADD', r, g.math('MULTIPLY', g.step(g.noise(g.pos(), 70, 5), 0.5, 0.75), 0.16)); h = g.math('SUBTRACT', g.math('MULTIPLY', br, 0.3), s); nrm = g.bevel(bev)
    if knurl:
        P = g.xyz(g.pos()); w = lambda a: g.math('PINGPONG', a, 1.0); an = g.math('MULTIPLY', g.math('ARCTAN2', P[0], P[2]), 11.0); k = g.math('MULTIPLY', w(g.math('ADD', an, g.math('MULTIPLY', P[1], 900))), w(g.math('SUBTRACT', an, g.math('MULTIPLY', P[1], 900)))); h = g.math('ADD', h, g.math('MULTIPLY', k, 6.0))
    return g.done(c, r, 1.0, g.bump(h, 0.00005, 1.0, nrm))


def polymer(name, col, rough=0.55, stipple=0.0, bev=0.0008, cell=900):
    g = G(name); n = g.noise(g.pos(), cell, 2, 0.5); e = g.math('MULTIPLY', g.edge(bev), g.step(g.noise(g.pos(), 110, 4), 0.42, 0.62)); s = scratches(g); lite = tuple(min(1, x * 2.6 + 0.05) for x in col)
    c = g.mix(g.step(g.noise(g.pos(), 40, 5), 0.3, 0.7), tuple(x * 0.7 for x in col), col); c = g.mix(g.math('MULTIPLY', g.math('MAXIMUM', e, g.math('MULTIPLY', s, 0.7)), 0.45), c, lite); c = salt(g, c, 0.4); h = g.math('MULTIPLY', n, 0.25)
    if stipple:
        v = g.n('TexVoronoi', feature='F1'); g.l(g.pos(), v.inputs['Vector']); v.inputs['Scale'].default_value = 520; h = g.math('ADD', h, g.math('MULTIPLY', g.step(v.outputs[0], 0.62, 0.15), stipple)); c = g.mix(g.step(v.outputs[0], 0.3, 0.75, 0, 0.5), c, tuple(x * 0.35 for x in col))
    r = g.math('ADD', rough, g.math('MULTIPLY', g.math('SUBTRACT', g.noise(g.pos(), 60, 4), 0.5), 0.3)); return g.done(c, r, 0.0, g.bump(h, 0.00025, 1.0, g.bevel(bev)))


def cordage(name, axis, pitch=0.0011):
    """Wound or braided line: ridges along an axis (0 x, 1 y) with a twist."""
    g = G(name); P = g.xyz(g.pos()); u = g.math('MULTIPLY', P[axis], math.pi / pitch); r = g.math('ABSOLUTE', g.math('SINE', g.math('ADD', u, g.math('MULTIPLY', g.noise(g.pos(), 35, 2), 5.0)))); c = g.mix(r, (0.10, 0.095, 0.075), (0.58, 0.56, 0.47)); c = g.mix(g.step(g.noise(g.pos(), 90, 4), 0.45, 0.7, 0, 0.5), c, (0.26, 0.27, 0.19)); return g.done(c, 0.72, 0.0, g.bump(r, 0.0004, 1.0))


M = {
    'wood': wood('wood'), 'carbon': wood('carbon', True), 'steel': metal('steel', (0.42, 0.43, 0.44), 0.34), 'shaft': metal('shaft', (0.40, 0.41, 0.42), 0.30, (900, 20, 900)), 'dark': metal('dark', (0.055, 0.058, 0.062), 0.42), 'alu': metal('alu', (0.11, 0.17, 0.20), 0.36, (60, 500, 500)),
    'bronze': metal('bronze', (0.42, 0.24, 0.09), 0.36, wearcol=(0.75, 0.55, 0.3)), 'poly': polymer('poly', (0.034, 0.036, 0.039)), 'grip': polymer('grip', (0.020, 0.021, 0.022), 0.66, 3.0), 'orange': polymer('orange', (0.62, 0.13, 0.02), 0.45), 'red': metal('red', (0.50, 0.045, 0.02), 0.36, bev=0.0006, knurl=True), 'line': cordage('line', 0), 'braid': cordage('braid', 1, 0.0014),
}


# ---------------------------------------------------------------- the gun
def lerp_table(tab, z): t = np.array(tab); return float(np.interp(z, t[:, 0], t[:, 1]))


def smooth_table(tab, z):
    t = np.array(tab); i = int(np.clip(np.searchsorted(t[:, 0], z) - 1, 0, len(t) - 2)); f = np.clip((z - t[i, 0]) / (t[i + 1, 0] - t[i, 0]), 0, 1); f = f * f * (3 - 2 * f); return float(t[i, 1] * (1 - f) + t[i + 1, 1] * f)


HW = [(-0.905, 0.0140), (-0.80, 0.0162), (-0.60, 0.0155), (-0.42, 0.0168), (-0.27, 0.0172), (-0.12, 0.0188), (0.0, 0.0178), (0.08, 0.0152), (0.15, 0.0165)]
HD = [(-0.905, 0.0235), (-0.80, 0.0270), (-0.60, 0.0262), (-0.42, 0.0262), (-0.29, 0.0315), (-0.12, 0.0330), (0.0, 0.0345), (0.08, 0.0275), (0.15, 0.0315)]


def section(z, grow=0.0, groove=True, k=1.0):
    w, h = smooth_table(HW, z) * k + grow, smooth_table(HD, z) * k + grow; gw = 0.0041; top = 0.0004 + grow; half = []
    half += [(0, -0.0043), (0.0024, -0.0037), (0.0038, -0.0018), (gw, -0.0004), (gw + 0.0007, top)] if groove else [(0, top), (0.003, top), (0.006, top)]
    half += [(w - 0.0068, top - 0.0001), (w - 0.0030, top - 0.0014), (w - 0.0009, top - 0.0046), (w, -0.0100 * k)]
    for a in np.linspace(0, math.pi / 2, 9)[1:]: c, s = math.cos(a), math.sin(a); half.append((w * c ** 0.62, -0.0100 * k - (h - 0.0100 * k) * s ** 0.82 * (0.35 + 0.65 * s ** 0.5)))
    half[-1] = (0, half[-1][1]); L = [(-x, y) for x, y in half[1:-1]][::-1]; return half + L


def stock(name, mat):
    zs = [-0.905, -0.9035, -0.900] + list(np.linspace(-0.89, 0.13, 40)) + [0.140, 0.146, 0.149]; ks = {-0.905: 0.86, -0.9035: 0.94, 0.146: 0.97, 0.149: 0.90}
    rings = [[p(x, y, z) for x, y in section(z, k=ks.get(z, 1.0))] for z in zs]; o = obj(name, *bridge(rings), mat, 48)
    # unrolled UV: u along the stock, v by arc length, seam in the belly
    n = len(rings[0]); per = [np.concatenate([[0], np.cumsum([(r[(k + 1) % n] - r[k]).length for k in range(n)])]) for r in rings]; uv = o.data.uv_layers.new(name='UVMap'); off = len(rings[0]) // 2
    for poly in o.data.polygons:
        idx = [o.data.loops[l].vertex_index for l in poly.loop_indices]; cap = len(idx) > 4; ks_ = [i % n for i in idx]; wrap = max(ks_) - min(ks_) > n / 2 # quad across the profile seam (groove bottom)
        for l, i in zip(poly.loop_indices, idx):
            r, k = divmod(i, n)
            if cap: c = o.data.vertices[i].co; uv.data[l].uv = (0.988 + c.x * 0.3, (0.25 if r == 0 else 0.75) + c.z * 1.2); continue
            s = per[r][n if (wrap and k == 0) else k]; tot = per[r][n]; uv.data[l].uv = (0.004 + (zs[r] - zs[0]) / (zs[-1] - zs[0]) * 0.955, 0.02 + ((s / tot)) * 0.96)
    return o


STOCK = stock('stock', 'wood'); STOCK3 = stock('stock3', 'carbon')
BY = -0.0135; BZ = [-0.843, -0.813, -0.783, -0.753] # rubber holes, the same numbers live in gunModel.js
sect = lambda z, g: [p(x, y, z) for x, y in section(z, g, groove=False)]


def sleeve(name, z0, z1, g, mat, lip=0.0008):
    zs = [(z0, g - lip), (z0 + lip, g), (z1 - lip, g), (z1, g - lip)]; return obj(name, *bridge([sect(z, gg) for z, gg in zs]), mat, 40)


def screw(at, axis, r=0.0032):
    a = Vector(axis).normalized(); s = lathe('screw', [(-0.001, r), (0.0006, r), (0.0011, r * 0.8), (0.0011, r * 0.48), (0.0001, r * 0.44)], at, axis, 'steel', 12); return s


body = [sleeve('muzzle', -0.914, -0.868, 0.0011, 'steel')]
body.append(ring('eye', [(0, 0.0046), (0.0012, 0.0040), (0.024, 0.0040), (0.026, 0.0050), (0.026, 0.0068), (0.0246, 0.0078), (0.0014, 0.0078), (0, 0.0068)], (0, 0.0002, -0.913), (0, 0, 1), 'steel', 20))
body += [tube('cleat', [(s * 0.0135, -0.018, -0.892), (s * 0.0195, -0.0185, -0.896), (s * 0.0215, -0.0185, -0.902)], [0.0024, 0.0021, 0.0024], 'steel', 6, 8) for s in (-1, 1)]
ferr = lambda z, s: ring('ferrule', [(0, 0.0074), (0, 0.0094), (0.0022, 0.0094), (0.0036, 0.0088), (0.0036, 0.0078), (0.0028, 0.0070)], (s * (smooth_table(HW, z) - 0.0012), BY, z), (s, 0, 0), 'steel', 20)
hole = lambda z, s: lathe('bore', [(0, 0.0074), (0.0002, 0.0074)], (s * (smooth_table(HW, z) + 0.0002), BY, z), (s, 0, 0), 'poly', 14)
for z in BZ[:2]: body += [ferr(z, 1), ferr(z, -1), hole(z, 1), hole(z, -1)]
# receiver: steel cheeks either side of the shaft tail, bridge over it, underplate, sights
body.append(box('underplate', (-0.0125, -0.0405, -0.104), (0.0125, -0.0290, 0.030), 'dark', 0.0022, 3))
for s in (-1, 1): body.append(box('cheek', (s * 0.0049 if s > 0 else -0.0108, -0.0005, -0.082), (0.0108 if s > 0 else -0.0049, 0.0050, 0.004), 'dark', 0.0011, 2, taper=lambda q: Vector((q.x, q.y if not (q.z < -0.05 and q.y > 0.002) else 0.0022, q.z)))); body += [screw((s * 0.0078, 0.0046, -0.012), (0, 1, 0), 0.0021), screw((s * 0.0178, -0.018, -0.060), (s, 0, 0)), screw((s * 0.0174, -0.018, 0.018), (s, 0, 0))]
body.append(box('bridge', (-0.0108, 0.0042, -0.026), (0.0108, 0.0078, -0.008), 'dark', 0.0013, 2))
body.append(tube('safety', [(-0.0185, -0.012, -0.030), (-0.0225, -0.0115, -0.032), (-0.0235, -0.009, -0.040), (-0.0232, -0.007, -0.047)], [0.0030, 0.0028, 0.0024, 0.0030], 'bronze', 10, 8)); body.append(lathe('release-pin', [(0, 0.0034), (0.002, 0.0034), (0.003, 0.0026)], (-0.0182, -0.024, -0.112), (-1, 0, 0), 'steel', 14)); body.append(tube('release', [(-0.0205, -0.024, -0.112), (-0.0225, -0.0275, -0.122), (-0.0215, -0.0310, -0.131)], [0.0023, 0.0020, 0.0024], 'bronze', 8, 8))


def grip():
    """Pistol grip: palm swell, finger grooves, raked 14 degrees, flared toe."""
    ts = np.linspace(0, 1, 26); rings = []; n = 24
    for t in ts:
        y = -0.030 - t * 0.106; cz = 0.008 + t * 0.027; hz = 0.0225 + 0.003 * math.sin(t * math.pi) + 0.0035 * max(0, t - 0.86) / 0.14; hx = 0.0128 + 0.0030 * math.sin(min(1, t * 1.15) * math.pi) ** 0.8; e = 1.0 if t < 0.97 else 0.90
        groove = 0.0017 * (0.5 - 0.5 * math.cos((t - 0.10) / 0.80 * 2 * math.pi * 3)) if 0.10 < t < 0.90 else 0; r = []
        for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
            c, s = math.cos(a), math.sin(a); x = hx * math.copysign(abs(c) ** 0.86, c); z = hz * math.copysign(abs(s) ** 0.86, s); z += groove * max(0, -s) ** 1.5; z += (0.006 * max(0, 1 - t / 0.16) ** 2) * (1 if s > 0 else -0.6) * abs(s); r.append(p(x * e, y, cz + z * e))
        rings.append(r)
    return obj('grip', *bridge(rings), 'grip', 50)


body += [grip(), box('gripcap', (-0.0150, -0.1390, 0.010), (0.0150, -0.1335, 0.062), 'poly', 0.0022, 2)]
body.append(tube('guard', [(0, -0.038, -0.098), (0, -0.052, -0.101), (0, -0.075, -0.092), (0, -0.0845, -0.068), (0, -0.084, -0.040), (0, -0.0765, -0.016), (0, -0.069, 0.001)], 0.0046, 'dark', 28, 10, 0.42))
body.append(sleeve('buttpad', 0.141, 0.156, 0.0010, 'poly', 0.0026)); body += [ring('buttring%d' % i, [(0, 0.0118), (0, 0.0132), (0.0012, 0.0136), (0.0024, 0.0132), (0.0024, 0.0118)], (0, -0.0185, 0.1405 + i * 0.0055), (0, 0, 1), 'poly', 8) for i in range(0)]
RC = (0, -0.0790, -0.278) # reel axis
body.append(box('foot', (-0.0060, -0.0400, -0.312), (0.0125, -0.0290, -0.244), 'dark', 0.0020, 2)); body.append(obj('reelarm', *bridge([[p(x + dx, y, RC[2] + z * w) for z, dx in ((-1, 0), (1, 0), (1, 0.0050), (-1, 0.0050))] for x, y, w in ((0.0072, -0.038, 0.020), (0.0125, -0.048, 0.015), (0.0195, -0.058, 0.011), (0.0200, -0.079, 0.0095), (0.0200, -0.088, 0.0050))]), 'dark', 30)); body.append(lathe('axle', [(0, 0.0035), (0.030, 0.0035), (0.031, 0.0066), (0.036, 0.0066), (0.0375, 0.0052)], (-0.012, RC[1], RC[2]), (1, 0, 0), 'steel', 14))
body.append(ring('fairlead', [(0, 0.0022), (0.0008, 0.0016), (0.004, 0.0016), (0.0048, 0.0022), (0.0048, 0.0040), (0, 0.0040)], (0, -0.0425, -0.336), (0, 0, 1), 'steel', 14)); body.append(tube('fairpost', [(0, -0.030, -0.334), (0, -0.0395, -0.334)], 0.0022, 'steel', 3, 8))
BODY = join('body', body)

TRIGGER = join('trigger', [tube('trigger', [(0, -0.031, -0.055), (0, -0.044, -0.0575), (0, -0.056, -0.0560), (0, -0.0665, -0.0500), (0, -0.0715, -0.0465)], [0.0042, 0.0040, 0.0038, 0.0036, 0.0030], 'steel', 14, 10, 0.55)])


def reel(name, R, fl, core, mat, ports):
    """Spool + crank turn together about x. Built round the axis, then placed."""
    P = []; c = Vector(RC); w = 0.0128
    if ports: # flange with lightening holes: a ring, a hub and spokes
        for s in (-1, 1): P.append(ring('rim', [(0, R - 0.0065), (0, R - 0.0012), (0.0006, R), (0.0024, R), (0.003, R - 0.0012), (0.003, R - 0.0065)], c + Vector((s * w - 0.0015, 0, 0)), (1, 0, 0), mat, 40)); P.append(lathe('hub', [(-0.0014, 0.012), (0.0014, 0.012)], c + Vector((s * w, 0, 0)), (1, 0, 0), mat, 20))
        for s in (-1, 1):
            for i in range(6): a = i * math.pi / 3; d = Vector((0, math.cos(a), math.sin(a))); P.append(tube('spoke', [c + Vector((s * w, 0, 0)) + d * 0.010, c + Vector((s * w, 0, 0)) + d * (R - 0.004)], 0.0032, mat, 2, 8, 0.4, smooth=False))
    else:
        for s in (-1, 1): P.append(lathe('flange', [(-0.0014, R - 0.0009), (-0.0007, R), (0.0007, R), (0.0014, R - 0.0009), (0.0014, R - 0.0050), (0.0008, R - 0.0062), (0.0008, 0.0120), (0.0018, 0.0105), (0.0018, 0.004)], c + Vector((s * w, 0, 0)), (s, 0, 0), mat, 36))
    P.append(lathe('wound', [(-w + 0.001, core * 0.985), (-w * 0.5, core), (0, core * 1.012), (w * 0.5, core), (w - 0.001, core * 0.985)], c, (1, 0, 0), 'line', 32))
    x = -w - 0.0030; P.append(obj('crank', *bridge([[p(x + dx, c.y + y + dy * k, c.z) if False else p(x + dx, c.y + y, c.z + dy * k) for dx, dy in ((-0.0017, -1), (0.0017, -1), (0.0017, 1), (-0.0017, 1))] for y, k in ((-0.0085, 0.0040), (-0.004, 0.0066), (0.006, 0.0062), (fl - 0.004, 0.0044), (fl + 0.004, 0.0040))]), 'dark' if not ports else 'steel', 30)); P.append(lathe('nut', [(0, 0.0052), (0.0030, 0.0052), (0.0040, 0.0042)], (x - 0.001, c.y, c.z), (-1, 0, 0), 'orange' if ports else 'steel', 6 if not ports else 16))
    P.append(lathe('knob', [(0, 0.0030), (0.0018, 0.0052), (0.0060, 0.0062), (0.0120, 0.0064), (0.0170, 0.0056), (0.0190, 0.0036)], (x - 0.0015, c.y + fl, c.z), (-1, 0, 0), 'orange' if ports else 'poly', 16)); o = join(name, P); o.data.transform(__import__('mathutils').Matrix.Translation(-p(*c))); o.location = p(*c); return o


REEL_A = reel('reelA', 0.0300, 0.0215, 0.0215, 'poly', False); REEL_B = reel('reelB', 0.0350, 0.0255, 0.0245, 'alu', True)
EXTRA = join('extra', [f(z, s) for z in BZ[2:] for s in (1, -1) for f in (ferr, hole)]) # third and fourth rubber holes, from the second upgrade on

NOTCH = [-0.118, -0.150, -0.182, -0.214]


def spear():
    P = [lathe('shaft', [(0.032, 0.0026), (0.030, 0.0034), (0.006, 0.0034), (0.005, 0.0024), (0.000, 0.0024), (-0.001, 0.0035), (-1.112, 0.0035)], (0, 0, -0.045), (0, 0, 1), 'shaft', 12, (True, False))]; z0 = -1.157
    a = np.linspace(0, 2 * math.pi, 12, endpoint=False); tri = lambda r, z: [p(math.cos(t) * r * (1 if k % 4 else 1) , math.sin(t) * r, z) for k, t in enumerate(a)] # three ground facets
    fac = lambda r, z, f: [p(math.cos(t) * r * (1 - f * (0.5 + 0.5 * math.cos(3 * t))), math.sin(t) * r * (1 - f * (0.5 + 0.5 * math.cos(3 * t))), z) for t in a]; P.append(obj('point', *bridge([fac(0.0035, z0, 0), fac(0.0035, z0 - 0.004, 0.02), fac(0.0030, z0 - 0.016, 0.30), fac(0.0017, z0 - 0.030, 0.34), fac(0.0002, z0 - 0.040, 0.3)]), 'steel', 24))
    for z in NOTCH: P.append(obj('fin', [p(x, y, z + d) for x in (-0.0009, 0.0009) for y, d in ((0.002, -0.013), (0.0088, -0.0015), (0.0094, 0.0012), (0.0060, 0.0016), (0.002, 0.0010))], [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(i, (i + 1) % 5, (i + 1) % 5 + 5, i + 5) for i in range(5)], 'steel', 20))
    # flopper barb, hinged near the point, a little open
    hz = z0 + 0.022; B = [(0, 0.0046, hz - 0.004), (0, 0.0052, hz + 0.012), (0, 0.0066, hz + 0.040), (0, 0.0098, hz + 0.074)]; P.append(tube('barb', B, [0.0030, 0.0032, 0.0030, 0.0012], 'steel', 12, 8, 0.32)); P.append(lathe('hinge', [(-0.0044, 0.0013), (-0.0040, 0.0018), (0.0040, 0.0018), (0.0044, 0.0013)], (0, 0.0040, hz), (1, 0, 0), 'steel', 10)); P.append(ring('collar', [(0, 0.0034), (0, 0.0047), (0.0010, 0.0052), (0.012, 0.0052), (0.013, 0.0047), (0.013, 0.0034)], (0, 0, hz - 0.006), (0, 0, 1), 'steel', 14)); P.append(ring('oring', [(0, 0.0034), (0, 0.0046), (0.0011, 0.0050), (0.0022, 0.0046), (0.0022, 0.0034)], (0, 0, hz + 0.055), (0, 0, 1), 'poly', 12)); return join('spear', P)


SPEAR = spear()
CHARGE = join('charge', [lathe('case', [(0, 0.0052), (0.001, 0.0076), (0.010, 0.0082), (0.012, 0.0100), (0.052, 0.0100), (0.054, 0.0088), (0.056, 0.0088), (0.058, 0.0100), (0.064, 0.0100), (0.068, 0.0088), (0.086, 0.0046), (0.090, 0.0020)], (0, 0, -1.122), (0, 0, -1), 'red', 24), ring('band', [(0, 0.0098), (0, 0.0108), (0.0008, 0.0112), (0.0062, 0.0112), (0.007, 0.0108), (0.007, 0.0098)], (0, 0, -1.150), (0, 0, -1), 'bronze', 24), tube('pin', [(0, 0.009, -1.131), (0.004, 0.016, -1.131), (0, 0.021, -1.131), (-0.004, 0.016, -1.131), (0, 0.009, -1.131)], 0.0007, 'steel', 14, 6)])


def wrap():
    """Shooting line: reel -> release lever -> muzzle cleat and back twice, then up to the shaft."""
    sag = lambda x0, z0, z1, y0, y1, d, n=7: [(x0 - (0.0012 if x0 < 0 else -0.0012) * math.sin(t * math.pi), y0 + (y1 - y0) * t - d * math.sin(t * math.pi), z0 + (z1 - z0) * t) for t in np.linspace(0, 1, n)]
    L = [(0, -0.0575, -0.281), (0, -0.053, -0.300), (0, -0.0425, -0.334), (-0.006, -0.034, -0.31), (-0.0195, -0.0290, -0.18), (-0.0212, -0.0280, -0.128), (-0.0200, -0.0240, -0.128)]; P = [tube('w0', L, 0.0009, 'braid', 30, 6)]
    P.append(tube('w1', sag(-0.0205, -0.128, -0.898, -0.0265, -0.0200, 0.006, 9), 0.0009, 'braid', 26, 6)); P.append(tube('w2', sag(-0.0212, -0.127, -0.898, -0.0235, -0.0172, 0.0035, 9), 0.0009, 'braid', 26, 6)); P.append(tube('w3', sag(0.0205, -0.128, -0.898, -0.0250, -0.0185, 0.004, 9), 0.0009, 'braid', 26, 6)); P.append(tube('w4', [(-0.0212, -0.0185, -0.9035), (-0.010, -0.0265, -0.9155), (0.010, -0.0265, -0.9155), (0.0212, -0.0185, -0.9035)], 0.0009, 'braid', 12, 6)); return join('wrap', P)


WRAP = wrap()
PARTS = [BODY, TRIGGER, REEL_A, REEL_B, EXTRA, SPEAR, CHARGE, WRAP]; ALL = [STOCK, STOCK3] + PARTS
print('TRIS', {o.name: sum(len(q.vertices) - 2 for q in o.data.polygons) for o in ALL})
if PREVIEW:
    for o in (STOCK3, REEL_B, CHARGE): o.hide_render = True
    lib.sheet(os.path.join(lib.ROOT, '.smoke/vm/gun'), views=((200, 22), (160, 18)), res=1400, samples=20, zoom=1.6)
    near = [BODY]; keep = [o for o in sc.objects if o.type == 'MESH']
    from types import SimpleNamespace as NS
    def focus(name, at, dist, az, el):
        cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.lens = 50; cam.data.clip_start = 0.01; sc.collection.objects.link(cam); sc.camera = cam; a, e = math.radians(az), math.radians(el); c = p(*at); cam.location = c + Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * dist; cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler(); k = bpy.data.objects.new('key', bpy.data.lights.new('key', 'SUN')); k.data.energy = 3.4; k.data.angle = 0.1; k.rotation_euler = (0.5, -0.5, 0.3); sc.collection.objects.link(k)
        w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.5, 0.58, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7; sc.world = w; sc.render.resolution_x = 1300; sc.render.resolution_y = 900; sc.cycles.samples = 24; sc.render.filepath = os.path.join(lib.ROOT, f'.smoke/vm/{name}.png'); bpy.ops.render.render(write_still=True); bpy.data.objects.remove(cam); bpy.data.objects.remove(k)
    focus('gun-rear', (0, -0.05, -0.06), 0.42, 205, 28); focus('gun-reel', (0, -0.05, -0.29), 0.30, 200, 12); focus('gun-muzzle', (0, -0.005, -0.90), 0.28, 215, 30); focus('gun-tip', (0, 0, -1.13), 0.16, 200, 25)
    sys.exit(0)


# ---------------------------------------------------------------- bake
SZ = 1024 if 'fast' in A else 2048
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
def select(obs): bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]
select(PARTS); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin=0.003); bpy.ops.object.mode_set(mode='OBJECT')
SEEN = {o.name: [o] for o in ALL}; SEEN['stock'] += [BODY]; SEEN['stock3'] += [BODY, EXTRA]; SEEN['body'] += [STOCK]; SEEN['trigger'] += [BODY, STOCK]; SEEN['extra'] += [STOCK]


def atlas(name, obs, w, h):
    """Bakes colour, normal and AO/roughness/metalness of obs into one image set and gives them one material."""
    IM = {}; mats = {s.material for o in obs for s in o.material_slots}
    for kind, spp in (('DIFFUSE', 6), ('NORMAL', 10), ('ROUGHNESS', 6), ('AO', 48), ('EMIT', 1)):
        img = bpy.data.images.new(f'{name}_{kind.lower()}', w, h, alpha=False); img.colorspace_settings.name = 'sRGB' if kind == 'DIFFUSE' else 'Non-Color'; sc.cycles.samples = spp; tmp = []
        for m in mats:
            nt = m.node_tree; nd = nt.nodes.new('ShaderNodeTexImage'); nd.image = img; nt.nodes.active = nd; tmp.append((nt, nd))
            if kind == 'EMIT': em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = (m['metal'],) * 3 + (1,); nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs[0])
        for i, o in enumerate(obs):
            for x in ALL: x.hide_render = x not in SEEN[o.name]
            select([o]); bpy.ops.object.bake(type=kind, margin=5, use_clear=i == 0, **(dict(pass_filter={'COLOR'}) if kind == 'DIFFUSE' else {}))
        for nt, nd in tmp: nt.nodes.remove(nd)
        img.pack(); IM[kind] = img; print('BAKED', name, kind, flush=True)
    px = lambda i: (lambda a: (i.pixels.foreach_get(a), a.reshape(-1, 4))[1])(np.empty(w * h * 4, np.float32)); ao, orm = px(IM['AO']), None; orm = ao.copy(); orm[:, 1] = px(IM['ROUGHNESS'])[:, 0]; orm[:, 2] = px(IM['EMIT'])[:, 0]; orm[:, 3] = 1
    o_ = bpy.data.images.new(name + '_orm', w, h, alpha=False); o_.colorspace_settings.name = 'Non-Color'; o_.pixels.foreach_set(orm.ravel()); o_.pack(); m = lib.final_material(obs[0], IM['DIFFUSE'], IM['NORMAL'], o_, name=name)
    for o in obs: o.data.materials.clear(); o.data.materials.append(m); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons)); o.data.update()


atlas('wood', [STOCK], SZ, SZ // 4); atlas('carbon', [STOCK3], SZ, SZ // 4); atlas('parts', PARTS, SZ, SZ)
for o in ALL: o.hide_render = o in (STOCK3, REEL_B, CHARGE, EXTRA)
lib.sheet(os.path.join(lib.ROOT, '.smoke/vm/gunfinal'), views=((205, 25),), res=1600, samples=20, zoom=2.2)
for o in ALL: o.hide_render = False
lib.export('speargun', ALL)
