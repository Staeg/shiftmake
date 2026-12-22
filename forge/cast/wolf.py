"""Wolf: gaunt, scarred, and a little too long in the jaw."""
from cast.beast import *

J = joints(
    hips=(0, .70, -.36), spine=(0, .73, -.12), chest=(0, .71, .14), neck=(0, .80, .33), head=(0, .90, .47), crown=(0, 1.02, .50), jaw=(0, .875, .52), chin=(0, .84, .72),
    clav=(.04, .74, .24), arm=(.115, .63, .29), elbow=(.125, .40, .18), wrist=(.125, .085, .24), grip=(.125, .03, .30),
    hip=(.105, .64, -.36), knee=(.135, .42, -.22), ankle=(.125, .215, -.43), toe=(.13, .025, -.34),
    back1=(0, .74, -.50), back2=(0, .60, -.70), back3=(0, .42, -.84), muzzle=(0, .87, .74))
RIG = Rig(J, beast=True, height=1.12, weapon='wolf', chest=[0, .66, .36])


def parts():
    P = []
    add = lambda *a, **k: P.append(Part(*a, **k))
    pelt = mats.fur('#221f22', '#7f7a74')
    t = tufts(.013)
    body = blend(.07, egg((0, .67, .16), (.150, .190, .230)), egg((0, .71, -.12), (.108, .120, .220)), egg((0, .69, -.36), (.125, .140, .150)), limb((0, .78, .24), (0, .89, .42), .118, .086))
    ribs = sym(union(*[tube(curve([(.05, .83, .14 - .065 * i), (.140, .72, .15 - .065 * i), (.118, .58, .18 - .06 * i)], 4), .012) for i in range(4)]))
    spine = union(*[ball((0, .822 - .012 * abs(i - 3), .10 - .075 * i), .021) for i in range(8)])
    body = blend(.018, body, ribs, spine)
    add('body', [(bump(body, t), pelt)], ['hips', 'spine', 'chest', 'neck'], 1900, .0125, uv=.8)
    # Hackles stand up from the brow to the shoulders
    hack = []
    for i in range(16):
        k = i / 15
        x = .05 * ((i * 7) % 5 - 2) / 2
        a = V(x, .99 - .16 * k, .42 - .46 * k)
        hack.append(tube(curve([a, a + V(x * .4, .075, -.045), a + V(x * .6, .085, -.125)], 3), [.030, .028, .024, .017, .011, .006, .002]))
    ruff = sym(union(*[tube(curve([V(.085, .86 - .05 * i, .40 - .02 * i), V(.135, .80 - .06 * i, .33 - .02 * i), V(.140, .72 - .06 * i, .25 - .02 * i)], 3), np.linspace(.040, .006, 7)) for i in range(4)]))
    add('hackles', [(bump(blend(.012, *hack), tufts(.006, 5)), mats.fur('#121014', '#5e5854')), (bump(ruff, t), pelt)], ['spine', 'chest', 'neck', 'head'], 1500, .0100, uv=.75, cull=False)
    H = V(0, .90, .50)
    m = lambda f: move(f, H, rot(8, 0, 0))
    skull_ = blend(.035, egg((0, .015, -.01), (.086, .078, .100)), limb((0, .0, .05), (0, -.012, .205), .056, .034), sym(egg((.050, -.018, .035), (.040, .045, .060))))
    brow = sym(limb((.014, .048, .080), (.060, .050, .030), .017, .015))
    f = blend(.014, skull_, brow, egg((0, .004, .220), (.026, .022, .022)))
    f = cut(f, sym(egg((.040, .026, .085), (.016, .010, .018), rot(0, 20, 20))), sym(ball((.012, .004, .240), .007)), k=.008)
    ears = sym(cut(limb((.060, .070, -.035), (.090, .200, -.065), .040, .005), limb((.066, .080, -.012), (.090, .180, -.048), .025, .003), k=.01))
    f = bump(blend(.014, f, ears), tufts(.004, 6, (.015, .02, .035)))
    scar = lambda s, c: mix(c, mats.rgb('#7d5a50'), step(.006, .002, np.abs((s.q[:, 0] + .035) + (s.q[:, 1] - .93) * .5)) * step(.52, .56, s.q[:, 2]))
    up = fangs([((s * x, -.022, z), (s * x * .98, -.022 - h, z + .008)) for s in (-1, 1) for x, z, h in ((.024, .205, .044), (.012, .222, .018), (.034, .165, .020), (.039, .135, .022), (.043, .105, .020))])
    add('head', [(m(f), mats.painted(pelt, scar)), (m(egg((0, .008, .236), (.021, .016, .015))), mats.leather('#0d0a0c', rough=.35)), (m(up), mats.bone('#c4b283')), (m(sym(ball((.040, .024, .076), .0125))), mats.glow('#ffb43a', .95))], 'head', 2000, .0060, uv=1.35)
    jw = blend(.02, limb((0, -.045, .03), (0, -.052, .185), .036, .020), sym(limb((.040, -.030, .02), (.018, -.050, .17), .020, .013)))
    low = fangs([((s * x, -.040, z), (s * x, -.040 + h, z + .004)) for s in (-1, 1) for x, z, h in ((.018, .185, .034), (.024, .150, .017), (.029, .120, .018), (.032, .09, .016))])
    tongue = tube(curve([(0, -.030, .05), (0, -.028, .14), (.004, -.040, .195)], 4), np.linspace(.018, .012, 9), 0)
    add('jaw', [(m(jw), pelt), (m(low), mats.bone('#c4b283')), (m(tongue), mats.skin('#7a3038', '#3a0f16', wet=.6))], 'jaw', 900, .0056, uv=1.2, cull=False)
    add('foreleg', [(leg_front(J, .048, tufts(.007, 4)), pelt)], ['clav.L', 'arm.L', 'fore.L'], 620, .0095, uv=.8, mirror=True, cull=False)
    add('hindleg', [(leg_hind(J, .052, tufts(.007, 5)), pelt)], ['hips', 'leg.L', 'shin.L'], 640, .0100, uv=.8, mirror=True, cull=False)
    a, b = paw(V(J['wrist']) + V(0, -.045, .035), 1.15)
    add('forepaw', [(blend(.02, a, limb(J['wrist'], V(J['wrist']) + V(0, -.04, .02), .030, .034)), pelt), (b, mats.bone('#2a2420'))], 'hand.L', 520, .0062, uv=.85, mirror=True, cull=False)
    a, b = paw(V(J['toe']) + V(0, .015, .0), 1.1)
    add('hindpaw', [(blend(.02, a, limb(J['ankle'], V(J['toe']) + V(0, .03, -.01), .029, .031)), pelt), (b, mats.bone('#2a2420'))], 'foot.L', 560, .0064, uv=.85, mirror=True, cull=False)
    tail = tube(curve([J['back1'], (0, .69, -.62), J['back2'], (0, .50, -.79), J['back3']], 5), [.040, .046, .052, .058, .064, .068, .072, .074, .076, .076, .074, .070, .064, .056, .046, .036, .026, .016, .008, .006, .004][:21], .02)
    add('tail', [(bump(tail, tufts(.018, 8, (.03, .06, .04))), pelt)], ['hips', 'back1', 'back2'], 560, .0110, uv=.65, cull=False)
    # A collar, from when it belonged to someone
    add('collar', [(ring((0, .825, .345), unit(V(0, .62, 1)), .112, .013, 1.7), mats.leather('#3a2116')), (union(*[limb(V(*q), V(*q) + unit(V(*q) - V(0, .825, .345)) * .052, .010, .001) for q in around((0, .825, .345), unit(V(0, .62, 1)), .118, 11)]), mats.steel('#57565a', rust=.6))], ['chest', 'neck'], 620, .0062, uv=.8, cull=False)
    return P
