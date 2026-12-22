"""Goblin Necromancer: a hunched grave-robber drowning in stolen vestments, with a reliquary of bones on his back."""
import numpy as np

import mats
from kit import *
from rig import Rig, Hand, along

J = {
    'hips': (0, .50, -.03), 'spine': (0, .59, -.025), 'chest': (0, .71, .01), 'neck': (0, .855, .085), 'head': (0, .895, .13), 'crown': (0, 1.12, .15),
    'jaw': (0, .895, .175), 'chin': (0, .84, .27),
    'clav': (.03, .825, .035), 'arm': (.125, .82, .025), 'elbow': (.250, .672, .0), 'wrist': (.350, .535, .045), 'grip': (.392, .474, .062),
    'hip': (.075, .47, -.02), 'knee': (.105, .275, .03), 'ankle': (.105, .065, -.03), 'toe': (.125, .02, .075),
    'cape1': (0, .80, -.12), 'cape2': (0, .62, -.17), 'cape3': (0, .44, -.19), 'cape4': (0, .28, -.20), 'cape5': (0, .10, -.21),
    'front1': (0, .50, .09), 'front2': (0, .33, .12), 'front3': (0, .10, .13), 'back1': (0, .50, -.13), 'back2': (0, .33, -.15), 'back3': (0, .10, -.16),
    'trinket': (.12, .52, .06), 'trinket2': (.13, .40, .07),
}
GREEN = '#6dffa8'
RIG = Rig(J, height=1.35, scale=1.12, weapon='staff', offhand='claw', chest=[0, .72, .15], focus=[0, .86, .02], eyes=[[.036, .955, .245], [-.036, .955, .245]], flames=[])


