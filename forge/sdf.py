"""Signed distance sculpting on numpy arrays.

A shape is a function from points (N,3) to distances (N,), negative inside.
Units are metres, y is up, characters face +z, and their left side is +x.
"""
import numpy as np

F = np.float32
TAU = 2 * np.pi


def V(*a):
    return np.array(a[0] if len(a) == 1 else a, F)


def norm(q):
    return np.sqrt(np.einsum('ij,ij->i', q, q))


def unit(a):
    a = np.asarray(a, F)
    return a / max(1e-9, float(np.linalg.norm(a)))


def rot(x=0, y=0, z=0):
    """Rotation matrix from degrees, applied x, then y, then z."""
    x, y, z = np.radians([x, y, z])
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F)


def frame(y_axis, z_hint=(0, 0, 1)):
    """Rotation whose local y points along y_axis and whose z stays near z_hint."""
    y = unit(y_axis)
    z = np.asarray(z_hint, F) - y * float(np.dot(y, z_hint))
    if np.linalg.norm(z) < 1e-4:
        z = np.array([1, 0, 0], F) - y * y[0]
    z = unit(z)
    return np.stack([np.cross(y, z), y, z], 1).astype(F)


I3 = np.eye(3, dtype=F)


# ---- Primitives -----------------------------------------------------------------

def ball(c, r):
    c = V(c)
    return lambda p: norm(p - c) - r


def egg(c, r, R=I3):
    c, r = V(c), V(r)

    def f(p):
        q = (p - c) @ R
        k0 = norm(q / r)
        k1 = norm(q / (r * r))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    return f


def limb(a, b, ra, rb, bulge=0.0, at=0.5):
    """Tapered capsule, with an optional muscle bulge along its length."""
    a, b = V(a), V(b)
    ba = b - a
    bb = float(ba @ ba)

    def f(p):
        pa = p - a
        h = np.clip(pa @ ba / bb, 0, 1)
        r = ra + (rb - ra) * h
        if bulge:
            r = r + bulge * np.exp(-((h - at) / 0.24) ** 2)
        return norm(pa - h[:, None] * ba) - r
    return f


def box(c, h, r=0.0, R=I3):
    c, h = V(c), V(h)

    def f(p):
        q = np.abs((p - c) @ R) - (h - r)
        return norm(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - r
    return f


def cyl(a, b, r, rnd=0.0, rb=None):
    a, b = V(a), V(b)
    L = float(np.linalg.norm(b - a))
    n = (b - a) / L
    rb = r if rb is None else rb

    def f(p):
        pa = p - a
        t = pa @ n
        rad = norm(pa - t[:, None] * n)
        rr = r + (rb - r) * np.clip(t / L, 0, 1)
        q = np.stack([rad - rr + rnd, np.abs(t - L / 2) - L / 2 + rnd], 1)
        return norm(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - rnd
    return f


def ring(c, axis, R, r, flat=1.0):
    """Torus. flat > 1 stretches the band along its axis."""
    c, n = V(c), unit(axis)

    def f(p):
        q = p - c
        t = q @ n
        rad = norm(q - t[:, None] * n)
        return np.sqrt((rad - R) ** 2 + (t / flat) ** 2) - r
    return f


def tube(points, radii, k=0.0):
    pts = [V(p) for p in points]
    if np.isscalar(radii):
        radii = [radii] * len(pts)
    segs = [limb(pts[i], pts[i + 1], radii[i], radii[i + 1]) for i in range(len(pts) - 1)]
    return blend(k, *segs) if k else union(*segs)


def curve(points, n=10):
    """Catmull-Rom through the points, resampled."""
    P = np.array([points[0], *points, points[-1]], F)
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2])
    return np.array(out, F)


def chain(points, link=0.02, r=0.0045):
    """Interlocked links along a path."""
    c = curve(points, 14)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    n = max(2, int(d[-1] / link))
    s = np.linspace(0, d[-1], n + 1)
    pts = np.stack([np.interp(s, d, c[:, i]) for i in range(3)], 1)
    links = []
    for i in range(n):
        a, b = pts[i], pts[i + 1]
        R = frame(b - a) @ rot(0, 90 * (i % 2) + 20, 0)
        m = (a + b) / 2
        w, h = link * 0.36, link * 0.42

        def f(p, m=m, R=R, w=w, h=h):
            q = (p - m) @ R
            y = np.maximum(np.abs(q[:, 1]) - h, 0)
            return np.sqrt((np.sqrt(q[:, 0] ** 2 + y * y) - w) ** 2 + q[:, 2] ** 2) - r
        links.append(f)
    return union(*links)


def lathe(c, axis, profile, z_hint=(0, 0, 1)):
    """Solid of revolution from [(height, radius), ...] along an axis."""
    c, n = V(c), unit(axis)
    hs = np.array([h for h, _ in profile], F)
    rs = np.array([r for _, r in profile], F)

    def f(p):
        q = p - c
        t = q @ n
        rad = norm(q - t[:, None] * n)
        side = (rad - np.interp(t, hs, rs)) * 0.8
        return np.maximum(side, np.maximum(hs[0] - t, t - hs[-1]))
    return f


# ---- Combining --------------------------------------------------------------------

