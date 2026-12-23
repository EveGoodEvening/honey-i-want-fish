"""The galley of the little boat, original design. scripts/blender/run.sh galley room|props [preview] [fast]

room:  walls, worktop, stove, shelf, table, her chair. Two materials (`top` = both wood tops, `room` = the rest) with a baked light
       picture in the emissive slot: R = bounced lamp light, G = daylight, B unused. The lamps' direct light stays live so food casts shadows.
props: everything that moves, each modelled round its own origin, plus `still` (the clutter on the worktop). One material.
Worktop y = 0, front edge z = 0, wall z = -0.62; dining table y = -0.10 round (0, 1.25).
"""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from galleylib import *

WHAT = next((a for a in A if a in ('room', 'props')), 'room'); PREVIEW = 'preview' in A; FAST = 'fast' in A
R90 = (math.pi / 2, 0, 0); PORT = (-0.33, 0.37, 0.165); TX, TZ = 0.0, 1.25

# ---------------------------------------------------------------- materials
wood('teak', (0.135, 0.052, 0.020), (0.36, 0.165, 0.066), 'x', plank=0.082, rough=0.30, wear=0.5)
wood('table', (0.105, 0.042, 0.018), (0.31, 0.140, 0.058), 'x', plank=0.104, rough=0.27, wear=0.6)
wood('beam', (0.10, 0.042, 0.018), (0.25, 0.115, 0.05), 'x', rough=0.5)
wood('post', (0.12, 0.048, 0.019), (0.30, 0.135, 0.055), 'y', rough=0.42, wear=0.7)
wood('rail', (0.12, 0.048, 0.019), (0.32, 0.145, 0.06), 'x', rough=0.36, wear=0.8)
wood('depth', (0.12, 0.048, 0.019), (0.32, 0.145, 0.06), 'z', rough=0.4, wear=0.8, across='x')
wood('floor', (0.16, 0.085, 0.045), (0.30, 0.18, 0.10), 'x', plank=0.12, rough=0.5)


def paint(name, col, groove=0.085, axis=0, chip=0.5):
    """Oil paint over tongue-and-groove boards, yellowed near the stove, chipped at the edges."""
    g = G(name); X = g.xyz(g.pos()); f = g.math('FRACT', g.math('DIVIDE', X[axis], groove)); d = g.math('MULTIPLY', g.math('MINIMUM', f, g.inv(f)), groove); v = g.step(d, 0.0035, 0.0)
    n = g.noise(g.pos((7, 5, 7)), 1, 5, 0.6); c = g.mix(g.step(n, 0.35, 0.7), col, tuple(a * b for a, b in zip(col, (0.93, 0.87, 0.74)))); drip = g.step(g.noise(g.pos((42, 3, 42)), 1, 4, 0.6), 0.56, 0.72); c = g.mix(g.mul(drip, 0.25), c, (0.42, 0.30, 0.17))
    ch = g.mul(g.step(g.noise(g.pos((95, 60, 95)), 1, 5, 0.65), 0.62, 0.65), g.math('MAXIMUM', g.edge(0.006), g.mul(v, 0.6)), chip); c = g.mix(ch, c, (0.22, 0.12, 0.06)); c = g.mix(g.mul(v, 0.7), c, (0.16, 0.11, 0.07)); c = g.dark(c, 0.05, 0.4)
    h = g.math('SUBTRACT', g.math('MULTIPLY', g.noise(g.pos((160, 24, 160)), 1, 3), 0.25), g.add(g.mul(v, 2.5), g.mul(ch, 0.5))); return g.done(c, g.add(0.42, g.mul(n, 0.12)), 0, g.bump(h, 0.0012, 0.8))
paint('paint', (0.72, 0.66, 0.53)); paint('ceil', (0.74, 0.69, 0.57), 0.11, 2); paint('side', (0.70, 0.65, 0.53), 0.085, 2); paint('door', (0.115, 0.235, 0.235), 9.0, 0, 0.9)


def tiles():
    S = 0.0775; g = G('tile'); X = g.xyz(g.pos()); u, v = g.math('DIVIDE', X[0], S), g.math('DIVIDE', X[1], S); cu, cv = g.math('FLOOR', u), g.math('FLOOR', v); fu, fv = g.math('FRACT', u), g.math('FRACT', v)
    du = g.math('MINIMUM', fu, g.inv(fu)); dv = g.math('MINIMUM', fv, g.inv(fv)); warp = g.mul(g.math('SUBTRACT', g.noise(g.pos((90, 90, 90)), 1, 2), 0.5), 0.022); d = g.add(g.math('MINIMUM', du, dv), warp); grout = g.step(d, 0.034, 0.018); cid = g.vec(cu, cv, 1.0); r1 = g.rand(cid); r2 = g.rand(g.vec(cv, cu, 5.0))
    band = g.math('COMPARE', cv, 1.0, 0.2); pick = g.math('GREATER_THAN', r2, 0.93); teal = g.math('MAXIMUM', band, pick)
    cream = g.mix(r1, (0.60, 0.585, 0.50), (0.78, 0.765, 0.69)); sea = g.mix(r1, (0.035, 0.155, 0.165), (0.075, 0.27, 0.27)); pool = g.step(g.noise(g.pos((55, 55, 55)), 1, 4), 0.3, 0.7); sea = g.mix(g.mul(pool, 0.5), sea, (0.12, 0.36, 0.34)); c = g.mix(teal, cream, sea)
    rimk = g.step(d, 0.10, 0.03); c = g.mix(g.mul(rimk, 0.35), c, (0.45, 0.36, 0.25)); craze = g.voro(g.pos((150, 150, 150)), 1, 'DISTANCE_TO_EDGE')[0]; c = g.mix(g.mul(g.step(craze, 0.02, 0.0), 0.12), c, (0.3, 0.2, 0.12))
    gc = g.mix(g.step(g.noise(g.pos((30, 30, 30)), 1, 5, 0.7), 0.35, 0.65), (0.33, 0.28, 0.21), (0.13, 0.095, 0.065)); c = g.mix(grout, c, gc); c = g.dark(c, 0.03, 0.3)
    tilt = g.add(g.mul(g.math('SUBTRACT', r1, 0.5), fu, 0.9), g.mul(g.math('SUBTRACT', r2, 0.5), fv, 0.9)); wav = g.mul(g.noise(g.pos((38, 38, 38)), 1, 2), 0.55); h = g.math('SUBTRACT', g.add(tilt, wav), g.mul(g.step(d, 0.06, 0.015), 1.5)); r = g.add(g.mul(grout, 0.7), g.add(0.09, g.mul(g.noise(g.pos((24, 24, 24)), 1, 5), 0.16)))
    return g.done(c, r, 0, g.bump(h, 0.0016, 0.9))
tiles()
metal('brass', (0.62, 0.41, 0.15), 0.26, 0.6, (0.33, 0.19, 0.07), 1.0, 0.8); metal('steel', (0.56, 0.56, 0.55), 0.27, 0.8, (0.45, 0.43, 0.40), 1.0, 0.7, (700, 16, 700)); metal('iron', (0.045, 0.042, 0.04), 0.52, 0.5, (0.075, 0.055, 0.042), 0.6, 0.4); metal('chrome', (0.70, 0.69, 0.67), 0.14, 0.4, None, 1.0, 0.4)
plain('knob', (0.045, 0.04, 0.037), 0.35); plain('rubber', (0.03, 0.03, 0.032), 0.7); plain('rope', (0.42, 0.33, 0.21), 0.9, 0.3, 200, bump=0.001)


def cloth(name, a, b, size=0.022, rough=0.92, stripe=False):
    g = G(name); X = g.xyz(g.attr('UVc')[1]); u, v = g.math('FRACT', g.math('DIVIDE', X[0], size)), g.math('FRACT', g.math('DIVIDE', X[1], size)); s, t = g.math('GREATER_THAN', u, 0.5), g.math('GREATER_THAN', v, 0.5); k = g.mul(g.add(s, 0.0 if stripe else t), 1.0 if stripe else 0.5); c = g.mix(k, a, b); th = g.noise(g.pos((1100, 1100, 1100)), 1, 1); c = g.mix(g.mul(th, 0.35), c, tuple(x * 0.6 for x in a)); c = g.dark(c, 0.02, 0.4); return g.done(c, rough, 0, g.bump(th, 0.0006, 0.6))


def sheet_obj(name, F, nu, nv, mat, w=1.0, size=(1, 1), thick=0.0, angle=60):
    """Grid F(u, v) -> point, u and v in 0..1, with a flat cloth coordinate for the pattern."""
    U, Vv = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); P = np.array([F(u, v) for u, v in zip(U.ravel(), Vv.ravel())]); f = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]; o = obj(name, P, f, mat, angle, w, fix=False)
    at = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', np.stack([U.ravel() * size[0], Vv.ravel() * size[1], 0 * U.ravel()], 1).ravel())
    if thick: m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = thick; m.offset = 0; lib.apply_modifiers(o); o['w'] = w
    return o


def holed(name, x0, x1, y0, y1, z, hole, mat, w=1.0, n=64):
    """Flat wall panel with a round hole."""
    cx, cy, r = hole; an = sorted(set(list(np.linspace(-math.pi, math.pi, n, endpoint=False)) + [math.atan2(y - cy, x - cx) for x in (x0, x1) for y in (y0, y1)])); inner = [(cx + r * math.cos(a), cy + r * math.sin(a), z) for a in an]; outer = []
    for a in an:
        c, s = math.cos(a), math.sin(a); t = min(((x1 if c > 0 else x0) - cx) / c if abs(c) > 1e-9 else 9e9, ((y1 if s > 0 else y0) - cy) / s if abs(s) > 1e-9 else 9e9); outer.append((cx + c * t, cy + s * t, z))
    m = len(an); return obj(name, inner + outer, [(i, (i + 1) % m, m + (i + 1) % m, m + i)[::-1] for i in range(m)], mat, w=w, fix=False)


def flat(name, a, b, c, d, mat, w, to=(0, 0, 1.0)):
    """One quad that faces the middle of the cabin."""
    n = np.cross(np.subtract(b, a), np.subtract(c, a)); f = (0, 1, 2, 3) if n @ np.subtract(to, a) > 0 else (3, 2, 1, 0); return obj(name, [a, b, c, d], [f], mat, w=w, fix=False)