def parts():
    r = RIG
    H = Hand(r)
    P = []
    A, E, W, G = r['arm'], r['elbow'], r['wrist'], r['grip']
    hip, kn, an, toe = r['hip'], r['knee'], r['ankle'], r['toe']
    ua, fa = unit(E - A), unit(W - E)
    sk = mats.skin('#7a8243', '#2f3318', wrinkle=1.5, veins=.35)
    robe = mats.cloth('#2c2138', blood=0, grime=.8, weave=.0024)
    under = mats.cloth('#4a4433', grime=.9, weave=.0026)
    trim = mats.cloth('#57705a', grime=.7)
    lea = mats.leather('#3b2a1e')
    bone = mats.bone('#a8976e')

    # ---- Head: all nose and ears, sunk in a cowl
    C = V(0, .965, .150)
    m = lambda f: move(f, C)
    cran = egg((0, .02, -.01), (.088, .080, .092))
    muzz = egg((0, -.045, .062), (.052, .042, .055))
    nose = tube(curve([(0, .012, .088), (0, .004, .130), (0, -.022, .165), (0, -.052, .172)], 5), [.017, .018, .020, .021, .022, .022, .023, .023, .023, .022, .020, .018, .016, .013, .010, .007], .012)
    nost = sym(egg((.017, -.022, .138), (.014, .012, .018)))
    brow = sym(limb((.006, .026, .092), (.062, .046, .058), .016, .013))
    cheek = sym(egg((.050, -.020, .062), (.022, .017, .028)))
    f = blend(.022, cran, muzz, cheek, brow)
    f = blend(.010, f, nose, nost)
    f = cut(f, sym(egg((.036, .006, .096), (.023, .018, .024), rot(0, 12, -12))), k=.010)
    f = cut(f, sym(egg((.016, -.036, .150), (.005, .004, .010))), k=.004)
    ear = blend(.010, limb((.078, .0, -.01), (.175, .036, -.045), .026, .020), limb((.175, .036, -.045), (.285, .060, -.085), .020, .004))
    ear = cut(ear, limb((.095, .004, .008), (.230, .050, -.045), .017, .006), k=.008)
    ear = cut(ear, ball((.215, .020, -.06), .012))
    rings = union(ring((.205, .026, -.056), (1, .2, -.3), .013, .0030), ring((.155, .012, -.034), (1, .2, -.3), .014, .0030))
    eyes = sym(ball((.036, .005, .080), .0145))
    warts = union(*[ball(p, .0052) for p in ((.018, .0, .125), (-.030, -.052, .100), (.046, -.036, .080), (-.012, -.016, .158))])
    P.append(Part('head', [(m(blend(.004, f, sym(ear), warts)), sk), (m(eyes), mats.glow('#c9ff6a', .75)), (m(sym(rings)), mats.brass())], ['neck', 'head'], 2300, .0044, uv=1.7))
    jaw = blend(.014, sym(limb((.052, -.055, .02), (.034, -.088, .078), .018, .016)), limb((-.024, -.090, .082), (.024, -.090, .082), .016, .016), limb((0, -.094, .084), (0, -.120, .108), .014, .006))
    teeth = union(*[limb((x, -.074, .094 - 9 * x * x), (x * 1.05, -.054 + abs(x) * .2, .098 - 9 * x * x), .0052, .0012) for x in (-.027, -.015, -.004, .009, .021)])
    P.append(Part('jaw', [(m(jaw), sk), (m(teeth), mats.bone('#a2924f'))], 'jaw', 500, .0044, uv=1.3, cull=False))
    P.append(Part('neck', [(limb((0, .80, .03), C + V(0, -.05, -.02), .046, .040), sk)], ['chest', 'neck', 'head'], 120, .007))

    hood = egg((0, .040, -.030), (.120, .118, .135), rot(10, 0, 0))
    hood = blend(.035, hood, tube(curve([(0, .10, -.06), (0, .165, -.13), (.012, .150, -.21), (.03, .085, -.245)], 5), np.linspace(.075, .012, 16), .02), limb((0, -.06, -.04), (0, -.13, -.07), .105, .125))
    hood = bump(hood, lambda p: .0085 * np.sin(p[:, 1] * 62 + 4 * noise(p, .07, 5) + p[:, 2] * 40) * step(.09, -.03, p[:, 2]))
    face = union(egg((0, -.020, .13), (.086, .092, .13)), box((0, -.13, .12), (.07, .08, .12), .03))
    rim = both(shell(grow(egg((0, .040, -.030), (.120, .118, .135), rot(10, 0, 0)), .006), .006, .02), both(grow(bump(face, lambda p: 0 * p[:, 0]), .017), lambda p: -face(p)))
    hood = cut(shell(hood, .006, .02), bump(face, lambda p: .006 * noise(p, .02, 6)), sym(egg((.118, .012, -.018), (.05, .032, .036))))
    P.append(Part('cowl', [(m(hood), robe), (m(rim), trim)], ['neck', 'head', 'chest'], 1100, .0058, uv=1.35, cull=False))

    # ---- Body and robes
    torso = blend(.05, egg((0, .72, .0), (.125, .125, .108), rot(20, 0, 0)), egg((0, .57, .0), (.115, .11, .112)), sym(limb((.05, .82, .03), A, .058, .052)))
    P.append(Part('tunic', [(bump(torso, lambda p: .005 * np.sin(p[:, 0] * 60 + 4 * noise(p, .07, 3))), under)], ['hips', 'spine', 'chest', 'clav.L', 'clav.R'], 480, .008, uv=.8))

    def skirt(top, bot, r0, r1, amp, freq, rag, seed, squash=.92, z0=-.01):
        def f(p):
            y = p[:, 1]
            x, z = p[:, 0], (p[:, 2] - z0) / squash
            a = np.arctan2(x, z)
            k = np.clip((top - y) / (top - bot), 0, 1.1)
            nn = noise(np.stack([np.cos(a), np.sin(a), y * 2], 1).astype(F), .5, seed)
            rr = r0 + (r1 - r0) * k ** .8 + amp * (.2 + k) * np.sin(a * freq + 2.5 * nn)
            hem = bot + rag * (.5 + .6 * noise(np.stack([np.cos(a), np.sin(a), 0 * a], 1).astype(F), .16, seed + 2) + .4 * noise(np.stack([np.cos(a), np.sin(a), 0 * a], 1).astype(F), .05, seed + 3))
            d = np.sqrt(x * x + z * z) - rr
            return np.maximum(np.maximum(d * .72 - .006, -d * .72 - .014), np.maximum(y - top, (hem - y) * .7))
        return f

    def sway(p):
        k = step(.50, .16, p[:, 1])
        x, z = p[:, 0], p[:, 2]
        return [('hips', 1.05 - k), ('leg.L', k * .55 * step(-.03, .10, x)), ('leg.R', k * .55 * step(-.03, .10, -x)), ('front2', k * .6 * step(.02, .12, z)), ('back2', k * .6 * step(-.02, -.14, z))]
    P.append(Part('robe', [(skirt(.60, .035, .118, .235, .017, 9, .055, 4), robe)], sway, 1500, .0075, uv=.95, cull=False))
    P.append(Part('overskirt', [(skirt(.62, .27, .128, .205, .014, 7, .13, 9), under)], sway, 900, .0070, uv=.95, cull=False))
    sash = both(lambda p: np.abs(np.sqrt(p[:, 0] ** 2 + ((p[:, 2] + .008) / .94) ** 2) - .134) * .9 - .011, box((0, .595, 0), (.3, .024, .3)))
    P.append(Part('sash', [(bump(sash, lambda p: .004 * np.sin(p[:, 1] * 260)), trim), (union(strap([(.03, .60, .128), (.045, .50, .145), (.040, .40, .165)], .016, .0045), strap([(.05, .60, .125), (.080, .52, .14), (.085, .44, .15)], .014, .0045)), trim)], lambda p: [('hips', step(.42, .58, p[:, 1])), ('front1', step(.58, .42, p[:, 1]))], 520, .006, cull=False))
    stole = [sheet((.24, .45, .62, .80), (.155, .142, .130, .118), (.026, .026, .026, .028), thick=.005, folds=(.004, 40), rag=.02, seed=s, xs=(x * 1.25, x * 1.1, x, x)) for x, s in ((-.055, 2), (.055, 7))]
    runes = lambda q: ((np.abs(np.sin(q[:, 1] * 120)) < .35) & (np.abs(np.abs(q[:, 0]) - .06) < .014) & (noise(q, (.006, .012, .05), 3) > -.1)) * 1.0
    P.append(Part('stole', [(union(*stole), mats.cloth('#57705a', sigil=runes, sigil_tint='#c3b98a', grime=.6))], along(['chest', 'spine', 'front1', 'front2'], [(0, .80, .12), (0, .66, .125), (0, .56, .13), (0, .42, .14), (0, .22, .155)]), 420, .0055, uv=1.1, cull=False))

    # Sleeves: enormous, torn, hanging off thin arms
    P.append(Part('arms', [(blend(.012, limb(A, E, .030, .024), limb(E, W, .027, .020, .005, .3), egg(E, (.027, .027, .027))), sk)], ['arm.L', 'fore.L'], 220, .006, mirror=True))
    down = unit(V(0, -1, 0) - fa * float(np.dot(V(0, -1, 0), fa)))

    def sleeve(p):
        t = (p - E) @ fa
        k = np.clip((t + .02) / .16, 0, 1.15)
        c = E + (t * F(1))[:, None] * fa + (.030 * k * k)[:, None] * down
        q = p - c
        a = np.arctan2(q @ H.up, q @ down)
        drop = np.clip(q @ down, 0, 1) / np.maximum(norm(q), 1e-4)
        rr = .043 + .030 * k + .050 * k * k * drop + .006 * k * np.sin(a * 7 + 2)
        d = norm(q) - rr
        hem = .125 + .030 * drop + .014 * noise(np.stack([a, 0 * a, 0 * a], 1).astype(F), .35, 3)
        return np.maximum(np.maximum(d * .75 - .005, -d * .75 - .012), np.maximum(-.03 - t, t - hem))
    upper = bump(limb(A + V(-.02, .005, 0), E, .056, .046), lambda p: .006 * np.sin((p - A) @ ua * 95 + 3 * noise(p, .05, 2)))
    P.append(Part('sleeve', [(upper, robe), (sleeve, robe)], ['clav.L', 'arm.L', 'fore.L'], 760, .0062, uv=1.0, mirror=True, cull=False))
    palm, fing = fist(r, .82, .0112, claw=.016, grip=.0135)
    P.append(Part('hand.R', [(flip(blend(.004, palm, fing)), sk)], 'hand.R', 900, .0038, uv=1.2))
    op, nails = open_hand(r, .86, .0098, .024)
    P.append(Part('hand.L', [(op, sk), (nails, mats.bone('#3b3427', '#15120d'))], 'hand.L', 1000, .0036, uv=1.25))

    # Feet in wrapped rags, three toes out
    foot = blend(.016, limb(kn, an, .032, .026), egg(an + V(0, -.008, -.008), (.030, .038, .035)), limb(an + V(0, -.02, .01), toe, .028, .025))
    toes = union(*[limb(toe + V(x, .004, .0), toe + V(x * 1.7, .0, .042 - abs(x) * .4), .0135, .0095) for x in (-.020, .002, .022)])
    foot = cut(blend(.006, foot, toes), half((0, 1, 0), -.002))
    P.append(Part('feet', [(foot, sk), (union(*[ring(an + V(0, .012 * i - .004, 0), (.1, 1, .15 * (-1) ** i), .030, .0075, 1.3) for i in range(4)]), under)], ['shin.L', 'foot.L'], 460, .0052, uv=.8, mirror=True, cull=False))

    # ---- Mantle of bones
    ribs = []
    for s in (-1, 1):
        for i in range(5):
            a0 = V(s * (.055 + .012 * i), .872 - .004 * i, -.055 + .034 * i)
            ribs.append(tube(curve([a0, a0 + V(s * .055, .012, .0), a0 + V(s * .098, -.030, .004), a0 + V(s * .108, -.085, .010)], 4), np.linspace(.0095, .0030, 13)))
    P.append(Part('bone mantle', [(union(*ribs), bone)], ['chest', 'clav.L', 'clav.R'], 1300, .0046, uv=.9, cull=False))
    fur_ = bump(blend(.03, sym(limb((.02, .865, -.03), (.115, .850, .02), .044, .036)), limb((-.06, .855, -.07), (.06, .855, -.07), .046, .046)), lambda p: .010 * noise(p, (.010, .035, .010), 3))
    P.append(Part('ruff', [(fur_, mats.fur('#221e22', '#5e5560'))], ['chest', 'clav.L', 'clav.R', 'neck'], 520, .0062, uv=.8))

    # ---- The reliquary: a pack frame of lashed bone with a skull, jars and a bell
    B = V(0, .80, -.20)
    fr = union(limb(B + V(-.085, -.17, .03), B + V(-.105, .30, -.02), .011, .009), limb(B + V(.085, -.17, .03), B + V(.115, .24, -.02), .011, .009), limb(B + V(-.115, -.10, .02), B + V(.115, -.10, .02), .010, .010), limb(B + V(-.12, .10, .0), B + V(.125, .10, .0), .010, .010), limb(B + V(-.10, .265, -.02), B + V(.02, .285, -.02), .008, .006))
    knobs = union(*[ball(B + V(*p), .0165) for p in ((-.105, .30, -.02), (.115, .24, -.02), (-.085, -.17, .03), (.085, -.17, .03), (.115, -.10, .02), (-.12, .10, 0))])
    lash = union(*[ring(B + V(x, y, z), (.5, 1, .2), .0145, .0048, 1.5) for x, y, z in ((-.088, -.10, .023), (.088, -.10, .023), (-.097, .10, .0), (.104, .10, 0))])
    roll = bump(limb(B + V(-.12, -.055, -.045), B + V(.12, -.050, -.045), .050, .048), lambda p: .004 * np.sin(p[:, 0] * 90))
    P.append(Part('frame', [(blend(.006, fr, knobs), bone), (lash, lea), (roll, under)], 'chest', 1000, .0058, uv=.9, cull=False))
    big = move(skull(.66, horns=.62), B + V(-.005, .165, -.012), rot(-8, 200, 6))
    P.append(Part('relic skull', [(big, mats.bone('#b3a27a', cracks=1.3)), (sym(ball((0, 0, 0), .001)) if False else move(sym(ball((.029, -.008, .055), .015)), B + V(-.005, .165, -.012), rot(-8, 200, 6), .66), mats.glow(GREEN, .8))], 'chest', 1300, .0046, uv=1.2, cull=False))
    jar = lambda c: (cut(lathe(c, (0, 1, 0), [(-.035, .022), (-.03, .026), (.018, .026), (.028, .018), (.036, .018)]), lathe(c, (0, 1, 0), [(-.5, .001), (-.4, .001)])), lathe(V(*c) + V(0, .036, 0), (0, 1, 0), [(0, .020), (.012, .020), (.016, .004)]))
    j1, c1 = jar(B + V(.142, .035, .015))
    j2, c2 = jar(B + V(-.150, .02, .02))
    bell = cut(lathe(B + V(.085, .165, -.035), (0, 1, 0), [(0, .030), (.006, .026), (.030, .017), (.042, .013), (.046, .003)]), ball(B + V(.085, .160, -.035), .018))
    cw = [candle(B + V(-.102 + dx, .315 + dy, -.02), h, .0095) for dx, dy, h in ((0, 0, .05),)]
    RIG.meta['packflame'] = [round(float(x), 4) for x in (B + V(-.102, .388, -.02))]
    P.append(Part('jars', [(union(j1, j2), mats.glow('#3fdc8a', .42)), (union(c1, c2, bell, chain([B + V(.085, .24, -.03), B + V(.085, .215, -.035)], .013, .0026)), mats.brass()), (cw[0][0], mats.wax()), (cw[0][1], mats.glow(GREEN))], 'chest', 1000, .0042, uv=.9, cull=False))
    P.append(Part('straps', [(union(*[strap([(s * .075, .83, -.10), (s * .085, .875, .0), (s * .080, .80, .115), (s * .085, .66, .115), (s * .11, .62, .03)], .011, .004, (0, .4, 1)) for s in (-1, 1)]), lea)], ['chest', 'spine', 'clav.L', 'clav.R'], 480, .0055, uv=.7, cull=False))
    P.append(tether_part((.0, .690, .158), 'chest', .82))
    pages = [box((-.128, .505, .055), (.030, .040, .015), .004, rot(0, -60, 6))]
    P.append(Part('grimoire', [(pages[0], lea), (box((-.131, .505, .057), (.026, .036, .017), .002, rot(0, -60, 6)), mats.parchment(3))], 'hips', 220, .0045, cull=False))
    return P


