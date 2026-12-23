"""Leva a cabeca do MPFB para a forma da cabeca estilizada CC0 (Blender Human Base Meshes) por registro nao rigido:
marcos anatomicos -> TPS -> ajuste a superficie. O campo resultante deforma pele, dentes, cilios e cada unidade facial."""
import bpy, os, math, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HBM = os.environ.get('MINI3D_HBM', '/home/orq-servico/mini-3d/dl/hbm/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend')
CE, RE = np.array([.044, -.093, .172]), .038
def fun(A, B):
    out = np.empty((len(A), len(B)))
    for i in range(0, len(A), 4000): out[i:i + 4000] = np.sqrt(np.maximum(((A[i:i + 4000, None] - B[None]) ** 2).sum(-1), 0))
    return out
class RBF:
    def __init__(s, X, Y, lam=0.):
        n = len(X); K = -fun(X, X) ; K[np.arange(n), np.arange(n)] += lam * (np.ones(n) if np.isscalar(lam) else 1.)
        P = np.c_[np.ones(n), X]; M = np.block([[K, P], [P.T, np.zeros((4, 4))]]); s.c = np.linalg.solve(M, np.r_[Y - X, np.zeros((4, 3))]); s.X = X
    def __call__(s, Q):
        o = np.empty_like(Q)
        for i in range(0, len(Q), 3000): q = Q[i:i + 3000]; o[i:i + 3000] = q - fun(q, s.X) @ s.c[:-4] + np.c_[np.ones(len(q)), q] @ s.c[-4:]
        return o
def contorno(bv, c, sx, r0, n=28):
    """abertura das palpebras vista do centro do olho"""
    P = []
    for a in np.linspace(0, 2 * math.pi, n, endpoint=False):
        ac = None
        for t in np.radians(np.arange(4, 100, .5)):
            d = Vector((sx * math.sin(t) * math.cos(a), -math.cos(t), math.sin(t) * math.sin(a))); h = bv.ray_cast(Vector(c) + d * r0, d, r0 * 1.6)
            if h[0] is not None: ac = np.array(h[0]); break
        P.append(ac)
    return P
def frente(bv, x, z, y0=-1.):
    h = bv.ray_cast(Vector((x, y0, z)), Vector((0, 1, 0))); return np.array(h[0])
