"""From sculpted parts to a skinned, textured game mesh. Runs inside Blender."""
import heapq
import json
import os
import threading
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import bpy
import numpy as np

from sdf import F, I3, V, fbm, noise, norm, step

POOL = ThreadPoolExecutor(6)
SHADERS = ThreadPoolExecutor(7)
BUSY = threading.local()
PACK = os.environ.get('PACK', 'CONVEX')
CELL = float(os.environ.get('CELL', '.18'))
BATCH = int(os.environ.get('BATCH', '9000'))


def ev(f, p):
    """Evaluate a shape on several threads, in batches of neighbouring points so distant details can be skipped."""
    n = len(p)
    if n < 3000:
        return f(p).astype(F)
    cell = np.floor((p - p.min(0)) / CELL).astype(np.int64)
    key = (cell[:, 0] * 4096 + cell[:, 1]) * 4096 + cell[:, 2]
    order = np.argsort(key, kind='stable')
    cuts = np.flatnonzero(np.diff(key[order])) + 1
    # Merge tiny cells, split huge ones.
    stops, last = [], 0
    for c in [*cuts.tolist(), n]:
        if c - last >= BATCH:
            stops.append(c)
            last = c
    if not stops or stops[-1] != n:
        stops.append(n)
    q = p[order]
    spans = list(zip([0, *stops[:-1]], stops))
    out = np.empty(n, F)

    def run(group):
        for a, b in group:
            out[order[a:b]] = f(q[a:b])
    if getattr(BUSY, 'on', False):  # already one of several workers
        run(spans)
        return out
    k = max(1, len(spans) // 48)
    list(POOL.map(run, [spans[i:i + k] for i in range(0, len(spans), k)]))
    return out


TET = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F)


def grad(f, p, e):
    g = 0
    for k in TET:
        g = g + k * ev(f, p + k * F(e))[:, None]
    return g / np.maximum(norm(g), 1e-9)[:, None]


class Part:
    """One piece of a character, sculpted from (shape, material) layers.

    bind    a bone name for rigid pieces, a list of bones to blend between, or a
            function from points to [(bone, weight), ...]
    mirror  also make the opposite side, sharing the same texture space
    place   (R, t) if the layers are sculpted in their own local space
    """

    def __init__(self, name, layers, bind, tris=800, res=0.007, uv=1.0, mirror=False, place=None, cull=True, reach=1.7, box=None, ghost=False):
        # A ghost is an alternative (another hand, a hairstyle): it neither shades nor hides its neighbours.
        self.box, self.ghost = box, ghost
        self.name, self.layers, self.bind = name, layers, bind
        self.tris, self.res, self.uv, self.mirror, self.cull, self.reach = tris, res, uv, mirror, cull, reach
        self.R, self.t = (I3, V(0, 0, 0)) if place is None else (np.asarray(place[0], F), V(place[1]))

    def sdf(self, q):
        d = self.layers[0][0](q)
        for f, _ in self.layers[1:]:
            d = np.minimum(d, f(q))
        return d

    def world(self, q):
        return q @ self.R.T + self.t

    def local(self, p):
        return (p - self.t) @ self.R


def grid_points(lo, hi, h):
    ax = [np.arange(lo[i], hi[i] + h, h, dtype=F) for i in range(3)]
    g = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    return g.reshape(-1, 3), g.shape[:3], ax


def bounds(part):
    """Box around the shape, found on a coarse grid and then refined where it is close."""
    r = part.reach
    lo, hi = part.box or ((-r, -1.0, -r), (r, 3.4, r))
    k = max(1.0, part.res / 0.0125)
    p, _, _ = grid_points(V(lo), V(hi), 0.16 * k)
    near = p[ev(part.sdf, p) < 0.24 * k]
    fine, _, _ = grid_points(V(-.08, -.08, -.08) * k, V(.06, .06, .06) * k, 0.04 * k)
    q = (near[:, None] + fine[None]).reshape(-1, 3)
    near = q[ev(part.sdf, q) < 0.05 * k]
    if not len(near):
        raise ValueError(f'{part.name} is empty')
    return near.min(0) - 0.045 * k, near.max(0) + 0.045 * k


