"""The fourteen classes. A class is told by its headgear, weapon, outline and one signature colour.

Everything is cut for a human and refitted to each race in the browser (src/art3d/fit.ts).
Rules every outfit keeps, so the race always shows:
  - the face is never covered, and hats sit above the brow;
  - ears, tusks, beards, antennae and wings are left to push through;
  - hands, and wherever possible arms, stay bare.
"""
import numpy as np

import mats
import people
from kit import *
from rig import Hand, Rig, along, human

J = human()
G = people.HUMAN
C = V(0, 1.735, .012)
m = lambda f: move(f, C)
A, E, W, GR = (V(J[k]) for k in ('arm', 'elbow', 'wrist', 'grip'))
HIP, KN, AN, TOE = (V(J[k]) for k in ('hip', 'knee', 'ankle', 'toe'))
UA, FA = unit(E - A), unit(W - E)
TRUNK = people.torso(J, G, False)
UPPER, FORE, THIGH, SHIN = people.upper_arm(J, G), people.fore_arm(J, G), people.thigh(J, G), people.shin(J, G)
FOOT = people.bare_foot(J, G)[0]
BODY = ['hips', 'spine', 'chest', 'neck', 'clav.L', 'clav.R', 'arm.L', 'arm.R']
SHOULDERS = ['chest', 'clav.L', 'clav.R', 'neck']
y_ = lambda p: p[:, 1]


def sigil(q, c=(0, 1.05), s=1.0):
    """The company mark: a broken ring with a spike through it."""
    x, y = (q[:, 0] - c[0]) / s, (q[:, 1] - c[1]) / s
    r = np.sqrt(x * x + y * y)
    a = np.arctan2(x, y)
    rg = (np.abs(r - .085) < .013) & (np.abs(np.abs(a) - 2.2) > .22)
    sp = (np.abs(x) < .011 * np.clip((.17 - np.abs(y)) / .05, 0, 1)) | ((np.abs(y + .03) < .009) & (np.abs(x) < .04))
    return (rg | sp).astype(F)


class Outfit:
    def __init__(self, name, weapon, hides, parts, props, **meta):
        self._p, self._q = parts, props
        self.RIG = Rig(J, weapon=weapon, hides=hides, cls=name, **meta)

    def parts(self):
        P = []
        self._p(P, lambda *a, **k: P.append(Part(*a, **k)), self.RIG)
        return P

    def props(self):
        P = []
        self._q(P, lambda *a, **k: P.append(Part(*a, **k)))
        return P

    def wearer(self):
        return [Part('trunk', [(union(TRUNK, sym(UPPER), sym(FORE), sym(THIGH), sym(SHIN)), None)], 'hips', res=.02), Part('head', [(egg(C, (.080, .115, .102)), None)], 'head', res=.02)]


# ---- Garments shared by several classes ---------------------------------------------

def folds(a=.006, n=60, tilt=.4, seed=3):
    return lambda p: a * np.sin((p[:, 1] + tilt * p[:, 0]) * n + 4 * noise(p, .09, seed)) * (.6 + .4 * noise(p, .12, seed + 1))


def tunic(t=.012, bottom=.98, neck=1.50, crease=.005, tears=0.0):
    """Close-fitting body garment, open at the neck and armholes."""
    f = shell(bump(grow(TRUNK, .004), folds(crease)), t, .03)
    f = both(f, lambda p: bottom + .006 * noise(p, .02, 2) - y_(p))
    hole = union(egg((0, neck + .09, .01), (.105, .115, .105)), sym(egg(A + V(.055, -.01, 0), (.075, .13, .11))))
    f = cut(f, hole)
    return f


def sleeves(add, mat, end=1.0, t=.010, tris=520, name='sleeve'):
    """end: how far down the arm, 1 the elbow, 2 the wrist."""
    u = shell(bump(UPPER, folds(.0045, 80, 1.4)), t, .02)
    f = shell(bump(FORE, folds(.0040, 90, 1.4)), t * .9, .02)
    stop = A + UA * float(np.linalg.norm(E - A)) * min(1, end) if end <= 1 else E + FA * float(np.linalg.norm(W - E)) * (end - 1)
    d = UA if end <= 1 else FA
    f = blend(.012, u, f) if end > 1 else u
    f = both(f, lambda p: (p - stop) @ d + .006 * noise(p, .018, 6))
    add(name, [(f, mat)], ['clav.L', 'arm.L', 'fore.L'], tris, .0072, uv=.85, mirror=True, cull=False)


def bracers(add, mat, trim=None, a=.10, b=.92):
    L = float(np.linalg.norm(W - E))
    f = both(shell(FORE, .007, .02), cyl(E + FA * L * a, E + FA * L * b, .2))
    laces = union(*[ring(E + FA * L * t, FA + V(.1, 0, .06), .046 - .014 * t, .0042, 1.6) for t in (.25, .5, .75)])
    add('bracer', [(f, mat), (laces, trim or mats.leather('#1f1610'))], 'fore.L', 420, .0060, uv=.9, mirror=True, cull=False)


def boots(add, mat, top=.62, trim=None, fur=False):
    """top: share of the shin covered."""
    y1 = AN[1] + (KN[1] - AN[1]) * top
    leg = shell(bump(grow(SHIN, .004), folds(.0035, 70)), .010, .02)
    leg = both(leg, lambda p: y_(p) - y1 - .005 * noise(p, .02, 3))
    foot = blend(.02, egg(AN + V(0, -.02, -.012), (.046, .070, .058)), limb(AN + V(0, -.05, .02), V(TOE[0], .040, TOE[2]), .044, .044), egg(V(TOE[0], .036, TOE[2] + .015), (.050, .036, .058)))
    foot = cut(foot, half((0, 1, 0), .001))
    sole = both(grow(foot, .005), lambda p: y_(p) - .016)
    cuff = lame((KN + V(0, y1 - KN[1], -.012)), (0, 1, 0), .068, -.045, .008, .005, -.05) if not fur else bump(ring(AN + V(-.004, y1 - AN[1], -.012), (0, 1, 0), .062, .026, 1.4), lambda p: .010 * noise(p, (.024, .05, .024), 5))
    straps = union(*[ring(AN + V(-.005, dy, -.006 - .02 * dy), (.08, 1, .1), r, .0055, 1.8) for dy, r in ((.05, .050), (.16, .062))])
    add('boot', [(blend(.012, leg, foot), mat), (cuff, trim or mat), (union(sole, straps), mats.leather('#1b130e'))], ['shin.L', 'foot.L'], 900, .0068, uv=.8, mirror=True, cull=False)


def trousers(add, mat, t=.010):
    f = shell(bump(blend(.03, THIGH, both(SHIN, lambda p: AN[1] + .05 - y_(p))), folds(.0055, 62)), t, .03)
    f = both(f, lambda p: y_(p) - 1.02)
    add('trousers', [(f, mat)], ['hips', 'leg.L', 'shin.L'], 620, .0088, uv=.65, mirror=True, cull=False)


def skirt(top, bot, r0, r1, amp=.016, freq=10, rag=.05, seed=4, squash=.82, z0=0.0, t=.006, split=None):
    """A flaring robe hem. split opens the front by that half width."""
    def f(p):
        y = p[:, 1]
        x, z = p[:, 0], (p[:, 2] - z0) / squash
        a = np.arctan2(x, z)
        k = np.clip((top - y) / (top - bot), 0, 1.1)
        cs = np.stack([np.cos(a), np.sin(a), y * 1.4], 1).astype(F)
        nn = noise(cs, .5, seed)
        rr = r0 + (r1 - r0) * k ** .85 + amp * (.15 + k) * np.sin(a * freq + 2.5 * nn)
        flat = np.stack([np.cos(a), np.sin(a), 0 * a], 1).astype(F)
        hem = bot + rag * (.5 + .6 * noise(flat, .16, seed + 2) + .4 * noise(flat, .05, seed + 3))
        d = np.sqrt(x * x + z * z) - rr
        out = np.maximum(np.maximum(d * .72 - t, -d * .72 - t * 2.4), np.maximum(y - top, (hem - y) * .7))
        if split:
            out = np.maximum(out, np.where(z > 0, split * (.4 + k) - np.abs(x), -1) * .8)
        return out
    return f


def sway(top=1.0, low=.45):
    """Robes follow the thighs and the loose cloth bones."""
    def f(p):
        k = step(top, low, y_(p))
        x, z = p[:, 0], p[:, 2]
        return [('hips', 1.05 - k), ('leg.L', k * .55 * step(-.05, .16, x)), ('leg.R', k * .55 * step(-.05, .16, -x)), ('front2', k * .6 * step(.03, .18, z)), ('back2', k * .6 * step(-.03, -.18, z))]
    return f


def robe(add, mat, bot=.05, r1=.34, seed=4, rag=.05, tris=1500, name='robe', split=None, top=1.06, r0=.150, freq=10):
    add(name, [(skirt(top, bot, r0, r1, .020, freq, rag, seed, split=split), mat)], sway(), tris, .0095, uv=.72, cull=False)


def wide_sleeves(add, mat, lining=None, flare=1.0):
    down = unit(V(0, -1, 0) - FA * float(np.dot(V(0, -1, 0), FA)))
    H = Hand(Rig(J))
    L = float(np.linalg.norm(W - E))

    def f(p):
        t = (p - E) @ FA
        k = np.clip((t + .03) / (L * .92), 0, 1.15)
        q = p - (E + t[:, None] * FA + (.040 * flare * k * k)[:, None] * down)
        a = np.arctan2(q @ H.up, q @ down)
        drop = np.clip(q @ down, 0, 1) / np.maximum(norm(q), 1e-4)
        rr = .060 + .035 * k * flare + .085 * flare * k * k * drop + .008 * k * np.sin(a * 7 + 2)
        d = norm(q) - rr
        hem = L * .80 + .05 * drop * flare + .018 * noise(np.stack([a, 0 * a, 0 * a], 1).astype(F), .35, 3)
        return np.maximum(np.maximum(d * .75 - .006, -d * .75 - .013), np.maximum(-.04 - t, t - hem))
    up = shell(bump(grow(UPPER, .008), folds(.007, 75, 1.4)), .010, .03)
    layers = [(both(up, lambda p: (p - E) @ UA - .02), mat), (f, mat)]
    if lining:
        rim = both(grow(f, .004), lambda p: L * .74 + .05 * np.clip(((p - E) @ down) / .1, 0, 1) * flare - (p - E) @ FA)
        layers.append((rim, lining))
    add('sleeve', layers, ['clav.L', 'arm.L', 'fore.L'], 860, .0082, uv=.8, mirror=True, cull=False)


def belt(add, mat, y=1.03, w=.022, buckle=None, r=.158, extra=()):
    b = both(lambda p: np.abs(np.sqrt(p[:, 0] ** 2 + (p[:, 2] / .80) ** 2) - r) * .80 - .007, box((0, y, 0), (.3, w, .3)))
    lay = [(b, mat)]
    if buckle:
        lay.append((cut(box((0, y, r * .80 + .004), (w * 1.5, w * 1.35, .008), .004), box((0, y, r * .8), (w, w * .85, .03))), buckle))
    lay += list(extra)
    add('belt', lay, 'hips', 420 + 160 * len(extra), .0062, uv=.85, cull=False)


def cape(add, mat, w0=.17, w1=.34, bot=.18, rag=.10, holes=.25, seed=21, tris=1100, z=0.0, name='cape'):
    ys = (bot, .55, .95, 1.30, 1.53)
    c = sheet(ys, (-.33 + z, -.29 + z, -.235 + z, -.185 + z, -.105 + z), (w1, w1 * .94, w1 * .82, (w0 + w1) * .42, w0), bend=-.75, folds=(.024, 21), rag=rag, holes=holes, seed=seed)
    add(name, [(c, mat)], along(['chest', 'cape1', 'cape2', 'cape3', 'cape4'], [(0, 1.53, -.1), (0, 1.45, -.17), (0, 1.15, -.22), (0, .85, -.26), (0, .55, -.30), (0, .2, -.33)]), tris, .0085, uv=.75, cull=False)


def mantle(add, mat, bottom=1.36, t=.012, seed=2, rag=.03, name='mantle', tris=900, trim=None, puff=.016):
    """Cloth over the shoulders."""
    f = blend(.05, sym(limb((.03, 1.515, -.005), A + V(.012, .005, 0), .078, .078)), egg((0, 1.46, -.01), (.170, .10, .135)))
    f = bump(grow(f, puff), lambda p: .009 * np.sin(np.arctan2(p[:, 0], p[:, 2] + .02) * 15 + 3 * noise(p, .10, seed)))
    f = shell(f, t, .03)
    hem = lambda p: bottom - .10 * step(.10, .26, np.abs(p[:, 0])) * 0 + rag * noise(p, .035, seed + 3) - y_(p)
    f = cut(both(f, hem), egg((0, 1.62, .045), (.072, .13, .085)))
    lay = [(f, mat)]
    if trim:
        lay.append((both(grow(f, .003), lambda p: y_(p) - bottom - .022 - rag * noise(p, .035, seed + 3)), trim))
    add(name, lay, SHOULDERS + ['arm.L', 'arm.R'], tris, .0085, uv=.9, cull=False)


