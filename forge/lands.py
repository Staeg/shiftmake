"""The lands behind the gates. Each shows what its rule does to people.

Parts named "spin..." turn and "float..." drift, each about its own centre, in the browser.
Fighters stand within about 5 of the middle; the gate stands 10 behind them; giants start at 35.
"""
import numpy as np

import mats
from cast.decay import rock
from cast.gate import Still
from kit import *

GX, GZ, GS = 0, -10.2, 1.2  # where the gate stands, and its scale


class Land:
    def __init__(self, build, far):
        self.RIG = Still()
        self._near, self._far = build, far

    def parts(self):
        P = Pile()
        self._near(P)
        return P.parts

    def props(self):
        P = Pile()
        self._far(P)
        return P.parts


class Pile:
    def __init__(self):
        self.parts = []

    def __call__(self, name, c, r, layers, tris, res, uv=.5):
        """One object: its centre, how far it reaches (a number or three), and what it is made of."""
        c, r = V(c), V(r) if not np.isscalar(r) else V(r, r, r)
        self.parts.append(Part(name, layers, 'hips', tris, res, uv=uv, box=(c - r, c + r), cull=False))

    def rocks(self, items, mat, squash=.7, uv=.42):
        for i, (x, y, z, r) in enumerate(items):
            self(f'rock {i}', (x, y, z), r * 1.35 + .1, [(rock((x, y, z), r, i + 3, squash), mat)], 190 if r > .3 else 60, .034 if r > .3 else .018, uv)


SPREAD = [(-6.9, .10, -2.6, .7), (7.2, .12, -2.9, .8), (-6.1, .02, -3.7, .4), (6.2, .02, -3.9, .46), (-4.2, -.02, -4.6, .34), (4.6, -.02, -4.8, .4), (-7.6, .02, 2.5, .5), (7.7, .02, 2.7, .48), (-2.3, -.03, 3.6, .16), (3.1, -.03, 3.5, .20), (5.9, -.02, 2.9, .17), (-5.3, -.02, 3.1, .22), (-5.0, -.03, -2.0, .15), (4.9, -.02, -1.9, .13)]


def spear_at(P, i, c, lean, yaw, L, wood, metal):
    a, b = np.radians(lean), np.radians(yaw)
    d = unit(V(np.sin(a) * np.cos(b), np.cos(a), np.sin(a) * np.sin(b)))
    c = V(c)
    P(f'spear {i}', c + d * L * .5, L * .5 + .5, [(limb(c - d * .2, c + d * L, .022, .019), wood), (union(limb(c + d * L, c + d * (L + .34), .046, .003), ring(c + d * L, d, .026, .012)), metal)], 170, .0125, .6)


# ---- Momentum: the wind has only ever blown one way ---------------------------------------------

def momentum(P):
    stone = mats.bone('#8a6f52', '#2e1f1c', cracks=.7)
    fins = [(-7.3, -3.0, 2.6), (-6.2, -4.4, 3.4), (-8.6, -5.6, 4.4), (5.6, -4.2, 2.9), (7.4, -3.0, 2.3), (8.6, -5.8, 4.0), (-7.6, 1.9, 1.1), (6.5, 2.7, .9), (3.9, -6.4, 2.2), (-4.2, -6.2, 1.8)]
    for i, (x, z, h) in enumerate(fins):
        c = curve([(x, -.3, z), (x + .10 * h, h * .45, z), (x + .42 * h, h * .85, z + .05), (x + 1.0 * h, h * 1.04, z)], 6)
        f = tube(c, np.linspace(.17 * h ** .7, .012, len(c)), .03)
        f = stretch_z(f, z, .55)
        P(f'fin {i}', (x + .5 * h, h * .5, z), (h * .72 + .3, h * .62 + .3, .5 + .1 * h), [(bump(f, lambda p, i=i: .035 * fbm(p, (.5, .10, .16), 3, i) + .012 * np.sin(p[:, 1] * 26 + p[:, 0] * 9)), stone)], 420, .034 if h > 2 else .022, .4)
    P.rocks([(x, y, z, r * .8) for x, y, z, r in SPREAD], stone, .45)
    cloths = (mats.cloth('#7a2a1c', weave=.01, grime=.8), mats.cloth('#8b6a2a', weave=.01, grime=.8), mats.cloth('#27474a', weave=.01, grime=.8))
    wood = mats.wood('#4a3626')
    for i, (x, z, h) in enumerate([(-5.6, -3.0, 2.7), (5.0, -3.4, 2.4), (-3.2, -7.0, 3.3), (3.0, -7.4, 3.0), (7.4, 1.6, 1.8)]):
        lean = V(.18, 1, 0)
        a, b = V(x, -.2, z), V(x, 0, z) + unit(lean) * h
        # A flag held out flat by the wind.
        flag = move(sheet((-1.5, -.8, -.3, 0), (.08, -.06, .03, 0), (.10, .19, .23, .25), thick=.016, folds=(.05, 9), rag=.6, holes=.55, seed=i + 2), b - V(0, .26, 0), rot(0, 0, 97))
        P(f'flag {i}', (x + .9, h * .5 + .1, z), (1.4, h * .5 + .5, .35), [(limb(a, b, .032, .022), wood), (flag, cloths[i % 3])], 520, .019, .5)
    # A wheel that rolled here from who knows where.
    R = rot(12, 24, 0)
    w = V(-7.6, .55, -1.2)
    wheel = union(ring((0, 0, 0), (0, 0, 1), .85, .075, 1.4), cyl((0, 0, -.12), (0, 0, .12), .15, .02), *[limb((0, 0, 0), (.83 * np.cos(a), .83 * np.sin(a), 0), .045, .036) for a in np.linspace(0, TAU, 8, endpoint=False)[1:]])
    P('wheel', w, 1.05, [(move(wheel, w, R), wood)], 640, .022, .5)
    # The gate is guyed against the wind.
    P('guys', (-2.9, 2.6, GZ + .6), (2.6, 3.2, 1.4), [(union(*[chain([(-1.0 * GS * 2, 5.6 - k, GZ + .1), (-4.0, 2.6 - k * .5, GZ + .6), (-5.2 + k * .4, -.1, GZ + 1.2)], .17, .028) for k in (0, 1.4)]), mats.steel('#4d4a4a', rust=.7))], 900, .02, .4)