def props():
    """A staff made from something's spine, topped with a horned skull in a cage of ribs."""
    P = []
    core = tube(curve([(0, -.56, 0), (.008, -.2, 0), (-.006, .2, .004), (.004, .56, 0)], 8), .0085)
    vert = []
    for i in range(27):
        y = -.52 + i * .040
        s = .75 + .35 * (i / 26)
        vert.append(egg((0, y, 0), (.0155 * s, .0145, .0155 * s)))
        if i % 1 == 0 and abs(y) > .055:
            vert.append(limb((0, y, -.008), (0, y - .012, -.030 * s), .0055, .0025))
            vert.append(limb((-.021 * s, y + .003, 0), (.021 * s, y + .003, 0), .0042, .0042))
    P.append(Part('spine staff', [(blend(.006, core, *vert), mats.bone('#97865c', cracks=.6))], 'weapon', 1900, .0045, uv=.9, cull=False))
    wrap = union(*[ring((0, y, 0), (.15, 1, .1), .0185, .0052, 1.5) for y in np.arange(-.055, .056, .0125)])
    top = move(skull(.80, horns=1.05), (0, .70, .012), rot(8, 0, 0))
    glow_ = move(union(sym(ball((.029, -.008, .052), .0165)), egg((0, .0, .0), (.045, .045, .05))), (0, .70, .012), rot(8, 0, 0), .80)
    claws = [tube(curve([(0, .57, 0), (.085 * np.cos(a), .625, .085 * np.sin(a)), (.105 * np.cos(a), .72, .105 * np.sin(a)), (.060 * np.cos(a), .82, .060 * np.sin(a))], 5), np.linspace(.0115, .0025, 16)) for a in np.radians([35, 145, 215, 325])]
    P.append(Part('staff head', [(top, mats.bone('#b9a981', cracks=1.2)), (glow_, mats.glow(GREEN)), (union(*claws), mats.bone('#57492f', '#1d160d'))], 'weapon', 2300, .0045, uv=1.3, cull=False))
    P.append(Part('staff wraps', [(union(wrap, lathe((0, .545, 0), (0, 1, 0), [(0, .018), (.02, .030), (.045, .026)])), mats.leather('#3a2418')), (union(chain([(.09, .66, .0), (.105, .59, .0), (.10, .53, .0)], .017, .003), chain([(-.085, .66, .03), (-.10, .57, .035)], .017, .003)), mats.steel('#5b5550', rust=.5)), (union(limb((.10, .53, 0), (.103, .485, 0), .007, .004), limb((-.10, .57, .035), (-.101, .53, .036), .006, .004)), mats.bone())], 'weapon', 700, .0042, uv=.8, cull=False))
    return P