def hood(add, mat, trim=None, point=0.0, deep=0.0, seed=5, tris=1100, name='hood'):
    """Frames the face without hiding it. deep lets the brow overhang."""
    h = egg((0, .030, -.022), (.108, .118, .128), rot(8, 0, 0))
    h = blend(.05, h, limb((0, -.06, -.035), (0, -.17, -.04), .100, .125))
    if point:
        h = blend(.03, h, tube(curve([(0, .09, -.05), (0, .14 + .05 * point, -.12), (0, .13 + .02 * point, -.17 - .09 * point)], 5), np.linspace(.070, .008, 11), .02))
    h = bump(h, lambda p: .007 * np.sin(p[:, 1] * 52 + 4 * noise(p, .08, seed) + p[:, 2] * 34) * step(.08, -.03, p[:, 2]))
    face = union(egg((0, -.012, .13 - deep), (.079, .100, .13)), box((0, -.13, .12), (.068, .08, .11), .04))
    op = bump(face, lambda p: .004 * noise(p, .02, 6))
    f = cut(shell(h, .007, .02), op)
    lay = [(m(f), mat)]
    if trim:
        lay.append((m(both(both(shell(grow(h, .002), .009, .02), lambda p: op(p) - .014), lambda p: -op(p))), trim))
    add(name, lay, ['head', 'neck', 'chest'], tris, .0064, uv=1.15, cull=False)


def tether_on(P, z=.150, y=1.36, s=1.0, tint='#ff9a3c'):
    c = [(-.09, 1.50, .075), (-.055, 1.45, z - .02), (0, y + .085, z), (.055, 1.45, z - .02), (.09, 1.50, .075)]
    P.append(Part('chain', [(chain(c, .021, .0036), mats.steel('#6b6560', rust=.4, dents=0))], 'chest', 480, .0034, uv=.55, cull=False))
    P.append(tether_part((0, y, z + .012), 'chest', s, tint))


def pouches(*at):
    return union(*[blend(.004, box((x, y, z), (.030, .036, .024), .012, rot(0, a, 0)), box((x, y + .020, z), (.031, .018, .028), .010, rot(0, a, 0))) for x, y, z, a in at])


def staff(add, wood, length=(-.62, .60), knots=.006, r=.0155, bow=.02, wraps='#3a2418'):
    pts = curve([(0, length[0], 0), (bow, -.25, 0), (0, 0, 0), (-bow * .6, .3, bow * .5), (0, length[1], 0)], 7)
    s = bump(tube(pts, np.linspace(r * .85, r * 1.15, len(pts)), .008), lambda p: knots * noise(p, (.03, .10, .03), 4))
    grip = union(*[ring((0, y, 0), (.15, 1, .1), r + .004, .0052, 1.5) for y in np.arange(-.06, .061, .0135)])
    add('staff', [(s, wood), (grip, mats.leather(wraps))], 'weapon', 760, .0052, uv=.8, cull=False)


ALL = {}


def outfit(name, weapon, hides, **meta):
    def d(parts):
        def w(props):
            ALL[name] = Outfit(name, weapon, hides, parts, props, **meta)
            return props
        parts.props = w
        return parts
    return d


# ---- The classes --------------------------------------------------------------------------

STEEL = lambda **k: mats.steel('#8b8c90', **{'rust': .3, 'dents': 1.3, **k})
IRON = lambda **k: mats.steel('#57565a', **{'rust': .5, 'dents': 1.5, 'rough': .44, **k})


@outfit('soldier', 'spear', ['torso', 'upperarm', 'forearm', 'thigh', 'shin', 'foot', 'breeches', 'hair', 'open'], offhand='shield')
def soldier(P, add, r):
    """Drilled infantry: kettle hat, red coat of plates, spear and round shield."""
    red = mats.cloth('#671c14', sigil=lambda q: sigil(q, (0, 1.27), .95) * (q[:, 2] > 0), sigil_tint='#cbb98a', blood=.12)
    coat = tunic(.014, 1.00, 1.50, .003)
    riv = [V(x, y, .0) for y in np.arange(1.05, 1.46, .062) for x in np.linspace(-.15, .15, 6)]
    studs = []
    for q in riv:
        for s in (1, -1):
            z = np.linspace(.02, .22, 40)
            d = coat(np.stack([np.full(40, q[0]), np.full(40, q[1]), s * z], 1).astype(F))
            i = np.flatnonzero(d > 0)
            if len(i):
                studs.append((q[0], q[1], s * z[i[0]]))
    add('coat', [(coat, red), (rivets(studs, .0062), mats.brass())], BODY, 1300, .0072, uv=1.05, cull=False)
    add('skirts', [(skirt(1.04, .66, .152, .222, .010, 9, .02, 5, split=.02), red)], sway(1.0, .5), 800, .0082, uv=.8, cull=False)
    sleeves(add, mats.mail(), 1.55)
    bracers(add, mats.leather('#3b281b'))
    trousers(add, mats.cloth('#3b342b', grime=.9))
    boots(add, mats.leather('#33241a'))
    belt(add, mats.leather('#2b1d14'), buckle=mats.brass(), extra=[(pouches((-.135, .99, .085, -50)), mats.leather('#4a3323'))])
    # Kettle hat, brim wide enough to stand under
    hat = lathe((0, 0, 0), (0, 1, 0), [(.036, .185), (.043, .187), (.056, .128), (.075, .112), (.110, .104), (.145, .078), (.166, .030), (.170, .004)])
    hat = cut(stretch(hat, (1, 1, 1.12)), egg((0, .01, -.01), (.090, .115, .108)))
    ridge = both(stretch(ring((0, .055, 0), (1, 0, 0), .118, .008), (1, 1, 1.0)), lambda p: .07 - y_(p))
    lip = stretch(ring((0, .040, 0), (0, 1, 0), .185, .0062), (1, 1, 1.12))
    strapp = sym(tube(curve([(.092, .045, .01), (.086, -.045, .022), (.052, -.105, .060), (0, -.128, .078)], 5), .0058))
    add('hat', [(m(hat), STEEL(rust=.35, dents=1.8)), (m(union(ridge, lip)), IRON()), (m(strapp), mats.leather('#2a1c13'))], 'head', 1500, .0058, uv=1.35, cull=False)
    add('collar', [(bump(ring((0, 1.525, .0), (0, 1, .15), .078, .030, 1.3), lambda p: .004 * noise(p, .02, 3)), mats.mail())], ['chest', 'neck'], 420, .0072, uv=.8, cull=False)
    dome = both(shell(egg(A + V(0, .012, 0), (.082, .080, .088), frame(-UA)), .006), half(UA, float(np.dot(A, UA)) + .03))
    tiers = [lame(A + UA * (.040 + .032 * i), -UA, .082 - .003 * i, -.026, .022, .004, .2, roll=.0055) for i in range(2)]
    add('spaulder', [(union(dome, *tiers), STEEL(dents=1.6))], lambda p: [('clav.L', .4), ('arm.L', .6)], 720, .0060, uv=.95, mirror=True, cull=False)
    tether_on(P, .165)


def round_shield(add, face, r=.31, boss=None):
    z = lambda p: p[:, 2] + .55 * (p[:, 0] ** 2 + p[:, 1] ** 2)
    rad = lambda p: np.sqrt(p[:, 0] ** 2 + p[:, 1] ** 2)
    board = lambda p: np.maximum(np.abs(z(p)) * .9 - .011, rad(p) - r + .006 * noise(p, .03, 7))
    rim = lambda p: np.maximum(np.abs(z(p)) * .9 - .019, np.abs(rad(p) - r + .006) - .013)
    boss_ = both(blend(.01, egg((0, 0, .015), (.075, .075, .058)), cyl((0, 0, -.004), (0, 0, .020), .100, .006)), half((0, 0, -1), .01))
    nails = [(np.cos(a) * (r - .008), np.sin(a) * (r - .008), .020 - .55 * r * r) for a in np.linspace(0, TAU, 16, endpoint=False)]
    bar = union(tube([(0, -.06, -.02), (0, -.055, -.058), (0, .055, -.058), (0, .06, -.02)], .010))
    add('shield', [(board, face), (union(rim, boss_), boss or IRON()), (rivets(nails, .0085), mats.brass()), (bar, mats.leather())], 'off', 1300, .0066, uv=1.0, cull=False)


@soldier.props
def _(P, add):
    haft = bump(limb((0, -.75, 0), (0, 1.05, 0), .0155, .0150), lambda p: .002 * noise(p, (.03, .2, .03), 3))

    def leaf(p):
        y = p[:, 1]
        w = np.interp(y, [1.08, 1.15, 1.22, 1.46], [.012, .058, .062, .001])
        t = .014 * np.clip(1 - np.abs(p[:, 0]) / np.maximum(w, .003), 0, 1) ** .7
        return np.maximum(np.maximum(np.abs(p[:, 0]) - w, (np.abs(p[:, 2]) - t) * .8), np.maximum(1.08 - y, y - 1.46))
    lugs = union(limb((-.055, 1.065, 0), (.055, 1.065, 0), .009, .009), limb((0, .93, 0), (0, 1.12, 0), .021, .015))
    add('spear', [(leaf, STEEL(blood=.45, rough=.28)), (lugs, IRON()), (haft, mats.wood('#4a3524'))], 'weapon', 900, .0048, uv=1.0, cull=False)
    add('pennon', [(move(sheet((-.27, -.13, 0), (0, 0, 0), (.028, .038, .045), folds=(.010, 40), rag=.07, holes=.4, seed=3), (0, 1.02, .02)), mats.cloth('#671c14'))], 'weapon', 180, .0055, uv=.8, cull=False)
    red = mats.cloth('#671c14', sigil=lambda q: sigil(q, (0, 0), 2.0) * (q[:, 2] > -.08), sigil_tint='#cbb98a', grime=.8, blood=.15)
    wood = mats.wood('#4a3726', 1, planks=.095)

    def face(s):
        c, ro, me, g = wood.shade(s)
        c2, *_ = red.shade(s)
        return mix(c, c2, step(-.25, .05, fbm(s.q, .09, 5, 9) + .16) * .9), ro, me, g
    round_shield(add, mats.Mat(face, wood.detail))


@outfit('militia', 'fork', ['torso', 'thigh', 'shin', 'breeches', 'open'])
def militia(P, add, r):
    """A farmer with nothing left to lose: straw hat, a door plank for armor, a pitchfork."""
    tan = mats.cloth('#8a7347', grime=.95, blood=.12, weave=.0045)
    straw = mats.fur('#5c451c', '#d6b45c')
    add('smock', [(tunic(.013, 1.0, 1.49, .008), tan)], BODY, 900, .0080, uv=.9, cull=False)
    add('smock skirt', [(skirt(1.05, .70, .150, .225, .014, 8, .06, 12), tan)], sway(1.0, .5), 760, .0088, uv=.75, cull=False)
    sleeves(add, tan, .92, .012)
    trousers(add, mats.cloth('#4d4636', grime=1.0, weave=.0045))
    wr = union(*[ring(AN + V(-.004, .035 + .034 * i, -.008 - .006 * i), (.12 * (-1) ** i, 1, .1), .044 + .0035 * i, .0105, 1.6) for i in range(7)])
    add('leg wraps', [(wr, mats.cloth('#6b5e45', grime=1.0, weave=.005))], 'shin.L', 460, .0075, uv=.6, mirror=True, cull=False)
    rope = union(*[ring((0, 1.03 + d, 0), (.03 * k, 1, .02), .160, .0095) for d, k in ((.008, 1), (-.010, -1))])
    rope = stretch(rope, (1, 1, .82))
    knot = union(egg((.03, 1.03, .138), (.022, .020, .018)), tube(curve([(.03, 1.03, .145), (.045, .95, .150), (.040, .86, .165)], 5), .009))
    sick = (union(limb((-.15, 1.0, .06), (-.155, .90, .065), .012, .011), tube(curve([(-.155, .90, .065), (-.17, .82, .10), (-.165, .80, .17), (-.155, .85, .20)], 6), np.linspace(.010, .002, 19))), IRON(rust=.8))
    add('rope belt', [(bump(union(rope, knot), lambda p: .003 * np.sin((p[:, 0] + p[:, 1] + p[:, 2]) * 260)), mats.cloth('#a58c5a', weave=.006)), sick], 'hips', 700, .0058, uv=.8, cull=False)
    # A cupboard door on straps
    plank = box((0, 1.27, .163), (.118, .150, .011), .004, rot(3, 0, 4))
    plank = cut(plank, box((.09, 1.40, .163), (.03, .03, .05), .0, rot(0, 0, 30)))
    iron = union(box((0, 1.35, .176), (.112, .012, .005), .002, rot(3, 0, 4)), box((0, 1.19, .174), (.112, .012, .005), .002, rot(3, 0, 4)), ring((.055, 1.27, .185), (0, 0, 1), .020, .005))
    ties = union(strap([(-.09, 1.40, .165), (-.11, 1.53, .05), (-.09, 1.50, -.10), (0, 1.36, -.145)], .015, .004, (0, .6, 1)), strap([(.09, 1.40, .165), (.11, 1.53, .05), (.09, 1.50, -.10), (0, 1.36, -.145)], .015, .004, (0, .6, 1)), strap([(-.115, 1.17, .16), (-.180, 1.16, .02), (-.12, 1.18, -.11), (0, 1.20, -.13), (.12, 1.18, -.11), (.180, 1.16, .02), (.115, 1.17, .16)], .013, .004, (0, 0, 1)))
    add('plank', [(plank, mats.wood('#6a4c30', 1, planks=.06)), (iron, IRON(rust=.9)), (ties, mats.leather('#33231a'))], ['chest', 'spine'], 900, .0058, uv=.95, cull=False)
    scarf = bump(union(ring((0, 1.525, .005), (0, 1, .25), .080, .030, 1.1), limb((.05, 1.50, .10), (.085, 1.40, .150), .024, .013)), lambda p: .008 * noise(p, .03, 3))
    add('scarf', [(scarf, mats.cloth('#3d5878', grime=.9))], ['chest', 'neck'], 460, .0072, uv=.8, cull=False)
    # Straw hat: a wide, fraying disc
    def hat(p):
        rr = np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2)
        a = np.arctan2(p[:, 0], p[:, 2])
        R = .255 + .016 * noise(np.stack([a * 2, 0 * a, 0 * a], 1).astype(F), .12, 4) + .008 * np.sin(a * 40)
        top = .060 - .34 * np.clip(rr - .095, 0, 1) + .020 * np.sin(a * 2 + 1) * np.clip(rr / .25, 0, 1) + .095 * np.clip(1 - (rr / .105) ** 3, 0, 1) ** .6
        return np.maximum((np.abs(p[:, 1] - top) - .0095) * .55, (rr - R) * .8)
    weave = lambda p: .0028 * np.sin(np.sqrt(p[:, 0] ** 2 + p[:, 2] ** 2) * 520)
    band = stretch(ring((0, .072, 0), (0, 1, 0), .108, .010, 1.7), (1, 1, 1))
    add('straw hat', [(m(hat), mats.Mat(straw.shade, lambda q, s: weave(q - C) + straw.detail(q, s) * .25)), (m(band), mats.cloth('#3d5878', grime=.9))], 'head', 1300, .0072, uv=1.15, cull=False)
    tether_on(P, .185, 1.30, .9)