def stretch_z(f, z, s):
    return lambda p: f(np.stack([p[:, 0], p[:, 1], (p[:, 2] - z) / s + z], 1).astype(F)) * s


def momentum_far(P):
    """Rings as wide as towns, that have never stopped."""
    brass = mats.bone('#6f5a40', '#2a1f1d', cracks=.4, )
    lit = mats.glow('#ffdf8a', .8)
    C = V(9, 9.5, -52)
    for i, (R, r, tilt, yaw) in enumerate(((17, 1.05, 62, 18), (12.6, .85, 24, -30), (8.4, .7, 80, 40))):
        M = rot(tilt, yaw, 0)
        n = M @ V(0, 1, 0)
        band = ring(C, n, R, r, 1.8)
        fr = frame(n)
        gaps = [move(box((0, 0, 0), (r * 1.4, r * 3, r * .55)), C + fr @ V(np.cos(a) * R, 0, np.sin(a) * R), fr @ rot(0, -np.degrees(a), 0)) for a in np.linspace(0, TAU, 11 - i * 2, endpoint=False)]
        teeth = [limb(C + fr @ V(np.cos(a) * (R + r * .6), 0, np.sin(a) * (R + r * .6)), C + fr @ V(np.cos(a + .05) * (R + r * 2.6), 0, np.sin(a + .05) * (R + r * 2.6)), r * .42, r * .10) for a in np.linspace(0, TAU, 22 - i * 5, endpoint=False)]
        runes = [ball(C + fr @ V(np.cos(a) * (R - r * .75), 0, np.sin(a) * (R - r * .75)), r * .38) for a in np.linspace(.2, TAU + .2, 14 - i * 2, endpoint=False)]
        P(f'spin{i}', C, R + r * 3, [(union(cut(band, *gaps, k=.2), *teeth), brass), (union(*runes), lit)], 1500, .40, .022)


# ---- Haze: a mire where nothing hurries -----------------------------------------------------------

def tree(c, h, seed, lean=0.0):
    """Stilt roots below, tired branches above, and weed hanging from every one."""
    c = V(c)
    rng = np.random.default_rng(seed)
    top = c + V(lean * h, h, 0)
    knee = c + V(lean * h * .2, h * .30, 0)
    trunk = [tube(curve([knee, c + V(lean * h * .3 + .12 * np.sin(seed), h * .62, .1), top], 6), np.linspace(.17, .06, 13) * h ** .4)]
    for i in range(6):
        a = i / 6 * TAU + seed
        o = V(np.cos(a), 0, np.sin(a))
        trunk.append(tube(curve([knee - V(0, .04, 0), knee + o * .38 + V(0, -h * .06, 0), c + o * (.72 + .2 * rng.random()) - V(0, .25, 0)], 5), np.linspace(.085, .045, 11)))
    weed = []
    for i in range(7):
        a = i * 2.4 + seed
        s = c + (top - c) * (.62 + .055 * i)
        o = V(np.cos(a), 0, np.sin(a) * .6)
        L = h * (.42 - .03 * i)
        b = curve([s, s + o * L * .55 + V(0, L * .30, 0), s + o * L + V(0, L * .08, 0), s + o * L * 1.15 - V(0, L * .25, 0)], 5)
        trunk.append(tube(b, np.linspace(.055, .014, len(b))))
        for k in (6, 10, 13):
            e = b[k]
            D = h * (.18 + .24 * rng.random())
            weed.append(tube([e, e - V(.02, D * .5, 0), e - V(-.02, D, .02)], [.022, .036, .008]))
    return blend(.05, *trunk), union(*weed)


