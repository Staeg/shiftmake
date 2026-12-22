"""Decay: what lies about the plain. Rocks, bones and wreckage near the fight, and a dead titan behind it."""
import numpy as np

import mats
from cast.gate import Still
from kit import *

RIG = Still()


def rock(c, r, seed, squash=.7):
    c = V(c)
    cuts = [unit(V(np.sin(seed * 3.1 + i * 2.4), np.cos(seed * 1.7 + i * 1.9) * .7, np.cos(seed * 2.3 + i * 2.9))) for i in range(9)]

    def f(p):
        q = (p - c) / V(1, squash, 1)
        d = norm(q) - r
        for i, n in enumerate(cuts):
            d = np.maximum(d, q @ n - r * (.62 + .22 * np.abs(np.sin(seed + i * 1.3))))
        return (d + .05 * r * fbm(p, r * .5, 3, seed)) * .75
    return f


def parts():
    P = []
    stone = mats.bone('#4c4850', '#15141a', cracks=1.8)
    old = mats.bone('#8a7c60', '#2b2219', cracks=1.3)
    rust = mats.steel('#544f4d', rust=.85, dents=2, rough=.55)

    def each(name, items, tris, res, uv):
        """One part per object: (centre, reach, layers). A shared grid across the whole plain would be enormous."""
        for i, (c, r, layers) in enumerate(items):
            c = V(c)
            P.append(Part(f'{name} {i}', layers, 'hips', tris, res, uv=uv, box=(c - F(r), c + F(r)), cull=False))

    rocks = [(-6.9, .10, -2.6, .75), (-7.7, .15, -1.4, .55), (-6.1, .02, -3.5, .42), (7.2, .12, -2.9, .85), (6.3, .02, -3.7, .5), (8.1, .1, -1.5, .6), (-4.2, -.02, -4.3, .36), (4.6, -.02, -4.6, .42), (-7.6, .02, 2.5, .50), (7.7, .02, 2.7, .48), (-3.0, -.05, -5.2, .3), (3.3, -.05, -5.4, .33), (-2.3, -.03, 3.6, .16), (3.1, -.03, 3.5, .20), (5.9, -.02, 2.9, .17), (-5.3, -.02, 3.1, .22), (.7, -.03, 3.75, .11), (-5.0, -.03, -2.0, .15), (4.9, -.02, -1.9, .13)]
    each('rock', [((x, y, z), r * 1.3 + .1, [(rock((x, y, z), r, i + 1), stone)]) for i, (x, y, z, r) in enumerate(rocks) if r > .3], 190, .030, .42)
    each('stone', [((x, y, z), r * 1.3 + .1, [(rock((x, y, z), r, i + 1), stone)]) for i, (x, y, z, r) in enumerate(rocks) if r <= .3], 60, .016, .42)

    def ribs(c, yaw, n, h, lean, gap=.30):
        out = [tube(curve([(-gap * n / 2 - .3, .10, 0), (0, .16, .03), (gap * n / 2 + .3, .08, 0)], 6), .075, .02)]
        for i in range(n):
            x = (i - (n - 1) / 2) * gap
            k = np.sin((i + 1) / (n + 1) * 3.14) * .5 + .55
            for s in (-1, 1):
                if (i * 7 + (s > 0) * 3) % 5 == 0:
                    continue
                out.append(tube(curve([(x, .12, 0), (x + lean * .3, h * .45 * k, s * .38 * k), (x + lean, h * .85 * k, s * .42 * k), (x + lean * 1.6, h * k, s * .16 * k)], 5), np.linspace(.050, .016, 16)))
        return move(union(*out), c, rot(0, yaw, 0))
    each('ribcage', [((-5.5, .5, -3.4), 1.6, [(ribs((-5.5, -.05, -3.4), 24, 7, 1.25, .12), old)]), ((5.7, .2, 2.75), 1.0, [(ribs((5.7, -.05, 2.75), -160, 5, .55, .10, .18), old)])], 1100, .018, .55)
    sk = [((-5.1, .09, 2.75), 1.2, 60, -14), ((-4.85, .08, 3.05), 1.1, 160, 70), ((4.0, .10, -3.7), 1.25, -20, 8), ((6.6, .10, -2.2), 1.3, -50, 20), ((-3.6, .09, -3.9), 1.2, 30, -20), ((1.9, .07, 3.55), 1.0, -140, 80), ((-6.4, .52, -2.4), 1.2, 30, 4)]
    each('skull', [(c, .36, [(move(skull(s, jaw=i % 2 == 0), c, rot(-14, y, z)), old)]) for i, (c, s, y, z) in enumerate(sk)], 340, .0105, .8)
    bones = [(c, a) for c, a in (((-3.9, .03, 3.3), 20), ((-4.6, .03, 2.5), 100), ((2.6, .03, 3.4), 160), ((4.3, .03, -3.2), 50), ((-4.6, .03, -2.7), 130), ((5.2, .03, 3.4), 80), ((.0, .02, -4.3), 15))]
    from cast.skeleton import long_bone
    each('bone', [(c, .34, [(long_bone(V(*c) - V(.21 * np.cos(a), 0, .21 * np.sin(a)), V(*c) + V(.21 * np.cos(a), .02, .21 * np.sin(a)), .021), old)]) for c, d in bones for a in (np.radians(d),)], 90, .010, .6)

    # Weapons left standing where their owners fell
    def spear(c, lean, yaw, L):
        d = unit(V(np.sin(np.radians(lean)) * np.cos(np.radians(yaw)), np.cos(np.radians(lean)), np.sin(np.radians(lean)) * np.sin(np.radians(yaw))))
        return limb(V(*c) - d * .2, V(*c) + d * L, .022, .019), union(limb(V(*c) + d * L, V(*c) + d * (L + .34), .046, .003), ring(V(*c) + d * L, d, .026, .012))
    places = [((-6.0, 0, -1.9), 14, 200, 1.9), ((5.5, 0, -2.9), 22, 20, 1.6), ((6.9, 0, 1.6), 30, -40, 1.3), ((-3.4, 0, -4.7), 9, 90, 2.1)]
    sp = [spear((-6.0, 0, -1.9), 14, 200, 1.9), spear((5.5, 0, -2.9), 22, 20, 1.6), spear((6.9, 0, 1.6), 30, -40, 1.3), spear((-3.4, 0, -4.7), 9, 90, 2.1)]
    each('spear', [(V(c) + V(0, L * .5, 0), L * .5 + .55, [(a, mats.wood('#3d2d21')), (b, rust)]) for (c, _, _, L), (a, b) in zip(places, sp)], 170, .0125, .6)

    def sword(c, lean, yaw, s=1.0):
        R = rot(0, yaw, 0) @ rot(180 + lean, 0, 0)
        return move(union(both(box((0, .45, 0), (.034, .52, .008), .003), lambda p: p[:, 1] - 1), box((0, -.09, 0), (.13, .015, .018), .006), limb((0, -.09, 0), (0, -.29, 0), .016, .016), ball((0, -.31, 0), .030)), c, R, s)
    each('sword', [(c, 1.1, [(sword(c, a, b), rust)]) for c, a, b in (((-4.3, .70, -3.2), 12, 30), ((4.9, .62, -2.4), -16, -30), ((7.3, .60, 2.0), 20, 10), ((-7.0, .66, 1.7), -14, 60))], 170, .0085, .7)
    flag = move(sheet((-.95, -.4, 0), (0, 0, 0), (.24, .27, .28), thick=.016, folds=(.045, 11), rag=.5, holes=.6, seed=6), (-3.18, 1.98, -4.74), rot(0, 15, 0))
    each('flag', [((-3.18, 1.5, -4.74), .8, [(flag, mats.cloth('#4c1512', weave=.01, grime=.9))])], 380, .018, .6)
    return P


