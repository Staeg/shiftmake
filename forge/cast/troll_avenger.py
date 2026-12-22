"""Troll Avenger: a stooped, stone-crusted giant who carries what is left of every companion he has lost."""
import numpy as np

import mats
from kit import *
from rig import Rig, along

J = {
    'hips': (0, 1.12, -.03), 'spine': (0, 1.30, -.02), 'chest': (0, 1.58, .03), 'neck': (0, 1.96, .19), 'head': (0, 2.04, .30), 'crown': (0, 2.34, .36),
    'jaw': (0, 2.05, .37), 'chin': (0, 1.93, .54),
    'clav': (.10, 1.88, .06), 'arm': (.42, 1.86, .03), 'elbow': (.745, 1.45, -.02), 'wrist': (1.01, 1.09, .05), 'grip': (1.095, .965, .075),
    'hip': (.19, 1.06, -.01), 'knee': (.255, .60, .05), 'ankle': (.275, .125, -.04), 'toe': (.32, .04, .20),
    'cape1': (0, 1.86, -.27), 'cape2': (0, 1.48, -.36), 'cape3': (0, 1.12, -.38), 'cape4': (0, .78, -.38), 'cape5': (0, .42, -.38),
    'front1': (0, 1.08, .20), 'front2': (0, .82, .24), 'front3': (0, .50, .25), 'back1': (0, 1.06, -.20), 'back2': (0, .80, -.22), 'back3': (0, .48, -.22),
    'trinket': (.30, 1.08, .10), 'trinket2': (.34, .80, .12),
}
RIG = Rig(J, height=2.6, weapon='axe', chest=[0, 1.6, .42], eyes=[[.052, 2.135, .455], [-.052, 2.135, .455]])