def haze(P):
    bark = mats.wood('#4d5044', grime=.8)
    moss = mats.fur('#46563a', '#8c9a62')
    lamp = mats.glow('#d9f0a0', .75)
    cap = mats.wax('#a7a783')
    for i, (x, z, h, l) in enumerate([(-7.2, -4.2, 4.6, .10), (6.6, -4.8, 5.2, -.10), (-9.4, -8.0, 6.4, .06), (9.6, -8.6, 6.0, -.05), (8.4, .4, 3.2, -.14), (-3.9, -13.5, 6.6, .02), (4.6, -14, 7.0, .03)]):
        t, w = tree((x, 0, z), h, i + 1, l)
        P(f'tree {i}', (x + l * h * .5, h * .55, z), (h * .52 + .4, h * .62 + .4, h * .36 + .6), [(t, bark), (w, moss)], 1000 if i < 5 else 600, .034 if i < 5 else .05, .4 if i < 5 else .2)
    for i, (x, z, s) in enumerate([(-5.4, -2.9, 1.0), (-5.9, 2.6, .7), (5.2, -3.1, .85), (6.4, 2.4, .8), (-3.4, -5.0, .9), (3.5, -5.3, .7), (-7.4, 1.0, 1.1)]):
        stems, caps, lights = [], [], []
        for k in range(5):
            a = k * 2.4 + i
            r = .22 * s * np.sqrt(k)
            h = s * (.62 - .10 * k)
            b = V(x + np.cos(a) * r, -.05, z + np.sin(a) * r)
            t = b + V(np.cos(a) * .06, h, np.sin(a) * .06)
            stems.append(tube(curve([b, (b + t) / 2 + V(.03, 0, .02), t], 4), .022 * s))
            caps.append(lathe(t - V(0, .02, 0), (0, 1, 0), [(0, .15 * s), (.035 * s, .155 * s), (.09 * s, .10 * s), (.12 * s, .02)]))
            lights.append(lathe(t - V(0, .045, 0), (0, 1, 0), [(0, .07 * s), (.03 * s, .135 * s)]))
        P(f'fungus {i}', (x, .32 * s, z), .75 * s + .1, [(union(*stems, *caps), cap), (union(*lights), lamp)], 520, .014, .7)
    mud = mats.bone('#4b4c40', '#1c1e19', cracks=.3)
    P.rocks([(x, y - .05, z, r) for x, y, z, r in SPREAD], mud, .4)
    # A punt that did not get where it was going.
    c = V(6.6, .10, -1.9)
    hull = cut(move(stretch(ball((0, 0, 0), 1), (1.25, .42, .42)), (0, .18, 0)), move(stretch(ball((0, 0, 0), 1), (1.18, .40, .36)), (0, .24, 0)), box((0, .72, 0), (2, .5, 1)))
    P('punt', c, (1.6, .8, 1.2), [(move(union(hull, limb((.3, .1, .1), (.9, 1.0, .6), .022, .018)), c, rot(16, 35, -9)), mats.wood('#4a4234', axis=0, planks=.13))], 520, .020, .5)
    # The gate is slowly being taken back.
    vines = [tube(curve([(x, y, GZ + .25), (x + .1, y - L * .5, GZ + .32), (x - .05, y - L, GZ + .28)], 5), [.035] * 5 + [.05] * 5 + [.012]) for x, y, L in ((-2.9, 5.7, 1.9), (-2.2, 5.75, 1.1), (-1.3, 5.85, .9), (.3, 5.9, .75), (1.2, 5.95, 1.2), (2.2, 6.0, 1.6), (2.9, 6.0, 2.3), (-3.3, 4.5, 1.5), (3.1, 4.8, 1.7))]
    P('gate weed', (0, 4.7, GZ + .3), (3.9, 1.9, .5), [(union(*vines), moss)], 700, .026, .4)


def haze_far(P):
    """Things that drift. They may be asleep."""
    bell = mats.wax('#8f9c86')
    lit = mats.glow('#cfe8a8', .55)
    for i, (c, s) in enumerate((((-13, 10.5, -40), 4.6), ((14, 8.5, -46), 3.6), ((3.5, 13.5, -58), 5.2))):
        c = V(c)
        dome = cut(egg(c, (s, s * .72, s)), egg(c - V(0, s * .22, 0), (s * .88, s * .66, s * .88)), k=.2)
        dome = bump(dome, lambda p, c=c, s=s: .05 * s * np.cos(np.arctan2(p[:, 0] - c[0], p[:, 2] - c[2]) * 9))
        arms, lights = [], []
        for k in range(11):
            a = k / 11 * TAU
            o = V(np.cos(a), 0, np.sin(a)) * s * (.72 if k % 2 else .35)
            L = s * (1.5 + .7 * np.sin(k * 2.3))
            pts = curve([c + o - V(0, s * .1, 0), c + o * 1.15 - V(0, L * .4, 0), c + o * .8 - V(s * .1, L * .75, 0), c + o - V(s * .22, L, 0)], 5)
            arms.append(tube(pts, np.linspace(.085, .018, len(pts)) * s * .8))
        for k in range(7):
            a = k * 2.4
            lights.append(ball(c + V(np.cos(a) * s * .4, -s * .02, np.sin(a) * s * .4), s * .11))
        P(f'float{i}', c - V(0, s * .55, 0), (s * 1.35, s * 1.8, s * 1.35), [(union(dome, *arms), bell), (union(*lights), lit)], 1300, s * .055, .05)


