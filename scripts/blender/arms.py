"""Diver's arm: neoprene glove, wetsuit sleeve, wrist computer, armature. scripts/blender/run.sh arms [preview]

The hand's anatomy comes from "Fps arms" by DJMaesen (CC BY 4.0, .assets-raw/objaverse/arms); everything on top of it (neoprene
volume, seams, grip print, sleeve, computer, textures, rig) is made here. One LEFT arm is exported; the game mirrors it.
Frame (game axes): wrist joint at the origin, fingers to -z, palm to +x, thumb up. In Blender: fingers +y, palm +x, thumb +z.
"""
import bpy, bmesh, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import lib
from mathutils import Vector, Matrix

A = lib.args(); PREVIEW = 'preview' in A; VOX = 0.0011 if 'fast' in A else 0.0007
sc = lib.reset(); rng = np.random.default_rng(3)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
W = np.array([19.6, -25.0, -0.4]) # wrist in the source model, cm
canon = lambda q: np.array([-(q[0] - W[0]), -(q[1] - W[1]), q[2] - W[2]]) * 0.01


def link(name, me): o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def coords(me): a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def setco(me, P): me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.update()
def edges(me): e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); return e.reshape(-1, 2)
def normals(me): a = np.empty(len(me.vertices) * 3, np.float32); me.vertex_normals.foreach_get('vector', a); return a.reshape(-1, 3).astype(float)
def smooth(P, E, it, k=0.5, w=None):
    n = len(P); deg = np.bincount(E.ravel(), minlength=n)[:, None]
    for _ in range(it):
        S = np.stack([np.bincount(E[:, 0], P[E[:, 1], i], n) + np.bincount(E[:, 1], P[E[:, 0], i], n) for i in range(P.shape[1])], 1) / deg; P = P + (S - P) * (k if w is None else k * w[:, None])
    return P


# ---------------------------------------------------------------- hand volume
bpy.ops.import_scene.gltf(filepath=os.path.join(lib.ROOT, '.assets-raw/objaverse/arms/m.glb')); src = next(o for o in sc.objects if o.type == 'MESH'); bm = bmesh.new(); bm.from_mesh(src.data); bm.transform(src.matrix_world); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x < 0], context='VERTS')
for v in bm.verts: v.co = canon(v.co)
cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, -0.0235, 0), plane_no=(0, -1, 0), clear_outer=True); ed = [e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]; bmesh.ops.holes_fill(bm, edges=ed, sides=0); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new('hand'); bm.to_mesh(me); bm.free()
for o in list(sc.objects): bpy.data.objects.remove(o)
H = link('hand', me); s = H.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 2; r = H.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = VOX; r.adaptivity = 0; lib.apply_modifiers(H); me = H.data
E = edges(me); P = smooth(coords(me), E, int(26 * (0.0007 / VOX) ** 2)); setco(me, P); P = P + normals(me) * 0.0011; cz_ = 0.0012; kz = 1 - 0.13 * sm(0.006, -0.012, P[:, 1]); P[:, 2] = cz_ + (P[:, 2] - cz_) * kz; setco(me, P); print('HI', len(P), P.min(0), P.max(0))

# ---------------------------------------------------------------- finger centre lines: [base joint, mid, end joint, tip] refined on the mesh
RAW = { # tip, base knuckle (source model cm, read off orthographic renders)
    'thumb': ((10.6, -34.7, 3.9), (16.9, -26.6, 2.6)), 'index': ((13.5, -43.8, -2.2), (19.2, -33.7, 1.2)), 'middle': ((12.4, -43.2, -5.6), (19.4, -33.1, -1.3)), 'ring': ((12.4, -40.6, -8.2), (19.2, -32.3, -3.7)), 'pinky': ((13.2, -37.0, -9.7), (18.8, -31.0, -6.0))}
