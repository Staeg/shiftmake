"""The seven peoples. A race is told by its body, stance, skin and head, so none of those are ever hidden by a class.

Each body is worn by all fourteen outfits. `fit` tells the browser how far every
bone's girth differs from a human's, which is what outfits are cut for.
"""
import numpy as np

import mats
from kit import *
from rig import Hand, Rig, human

GREEN_BLOOD = '#38420a'


def build(leg=1.0, torso=1.0, arm=1.0, wide=1.0, hipw=1.0, foot=1.0, hunch=0.0, head=1.0, skull=1.0, back=.15, neck=1.0):
    """Joints made by stretching a human's. hunch pushes the upper back forward."""
    h = {k: np.array(v, float) for k, v in human().items()}
    hy = .98 * leg
    j = {}

    def up(p, x=1.0):
        t = (p[1] - .98) * torso
        return np.array([p[0] * x, hy + t, p[2] + hunch * max(0, t) ** 1.5 * 1.6])
    for k in ('hips', 'spine', 'chest', 'neck'):
        j[k] = up(h[k])
    j['neck'] = j['chest'] + (j['neck'] - j['chest']) * np.array([1, 1, 1])
    j['head'] = j['neck'] + (h['head'] - h['neck']) * neck + np.array([0, 0, hunch * .22])
    for k in ('crown', 'jaw', 'chin'):
        j[k] = j['head'] + (h[k] - h['head']) * skull
    j['clav'] = up(h['clav'], wide)
    j['arm'] = up(h['arm'], wide)
    for a, b in (('elbow', 'arm'), ('wrist', 'elbow'), ('grip', 'wrist')):
        j[a] = j[b] + (h[a] - h[b]) * arm * (head if a == 'grip' else 1)
    for k in ('hip', 'knee', 'ankle'):
        j[k] = h[k] * np.array([hipw, leg, 1])
    j['ankle'][1] = .095 * foot
    j['toe'] = np.array([j['ankle'][0] + .02 * foot, .03 * foot, j['ankle'][2] + .155 * foot])
    for i, y in enumerate((1.45, 1.15, .85, .55, .25)):
        t = up(np.array([0, y, 0])) if y > .98 else np.array([0, y * leg, 0])
        j[f'cape{i + 1}'] = np.array([0, t[1], t[2] - back - .03 - .025 * i])
    for s, z in (('front', 1), ('back', -1)):
        for i, y in enumerate((.98, .72, .42)):
            j[f'{s}{i + 1}'] = np.array([0, y * leg, z * (back - .02 + .012 * i)])
    j['trinket'] = np.array([.17 * hipw, .95 * leg, .05])
    j['trinket2'] = np.array([.19 * hipw, .75 * leg, .05])
    j['wing'] = up(np.array([.05, 1.42, -.10]))
    j['wing2'] = j['wing'] + np.array([.4, .3, -.15])
    return {k: tuple(v) for k, v in j.items()}


# Half widths and depths in metres: chest, waist, hips; limb radii; then the tone of the muscle.
HUMAN = dict(chest=(.172, .122), waist=(.132, .102), hips=(.146, .110), arm=.050, fore=.041, wrist=.028, thigh=.082, calf=.054, ankle=.036, neck=.054, tone=.55, belly=0.0, hand=1.0, foot=1.0, head=(.080, .115, .102))


def torso(J, g, muscles=True):
    """The trunk, from pelvis to shoulders."""
    c, w, h = g['chest'], g['waist'], g['hips']
    P = {k: V(v) for k, v in J.items()}
    up = unit(P['neck'] - P['chest'])
    L = float(np.linalg.norm(P['neck'] - P['chest']))
    S = float(np.linalg.norm(P['chest'] - P['hips']))
    R = frame(up)
    t = g['tone']
    mid = P['chest'] + up * L * .22
    ribs = egg(mid, (c[0], L * .92, c[1]), R)
    shoulders = sym(limb(P['chest'] + up * L * .55 + V(c[0] * .25, 0, -.01), P['arm'] + V(-.01, -.01, 0), c[1] * .72, g['arm'] * 1.25))
    waist = egg(P['spine'] * .62 + P['chest'] * .38, (w[0], S * .52, w[1]))
    pelvis = egg(P['hips'] + V(0, -.02, -.006), (h[0], S * .36, h[1]))
    seat = sym(egg(P['hips'] + V(h[0] * .5, -.075 * h[0] / .146, -h[1] * .45), (h[0] * .5, h[0] * .6, h[1] * .6)))
    f = blend(.09 * c[0] / .172, ribs, waist, pelvis, seat)
    f = blend(.06 * c[0] / .172, f, shoulders)
    trap = sym(limb(P['neck'] + V(.01, .01, -.01), P['arm'] + V(-.06, .02, -.02), g['neck'] * .78, g['arm'] * .8))
    f = blend(.05, f, trap)
    if g['belly']:
        b = g['belly']
        f = blend(.07, f, egg(P['spine'] + V(0, .01, w[1] * .55), (w[0] * 1.02, S * .5, w[1] * b)))
    if muscles and t > .2:
        k = c[0] / .172
        z = lambda x: c[1] * np.sqrt(max(.05, 1 - (x / c[0]) ** 2))
        pec = sym(egg(mid + R @ V(.075 * k, L * .22, z(.075 * k) * .80), (.082 * k, .060 * k, .036 * k * (.6 + t * .9)), R @ rot(10, 22, -10)))
        f = blend(.018 * k, f, pec)
        lat = sym(limb(mid + R @ V(c[0] * .86, L * .1, -.02), P['spine'] + V(w[0] * .75, .02, -.02), .034 * k * (.6 + t), .02 * k))
        f = blend(.04 * k, f, lat)
        if not g['belly']:
            ab = union(*[sym(egg(P['spine'] * (1 - a) + P['chest'] * a + V(.032 * k, 0, w[1] * (.88 + .07 * a)), (.033 * k, .031 * S / .33, .013 * k * (.5 + t)))) for a in (-.15, .28, .71)])
            f = blend(.026 * k, f, ab)
        spine = [P['hips'] + (P['chest'] - P['hips']) * a + V(0, 0, -w[1] * 1.03) for a in np.linspace(-.1, 1, 6)]
        f = cut(f, limb(P['hips'] + V(0, 0, -h[1] * 1.04), mid + R @ V(0, L * .3, -c[1] * 1.04), .010 * k, .010 * k), k=.035 * k)
        f = cut(f, limb(mid + R @ V(0, L * .55, c[1] * 1.03), P['spine'] + V(0, 0, w[1] * 1.03), .0035 * k, .0025 * k), k=.022 * k)
        clav = sym(limb(P['clav'] + V(-.02, .005, c[1] * .55), P['arm'] + V(-.03, .035, .01), .011 * k, .009 * k))
        f = blend(.016 * k, f, clav)
    return f


def upper_arm(J, g):
    A, E = V(J['arm']), V(J['elbow'])
    u = unit(E - A)
    r, t = g['arm'], g['tone']
    L = float(np.linalg.norm(E - A))
    k = r / .05
    delt = blend(.03 * k, egg(A + V(.006, .004, 0), (r * 1.32, r * 1.55, r * 1.35), frame(-u)), egg(A + u * L * .2 + V(.012 * k, 0, 0), (r * 1.05, L * .24, r * 1.1), frame(-u)))
    bi = egg(A + u * L * .56 + V(-.004, 0, r * .42), (r * .82, L * .27, r * (.62 + .35 * t)), frame(-u))
    tri = egg(A + u * L * .5 + V(.01 * k, 0, -r * .42), (r * .82, L * .30, r * (.62 + .30 * t)), frame(-u))
    return blend(.022 * k, limb(A, E, r, r * .80), delt, bi, tri)