# ================================================================ room
def room():
    cloth('gingham', (0.62, 0.60, 0.55), (0.10, 0.20, 0.36)); cloth('apron', (0.60, 0.17, 0.10), (0.72, 0.66, 0.54), 0.03, stripe=True)
    T, R_ = [], []; a = T.append; b = R_.append
    # worktop with a fiddle rail, as on every boat: nothing slides off when she rolls
    a(box('worktop', (-1.6, -0.042, -0.62), (1.5, 0, -0.004), 'teak', 0.004, 3)); a(box('fiddle', (-1.6, -0.05, -0.004), (1.5, 0.011, 0.016), 'rail', 0.004, 3, w=0.8))
    a(box('tabletop', (TX - 0.60, -0.134, TZ - 0.37), (TX + 0.60, -0.10, TZ + 0.37), 'table', 0.007, 4))
    for s in (-1, 1): a(box('lip', (TX - 0.605, -0.138, TZ + s * 0.374 - 0.009), (TX + 0.605, -0.0925, TZ + s * 0.374 + 0.009), 'rail', 0.004, 3, w=0.8)); a(box('lip', (TX + s * 0.606 - 0.009, -0.138, TZ - 0.38), (TX + s * 0.606 + 0.009, -0.0925, TZ + 0.38), 'depth', 0.004, 3, w=0.8))
    # shell of the cabin
    b(holed('tiles', -1.6, 1.5, 0, 0.62, -0.62, PORT, 'tile', 1.5)); b(box('cap', (-1.6, 0.612, -0.625), (1.5, 0.640, -0.596), 'rail', 0.004, w=0.9)); b(flat('boards', (-1.6, 0.63, -0.62), (1.5, 0.63, -0.62), (1.5, 1.2, -0.62), (-1.6, 1.2, -0.62), 'paint', 0.8))
    for x, s in ((-1.6, 1), (1.5, -1)): b(flat('side', (x, -0.95, -0.62), (x, -0.95, 3.0), (x, 1.2, 3.0), (x, 1.2, -0.62), 'side', 0.4))
    b(flat('floor', (-1.6, -0.95, -0.62), (1.5, -0.95, -0.62), (1.5, -0.95, 3.0), (-1.6, -0.95, 3.0), 'floor', 0.3)); b(flat('ceiling', (-1.6, 1.2, -0.62), (1.5, 1.2, -0.62), (1.5, 1.2, 3.0), (-1.6, 1.2, 3.0), 'ceil', 0.3))
    for z in (-0.1, 0.75, 1.6): b(box('beam', (-1.6, 1.11, z - 0.045), (1.5, 1.2, z + 0.045), 'beam', 0.008, w=0.4))
    # porthole: sleeve, brass flange, clamp dogs
    P = (PORT[0], PORT[1], -0.62); r = PORT[2]; b(lathe('sleeve', [(r, 0.004), (r - 0.004, -0.10)], 'paint', P, 64, R90, 0.8)); b(lathe('flange', [(r - 0.006, -0.01), (r - 0.007, 0.012), (r + 0.004, 0.019), (r + 0.038, 0.014), (r + 0.043, 0.004), (r + 0.043, 0.0)], 'brass', P, 72, R90, 1.8)); b(lathe('bezel', [(r - 0.034, -0.02), (r - 0.036, 0.006), (r - 0.026, 0.016), (r - 0.009, 0.017), (r - 0.007, 0.004), (r - 0.007, -0.02)], 'brass', P, 72, R90, 1.8))
    for i in range(8): t = i / 8 * 2 * math.pi + 0.39; b(lathe('bolt', [(0.0062, 0.0), (0.0062, 0.003), (0.0045, 0.0055), (0, 0.006)], 'brass', (P[0] + math.cos(t) * (r + 0.024), P[1] + math.sin(t) * (r + 0.024), P[2] + 0.0155), 12, R90, 1.4))
    for t in (0.0, 2.2, 4.1): c, s = math.cos(t), math.sin(t); b(tube('dog', [(P[0] + c * q, P[1] + s * q, P[2] + h) for q, h in ((r + 0.052, 0.02), (r + 0.02, 0.029), (r - 0.018, 0.022))], [0.0085, 0.007, 0.005], 'brass', 1.4, n=8, k=10)); b(lathe('nut', [(0.013, 0), (0.013, 0.012), (0.006, 0.016), (0.006, 0.027), (0, 0.028)], 'brass', (P[0] + c * (r + 0.05), P[1] + s * (r + 0.05), P[2] + 0.018), 14, R90, 1.4))
    # stove
    b(box('tray', (0.115, 0.0, -0.55), (0.865, 0.013, -0.05), 'steel', 0.005, 3, w=1.7)); b(box('trayrim', (0.135, 0.0131, -0.53), (0.845, 0.0135, -0.11), 'steel', 0.0, w=0.1))
    for x, z, r, k in ((0.42, -0.31, 0.058, 1.0), (0.72, -0.36, 0.036, 0.72)):
        b(lathe('drip', [(r * 1.95, 0.0135), (r * 1.9, 0.0165), (r * 1.75, 0.0150), (r * 1.05, 0.0145)], 'chrome', (x, 0, z), 48, w=1.4)); b(lathe('burner', [(r * 0.80, 0.013), (r * 0.80, 0.024), (r * 1.0, 0.027), (r * 1.0, 0.034), (r * 0.82, 0.036), (r * 0.80, 0.041), (r * 0.62, 0.044), (0, 0.0445)], 'iron', (x, 0, z), 40, w=1.4)); b(lathe('crown', [(r * 0.985, 0.0335), (r * 0.93, 0.0375), (r * 0.80, 0.0375)], 'brass', (x, 0, z), 40, w=1.4))
        n = 5 if k == 1 else 4; R0 = 0.118 * k; b(tube('ring', [(x + math.cos(t) * R0, 0.019, z + math.sin(t) * R0) for t in np.linspace(0, 2 * math.pi, 41)[:-1]], 0.0058, 'iron', 1.2, n=40, k=8, smooth=False, loop=True, caps=False))
        for i in range(n): t = i / n * 2 * math.pi + 0.3; c, s = math.cos(t), math.sin(t); h = 0.066 if k == 1 else 0.052; b(tube('arm', [(x + c * R0, 0.016, z + s * R0), (x + c * R0 * 1.02, 0.045, z + s * R0 * 1.02), (x + c * R0 * 0.93, h, z + s * R0 * 0.93), (x + c * R0 * 0.66, h - 0.010, z + s * R0 * 0.66)], 0.0056, 'iron', 1.1, n=12, k=8, flat=1.3))
    b(box('front', (0.115, -0.105, -0.004), (0.865, 0.008, 0.024), 'steel', 0.006, 3, w=1.4))
    for x in (0.30, 0.42, 0.54, 0.68): b(lathe('knob', [(0.019, 0), (0.0185, 0.004), (0.0155, 0.006), (0.0145, 0.022), (0.0125, 0.0245), (0, 0.025)], 'knob', (x, -0.048, 0.024), 24, R90, 1.3)); b(box('tick', (x - 0.0013, -0.046, 0.0486), (x + 0.0013, -0.036, 0.0496), 'chrome', 0, w=1))
    # cabinets under the worktop
    b(flat('carcass', (-1.6, -0.95, -0.055), (1.5, -0.95, -0.055), (1.5, -0.04, -0.055), (-1.6, -0.04, -0.055), 'door', 0.3))
    for x0, x1 in ((-1.55, -1.10), (-1.07, -0.62), (-0.59, -0.27), (-0.24, 0.09), (0.90, 1.18), (1.21, 1.46)):
        b(box('door', (x0, -0.86, -0.05), (x1, -0.075, -0.026), 'door', 0.004, w=0.6)); w = 0.055
        for q in (((x0, -0.86), (x0 + w, -0.075)), ((x1 - w, -0.86), (x1, -0.075)), ((x0 + w, -0.86), (x1 - w, -0.86 + w)), ((x0 + w, -0.075 - w), (x1 - w, -0.075))): b(box('stile', (*q[0], -0.028), (*q[1], -0.016), 'door', 0.003, w=0.6))
        b(lathe('pull', [(0.006, 0), (0.006, 0.012), (0.013, 0.018), (0.013, 0.024), (0, 0.029)], 'brass', (x1 - 0.028, -0.20, -0.016), 16, R90, 0.9))
    b(box('oven', (0.14, -0.86, -0.05), (0.84, -0.13, -0.012), 'steel', 0.008, w=0.6)); b(tube('ovenbar', [(0.20, -0.185, 0.018), (0.5, -0.185, 0.020), (0.78, -0.185, 0.018)], 0.009, 'chrome', 0.7, n=6, k=10))
    # shelf over the tiles, rail for the tools
    b(box('shelf', (0.02, 0.690, -0.62), (1.44, 0.708, -0.475), 'rail', 0.004, w=0.9)); b(box('shelfrail', (0.02, 0.735, -0.480), (1.44, 0.745, -0.472), 'rail', 0.002, w=0.7))
    for x in (0.06, 0.72, 1.40): b(box('bracket', (x - 0.011, 0.55, -0.62), (x + 0.011, 0.69, -0.60), 'post', 0.003, w=0.7)); b(tube('brace', [(x, 0.57, -0.60), (x, 0.61, -0.555), (x, 0.69, -0.50)], 0.009, 'post', 0.7, n=8, k=6)); b(box('post', (x - 0.008, 0.70, -0.482), (x + 0.008, 0.745, -0.470), 'post', 0.002, w=0.7))
    b(tube('bar', [(0.10, 0.560, -0.575), (0.5, 0.560, -0.575), (1.0, 0.560, -0.575)], 0.0062, 'brass', 1.2, n=6, k=12))
    for x in (0.10, 1.0): b(tube('barend', [(x, 0.560, -0.62), (x, 0.560, -0.575)], 0.0085, 'brass', 1, n=3, k=12, smooth=False))
    # lamps: enamel shades on a cord
    for x, y, z, q in ((0.06, 0.80, -0.20, 1.0), (-0.05, 0.93, 1.15, 1.25)):
        b(lathe('shade', [(0.018 * q, 0.105 * q), (0.022 * q, 0.085 * q), (0.055 * q, 0.060 * q), (0.105 * q, 0.006 * q), (0.109 * q, 0), (0.106 * q, 0.001), (0.053 * q, 0.055 * q), (0.020 * q, 0.080 * q)], 'door', (x, y, z), 40, w=0.9)); b(lathe('cap', [(0.019 * q, 0.10 * q), (0.021 * q, 0.125 * q), (0.012 * q, 0.142 * q), (0, 0.144 * q)], 'brass', (x, y, z), 20, w=0.9)); b(tube('cord', [(x, y + 0.14 * q, z), (x + 0.004, 1.0 + y * 0.05, z), (x, 1.2, z)], 0.003, 'rubber', 0.5, n=5, k=6))
    # table frame, her chair
    for s in (-1, 1):
        for t in (-1, 1): b(box('leg', (TX + s * 0.53 - 0.024, -0.95, TZ + t * 0.30 - 0.024), (TX + s * 0.53 + 0.024, -0.134, TZ + t * 0.30 + 0.024), 'post', 0.005, w=0.4))
        b(box('apronrail', (TX - 0.53, -0.20, TZ + s * 0.30 - 0.011), (TX + 0.53, -0.134, TZ + s * 0.30 + 0.011), 'rail', 0.003, w=0.4))
    cx, cz = -0.04, 0.72
    for s in (-1, 1):
        b(tube('backpost', [(cx + s * 0.185, -0.95, cz - 0.19), (cx + s * 0.185, -0.52, cz - 0.185), (cx + s * 0.188, -0.15, cz - 0.205), (cx + s * 0.190, 0.185, cz - 0.262)], [0.017, 0.019, 0.0175, 0.0125], 'post', 0.8, n=16, k=12)); b(tube('frontleg', [(cx + s * 0.19, -0.95, cz + 0.19), (cx + s * 0.185, -0.55, cz + 0.18)], [0.014, 0.019], 'post', 0.5, n=4, k=10)); b(tube('rung', [(cx + s * 0.186, -0.74, cz - 0.18), (cx + s * 0.186, -0.74, cz + 0.18)], 0.010, 'depth', 0.5, n=3, k=8))
    for y, z, h in ((0.135, -0.250, 0.034), (0.035, -0.232, 0.022), (-0.065, -0.218, 0.022)): b(tube('slat', [(cx - 0.19, y, cz + z), (cx - 0.1, y + 0.005, cz + z - 0.022), (cx + 0.1, y + 0.005, cz + z - 0.022), (cx + 0.19, y, cz + z)], h, 'rail', 0.9, n=16, k=12, flat=1.0, side=(0, 0, 1)))
    for o in R_[-3:]: # slats are boards, not poles
        V = verts(o); c = np.interp(V[:, 0], [cx - 0.19, cx - 0.1, cx + 0.1, cx + 0.19], [0, -0.022, -0.022, 0]) + V[:, 2].mean() + 0.015; V[:, 2] = c + (V[:, 2] - c) * 0.30; put(o, V)
    b(box('seat', (cx - 0.21, -0.545, cz - 0.20), (cx + 0.21, -0.52, cz + 0.205), 'rail', 0.009, 3, w=0.5))
    def cushion(u, v): x, z = u * 2 - 1, v * 2 - 1; k = max(0, (1 - x ** 6) * (1 - z ** 6)) ** 0.45; return (cx + x * 0.195, -0.518 + 0.05 * k - 0.010 * math.exp(-(x * x + z * z) * 40), cz + z * 0.185)
    b(sheet_obj('cushion', cushion, 21, 21, 'gingham', 0.7, (0.39, 0.37)))
    def apron(u, v): # thrown over the top slat: front fall long, back fall short, soft folds that grow downwards
        s = v * 0.62 - 0.22; x = cx + (u - 0.5) * (0.24 + 0.035 * math.cos(v * 3)) + 0.012; fold = math.sin(u * 19 + 0.6) * 0.5 + math.sin(u * 31 + 2) * 0.25; d = abs(s); top = 0.178; f = (0.004 + 0.022 * min(1, d / 0.2)) * fold; e = 0.018; q = -0.262 - 0.022 * (1 - (abs(u - 0.5) * 1.2) ** 2)
        if d < e * 1.4: t = s / (e * 1.4) * math.pi / 2; return (x, top + math.cos(t) * e * 0.6, cz + q + math.sin(t) * e)
        y = top - (d - e * 1.4); return (x + f * 0.4, y - 0.012 * math.sin(u * 7), cz + q + math.copysign(e + 0.004 + abs(f) * 0.6 + f * 0.4, s) + (0.10 * (top - y) if s > 0 else 0.05 * (top - y)))
    b(sheet_obj('apron', apron, 45, 40, 'apron', 1.5, (0.24, 0.62), 0.0016)); b(tube('strap', [(cx - 0.10, 0.10, cz - 0.215), (cx - 0.13, -0.02, cz - 0.20), (cx - 0.105, -0.14, cz - 0.20), (cx - 0.125, -0.24, cz - 0.185)], 0.007, 'rope', 0.8, n=14, k=6, flat=0.25))
    return [join('top', T), join('room', R_)]