JOINT = {'thumb': (0, 0.44, 0.74, 1), 'index': (0, 0.44, 0.72, 1), 'middle': (0, 0.44, 0.72, 1), 'ring': (0, 0.44, 0.72, 1), 'pinky': (0, 0.43, 0.70, 1)}
LINE = {}; n0 = smooth(normals(me), E, 12); n0 /= np.linalg.norm(n0, axis=1)[:, None]; AX = {f: P - n0 * (0.0115 if f == 'thumb' else 0.0098 if f != 'pinky' else 0.0088) for f in RAW}
for f, (tip, base) in RAW.items():
    T, B = canon(tip), canon(base); pts = []; N = 24
    for i in range(N + 1):
        u = i / N; g = T + (B - T) * u; d = (B - T) / np.linalg.norm(B - T)
        if pts: g = pts[-1] + (B - pts[-1]) / (N + 1 - i) # from the last centre straight to the knuckle
        if 0.05 < u < 0.60:
            for _ in range(10): # every bit of skin votes for the axis one finger radius below it; the neighbour's votes land too far off to count
                q = AX[f] - g; near = (np.abs(q @ d) < 0.004) & (np.linalg.norm(q, axis=1) < (0.0085 if u > 0.12 else 0.012))
                if near.sum() > 20: m_ = AX[f][near].mean(0); g = g + (m_ - g) - d * ((m_ - g) @ d)
        pts.append(g)
    L = np.array(pts[::-1]); L = np.vstack([L[0], (L[:-2] + 2 * L[1:-1] + L[2:]) / 4, L[-1]]); LINE[f] = L; print(f, 'len', round(float(np.linalg.norm(np.diff(L, axis=0), axis=1).sum() * 100), 2), 'cm')
FN = list(LINE); PALM = {f: np.array([1.0, 0, 0]) for f in FN}
JP = {}
for f, L in LINE.items():
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]); JP[f] = np.array([[np.interp(j * s[-1], s, L[:, k]) for k in range(3)] for j in JOINT[f]])
v = 0.55 * JP['middle'][1] + 0.45 * JP['ring'][1] - JP['thumb'][2]; PALM['thumb'] = v / np.linalg.norm(v) # the thumb closes towards the fingers


def param(P):
    """Per finger: distance to its bones, length along them, lateral offset, palm-side component of the radius."""
    out = {}
    for f in FN:
        J = JP[f]; best = np.full(len(P), 1e9); t = np.zeros(len(P)); lat = np.zeros(len(P)); up = np.zeros(len(P)); acc = 0
        for i in range(3):
            a, d = J[i], J[i + 1] - J[i]; l = np.linalg.norm(d); d = d / l; q = P - a; u = q @ d; uc = np.clip(u, None if i == 0 else 0, None if i == 2 else l) if i else np.minimum(u, l); uu = np.clip(u, 0, l); dist = np.linalg.norm(q - uu[:, None] * d, axis=1); n = PALM[f] - d * (PALM[f] @ d); n /= np.linalg.norm(n); x = np.cross(d, n); m = dist < best
            best[m] = dist[m]; t[m] = acc + uc[m]; lat[m] = (q @ x)[m]; up[m] = (q @ n)[m]; acc += l
        out[f] = (best, t, lat, up, acc)
    return out


def weights(P):
    """Analytic skinning: along each finger over the joints, across fingers by distance, thumb root into the palm, wrist into the forearm."""
    pr = param(P); names = ['hand', 'fore'] + [f + c for f in FN for c in 'abc']; w = np.zeros((len(P), len(names))); D = np.stack([pr[f][0] for f in FN], 1); dm = D.min(1, keepdims=True); mem = np.exp(-(D - dm) / 0.0022); mem /= mem.sum(1, keepdims=True)
    for i, f in enumerate(FN):
        d, t, lat, up, L = pr[f]; l1, l2 = [np.linalg.norm(JP[f][k + 1] - JP[f][k]) for k in (0, 1)]
        if f == 'thumb': a = sm(-0.006, 0.026, t) * sm(0.030, 0.014, d); m = np.where(D[:, i:i + 1].ravel() <= dm.ravel() + 0.004, 1, 0) * mem[:, i]; a = a * np.maximum(m, 0)
        else: a = sm(-0.007, 0.014, t) * mem[:, i] * sm(0.030, 0.022, d)
        b = sm(l1 - 0.0075, l1 + 0.0075, t); c = sm(l1 + l2 - 0.0065, l1 + l2 + 0.0065, t); k = 2 + i * 3; w[:, k] = a * (1 - b); w[:, k + 1] = a * b * (1 - c); w[:, k + 2] = a * b * c
    rest = np.clip(1 - w.sum(1), 0, 1); fo = sm(0.004, -0.026, P[:, 1]); w[:, 0] = rest * (1 - fo); w[:, 1] = rest * fo; return names, w / w.sum(1, keepdims=True)


# ---------------------------------------------------------------- low mesh first, from the clean volume
LOW = link('low', me.copy()); d = LOW.modifiers.new('d', 'DECIMATE'); d.ratio = 6200 / (len(me.polygons) * 2); lib.apply_modifiers(LOW)