def fork_prop(P, add, L=1.0, tines=(-.085, 0, .085)):
    haft = bump(limb((0, -.78 * L, 0), (0, .88 * L, 0), .0170, .0155), lambda p: .004 * noise(p, (.04, .15, .04), 3))
    y = .88 * L
    t = [tube(curve([(x * .25, y, 0), (x, y + .07, 0), (x * 1.08, y + .22, .012), (x * 1.0, y + .40, 0)], 5), np.linspace(.0115, .0025, 16)) for x in tines]
    add('fork', [(union(*t, limb((0, y - .10, 0), (0, y + .03, 0), .022, .018), limb((tines[0], y + .07, 0), (tines[-1], y + .07, 0), .009, .009)), IRON(rust=.7, blood=.5)), (haft, mats.wood('#6b5034'))], 'weapon', 900, .0050, uv=.95, cull=False)


@militia.props
def _(P, add):
    fork_prop(P, add)


@outfit('recruit', 'fork', ['torso', 'thigh', 'shin', 'breeches', 'hair', 'open'])
def recruit(P, add, r):
    """Militia's friend: a cooking pot for a helmet and a coat several sizes too big."""
    tan = mats.cloth('#75684c', grime=1.0, blood=.1, weave=.0045)
    add('smock', [(tunic(.020, 1.0, 1.49, .010), tan)], BODY, 800, .0085, uv=.85, cull=False)
    add('smock skirt', [(skirt(1.05, .60, .158, .245, .016, 8, .08, 15), tan)], sway(1.0, .5), 700, .0090, uv=.7, cull=False)
    sleeves(add, tan, 1.75, .016)
    trousers(add, mats.cloth('#40392c', grime=1.0))
    belt(add, mats.cloth('#a58c5a', weave=.006), w=.012)
    pot = cut(lathe((0, .03, 0), (0, 1, 0), [(0, .116), (.012, .120), (.02, .108), (.09, .112), (.13, .100), (.145, .06), (.148, .01)]), egg((0, .0, 0), (.095, .125, .110)))
    pot = stretch(pot, (1, 1, 1.06))
    lug = union(ring((.125, .075, 0), (0, 0, 1), .022, .006), ring((-.125, .075, 0), (0, 0, 1), .022, .006), ring((0, .180, 0), (0, 0, 1), .014, .005))
    add('pot', [(move(m(union(pot, lug)), (0, 0, 0)), mats.steel('#4b4746', rust=.6, dents=2.2, rough=.5))], 'head', 900, .0060, uv=1.1, cull=False)
    add('scarf', [(bump(ring((0, 1.525, .005), (0, 1, .25), .082, .034, 1.1), lambda p: .009 * noise(p, .03, 3)), mats.cloth('#3d5878', grime=.9))], ['chest', 'neck'], 360, .0075, uv=.75, cull=False)
    tether_on(P, .160, 1.34, .85)


@recruit.props
def _(P, add):
    fork_prop(P, add, .85, (-.05, .05))


@outfit('knight', 'sword', ['torso', 'upperarm', 'forearm', 'thigh', 'shin', 'foot', 'breeches', 'hair', 'fist', 'open', 'neck'], offhand='shield')
def knight(P, add, r):
    """A wall of salvaged plate behind a door-sized shield. Candles burn on his helm to draw every eye."""
    from cast import human_knight as K
    keep = {'sleeves', 'legs', 'hauberk', 'cuirass', 'belly', 'faulds', 'tasset', 'belt', 'tabard', 'tail', 'pauldron.L', 'pauldron.R', 'armplate', 'gauntlet', 'legplate', 'sabaton', 'gorget', 'chain', 'tether'}
    blue = mats.cloth('#1f3b66', sigil=lambda q: sigil(q, (0, .74), 1.15) * (q[:, 2] > 0), sigil_tint='#c9c4b4', blood=.2)
    for p in K.parts():
        if p.name in keep:
            if p.name in ('tabard', 'tail'):
                p.layers = [(p.layers[0][0], blue)]
            p.tris = int(p.tris * .86)
            P.append(p)
    # An open helm: high dome, deep neck guard and cheek plates, with the face bare between them.
    dome = egg((0, .040, -.012), (.100, .112, .124))
    cap = both(shell(dome, .007, .012), lambda p: -(y_(p) - .040 + .42 * np.clip(-p[:, 2] + .06, -.05, .20)))
    neck = both(shell(blend(.04, dome, limb((0, -.03, -.03), (0, -.15, -.055), .098, .122)), .007, .015), lambda p: np.maximum(p[:, 2] + .012 + .25 * (y_(p) + .03), -.150 - y_(p)))
    cheeks = sym(both(shell(egg((0, -.030, .0), (.096, .125, .118)), .007, .012), box((.085, -.052, .040), (.045, .070, .046), .016, rot(0, 0, 0))))
    brow = both(shell(dome, .015, .02), lambda p: np.abs(y_(p) - .050 + .10 * np.clip(-p[:, 2], -.2, 1)) - .010)
    crest = both(shell(dome, .024, .02), lambda p: np.maximum(np.abs(p[:, 0]) - .007, .052 - y_(p)))
    waxes, wicks, flames = [], [], []
    for i, (x, z, h) in enumerate(((0, .0, .120), (.045, .03, .080), (-.040, .035, .095), (.04, -.045, .065), (-.045, -.035, .075), (0, .072, .050))):
        base = V(x, .152 - 4.2 * (x * x + z * z), z - .01)
        b, w = candle(base, h, .0145)
        waxes.append(b)
        wicks.append(w)
        flames.append(C + base + V(0, h + .02, 0))
    r.meta['flames'] = [[round(float(a), 4) for a in f] for f in flames]
    add('helm', [(m(union(cap, neck, cheeks)), STEEL(rust=.35, dents=1.4)), (m(union(brow, crest)), mats.brass()), (m(union(*waxes)), mats.wax())], 'head', 2300, .0052, uv=1.4, cull=False)
    add('wicks', [(m(union(*wicks)), mats.glow('#ffca70'))], 'head', 120, .0032, uv=.7, cull=False)
    cape(add, mats.cloth('#1b2c4a', blood=.15, grime=.9), .14, .27, .42, .20, .4)


@knight.props
def _(P, add):
    from cast import human_knight as K
    blue = mats.cloth('#1f3b66', sigil=lambda q: sigil(q, (0, .04), 2.35), sigil_tint='#c9c4b4', grime=.8, blood=.2)
    wood = mats.wood('#4a3726', 1, planks=.095)

    def face(s):
        c, ro, me, g = wood.shade(s)
        c2, *_ = blue.shade(s)
        k = step(-.15, .15, fbm(s.q, .10, 5, 9) + .12) * (s.q[:, 2] > -.55 * s.q[:, 0] ** 2 - .05 * s.q[:, 1] ** 2)
        return mix(c, c2, k * .88), ro, me, g
    for p in K.props():
        if p.name == 'shield':
            p.layers[0] = (p.layers[0][0], mats.Mat(face, wood.detail))
        P.append(p)


@outfit('champion', 'greatsword', ['torso', 'thigh', 'shin', 'foot', 'breeches', 'forearm', 'open'])
def champion(P, add, r):
    """Gilded, crowned and worshipped: broad gold shoulders, a crimson cape and a blade as long as its bearer."""
    gold = mats.steel('#b98d3a', rust=.06, dents=1.1, rough=.30, grime=.75, blood=.12)
    dark = mats.brass('#7a5a26')
    crim = mats.cloth('#6a0f1c', blood=.15, grime=.6)
    chest = blend(.05, egg((0, 1.37, .005), (.198, .172, .152)), egg((0, 1.24, .02), (.160, .15, .132)))
    chest = blend(.016, chest, sym(egg((.078, 1.395, .108), (.082, .062, .050), rot(8, 20, -8))), *[sym(egg((.034, y, .138), (.032, .026, .016))) for y in (1.27, 1.21)])
    chest = cut(chest, egg((0, 1.555, .0), (.105, .09, .10)), sym(egg((.235, 1.455, -.01), (.072, .10, .10))), half((0, 1, .12), 1.165), k=.010)
    sun = lambda q: (np.sin(np.arctan2(q[:, 0], q[:, 1] - 1.335) * 16) > .2) * (np.hypot(q[:, 0], q[:, 1] - 1.335) < .10 + .03 * (np.sin(np.arctan2(q[:, 0], q[:, 1] - 1.335) * 8) > 0)) * (np.hypot(q[:, 0], q[:, 1] - 1.335) > .038) * (q[:, 2] > 0) * 1.0
    add('cuirass', [(chest, mats.steel('#b98d3a', rust=.06, dents=1.2, rough=.30, engrave=sun)), (union(ring((0, 1.500, .012), (0, 1, .28), .098, .010), stretch(ring((0, 1.172, .012), (0, 1, .1), .158, .010), (1, 1, .86))), dark)], 'chest', 1300, .0065, uv=1.1, cull=False)
    belly = blend(.04, egg((0, 1.12, .012), (.150, .13, .122)), egg((0, 1.02, .01), (.155, .09, .125)))
    bands = [lame((0, y, .01), (0, 1, 0), .150 + .010 * i, -.030, .030, .005, .06, .84) for i, y in enumerate((1.15, 1.105, 1.06))]
    add('belly', [(belly, mats.mail()), (union(*bands), gold)], ['spine', 'hips', 'chest'], 620, .0070, cull=False)
    for s, name in ((1, 'pteruges'),):
        strips = union(*[box((np.sin(a) * .188, .855 + .012 * np.cos(i * 2.3), np.cos(a) * .188 * .84), (.026, .150, .0055), .004, rot(-6 * np.cos(a), np.degrees(a), 6 * np.sin(a))) for i, a in enumerate(np.linspace(0, TAU, 16, endpoint=False))])
        tips = union(*[box((np.sin(a) * .200, .720 + .012 * np.cos(i * 2.3), np.cos(a) * .200 * .84), (.024, .024, .009), .004, rot(-6 * np.cos(a), np.degrees(a), 6 * np.sin(a))) for i, a in enumerate(np.linspace(0, TAU, 16, endpoint=False))])
        add(name, [(strips, mats.leather('#5a1518')), (tips, gold)], sway(1.0, .55), 1000, .0072, uv=.8, cull=False)
    belt(add, mats.leather('#3a1613'), y=1.02, w=.028, r=.170, extra=[(egg((0, 1.02, .145), (.048, .042, .020)), gold)])
    # Shoulders like a pair of roaring suns
    c0 = A + V(.006, .022, 0)
    dome = both(shell(egg(c0, (.120, .112, .128), frame(-UA)), .007), half(UA, float(np.dot(c0, UA)) + .035))
    tiers = [lame(c0 + UA * (.040 + .040 * i), -UA, .118 - .006 * i, -.034, .030, .005, .22, 1.06, roll=.0075) for i in range(3)]
    rays = union(*[limb(c0 + frame(-UA) @ V(np.sin(a) * .07, .085, np.cos(a) * .07), c0 + frame(-UA) @ V(np.sin(a) * .15, .165, np.cos(a) * .15), .015, .002) for a in np.linspace(0, TAU, 7, endpoint=False)])
    add('pauldron', [(union(dome, *tiers), gold), (rays, dark)], lambda p: [('clav.L', .45), ('arm.L', .55)], 1500, .0062, uv=1.05, mirror=True, cull=False)
    van = both(shell(FORE, .010, .02), cyl(E + FA * .05, W - FA * .015, .2))
    cuff = lame(E + FA * .055, -FA, .060, -.050, .012, .005, .35)
    add('vambrace', [(union(van, cuff), gold), (union(*around_rings(.10, .20)), dark)], 'fore.L', 640, .0062, uv=.9, mirror=True, cull=False)
    gre = both(shell(blend(.02, SHIN, limb(KN + V(0, -.05, .050), AN + V(0, .05, .040), .010, .008)), .010), lambda p: np.maximum(AN[1] + .02 - y_(p), y_(p) - KN[1] + .05))
    kn = blend(.010, egg(KN + V(0, .0, .020), (.070, .076, .068)), limb(KN + V(0, .02, .07), KN + V(0, .075, .092), .018, .003))
    trousers(add, mats.leather('#2e1a16'))
    add('greave', [(union(gre, kn), gold)], ['leg.L', 'shin.L'], 700, .0068, uv=.8, mirror=True, cull=False)
    boots(add, mats.leather('#33201a'), .30)
    cape(add, crim, .20, .42, .10, .07, .12, 11, 1300)
    add('collar', [(bump(blend(.03, sym(limb((.02, 1.535, -.085), (.17, 1.530, -.02), .044, .038)), limb((-.05, 1.54, -.09), (.05, 1.54, -.09), .046, .046)), lambda p: .010 * noise(p, (.024, .05, .024), 3)), mats.fur('#6b6152', '#e4dcc8'))], SHOULDERS, 620, .0074, uv=.75, cull=False)
    # A crown, hammered from something holier
    band = both(stretch(lambda p: np.abs(np.hypot(p[:, 0], p[:, 2]) - .096 - .10 * np.clip(p[:, 1] - .06, -.05, .2)) - .0055, (1, 1, 1.16)), lambda p: np.abs(y_(p) - .068) - .020)
    pts = around((0, .085, 0), (0, 1, 0), .097, 9, squash=1.16)
    sp = [blend(.004, limb(V(*q) + V(0, -.01, 0), V(*q) * V(1.22, 1, 1.20) + V(0, .055 + .075 * (np.cos(i / 9 * TAU) * .5 + .5) ** 2, 0), .0135, .0022), ball(V(*q) * V(1.22, 1, 1.20) + V(0, .058 + .075 * (np.cos(i / 9 * TAU) * .5 + .5) ** 2, 0), .0062)) for i, q in enumerate(pts)]
    gems = union(*[ball(V(*q) * V(1.03, 1, 1.03) + V(0, -.018, 0), .0088) for q in pts])
    add('crown', [(m(union(band, *sp)), gold), (m(gems), mats.glow('#ff3a3a', .55))], 'head', 1500, .0042, uv=1.3, cull=False)
    tether_on(P, .185, 1.36, 1.0)


