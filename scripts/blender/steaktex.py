"""The biggest one, day 6: outline and painted maps of a fish cutlet, plain numpy (no bpy), so it can be looked at in seconds:
  <blender>/5.2/python/bin/python3.13 scripts/blender/steaktex.py <dir>   writes top.ppm, side.ppm, mask.pgm

What tells a cutlet of fish from a slice of tree trunk: the open belly between two flaps, four loins of rosy sheets with WHITE tissue
between them, the dark red wedge of side muscle under the skin, a fat line and grey skin all the way round. The flesh is painted redder than it
should look: the warm lamp of the hob bleaches it. Metres, seen from above, belly to the diner (+z).
"""
import math, sys
import numpy as np

clamp = lambda x, a=0.0, b=1.0: np.minimum(np.maximum(x, a), b)
ss = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(clamp((x - a) / (b - a)))
def mix(a, b, t): return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * np.asarray(t, float)[..., None]
def value(x, y, seed):
    """Smooth value noise, about 0..1, period 256."""
    g = np.random.default_rng(seed).random((256, 256)); i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - i, y - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); q = lambda a, b: g[(i + a) & 255, (j + b) & 255]; return (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v
def fbm(x, y, seed, n=4, gain=0.5):
    s = sum(value(x * 2 ** k + k * 17.3, y * 2 ** k + k * 5.1, seed + k) * gain ** k for k in range(n)); return s / sum(gain ** k for k in range(n))

T = 0.125; HX, HZ = 0.69, 0.46 # half extent of the painted sheet
CAV = [(-0.055, 0.405), (-0.074, 0.345), (-0.088, 0.27), (-0.080, 0.19), (-0.050, 0.125), (0.004, 0.100), (0.054, 0.128), (0.086, 0.20), (0.092, 0.28), (0.078, 0.35), (0.060, 0.40)]
SKIN = [(0.078, 0.428), (0.13, 0.437), (0.25, 0.425), (0.42, 0.365), (0.565, 0.25), (0.650, 0.09), (0.655, -0.08), (0.580, -0.225), (0.430, -0.335), (0.230, -0.400), (0.075, -0.420), (0.000, -0.436), (-0.075, -0.420), (-0.240, -0.402), (-0.440, -0.330), (-0.590, -0.215), (-0.660, -0.060), (-0.640, 0.105), (-0.550, 0.262), (-0.410, 0.370), (-0.240, 0.428), (-0.125, 0.436), (-0.074, 0.430)]
def outline(n=176):
    """Closed curve, counted from the left lip of the belly: points, outward normals, 1 = skin / 0 = belly wall, arc length."""
    P = np.array(CAV + SKIN); m = len(P); Q = []
    for i in range(m):
        a, b, c, d = P[i - 1], P[i], P[(i + 1) % m], P[(i + 2) % m]
        for t in np.linspace(0, 1, 24, endpoint=False): Q.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    Q = np.array(Q); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([Q, Q[:1]]), axis=0), axis=1))]); s = np.linspace(0, L[-1], n, endpoint=False); q = np.vstack([Q, Q[:1]]); O = np.stack([np.interp(s, L, q[:, 0]), np.interp(s, L, q[:, 1])], 1); e = L[len(CAV) * 24 - 6]; t = np.roll(O, -1, 0) - np.roll(O, 1, 0); t /= np.linalg.norm(t, axis=1)[:, None]; N = np.stack([t[:, 1], -t[:, 0]], 1)
    if np.sum(N * O * (s > e)[:, None]) < 0: N = -N
    return O, N, (s > e).astype(float), s, L[-1]
def depth(X, Z, O, K):
    """Distance to the skin and to the belly wall."""
    out = [np.full(X.shape, 9.0), np.full(X.shape, 9.0)]
    for i in range(len(O)):
        a, b = O[i], O[(i + 1) % len(O)]; d = b - a; t = clamp(((X - a[0]) * d[0] + (Z - a[1]) * d[1]) / (d @ d)); q = np.hypot(X - a[0] - t * d[0], Z - a[1] - t * d[1]); k = 0 if K[i] else 1; out[k] = np.minimum(out[k], q)
    return out