# ---------------------------------------------------------------- glove details as real displacement + vertex colour
Nn = normals(me); NS = smooth(Nn, E, int(40 * (0.0007 / VOX) ** 2)); NS /= np.linalg.norm(NS, axis=1)[:, None]; pr = param(P); D = np.stack([pr[f][0] for f in FN], 1); own = D.argmin(1); isf = np.zeros(len(P)); palm = NS @ np.array([1.0, 0, 0]); U = P[:, 1].copy(); V = P[:, 2].copy(); crease = np.zeros(len(P)); pad = np.zeros(len(P)); side = np.zeros(len(P)); cap = np.zeros(len(P)); ring_ = np.zeros(len(P))
for i, f in enumerate(FN):
    d, t, lat, up, L = pr[f]; J = JP[f]; m = own == i; k = np.where(m, sm(0.012, 0.026, t) if f != 'thumb' else sm(0.020, 0.034, t), 0); isf = np.maximum(isf, k); rr = np.hypot(lat, up) + 1e-6; palm = np.where(m, palm * (1 - k) + (up / rr) * k, palm); U = np.where(k > 0.5, t, U); V = np.where(k > 0.5, lat, V); l1, l2 = [np.linalg.norm(J[q + 1] - J[q]) for q in (0, 1)]
    for jt in (l1, l1 + l2): # flex creases: three on the knuckle, one deep in the palm side
        for o_ in (-0.0032, 0, 0.0032): crease += np.where(m, np.exp(-((t - jt - o_) / 0.0007) ** 2) * sm(0.15, 0.75, -palm) * k, 0) * 0.8
        crease += np.where(m, np.exp(-((t - jt) / 0.0011) ** 2) * sm(0.3, 0.8, palm) * k, 0) * 1.2
    j3 = l1 + l2 + 0.0055; cap = np.maximum(cap, np.where(m, sm(j3 - 0.0003, j3 + 0.0003, t) * k, 0)); ring_ = np.maximum(ring_, np.where(m, np.exp(-((t - j3) / 0.0007) ** 2) * k, 0)); crease += np.where(m, np.exp(-((t - l1 - l2) / 0.0010) ** 2) * k, 0) * 0.5 # sewn-on finger ends, so that a curled finger still reads as joints
    if f != 'thumb': pad = np.maximum(pad, np.where(m, sm(0.55, 0.9, -palm) * sm(0.008, 0.012, t) * sm(l1 - 0.007, l1 - 0.011, t) * k, 0))