def around_rings(a, b):
    return [ring(E + FA * t, FA, .054 - .05 * t, .0065, 1.2) for t in (a, b)]


@champion.props
def _(P, add):
    st = STEEL(rust=.12, dents=.7, rough=.22, blood=.35)

    def blade(p):
        y = p[:, 1]
        w = np.interp(y, [.20, .28, .34, .42, 1.25, 1.52], [.036, .036, .092, .064, .056, .001])
        x = np.abs(p[:, 0]) - w + .006 * np.clip(noise(np.stack([y, np.sign(p[:, 0]) * 3, 0 * y], 1).astype(F), .04, 6) - .4, 0, 1) * 2
        t = .0150 * np.clip(1 - np.abs(p[:, 0]) / np.maximum(w, .004), 0, 1) ** .7
        full = np.where((np.abs(p[:, 0]) < .010) & (y < 1.0), .0045, 0)
        return np.maximum(np.maximum(x, (np.abs(p[:, 2]) - t + full) * .75), np.maximum(.19 - y, y - 1.52))
    gold = mats.brass('#b98d3a')
    guard = union(tube(curve([(-.20, .235, 0), (-.12, .19, 0), (0, .18, 0), (.12, .19, 0), (.20, .235, 0)], 5), [*np.linspace(.008, .018, 11), *np.linspace(.018, .008, 10)]), ball((-.205, .240, 0), .020), ball((.205, .240, 0), .020), box((0, .18, 0), (.034, .034, .026), .010))
    pom = union(egg((0, -.245, 0), (.034, .034, .028)), *[limb((0, -.245, 0), (np.sin(a) * .058, -.245 + np.cos(a) * .058, 0), .012, .002) for a in np.linspace(0, TAU, 8, endpoint=False)])
    grip = bump(limb((0, -.22, 0), (0, .17, 0), .0170, .0185), lambda p: .0028 * np.sin(p[:, 1] * 260))
    runes = lambda q: ((np.abs(q[:, 0]) < .009) & (q[:, 1] < .98) & (q[:, 1] > .4) & (noise(q, (.004, .010, .05), 3) > .05)) * 1.0
    add('blade', [(blade, st)], 'weapon', 700, .0058, uv=1.15, cull=False)
    add('hilt', [(union(guard, pom), gold), (grip, mats.leather('#4a1214'))], 'weapon', 900, .0048, uv=1.0, cull=False)


@outfit('avenger', 'axe', ['breeches', 'hair', 'open'])
def avenger(P, add, r):
    """Hooded in blood red, carrying what is left of every companion who fell."""
    red = mats.cloth('#5c1412', blood=.2, grime=.8, weave=.004)
    iron = IRON(rust=.6, blood=.2)
    lea = mats.leather('#33231a', blood=.15)
    hood(add, red, None, .55, .012, tris=1200)
    mantle(add, red, 1.40, .012, rag=.05)
    cape(add, red, .18, .36, .22, .36, .6, 5, 1200)
    ln = chain([(-.17, 1.50, .06), (-.08, 1.44, .135), (.03, 1.33, .158), (.12, 1.20, .135), (.145, 1.10, .09)], .036, .0066)
    st = strap([A + V(-.02, .06, .05), (.07, 1.45, .142), (-.05, 1.27, .152), (-.14, 1.12, .10)], .020, .005, (0, .3, 1))
    sb = strap([A + V(-.02, .06, -.06), (.07, 1.46, -.142), (-.05, 1.27, -.135), (-.14, 1.12, -.10)], .020, .005, (0, .3, -1))
    add('chains', [(ln, iron), (union(st, sb), lea)], ['chest', 'spine'], 1100, .0052, uv=.75, cull=False)
    # A fallen knight's shield for a pauldron
    n = unit(V(.72, .66, .20))
    fr = frame(np.cross(n, V(0, 0, 1)) * -1, n)
    c = A + n * .098

    def plate(p):
        q = (p - c) @ fr / .60
        x, y = q[:, 0], q[:, 1]
        z = q[:, 2] + 1.5 * x * x + 1.7 * y * y
        w = np.interp(y, [-.34, -.10, .18, .25], [.02, .195, .225, .19])
        return np.maximum(np.maximum(np.abs(z) - .015, (np.abs(x) - w) * .85), np.maximum(-.34 - y, y - .25 + .03 * noise(q, .04, 3)) * .9) * .60
    sp = union(egg(c, (.034, .034, .034)), *[limb(c + fr @ V(x, y, -.01), c + n * .11 + fr @ V(x * 1.6, y * 1.6, 0), .014, .0015) for x, y in ((-.06, .06), (.06, .06), (0, -.06))])
    add('dead shield', [(plate, STEEL(rust=.5, dents=2.2, blood=.35)), (sp, iron)], lambda p: [('clav.L', .4), ('arm.L', .6)], 760, .0062, uv=1.0, cull=False)
    tiers = flip(union(*[lame(A + UA * (.02 + .036 * i), -UA, .084 - .003 * i, -.028, .024, .005, .2, roll=.006) for i in range(3)]))
    add('spaulder', [(tiers, iron)], lambda p: [('clav.R', .35), ('arm.R', .65)], 520, .0062, uv=.85, cull=False)
    bt = both(lambda p: np.abs(np.sqrt(p[:, 0] ** 2 + (p[:, 2] / .80) ** 2) - .160) * .8 - .009, box((0, 1.0, 0), (.4, .032, .4)))
    add('belt', [(bt, lea), (union(cut(ring((0, 1.0, .138), (0, 0, 1), .038, .008), box((0, 1.0, .15), (.006, .006, .05))), rivets(around((0, 1.0, 0), (0, 1, 0), .170, 14, squash=.8), .008)), iron)], 'hips', 720, .0064, uv=.85, cull=False)
    sk = [move(skull(.74), (.135, .905, .125), rot(12, 42, 8)), move(skull(.68, jaw=False), (.185, .895, .0), rot(8, 84, -10)), move(skull(.60), (.045, .895, .160), rot(16, 10, -9)), move(skull(.66), (-.150, .900, .095), rot(14, -50, 10))]
    add('skulls', [(union(*sk), mats.bone('#b09d72', cracks=1.2))], lambda p: [('hips', .6), ('trinket', .4 * step(-.02, .02, p[:, 0])), ('hips', .4 * step(.02, -.02, p[:, 0]))][:2] if False else [('hips', 1.0)], 2000, .0050, uv=1.1, cull=False)
    fr_ = sheet((.40, .66, .92, 1.01), (.180, .172, .160, .140), (.10, .098, .098, .10), bend=.9, folds=(.013, 30), rag=.16, holes=.4, seed=13)
    bk_ = sheet((.34, .66, .92, 1.01), (-.185, -.180, -.165, -.14), (.13, .125, .118, .115), bend=-.9, folds=(.013, 28), rag=.18, holes=.4, seed=17)
    add('loin', [(fr_, red)], along(['hips', 'front1', 'front2'], [(0, 1.02, .14), (0, .98, .15), (0, .70, .17), (0, .38, .18)]), 460, .0072, uv=.9, cull=False)
    add('loin back', [(bk_, lea)], along(['hips', 'back1', 'back2'], [(0, 1.02, -.13), (0, .98, -.14), (0, .70, -.17), (0, .34, -.18)]), 420, .0074, uv=.7, cull=False)
    wr = union(*[ring(E + FA * (.05 + .024 * i), FA + V(.1 * (-1) ** i, 0, .08), .049 - .0022 * i, .0088, 1.5) for i in range(9)])
    add('wraps', [(wr, mats.cloth('#6a5b45', blood=.5, weave=.004))], 'fore.L', 520, .0060, uv=.75, mirror=True, cull=False)
    boots(add, lea, .55, iron)
    tether_on(P, .160, 1.33, 1.0)


@avenger.props
def _(P, add):
    from cast import troll_avenger as T
    k = .78
    for p in T.props():
        for i, (f, mat) in enumerate(p.layers):
            p.layers[i] = ((lambda p_, f=f: f(p_ / k) * k), mat)
        p.res *= k
        p.tris = int(p.tris * .8)
        P.append(p)


@outfit('beastmaster', 'hatchet', ['breeches', 'hair', 'open'], offhand='hatchet')
def beastmaster(P, add, r):
    """Wears the pack's old leader: a wolf's head over the brow, its hide down the back. Fights with two hatchets."""
    pelt = mats.fur('#2e2822', '#a08c70')
    lea = mats.leather('#5a3d26', blood=.1)
    fur_n = lambda a=.011, s=3: (lambda p: a * .7 * noise(p, (.028, .070, .028), s))
    top = egg((0, .050, -.030), (.112, .098, .128))
    snout = blend(.03, limb((0, .115, .06), (0, .108, .185), .058, .036), egg((0, .100, .190), (.036, .026, .030)))
    brow = sym(limb((.022, .148, .085), (.064, .138, .030), .022, .020))
    ears = sym(cut(blend(.012, limb((.066, .135, -.030), (.098, .245, -.055), .036, .006)), limb((.072, .150, -.005), (.099, .235, -.040), .020, .003), k=.01))
    h = blend(.03, top, snout, brow)
    h = cut(blend(.012, h, ears), egg((0, -.020, .06), (.088, .098, .15)), sym(egg((.045, .128, .112), (.014, .010, .016))), sym(ball((.013, .105, .222), .0065)), k=.012)
    h = cut(h, egg((0, .0, -.02), (.090, .108, .108)))
    teeth = union(*[sym(limb((x, .085, z), (x * 1.02, .055 + (.0 if i else -.022), z + .006), .0085, .0015)) for i, (x, z) in enumerate(((.026, .188), (.038, .150), (.046, .120), (.052, .092)))])
    add('wolf head', [(m(bump(h, fur_n(.009))), pelt), (m(teeth), mats.bone('#c4b487')), (m(sym(ball((.045, .126, .106), .0125))), mats.glow('#ffb63a', .8)), (m(egg((0, .114, .222), (.018, .012, .010))), mats.leather('#120d0b'))], 'head', 2100, .0056, uv=1.35, cull=False)
    ys = (.20, .55, .95, 1.30, 1.56)
    hide = sheet(ys, (-.31, -.28, -.235, -.19, -.115), (.16, .26, .30, .27, .19), bend=-.65, thick=.016, folds=(.012, 16), rag=.16, holes=.0, seed=9)
    add('pelt', [(bump(hide, fur_n(.012, 5)), pelt)], along(['chest', 'cape1', 'cape2', 'cape3', 'cape4'], [(0, 1.56, -.1), (0, 1.45, -.17), (0, 1.15, -.22), (0, .85, -.26), (0, .55, -.30), (0, .2, -.33)]), 1100, .0125, uv=.7, cull=False)
    sh = blend(.04, sym(limb((.03, 1.53, -.05), A + V(.03, .03, 0), .070, .072)), limb((-.05, 1.54, -.08), (.05, 1.54, -.08), .06, .06))
    paws = sym(tube(curve([(.12, 1.52, .06), (.105, 1.42, .135), (.075, 1.32, .155)], 5), np.linspace(.036, .024, 11), .01))
    claws = union(*[sym(limb((.075 + x, 1.315, .160), (.075 + x * 1.3, 1.275, .178), .0065, .001)) for x in (-.016, 0, .016)])
    add('shoulders', [(bump(blend(.02, sh, paws), fur_n(.013)), pelt), (claws, mats.bone('#2a2320'))], SHOULDERS + ['arm.L', 'arm.R'], 1200, .0078, uv=.85, cull=False)
    tooth = [limb(c, V(*c) + V(0, -.050, .006), .0085, .0015) for c in curve([(-.095, 1.47, .100), (-.05, 1.40, .140), (0, 1.375, .152), (.05, 1.40, .140), (.095, 1.47, .100)], 3)]
    add('teeth', [(union(*tooth), mats.bone('#c9b98d')), (tube(curve([(-.095, 1.475, .095), (-.05, 1.405, .138), (0, 1.38, .150), (.05, 1.405, .138), (.095, 1.475, .095)], 5), .005), lea)], 'chest', 760, .0046, uv=.8, cull=False)
    belt(add, lea, 1.0, .034, IRON(), .164, [(pouches((.150, .955, .06, 60), (-.120, .955, .105, -40)), mats.leather('#3a281a'))])
    kilt = both(bump(shell(blend(.05, egg((0, .93, 0), (.178, .16, .150)), sym(egg((.10, .82, 0), (.105, .17, .115)))), .014, .05), fur_n(.014, 7)), lambda p: np.maximum(.70 + .05 * noise(p, .035, 5) - y_(p), y_(p) - .99))
    add('kilt', [(kilt, mats.fur('#3a2a1c', '#8d6d48'))], sway(1.0, .55), 900, .0092, uv=.7, cull=False)
    boots(add, mats.leather('#4a3422'), .70, mats.fur('#3a2a1c', '#8d6d48'), fur=True)
    bracers(add, mats.leather('#4a3422'))
    whip = union(*[ring((.170, .90 + .006 * i, -.03), (1, .1 * i, .15), .055 + .003 * i, .0070) for i in range(4)])
    add('leash', [(whip, mats.leather('#22170f'))], 'hips', 420, .0055, uv=.6, cull=False)
    tether_on(P, .165, 1.29, .95)


