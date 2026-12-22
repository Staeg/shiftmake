"""The company's gate: a broken iron ring hoisted between lashed timbers, chained down so it can't wander off."""
import numpy as np

import mats
from kit import *


class Still:
    """Scenery has no skeleton."""
    mirror_index = np.zeros(1, int)

    def weights(self, bind, p):
        n = len(p)
        w = np.zeros((n, 4), F)
        w[:, 0] = 1
        return np.zeros((n, 4), int), w

    def describe(self):
        return dict(self.meta)

    def __init__(self, **meta):
        self.meta = meta


C = V(0, 2.55, 0)
RIG = Still(center=[0, 2.55, 0], radius=1.72)
BOX = ((-4, -.6, -2), (4, 6.2, 2))


def parts():
    P = []
    wood = mats.wood('#3b2b20')
    iron = mats.steel('#4d4a4a', rust=.65, dents=2.2, rough=.5)
    part = lambda name, layers, tris, res, uv=.5: P.append(Part(name, layers, 'hips', tris, res, uv=uv, box=BOX, cull=False))

    # Timbers: three leaning legs a side, and a crossbeam that has been replaced more than once
    def beam(a, b, w, seed):
        a, b = V(a), V(b)
        fr = frame(b - a)
        L = float(np.linalg.norm(b - a))
        f = box((a + b) / 2, (w, L / 2, w * .9), .025, fr)
        return bump(f, lambda p: .022 * noise(p, (.10, .5, .10), seed) - .012)
    legs = [beam((-2.75, -.3, .35), (-1.95, 4.95, .05), .155, 1), beam((-3.3, -.3, -.65), (-1.95, 3.7, -.05), .115, 2), beam((2.65, -.3, .30), (2.05, 5.25, .0), .165, 3), beam((3.45, -.3, -.55), (2.10, 4.1, -.05), .12, 4),
            beam((-2.9, 4.62, .12), (2.95, 4.95, -.08), .135, 5), beam((-2.55, .95, .2), (-1.5, .55, .25), .08, 6), beam((2.6, 1.15, .15), (1.5, .60, .22), .08, 7), beam((-1.9, 4.1, .1), (-.9, 4.70, .05), .08, 8), beam((2.0, 4.2, .05), (1.05, 4.80, .0), .08, 9)]
    part('timbers', [(union(*legs), wood)], 1700, .030, .45)
    lash = []
    for c, ax, r in (((-2.02, 4.68, .06), (.15, 1, 0), .235), ((2.09, 4.90, .0), (-.1, 1, 0), .245), ((-2.02, 3.55, .02), (.1, 1, .1), .235), ((2.14, 3.95, .0), (-.1, 1, .1), .245), ((-2.42, 1.95, .2), (.15, 1, 0), .205), ((2.42, 2.2, .15), (-.1, 1, 0), .215)):
        n = unit(ax)
        lash += [ring(V(*c) + n * (i - 1.5) * .062, n + V(.10 * (-1) ** i, 0, .12), r + .012 * np.sin(i * 2.1), .034) for i in range(4)]
    part('lashings', [(bump(union(*lash), lambda p: .006 * np.sin((p[:, 0] + p[:, 1] + p[:, 2]) * 130)), mats.cloth('#5b4b36', weave=.012))], 1900, .017, .5)

    # The ring: riveted segments, some missing, none quite matching
    def seg(a0, a1, r, w, t, tilt):
        def f(p):
            q = (p - C) @ rot(tilt, tilt * .6, 0)
            x, y, z = q[:, 0], q[:, 1], q[:, 2]
            rad = np.sqrt(x * x + y * y)
            mid, halfw = np.radians((a0 + a1) / 2), np.radians((a1 - a0) / 2)
            a = np.arctan2(x, y) - mid
            a = np.abs(np.arctan2(np.sin(a), np.cos(a)))
            d = np.maximum(np.maximum(np.abs(rad - r) - w, np.abs(z) - t), (a - halfw) * rad * .9)
            flange = np.maximum(np.maximum(np.abs(rad - r) - w - .035, np.abs(np.abs(z) - t * .72) - .022), (a - halfw) * rad * .9)
            return np.minimum(d, flange) - .008
        return f
    spans = [(8, 62, 1.86, 2), (66, 118, 1.90, -3), (122, 170, 1.84, 4), (182, 228, 1.90, -2), (240, 292, 1.85, 3), (300, 352, 1.89, -4)]
    segs = [seg(a, b, r, .105, .125, t) for a, b, r, t in spans]
    joints = [box(C + V(np.sin(a) * 1.87, np.cos(a) * 1.87, 0), (.16, .10, .165), .02, rot(0, 0, -np.degrees(a))) for a in np.radians([5, 64, 120, 176, 234, 296])]
    riv = [C + V(np.sin(a) * r, np.cos(a) * r, z) for a in np.radians(np.arange(12, 352, 11.5)) for r in (1.87,) for z in (.150,)]
    part('ring', [(union(*segs), mats.steel('#57524f', rust=.5, dents=2.4, engrave=lambda q: ((np.abs(np.sin(np.arctan2(q[:, 0], q[:, 1] - 2.55) * 34)) < .30) & (np.abs(np.sqrt(q[:, 0] ** 2 + (q[:, 1] - 2.55) ** 2) - 1.87) < .055) & (noise(q, .07, 8) > -.2)) * 1.0)), (union(*joints), iron), (rivets(riv, .026), mats.brass())], 3200, .018, .85)
    # Teeth that bite into the opening, and shards that keep it open
    teeth = [tube(curve([C + V(np.sin(a) * 1.80, np.cos(a) * 1.80, .02), C + V(np.sin(a + .04) * 1.62, np.cos(a + .04) * 1.62, .10), C + V(np.sin(a + .10) * 1.42, np.cos(a + .10) * 1.42, .05)], 4), np.linspace(.055, .008, 9)) for a in np.radians([22, 48, 84, 104, 140, 160, 200, 218, 256, 276, 318, 338])]
    part('teeth', [(union(*teeth), mats.bone('#8d7d5b', cracks=1.4))], 1000, .016, .6)
    cages, shards = zip(*[tether(C + V(np.sin(a) * 2.06, np.cos(a) * 2.06, .10), 2.5, axis=V(np.sin(a), np.cos(a), 0), z_hint=(0, 0, 1)) for a in np.radians([34, 92, 146, 205, 268, 326])])
    part('anchors', [(union(*cages), iron), (union(*shards), mats.glow('#ff9a3c'))], 2300, .0125, .6)

    # Chains to the beams and the ground, a winch, and stone counterweights
    links = [chain([C + V(-1.35, 1.35, 0), (-1.6, 4.35, .05), (-1.85, 4.72, .05)], .15, .024), chain([C + V(1.35, 1.35, 0), (1.55, 4.5, .02), (1.9, 4.95, .0)], .15, .024), chain([C + V(-1.80, -.4, 0), (-2.2, 1.75, .18), (-2.55, 1.9, .3)], .15, .024), chain([C + V(1.80, -.55, 0), (2.15, 1.65, .1), (2.5, 1.75, .25)], .15, .024),
             chain([(-1.35, .98, .1), (-1.7, .45, .6), (-2.0, -.05, 1.0)], .15, .024), chain([(1.35, .98, .1), (1.75, .5, .6), (2.1, -.05, 1.0)], .15, .024), chain([(1.3, 4.85, .15), (1.32, 4.1, .24), (1.3, 3.55, .24)], .15, .022)]
    part('chains', [(union(*links), iron)], 3400, .0145, .4)
    wx = V(2.30, 1.30, .34)
    winch = union(cyl(wx - V(.30, 0, 0), wx + V(.30, 0, 0), .13, .02), *[ring(wx + V(s * .30, 0, 0), (1, 0, 0), .33, .032) for s in (-1, 1)], *[limb(wx + V(s * .30, -.33 * np.cos(a), -.33 * np.sin(a)), wx + V(s * .30, .33 * np.cos(a), .33 * np.sin(a)), .026, .026) for s in (-1, 1) for a in (0, 1.05, 2.1)])
    part('winch', [(winch, wood), (union(*[ring(wx + V(x, 0, 0), (1, 0, .1), .155, .024) for x in np.linspace(-.22, .22, 8)]), iron)], 1100, .017, .5)
    wt = V(1.3, 3.30, .24)
    part('weight', [(bump(box(wt, (.22, .27, .19), .05, rot(4, 20, 3)), lambda p: .035 * noise(p, .14, 4)), mats.bone('#4b4744', '#191717', cracks=1.6)), (union(strap([wt + V(0, .32, .0), wt + V(.0, .29, .215), wt + V(0, -.29, .215)], .04, .012)), iron)], 420, .018, .5)

    # Skulls nailed to the beam, and rags of old banners
    sk = [move(skull(1.55, horns=h), c, rot(10, y, z)) for h, c, y, z in ((.9, (-.05, 4.98, .20), 0, 3), (0, (-1.02, 4.86, .20), 14, -8), (0, (.92, 5.02, .14), -12, 6))]
    part('skulls', [(union(*sk), mats.bone('#a3936c', cracks=1.3))], 1700, .013, .75)
    rags = [move(sheet((-1.35, -.7, 0), (.0, .0, .0), (.22, .25, .27), thick=.018, folds=(.05, 11), rag=.55, holes=.6, seed=s), c, rot(0, y, 0)) for s, c, y in ((3, (-2.45, 4.55, .22), 10), (8, (2.62, 4.80, .16), -12))]
    part('banners', [(union(*rags), mats.cloth('#571713', weave=.011, grime=.9))], 700, .020, .5)
    # Feet of piled stone
    st = []
    for i in range(16):
        s = -1 if i % 2 else 1
        a = i * 2.4
        st.append(bump(egg((s * (2.85 + .45 * np.cos(a)), .10 + .10 * (i % 3), .55 * np.sin(a)), (.30 + .06 * (i % 4), .22, .27), rot(i * 31, i * 57, i * 13)), lambda p, i=i: .06 * noise(p, .22, i) + .018 * noise(p, .06, i)))
    part('cairns', [(union(*st), mats.bone('#46424a', '#17161a', cracks=1.8))], 900, .034, .4)
    return P