body = 1 - isf; palmar = sm(0.10, 0.22, palm) * sm(0.004, 0.012, P[:, 1]) # printed grip coat
seam = np.exp(-(palm * 0.0092 / 0.00055) ** 2) * sm(-0.002, 0.006, P[:, 1]); sg = sm(0.0021, 0.0013, np.abs(palm) * 0.0092) # flat-lock seam round every finger
pitch = 0.0033; row = np.round(V / (pitch * 0.866)); du = U - (np.round(U / pitch - 0.5 * (row % 2)) + 0.5 * (row % 2)) * pitch; dv = V - row * pitch * 0.866; dots = sm(0.00115, 0.00080, np.hypot(du, dv)) * palmar * sm(0.40, 0.55, palm) * np.maximum(isf, sm(0.62, 0.80, NS[:, 0]))
y = P[:, 1]; hem = sm(-0.0165, -0.0172, y); hemline = np.exp(-((y + 0.0165) / 0.0006) ** 2); strap = sm(-0.0025, -0.0032, y) * sm(-0.0140, -0.0133, y); back = sm(-0.35, -0.55, palm) * body * sm(0.012, 0.018, y) * sm(0.075, 0.066, y + np.abs(P[:, 2] + 0.012) * 0.25); edge = np.exp(-((palm + 0.45) * 0.02 / 0.0007) ** 2) * body * sm(0.012, 0.018, y) * sm(0.075, 0.066, y) * sm(0.020, 0.012, P[:, 2])
wr = np.sin(P[:, 1] * 420 + 3 * np.sin(P[:, 2] * 60 + 1) + P[:, 0] * 40); wrk = (sm(0.2, 1, wr) * 0.0005) * sm(-0.014, 0.0, y) * sm(0.026, 0.010, y) # soft folds where the wrist bends
disp = -0.00055 * seam - 0.00050 * crease + 0.00042 * dots + 0.00045 * pad + 0.0008 * hem - 0.0006 * hemline + 0.0011 * strap - 0.0003 * edge + 0.0003 * back - wrk + 0.00025 * palmar + 0.00030 * cap - 0.00065 * ring_
setco(me, P + NS * disp[:, None])
mixc = lambda c, k, b: c * (1 - k[:, None]) + np.array(b) * k[:, None]
C = np.tile(np.array([0.040, 0.044, 0.050]), (len(P), 1)); C = mixc(C, back, (0.090, 0.102, 0.112)); C = mixc(C, pad, (0.075, 0.085, 0.094)); C = mixc(C, palmar, (0.030, 0.032, 0.034)); C = mixc(C, isf * 0.6, (0.062, 0.069, 0.077)); C = mixc(C, cap, (0.088, 0.098, 0.107)); C = mixc(C, dots * (1 - 0.6 * cap), (0.105, 0.110, 0.112)); stitch = sg * sm(-0.2, 0.3, np.sin(U * 2 * math.pi / 0.0021)) * (1 - seam) * sm(0.0, 0.006, y); C = mixc(C, stitch * 0.7, (0.16, 0.17, 0.17)); C = mixc(C, seam * 0.7, (0.015, 0.016, 0.018)); C = mixc(C, edge * 0.8, (0.45, 0.10, 0.018)); C = mixc(C, np.clip(ring_, 0, 1) * 0.8, (0.016, 0.017, 0.019)); C = mixc(C, strap, (0.030, 0.031, 0.033)); C = mixc(C, hem, (0.42, 0.095, 0.018)); C = mixc(C, np.clip(crease, 0, 1) * 0.55, (0.012, 0.013, 0.014)); fade = sm(0.75, 1.0, np.abs(palm)) * (0.5 + 0.5 * np.sin(P @ np.array([310, 190, 260]))) * 0.25 * isf; C = mixc(C, fade, (0.12, 0.125, 0.125)) # rubbed finger pads
R = 0.78 - 0.20 * palmar - 0.12 * dots - 0.1 * strap


def paint(me, C, R):
    a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.hstack([C, np.ones((len(C), 1))]).astype(np.float32).ravel()); q = me.attributes.new('rgh', 'FLOAT', 'POINT'); q.data.foreach_set('value', np.asarray(R, np.float32))


paint(me, C, R)
# ---------------------------------------------------------------- sleeve: a loft from inside the cuff to beyond the elbow
SL = np.array([[-0.0140, .0325, .0245], [-0.030, .0322, .0252], [-0.050, .0330, .0275], [-0.085, .0370, .0330], [-0.130, .0415, .0388], [-0.190, .0445, .0430], [-0.250, .0455, .0450], [-0.300, .0475, .0480], [-0.420, .0500, .0500]]); CEN = np.array([(P[np.abs(y + 0.020) < 0.002].min(0) + P[np.abs(y + 0.020) < 0.002].max(0)) / 2])[0]; ext = P[np.abs(y + 0.012) < 0.002]; print('cuff', CEN, (ext.max(0) - ext.min(0)) / 2)