def hatchet(bone_):
    haft = bump(limb((0, -.16, 0), (.008, .42, 0), .0145, .0150), lambda p: .002 * noise(p, (.03, .1, .03), 3))

    def head(p):
        x, y = p[:, 0], p[:, 1] - .37
        w = np.interp(x, [-.03, .02, .13, .165], [.032, .030, .085, .100])
        t = np.interp(x, [-.03, .03, .160, .172], [.022, .018, .0045, .0005])
        r1 = np.hypot(x - .02, y) - .150
        return np.maximum(np.maximum((np.abs(y + .10 * np.clip(x, 0, 1)) - w) * .85, np.abs(p[:, 2]) - t), np.maximum(-.045 - x, np.maximum(r1, x - .172)))
    lash = union(*[ring((0, y, 0), (.2, 1, .1), .017, .0052, 1.4) for y in (.29, .305, .32, *np.arange(-.05, .055, .014))])
    fang = union(limb((-.03, .37, 0), (-.11, .345, 0), .014, .002))
    return [(head, STEEL(rust=.4, dents=1.5, blood=.45)), (haft, mats.wood('#4a3322')), (lash, mats.leather('#2a1b12')), (fang, mats.bone())]


@beastmaster.props
def _(P, add):
    add('hatchet', hatchet(1), 'weapon', 900, .0048, uv=1.1, cull=False)
    add('second hatchet', hatchet(1), 'off', 900, .0048, uv=.9, cull=False)


@outfit('archer', 'bow', ['torso', 'upperarm', 'thigh', 'shin', 'foot', 'breeches', 'hair', 'open'])
def archer(P, add, r):
    """Green hood, leather jack, and a yew bow taller than most who carry one."""
    green = mats.cloth('#38461f', grime=.75, weave=.0034)
    lea = mats.leather('#4a3120')
    hood(add, green, mats.leather('#5d4023'), 1.0, .004)
    mantle(add, green, 1.385, .011, rag=.035, trim=mats.leather('#5d4023'))
    add('jack', [(tunic(.014, 1.0, 1.49, .003), mats.leather('#5a3d26', blood=.08)), (union(*[box((x, 1.20 + .045 * i, .150), (.016, .004, .012), .002) for i in range(5) for x in (0,)]), mats.brass())], BODY, 900, .0076, uv=.95, cull=False)
    add('jack skirt', [(skirt(1.04, .72, .150, .205, .009, 8, .035, 9, split=.03), green)], sway(1.0, .55), 700, .0085, uv=.75, cull=False)
    sleeves(add, green, 1.12, .010)
    bracers(add, lea, mats.brass())
    trousers(add, mats.cloth('#3a3326', grime=.9))
    boots(add, lea, .78)
    belt(add, mats.leather('#2b1d14'), buckle=mats.brass(), extra=[(pouches((.130, .985, .090, 45)), lea), (union(box((-.165, .93, .02), (.010, .075, .020), .005, rot(8, 0, 8)), limb((-.160, 1.00, .02), (-.152, 1.07, .02), .010, .009)), mats.leather('#1f1610'))])
    # Quiver, high over the right shoulder
    a, b = V(.06, 1.06, -.175), V(-.135, 1.50, -.185)
    d = unit(b - a)
    q = cut(cyl(a, b, .050, .010, .060), cyl(a + d * .05, b + d * .1, .046))
    fl, sh = [], []
    R = frame(d)
    for i in range(9):
        o = R @ V(.030 * np.cos(i * 2.4) * (i / 9) ** .5, 0, .030 * np.sin(i * 2.4) * (i / 9) ** .5)
        t = b + d * (.10 + .025 * np.sin(i * 1.7)) + o * 1.3
        sh.append(limb(b - d * .2 + o, t, .0040, .0040))
        for k in (0, 60, 120):
            fl.append(box(t - d * .022, (.0165, .034, .0036), .002, R @ rot(0, k + i * 20, 0)))
    add('quiver', [(q, lea), (union(*[grow(x, .0015) for x in sh]), mats.wood('#8a6c42')), (union(*fl), mats.cloth('#c9bfa2', grime=.4)), (union(ring(b, d, .060, .007), ring(a + d * .1, d, .053, .006)), mats.brass())], 'chest', 1500, .0062, uv=.85, cull=False)
    add('quiver strap', [(union(strap([(-.13, 1.51, -.12), (-.10, 1.545, .0), (-.04, 1.42, .138), (.10, 1.20, .135), (.165, 1.10, .02), (.08, 1.08, -.13)], .014, .004, (0, .4, 1))), mats.leather('#2b1d14'))], ['chest', 'spine'], 320, .0060, uv=.7, cull=False)
    tether_on(P, .160, 1.33, .95)


@archer.props
def _(P, add):
    # The bow lives in the left hand; its string is drawn by the browser between these tips.
    c = curve([(0, -.80, -.12), (0, -.62, .005), (0, -.30, .060), (0, 0, .0), (0, .30, .060), (0, .62, .005), (0, .80, -.12)], 8)
    c[:, 2] = np.where(np.abs(c[:, 1]) < .3, np.interp(np.abs(c[:, 1]), [0, .12, .3], [0, .015, .050]), c[:, 2] - .010)
    rr = np.interp(np.abs(c[:, 1]), [0, .1, .3, .8], [.0185, .0155, .0165, .0065])
    limbs_ = stretch(tube(c, rr, .004), (1.0, 1, 1))
    grip = union(*[ring((0, y, 0), (.1, 1, 0), .0185, .0048, 1.5) for y in np.arange(-.055, .056, .013)])
    horn = union(*[tube(curve([(0, s * .79, -.115), (0, s * .845, -.150), (0, s * .850, -.185)], 4), np.linspace(.0095, .003, 9)) for s in (-1, 1)])
    bands = union(*[ring((0, s * y, z), (0, 1, 0), .0165, .0045, 2.2) for s in (-1, 1) for y, z in ((.16, .022), (.42, .036), (.60, .005))])
    add('bow', [(limbs_, mats.wood('#6a4526')), (grip, mats.leather('#2b1d14')), (horn, mats.bone('#b8a67a')), (bands, mats.brass())], 'off', 1100, .0050, uv=.95, cull=False)


@outfit('ranger', 'crossbow', ['torso', 'upperarm', 'forearm', 'thigh', 'shin', 'foot', 'breeches', 'hair', 'open'])
def ranger(P, add, r):
    """Hunts what comes through the gates: wide feathered hat, long teal coat, repeating crossbow."""
    teal = mats.cloth('#1b4245', grime=.7, weave=.0034)
    lea = mats.leather('#5b4128')
    add('coat', [(tunic(.015, 1.0, 1.49, .004), teal)], BODY, 900, .0076, uv=.95, cull=False)
    robe(add, teal, .34, .285, 6, .05, 1200, 'coat tails', split=.055, r0=.152)
    sleeves(add, teal, 1.80, .012)
    trousers(add, mats.leather('#33261b'))
    boots(add, lea, .95)
    belt(add, mats.leather('#2b1d14'), buckle=mats.brass(), extra=[(pouches((.130, .985, .090, 45), (-.135, .985, .085, -48)), lea)])
    col = both(shell(bump(limb((0, 1.46, -.01), (0, 1.625, -.018), .098, .112), folds(.004, 40)), .008, .02), lambda p: np.maximum(1.49 - y_(p), np.maximum(y_(p) - 1.610, p[:, 2] - .055 + .5 * (y_(p) - 1.5))))
    add('high collar', [(col, teal)], ['chest', 'neck'], 520, .0072, uv=.85, cull=False)
    cape(add, teal, .16, .27, .55, .10, .25, 14, 900)
    # Hat: one side pinned up, a long feather sweeping back
    def hat(p):
        rr = np.sqrt(p[:, 0] ** 2 + (p[:, 2] / 1.08) ** 2)
        a = np.arctan2(p[:, 0], p[:, 2])
        curl = .55 * np.clip(rr - .11, 0, 1) ** 1.3 * (.35 + 1.5 * step(.35, .95, np.sin(a)) + .25 * np.sin(a * 3))
        top = .056 + curl - .10 * np.clip(rr - .1, 0, 1)
        brim = np.maximum((np.abs(p[:, 1] - top) - .0058) * .6, (rr - .235) * .85)
        crown = np.maximum(stretch(lathe((0, .045, 0), (0, 1, 0), [(0, .112), (.05, .104), (.105, .094), (.125, .075), (.128, .01)]), (1, 1, 1.12))(p), .012 * 0 - .02 - (p[:, 1] - .04))
        return _s(brim, cut(lambda q: crown, egg((0, .0, -.01), (.092, .118, .108)))(p), .012)
    from sdf import _smin as _s
    hat = cut(hat, box((0, .175, .0), (.012, .022, .12), .008), k=.02)
    band = stretch(ring((0, .068, 0), (0, 1, 0), .112, .010, 1.7), (1, 1, 1.12))
    quill = curve([(.105, .080, .03), (.130, .170, -.04), (.125, .235, -.17), (.09, .235, -.33)], 9)
    vane = []
    for i in range(3, len(quill) - 1):
        t = unit(quill[i + 1] - quill[i])
        n_ = unit(np.cross(t, V(1, .1, 0)))
        L = .050 * np.sin(np.pi * (i - 2) / (len(quill) - 2)) ** .7
        for s in (-1, 1):
            vane.append(limb(quill[i], quill[i] + n_ * s * L + t * L * .9, .0062, .0030))
    add('hat', [(m(hat), mats.leather('#4a3420', grime=.7)), (m(union(band)), mats.leather('#1f1610')), (m(blend(.008, tube(quill, np.linspace(.005, .002, len(quill))), *vane)), mats.fur('#1f6f72', '#d8e6d2')), (m(union(ball((.112, .072, .035), .014))), mats.brass())], 'head', 2000, .0054, uv=1.2, cull=False)
    bolts = []
    for i in range(7):
        t = i / 6
        c = V(-.105 + .21 * t, 1.43 - .26 * t, .142 + .018 * np.sin(t * 3.1))
        bolts.append(limb(c + V(.016, .026, .010), c - V(.018, .030, -.006), .0062, .0062))
    add('bandolier', [(strap([(-.14, 1.52, .02), (-.10, 1.44, .135), (.0, 1.31, .165), (.10, 1.18, .145), (.165, 1.10, .03), (.09, 1.14, -.13), (-.06, 1.38, -.150), (-.14, 1.51, -.05)], .022, .005, (0, .3, 1)), mats.leather('#2b1d14')), (union(*bolts), mats.steel('#8b8c90', rust=.3))], ['chest', 'spine'], 900, .0054, uv=.85, cull=False)
    tether_on(P, .178, 1.36, .9)


@ranger.props
def _(P, add):
    """Lies along y: stock behind the grip, bow at the front, trigger under."""
    wood = mats.wood('#553a24')
    stock = blend(.02, box((0, .16, .0), (.021, .30, .026), .008), box((0, -.22, -.030), (.020, .110, .045), .012, rot(-8, 0, 0)), limb((0, -.03, -.03), (0, -.045, -.10), .017, .014))
    mag = box((0, .17, .060), (.019, .095, .036), .006)
    prod = curve([(-.36, .30, .02), (-.22, .405, .02), (0, .445, .02), (.22, .405, .02), (.36, .30, .02)], 7)
    bow = tube(prod, np.r_[np.linspace(.007, .018, 14), np.linspace(.018, .007, len(prod) - 14)])
    string = tube([(-.355, .300, .025), (0, .245, .034), (.355, .300, .025)], .0032)
    stir = both(ring((0, .485, .01), (0, 0, 1), .042, .0065), lambda p: .455 - y_(p))
    lever = union(limb((.0, .02, .085), (0, -.12, .100), .008, .007), limb((-.024, .05, .07), (.024, .05, .07), .012, .012))
    bolt = union(limb((0, .22, .034), (0, .47, .034), .0055, .0055), limb((0, .47, .034), (0, .535, .034), .013, .001))
    plates = union(box((0, .42, .012), (.030, .030, .032), .006), box((0, .0, .0), (.024, .018, .030), .004), box((0, .25, .098), (.022, .014, .006), .003))
    add('crossbow', [(stock, wood), (union(bow, bolt, stir, lever), STEEL(rust=.25, rough=.3)), (union(plates), mats.brass()), (mag, mats.leather('#2b1d14')), (string, mats.cloth('#b5a988'))], 'weapon', 1700, .0048, uv=1.05, cull=False)