def surface_nets(part):
    lo, hi = bounds(part)
    h = part.res
    p, shape, ax = grid_points(lo, hi, h)
    D = ev(part.sdf, p).reshape(shape)
    D[D == 0] = 1e-7
    inside = D < 0
    nx, ny, nz = shape
    cnt = np.zeros((nx - 1, ny - 1, nz - 1), np.int8)
    acc = np.zeros((nx - 1, ny - 1, nz - 1, 3), F)
    corner = lambda a, i, j, k: a[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k]
    for axis in range(3):
        others = [a for a in range(3) if a != axis]
        for u in (0, 1):
            for w in (0, 1):
                o = [0, 0, 0]
                o[others[0]], o[others[1]] = u, w
                e = list(o)
                e[axis] = 1
                a, b = corner(D, *o), corner(D, *e)
                cross = (a < 0) != (b < 0)
                t = np.where(cross, a / np.where(cross, a - b, 1), 0)
                cnt += cross
                for c in range(3):
                    acc[..., c] += np.where(cross, t if c == axis else o[c], 0)
    active = cnt > 0
    idx = np.full(active.shape, -1, np.int64)
    idx[active] = np.arange(active.sum())
    cell = np.argwhere(active).astype(F)
    verts = lo + (cell + acc[active] / cnt[active][:, None]) * h
    quads = []
    for axis in range(3):
        b, c = (axis + 1) % 3, (axis + 2) % 3
        s0, s1 = [slice(None)] * 3, [slice(None)] * 3
        s0[axis], s1[axis] = slice(0, -1), slice(1, None)
        cross = inside[tuple(s0)] != inside[tuple(s1)]
        e = np.argwhere(cross)
        e = e[(e[:, b] > 0) & (e[:, c] > 0) & (e[:, b] < shape[b] - 1) & (e[:, c] < shape[c] - 1)]
        first = inside[tuple(s0)][tuple(e.T)]
        o = []
        for db, dc in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
            q = e.copy()
            q[:, b] += db
            q[:, c] += dc
            o.append(idx[tuple(q.T)])
        o = np.stack(o, 1)
        quads.append(np.where(first[:, None], o, o[:, ::-1]))
    quads = np.concatenate(quads)
    quads = quads[(quads >= 0).all(1)]
    return snap(part, verts.astype(F), 2), quads


def snap(part, q, times=2, limit=0.02):
    start = q
    for _ in range(times):
        d = ev(part.sdf, q)
        q = q - grad(part.sdf, q, 0.0015) * d[:, None] * F(0.9)
    far = norm(q - start) > limit
    q[far] = start[far]
    return q


# ---- Blender steps ------------------------------------------------------------------

def to_blender(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], faces.tolist())
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def from_blender(ob):
    me = ob.data
    v = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', v)
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', t)
    l = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('loops', l)
    return v.reshape(-1, 3), t.reshape(-1, 3), l.reshape(-1, 3)


def decimate(ob, tris):
    ob.data.calc_loop_triangles()
    now = len(ob.data.loop_triangles)
    if now <= tris:
        return
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = tris / now
    m.use_collapse_triangulate = True
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me


def drop(ob):
    me = ob.data
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)


class Field:
    """Coarse distance field of the whole character, for occlusion and hidden faces."""

    def __init__(self, items, h=None):
        lo = np.min([v.min(0) for _, v in items], 0) - 0.25
        hi = np.max([v.max(0) for _, v in items], 0) + 0.25
        h = h or max(0.018, float(np.prod(hi - lo)) ** (1 / 3) / 170)
        p, self.shape, _ = grid_points(lo, hi, h)
        self.lo, self.h = lo, h
        d = np.full(len(p), 0.3, F)
        for part, v in items:
            for side in ((1, -1) if part.mirror else (1,)):
                q = p * V(side, 1, 1)
                box = np.maximum(np.maximum(v.min(0) - q, q - v.max(0)), 0)
                near = norm(box) < 0.2
                if near.any():
                    d[near] = np.minimum(d[near], ev(part.sdf, part.local(q[near])))
        self.d = d.reshape(self.shape)

    def __call__(self, p):
        q = (p - self.lo) / self.h
        i = np.clip(np.floor(q).astype(int), 0, np.array(self.shape) - 2)
        f = np.clip(q - i, 0, 1)
        out = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                    out = out + self.d[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * w
        return out.astype(F)


class Surface:
    """Everything a material may look at when colouring a point."""

    def __init__(self, p, q, n, ao, cavity, edge):
        self.p, self.q, self.n, self.ao, self.cavity, self.edge = p, q, n, ao, cavity, edge

    def pick(self, m):
        return Surface(*(a[m] for a in (self.p, self.q, self.n, self.ao, self.cavity, self.edge)))


def raster(uv, tris, size):
    """Which triangle covers each texel, and where in it."""
    tri = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), F)
    T = uv[tris] * size - 0.5
    for i, (a, b, c) in enumerate(T):
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size - 1), min(y1, size - 1)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9 or x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        w = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        z = 1 - u - w
        m = (u > -0.02) & (w > -0.02) & (z > -0.02)
        tri[y0:y1 + 1, x0:x1 + 1][m] = i
        bary[y0:y1 + 1, x0:x1 + 1][m] = np.stack([u, w, z], -1)[m]
    return tri, bary


