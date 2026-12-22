"""Smart materials: colour, roughness, metalness and glow worked out from shape, wear and noise.

Colours are sRGB in [0, 1]. `detail` is a height in metres, felt only by the light.
"""
import numpy as np

from sdf import F, V, cells, fbm, mix, noise, step

BLOOD = V(.15, .016, .016)
GRIME = V(.10, .085, .07)


def rgb(h):
    h = h.lstrip('#')
    return V(*(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))


class Mat:
    def __init__(self, shade, detail=None):
        self.shade, self.detail = shade, detail


def painted(mat, paint):
    """The same material with paint(surface, colour) laid over it."""
    def shade(s):
        c, r, m, g = mat.shade(s)
        return paint(s, c), r, m, g
    return Mat(shade, mat.detail)


def eye(at, iris='#6a7f8a', white='#b9b1a0', glow=0.0, size=.0145, pupil=.35):
    """Eyeballs at (+-x, y, z), looking forward and slightly in."""
    x0, y0, z0 = at
    a, b = rgb(iris), rgb(white)

    def shade(s):
        d = np.sqrt((np.abs(s.q[:, 0]) - x0 + size * .06) ** 2 + (s.q[:, 1] - y0) ** 2) / size
        c = mix(a * (0.7 + 0.6 * d)[:, None], b, step(.56, .64, d))
        c = mix(c, V(.01, .01, .012), 1 - step(pupil * .55, pupil * .7, d))
        c = c * (0.5 + 0.5 * s.ao)[:, None]
        return c, full(s, .12), full(s, 0), glow * (1 - step(.5, .7, d))
    return Mat(shade)


def full(s, x):
    return np.full(len(s.p), x, F)


def weather(s, col, rough, metal, grime=0.6, blood=0.0, low=0.55):
    """Dirt in crevices and near the ground, dried blood where asked."""
    n = fbm(s.p, 0.07, 4, 31)
    d = np.clip(s.cavity * 1.3 + step(low, 0.0, s.p[:, 1]) * 0.55 + n * 0.45 - 0.15, 0, 1) * grime
    col = mix(col, GRIME * (0.8 + 0.4 * n[:, None]), d)
    rough = mix(rough, 0.92, d)
    metal = metal * (1 - 0.8 * d)
    if blood:
        b = step(0.80 - 0.35 * blood, 0.88 - 0.35 * blood, 0.5 + 0.6 * fbm(s.p * V(1, .55, 1), 0.09, 5, 55))
        col = mix(col, BLOOD, b * 0.85)
        rough = mix(rough, 0.52, b)
        metal = metal * (1 - b)
    # Occlusion painted in, softly: keeps forms readable under flat light.
    col = col * (0.55 + 0.45 * s.ao)[:, None]
    return col, rough, metal


def steel(tint='#8d8f96', rust=0.35, dents=1.0, rough=0.34, grime=0.6, blood=0.0, engrave=None):
    base = rgb(tint)

    def detail(q, s):
        h = 0.0010 * dents * fbm(q, 0.05, 3, 3) + 0.00012 * noise(q, (0.002, 0.03, 0.002), 9)
        c1, gap, cid = cells(q, 0.045, 12)
        h = h - 0.0016 * dents * np.where(cid > .7, np.clip(0.28 - c1, 0, 1) / 0.28, 0) ** 2
        # Sword cuts: thin grooves on tilted planes.
        for i, (a, b, c) in enumerate(((.8, .55, .2), (-.6, .75, .3), (.3, .9, -.3))):
            t = (q[:, 0] * a + q[:, 1] * b + q[:, 2] * c) / 0.075
            line = np.abs(t - np.round(t)) * 0.075
            keep = noise(q, 0.055, 40 + i) > 0.42
            h = h - 0.0010 * keep * np.clip(1 - line / 0.0016, 0, 1)
        if engrave:
            h = h - 0.0012 * engrave(q)
        return h - 0.0004 * np.clip(fbm(q, 0.012, 3, 8) - 0.1, 0, 1) * 3 * rust

    def shade(s):
        n = fbm(s.q, 0.06, 5, 21)
        fine = fbm(s.q, 0.012, 3, 22)
        col = base * (0.82 + 0.20 * n + 0.12 * fine)[:, None]
        r = rough + 0.16 * n + 0.10 * fine
        e = np.clip(s.edge * 1.1 + 0.25 * fine, 0, 1)
        col = mix(col, np.minimum(base * 1.55, 1), e * 0.75)
        r = mix(r, 0.22, e * 0.6)
        ru = np.clip(step(0.12, 0.5, fbm(s.q, 0.05, 5, 61) + s.cavity * 0.55 - e * 0.5 - 0.35 + rust * 0.8), 0, 1) * min(1, rust * 1.8)
        rc = mix(rgb('#5b3320'), rgb('#2c1a14'), 0.5 + 0.5 * fine)
        col = mix(col, rc, ru * 0.9)
        r = mix(r, 0.88, ru)
        m = 1 - 0.85 * ru
        if engrave:
            g = engrave(s.q)
            col = mix(col, col * 0.35, g)
        col, r, m = weather(s, col, r, m, grime, blood)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def brass(tint='#a5803f', grime=0.8):
    m = steel(tint, rust=0.0, dents=0.6, rough=0.38, grime=grime)

    def shade(s):
        c, r, me, g = m.shade(s)
        v = np.clip(s.cavity * 1.2 + fbm(s.q, 0.03, 3, 4) * .5 - .1, 0, 1)
        return mix(c, rgb('#2f4a3c'), v * 0.45), r, me * (1 - 0.4 * v), g
    return Mat(shade, m.detail)