@outfit('necromancer', 'staff', ['torso', 'thigh', 'shin', 'breeches', 'hair', 'fist.L', 'upperarm'], offhand='claw', magic='#46ff95')
def necromancer(P, add, r):
    """Violet-black vestments under a mantle of ribs, a rack of bones and candles on the back."""
    violet = mats.cloth('#2f1f45', grime=.7, weave=.0026)
    under = mats.cloth('#4a4433', grime=.9, weave=.0028)
    bone = mats.bone('#b3a175')
    gr = '#6dffa8'
    hood(add, violet, mats.cloth('#5b4a7a', grime=.6), .8, .018)
    add('tunic', [(tunic(.012, 1.0, 1.5, .006), violet)], BODY, 700, .0082, uv=.85, cull=False)
    robe(add, violet, .03, .33, 4, .06, 1500)
    add('overskirt', [(skirt(1.08, .52, .160, .275, .018, 8, .17, 9), under)], sway(), 900, .0092, uv=.75, cull=False)
    wide_sleeves(add, violet, mats.cloth('#5b4a7a', grime=.6), 1.15)
    belt(add, mats.cloth('#5b4a7a', grime=.7), 1.06, .030, bone, .160)
    runes = lambda q: ((np.abs(np.sin(q[:, 1] * 80)) < .35) & (np.abs(np.abs(q[:, 0]) - .072) < .020) & (noise(q, (.008, .016, .05), 3) > -.1)) * 1.0
    stole = [sheet((.42, .75, 1.05, 1.46), (.255, .215, .176, .138), (.034, .034, .034, .036), thick=.006, folds=(.004, 40), rag=.03, seed=s, xs=(x * 1.25, x * 1.1, x, x)) for x, s in ((-.070, 2), (.070, 7))]
    add('stole', [(union(*stole), mats.cloth('#4d6b55', sigil=runes, sigil_tint='#d8cfa8', grime=.5))], along(['chest', 'spine', 'hips', 'front1', 'front2'], [(0, 1.46, .13), (0, 1.25, .155), (0, 1.08, .17), (0, .98, .18), (0, .72, .22), (0, .42, .25)]), 460, .0070, uv=1.0, cull=False)
    ribs = []
    for s in (-1, 1):
        for i in range(5):
            a0 = V(s * (.045 + .010 * i), 1.535 - .006 * i, -.090 + .046 * i)
            ribs.append(tube(curve([a0, a0 + V(s * .085, .022, .0), a0 + V(s * .160, -.035, .006), a0 + V(s * .178, -.130, .014)], 4), np.linspace(.0145, .0042, 13)))
    add('rib mantle', [(union(*ribs), bone)], SHOULDERS + ['arm.L', 'arm.R'], 1300, .0062, uv=.85, cull=False)
    B = V(0, 1.40, -.235)
    fr = union(limb(B + V(-.13, -.27, .05), B + V(-.16, .42, -.03), .015, .012), limb(B + V(.13, -.27, .05), B + V(.17, .34, -.03), .015, .012), limb(B + V(-.17, -.15, .03), B + V(.17, -.15, .03), .014, .014), limb(B + V(-.18, .15, .0), B + V(.19, .15, .0), .014, .014), limb(B + V(-.16, .38, -.03), B + V(.10, .41, -.03), .012, .009))
    knobs = union(*[ball(B + V(*q), .023) for q in ((-.16, .42, -.03), (.17, .34, -.03), (-.13, -.27, .05), (.13, -.27, .05), (.17, -.15, .03), (-.18, .15, 0))])
    roll = bump(limb(B + V(-.18, -.08, -.05), B + V(.18, -.075, -.05), .066, .062), lambda p: .005 * np.sin(p[:, 0] * 70))
    add('rack', [(blend(.008, fr, knobs), bone), (roll, under)], 'chest', 1000, .0080, uv=.75, cull=False)
    R = rot(-8, 200, 6)
    add('relic skull', [(move(skull(1.0, horns=.62), B + V(-.005, .25, -.015), R), mats.bone('#bba981', cracks=1.3)), (move(sym(ball((.029, -.008, .055), .015)), B + V(-.005, .25, -.015), R), mats.glow(gr, .8))], 'chest', 1100, .0066, uv=1.0, cull=False)
    jar = lambda c: lathe(c, (0, 1, 0), [(-.050, .032), (-.043, .038), (.026, .038), (.040, .026), (.052, .026)])
    cw = [candle(B + V(x, y, -.03), h, .0145) for x, y, h in ((-.155, .435, .075), (.165, .355, .055), (.03, .415, .06))]
    r.meta['packflames'] = [[round(float(x), 4) for x in B + V(x, y + h + .025, -.03)] for x, y, h in ((-.155, .435, .075), (.165, .355, .055), (.03, .415, .06))]
    add('jars', [(union(jar(B + V(.20, .05, .02)), jar(B + V(-.21, .03, .03))), mats.glow('#3fdc8a', .42)), (union(*[c[0] for c in cw]), mats.wax()), (union(*[c[1] for c in cw]), mats.glow(gr))], 'chest', 760, .0060, uv=.8, cull=False)
    tether_on(P, .175, 1.31, .95)


@necromancer.props
def _(P, add):
    from cast import goblin_necromancer as N
    for p in N.props():
        P.append(p)


@outfit('priest', 'staff', ['torso', 'thigh', 'shin', 'breeches', 'hair', 'fist.L', 'upperarm'], offhand='claw', magic='#ffd873')
def priest(P, add, r):
    """Ivory and gold, a tall mitre, and a sunburst nailed up behind the head."""
    ivory = mats.cloth('#9f9478', grime=.85, weave=.0028, blood=.04)
    gold = mats.brass('#b98d3a', .6)
    trim = mats.cloth('#8a6a26', grime=.5)
    add('alb', [(tunic(.012, 1.0, 1.5, .005), ivory)], BODY, 700, .0082, uv=.85, cull=False)
    robe(add, ivory, .02, .33, 8, .03, 1600)
    wide_sleeves(add, ivory, trim, 1.0)
    mantle(add, ivory, 1.37, .013, rag=.0, trim=trim)
    cross = lambda q: ((np.abs(np.sin(q[:, 1] * 42)) < .22) | (np.abs(q[:, 0]) < .012)) * 1.0
    st = sheet((.22, .60, 1.05, 1.46), (.300, .245, .180, .150), (.062, .060, .056, .055), thick=.007, folds=(.003, 40), rag=.0, seed=2)
    add('stole', [(st, mats.cloth('#8f1f1c', sigil=cross, sigil_tint='#d9b45a', grime=.5))], along(['chest', 'spine', 'hips', 'front1', 'front2'], [(0, 1.46, .13), (0, 1.25, .155), (0, 1.08, .17), (0, .98, .18), (0, .72, .23), (0, .25, .29)]), 460, .0074, uv=1.1, cull=False)
    belt(add, trim, 1.06, .020, None, .160, [(union(box((-.165, .98, .055), (.030, .055, .045), .006, rot(0, -70, 4))), mats.leather('#3a1613')), (union(box((-.170, .98, .056), (.026, .049, .048), .003, rot(0, -70, 4))), mats.parchment(4))])
    # Mitre: two tall blades with a cleft between
    def mitre(p):
        y = p[:, 1] - .045
        k = np.clip(y / .36, 0, 1)
        w = .104 * np.interp(k, [0, .45, .7, 1], [1, 1.16, .90, .03])
        z = np.abs(p[:, 2] + .008)
        front = np.abs(z - .112 * (1 - .42 * k ** 1.6) * np.sqrt(np.clip(1 - (p[:, 0] / .125) ** 2, .05, 1))) - .006
        return np.maximum(np.maximum(np.abs(p[:, 0]) - w, front * .8), np.maximum(-y, y - .36))
    base = both(stretch(lambda p: np.abs(np.hypot(p[:, 0], p[:, 2]) - .104) - .010, (1, 1, 1.12)), lambda p: np.abs(y_(p) - .058) - .018)
    bars = union(*[both(grow(mitre, .005), f) for f in (lambda p: np.abs(p[:, 0]) - .009, lambda p: np.abs(y_(p) - .19) - .009)])
    edge = both(both(grow(mitre, .005), lambda p: -(np.abs(p[:, 0]) - .104 * np.interp(np.clip((p[:, 1] - .045) / .36, 0, 1), [0, .45, .7, 1], [1, 1.16, .90, .03]) + .013)), lambda p: .06 - y_(p))
    lap = sym(move(sheet((-.30, -.1, 0), (-.03, -.02, 0), (.022, .020, .018), thick=.005, folds=(.004, 40), rag=.01, seed=4), (.045, .05, -.120)))
    add('mitre', [(m(mitre), ivory), (m(union(base, bars, edge)), gold), (m(lap), trim)], 'head', 1700, .0060, uv=1.2, cull=False)
    # Sunburst halo on two rods
    H = V(0, 1.84, -.19)
    rays = []
    for i in range(24):
        a = i / 24 * TAU
        L = (.30, .235)[i % 2]
        d = V(np.sin(a), np.cos(a), 0)
        rays.append(limb(H + d * .165, H + d * L, .0105 if i % 2 == 0 else .0075, .0018))
    halo = union(ring(H, (0, 0, 1), .165, .0095), ring(H, (0, 0, 1), .195, .0055), *rays)
    rods = sym(limb((.05, 1.42, -.135), H + V(.10, -.13, 0), .008, .007))
    add('halo', [(union(halo, rods), gold)], 'chest', 1700, .0056, uv=.9, cull=False)
    tether_on(P, .195, 1.33, 1.0)


@priest.props
def _(P, add):
    gold = mats.brass('#b98d3a', .6)
    staff(add, mats.wood('#3b2a1e'), (-.62, .56), .002, .0145, 0, '#6b1a18')
    T = V(0, .70, 0)
    rays = [limb(T + V(np.sin(a), np.cos(a), 0) * .078, T + V(np.sin(a), np.cos(a), 0) * (.150 if i % 2 == 0 else .115), .0085, .0015) for i, a in enumerate(np.linspace(0, TAU, 16, endpoint=False))]
    knob = lathe((0, .53, 0), (0, 1, 0), [(0, .014), (.02, .030), (.045, .022), (.07, .012)])
    add('sun', [(union(ring(T, (0, 0, 1), .080, .0095), *rays, knob), gold), (egg(T, (.052, .052, .030)), mats.glow('#ffd873'))], 'weapon', 1300, .0046, uv=1.1, cull=False)
    ch = [chain([(s * .085, .63, 0), (s * .095, .56, 0), (s * .092, .49, .0)], .016, .0028) for s in (-1, 1)]
    cens = [union(lathe((s * .092, .43, 0), (0, 1, 0), [(-.01, .008), (.0, .022), (.022, .026), (.040, .018), (.060, .004)])) for s in (-1, 1)]
    add('censers', [(union(*ch, *cens), gold)], 'weapon', 760, .0040, uv=.8, cull=False)


@outfit('wizard', 'staff', ['torso', 'thigh', 'shin', 'breeches', 'hair', 'fist.L', 'upperarm'], offhand='claw', magic='#6fa8ff')
def wizard(P, add, r):
    """Midnight blue, a tall crooked hat with a brim like an eclipse, and a stolen star on a stick."""
    stars = lambda q: ((lambda f, k: ((np.minimum(np.abs(f[:, 0]), np.abs(f[:, 1])) < .10 * (.42 - np.maximum(np.abs(f[:, 0]), np.abs(f[:, 1])))) & k))(np.stack([(np.arctan2(q[:, 0], q[:, 2]) * .17) / .085, q[:, 1] / .085], 1) % 1 - .5, noise(np.floor(np.stack([(np.arctan2(q[:, 0], q[:, 2]) * .17) / .085, q[:, 1] / .085, 0 * q[:, 0]], 1)).astype(F) * 3.7, 1.0, 6) > -.1)) * 1.0
    blue = mats.cloth('#1d2850', grime=.55, weave=.0028, sigil=stars, sigil_tint='#d9c27a')
    plain = mats.cloth('#1d2850', grime=.6, weave=.0028)
    trim = mats.cloth('#8a6a2c', grime=.5)
    add('tunic', [(tunic(.012, 1.0, 1.5, .005), blue)], BODY, 700, .0082, uv=.9, cull=False)
    robe(add, blue, .03, .34, 3, .05, 1600)
    wide_sleeves(add, plain, trim, 1.35)
    mantle(add, plain, 1.36, .013, rag=.03, trim=trim)
    belt(add, mats.leather('#3a281a'), 1.05, .024, mats.brass(), .160, [(union(box((.165, .96, .045), (.034, .060, .048), .006, rot(0, 72, -5))), mats.leather('#4a1a2a')), (union(box((.170, .96, .046), (.030, .054, .051), .003, rot(0, 72, -5))), mats.parchment(5)), (union(limb((-.160, 1.0, .03), (-.175, .86, .04), .018, .018)), mats.parchment(8))])
    def cone(p):
        y = p[:, 1] - .05
        k = np.clip(y / .40, 0, 1)
        cx = .035 * np.sin(k * 5) * k
        cz = -.03 - .20 * k ** 2.2
        rr = .108 * (1 - k) ** .85 + .008 + .009 * np.sin(y * 105 + 3 * noise(p, .08, 3)) * (.3 + .7 * k) * (1 - k)
        q = np.sqrt((p[:, 0] - cx) ** 2 + ((p[:, 2] - cz - .025) / 1.10) ** 2)
        return np.maximum((q - rr) * .7, np.maximum(-y, y - .40))
    def brim(p):
        rr = np.sqrt(p[:, 0] ** 2 + (p[:, 2] / 1.06) ** 2)
        a = np.arctan2(p[:, 0], p[:, 2])
        top = .052 + .030 * np.sin(a * 2 + .7) * np.clip((rr - .1) / .15, 0, 1) - .16 * np.clip(rr - .11, 0, 1) + .012 * np.sin(a * 5) * np.clip((rr - .1) / .15, 0, 1)
        return np.maximum((np.abs(p[:, 1] - top) - .0065) * .7, (rr - .265 - .010 * noise(np.stack([a, 0 * a, 0 * a], 1).astype(F), .3, 3)) * .85)
    hole = egg((0, .0, -.01), (.090, .116, .106))
    hat = cut(blend(.02, cone, brim), hole)
    band = stretch(ring((0, .070, -.004), (0, 1, 0), .108, .011, 1.8), (1, 1, 1.08))
    add('hat', [(m(hat), plain), (m(union(band)), trim), (m(union(box((0, .070, .118), (.020, .019, .006), .004))), mats.brass()), (m(egg((0, .070, .124), (.009, .009, .006))), mats.glow('#6fa8ff', .8))], 'head', 1900, .0064, uv=1.2, cull=False)
    tether_on(P, .185, 1.33, 1.0)