# ---- Heavy Air: nothing thrown here goes far -------------------------------------------------------

def heavy(P):
    stone = mats.bone('#4a5060', '#14161e', cracks=2.2)
    P.rocks([(x, 0, z, r * 1.25) for x, y, z, r in SPREAD], stone, .26)
    wood, iron = mats.wood('#3a2d26'), mats.steel('#4a4a50', rust=.6)
    # Trees bowed until their crowns touch the ground.
    for i, (x, z, h, s) in enumerate([(-7.8, -3.6, 2.5, 1), (7.9, -3.9, 2.8, -1), (-4.6, -6.6, 2.1, 1), (8.2, 1.4, 1.7, -1)]):
        c = curve([(x, -.2, z), (x + s * .1, h * .6, z), (x + s * h * .45, h * .92, z + .1), (x + s * h * .95, h * .5, z + .2), (x + s * h * 1.12, .05, z + .25)], 6)
        twigs = []
        for k in range(9, len(c) - 1, 2):
            b = c[k]
            for t in (-1, 1):
                twigs.append(tube(curve([b, b + V(s * .15, -.05, t * .28), b + V(s * .2, -max(.1, b[1] * .8), t * .4)], 4), np.linspace(.028, .007, 9)))
        P(f'tree {i}', (x + s * h * .55, h * .45, z + .1), (h * .75 + .3, h * .6 + .3, .8), [(blend(.02, tube(c, np.linspace(.15, .03, len(c))), *twigs), wood)], 620, .026, .5)
    # Arrows and stones that came straight down.
    k = 0
    for cx, cz in ((-5.6, -2.4), (5.3, -2.7), (-5.0, 2.7), (5.5, 2.3), (-2.6, -5.0), (2.4, -5.3)):
        shafts, vanes = [], []
        for j in range(5):
            a = j * 2.4 + k
            b = V(cx + np.cos(a) * .22 * np.sqrt(j), 0, cz + np.sin(a) * .22 * np.sqrt(j))
            d = unit(V(np.sin(a) * .10, 1, np.cos(a) * .10))
            shafts.append(limb(b - d * .1, b + d * .52, .0105, .0105))
            vanes += [box(b + d * .46, (.028, .06, .004), .002, frame(d, z)) for z in ((0, 0, 1), (1, 0, 0))]
        P(f'arrows {k}', (cx, .27, cz), .62, [(union(*shafts), mats.wood('#6a5236')), (union(*vanes), mats.parchment(3))], 300, .0095, .7)
        k += 1
    # Shields and helmets, pressed flat.
    for i, (x, z, a) in enumerate([(-6.4, -1.4, 6), (6.3, -1.3, -8), (-3.7, 3.3, 4), (3.6, 3.3, -5)]):
        d = move(union(lathe((0, 0, 0), (0, 1, 0), [(0, .42), (.02, .42), (.05, .28), (.055, .1)]), ring((0, .015, 0), (0, 1, 0), .42, .022), lathe((0, .04, 0), (0, 1, 0), [(0, .13), (.03, .10), (.045, .02)])), (x, .02, z), rot(a, a * 9, a))
        P(f'shield {i}', (x, .04, z), (.55, .22, .55), [(bump(d, lambda p: .014 * noise(p, .16, 3)), iron)], 260, .013, .7)
    # Props under the gate's crossbeam: it has started to sag.
    props = [limb((s * 2.2, -.1, GZ + 1.1), (s * 1.5, 5.6, GZ + .1), .14, .11) for s in (-1, 1)]
    P('gate props', (0, 2.8, GZ + .6), (3.0, 3.4, 1.0), [(union(*props), wood), (union(*[chain([(s * 2.9, 5.7, GZ), (s * 3.0, 3.3, GZ + .2), (s * 2.95, 1.2, GZ + .25)], .17, .03) for s in (-1, 1)], *[rock((s * 2.95, .85, GZ + .25), .5, 5 + s, .9) for s in (-1, 1)]), iron)], 1200, .024, .4)


