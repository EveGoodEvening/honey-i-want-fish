"""Things on the boat's deck and in the tackle shop: ladder, rope, fish box, tank rack, gulls; tanks, fins, bag, wetsuit, torches.
scripts/blender/run.sh gear [preview|fast]   ->  .assets-raw/blender/gear.glb, one node per thing, all on one atlas.
Game space, metres; every thing stands on y = 0 at its own origin unless noted. Paint and rubber are near white where the game tints them per level.
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from galleylib import *
import galleylib as L

PREVIEW, FAST = 'preview' in A, 'fast' in A
L.OUT = os.path.join(lib.ROOT, '.smoke', 'cine', 'gear'); os.makedirs(L.OUT, exist_ok=True)
R90 = (math.pi / 2, 0, 0); TAU = 2 * math.pi


# ---------------------------------------------------------------- materials
def paint(name, col, chip=0.6, rough=0.34, under=(0.23, 0.20, 0.18), streak=0.25):
    """Sprayed paint: runs of dirt, rubbed and chipped along the edges and where it knocks against others."""
    g = G(name); n = g.noise(g.pos((9, 4, 9)), 1, 5, 0.6); c = g.mix(g.step(n, 0.3, 0.75), col, tuple(x * 0.86 for x in col)); dirt = g.step(g.noise(g.pos((60, 5, 60)), 1, 4, 0.6), 0.52, 0.75); c = g.mix(g.mul(dirt, streak), c, (0.20, 0.17, 0.13))
    k = g.noise(g.pos((85, 85, 85)), 1, 5, 0.68); ch = g.math('MAXIMUM', g.mul(g.step(k, 0.50, 0.56), g.edge(0.006)), g.step(k, 0.69, 0.71)); ch = g.mul(ch, chip); c = g.mix(ch, c, under); c = g.dark(c, 0.02, 0.4)
    return g.done(c, g.add(g.add(rough, g.mul(n, 0.12)), g.mul(ch, 0.25)), 0, g.bump(g.math('SUBTRACT', g.mul(g.noise(g.pos((260, 260, 260)), 1, 2), 0.15), ch), 0.0004, 0.7))


def neoprene(name, col, side, seam=True):
    """Nylon-faced neoprene: fine knit, side panels in a second tone, glued and stitched seams."""
    g = G(name); X = g.xyz(g.pos()); k = g.noise(g.pos((900, 900, 900)), 1, 1); ax = g.math('ABSOLUTE', X[0]); cut = g.add(0.118, g.mul(g.math('SINE', g.mul(X[1], 7.0)), 0.016)); d = g.math('SUBTRACT', ax, cut); c = g.mix(g.step(d, -0.001, 0.001), col, side)
    s = g.step(g.math('ABSOLUTE', d), 0.0042, 0.0026); st = g.math('GREATER_THAN', g.math('FRACT', g.mul(X[1], 190.0)), 0.45); c = g.mix(g.mul(s, st, 0.7), c, (0.30, 0.31, 0.32)); c = g.mix(g.mul(k, 0.18), c, (0.10, 0.105, 0.11)); c = g.mix(g.mul(g.step(g.noise(g.pos((13, 9, 13)), 1, 5, 0.65), 0.55, 0.8), 0.35), c, (0.17, 0.18, 0.18)); c = g.dark(c, 0.03, 0.4)
    return g.done(c, 0.78, 0, g.bump(g.math('SUBTRACT', g.mul(k, 0.3), g.mul(s, 1.4)), 0.0007, 0.8))


def mail(name):
    """Ring mesh: rows of small steel rings, dark between them."""
    g = G(name); S = 0.0085; X = g.xyz(g.pos()); u, v = g.math('DIVIDE', X[0], S), g.math('DIVIDE', X[1], S * 0.82); u = g.add(u, g.mul(g.math('MODULO', g.math('ABSOLUTE', g.math('FLOOR', v)), 2.0), 0.5)); fu, fv = g.math('SUBTRACT', g.math('FRACT', u), 0.5), g.math('SUBTRACT', g.math('FRACT', v), 0.5)
    r = g.math('SQRT', g.add(g.mul(fu, fu), g.mul(fv, fv))); ring = g.step(g.math('ABSOLUTE', g.math('SUBTRACT', r, 0.40)), 0.16, 0.07); return g.done(g.mix(ring, (0.03, 0.03, 0.032), (0.62, 0.63, 0.64)), g.math('SUBTRACT', 0.75, g.mul(ring, 0.42)), 0.75, g.bump(ring, 0.0016, 1.0))


def rope(name, col, dark):
    """Laid rope; the strands follow the coil because the mesh carries a twist coordinate."""
    g = G(name); a = g.attr('tw')[2]; h = g.math('ABSOLUTE', g.math('SINE', g.mul(a, math.pi))); f = g.noise(g.pos((700, 700, 700)), 1, 3); c = g.mix(h, dark, col); c = g.mix(g.mul(g.step(g.noise(g.pos((8, 30, 8)), 1, 4), 0.45, 0.7), 0.45), c, tuple(x * 0.55 for x in col)); c = g.mix(g.mul(f, 0.3), c, tuple(min(1, x * 1.3) for x in col)); return g.done(g.dark(c, 0.02, 0.6), 0.9, 0, g.bump(g.add(h, g.mul(f, 0.35)), 0.003, 0.9))


def ice(name):
    g = G(name); w = g.voro(g.pos((46, 46, 46)), 1); c = g.mix(g.step(w[0], 0.1, 0.7), (0.86, 0.92, 0.95), (0.56, 0.68, 0.74)); return g.done(g.dark(c, 0.02, 0.2), g.add(0.12, g.mul(g.noise(g.pos((60, 60, 60)), 1, 3), 0.3)), 0, g.bump(g.inv(w[0]), 0.006, 0.8))


metal('steel', (0.60, 0.61, 0.61), 0.24, 0.8, (0.47, 0.46, 0.44), 1.0, 0.6, (500, 24, 500)); metal('chrome', (0.70, 0.70, 0.69), 0.14, 0.4, (0.55, 0.54, 0.52)); metal('black', (0.035, 0.036, 0.038), 0.42, 0.7, (0.05, 0.05, 0.05), 0.7, 0.3)
paint('white', (0.86, 0.86, 0.84), 0.5); paint('bluebox', (0.055, 0.19, 0.30), 0.35, 0.42, (0.30, 0.42, 0.48)); paint('yellow', (0.86, 0.47, 0.035), 0.25, 0.38, (0.55, 0.36, 0.12)); paint('red', (0.55, 0.05, 0.03), 0.4)
plain('rubber', (0.032, 0.033, 0.035), 0.62, 0.3, 24, bump=0.0004); plain('blade', (0.80, 0.80, 0.79), 0.42, 0.06, 20, bump=0.0002, dirt=0.5); plain('strap', (0.045, 0.047, 0.05), 0.8, 0.2, 300, bump=0.0008); plain('net', (0.60, 0.62, 0.58), 0.75, 0.25, 90)
plain('pad', (0.10, 0.11, 0.115), 0.55, 0.3, 160, bump=0.001); plain('enamel', (0.72, 0.76, 0.74), 0.16, 0.05, 20, dirt=0.4); plain('lens', (0.75, 0.80, 0.80), 0.08, 0.03)
plain('g_white', (0.83, 0.83, 0.80), 0.7, 0.06, 40); plain('g_grey', (0.36, 0.40, 0.44), 0.7, 0.10, 60); plain('g_black', (0.03, 0.03, 0.035), 0.6); plain('g_beak', (0.80, 0.42, 0.05), 0.4)
wood('plank', (0.20, 0.13, 0.08), (0.42, 0.30, 0.19), 'x', rough=0.6, wear=0.9); wood('plankz', (0.20, 0.13, 0.08), (0.42, 0.30, 0.19), 'z', rough=0.6, wear=0.9, across='x')
neoprene('suit', (0.022, 0.023, 0.026), (0.055, 0.065, 0.072)); mail('mail'); rope('rope', (0.55, 0.44, 0.27), (0.20, 0.14, 0.08)); rope('ropeblue', (0.10, 0.27, 0.38), (0.03, 0.08, 0.12)); ice('ice')

O = []
def node(name, *obs): O.append(join(name, list(obs))); return O[-1]


# ---------------------------------------------------------------- deck
def twist(o, n, k, turns):
    """Strand coordinate for rope(): runs round and along the tube (n rings of k)."""
    a = o.data.attributes.new('tw', 'FLOAT', 'POINT'); a.data.foreach_set('value', [i * turns / n + j * 3 / k for i in range(n) for j in range(k)]); return o


def ladder():
    """Hangs over the bulwark: origin on the gunwale, +z is outboard, two metres go down into the water."""
    out = []
    for s in (-1, 1):
        x = s * 0.21; out.append(tube('rail', [(x, -2.25, 0.16), (x, -1.2, 0.15), (x, 0.0, 0.15), (x, 0.62, 0.15), (x, 0.82, 0.10), (x, 0.90, -0.05), (x, 0.82, -0.20), (x, 0.55, -0.25), (x, -0.36, -0.26)], 0.0185, 'steel', n=44, k=12)); out.append(lathe('foot', [(0, -0.40), (0.030, -0.40), (0.030, -0.36), (0.022, -0.34), (0, -0.34)], 'rubber', (x, 0, -0.26), 16)); out.append(tube('stay', [(x, 0.02, 0.15), (x, 0.02, -0.255)], 0.013, 'steel', n=2, k=8, smooth=False)); out.append(lathe('endcap', [(0, -2.28), (0.021, -2.27), (0.021, -2.22), (0, -2.22)], 'rubber', (x, 0, 0.16), 12))
    for i in range(8):
        y = -2.05 + i * 0.27; out.append(box('tread', (-0.20, y - 0.011, 0.118), (0.20, y + 0.011, 0.192), 'steel', 0.004, 2)); out.append(box('grip', (-0.18, y + 0.010, 0.124), (0.18, y + 0.0155, 0.186), 'rubber', 0.002, 1))
    return node('ladder', *out)


def coil():
    P = []; turns = 9
    for i in range(turns * 26):
        t = i / 26; layer = min(int(t / 3), 2); u = t % 3; r = 0.24 - (u if layer % 2 == 0 else 3 - u) * 0.034; a = t * TAU; P.append((math.cos(a) * (r + 0.007 * math.sin(a * 2.3 + layer)), 0.016 + layer * 0.029 + 0.004 * math.sin(a * 3.1), math.sin(a) * (r + 0.007 * math.cos(a * 1.7))))
    P += [(P[-1][0] + 0.05, 0.075, P[-1][2] + 0.05), (P[-1][0] + 0.16, 0.05, P[-1][2] + 0.10), (P[-1][0] + 0.26, 0.017, P[-1][2] + 0.17), (P[-1][0] + 0.33, 0.016, P[-1][2] + 0.31), (P[-1][0] + 0.28, 0.016, P[-1][2] + 0.46)]
    return node('coil', twist(tube('coil', P, 0.0158, 'rope', smooth=False, k=8), len(P), 8, len(P) * 1.15))


def fishbox():
    w, d, h, t = 0.46, 0.30, 0.30, 0.012; o = []
    def ring(x, z, y, r=0.05): return [(sx * (x - r) + r * math.cos(a), y, sz * (z - r) + r * math.sin(a)) for sx, sz, a0 in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for a in np.linspace(a0, a0 + math.pi / 2, 6)]
    v, f = bridge([ring(w - 0.05, d - 0.05, 0.0), ring(w - 0.035, d - 0.035, 0.012), ring(w, d, h - 0.03), ring(w + 0.022, d + 0.022, h - 0.028), ring(w + 0.024, d + 0.024, h), ring(w - 0.004, d - 0.004, h), ring(w - t - 0.02, d - t - 0.02, 0.03), ring(w - 0.08, d - 0.08, 0.02)]); o.append(obj('tub', v, f, 'bluebox'))
    for x in np.linspace(-0.32, 0.32, 5): o += [box('rib', (x - 0.012, 0.02, s * (d - 0.012) - 0.012), (x + 0.012, h - 0.03, s * (d - 0.012) + 0.012), 'bluebox', 0.004, 1) for s in (-1, 1)]
    for s in (-1, 1): o.append(tube('grab', [(s * (w + 0.010), h - 0.06, -0.09), (s * (w + 0.055), h - 0.09, -0.07), (s * (w + 0.055), h - 0.09, 0.07), (s * (w + 0.010), h - 0.06, 0.09)], 0.010, 'ropeblue' if False else 'rubber', n=14, k=8))
    node('fishbox', *o)
    nx, nz = 34, 22; hgt = lambda x, z: 0.205 + 0.03 * math.sin(x * 5 + 1) * math.cos(z * 7) + rng.uniform(0, 0.024); V = [(x, hgt(x, z), z) for z in np.linspace(-(d - 0.022), d - 0.022, nz) for x in np.linspace(-(w - 0.022), w - 0.022, nx)]; return node('ice', obj('ice', V, [(j * nx + i, (j + 1) * nx + i, (j + 1) * nx + i + 1, j * nx + i + 1) for j in range(nz - 1) for i in range(nx - 1)], 'ice', angle=20, fix=False))


def rack():
    """Bench rack for three tanks: slotted board, back rail, bungee."""
    o = [box('seat', (-0.42, 0.05, -0.15), (0.42, 0.085, 0.15), 'plank', 0.004), box('back', (-0.42, 0.36, -0.155), (0.42, 0.44, -0.125), 'plank', 0.004), box('front', (-0.42, 0.10, 0.125), (0.42, 0.17, 0.152), 'plank', 0.004)]
    for x in (-0.40, -0.135, 0.135, 0.40): o.append(box('post', (x - 0.018, 0, -0.125), (x + 0.018, 0.47, -0.095), 'plankz', 0.003)); o.append(box('leg', (x - 0.018, 0, -0.10), (x + 0.018, 0.05, 0.14), 'plankz', 0.003))
    P = []
    for i in range(3): c = -0.265 + i * 0.265; P += [(c - 0.115, 0.385, -0.09), (c - 0.05, 0.385, 0.092), (c + 0.05, 0.385, 0.092), (c + 0.115, 0.385, -0.09)]
    o.append(twist(tube('bungee', P, 0.0065, 'ropeblue', n=60, k=6), 60, 6, 70)); return node('rack', *o)


def bucket():
    o = [lathe('pail', [(0, 0.0), (0.105, 0.0), (0.110, 0.006), (0.140, 0.25), (0.148, 0.252), (0.148, 0.262), (0.137, 0.262), (0.106, 0.012), (0, 0.010)], 'yellow', n=32), tube('bail', [(-0.146, 0.24, 0), (-0.150, 0.12, 0.10), (-0.08, 0.06, 0.155), (0.08, 0.06, 0.155), (0.150, 0.12, 0.10), (0.146, 0.24, 0)], 0.0035, 'steel', n=26, k=6)]
    o.append(tube('rag', [(-0.10, 0.20, 0.03), (-0.09, 0.27, 0.10), (-0.07, 0.22, 0.152), (-0.06, 0.13, 0.15)], [0.03, 0.045, 0.04, 0.028], 'enamel', n=14, k=8, flat=0.35)); return node('bucket', *o)


def thermos(): return node('thermos', lathe('flask', [(0, 0), (0.042, 0), (0.044, 0.004), (0.044, 0.20), (0.036, 0.222), (0.030, 0.226)], 'enamel', n=28), lathe('cup', [(0.036, 0.222), (0.0365, 0.29), (0.034, 0.296), (0, 0.297)], 'steel', n=28), lathe('band', [(0.0445, 0.03), (0.0452, 0.032), (0.0452, 0.05), (0.0445, 0.052)], 'red', n=28))


def gull():
    """About 1.25 m across; +z ahead. The game flaps it by |x|, so the wings lie flat here."""
    prof = [(-0.20, 0.004, 0.0), (-0.15, 0.022, 0.002), (-0.08, 0.044, 0), (0.0, 0.058, -0.004), (0.08, 0.055, 0), (0.135, 0.040, 0.010), (0.17, 0.034, 0.020), (0.20, 0.032, 0.022), (0.225, 0.022, 0.018), (0.235, 0.009, 0.014)]
    rings = [[(math.cos(a) * r, y + math.sin(a) * r * 0.92, z) for a in np.linspace(0, TAU, 10, endpoint=False)] for z, r, y in prof]; o = [obj('body', *bridge(rings), 'g_white')]
    o.append(obj('tail', *bridge([[(-0.02, 0.004, -0.15), (0.02, 0.004, -0.15), (0.02, -0.002, -0.15), (-0.02, -0.002, -0.15)], [(-0.065, 0.004, -0.29), (0.065, 0.004, -0.29), (0.065, 0.001, -0.29), (-0.065, 0.001, -0.29)]]), 'g_white')); o.append(tube('beak', [(0, 0.016, 0.228), (0, 0.013, 0.262), (0, 0.004, 0.280)], [0.010, 0.0075, 0.002], 'g_beak', n=5, k=6))
    st = [(0.03, 0.092, -0.085, 0.012, 0.012), (0.12, 0.098, -0.088, 0.024, 0.011), (0.24, 0.105, -0.078, 0.032, 0.009), (0.34, 0.085, -0.085, 0.034, 0.007), (0.46, 0.040, -0.110, 0.030, 0.005), (0.56, -0.015, -0.135, 0.024, 0.004), (0.63, -0.085, -0.155, 0.018, 0.002)]
    for s in (-1, 1):
        R = [[(s * x, y + t, a), (s * x, y + t * 1.4, (a * 2 + b) / 3), (s * x, y + 0.002, b), (s * x, y - t * 0.4, (a * 2 + b) / 3)] for x, a, b, y, t in st]; o.append(obj('wing', *bridge(R[:5], caps=(True, False)), 'g_grey', angle=70)); o.append(obj('tip', *bridge(R[4:], caps=(False, True)), 'g_black', angle=70))
    return node('gull', *o)


# ---------------------------------------------------------------- tanks
def tank(r=0.0915, h=0.60):
    dome = [(r * math.cos(a), h - 0.075 + 0.075 * math.sin(a)) for a in np.linspace(0, 1.28, 9)]
    node('tank', lathe('cyl', [(0, 0.004), (r * 0.7, 0.006), (r * 0.95, 0.03), (r, 0.06)] + dome + [(0.026, h + 0.002), (0.024, h + 0.020), (0, h + 0.020)], 'white', n=40, angle=50)); node('boot', lathe('boot', [(0, -0.003), (r + 0.004, -0.003), (r + 0.008, 0.004), (r + 0.007, 0.115), (r + 0.003, 0.120), (r + 0.0005, 0.119)], 'rubber', n=40))
    y = h + 0.018; v = [lathe('neck', [(0.021, y), (0.021, y + 0.012), (0.015, y + 0.016), (0.015, y + 0.055), (0.011, y + 0.062), (0, y + 0.063)], 'chrome', n=24), lathe('bonnet', [(0, 0), (0.0125, 0), (0.0125, 0.030), (0.008, 0.034), (0.008, 0.045)], 'chrome', (0.010, y + 0.036, 0), 20, (0, 0, -math.pi / 2)), lathe('din', [(0, 0), (0.017, 0), (0.017, 0.026), (0.013, 0.028), (0.011, 0.012), (0, 0.012)], 'chrome', (0, y + 0.036, 0.008), 24, R90)]
    kn = []; 
    for i, a in enumerate(np.linspace(0, TAU, 24, endpoint=False)): q = 0.0225 if i % 4 < 2 else 0.0185; kn.append((q * math.cos(a), q * math.sin(a)))
    v.append(obj('knob', *bridge([[(0.052 + x, y + 0.036 + b * k, a * k) for a, b in kn] for x, k in ((0, 0.9), (0.003, 1), (0.020, 1), (0.024, 0.86))]), 'rubber', angle=50)); node('valve', *v)
    # what holds two of them together: steel bands and the bar between the valves; tanks stand at x = -/+ 0.098
    o = []; q = r + 0.0035
    for yy in (0.17, 0.42):
        ol = [(0.098 + q * math.cos(a), q * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, 16)] + [(-0.098 + q * math.cos(a), q * math.sin(a)) for a in np.linspace(math.pi / 2, 1.5 * math.pi, 16)]; o.append(obj('band', *bridge([[(x * k, yy + dy, z * k) for x, z in ol] for dy, k in ((-0.022, 0.995), (-0.022, 1.012), (0.022, 1.012), (0.022, 0.995))], loop=True), 'steel', angle=40)); o.append(lathe('bolt', [(0, 0), (0.007, 0), (0.007, 0.235), (0, 0.235)], 'steel', (0, yy, -0.118), 12, R90))
    o.append(tube('bar', [(-0.098, y + 0.050, -0.030), (0.098, y + 0.050, -0.030)], 0.0095, 'chrome', n=2, k=16, smooth=False)); o.append(lathe('isol', [(0, -0.02), (0.017, -0.02), (0.017, 0.02), (0, 0.02)], 'chrome', (0, y + 0.050, -0.030), 20, (0, 0, math.pi / 2))); return node('twin', *o)


def pony(): r, h = 0.053, 0.36; return node('pony', lathe('cyl', [(0, 0.002), (r * 0.7, 0.004), (r, 0.03)] + [(r * math.cos(a), h - 0.045 + 0.045 * math.sin(a)) for a in np.linspace(0, 1.2, 7)] + [(0.018, h + 0.012), (0, h + 0.012)], 'yellow', n=30, angle=50), lathe('pv', [(0.014, h + 0.01), (0.014, h + 0.05), (0.009, h + 0.055), (0, h + 0.055)], 'chrome', n=20), lathe('pk', [(0, 0), (0.016, 0), (0.017, 0.004), (0.017, 0.014), (0.014, 0.018), (0, 0.018)], 'rubber', (0.018, h + 0.034, 0), 18, (0, 0, -math.pi / 2)), lathe('clip', [(r + 0.001, 0.20), (r + 0.004, 0.20), (r + 0.004, 0.225), (r + 0.001, 0.225)], 'steel', n=30))


# ---------------------------------------------------------------- fins: standing on the heel, blade up, sole towards -z
def fins():
    def blade(name, long, w0, w1, y0=0.17):
        rows = []; n = 26
        for i in range(n):
            u = i / (n - 1); y = y0 + u * long; w = (w0 + (w1 - w0) * (u ** 0.8)) * (1 - 0.10 * max(0, u - 0.93) / 0.07); bend = -0.10 * long * u * u; T = 0.0085 * (1 - 0.72 * u) + 0.0012; xs = np.linspace(-1, 1, 17); top, bot = [], []
            for x in xs:
                rail = math.exp(-((abs(x) - 0.93) / 0.055) ** 2); rib = math.exp(-((abs(x) - 0.36) / 0.05) ** 2) * (1 - u) ** 0.7; t = T * 0.55 + rail * (0.015 * (1 - 0.6 * u)) + rib * 0.006; notch = 0.045 * long * max(0, (u - 0.90) / 0.10) * (0.5 + 0.5 * math.cos(x * math.pi)) * -1; top.append((x * w, y + notch, bend + t)); bot.append((x * w, y + notch, bend - t))
            rows.append(top + bot[::-1])
        return obj(name, *bridge(rows), 'blade', angle=42)
    node('fin', blade('fin', 0.36, 0.062, 0.105)); node('finlong', blade('finlong', 0.66, 0.060, 0.098))
    # foot pocket: a half shoe, open at the heel and over the instep
    sec = [(0.0, 0.040, 0.034, 0.030), (0.03, 0.043, 0.037, 0.036), (0.08, 0.044, 0.036, 0.042), (0.13, 0.048, 0.032, 0.041), (0.18, 0.051, 0.026, 0.034), (0.225, 0.047, 0.020, 0.024), (0.26, 0.035, 0.014, 0.014)]; R = [[(math.cos(a) * w, y, (math.sin(a) * (dz if math.sin(a) > 0 else sz)) + 0.012) for a in np.linspace(0, TAU, 28, endpoint=False)] for y, w, sz, dz in sec]
    o = [obj('shoe', *bridge(R, caps=(False, True)), 'rubber', angle=60)]; s = o[0].modifiers.new('s', 'SOLIDIFY'); s.thickness = 0.004; s.offset = -1; lib.apply_modifiers(o[0]); o[0]['w'] = 1.0
    for y, w in ((0.115, 0.053), (0.165, 0.056), (0.21, 0.053)): o.append(box('bar', (-w, y - 0.006, -0.026), (w, y + 0.006, -0.016), 'rubber', 0.003, 1))
    o.append(tube('strap', [(-0.046, 0.05, 0.012), (-0.050, -0.01, 0.010), (-0.030, -0.045, 0.006), (0.030, -0.045, 0.006), (0.050, -0.01, 0.010), (0.046, 0.05, 0.012)], 0.010, 'strap', n=26, k=8, flat=0.28, side=(0, 0, 1))); o += [box('buckle', (s * 0.049 - 0.006, 0.035, 0.0), (s * 0.049 + 0.006, 0.075, 0.026), 'black', 0.003) for s in (-1, 1)]; return node('foot', *o)


# ---------------------------------------------------------------- catch bag: hoop on top, knotted net, lies a little slumped
def bag():
    H, NA, NR = 0.52, 20, 13; hoop = lambda a: np.array((math.cos(a) * 0.150, H, math.sin(a) * 0.105))
    def pt(u, a): # u 0 hoop … 1 bottom
        r = 0.150 + 0.055 * math.sin(min(1, u * 1.12) * math.pi) ** 0.8; k = 1 if u < 0.80 else math.sqrt(max(0, 1 - ((u - 0.80) / 0.20) ** 2)); s = 0.014 * math.sin(a * 3 + u * 5); return (math.cos(a) * (r * k + s * k) + 0.03 * u * u, H * (1 - min(1, u * 1.02) ** 1.1) + 0.006, math.sin(a) * (r * 0.72 * k + s * k))
    P = []
    for d in (-1, 1):
        for i in range(NA): P.append(sweep([pt(j / NR, TAU * (i + d * j * 0.5) / NA) for j in range(NR + 1)], 0.0017, smooth=False, k=4, caps=False))
    o = [merge('net', P, 'net', w=0.45), tube('hoop', [hoop(a) for a in np.linspace(0, TAU, 37)[:-1]], 0.0052, 'steel', n=36, k=8, smooth=False, loop=True, caps=False), tube('handle', [(-0.150, H, 0), (-0.152, H + 0.07, 0), (-0.09, H + 0.135, 0), (0.09, H + 0.135, 0), (0.152, H + 0.07, 0), (0.150, H, 0)], 0.0052, 'steel', n=34, k=8), tube('grip', [(-0.06, H + 0.148, 0), (0.06, H + 0.148, 0)], 0.0135, 'rubber', n=2, k=12, smooth=False)]
    o.append(tube('selvedge', [hoop(a) * (1.02, 1, 1.02) + (0, -0.012, 0) for a in np.linspace(0, TAU, 37)[:-1]], 0.010, 'strap', n=36, k=6, smooth=False, loop=True, caps=False)); node('bag', *o)
    return node('float', lathe('buoy', [(0, -0.075), (0.045, -0.062), (0.070, -0.03), (0.076, 0.0), (0.070, 0.03), (0.045, 0.062), (0.012, 0.075), (0.012, 0.09), (0, 0.09)], 'yellow', n=28, angle=60))


# ---------------------------------------------------------------- wetsuit jacket on a hanger; origin at the hook
def suit():
    def wr(x, y, z): return 0.0045 * math.sin(y * 46 + x * 21) * math.cos(x * 30 + z * 9) + 0.004 * math.sin(y * 83 + 2 * x * 31)
    prof = [(-0.86, 0.182, 0.070), (-0.82, 0.186, 0.074), (-0.72, 0.176, 0.076), (-0.60, 0.166, 0.076), (-0.48, 0.176, 0.082), (-0.36, 0.196, 0.088), (-0.27, 0.205, 0.084), (-0.21, 0.196, 0.072), (-0.175, 0.150, 0.060), (-0.150, 0.096, 0.052), (-0.125, 0.070, 0.048), (-0.075, 0.064, 0.046)]
    def ring(y, w, d, off=0.0):
        o = []
        for a in np.linspace(0, TAU, 48, endpoint=False): c, s = math.cos(a), math.sin(a); e = 0.72; x = math.copysign(abs(c) ** e, c) * (w + off); z = math.copysign(abs(s) ** e, s) * (d + off); k = wr(x, y, z) * (1 if y < -0.2 else 0.2); o.append((x + k * c, y, z + k * s))
        return o
    def fine(off=0.0, a=0, b=99, n=40): Q = np.array(prof[a:b]); t = np.linspace(0, len(Q) - 1, n); S = spline(Q, n); return [ring(*q, off) for q in S]
    o = [obj('torso', *bridge(fine(), caps=(False, False)), 'suit', angle=70)]; m = o[0].modifiers.new('s', 'SOLIDIFY'); m.thickness = 0.006; m.offset = -1; lib.apply_modifiers(o[0]); o[0]['w'] = 1.0
    def sleeve(s, off=0.0, u0=0.0, u1=1.0, n=30):
        A0 = spline([(0.085, -0.205, 0), (0.165, -0.232, 0), (0.222, -0.300, 0), (0.262, -0.42, 0.004), (0.282, -0.58, 0.012), (0.290, -0.76, 0.020)], 60); W = np.interp(np.linspace(0, 1, 60), [0, 0.18, 0.33, 0.55, 0.78, 1], [0.040, 0.066, 0.070, 0.060, 0.050, 0.042]); idx = np.linspace(u0 * 59, u1 * 59, n).astype(int); R = []
        for i in idx:
            c = A0[i]; t = A0[min(59, i + 1)] - A0[max(0, i - 1)]; t /= np.linalg.norm(t); nx = np.array((-t[1], t[0], 0)); nx /= np.linalg.norm(nx); r = W[i] + off; R.append([(s * q[0], q[1], q[2]) for q in (c + (nx * math.cos(a) * r + np.array((0, 0, 1)) * math.sin(a) * r * 0.74) * (1 + 0.055 * math.sin(i * 0.9 + a * 2) * (0.4 < i / 59 < 0.75)) for a in np.linspace(0, TAU, 22, endpoint=False))])
        return R
    for s in (-1, 1): o.append(obj('sleeve', *bridge(sleeve(s), caps=(False, True)), 'suit', angle=70)); o.append(obj('cuff', *bridge(sleeve(s, 0.0035, 0.93, 1.0, 5), caps=(True, True)), 'rubber', angle=50))
    Q = np.array(prof); zy = np.linspace(-0.83, -0.15, 26); o.append(tube('zip', [(0, y, np.interp(y, Q[:, 0], Q[:, 2]) + 0.003) for y in zy], 0.009, 'black', n=40, k=8, flat=0.6, side=(1, 0, 0))); o.append(tube('pull', [(0, -0.15, 0.066), (0.004, -0.19, 0.086), (0.002, -0.25, 0.102)], 0.0035, 'red', n=8, k=6)); o.append(obj('collar', *bridge([ring(y, w, d, 0.003) for y, w, d in ((-0.112, 0.068, 0.047), (-0.094, 0.066, 0.047), (-0.076, 0.065, 0.046))], caps=(False, False)), 'rubber', angle=60))
    node('suit', *o)
    h = [tube('hook', [(0, -0.13, 0), (0, -0.03, 0), (0.0, 0.0, 0), (0.022, 0.030, 0), (0.0, 0.052, 0), (-0.022, 0.034, 0), (-0.022, 0.024, 0)], 0.0028, 'steel', n=30, k=8), tube('arms', [(-0.185, -0.205, 0), (-0.10, -0.150, 0), (0, -0.128, 0), (0.10, -0.150, 0), (0.185, -0.205, 0)], [0.012, 0.016, 0.016, 0.016, 0.012], 'plank', n=20, k=10)]; node('hanger', *h)
    rows = fine(0.008, 4, 8, 14); keep = [i for i, q in enumerate(rows[7]) if q[2] > 0.02 and abs(q[0]) < 0.145]; pd = [obj('chest', *bridge([[r[i] for i in keep] for r in rows], closed=False, caps=(False, False)), 'pad', angle=60)] # the same columns in every row
    for s in (-1, 1): pd.append(obj('elbow', *bridge(sleeve(s, 0.005, 0.54, 0.74, 9), caps=(False, False)), 'pad', angle=60)); pd.append(obj('shoulder', *bridge(sleeve(s, 0.006, 0.20, 0.38, 7), caps=(False, False)), 'pad', angle=60))
    for q in pd: m = q.modifiers.new('s', 'SOLIDIFY'); m.thickness = 0.005; m.offset = 1; lib.apply_modifiers(q); q['w'] = 1.0
    node('pads', *pd)
    ml = [obj('vest', *bridge(fine(0.008, 2, 10, 26), caps=(False, False)), 'mail', angle=70)] + [obj('ms', *bridge(sleeve(s, 0.008, 0.14, 0.94, 24), caps=(False, False)), 'mail', angle=70) for s in (-1, 1)]
    for q in ml: m = q.modifiers.new('s', 'SOLIDIFY'); m.thickness = 0.003; m.offset = 1; lib.apply_modifiers(q); q['w'] = 1.0
    return node('mail', *ml)


# ---------------------------------------------------------------- torches: beam along +z, lying on y = 0; lens centres are listed in src/game/GearShow.js
def torches():
    def body(name, prof, mat, y, n=30, z=0.0, x=0.0): return lathe(name, prof, mat, (x, y, z), n, R90, angle=40)
    def ribs(z0, z1, k, r, mat, y, x=0.0): return [lathe('rib', [(r - 0.002, 0), (r + 0.0015, 0.001), (r + 0.0015, 0.004), (r - 0.002, 0.005)], mat, (x, y, z), 30, R90) for z in np.linspace(z0, z1, k)]
    y = 0.031; node('torch0', body('b', [(0, -0.095), (0.016, -0.095), (0.019, -0.090), (0.019, 0.045), (0.029, 0.070), (0.031, 0.076), (0.031, 0.094), (0.026, 0.096), (0.024, 0.088), (0, 0.086)], 'yellow', y), *ribs(-0.075, 0.020, 7, 0.019, 'yellow', y), box('sw', (-0.006, y + 0.017, 0.022), (0.006, y + 0.027, 0.046), 'rubber', 0.003), tube('loop', [(0, y, -0.093), (0.02, y - 0.012, -0.125), (0.055, 0.004, -0.150), (0.075, 0.004, -0.105), (0.045, 0.004, -0.075), (0.012, y - 0.014, -0.090)], 0.0022, 'ropeblue', n=28, k=6))
    twist(O[-1], 1, 1, 0) if False else None
    y = 0.040; node('torch1', body('b', [(0, -0.115), (0.020, -0.115), (0.023, -0.108), (0.023, 0.045), (0.036, 0.075), (0.039, 0.082), (0.039, 0.118), (0.034, 0.121), (0.031, 0.110), (0, 0.108)], 'black', y), *ribs(0.080, 0.106, 4, 0.039, 'black', y), *ribs(-0.09, 0.0, 9, 0.023, 'black', y), body('ring', [(0.0236, 0.018), (0.027, 0.020), (0.027, 0.032), (0.0236, 0.034)], 'steel', y), body('bz', [(0.0385, 0.116), (0.0405, 0.117), (0.0405, 0.1235), (0.034, 0.1235)], 'steel', y))
    y = 0.092; node('torch2', body('b', [(0, -0.085), (0.037, -0.085), (0.043, -0.078), (0.043, 0.02), (0.052, 0.050), (0.056, 0.058), (0.056, 0.100), (0.050, 0.104), (0.046, 0.090), (0, 0.088)], 'black', y), *ribs(-0.065, 0.005, 6, 0.043, 'black', y), body('bz', [(0.055, 0.098), (0.0585, 0.099), (0.0585, 0.108), (0.050, 0.108)], 'yellow', y), tube('grip', [(0, y - 0.040, -0.055), (0, 0.030, -0.060), (0, 0.018, -0.030), (0, 0.018, 0.025), (0, 0.032, 0.050), (0, y - 0.044, 0.045)], 0.0115, 'rubber', n=30, k=10), box('trig', (-0.007, 0.040, 0.030), (0.007, 0.062, 0.040), 'red', 0.003))
    y = 0.100; o = [box('tray', (-0.150, 0.010, -0.040), (0.150, 0.020, 0.040), 'black', 0.004, 2), tube('g0', [(-0.140, 0.020, 0), (-0.150, 0.055, 0), (-0.125, 0.085, 0)], 0.010, 'black', n=12, k=10), tube('g1', [(0.140, 0.020, 0), (0.150, 0.055, 0), (0.125, 0.085, 0)], 0.010, 'black', n=12, k=10), tube('hold', [(-0.052, 0.018, 0), (-0.048, 0.070, 0), (0.048, 0.070, 0), (0.052, 0.018, 0)], 0.012, 'rubber', n=22, k=10)]
    for x in (-0.105, 0.105): o += [body('h', [(0, -0.070), (0.034, -0.070), (0.040, -0.062), (0.040, 0.02), (0.052, 0.040), (0.052, 0.072), (0.046, 0.075), (0.043, 0.062), (0, 0.060)], 'black', y + 0.012, x=x), *ribs(-0.050, 0.010, 6, 0.040, 'black', y + 0.012, x), body('bz', [(0.051, 0.070), (0.0545, 0.071), (0.0545, 0.079), (0.046, 0.079)], 'steel', y + 0.012, x=x)]
    return node('torch3', *o)


for f in (ladder, coil, fishbox, rack, bucket, thermos, gull, tank, pony, fins, bag, suit, torches): f()
print('TRIS', {o.name: tris(o) for o in O}, sum(map(tris, O)), flush=True)
if PREVIEW:
    by = {o.name: o for o in O}
    def show(name, at, eye, look, fov=34, **kw):
        for o in O: o.hide_render = True
        tmp = []
        for k, x, y_, z in at:
            o = by[k].copy() if not by[k].hide_render else by[k]; sc.collection.objects.link(o) if o is not by[k] else None; o.hide_render = False; o.location = p(x, y_, z); tmp.append(o)
        shot(name, eye, look, fov, spp=16, lights=[((-1.2, 2.0, 1.6), (0, 0.2, 0), 60, (1, 0.93, 0.85), 0.5), ((2.0, 1.2, -1.2), (0, 0.2, 0), 40, (0.6, 0.75, 1), 0.6)], world=((0.42, 0.5, 0.58), 0.5), **kw)
        for o in tmp: o.location = (0, 0, 0)
        for o in tmp:
            if o not in O: bpy.data.objects.remove(o)
    floor = box('floor', (-4, -0.02, -4), (4, 0, 4), 'plank', 0)
    show('deck', [('fishbox', 0, 0, 0), ('ice', 0, 0, 0), ('coil', 0.95, 0, 0.35), ('rack', -1.15, 0, -0.1), ('tank', -1.415, 0.085, -0.1), ('valve', -1.415, 0.085, -0.1), ('tank', -1.15, 0.085, -0.1), ('valve', -1.15, 0.085, -0.1), ('boot', -1.15, 0.085, -0.1), ('bucket', 1.0, 0, -0.4), ('thermos', 0.7, 0, -0.3)], (0.3, 1.5, 2.4), (-0.05, 0.2, 0), 40)
    floor.hide_render = True; show('ladder', [('ladder', 0, 0, 0)], (1.6, 0.6, 2.4), (0, -0.7, 0), 50); floor.hide_render = False
    show('gear', [('tank', -0.95, 0, 0), ('valve', -0.95, 0, 0), ('boot', -0.95, 0, 0), ('tank', -0.40, 0, 0), ('valve', -0.40, 0, 0), ('tank', -0.596, 0, 0), ('valve', -0.596, 0, 0), ('twin', -0.498, 0, 0), ('pony', -0.25, 0, 0.12), ('fin', 0.05, 0.05, 0), ('foot', 0.05, 0.05, 0), ('finlong', 0.36, 0.05, 0), ('foot', 0.36, 0.05, 0), ('bag', 0.80, 0, 0), ('float', 1.1, 0.08, 0.1)], (0.05, 0.75, 2.5), (0.05, 0.38, 0), 36)
    show('suit', [('suit', -0.7, 1.0, 0), ('hanger', -0.7, 1.0, 0), ('suit', 0, 1.0, 0), ('hanger', 0, 1.0, 0), ('pads', 0, 1.0, 0), ('suit', 0.7, 1.0, 0), ('hanger', 0.7, 1.0, 0), ('mail', 0.7, 1.0, 0)], (0.1, 0.75, 2.5), (0, 0.55, 0), 32)
    show('torch', [('torch0', -0.35, 0, 0), ('torch1', -0.15, 0, 0), ('torch2', 0.05, 0, 0), ('torch3', 0.32, 0, 0)], (0.45, 0.4, 0.75), (0.02, 0.05, 0), 36); floor.hide_render = True; show('gull', [('gull', 0, 0, 0)], (0.9, 0.7, 0.9), (0, 0, 0), 40); sys.exit(0)
S1 = 1024 if FAST else 2048
for o in O: o['w'] = 1.0
pack(O, 58, 0.0022); atlas('gear', O, S1, S1, 0.6, True, spp=4); lib.export('gear', O)
