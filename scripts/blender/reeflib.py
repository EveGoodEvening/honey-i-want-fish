"""Numpy side of the reef assets: periodic noise, a triangle builder, vertex AO and orthographic tile renders.

Everything is authored Z up in metres. One material for the whole reef: a vertex says which layer of the texture array it samples.
"""
import bpy, math, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import lib

DIR = os.path.join(lib.OUT, 'reef')
os.makedirs(DIR, exist_ok=True)
LAYERS = ['acro', 'tabletop', 'under', 'porites', 'plate', 'sponge', 'fan', 'whip', 'kelp', 'kelpfar', 'grass', 'polyp', 'tissue', 'crust', 'far0', 'brain']
L = {n: i for i, n in enumerate(LAYERS)}


# ---- images: arrays [row, col, c], row 0 = v 0 (bottom), values as displayed (sRGB)
def smooth(a, b, x):
    x = np.clip((x - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def mix(a, b, t):
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = t[..., None] if isinstance(t, np.ndarray) and t.ndim == 2 else t
    return a + (b - a) * t


def pnoise(n, fx, fy, seed):
    """Tileable value noise in 0..1 with fx, fy cells per tile."""
    g = np.random.default_rng(seed).random((fy, fx))
    x = np.arange(n) / n * fx; y = np.arange(n) / n * fy
    i, j = x.astype(int), y.astype(int); u, v = x - i, y - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a, b = g[j % fy], g[(j + 1) % fy]
    r = lambda q: q[:, i % fx] * (1 - u) + q[:, (i + 1) % fx] * u
    return r(a) * (1 - v)[:, None] + r(b) * v[:, None]


def pfbm(n, fx, fy, seed, o=5):
    s = np.zeros((n, n)); a = 0.5; t = 0
    for i in range(o):
        if max(fx, fy) << i > n // 2: break
        s += a * pnoise(n, fx << i, fy << i, seed + i * 31); t += a; a *= 0.5
    return s / t


def blur(h, s):
    n, m = h.shape
    fy, fx = np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(m)[None]
    return np.fft.irfft2(np.fft.rfft2(h) * np.exp(-2 * (math.pi * s) ** 2 * (fx * fx + fy * fy)), s=h.shape)


def scatter(n, seed, tries=30, aniso=(1, 1)):
    """n points on the unit torus, best-candidate (blue noise)."""
    r = np.random.default_rng(seed); P = np.zeros((n, 2)); P[0] = r.random(2); A = np.array(aniso, float)
    for i in range(1, n):
        c = r.random((tries, 2)); d = np.abs(c[:, None] - P[None, :i]); d = np.minimum(d, 1 - d) * A
        P[i] = c[np.argmax((d ** 2).sum(-1).min(1))]
    return P


def worley(n, P, reach, aniso=(1, 1)):
    """F1, F2 (tile units) and nearest id for tileable points P."""
    f1 = np.full((n, n), 9.0); f2 = f1.copy(); idx = np.zeros((n, n), int); w = int(reach * n) + 1
    o = np.arange(-w, w + 1)
    for k, (px, py) in enumerate(P):
        cx, cy = int(px * n), int(py * n); jj, ii = (cy + o) % n, (cx + o) % n
        d = np.hypot(((cx + o + 0.5) / n - px)[None] * aniso[0], ((cy + o + 0.5) / n - py)[:, None] * aniso[1]); ix = np.ix_(jj, ii)
        a, b, c = f1[ix], f2[ix], idx[ix]; near = d < a
        f2[ix] = np.where(near, a, np.minimum(b, d)); f1[ix] = np.where(near, d, a); idx[ix] = np.where(near, k, c)
    return f1, f2, idx


def relief(h, px):
    """Height in pixels -> tangent normal (0..1 encoded) and a cavity AO."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * px; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * px
    l = np.sqrt(dx * dx + dy * dy + 1); N = np.stack([-dx / l, -dy / l, 1 / l], -1) * 0.5 + 0.5
    ao = np.ones_like(h)
    for s, k in ((2, .22), (6, .16), (16, .1)): ao *= np.exp(-np.maximum(blur(h, s) - h, 0) * px * k / s * 4)
    return N, ao


def save_tile(name, col, nrm, alpha=None):
    n = col.shape[0]; a = np.ones((n, n)) if alpha is None else alpha
    np.savez_compressed(os.path.join(DIR, name + '.npz'), c=np.clip(col, 0, 1).astype(np.float32), n=nrm.astype(np.float32), a=a.astype(np.float32))
    png(os.path.join(DIR, name + '_c.png'), np.dstack([col, np.ones((n, n))]))
    png(os.path.join(DIR, name + '_n.png'), np.dstack([nrm[..., 0], nrm[..., 1], a, np.ones((n, n))]))
    print('TILE', name, 'mean', np.round((col * a[..., None]).sum((0, 1)) / a.sum(), 3), 'cover', round(float(a.mean()), 3))


def load_tile(name):
    return np.load(os.path.join(DIR, name + '.npz'))


def png(path, px):
    h, w = px.shape[:2]; im = bpy.data.images.new('t', w, h, alpha=True); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.clip(px, 0, 1).astype(np.float32).ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)


# ---- geometry
class Geo:
    """Triangle soup with shared vertices: p, n, uv, c (tint, 0.5 = the texture as painted), s sway (metres of swing), l layer."""

    def __init__(s): s.P, s.N, s.U, s.C, s.S, s.L, s.F, s.k = [], [], [], [], [], [], [], 0

    def add(s, P, N, U, F, layer, c=(.5, .5, .5), sway=0.0):
        m = len(P); P = np.asarray(P, float)
        s.P.append(P); s.N.append(np.asarray(N, float)); s.U.append(np.asarray(U, float)); s.C.append(np.broadcast_to(np.asarray(c, float), (m, 3)).copy())
        s.S.append(np.broadcast_to(np.asarray(sway, float), (m,)).copy()); s.L.append(np.full(m, L[layer] if isinstance(layer, str) else layer)); s.F.append(np.asarray(F, int) + s.k); s.k += m

    def merge(s, o, M=np.eye(3), t=(0, 0, 0), tint=(1, 1, 1)):
        P, N, U, C, S, La, F = o.arrays(); s.P.append(P @ M.T + np.array(t)); s.N.append(N @ M.T); s.U.append(U); s.C.append(C * np.array(tint)); s.S.append(S); s.L.append(La); s.F.append(F + s.k); s.k += len(P)

    def arrays(s):
        N = np.concatenate(s.N); N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        return [np.concatenate(s.P), N, np.concatenate(s.U), np.concatenate(s.C), np.concatenate(s.S), np.concatenate(s.L), np.concatenate(s.F)]

    @property
    def tris(s): return sum(len(f) for f in s.F)


def unit(v): v = np.asarray(v, float); return v / max(np.linalg.norm(v), 1e-9)


def frames(P):
    T = np.gradient(P, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    a = np.array([1.0, 0, 0]) if abs(T[0][0]) < .8 else np.array([0, 1.0, 0]); X = np.zeros_like(P); X[0] = unit(np.cross(T[0], a))
    for i in range(1, len(P)): x = X[i - 1] - T[i] * (X[i - 1] @ T[i]); X[i] = unit(x)
    return T, X, np.cross(T, X)


def tube(g, P, R, sides, layer, c0=(.5, .5, .5), c1=None, us=1, vs=1.0, v0=0.0, cap=1.0, sway=(0, 0), lump=None):
    """Swept tube. us: texture repeats around, vs: per metre. cap: height of the closing dome in radii (0 = open)."""
    P, R = np.asarray(P, float), np.asarray(R, float)
    if cap and sides >= 6: d = unit(P[-1] - P[-2]) * R[-1] * cap; P = np.r_[P, [P[-1] + d * .62]]; R = np.r_[R, R[-1] * .74]; cap *= .52  # rounded shoulder
    n = len(P); T, X, Y = frames(P); a = np.linspace(0, 2 * math.pi, sides + 1); ca, sa = np.cos(a), np.sin(a)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; t = s / max(s[-1], 1e-9)
    D = X[:, None] * ca[None, :, None] + Y[:, None] * sa[None, :, None]
    RR = R[:, None] * (1 + (lump(a[None], t[:, None]) if lump else 0)); V = P[:, None] + D * RR[..., None]
    dr = np.gradient(R, s) if n > 1 else np.zeros(n); Nn = D - T[:, None] * np.clip(dr, -2, 2)[:, None, None]
    U = np.stack(np.broadcast_arrays(np.linspace(0, us, sides + 1)[None], (v0 + s * vs)[:, None]), -1)
    c1 = c0 if c1 is None else c1; C = np.asarray(c0)[None] + (np.asarray(c1) - np.asarray(c0))[None] * (t ** 1.5)[:, None]
    C = np.repeat(C[:, None], sides + 1, 1); S = np.repeat((sway[0] + (sway[1] - sway[0]) * t)[:, None], sides + 1, 1)
    w = sides + 1; i, j = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing='ij'); q = (i * w + j).ravel()
    F = np.r_[np.c_[q, q + 1, q + w + 1], np.c_[q, q + w + 1, q + w]]
    V, Nn, U, C, S = [x.reshape(-1, x.shape[-1]) if x.ndim == 3 else x.ravel() for x in (V, Nn, U, C, S)]
    if cap:
        k = len(V); b = (n - 1) * w; V = np.r_[V, [P[-1] + T[-1] * R[-1] * cap]]; Nn = np.r_[Nn, [T[-1]]]; U = np.r_[U, [[us / 2, v0 + s[-1] * vs + .05]]]; C = np.r_[C, [c1]]; S = np.r_[S, [sway[1]]]
        F = np.r_[F, np.c_[b + np.arange(sides), b + np.arange(sides) + 1, np.full(sides, k)]]
    ring = V[(n - 1) * w:n * w].copy(); g.add(V, Nn, U, F, layer, C, S); return ring, T[-1]


def lip(g, ring, d, steps, layer, us):
    """Continue an open tube inwards: steps = (height along d, radius factor, tint) from the last ring; gives sponges a rolled lip and a dark throat."""
    e = ring[:-1].mean(0); P = np.array([e + (ring - e) * k + d * h for h, k, _c in steps]); m = len(ring); v = np.r_[0, np.cumsum([np.hypot(b[0] - a[0], (b[1] - a[1]) * .06) for a, b in zip(steps, steps[1:])])]
    U = np.stack(np.broadcast_arrays(np.linspace(0, us, m)[None], v[:, None] * 3), -1); C = np.array([np.full((m, 3), c) for *_x, c in steps]); N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); N[:, [0, -1]] = (N[:, [0]] + N[:, [-1]]) / 2; grid(g, P, U, layer, C, N=N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9))


def grid(g, P, U, layer, C=(.5, .5, .5), S=0.0, flip=False, N=None):
    """Parametric patch P[i, j, 3] with smooth normals."""
    P = np.asarray(P, float); n, m = P.shape[:2]
    if N is None:
        N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        if flip: N = -N
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'); q = (i * m + j).ravel(); F = np.r_[np.c_[q, q + 1, q + m + 1], np.c_[q, q + m + 1, q + m]]
    if flip: F = F[:, ::-1]
    C = np.broadcast_to(np.asarray(C, float), (n, m, 3)).reshape(-1, 3); S = np.broadcast_to(np.asarray(S, float), (n, m)).ravel()
    g.add(P.reshape(-1, 3), N.reshape(-1, 3), np.asarray(U, float).reshape(-1, 2), F, layer, C, S)


def to_object(name, A):
    P, N, U, C, S, La, F = A; me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.astype(np.float32).ravel())
    me.loops.add(len(F) * 3); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, len(F) * 3, 3, dtype=np.int32))
    me.update(calc_edges=True); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); f = F.ravel()
    U = U - np.floor(U.min(0)); assert U.max() <= 16, (name, U.max(0)); U = U / 16  # 0..1 so it quantizes; the shader multiplies by 16
    uv = me.uv_layers.new(name='uv'); uv.data.foreach_set('uv', U[f].astype(np.float32).ravel())
    # rgb = tint x AO; alpha free
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[C, np.ones(len(P))].astype(np.float32).ravel()); me.color_attributes.active_color = ca
    d = me.attributes.new('_DAT', 'FLOAT2', 'POINT'); d.data.foreach_set('vector', np.c_[S / 4, (La + .5) / 16].astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(N.astype(np.float32)); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def ao(A, rays=40, dist=0.5, floor=0.05, strength=1.0, ground=True, lift=.004, occluder=None):
    """Sky-weighted vertex occlusion (rays towards the light count more than rays towards the sand). Multiplies the tint in place."""
    P, N, U, C, S, La, F = A; T = occluder if occluder is not None else A
    tree = BVHTree.FromPolygons([tuple(p) for p in T[0]], [tuple(int(k) for k in f) for f in T[6]]); r = np.random.default_rng(1)
    k = np.arange(rays) + .5; z = 1 - 2 * k / rays; ph = k * 2.399963; D = np.c_[np.sqrt(1 - z * z) * np.cos(ph), np.sqrt(1 - z * z) * np.sin(ph), z]; out = np.zeros(len(P))
    for i in range(len(P)):
        n = N[i]; w = np.maximum(D @ n, 0) * (.55 + .45 * D[:, 2]) ; ok = np.nonzero(w > .02)[0]; o = Vector(P[i] + n * lift); s = t = 0.0
        for q in ok:
            d = D[q]; t += w[q]; h = tree.ray_cast(o, Vector(d), dist)[3]
            if ground and d[2] < -1e-3 and P[i, 2] > 0: hg = P[i, 2] / -d[2]; h = min(h, hg) if h is not None else (hg if hg < dist else None)
            s += w[q] * (1 if h is None else (h / dist) ** .8 * .8)
        out[i] = s / max(t, 1e-6)
    v = np.maximum(floor, 1 - (1 - np.minimum(out * 1.12, 1)) * strength); A[3] = C * v[:, None]; return v


# ---- renders
def _pass_material(kind, dist, flat):
    m = bpy.data.materials.new('p_' + kind); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    if kind == 'c': a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; nt.links.new(a.outputs[0], e.inputs[0])
    if kind == 'n':
        a = nt.nodes.new('ShaderNodeNewGeometry'); x = nt.nodes.new('ShaderNodeVectorTransform'); x.vector_type = 'NORMAL'; x.convert_from = 'WORLD'; x.convert_to = 'CAMERA'; v = nt.nodes.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = (.5, .5, -.5); v.inputs[2].default_value = (.5, .5, .5)
        nt.links.new(a.outputs['Normal'], x.inputs[0]); nt.links.new(x.outputs[0], v.inputs[0]); nt.links.new(v.outputs[0], e.inputs[0])
    if kind == 'a': a = nt.nodes.new('ShaderNodeAmbientOcclusion'); a.samples = 8; a.inputs['Distance'].default_value = dist; nt.links.new(a.outputs['AO'], e.inputs[0])
    return m


def ortho(size, loc, rot, w, passes='cna', dist=0.1, spp=24, h=None):
    """Orthographic emission renders of the scene -> dict of [size, size, 4] arrays (row 0 = bottom)."""
    sc = bpy.context.scene; cam = bpy.data.objects.new('oc', bpy.data.cameras.new('oc')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(w, h or w); cam.location = loc; cam.rotation_euler = rot; cam.data.clip_end = 100; sc.collection.objects.link(cam); sc.camera = cam
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.render.film_transparent = True; sc.view_settings.view_transform = 'Raw'
    sc.render.resolution_x = size; sc.render.resolution_y = size if h is None else round(size * h / w); sc.render.resolution_percentage = 100; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '32'; out = {}
    for k in passes:
        sc.cycles.samples = spp if k != 'a' else spp * 2; bpy.context.view_layer.material_override = _pass_material(k, dist, False); f = os.path.join(DIR, f'_tmp{os.getpid()}.exr'); sc.render.filepath = f; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color'; a = np.zeros(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); out[k] = a.reshape(im.size[1], im.size[0], 4).astype(float); bpy.data.images.remove(im); os.remove(f)
    bpy.context.view_layer.material_override = None; bpy.data.objects.remove(cam); return out


def unpremul(a): return a[..., :3] / np.maximum(a[..., 3:], 1e-4), a[..., 3]


def bleed(c, a, it=24):
    """Grow colour into the transparent area so mips do not pull in black."""
    w = (a > .5).astype(float); c = c * w[..., None]; s = 1.0; C, W = c.copy(), w.copy()
    for _ in range(9):
        b = np.stack([blur(c[..., i], s) for i in range(c.shape[2])], -1); bw = np.maximum(blur(w, s), 0); m = (W < .5) & (bw > 1e-3); C[m] = b[m] / bw[m][:, None]; W[m] = 1; s *= 2
    return np.clip(C, 0, 1)