def sleeve(nu, nv, detail):
    ys = np.linspace(SL[0, 0], SL[-1, 0], nu) if detail else np.concatenate([np.linspace(-0.014, -0.05, 6), np.linspace(-0.07, -0.42, 10)]); v, c, r = [], [], []
    for yy in ys:
        a = np.linspace(0, 2 * math.pi, nv, endpoint=False); rz = np.interp(-yy, -SL[:, 0], SL[:, 1]); rx = np.interp(-yy, -SL[:, 0], SL[:, 2]); s_ = -yy; cx, cz = CEN[0] + 0.004 * sm(0.03, 0.2, s_), CEN[2] - 0.006 * sm(0.03, 0.2, s_)
        n = np.stack([np.cos(a), np.zeros(nv), np.sin(a)], 1); d = np.zeros(nv)
        if detail:
            f1 = sm(0.35, 1.0, np.sin(s_ * 95 + 1.7 * np.sin(a * 2 + 1) + 0.9 * np.sin(a * 3 + s_ * 40))) * (0.35 + 0.65 * sm(0.2, 0.9, np.cos(a - 0.6 + 2.2 * math.sin(s_ * 19)))); d -= 0.0017 * f1 * (0.35 + 0.65 * sm(0.09, 0.19, s_)); d += 0.0010 * np.sin(s_ * 52 + a * 2) * sm(0.05, 0.14, s_)
            sd = np.abs(np.angle(np.exp(1j * (a - math.pi)))) * rx; sd2 = np.abs(np.angle(np.exp(1j * (a + 0.35)))) * rx; pan = sm(0.0131, 0.0126, sd); line = np.exp(-((sd - 0.0130) / 0.0006) ** 2) + np.exp(-(sd2 / 0.0006) ** 2); d -= 0.0007 * line; st = (sm(0.0019, 0.0012, np.abs(sd - 0.0130)) + sm(0.0019, 0.0012, sd2)) * (math.sin(s_ * 2 * math.pi / 0.0022) > 0) * (1 - np.clip(line, 0, 1))
            col = np.tile(np.array([0.046, 0.058, 0.070]), (nv, 1)); sd0 = np.abs(np.angle(np.exp(1j * a))) * rx; pan0 = sm(0.0166, 0.0160, sd0); line0 = np.exp(-((sd0 - 0.0163) / 0.0006) ** 2); d -= 0.0007 * line0; col = mixc(col, pan, (0.150, 0.178, 0.190)); col = mixc(col, pan0, (0.020, 0.024, 0.029)); col = mixc(col, np.clip(line0 + np.exp(-((sd - 0.0148) / 0.0010) ** 2), 0, 1), (0.42, 0.095, 0.018)); col = mixc(col, np.clip(sm(0.105, 0.106, s_) * sm(0.118, 0.117, s_) + sm(0.124, 0.125, s_) * sm(0.129, 0.128, s_), 0, 1) * np.ones(nv), (0.150, 0.178, 0.190)); col = mixc(col, np.clip(st, 0, 1) * 0.7, (0.17, 0.18, 0.18)); col = mixc(col, np.clip(line, 0, 1) * 0.7, (0.016, 0.018, 0.02)); col = mixc(col, f1 * 0.25, (0.02, 0.025, 0.03)); c.append(col); r.append(np.full(nv, 0.80))
        v.append(np.stack([cx + np.cos(a) * (rx + d), np.full(nv, yy), cz + np.sin(a) * (rz + d)], 1))
    n = nv; F = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(ys) - 1) for k in range(n)]; m = bpy.data.meshes.new('sleeve'); m.from_pydata([tuple(x) for x in np.vstack(v)], [], F); b = bmesh.new(); b.from_mesh(m); bmesh.ops.recalc_face_normals(b, faces=b.faces)
    if sum(f.normal.dot(f.calc_center_median() - Vector((CEN[0], f.calc_center_median().y, CEN[2]))) for f in b.faces) < 0: bmesh.ops.reverse_faces(b, faces=b.faces)
    b.to_mesh(m); b.free(); m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    if detail: paint(m, np.vstack(c), np.concatenate(r))
    return link('sleeve', m)


SH, SLOW = sleeve(620, 260, True), sleeve(0, 22, False)


# ---------------------------------------------------------------- wrist computer, on the back of the forearm (-x side), screen away from the arm
def solid(name, prof, n, at, sq=1.0, col=(0.03, 0.03, 0.032), rough=0.5, twist=0.0, ang=35):
    """prof: [(height along -x, radius)], squircle outline."""
    v, F = [], []
    for h, rr in prof:
        for a in np.linspace(0, 2 * math.pi, n, endpoint=False) + twist: ca, sa = math.cos(a), math.sin(a); v.append((at[0] - h, at[1] + math.copysign(abs(ca) ** sq, ca) * rr, at[2] + math.copysign(abs(sa) ** sq, sa) * rr))
    for i in range(len(prof) - 1): F += [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for k in range(n)]
    F += [tuple(range(n)), tuple((len(prof) - 1) * n + k for k in range(n))]; m = bpy.data.meshes.new(name); m.from_pydata(v, [], F); b = bmesh.new(); b.from_mesh(m); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(m); b.free(); m.polygons.foreach_set('use_smooth', [True] * len(m.polygons)); m.set_sharp_from_angle(angle=math.radians(ang)); paint(m, np.tile(np.array(col, float), (len(v), 1)), np.full(len(v), rough)); return link(name, m)


