"""What a Druid turns into: a bear the size of a cart, with the druid's antlers and the forest still growing on it."""
from cast.beast import *

J = joints(
    hips=(0, .88, -.52), spine=(0, .93, -.20), chest=(0, .93, .22), neck=(0, 1.00, .50), head=(0, 1.06, .68), crown=(0, 1.24, .70), jaw=(0, 1.02, .76), chin=(0, .95, .98),
    clav=(.09, .98, .34), arm=(.235, .84, .38), elbow=(.26, .50, .26), wrist=(.255, .13, .34), grip=(.255, .04, .42),
    hip=(.20, .80, -.52), knee=(.255, .46, -.36), ankle=(.245, .17, -.56), toe=(.25, .035, -.42),
    back1=(0, .95, -.78), back2=(0, .90, -.88), back3=(0, .80, -.95), muzzle=(0, 1.02, 1.0))
RIG = Rig(J, beast=True, height=1.75, weapon='bear', chest=[0, .85, .62])


def parts():
    P = []
    add = lambda *a, **k: P.append(Part(*a, **k))
    # Pale, so the browser can dye it to the druid's people.
    pelt = mats.fur('#4a4038', '#b3a390')
    t = tufts(.020, 3, (.05, .07, .11))
    body = blend(.12, egg((0, .88, .22), (.310, .330, .370)), egg((0, .88, -.18), (.290, .300, .360)), egg((0, .86, -.52), (.280, .300, .270)), egg((0, 1.14, .22), (.190, .150, .230)), limb((0, 1.02, .40), (0, 1.05, .62), .220, .165))
    add('body', [(bump(body, t), pelt)], ['hips', 'spine', 'chest', 'neck'], 2100, .0190, uv=.58)
    H = V(0, 1.06, .72)
    m = lambda f: move(f, H, rot(10, 0, 0), 1.45)
    f = blend(.035, egg((0, .015, -.02), (.098, .092, .100)), limb((0, -.008, .06), (0, -.022, .155), .054, .040), sym(egg((.056, -.020, .020), (.050, .056, .060))))
    f = blend(.014, f, sym(limb((.014, .050, .072), (.056, .054, .030), .018, .016)), egg((0, .0, .172), (.028, .022, .020)))
    f = cut(f, sym(egg((.040, .026, .088), (.013, .009, .018), rot(0, 20, 14))), sym(ball((.012, -.002, .190), .0065)), k=.008)
    ears = sym(cut(egg((.082, .098, -.035), (.036, .038, .018), rot(0, 20, -20)), egg((.084, .098, -.020), (.022, .024, .012), rot(0, 20, -20)), k=.008))
    f = bump(blend(.014, f, ears), tufts(.004, 6, (.018, .02, .035)))
    up = fangs([((s * x, -.040, z), (s * x * .98, -.040 - h, z + .006)) for s in (-1, 1) for x, z, h in ((.026, .150, .046), (.011, .168, .016), (.036, .115, .018), (.042, .085, .018))], .0072)
    add('head', [(m(f), pelt), (m(egg((0, .006, .186), (.023, .017, .013))), mats.leather('#0d0a0c', rough=.35)), (m(up), mats.bone('#c4b283')), (m(sym(ball((.040, .024, .080), .0105))), mats.glow('#a6e84a', .95))], 'head', 1900, .0085, uv=1.0)
    jw = blend(.02, limb((0, -.062, .03), (0, -.070, .135), .042, .028), sym(limb((.048, -.045, .01), (.020, -.066, .13), .024, .016)))
    low = fangs([((s * x, -.055, z), (s * x, -.055 + h, z + .004)) for s in (-1, 1) for x, z, h in ((.019, .138, .036), (.026, .105, .015), (.031, .080, .015))], .0068)
    add('jaw', [(m(jw), pelt), (m(low), mats.bone('#c4b283')), (m(tube(curve([(0, -.044, .03), (0, -.040, .10), (.004, -.052, .145)], 4), np.linspace(.022, .014, 9))), mats.skin('#7a3038', '#3a0f16', wet=.6))], 'jaw', 760, .0080, uv=.9, cull=False)
    add('foreleg', [(leg_front(J, .092, tufts(.012, 4, (.04, .05, .06))), pelt)], ['clav.L', 'arm.L', 'fore.L'], 620, .0150, uv=.58, mirror=True, cull=False)
    add('hindleg', [(leg_hind(J, .098, tufts(.012, 5, (.04, .05, .06))), pelt)], ['hips', 'leg.L', 'shin.L'], 620, .0160, uv=.58, mirror=True, cull=False)
    a, b = paw(V(J['wrist']) + V(0, -.065, .045), 2.2, 5)
    add('forepaw', [(blend(.03, a, limb(J['wrist'], V(J['wrist']) + V(0, -.05, .03), .058, .066)), pelt), (b, mats.bone('#8d8068'))], 'hand.L', 620, .0100, uv=.62, mirror=True, cull=False)
    a, b = paw(V(J['toe']) + V(0, .035, -.02), 2.1, 5)
    add('hindpaw', [(blend(.03, a, limb(J['ankle'], V(J['toe']) + V(0, .05, -.03), .056, .062)), pelt), (b, mats.bone('#8d8068'))], 'foot.L', 620, .0100, uv=.62, mirror=True, cull=False)
    add('tail', [(bump(tube([J['back1'], J['back2'], J['back3']], [.07, .06, .03]), tufts(.01)), pelt)], ['hips', 'back1'], 160, .0150, uv=.5, cull=False)
    # The druid's own antlers, moss and mushrooms came along
    ant = []
    beam = curve([(.055, .105, .010), (.130, .190, -.060), (.215, .280, -.090), (.240, .400, -.050), (.195, .500, .020)], 7)
    ant.append(tube(beam, np.linspace(.0210, .0060, len(beam)), .008))
    for i, d, L in ((3, V(.15, .4, .9), .12), (10, V(.75, .65, .15), .13), (16, V(.85, .55, -.1), .14), (22, V(.7, .7, .35), .10)):
        q = beam[i]
        ant.append(tube(curve([q, q + unit(d) * L * .55, q + unit(d) * L + V(0, L * .35, 0)], 4), np.linspace(.0150, .0030, 9)))
    add('antlers', [(m(sym(blend(.008, *ant))), mats.bone('#a5946c', '#3a2c1c', cracks=.9))], 'head', 1100, .0080, uv=.75, cull=False)
    moss = blend(.05, egg((0, 1.27, .16), (.200, .075, .250)), egg((.13, 1.17, -.12), (.150, .070, .190)), egg((-.15, 1.14, -.20), (.140, .070, .190)), egg((0, 1.20, .47), (.130, .070, .140)))
    drip = union(*[tube([(x, y, z), (x * 1.12, y - .09, z), (x * 1.14, y - .09 - L, z)], [.028, .024, .004]) for x, y, z, L in ((.24, 1.12, .18, .14), (.26, 1.08, -.02, .10), (-.25, 1.12, .20, .16), (-.27, 1.06, -.12, .13), (.20, 1.12, .36, .10), (-.19, 1.12, .40, .13))])
    caps = [lathe(c, unit(V(*n)), [(-.01, .012), (.0, .045 * s), (.018, .040 * s), (.032, .004)]) for c, n, s in (((.10, 1.36, .12), (.2, 1, 0), 1.0), ((.02, 1.36, .02), (-.1, 1, 0), 1.4), ((-.09, 1.35, .16), (-.3, 1, .1), .9), ((-.16, 1.24, -.16), (-.4, 1, 0), 1.2))]
    add('moss', [(bump(blend(.02, moss, drip), lambda p: .022 * noise(p, (.05, .07, .05), 3)), mats.fur('#1f2c14', '#7d9a44')), (union(*caps), mats.glow('#a6e84a', .4))], ['spine', 'chest', 'neck', 'hips'], 1300, .0150, uv=.55, cull=False)
    return P
