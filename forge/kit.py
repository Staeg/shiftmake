"""Pieces shared between characters: hands, cloth, plates, straps, the Tether."""
import numpy as np

import mats
from mesh import Part
from rig import Hand, along
from sdf import *


def stretch(f, s):
    s = V(s)
    m = float(s.min())
    return lambda p: f(p / s) * m


def sheet(ys, zs, ws, bend=0.0, thick=0.0065, folds=(0.018, 26), rag=0.10, holes=0.0, seed=0, xs=None):
    """Hanging cloth. ys runs bottom to top; zs is its depth and ws its half width at each height."""
    ys, zs, ws = (np.array(a, F) for a in (ys, zs, ws))
    xs = np.zeros_like(ys) if xs is None else np.array(xs, F)
    top, bot = ys[-1], ys[0]

    def f(p):
        x, y, z = p[:, 0] - np.interp(p[:, 1], ys, xs), p[:, 1], p[:, 2]
        low = np.clip((top - y) / (top - bot), 0, 1.2)
        n = noise(np.stack([x, y * 0.35, 0 * y], 1), 0.16, seed)
        fold = folds[0] * (0.25 + 1.1 * low) * (np.sin(x * folds[1] + 2.2 * n + seed) + 0.45 * np.sin(x * folds[1] * 2.3 + 3 * n))
        mid = np.interp(y, ys, zs) - bend * x * x + fold
        w = np.interp(y, ys, ws)
        q = np.stack([x, 0 * x, 0 * x], 1).astype(F)
        hem = bot + rag * (0.5 + 0.55 * noise(q, 0.055, seed + 4) + 0.35 * noise(q, 0.018, seed + 5))
        d = np.maximum(np.abs(z - mid) * 0.72 - thick, np.maximum(np.abs(x) - w - 0.008 * noise(p, 0.04, seed + 9), np.maximum(y - top, (hem - y) * 0.7)))
        if holes:
            h = fbm(np.stack([x, y * 0.6, 0 * y], 1).astype(F), 0.09, 3, seed + 12) - (0.75 - holes * low ** 2)
            d = np.maximum(d, h * 0.05)
        return d
    return f


def fist(rig, s=1.0, r=0.0125, claw=0.0, grip=0.019):
    """A left hand closed round a bar along the thumb axis."""
    h = Hand(rig)
    c = rig['grip']
    wrist = rig['wrist']
    d, o, u = h.d, h.out, h.up
    r = r * s
    R = (grip + r * 0.9)
    parts = [limb(wrist, c + o * R * 0.7 - d * 0.03 * s, 0.027 * s, 0.031 * s)]
    palm = egg(c + o * (R + 0.004 * s) - d * 0.012 * s, (0.019 * s, 0.043 * s, 0.047 * s), np.stack([o, d, u], 1).astype(F))
    fingers = []
    for i in range(4):
        z = (i - 1.5) * 0.0225 * s
        ln = (0.9, 1.0, 1.0, 0.92)[i]
        pts = []
        for a in np.radians([-12, 35, 85, 140, 188 * ln]):
            pts.append(c + u * z + (o * np.cos(a) + d * np.sin(a)) * R * (1.12 if a > 0.3 else 1.0))
        rr = [r * 1.12, r * 1.18, r * 1.05, r * 0.98, r * 0.78]
        f = [tube(pts, rr)]
        for k in (1, 2, 3):
            f.append(ball(pts[k], rr[k] * 1.14))
        if claw:
            last = pts[-1]
            t = unit(pts[-1] - pts[-2])
            f.append(limb(last, last + t * claw + o * claw * 0.3, r * 0.8, r * 0.12))
        fingers.append(blend(0.006 * s, *f))
    th = [c + u * 0.02 * s - d * 0.035 * s + o * R * 0.7, c + u * 0.052 * s - d * R * 0.75, c + u * 0.056 * s - o * R * 0.85 - d * R * 0.3, c + u * 0.05 * s - o * R * 1.05 + d * R * 0.5]
    thumb = tube(th, [r * 1.5, r * 1.35, r * 1.15, r * 0.9], 0.008)
    return blend(0.012 * s, *parts, palm), union(*fingers, thumb)