def props():
    P = []
    part = lambda name, layers, tris, res, uv, box: P.append(Part(name, layers, 'hips', tris, res, uv=uv, box=box, cull=False))

    # The titan. Far away, so few texels are enough.
    far = ((-34, -4, -58), (34, 26, -22))
    face = move(skull(62, horns=1.0, jaw=False), (-13.5, 3.2, -45), rot(-20, 34, 13))
    part('titan skull', [(face, mats.bone('#4f4849', '#19161c', cracks=1.0))], 1500, .42, .022, far)
    great = []
    for i in range(8):
        x = 3.5 + i * 3.1
        k = (.75, .95, 1.05, 1.1, 1.0, .85, .62, .42)[i]
        for s in (-1, 1):
            if (i, s) in ((2, 1), (5, -1)):
                continue
            c = curve([(x, -1, -42), (x + .8, 7 * k, -42 + s * 6.5 * k), (x + 1.7, 14 * k, -42 + s * 6.0 * k), (x + 2.4, 18 * k, -42 + s * 1.8 * k)], 6)
            great.append(tube(c, np.linspace(.85 * k, .22, len(c))))
    part('titan ribs', [(union(*great), mats.bone('#4f4849', '#19161c', cracks=1.0))], 1700, .30, .022, far)
    return P