def fore_arm(J, g):
    E, W = V(J['elbow']), V(J['wrist'])
    u = unit(W - E)
    r, t, L = g['fore'], g['tone'], float(np.linalg.norm(W - E))
    k = r / .041
    belly = egg(E + u * L * .26 + V(.008 * k, .004, .006), (r * (1.02 + .22 * t), L * .32, r * (1.06 + .2 * t)), frame(-u))
    return blend(.02 * k, limb(E, W, r * .92, g['wrist']), belly, ball(E + V(.004, 0, -r * .35), r * .72))


def thigh(J, g):
    H, K = V(J['hip']), V(J['knee'])
    u = unit(K - H)
    r, t, L = g['thigh'], g['tone'], float(np.linalg.norm(K - H))
    k = r / .082
    quad = egg(H + u * L * .42 + V(.012 * k, 0, r * .36), (r * .80, L * .40, r * .74), frame(-u))
    ham = egg(H + u * L * .40 + V(0, 0, -r * .35), (r * .78, L * .36, r * .70), frame(-u))
    knee = egg(K + V(0, .004, r * .28), (r * .50, r * .62, r * .46))
    return blend(.03 * k, limb(H + V(0, .02, 0), K, r * .98, r * .62), quad, ham, knee)


def shin(J, g):
    K, N = V(J['knee']), V(J['ankle'])
    u = unit(N - K)
    r, L = g['calf'], float(np.linalg.norm(N - K))
    k = r / .054
    calf = egg(K + u * L * .28 + V(0, 0, -r * .42), (r * .92, L * .28, r * .86), frame(-u))
    return blend(.024 * k, limb(K, N, r * .95, g['ankle']), calf, limb(K + V(0, -.02, r * .62), N + V(0, .03, g['ankle'] * .5), r * .32, g['ankle'] * .5))


def bare_foot(J, g, claw=0.0, toes=5):
    N, T = V(J['ankle']), V(J['toe'])
    s = g['foot']
    f = blend(.02 * s, egg(N + V(0, -.02 * s, -.012 * s), (.034 * s, .058 * s, .046 * s)), limb(N + V(0, -.045 * s, .02 * s), T + V(0, .004 * s, -.02 * s), .034 * s, .036 * s))
    f = blend(.018 * s, f, egg(T + V(0, .0, -.01 * s), (.047 * s, .026 * s, .04 * s)))
    xs = np.linspace(-.036, .036, toes) if toes > 3 else np.array([-.03, .0, .03])
    r = .0125 if toes > 3 else .019
    tip = [T + V(x * s, -.008 * s, (.047 - abs(x + .02) * .45) * s) for x in xs]
    f = blend(.006 * s, f, *[limb(T + V(x * s * .9, .0, .012 * s), q, r * s * 1.05, r * s * .85) for x, q in zip(xs, tip)])
    f = cut(f, half((0, 1, 0), -.001))
    nails = union(*[limb(q + V(0, .004 * s, .005 * s), q + V(0, -.004 * s, (.012 + claw) * s), r * s * .7, r * s * .2) for q in tip])
    return f, nails


def human_head(g, jaw=1.0, brow=1.0, nose=1.0, hook=0.0, cheek=1.0, lips=1.0, eye=(.031, .004, .0715, .0140), slant=0.0, gaunt=0.0, chin=1.0, long=1.0, socket=1.0):
    """A face in head space: centred on the skull, looking along +z. Returns (head, eyes)."""
    ex, ey, ez, er = eye
    cran = egg((0, .032, -.018), (.079, .087, .099))
    face = egg((0, -.030 * long, .026), (.061, .084 * long, .067))
    corner = sym(limb((.055, -.036 * long, .0), (.026 * chin, -.092 * long, .052), .021 * jaw, .020 * jaw))
    front = limb((-.018 * chin, -.095 * long, .058), (.018 * chin, -.095 * long, .058), .021 * jaw, .021 * jaw)
    f = blend(.030, cran, face, corner, front)
    ridge = sym(limb((.006, ey + .018, .090), (ex + .026, ey + .021 + slant * .35, .056), .0125 * brow, .0100 * brow))
    bone = sym(limb((.030, ey - .026, .076), (.066, ey - .012, .020), .0135 * cheek, .0105))
    f = blend(.016, f, ridge, bone)
    if gaunt:
        f = cut(f, sym(egg((.056, -.045 * long, .050), (.016, .026, .024), rot(0, 30, 14))), k=.026 * gaunt)
    f = cut(f, sym(egg((ex, ey - .001, .096), (.0205 * socket, .0135 * socket, .023), rot(0, 14, slant * 260))), k=.013)
    bridge = tube(curve([(0, ey + .012, .087), (0, ey - .006, .096 + .010 * hook), (0, -.026 * long, .108 + .012 * nose), (0, -.036 * long, .105 + .006 * nose)], 5), np.linspace(.0072, .0112, 16) * nose ** .5, .008)
    wings = sym(egg((.0095 * nose, -.034 * long, .096), (.0078 * nose, .0066, .0105)))
    f = blend(.008, f, bridge, wings)
    f = cut(f, sym(egg((.0068 * nose, -.0405 * long, .103), (.0032, .0032, .005))), k=.003)
    y = -.062 * long
    f = blend(.007, f, limb((-.019, y + .003, .083), (.019, y + .003, .083), .0068 * lips, .0068 * lips), limb((-.015, y - .009, .083), (.015, y - .009, .083), .0078 * lips, .0078 * lips), egg((0, -.098 * long, .074), (.016 * chin, .013, .013)))
    f = cut(f, tube([(-.027, y - .004, .078), (0, y - .002, .095), (.027, y - .004, .078)], .0017), k=.005)
    # Lids: a skin over the eye with a slit in it, narrower toward the outside.
    lid = shell(sym(ball((ex, ey, ez), er)), .0021, .006)

    def slit(p):
        x = np.abs(p[:, 0]) - ex
        o = (p[:, 1] - ey) - slant * x * 4
        return np.maximum(np.abs(o + .0005) - .0046 * np.sqrt(np.clip(1 - (x / (er * .98)) ** 2, 0, 1)) * socket ** 1.4, .02 - p[:, 2] + ez - .02)
    lids = cut(lid, slit)
    f = blend(.003, f, lids)
    return f, sym(ball((ex, ey, ez), er))


def ear(length=.0, lift=.0, back=.0, s=1.0):
    """Round for humans, drawn out to a point for others."""
    base = V(.076, .002, -.012)
    if not length:
        e = egg(base + V(.007, .0, -.004), (.0085, .029, .018), rot(0, 24, -8))
        return sym(cut(e, egg(base + V(.015, .002, .0), (.006, .019, .010), rot(0, 24, -8)), k=.005))
    tip = base + unit(V(1, lift, -back)) * length
    mid = (base + tip) / 2 + V(0, .010, 0)
    e = blend(.010, tube(curve([base + V(0, -.018 * s, 0), base + V(.02, -.012, -.005), mid + V(0, -.008, 0), tip], 5), np.linspace(.013 * s, .0025, 16)), tube(curve([base + V(0, .018 * s, -.004), mid + V(0, .012 * s, 0), tip], 5), np.linspace(.013 * s, .0025, 11)))
    n = unit(np.cross(tip - base, V(0, 1, 0)))
    if n[2] < 0:
        n = -n
    e = cut(e, limb(base + V(.012, 0, 0) + n * .012 * s, base * .3 + tip * .7 + n * .008 * s, .014 * s, .004), k=.007)
    return sym(e)