def heavy_far(P):
    """A mountain, the wrong way up, on chains. The chains are holding it down."""
    stone = mats.bone('#3d4352', '#12141c', cracks=1.3)
    C = V(-1, 21, -52)

    def hill(p):
        q = p - C
        a = np.arctan2(q[:, 0], q[:, 2])
        r = np.sqrt((q[:, 0] / 1.5) ** 2 + q[:, 2] ** 2)
        t = np.clip((q[:, 1] + 13.5) / 13.5, 0, 1.3)
        R = 16 * t ** .82 * (1 + .16 * np.sin(a * 5 + q[:, 1] * .12) + .10 * np.sin(a * 11 + 1))
        d = np.maximum((r - R) * .55, q[:, 1] - 4)
        return d + 1.1 * fbm(p, (3.2, 6.5, 3.2), 4, 6)
    P('float0 mountain', C - V(0, 4, 0), (26, 12, 18), [(hill, stone)], 3200, .55, .02)
    lit = mats.glow('#9fb6ff', .7)
    windows = [ball(C + V(x, y, z), .32) for x, y, z in ((-6, -6.5, 8.2), (-3, -8.5, 6.6), (3, -6, 9.2), (8, -4, 9.6), (.5, -10, 4.8), (-10, -3.5, 9.4), (12, -2.5, 8.8), (5, -8.7, 6.3))]
    P('float0 windows', C - V(0, 5, -7), (14, 7, 5), [(union(*windows), lit)], 260, .16, .04)
    iron = mats.steel('#3c3f47', rust=.7)
    for i, (a, b) in enumerate((((-13, 16.5, -48), (-19, -2, -40)), ((12, 16.5, -48), (18, -2, -41)), ((-3, 9.0, -47), (-6.5, -2, -36)), ((3.5, 9.5, -47), (8, -2, -37)))):
        a, b = V(a), V(b)
        P(f'chain {i}', (a + b) / 2, np.abs(b - a) / 2 + 1.2, [(chain([a, (a + b) / 2 + V(0, -.6, 0), b], 2.3, .27), iron)], 900, .16, .06)


# ---- Corrosion: armor does not last here ------------------------------------------------------------

def eaten(f, scale, amount, seed):
    """Holes with thin edges, as if something had licked it."""
    return lambda p: np.maximum(f(p), (fbm(p, scale, 3, seed) - amount) * scale * .8)


def corrosion(P):
    crust = mats.bone('#6d6a3a', '#1f2415', cracks=.5)
    rust = mats.steel('#6b5a48', rust=1.0, dents=3, rough=.6)
    slime = mats.glow('#b6ff3a', .7, facets=False)

    def spire(c, h, seed):
        c = V(c)
        out = []
        for i in range(5):
            a = i * 2.4 + seed
            r = .30 * np.sqrt(i) * h ** .5
            k = h * (1 - .17 * i)
            b = c + V(np.cos(a) * r, -.2, np.sin(a) * r)
            out.append(tube(curve([b, b + V(.06 * np.sin(a), k * .5, 0), b + V(.10 * np.cos(a * 2), k, .05)], 5), np.linspace(.26, .03, 11) * h ** .35))
        f = blend(.14, *out)
        return cut(bump(f, lambda p: .045 * np.sin(p[:, 1] * 11 + 3 * noise(p, .5, seed)) + .03 * noise(p, .10, seed)), *[ball(c + V(np.cos(j * 2.1 + seed) * .22, h * (.2 + .15 * j), .20 + .1 * np.sin(j)), .10 + .03 * (j % 3)) for j in range(4)], k=.05)
    for i, (x, z, h) in enumerate([(-7.0, -3.4, 2.4), (7.3, -3.6, 2.9), (-8.8, -6.2, 3.8), (9.0, -6.6, 3.4), (-7.3, 2.0, .9), (7.2, 2.5, .8), (4.4, -6.8, 1.6), (-4.2, -6.9, 1.9)]):
        P(f'spire {i}', (x, h * .5, z), (.62 * h ** .5 + .45, h * .56 + .3, .62 * h ** .5 + .45), [(spire((x, 0, z), h, i), crust)], 620, .034, .4)
    # Plate armor and ships' hulls, not much left of either.
    for i, (x, z, w, h, y, t) in enumerate([(-5.6, -2.6, .55, 1.5, 25, 14), (5.4, -3.0, .65, 1.8, -20, -16), (-3.3, -5.6, .5, 1.3, 8, 10), (6.6, .9, .45, 1.1, -50, 24), (-6.6, -.6, .4, .9, 60, -20)]):
        plate = eaten(box((0, h * .5 - .15, 0), (w, h * .5, .035), .02), .26, .22, i + 4)
        P(f'plate {i}', (x, h * .5, z), (w + .5, h * .62 + .2, w + .4), [(move(union(plate, *[eaten(box((s * w * .8, h * .5 - .15, .04), (.05, h * .5, .05), .02), .4, .32, i) for s in (-1, 1)]), (x, 0, z), rot(t, y, t * .5)), rust)], 420, .020, .5)
    for i, (x, z, s) in enumerate([(-4.8, 2.9, 1.5), (4.4, 2.9, 1.4), (-4.6, -3.2, 1.6), (4.9, -2.1, 1.3)]):
        helm = cut(egg((0, .10, 0), (.115, .15, .13)), egg((0, .08, 0), (.10, .135, .115)), box((0, .10, .12), (.075, .012, .1)), box((0, -.1, 0), (.3, .09, .3)))
        P(f'helm {i}', (x, .1, z), .38, [(move(eaten(helm, .11, .26, i), (x, .02, z), rot(-24, i * 70, 30), s), rust)], 240, .0105, .8)
    pools = [(-5.9, 1.0, .5), (5.9, -.6, .55), (-3.6, -4.2, .5), (3.4, -4.4, .6), (-8.0, -1.8, .7), (8.2, -1.0, .7), (1.2, -6.2, .6)]
    for i, (x, z, r) in enumerate(pools):
        lip = bump(ring((x, .0, z), (0, 1, 0), r, .075, .8), lambda p, i=i: .05 * noise(p, .25, i))
        blobs = [ball((x + np.cos(k * 2.4) * r * .5, .0, z + np.sin(k * 2.4) * r * .5), .05 + .03 * (k % 3)) for k in range(5)]
        P(f'pool {i}', (x, 0, z), (r + .25, .2, r + .25), [(lip, crust), (union(cyl((x, -.05, z), (x, .022, z), r), *blobs), slime)], 300, .020, .5)
    drips = [limb((x, y, GZ + .24), (x, y - L, GZ + .24), .035, .012) for x, y, L in ((-2.6, 5.7, .7), (-1.4, 5.75, .4), (.1, 5.8, .55), (1.5, 5.8, .8), (2.7, 5.9, .5), (-2.0, 3.0, .5), (2.1, 2.7, .6))]
    P('gate drips', (0, 4.2, GZ + .24), (3.2, 2.4, .2), [(union(*drips), slime)], 260, .017, .5)