# ================================================================ props
def bamboo():
    g = G('bamboo'); X = g.xyz(g.attr('UVc')[1]); g2 = g.noise(g.pos((300, 300, 300)), 1, 3); c = g.mix(g.noise(g.pos((25, 25, 25)), 1, 5, 0.65), (0.44, 0.27, 0.11), (0.70, 0.50, 0.25)); c = g.mix(g.mul(g2, 0.4), c, (0.30, 0.17, 0.065)); c = g.dark(c, 0.012, 0.85); g.done(c, 0.55, 0, g.bump(g2, 0.0005, 0.6))
def weave():
    """Herringbone of split bamboo for the steamer lid."""
    g = G('weave'); X = g.xyz(g.pos()); S = 0.0074; u, v = g.math('DIVIDE', X[0], S), g.math('DIVIDE', X[2], S); cu, cv = g.math('FLOOR', u), g.math('FLOOR', v); m = g.math('FLOORED_MODULO', g.add(cu, cv), 4.0); over = g.math('LESS_THAN', m, 1.9); fu, fv = g.math('FRACT', u), g.math('FRACT', v); hu = g.math('SINE', g.mul(fu, math.pi)); hv = g.math('SINE', g.mul(fv, math.pi)); h = g.add(g.mul(over, hv), g.mul(g.inv(over), hu)); f1 = g.noise(g.pos((40, 1, 700)), 1, 3); f2 = g.noise(g.pos((700, 1, 40)), 1, 3); f = g.add(g.mul(over, f1), g.mul(g.inv(over), f2)); idr = g.rand(g.vec(g.add(g.mul(over, cv), 0.0), g.add(g.mul(g.inv(over), cu), 0.0), over))
    c = g.mix(g.step(f, 0.3, 0.7), (0.40, 0.235, 0.09), (0.74, 0.53, 0.27)); c = g.mix(g.mul(idr, 0.35), c, (0.34, 0.18, 0.07)); c = g.mix(g.step(h, 0.55, 0.05), c, (0.10, 0.05, 0.02)); c = g.dark(c, 0.012, 0.5); g.done(c, 0.5, 0, g.bump(h, 0.0016, 1.0))
def wokmat():
    g = G('wok'); X = g.xyz(g.pos()); r = g.math('SQRT', g.add(g.mul(X[0], X[0]), g.mul(X[2], X[2]))); n = g.noise(g.pos((26, 26, 26)), 1, 6, 0.65); c = g.mix(g.step(n, 0.3, 0.7), (0.020, 0.017, 0.016), (0.052, 0.040, 0.034)); k = g.step(g.add(r, g.mul(n, 0.06)), 0.165, 0.215); c = g.mix(g.mul(k, 0.8), c, (0.15, 0.115, 0.095)); blue = g.mul(g.step(r, 0.10, 0.15), g.step(r, 0.185, 0.15), g.step(n, 0.4, 0.7)); c = g.mix(g.mul(blue, 0.5), c, (0.035, 0.045, 0.085)); ham = g.voro(g.pos((62, 62, 62)), 1, 'SMOOTH_F1')[0]
    sc_ = g.step(g.noise(g.pos((900, 900, 40), rot=(0, 0.6, 0)), 1, 2), 0.67, 0.73); c = g.mix(g.mul(sc_, 0.35), c, (0.22, 0.20, 0.19)); g.done(c, g.add(0.27, g.mul(n, 0.25)), 0.75, g.bump(ham, 0.0022, 0.5))
def board():
    g = G('board'); X = g.xyz(g.pos()); u = g.math('DIVIDE', X[2], 0.041); cell = g.math('FLOOR', u); f = g.math('FRACT', u); d = g.math('MINIMUM', f, g.inv(f)); ro = g.rand(g.vec(cell, 1.0, 2.0)); w = g.noise(g.pos((9, 30, 60)), 1, 4); q = g.vec(g.add(g.mul(X[0], 9.0), g.mul(ro, 31.0)), g.mul(X[1], 160.0), g.add(g.mul(X[2], 210.0), g.mul(w, 3.0))); gr = g.noise(q, 1, 5, 0.6, 0.3); c = g.mix(g.step(gr, 0.3, 0.72), (0.40, 0.215, 0.090), (0.66, 0.43, 0.22)); c = g.mix(1.0, c, g.mix(ro, (0.78, 0.76, 0.74), (1.1, 1.08, 1.04)), 'MULTIPLY'); c = g.mix(g.step(d, 0.028, 0.0), c, (0.16, 0.075, 0.03))
    cut = 0.0
    for a, z in ((0.12, 0.0), (-0.22, 3.0), (0.05, 7.0), (0.5, 9.0)): # knife marks, each family at its own slant
        s = g.step(g.noise(g.pos((16, 1, 760), (z, 0, z), (0, math.pi / 2 + a, 0)), 1, 1, 0.3), 0.665, 0.70); cut = g.math('MAXIMUM', cut, s)
    cut = g.mul(cut, g.step(g.noise(g.pos((9, 9, 9), (2, 2, 2)), 1, 2), 0.40, 0.55)); c = g.mix(g.mul(cut, 0.6), c, (0.20, 0.11, 0.05)); st = g.step(g.noise(g.pos((15, 15, 15), (5, 5, 5)), 1, 5, 0.6), 0.5, 0.72); c = g.mix(g.mul(st, 0.35), c, (0.28, 0.13, 0.055)); c = g.dark(c, 0.02, 0.4); g.done(c, g.add(0.46, g.mul(st, 0.1)), 0, g.bump(g.math('SUBTRACT', g.mul(gr, 0.25), g.add(cut, g.step(d, 0.03, 0.0))), 0.0009, 0.9))