def jaw_bind(y0=-.057, long=1.0):
    def f(C, s):
        def g(p):
            q = (p - C) / s
            k = step(y0 * long, y0 * long - .010, q[:, 1]) * step(-.01, .045, q[:, 2])
            return [('head', 1 - k), ('jaw', k)]
        return g
    return f


class Race:
    def __init__(self, name, J, g, skin, **meta):
        self.name, self.J, self.g, self.skin = name, J, g, skin
        self.C = V(meta.pop('skull'))
        self.hs = g['head'][1] / HUMAN['head'][1]
        hj, h = human(), HUMAN
        ln = lambda a, b, j: float(np.linalg.norm(np.array(j[b], float) - np.array(j[a], float)))
        gain = lambda a, b: ln(a, b, J) / ln(a, b, hj)
        r = lambda k: g[k] / h[k]
        body = lambda k: (g[k][0] / h[k][0], g[k][1] / h[k][1])
        leg = J['hips'][1] / hj['hips'][1]
        c, w, hp = body('chest'), body('waist'), body('hips')
        w = (w[0], w[1] * (1 + .45 * max(0, g['belly'] - .5)))
        head = tuple(g['head'][i] / h['head'][i] for i in range(3))
        fit = {
            'hips': (hp[0], leg, hp[1]), 'spine': (w[0], gain('spine', 'chest'), w[1]), 'chest': (c[0], gain('chest', 'neck'), c[1]),
            'neck': (r('neck'), gain('neck', 'head'), r('neck')), 'head': head, 'jaw': head, 'clav': (r('arm'), gain('clav', 'arm'), r('arm')),
            'arm': (r('arm'), gain('arm', 'elbow'), r('arm')), 'fore': (r('fore'), gain('elbow', 'wrist'), r('fore')), 'hand': (g['hand'],) * 3,
            'leg': (r('thigh'), gain('hip', 'knee'), r('thigh')), 'shin': (r('calf'), gain('knee', 'ankle'), r('calf')), 'foot': (g['foot'],) * 3,
            'cape': (c[0], 1, 1), 'front': (hp[0], 1, 1), 'back': (hp[0], 1, 1), 'trinket': (hp[0], leg, hp[1]), 'wing': (c[0],) * 3,
        }
        self.RIG = Rig(J, race=name, skull=[round(float(x), 4) for x in self.C], fit={k: [round(float(x), 4) for x in v] for k, v in fit.items()}, **meta)

    def base(self, P, skip=(), claw=0.0, toes=5, grip=.019, finger=.0125, uvs=1.0, nail=None, under='#2e2620'):
        J, g, r, sk = self.J, self.g, self.RIG, self.skin
        nail = nail or mats.bone('#8d8068', '#3a2a22')
        add = lambda *a, **k: P.append(Part(*a, **k))
        if 'torso' not in skip:
            add('torso', [(torso(J, g), sk)], ['hips', 'spine', 'chest', 'neck', 'clav.L', 'clav.R', 'arm.L', 'arm.R'], 1300, .0085 * g['chest'][0] / .172, uv=.9 * uvs)
            add('neck', [(blend(.03, limb(V(J['neck']) + V(0, -.05, -.005), self.C + V(0, -.02, -.022) * self.hs, g['neck'], g['neck'] * .92), sym(limb(V(J['neck']) + V(.02, -.05, g['neck'] * .6), self.C + V(.052, -.03, -.01) * self.hs, .011, .011))), sk)], ['chest', 'neck', 'head'], 260, .008, uv=.9 * uvs)
            add('upperarm', [(upper_arm(J, g), sk)], ['clav.L', 'arm.L', 'fore.L'], 460, .0075, uv=.95 * uvs, mirror=True)
            add('forearm', [(fore_arm(J, g), sk)], ['arm.L', 'fore.L'], 380, .0068, uv=1.0 * uvs, mirror=True)
            add('thigh', [(thigh(J, g), sk)], ['hips', 'leg.L', 'shin.L'], 420, .009, uv=.65 * uvs, mirror=True)
            add('shin', [(shin(J, g), sk)], ['leg.L', 'shin.L'], 380, .008, uv=.7 * uvs, mirror=True)
        ft, nails = bare_foot(J, g, claw, toes)
        add('foot', [(ft, sk), (nails, nail)], 'foot.L', 560, .0060 * g['foot'], uv=.75 * uvs, mirror=True, cull=False)
        s = g['hand']
        palm, fing = fist(r, s, finger, claw=claw * .8, grip=grip)
        add('fist.R', [(flip(blend(.007 * s, palm, fing)), sk)], 'hand.R', 760, .0046 * s, uv=1.1 * uvs, cull=False)
        add('fist.L', [(blend(.007 * s, palm, fing), sk)], 'hand.L', 760, .0046 * s, uv=1.1 * uvs, cull=False)
        op, tips = open_hand(r, s, finger * .88, .012 + claw)
        add('open.L', [(op, sk), (tips, nail)], 'hand.L', 760, .0044 * s, uv=1.1 * uvs, cull=False, ghost=True)
        # Short breeches: nobody goes to war bare, whatever the outfit leaves open.
        k = g['hips'][0] / .146
        hip = V(J['hips'])
        tr = blend(.05 * k, both(torso(J, g, False), lambda p: p[:, 1] - hip[1] - .02 * k), sym(both(thigh(J, g), lambda p: V(J['knee'])[1] + (hip[1] - J['knee'][1]) * .42 - p[:, 1])))
        hem = J['knee'][1] + (hip[1] - J['knee'][1]) * .42
        folds = lambda p: .007 * k * (np.sin(np.arctan2(np.abs(p[:, 0]) - J['hip'][0], p[:, 2]) * 7 + 5 * noise(p, .09, 3)) + .8)
        trousers = both(shell(bump(tr, folds), .014 * k, .05), both(lambda p: p[:, 1] - hip[1] - .035 * k, lambda p: hem + .014 * noise(p, .025, 4) - p[:, 1]))
        add('breeches', [(trousers, mats.cloth(under, grime=.9))], lambda p: [('hips', step(-.16 * k, .0, p[:, 1] - hip[1]) + .12), ('leg.L', step(-.01, .05, p[:, 0]) * step(.0, -.14 * k, p[:, 1] - hip[1])), ('leg.R', step(-.01, .05, -p[:, 0]) * step(.0, -.14 * k, p[:, 1] - hip[1]))], 620, .0085 * k, uv=.6 * uvs, cull=False)
        return P

    def m(self, f):
        return move(f, self.C, s=self.hs)

    def parts(self):
        return HEADS[self.name](self)


def band(p, x0, x1, y0, y1, soft=.004):
    return step(x0 - soft, x0 + soft, p[:, 0]) * step(x1 + soft, x1 - soft, p[:, 0]) * step(y0 - soft, y0 + soft, p[:, 1]) * step(y1 + soft, y1 - soft, p[:, 1])