def parts():
    r = RIG
    P = []
    A, E, W, G = r['arm'], r['elbow'], r['wrist'], r['grip']
    hip, kn, an, toe = r['hip'], r['knee'], r['ankle'], r['toe']
    ua, fa = unit(E - A), unit(W - E)
    hd = mats.hide(tint='#4a5250', deep='#1b1e22', plate='#585348')
    iron = mats.steel('#5c5a5a', rust=.62, dents=1.8, rough=.45, blood=.2)
    lea = mats.leather('#33231a', blood=.15)
    red = mats.cloth('#641512', blood=.2, grime=.85, weave=.0045)

    # ---- Body
    def side(f):
        return sym(f)
    chest = egg((0, 1.62, .02), (.36, .33, .275), rot(12, 0, 0))
    gut = egg((0, 1.29, .065), (.285, .27, .265))
    pelvis = egg((0, 1.09, -.02), (.25, .16, .20))
    hump = egg((0, 1.80, -.115), (.31, .20, .20), rot(-20, 0, 0))
    pec = side(egg((.145, 1.695, .215), (.165, .115, .085), rot(16, 26, -12)))
    trap = side(limb((.07, 2.0, .10), (.36, 1.90, .0), .095, .115))
    lat = side(limb((.29, 1.72, -.05), (.17, 1.32, -.06), .115, .085))
    delt = side(blend(.05, egg(A + V(.02, .01, .02), (.150, .165, .155), frame(-ua)), egg(A + ua * .13 + V(.02, 0, .03), (.105, .14, .11), frame(-ua))))
    neck = limb((0, 1.88, .08), (0, 2.04, .27), .145, .120)
    abs_ = union(*[side(egg((.062, y, .300 - (1.36 - y) ** 2 * .3), (.060, .042, .030))) for y in (1.46, 1.38, 1.30)])
    rib = side(union(*[limb((.13, 1.55 - .06 * i, .235 - .02 * i), (.29, 1.50 - .055 * i, .09), .016, .020) for i in range(4)]))
    spine = union(*[egg((0, 1.10 + .095 * i, -.215 - .10 * np.sin(i / 8 * 3.1)), (.030, .038, .040)) for i in range(9)])
    bi = blend(.05, limb(A, E, .118, .088, .028, .42), egg(A + ua * .27 + V(.0, .02, .06), (.075, .14, .072), frame(-ua)), egg(A + ua * .25 + V(.02, 0, -.06), (.07, .15, .07), frame(-ua)))
    fo = blend(.05, limb(E, W, .100, .072, .036, .27), egg(E + fa * .13 + V(.03, .02, .02), (.082, .145, .085), frame(-fa)), egg(E + V(.01, 0, -.05), (.06, .07, .06)))
    torso = blend(.10, chest, gut, pelvis, hump)
    torso = blend(.055, torso, trap, lat, delt, neck)
    torso = blend(.035, torso, pec)
    torso = blend(.028, torso, abs_, rib, spine)
    torso = cut(torso, limb((0, 1.76, .30), (0, 1.42, .345), .012, .010), k=.035)
    P.append(Part('torso', [(torso, hd)], ['hips', 'spine', 'chest', 'neck', 'clav.L', 'clav.R', 'arm.L', 'arm.R'], 2300, .012, uv=.85))
    P.append(Part('arms', [(blend(.04, bi, fo, grow(delt, -.012)), hd)], ['clav.L', 'arm.L', 'fore.L'], 950, .010, uv=.95, mirror=True))
    th, sh = unit(kn - hip), unit(an - kn)
    leg = blend(.06, limb(hip + V(-.01, .02, 0), kn, .165, .105, .022, .35), egg(hip + th * .2 + V(.02, 0, .06), (.10, .18, .09)), egg(kn + V(0, .01, .045), (.075, .075, .06)))
    leg = blend(.05, leg, limb(kn, an, .102, .074, .022, .3), egg(kn + sh * .15 + V(.0, 0, -.045), (.078, .14, .072)))
    d = unit(V(toe[0] - an[0], 0, toe[2] - an[2]))
    foot = blend(.05, egg(an + V(0, -.01, -.03), (.082, .11, .095)), limb(an + V(0, -.045, .04), toe + V(-.01, .025, -.03), .078, .070))
    toes = union(*[limb(toe + V(x, .022, -.02 - abs(x - .0) * .25), toe + V(x * 1.35, .012, .085 - abs(x) * .35), .036, .031) for x in (-.062, .0, .060)])
    foot = cut(blend(.018, foot, toes), half((0, 1, 0), .0))
    claws = union(*[limb(toe + V(x * 1.35, .018, .098 - abs(x) * .35), toe + V(x * 1.45, .004, .165 - abs(x) * .35), .021, .004) for x in (-.062, .0, .060)])
    P.append(Part('legs', [(leg, hd)], ['hips', 'leg.L', 'shin.L'], 750, .011, uv=.75, mirror=True))
    P.append(Part('feet', [(foot, hd), (claws, mats.bone('#4a4238', '#1c1713'))], 'foot.L', 520, .009, uv=.75, mirror=True, cull=False))
    palm, fing = fist(r, 1.72, .0145, grip=.029)
    nails = None
    P.append(Part('hands', [(blend(.012, palm, fing), hd)], 'hand.L', 1100, .0075, uv=1.0, mirror=True))

    # ---- Head: low brow, broad nose, underbite
    H = V(0, 2.10, .335)
    m = lambda f: move(f, H)
    cran = egg((0, .036, -.02), (.112, .104, .136))
    brow = sym(limb((.0, .052, .118), (.095, .040, .070), .034, .030))
    cheek = sym(egg((.075, -.030, .075), (.045, .034, .052), rot(0, 25, -10)))
    muzzle = egg((0, -.050, .090), (.075, .055, .070))
    nose = blend(.018, limb((0, .018, .135), (0, -.030, .190), .026, .036), sym(egg((.034, -.036, .168), (.022, .019, .024))))
    lip = limb((-.055, -.078, .125), (.055, -.078, .125), .017, .017)
    f = blend(.035, cran, brow, cheek, muzzle)
    f = blend(.014, f, nose, lip)
    f = cut(f, sym(egg((.050, .012, .142), (.027, .018, .035), rot(0, 10, -14))), k=.018)
    f = cut(f, sym(ball((.026, -.050, .196), .0105)), k=.008)
    ear = sym(cut(blend(.012, limb((.108, .015, -.02), (.205, .045, -.075), .034, .010), egg((.150, .025, -.045), (.05, .034, .014), rot(0, 30, 10))), egg((.150, .028, -.032), (.036, .020, .012), rot(0, 30, 10)), k=.01))
    wr = lambda p: .0045 * np.sin(p[:, 1] * 165 + 3 * noise(p, .05, 3)) * step(.02, .07, p[:, 2]) * step(-.0, .05, p[:, 1])
    f = bump(blend(.012, f, ear), wr)
    upper = union(*[limb((x, -.088, .128 - 7 * x * x), (x, -.112, .130 - 7 * x * x), .0085, .005) for x in (-.044, -.024, -.006, .014, .034)])
    eyes = sym(ball((.050, .012, .124), .0135))
    P.append(Part('head', [(m(f), mats.hide(tint='#4f5650', deep='#1b1e22', plate='#5c564a', size=.03)), (m(upper), mats.bone('#8f8053')), (m(eyes), mats.glow('#ffb02e', .85))], ['neck', 'head'], 1900, .0062, uv=1.55))
    jaw = blend(.03, sym(limb((.080, -.070, .02), (.062, -.128, .115), .038, .036)), limb((-.05, -.132, .125), (.05, -.132, .125), .040, .040), egg((0, -.165, .125), (.045, .030, .035)))
    tusks = sym(tube(curve([(.052, -.108, .150), (.066, -.065, .178), (.074, -.010, .176)], 5), np.linspace(.0175, .0035, 11)))
    teeth = union(*[limb((x, -.100, .152 - 5 * x * x), (x, -.082, .152 - 5 * x * x), .009, .006) for x in (-.028, -.010, .010, .028)])
    beard = union(*[limb((x, -.165, .135), (x * 1.3, -.165 - L, .150), .013, .003) for x, L in ((-.035, .06), (-.012, .09), (.012, .075), (.035, .055))])
    P.append(Part('jaw', [(m(jaw), mats.hide(tint='#4f5650', deep='#1b1e22', plate='#5c564a', size=.03)), (m(union(tusks, teeth)), mats.bone('#a08e5e')), (m(beard), mats.fur('#26231f', '#5b5549'))], 'jaw', 800, .006, uv=1.35, cull=False))

    # ---- Cowl: a torn hood pulled over the brow, spilling into the cape
    hood = egg((0, .055, -.035), (.150, .150, .190), rot(12, 0, 0))
    hood = blend(.06, hood, limb((0, -.02, -.10), (0, -.13, -.21), .150, .190))
    hood = bump(hood, lambda p: .012 * np.sin(p[:, 1] * 38 + 4 * noise(p, .11, 5) + p[:, 2] * 20) * step(.10, -.05, p[:, 2]))
    face = union(egg((0, -.075, .20), (.118, .142, .20)), box((0, -.25, .16), (.13, .15, .2), .04))
    edge = lambda p: .010 * noise(p, .028, 6)
    hood = cut(shell(hood, .008, .03), bump(face, edge), sym(egg((.155, .03, -.035), (.06, .040, .055))))
    P.append(Part('cowl', [(m(hood), red)], ['neck', 'head', 'chest'], 950, .0085, uv=1.2, cull=False))
    drape = blend(.05, sym(limb((.05, 1.98, .02), (.40, 1.94, -.05), .150, .145)), egg((0, 1.90, -.10), (.36, .14, .22)))
    drape = bump(drape, lambda p: .016 * np.sin(np.arctan2(p[:, 0], p[:, 2] + .1) * 15 + 3 * noise(p, .15, 2)))
    hem = lambda p: 1.80 + .05 * noise(p, .05, 4) + .12 * np.abs(p[:, 0]) - p[:, 1]
    drape = both(shell(drape, .010, .05), hem)
    P.append(Part('mantle', [(drape, red)], ['chest', 'clav.L', 'clav.R', 'neck'], 900, .011, uv=.95, cull=False))
    ys = (.36, .80, 1.20, 1.60, 1.92)
    cape = sheet(ys, (-.44, -.44, -.42, -.375, -.24), (.46, .44, .40, .36, .30), bend=-.42, thick=.009, folds=(.034, 15), rag=.40, holes=.55, seed=5)
    P.append(Part('cape', [(cape, red)], along(['chest', 'cape1', 'cape2', 'cape3', 'cape4'], [(0, 1.96, -.2), (0, 1.86, -.29), (0, 1.48, -.40), (0, 1.12, -.43), (0, .78, -.44), (0, .40, -.44)]), 1150, .011, uv=.8, cull=False))

    # ---- What he carries of the dead
    # A fallen knight's shield, strapped on as a pauldron.
    n = unit(V(.72, .62, .22))
    fr = frame(np.cross(n, V(0, 0, 1)) * -1, n)

    def plate(p):
        q = (p - (A + n * .185)) @ fr
        x, y = q[:, 0], q[:, 1]
        z = q[:, 2] + 1.5 * x * x + 1.7 * y * y
        w = np.interp(y, [-.34, -.10, .18, .25], [.02, .195, .225, .19])
        return np.maximum(np.maximum(np.abs(z) - .012, (np.abs(x) - w) * .85), np.maximum(-.34 - y, y - .25 + .03 * noise(q, .04, 3)) * .9)
    boss = egg(A + n * .195, (.055, .055, .055))
    spikes = union(*[limb(A + n * .16 + fr @ V(x, y, 0), A + n * .33 + fr @ V(x * 1.5, y * 1.5, 0), .020, .002) for x, y in ((-.10, .10), (.10, .10), (0, -.10))])
    mark = mats.steel('#6d6a69', rust=.5, dents=2.2, blood=.3)
    P.append(Part('shoulder shield', [(plate, mark), (union(boss, spikes), iron)], lambda p: [('clav.L', .35), ('arm.L', .65)], 800, .0085, uv=1.0, cull=False))
    P.append(Part('shield strap', [(strap([A + V(.02, .14, .10), (.12, 1.80, .27), (-.10, 1.52, .335), (-.27, 1.28, .20)], .034, .007, (0, .3, 1)), lea), (strap([A + V(.0, .12, -.10), (.10, 1.90, -.27), (-.14, 1.56, -.31), (-.27, 1.28, -.12)], .034, .007, (0, .3, -1)), lea)], ['chest', 'spine', 'clav.L'], 420, .008, uv=.8, cull=False))
    big = chain([(-.36, 1.93, .10), (-.20, 1.80, .295), (.0, 1.62, .345), (.20, 1.46, .325), (.30, 1.28, .22)], .062, .0115)
    P.append(Part('chain', [(big, iron)], ['chest', 'spine', 'clav.R'], 1000, .0058, uv=.7, cull=False))
    # Skulls and a dented helm at the belt.
    belt = both(lambda p: np.abs(np.sqrt(p[:, 0] ** 2 + ((p[:, 2] - .01) / .88) ** 2) - .285 - .10 * (p[:, 1] - 1.12)) * .8 - .014, box((0, 1.12, 0), (.5, .050, .5)))
    buck = cut(ring((0, 1.12, .275), (0, 0, 1), .062, .013), box((0, 1.12, .3), (.01, .01, .1)))
    P.append(Part('belt', [(belt, lea), (union(buck, rivets(around((0, 1.12, .01), (0, 1, 0), .300, 16, squash=.88), .012)), iron)], 'hips', 800, .009, uv=.9))
    sk = [move(skull(1.1), (.265, .965, .285), rot(12, 42, 8)), move(skull(1.0, jaw=False), (.375, .945, .065), rot(8, 84, -10)), move(skull(.85), (.105, .945, .355), rot(16, 10, -9))]
    P.append(Part('skulls', [(union(*sk), mats.bone('#a5936a', cracks=1.2)), (union(chain([(.245, 1.10, .25), (.245, 1.05, .235)], .02, .004), chain([(.115, 1.10, .29), (.115, 1.03, .30)], .02, .004), chain([(.335, 1.10, .05), (.335, 1.02, .05)], .02, .004)), iron)], lambda p: [('hips', .6), ('trinket', .4)], 1900, .0058, uv=1.15, cull=False))
    hc = move(stretch(lathe((0, 0, 0), (0, 1, 0), [(-.13, .10), (0, .108), (.07, .095), (.115, .05), (.125, .01)]), (1, 1, 1.1)), (-.325, .985, .06), rot(14, -70, 16))
    hc = cut(hc, move(union(box((.045, .0, .11), (.032, .008, .05), .003), box((-.045, .0, .11), (.032, .008, .05), .003), box((0, -.07, .11), (.008, .05, .05), .003)), (-.325, .985, .06), rot(14, -70, 16)))
    P.append(Part('dead helm', [(hc, mats.steel('#85868a', rust=.45, dents=2.4, blood=.5))], 'hips', 520, .0065, uv=1.0, cull=False))
    tags = [box((x, 1.50 - abs(x) * .3, .365 - abs(x) * .22), (.017, .030, .003), .002, rot(8, x * 60, x * 120)) for x in (-.12, -.075, -.03, .03, .085)]
    P.append(Part('tags', [(union(*tags), mats.brass('#8f7a4a')), (tube(curve([(-.20, 1.86, .25), (-.10, 1.60, .355), (.02, 1.545, .37), (.12, 1.60, .35), (.22, 1.86, .24)], 7), .0055), lea)], 'chest', 520, .0045, uv=.8, cull=False))
    fr_ = sheet((.46, .75, 1.0, 1.12), (.315, .305, .285, .268), (.155, .155, .16, .165), bend=.75, thick=.008, folds=(.017, 22), rag=.18, holes=.4, seed=13)
    bk_ = sheet((.40, .75, 1.0, 1.12), (-.31, -.30, -.27, -.25), (.20, .19, .18, .18), bend=-.7, thick=.008, folds=(.018, 20), rag=.2, holes=.4, seed=17)
    P.append(Part('loin', [(fr_, red)], along(['hips', 'front1', 'front2'], [(0, 1.14, .27), (0, 1.08, .28), (0, .82, .30), (0, .46, .32)]), 480, .010, uv=.85, cull=False))
    P.append(Part('loin back', [(bk_, lea)], along(['hips', 'back1', 'back2'], [(0, 1.14, -.25), (0, 1.06, -.26), (0, .80, -.29), (0, .40, -.31)]), 380, .010, uv=.6, cull=False))
    fur_ = both(bump(shell(blend(.06, egg((0, 1.06, .0), (.315, .15, .275)), sym(egg((.20, .97, .0), (.15, .20, .17)))), .012, .05), lambda p: .014 * noise(p, (.018, .06, .018), 3)), lambda p: np.maximum(.86 + .07 * noise(p, .035, 5) - p[:, 1], p[:, 1] - 1.10))
    P.append(Part('pelt', [(fur_, mats.fur())], lambda p: [('hips', .62), ('leg.L', .38 * step(-.02, .10, p[:, 0])), ('leg.R', .38 * step(-.02, .10, -p[:, 0]))], 900, .010, uv=.7, cull=False))

    # Wraps, chained forearm, manacles
    wraps = union(*[ring(E + fa * (.10 + .043 * i), fa + V(.1 * (-1) ** i, 0, .08), .112 - .0050 * i, .0165, 1.4) for i in range(8)])
    P.append(Part('wrap', [(wraps, mats.cloth('#6a5b45', blood=.5, weave=.004))], 'fore.L', 620, .0085, uv=.8, mirror=False))
    coil = [flip(ring(E + fa * (.12 + .052 * i), fa + V(.12, 0, .05), .108 - .005 * i, .0125, 1.5)) for i in range(6)]
    man = flip(lame(W - fa * .035, -fa, .088, -.035, .035, .008, .03, roll=.010))
    P.append(Part('manacle', [(union(*coil, man), iron)], 'fore.R', 800, .007, uv=.8, cull=False))
    P.append(Part('anklets', [(lame(an + V(0, .055, 0), (0, 1, 0), .100, -.032, .032, .008, .05, roll=.010), iron)], 'shin.L', 260, .008, uv=.6, mirror=True, cull=False))
    P.append(tether_part((-.055, 1.415, .385), 'chest', 1.35, axis=(0, 1, -.15)))
    return P