CY = -0.058; bx = CEN[0] - np.interp(-CY, -SL[:, 0], SL[:, 2]); cz = CEN[2]; at = (bx - 0.0005, CY, cz)
DEV = [solid('case', [(0, 0.0215), (0.002, 0.0238), (0.0085, 0.0238), (0.0100, 0.0230)], 32, at, 0.72, (0.032, 0.033, 0.036), 0.48), solid('bezel', [(0.0095, 0.0215), (0.0120, 0.0218), (0.0130, 0.0210), (0.0130, 0.0186), (0.0118, 0.0180), (0.0116, 0.0002)], 32, at, 0.80, (0.20, 0.21, 0.22), 0.36)]
for s_ in (-1, 1): DEV.append(solid('button', [(0, 0.0024), (0.0030, 0.0024), (0.0036, 0.0018)], 10, (at[0] - 0.0045, CY + s_ * 0.009, cz + 0.0), 1, (0.42, 0.10, 0.02), 0.4)); m = DEV[-1].data; Q = coords(m); Q = np.stack([at[0] - 0.0052 + (Q[:, 1] - CY - s_ * 0.009), CY + s_ * 0.009 + (Q[:, 2] - cz), cz + 0.0225 + (at[0] - 0.0045 - Q[:, 0])], 1); setco(m, Q)
def strapmesh():
    n, v, F, wd = 40, [], [], 0.0105; pr_ = [(-wd, 0.0002), (-wd, 0.0021), (-wd + 0.001, 0.0028), (wd - 0.001, 0.0028), (wd, 0.0021), (wd, 0.0002)]
    for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
        for yy, h in pr_: rz = np.interp(-(CY + yy), -SL[:, 0], SL[:, 1]) + 0.0002; rx = np.interp(-(CY + yy), -SL[:, 0], SL[:, 2]) + 0.0002; q = sm(0.03, 0.2, -(CY + yy)); v.append((CEN[0] + 0.004 * q + math.cos(a) * (rx + h), CY + yy, CEN[2] - 0.006 * q + math.sin(a) * (rz + h)))
    k = len(pr_); F = [(i * k + j, i * k + j + 1, ((i + 1) % n) * k + j + 1, ((i + 1) % n) * k + j) for i in range(n) for j in range(k - 1)]; m = bpy.data.meshes.new('strap'); m.from_pydata(v, [], F); b = bmesh.new(); b.from_mesh(m); bmesh.ops.recalc_face_normals(b, faces=b.faces)
    if sum(f.normal.dot(f.calc_center_median() - Vector((CEN[0], f.calc_center_median().y, CEN[2]))) for f in b.faces) < 0: bmesh.ops.reverse_faces(b, faces=b.faces)
    b.to_mesh(m); b.free(); m.polygons.foreach_set('use_smooth', [True] * len(m.polygons)); m.set_sharp_from_angle(angle=math.radians(35)); paint(m, np.tile(np.array([0.026, 0.027, 0.029]), (len(v), 1)), np.full(len(v), 0.6)); return link('strap', m)
DEV.append(strapmesh())

# ---------------------------------------------------------------- bake source shader: painted colour + jersey knit
hm = bpy.data.materials.new('hi'); hm.use_nodes = True; nt = hm.node_tree; bs = nt.nodes['Principled BSDF']; ca = nt.nodes.new('ShaderNodeAttribute'); ca.attribute_name = 'col'; ra = nt.nodes.new('ShaderNodeAttribute'); ra.attribute_name = 'rgh'; tc = nt.nodes.new('ShaderNodeNewGeometry')
vo = nt.nodes.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 1500; nt.links.new(tc.outputs['Position'], vo.inputs['Vector']); no = nt.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 95; no.inputs['Detail'].default_value = 6; nt.links.new(tc.outputs['Position'], no.inputs['Vector'])
rng_ = nt.nodes.new('ShaderNodeMapRange'); rng_.inputs[1].default_value = 0.3; rng_.inputs[2].default_value = 0.72; rng_.inputs[3].default_value = 0.72; rng_.inputs[4].default_value = 1.25; nt.links.new(no.outputs[0], rng_.inputs[0]); mu = nt.nodes.new('ShaderNodeVectorMath'); mu.operation = 'SCALE'; nt.links.new(ca.outputs['Color'], mu.inputs[0]); nt.links.new(rng_.outputs[0], mu.inputs['Scale']); nt.links.new(mu.outputs[0], bs.inputs['Base Color'])
bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Distance'].default_value = 0.00022; bp.inputs['Strength'].default_value = 0.7; bp.invert = True; nt.links.new(vo.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], bs.inputs['Normal']); nt.links.new(ra.outputs['Fac'], bs.inputs['Roughness'])
for o in [H, SH] + DEV: o.data.materials.clear(); o.data.materials.append(hm)
dm_ = hm.copy(); nt = dm_.node_tree; bv = nt.nodes.new('ShaderNodeBevel'); bv.inputs[0].default_value = 0.0008; bs = nt.nodes['Principled BSDF']
for l in list(bs.inputs['Normal'].links): nt.links.remove(l)
nt.links.new(bv.outputs[0], bs.inputs['Normal'])
for o in DEV: o.data.materials[0] = dm_
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); LOW.data.polygons.foreach_set('use_smooth', [True] * len(LOW.data.polygons))
if PREVIEW: LOW.hide_render = SLOW.hide_render = True; lib.sheet(os.path.join(lib.ROOT, '.smoke/vm/hand'), views=((0, 10), (180, 10), (60, 35), (250, 30)), objects=[H], res=900, samples=20, zoom=1.0)

