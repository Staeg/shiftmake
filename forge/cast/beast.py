"""Four-legged things. The same skeleton as people, standing on its arms; back1 and back2 carry the tail."""
import numpy as np

import mats
from kit import *
from rig import Rig, along, human


def joints(**k):
    j = dict(human())
    j.update(k)
    return j


def tufts(a=.012, s=3, grain=(.03, .045, .075)):
    """Fur lies back along the body."""
    return lambda p: a * noise(p, grain, s)


def leg_front(j, r, fur):
    A, E, W = V(j['arm']), V(j['elbow']), V(j['wrist'])
    return bump(blend(r * .5, limb(A, E, r * 1.5, r * .85), egg(A + V(0, .02, 0), (r * 1.25, r * 2.1, r * 1.9)), limb(E, W, r * .82, r * .58), ball(E, r * .85)), fur)


def leg_hind(j, r, fur):
    H, K, N = V(j['hip']), V(j['knee']), V(j['ankle'])
    return bump(blend(r * .6, limb(H, K, r * 1.8, r * .95), egg((H + K) / 2 + V(0, .03, -r * .3), (r * 1.35, r * 2.5, r * 2.0), rot(-25, 0, 0)), limb(K, N, r * .92, r * .50)), fur)


def paw(at, s, toes=4):
    at = V(at)
    tip = [at + V(x * s, -.022 * s, (.052 - abs(x) * .35) * s) for x in np.linspace(-.034, .034, toes)]
    f = blend(.012 * s, egg(at + V(0, -.008 * s, .008 * s), (.043 * s, .034 * s, .050 * s)), *[egg(q, (.0165 * s, .018 * s, .024 * s)) for q in tip])
    claws = union(*[tube(curve([q + V(0, .002, .016 * s), q + V(0, .002, .034 * s), q + V(0, -.014 * s, .046 * s)], 3), np.linspace(.0072 * s, .0015, 7)) for q in tip])
    return f, claws


def fangs(rows, r=.006):
    return union(*[limb(V(*a), V(*b), r, r * .2) for a, b in rows])