def face_paint(race, brows=None, stubble=None, lips=None, shadow=.5, more=None, ey=.004, ex=.031, slant=0.0):
    """Brows, stubble and lip colour painted on in head space."""
    C, hs = race.C, race.hs

    def paint(s, c):
        q = (s.q - C) / hs
        ax = np.abs(q[:, 0])
        front = step(.02, .05, q[:, 2])
        if shadow:
            d = np.sqrt(((ax - ex) / .024) ** 2 + ((q[:, 1] - ey) / .017) ** 2)
            c = mix(c, c * V(.42, .30, .32), front * step(1.25, .55, d) * shadow)
        if brows:
            line = (q[:, 1] - ey - .0215 - slant * (ax - ex) * 1.3 + 2.0 * (ax - ex - .004) ** 2 * 4)
            h = step(.0052, .0020, np.abs(line)) * step(.006, .012, ax) * step(ex + .030, ex + .018, ax) * front
            c = mix(c, mats.rgb(brows), h * np.clip(.75 + .5 * noise(s.q, (.0022, .006, .003), 5), 0, 1))
        if stubble:
            k = step(-.030, -.055, q[:, 1]) * step(-.02, .02, q[:, 2]) * step(-.130, -.100, q[:, 1]) + step(.028, .010, ax) * band(q, -.03, .03, -.056, -.045) * front
            k = np.clip(k, 0, 1) * (1 - step(.024, .014, ax) * band(q, -.03, .03, -.078, -.057) * front)
            c = mix(c, mats.rgb(stubble), np.clip(k * (.45 + .6 * noise(s.q, .0024, 8)), 0, 1) * .7)
        if lips:
            k = step(.024, .012, ax) * band(q, -.03, .03, -.079, -.053) * front
            c = mix(c, mats.rgb(lips), k * .55)
        return more(s, c, q) if more else c
    return paint


HEADS = {}


def head_of(name):
    def d(f):
        HEADS[name] = f
        return f
    return d


@head_of('human')
def _(R):
    """Gaunt veterans: scars, stubble, cropped dark hair."""
    P, m = [], R.m
    f, eyes = human_head(R.g, jaw=1.08, brow=1.2, nose=1.1, gaunt=.35, chin=1.1)
    f = blend(.006, f, ear())
    scar = lambda q: step(.0045, .0015, np.abs((q[:, 0] - .036) + (q[:, 1] + .02) * .45 + .003 * np.sin(q[:, 1] * 160))) * band(q, 0, .09, -.062, .058) * step(.03, .05, q[:, 2])
    paint = face_paint(R, brows='#2a1b12', stubble='#2c211b', lips='#6d3f38', shadow=.3, more=lambda s, c, q: mix(c, mats.rgb('#b98476'), scar(q) * .7))
    P.append(Part('head', [(m(f), mats.painted(R.skin, paint)), (m(eyes), mats.eye((R.C[0] + .031, R.C[1] + .004, 0), '#5c6d74', '#7d7566'))], jaw_bind()(R.C, R.hs), 1900, .0042, uv=2.0))
    cap = egg((0, .036, -.022), (.084, .091, .103))
    cap = bump(cap, lambda p: .0055 * np.sin(p[:, 0] * 210 + 5 * noise(p, .04, 3)) + .004 * noise(p, (.006, .02, .02), 5))
    hair = both(shell(cap, .004, .012), lambda p: -(p[:, 1] - .062 + .62 * np.clip(-p[:, 2] + .055, 0, .13) * 1.35))
    tail = tube(curve([(0, .055, -.112), (.004, .02, -.138), (.0, -.045, -.135)], 5), np.linspace(.020, .006, 11), .01)
    P.append(Part('hair', [(m(blend(.012, hair, bump(tail, lambda p: .003 * np.sin(p[:, 0] * 500)))), mats.fur('#1d140f', '#5a4331'))], 'head', 620, .0052, uv=1.2, cull=False, ghost=True))
    return R.base(P)


@head_of('elf')
def _(R):
    """Tall and too thin: porcelain skin, blade ears, hair like cold metal, veins of dull gold where they have been mended."""
    P, m = [], R.m
    f, eyes = human_head(R.g, jaw=.80, brow=.75, nose=.85, cheek=1.25, lips=.85, eye=(.033, .005, .0725, .0158), slant=.075, gaunt=1.0, chin=.7, long=1.10, socket=1.08)
    f = blend(.006, f, ear(.185, .62, .55, 1.1))

    def gold(s, c, q):
        _, gap, _ = cells(q + .006 * noise(q, .02, 3)[:, None], .052, 21)
        k = step(.055, .02, gap) * step(-.02, .15, noise(q, .06, 9) + .12 * np.sign(q[:, 0]))
        c = mix(c, mats.rgb('#b08d44'), k * .85)
        tear = step(.0052, .002, np.abs(np.abs(q[:, 0]) - .034 - .1 * np.clip(-q[:, 1] - .01, 0, .1))) * band(q, -.1, .1, -.075, -.008) * step(.03, .05, q[:, 2])
        return mix(c, mats.rgb('#28323f'), tear * .75)
    paint = face_paint(R, brows='#b9b8b0', lips='#7b5a63', shadow=.75, more=gold, ex=.033, slant=.28)
    P.append(Part('head', [(m(f), mats.painted(R.skin, paint)), (m(eyes), mats.eye((.033, R.C[1] + .005 * R.hs, 0), '#9fe0ff', '#8d98a4', .75, .0158))], jaw_bind(long=1.1)(R.C, R.hs), 2300, .0042, uv=2.0))
    cap = egg((0, .038, -.022), (.083, .090, .103))
    strands = lambda p: .0035 * np.sin(p[:, 0] * 330 + 4 * noise(p, .05, 3)) + .002 * noise(p, (.005, .05, .01), 6)
    top = both(shell(bump(cap, strands), .003, .012), lambda p: -(p[:, 1] - .070 + .80 * np.clip(-p[:, 2] + .050, 0, .12) * 1.3))
    P.append(Part('hair', [(m(top), mats.fur('#6f7178', '#e8e6da'))], 'head', 520, .0052, uv=1.2, cull=False, ghost=True))
    H = R.C
    back = []
    for i, x in enumerate(np.linspace(-.066, .066, 7)):
        L = .40 + .10 * np.cos(x * 30) + .05 * ((i * 5) % 3)
        c = curve([H + V(x * .9, .03, -.085), H + V(x * 1.15, -.09, -.105), H + V(x * 1.5, -.24, -.150 - .02 * np.cos(i)), H + V(x * 1.35 + .01 * np.sin(i * 2), -L, -.165)], 6)
        back.append(tube(c, np.r_[np.linspace(.019, .021, 8), np.linspace(.021, .004, len(c) - 8)], .01))
    front = []
    for s in (-1, 1):
        c = curve([H + V(s * .074, .02, .01), H + V(s * .084, -.08, .030), H + V(s * .080, -.20, .085), H + V(s * .074, -.36, .125)], 6)
        front.append(tube(c, np.linspace(.012, .004, len(c)), .006))
    locks = bump(union(blend(.012, *back), *front), lambda p: .0028 * np.sin(p[:, 0] * 420 + 6 * noise(p, .06, 2)))
    rings = union(*[ring(H + V(s * .080, -.20, .085), (0, 1, -.35), .012, .0036, 2.2) for s in (-1, 1)])
    P.append(Part('locks', [(locks, mats.fur('#6f7178', '#e8e6da')), (rings, mats.brass())], lambda p: [('head', step(-.16, -.02, p[:, 1] - H[1])), ('chest', step(-.06, -.24, p[:, 1] - H[1]) * .75), ('cape1', step(-.16, -.42, p[:, 1] - H[1]) * step(.0, -.08, p[:, 2] - H[2]))], 1100, .0062, uv=.8, cull=False))
    return R.base(P, finger=.0112)