@wizard.props
def _(P, add):
    staff(add, mats.wood('#2e211b'), (-.62, .58), .005, .0165, .02, '#22305e')
    cl = []
    for i in range(4):
        a = i / 4 * TAU + .4
        d = V(np.cos(a), 0, np.sin(a))
        cl.append(tube(curve([(0, .55, 0), V(0, .62, 0) + d * .070, V(0, .74, 0) + d * .082, V(0, .85, 0) + d * .030], 5), np.linspace(.0145, .003, 16)))
    R = rot(12, 20, 8)

    def star(p):
        q = np.abs((p - V(0, .73, 0)) @ R)
        return np.maximum(q[:, 0] * .8 + q[:, 2] * .6 + q[:, 1] * .42, q[:, 1] * .5 + q[:, 2] * .9) - .040
    add('star', [(union(*cl), mats.wood('#2e211b')), (star, mats.glow('#8fbcff')), (union(ring((0, .73, 0), (.4, 1, .2), .108, .0036), ring((0, .73, 0), (-.7, .6, .4), .118, .0034)), mats.brass())], 'weapon', 1300, .0046, uv=1.1, cull=False)


@outfit('elementalist', 'staff', ['torso', 'thigh', 'shin', 'breeches', 'hair', 'fist.L'], offhand='claw', magic='#ff8a2e')
def elementalist(P, add, r):
    """A kiln that walks: charred robes split by molten seams, a burning brazier for a crown."""
    def seams(q):
        _, gap, _ = cells(q + .02 * noise(q, .06, 3)[:, None], (.075, .13, .075), 17)
        return step(.085, .03, gap) * step(.15, -.35, noise(q, .16, 8) + (q[:, 1] - .55) * .9)
    ch = mats.cloth('#2c211e', grime=.7, weave=.003)

    def shade(s):
        c, ro, me, g = ch.shade(s)
        k = seams(s.q)
        return mix(c, mats.rgb('#ff7a22'), k), ro, me, k * .8
    burnt = mats.Mat(shade, ch.detail)
    orange = mats.cloth('#a3441a', grime=.6)
    add('tunic', [(tunic(.012, 1.0, 1.5, .005), orange)], BODY, 700, .0082, uv=.85, cull=False)
    robe(add, burnt, .04, .32, 10, .08, 1600)
    add('sash', [(skirt(1.08, .60, .160, .245, .014, 7, .14, 14, split=.06), orange)], sway(), 800, .0092, uv=.75, cull=False)
    sleeves(add, orange, .9, .013)
    bracers(add, mats.bone('#2b2523', '#0c0a0a', cracks=1.6), mats.brass())
    belt(add, mats.leather('#2b1a13'), 1.06, .026, mats.brass('#8a5a2a'), .162)
    # Basalt slabs riding the shoulders, lit from inside
    def slab(c, r_, seed):
        cuts = [unit(V(np.sin(seed * 3.1 + i * 2.4), np.cos(seed * 1.7 + i * 1.9), np.cos(seed * 2.3 + i * 2.9))) for i in range(9)]
        def f(p):
            q = p - c
            d = norm(q) - r_
            for i, n in enumerate(cuts):
                d = np.maximum(d, q @ n - r_ * (.60 + .25 * np.abs(np.sin(seed + i * 1.3))))
            return (d + .05 * r_ * fbm(p, r_ * .5, 3, seed)) * .75
        return f
    basalt0 = mats.bone('#3a3431', '#120e0d', cracks=1.4)

    def lava(s):
        c, ro, me, g = basalt0.shade(s)
        _, gap, _ = cells(s.q + .006 * noise(s.q, .02, 3)[:, None], .042, 5)
        k = step(.075, .02, gap)
        return mix(c, mats.rgb('#ff8a2e'), k), ro, me, k * .95
    basalt = mats.Mat(lava, basalt0.detail)
    rocks = union(slab(A + V(.0, .055, .0), .098, 1), slab(A + V(.075, .030, .025), .066, 2), slab(A + V(-.055, .085, -.03), .062, 3), slab(A + V(.03, .125, -.02), .050, 4), slab(A + V(.105, -.035, -.01), .046, 6))
    add('stones', [(rocks, basalt)], lambda p: [('clav.L', .45), ('arm.L', .55)], 760, .0072, uv=1.0, mirror=True, cull=False)
    # Brazier crown: an iron basket of coals held on by a band
    band = both(stretch(lambda p: np.abs(np.hypot(p[:, 0], p[:, 2]) - .103) - .008, (1, 1, 1.12)), lambda p: np.abs(y_(p) - .060) - .016)
    bars = [tube(curve([V(np.sin(a) * .100, .070, np.cos(a) * .112), V(np.sin(a) * .135, .135, np.cos(a) * .145), V(np.sin(a) * .120, .205, np.cos(a) * .130), V(np.sin(a) * .150, .250, np.cos(a) * .160)], 4), np.linspace(.0095, .004, 13)) for a in np.linspace(0, TAU, 9, endpoint=False)]
    hoop = stretch(ring((0, .150, 0), (0, 1, 0), .135, .0065), (1, 1, 1.07))
    coals = union(*[egg((.055 * np.sin(i * 2.4) * (i / 11) ** .5 * 1.5, .115 + .012 * np.cos(i * 1.9), .060 * np.cos(i * 2.4) * (i / 11) ** .5 * 1.5), (.034, .028, .031), rot(i * 40, i * 70, 0)) for i in range(12)])
    cap = both(egg((0, .03, -.005), (.100, .100, .112)), lambda p: .045 - y_(p))
    add('brazier', [(m(union(band, hoop, *bars)), IRON(rust=.6)), (m(coals), mats.glow('#ff7a22', .9)), (m(cap), IRON(rust=.5))], 'head', 1700, .0056, uv=1.15, cull=False)
    r.meta['flames'] = [[round(float(v), 4) for v in C + V(x, .175 + h, z)] for x, z, h in ((0, 0, .05), (.055, .03, .02), (-.055, .02, .03), (.03, -.055, .02), (-.03, -.05, .03), (.0, .06, .01))]
    r.meta['blaze'] = 2.2
    tether_on(P, .165, 1.33, 1.0)


@elementalist.props
def _(P, add):
    staff(add, mats.bone('#2b2523', '#0c0a0a', cracks=1.5), (-.62, .56), .006, .0175, .015, '#5a2a14')
    T = V(0, .70, 0)
    prongs = [tube(curve([(0, .52, 0), T + V(s * .095, -.075, 0), T + V(s * .115, .03, 0), T + V(s * .060, .135, 0)], 5), np.linspace(.0185, .004, 16)) for s in (-1, 1)]

    def rock(p):
        q = p - T
        d = norm(q) - .062
        for i in range(9):
            n = unit(V(np.sin(i * 2.4), np.cos(i * 1.9), np.cos(i * 2.9)))
            d = np.maximum(d, q @ n - .046)
        return d * .8
    base = mats.bone('#4a2416', '#160b08', cracks=1.2)

    def lava(s):
        c, ro, me, g = base.shade(s)
        _, gap, _ = cells(s.q + .006 * noise(s.q, .02, 3)[:, None], .034, 5)
        k = step(.16, .03, gap)
        return mix(c, mats.rgb('#ff9a3a'), k), ro, me, k
    bits = union(*[egg(T + V(np.cos(a) * .10, .02 * np.sin(a * 3), np.sin(a) * .10), (.014, .011, .012), rot(i * 50, i * 30, 0)) for i, a in enumerate(np.linspace(0, TAU, 7, endpoint=False))])
    add('ember', [(union(*prongs), IRON(rust=.6)), (union(rock, bits), mats.Mat(lava, base.detail))], 'weapon', 1300, .0050, uv=1.1, cull=False)


@outfit('druid', 'staff', ['torso', 'thigh', 'breeches', 'hair', 'fist.L', 'upperarm'], offhand='claw', magic='#a6e84a')
def druid(P, add, r):
    """Something the forest is wearing: great antlers, moss and leaves, roots for a belt."""
    green = mats.cloth('#3d5230', grime=.9, weave=.0036)
    bark = mats.wood('#4a3a28')
    moss = mats.fur('#1f2c14', '#7d9a44')
    add('tunic', [(tunic(.013, 1.0, 1.5, .007), green)], BODY, 700, .0082, uv=.85, cull=False)
    robe(add, green, .20, .30, 12, .22, 1500)
    # Leaves in overlapping rows
    def leaves(rows, seed):
        out = []
        for y, R, n, L in rows:
            for i in range(n):
                a = i / n * TAU + (y * 37 % 1)
                d = V(np.sin(a), 0, np.cos(a) * .84)
                b = V(0, y + .01 * np.sin(i * 3.1), 0) + d * R
                tip = b + V(0, -L, 0) + d * L * .28
                fr = frame(tip - b, d)
                def f(p, b=b, tip=tip, fr=fr, L=L):
                    q = (p - (b + tip) / 2) @ fr
                    w = L * .30 * np.clip(1 - (q[:, 1] / (L * .52)) ** 2, 0, 1) ** .8
                    return np.maximum((np.abs(q[:, 0]) - w) * .8, np.abs(q[:, 2] + 3.0 * q[:, 0] ** 2) * .8 - .0045)
                out.append(f)
        return union(*out)
    lf0 = mats.leather('#4c6a28', rough=.8, grime=.7)

    def leaf_tint(s, c):
        n = fbm(s.q, .10, 3, 61)
        return mix(c, mats.rgb('#8a5a22'), step(.05, .4, n) * .75)
    add('leaves', [(leaves([(1.02, .175, 13, .17), (.90, .200, 14, .17)], 1), mats.painted(lf0, leaf_tint))], sway(1.0, .55), 1700, .0066, uv=.8, cull=False)
    sh = blend(.04, sym(limb((.03, 1.52, -.02), A + V(.025, .022, 0), .078, .080)), limb((-.05, 1.53, -.06), (.05, 1.53, -.06), .07, .07))
    drip = union(*[tube(curve([V(x, 1.46, z), V(x * 1.06, 1.40, z * 1.1), V(x * 1.05, 1.40 - L, z * 1.12)], 4), np.linspace(.018, .003, 9)) for x, z, L in ((-.24, .05, .10), (-.17, .11, .13), (.18, .11, .09), (.25, .04, .14), (.22, -.07, .12), (-.21, -.08, .15), (.09, -.14, .16), (-.08, -.14, .12))])
    add('moss', [(cut(bump(blend(.015, sh, drip), lambda p: .014 * noise(p, (.032, .050, .032), 3)), egg((0, 1.62, .05), (.075, .13, .085))), moss)], SHOULDERS + ['arm.L', 'arm.R'], 1300, .0080, uv=.8, cull=False)
    caps = [(lathe(c, unit(V(*n)), [(-.004, .006), (.0, .020 * s), (.008, .018 * s), (.014, .002)])) for c, n, s in (((.22, 1.555, .03), (.4, 1, .2), 1.3), ((.255, 1.530, .0), (.7, 1, 0), 1.0), ((-.20, 1.570, .02), (-.3, 1, .1), 1.5), ((-.245, 1.545, -.03), (-.6, 1, -.2), 1.1))]
    add('mushrooms', [(union(*caps), mats.glow('#a6e84a', .4))], SHOULDERS, 260, .0050, uv=.7, cull=False)
    wide_sleeves(add, green, None, .7)
    root = union(*[stretch(ring((0, 1.045 + .012 * i, 0), (.06 * np.sin(i * 2), 1, .05 * np.cos(i * 3)), .164, .0105), (1, 1, .82)) for i in range(-1, 2)], *[tube(curve([(x, 1.04, .140), (x * 1.6, .93, .175), (x * 1.2, .82, .190), (x * 2.0, .72, .215)], 5), np.linspace(.0115, .003, 16)) for x in (-.05, .02, .07)])
    add('roots', [(bump(root, lambda p: .004 * noise(p, .02, 3)), bark)], lambda p: [('hips', step(.80, .95, y_(p))), ('front1', step(.95, .80, y_(p)))], 900, .0066, uv=.7, cull=False)
    # A stag's skull on the brow, and what grew from it
    sk = blend(.02, egg((0, .105, .035), (.066, .046, .080), rot(20, 0, 0)), limb((0, .095, .085), (0, .060, .160), .034, .018))
    sk = cut(sk, sym(egg((.045, .105, .080), (.016, .014, .020))), sym(egg((.010, .070, .165), (.006, .010, .014))), egg((0, .0, -.005), (.086, .098, .100)), k=.006)
    cap = both(shell(egg((0, .034, -.018), (.090, .097, .108)), .008, .015), lambda p: -(y_(p) - .050 + .55 * np.clip(-p[:, 2] + .05, -.05, .16)))
    ant = []
    for s in (1,):
        beam = curve([(.050, .125, .010), (.110, .200, -.040), (.185, .300, -.055), (.205, .420, -.010), (.165, .520, .045)], 7)
        ant.append(tube(beam, np.linspace(.0195, .0055, len(beam)), .006))
        for i, d, L in ((3, V(.15, .4, .9), .13), (10, V(.75, .65, .15), .14), (16, V(.85, .55, -.1), .15), (22, V(.7, .7, .35), .11)):
            b = beam[i]
            ant.append(tube(curve([b, b + unit(d) * L * .55 + V(0, .0, 0), b + unit(d) * L + V(0, L * .35, 0)], 4), np.linspace(.0135, .0028, 9)))
    ant = sym(bump(blend(.008, *ant), lambda p: .003 * noise(p, (.012, .05, .012), 3)))
    hang = union(*[tube(curve([V(s * x, y, z), V(s * x * 1.02, y - L, z + .005)], 3), np.linspace(.010, .002, 4)) for x, y, z, L, s in ((.20, .36, -.03, .10, 1), (.15, .27, -.05, .08, -1), (.195, .43, .0, .13, -1), (.12, .22, -.04, .07, 1))])
    add('antlers', [(m(union(sk, ant)), mats.bone('#a5946c', '#3a2c1c', cracks=.9)), (m(bump(union(cap, hang), lambda p: .008 * noise(p, (.028, .05, .028), 5))), moss), (m(sym(ball((.043, .103, .072), .010))), mats.glow('#a6e84a', .8))], 'head', 2500, .0058, uv=1.15, cull=False)
    tether_on(P, .185, 1.32, .95)


