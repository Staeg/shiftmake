"""Skeleton: someone's remains, walking again on another's orders."""
import numpy as np

import mats
from kit import *
from rig import Rig, Hand, human, along

J = {k: (v[0] * .92, v[1] * .955, v[2]) for k, v in human().items()}
GREEN = '#6dffa8'
RIG = Rig(J, height=1.8, weapon='rusty', chest=[0, 1.26, .02], eyes=[[.028, 1.70, .10], [-.028, 1.70, .10]])


def long_bone(a, b, r, end=1.7):
    """Shaft with knuckled ends."""
    a, b = V(a), V(b)
    d = unit(b - a)
    fr = frame(d)
    s = fr @ V(1, 0, 0)
    k = r * end
    return blend(r * 1.2, limb(a, b, r * .95, r * .85, -.002), egg(a + s * k * .6, (k, k * 1.0, k), fr), egg(a - s * k * .6, (k, k * 1.0, k), fr), egg(b + s * k * .5, (k * .9, k * .9, k * .9), fr), egg(b - s * k * .5, (k * .9, k * .9, k * .9), fr))


def parts():
    r = RIG
    P = []
    A, E, W, G = r['arm'], r['elbow'], r['wrist'], r['grip']
    hip, kn, an, toe = r['hip'], r['knee'], r['ankle'], r['toe']
    ua, fa = unit(E - A), unit(W - E)
    bone = mats.bone('#93866a', '#33271b', cracks=1.2, blood=.0)
    rust = mats.steel('#5a5654', rust=.85, dents=2.0, rough=.5)
    rag = mats.cloth('#33302a', grime=.95)

    C = V(0, r['head'][1] + .115, .012)
    m = lambda f: move(f, C, s=1.06)
    P.append(Part('skull', [(m(skull(1, jaw=False)), bone), (m(sym(ball((.029, -.006, .050), .0135))), mats.glow(GREEN, .9))], 'head', 2000, .0050, uv=1.6))
    P.append(Part('jaw', [(m(skull_jaw()), bone)], 'jaw', 620, .0046, uv=1.3, cull=False))

    vert = []
    for i in range(15):
        k = i / 14
        y = 1.0 + k * .60
        z = -.045 - .030 * np.sin(k * 5.2) + .02 * k
        s = 1.25 - .55 * k
        vert += [egg((0, y, z), (.021 * s, .0165, .019 * s)), limb((0, y, z - .012), (0, y - .016, z - .044 * s), .0075, .0040), limb((-.030 * s, y + .003, z - .008), (.030 * s, y + .003, z - .008), .0060, .0060)]
    P.append(Part('spine', [(blend(.006, *vert), bone)], ['hips', 'spine', 'chest', 'neck'], 1500, .0058, uv=.8))
    ribs = []
    for i in range(8):
        y = 1.445 - .040 * i
        w = (.085, .115, .132, .140, .142, .138, .128, .112)[i]
        dp = (.075, .098, .112, .118, .118, .110, .095, .06)[i]
        pts = [(.018, y, -.062), (w * .72, y + .004, -.080), (w, y - .022, -.018), (w * .86, y - .052, dp * .62)]
        if i < 6:
            pts.append((.022, y - .060 + .008 * i, dp + .012))
        gone = {(-1, 3), (1, 6)}
        for s in (-1, 1):
            use = pts[:3] if (s, i) in gone else pts
            c = curve([(s * a, b, c) for a, b, c in use], 6)
            ribs.append(tube(c, np.linspace(.0088, .0066, len(c))))
    stern = blend(.008, limb((0, 1.415, .098), (0, 1.27, .128), .017, .012), limb((0, 1.27, .128), (0, 1.235, .128), .009, .005))
    clav = sym(tube(curve([(.012, 1.435, .088), (.08, 1.455, .070), (.175, 1.440, .005)], 5), .0088))
    scap = sym(cut(egg((.105, 1.36, -.100), (.055, .080, .009), rot(8, 20, 14)), ball((.12, 1.30, -.1), .012)))
    P.append(Part('ribs', [(union(*ribs), bone), (union(stern, clav, scap), bone)], 'chest', 3000, .0052, uv=.95, cull=False))
    ember = egg((0, 1.31, .015), (.030, .038, .030))
    P.append(Part('ember', [(bump(ember, lambda p: .010 * noise(p, .025, 3)), mats.glow(GREEN))], 'chest', 160, .006, uv=.7, cull=False))
    pel = blend(.018, sym(egg((.075, .955, -.018), (.060, .070, .016), rot(20, 42, 20))), sym(limb((.09, .90, .0), (.015, .875, .055), .017, .013)), egg((0, .955, -.062), (.040, .062, .020)))
    pel = cut(pel, sym(egg((.050, .885, .02), (.018, .016, .04))), k=.008)
    P.append(Part('pelvis', [(pel, bone)], 'hips', 700, .0058, uv=.8))

    P.append(Part('humerus', [(long_bone(A, E - ua * .012, .0145), bone)], 'arm.L', 330, .0052, uv=.8, mirror=True, cull=False))
    o = V(.0, .0, .013)
    P.append(Part('forearm', [(union(long_bone(E + ua * .004 + o, W + o * .6, .0088, 1.5), long_bone(E - o * 1.1, W - o * .7, .0098, 1.5)), bone)], 'fore.L', 460, .0046, uv=.8, mirror=True, cull=False))
    palm, fing = fist(r, .96, .0085)
    P.append(Part('hand', [(cut(blend(.004, palm, fing), union(*[limb(W + (G - W) * .2 + Hand(r).up * z, G + Hand(r).out * .04 + Hand(r).up * z * 1.2, .004, .005) for z in (-.022, 0, .022)]), k=.006), bone)], 'hand.L', 800, .0038, uv=.95, mirror=True, cull=False))
    P.append(Part('femur', [(blend(.01, long_bone(hip + V(.02, .005, 0), kn + V(0, .018, 0), .0195, 1.55), limb(hip + V(.02, 0, 0), hip + V(-.015, .02, 0), .016, .019)), bone)], 'leg.L', 420, .0058, uv=.8, mirror=True, cull=False))
    P.append(Part('shin', [(union(long_bone(kn + V(0, -.012, .004), an + V(0, .02, .004), .0165, 1.6), limb(kn + V(.028, -.04, -.018), an + V(.022, .02, -.012), .0075, .0085), egg(kn + V(0, .006, .034), (.021, .024, .013))), bone)], 'shin.L', 460, .0055, uv=.8, mirror=True, cull=False))
    ft = [egg(an + V(0, -.025, -.03), (.021, .030, .034))]
    for i, x in enumerate((-.030, -.014, .002, .018, .032)):
        base = an + V(x * .6, -.025, .03)
        mid = V(toe[0] + x * 1.1, .026, toe[2] - .03 - abs(x) * .3)
        tip = V(toe[0] + x * 1.35, .010, toe[2] + .055 - abs(x) * .7)
        ft += [limb(base, mid, .0105, .0085), limb(mid, tip, .0090, .0050), ball(mid, .0105)]
    P.append(Part('foot', [(blend(.006, *ft), bone)], 'foot.L', 560, .0046, uv=.7, mirror=True, cull=False))

    # What is left of the armor
    AL = A
    tiers = [both(shell(egg(AL + V(0, .008, 0), (.080, .076, .086), frame(-ua)), .004), half(ua, float(np.dot(AL, ua)) + .03))] + [lame(AL + ua * (.042 + .034 * i), -ua, .080 - .003 * i, -.030, .024, .004, .2, roll=.0055) for i in range(2)]
    broken = cut(union(*tiers), ball(AL + V(.07, -.06, .05), .045))
    P.append(Part('pauldron', [(broken, rust)], lambda p: [('clav.L', .4), ('arm.L', .6)], 700, .0056, uv=.9, cull=False))
    helm = both(shell(egg(C + V(0, .022, -.012), (.092, .098, .108)), .004, .012), lambda p: C[1] + .030 + .02 * noise(p, .03, 3) - p[:, 1])
    crest = lame(C + V(0, .034, -.010), (0, 1, 0), .098, -.010, .010, .005, .02, 1.14)
    helm = cut(union(helm, crest), box(C + V(.075, .09, .05), (.006, .06, .09), .002, rot(0, 20, 24)))
    P.append(Part('helm', [(helm, rust)], 'head', 800, .0052, uv=1.1, cull=False))
    ys = (.36, .60, .82, .97)
    fr = sheet(ys, (.085, .088, .086, .075), (.10, .11, .12, .125), bend=1.6, folds=(.012, 30), rag=.30, holes=.6, seed=31)
    bk = sheet(ys, (-.115, -.112, -.108, -.095), (.11, .12, .125, .13), bend=-1.4, folds=(.012, 30), rag=.34, holes=.6, seed=37)
    P.append(Part('rag', [(fr, rag)], along(['hips', 'front1', 'front2'], [(0, .98, .08), (0, .94, .08), (0, .69, .09), (0, .38, .09)]), 420, .007, uv=.7, cull=False))
    P.append(Part('rag back', [(bk, rag)], along(['hips', 'back1', 'back2'], [(0, .98, -.10), (0, .94, -.10), (0, .69, -.11), (0, .38, -.115)]), 420, .007, uv=.7, cull=False))
    belt = both(lambda p: np.abs(np.sqrt(p[:, 0] ** 2 + ((p[:, 2] + .012) / .72) ** 2) - .138) * .72 - .006, box((0, .965, 0), (.3, .017, .3), .0, rot(0, 0, 5)))
    P.append(Part('belt', [(belt, mats.leather('#2a1f17'))], 'hips', 260, .006, uv=.7, cull=False))
    scarf = bump(ring((0, 1.475, .005), (0, 1, .35), .072, .022, 1.2), lambda p: .008 * noise(p, .03, 3))
    P.append(Part('scarf', [(scarf, rag)], ['chest', 'neck'], 300, .0065, uv=.7, cull=False))
    return P


