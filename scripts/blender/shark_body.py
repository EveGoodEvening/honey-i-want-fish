"""A shark modelled from curves (lamnids, the requiem shark in blacktip.py, and hammerhead.py with a wing for a head): every surface is a patch P(u, v), sampled coarsely for the LOD meshes and per texel for the maps.

Work frame = game frame, in body lengths: +Z snout, +Y up, t = 0.5 - z (0 snout tip .. 1 tail tip), th = angle round the body from the
belly midline (0) over the flank (pi/2) to the back (pi). The mouth is a cut along t = mouth(th): grid lines follow the lips, so the jaws
open without tearing. The rest pose is a closed mouth. Per-vertex channels (attribute _RIG, used by src/life/swim.js):
  x lower jaw (rotates about the hinge)   y +upper gum and teeth slide out / -lower teeth rise
  z gill flap (+) or eyeball (-1)          w pectoral fin, 0 root .. 1 tip
"""
import bpy, math, os
import numpy as np
import lib

PI = math.pi
F32 = np.float32
clip = np.clip
CW = .64  # share of the jaw's turn that the mouth corners take: above a half they hang, and the open mouth stops grinning


def smooth(a, b, x):
    t = clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def curve(keys):
    """Monotone cubic through (x, y) keys: no overshoot, so silhouettes do not wobble."""
    x = np.array([k[0] for k in keys], float); y = np.array([k[1] for k in keys], float)
    h = np.diff(x); d = np.diff(y) / h; m = np.zeros_like(y); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    def f(q):
        q = clip(q, x[0], x[-1]); i = clip(np.searchsorted(x, q, side='right') - 1, 0, len(x) - 2)
        s = (q - x[i]) / h[i]; s2 = s * s; s3 = s2 * s
        return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h[i] * m[i] + (3 * s2 - 2 * s3) * y[i + 1] + (s3 - s2) * h[i] * m[i + 1]
    return f


_perm = np.random.RandomState(5).permutation(256).astype(np.int32); _val = np.random.RandomState(6).rand(256).astype(F32)


def noise(p, s, off=0.0):
    """Value noise in 3D. p (..., 3); s scalar or per-axis scale."""
    q = (p * np.asarray(s, F32) + F32(off)).astype(F32); i = np.floor(q).astype(np.int32); f = q - i; f = f * f * (3 - 2 * f)
    h = lambda a, b, c: _val[_perm[(_perm[(_perm[(i[..., 0] + a) & 255] + i[..., 1] + b) & 255] + i[..., 2] + c) & 255]]
    x, y, z = f[..., 0], f[..., 1], f[..., 2]
    return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), x), mix(h(0, 1, 0), h(1, 1, 0), x), y), mix(mix(h(0, 0, 1), h(1, 0, 1), x), mix(h(0, 1, 1), h(1, 1, 1), x), y), z)


def fbm(p, s, n=4, off=0.0):
    o = 0; a = 0.5; t = 0; s = np.asarray(s, F32)
    for i in range(n):
        o = o + a * noise(p, s, off + i * 7.3); t += a; a *= 0.5; s = s * 2.07
    return o / t


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def vec(x, y, z):
    x, y, z = np.broadcast_arrays(x, y, z)
    return np.stack([x, y, z], -1).astype(float)


class Patch:
    """One rectangular sheet. fn(u, v) -> P; tex(u, v, P) -> (height, rgb, roughness); rig(u, v) -> (..., 4)."""
    def __init__(self, name, rect, fn, grids, tex=None, rig=None, ref=None, ao=True, high=None):
        self.name, self.rect, self.fn, self.grids, self.tex, self.rig, self.ao, self.high = name, rect, fn, grids, tex, rig, ao, high or fn
        g = grids[0]; U, V = np.meshgrid(g[0], g[1]); P = fn(U, V); N = self._cross(U, V, g)
        self.flip = 1.0
        if ref is not None:
            self.flip = 1.0 if np.sum(N * ref(P)) > 0 else -1.0

    def _cross(self, U, V, g):
        du = np.minimum(np.diff(g[0], prepend=g[0][0] - 1), np.diff(g[0], append=g[0][-1] + 1)) * 0.35
        dv = np.minimum(np.diff(g[1], prepend=g[1][0] - 1), np.diff(g[1], append=g[1][-1] + 1)) * 0.35
        du = np.broadcast_to(du[None, :], U.shape); dv = np.broadcast_to(dv[:, None], V.shape)
        a = self.fn(clip(U + du, 0, 1), V) - self.fn(clip(U - du, 0, 1), V)
        # rows can collapse to a point (snout tip, tips of cones): look a little inwards there
        b = self.fn(U, clip(V + dv, 0, 1)) - self.fn(U, clip(V - dv, 0, 1))
        bad = np.linalg.norm(a, axis=-1) < 1e-7
        if bad.any():
            W = np.where(V < 0.5, V + dv, V - dv); a = np.where(bad[..., None], self.fn(clip(U + du, 0, 1), W) - self.fn(clip(U - du, 0, 1), W), a)
        return unit(np.cross(a, b))

    def mesh(self, lod):
        g = self.grids[min(lod, len(self.grids) - 1)]
        if g is None:
            return None
        us, vs = np.asarray(g[0], float), np.asarray(g[1], float); U, V = np.meshgrid(us, vs); P = self.fn(U, V); N = self._cross(U, V, (us, vs)) * self.flip
        for r in (0, -1):  # a row that is one point gets one normal
            if np.ptp(P[r], axis=0).max() < 1e-7: N[r] = unit(N[r].mean(0))
        x0, y0, x1, y1 = self.rect; uv = np.stack([(x0 + 2 + U * (x1 - x0 - 4)) / 2048, (y0 + 2 + V * (y1 - y0 - 4)) / 2048], -1)
        nu, nv = len(us), len(vs); i = (np.arange(nv - 1)[:, None] * nu + np.arange(nu - 1)[None]).ravel()
        a, b, c, d = i, i + 1, i + nu + 1, i + nu
        q = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)]) if self.flip > 0 else np.concatenate([np.stack([a, c, b], 1), np.stack([a, d, c], 1)])
        F = P.reshape(-1, 3); keep = np.linalg.norm(np.cross(F[q[:, 1]] - F[q[:, 0]], F[q[:, 2]] - F[q[:, 0]]), axis=1) > 1e-11; q = q[keep]
        R = np.zeros(U.shape + (4,)) if self.rig is None else np.broadcast_to(self.rig(U, V), U.shape + (4,))
        return dict(P=F, N=N.reshape(-1, 3), U=uv.reshape(-1, 2), R=np.array(R).reshape(-1, 4), I=q)

    def bake(self, A, size):
        """Paints colour, roughness and the tangent-space normal of (surface + height) relative to the LOD 0 mesh into the atlas."""
        k = size / 2048; x0, y0, x1, y1 = [int(round(c * k)) for c in self.rect]; w, h = x1 - x0, y1 - y0; gt = 2 * k
        u = clip((np.arange(w) + 0.5 - gt) / (w - 2 * gt), 0, 1); v = clip((np.arange(h) + 0.5 - gt) / (h - 2 * gt), 0, 1); U, V = np.meshgrid(u, v)
        P = self.high(U, V); H, rgb, ro = self.tex(U, V, P)
        g = self.grids[0]; us, vs = np.asarray(g[0], float), np.asarray(g[1], float); GU, GV = np.meshgrid(us, vs); LP = self.fn(GU, GV); LN = self._cross(GU, GV, (us, vs)) * self.flip
        iu = clip(np.searchsorted(us, u, side='right') - 1, 0, len(us) - 2); iv = clip(np.searchsorted(vs, v, side='right') - 1, 0, len(vs) - 2)
        fu = ((u - us[iu]) / (us[iu + 1] - us[iu]))[None, :, None]; fv = ((v - vs[iv]) / (vs[iv + 1] - vs[iv]))[:, None, None]
        c = lambda A, a, b: A[(iv + a)[:, None], (iu + b)[None, :]]
        N = unit(mix(mix(c(LN, 0, 0), c(LN, 0, 1), fu), mix(c(LN, 1, 0), c(LN, 1, 1), fu), fv))
        su = ((x1 - x0) / size); sv = ((y1 - y0) / size)
        Tu = mix(c(LP, 0, 1) - c(LP, 0, 0), c(LP, 1, 1) - c(LP, 1, 0), fv) / (us[iu + 1] - us[iu])[None, :, None] / su
        Tv = mix(c(LP, 1, 0) - c(LP, 0, 0), c(LP, 1, 1) - c(LP, 0, 1), fu) / (vs[iv + 1] - vs[iv])[:, None, None] / sv
        gu = np.gradient(P, axis=1); gv = np.gradient(P, axis=0); n = np.cross(gu, gv); nb = unit(n) * self.flip
        Q = P + nb * np.asarray(H)[..., None]; hn = unit(np.cross(np.gradient(Q, axis=1), np.gradient(Q, axis=0))) * self.flip
        flat = np.linalg.norm(n, axis=-1) < 1e-14; hn[flat] = N[flat]
        cu = np.cross(Tv, N); cv = np.cross(N, Tu); det = np.sum(Tu * cu, -1, keepdims=True); det = np.where(np.abs(det) < 1e-15, 1e-15, det)
        m = np.maximum(np.linalg.norm(cu / det, axis=-1), np.linalg.norm(cv / det, axis=-1))
        z = np.maximum(np.sum(hn * N, -1), 0.25); a = np.sum(hn * (Tu - N * np.sum(Tu * N, -1, keepdims=True)), -1) * m; b = -np.sum(hn * (Tv - N * np.sum(Tv * N, -1, keepdims=True)), -1) * m
        a, b = clip(a / z, -2.2, 2.2), clip(b / z, -2.2, 2.2); l = np.sqrt(a * a + b * b + 1)
        s = np.s_[y0:y1, x0:x1]; A['nrm'][s] = np.stack([a / l, b / l, 1 / l], -1) * 0.5 + 0.5; A['col'][s] = clip(rgb, 0, 1); A['rough'][s] = clip(ro, 0.05, 1)


