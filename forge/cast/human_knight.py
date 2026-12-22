"""Human Knight: a gaunt veteran sealed in salvaged plate, candles burning on his helm to draw every eye."""
import numpy as np

import mats
from kit import *
from rig import Rig, human, along

J = human()
RIG = Rig(J, height=2.0, weapon='sword', offhand='shield', chest=[0, 1.3, .2], flames=[])


def sigil(q, c=(0, 1.05), s=1.0):
    """The company mark: a broken ring with a spike through it."""
    x, y = (q[:, 0] - c[0]) / s, (q[:, 1] - c[1]) / s
    r = np.sqrt(x * x + y * y)
    a = np.arctan2(x, y)
    rg = (np.abs(r - .085) < .012) & (np.abs(np.abs(a) - 2.2) > .22)
    sp = (np.abs(x) < .010 * np.clip((.17 - np.abs(y)) / .05, 0, 1)) | ((np.abs(y + .03) < .008) & (np.abs(x) < .04))
    return (rg | sp).astype(F)


def parts():
    r = RIG
    H = Hand(r)
    plate = mats.steel('#8b8c90', rust=.30, dents=1.3)
    dark = mats.steel('#5a5a5e', rust=.42, dents=1.2, rough=.42)
    brass = mats.brass()
    lea = mats.leather('#3b281b')
    red = mats.cloth('#5a1713', sigil=lambda q: sigil(q, (0, .74), 1.15) * (q[:, 2] > 0), blood=.25)
    mail = mats.mail()
    P = []
    A, E, W, G = r['arm'], r['elbow'], r['wrist'], r['grip']
    hip, kn, an, toe = r['hip'], r['knee'], r['ankle'], r['toe']
    ua, fa = unit(E - A), unit(W - E)

    # Under-armour
    P.append(Part('sleeves', [(blend(.03, limb(A + V(-.03, 0, 0), E, .062, .047, .006), limb(E, W, .047, .036, .006, .3)), mail)], ['clav.L', 'arm.L', 'fore.L'], 500, mirror=True, uv=.8))
    P.append(Part('legs', [(blend(.03, limb(hip + V(0, .02, 0), kn, .088, .058, .008, .3), limb(kn, an, .056, .042, .012, .3)), mats.leather('#2e2620'))], ['hips', 'leg.L', 'shin.L'], 420, mirror=True, uv=.7))
    skirt = lathe((0, .70, 0), (0, 1, 0), [(0, .232), (.12, .205), (.30, .168), (.36, .15)])
    skirt = shell(bump(stretch(skirt, (1, 1, .82)), lambda p: .012 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 11) * step(1.05, .7, p[:, 1])), .006)
    P.append(Part('hauberk', [(skirt, mail)], lambda p: [('hips', step(.72, .98, p[:, 1]) + .15), ('leg.L', step(.0, .12, p[:, 0]) * step(1.0, .72, p[:, 1])), ('leg.R', step(.0, .12, -p[:, 0]) * step(1.0, .72, p[:, 1]))], 900, uv=.7, cull=False))

    # Cuirass: chest plate over a separate belly plate
    chest = blend(.06, egg((0, 1.37, .005), (.196, .175, .150)), egg((0, 1.24, .02), (.168, .15, .135)))
    chest = blend(.02, chest, limb((0, 1.46, .135), (0, 1.20, .150), .018, .024))  # keel
    chest = cut(chest, egg((0, 1.555, .0), (.105, .09, .10)), sym(egg((.235, 1.455, -.01), (.075, .10, .10))), half((0, 1, .12), 1.165), k=.012)
    rim = union(ring((0, 1.500, .012), (0, 1, .28), .098, .0085), stretch(ring((0, 1.172 / 1, .012), (0, 1, .1), .158, .0085), (1, 1, 1)))
    groove = lambda q: (np.abs(np.abs(q[:, 0]) - .05 - .22 * np.clip(q[:, 1] - 1.2, 0, 1)) < .0035) * (q[:, 2] > 0) * 1.0
    P.append(Part('cuirass', [(chest, mats.steel('#8b8c90', rust=.28, dents=1.5, engrave=groove)), (rim, brass),
                              (rivets([(x, 1.42 + .02 * np.cos(x * 20), z) for x, z in ((-.165, .06), (.165, .06), (-.14, .095), (.14, .095))], .0075), brass)], 'chest', 1300, .006, uv=1.15))
    belly = blend(.04, egg((0, 1.12, .012), (.150, .13, .122)), egg((0, 1.02, .01), (.155, .09, .125)))
    bands = [lame((0, y, .01), (0, 1, 0), .150 + .010 * i, -.030, .030, .004, .06, .84) for i, y in enumerate((1.15, 1.105, 1.06))]
    P.append(Part('belly', [(belly, mail), (union(*bands), dark)], ['spine', 'hips', 'chest'], 700, .0065))

    # Faulds and tassets, belt
    f1 = [lame((0, y, .005), (0, 1, 0), .168 + .012 * i, -.034, .032, .004, .08, .83) for i, y in enumerate((1.01, .965, .92))]
    P.append(Part('faulds', [(union(*f1), plate), (rivets([V(*p) for y, R in ((1.03, .172), (.985, .184), (.94, .196)) for p in around((0, y, .005), (0, 1, 0), R, 14, squash=.83)], .0055), brass)], 'hips', 1000, .006))
    tas = both(shell(egg((.115, .80, .015), (.118, .19, .150)), .0045), box((.150, .785, .075), (.095, .115, .13), .03, rot(0, 32, 4)))
    tas2 = both(shell(egg((.117, .80, .015), (.128, .20, .160)), .0045), box((.158, .73, .08), (.085, .085, .13), .03, rot(0, 32, 4)))
    P.append(Part('tasset', [(union(tas, tas2), plate), (rivets([(.10, .865, .155), (.2, .865, .10)], .008), brass)], lambda p: [('hips', .55), ('leg.L', .45)], 520, .006, mirror=True, cull=False))
    belt = stretch(ring((0, 1.035, .004), (0, 1, 0), .176, .010, 2.4), (1, 1, 1))
    belt = both(lambda p: np.abs(np.sqrt(p[:, 0] ** 2 + ((p[:, 2] - .005) / .83) ** 2) - .176) * .83 - .006, box((0, 1.035 - .0, 0), (.3, .021, .3)))
    pouch = box((-.172, .985, .055), (.030, .040, .046), .014, rot(0, -8, 6))
    pouch = blend(.004, pouch, box((-.178, 1.008, .058), (.030, .022, .050), .010, rot(0, -8, 6)))
    P.append(Part('belt', [(union(belt, pouch), lea), (cut(box((.03, 1.035, .152), (.032, .028, .008), .004), box((.03, 1.035, .152), (.020, .017, .02))), brass), (box((.115, .93, .150), (.020, .055, .0025), .001, rot(8, 32, 6)), mats.parchment(4)), (egg((.112, .975, .158), (.014, .013, .007)), mats.wax('#6d1512'))], 'hips', 800, .005, uv=1.1))

    # Tabard, front and back
    fr = sheet((.34, .60, .85, 1.02), (.215, .200, .178, .158), (.115, .108, .098, .088), bend=1.0, folds=(.011, 34), rag=.13, holes=.35, seed=3)
    bk = sheet((.36, .60, .85, 1.02), (-.185, -.180, -.162, -.146), (.13, .125, .11, .10), bend=-1.0, folds=(.012, 30), rag=.14, holes=.4, seed=8)
    P.append(Part('tabard', [(fr, red)], along(['hips', 'front1', 'front2'], [(0, 1.02, .15), (0, .98, .15), (0, .70, .19), (0, .36, .21)]), 700, .0065, uv=1.05, cull=False))
    P.append(Part('tail', [(bk, red)], along(['hips', 'back1', 'back2'], [(0, 1.02, -.14), (0, .98, -.14), (0, .70, -.17), (0, .36, -.18)]), 520, .0065, uv=.8, cull=False))

    # Shoulders: a heavy tiered pauldron with a neck guard on the left, a plainer one on the right
    def pauldron(s, n, guard):
        c = A + V(-.004, .012, 0)
        dome = both(shell(egg(c, (.096 * s, .092 * s, .104 * s), frame(-ua)), .004), half(ua, float(np.dot(c, ua)) + .022 * s))
        edge = ring(c + ua * .020 * s, ua, .100 * s, .0065)
        tiers = [lame(c + ua * (.030 + .036 * i) * s, -ua, (.095 - .004 * i) * s, -.030 * s, .026 * s, .004, .20, 1.06, roll=.0062) for i in range(n)]
        out = [dome, edge, *tiers]
        if guard:
            g = both(shell(egg(A + V(-.05, .03, .0), (.085, .135, .135)), .006), box(A + V(-.045, .135, .01), (.05, .055, .115), .02, rot(0, 0, 24)))
            out.append(g)
            out += [limb(c - ua * .085 * s + V(0, 0, z), c - ua * (.085 + .055 - abs(z) * .5) * s + V(.012, .0, z * 1.25), .011, .0015) for z in (-.05, 0, .05)]
        return union(*out)
    L = pauldron(1.22, 4, True)
    P.append(Part('pauldron.L', [(L, mats.steel('#8b8c90', rust=.35, dents=1.6, blood=.35)), (rivets([p for i in range(4) for p in around(A + ua * (.05 + .036 * i) * 1.22 + V(-.004, .012, 0), ua, (.106 - .003 * i) * 1.22, 5, -70, 170)], .0068), brass)], lambda p: [('clav.L', .4), ('arm.L', .6)], 1700, .0055, uv=1.15, cull=False))
    Rp = flip(pauldron(1.0, 3, False))
    P.append(Part('pauldron.R', [(Rp, dark)], lambda p: [('clav.R', .4), ('arm.R', .6)], 1100, .0055, cull=False))

    # Arms
    fo = frame(-fa, (0, 0, 1))
    van = both(shell(limb(E + fa * .03, W - fa * .01, .058, .043), .005), cyl(E + fa * .045, W - fa * .015, .09))
    cuff = lame(W - fa * .02, fa, .050, -.075, .012, .004, .30)
    cop = blend(.012, egg(E + V(.012, .0, -.012), (.060, .066, .066)), limb(E + V(.02, 0, -.03), E + V(.075, .02, -.085), .026, .004))
    wing = both(shell(egg(E + V(.0, 0, .0), (.085, .095, .085)), .004), box(E + H.out * .06, (.05, .055, .055), .02, fo))
    P.append(Part('armplate', [(union(van, cuff), plate), (union(cop, wing), dark), (rivets(around(W - fa * .06, fa, .056, 6), .005), brass)], ['arm.L', 'fore.L'], 950, .0055, mirror=True, cull=False))
    palm, fing = fist(r, 1.12, .0135)
    kn_plate = both(shell(egg(G + H.out * .02, (.056, .060, .064), np.stack([H.out, H.d, H.up], 1).astype(F)), .004), half(-H.out, -float(np.dot(G, H.out)) - .012))
    P.append(Part('gauntlet', [(palm, lea), (union(fing, kn_plate), dark)], 'hand.L', 950, .0042, uv=1.1, mirror=True, cull=False))

    # Legs
    th, sh = unit(kn - hip), unit(an - kn)
    cui = both(shell(limb(hip + th * .06, kn, .102, .070, .006, .3), .005), both(cyl(hip + th * .10, kn - th * .045, .2), half((0, 0, -1), .025)))
    gre = both(shell(blend(.02, limb(kn, an, .064, .052, .014, .3), limb(kn + V(0, -.05, .058), an + V(0, .05, .045), .008, .006)), .005), cyl(kn + sh * .055, an - sh * .015, .2))
    pol = blend(.012, egg(kn + V(0, .0, .016), (.066, .070, .066)), limb(kn + V(0, 0, .06), kn + V(0, .004, .105), .024, .004))
    fan = both(shell(egg(kn + V(.0, 0, .0), (.092, .085, .085)), .004), box(kn + V(.07, 0, -.01), (.04, .05, .055), .02))
    P.append(Part('legplate', [(union(cui, gre), plate), (union(pol, fan), dark)], ['leg.L', 'shin.L'], 1150, .006, mirror=True, cull=False))
    d = unit(V(toe[0] - an[0], 0, toe[2] - an[2]))
    shoe = blend(.03, egg(an + V(0, -.02, -.005), (.050, .070, .062)), limb(an + V(0, -.045, .02), V(toe[0], .040, toe[2] - .01), .046, .038), limb(V(toe[0], .034, toe[2]), V(toe[0] + .01, .024, toe[2] + .085), .034, .012))
    shoe = cut(shoe, half((0, 1, 0), .002))
    sab = [both(shell(grow(shoe, .003), .005), cyl(an + V(0, -.05, 0) + d * (z - .018) + V(0, .02, 0), an + V(0, -.05, 0) + d * (z + .020), .15)) for z in (.03, .065, .10, .135, .165)]
    P.append(Part('sabaton', [(shoe, lea), (union(*sab), dark)], 'foot.L', 700, .0055, uv=.8, mirror=True, cull=False))

    # Great helm
    hc = V(0, 1.735, .012)
    prof = [(-.175, .098), (-.10, .108), (.02, .112), (.075, .106), (.118, .082), (.135, .055)]
    body = stretch(lathe((0, 0, 0), (0, 1, 0), prof), (1, 1, 1.16))
    face = both(body, half((0, .22, 1), .118))  # flattened, slightly pointed front
    face = blend(.012, face, limb((0, .10, .112), (0, -.16, .128), .012, .016))
    slit = sym(box((.052, .012, .125), (.040, .0075, .035), .003, rot(0, 18, -5)))
    holes = [sym(cyl((x, y, .092 - x * .35), (x, y, .3), .0056)) for x in (.030, .052, .074) for y in (-.055, -.085, -.115)]
    helm = cut(grow(face, .006), slit, *holes, cyl((0, -.3, 0), (0, -.170, 0), .2))
    band = union(sym(box((.050, .036, .119), (.056, .010, .010), .004, rot(0, 22, -5))), box((0, -.02, .128), (.012, .13, .012), .005), stretch(ring((0, .070, 0), (0, 1, 0), .110, .007, 1.6), (1, 1, 1.12)), stretch(ring((0, -.165, 0), (0, 1, 0), .101, .008, 1.3), (1, 1, 1.16)))
    glow = sym(egg((.036, .010, .103), (.010, .0045, .006)))
    crown = stretch(ring((0, .112, 0), (0, 1, 0), .100, .0075, 1.5), (1, 1, 1.1))
    spikes = [limb(V(*p) , V(*p) * V(1.12, 1, 1.12) + V(0, .052, 0), .006, .0012) for p in around((0, .112, 0), (0, 1, 0), .100, 9, 20, 340, squash=1.1)]
    waxes, wicks, flames = [], [], []
    for i, (x, z, h) in enumerate(((0, .0, .105), (.045, .03, .07), (-.040, .035, .085), (.04, -.045, .055), (-.045, -.035, .065), (0, .068, .045))):
        base = V(x, .128 - 1.6 * (x * x + z * z) ** 1 * 3, z)
        b, w = candle(base, h, .0135)
        waxes.append(b)
        wicks.append(w)
        flames.append(hc + base + V(0, h + .02, 0))
    RIG.meta['flames'] = [[round(float(a), 4) for a in f] for f in flames]
    m = lambda f: move(f, hc)
    P.append(Part('helm', [(m(helm), mats.steel('#8f9094', rust=.35, dents=1.4)), (m(union(band)), brass), (m(union(crown, *spikes)), dark), (m(union(*waxes)), mats.wax())], 'head', 2600, .0042, uv=1.55, cull=False))
    P.append(Part('wicks', [(m(union(*wicks)), mats.glow('#ffca70')), (m(glow), mats.glow('#ff8a3a', .55))], 'head', 160, .003, uv=.8, cull=False))
    gor = [lame((0, y, -.004), (0, 1, .06), R, -.030, .028, .0045, .16) for y, R in ((1.545, .088), (1.51, .108))]
    P.append(Part('gorget', [(union(*gor), dark), (limb((0, 1.45, -.01), (0, 1.64, 0), .062, .058), mail)], ['chest', 'neck'], 520, .006, uv=.9))

    # Half cape, torn, hung from the right shoulder
    ys = (.42, .75, 1.10, 1.40, 1.50)
    cape = sheet(ys, (-.300, -.270, -.225, -.165, -.105), (.27, .25, .215, .175, .13), bend=-.55, folds=(.021, 24), rag=.24, holes=.5, seed=21, xs=(-.05, -.045, -.04, -.03, -.03))
    P.append(Part('cape', [(cape, mats.cloth('#33201c', blood=.2, grime=.9))], along(['chest', 'cape1', 'cape2', 'cape3', 'cape4'], [(0, 1.52, -.1), (0, 1.45, -.15), (0, 1.15, -.21), (0, .85, -.25), (0, .55, -.29), (0, .3, -.31)]), 900, .0075, uv=.75, cull=False))
    roll = tube(curve([(-.20, 1.50, .06), (-.13, 1.535, .06), (-.05, 1.50, -.09), (.06, 1.50, -.115), (.16, 1.52, -.06)], 6), .026, .01)
    P.append(Part('cloak roll', [(bump(roll, lambda p: .006 * noise(p, (.02, .05, .02), 3)), mats.fur())], 'chest', 420, .006, uv=.8))

    # Tether on a chain round the neck
    P.append(Part('chain', [(chain([(-.10, 1.49, .10), (-.06, 1.42, .165), (0, 1.375, .188), (.06, 1.42, .165), (.10, 1.49, .10)], .021, .0036), mats.steel('#6b6560', rust=.4, dents=0))], 'chest', 700, .0032, uv=.6, cull=False))
    P.append(tether_part((0, 1.295, .205), 'chest', 1.05))
    return P


