"""Elemental: a storm of basalt held in the shape of a man by whatever burns in the middle of it."""
import numpy as np

import mats
from kit import *
from rig import Rig, human

J = {k: (v[0] * 1.15, v[1] * 1.02, v[2]) for k, v in human().items()}
RIG = Rig(J, height=2.05, weapon='slam', chest=[0, 1.4, .2], hover=.1)


def stone(c, size, seed, R=None):
    """An irregular block, flat-faced where it split."""
    c, size = V(c), V(*size) if isinstance(size, tuple) else V(size, size, size)
    R = rot(seed * 47 % 60 - 30, seed * 83 % 360, seed * 31 % 40 - 20) if R is None else R
    faces = [unit(V(np.sin(seed * 3.1 + i * 2.4), np.cos(seed * 1.7 + i * 1.9), np.cos(seed * 2.3 + i * 2.9))) for i in range(12)]
    s = float(size.min())

    def f(p):
        q = ((p - c) @ R) / size
        d = norm(q) - 1
        for i, n in enumerate(faces):
            d = np.maximum(d, q @ n - (.66 + .22 * np.abs(np.sin(seed + i * 1.3))))
        return d * s * .75 + .05 * s * fbm(p, s * .6, 3, seed)
    return f


def parts():
    P = []
    add = lambda *a, **k: P.append(Part(*a, **k))
    base = mats.bone('#3a3532', '#100d0d', cracks=1.5)

    def lava(s):
        c, ro, me, g = base.shade(s)
        _, gap, _ = cells(s.q + .012 * noise(s.q, .04, 3)[:, None], .095, 5)
        k = step(.060, .015, gap) * step(-.35, .1, noise(s.q, .15, 9))
        return mix(c, mats.rgb('#ff7a22'), k), ro, me, k * .9
    rock = mats.Mat(lava, base.detail)
    v = lambda k: V(J[k])
    core = blend(.05, egg((0, 1.36, .0), (.135, .150, .105)), egg((0, 1.13, 0), (.075, .12, .065)), egg((0, 1.60, .02), (.060, .08, .055)))
    add('core', [(bump(core, lambda p: .02 * noise(p, .05, 2)), mats.glow('#ff7a22', .85))], ['spine', 'chest', 'neck'], 460, .0140, uv=.5, cull=False)
    torso = union(stone((.115, 1.44, .06), (.135, .110, .110), 1), stone((-.120, 1.43, .065), (.130, .115, .105), 2), stone((.0, 1.28, .09), (.095, .080, .070), 3), stone((.10, 1.24, .03), (.070, .085, .075), 4), stone((-.105, 1.25, .03), (.075, .080, .080), 5), stone((.10, 1.42, -.11), (.120, .150, .070), 6), stone((-.10, 1.40, -.11), (.120, .155, .070), 7), stone((.0, 1.12, .03), (.085, .060, .075), 8), stone((0, 1.56, -.09), (.13, .07, .08), 9))
    add('torso', [(torso, rock)], ['spine', 'chest'], 1500, .0125, uv=.95, cull=False)
    head = union(stone((0, 1.80, .03), (.105, .120, .110), 11), stone((0, 1.88, .05), (.12, .045, .10), 12))
    face = union(sym(egg((.042, 1.795, .128), (.026, .012, .03), rot(0, 0, 14))), egg((0, 1.735, .115), (.045, .010, .03)))
    head = cut(head, face, k=.008)
    glow_ = union(sym(egg((.042, 1.795, .108), (.022, .011, .02), rot(0, 0, 14))), egg((0, 1.735, .095), (.042, .012, .02)))
    horns = sym(union(stone((.105, 1.93, .0), (.040, .075, .040), 13, rot(0, 0, -24)), stone((.140, 2.03, -.01), (.024, .055, .024), 14, rot(0, 0, -14))))
    add('head', [(union(head, horns), rock), (glow_, mats.glow('#ffb347', 1.0))], 'head', 1100, .0085, uv=1.1, cull=False)
    A, E, W, G = v('arm'), v('elbow'), v('wrist'), v('grip')
    add('shoulder', [(union(stone(A + V(.02, .05, 0), (.140, .115, .130), 21), stone(A + V(.09, .11, -.02), (.055, .080, .050), 22), stone(A + V(-.02, .15, -.03), (.050, .070, .050), 23)), rock)], lambda p: [('clav.L', .5), ('arm.L', .5)], 620, .0110, uv=.9, mirror=True, cull=False)
    add('arm', [(union(stone((A * .45 + E * .55), (.070, .090, .070), 24), stone(E, (.062, .058, .062), 25)), rock)], ['arm.L', 'fore.L'], 320, .0095, uv=.85, mirror=True, cull=False)
    fa = unit(W - E)
    add('forearm', [(union(stone(E + fa * .12, (.095, .115, .095), 26, frame(-fa)), stone(E + fa * .23, (.110, .080, .105), 27, frame(-fa))), rock)], 'fore.L', 420, .0105, uv=.9, mirror=True, cull=False)
    fist_ = union(stone(G, (.115, .105, .115), 28), *[stone(G + V(.05 + .015 * (i % 2), -.055, (i - 1) * .06), .042, 30 + i) for i in range(3)])
    add('fist', [(fist_, rock)], 'hand.L', 520, .0095, uv=1.0, mirror=True, cull=False)
    # Below the waist it is only falling rubble, turning
    n, bits = 0, []
    for ring_, (y, R, k, size) in enumerate(((1.02, .10, 5, .066), (.88, .15, 6, .060), (.72, .17, 6, .054), (.56, .15, 5, .046), (.40, .11, 4, .038), (.26, .06, 3, .030))):
        for i in range(k):
            a = i / k * TAU + ring_ * .7
            n += 1
            bits.append(stone((np.sin(a) * R, y + .03 * np.sin(n * 2.1), np.cos(a) * R * .9), (size * (1 + .3 * np.sin(n)), size, size), 40 + n))
    column = tube([(0, 1.05, 0), (0, .75, 0), (0, .45, 0), (0, .18, 0)], [.085, .10, .07, .015])
    add('rubble', [(union(*bits), rock), (bump(column, lambda p: .02 * noise(p, .06, 5)), mats.glow('#ff7a22', .7))], along_y, 1700, .0110, uv=.7, cull=False)
    return P


def along_y(p):
    k = step(1.05, .55, p[:, 1])
    return [('hips', 1 - k), ('front2', k * .5), ('back2', k * .5)]