def lin(a, b, n):
    return np.linspace(a, b, n)


class Shark:
    def __init__(self, D):
        self.D = D; self.L = D['L']; k = lambda n: curve([(math.sqrt(t), y) for t, y in D[n]])
        self.top, self.bot, self.hw, self.mid = k('top'), k('bot'), k('hw'), k('mid'); self.nt, self.nb = k('nt'), k('nb')
        self.thc = math.radians(D['corner'][1]); self.tc = D['corner'][0]; self.tf = D['mouth']; self.g0, self.g1 = D['gills']
        self.hinge = D['hinge']; self.rs = np.random.RandomState(D['seed']); self.patches = []; self.solids = []
        self.t1, self.ped = D.get('end', (.912, .87))  # where the trunk closes inside the tail, and its narrowest part
        self.eye_t, self.eye_th, self.eye_r = D['eye'][0], math.radians(D['eye'][1]), D['eye'][2]
        self._scars(); self._build()

    # ---------- skin ----------
    def warp(self, t, th):
        """Hammerhead: the mouth stays as narrow as the neck where the head is ten times wider, so the angles in front of its corners
        are squeezed under the middle of the hammer and the others spread over the wings."""
        X = self.D.get('wing')
        if not X: return th
        a = np.abs(th); q = np.sqrt(clip(t, 0, 1)); w = self.hw(q); s = clip(X * np.sin(self.thc) / np.maximum(w, 1e-6), 0, np.sin(self.thc)); c = np.arcsin(s)
        return np.sign(th) * np.where(a < self.thc, a * c / self.thc, c + (a - self.thc) * (PI - c) / (PI - self.thc))

    def base(self, t, th):
        """Smooth trunk without the mouth."""
        th = self.warp(t, th); q = np.sqrt(clip(t, 0, 1)); T, B, W, M = self.top(q), self.bot(q), self.hw(q), self.mid(q); c, s = np.cos(th), np.sin(th)
        low = c > 0; e = 2 / np.where(low, self.nb(q), self.nt(q)); y = M - np.where(low, (M - B), (T - M) * -1) * np.sign(c) * np.sign(np.where(low, 1, -1)) * np.abs(c) ** e
        y = np.where(low, M - (M - B) * np.abs(c) ** e, M + (T - M) * np.abs(c) ** e)
        x = np.sign(s) * W * np.abs(s) ** e; z = 0.5 - t
        if self.D.get('wing'): # front edge: a notch in the middle, a shallow bay before each eye
            z = z - (0.0060 * np.exp(-(x / 0.013) ** 2) + 0.0050 * np.exp(-((np.abs(x) - 0.088) / 0.013) ** 2)) * smooth(0.045, 0.0, t)
        return vec(x, y, z)

    def angle(self, P):
        """th of a point on (or near) the trunk: the inverse of base()."""
        q = np.sqrt(clip(0.5 - P[..., 2], 0, 1)); M = self.mid(q); y = P[..., 1] - M; low = y < 0; e = np.where(low, self.nb(q), self.nt(q)) / 2
        return np.arctan2(clip(np.abs(P[..., 0]) / self.hw(q), 0, 2) ** e, -np.sign(y) * clip(np.abs(y) / np.where(low, M - self.bot(q), self.top(q) - M), 0, 2) ** e)

    def mouth(self, th):
        """t of the lip line."""
        a = np.abs(th) / self.thc; D = self.tc - self.tf
        return np.where(a <= 1, self.tf + D * (0.80 * np.minimum(a, 1) ** 2.3 + 0.20 * np.minimum(a, 1) ** 6), self.tc + 0.010 * smooth(1, 1.5, a) - 0.014 * smooth(1.3, PI / self.thc, a))

    def jawness(self, t, th):
        """How much skin follows the lower jaw: a cut in front of the mouth corner that fans out into the cheek behind it."""
        a = np.abs(th) / self.thc; m = self.mouth(th); d = (t - m) / 0.05
        fan = 0.17 + 0.36 * smooth(0, 1.4, d); below = 1 - smooth(1 - fan * .81, 1 + fan * 1.19, a) # CW at the corner itself
        above = np.where(a < 1, CW * smooth(0.70, 1, a), below) * smooth(0.5, 0, -d * 1.0)
        return np.where(d >= 0, below, above) * (1 - smooth(self.hinge[1] - 0.012, self.g1 - 0.004, t))

    def gill_line(self, th):
        """Slits lean back towards the top."""
        a = np.abs(th); return 0.004 - 0.012 * np.cos(a - 0.25) + 0.0055 * np.minimum(((a - 1.35) / 0.65) ** 2, 1.5)

    def gills(self, t, th):
        """(saw 0..1 across a flap, slit mask, extent)."""
        a = np.degrees(np.abs(th)); n = 5; w = (t - self.gill_line(th) - self.g0) / (self.g1 - self.g0) * (n + 0.35); i = np.floor(w); f = w - i
        lo = 38 + clip(i, 0, 4) * 3.0; hi = 122 - clip(i, 0, 4) * 4.5
        e = smooth(lo - 10, lo + 20, a) * (1 - smooth(hi - 16, hi + 8, a)) * (i >= 0) * (i < n)
        return f, i, e

    def skin(self, t, th, gill=True):
        P = self.base(t, th); a = np.abs(th); D = self.D; e = 1e-3
        N = unit(np.cross(self.base(t, th + e) - self.base(t, th - e), self.base(np.minimum(t + e, 1), th) - self.base(np.maximum(t - e, 1e-5), th))); N = np.where((np.sum(N * P * [1, 1, 0], -1) < 0)[..., None], -N, N)
        am = a / self.thc; m = self.mouth(th); d = t - m; mk = 1 - smooth(0.93, 1.04, am)
        h = 0
        h = h + D['chin'] * smooth(0.0, 0.013, d) * (1 - smooth(0.03, 0.10, d)) * (1 - smooth(0.55, 1.02, am))          # the mandible stands out behind the lower lip
        h = h - 0.0052 * np.exp(-(d / 0.0042) ** 2) * mk                                                           # lips roll into the mouth
        h = h + 0.0036 * np.exp(-((d + 0.010) / 0.0065) ** 2) * mk * (0.4 + 0.6 * smooth(0.2, 0.8, am))                 # upper lip pad
        h = h - 0.0045 * np.exp(-((d + (am - 0.8) * 0.012) / 0.0035) ** 2) * smooth(0.98, 1.03, am) * (1 - smooth(1.10, 1.34, am)) # labial furrow behind the corner
        ck = np.exp(-((t - self.tc - 0.034) / 0.026) ** 2 - ((a - math.radians(72)) / 0.42) ** 2); h = h + D['cheek'] * ck              # jaw muscle
        de = np.hypot(t - self.eye_t, (a - self.eye_th) * 0.055); h = h + D['brow'] * np.exp(-((t - self.eye_t + 0.004) / 0.022) ** 2 - ((a - self.eye_th - 0.36 + D.get('scowl', 0) * (self.eye_t - t)) / 0.20) ** 2)
        h = h - 0.0035 * np.exp(-(de / (self.eye_r * 2.2)) ** 2) - 0.0022 * np.exp(-((t - self.eye_t - 0.025) / 0.02) ** 2 - ((a - self.eye_th - 0.05) / 0.2) ** 2)
        if gill:
            f, i, g = self.gills(t, th); saw = np.where(f < 0.9, smooth(0.05, 0.86, f), smooth(1.0, 0.92, f)); h = h + g * D['flap'] * (saw * 1.5 - 0.75)
        return P + N * np.asarray(h)[..., None]

    # ---------- colour ----------
    def _scars(self):
        """Strokes on the flank: side, t, height above mid (body lengths), angle, length, width, bend."""
        R = self.rs; S = []; A = lambda *a: S.append(a)
        if self.D['scars'] > 60:
            for i in range(4): A(1, 0.150 + i * 0.015, 0.045 - i * 0.004, -1.05 + i * 0.06, 0.12 - abs(i - 1.4) * 0.02, 0.0024 + 0.001 * (i == 1), 0.2)   # rakes over the right cheek
            A(-1, 0.088, 0.036, -0.35, 0.15, 0.0036, 0.28); A(-1, 0.118, 0.056, -0.3, 0.075, 0.002, 0.2)                                      # old gash behind the left eye
            for i in range(10):
                a = i / 9 * PI; A(-1, 0.52 + math.cos(a) * 0.058, 0.004 + math.sin(a) * 0.045, a + 1.57, 0.012, 0.0036, 0); A(-1, 0.52 + math.cos(a) * 0.055, -0.012 - math.sin(a) * 0.03, 1.57 - a, 0.010, 0.0030, 0)  # a rival's bite
            for i in range(5): A(1, 0.55 + i * 0.024, 0.03 - i * 0.003, 1.25, 0.065 - i * 0.007, 0.0026, 0.12)                                  # propeller cuts
            A(1, 0.030, 0.012, 0.5, 0.05, 0.0016, 0.3); A(-1, 0.045, 0.020, 1.0, 0.045, 0.0014, -0.3)
        for i in range(self.D['scars']):
            l = 0.010 + R.rand() ** 3 * 0.09; A(1 if R.rand() < 0.5 else -1, 0.02 + R.rand() ** 1.35 * 0.72, (R.rand() - 0.35) * 0.14, (R.rand() - 0.5) * 2.4, l, 0.0005 + l * 0.016 * R.rand(), (R.rand() - 0.5) * 0.5)
        self.scars = S; self.rings = [(1 if R.rand() < 0.5 else -1, 0.02 + R.rand() ** 1.5 * 0.2, (R.rand() - 0.35) * 0.1, 0.0014 + R.rand() ** 2 * 0.003) for _ in range(30 if self.D['scars'] > 60 else 5)]

    def split(self, t):
        """Angle where the dark back meets the pale belly."""
        return np.radians(self.D['split'](t))

    def hide(self, P, t, th, belly=None):
        """Skin colour, height and roughness; belly overrides the counter-shading (fins). Everything is painted in space, so patches meet without seams."""
        D = self.D; wild = D.get('wild', 1.0); X = P * 17.0 * D['grain']; a = np.abs(self.warp(t, th)); big = fbm(X, (0.8, 0.8, 0.42), 4, 3); mid = fbm(X, (3.0, 3.4, 2.1), 4, 9); fine = fbm(X, (15, 15, 10), 3, 1); sand = noise(X, 46, 2) * 0.5 + noise(X, 88, 5) * 0.5
        torn = fbm(X, (2.0, 2.2, 1.1), 5, 31); drip = fbm(X, (4.5, 1.2, 5.5), 4, 17)
        if belly is None:
            thin = clip(0.085 / np.maximum(self.hw(np.sqrt(clip(t, 0, 1))), 0.02), 1, 2.6) * smooth(0.16, 0.10, t) + 1.0 * (1 - smooth(0.16, 0.10, t)); thin = np.maximum(thin, 1) # an angle is a short way on the narrow snout: more wobble there, or the edge is a clean arc
            edge = (a - self.split(t)) + ((torn - 0.5) * 0.62 * wild + (drip - 0.5) * 0.36 * wild + (mid - 0.5) * 0.5 * (thin - 1)) * thin + (fine - 0.5) * 0.10 * thin ** 2
            soft = (1 + 1.6 * (1 - wild)) * thin; bel = 1 - smooth(-0.07 * soft, 0.13 * soft, edge + ((sand - 0.5) * 0.10 + (fine - 0.5) * 0.12) * thin ** 2); hal = np.exp(-((edge - 0.13) / 0.12) ** 2) * 0.35 * (1 - bel)
            isl = smooth(0.59, 0.75, fbm(X, (3.2, 3.2, 2.4), 3, 77) + (fine - 0.5) * 0.30 + (sand - 0.5) * 0.16) * smooth(0.40, 0.05, np.abs(edge)) * (wild > 0.6) * smooth(self.g1 + 0.01, self.g1 + 0.05, t); bel = np.maximum(bel * (1 - isl * 0.45), isl * 0.45 * (1 - bel)) # the shores dissolve into flecks; none on the head, where they read as ink blots
        else:
            edge = belly + (torn - 0.5) * 0.9 + (drip - 0.5) * 0.4; bel = smooth(0.44, 0.56, edge); hal = 0
        dark, warm, pale, dirt = [np.array(c) for c in D['paint']]; wm = clip((big - 0.36) * 1.9, 0, 1)[..., None]
        c = mix(mix(dark, warm, wm), mix(dirt, pale, clip(mid * 1.7 - 0.25, 0, 1)[..., None]), bel[..., None])
        back = smooth(math.radians(95), math.radians(165), a) if belly is None else 0.5
        k = mix(0.70, 1.30, mid) * mix(0.90, 1.10, fine) * mix(0.90, 1.10, sand) * mix(1, 0.70, back * (1 - bel)) * (1 + hal)
        k = np.where(bel > 0.5, 1 + (k - 1) * 0.42, k)
        blot = smooth(0.60, 0.68, fbm(X, (1.6, 1.9, 1.3), 3, 20)) * (1 - bel); k = k * (1 - 0.34 * blot * wild)
        speck = smooth(0.80, 0.86, noise(X, 21, 60)) * 0.22 * wild ** 2 * (0.25 + 0.75 * smooth(0.10, 0.20, t)); k = k * (1 - speck * (0.4 + bel))
        h = ((fine - 0.5) * 0.00055 + (mid - 0.5) * 0.0013 + (sand - 0.5) * 0.00026) * D['bump']; pal = np.zeros(P.shape[:-1]); red = np.zeros_like(pal)
        yy = P[..., 1] - self.mid(np.sqrt(clip(t, 0, 1))); side = np.sign(P[..., 0])
        for sd, t0, y0, an, l, w, bend in self.scars:
            m = (side == sd) & (np.abs(t - t0) < l * 0.6 + 0.01) & (np.abs(yy - y0) < l * 0.6 + 0.01)
            if not m.any(): continue
            dx, dy = t[m] - t0, yy[m] - y0; ca, sa = math.cos(an), math.sin(an); p = (dx * ca + dy * sa) / (l / 2); jag = (noise(X[m], 7, an * 9) - 0.5) * 0.6 * w + (mid[m] - 0.5) * 1.6 * w
            d = np.abs(-dx * sa + dy * ca - bend * (p * p - 0.4) * l * 0.5 + jag); ww = w * np.sqrt(np.maximum(0, 1 - p * p)) * (0.75 + 0.5 * mid[m]) + 1e-5; mx = smooth(0, 0.010, np.abs(P[..., 0][m])); core = smooth(ww, ww * 0.35, d) * (np.abs(p) < 1) * mx; lip = smooth(ww * 2.6, ww, d) * (1 - core) * mx * smooth(1.05, 0.8, np.abs(p))
            pal[m] = np.maximum(pal[m], core * (0.8 if w > 0.0017 else 0.45) * mix(0.55, 1.1, fine[m])); red[m] = np.maximum(red[m], smooth(ww * 0.5, 0, d) * mx if w > 0.0022 else 0); h[m] += -core * min(0.0024, w * 0.6) + lip * min(0.0011, w * 0.25)
        for sd, t0, y0, r in self.rings:
            m = (side == sd) & (np.abs(t - t0) < r * 1.5) & (np.abs(yy - y0) < r * 1.5)
            if m.any():
                d = np.hypot(t[m] - t0, yy[m] - y0); q = smooth(r * 0.24, 0, np.abs(d - r)); pal[m] = np.maximum(pal[m], q * 0.3); h[m] -= q * 0.0003
        sc = np.array([0.60, 0.565, 0.53]) * mix(0.78, 1.1, mid)[..., None] * mix(np.ones(3), np.array([0.82, 0.5, 0.47]), (red * 0.6)[..., None])
        c = mix(c * np.asarray(k)[..., None], sc, pal[..., None])
        return h, c, 0.46 + (fine - 0.5) * 0.24 + pal * 0.12 - bel * 0.04, bel

    def face(self, P, t, th, eye=True):
        """Everything that is only on the head: pores, nostrils, creases, gill slits, lips."""
        h, c, ro, bel = self.hide(P, t, th); a = np.abs(th); am = a / self.thc; m = self.mouth(th); d = t - m; S = np.sign(th); X = P * 17.0
        # ampullae: jittered dots, dense under the snout and round the eye
        arc = np.abs(P[..., 0]) if self.D.get('wing') else a * self.hw(np.sqrt(clip(np.round(t / 0.0030) * 0.0030, 0, 1))); g = np.stack([t / 0.0030, arc / 0.0030], -1); i = np.floor(g).astype(int); r1 = _val[_perm[(_perm[i[..., 0] & 255] + i[..., 1] * 3 + (S > 0) * 91) & 255]]; r2 = _val[_perm[(_perm[(i[..., 1] + 57) & 255] + i[..., 0] * 5) & 255]]
        den = clip(smooth(0.085, 0.02, t) * 0.8 + np.exp(-(np.hypot(t - self.eye_t, (a - self.eye_th) * 0.07) / 0.022) ** 2) * 0.6, 0, 1) * (d < -0.004); dd = np.hypot(g[..., 0] - i[..., 0] - 0.25 - r1 * 0.5, g[..., 1] - i[..., 1] - 0.25 - r2 * 0.5)
        rr = 0.09 + 0.11 * _val[(i[..., 0] * 7 + i[..., 1] * 13) & 255]; pore = smooth(rr, rr * 0.4, dd) * (_val[(i[..., 0] * 11 + i[..., 1] * 29) & 255] < den); c = c * (1 - 0.42 * pore[..., None]); h = h - pore * 0.00016 * min(1, self.D['bump'])
        # nostril: a comma-shaped slit in front of the mouth
        nt, na = self.D['nostril']; nw, sl, ink = self.D.get('nose', (.0095, .35, 1)); x = (a - math.radians(na)) * 0.05; y = t - nt - sl * x - 26 * x * x
        if self.D.get('wing'): # on the front edge near the eyes, with a groove running inwards from it
            x = np.abs(P[..., 0]) - na; y = (P[..., 1] - self.mid(np.sqrt(clip(t, 0, 1))) + 0.0045) + 9 * (t > 0.05); gr = np.exp(-(y / 0.0016) ** 2) * smooth(0.030, 0.05, np.abs(P[..., 0])) * (x < 0); h = h - gr * 0.0011; c = c * (1 - 0.35 * gr[..., None])
        slim = 0.6 if self.D.get('wing') else 1; ns = smooth(0.0022 * slim, 0.0009 * slim, np.abs(y)) * smooth(nw * 1.1, nw * 0.9, np.abs(x)); nl = np.exp(-(y / 0.0040) ** 2 - (x / nw / 1.16) ** 4)
        c = c * (1 - 0.30 * ink * nl[..., None]); c = mix(c, np.array([0.035, 0.03, 0.03]), (ns * ink)[..., None]); h = h + nl * 0.0016 - ns * 0.0040
        # wrinkles over the upper lip and behind the corner, where the skin folds when the jaw slides
        wr = np.sin((d + 0.0022 * (fbm(X, 1.7, 3, 8) - 0.5) * 4) / 0.0060 * 2 * PI) * 0.5 + 0.5; wm = smooth(-0.036, -0.012, d) * smooth(-0.002, -0.006, d) * smooth(1.05, 0.9, am) * (0.35 + 0.65 * smooth(0.25, 0.8, am)); h = h - wr ** 3 * wm * 0.0011; c = c * (1 - 0.20 * (wr ** 3 * wm)[..., None])
        fan = np.sin(np.arctan2((am - 1) * 0.075, d + 0.004) * 15 + fbm(X, 2.2, 2, 4) * 5) * 0.5 + 0.5; fm = np.exp(-(np.hypot(d - 0.012, (am - 1) * 0.07) / 0.017) ** 2) * (d > -0.002); h = h - fan ** 2 * fm * 0.0007; c = c * (1 - 0.16 * (fan ** 2 * fm)[..., None])
        # lip: bare, dark, worn
        lip = np.exp(-(d / 0.0030) ** 2) * (1 - smooth(0.98, 1.03, am)); lw = np.exp(-(d / 0.0075) ** 2) * (1 - smooth(1.0, 1.06, am)) * smooth(0.35, 0.65, mid_noise(X)); c = mix(c, np.array([0.30, 0.19, 0.18]), (lip * 0.85)[..., None]); c = mix(c, np.array([0.42, 0.30, 0.28]), (lw * 0.18)[..., None])
        cr = np.exp(-(np.abs(d) / 0.0035) ** 2) * smooth(0.96, 1.0, am) * (1 - smooth(1.1, 1.3, am)); c = c * (1 - 0.6 * cr[..., None])
        # gill slits: dark red in the gap, pale worn rim on the flap
        f, i, g = self.gills(t, th); gap = np.maximum(smooth(0.90, 0.94, f), smooth(0.10, 0.03, f)) * smooth(0.25, 0.6, g); rim = smooth(0.70, 0.86, f) * smooth(0.92, 0.88, f) * g; sh = smooth(0.42, 0.04, f) * g
        c = c * (1 - 0.45 * sh[..., None]) * (1 + 0.10 * rim[..., None]); c = mix(c, np.array([0.085, 0.022, 0.022]) * (0.6 + 0.9 * noise(X * [1, 1, 1], (4, 30, 4)))[..., None], gap[..., None]); fold = np.sin(f * 21 + fbm(X, 2.0, 2, 3) * 6) * 0.5 + 0.5; h = h - fold ** 3 * g * (f < 0.8) * 0.0005
        # painted eye for the far LOD (the near ones cover it with real lids)
        de = np.hypot(t - self.eye_t, (a - self.eye_th) * self.eye_rad); c = c * (1 - 0.5 * np.exp(-(de / (self.eye_r * 1.4)) ** 2))[..., None]; c = np.where((de < self.eye_r * 0.95)[..., None] & eye, 0.02, c)
        return h, c, ro + gap * -0.1

    # ---------- mouth ----------
    def lip(self, th):
        return self.skin(self.mouth(th), th, gill=False)

    def inside(self, th, b, up):
        """Mouth lining from the lip (b 0) over gum and palate/floor to the throat ring (b 1). up: +1 upper, -1 lower sheet; they meet at the corners."""
        D = self.D; g = D['tooth'] / 0.016; a = np.abs(th) / self.thc; cs = np.maximum(0, 1 - a ** 6); P0 = self.lip(th); e = 2e-3
        T = self.lip(np.minimum(th + e, self.thc)) - self.lip(np.maximum(th - e, -self.thc)); T[..., 1] = 0; T = unit(T); n = np.stack([T[..., 2], 0 * a, -T[..., 0]], -1); n = np.where((np.sum(n * (vec(0, 0, 0.5 - self.tc - 0.03) - P0), -1) < 0)[..., None], -n, n)
        k = [0, .05, .11, .17, .23, .29, .36, .45]
        if up > 0: X = curve(list(zip(k, [0, .0030, .0042, .0058, .0085, .0130, .0200, .0290]))); Y = curve(list(zip(k, [0, .0100, .0190, .0185, .0130, .0165, .0225, .0290])))
        else: X = curve(list(zip(k, [0, .0026, .0044, .0068, .0104, .0155, .0230, .0330]))); Y = curve(list(zip(k, [0, .0004, .0014, .0060, .0106, .0050, -.0040, -.0086])))
        B = np.minimum(b, .45); near = P0 + n * (X(B) * g * (0.42 + 0.58 * cs))[..., None]; near[..., 1] += Y(B) * g * cs * (1 if up > 0 else 1.0)
        ph = th / self.thc * PI / 2; hw, hh, yt, tt = D['throat']; ring = vec(hw * np.sin(ph), yt + up * hh * np.cos(ph), 0.5 - tt)
        s = clip((b - .45) / .55, 0, 1)[..., None]; q1 = near + n * (0.022 * (0.4 + 0.6 * cs))[..., None]; q1[..., 1] += up * 0.008 * cs; q2 = ring + np.array([0, 0, 0.030]); q2[..., 1] += up * 0.003 * np.cos(ph)
        far = near * (1 - s) ** 3 + q1 * 3 * s * (1 - s) ** 2 + q2 * 3 * s * s * (1 - s) + ring * s ** 3
        P = np.where((b <= .45)[..., None], near, far)
        if up < 0:  # tongue: a stiff pad on the floor
            tx = P[..., 0] / 0.036; tz = (0.5 - P[..., 2] - self.tf - 0.066) / 0.040; r = np.sqrt(tx * tx + tz * tz); P[..., 1] += 0.0155 * (1 - smooth(0.62, 1.02, r)) * (b > .3)
        return P

    def _mouth_rig(self, th, b, up):
        a = np.abs(th) / self.thc; cn = CW * smooth(0.70, 1, a) if up > 0 else (1 - CW) * smooth(0.83, 1, a); s = smooth(.45, 1, b); ph = np.cos(np.clip(a, 0, 1) * PI / 2)
        w = mix(cn, 0.22 * (1 - ph), s) if up > 0 else mix(1 - cn, 0.22 + 0.33 * ph, s); slide = smooth(0, .14, b) * (1 - smooth(.42, .95, b)) * (1 - smooth(0.80, 0.99, a))
        return np.stack([w, slide * up, 0 * w, 0 * w], -1)

    def _build(self):
        D = self.D; add = lambda *a, **k: self.patches.append(Patch(*a, **k)); out = lambda P: P * np.array([1, 1, 0]) + np.array([0, 0.0, 0]); thc = self.thc; uc = thc / (2 * PI)
        e = 1e-3; self.eye_rad = float(np.linalg.norm(self.base(np.array(self.eye_t), np.array(self.eye_th + e)) - self.base(np.array(self.eye_t), np.array(self.eye_th - e))) / (2 * e))
        TH = lambda u: (u - 0.5) * 2 * PI
        def cols(nm, no): # mouth columns are denser and end exactly at the corners
            m = 0.5 + uc * np.sign(lin(-1, 1, nm + 1)) * (np.abs(lin(-1, 1, nm + 1)) ** 0.92); o = lin(0.5 + uc, 1, no + 1)[1:]; return np.concatenate([(1 - o)[::-1], m, o])
        C = [cols(*D.get('cols', (34, 20))), cols(20, 11), cols(10, 7 if D.get('wing') else 5)]
        # snout
        sr = lambda v: v ** 1.55
        def snout(u, v): return self.skin(self.mouth(TH(u)) * sr(v), TH(u), gill=False)
        def snoutrig(u, v): t, th = self.mouth(TH(u)) * sr(v), TH(u); w = self.jawness(t, th); a = np.abs(th) / thc; d = (self.mouth(th) - t); w = np.where(a < 1, CW * smooth(0.70, 1, a) * smooth(0.03, 0, d), w); return np.stack([w, 0.16 * smooth(0.022, 0, d) * (1 - smooth(0.7, 1, a)), 0 * w, 0 * w], -1)
        rows = [np.array(D.get('rows', [0, .10, .22, .35, .48, .60, .71, .81, .885, .935, .972, 1])), np.array([0, .16, .36, .56, .75, .90, 1]), np.array([0, .3, .65, 1])]
        add('snout', (0, 0, 2048, 400), snout, [(C[i], rows[i]) for i in range(3)], lambda u, v, P: self.face(P, self.mouth(TH(u)) * sr(v), TH(u)), snoutrig, lambda P: P - np.array([0, self.mid(np.array(0.2)), 0.38]))
        # lips to the last gill slit
        vg = 0.46; gs = lambda f: vg + (1 - vg) * f
        def neckt(u, v): m = self.mouth(TH(u)); G = self.g0 + self.gill_line(TH(u)); G1 = self.g1 + self.gill_line(TH(u)) * 0; q = np.minimum(v / vg, 1); return np.where(v < vg, mix(m, G, 0.55 * q + 0.45 * q * q), mix(G, G1, (v - vg) / (1 - vg)))
        def neck(u, v): return self.skin(neckt(u, v), TH(u))
        def neckrig(u, v): t, th = neckt(u, v), TH(u); f, i, g = self.gills(t, th); w = self.jawness(t, th); a = np.abs(th) / thc; w = np.where((v < 1e-9) & (a < 1), 1 - (1 - CW) * smooth(0.83, 1, a), w); return np.stack([w, 0 * w, g * smooth(0.25, 0.88, f) * (f < 0.905) * (0.75 + 0.1 * i) * D.get('flare', 1), 0 * w], -1)
        n = 5.35; gr = [gs((i + f) / n) for i in range(5) for f in (0.04, 0.42, 0.875, 0.955)]; lead = [0, .02, .05, .09, .14, .20, .27, .35, .42]
        add('neck', (0, 400, 2048, 880), neck, [(C[0], np.array(sorted(lead + gr + [1]))), (C[1], np.array(sorted([0, .05, .12, .22, .34] + [gs((i + f) / n) for i in range(5) for f in (0.0, 0.88)] + [1]))), (C[2], np.array([0, .1, .3, .6, 1]))], lambda u, v, P: self.face(P, neckt(u, v), TH(u)), neckrig, out)
        # trunk
        t1 = self.t1; tr = lambda v: self.g1 + (t1 - self.g1) * v
        Ct = [lin(0, 1, 57), lin(0, 1, 31), lin(0, 1, 15)]
        def trunk(u, v): return self.skin(tr(v), TH(u), gill=False)
        def trunktex(u, v, P): h, c, r, b = self.hide(P, tr(v), TH(u)); return h, c, r
        for k in range(3): Ct[k] = C[k]
        add('trunk', (0, 880, 1180, 2048), trunk, [(Ct[0], np.concatenate([lin(0, .72, 21)[:-1], lin(.72, 1, 13)])), (Ct[1], lin(0, 1, 18)), (Ct[2], lin(0, 1, 9))], trunktex, None, out)
        # mouth: upper sheet left to right, lower sheet back again, one closed loop
        uth = lambda u: np.where(u < 0.5, mix(-thc, thc, u * 2), mix(thc, -thc, u * 2 - 1))
        def mouthfn(u, v): th = uth(u); return np.where((u < 0.5)[..., None], self.inside(th, v, 1), self.inside(th, v, -1))
        def mouthrig(u, v): th = uth(u); return np.where((u < 0.5)[..., None], self._mouth_rig(th, v, 1), self._mouth_rig(th, v, -1))
        def half(k): s = (C[k][(C[k] > 0.5 - uc - 1e-6) & (C[k] < 0.5 + uc + 1e-6)] - 0.5) / uc * 0.25 + 0.25; return np.concatenate([s, 0.5 + s[1:]])
        cav = lambda P: vec(0, self.D['throat'][2] + 0.012, 0.5 - self.tf - 0.055) - P
        add('mouth', (1180, 880, 2048, 1240), mouthfn, [(half(0), np.array([0, .05, .11, .17, .23, .29, .36, .45, .54, .64, .74, .84, .92, 1])), (half(1), np.array([0, .11, .23, .36, .6, .8, 1])), (half(2), np.array([0, .23, 1]))], self._gum, mouthrig, cav)
        hw, hh, yt, tt = D['throat']
        def throat(u, v): ph = np.where(u < 0.5, mix(-1, 1, u * 2), mix(1, 3, u * 2 - 1)) * PI / 2; k = (1 - smooth(0.0, 1.0, v) * 0.999) ** 0.8; arch = np.cos(v * 5 * 2 * PI) * 0.0045 * np.abs(np.sin(ph)) * smooth(0, .1, v) * smooth(1, .75, v); return vec((hw * k + arch) * np.sin(ph), yt + (hh * k + arch) * np.cos(ph), 0.5 - tt - v * 0.13)
        def throatrig(u, v): ph = np.where(u < 0.5, mix(-1, 1, u * 2), mix(1, 3, u * 2 - 1)) * PI / 2; c = np.cos(ph); w = np.where(c > 0, 0.22 * (1 - c), 0.22 + 0.33 * -c) * (1 - smooth(0, .55, v)); return np.stack([w, 0 * w, 0 * w, 0 * w], -1)
        add('throat', (1180, 1240, 2048, 1340), throat, [(half(0), lin(0, 1, 13)), (half(1), lin(0, 1, 5)), (half(2), lin(0, 1, 3))], self._throat, throatrig, lambda P: vec(0, yt, P[..., 2]) - P)
        self._fins(add); self._eye(add); self._teeth(); self._extras(add)

    def _gum(self, u, v, P):
        up = u < 0.5; X = P * 17.0; th = np.where(up, mix(-1, 1, u * 2), mix(1, -1, u * 2 - 1)); a = np.abs(th); f = fbm(X, 5, 4, 2); ff = fbm(X, 19, 3, 4); wet = noise(X, 40)
        flesh, gum, pal, deep = np.array([0.17, 0.070, 0.070]), np.array([0.52, 0.315, 0.295]), np.array([0.50, 0.37, 0.335]), np.array([0.030, 0.010, 0.010])
        w = np.where(up, smooth(.12, .18, v), smooth(.15, .23, v)) * (1 - smooth(.27, .36, v)); c = mix(flesh, gum, w[..., None]); c = mix(c, pal, smooth(.36, .58, v)[..., None] * 0.85); c = mix(np.array([0.32, 0.20, 0.19]), c, smooth(0.0, .05, v)[..., None])
        ves = np.exp(-((v - .10) / .035) ** 2); c = c * (1 - 0.40 * ves[..., None]); far = smooth(.34, .80, v); c = mix(c, deep, (far ** 1.3 * 0.93)[..., None])
        rug = np.sin(v * 95 + (f - 0.5) * 9 + a * a * 6) * 0.5 + 0.5; rm = smooth(.42, .5, v) * (1 - smooth(.8, .95, v)); vein = np.exp(-((noise(X, (9, 3, 9), 13) - 0.5) / 0.05) ** 2) * w
        c = c * (mix(0.72, 1.22, f) * mix(0.90, 1.10, ff))[..., None] * (1 - 0.25 * rug * rm)[..., None]; c = mix(c, np.array([0.40, 0.12, 0.13]), (vein * 0.38)[..., None])
        # scalloped gum: one bulge per tooth, a dark socket round each root
        A = self.tooth_arc[0]; B = self.tooth_arc[1]; s = np.where(up, np.interp(th * self.thc, A[0], A[1]), np.interp(th * self.thc, B[0], B[1])); d = np.abs(s - np.round(s)); sc = np.cos(np.pi * np.minimum(d * 2, 1)) * 0.5 + 0.5
        sock = np.exp(-((v - .235) / .022) ** 2) * smooth(.36, .10, d); c = c * (1 - 0.55 * sock[..., None]); h = (sc - 0.5) * 0.0018 * np.exp(-((v - .19) / .06) ** 2) - sock * 0.0022 + (ff - 0.5) * 0.0009 - rug * rm * 0.0012 + (f - 0.5) * 0.0014
        pore = smooth(0.78, 0.84, noise(X, 26, 9)) * w; c = c * (1 - 0.25 * pore[..., None]); return h, c, 0.30 + 0.18 * wet + 0.10 * f

    def _throat(self, u, v, P):
        X = P * 17.0; ph = np.where(u < 0.5, mix(-1, 1, u * 2), mix(1, 3, u * 2 - 1)) * PI / 2; ar = np.cos(v * 5 * 2 * PI) * 0.5 + 0.5; s = np.abs(np.sin(ph)) ** 0.7; f = fbm(X, 6, 3)
        arch = np.array([0.50, 0.30, 0.28]); slit = np.array([0.018, 0.006, 0.006]); c = mix(slit, arch, (ar ** 1.5)[..., None]); c = mix(np.array([0.24, 0.11, 0.105]), c, s[..., None]); rake = (np.sin(ph * 60) * 0.5 + 0.5) * s * ar * (1 - ar) * 4
        c = c * mix(0.7, 1.2, f)[..., None] * (1 + 0.5 * rake)[..., None] * (1 - smooth(0.05, 0.9, v) * 0.95)[..., None] * 0.8; return ar * s * 0.001, c, 0.35 + 0 * f

    # ---------- fins ----------
    def _fin(self, S, side):
        """S: root angle, direction, span, leading and trailing edge over the span, thickness. side: +1 / -1 mirrors."""
        le, te, ang, dir_, span, thick, fil, droop = S['le'], S['te'], math.radians(S['at']), np.array(S['dir'], float), S['span'], S['thick'], S.get('fillet', 0.010), S.get('droop', 0)
        r0, r1 = le(np.array(0.0)), te(np.array(0.0)); rad = 0.09 if S['at'] % 180 else 0.06
        def fn(u, v):
            s = v; h = s * span; c = 1 - np.abs(1 - 2 * u); sd = np.where(u < 0.5, -1.0, 1.0); c = 1 - c  # u 0 trailing edge (belly side) -> .5 leading edge -> 1 trailing edge
            c = 0.5 - 0.5 * np.cos(c * PI); a, b = le(s), te(s); tip = np.sqrt(np.maximum(0, 1 - clip((s - 0.90) / 0.10, 0, 1) ** 2)); m = a + (b - a) * 0.62; a, b = m + (a - m) * tip, m + (b - m) * tip
            k = clip(1 - h / fil, 0, 1); f = fil * (1 - np.sqrt(np.maximum(0, 1 - k * k))); ch = np.maximum(b - a, 0); x = c
            tau = 5 * thick * ch * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4) * (1 - 0.35 * s) + 0.0004 * np.sin(x * PI)
            p = a - f * 1.1 * (1 - x) * (x < 1) + (b - a) * x + f * 0.5 * x; root = r0 + (r1 - r0) * x - f * 1.1 * (1 - x) + f * 0.5 * x; lat = tau + f * np.sin(np.minimum(x, 1 - x) * 2 * PI / 2) ** 0.5
            B = self.base(root, ang + sd * lat / rad); d = dir_ + np.array([0, -1.0, 0]) * droop * s[..., None]
            return (B + vec(0 * p, 0 * p, -(p - root)) + d * h[..., None]) * np.array([side, 1, 1])
        return fn

    def _fins(self, add):
        for S in self.D['fins']:
            for side, rect in zip(S['sides'], S['rects']):
                fn = self._fin(S, side); at = math.radians(S['at']); nu, nv = S['res']; R0 = S.get('fillet', 0.010) / S['span']; near = np.array([0, .06, .3, .7, 1]) * R0
                g = [(lin(0, 1, nu * 2 + 1), np.concatenate([near, 1 - (1 - lin(R0, 1, nv)[1:]) ** 1.0 * 1.0, [1.0]][:2])), (lin(0, 1, max(4, nu // 2) * 2 + 1), np.concatenate([[0, R0 * .4], lin(R0, .9, max(2, nv // 3)), [1]])), (lin(0, 1, 5), np.array([0, .1, .4, .8, 1]))] # LOD 2: enough stations to keep the free rear tip and the tip apart, or the trailing edge turns into one deep notch
                g[0] = (g[0][0], np.unique(np.concatenate([near, lin(R0, .9, nv), [.95, .985, 1]])))
                if S.get('small'): g[2] = (lin(0, 1, 3) , np.array([0, 1.]))
                fold = S.get('two', False)
                def tex(u, v, P, S=S, side=side, at=at, fold=fold):
                    c = np.abs(1 - 2 * u); c = np.abs(2 * u - 1); rootc = S['le'](np.array(0.0)) + (S['te'](np.array(0.0)) - S['le'](np.array(0.0))) * c; X = P * 17.0
                    under = np.where(u < 0.5, 1.0, 0.0) if fold else S.get('pale', 0.0); t = 0.5 - P[..., 2]
                    under = under * (1 - smooth(.80, .97, v + 0.12 * (fbm(X, 1.6, 3, 6) - 0.5))) if fold else np.zeros_like(u) + under
                    h, col, ro, bel = self.hide(P, t, np.full(u.shape, at), belly=under); fw = 1 - smooth(0, .16, v)
                    if (fw > 0).any(): # blend into the flank's own counter-shading at the root
                        ho, co, r2, b2 = self.hide(P, t, self.angle(P)); w = smooth(.03, .0, v) if fold else smooth(.12, 0, v); col = mix(col, co, w[..., None])
                    ray = np.sin((c + 0.10 * v) * (S['te'](v) - S['le'](v)) / 0.0021 + noise(X, 1.4) * 5) * 0.5 + 0.5; h = h + ray * 0.00022 * smooth(.1, .4, v)
                    edge = np.maximum(smooth(.87, 1.0, c), smooth(.93, 1, v)); fray = smooth(.45, .72, fbm(X, (6, 6, 14), 3, 50)); col = col * (1 - 0.30 * edge * fray)[..., None]; col = mix(col, np.array([0.55, 0.50, 0.47]), (edge * smooth(.62, .74, fbm(X, 5, 3, 90)) * 0.6)[..., None])
                    if S.get('ink'): col = mix(col, np.array([.030, .032, .036]), (S['ink'][1] * smooth(S['ink'][0], S['ink'][0] + .14, v + .10 * (fbm(X, 3.2, 3, 70) - .5) + .05 * c))[..., None])
                    return h, col, ro + 0.05 * edge
                def rig(u, v, S=S): w = v ** 1.6 if S.get('flex') else 0 * v; return np.stack([0 * w, 0 * w, 0 * w, w], -1)
                add(S['name'], rect, fn, g, tex, rig, self._finref(fn), ao=True)
        # tail: one crescent from lower to upper tip
        T = self.D['tail']; up, dn = T['up'], T['down']; le = lambda s: T['root'] + np.where(s > 0, up[1], dn[1]) * np.abs(s) ** 1.12; tw = lambda s: np.sqrt(s * s + 0.0045) - 0.067 * (1 - np.abs(s))
        te = lambda s: T['fork'] + (T['root'] + np.where(s > 0, up[1], dn[1]) + 0.004 - T['fork']) * tw(s) ** T.get('full', 1.06) - 0.0050 * np.exp(-((s - 0.86) / 0.020) ** 2) + 0.005 * np.exp(-((s - 0.92) / 0.035) ** 2)
        ym = float(self.mid(np.array(math.sqrt(self.ped)))) ; nr = self.rs.rand(64)
        def ragged(s): return 0.0036 * (np.interp(np.abs(s) * 31 + (s < 0) * 17, np.arange(64), nr) - 0.5) - 0.007 * np.exp(-((s - 0.42) / 0.013) ** 2) - 0.006 * np.exp(-((s + 0.6) / 0.016) ** 2)
        def tail(u, v):
            s = v * 2 - 1; c = np.abs(1 - 2 * u); sd = np.where(u < 0.5, -1.0, 1.0); c = 0.5 - 0.5 * np.cos(c * PI); a, b = le(s), te(s) + ragged(s) * T.get('rag', 1); q = clip((np.abs(s) - 0.93) / 0.07, 0, 1); tip = np.sqrt(np.maximum(0, 1 - q * q)); m = a + (b - a) * 0.7; a, b = m + (a - m) * tip, m + (b - m) * tip
            ch = b - a; core = np.exp(-(s / 0.10) ** 2); tk = 0.075 + 0.05 * core; tau = 5 * tk * ch * (0.2969 * np.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4) + core * 0.010 * np.sin(np.minimum(c * 1.3, 1) * PI) ** 0.7
            return vec(sd * tau, ym + np.where(s > 0, up[0], dn[0]) * s, 0.5 - (a + ch * c))
        def tailtex(u, v, P):
            s = v * 2 - 1; X = P * 17.0; c = np.abs(1 - 2 * u); t = 0.5 - P[..., 2]; h, col, ro, bel = self.hide(P, t, np.full(u.shape, 2.0), belly=T.get('pale', .30) * np.exp(-((s + 0.08) / 0.16) ** 2) + 0.26 * smooth(-.05, -.5, s)); ray = np.sin((np.abs(s) * 95 + c * 9 + noise(X, 1.4) * 4)) * 0.5 + 0.5; h = h + ray * 0.0003 * smooth(.06, .3, np.abs(s))
            edge = np.maximum(smooth(.86, 1.0, c), smooth(.95, 1, np.abs(s))); fray = smooth(.45, .7, fbm(X, (6, 14, 6), 3, 50)); col = col * (1.18 - 0.35 * edge * fray)[..., None]
            if T.get('ink'): col = mix(col, np.array([.030, .032, .036]), (T['ink'] * np.maximum(smooth(-.62, -.80, s + .12 * (fbm(X, 3.2, 3, 70) - .5)), smooth(.80, .98, c) * smooth(.10, .30, s) * .8))[..., None])
            return h, col, ro
        sv = np.concatenate([-1 + (1 - np.cos(lin(0, PI / 2, 15)[:-1])) * 1.0, np.sin(lin(0, PI / 2, 17)) ** 0.9]); sv = np.unique(np.round(np.concatenate([sv, [.40, .42, .44, -.62, -.6, -.58, -.05, .05, -.1, .1, 0.835, .86, .885, .92]]), 4)); sv = sv[np.concatenate([[True], np.diff(sv) > 0.006])]; sv[-1] = 1
        add('tail', (1180, 1640, 1614, 2048), tail, [(lin(0, 1, 23), (sv + 1) / 2), (lin(0, 1, 11), np.array([0, .06, .15, .3, .43, .5, .57, .7, .85, .95, 1])), (lin(0, 1, 5), np.array([0, .14, .32, .5, .68, .86, 1]))], tailtex, None, self._finref(tail))

    def _finref(self, fn):
        """Outward = away from the mid-chord line of the same span station."""
        def ref(P): return P - 0.5 * (P + P[:, ::-1])
        return ref

    # ---------- eyes ----------
    def _eye(self, add):
        r = self.eye_r; e = 1e-3; t0, th0 = self.eye_t, self.eye_th; c = self.skin(np.array(t0), np.array(th0), False); n = unit(np.cross(self.skin(np.array(t0), np.array(th0 + e), False) - c, self.skin(np.array(t0 + e), np.array(th0), False) - c)); n = n if n[0] > 0 else -n
        self.eye_c = c + n * (-0.42 * r); C = self.eye_c; RR = curve([(0, 3.0), (.3, 2.0), (.5, 1.5), (.68, 1.2), (.84, 1.03), (.92, .99), (1, .93)]); HH = curve([(0, -.07), (.3, .05), (.5, .20), (.68, .46), (.84, .50), (.92, .34), (1, -.25)])
        def where(u, v):
            ph = u * 2 * PI; up = np.sin(ph); lid = 1 - 0.26 * np.maximum(0, up) ** 1.5 * smooth(.45, .84, v) - 0.10 * np.maximum(0, -up) * smooth(.45, .84, v); rr = RR(v) * r * lid; return t0 + rr * 1.10 * np.cos(ph), th0 + rr * up / self.eye_rad
        def ring(side):
            def fn(u, v):
                ph = u * 2 * PI; up = np.sin(ph); t, th = where(u, v)
                S = self.skin(t, th, False); d = 2e-3; N = unit(np.cross(self.skin(t, th + d, False) - S, self.skin(t + d, th, False) - S)); N = np.where((N[..., :1] < 0), -N, N); return (S + N * ((HH(v) + 0.42 * np.maximum(0, up) * smooth(.2, .75, v) * (1 - 0.4 * np.maximum(0, np.cos(ph)))) * r)[..., None]) * np.array([side, 1, 1])
            return fn
        def rtex(u, v, P): t, th = where(u, v); h, c, ro = self.face(P, t, th * np.sign(P[..., 0]), eye=False); w = smooth(.25, .8, v); wr = np.sin(v * 46 + noise(P * 17, 9) * 3) * 0.5 + 0.5; c = c * (1 - 0.62 * w)[..., None]; return h - wr * w * 0.0004, mix(c, np.array([0.05, 0.035, 0.035]), smooth(.86, .97, v)[..., None]), ro - 0.12 * w
        def ball(side):
            def fn(u, v): # pole v = 0 looks outwards
                ax = n; b = unit(np.cross(ax, [0, 1, 0])); a = np.cross(b, ax); ph = u * 2 * PI; q = v * PI; return (C + r * 0.99 * (ax * np.cos(q)[..., None] + (b * np.cos(ph)[..., None] + a * np.sin(ph)[..., None]) * np.sin(q)[..., None])) * np.array([side, 1, 1])
            return fn
        def btex(u, v, P):
            q = v * 180; f = noise(np.stack([np.cos(u * 2 * PI) * 9, np.sin(u * 2 * PI) * 9, v * 6], -1), 1.6); c = np.array([0.016, 0.016, 0.018]) + 0 * P; I = self.D.get('iris'); iris = (smooth(25, 29, q) if I is None else smooth(.8, 1.15, np.hypot(q * np.cos(u * 2 * PI) / 8, q * np.sin(u * 2 * PI) / 27))) * (1 - smooth(44, 49, q)); c = mix(c, np.array(I or (0.060, 0.056, 0.066)) * (0.6 + f)[..., None], iris[..., None]); w = smooth(52, 66, q); return 0 * v, mix(c, np.array([0.60, 0.55, 0.50]) * (0.78 + 0.35 * f)[..., None], w[..., None]), 0.06 + 0.30 * w
        for side in (1, -1):
            add('lid', (1614, 1840, 1831, 1880) if side > 0 else (1831, 1840, 2048, 1880), ring(side), [(lin(0, 1, 25), np.array([0, .3, .5, .68, .84, .92, 1])), (lin(0, 1, 13), np.array([0, .5, .84, 1])), None], rtex, None, lambda P, s=side: np.broadcast_to(n * [s, 1, 1], P.shape))
            add('eye', (1774, 1880, 1911, 1960), ball(side), [(lin(0, 1, 17), lin(0, 1, 10)), (lin(0, 1, 9), lin(0, 1, 5)), None], btex, lambda u, v: np.stack([0 * u, 0 * u, 0 * u - 1, 0 * u], -1), lambda P, s=side: P - C * [s, 1, 1], ao=False)

    # ---------- teeth ----------
    def _teeth(self): # D['fang']: 0 broad blades .. 1 the mako's narrow hooks
        """Serrated blades in three rows. The functional row stands on the gum crest, the replacements lie behind it, folded inwards."""
        D = self.D; R = np.random.RandomState(D['seed'] + 9); H = D['tooth']; self.tooth_arc = []; self.tooth = []; thc = self.thc
        for up, n, hs, ws, bc in ((1, D['teeth'][0], 1.0, 0.86, .225), (-1, D['teeth'][1], 0.94, 0.70, .23)):
            th = lin(-thc * .93, thc * .93, 600); G = self.inside(th, np.full(600, bc), up); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=1))]); s /= s[-1]
            x = np.abs(lin(-1, 1, n)); size = (1 - 0.62 * x ** 2.2) * (1 - 0.10 * np.exp(-((x - .30) / .05) ** 2)); w = size / size.sum(); mid = np.cumsum(w) - w / 2; self.tooth_arc.append((th, np.interp(s, mid, np.arange(n), left=-0.5, right=n - 0.5)))
            arc = float(np.sum(np.linalg.norm(np.diff(G, axis=0), axis=1)))
            for row, (bb, tilt, k) in enumerate(((bc, -8, 1.0), (bc + .065, 48, .93), (bc + .12, 74, .84))):
                for i in range(n):
                    if row and R.rand() < 0.10: continue
                    q = mid[i] + (R.rand() - .5) * w[i] * .22; a = float(np.interp(q, s, th)); e = 4e-3; p = self.inside(np.array([a - e, a, a + e]), np.full(3, bb), up); tan = unit(p[2] - p[0]); g0 = self.inside(np.array([a, a]), np.array([bc - .05, bc + .05]), up); inn = g0[1] - g0[0]; inn[1] = 0; inn = unit(inn - tan * np.dot(inn, tan))
                    big = size[i] * k * (1 + (R.rand() - .5) * .22); wid = w[i] * arc * (1.16 if up > 0 else 1.0) * k * (1 - 0.42 * D.get('fang', 0)); hh = H * hs * big; br = R.rand(); snap = 0.0
                    if row == 0 and br < .07: hh *= .55            # a replacement still growing in
                    elif row == 0 and br < .15: snap = .22 + R.rand() * .2 # broken tip
                    an = math.radians(tilt + (R.rand() - .5) * 12); lean = (0.20 * (x[i]) + (R.rand() - .5) * .10) * np.sign(a or 1); axis = unit(np.array([0, -up, 0]) * math.cos(an) + inn * math.sin(an) + tan * lean); lab = unit(-inn * math.cos(an) + np.array([0, -up, 0]) * math.sin(an)); lat = unit(np.cross(axis, lab)); lab = np.cross(lat, axis); lat = lat * (1 if np.dot(lat, tan) > 0 else -1)
                    rig = self._mouth_rig(np.array(a), np.array(min(bb, .30)), up); self.tooth.append(dict(o=p[1] - axis * hh * .20, axis=axis, lab=lab, lat=lat, h=hh * 1.20, w=wid, row=row, rig=rig, snap=snap, var=R.randint(3), bend=(R.rand() - .3) * .18 * np.sign(a or 1) * np.sign(np.dot(lat, tan)), up=up, jit=R.rand(20)))
        self.tooth_rect = (1911, 1880, 2048, 2048)

    def _tooth(self, T, lod):
        """Labial face nearly flat, lingual face full; the serration shows in the outline of the front row."""
        if lod and T['row']: return None if lod > 1 or T['row'] > 1 else self._tooth(dict(T, row=9), 0)
        full = T['row'] == 0 and lod == 0; K = 8 if full else 4 if lod == 0 and T['row'] == 1 else 2 if lod == 0 else 1; vs = lin(0, 1, K + 1); P, N, U = [], [], []; S = [(-1, 0), (0, .42), (1, 0), (0, -1.0), (-1, 0)] if not full else [(-1, 0), (-.5, .34), (.5, .34), (1, 0), (.5, -.8), (-.5, -.8), (-1, 0)]
        end = 1 - T['snap']
        for r, v in enumerate(vs):
            z = v * end; half = T['w'] / 2 * (1.04 - 0.10 * smooth(.25, 0, z)) * (1 - z ** 1.25) ** 0.96 + (0.0003 if T['snap'] else 0); half *= 1 + (0.11 * (T['jit'][r] - .5) if full and 0 < r < K else 0); th = T['w'] * .135 * (1 - z ** 1.6 * .93); hook = T['bend'] * z * z * T['w']; curl = 0.07 * T['h'] * z * z
            for j, (a, b) in enumerate(S):
                sj = 1 + (0.09 * (T['jit'][(r * 3 + j) % 20] - .5) if full and abs(a) == 1 and 0 < r < K else 0)
                P.append(T['o'] + T['axis'] * T['h'] * z + T['lat'] * (a * half * sj + hook) + T['lab'] * (b * th - curl)); N.append(T['lat'] * a * (1.0 if abs(a) == 1 else .45) + T['lab'] * (np.sign(b) * 1.1 if b else 0) + T['axis'] * .12); U.append(((j / (len(S) - 1)), v * end))
        P, N, U = np.array(P), unit(np.array(N)), np.array(U); m = len(S); i = (np.arange(K)[:, None] * m + np.arange(m - 1)[None]).ravel(); I = np.concatenate([np.stack([i, i + 1, i + m + 1], 1), np.stack([i, i + m + 1, i + m], 1)]); fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); ok = np.linalg.norm(fn, axis=1) > 1e-12
        I = np.where((np.sum(fn * N[I[:, 0]], 1) + np.sum(fn * N[I[:, 1]], 1) < 0)[:, None], I[:, ::-1], I)[ok]; x0, y0, x1, y1 = self.tooth_rect; w = (x1 - x0) / 3
        return dict(P=P, N=N, U=np.stack([(x0 + T['var'] * w + 2 + U[:, 0] * (w - 4)) / 2048, (y0 + 2 + U[:, 1] * (y1 - y0 - 4)) / 2048], -1), R=np.broadcast_to(T['rig'], (len(P), 4)), I=I)

    def _toothtex(self, A, size):
        """Enamel: ivory blade, brown band above the root, growth lines, dark serrated edge. Maps u: edge, labial face, edge, lingual face, edge."""
        k = size / 2048; X0, Y0, X1, Y1 = self.tooth_rect; w3 = (X1 - X0) / 3
        for q in range(3):
            x0, x1, y0, y1 = [int(round(c * k)) for c in (X0 + q * w3, X0 + (q + 1) * w3, Y0, Y1)]; w, h = x1 - x0, y1 - y0; u, v = np.meshgrid(clip((np.arange(w) + .5 - 2 * k) / (w - 4 * k), 0, 1), clip((np.arange(h) + .5 - 2 * k) / (h - 4 * k), 0, 1)); p = np.stack([u * 6, v * 5, 0 * u + q * 9.0], -1)
            f = fbm(p, 1.5, 4); st = fbm(np.stack([u * 34, v * 2.2, 0 * u + q], -1), 1.0, 3); e = np.minimum(np.abs(u - np.round(u * 2) / 2) * 2, 1); face = np.abs(np.sin(u * 2 * PI)); band = smooth(.30, .20, v + 0.10 * face - 0.05); c = mix(np.array([0.93, 0.89, 0.78]), np.array([0.76, 0.68, 0.53]), smooth(.45, .75, f)[..., None]) * mix(.86, 1.08, st)[..., None]
            c = mix(c, np.array([0.40, 0.285, 0.215]) * mix(.7, 1.2, f)[..., None], (band * .88)[..., None]); se = smooth(.16, .02, e) * (v > .2); not_ = np.sin(v * 150) * .5 + .5; c = c * (1 - se * (.18 + .45 * not_))[..., None]; c = mix(c, np.array([.30, .10, .09]), (smooth(.21, .12, v) * .8)[..., None]); c = c * mix(1, 1.06, smooth(.6, 1, v))[..., None]
            H = st * .25 - se * not_ * .9 + band * .35; gx, gy = np.gradient(H, axis=1) * 1.3, np.gradient(H, axis=0) * 1.3; l = np.sqrt(gx * gx + gy * gy + 1); s = np.s_[y0:y1, x0:x1]; A['nrm'][s] = np.stack([-gx / l, gy / l, 1 / l], -1) * .5 + .5; A['col'][s] = clip(c, 0, 1); A['rough'][s] = clip(.24 + .3 * band + .15 * f, 0, 1)

    # ---------- passengers ----------
    def _extras(self, add):
        """Remoras under the belly and copepod threads on the fins: they give the scale."""
        rect = (1774, 1960, 1911, 2048)
        def tex(u, v, P): f = noise(np.stack([u * 9, v * 14, 0 * u], -1), 1.0); st = np.exp(-((np.abs(u - .5) - .25) / .05) ** 2); c = mix(np.array([.20, .21, .22]), np.array([.55, .55, .52]), st[..., None]) * (.75 + .5 * f)[..., None]; return 0 * u, c, .5 + 0 * u
        for t, th, side, L, yaw in self.D['remoras']:
            o = self.skin(np.array(t), np.array(math.radians(th) * side), False); n = unit(o * [1, 1, 0]); f = unit(np.array([math.sin(yaw) * .25, 0, 1])); f = unit(f - n * np.dot(f, n)); s = np.cross(n, f)
            def fn(u, v, o=o, n=n, f=f, s=s, L=L):
                a = u * 2 * PI; r = np.interp(v, [0, .06, .2, .45, .75, .9, .94, 1], [0, .055, .078, .080, .045, .02, .014, .001]) * L; fl = 1 + 3.2 * smooth(.88, 1, v); fl = np.where(v > .995, 30, fl); dor = np.interp(v, [0, .45, .5, .6, .8, 1], [0, 0, .05, .035, .01, 0]) * L; return o + n * (0.055 * L + r * .85 * np.cos(a) + np.where(np.abs(np.sin(a)) < .3, np.sign(np.cos(a)) * dor, 0))[..., None] + s * (r * np.sin(a) * fl)[..., None] - f * ((v - .3) * L)[..., None]
            add('remora', rect, fn, [(lin(0, 1, 9), np.array([0, .06, .2, .45, .5, .62, .78, .9, .95, 1])), None], tex, None, lambda P: P - P.mean(1, keepdims=True), ao=False)