def top(w=1380):
    """Colour, height (0..1, 1 = 14 mm), roughness, browning mask of the cut face, seen from above."""
    h = int(w * HZ / HX); X, Z = np.meshgrid((np.arange(w) + .5) / w * 2 * HX - HX, (np.arange(h) + .5) / h * 2 * HZ - HZ); O, _, K, _, _ = outline(); ds, dc = depth(X, Z, O, K)
    n1 = fbm(X * 6 + 9, Z * 6 + 9, 3, 4) - .5; n2 = fbm(X * 34 + 40, Z * 34 + 40, 11, 4) - .5; n3 = fbm(X * 210 + 200, Z * 210 + 200, 21, 3) - .5
    # four loins of broad sheets folded to a V whose point looks at the backbone. Closed rings, round the bone or round a loin, read as knots in timber
    sx = np.sign(X); ax = np.abs(X) + n1 * 0.05; zz = Z + n1 * 0.06; mid = 0.02 + 0.10 * ax # the side septum
    up = zz < mid; rx, rz = ax, zz + 0.045; r = np.hypot(rx, rz * np.where(up, 1.30, 1.0)); th = np.arctan2(rz, rx); a1 = np.arctan2(mid + 0.045, np.maximum(ax, .02)); ph = np.where(up, clamp((th + math.pi / 2) / (a1 + math.pi / 2)), clamp((th - a1) / np.maximum(1.45 - a1, .2))); loin = up * 2 + (sx > 0); tipc = np.where(up, 0.52, 0.40); bend = np.where(up, 2.5, 1.5)
    q = r / np.where(up, 0.052, 0.056) - bend * (np.sqrt((2 * (ph - tipc)) ** 2 + 0.035) - 0.19) + n2 * 0.22 + n1 * 1.3 + loin * 0.37 + 6.0; k = np.floor(q); f = q - k; rnd = value(k * 7.3 + loin * 31.7, k * 3.1 + 5, 77); wide = clamp(0.10 + 0.24 * ss(fbm(X * 9 + 70, Z * 9 + 20, 31, 2) + rnd * 0.30, .56, .86) + n2 * 0.10, .05, .5) # where two sheets have slipped apart
    gap = 1 - ss(np.minimum(f, (1 - f) * 2.6), wide * 0.10, wide); H = (0.62 + 0.20 * rnd) * (1 - 0.42 * f) + 0.10 * np.sin(clamp(f) * math.pi); H = H * (1 - gap) + 0.10 * gap
    fib = fbm(th * 26 + loin * 9 + 60, r * 22 + 30, 41, 3) - .5; C = mix((0.50, 0.215, 0.175), (0.58, 0.315, 0.265), ss(f, .85, .12) * 0.6 + rnd * 0.4); C = mix(C, (0.44, 0.165, 0.130), ss(fib, .02, .28) * 0.45)
    # rosy sheets with WHITE tissue between them; dark lines on cream are the grain of a plank. Only the few real cracks go dark
    C = mix(C, (0.86, 0.80, 0.74), ss(np.minimum(f, 1 - f) + n2 * 0.05, .17, .05) * 0.85); C = mix(C, (0.34, 0.13, 0.09), gap ** 2 * ss(wide, .24, .36) * 0.75)
    # side muscle: a brown wedge that opens towards the skin; the septa themselves are thin pale skins
    dm = np.abs(zz - mid); red = ss(dm + n2 * 0.03, 0.020 + 0.120 * ss(ax, .26, .64), 0.008 + 0.080 * ss(ax, .26, .64)) * ss(ax, .16, .28); C = mix(C, mix((0.20, 0.050, 0.040), (0.31, 0.095, 0.070), clamp(.5 + n3 * 1.6 + fib)), red * 0.88); sept = np.maximum(ss(dm + n2 * 0.006, .0050, .0018) * (ax > .09), ss(np.abs(X + n1 * 0.03), .0050, .0018) * (Z < -.13)); H -= sept * 0.35 * H; C = mix(C, (0.86, 0.80, 0.74), sept * 0.8)
    # backbone: grey-white disc in rings, a dark cord above it, clotted red where it touches the belly
    V = np.hypot(X, Z + 0.045); vr = V + n2 * 0.006; bone = ss(vr, .055, .051); a = np.arctan2(Z + 0.045, X); sp = np.abs(np.sin(a * 4 + n1 * 2)); bc = mix((0.47, 0.36, 0.27), (0.70, 0.66, 0.58), np.maximum(ss(sp, .55, .2), ss(vr, .036, .046))); bc = mix(bc, (0.42, 0.28, 0.20), ss(vr, .014, .008)); C = mix(C, bc, bone); H = H * (1 - bone) + bone * (0.50 + 0.30 * ss(sp, .55, .2)); ring = ss(vr, .070, .056) * (1 - bone); C = mix(C, (0.42, 0.22, 0.15), ring * 0.7); H -= ring * 0.25; cord = ss(np.hypot(X, Z + 0.122) + n2 * 0.008, .017, .012); C = mix(C, (0.46, 0.36, 0.31), cord); H -= cord * 0.3
    # rim: skin, then a line of white fat; the belly wall wears a thin silver membrane
    w_ = n2 * 0.006; fat = ss(ds + w_, .029, .023); C = mix(C, (0.86, 0.82, 0.74), fat * 0.95); H = H * (1 - fat) + fat * 0.62; crease = ss(np.abs(ds + w_ - .0270), .003, .0005); C = mix(C, (0.55, 0.30, 0.24), crease * 0.6); H -= crease * 0.2; skin = ss(ds + w_ * 0.4, .0045, .0025); C = mix(C, (0.13, 0.145, 0.155), skin); H = H * (1 - skin) + skin * 0.80; mem = ss(dc + w_, .0085, .0055); C = mix(C, (0.40, 0.375, 0.365), mem * 0.9); C = mix(C, (0.62, 0.40, 0.30), ss(dc + w_, .030, .010) * (1 - mem) * 0.45)
    # browning sits on the ridges: bars of the grate, and a breath of colour everywhere the meat stands up
    u = (X * 0.80 + Z * 0.60 + n1 * 0.02 + 2) / 0.190 % 1; bar = ss(np.abs(u - .5) + n2 * 0.10, .125, .075); high = ss(H, .30, .58); live = (1 - bone * 0.6) * (1 - fat * 0.5); M = bar * high * (0.74 + n3 * 0.7) * live; halo = ss(np.abs(u - .5), .30, .12) * high * 0.10 * live; ridge = ss(H + n2 * 0.5 + n1 * 0.35, .74, .98) * 0.10 * live; M = clamp(np.maximum(M, halo + ridge * 1.3))
    # sauce lies in the gaps and in a few shallow pools
    pool = np.maximum(gap * ss(wide, .10, .2), ss(fbm(X * 8 + 30, Z * 8 + 90, 51, 3) - H * 0.12, .56, .62) * 0.6) * (1 - skin); C = mix(C, C * np.array((0.74, 0.50, 0.34)), pool * (0.25 + 0.37 * ss(wide, .24, .36))); H = H + n3 * 0.10 * (1 - pool) + fib * 0.10 * (1 - gap); R = 0.40 + n3 * 0.25 + 0.12 * high - 0.30 * pool - 0.08 * skin
    return clamp(C), clamp(H), clamp(R, .08, 1), M, X, Z