@head_of('goblin')
def _(R):
    """All nose and ears."""
    P = []
    s = R.hs / .77
    m = lambda f: move(f, R.C, s=s)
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
    er = blend(.012, limb((.078, .0, -.01), (.190, .050, -.045), .032, .025), limb((.190, .050, -.045), (.330, .105, -.085), .025, .004), limb((.10, -.02, -.01), (.21, .02, -.05), .02, .012))
    er = cut(er, limb((.095, .006, .012), (.255, .070, -.045), .022, .006), k=.008)
    er = cut(er, ball((.235, .028, -.062), .013))
    rings = union(ring((.225, .034, -.056), (1, .2, -.3), .014, .0032), ring((.165, .012, -.034), (1, .2, -.3), .015, .0032), ring((.190, .018, -.044), (1, .2, -.3), .013, .003))
    eyes = sym(ball((.036, .005, .080), .0150))
    warts = union(*[ball(p, .0052) for p in ((.018, .0, .125), (-.030, -.052, .100), (.046, -.036, .080), (-.012, -.016, .158))])
    C = R.C

    def tone(su, c):
        q = (su.q - C) / s
        c = mix(c, mats.rgb('#8a4a36'), step(.14, .175, q[:, 2]) * .55)
        return mix(c, mats.rgb('#8c5a3c'), step(.10, .24, np.abs(q[:, 0])) * step(-.2, .5, su.cavity) * .45)
    P.append(Part('head', [(m(blend(.004, f, sym(er), warts)), mats.painted(R.skin, tone)), (m(eyes), mats.glow('#ffd23a', .8)), (m(sym(rings)), mats.brass())], ['neck', 'head'], 2300, .0044 * s, uv=1.9))
    jaw = blend(.014, sym(limb((.052, -.055, .02), (.034, -.088, .078), .018, .016)), limb((-.024, -.090, .082), (.024, -.090, .082), .016, .016), limb((0, -.094, .084), (0, -.120, .108), .014, .006))
    teeth = union(*[limb((x, -.074, .094 - 9 * x * x), (x * 1.05, -.050 + abs(x) * .2, .098 - 9 * x * x), .0056, .0012) for x in (-.027, -.015, -.004, .009, .021)])
    P.append(Part('jaw', [(m(jaw), R.skin), (m(teeth), mats.bone('#b5a45a'))], 'jaw', 500, .0044 * s, uv=1.5, cull=False))
    wisps = union(*[tube(curve([(x, .088, z), (x * 1.6, .13 + .02 * np.sin(x * 90), z - .03), (x * 2.4, .135, z - .085)], 5), np.linspace(.008, .0015, 11)) for x, z in ((-.028, -.01), (.0, .005), (.026, -.015), (.012, -.045), (-.014, -.05))])
    P.append(Part('hair', [(m(wisps), mats.fur('#161610', '#4a4a32'))], 'head', 300, .0042, uv=.8, cull=False, ghost=True))
    return R.base(P, claw=.016, toes=3, grip=.0145, finger=.0128)


@head_of('dwarf')
def _(R):
    """Walking furnaces: a great braided beard, soot, and embers under the skin."""
    P, m = [], R.m
    f, eyes = human_head(R.g, jaw=1.2, brow=1.75, nose=1.9, cheek=1.2, eye=(.031, .002, .0745, .0135), slant=-.02, chin=1.3, long=.93, socket=.95)
    f = blend(.006, f, ear(s=1.0), egg((0, -.028, .118), (.021, .018, .020)))

    def soot(s, c, q):
        _, gap, _ = cells(q, .040, 9)
        k = step(.4, -.3, q[:, 1] * 6 + noise(q, .04, 4)) * .35
        c = mix(c, V(.05, .035, .03), np.clip(k, 0, 1))
        return mix(c, mats.rgb('#a8452b'), step(.030, .012, np.abs(q[:, 0])) * step(.10, .125, q[:, 2]) * .45)
    P.append(Part('head', [(m(f), mats.painted(R.skin, face_paint(R, shadow=.8, more=soot, ey=.002))), (m(eyes), mats.eye((.031 * R.hs, R.C[1] + .002 * R.hs, 0), '#ff9a3c', '#a89a80', .7, .0135 * R.hs))], 'head', 1700, .0046, uv=1.9))
    fire = mats.fur('#5a2008', '#e07a2c')
    st = lambda a, sc=1.0: (lambda p: a * np.sin(p[:, 0] * 330 * sc + 5 * noise(p, .05, 3)) + a * .8 * noise(p, (.006, .05, .008), 6))
    brow = sym(tube(curve([(.006, .024, .098), (.034, .036, .090), (.066, .020, .060), (.078, .0, .045)], 5), np.linspace(.0135, .004, 16)))
    P.append(Part('brows', [(m(bump(brow, st(.0025, 1.4))), fire)], 'head', 320, .0042, uv=1.2, cull=False))
    cap = both(shell(bump(egg((0, .034, -.022), (.085, .092, .105)), st(.004)), .004, .012), lambda p: -(p[:, 1] - .066 + .8 * np.clip(-p[:, 2] + .05, 0, .13) * 1.4))
    P.append(Part('hair', [(m(cap), fire)], 'head', 480, .0056, uv=1.0, cull=False, ghost=True))
    # The beard spreads over the chest, in front of whatever is worn there.
    tash = sym(tube(curve([(.004, -.046, .112), (.036, -.056, .112), (.070, -.090, .100), (.088, -.140, .112)], 5), np.linspace(.0165, .005, 16), .006))
    mass = blend(.03, sym(limb((.066, -.012, .012), (.060, -.088, .055), .019, .031)), egg((0, -.115, .086), (.068, .046, .040)), egg((0, -.190, .118), (.082, .095, .040)), egg((0, -.270, .130), (.066, .080, .034)))
    mouth = egg((0, -.068, .115), (.023, .009, .03))
    mass = cut(mass, mouth, k=.008)
    braids, bands = [], []
    for x, L in ((-.052, .23), (.0, .30), (.052, .23)):
        for i in range(6):
            t = i / 5
            y = -.250 - L * t * .72
            braids.append(egg((x * (1 + t * .2) + .008 * (-1) ** i, y, .142 - .012 * t), (.0215 - .006 * t, .024, .019 - .004 * t), rot(0, 0, 24 * (-1) ** i)))
        bands.append(ring((x * 1.2, -.262 - L * .78, .130), (0, 1, 0), .0145, .0055, 2.0))
        bands.append(ring((x * 1.02, -.262, .142), (0, 1, 0), .024, .0055, 1.7))
        braids.append(limb((x * 1.2, -.262 - L * .78, .130), (x * 1.2, -.300 - L * .82, .128), .014, .003))
    beard = bump(union(blend(.008, mass, *braids), tash), st(.0040))
    C, hs = R.C, R.hs
    bind = lambda p: [('head', step(-.26, -.09, (p[:, 1] - C[1]) / hs) * .55), ('jaw', step(-.20, -.10, (p[:, 1] - C[1]) / hs) * .45), ('chest', step(-.12, -.30, (p[:, 1] - C[1]) / hs) * .9)]
    P.append(Part('beard', [(m(beard), fire), (m(union(*bands)), mats.brass())], bind, 2100, .0056, uv=1.15, cull=False))
    return R.base(P, grip=.021, finger=.0150)