def mid_noise(X):
    return fbm(X, (2.2, 2.2, 5), 3, 12)


# ---------- assembly ----------
def merge(L):
    n = 0; out = {k: [] for k in 'PNURI'}
    for m in L:
        if m is None: continue
        for k in 'PNUR': out[k].append(m[k])
        out['I'].append(m['I'] + n); n += len(m['P'])
    return {k: np.concatenate(v) for k, v in out.items()}


def geometry(S, lod):
    """All patches of one LOD. A patch whose grid list runs out before this LOD is dropped."""
    L = []
    for p in S.patches:
        if lod < len(p.grids) and p.grids[lod] is not None: L.append(p.mesh(lod))
    return merge(L + [S._tooth(T, lod) for T in S.tooth])


def pose(G, S, jaw, flare=0, roll=0, pec=0):
    """The same deformation as SHARK_RIG in swim.js, for previews and for baking occlusion with the mouth open."""
    P, N, R = G['P'].copy(), G['N'].copy(), G['R']; D = S.D
    def rot(M, w, y0, z0, A, vec_=False):
        c, s = np.cos(A * w), np.sin(A * w); y, z = M[:, 1] - (0 if vec_ else y0), M[:, 2] - (0 if vec_ else z0); M[:, 1] = y * c - z * s + (0 if vec_ else y0); M[:, 2] = y * s + z * c + (0 if vec_ else z0)
    ey = R[:, 2] < -.5; E = S.eye_c
    for sd in (1, -1):
        m = ey & (np.sign(P[:, 0]) == sd); a = roll * 1.9 * sd; d = P[m] - E * [sd, 1, 1]; c, s = math.cos(a), math.sin(a); P[m] = np.stack([d[:, 0] * c - d[:, 2] * s, d[:, 1], d[:, 0] * s + d[:, 2] * c], -1) + E * [sd, 1, 1]
    sl = jaw * R[:, 1]; k = S.D['slide']; P[:, 1] += np.where(sl > 0, -k[0], -k[2]) * sl; P[:, 2] += np.where(sl > 0, k[1], -k[3]) * sl
    P += N * (np.maximum(R[:, 2], 0) * flare * .010)[:, None]; hz = .5 - S.hinge[1]
    rot(P, R[:, 0] * jaw, S.hinge[0], hz, D['gape']); rot(N, R[:, 0] * jaw, 0, 0, D['gape'], True)
    h = smooth(.5 - .27, .5 - .12, P[:, 2]) * jaw; rot(P, h, D['lift'][1], .5 - .20, -D['lift'][0]); rot(N, h, 0, 0, -D['lift'][0], True)
    P[:, 1] += R[:, 3] * pec * .06
    return dict(G, P=P, N=N)