def side(w=2048, h=112):
    """The rim unrolled: x = arc length 0..1, y = height 0..T from below. Belly wall first, then the skin."""
    _, _, _, _, L = outline(); s, y = np.meshgrid((np.arange(w) + .5) / w * L, (np.arange(h) + .5) / h * T); O, _, K, S, _ = outline(); e = S[np.argmax(K > 0)]; q = (s - e) / (L - e); end = np.minimum(q, 1 - q) * (L - e) # distance from the belly lips
    n1 = fbm(s * 5 + 3, y * 9 + 3, 61, 4) - .5; n2 = fbm(s * 30 + 9, y * 60 + 9, 71, 4) - .5; n3 = fbm(s * 260 + 9, y * 300 + 9, 81, 2) - .5; wr = fbm(s * 46 + 5, y * 7 + 5, 91, 3) - .5
    pale = ss(end + n1 * 0.25, .42, .02); C = mix((0.024, 0.034, 0.043), (0.055, 0.067, 0.075), pale); C = C * (1 + n3 * 0.45 + wr * 0.5)[..., None]; C = mix(C, (0.022, 0.028, 0.034), ss(n2, .10, .22) * 0.35 * (1 - pale)); C = mix(C, (0.07, 0.036, 0.020), ss(y + n2 * 0.03, .020, .004) * 0.55); H = 0.55 + wr * 0.35 + n3 * 0.10; R = 0.30 + n2 * 0.25
    lip = y + n2 * 0.010; fat = ss(lip, .1125, .1155); C = mix(C, (0.86, 0.82, 0.74), fat); H = H * (1 - fat) + fat * 0.75;
    dr = value(s * 15 + 7 + n1 * 0.5, y * 4 + 2, 101); run = T * (1 - ss(fbm(s * 4 + 1, s * 0 + 5, 111, 2), .25, .7)) * 0.9; drip = ss(dr - 0.8 * clamp(run + 0.02 - y, 0, 1) * 6, .74, .82); C = mix(C, (0.016, 0.006, 0.003), drip * 0.75); R = R * (1 - drip) + 0.10 * drip; H = H + drip * 0.25
    b = s < e; ban = ss(np.sin(y * 420 + n1 * 9 + s * 20), .3, .9); cv = mix((0.62, 0.46, 0.35), (0.42, 0.25, 0.17), clamp(ban * 0.6 + n2)); cv = mix(cv, (0.22, 0.20, 0.20), ss(n1 + n2 * 0.5, -.10, .10) * 0.75); C = np.where(b[..., None], cv, C); H = np.where(b, 0.5 + n2 * 0.5 - ban * 0.2, H); R = np.where(b, 0.28 + n2 * 0.2, R); return clamp(C), clamp(H), clamp(R, .08, 1)

if __name__ == '__main__':
    out = sys.argv[1]; g = lambda a: (np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - .055) * 255).astype(np.uint8)
    C, H, R, M, X, Z = top(); O, _, K, _, _ = outline(); inside = np.zeros(X.shape, bool)
    for i in range(len(O)): a, b = O[i], O[(i + 1) % len(O)]; inside ^= ((a[1] > Z) != (b[1] > Z)) & (X < (b[0] - a[0]) * (Z - a[1]) / (b[1] - a[1] + 1e-12) + a[0])
    gz, gx = np.gradient(H * 9); lit = clamp(0.9 + (gx * .5 - gz * .8) * .35, .35, 1.5); D = mix(mix(C, (0.42, 0.17, 0.05), clamp(M * 2) * 0.8), (0.040, 0.013, 0.005), ss(M, .3, .95)) * lit[..., None]; D[~inside] = (.03, .012, .006); wr = lambda n, a: open(f'{out}/{n}.ppm', 'wb').write(b'P6 %d %d 255\n' % (a.shape[1], a.shape[0]) + g(clamp(a)).tobytes()); wr('top', D); wr('side', side()[0][::-1])