# ---------------------------------------------------------------- armature + skin
names, wl = weights(coords(LOW.data)); wl[wl < 0.01] = 0
arm = bpy.data.armatures.new('rig'); RIG = link('rig', arm); lib.activate(RIG); bpy.ops.object.mode_set(mode='EDIT')
def bone(n, a, b, z, parent=None): e = arm.edit_bones.new(n); e.head, e.tail = Vector(a), Vector(b); e.align_roll(Vector(z)); e.parent = parent and arm.edit_bones[parent]; return e
bone('hand', (0, 0, 0), (0, 0.05, 0), (1, 0, 0)); bone('fore', (0, 0, 0), (0, -0.1, 0), (1, 0, 0))
for f in FN:
    for i, c in enumerate('abc'): bone(f + c, JP[f][i], JP[f][i + 1], PALM[f], 'hand' if i == 0 else f + 'abc'[i - 1])
bpy.ops.object.mode_set(mode='OBJECT')
print('JOINTS', {f: (JP[f] * 100).round(1).tolist() for f in FN}, 'thumb palm', PALM['thumb'].round(2))


def skin(o, w):
    for i, n in enumerate(names):
        g = o.vertex_groups.new(name=n); q = np.nonzero(w[:, i] > 0)[0]
        for k in q: g.add([int(k)], float(w[k, i]), 'REPLACE')


skin(LOW, wl); ws = np.zeros((len(SLOW.data.vertices), len(names))); fo = sm(0.004, -0.026, coords(SLOW.data)[:, 1]); ws[:, 1] = fo; ws[:, 0] = 1 - fo; skin(SLOW, ws)
DLOW = []
for o in DEV: q = link('d', o.data.copy()); DLOW.append(q)
lib.activate(DLOW[0]); [o.select_set(True) for o in DLOW]; bpy.ops.object.join(); COMP = bpy.context.view_layer.objects.active; COMP.name = 'computer'
lib.activate(LOW); SLOW.select_set(True); bpy.ops.object.join(); LOW.name = LOW.data.name = 'arm'
for o in (LOW, COMP):
    while o.data.color_attributes: o.data.color_attributes.remove(o.data.color_attributes[0])
    if 'rgh' in o.data.attributes: o.data.attributes.remove(o.data.attributes['rgh'])
# one atlas
lib.activate(LOW); COMP.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(64), island_margin=0.004); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin=0.004); bpy.ops.object.mode_set(mode='OBJECT')
print('TRIS', {o.name: sum(len(q.vertices) - 2 for q in o.data.polygons) for o in (LOW, COMP)})
if PREVIEW: # pose test: curl everything
    for o in [H, SH] + DEV: o.hide_render = True
    LOW.hide_render = False; t = bpy.data.materials.new('t'); t.use_nodes = True; t.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.3, .3, .3, 1); LOW.data.materials.clear(); LOW.data.materials.append(t); COMP.data.materials.clear(); COMP.data.materials.append(t); mod = LOW.modifiers.new('a', 'ARMATURE'); mod.object = RIG
    from mathutils import Quaternion
    for f in FN:
        for c, ang in zip('abc', (18, 25, 25) if f == 'thumb' else (62, 72, 45)): b = RIG.pose.bones[f + c]; b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = Quaternion((1, 0, 0), math.radians(ang))
    lib.sheet(os.path.join(lib.ROOT, '.smoke/vm/curl'), views=((0, 10), (180, 10), (75, 25), (300, 40)), objects=[LOW], res=900, samples=16, zoom=2.0); sys.exit(0)