def bluewhite(name='bluewhite', waves=36):
    """Off-white porcelain with a hand-painted wave band near the rim."""
    g = G(name); X = g.xyz(g.attr('UVc')[1]); n = g.noise(g.pos((30, 30, 30)), 1, 4); c = g.mix(g.step(n, 0.3, 0.7), (0.68, 0.675, 0.645), (0.80, 0.795, 0.76)); br = g.noise(g.pos((160, 160, 160)), 1, 3)
    Q = g.xyz(g.pos()); u = g.mul(g.math('ARCTAN2', Q[2], Q[0]), waves / (2 * math.pi)); v = g.add(X[1], g.mul(g.math('SUBTRACT', br, 0.5), 0.05)); wave = g.add(0.30, g.mul(g.math('SINE', g.mul(u, 2 * math.pi)), 0.105)); l1 = g.step(g.math('ABSOLUTE', g.math('SUBTRACT', v, wave)), 0.075, 0.035); l2 = g.step(g.math('ABSOLUTE', g.math('SUBTRACT', v, g.add(wave, 0.22))), 0.045, 0.015); l3 = g.step(g.math('ABSOLUTE', g.math('SUBTRACT', v, 0.90)), 0.05, 0.02); ink = g.mul(g.math('MAXIMUM', l1, g.math('MAXIMUM', l2, l3)), g.step(v, 1.02, 0.98), g.step(v, 0.0, 0.03)); c = g.mix(g.mul(ink, g.add(0.55, g.mul(br, 0.6))), c, (0.030, 0.075, 0.23)); c = g.dark(c, 0.02, 0.25); g.done(c, g.add(0.09, g.mul(n, 0.08)), 0, g.bump(n, 0.0004, 0.5))