def props():
    """Held items, sculpted around their own grip. y runs along the weapon."""
    P = []
    st = mats.steel('#9a9ca2', rust=.22, dents=.8, rough=.26, blood=.45)

    def blade(p):
        y = p[:, 1]
        w = np.interp(y, [.10, .16, .70, .90, 1.02], [.033, .036, .031, .024, .001])
        nick = .010 * np.clip(noise(np.stack([y, np.sign(p[:, 0]) * 3, 0 * y], 1).astype(F), .035, 6) - .35, 0, 1) * 2
        x = np.abs(p[:, 0]) - w + nick
        z = np.abs(p[:, 2])
        t = .0085 * np.clip(1 - np.abs(p[:, 0]) / np.maximum(w, .004), 0, 1) ** .7
        full = np.where((np.abs(p[:, 0]) < .008) & (y < .62), .003, 0)
        return np.maximum(np.maximum(x, (z - t + full) * .75), np.maximum(.09 - y, y - 1.02))
    guard = union(tube([(-.125, .118, 0), (-.07, .098, 0), (0, .092, 0), (.07, .098, 0), (.125, .118, 0)], [.010, .010, .015, .010, .010], .01), ball((-.13, .120, 0), .0165), ball((.13, .120, 0), .0165), box((0, .095, 0), (.028, .02, .02), .008))
    grip = bump(limb((0, -.095, 0), (0, .085, 0), .0155, .0165), lambda p: .0025 * np.sin(p[:, 1] * 330))
    pommel = union(egg((0, -.125, 0), (.029, .027, .020)), ring((0, -.125, 0), (0, 0, 1), .025, .006))
    P.append(Part('blade', [(blade, st)], 'weapon', 520, .0045, uv=1.3, cull=False))
    P.append(Part('hilt', [(union(guard, pommel), mats.brass()), (grip, mats.leather('#2c1b13'))], 'weapon', 620, .004, uv=1.0, cull=False))

    # Tower shield: a door, taken off its hinges and banded in iron
    def outline(p):
        x, y = np.abs(p[:, 0]), p[:, 1]
        w = np.interp(y, [-.62, -.45, -.1, .42, .50], [.03, .19, .275, .285, .255])
        return np.maximum((x - w) * .9, np.maximum(-.62 - y, y - .50 - .35 * (.08 - x * x)))
    curve_z = lambda p: p[:, 2] + .55 * p[:, 0] ** 2 + .05 * p[:, 1] ** 2
    slab = lambda t, off=0.0: (lambda p: np.abs(curve_z(p) - off) * .9 - t)
    board = both(slab(.011), outline, .006)
    split = cut(board, box((.17, .40, 0), (.012, .16, .2), .004, rot(0, 0, 14)), box((-.22, -.2, 0), (.010, .10, .2), .004, rot(0, 0, -25)))
    rim = both(slab(.019), both(outline, lambda p: -outline(p) - .024))
    b1 = both(slab(.018), both(outline, lambda p: np.abs(p[:, 1] - .27) - .024))
    b2 = both(slab(.018), both(outline, lambda p: np.abs(p[:, 1] + .20) - .024))
    boss = both(blend(.01, egg((0, .04, .02), (.088, .088, .062)), cyl((0, .04, -.0), (0, .04, .026), .115, .006)), half((0, 0, -1), .01))
    spike = limb((0, .04, .06), (0, .04, .15), .024, .002)
    nails = [(x, y, -.55 * x * x - .05 * y * y + .021) for y in (.27, -.20) for x in np.linspace(-.23, .23, 7)]
    nails += [(s * (np.interp(y, [-.62, -.45, -.1, .42], [.03, .19, .275, .285]) - .012), y, -.55 * .07 + .015) for y in np.linspace(-.35, .4, 7) for s in (-1, 1)]
    bar = union(tube([(0, -.06, -.02), (0, -.055, -.058), (0, .055, -.058), (0, .06, -.02)], .010), strap([(-.12, .10, -.03), (-.1, .1, -.07), (.0, .1, -.085), (.1, .1, -.07), (.12, .10, -.03)], .02, .004))
    mark = lambda q: sigil(q, (0, .02), 2.3) * (q[:, 2] > -.06)
    paint = mats.wood('#4a3726', 1, planks=.095)
    red = mats.cloth('#6a1b14', sigil=lambda q: sigil(q, (0, .04), 2.35), grime=.8, blood=.2)

    def painted(s):
        c, r, m, g = paint.shade(s)
        c2, *_ = red.shade(s)
        k = step(-.15, .15, fbm(s.q, .10, 5, 9) + .12) * (s.q[:, 2] > -.55 * s.q[:, 0] ** 2 - .05 * s.q[:, 1] ** 2)
        return mix(c, c2, k * .85), r, m, g
    P.append(Part('shield', [(split, mats.Mat(painted, paint.detail)), (union(rim, b1, b2, boss, spike), mats.steel('#5e5d60', rust=.5, dents=1.8)), (rivets(nails, .0085), mats.brass()), (bar, mats.leather())], 'off', 1700, .0065, uv=1.1, cull=False))
    hangs = [box((x, -.345 + dy, -.0 + .015 - .55 * x * x), (.022, .055, .0022), .001, rot(4, 0, a)) for x, dy, a in ((-.10, 0, 5), (.12, .02, -7))]
    P.append(Part('writs', [(union(*hangs), mats.parchment(9)), (union(egg((-.10, -.29, .022), (.015, .014, .007)), egg((.12, -.27, .018), (.015, .014, .007))), mats.wax('#6d1512'))], 'off', 200, .004, cull=False))
    return P