def to_object(G, name, L, rig=True):
    P, N = G['P'] * L, G['N']; me = bpy.data.meshes.new(name); B = np.stack([P[:, 0], -P[:, 2], P[:, 1]], -1)
    me.from_pydata(B.tolist(), [], G['I'].tolist()); me.update(); uv = me.uv_layers.new(name='uv'); li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
    U = G['U'][li].copy(); U[:, 1] = 1 - U[:, 1]; uv.data.foreach_set('uv', U.astype(F32).ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if rig: a = me.attributes.new('_RIG', 'QUATERNION', 'POINT'); a.data.foreach_set('value', clip(G['R'], -1, 1).astype(F32).ravel())
    me.normals_split_custom_set_from_vertices(np.stack([N[:, 0], -N[:, 2], N[:, 1]], -1).tolist()); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def image(name, A, srgb):
    h, w = A.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    if A.ndim == 2: A = np.stack([A] * 3, -1)
    im.pixels.foreach_set(np.concatenate([A[::-1], np.ones((h, w, 1))], -1).astype(F32).ravel()); im.update(); im.pack(); return im


def maps(S, size):
    A = dict(col=np.zeros((size, size, 3), F32) + .2, nrm=np.zeros((size, size, 3), F32) + np.array([.5, .5, 1], F32), rough=np.zeros((size, size), F32) + .5); done = set()
    for p in S.patches:
        if p.rect in done or p.tex is None: continue
        done.add(p.rect); p.bake(A, size)
    S._toothtex(A, size); return A


def occlusion(S, size, samples=24):
    """Cycles AO of the LOD 0 mesh with the mouth half open; only patches with their own texels are written."""
    G = pose(merge([p.mesh(0) for p in S.patches if p.ao and p.name != 'lid']), S, .55, .5); T = pose(merge([S._tooth(t, 0) for t in S.tooth]), S, .55)
    a, b = to_object(G, 'ao', 1.0, False), to_object(T, 'aot', 1.0, False); m = bpy.data.materials.new('ao'); m.use_nodes = True; a.data.materials.append(m); w = bpy.data.worlds.new('ao'); bpy.context.scene.world = w; w.light_settings.distance = .11
    im = lib.bake(a, 'AO', size, samples=samples, margin=4); px = np.empty(size * size * 4, F32); im.pixels.foreach_get(px); o = px.reshape(size, size, 4)[::-1, :, 0].copy()
    for _ in range(2): o = (o + np.roll(o, 1, 0) + np.roll(o, -1, 0) + np.roll(o, 1, 1) + np.roll(o, -1, 1)) / 5
    for ob in (a, b): bpy.data.objects.remove(ob)
    bpy.data.images.remove(im); return o


def material(S, A, ao, name):
    size = A['col'].shape[0]; ix = np.arange(size) * ao.shape[0] // size; o = ao[ix][:, ix]; hold = np.ones_like(o); inside = np.zeros_like(o); s = size / 2048
    for p in S.patches:
        x0, y0, x1, y1 = [int(round(c * s)) for c in p.rect]
        if not p.ao or p.name == 'lid': hold[y0:y1, x0:x1] = 0
        if p.name in ('mouth', 'throat'): inside[y0:y1, x0:x1] = 1
    x0, y0, x1, y1 = [int(round(c * s)) for c in S.tooth_rect]; hold[y0:y1, x0:x1] = 0
    f = mix(1, clip(o, 0, 1) ** mix(.50, 1.0, inside), hold); col = clip(A['col'] * f[..., None], 0, 1); orm = np.stack([f, A['rough'], 0 * f], -1); orm = orm[::2, ::2]
    return col, A['nrm'], orm


def shoot(path, obs, cams, res=(720, 480), samples=20, water=False):
    """Cycles stills from given (eye, target, lens) in game coordinates, body lengths."""
    from mathutils import Vector
    sc = bpy.context.scene; cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); cam.data.clip_start = .01; key = bpy.data.objects.new('key', bpy.data.lights.new('key', 'SUN')); key.data.energy = 3.0; key.data.angle = .3; key.rotation_euler = (.45, .25, .3); sc.collection.objects.link(key)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.30, .42, .50, 1); bg.inputs[1].default_value = .75; sc.world = w; sc.camera = cam; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = res
    for name, eye, at, lens in cams:
        e, a = [Vector((p[0], -p[2], p[1])) for p in (eye, at)]; cam.location = e; cam.rotation_euler = (a - e).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; sc.render.filepath = f'{path}-{name}.png'; bpy.ops.render.render(write_still=True)
    for o in (cam, key): bpy.data.objects.remove(o)