# ---------------------------------------------------------------- bake + export
SZ = 512 if 'fast' in A else 2048
low = bpy.data.materials.new('low'); low.use_nodes = True
for o in (LOW, COMP): o.data.materials.clear(); o.data.materials.append(low)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; lib.activate(LOW); IM = {}
def bake(kind, noncolor, samples):
    img = bpy.data.images.new('arm_' + kind.lower(), SZ, SZ, alpha=False); img.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'; nd = low.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = img; low.node_tree.nodes.active = nd; sc.cycles.samples = samples
    for o, src in ((LOW, [H, SH]), (COMP, DEV)): # each against its own source, so the strap does not print on the sleeve
        for x in [H, SH] + DEV + [LOW, COMP]: x.hide_render = x is not o and x not in src and not (kind == 'AO' and x in [H, SH] + DEV)
        bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in src]; o.select_set(True); bpy.context.view_layer.objects.active = o
        if kind == 'AO': LOW.hide_render = COMP.hide_render = True; o.hide_render = False
        kw = dict(pass_filter={'COLOR'}) if kind == 'DIFFUSE' else {}; bpy.ops.object.bake(type=kind, margin=6, use_selected_to_active=True, cage_extrusion=0.0028, max_ray_distance=0.0065, use_clear=o is LOW, **kw)
    low.node_tree.nodes.remove(nd); img.pack(); IM[kind] = img; return img
bake('DIFFUSE', False, 4); bake('NORMAL', True, 8); bake('ROUGHNESS', True, 4); bake('AO', True, 40)
px = lambda i: (lambda a: (i.pixels.foreach_get(a), a.reshape(-1, 4))[1])(np.empty(SZ * SZ * 4, np.float32)); orm = px(IM['AO']).copy(); orm[:, 1] = px(IM['ROUGHNESS'])[:, 0]; orm[:, 2] = 0; orm[:, 3] = 1; o_ = bpy.data.images.new('arm_orm', SZ, SZ, alpha=False); o_.colorspace_settings.name = 'Non-Color'; o_.pixels.foreach_set(orm.ravel()); o_.pack()
fm = lib.final_material(LOW, IM['DIFFUSE'], IM['NORMAL'], o_, name='arm'); COMP.data.materials.clear(); COMP.data.materials.append(fm)
for o in [H, SH] + DEV: bpy.data.objects.remove(o)
LOW.hide_render = COMP.hide_render = False; Q = coords(LOW.data); far = Q[:, 1] < -0.415; Q[far, 1] = -0.95; Q[far, 0] *= 1.12; Q[far, 2] *= 1.12; setco(LOW.data, Q) # runs far out of frame
LOW.parent = RIG; mod = LOW.modifiers.new('a', 'ARMATURE'); mod.object = RIG
from mathutils import Quaternion
def curl(k):
    for f in FN:
        for c, ang in zip('abc', (18, 25, 25) if f == 'thumb' else (62, 72, 45)): b = RIG.pose.bones[f + c]; b.rotation_mode = 'QUATERNION'; b.rotation_quaternion = Quaternion((1, 0, 0), math.radians(ang * k))
def look(name, at, dist, az, el):
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.lens = 50; cam.data.clip_start = 0.01; sc.collection.objects.link(cam); sc.camera = cam; a, e = math.radians(az), math.radians(el); c = Vector(at); cam.location = c + Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * dist; cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler(); k = bpy.data.objects.new('key', bpy.data.lights.new('key', 'SUN')); k.data.energy = 3.4; k.rotation_euler = (0.6, -0.5, 0.3); sc.collection.objects.link(k)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.5, 0.58, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.8; sc.world = w; sc.render.resolution_x = 900; sc.render.resolution_y = 800; sc.cycles.samples = 20; sc.cycles.use_denoising = True; sc.render.filepath = os.path.join(lib.ROOT, f'.smoke/vm/{name}.png'); bpy.ops.render.render(write_still=True); bpy.data.objects.remove(cam); bpy.data.objects.remove(k)
mid = (0.02, 0.07, -0.01); curl(0.5); look('a-0', mid, 0.38, 0, 15); look('a-1', mid, 0.38, 200, 25); curl(1); look('a-2', mid, 0.38, 20, 10); look('a-3', mid, 0.38, 90, 20); look('a-4', mid, 0.38, 180, 35); look('a-5', (0.0, -0.05, 0), 0.4, 215, 30); curl(0)
bpy.ops.export_scene.gltf(filepath=os.path.join(lib.OUT, 'arms.glb'), export_animations=False, export_yup=True, export_skins=True, export_def_bones=False, export_apply=False); print('EXPORTED')
