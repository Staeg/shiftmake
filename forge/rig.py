"""Skeletons. Every character shares the same bones; races move and scale them."""
import numpy as np

from sdf import F, V, norm, unit

# name, parent, joint
BONES = [
    ('hips', None, 'hips'), ('spine', 'hips', 'spine'), ('chest', 'spine', 'chest'), ('neck', 'chest', 'neck'), ('head', 'neck', 'head'), ('jaw', 'head', 'jaw'),
    ('clav.L', 'chest', 'clav'), ('arm.L', 'clav.L', 'arm'), ('fore.L', 'arm.L', 'elbow'), ('hand.L', 'fore.L', 'wrist'),
    ('clav.R', 'chest', '-clav'), ('arm.R', 'clav.R', '-arm'), ('fore.R', 'arm.R', '-elbow'), ('hand.R', 'fore.R', '-wrist'),
    ('leg.L', 'hips', 'hip'), ('shin.L', 'leg.L', 'knee'), ('foot.L', 'shin.L', 'ankle'),
    ('leg.R', 'hips', '-hip'), ('shin.R', 'leg.R', '-knee'), ('foot.R', 'shin.R', '-ankle'),
    ('cape1', 'chest', 'cape1'), ('cape2', 'cape1', 'cape2'), ('cape3', 'cape2', 'cape3'), ('cape4', 'cape3', 'cape4'),
    ('front1', 'hips', 'front1'), ('front2', 'front1', 'front2'), ('back1', 'hips', 'back1'), ('back2', 'back1', 'back2'),
    ('trinket', 'hips', 'trinket'), ('wing.L', 'chest', 'wing'), ('wing.R', 'chest', '-wing'),
    ('weapon', None, None), ('off', None, None),
]
INDEX = {b[0]: i for i, b in enumerate(BONES)}
TAILS = {
    'hips': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'head': 'crown', 'jaw': 'chin', 'clav': 'arm', 'arm': 'elbow', 'fore': 'wrist', 'hand': 'grip',
    'leg': 'knee', 'shin': 'ankle', 'foot': 'toe', 'cape1': 'cape2', 'cape2': 'cape3', 'cape3': 'cape4', 'cape4': 'cape5', 'front1': 'front2', 'front2': 'front3', 'back1': 'back2', 'back2': 'back3', 'trinket': 'trinket2', 'wing': 'wing2',
}


def human():
    return {
        'hips': (0, .98, 0), 'spine': (0, 1.12, .005), 'chest': (0, 1.31, 0), 'neck': (0, 1.545, -.015), 'head': (0, 1.63, .0), 'crown': (0, 1.86, .01),
        'jaw': (0, 1.665, .02), 'chin': (0, 1.63, .1),
        'clav': (.05, 1.49, -.005), 'arm': (.205, 1.475, -.015), 'elbow': (.392, 1.253, -.035), 'wrist': (.56, 1.053, .0), 'grip': (.618, .984, .012),
        'hip': (.105, .94, 0), 'knee': (.13, .52, .02), 'ankle': (.145, .095, -.025), 'toe': (.165, .03, .13),
        'cape1': (0, 1.45, -.15), 'cape2': (0, 1.15, -.2), 'cape3': (0, .85, -.23), 'cape4': (0, .55, -.26), 'cape5': (0, .25, -.28),
        'front1': (0, .98, .13), 'front2': (0, .72, .15), 'front3': (0, .42, .16), 'back1': (0, .98, -.12), 'back2': (0, .72, -.14), 'back3': (0, .42, -.15),
        'trinket': (.17, .95, .05), 'trinket2': (.19, .75, .05), 'wing': (.04, 1.42, -.13), 'wing2': (.45, 1.75, -.3),
    }


class Rig:
    def __init__(self, joints, **meta):
        self.j = {k: V(v) for k, v in {'wing': (.04, 1.42, -.13), 'wing2': (.45, 1.75, -.3), **joints}.items()}
        self.meta = meta
        self.mirror_index = np.array([INDEX[b[0].replace('.L', '.#').replace('.R', '.L').replace('.#', '.R')] for b in BONES])

    def __getitem__(self, k):
        if k[0] == '-':
            return self.j[k[1:]] * V(-1, 1, 1)
        return self.j[k]

    def head(self, i):
        j = BONES[i][2]
        return self[j] if j else V(0, 0, 0)

    def tail(self, i):
        name = BONES[i][0]
        base, _, side = name.partition('.')
        t = TAILS.get(base)
        return self[('-' if side == 'R' else '') + t] if t else V(0, .1, 0)

    def weights(self, bind, p):
        n = len(p)
        idx, w = np.zeros((n, 4), int), np.zeros((n, 4), F)
        if isinstance(bind, str):
            idx[:, 0] = INDEX[bind]
            w[:, 0] = 1
            return idx, w
        if callable(bind):
            pairs = bind(p)
            all_i = [INDEX[b] for b, _ in pairs]
            all_w = np.stack([np.broadcast_to(np.asarray(x, F), (n,)) for _, x in pairs], 1)
        else:
            all_i = [INDEX[b] for b in bind]
            ws = []
            for i in all_i:
                a, b = self.head(i), self.tail(i)
                ba = b - a
                h = np.clip((p - a) @ ba / float(ba @ ba), 0, 1)
                ws.append((norm(p - a - h[:, None] * ba) + 0.012) ** -7.0)
            all_w = np.stack(ws, 1)
        all_w = np.maximum(all_w, 0)
        all_w = all_w / np.maximum(all_w.sum(1, keepdims=True), 1e-20)
        top = np.argsort(-all_w, 1)[:, :4]
        k = top.shape[1]
        w[:, :k] = np.take_along_axis(all_w, top, 1)
        idx[:, :k] = np.array(all_i)[top]
        w[w < 0.02] = 0
        return idx, w / w.sum(1, keepdims=True)

    def describe(self):
        r = lambda a: [round(float(x), 4) for x in a]
        return {
            'bones': [[n, INDEX[p] if p else -1, *r(self.head(i))] for i, (n, p, _) in enumerate(BONES)],
            'points': {k: r(self[k]) for k in ('grip', 'toe', 'crown', 'cape5', 'front3', 'back3', 'trinket2', *(['muzzle'] if 'muzzle' in self.j else []))},
            **self.meta,
        }


def along(names, points):
    """Bind to a chain of bones by position along it: for cloth, capes and tails."""
    pts = np.array(points, F)

    def f(p):
        d = np.stack([norm(p - q) for q in pts])  # to each joint
        best = np.full(len(p), 9e9, F)
        s = np.zeros(len(p), F)
        for i in range(len(pts) - 1):
            ba = pts[i + 1] - pts[i]
            h = (p - pts[i]) @ ba / float(ba @ ba)
            hc = np.clip(h, 0, 1)
            dist = norm(p - pts[i] - hc[:, None] * ba)
            m = dist < best
            best[m], s[m] = dist[m], i + hc[m]
        return [(n, np.maximum(0, 1 - np.abs(s - (i + 0.5)) if 0 < i < len(names) - 1 else np.where(s < i + 0.5 if i == 0 else s > i + 0.5, 1, 1 - np.abs(s - (i + 0.5))))) for i, n in enumerate(names)]
    return f


class Hand:
    """Axes of the left hand at rest: along the forearm, out of its back, and the fist's axis (thumb side)."""

    def __init__(self, rig):
        self.d = unit(rig['grip'] - rig['wrist'])
        self.up = unit(V(0, 0, 1) - self.d * self.d[2])
        self.out = np.cross(self.up, self.d)
        if self.out[0] < 0:
            self.out = -self.out