def bleed(img, mask, times):
    """Grow colours past island edges so filtering never picks up background."""
    img, mask = img.copy(), mask.copy()
    for _ in range(times):
        s = np.zeros_like(img)
        n = np.zeros(mask.shape, F)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            m = np.roll(mask, (dy, dx), (0, 1))
            s += np.roll(img, (dy, dx), (0, 1)) * m[..., None]
            n += m
        new = ~mask & (n > 0)
        img[new] = s[new] / n[new][:, None]
        mask |= new
    img[~mask] = img[mask].mean(0)
    return img


def save_webp(path, rgb, quality):
    """rgb: (H, W, 3) in [0, 1], first row at the top."""
    h, w = rgb.shape[:2]
    im = bpy.data.images.new('out', w, h, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), F)
    px[..., :3] = np.clip(rgb[::-1], 0, 1)
    im.pixels.foreach_set(px.ravel())
    im.file_format = 'WEBP'
    im.save(filepath=str(path), quality=quality)
    bpy.data.images.remove(im)


def shrink(img, k):
    h, w = img.shape[:2]
    return img.reshape(h // k, k, w // k, k, -1).mean((1, 3)).squeeze()


# ---- The whole pipeline ---------------------------------------------------------------

def forge(name, body, props, bones, out, size=1280, extra=None, lod=0.5, gutter=4, wearer=None, thin=0.7):
    """Mesh, unwrap, bake and write one model. `bones` is a Rig."""
    log = lambda *a: print(f'[{name}]', *a, flush=True)
    parts = body + props
    T00 = time.time()
    low = []
    highs = []
    for part in parts:
        t0 = time.time()
        v, quads = surface_nets(part)
        if not len(quads):
            raise ValueError(f'{part.name}: nothing to mesh, features are thinner than res')
        if time.time() - t0 > 2:
            log(f'{part.name} was slow: {time.time() - t0:.1f}s for {len(v)} points')
        highs.append((part, part.world(v)))
        ob = to_blender(part.name, v, quads)
        decimate(ob, part.tris)
        v, t, _ = from_blender(ob)
        drop(ob)
        low.append([part, snap(part, v, 2, 0.012), t])
        if len(t) > part.tris * 1.3:
            log(f'{part.name}: {len(t)} triangles, wanted {part.tris}')
    log(f'sculpted {len(parts)} parts, {time.time() - T00:.0f}s')
    # Held items live around their own origin, so they get their own field.
    nb = len(body)
    solid = [h for h in highs[:nb] if not h[0].ghost]
    # Clothes are shaded by the body inside them, though it is not part of the model.
    for w in wearer or []:
        solid.append((w, w.world(surface_nets(w)[0])))
    fields = [Field(solid) if solid else None, Field(highs[nb:]) if props else None]
    solid = solid[:len([h for h in highs[:nb] if not h[0].ghost])]

    # Faces buried inside something else are never seen.
    for item in low[:nb]:
        part, v, t = item
        if not part.cull:
            continue
        w = part.world(v)
        others = [(q, hv) for q, hv in solid if q is not part]
        deep = np.zeros(len(v), bool)
        for q, hv in others:
            for side in ((1, -1) if q.mirror else (1,)):
                m = w * V(side, 1, 1)
                near = ((m > hv.min(0)) & (m < hv.max(0))).all(1) & ~deep
                if near.any():
                    deep[near] = ev(q.sdf, q.local(m[near])) < -0.012
        keep = ~deep[t].all(1)
        t = t[keep]
        used, inv = np.unique(t, return_inverse=True)
        item[1], item[2] = v[used], inv.reshape(-1, 3)

    log(f'hidden faces dropped, {time.time() - T00:.0f}s')
    # Unwrap everything into one atlas. Scaling a part up buys it more texels.
    V0, T0, owner = [], [], []
    n = 0
    for i, (part, v, t) in enumerate(low):
        V0.append(v * part.uv + V(i * 6, 0, 0))
        T0.append(t + n)
        owner.append(np.full(len(t), i))
        n += len(v)
    ob = to_blender(name, np.concatenate(V0), np.concatenate(T0))
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    project_charts(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    log(f'charted, {time.time() - T00:.0f}s')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='ADD', margin=gutter / size, shape_method=PACK)
    bpy.ops.object.mode_set(mode='OBJECT')
    bm_islands(ob, log)
    me = ob.data
    uvs = np.empty(len(me.loops) * 2, F)
    me.uv_layers.active.data.foreach_get('uv', uvs)
    uvs = uvs.reshape(-1, 2)
    _, t, l = from_blender(ob)
    owner = np.concatenate(owner)
    drop(ob)
    allv = np.concatenate([v for _, v, _ in low])

    # One vertex per distinct (position, uv).
    key = np.concatenate([t.reshape(-1, 1).astype(np.int64), np.round(uvs[l].reshape(-1, 2) * 65535).astype(np.int64)], 1)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    tris = inv.reshape(-1, 3)
    pos = allv[uniq[:, 0]]
    uv = (uniq[:, 1:] / 65535).astype(F)
    vpart = np.zeros(len(pos), int)
    vpart[tris] = owner[:, None]
    nrm = np.zeros_like(pos)
    for i, (part, _, _) in enumerate(low):
        m = vpart == i
        if m.any():
            nrm[m] = grad(part.sdf, pos[m], 0.004)
    log('unwrapped', len(tris), f'triangles, {time.time() - T00:.0f}s')

    maps = bake(low, [None if low[i][0].ghost else fields[int(i >= nb)] for i in range(len(low))], pos, nrm, uv, tris, owner, size)
    cover = maps['mask'].mean()
    write_textures(out / name, maps, size, gutter)
    log(f'baked, atlas {cover:.0%} used, {time.time() - T00:.0f}s')

    # Mirrored copies share the texture.
    P, N, U, B, W, X = [], [], [], [], [], []
    tag = []
    base = 0
    for i, (part, _, _) in enumerate(low):
        m = np.flatnonzero(vpart == i)
        remap = np.full(len(pos), -1)
        remap[m] = np.arange(len(m))
        pt = remap[tris[owner == i]]
        wp, wn = part.world(pos[m]), nrm[m] @ part.R.T
        bi, bw = bones.weights(part.bind, wp)
        for side in ((1, -1) if part.mirror else (1,)):
            s = V(side, 1, 1)
            P.append(wp * s)
            N.append(wn * s)
            U.append(uv[m])
            B.append(bi if side > 0 else bones.mirror_index[bi])
            W.append(bw)
            X.append((pt if side > 0 else pt[:, ::-1]) + base)
            tag.append(np.full(len(m), i))
            base += len(m)
    tag = np.concatenate(tag)
    P, N, U, B, W, X = map(np.concatenate, (P, N, U, B, W, X))
    def apart(a, b):
        """How differently two vertices move: joints must keep enough of them to bend."""
        x, y = dict(zip(B[a].tolist(), W[a].tolist())), dict(zip(B[b].tolist(), W[b].tolist()))
        return sum(abs(x.get(k, 0) - y.get(k, 0)) for k in {*x, *y}) / max(1e-6, sum(x.values()))
    def spans(X):
        """Which run of triangles belongs to which part, so clothes can switch off the skin beneath them."""
        t = tag[X[:, 0]]
        cuts = [0, *(np.flatnonzero(np.diff(t)) + 1).tolist(), len(t)]
        return {**(extra or {}), 'parts': [[parts[t[a]].name, a, b - a] for a, b in zip(cuts[:-1], cuts[1:])]}
    X = simplify(P, U, X, int(len(X) * thin), apart)
    # Scenery is never looked at closely, so only its small version is kept.
    scenery = name == 'gate' or name.startswith('land_')
    if not scenery:
        write_mesh(out / f'{name}.bin', *compact(P, N, U, B, W, X), bones, spans(X))
    li = simplify(P, U, X, int(len(X) * lod), apart)
    write_mesh(out / f'{name}.lo.bin', *compact(P, N, U, B, W, li), bones, spans(li))
    log(f'done: {len(X)} triangles, {len(li)} in the small version')


def project_charts(ob, spread=0.40, small=14, crumb=0.012 ** 2):
    """Cut the surface into gently curved charts and flatten each along its own average normal."""
    me = ob.data
    nf, ne = len(me.polygons), len(me.edges)
    N, A = np.empty(nf * 3, F), np.empty(nf, F)
    me.polygons.foreach_get('normal', N)
    me.polygons.foreach_get('area', A)
    N = N.reshape(-1, 3)
    le = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('edge_index', le)
    le = le.reshape(-1, 3)
    sides = [[] for _ in range(ne)]
    for f, es in enumerate(le.tolist()):
        for e in es:
            sides[e].append(f)
    near = [[] for _ in range(nf)]
    for fs in sides:
        if len(fs) == 2:
            near[fs[0]].append(fs[1])
            near[fs[1]].append(fs[0])
    chart = np.full(nf, -1)
    sums = []
    for seed in np.argsort(-A):
        if chart[seed] >= 0:
            continue
        c = len(sums)
        total = N[seed] * A[seed]
        chart[seed] = c
        heap = [(0.0, int(g)) for g in near[seed]]
        while heap:
            _, f = heapq.heappop(heap)
            if chart[f] >= 0:
                continue
            m = total / (np.sqrt(total @ total) + 1e-12)
            if N[f] @ m < spread:
                continue
            chart[f] = c
            total = total + N[f] * A[f]
            for g in near[f]:
                if chart[g] < 0:
                    heapq.heappush(heap, (1 - float(N[g] @ m), g))
        sums.append(total)
    # Fold crumbs into whichever neighbour they share most with. Tiny ones go
    # even if they face away: a few wrong texels cost less than an island.
    sums = np.array(sums)
    for _ in range(12):
        size = np.bincount(chart, minlength=len(sums))
        area = np.bincount(chart, A, minlength=len(sums))
        votes = {}
        for f in np.flatnonzero((size[chart] < small) | (area[chart] < crumb)):
            for g in near[f]:
                if chart[g] != chart[f]:
                    a, b = sums[chart[f]], sums[chart[g]]
                    c = float(a @ b) / (np.sqrt((a @ a) * (b @ b)) + 1e-12)
                    if c > 0.2 or area[chart[f]] < crumb and area[chart[f]] < area[chart[g]]:
                        v = votes.setdefault(chart[f], {})
                        v[chart[g]] = v.get(chart[g], 0) + 1.2 + c
        moved = set()
        for c, v in sorted(votes.items(), key=lambda kv: area[kv[0]]):
            to = max(v, key=v.get)
            if c in moved or to in moved:
                continue
            chart[chart == c] = to
            if sums[to] @ sums[c] > 0:
                sums[to] = sums[to] + sums[c]
            moved.add(c)
        if not moved:
            break
    me.uv_layers.new(name='uv')
    vi = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', co)
    P = co.reshape(-1, 3)[vi]
    lc = np.repeat(chart, 3)
    m = sums / np.maximum(np.linalg.norm(sums, axis=1, keepdims=True), 1e-12)
    ref = np.where(np.abs(m[:, 1:2]) < .8, [[0, 1, 0]], [[0, 0, 1]])
    X = np.cross(ref, m)
    X /= np.linalg.norm(X, axis=1, keepdims=True) + 1e-12
    Y = np.cross(m, X)
    uv = np.stack([np.einsum('ij,ij->i', P, X[lc]), np.einsum('ij,ij->i', P, Y[lc])], 1)
    # Apart from each other, so the packer sees separate islands.
    uv[:, 0] += (lc % 61) * 7.13
    uv[:, 1] += (lc // 61) * 7.13
    me.uv_layers.active.data.foreach_set('uv', uv.astype(F).ravel())


def bm_islands(ob, log):
    from bpy_extras.mesh_utils import mesh_linked_uv_islands
    isl = mesh_linked_uv_islands(ob.data)
    log(f'{len(isl)} islands, {sum(len(i) < 4 for i in isl)} under 4 faces')


def compact(P, N, U, B, W, X):
    used, inv = np.unique(X, return_inverse=True)
    return P[used], N[used], U[used], B[used], W[used], inv.reshape(-1, 3)


def simplify(P, U, X, target, W=None):
    """Remove vertices one at a time, cheapest first, by sliding each onto a neighbour.

    Only vertices inside a texture island may go, so seams never tear or smear
    and every vertex that stays keeps its own texture place and bone weights.
    """
    import heapq
    tris = [list(map(int, t)) for t in X]
    fan = [set() for _ in P]
    for f, t in enumerate(tris):
        for v in t:
            fan[v].add(f)
    pts = [tuple(map(float, p)) for p in P]

    def plane(t):
        a, b, c = pts[t[0]], pts[t[1]], pts[t[2]]
        ux, uy, uz, vx, vy, vz = b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        L = (nx * nx + ny * ny + nz * nz) ** 0.5
        return (nx / L, ny / L, nz / L, L) if L > 1e-14 else (0.0, 0.0, 0.0, 0.0)

    planes = [plane(t) for t in tris]
    # Sum of squared distances to the planes each vertex has stood for.
    Q = [[0.0] * 10 for _ in P]
    for f, t in enumerate(tris):
        n = planes[f]
        a = pts[t[0]]
        x, y, z, w = n[0], n[1], n[2], -(n[0] * a[0] + n[1] * a[1] + n[2] * a[2])
        k = [c * n[3] for c in (x * x, y * y, z * z, w * w, 2 * x * y, 2 * x * z, 2 * y * z, 2 * x * w, 2 * y * w, 2 * z * w)]
        for v in t:
            Q[v] = [i + j for i, j in zip(Q[v], k)]
    uvs = [tuple(map(float, u)) for u in U]

    def ring(v):
        """Neighbours of a vertex, or None when it lies on the edge of an island."""
        seen = {}
        for f in fan[v]:
            for u in tris[f]:
                if u != v:
                    seen[u] = seen.get(u, 0) + 1
        return list(seen) if seen and all(c == 2 for c in seen.values()) else None

    def best(v):
        near = ring(v)
        if not near or len(near) > 14:
            return None
        q, (px, py, pz) = Q[v], pts[v]
        order = []
        for u in near:
            x, y, z = pts[u]
            d2 = (x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2
            cost = q[0] * x * x + q[1] * y * y + q[2] * z * z + q[3] + q[4] * x * y + q[5] * x * z + q[6] * y * z + q[7] * x + q[8] * y + q[9] * z + d2 * d2 * 2e-3
            order.append((max(cost, 0) * (1 + 3 * W(v, u)) if W else cost, u))
        order.sort()
        for cost, u in order:
            for f in fan[v]:
                t = tris[f]
                if u in t:
                    continue
                m = [u if x == v else x for x in t]
                n, o = plane(m), planes[f]
                if n[3] == 0 or n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0.45 or turn(m) * turn(t) <= 0:
                    break
            else:
                return cost, u
        return None

    def turn(t):
        a, b, c = uvs[t[0]], uvs[t[1]], uvs[t[2]]
        return (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])

    heap = []
    stale = [False] * len(P)
    for v in range(len(P)):
        b = best(v)
        if b:
            heap.append((b[0], v))
    heapq.heapify(heap)
    left = len(tris)
    while heap and left > target:
        cost, v = heapq.heappop(heap)
        if not fan[v]:
            continue
        b = best(v)
        if not b:
            continue
        # Its surroundings changed since it was scored: put it back in the right place.
        if stale[v] and b[0] > cost * 1.0001 + 1e-15:
            stale[v] = False
            heapq.heappush(heap, (b[0], v))
            continue
        u = b[1]
        for f in list(fan[v]):
            t = tris[f]
            if u in t:
                for x in t:
                    fan[x].discard(f)
                tris[f] = None
                left -= 1
            else:
                tris[f] = [u if x == v else x for x in t]
                planes[f] = plane(tris[f])
                fan[u].add(f)
        fan[v].clear()
        Q[u] = [i + j for i, j in zip(Q[u], Q[v])]
        for f in fan[u]:
            for x in tris[f]:
                stale[x] = True
    return np.array([t for t in tris if t], X.dtype)


def bake(low, fields, pos, nrm, uv, tris, owner, size):
    tri, bary = raster(uv, tris, size)
    mask = tri >= 0
    ti = tri[mask]
    w = bary[mask]
    w = np.clip(w, 0, 1)
    w /= w.sum(1, keepdims=True)
    corners = tris[ti]
    q = np.einsum('ij,ijk->ik', w, pos[corners])
    n = np.einsum('ij,ijk->ik', w, nrm[corners])
    n /= np.maximum(norm(n), 1e-6)[:, None]
    # The same tangent frame three.js derives from screen-space uv changes.
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    e1, e2 = b - a, c - a
    d1, d2 = uv[tris[:, 1]] - uv[tris[:, 0]], uv[tris[:, 2]] - uv[tris[:, 0]]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
    T = ((e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det)[ti]
    Bt = ((e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det)[ti]
    T -= n * np.einsum('ij,ij->i', T, n)[:, None]
    Bt -= n * np.einsum('ij,ij->i', Bt, n)[:, None]
    T /= np.maximum(norm(T), 1e-9)[:, None]
    Bt /= np.maximum(norm(Bt), 1e-9)[:, None]

    N = len(q)
    out = {k: np.zeros((N, 3) if k in ('color', 'normal') else N, F) for k in ('color', 'normal', 'rough', 'metal', 'ao', 'glow', 'wound')}
    own = owner[ti]
    jobs = []
    for i, (part, _, _) in enumerate(low):
        m = np.flatnonzero(own == i)
        # Neighbours in space stay together, which keeps the batches compact.
        c = np.floor(q[m] / 0.08).astype(int)
        m = m[np.lexsort((c[:, 2], c[:, 1], c[:, 0]))]
        for s in range(0, len(m), 30_000):
            jobs.append((part, fields[i], m[s:s + 30_000]))

    def work(job):
        BUSY.on = True
        part, field, k = job
        shade(part, field, q[k], n[k], T[k], Bt[k], k, out)
    list(SHADERS.map(work, jobs))
    maps = {'mask': mask}
    for key, val in out.items():
        img = np.zeros((size, size) + val.shape[1:], F)
        img[mask] = val
        maps[key] = img
    return maps


def shade(part, field, q, n, T, B, k, out):
    f = part.sdf
    q = snap(part, q, 3, 0.02)
    smooth = grad(f, q, 0.0012)
    # A texel on a thin sheet can snap to the far side. Keep the mesh normal there.
    bad = np.einsum('ij,ij->i', smooth, n) < 0.05
    smooth[bad] = n[bad]
    which = np.argmin(np.stack([ev(g, q) for g, _ in part.layers]), 0) if len(part.layers) > 1 else np.zeros(len(q), int)

    p = part.world(q)
    wn = smooth @ part.R.T
    near = 0
    for h, w in ((0.006, 0.4), (0.018, 0.35), (0.04, 0.25)):
        near = near + w * np.clip((h - ev(f, q + smooth * h)) / h, 0, 1)
    far = 0
    for h, w in ((0.05, 0.4), (0.1, 0.35), (0.18, 0.25)):
        far = far + w * np.clip((h - field(p + wn * h)) / h, 0, 1) if field else far
    sky = 0.5 + 0.5 * wn[:, 1]
    ao = np.clip(1 - 0.62 * near, 0, 1) * np.clip(1 - 0.60 * far, 0, 1) * (0.72 + 0.28 * sky)
    e = 0.005
    lap = -6 * ev(f, q)
    for a in range(3):
        o = np.zeros(3, F)
        o[a] = e
        lap = lap + ev(f, q + o) + ev(f, q - o)
    edge = np.clip(lap / e * 0.9, -1, 1)
    s = Surface(p, q, wn, ao, np.clip(near, 0, 1), edge)

    final = smooth.copy()
    for li, (_, mat) in enumerate(part.layers):
        m = which == li
        if not m.any():
            continue
        # Exactly three points would be mistaken for one colour.
        m = np.flatnonzero(m)
        if len(m) == 3:
            m = m[[0, 1, 2, 2]]
        c = s.pick(m)
        if mat.detail is not None:
            eps = F(0.0011)
            g = 0
            for t in TET:
                g = g + t * mat.detail(c.q + t * eps, c)[:, None]
            g = g / (4 * eps)
            sn = smooth[m]
            g -= sn * np.einsum('ij,ij->i', g, sn)[:, None]
            nn = sn - g
            final[m] = nn / norm(nn)[:, None]
        col, rough, metal, glow = mat.shade(c)
        i = k[m]
        out['color'][i] = np.clip(col, 0, 1)
        out['rough'][i] = np.clip(rough, 0.05, 1)
        out['metal'][i] = np.clip(metal, 0, 1)
        out['glow'][i] = np.clip(glow, 0, 1)
    out['ao'][k] = ao
    out['wound'][k] = np.clip(0.5 + 0.55 * fbm(p, 0.16, 4, 77) + 0.25 * noise(p, 0.02, 5) * 0.5 - 0.15 * np.clip(edge, 0, 1), 0, 1)
    nt = np.stack([np.einsum('ij,ij->i', final, T), np.einsum('ij,ij->i', final, B), np.einsum('ij,ij->i', final, n)], 1)
    nt[:, 2] = np.maximum(nt[:, 2], 0.05)
    out['normal'][k] = nt / norm(nt)[:, None]


def write_textures(stem, maps, size, gutter):
    """Two files per quality: colour, and a grey sheet holding everything else.

    WebP blurs colour differences but keeps brightness sharp, so each data
    channel is stored as brightness in its own area of the sheet:
      normal x | normal y
      rough    | metal, ao / glow, wound (half size)
    """
    mask = maps['mask']
    color = bleed(maps['color'], mask, gutter + 6)
    pack = np.stack([maps['normal'][..., 0] * 0.5 + 0.5, maps['normal'][..., 1] * 0.5 + 0.5, maps['rough'], maps['metal'], maps['ao'], maps['glow'], maps['wound']], -1)
    pack = bleed(pack, mask, gutter + 6)
    for suffix, k in (('', 1), ('.lo', 2)):
        if k == 1 and Path(stem).name.startswith(('gate', 'land_')):
            continue
        c = shrink(color, k) if k > 1 else color
        d = shrink(pack, k) if k > 1 else pack
        h = shrink(d, 2)
        s = size // k
        sheet = np.zeros((s * 2, s * 2), F)
        sheet[:s, :s], sheet[:s, s:], sheet[s:, :s] = d[..., 0], d[..., 1], d[..., 2]
        q = s // 2
        sheet[s:s + q, s:s + q], sheet[s:s + q, s + q:] = h[..., 3], h[..., 4]
        sheet[s + q:, s:s + q], sheet[s + q:, s + q:] = h[..., 5], h[..., 6]
        save_webp(f'{stem}{suffix}.color.webp', c, 78)
        save_webp(f'{stem}{suffix}.data.webp', np.repeat(sheet[..., None], 3, -1), 58)


def write_mesh(path, P, N, U, B, W, X, bones, extra):
    """Quantised, delta-coded and deflated. src/art3d/model.ts reads it back."""
    # Order vertices by first use, which makes the deltas small.
    order = np.full(len(P), -1)
    flat = X.ravel()
    uniq, first = np.unique(flat, return_index=True)
    order[uniq[np.argsort(first)]] = np.arange(len(uniq))
    P, N, U, B, W = (a[uniq[np.argsort(first)]] for a in (P, N, U, B, W))
    X = order[X]
    lo, hi = P.min(0), P.max(0)
    q = np.round((P - lo) / (hi - lo) * 65535).astype(np.int64)
    u = np.round(np.clip(U, 0, 1) * 65535).astype(np.int64)
    delta = lambda a: (np.diff(a, axis=0, prepend=0 * a[:1]) & 0xFFFF).astype('<u2')
    chunks = []
    for a in (delta(q), delta(u)):
        chunks += [a[:, i].tobytes() for i in range(a.shape[1])]
    chunks.append(delta(X.reshape(-1, 1).astype(np.int64)).tobytes())
    n8 = np.round(np.clip(N, -1, 1) * 127).astype(np.int8)
    w8 = np.round(W * 255).astype(np.int64)
    w8[np.arange(len(w8)), w8.argmax(1)] += 255 - w8.sum(1)
    chunks += [n8[:, i].tobytes() for i in range(3)]
    chunks += [B[:, i].astype(np.uint8).tobytes() for i in range(4)]
    chunks += [w8[:, i].astype(np.uint8).tobytes() for i in range(4)]
    head = json.dumps({
        'v': len(P), 't': len(X), 'lo': [round(float(x), 5) for x in lo], 'hi': [round(float(x), 5) for x in hi],
        **(bones.describe() if bones else {}), **(extra or {}),
    }, separators=(',', ':')).encode()
    body = len(head).to_bytes(4, 'little') + head + b''.join(chunks)
    Path(path).write_bytes(zlib.compress(body, 9))