def leather(tint='#4a3323', rough=0.62, stitch=False, blood=0.0, grime=0.6):
    base = rgb(tint)

    def detail(q, s):
        _, gap, _ = cells(q, 0.0065, 2)
        return 0.00035 * np.clip(gap * 2.5, 0, 1) + 0.0016 * fbm(q, 0.035, 4, 7)

    def shade(s):
        n = fbm(s.q, 0.08, 5, 13)
        col = base * (0.85 + 0.45 * n)[:, None]
        e = np.clip(s.edge * 1.2 + 0.3 * n, 0, 1)
        col = mix(col, np.minimum(base * 2.0 + .05, 1), e * 0.5)
        r = rough + 0.15 * n - 0.12 * e
        col, r, m = weather(s, col, r, full(s, 0), grime, blood)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def cloth(tint='#5a1f1c', trim=None, weave=0.0032, blood=0.0, grime=0.75, sigil=None, sigil_tint='#b7a982', rough=0.9):
    base = rgb(tint)

    def detail(q, s):
        w = np.sin(q[:, 0] * 2 * np.pi / weave) * np.sin(q[:, 1] * 2 * np.pi / weave)
        return 0.00022 * w + 0.0022 * fbm(q, (0.05, 0.13, 0.05), 4, 17)

    def shade(s):
        n = fbm(s.q, 0.12, 5, 19)
        f = noise(s.q, (0.006, 0.05, 0.006), 23)
        col = base * (0.86 + 0.40 * n + 0.14 * f)[:, None]
        if sigil:
            k = sigil(s.q) * step(-0.35, 0.05, fbm(s.q, 0.03, 4, 71) + 0.2)
            col = mix(col, rgb(sigil_tint) * (0.8 + 0.4 * n[:, None]), k * 0.9)
        # Sun-bleached and frayed where it folds outward.
        col = mix(col, np.minimum(col * 1.5 + 0.03, 1), np.clip(s.edge, 0, 1) * 0.5)
        col, r, m = weather(s, col, full(s, rough), full(s, 0), grime, blood, low=0.75)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def mail(tint='#77777c', ring=0.0125, rust=0.4):
    """Chain mail: rows of overlapping rings wrapped around the nearest vertical axis."""
    base = rgb(tint)

    def pattern(q):
        a = (q[:, 0] + q[:, 2] * 0.85) / ring
        b = q[:, 1] / (ring * 0.62)
        row = np.floor(b)
        x = a + 0.5 * (row % 2)
        x = x - np.floor(x) - 0.5
        y = b - row - 0.5
        d1 = np.abs(np.sqrt(x * x + (y * 0.62) ** 2) - 0.36)
        y2 = y - np.sign(y)
        x2 = x - np.sign(x) * 0.5
        d2 = np.abs(np.sqrt(x2 * x2 + (y2 * 0.62) ** 2) - 0.36)
        return np.clip(1 - np.minimum(d1, d2) / 0.17, 0, 1)

    def detail(q, s):
        return 0.0016 * np.sqrt(pattern(q)) + 0.002 * fbm(q, 0.06, 3, 5)

    def shade(s):
        k = pattern(s.q)
        n = fbm(s.q, 0.06, 4, 41)
        col = mix(rgb('#0c0b0b'), base * (0.9 + 0.4 * n)[:, None], np.sqrt(k))
        ru = step(0.0, 0.6, n + rust - 0.25) * rust
        col = mix(col, rgb('#4d2d1d'), ru * k)
        col, r, m = weather(s, col, 0.45 + 0.25 * n + 0.3 * ru, k * (1 - ru), 0.5)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def bone(tint='#a59672', dark='#4a3826', cracks=1.0, blood=0.0, glow_cracks=None):
    base, dk = rgb(tint), rgb(dark)

    def detail(q, s):
        _, gap, _ = cells(q, (0.03, 0.05, 0.03), 6)
        return 0.0010 * fbm(q, (0.008, 0.05, 0.008), 4, 4) - 0.0010 * cracks * np.clip(1 - gap / 0.05, 0, 1)

    def shade(s):
        n = fbm(s.q, 0.05, 5, 15)
        c = np.clip(0.35 + s.cavity * 1.6 + n * 0.7 - np.clip(s.edge, 0, 1) * 0.6, 0, 1)
        col = mix(base * (1 + 0.15 * n)[:, None], dk, c * 0.85)
        col, r, m = weather(s, col, 0.6 + 0.15 * n, full(s, 0), 0.45, blood)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def wood(tint='#4b3524', axis=1, grime=0.6, planks=None):
    base = rgb(tint)
    st = [0.009, 0.009, 0.009]
    st[axis] = 0.16

    def detail(q, s):
        h = 0.0011 * fbm(q, tuple(st), 4, 8)
        if planks:
            t = q[:, 0] / planks
            h = h - 0.003 * np.clip(1 - np.abs(t - np.round(t)) * planks / 0.0035, 0, 1)
        return h

    def shade(s):
        g = fbm(s.q, tuple(st), 4, 8)
        n = fbm(s.q, 0.1, 4, 9)
        col = base * (0.95 + 0.55 * g + 0.2 * n)[:, None]
        if planks:
            t = s.q[:, 0] / planks
            col = col * (0.85 + 0.3 * noise(np.stack([np.floor(t + .5) * 7.3, 0 * t, 0 * t], 1).astype(F), 1.0, 3))[:, None]
            col = mix(col, V(.02, .015, .01), np.clip(1 - np.abs(t - np.round(t)) * planks / 0.004, 0, 1))
        col = mix(col, np.minimum(base * 1.8, 1), np.clip(s.edge, 0, 1) * 0.5)
        col, r, m = weather(s, col, 0.78 + 0.1 * g, full(s, 0), grime)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def skin(tint='#8a6a55', deep='#4d2622', wrinkle=1.0, pores=1.0, veins=0.0, wet=0.0, blood=0.0, grime=0.5):
    base, dp = rgb(tint), rgb(deep)

    def detail(q, s):
        _, gap, _ = cells(q, 0.008, 5)
        return 0.0003 * pores * np.clip(gap * 2, 0, 1) + 0.0013 * wrinkle * fbm(q, (0.03, 0.012, 0.03), 4, 6)

    def shade(s):
        n = fbm(s.q, 0.09, 5, 25)
        f = fbm(s.q, 0.015, 3, 26)
        col = base * (0.95 + 0.25 * n + 0.15 * f)[:, None]
        col = mix(col, dp, np.clip(s.cavity * 1.1 + 0.35 * n + 0.05, 0, 1) * 0.65)
        col = mix(col, np.minimum(base * 1.35, 1), np.clip(s.edge, 0, 1) * 0.35)
        if veins:
            _, gap, _ = cells(s.q + 0.01 * noise(s.q, 0.03, 3)[:, None], 0.075, 14)
            col = mix(col, dp * 0.7, np.clip(1 - gap / 0.05, 0, 1) * veins)
        # Blotches, old bruises and thin pale scars: skin that has been outdoors too long.
        col = col * (1 - .22 * step(.1, .6, fbm(s.q, .035, 4, 88)))[:, None]
        t = (s.q[:, 0] * .6 + s.q[:, 1] * .8 - s.q[:, 2] * .3 + .01 * noise(s.q, .05, 5)) / .085
        cut_ = np.clip(1 - np.abs(t - np.round(t)) * .085 / .0022, 0, 1) * (noise(s.q, .06, 47) > .5)
        col = mix(col, np.minimum(base * 1.5, 1), cut_ * .7)
        col, r, m = weather(s, col, 0.68 + 0.14 * n - 0.2 * wet, full(s, 0), grime, blood)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def hide(tint='#5d6a6c', deep='#262b33', plate='#6f6a5e', size=0.055, glow=0.0):
    """Troll hide: skin crusted with cracked stone, worst on the upward-facing parts."""
    base, dp, pl = rgb(tint), rgb(deep), rgb(plate)

    def crust(q, s):
        up = s.n[:, 1] * 0.55 - s.n[:, 2] * 0.30
        return step(0.10, 0.42, up + 0.55 * fbm(q, 0.17, 4, 33))

    def detail(q, s):
        d, gap, cid = cells(q + 0.008 * noise(q, 0.03, 1)[:, None], size, 3)
        k = crust(q, s)
        plates = 0.007 * np.clip(gap * 4.5, 0, 1) ** 0.6 * (0.6 + 0.6 * cid) + 0.0016 * fbm(q, 0.018, 4, 2)
        _, g2, _ = cells(q, 0.014, 4)
        fine = 0.0007 * np.clip(g2 * 2, 0, 1) + 0.0018 * fbm(q, (0.05, 0.018, 0.05), 4, 6)
        return k * plates + (1 - k) * fine

    def shade(s):
        k = crust(s.q, s)
        d, gap, cid = cells(s.q + 0.008 * noise(s.q, 0.03, 1)[:, None], size, 3)
        n = fbm(s.q, 0.12, 5, 25)
        f = fbm(s.q, 0.02, 4, 26)
        col = base * (0.95 + 0.35 * n + 0.2 * f)[:, None]
        col = mix(col, dp, np.clip(s.cavity * 1.2 + 0.4 * n, 0, 1) * 0.7)
        stone = pl * (0.75 + 0.5 * cid + 0.35 * f)[:, None]
        moss = step(0.15, 0.5, fbm(s.q, 0.1, 4, 90) + 0.3 * s.n[:, 1])
        stone = mix(stone, rgb('#3d4426'), moss * 0.6)
        crack = np.clip(1 - gap / 0.11, 0, 1)
        stone = mix(stone, dp * 0.4, crack * 0.9)
        col = mix(col, stone, k)
        col, r, m = weather(s, col, mix(0.55 + 0.1 * n, 0.88, k), full(s, 0), 0.4, 0.0)
        return col, r, m, full(s, 0) + glow * crack * k
    return Mat(shade, detail)