@head_of('orc')
def _(R):
    """Scarred, corded muscle, an underbite of tusks and a black topknot. Frenzy burns in the veins."""
    P, m = [], R.m
    f, eyes = human_head(R.g, jaw=1.75, brow=1.9, nose=1.6, cheek=1.35, eye=(.032, .006, .0725, .0125), slant=.06, chin=1.7, long=.98, socket=.92, lips=1.25)
    snout = egg((0, -.050, .072), (.044, .040, .034))
    f = blend(.018, f, snout, egg((0, -.028, .104), (.024, .014, .014)))
    f = cut(f, sym(ball((.011, -.031, .121), .0052)), k=.004)
    f = blend(.02, f, limb((-.030, -.088, .078), (.030, -.088, .078), .024, .024))
    f = cut(f, tube([(-.044, -.060, .070), (-.02, -.066, .102), (.02, -.066, .102), (.044, -.060, .070)], .0028), k=.006)
    f = blend(.006, f, ear(.085, .55, .5, .95))
    tusks = sym(tube(curve([(.033, -.080, .098), (.040, -.052, .116), (.045, -.014, .118), (.042, .010, .110)], 5), np.linspace(.0120, .0020, 16)))
    low = union(*[limb((x, -.074, .101 - 3 * x * x), (x, -.058, .104 - 3 * x * x), .0055, .003) for x in (-.018, -.006, .006, .018)])

    def war(s, c, q):
        ax = np.abs(q[:, 0])
        rough = .5 + .5 * noise(q, .012, 5)
        bar = step(.052, .040, ax) * 0 + band(q, -.2, .2, -.012, .020, .003) * step(.02, .05, q[:, 2])
        c = mix(c, mats.rgb('#5c0f0c'), bar * step(.15, .5, rough + .2) * .75)
        return c
    P.append(Part('head', [(m(f), mats.painted(R.skin, face_paint(R, shadow=.6, more=war, ey=.006))), (m(eyes), mats.eye((.032 * R.hs, R.C[1] + .006 * R.hs, 0), '#ffb02e', '#8c7a52', .9, .0125 * R.hs)), (m(union(tusks, low)), mats.bone('#c7b483', '#5a4428'))], jaw_bind(-.062)(R.C, R.hs), 2300, .0048, uv=1.9))
    k = tube(curve([(0, .108, -.035), (0, .150, -.055), (.01, .150, -.120), (.015, .055, -.165), (.01, -.06, -.150)], 6), np.r_[np.linspace(.030, .034, 8), np.linspace(.034, .006, 17)], .012)
    P.append(Part('hair', [(m(bump(k, lambda p: .005 * np.sin(p[:, 0] * 260 + 5 * noise(p, .05, 2)))), mats.fur('#0e0c0e', '#3b3436')), (m(union(*[ring((0, .122 + .012 * i, -.040 - .004 * i), (0, 1, -.35), .034, .007, 1.3) for i in range(3)])), mats.leather('#6a1a14'))], 'head', 620, .0060, uv=1.0, cull=False, ghost=True))
    return R.base(P, claw=.006, grip=.021, finger=.0142)


@head_of('fae')
def _(R):
    """Insectile and beautiful: moth wings, feathered antennae, and more eyes than there should be."""
    P, m = [], R.m
    f, eyes = human_head(R.g, jaw=.72, brow=.5, nose=.6, cheek=1.1, lips=.8, eye=(.036, .006, .0660, .0230), slant=.07, gaunt=.5, chin=.55, long=1.02, socket=1.45)
    f = blend(.006, f, ear(.120, .9, .5, .9))
    more = union(sym(egg((.020, .046, .086), (.0062, .0085, .006))), sym(egg((.052, .038, .062), (.0050, .0070, .006))), sym(egg((.056, -.018, .064), (.0045, .0060, .005))))

    def dust(s, c, q):
        k = step(.1, .5, noise(q, .010, 4) + step(.05, .02, np.abs(q[:, 1] + .005)) * .5 - .2)
        c = mix(c, mats.rgb('#4fd6c8'), k * step(.03, .06, np.abs(q[:, 0])) * .45)
        return mix(c, mats.rgb('#5a2a6a'), step(.010, .0, np.abs(q[:, 0])) * band(q, -.1, .1, .03, .12) * .6)
    P.append(Part('head', [(m(f), mats.painted(R.skin, face_paint(R, lips='#5a2a6a', shadow=.85, more=dust, ey=.006, ex=.036))), (m(union(eyes, more)), mats.eye((.036 * R.hs, R.C[1] + .006 * R.hs, 0), '#5ff2dc', '#0a0810', .55, .0230 * R.hs, .9))], jaw_bind()(R.C, R.hs), 2100, .0040, uv=2.1))
    spikes = []
    for i in range(26):
        a = i * 2.4
        y = .25 + .72 * ((i * 7) % 26) / 26
        d = unit(V(np.sin(a) * np.sqrt(1 - y * y), y, -abs(np.cos(a)) * np.sqrt(1 - y * y) * 1.0 - .15))
        root = V(0, .032, -.018) + d * V(.074, .083, .093)
        spikes.append(tube(curve([root, root + d * .035 + V(0, .012, -.012), root + d * .06 + V(0, .012, -.048)], 4), np.linspace(.015, .0015, 9)))
    P.append(Part('hair', [(m(blend(.006, both(shell(egg((0, .034, -.020), (.082, .089, .101)), .004, .012), lambda p: -(p[:, 1] - .062 + .8 * np.clip(-p[:, 2] + .05, 0, .13) * 1.3)), *spikes)), mats.fur('#0f3b40', '#4fd0c4'))], 'head', 900, .0050, uv=1.0, cull=False, ghost=True))
    stems, combs = [], []
    for s in (-1, 1):
        c = curve([(s * .022, .095, .055), (s * .050, .190, .085), (s * .105, .275, .070), (s * .175, .300, .020)], 8)
        stems.append(tube(c, np.linspace(.0062, .0030, len(c))))
        for i in range(5, len(c) - 1):
            t = unit(c[i + 1] - c[i])
            n = unit(np.cross(t, V(0, 0, 1)))
            L = .040 * np.sin((i - 3) / (len(c) - 3) * 3.0) + .008
            for q in (-1, 1):
                combs.append(limb(c[i], c[i] + n * q * L + t * L * .6, .0032, .0012))
    P.append(Part('antennae', [(m(union(*stems, *combs)), mats.fur('#2a1c33', '#c9a6d8'))], 'head', 1300, .0040, uv=.7, cull=False))
    # Moth wings: a tall fore pair and a trailing hind pair, eyespots staring back.
    W = V(R.J['wing'])

    def wing(outline, yaw, pitch, roll):
        Q = rot(pitch, yaw, roll)

        def f(p):
            q = (p - W) @ Q
            x, y = q[:, 0], q[:, 1]
            z = q[:, 2] + .16 * x * x - .010 * np.sin(np.arctan2(y, x + .02) * 16) * np.clip(np.hypot(x, y) * 2.5, 0, 1)
            return np.maximum(np.abs(z) * .8 - .0056, outline(x, y))
        return f

    def lobe(a0, a1, r, scallop, n):
        def g(x, y):
            a, d = np.arctan2(y, x + .015), np.hypot(x + .015, y)
            m_ = (a0 + a1) / 2
            u = (a - m_) / ((a1 - a0) / 2)
            edge = r * np.clip(1 - np.abs(u) ** 2.6, 0, 1) ** .5 * (1 + .18 * u) + scallop * np.abs(np.sin(a * n)) - scallop
            return (d - np.maximum(edge, .02)) * .7
        return g
    J = 1.0
    fore = wing(lobe(.10, 1.45, .62 * J, .035, 11), 32, 0, 0)
    hind = wing(lobe(-1.35, .22, .44 * J, .05, 9), 24, 0, 0)
    ribs_ = []
    Q1, Q2 = rot(0, 32, 0), rot(0, 24, 0)
    for a, L, Q in ((1.25, .50, Q1), (.98, .60, Q1), (.70, .62, Q1), (.40, .55, Q1), (-.15, .40, Q2), (-.55, .42, Q2), (-.95, .36, Q2)):
        pts = [W + Q @ V(np.cos(a) * L * t - .01, np.sin(a) * L * t, -.16 * (np.cos(a) * L * t) ** 2 + .006) for t in np.linspace(0, .94, 7)]
        ribs_.append(tube(pts, np.linspace(.0095, .0025, 7)))

    def pattern(s, c):
        q = (s.q - W) @ Q1
        d = np.hypot(q[:, 0], q[:, 1])
        a = np.arctan2(q[:, 1], q[:, 0] + .015)
        n = noise(s.q, .05, 3)
        base = mix(mats.rgb('#4a2c5c'), mats.rgb('#c9a4c4'), np.clip(d * 1.5 + .25 * n, 0, 1))
        rim = np.where(a > .15, .62, .44) * .86
        base = mix(base, mats.rgb('#1d1226'), step(rim * .84, rim * .98, d + .02 * n) * .85)
        base = mix(base, mats.rgb('#2b1836'), step(.02, .0, np.abs(d - .26 - .03 * np.sin(a * 6))) * .6)
        for cx, cy, r in ((.30, .33, .066), (.22, -.18, .046)):
            e = np.hypot(q[:, 0] - cx, q[:, 1] - cy) / r
            base = mix(base, mats.rgb('#120a18'), step(1.12, .98, e))
            base = mix(base, mats.rgb('#53e8d4'), step(.80, .70, e))
            base = mix(base, mats.rgb('#0c0810'), step(.42, .32, e))
        veil = .55 + .45 * np.clip(noise(s.q, (.004, .03, .01), 7) + .6, 0, 1)
        return base * (veil * (.7 + .3 * s.ao))[:, None]

    def shade(s):
        q = (s.q - W) @ Q1
        c = pattern(s, None)
        g = 0
        for cx, cy, r in ((.30, .33, .066), (.22, -.18, .046)):
            e = np.hypot(q[:, 0] - cx, q[:, 1] - cy) / r
            g = g + step(.80, .70, e) * (1 - step(.42, .32, e))
        return c, mats.full(s, .6), mats.full(s, 0), np.clip(g, 0, 1) * .8
    P.append(Part('wing', [(union(fore, hind), mats.Mat(shade, lambda q, s: .0004 * noise(q, (.004, .02, .004), 5))), (union(*ribs_), mats.leather('#2a1a33'))], 'wing.L', 1500, .0092, uv=.72, mirror=True, cull=False))
    return R.base(P, finger=.0105, claw=.004)