def open_hand(rig, s=1.0, r=0.011, claw=0.03):
    """A left hand spread and hooked, for casting."""
    h = Hand(rig)
    d, o, u = h.d, h.out, h.up
    w, c = rig['wrist'], rig['grip']
    palm = egg(w + (c - w) * 0.75, (0.016 * s, 0.045 * s, 0.040 * s), np.stack([o, d, u], 1).astype(F))
    out = [limb(w, c, 0.022 * s, 0.022 * s), palm]
    nails = []
    for i in range(5):
        thumb = i == 4
        a = (-0.42, -0.14, 0.14, 0.40, 1.25)[i]
        dirn = unit(d * np.cos(a) + u * np.sin(a))
        base = w + (c - w) * (0.55 if thumb else 1.15) + u * (0.03 * np.sin(a) * s * 1.2)
        L = (0.034 if thumb else 0.040) * s
        p1 = base + dirn * L + o * 0.012 * s
        p2 = p1 + unit(dirn - o * 0.35) * L * 0.85
        p3 = p2 + unit(dirn * 0.6 - o * 0.9) * L * 0.6
        out.append(blend(0.005, tube([base - dirn * .02 * s, p1, p2, p3], [r * s * 1.1, r * s, r * s * 0.85, r * s * 0.7]), ball(p1, r * s * 1.2), ball(p2, r * s * 1.05)))
        nails.append(limb(p3, p3 + unit(dirn * 0.45 - o) * claw, r * s * 0.62, r * s * 0.08))
    return blend(0.012 * s, *out), union(*nails)


def rivets(points, r=0.006):
    pts = np.array(points, F)

    def f(p):
        d = np.full(len(p), 9, F)
        for c in pts:
            d = np.minimum(d, norm(p - c) - r)
        return d
    return f


def around(c, axis, R, n, start=0, end=360, z_hint=(0, 0, 1), squash=1.0):
    fr = frame(axis, z_hint)
    a = np.radians(np.linspace(start, end, n, endpoint=(end - start) % 360 != 0))
    return [V(c) + fr @ V(R * np.sin(t), 0, R * squash * np.cos(t)) for t in a]


def lame(c, axis, R, h0, h1, t=0.004, flare=0.10, squash=1.0, z_hint=(0, 0, 1), roll=0.006):
    """One curved band of plate around an axis, flaring outward toward h0 with a rolled lip."""
    fr = frame(axis, z_hint)
    c = V(c)

    def f(p):
        q = (p - c) @ fr
        y = q[:, 1]
        k = np.clip((h1 - y) / (h1 - h0), -0.1, 1.1)
        rad = np.sqrt(q[:, 0] ** 2 + (q[:, 2] / squash) ** 2)
        s = min(1, squash)
        rr = R * (1 + flare * k * k)
        d = np.maximum(np.maximum(rad - rr - t, rr - rad - .03) * s, np.maximum(h0 - y, y - h1))
        lip = np.sqrt(((rad - R * (1 + flare)) * s) ** 2 + (y - h0) ** 2) - roll
        return np.minimum(d, lip)
    return f


def tether(c, s=1.0, tint='#ff9a3c', axis=(0, 1, 0), z_hint=(0, 0, 1)):
    """The caged shard every mercenary wears. Returns (cage, shard) shapes."""
    fr = frame(axis, z_hint)
    c = V(c)
    h, r = 0.052 * s, 0.030 * s
    bars = []
    for i in range(5):
        a = i / 5 * TAU
        pts = [V(np.cos(a) * r * k, y * h, np.sin(a) * r * k) for y, k in ((-1, .55), (-.55, 1.0), (0, 1.12), (.55, 1.0), (1, .5))]
        bars.append(tube(pts, 0.0042 * s))
    bars += [ring((0, 0, 0), (0, 1, 0), r * 1.13, 0.0042 * s), cyl((0, -h * 1.22, 0), (0, -h * .85, 0), r * .68, .003), cyl((0, h * .85, 0), (0, h * 1.2, 0), r * .68, .003),
             lathe((0, h * 1.2, 0), (0, 1, 0), [(0, r * .5), (.012 * s, r * .2), (.02 * s, r * .15)]), ring((0, h * 1.75, 0), (0, 0, 1), .012 * s, .0036 * s), lathe((0, -h * 1.62, 0), (0, 1, 0), [(0, .001), (.022 * s, r * .4)])]
    R = rot(14, 0, 9)

    def shard(p):
        q = np.abs(p @ R)
        a = q[:, 0] * .86 + q[:, 2] * .5
        b = q[:, 2] * .95 + q[:, 0] * .2
        return np.maximum(np.maximum(a, b) + q[:, 1] * .34 - r * .72, q[:, 1] - h * .92) * .85
    return move(union(*bars), c, fr), move(shard, c, fr)