def props():
    P = []
    haft = bump(limb((0, -.62, 0), (0, 1.22, 0), .027, .032), lambda p: .004 * noise(p, (.05, .22, .05), 3))
    grips = union(*[ring((0, y, 0), (.12, 1, .1), .031, .0085, 1.5) for y in [*np.arange(-.12, .12, .024), *np.arange(.62, .86, .024)]])

    def blade(p):
        x, y, z = p[:, 0], p[:, 1], np.abs(p[:, 2])
        # One huge crescent, hammered out of a gate hinge.
        r1 = np.sqrt((x + .06) ** 2 + (y - 1.02) ** 2)
        edge = r1 - .56
        top = (y - 1.02) - .92 * x - .12
        low = -(y - 1.02) - 1.25 * x - .09
        nick = .030 * np.clip(noise(np.stack([np.arctan2(y - 1.02, x + .06) * .5, 0 * y, 0 * y], 1).astype(F), .055, 6) - .30, 0, 1) * 2
        t = .020 * np.clip((.56 - r1) / .20, .03, 1) ** .8
        inner = ball((.20, 1.20, 0), .085)(p)
        hole = np.sqrt((x - .20) ** 2 + (y - 1.03) ** 2) - .045
        d = np.maximum(np.maximum(edge + nick, -x + .0), np.maximum(top - .22 * x, low - .18 * x) * .62)
        return np.maximum(np.maximum(d, z - t), -hole)
    spike = tube(curve([(-.02, 1.02, 0), (-.16, 1.04, 0), (-.27, .985, 0)], 6), np.linspace(.040, .003, 13))
    socket = union(box((0, 1.02, 0), (.048, .125, .046), .012), box((0, 1.135, 0), (.056, .018, .054), .006), box((0, .905, 0), (.056, .018, .054), .006), lathe((0, 1.20, 0), (0, 1, 0), [(0, .042), (.05, .034), (.16, .001)]))
    cap = union(lathe((0, -.70, 0), (0, 1, 0), [(0, .001), (.07, .034), (.11, .038)]), ring((0, -.60, 0), (0, 1, 0), .032, .010))
    P.append(Part('axe', [(blade, mats.steel('#83848a', rust=.34, dents=1.6, rough=.3, blood=.22)), (union(spike, socket, cap), mats.steel('#4f4d4e', rust=.55, dents=1.6))], 'weapon', 1500, .0075, uv=1.15, cull=False))
    P.append(Part('haft', [(haft, mats.wood('#3c2a1e')), (grips, mats.leather('#2b1b13', blood=.3))], 'weapon', 900, .0075, uv=.8, cull=False))
    tag = [chain([(-.05, .92, .04), (-.075, .82, .05), (-.05, .74, .045)], .030, .005)]
    P.append(Part('axe charm', [(union(*tag), mats.steel('#6b6560', rust=.4)), (move(skull(.52, jaw=False), (-.05, .69, .045), rot(0, -90, 0)), mats.bone())], 'weapon', 520, .0045, uv=.9, cull=False))
    return P