@druid.props
def _(P, add):
    bark = mats.wood('#4a3826')
    staff(add, bark, (-.62, .52), .010, .0185, .035, '#3d5230')
    T = V(0, .68, 0)
    tw = [tube(curve([(0, .48, 0), T + V(np.cos(a) * .085, -.09, np.sin(a) * .085), T + V(np.cos(a + .9) * .098, .02, np.sin(a + .9) * .098), T + V(np.cos(a + 1.9) * .050, .12, np.sin(a + 1.9) * .050), T + V(np.cos(a + 2.2) * .085, .20, np.sin(a + 2.2) * .085)], 5), np.linspace(.0165, .003, 21)) for a in (0, 1.57, 3.14, 4.71)]
    lv = []
    for i in range(9):
        a = i * 2.4
        b = T + V(np.cos(a) * .095, -.08 + .032 * i, np.sin(a) * .095)
        d = unit(V(np.cos(a), .5, np.sin(a)))
        lv.append(egg(b + d * .025, (.017, .034, .0045), frame(d, V(-np.sin(a), 0, np.cos(a)) + V(0, .5, 0))))
    add('seed', [(bump(union(*tw), lambda p: .004 * noise(p, .02, 3)), bark), (egg(T, (.044, .056, .044)), mats.glow('#a6e84a')), (union(*lv), mats.leather('#4c6a28', rough=.8))], 'weapon', 1500, .0050, uv=1.05, cull=False)


@outfit('shaman', 'staff', ['breeches', 'fist.L', 'hair'], offhand='claw', magic='#3fe0cf')
def shaman(P, add, r):
    """Speaks for what lives between the gates: a many-eyed mask on the brow, an arch of painted ribs, chimes that never quite stop."""
    clay = mats.cloth('#80391b', grime=.85, weave=.005, sigil=lambda q: (np.abs(np.sin(np.hypot((np.arctan2(q[:, 0], q[:, 2]) * .2 + .05) % .1 - .05, (q[:, 1] % .13) - .065) * 190)) > .93) * 1.0, sigil_tint='#3fb0a4')
    lea = mats.leather('#4b3020')
    bone0 = mats.bone('#bfae82')

    def tips(s, c):
        """Turquoise bands toward the points."""
        d = norm(s.q - C - V(0, 0, -.10))
        return mix(c, mats.rgb('#2fa79b'), (step(.24, .25, d) * (np.sin(d * 150) > -.2)) * .85)
    painted = mats.painted(bone0, tips)
    ribs, chime, cords = [], [], []
    for i, a in enumerate(np.radians([-78, -56, -35, -13, 13, 35, 56, 78])):
        L = .30 + .16 * np.cos(a) ** 2
        d = V(np.sin(a), np.cos(a), 0)
        b = V(0, .02, -.10) + d * .075
        pts = curve([b, b + d * L * .45 + V(0, 0, -.075), b + d * L * .85 + V(0, 0, -.045), b + d * L * 1.02 + V(0, 0, .055)], 6)
        ribs.append(tube(pts, np.interp(np.linspace(0, 1, len(pts)), [0, .15, .6, 1], [.021, .015, .013, .0025])))
        if i in (0, 1, 2, 5, 6, 7):
            q = pts[13]
            n = .07 + .03 * (i % 3)
            cords.append(limb(q, q - V(0, n, 0), .0032, .0032))
            chime.append(limb(q - V(0, n, 0), q - V(0, n + .055, 0), .0088, .0060))
    band = both(stretch(lambda p: np.abs(np.hypot(p[:, 0], p[:, 2]) - .098) - .009, (1, 1, 1.13)), lambda p: np.abs(y_(p) - .058) - .020)
    cap = both(shell(egg((0, .036, -.020), (.090, .096, .108)), .008, .015), lambda p: .055 - y_(p))
    hub = blend(.02, egg((0, .02, -.125), (.080, .070, .030)), egg((0, -.06, -.105), (.055, .070, .030)))
    add('rib arch', [(m(union(*ribs)), painted), (m(hub), bone0), (m(union(band, cap, *cords)), lea), (m(union(*chime)), mats.brass('#5f8f86', .3))], 'head', 2300, .0066, uv=1.0, cull=False)
    # The mask, tipped up so it stares at the sky and at you
    R = rot(-38, 0, 0)
    M = V(0, .125, .098)
    k = lambda f: move(f, C + M, R)
    face = blend(.012, egg((0, 0, 0), (.088, .112, .036)), limb((0, .06, .026), (0, -.03, .044), .012, .017), sym(limb((.012, .042, .030), (.066, .058, .014), .013, .009)))
    holes = [(.034, .022, .0165), (.058, -.012, .0115), (.026, -.018, .0095), (.030, .066, .0095)]
    face = cut(face, *[sym(egg((x, y, .034), (e * 1.2, e, .02))) for x, y, e in holes], egg((0, -.062, .034), (.036, .012, .02)), half((0, 0, -1), .006), k=.006)
    eyes = union(*[sym(ball((x, y, .018), e * .92)) for x, y, e in holes], egg((0, -.062, .016), (.032, .009, .010)))

    def paint(s, c):
        q = (s.q - C - M) @ R
        w = (np.abs(np.hypot(np.abs(q[:, 0]) - .034, q[:, 1] - .022) - .030) < .004) | (np.abs(q[:, 1] + .040) < .004) | (np.abs(q[:, 0]) < .005) & (q[:, 1] > .03)
        return mix(c, mats.rgb('#d8cba4'), w * .8)
    add('spirit mask', [(k(face), mats.painted(mats.wood('#6b2f1c'), paint)), (k(eyes), mats.glow('#3fe0cf', .95)), (k(union(*[limb((x, -.056, .036), (x, -.070, .038), .006, .002) for x in (-.022, -.008, .008, .022)])), bone0)], 'head', 1300, .0050, uv=1.25, cull=False)
    # Charms by the dozen
    cord = [tube(curve([(-.10, 1.50, .07), (-.075, y0 + .06, .125), (0, y0, .155), (.075, y0 + .06, .125), (.10, 1.50, .07)], 6), .0046) for y0 in (1.41, 1.33)]
    charms = []
    for y0, n in ((1.41, 5), (1.33, 7)):
        for i, c in enumerate(curve([(-.085, y0 + .075, .118), (-.05, y0 + .025, .140), (0, y0, .158), (.05, y0 + .025, .140), (.085, y0 + .075, .118)], 2)[:9]):
            L = .030 + .018 * ((i * 5) % 3)
            charms.append(limb(c, V(*c) + V(0, -L, .004), .0078, .0030) if i % 2 else egg(V(*c) + V(0, -.018, .004), (.011, .015, .008)))
    add('charms', [(union(*charms), bone0), (union(*cord), lea)], 'chest', 1300, .0050, uv=.9, cull=False)
    sash = strap([(-.12, 1.53, -.10), (-.155, 1.545, .0), (-.10, 1.45, .125), (.03, 1.26, .150), (.150, 1.10, .085), (.165, 1.07, -.03), (.06, 1.17, -.135), (-.08, 1.42, -.145), (-.12, 1.53, -.10)], .050, .006, (0, .3, 1))
    add('sash', [(bump(sash, folds(.004, 60)), clay)], ['chest', 'spine', 'hips'], 760, .0076, uv=.85, cull=False)
    add('kilt', [(skirt(1.04, .46, .160, .300, .014, 9, .10, 5), clay)], sway(1.0, .5), 1000, .0090, uv=.8, cull=False)
    belt(add, lea, 1.03, .026, None, .166, [(move(skull(.56, jaw=False), (0, 1.02, .167), rot(8, 0, 0)), bone0), (union(cyl((.160, .92, .06), (.215, .905, .085), .070, .008)), lea), (union(cyl((.212, .906, .083), (.221, .903, .087), .066, .003)), mats.parchment(3))])
    bnds = union(*[ring(A + UA * t, UA, .066 - .05 * t, .0075, 1.6) for t in (.13, .16, .19)])
    add('armband', [(bnds, mats.brass('#5f8f86', .3))], 'arm.L', 420, .0060, uv=.7, mirror=True, cull=False)
    wr = union(*[ring(AN + V(-.004, .05 + .030 * i, -.008 - .005 * i), (.1 * (-1) ** i, 1, .1), .046 + .0035 * i, .0085, 1.6) for i in range(6)])
    add('anklet', [(wr, lea)], 'shin.L', 360, .0068, uv=.55, mirror=True, cull=False)
    hide = sheet((.62, .85, 1.10, 1.35, 1.53), (-.25, -.24, -.215, -.18, -.115), (.13, .19, .21, .20, .15), bend=-.7, thick=.013, folds=(.010, 18), rag=.12, holes=.0, seed=9)
    add('hide', [(bump(hide, lambda p: .008 * noise(p, (.030, .07, .030), 4)), mats.fur('#3a2c24', '#94805e'))], along(['chest', 'cape1', 'cape2', 'cape3'], [(0, 1.53, -.1), (0, 1.45, -.17), (0, 1.15, -.21), (0, .85, -.24), (0, .55, -.27)]), 760, .0110, uv=.65, cull=False)
    tether_on(P, .190, 1.22, .95)


@shaman.props
def _(P, add):
    staff(add, mats.wood('#5b3d26'), (-.62, .50), .006, .0175, .01, '#96421c')
    # A little carved face with too much mouth
    T = V(0, .66, 0)
    f = blend(.015, egg(T, (.074, .108, .046)), limb(T + V(-.03, .035, .035), T + V(.03, .035, .035), .016, .016), limb(T + V(0, .03, .045), T + V(0, -.015, .058), .010, .014))
    f = cut(f, sym(egg(T + V(.030, .010, .045), (.017, .011, .02), rot(0, 0, -14))), egg(T + V(0, -.050, .045), (.036, .021, .022)), k=.006)
    teeth = union(*[limb(T + V(x, -.031, .040), T + V(x, -.046, .043), .006, .002) for x in (-.022, -.008, .008, .022)])
    gl = union(sym(ball(T + V(.030, .010, .030), .013)), egg(T + V(0, -.050, .024), (.030, .016, .010)))
    fe = [tube(curve([T + V(np.sin(a) * .06, .02 + np.cos(a) * .08, -.012), T + V(np.sin(a) * .13, .02 + np.cos(a) * .16, -.03), T + V(np.sin(a) * .15, .03 + np.cos(a) * .20, .02)], 4), np.linspace(.010, .002, 9)) for a in np.radians([-80, -52, -26, 0, 26, 52, 80])]

    def paint(s, c):
        q = s.q - T
        k = (np.abs(np.abs(q[:, 0]) - .050) < .007) | (np.abs(q[:, 1] - .062) < .006)
        return mix(c, mats.rgb('#3fb0a4'), k * .8)
    dang = [chain([T + V(s * .065, -.05, 0), T + V(s * .085, -.13, .01)], .015, .0026) for s in (-1, 1)]
    add('totem', [(f, mats.painted(mats.wood('#7a4a28'), paint)), (union(teeth, *dang, *fe), mats.bone('#cdbd90')), (gl, mats.glow('#3fe0cf'))], 'weapon', 1600, .0048, uv=1.1, cull=False)


def get(name):
    return ALL[name]