def band(o, waves, y0, y1, side=1):
    """Pattern coordinate: turns round the axis and height between two radii or heights."""
    V = verts(o); r = np.hypot(V[:, 0], V[:, 2]); u = np.arctan2(V[:, 2], V[:, 0]) / (2 * math.pi) * waves; h = r if side == 0 else V[:, 1]; v = (h - y0) / (y1 - y0); at = o.data.attributes.new('UVc', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', np.stack([u, v, u * 0], 1).ravel()); return o


def bottle(name, prof, glass, label=None, cap='capred', at=(0, 0, 0), rot=None, w=1.2, ly=(0.045, 0.115), lr=None):
    """Bottle with a plain paper label wrapped on its body and a cap; prof is the outline."""
    L = [lathe(name, prof, glass, n=32, w=w)]; r, h = prof[-1]
    if label: q = (lr or max(a for a, _ in prof)) + 0.0004; v = [(math.cos(a) * q, y, math.sin(a) * q) for y in ly for a in np.linspace(math.pi / 2 - 1.15, math.pi / 2 + 1.15, 20)]; L.append(obj('label', v, [(i, i + 1, 21 + i, 20 + i) for i in range(19)], label, w=w * 1.5))
    if cap: L.append(lathe('cap', [(r + 0.0025, h - 0.012), (r + 0.003, h + 0.006), (r + 0.001, h + 0.009), (0, h + 0.0095)], cap, n=24, w=w))
    if rot is not None or any(at):
        for o in L: V = verts(o); V = V @ np.array(Euler(rot or (0, 0, 0)).to_matrix()).T + np.array(at); put(o, V)
    return L


def props():
    bamboo(); weave(); wokmat(); board(); bluewhite(); bluewhite('bluewhite14', 14)
    glaze('celadon', (0.40, 0.50, 0.42), 0.10, 0.35, (0.34, 0.24, 0.14)); glaze('white', (0.74, 0.72, 0.67), 0.09, 0.12); glaze('tenmoku', (0.030, 0.020, 0.017), 0.10, 0.5, (0.20, 0.085, 0.03), (0.22, 0.11, 0.04)); glaze('sand', (0.50, 0.40, 0.27), 0.22, 0.9, (0.26, 0.14, 0.07)); glaze('clay', (0.17, 0.075, 0.04), 0.3, 0.5, (0.3, 0.15, 0.08)); glaze('enamel', (0.66, 0.65, 0.60), 0.13, 0.1, (0.04, 0.07, 0.16)); glaze('enamelblue', (0.045, 0.12, 0.23), 0.13, 0.4, (0.02, 0.02, 0.03), (0.4, 0.45, 0.5))
    metal('blade', (0.60, 0.60, 0.60), 0.20, 0.9, (0.38, 0.36, 0.34), 1.0, 0.3, (900, 10, 900)); wood('handle', (0.05, 0.022, 0.011), (0.16, 0.07, 0.032), 'x', 1.6, 0.38, 0.6); wood('lacquer', (0.10, 0.018, 0.010), (0.20, 0.040, 0.020), 'x', 2.0, 0.18, 0.2); wood('hinoki', (0.52, 0.34, 0.17), (0.74, 0.55, 0.33), 'x', 1.0, 0.42, 0.25, bump=0.0004); wood('chopw', (0.085, 0.030, 0.014), (0.21, 0.085, 0.038), 'x', 2.4, 0.25, 0.3)
    plain('soyglass', (0.022, 0.009, 0.005), 0.07, 0.1, bump=0); plain('greenglass', (0.030, 0.075, 0.035), 0.07, 0.1, bump=0); plain('oilglass', (0.52, 0.30, 0.045), 0.08, 0.1, bump=0); plain('vinglass', (0.075, 0.016, 0.008), 0.07, 0.1, bump=0); plain('capred', (0.42, 0.045, 0.025), 0.35); plain('capgold', (0.55, 0.38, 0.13), 0.3, metal=0.8); plain('jerry', (0.045, 0.012, 0.007), 0.32, 0.2, 12, bump=0.0006); plain('cork', (0.45, 0.29, 0.15), 0.85, 0.35, 160, bump=0.001)
    # labels are only blocks of colour and brush-like strokes: no brand, no readable name
    def label(name, paper, ink, bandc):
        g = G(name); X = g.xyz(g.pos()); n = g.noise(g.pos((300, 300, 300)), 1, 3); c = g.mix(n, tuple(a * 0.85 for a in paper), paper); a = g.math('DIVIDE', X[0], 0.022); y = X[1]; st = g.step(g.noise(g.pos((190, 95, 1), (3, 5, 0)), 1, 2, 0.4), 0.52, 0.56); inside = g.mul(g.step(g.math('ABSOLUTE', a), 0.55, 0.50), g.step(y, 0.058, 0.060), g.step(y, 0.102, 0.100)); c = g.mix(g.mul(st, inside), c, ink); e = g.math('MAXIMUM', g.step(y, 0.0525, 0.0515), g.step(y, 0.1075, 0.1085)); c = g.mix(e, c, bandc); g.done(c, 0.62)
    label('lab1', (0.66, 0.54, 0.33), (0.35, 0.03, 0.02), (0.40, 0.04, 0.03)); label('lab2', (0.62, 0.60, 0.52), (0.03, 0.05, 0.08), (0.05, 0.17, 0.16)); label('lab3', (0.50, 0.07, 0.04), (0.70, 0.54, 0.22), (0.62, 0.45, 0.16))
    plain('garlic', (0.72, 0.66, 0.56), 0.55, 0.18, 60, bump=0.0006); plain('garlicv', (0.55, 0.42, 0.46), 0.55, 0.3, 40); plain('ginger', (0.52, 0.35, 0.16), 0.7, 0.35, 90, bump=0.0016, dirt=0.6); plain('chilli', (0.52, 0.020, 0.012), 0.16, 0.25, 40); plain('stalk', (0.16, 0.24, 0.05), 0.5, 0.3); plain('leaf', (0.085, 0.215, 0.035), 0.42, 0.45, 50, bump=0.0005); plain('scalw', (0.72, 0.76, 0.58), 0.35, 0.1, 60); plain('scalg', (0.12, 0.30, 0.045), 0.38, 0.3, 40); plain('soil', (0.05, 0.03, 0.02), 0.95, 0.5, 200, bump=0.003); plain('lemon', (0.80, 0.56, 0.04), 0.35, 0.15, 60, bump=0.0009); plain('salt', (0.78, 0.77, 0.74), 0.8, 0.08, 300, bump=0.001); plain('sugar', (0.40, 0.21, 0.08), 0.8, 0.3, 200, bump=0.001); plain('anise', (0.16, 0.06, 0.022), 0.7, 0.4, 200, bump=0.002); plain('red', (0.50, 0.05, 0.03), 0.35, 0.1); plain('dial', (0.62, 0.55, 0.40), 0.4, 0.06); plain('wire', (0.03, 0.028, 0.026), 0.45, 0.2, metal=0.5); plain('nori', (0.018, 0.026, 0.018), 0.5, 0.4, 90, bump=0.001)
    O = []; S = []; o_ = O.append; s_ = S.append
    # ---- wok: round bottom at the origin, two loops and a long handle to the right front
    def wokr(t): return 0.182 * math.sin(t * 1.17) / math.sin(1.17), 0.092 * (1 - math.cos(t * 1.17)) / (1 - math.cos(1.17))
    P = [wokr(t) for t in np.linspace(0, 1, 13)]; inn = [(r * 0.985, y + 0.0022) for r, y in P]; w = [lathe('wok', [(0, 0)] + P[1:] + [(0.1845, 0.0935), (0.1835, 0.0950), (0.1815, 0.0945)] + inn[::-1][1:-1] + [(0, 0.0022)], 'wok', n=72, w=1.5)]
    w.append(tube('ear', [(-0.178, 0.086, -0.038), (-0.200, 0.093, -0.032), (-0.212, 0.099, 0), (-0.200, 0.093, 0.032), (-0.178, 0.086, 0.038)], 0.0052, 'iron', n=18, k=8)); w.append(tube('ferrule', [(0.172, 0.082, 0), (0.205, 0.098, 0), (0.235, 0.110, 0)], [0.015, 0.0115, 0.0125], 'iron', n=8, k=12, flat=0.8)); w.append(tube('grip', [(0.228, 0.107, 0), (0.25, 0.116, 0), (0.32, 0.139, 0), (0.375, 0.154, 0), (0.392, 0.158, 0)], [0.011, 0.0135, 0.0125, 0.0155, 0.009], 'handle', 1.3, n=18, k=12)); o_(join('wok', w))
    # ---- bamboo steamer: hoop of split bamboo, laced seams, slats, and the lid
    def hoop(name, r, y0, y1, th, mat='bamboo', w=1.2): return lathe(name, [(r, y0), (r + th, y0 + 0.001), (r + th, y1 - 0.001), (r, y1)], mat, n=72, w=w, close=True)
    st = [hoop('outer', 0.150, 0.0, 0.066, 0.0045), hoop('bandlo', 0.1545, 0.006, 0.022, 0.003), hoop('bandhi', 0.1545, 0.046, 0.060, 0.003), hoop('inner', 0.1455, 0.012, 0.050, 0.0045)]
    for i in range(17): x = -0.136 + i * 0.017; L = math.sqrt(max(0, 0.1455 ** 2 - x * x)); st.append(box('slat', (x - 0.0068, 0.012, -L), (x + 0.0068, 0.0155, L), 'bamboo', 0.0008, 1, w=0.9))
    for t in (0.7, 0.86, 2.9, 3.05, 5.0, 5.15): c, s = math.cos(t), math.sin(t); st.append(tube('lace', [(c * q, y, s * q) for q, y in ((0.1585, 0.004), (0.1588, 0.030), (0.1585, 0.062))], 0.0016, 'cork', n=6, k=5))
    o_(join('steamer', st))
    dome = [(0.1545 * math.sin(t) / math.sin(1.0), 0.030 + 0.045 * (math.cos(t) - math.cos(1.0)) / (1 - math.cos(1.0))) for t in np.linspace(1.0, 0, 10)]; ld = [lathe('lidtop', dome[:-1] + [(0, dome[-1][1])], 'weave', n=72, w=1.5), lathe('lidin', [(r * 0.985, y - 0.004) for r, y in dome[:-1]] + [(0, dome[-1][1] - 0.004)], 'weave', n=48, w=0.6), hoop('lidrim', 0.152, 0.0, 0.032, 0.0045), hoop('lidband', 0.1565, 0.004, 0.018, 0.003)]
    ld.append(tube('lidloop', [(-0.030, 0.0745, 0), (-0.022, 0.092, 0), (0, 0.099, 0), (0.022, 0.092, 0), (0.030, 0.0745, 0)], 0.0052, 'bamboo', n=16, k=8, flat=1.5)); o_(join('lid', ld))
    # ---- knives: edge along +x at y = 0, handle to -x
    def knife(name, pts, th, spine):
        """Blade outline [(x, ylow, yhigh)]; a wedge from the spine to the edge."""
        R_ = [[(x, lo, 0.00012), (x, lo + (hi - lo) * 0.16, th * 0.55), (x, hi, th), (x, hi, -th), (x, lo + (hi - lo) * 0.16, -th * 0.55), (x, lo, -0.00012)] for x, lo, hi in pts]; return obj(name, *bridge(R_), 'blade', 25, 2.0)
    cl = [knife('cleaverblade', [(0.0, 0.004, 0.098), (0.01, 0.001, 0.099), (0.06, 0.0002, 0.101), (0.12, 0.0004, 0.102), (0.180, 0.0022, 0.101), (0.196, 0.0052, 0.098)], 0.0013, 0), box('bolster', (-0.022, 0.062, -0.0085), (0.004, 0.092, 0.0085), 'brass', 0.003, w=1.2), tube('cgrip', [(-0.020, 0.078, 0), (-0.05, 0.077, 0), (-0.10, 0.074, 0), (-0.125, 0.074, 0), (-0.131, 0.074, 0)], [0.0135, 0.0125, 0.0145, 0.0155, 0.010], 'handle', 1.6, n=18, k=14)]; o_(join('cleaver', cl))
    ya = [knife('yblade', [(0.0, 0.002, 0.030), (0.02, 0.0004, 0.0315), (0.10, 0.0, 0.0315), (0.18, 0.0006, 0.031), (0.235, 0.0055, 0.0295), (0.262, 0.015, 0.0275), (0.276, 0.0245, 0.0262)], 0.0015, 0), lathe('yferrule', [(0.0105, 0), (0.0115, 0.002), (0.0115, 0.022), (0.0105, 0.024)], 'tenmoku', (-0.006, 0.017, 0), 20, (0, 0, math.pi / 2), 1.2), tube('ygrip', [(-0.028, 0.017, 0), (-0.09, 0.017, 0), (-0.150, 0.017, 0), (-0.154, 0.017, 0)], [0.0112, 0.0118, 0.0128, 0.0100], 'hinoki', 1.5, n=10, k=8)]; o_(join('yanagi', ya))
    # ---- ladle and spatula: bowl at the origin, handle rising to +x
    bl = [(0.043 * math.sin(t), 0.026 * (1 - math.cos(t)) / 1.0) for t in np.linspace(0, 1.45, 9)]; lad = [lathe('ladle', [(0, 0)] + bl[1:] + [(r * 0.965, y + 0.0012) for r, y in bl[::-1][:-1]] + [(0, 0.0014)], 'chrome', n=40, w=1.4), tube('lhandle', [(0.041, 0.021, 0), (0.060, 0.034, 0), (0.12, 0.092, 0), (0.24, 0.215, 0)], [0.0062, 0.0050, 0.0042, 0.0046], 'chrome', 1.1, n=16, k=8, flat=0.65), tube('lgrip', [(0.232, 0.207, 0), (0.27, 0.246, 0), (0.335, 0.312, 0), (0.345, 0.322, 0)], [0.0088, 0.0104, 0.0112, 0.0075], 'handle', 1.3, n=12, k=10)]; o_(join('ladle', lad))
    sp = [sheet_obj('blade', lambda u, v: ((u - 0.5) * 0.11 + 0.0, 0.020 * (abs(v - 0.5) * 2) ** 2 + 0.010 * u * u, (v - 0.5) * 0.095 * (1 - 0.12 * u)), 9, 11, 'chrome', 1.3, thick=0.0014), tube('shandle', [(0.045, 0.012, 0), (0.075, 0.030, 0), (0.15, 0.092, 0), (0.25, 0.185, 0)], [0.0065, 0.0046, 0.0042, 0.0046], 'chrome', 1.1, n=14, k=8, flat=0.6), tube('sgrip', [(0.243, 0.178, 0), (0.29, 0.222, 0), (0.345, 0.274, 0), (0.352, 0.280, 0)], [0.0088, 0.0104, 0.0108, 0.0075], 'handle', 1.3, n=12, k=10)]; o_(join('spatula', sp))
    # ---- things that pour; mouth on the axis at the top
    B1 = [(0, 0), (0.030, 0.0), (0.0335, 0.004), (0.0335, 0.118), (0.029, 0.138), (0.0155, 0.160), (0.0125, 0.176), (0.0125, 0.205), (0.0142, 0.207), (0.0142, 0.213), (0.0095, 0.2135), (0.0090, 0.19)]; o_(join('soy', bottle('soy', B1, 'soyglass', 'lab1', None))); o_(join('wine', bottle('wine', [(0, 0), (0.031, 0), (0.0345, 0.004), (0.0345, 0.105), (0.033, 0.12), (0.017, 0.147), (0.0135, 0.166), (0.0135, 0.205), (0.0150, 0.207), (0.0150, 0.214), (0.0100, 0.2145), (0.0095, 0.19)], 'greenglass', 'lab3', None)))
    pot = lathe('oilpot', [(0, 0), (0.030, 0), (0.034, 0.003), (0.043, 0.030), (0.040, 0.062), (0.034, 0.078), (0.0375, 0.092), (0.0355, 0.092), (0.0320, 0.078), (0.0375, 0.060), (0.040, 0.030), (0.030, 0.005), (0, 0.004)], 'celadon', n=40, w=1.3); V = verts(pot); k = np.clip((V[:, 1] - 0.066) / 0.026, 0, 1) * np.clip(-V[:, 0] / 0.036, 0, 1) ** 6; V[:, 0] -= k * 0.016; V[:, 2] *= 1 - k * 0.55; put(pot, V); o_(join('oilpot', [pot, tube('ophandle', [(0.036, 0.078, 0), (0.062, 0.080, 0), (0.070, 0.055, 0), (0.060, 0.030, 0), (0.041, 0.024, 0)], [0.0065, 0.0055, 0.0050, 0.0055, 0.0065], 'celadon', 1.2, n=18, k=8, flat=1.4)]))
    jr = [box('can', (-0.085, 0, -0.060), (0.085, 0.225, 0.060), 'jerry', 0.018, 4, w=0.9), lathe('neck', [(0.024, 0.220), (0.024, 0.250), (0.026, 0.252), (0.026, 0.258), (0.020, 0.258), (0.020, 0.225)], 'jerry', (-0.045, 0, 0), 24, w=0.9), tube('grip', [(-0.008, 0.222, 0), (0.006, 0.262, 0), (0.045, 0.268, 0), (0.072, 0.250, 0), (0.074, 0.222, 0)], 0.0095, 'jerry', 0.9, n=18, k=10, flat=1.25), box('jlabel', (-0.066, 0.045, 0.0597), (0.066, 0.165, 0.0606), 'lab3', 0, w=1.4)]; o_(join('jerry', jr))
    # ---- tableware
    def plate(name, prof, mat, n=72, sx=1.0, w=1.2, wave=(26, 0.6, 0.98)):
        o = lathe(name, prof, mat, n=n, w=w); m = max(r for r, _ in prof); band(o, wave[0], m * wave[1], m * wave[2], 0)
        if sx != 1: V = verts(o); V[:, 0] *= sx; put(o, V)
        return o
    o_(plate('platter', [(0, 0.0065), (0.098, 0.0068), (0.112, 0.0098), (0.142, 0.0225), (0.146, 0.0238), (0.1465, 0.0225), (0.114, 0.0065), (0.095, 0.0035), (0.093, 0.0), (0.089, 0.0), (0.088, 0.003), (0, 0.003)], 'bluewhite', 84, 1.47, 1.5, (36, 0.77, 0.985)))
    o_(plate('plate', [(0, 0.0068), (0.082, 0.0070), (0.098, 0.0105), (0.123, 0.0235), (0.127, 0.0245), (0.1275, 0.023), (0.099, 0.0065), (0.080, 0.0032), (0.078, 0), (0.074, 0), (0.073, 0.003), (0, 0.003)], 'celadon', 72, 1.0, 1.2))
    bw = lathe('ricebowl', [(0, 0.0095), (0.020, 0.0100), (0.042, 0.022), (0.0535, 0.044), (0.0565, 0.0590), (0.0575, 0.0595), (0.0582, 0.0585), (0.0555, 0.043), (0.044, 0.019), (0.024, 0.0068), (0.0225, 0.0), (0.0195, 0.0), (0.019, 0.005), (0, 0.005)], 'bluewhite14', n=56, w=1.2); o_(band(bw, 14, 0.018, 0.0595))
    o_(plate('sauce', [(0, 0.0045), (0.026, 0.0048), (0.036, 0.0115), (0.0395, 0.0165), (0.0405, 0.0165), (0.037, 0.0095), (0.026, 0.0026), (0.022, 0), (0, 0)], 'bluewhite14', 40, 1.0, 1.0, (12, 0.72, 0.98)))
    o_(lathe('cup', [(0, 0.006), (0.020, 0.0065), (0.0265, 0.016), (0.0285, 0.052), (0.0275, 0.069), (0.0290, 0.0695), (0.0302, 0.052), (0.0285, 0.014), (0.021, 0.003), (0.020, 0), (0, 0)], 'tenmoku', n=36, w=0.8))
    ch = []
    for z in (-0.0065, 0.0065): ch.append(tube('chop', [(-0.115, 0.0125, z * 0.75), (0, 0.0118, z), (0.115, 0.0085, z * 1.15)], [0.0017, 0.0028, 0.0038], 'chopw', 1.2, n=6, k=8)); ch.append(tube('chopcap', [(0.098, 0.0092, z * 1.13), (0.1155, 0.0085, z * 1.15)], 0.00405, 'capgold', n=3, k=8, smooth=False))
    ch.append(tube('rest', [(-0.088, 0.0045, -0.021), (-0.088, 0.0052, 0), (-0.088, 0.0045, 0.021)], [0.0052, 0.0044, 0.0052], 'celadon', 1.0, n=8, k=10, flat=1.0)); o_(join('chops', ch))
    pn = [lathe('pan', [(0, 0), (0.062, 0), (0.068, 0.003), (0.078, 0.024), (0.080, 0.0245), (0.0785, 0.0225), (0.066, 0.0045), (0, 0.0035)], 'wok', n=48, w=1.2), tube('phandle', [(0.075, 0.020, 0), (0.10, 0.030, 0), (0.165, 0.042, 0), (0.185, 0.044, 0)], [0.0072, 0.0060, 0.0090, 0.0065], 'handle', 1.0, n=12, k=10, flat=1.4)]; o_(join('pan', pn))
    # ---- wooden boat for the sashimi: deck at y = 0.034, bow to -x
    L = 0.275; hull = []
    for sgn in (-1, 1):
        rows = []
        for t in np.linspace(0, 1, 26):
            x = -L + 2 * L * t; b_ = 0.092 * (1 - max(0, 1 - t / 0.42) ** 2.3) * (1 - 0.18 * max(0, (t - 0.75) / 0.25) ** 2); sheer = 0.058 + 0.050 * max(0, 1 - t / 0.36) ** 2 + 0.016 * max(0, (t - 0.72) / 0.28) ** 2; rows.append([(x, 0.004, sgn * b_ * 0.70), (x, 0.030, sgn * b_ * 0.90), (x, sheer, sgn * (b_ + 0.002)), (x, sheer, sgn * (max(b_ - 0.006, 0) + 0.0005)), (x, 0.030, sgn * max(b_ * 0.90 - 0.006, 0)), (x, 0.010, sgn * max(b_ * 0.70 - 0.006, 0))])
        hull.append(obj('strake', *bridge(rows), 'hinoki', 35, 1.3))
    dk = []
    for t in np.linspace(0.05, 0.985, 24): x = -L + 2 * L * t; b_ = 0.092 * (1 - max(0, 1 - t / 0.42) ** 2.3) * (1 - 0.18 * max(0, (t - 0.75) / 0.25) ** 2) - 0.003; dk.append([(x, 0.034, -b_), (x, 0.034, b_), (x, 0.029, b_), (x, 0.029, -b_)])
    hull += [obj('deck', *bridge(dk), 'hinoki', 35, 1.2), box('transom', (L - 0.010, 0.004, -0.071), (L - 0.002, 0.071, 0.071), 'hinoki', 0.002, w=1), tube('stem', [(-L + 0.012, 0.004, 0), (-L + 0.002, 0.05, 0), (-L - 0.012, 0.112, 0), (-L - 0.026, 0.140, 0)], [0.0070, 0.0065, 0.0060, 0.0050], 'hinoki', 1.1, n=12, k=8)]
    for x in (-0.17, 0.18): hull.append(box('foot', (x - 0.012, 0, -0.060), (x + 0.012, 0.012, 0.060), 'hinoki', 0.002, w=0.7))
    for x in (-0.150, 0.222): k = 0.092 if x > 0 else 0.080; hull.append(box('thwart', (x - 0.008, 0.052, -k), (x + 0.008, 0.060, k), 'hinoki', 0.002, w=0.9))
    hull.append(tube('lash', [(-L - 0.012, 0.100, 0.0075), (-L - 0.022, 0.102, 0), (-L - 0.012, 0.104, -0.0075), (-L - 0.001, 0.102, 0), (-L - 0.012, 0.108, 0.0075), (-L - 0.022, 0.110, 0), (-L - 0.012, 0.112, -0.0075)], 0.0022, 'capred', n=30, k=6)); o_(join('funamori', hull))
    # ---- bowls with prepared things, standing on the worktop
    pb = [(0, 0.004), (0.020, 0.0045), (0.034, 0.016), (0.0385, 0.030), (0.0398, 0.030), (0.0355, 0.013), (0.022, 0.0), (0, 0)]
    def crumbs(name, n, r, h, size, mat, at, stretch=(1, 0.8, 1.2)):
        L_ = []
        for _ in range(n): t = rng.uniform(0, 6.283); q = r * math.sqrt(rng.uniform(0, 1)); y = h * (1 - (q / r) ** 2) + rng.uniform(-0.3, 0.6) * size; c = Euler(rng.uniform(0, 6.28, 3)).to_matrix(); v = np.array([(x, yy, z) for x in (-1, 1) for yy in (-1, 1) for z in (-1, 1)], float) * size * 0.5 * np.array(stretch) * rng.uniform(0.7, 1.25, (8, 3)); L_.append((v @ np.array(c).T + np.array((math.cos(t) * q, y, math.sin(t) * q)) + np.array(at), [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]))
        return merge(name, L_, mat, angle=20, w=1.0)
    for at, mat, inside in (((0.02, 0, -0.105), 'celadon', 'garlic'), ((-0.62, 0, -0.10), 'sand', 'chilli'), ((-0.69, 0, -0.19), 'celadon', 'scalg')): s_(lathe('prep', pb, mat, at, 36, w=1.0)); s_(lathe('fill', [(0.033, 0.018), (0.020, 0.0265), (0, 0.029)], inside, at, 20, w=0.6)); s_(crumbs('bits', 90, 0.031, 0.013, 0.0052, inside, (at[0], 0.0165, at[2]), (1, 0.7, 1.3) if inside != 'scalg' else (1.1, 0.8, 0.9)))
    # ---- clutter at the back of the worktop
    S += bottle('b1', B1, 'soyglass', 'lab2', 'capred', (-0.03, 0, -0.535)); S += bottle('b2', [(0, 0), (0.026, 0), (0.029, 0.003), (0.029, 0.135), (0.012, 0.165), (0.0115, 0.225), (0.013, 0.227), (0.013, 0.236)], 'vinglass', 'lab1', 'capgold', (0.045, 0, -0.560), (0, 0.4, 0)); S += bottle('b3', [(0, 0), (0.034, 0), (0.037, 0.004), (0.037, 0.150), (0.016, 0.185), (0.0145, 0.240), (0.016, 0.242), (0.016, 0.250)], 'oilglass', 'lab3', 'capred', (-0.105, 0, -0.565), (0, -0.3, 0))
    for x, z, mat, r, h in ((0.965, -0.52, 'salt', 0.040, 0.095), (1.060, -0.535, 'sugar', 0.040, 0.095), (1.155, -0.52, 'anise', 0.040, 0.095)): s_(lathe('jar', [(0, 0), (r, 0), (r + 0.003, 0.004), (r + 0.003, h - 0.012), (r - 0.004, h)], mat, (x, 0, z), 32)); s_(lathe('jarlid', [(r + 0.001, h - 0.004), (r + 0.002, h + 0.014), (r - 0.002, h + 0.017), (0, h + 0.0175)], 'cork', (x, 0, z), 28))
    # crock with tools
    c = (-0.86, 0, -0.51); s_(lathe('crock', [(0, 0), (0.045, 0), (0.050, 0.005), (0.056, 0.07), (0.050, 0.128), (0.053, 0.134), (0.049, 0.136), (0.046, 0.128), (0.050, 0.07), (0.044, 0.01), (0, 0.009)], 'sand', c, 44, w=1.1))
    for i, (dx, dz, h, mat) in enumerate(((0.02, 0.01, 0.30, 'hinoki'), (-0.025, 0.0, 0.27, 'handle'), (0.0, -0.02, 0.32, 'bamboo'), (0.03, -0.015, 0.25, 'hinoki'), (-0.01, 0.022, 0.29, 'bamboo'))):
        q = np.array(c); a_, e = q + (dx * 0.5, 0.02, dz * 0.5), q + (dx * 2.0, h, dz * 2.0); s_(tube('tool', [a_, (a_ + e) / 2, e], [0.0045, 0.0045, 0.005], mat, 0.8, n=5, k=7)); r = [0.021, 0.0, 0.017, 0.0, 0.019][i]
        if r: s_(lathe('head', [(0, 0), (r * 0.8, r * 0.5), (r, r * 1.4), (r * 0.7, r * 2.3), (0, r * 2.6)], mat, tuple(e - (0, 0.008, 0)), 16, (0, i, -dx * 6), 0.8, sz=0.35))
    # small rice pot with a wooden lid
    c = (-1.13, 0, -0.42); s_(lathe('ricepot', [(0, 0), (0.085, 0), (0.105, 0.012), (0.115, 0.06), (0.108, 0.105), (0.118, 0.112), (0.118, 0.120), (0.106, 0.120), (0.100, 0.10)], 'clay', c, 48, w=0.8)); s_(lathe('potlid', [(0.104, 0.112), (0.107, 0.118), (0.107, 0.132), (0.102, 0.136), (0, 0.137)], 'hinoki', c, 40, w=0.8)); s_(box('liftbar', (c[0] - 0.07, 0.136, c[2] - 0.011), (c[0] + 0.07, 0.156, c[2] + 0.011), 'hinoki', 0.004, w=0.8))
    # enamel kettle on the small burner
    K_ = []; k = (0.72, 0.052, -0.36); K_.append(lathe('kettle', [(0, 0), (0.066, 0), (0.074, 0.006), (0.077, 0.035), (0.066, 0.072), (0.036, 0.094), (0.034, 0.098), (0.036, 0.101), (0.020, 0.110), (0, 0.112)], 'enamelblue', k, 48, w=1.1)); K_.append(lathe('kknob', [(0.004, 0.110), (0.005, 0.118), (0.011, 0.124), (0.009, 0.132), (0, 0.134)], 'knob', k, 18, w=0.8)); K_.append(tube('spout', [(k[0] - 0.066, k[1] + 0.030, k[2]), (k[0] - 0.095, k[1] + 0.050, k[2]), (k[0] - 0.108, k[1] + 0.082, k[2]), (k[0] - 0.126, k[1] + 0.094, k[2])], [0.016, 0.0115, 0.0085, 0.0075], 'enamelblue', n=16, k=14)); K_.append(tube('bail', [(k[0] - 0.045, k[1] + 0.088, k[2]), (k[0] - 0.052, k[1] + 0.145, k[2]), (k[0], k[1] + 0.178, k[2]), (k[0] + 0.052, k[1] + 0.145, k[2]), (k[0] + 0.045, k[1] + 0.088, k[2])], 0.0036, 'wire', n=26, k=8)); K_.append(tube('bailgrip', [(k[0] - 0.030, k[1] + 0.171, k[2]), (k[0], k[1] + 0.178, k[2]), (k[0] + 0.030, k[1] + 0.171, k[2])], 0.0075, 'handle', n=8, k=10)); o_(join('kettle', K_))
    # hanging tools on the brass bar
    def hang(x, L, head):
        s_(tube('hook', [(x, 0.548, -0.574), (x, 0.566, -0.583), (x, 0.568, -0.571), (x, 0.555, -0.566), (x, 0.535, -0.566)], 0.0017, 'wire', n=14, k=6)); s_(tube('stem', [(x, 0.540, -0.566), (x, 0.54 - L * 0.5, -0.568), (x, 0.54 - L, -0.572)], [0.0060, 0.0040, 0.0045], 'chrome', n=8, k=8, flat=0.6)); y = 0.54 - L
        if head == 'ladle': s_(lathe('lb', [(0, -0.022), (0.022, -0.017), (0.036, 0), (0.0345, 0.0), (0.021, -0.0155), (0, -0.020)], 'chrome', (x, y - 0.030, -0.556), 32, (math.pi / 2, 0, 0)))
        if head == 'skim': s_(lathe('sk', [(0, -0.006), (0.030, -0.003), (0.046, 0.004), (0.048, 0.004), (0.048, 0.001), (0.030, -0.006), (0, -0.009)], 'brass', (x, y - 0.042, -0.566), 36, (math.pi / 2, 0, 0)))
        if head == 'turn': s_(box('tb', (x - 0.030, y - 0.085, -0.5735), (x + 0.030, y, -0.5715), 'chrome', 0.0008, 2, w=1))
        if head == 'whisk':
            for a_ in np.linspace(0, math.pi, 7)[:-1]: s_(tube('ww', [(x + math.cos(a_) * r, y - d, -0.572 + math.sin(a_) * r) for r, d in ((0.004, 0), (0.024, 0.045), (0.018, 0.078), (0, 0.088), (-0.018, 0.078), (-0.024, 0.045), (-0.004, 0))], 0.0009, 'chrome', 0.7, n=22, k=4))
    for x, L_, hd in ((0.19, 0.16, 'ladle'), (0.29, 0.13, 'skim'), (0.40, 0.17, 'turn'), (0.52, 0.12, 'whisk'), (0.62, 0.15, 'ladle')): hang(x, L_, hd)
    # garlic plait at the right end of the bar, dried chillies next to it
    def bulb(at, r, tilt): return lathe('bulb', [(0, -r * 0.62), (r * 0.55, -r * 0.60), (r, -r * 0.1), (r * 0.80, r * 0.42), (r * 0.30, r * 0.85), (r * 0.16, r * 1.3), (0, r * 1.5)], 'garlic' if rng.random() < 0.7 else 'garlicv', at, 20, tilt, 1.0)
    for i in range(9): bb = bulb((0.83 + (-1) ** i * 0.017, 0.50 - i * 0.026, -0.572 + (i % 3) * 0.006), 0.021 * rng.uniform(0.85, 1.1), (rng.uniform(-0.3, 0.3), 0, (-1) ** i * -0.9)); V = verts(bb); c_ = V.mean(0); a_ = np.arctan2(V[:, 1] - c_[1], V[:, 0] - c_[0]); s_(bb)
    s_(tube('plait', [(0.83, 0.56, -0.575), (0.832, 0.45, -0.584), (0.828, 0.27, -0.584)], 0.007, 'rope', n=12, k=6))
    def chil(at, L, rot, bend=0.35, r=0.0052): return tube('chili', [(0, 0, 0), (L * 0.35, bend * L * 0.10, 0), (L * 0.7, bend * L * 0.05, 0), (L, -bend * L * 0.25, 0)], [r * 0.9, r, r * 0.72, r * 0.08], 'chilli', 1.0, at=at, rot=rot, n=12, k=8), tube('chst', [(0, 0, 0), (-L * 0.10, L * 0.02, 0), (-L * 0.24, L * 0.09, 0)], [r * 0.95, r * 0.35, r * 0.30], 'stalk', 1.0, at=at, rot=rot, n=6, k=6)
    for i in range(16): S += list(chil((0.925 + rng.uniform(-0.013, 0.013), 0.53 - i * 0.012, -0.578 + rng.uniform(0, 0.012)), rng.uniform(0.05, 0.065), (0, rng.uniform(-0.7, 0.7) + (math.pi if i % 2 else 0), -1.0 - rng.uniform(0, 0.4))))
    s_(tube('chstring', [(0.925, 0.56, -0.575), (0.925, 0.35, -0.582)], 0.0018, 'rope', n=4, k=5))
    # by the board: spring onions, ginger, a garlic bulb with loose cloves, chillies, a lime
    for i in range(7):
        z0 = -0.085 + i * 0.0095; y0 = 0.006 + (0.007 if i % 3 == 1 else 0); r = rng.uniform(0.0042, 0.0058); L_ = rng.uniform(0.22, 0.27); j = rng.uniform(-0.012, 0.012); s_(tube('scw', [(-0.83, y0, z0), (-0.79, y0, z0 + j * 0.2), (-0.755, y0, z0 + j * 0.4)], [r * 1.5, r * 1.05, r], 'scalw', n=8, k=9)); s_(tube('scg', [(-0.757, y0, z0 + j * 0.4), (-0.70, y0 + 0.002, z0 + j), (-0.83 + L_ + 0.03, y0 + 0.004, z0 + j * 2.4)], [r, r * 0.95, r * 0.30], 'scalg', n=12, k=8, flat=0.8))
        for q in range(5): s_(tube('root', [(-0.832, y0, z0), (-0.842 - rng.uniform(0, 0.008), y0 + rng.uniform(-0.004, 0.004), z0 + rng.uniform(-0.007, 0.007))], 0.0005, 'scalw', 0.5, n=3, k=3, smooth=False))
    gi = [((-0.62, 0.016, -0.30), (-0.575, 0.017, -0.315), 0.0165), ((-0.60, 0.018, -0.305), (-0.605, 0.020, -0.345), 0.012), ((-0.575, 0.017, -0.315), (-0.545, 0.018, -0.29), 0.0125), ((-0.625, 0.016, -0.30), (-0.655, 0.015, -0.28), 0.011)]
    for a_, b_, r in gi: s_(tube('ginger', [np.array(a_) + (np.array(a_) - np.array(b_)) * 0.10, a_, (np.array(a_) + np.array(b_)) / 2 + (0, 0.002, 0), b_, np.array(b_) + (np.array(b_) - np.array(a_)) * 0.22], [r * 0.45, r, r * 0.88, r * 0.96, r * 0.42], 'ginger', 1.1, n=14, k=12))
    s_(bulb((-0.70, 0.015, -0.305), 0.026, (0, 0, 0.12))); s_(bulb((-0.752, 0.014, -0.275), 0.023, (0.2, 0, -0.3)))
    for x, z, t in ((-0.665, -0.225, 0.3), (-0.640, -0.215, 1.8)): s_(lathe('clove', [(0, -0.011), (0.0062, -0.007), (0.0072, 0), (0.0045, 0.007), (0, 0.013)], 'garlic', (x, 0.006, z), 14, (math.pi / 2, t, 0), sx=1.0, sz=0.8))
    S += list(chil((-0.535, 0.006, -0.085), 0.075, (0, 0.5, 0))); S += list(chil((-0.565, 0.006, -0.060), 0.070, (0, 0.15, 0)))
    s_(lathe('lime', [(0, -0.021), (0.010, -0.0185), (0.0195, -0.008), (0.0205, 0.003), (0.013, 0.0165), (0.004, 0.0215), (0, 0.0235)], 'lemon', (1.05, 0.020, -0.20), 28, (1.35, 0.6, 0))); s_(lathe('lime2', [(0, -0.021), (0.010, -0.0185), (0.0195, -0.008), (0.0205, 0.003), (0.013, 0.0165), (0.004, 0.0215), (0, 0.0235)], 'lemon', (1.10, 0.020, -0.215), 28, (1.45, 2.2, 0)))
    # folded cloth to the right of the stove, a stack of bowls, plates
    for i, y in enumerate((0, 0.018, 0.036)): s_(lathe('stack', [(0.021, y), (0.022, y + 0.005), (0.045, y + 0.018), (0.056, y + 0.044), (0.0575, y + 0.056), (0.0560, y + 0.056), (0.052, y + 0.042), (0.036, y + 0.018)], ('white', 'celadon', 'white')[i], (1.27, 0, -0.40), 40))
    # spring onion growing in an enamel mug on the porthole side
    c = (-0.60, 0, -0.545); s_(lathe('mug', [(0, 0), (0.036, 0), (0.038, 0.003), (0.038, 0.074), (0.0395, 0.076), (0.0365, 0.076), (0.036, 0.068)], 'enamel', c, 36)); s_(tube('mughandle', [(c[0] - 0.036, 0.060, c[2]), (c[0] - 0.060, 0.058, c[2]), (c[0] - 0.060, 0.026, c[2]), (c[0] - 0.036, 0.020, c[2])], 0.0036, 'enamel', n=14, k=8, flat=1.4)); s_(lathe('soil', [(0.0365, 0.066), (0.02, 0.069), (0, 0.070)], 'soil', c, 20, w=0.5))
    for i in range(17): t = rng.uniform(0, 6.28); r = rng.uniform(0.004, 0.026); h = rng.uniform(0.10, 0.19); d = np.array((math.cos(t), 0, math.sin(t) * 0.6)); q = np.array(c) + d * r + (0, 0.066, 0); s_(tube('sprout', [q, q + d * 0.012 + (0, h * 0.5, 0), q + d * rng.uniform(0.03, 0.065) + (0, h * rng.uniform(0.75, 1.0), 0)], [0.0030, 0.0027, 0.0004], 'scalg' if i % 4 else 'leaf', n=9, k=6))
    # shelf: radio, tins, plates on edge, a small glass float in a net, tea
    y = 0.708; s_(box('radio', (0.86, y, -0.60), (1.10, y + 0.125, -0.515), 'red', 0.014, 4, w=1)); s_(box('grille', (0.875, y + 0.018, -0.516), (0.985, y + 0.108, -0.5125), 'dial', 0.002, w=1))
    for i in range(9): s_(box('gr', (0.882, y + 0.027 + i * 0.0088, -0.5128), (0.978, y + 0.0305 + i * 0.0088, -0.5112), 'rubber', 0, w=0.4))
    s_(lathe('tune', [(0.021, 0), (0.020, 0.008), (0.017, 0.011), (0, 0.0115)], 'chrome', (1.043, y + 0.045, -0.515), 26, R90)); s_(box('scale', (1.005, y + 0.080, -0.516), (1.085, y + 0.105, -0.5125), 'dial', 0.001, w=1)); s_(tube('aerial', [(1.085, y + 0.12, -0.585), (1.20, y + 0.36, -0.60)], [0.0020, 0.0010], 'chrome', n=3, k=6, smooth=False))
    for x, r, h, mat in ((0.12, 0.042, 0.115, 'enamelblue'), (0.225, 0.036, 0.09, 'capgold'), (0.31, 0.030, 0.075, 'red')): s_(lathe('tin', [(0, 0), (r, 0), (r + 0.001, 0.002), (r + 0.001, h * 0.76), (r + 0.003, h * 0.77), (r + 0.003, h - 0.003), (r, h), (0, h)], mat, (x, y, -0.55), 32))
    for i in range(5): s_(lathe('edgeplate', [(0, 0), (0.055, 0), (0.088, 0.012), (0.089, 0.010), (0.056, -0.004), (0, -0.004)], ('white', 'celadon', 'white', 'bluewhite', 'white')[i], (0.44 + i * 0.019, y + 0.089, -0.553), 40, (0, 0, -math.pi / 2 + 0.10), 0.8))
    fl = (0.70, y + 0.058, -0.55); s_(lathe('float', [(0, -0.056)] + [(0.056 * math.cos(t), 0.056 * math.sin(t)) for t in np.linspace(-1.3, 1.3, 13)] + [(0, 0.056)], 'greenglass', fl, 36))
    for t in np.linspace(0, math.pi, 6)[:-1]: s_(tube('net', [np.array(fl) + np.array((math.cos(t) * math.cos(q), math.sin(q), math.sin(t) * math.cos(q))) * 0.0575 for q in np.linspace(0, 2 * math.pi, 29)[:-1]], 0.0016, 'rope', 0.6, n=28, k=4, smooth=False, loop=True, caps=False))
    for q in (-0.7, 0, 0.7): s_(tube('net2', [np.array(fl) + np.array((math.cos(t) * math.cos(q), math.sin(q), math.sin(t) * math.cos(q))) * 0.0575 for t in np.linspace(0, 2 * math.pi, 29)[:-1]], 0.0016, 'rope', 0.6, n=28, k=4, smooth=False, loop=True, caps=False))
    s_(lathe('teapot', [(0, 0), (0.038, 0), (0.056, 0.020), (0.057, 0.040), (0.040, 0.062), (0.026, 0.067), (0.024, 0.074), (0.007, 0.078), (0.009, 0.088), (0, 0.092)], 'clay', (1.26, y, -0.55), 36)); s_(tube('tspout', [(1.205, y + 0.028, -0.55), (1.175, y + 0.045, -0.55), (1.163, y + 0.068, -0.55)], [0.011, 0.0075, 0.0055], 'clay', n=10, k=10)); s_(tube('thandle', [(1.308, y + 0.052, -0.55), (1.345, y + 0.050, -0.55), (1.340, y + 0.020, -0.55), (1.310, y + 0.018, -0.55)], 0.005, 'clay', n=14, k=8))
    # the board belongs to the static clutter
    bd = [box('boardslab', (-0.235, 0.0, -0.150), (0.235, 0.028, 0.150), 'board', 0.006, 3, w=2.0)]; o_(join('board', bd)); o_(join('still', S)); return O


# ================================================================ build
def room_light(target, size):
    """Two pictures of light on the unpainted room: bounce of the two lamps, and daylight from the porthole and the open hatch behind us."""
    sc.cycles.diffuse_bounces = 5; sc.cycles.max_bounces = 6; sc.cycles.caustics_reflective = False; L = []
    def spot(at, to, w, ang, size_=0.03): l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SPOT')); l.data.energy = w; l.data.spot_size = ang; l.data.spot_blend = 0.6; l.data.shadow_soft_size = size_; sc.collection.objects.link(l); aim(l, at, to); return l
    def area(at, to, w, sx, sy): l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA')); l.data.shape = 'RECTANGLE'; l.data.energy = w; l.data.size = sx; l.data.size_y = sy; sc.collection.objects.link(l); aim(l, at, to); return l
    A_ = [spot((0.06, 0.795, -0.20), (0.06, 0, -0.201), 20, 2.6), spot((-0.05, 0.925, 1.15), (-0.05, 0, 1.151), 22, 2.6)]; B_ = [area((PORT[0], PORT[1], -0.60), (PORT[0], PORT[1] - 0.25, 1), 4, 0.27, 0.27), area((0.2, 0.9, 2.95), (0, -0.2, 0), 14, 1.6, 1.0)]; out = []
    for on, off, kw in ((A_, B_, {'pass_filter': {'INDIRECT'}}), (B_, A_, {'pass_filter': {'DIRECT', 'INDIRECT'}})):
        for l in on: l.hide_render = False
        for l in off: l.hide_render = True
        a = px(bake([target], 'LIGHT', size, size, 24 if FAST else 128, None, 'light', **kw))[:, :3].mean(1).reshape(size, size)
        for _ in range(2): # small edge-aware blur: Monte Carlo speckle, not shadows
            n = np.stack([np.roll(a, s, x) for s, x in ((0, 0), (1, 0), (-1, 0), (1, 1), (-1, 1))]); w = np.exp(-np.abs(n - a) / (0.10 * a + 1e-3)); a = (n * w).sum(0) / w.sum(0)
        out.append(a); print('LIGHT', on[0].name, 'mean %.4f p99 %.4f' % (a.mean(), np.percentile(a, 99)), flush=True)
    for l in A_ + B_: bpy.data.objects.remove(l)
    img = np.ones((size * size, 4), np.float32)
    for i, a in enumerate(out): k = (0.20, 0.80)[i]; img[:, i] = np.clip(a / k, 0, 1).ravel() ** (1 / 2.2)
    img[:, 2] = 0; return image('galley_light', size, size, img, True)


if WHAT == 'room':
    O = room(); print('TRIS', {o.name: tris(o) for o in O}, flush=True)
    if PREVIEW:
        LL = [((0.06, 0.79, -0.20), (0.06, 0, -0.15), 9, (1, 0.72, 0.45), 0.08), ((-0.05, 0.92, 1.15), (0, 0, 1.2), 10, (1, 0.72, 0.45), 0.10), ((-0.33, 0.37, -0.60), (-0.33, 0, 1), 6, (0.7, 0.85, 1), 0.3), ((0.2, 0.9, 2.9), (0, 0, 0), 8, (0.7, 0.85, 1), 1.0)]
        shot('room-a', (0.34, 0.36, 2.35), (0, -0.02, 0.9), 40, lights=LL); shot('room-b', (-0.10, 0.34, 0.75), (-0.05, 0.10, -0.4), 40, lights=LL); sys.exit(0)
    S1, S2 = (1024, 1024) if FAST else (2048, 2048); pack([O[1]]); pack([O[0]])
    imgs = {o.name: room_light(o, 512 if FAST else 1024) for o in O} # light first: its bounces need the painted colours
    atlas('top', [O[0]], S1, S1, 0.0, False, imgs['top'], 1.0); atlas('room', [O[1]], S2, S2, 0.0, False, imgs['room'], 1.0); lib.export('galley_room', O)
else:
    O = props(); print('TRIS', {o.name: tris(o) for o in O}, sum(map(tris, O)), flush=True)
    if PREVIEW:
        by = {o.name: o for o in O}
        for o in O: o.hide_render = True
        by['still'].hide_render = by['board'].hide_render = False; by['board'].location = p(-0.33, 0, -0.24); top = box('t', (-1.6, -0.04, -0.62), (1.5, 0, 0), 'handle', 0); shot('still-a', (-0.75, 0.30, 0.55), (-0.62, 0.08, -0.35), 36); shot('still-b', (0.55, 0.45, 1.1), (0.62, 0.45, -0.5), 44); by['still'].hide_render = True; by['board'].hide_render = True
        spots = {'wok': (-0.35, -0.20), 'steamer': (0.22, -0.32), 'lid': (0.55, -0.32), 'cleaver': (0.12, 0.0), 'yanagi': (0.12, 0.10), 'ladle': (-0.75, 0.0), 'spatula': (-0.75, 0.12), 'soy': (0.80, -0.1), 'wine': (0.88, -0.1), 'oilpot': (0.70, -0.02), 'jerry': (1.05, -0.2)}
        for k, (x, z) in spots.items(): by[k].hide_render = False; by[k].location = p(x, 0, z)
        shot('props-a', (0.15, 0.75, 1.25), (0.15, 0.02, -0.1), 44)
        for k in spots: by[k].hide_render = True
        for k, (x, z) in {'platter': (-0.35, -0.15), 'plate': (0.02, -0.25), 'ricebowl': (0.2, -0.1), 'sauce': (0.31, -0.05), 'cup': (0.31, -0.2), 'chops': (0.1, 0.05), 'pan': (0.55, -0.2), 'funamori': (0.60, 0.10)}.items(): by[k].hide_render = False; by[k].location = p(x, 0, z)
        shot('props-b', (0.15, 0.55, 1.05), (0.15, 0.0, -0.05), 42); sys.exit(0)
    pack(O, 55, 0.0025); S1 = 1024 if FAST else 2048; atlas('props', O, S1, S1, 0.55, True); lib.export('galley_props', O)