def fur(tint='#3a3029', tip='#8a7a62'):
    a, b = rgb(tint), rgb(tip)

    def strands(q):
        w = q + 0.02 * noise(q, 0.05, 7)[:, None]
        return fbm(w, (0.0055, 0.050, 0.0055), 3, 44)

    def detail(q, s):
        return 0.0055 * strands(q)

    def shade(s):
        k = np.clip(0.45 + 0.8 * strands(s.q) + 0.3 * s.edge, 0, 1)
        col = mix(a, b, k) * (0.4 + 0.6 * k)[:, None]
        col, r, m = weather(s, col, full(s, 0.88), full(s, 0), 0.4)
        return col, r, m, full(s, 0)
    return Mat(shade, detail)


def wax(tint='#a89668'):
    base = rgb(tint)

    def shade(s):
        n = fbm(s.q, 0.03, 4, 5)
        col = mix(base * (1 + 0.2 * n)[:, None], rgb('#4b3a22'), np.clip(s.cavity + 0.1, 0, 1) * 0.5)
        return col * (0.6 + 0.4 * s.ao)[:, None], full(s, 0.42), full(s, 0), full(s, 0)
    return Mat(shade, lambda q, s: 0.0015 * fbm(q, (0.006, 0.05, 0.006), 3, 5))


def glow(tint='#ffb35a', strength=1.0, facets=True):
    base = rgb(tint)

    def shade(s):
        n = fbm(s.q, 0.02, 4, 5)
        k = np.clip(0.75 + 0.4 * n + 0.3 * s.edge, 0.2, 1)
        return base * k[:, None], full(s, 0.2), full(s, 0), k * strength
    return Mat(shade)


def parchment(seed=1):
    def shade(s):
        n = fbm(s.q, 0.04, 4, seed)
        col = rgb('#9c8a62') * (0.9 + 0.35 * n)[:, None]
        ln = s.q[:, 1] / 0.0095
        ink = (np.abs(ln - np.round(ln)) < 0.22) & (noise(s.q, (0.006, 0.0095, 0.02), seed + 3) > -0.25)
        col = mix(col, V(.12, .07, .05), ink * 0.75)
        col, r, m = weather(s, col, full(s, 0.85), full(s, 0), 0.6)
        return col, r, m, full(s, 0)
    return Mat(shade, lambda q, s: 0.001 * fbm(q, 0.02, 3, 6))