def props():
    def blade(p):
        y = p[:, 1]
        bend = .020 * np.sin(y * 3.2)
        x0 = p[:, 0] - bend
        w = np.interp(y, [.09, .20, .60, .78, .86], [.024, .029, .030, .024, .004])
        nick = .018 * np.clip(noise(np.stack([y, np.sign(x0) * 3, 0 * y], 1).astype(F), .045, 16) - .15, 0, 1)
        x = np.abs(x0) - w + nick
        t = .0075 * np.clip(1.05 - np.abs(x0) / np.maximum(w, .004), .05, 1) ** .7
        return np.maximum(np.maximum(x, (np.abs(p[:, 2]) - t) * .8), np.maximum(.08 - y, y - .84 + .5 * (x0 + .01)))
    guard = union(box((.0, .088, 0), (.085, .010, .013), .004, rot(0, 0, 5)), ball((-.088, .080, 0), .013))
    return [
        Part('blade', [(blade, mats.steel('#6d655f', rust=.95, dents=1.6, rough=.5, blood=.3)), (union(guard, egg((0, -.095, 0), (.022, .020, .018))), mats.steel('#4d4845', rust=.9))], 'weapon', 800, .0045, uv=1.1, cull=False),
        Part('grip', [(bump(limb((0, -.085, 0), (0, .08, 0), .0135, .0145), lambda p: .002 * np.sin(p[:, 1] * 340)), mats.leather('#2b2018'))], 'weapon', 200, .0045, cull=False),
    ]