def corrosion_far(P):
    """The helmet of something that thought armor would help."""
    rust = mats.steel('#5a4c40', rust=1.0, dents=1, rough=.65)
    C = V(-13, 3.5, -46)
    out = blend(.6, egg((0, 3, 0), (7.2, 9.0, 8.2)), box((0, -4, 1), (6.4, 5, 6.6), 2.5))
    inner = blend(.6, egg((0, 3, 0), (6.4, 8.2, 7.4)), box((0, -5, 1), (5.6, 5.5, 5.8), 2.2))
    slits = [box((s * 2.9, 1.9, 8), (2.3, .62, 4), .3, rot(0, 0, s * 9)) for s in (-1, 1)] + [box((x, -3.6, 8), (.28, 1.9, 4), .2) for x in (-2.1, -.7, .7, 2.1)]
    crest = both(ring((0, 2, -.6), (1, 0, 0), 9.4, 1.0), half((0, -1, 0), -3))
    nose = limb((0, 4.5, 8.0), (0, -1.0, 9.0), .55, .8)
    helm = eaten(union(cut(out, inner, *slits, k=.3), crest, nose), 4.2, .30, 9)
    P('helm', C, (13, 15, 13), [(move(helm, C, rot(-12, 32, 14)), rust)], 3400, .36, .024)
    # Its sword, further off. The point went first.
    S = V(17, 5, -54)
    blade = eaten(union(box((0, 0, 0), (1.5, 13, .4), .2), box((0, 11.5, 0), (5, .7, .8), .4), limb((0, 12, 0), (0, 17, 0), .7, .6), ball((0, 17.8, 0), 1.3)), 3.6, .30, 3)
    P('sword', S, (9, 19, 9), [(move(blade, S, rot(8, 20, 17)), rust)], 1200, .30, .024)
    P('eyes', C + V(3, 3, 5), (7, 5, 6), [(union(*[ball(C + rot(-12, 32, 14) @ V(s * 2.7, 1.8, 5.2), 1.0) for s in (-1, 1)]), mats.glow('#b6ff3a', .8, facets=False))], 160, .25, .03)


# ---- Quakes: the ground has not finished ------------------------------------------------------------

def column(c, r, h, seed, R=I3):
    """A six-sided basalt column with a broken top."""
    c = V(c)
    ns = [V(np.cos(a), 0, np.sin(a)) for a in np.linspace(0, np.pi, 3, endpoint=False) + seed]
    top = unit(V(.25 * np.sin(seed * 3), 1, .25 * np.cos(seed * 5)))

    def f(p):
        q = (p - c) @ R
        d = np.maximum.reduce([np.abs(q @ n) - r for n in ns])
        d = np.maximum(d, np.maximum(q @ top - h, -q[:, 1] - .4))
        return d + .012 * np.cos(q[:, 1] * 7 + seed * 9) - .01
    return f