def spheres(S):
    """Body spheres for Predators.js: radius and height off the axis every 0.11 L from the jaws back, fins left out."""
    r, y = [], []; W = S.D.get('wing')
    for i in range(9):
        t = .05 + i * .11
        if t < S.ped: P = S.skin(np.array(max(t, .05)), lin(-PI, PI, 181), False); r.append((min(np.ptp(P[:, 0]), 2 * W if W else 9) + np.ptp(P[:, 1])) / 4); y.append((P[:, 1].max() + P[:, 1].min()) / 2)
        else: r.append(.045); y.append(float(S.mid(np.array(math.sqrt(S.ped)))) + .012)
    return r, y


def run(name, D, argv):
    """argv: preview (default) | export"""
    lib.reset(); S = Shark(D); final = 'export' in argv; size = D['tex'] if final else 1024; G = [geometry(S, i) for i in range(3)]; print('TRIS', [len(g['I']) for g in G], 'verts', [len(g['P']) for g in G])
    A = maps(S, size); ao = np.ones((512, 512), F32) if 'noao' in argv else occlusion(S, 1024 if final else 512); col, nrm, orm = material(S, A, ao, name); imgs = [image(name + '_c', col, True), image(name + '_n', nrm, False), image(name + '_r', orm, False)]
    r, y = spheres(S); print('SPHERES r', [round(float(v), 3) for v in r], 'y', [round(float(v), 3) for v in y]); print('RIG hinge', S.hinge, 'eye', [round(float(v), 4) for v in S.eye_c], 'gape', D['gape'], 'lift', D['lift'], 'slide', D['slide'])
    out = os.path.join(lib.ROOT, '.smoke', 'sharks', name); shots = D['shots']; want = [a[5:] for a in argv if a.startswith('only=')]
    for tag, (jaw, flare, roll, cams) in shots.items():
        if want and tag not in want[0].split(','): continue
        ob = to_object(pose(G[0], S, jaw, flare, roll), 'pv', 1.0, False); lib.final_material(ob, *imgs, name='pv'); shoot(f'{out}-{tag}', [ob], cams); bpy.data.objects.remove(ob)
    if final:
        obs = [to_object(g, f'lod{i}', D['L']) for i, g in enumerate(G)]; m = lib.final_material(obs[0], *imgs, name=name)
        for o in obs[1:]: o.data.materials.append(m)
        lib.export(name, obs)