@head_of('troll')
def _(R):
    """Huge and stooped, crusted in stone that knits shut again."""
    P = []
    r, J, hd = R.RIG, R.J, R.skin
    A, E, W = r['arm'], r['elbow'], r['wrist']
    hip, kn, an, toe = r['hip'], r['knee'], r['ankle'], r['toe']
    ua, fa = unit(E - A), unit(W - E)
    side = sym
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
    t = blend(.10, chest, gut, pelvis, hump)
    t = blend(.055, t, trap, lat, delt, neck)
    t = blend(.035, t, pec)
    t = blend(.028, t, abs_, rib, spine)
    t = cut(t, limb((0, 1.76, .30), (0, 1.42, .345), .012, .010), k=.035)
    P.append(Part('torso', [(t, hd)], ['hips', 'spine', 'chest', 'neck', 'clav.L', 'clav.R', 'arm.L', 'arm.R'], 2000, .012, uv=.75))
    P.append(Part('upperarm', [(blend(.04, bi, grow(delt, -.012)), hd)], ['clav.L', 'arm.L', 'fore.L'], 520, .010, uv=.85, mirror=True))
    P.append(Part('forearm', [(fo, hd)], ['arm.L', 'fore.L'], 420, .009, uv=.85, mirror=True))
    sh = unit(an - kn)
    th = unit(kn - hip)
    P.append(Part('thigh', [(blend(.06, limb(hip + V(-.01, .02, 0), kn, .165, .105, .022, .35), egg(hip + th * .2 + V(.02, 0, .06), (.10, .18, .09)), egg(kn + V(0, .01, .045), (.075, .075, .06))), hd)], ['hips', 'leg.L', 'shin.L'], 420, .011, uv=.62, mirror=True))
    P.append(Part('shin', [(blend(.05, limb(kn, an, .102, .074, .022, .3), egg(kn + sh * .15 + V(.0, 0, -.045), (.078, .14, .072))), hd)], ['leg.L', 'shin.L'], 380, .010, uv=.62, mirror=True))
    # A ridge of stone breaks through along the back: it rises over any cloak.
    crags = []
    for i, (x, y, z, h) in enumerate(((0, 2.02, -.13, .17), (.10, 2.00, -.10, .13), (-.11, 1.99, -.11, .15), (.21, 1.98, -.06, .12), (-.22, 1.97, -.07, .10), (0, 1.88, -.27, .16), (.13, 1.86, -.25, .11), (-.14, 1.85, -.25, .13), (.31, 1.97, .0, .09), (-.31, 1.97, .0, .10), (0, 1.70, -.33, .12))):
        d = unit(V(x * 1.1, .75, -.55 - .2 * (y < 1.95)))
        b = V(x, y, z)
        crags.append(bump(limb(b - d * .05, b + d * h, .058, .012), lambda p, i=i: .018 * noise(p, .035, i)))
    P.append(Part('crags', [(union(*crags), mats.bone('#6b665c', '#25262a', cracks=1.6))], ['chest', 'clav.L', 'clav.R'], 900, .010, uv=.7, cull=False))

    H = R.C
    m = lambda f: move(f, H, s=1.10)
    cran = egg((0, .036, -.02), (.112, .104, .136))
    brow = sym(limb((.0, .052, .118), (.095, .040, .070), .034, .030))
    cheek = sym(egg((.075, -.030, .075), (.045, .034, .052), rot(0, 25, -10)))
    muzzle = egg((0, -.050, .090), (.075, .055, .070))
    nose = blend(.018, limb((0, .018, .135), (0, -.040, .205), .028, .042), sym(egg((.036, -.042, .176), (.024, .021, .026))))
    lip = limb((-.055, -.078, .125), (.055, -.078, .125), .017, .017)
    f = blend(.035, cran, brow, cheek, muzzle)
    f = blend(.014, f, nose, lip)
    f = cut(f, sym(egg((.050, .012, .142), (.027, .018, .035), rot(0, 10, -14))), k=.018)
    f = cut(f, sym(ball((.026, -.058, .206), .0115)), k=.008)
    er = sym(cut(blend(.012, limb((.108, .015, -.02), (.225, .040, -.075), .038, .010), egg((.155, .022, -.045), (.055, .036, .014), rot(0, 30, 10))), egg((.155, .026, -.030), (.040, .022, .012), rot(0, 30, 10)), k=.01))
    wr = lambda p: .0045 * np.sin(p[:, 1] * 165 + 3 * noise(p, .05, 3)) * step(.02, .07, p[:, 2]) * step(-.0, .05, p[:, 1])
    f = bump(blend(.012, f, er), wr)
    upper = union(*[limb((x, -.088, .128 - 7 * x * x), (x, -.112, .130 - 7 * x * x), .0085, .005) for x in (-.044, -.024, -.006, .014, .034)])
    eyes = sym(ball((.050, .012, .124), .0140))
    face = mats.hide(tint='#5f7c88', deep='#1b2530', plate='#6b675c', size=.03)
    P.append(Part('head', [(m(f), face), (m(upper), mats.bone('#9a8a58')), (m(eyes), mats.glow('#ffb02e', .85))], ['neck', 'head'], 1900, .0062, uv=1.5))
    jaw = blend(.03, sym(limb((.080, -.070, .02), (.062, -.128, .115), .038, .036)), limb((-.05, -.132, .125), (.05, -.132, .125), .040, .040), egg((0, -.165, .125), (.045, .030, .035)))
    tusks = sym(tube(curve([(.052, -.108, .150), (.070, -.055, .186), (.082, .018, .182)], 5), np.linspace(.0205, .0035, 11)))
    teeth = union(*[limb((x, -.100, .152 - 5 * x * x), (x, -.082, .152 - 5 * x * x), .009, .006) for x in (-.028, -.010, .010, .028)])
    P.append(Part('jaw', [(m(jaw), face), (m(union(tusks, teeth)), mats.bone('#b5a26c'))], 'jaw', 800, .006, uv=1.3, cull=False))
    moss = mats.fur('#1d2a14', '#6f8440')
    beard = union(*[limb((x, -.165, .135), (x * 1.3, -.165 - L, .150), .015, .003) for x, L in ((-.040, .07), (-.014, .11), (.014, .09), (.038, .06))])
    mane = [tube(curve([(x, .125 - abs(x) * .3, -.04), (x * 1.3, .165 - abs(x) * .4, -.11), (x * 1.7, .06, -.20)], 5), np.linspace(.024, .004, 11)) for x in (-.06, -.03, 0, .03, .06)]
    P.append(Part('beard', [(m(beard), moss)], 'jaw', 260, .0062, uv=.9, cull=False))
    P.append(Part('hair', [(m(bump(blend(.01, *mane), lambda p: .005 * np.sin(p[:, 0] * 260))), moss)], 'head', 460, .007, uv=.9, cull=False, ghost=True))
    return R.base(P, skip=('torso',), claw=.02, toes=3, grip=.0165, finger=.0145, uvs=.9)