def prune(fs, p, slack=0.0):
    """Drop shapes too far from this batch of points to matter. Batches are kept compact (see mesh.ev)."""
    if len(fs) < 3 or len(p) < 200:
        return fs
    lo, hi = p.min(0), p.max(0)
    c = ((lo + hi) / 2)[None]
    R = float(np.linalg.norm(hi - lo)) / 2
    if R > 0.25:
        return fs
    at = [float(g(c)[0]) for g in fs]
    limit = min(at) + 2.6 * R + slack
    return [g for g, d in zip(fs, at) if d <= limit]


def union(*fs):
    def f(p):
        near = prune(fs, p)
        d = near[0](p)
        for g in near[1:]:
            d = np.minimum(d, g(p))
        return d
    return f


def _smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def blend(k, *fs):
    def f(p):
        near = prune(fs, p, k)
        d = near[0](p)
        for g in near[1:]:
            d = _smin(d, g(p), k)
        return d
    return f


def cut(a, *bs, k=0.0):
    def f(p):
        d = a(p)
        for b in bs:
            d = -_smin(-d, b(p), k) if k else np.maximum(d, -b(p))
        return d
    return f


def both(a, b, k=0.0):
    return (lambda p: -_smin(-a(p), -b(p), k)) if k else (lambda p: np.maximum(a(p), b(p)))


def grow(f, r):
    return lambda p: f(p) - r


def shell(f, t, depth=0.04):
    """A plate standing t proud of a surface and reaching below it. The hidden side is thick, so it meshes cleanly."""
    def g(p):
        d = f(p)
        return np.maximum(d - t, -d - depth)
    return g


def half(n, d=0.0):
    """Everything on the negative side of the plane n.p = d."""
    n = unit(n)
    return lambda p: p @ n - d


def sym(f):
    """Mirror across x = 0."""
    def g(p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        return f(q)
    return g


def flip(f):
    return lambda p: f(p * V(-1, 1, 1))


def move(f, t=(0, 0, 0), R=I3, s=1.0):
    t = V(t)
    return lambda p: f(((p - t) @ R) / s) * s


def bump(f, h):
    """Raise the surface by h(p)."""
    return lambda p: f(p) - h(p)


# ---- Noise ---------------------------------------------------------------------------

def _hash(ix, iy, iz, salt=0):
    U = np.uint32
    n = ix.astype(U) * U(374761393) + iy.astype(U) * U(668265263) + iz.astype(U) * U(2147483629) + U(salt * 144665 + 1)
    n = (n ^ (n >> U(13))) * U(1274126177)
    n = (n ^ (n >> U(16))) * U(2246822519)
    return ((n ^ (n >> U(15))) & U(0xFFFFFF)).astype(F) * F(1 / 0xFFFFFF)


def noise(p, scale=1.0, salt=0):
    """Smooth value noise in [-1, 1]."""
    q = p * F(1 / scale) if np.isscalar(scale) else p / V(scale)
    i = np.floor(q)
    f = q - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    i = i.astype(np.int32)
    x, y, z = i[:, 0], i[:, 1], i[:, 2]
    fx, fy, fz = f[:, 0], f[:, 1], f[:, 2]
    out = 0
    for dz in (0, 1):
        wz = fz if dz else 1 - fz
        for dy in (0, 1):
            wy = fy if dy else 1 - fy
            a = _hash(x, y + dy, z + dz, salt)
            b = _hash(x + 1, y + dy, z + dz, salt)
            out = out + (a + (b - a) * fx) * wy * wz
    return (out * 2 - 1).astype(F)


def fbm(p, scale=1.0, octaves=4, salt=0, gain=0.5):
    s, a, t = 0, 1.0, 0
    sc = np.asarray(scale, F)
    for o in range(octaves):
        s = s + a * noise(p + o * F(3.17), sc if sc.ndim else float(sc), salt + o)
        t += a
        a *= gain
        sc = sc * 0.5
    return s / t


def cells(p, scale=1.0, salt=0):
    """Worley noise: (nearest distance, gap to the second nearest, cell id), in cell units."""
    q = p / F(scale) if np.isscalar(scale) else p / V(scale)
    i = np.floor(q).astype(np.int32)
    f = q - i
    d1 = np.full(len(p), 9, F)
    d2 = d1.copy()
    cid = np.zeros(len(p), F)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                x, y, z = i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz
                jx = _hash(x, y, z, salt)
                jy = _hash(x, y, z, salt + 1)
                jz = _hash(x, y, z, salt + 2)
                d = np.sqrt((dx + jx - f[:, 0]) ** 2 + (dy + jy - f[:, 1]) ** 2 + (dz + jz - f[:, 2]) ** 2)
                near = d < d1
                d2 = np.where(near, d1, np.minimum(d2, d))
                cid = np.where(near, jx, cid)
                d1 = np.where(near, d, d1)
    return d1, d2 - d1, cid


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, F)
    a, b = np.asarray(a, F), np.asarray(b, F)
    if (a.ndim == 2 or b.ndim == 2 or (a.ndim == 1 and a.shape == (3,))) and t.ndim == 1:
        t = t[:, None]
    return a + (b - a) * t
