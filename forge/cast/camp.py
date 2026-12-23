"""The company's camp: a fire, things to sit on, and what a band of mercenaries carries between worlds.

Each piece "seatN" or "propN" is sculpted 4 apart along x and put in place, turned and scaled in the browser.
Seats are .34 high at their middle.
"""
import numpy as np

import mats
from cast.decay import rock
from cast.gate import Still
from kit import *

STEP = 4.0
RIG = Still(step=STEP)


def parts():
    P = []
    stone = mats.bone('#4c4850', '#15141a', cracks=1.6)
    bark = mats.wood('#43301f', axis=0, grime=.7)
    crate = mats.wood('#5a442e', axis=1, grime=.7, planks=.11)
    pole = mats.wood('#4a3524')
    iron = mats.steel('#4a4746', rust=.7, dents=2, rough=.5)
    rope = mats.cloth('#6b583c', weave=.012)
    char = mats.wood('#1c1512', axis=0, grime=.2)
    ember = mats.glow('#ff6a1e', .9, facets=False)

    def add(slot, name, c, r, layers, tris, res, uv=.6):
        at = V(slot * STEP, 0, 0)
        c, r = V(c), V(r) if not np.isscalar(r) else V(r, r, r)
        P.append(Part(f'{name}', [(move(f, at), m) for f, m in layers], 'hips', tris, res, uv=uv, box=(at + c - r, at + c + r), cull=False))

    # The fire: stones, ash, charred logs with heat still in them, and a pot nobody asks about.
    stones = [rock((np.cos(a) * .62, .06, np.sin(a) * .62), .15 + .035 * np.sin(i * 5), i + 2, .8) for i, a in enumerate(np.linspace(0, TAU, 12, endpoint=False))]
    add(0, 'fire stones', (0, .08, 0), (.85, .25, .85), [(union(*stones), stone)], 900, .020)
    ash = bump(egg((0, -.02, 0), (.50, .10, .50)), lambda p: .02 * noise(p, .08, 3))
    add(0, 'fire ash', (0, .02, 0), (.6, .16, .6), [(ash, mats.cloth('#3a3434', weave=.02)), (union(*[ball((.36 * np.cos(i * 2.4) * (i / 12) ** .5, .065, .36 * np.sin(i * 2.4) * (i / 12) ** .5), .035 + .012 * (i % 3)) for i in range(12)]), ember)], 420, .016)
    logs = []
    for i in range(6):
        a = i / 6 * TAU + .3
        d = V(np.cos(a), 0, np.sin(a))
        logs.append(bump(limb(d * .52 + V(0, .06, 0), V(0, .34 + .03 * (i % 2), 0) - d * .06, .062, .045), lambda p, i=i: .010 * noise(p, .05, i)))
    add(0, 'fire logs', (0, .2, 0), (.62, .32, .62), [(union(*logs), char), (union(*[limb(V(np.cos(a), 0, np.sin(a)) * .22 + V(0, .20, 0), V(0, .33, 0), .050, .040) for a in np.linspace(0, TAU, 6, endpoint=False) + .3]), ember)], 700, .014)
    feet = [V(np.cos(a) * .80, -.05, np.sin(a) * .80) for a in np.radians([90, 210, 330])]
    top = V(0, 1.42, 0)
    legs = [limb(f, top + (top - f) * .10, .026, .020) for f in feet]
    pot = cut(egg((0, .74, 0), (.21, .19, .21)), egg((0, .77, 0), (.185, .17, .185)), box((0, 1.0, 0), (.4, .12, .4)))
    pot = union(pot, ring((0, .875, 0), (0, 1, 0), .175, .017), *[ball((np.cos(a) * .20, .84, np.sin(a) * .20), .020) for a in np.linspace(0, TAU, 6, endpoint=False)])
    hang = union(chain([(0, 1.38, 0), (0, 1.08, 0)], .055, .009), tube(curve([(-.18, .87, 0), (-.12, 1.02, 0), (0, 1.08, 0), (.12, 1.02, 0), (.18, .87, 0)], 5), .009))
    add(0, 'pot', (0, .76, 0), (.92, .88, .92), [(union(*legs), pole), (union(*[ring(top + V(0, k * .03 - .04, 0), (.1, 1, .1 * k), .055, .014) for k in range(3)]), rope), (union(pot, hang), iron)], 1500, .012)

    # Four things to sit on.
    log = bump(cyl((-.46, .17, 0), (.46, .17, .02), .17, .02), lambda p: .012 * noise(p, (.12, .035, .035), 4))
    add(1, 'seat0', (0, .17, 0), (.62, .30, .32), [(union(log, limb((.18, .22, .10), (.25, .30, .24), .035, .026)), bark)], 420, .014)
    add(2, 'seat1', (0, .16, 0), (.56, .30, .46), [(union(rock((0, .12, 0), .40, 5, .55), rock((-.30, .02, .16), .17, 8, .7)), stone)], 300, .017)
    bx = box((0, .17, 0), (.27, .17, .22), .012, rot(0, 6, 0))
    slats = [box((x, .17, z), (.030, .178, .012), .004, rot(0, 6, 0)) for x in (-.24, .24) for z in (-.225, .225)]
    add(3, 'seat2', (0, .17, 0), (.40, .26, .36), [(union(bx, *slats), crate), (union(*[box((x, .17, 0), (.012, .182, .235), .003, rot(0, 6, 0)) for x in (-.15, .15)]), iron)], 460, .012)
    # A bale of somebody else's cloth, roped.
    bale = bump(box((0, .17, 0), (.31, .17, .21), .10), lambda p: .012 * np.sin(p[:, 1] * 60 + 2 * noise(p, .1, 2)) + .012 * noise(p, .07, 2))
    add(4, 'seat3', (0, .17, 0), (.42, .28, .32), [(bale, mats.cloth('#5a2a22', weave=.010, grime=.9)), (union(*[box((x, .17, 0), (.016, .180, .220), .09) for x in (-.13, .13)]), rope)], 460, .013)

    # What stands around the edge of the light.
    roll = lambda c, L, r, seed: bump(cyl(V(*c) - V(L, 0, 0), V(*c) + V(L, 0, 0), r, .04), lambda p: .008 * noise(p, .09, seed))
    pack = bump(egg((.42, .24, -.05), (.24, .27, .19)), lambda p: .018 * noise(p, .10, 3))
    add(5, 'prop0', (.05, .25, 0), (.85, .40, .60), [(roll((-.22, .13, .12), .34, .13, 1), mats.cloth('#3c4a4a', weave=.010, grime=.9)), (roll((-.18, .12, -.18), .30, .12, 5), mats.cloth('#6a5636', weave=.010, grime=.9)), (union(pack, egg((.42, .46, -.03), (.17, .07, .15))), mats.leather('#4a3323')), (union(*[box((x, .13, .12), (.014, .140, .140), .07) for x in (-.40, -.05)], strap([(.42, .52, .10), (.42, .30, .16), (.42, .08, .15)])), rope)], 900, .014)
    barrel = lathe((.42, 0, .1), (0, 1, 0), [(0, .19), (.14, .225), (.32, .24), (.50, .225), (.64, .19)])
    hoops = [ring((.42, y, .1), (0, 1, 0), r, .013, 1.8) for y, r in ((.09, .215), (.22, .238), (.42, .238), (.55, .215))]
    boxes = union(box((-.20, .23, 0), (.30, .23, .26), .012, rot(0, 12, 0)), box((-.16, .62, .02), (.21, .16, .19), .012, rot(0, -14, 0)))
    lamp, shard = tether((-.16, .93, .02), 2.6)
    add(6, 'prop1', (.08, .5, .05), (.80, .72, .50), [(boxes, crate), (barrel, mats.wood('#4d3826', planks=.055)), (union(*hoops, lamp), iron), (shard, mats.glow('#ff9a3c'))], 1500, .013)
    # A lean-to patched out of banners from both sides of some war.
    fly = lambda p: np.abs(p[:, 1] - (.95 + .62 * p[:, 2]) - .05 * np.sin(p[:, 0] * 5) * (1 - np.abs(p[:, 0])) + .06 * np.cos(p[:, 0] * 1.9)) * .80 - .030
    tarp = both(fly, box((0, .9, 0), (1.05 , 1.2, .90)))
    posts = [limb((x, -.1, .84), (x * .96, 1.60, .80), .030, .024) for x in (-1.0, 1.0)] + [limb((-1.12, 1.50, .82), (1.12, 1.52, .82), .024, .022)]
    add(7, 'prop2', (0, .78, 0), (1.35, 1.0, 1.15), [(tarp, mats.cloth('#6a2a1e', weave=.014, grime=.9)), (union(*posts), pole), (roll((0, .13, .1), .55, .13, 9), mats.cloth('#55503f', weave=.012, grime=.9))], 1300, .026, .35)
    flag = move(sheet((-1.25, -.6, 0), (.03, -.02, 0), (.20, .23, .24), thick=.016, folds=(.045, 9), rag=.5, holes=.4, seed=4), (.27, 2.32, .05))
    lamp, shard = tether((-.26, 1.92, .05), 2.3)
    add(8, 'prop3', (0, 1.2, .05), (.62, 1.5, .40), [(union(limb((0, -.2, 0), (.02, 2.55, 0), .034, .026), limb((-.32, 2.30, .03), (.54, 2.34, .03), .022, .018)), pole), (flag, mats.cloth('#571713', weave=.011, grime=.9)), (union(lamp, chain([(-.26, 2.30, .04), (-.26, 2.05, .05)], .05, .008)), iron), (shard, mats.glow('#ff9a3c')), (move(skull(1.3, horns=.9), (.02, 2.62, .02)), mats.bone('#a3936c', cracks=1.3))], 1500, .014)
    # Spears and a shield, stacked.
    sp = [(V(np.cos(a) * .36, -.03, np.sin(a) * .36), V(-np.cos(a) * .13, 1.62, -np.sin(a) * .13)) for a in np.linspace(0, TAU, 4, endpoint=False) + .4]
    heads = [union(limb(b, b + unit(b - a) * .26, .036, .003), ring(b, b - a, .022, .010)) for a, b in sp]
    sh = move(union(lathe((0, 0, 0), (0, 1, 0), [(0, .36), (.02, .36), (.06, .24), (.075, .08)]), ring((0, .012, 0), (0, 1, 0), .36, .020), lathe((0, .06, 0), (0, 1, 0), [(0, .10), (.04, .07), (.055, .02)])), (.02, .38, .36), rot(74, 0, 0))
    add(9, 'prop4', (0, .9, .1), (.62, 1.1, .66), [(union(*[limb(a, b, .017, .015) for a, b in sp]), pole), (union(*heads, sh), iron), (union(*[ring((0, 1.18 + k * .03, 0), (.1 * k, 1, .1), .115, .013) for k in range(3)]), rope)], 1100, .012)
    return P