def quakes(P):
    basalt = mats.bone('#4a4046', '#161015', cracks=.9)
    hot = mats.glow('#ff5a1c', .8)
    for i, (x, z, s, tx, tz) in enumerate([(-7.2, -3.4, 1.0, 6, 16), (7.4, -3.7, 1.15, 4, -18), (-9.2, -6.6, 1.7, 0, 9), (9.4, -7.0, 1.6, 3, -10), (-7.7, 1.8, .55, 10, 22), (7.4, 2.4, .5, -8, -24), (-4.0, -6.7, .75, 12, -14), (4.3, -7.0, .8, 8, 15)]):
        R = rot(tx, 0, tz)
        cols = []
        for k in range(9):
            a = k * 2.4
            r = .36 * s * np.sqrt(k)
            cols.append(column(V(x, 0, z) + V(np.cos(a) * r, 0, np.sin(a) * r), .185 * s, s * (2.3 - .24 * k + .35 * np.sin(k * 5 + i)), .4, R))
        P(f'columns {i}', (x, s * 1.1, z), (1.75 * s, 1.55 * s, 1.6 * s), [(union(*cols), basalt)], 700, .036 * s ** .5, .4)
    # Ground that has been let go of.
    for i, (x, y, z, r) in enumerate([(-5.2, 2.7, -5.6, .55), (5.6, 3.3, -5.9, .7), (-7.4, 3.9, -7.2, .8), (3.3, 5.6, -8.8, .5), (-2.8, 6.3, -9.6, .6), (7.8, 2.2, -2.4, .34), (-6.6, 1.9, -1.4, .26)]):
        f = rock((x, y, z), r, i + 2, .55)
        P(f'float{i} rock', (x, y, z), r * 1.4 + .1, [(f, basalt), (cut(ball((x, y - r * .35, z), r * .40), half((0, -1, 0), -(y - r * .30))), hot)], 260, .036, .4)
    P.rocks(SPREAD, basalt, .7)
    # Slabs heaved up at the edges of the fight.
    for i, (x, z, a, b) in enumerate([(-5.5, -3.1, 24, 14), (5.3, -3.4, -26, 12), (-6.4, 3.0, 18, -16), (6.2, 3.1, -20, -14)]):
        P(f'slab {i}', (x, .15, z), (1.3, .8, 1.1), [(bump(box((x, .1, z), (.85, .11, .6), .03, rot(b, i * 40, a)), lambda p, i=i: .05 * noise(p, .3, i)), basalt)], 260, .030, .4)
    P('gate shims', (0, .3, GZ + .4), (4.4, .9, 1.2), [(union(*[column((s * (3.1 + .35 * k), -.2, GZ + .3 + .3 * (k % 2)), .2, .55 + .2 * k, k + s) for s in (-1, 1) for k in range(3)]), basalt)], 420, .034, .4)


def quakes_far(P):
    """What is moving under there."""
    hide = mats.hide('#4a3a3e', '#1b1216', plate='#75605a', size=1.6)
    fang = mats.bone('#8f7c66', '#3a241c', cracks=.6)

    def worm(name, pts, r0, r1, tris):
        c = curve(pts, 16)
        rr = np.interp(np.linspace(0, 1, len(c)), [0, .5, 1], [r0, max(r0, r1), r1])
        rings = [ring(c[k], c[k + 1] - c[k], rr[k] * .94, rr[k] * .20, 1.5) for k in range(1, len(c) - 1, 3)]
        spines = [limb(c[k] + V(0, rr[k] * .8, 0), c[k] + unit(V(0, 1, .0) - .55 * unit(c[k + 1] - c[k])) * rr[k] * 1.85, rr[k] * .20, .05) for k in range(3, len(c) - 3, 4)]
        lo, hi = c.min(0) - r0 * 2, c.max(0) + r0 * 2
        P(name, (lo + hi) / 2, (hi - lo) / 2, [(union(tube(c, rr), *rings), hide), (union(*spines), fang)], tris, .40, .024)
        return c, rr
    worm('coil', [(-31, -4, -52), (-25, 8, -51), (-15, 13.5, -50), (-6, 8.5, -48), (-2, -4, -47)], 2.6, 2.2, 1900)
    c, rr = worm('neck', [(11, -5, -50), (12.5, 5, -49), (17, 11.5, -46), (15.5, 14.6, -40.5)], 2.5, 2.1, 1500)
    e, d = c[-1], unit(c[-1] - c[-3])
    fr = frame(d)
    R = 2.5
    maw = cut(lathe(e - d * .8, d, [(0, 2.0), (1.4, R), (2.6, R * 1.08), (3.0, R * .95)]), lathe(e - d * .1, d, [(0, .2), (1.2, R * .62), (2.4, R * .84), (3.2, R * .9)]))
    teeth = [limb(e + d * (2.0 - .7 * k) + fr @ V(np.cos(a) * R * (.92 - .18 * k), 0, np.sin(a) * R * (.92 - .18 * k)), e + d * (2.9 - .5 * k) + fr @ V(np.cos(a) * R * .42, 0, np.sin(a) * R * .42), .24, .03) for k in (0, 1) for a in np.linspace(.2 * k, TAU + .2 * k, 11 - 2 * k, endpoint=False)]
    P('maw', e + d * 1.1, 4.2, [(maw, hide), (union(*teeth), fang), (lathe(e + d * .1, d, [(0, .2), (.25, R * .5)]), mats.glow('#ff5a1c', .9, facets=False))], 1500, .17, .05)


# ---- No rule at all: the threshold --------------------------------------------------------------------