# Skulls sit where the human one does, relative to the head joint.
def _race(name):
    H = human()
    if name == 'human':
        return Race('human', H, HUMAN, mats.skin('#a06c4c', '#4a2820', wrinkle=1.1, grime=.55), skull=(0, 1.735, .012), height=1.98, chest=[0, 1.3, .16], gear=1.0)
    if name == 'elf':
        J = build(leg=1.15, torso=1.05, arm=1.12, wide=.92, hipw=.9, foot=1.02, skull=1.0, back=.13, neck=1.35)
        g = {**HUMAN, 'chest': (.150, .104), 'waist': (.106, .084), 'hips': (.128, .098), 'arm': .040, 'fore': .034, 'wrist': .023, 'thigh': .068, 'calf': .046, 'ankle': .031, 'neck': .043, 'tone': .5, 'hand': 1.06, 'foot': 1.02, 'head': (.080, .118, .102)}
        return Race('elf', J, g, mats.skin('#99928a', '#474254', wrinkle=.35, pores=.4, veins=.18, grime=.35), skull=(0, J['head'][1] + .108, J['head'][2] + .012), height=2.28, chest=[0, 1.52, .14], gear=1.04)
    if name == 'goblin':
        J = {
            'hips': (0, .56, -.03), 'spine': (0, .655, -.025), 'chest': (0, .775, .01), 'neck': (0, .925, .085), 'head': (0, .965, .125), 'crown': (0, 1.19, .15), 'jaw': (0, .965, .175), 'chin': (0, .91, .27),
            'clav': (.03, .89, .035), 'arm': (.138, .885, .025), 'elbow': (.275, .720, .0), 'wrist': (.385, .570, .045), 'grip': (.430, .505, .062),
            'hip': (.075, .53, -.02), 'knee': (.112, .305, .035), 'ankle': (.115, .070, -.03), 'toe': (.140, .022, .095),
            'cape1': (0, .87, -.11), 'cape2': (0, .69, -.155), 'cape3': (0, .50, -.175), 'cape4': (0, .32, -.185), 'cape5': (0, .14, -.19),
            'front1': (0, .56, .10), 'front2': (0, .41, .12), 'front3': (0, .22, .13), 'back1': (0, .56, -.125), 'back2': (0, .41, -.14), 'back3': (0, .22, -.145),
            'trinket': (.105, .54, .04), 'trinket2': (.115, .43, .04), 'wing': (.04, .84, -.1), 'wing2': (.3, 1.1, -.2),
        }
        g = {**HUMAN, 'chest': (.118, .096), 'waist': (.098, .088), 'hips': (.102, .088), 'arm': .030, 'fore': .028, 'wrist': .019, 'thigh': .050, 'calf': .034, 'ankle': .023, 'neck': .036, 'tone': .6, 'belly': .62, 'hand': 1.0, 'foot': 1.05, 'head': (.0830, .0980, .0970)}
        return Race('goblin', J, g, mats.skin('#747a2c', '#2c300d', wrinkle=1.7, veins=.3), skull=(0, 1.040, .150), height=1.32, chest=[0, .78, .15], gear=.80, blood=GREEN_BLOOD)
    if name == 'dwarf':
        J = build(leg=.66, torso=.90, arm=.86, wide=1.22, hipw=1.25, foot=1.2, skull=1.15, back=.185, neck=.75)
        g = {**HUMAN, 'chest': (.225, .165), 'waist': (.200, .158), 'hips': (.196, .150), 'arm': .068, 'fore': .062, 'wrist': .043, 'thigh': .102, 'calf': .072, 'ankle': .050, 'neck': .078, 'tone': .8, 'belly': .75, 'hand': 1.28, 'foot': 1.22, 'head': (.094, .134, .119)}
        return Race('dwarf', J, g, mats.skin('#9c6650', '#4a2118', wrinkle=1.5, grime=.8), skull=(0, J['head'][1] + .118, .016), height=1.52, chest=[0, .98, .22], gear=.94)
    if name == 'orc':
        J = build(leg=1.02, torso=1.12, arm=1.16, wide=1.30, hipw=1.15, foot=1.2, hunch=.12, skull=1.12, back=.18, neck=.85)
        g = {**HUMAN, 'chest': (.240, .165), 'waist': (.168, .130), 'hips': (.178, .136), 'arm': .078, 'fore': .064, 'wrist': .042, 'thigh': .108, 'calf': .070, 'ankle': .046, 'neck': .084, 'tone': 1.25, 'hand': 1.30, 'foot': 1.22, 'head': (.090, .128, .114)}
        return Race('orc', J, g, mats.skin('#4c5a3c', '#1d2416', wrinkle=1.5, veins=.35, grime=.75), skull=(0, J['head'][1] + .115, J['head'][2] + .016), height=2.16, chest=[0, 1.4, .24], gear=1.12)
    if name == 'fae':
        J = build(leg=.86, torso=.80, arm=.90, wide=.76, hipw=.80, foot=.82, skull=.98, back=.115, neck=1.0)
        g = {**HUMAN, 'chest': (.112, .086), 'waist': (.076, .066), 'hips': (.098, .080), 'arm': .029, 'fore': .025, 'wrist': .017, 'thigh': .052, 'calf': .035, 'ankle': .023, 'neck': .033, 'tone': .35, 'hand': .86, 'foot': .80, 'head': (.080, .113, .100)}
        return Race('fae', J, g, mats.skin('#7f6698', '#33204a', wrinkle=.3, pores=.3, veins=.4, grime=.35), skull=(0, J['head'][1] + .104, .012), height=1.62, chest=[0, 1.10, .11], gear=.88)
    if name == 'troll':
        from cast.troll_avenger import J
        g = {**HUMAN, 'chest': (.350, .285), 'waist': (.300, .275), 'hips': (.265, .215), 'arm': .128, 'fore': .112, 'wrist': .073, 'thigh': .170, 'calf': .108, 'ankle': .075, 'neck': .135, 'tone': 1, 'belly': .5, 'hand': 1.72, 'foot': 1.75, 'head': (.128, .150, .150)}
        J = {**J, 'wing': (.1, 1.8, -.3), 'wing2': (.6, 2.2, -.5)}
        return Race('troll', J, g, mats.hide(tint='#465e69', deep='#1b2530', plate='#676258'), skull=(0, 2.115, .335), height=2.6, chest=[0, 1.6, .42], gear=1.32)
    raise KeyError(name)


CACHE = {}


def get(name):
    if name not in CACHE:
        CACHE[name] = _race(name)
    return CACHE[name]