def cabeca(base, faces, L, mistura=1., esc=1., anc_y=-.030, anc_z=1.475, labio_ix=()):
    with bpy.data.libraries.load(HBM) as (a, b): b.objects = ['GEO-head_stylized']
    o = b.objects[0]; H = np.array([v.co for v in o.data.vertices], float); HF = [p.vertices[:] for p in o.data.polygons]; bpy.data.objects.remove(o)
    bh = BVHTree.FromPolygons([tuple(p) for p in H], HF); bm = BVHTree.FromPolygons([tuple(p) for p in base], faces)
    X, Y = [], []
    def par(m, h, sim=True):
        for sx in ((1, -1) if sim and abs(h[0]) > 1e-4 else (1,)): X.append(np.array(m) * [sx, 1, 1]); Y.append(np.array(h) * [sx, 1, 1])
    E = L['olho']
    ca, cb_ = contorno(bm, E, 1, .0112), contorno(bh, CE, 1, .031)
    for m, h in zip(ca, cb_):
        if m is not None and h is not None: par(m, h)
    dz = E[2] - 1.603; dy = E[1] + .1263
    for zm, zh in ((1.533, .0848), (1.541, .096), (1.526, .078), (1.549, .108), (1.564, .128), (1.601, .170), (1.516, .060), (1.508, .044), (1.489, .028)): par(frente(bm, .0002, zm + dz) * [0, 1, 1], frente(bh, .0002, zh) * [0, 1, 1])
    # cantos da boca pelo grupo de labios do proprio corpo
    lb = base[labio_ix]; cx = lb[lb[:, 0].argmax()]; par(cx, frente(bh, .0322, .0856)); par(frente(bm, .0192, 1.5607 + dz), frente(bh, .0300, .1205))
    for m, h in (((.0847, -.0451, 1.6073), (.1158, -.018, .206)), ((.0897, -.0333, 1.594), (.139, .0166, .175)), ((.0767, -.053, 1.5563), (.105, -.020, .109)), ((.0, -.0471, 1.7063), (0, -.0158, .333)),
                 ((0, .0455, 1.6228), (0, .0966, .211)), ((0, .0187, 1.519), (0, .0326, .0637)), ((0, -.0929, 1.4797), (0, -.0705, .028)), ((0, -.0825, 1.4546), (0, -.0545, -.008)), ((.0628, -.075, 1.5312), (.0947, -.05, .10)), ((.057, -.075, 1.5135), (.0758, -.055, .07))):
        par(np.array(m) + [0, dy, dz], h)
    X, Y = np.array(X), np.array(Y); g = lambda P: (P - [0, -.010, 0]) * esc + [0, anc_y + dy, anc_z + dz]
    # ancora: o tronco nao se mexe
    rng = np.random.default_rng(0); T = base[(base[:, 2] > 1.28 + dz) & (base[:, 2] < 1.43 + dz) & (base[:, 0] >= 0) & (base[:, 0] < .25)]; T = T[rng.choice(len(T), 130, replace=False)]; T = np.r_[T, T * [-1, 1, 1]]
    f = RBF(np.r_[X, T], np.r_[g(Y), T], 2e-4); nm = len(X)
    # superficie: amostra do lado +X, espelhada
    N = np.zeros_like(base); F3 = np.array([q[:3] for q in faces]); fn = np.cross(base[F3[:, 1]] - base[F3[:, 0]], base[F3[:, 2]] - base[F3[:, 0]])
    for i in range(3): np.add.at(N, F3[:, i], fn)
    N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12
    cand = np.where((base[:, 2] > 1.50 + dz) & (base[:, 0] > -.0005))[0]
    fora = [i for i in cand if bm.ray_cast(Vector(base[i] + N[i] * 4e-4), Vector(N[i]), .05)[0] is None]; fora = np.array(fora)
    e2 = np.linalg.norm(base[fora] - E, axis=1); lb2 = lb.mean(0); fora = fora[(e2 > .017) & ~((np.abs(base[fora, 0]) < .03) & (np.abs(base[fora, 2] - lb2[2]) < .012))]
    ear = (base[fora, 0] > .070) & (np.abs(base[fora, 2] - E[2] + .02) < .035) & (base[fora, 1] > -.075 + dy); fora = fora[~ear]
    sel = [fora[0]]; dm = np.linalg.norm(base[fora] - base[sel[0]], axis=1)
    for _ in range(420): k = dm.argmax(); sel.append(fora[k]); dm = np.minimum(dm, np.linalg.norm(base[fora] - base[fora[k]], axis=1))
    S = base[sel]
    bg = BVHTree.FromPolygons([tuple(p) for p in g(H)], HF)
    for lam in (3e-3, 1e-3, 5e-4):
        W = f(S); D = []; ok = []
        for w in W:
            q, no, _, d = bg.find_nearest(Vector(w)); D.append(np.array(q)); ok.append(d < .03)
        D = np.array(D); ok = np.array(ok); A, B = S[ok], D[ok]; B = np.where(np.abs(A[:, :1]) < 6e-4, B * [0, 1, 1], B)
        lat = A[:, 0] > 6e-4; A2, B2 = np.r_[A, A[lat] * [-1, 1, 1]], np.r_[B, B[lat] * [-1, 1, 1]]
        n = len(X) + len(T); f = RBF(np.r_[X, T, A2], np.r_[g(Y), T, B2], np.r_[np.full(n, 2e-4), np.full(len(A2), lam)])
        print('registro residuo mm', round(float(np.mean([bg.find_nearest(Vector(w))[3] for w in f(S)])) * 1000, 2), len(A2))
    zt = 1.36 + dz
    def W(P):
        w = np.clip((P[:, 2] - zt) / .06, 0, 1); w = w * w * (3 - 2 * w) * (np.abs(P[:, 0]) < .26); o = P.copy(); m = w > 0
        if m.any(): o[m] = P[m] + (f(P[m]) - P[m]) * w[m][:, None] * mistura
        return o
    return W, g(CE), RE * esc