def wilds(P):
    stone = mats.bone('#5d6470', '#1b1c26', cracks=1.0)
    lit = mats.glow('#8fd0ff', .6)
    for i, (x, z, h, a) in enumerate([(-7.0, -3.5, 2.7, 6), (-5.4, -5.6, 3.4, -4), (7.1, -3.7, 3.0, -8), (5.4, -6.0, 3.8, 5), (-9.0, -7.4, 4.6, 3), (9.2, -7.6, 4.4, -5), (-7.8, 1.9, 1.2, 12), (7.6, 2.3, 1.0, -14)]):
        w = .30 + .08 * h
        R = rot(a * .4, i * 23, a)
        slab = bump(blend(.1, box((0, h * .45, 0), (w, h * .55, w * .45), .07), box((0, h * .95, 0), (w * .7, h * .12, w * .38), .06, rot(0, 0, 9))), lambda p, i=i: .05 * noise(p, .5, i) + .02 * noise(p, .12, i))
        # Everyone who has passed through has cut a line.
        marks = [box((0, h * (.35 + .11 * k), w * .47), (w * (.55 - .1 * (k % 3)), .022, .05), .01, rot(0, 0, 14 * (-1) ** k)) for k in range(5)] + [ring((0, h * .82, w * .44), (0, 0, 1), w * .33, .024)]
        P(f'stone {i}', (x, h * .52, z), (w * 1.5 + .2 + h * .1, h * .64 + .2, w * 1.5 + .2), [(move(cut(slab, *marks), (x, 0, z), R), stone), (move(union(*[grow(both(m, box((0, h * .6, w * .40), (w, h * .5, .035))), -.006) for m in marks]), (x, 0, z), R), lit)], 640, .024, .45)
    grass = mats.fur('#3b4a52', '#8aa0a4')
    k = 0
    for x, z in ((-5.3, -2.7), (-6.3, .6), (-4.6, 3.1), (5.2, -2.9), (6.4, .3), (4.4, 3.1), (-3.0, -4.8), (3.1, -5.1), (-7.6, -1.8), (7.9, -1.5), (0.8, -5.6), (-1.3, 3.8)):
        blades = []
        for j in range(15):
            a = j * 2.4 + k
            r = .06 * np.sqrt(j)
            b = V(x + np.cos(a) * r, -.03, z + np.sin(a) * r)
            h = .50 - .05 * np.sqrt(j) + .12 * np.sin(j * 7 + k)
            blades.append(tube([b, b + V(np.cos(a) * .07, h * .6, np.sin(a) * .07), b + V(np.cos(a) * .24, h, np.sin(a) * .24)], [.017, .013, .003]))
        P(f'grass {k}', (x, .25, z), .60, [(union(*blades), grass)], 210, .0125, .6)
        k += 1
    P.rocks(SPREAD, stone, .6)
    from cast.skeleton import long_bone
    for i, (x, z) in enumerate(((-3.8, 3.3), (4.7, -2.4))):
        P(f'bone {i}', (x, .04, z), .36, [(long_bone(V(x - .2, .03, z), V(x + .2, .04, z + .07), .021), mats.bone())], 90, .011, .6)


def wilds_far(P):
    """Two hands, and between them something left ajar."""
    stone = mats.bone('#4c5361', '#181a24', cracks=.6)
    for s, x, yaw, t in ((1, -15, 24, 10), (-1, 15.5, -20, -8)):
        C = V(x, -1, -46)
        R = rot(-6, yaw, t)
        palm = blend(1.2, limb((0, -4, 0), (0, 4, 0), 2.6, 2.7), egg((0, 7, 0), (4.0, 4.0, 1.7)))
        fing = []
        for i in range(4):
            fx = (i - 1.5) * 1.95
            L = (6.0, 7.4, 7.0, 5.2)[i if s > 0 else 3 - i]
            b = V(fx, 9.4 - .18 * fx * fx, 0)
            pts = [b, b + V(fx * .10, L * .45, .5), b + V(fx * .12, L * .80, 1.7), b + V(fx * .08, L * .98, 3.4)]
            fing.append(blend(.35, tube(pts, [1.02, .94, .84, .58]), *[ball(q, r) for q, r in zip(pts[1:3], (1.12, 1.0))]))
        tx = s * 3.6
        fing.append(tube([(tx * .8, 5.4, 0), (tx * 1.5, 7.6, .9), (tx * 1.62, 10.2, 2.0)], [1.2, 1.0, .68], .4))
        hand = bump(blend(.7, palm, *fing), lambda p, s=s: .20 * noise(p, 1.6, 3 + s) + .10 * np.sin(p[:, 1] * 2.2 + 2 * noise(p, 2, 5)))
        P(f'hand {s}', C + V(0, 7, 0), (12, 13, 10), [(move(hand, C, R), stone)], 1900, .34, .024)


import cast.decay as _decay
LANDS = dict(momentum=(momentum, momentum_far), haze=(haze, haze_far), heavyAir=(heavy, heavy_far), corrosion=(corrosion, corrosion_far), quakes=(quakes, quakes_far), wilds=(wilds, wilds_far))


def get(name):
    return _decay if name == 'decay' else Land(*LANDS[name])