def tether_part(c, bind, s=1.0, tint='#ff9a3c', metal=None, tris=900, **kw):
    cage, shard = tether(c, s, **kw)
    return Part('tether', [(cage, metal or mats.steel('#5b5550', rust=.6, dents=0)), (shard, mats.glow(tint))], bind, tris=tris, res=.0032 * s, uv=1.3, cull=False)


def strap(points, w=0.014, t=0.004, normal=(0, 0, 1)):
    """A flat belt through points. normal gives the outward side."""
    c = curve(points, 8)
    segs = []
    for a, b in zip(c[:-1], c[1:]):
        fr = frame(b - a, normal)
        L = float(np.linalg.norm(b - a))
        segs.append(box((a + b) / 2, (w, L / 2 + .003, t), .002, fr))
    return union(*segs)


def skull(s=1.0, horns=0.0, jaw=True):
    """A human skull about 0.22 tall, centred on the cranium, facing +z."""
    cran = egg((0, .015, -.012), (.072, .078, .090))
    face = blend(.02, box((0, -.045, .045), (.040, .040, .030), .018), egg((0, .0, .055), (.058, .035, .030)))
    cheek = sym(limb((.030, -.032, .066), (.066, -.018, .008), .0115, .009))
    f = blend(.022, cran, face)
    f = blend(.012, f, cheek, sym(limb((.014, .018, .078), (.055, .012, .052), .0105, .008)))
    eye = sym(egg((.029, -.008, .078), (.0185, .017, .034), rot(0, 14, 12)))
    nose = sym(egg((.007, -.040, .082), (.0075, .015, .02), rot(0, 0, -16)))
    f = cut(f, eye, nose, k=.010)
    teeth = [box((x, -.083, .066 - 6 * x * x), (.0052, .0105, .005), .0025) for x in np.linspace(-.031, .031, 6)]
    f = union(f, *teeth)
    f = cut(f, sym(egg((.075, -.01, .015), (.018, .03, .03))), k=.02)
    if jaw:
        f = union(f, skull_jaw())
    if horns:
        c = curve([(.045, .055, .0), (.085, .095, -.02), (.12, .15 * horns, -.01), (.105, .215 * horns, .03)], 6)
        f = blend(.008, f, sym(tube(c, np.linspace(.018, .003, len(c)))))
    return lambda p: f(p / s) * s


def skull_jaw():
    j = blend(.012, sym(limb((.052, -.055, .005), (.045, -.105, .025), .010, .011)), sym(limb((.045, -.105, .025), (.0, -.118, .072), .0115, .013)))
    teeth = [box((x, -.101, .066 - 6 * x * x), (.0050, .0095, .0045), .0022) for x in np.linspace(-.027, .027, 6)]
    return union(j, *teeth)


def candle(c, h, r=0.013):
    c = V(c)
    body = limb(c, c + V(0, h, 0), r * 1.05, r * .92)
    drips = [limb(c + V(np.cos(a) * r, h * k, np.sin(a) * r), c + V(np.cos(a) * r * 1.25, h * (k - .45), np.sin(a) * r * 1.25), r * .22, r * .34) for a, k in ((.4, .95), (2.1, .8), (3.6, .98), (5.1, .7))]
    pool = egg(c, (r * 2.1, r * .7, r * 2.0))
    return blend(.004, body, *drips, pool), egg(c + V(0, h + .016, 0), (.0055, .017, .0055))
