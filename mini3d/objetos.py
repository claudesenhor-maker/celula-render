"""Objetos de cena feitos por codigo, ajustados ao personagem."""
import bpy, math, os, numpy as np, materiais as M
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree
AQUI = os.path.dirname(os.path.abspath(__file__))
def malha(nome, V, F, mat=None, liso=True, sub=0, uv=None):
    me = bpy.data.meshes.new(nome); me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(map(int, f)) for f in F]); me.update()
    if liso: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(nome, me); bpy.context.scene.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    if uv is not None:
        l = me.uv_layers.new(); ix = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', ix); l.data.foreach_set('uv', np.asarray(uv, np.float32)[ix].ravel())
    if sub: m = ob.modifiers.new('sub', 'SUBSURF'); m.levels = 1; m.render_levels = sub
    return ob
def aneis(R, fecha=True):
    """malha a partir de aneis (k,n,3) consecutivos"""
    k, n = len(R), len(R[0]); F = []
    for i in range(k - 1):
        for j in range(n if fecha else n - 1): F.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    return np.concatenate(R), F
def tubo(P, r, n=12, fecha=False, achat=1.):
    P = np.asarray(P, float); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; u = np.cross(T[0], [0, 0, 1.]); u = u if np.linalg.norm(u) > .1 else np.cross(T[0], [1., 0, 0]); R = []
    r = np.broadcast_to(r, len(P))
    for p, t, q in zip(P, T, r):
        u = u - t * (u @ t); u /= np.linalg.norm(u); v = np.cross(t, u); a = np.linspace(0, 2 * math.pi, n, endpoint=False); R.append(p + q * (np.cos(a)[:, None] * u + achat * np.sin(a)[:, None] * v))
    return aneis(R)

def oculos_natacao(p, cor=(.02, .16, .62), silicone=(.03, .28, .85), lente=(.72, .90, 1.), folga_fita=.004, larg=1.0, succao=True):
    """oculos moldados ao rosto: a borda de silicone segue a pele (raycast), sem atravessar"""
    O = p.L2['olho']; ex = abs(O[0]); Rr = p.raio_olho; bv = p.bvh(); partes = {}; n = 64
    a = np.linspace(0, 2 * math.pi, n, endpoint=False); ax, az = Rr * 1.62 * larg, Rr * 1.36 * larg
    cx = max(ex + Rr * .22, ax * 1.12); frente = None; col = {}
    mf = M.simples('oculos_armacao', cor, .22, coat=.8); ms = M.simples('oculos_silicone', silicone, .38, sss=.4, se=.004, coat=.2, sr=(.2, .5, 1.))
    ml = M.pelicula('oculos_lente', 1.45, .015, lente, 1.2)
    base = []
    for sx in (1, -1):
        ca, sa = np.cos(a), np.sin(a); ex_ = np.sign(ca) * np.abs(ca) ** .86; ez_ = np.sign(sa) * np.abs(sa) ** .90
        X = cx + ax * ex_; Z = O[2] + az * ez_ * (1 + .08 * ca) + .04 * Rr
        Y = []
        for x, z in zip(X, Z):
            h = bv.ray_cast(Vector((sx * x, O[1] - .2, z)), Vector((0, 1, 0))); Y.append(h[0].y if h[0] else np.nan)
        Y = np.array(Y); ok = ~np.isnan(Y); Y = np.interp(np.arange(n), np.where(ok)[0], Y[ok], period=n)
        for _ in range(3): Y = np.minimum(Y, (np.roll(Y, 1) + Y + np.roll(Y, -1)) / 3)
        yf = O[1] - Rr * 1.42; tilt = lambda x: yf + (x - ex) * .34 * (x > ex) + (ex - x) * .06 * (x < ex)
        mk = lambda s, y: np.stack([sx * (cx + (X - cx) * s), y, O[2] + (Z - O[2]) * s], 1)
        yt = tilt(X); dentro = lambda q: Y * (1 - q) + yt * q
        g = [mk(.86, Y - .0006), mk(.97, Y - .0012), mk(1.07, Y - .0022 - .02 * Rr), mk(1.10, dentro(.22) - .001), mk(1.05, dentro(.45)), mk(.98, dentro(.55)), mk(.90, dentro(.50)), mk(.86, dentro(.25))]
        V, F = aneis(g); partes[f'sil{sx}'] = malha(f'silicone{sx}', V, F, ms, sub=2)
        f = [mk(.93, dentro(.46)), mk(1.04, dentro(.46)), mk(1.09, dentro(.62)), mk(1.09, dentro(.86)), mk(1.05, dentro(1.0)), mk(.97, dentro(1.05)), mk(.90, dentro(1.02)), mk(.885, dentro(.93)), mk(.90, dentro(.6))]
        V, F = aneis(f); partes[f'arm{sx}'] = malha(f'armacao{sx}', V, F, mf, sub=2)
        l = [mk(s, dentro(.985) - Rr * .16 * (1 - s ** 2)) for s in (.90, .75, .55, .35, .15, .001)]; V, F = aneis(l); lo = malha(f'lente{sx}', V, F, ml, sub=1); lo.visible_shadow = False; partes[f'lente{sx}'] = lo
        col[sx] = (mk(1.06, dentro(.80)), X)
    # ponte
    y0 = tilt(np.array([cx - ax]))[0]; xi = cx - ax * .98; t = np.linspace(-1, 1, 21); h = bv.ray_cast(Vector((0, O[1] - .2, O[2] + .1 * Rr)), Vector((0, 1, 0)))[0].y - .003
    B = np.stack([t * xi * 1.10, np.minimum(y0 + Rr * .28 - Rr * .12 * (1 - t ** 2), h), np.full(21, O[2] + .22 * Rr) + Rr * .12 * (1 - t ** 2)], 1); V, F = tubo(B, Rr * (.17 + .06 * t ** 2), 14, achat=1.7); partes['ponte'] = malha('ponte', V, F, mf, sub=1)
    # fita ao redor da cabeca
    xo = cx + ax * 1.06; yo = float(col[1][0][0][1]); L = []; zc = O[2]; ears = p.base[p.g['ears']]; topo_or = ears[:, 2].max(); cen = np.array([0, p.L2['nuca'][1] * .5 + O[1] * .5 + .02])
    for th in np.linspace(0, 1, 90):
        an = math.pi * (th * 2 - .5)  # -90..270 graus em torno de Z a partir do lado +X
        L.append(an)
    ang0 = math.atan2(yo - cen[1], xo); an = np.linspace(ang0, math.pi - ang0, 90); P = []
    for q in an:
        d = np.array([math.cos(q), math.sin(q)]); f = (q - ang0) / (math.pi - 2 * ang0); z = zc + (topo_or + .012 - zc) * math.sin(math.pi * min(max(f, 0), 1)) ** .7
        h = bv.ray_cast(Vector((cen[0] + d[0] * .5, cen[1] + d[1] * .5, z)), Vector((-d[0], -d[1], 0)), 1.)
        r = (Vector((h[0].x - cen[0], h[0].y - cen[1])).length if h[0] else .1) + folga_fita; P.append((r, z))
    P = np.array(P); r = P[:, 0]; r[0] = r[-1] = math.hypot(xo, yo - cen[1])
    for _ in range(6): r[1:-1] = np.maximum(r[1:-1], (r[:-2] + r[2:]) / 2 * .999); r[1:-1] = .5 * r[1:-1] + .25 * (r[:-2] + r[2:])
    C = np.stack([cen[0] + r * np.cos(an), cen[1] + r * np.sin(an), P[:, 1]], 1); w = Rr * .40; rd = np.stack([np.cos(an), np.sin(an), 0 * an], 1); up = np.array([0, 0, 1.]); esp = .0011
    V, F = aneis([C + up * w * u + rd * esp * v for u, v in ((-1, -1), (-1, 1), (-.33, 1.6), (.33, 1.6), (1, 1), (1, -1), (0, -1), (-1, -1))], False); partes['fita'] = malha('fita', V, F, ms, sub=1)
    for o in partes.values(): p.prende(o, 'head')
    p.oc = dict(partes=partes, cx=cx, ax=ax, az=az, yf=O[1] - Rr * 1.42, Rr=Rr)
    if succao:
        # chave de forma: pele sugada para dentro da copa
        P_ = p.base; k = p.corpo.shape_key_add(name='succao', from_mix=False); k.slider_max = 2
        d = np.zeros_like(P_)
        for sx in (1, -1):
            q = np.sqrt(((sx * P_[:, 0] - cx) / (ax * .98)) ** 2 + ((P_[:, 2] - O[2]) / (az * .98)) ** 2); w = np.where((P_[:, 1] < O[1] + Rr * 1.2) & (sx * P_[:, 0] > 0), np.clip(1 - q ** 2, 0, 1) ** .55, 0)
            d[:, 1] -= w * Rr * .55; oc = p.L2['olho'] * [sx, 1, 1]
        k.data.foreach_set('co', (P_ + d).astype(np.float32).ravel()); k.value = 0
        at = p.corpo.data.attributes.new('marca', 'FLOAT', 'POINT'); m = np.zeros(len(P_))
        for sx in (1, -1):
            q = np.sqrt(((sx * P_[:, 0] - cx) / ax) ** 2 + ((P_[:, 2] - O[2]) / az) ** 2); m = np.maximum(m, np.where(P_[:, 1] < O[1] + Rr * 1.5, 1 - M_ss(.75, 1.25, q), 0))
        at.data.foreach_set('value', m.astype(np.float32))
    return p.oc
def M_ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def pacote(nome='pacote', w=.17, h=.25, inflado=1., tex=None, nu=120, nv=170, sem=3):
    """pacote de batata: almofada de filme metalizado com selos prensados e pregas"""
    u = np.linspace(-1, 1, nu); v = np.linspace(-1, 1, nv); U, Vv = np.meshgrid(u, v); selo = .085; rng = np.random.default_rng(sem)
    vi = np.clip(np.abs(Vv) / (1 - selo), 0, 1); perfil = (1 - np.abs(U) ** (2.6 + 1.2 * inflado)) ** .62 * (1 - vi ** (2.6 + inflado)) ** .60
    T = w * (.13 + .21 * inflado); enc = 1 - .10 * inflado * (1 - vi ** 2)
    ps = 0
    for k in range(9):
        c = rng.uniform(-.95, .95); s = rng.uniform(.03, .07); lado = 1 if k % 2 else -1; ps = ps + rng.uniform(.5, 1) * np.exp(-((U - c - .25 * c * (1 - Vv * lado)) / s) ** 2) * np.clip((Vv * lado - .25) / .65, 0, 1) ** 1.3
    pr = np.zeros_like(U)
    for k in range(10):
        a = rng.uniform(0, math.pi); fr = rng.uniform(1.5, 4.); pr += np.sin((U * math.cos(a) + Vv * 1.4 * math.sin(a)) * fr * 2 + rng.uniform(0, 6)) / fr
    m = (vi < 1)
    out = []; uvs = []
    for s in (-1, 1):
        t = perfil * T; t = t - ps * T * .13 * (vi < 1) * perfil ** .4 * (1.15 - .3 * inflado) + pr * T * .035 * (1.3 - .8 * inflado) * perfil
        crimp = np.where(vi >= 1, .0011 * np.sin(np.abs(Vv) * 1 / selo * 2 * math.pi * 5), 0)
        Y = s * np.maximum(t, 0) + crimp + s * .0002; X = U * w / 2 * enc * (1 + .025 * (vi >= 1) * inflado); Zz = Vv * h / 2 * (1 - .035 * inflado * (1 - np.abs(U) ** 2) * np.sign(np.abs(Vv) - .5))
        Zz = Zz + np.where(np.abs(Vv) == 1, .0016 * np.abs((U * 40) % 2 - 1) * np.sign(Vv), 0); Y = Y + .012 * h * np.sin(U * 2.2 + Vv) * (vi >= 1) * (.6)
        out.append(np.stack([X, Y, Zz], -1).reshape(-1, 3)); uvs.append(np.stack([(U + 1) / 2 if s < 0 else 1 - (U + 1) / 2, (Vv + 1) / 2], -1).reshape(-1, 2))
    F = []; I = lambda i, j, q: q * nu * nv + i * nu + j
    for q in (0, 1):
        for i in range(nv - 1):
            for j in range(nu - 1): f = (I(i, j, q), I(i, j + 1, q), I(i + 1, j + 1, q), I(i + 1, j, q)); F.append(f if q == 0 else f[::-1])
    n = M.N(nome + '_mat'); uv = n.n('TexCoord').outputs['UV']; c = n.img(tex or os.path.join(AQUI, 'arte/pacote.png'), vet=uv).outputs[0]; am = n.bump(n.ruido(55., 3., .5, n.obj()), .12, .004)
    mat = n.fim(n.princ(cor=c, rug=.27, metal=.42, nor=am, spec=.6, coat=.35, crug=.12))
    ob = malha(nome, np.concatenate(out), F, mat, uv=np.concatenate(uvs)); w_ = ob.modifiers.new('w', 'WELD'); w_.merge_threshold = .0005
    ob['w'], ob['h'], ob['T'] = w, h, T; return ob
def batata(nome, r=.028, sem=0, mat=None):
    rng = np.random.default_rng(sem); n = 26; k = 48; V = [(0, 0, 0)]; a = np.linspace(0, 2 * math.pi, k, endpoint=False); f1, f2 = rng.uniform(0, 6, 2)
    def z(x, y): return r * (.34 * ((x / r) ** 2 - (y / r) ** 2) + .05 * np.sin(5 * x / r + f1) * np.cos(4 * y / r + f2))
    R = []
    for i in range(1, n + 1):
        q = r * i / n * (1 + .06 * np.sin(3 * a + f1) + .03 * np.sin(7 * a + f2)); x, y = q * np.cos(a) * 1.18, q * np.sin(a); R.append(np.stack([x, y, z(x, y)], 1))
    V, F = aneis(R); V = np.concatenate([V, [[0, 0, z(0, 0)]]]); c = len(V) - 1; F += [(c, j, (j + 1) % k) for j in range(k)]
    ob = malha(nome, V, F, mat or mat_batata()); s = ob.modifiers.new('e', 'SOLIDIFY'); s.thickness = .0012; return ob
def mat_batata():
    if 'batata' in bpy.data.materials: return bpy.data.materials['batata']
    n = M.N('batata'); o = n.obj(); x = n.n('SeparateXYZ', {0: o}); rr = n.mat('SQRT', n.mat('ADD', n.mat('MULTIPLY', x.outputs[0], x.outputs[0]), n.mat('MULTIPLY', x.outputs[1], x.outputs[1])))
    c = n.rampa(n.mat('DIVIDE', rr, .034), (.0, (.86, .55, .13)), (.72, (.84, .50, .10)), (.95, (.60, .26, .04))); c = n.mix(n.rampa(n.ruido(160., 4., .6, o), (.52, 0), (.72, .7)), c, (.62, .28, .05))
    b = n.n('TexVoronoi', {'Vector': o, 'Scale': 210.}).outputs[0]
    return n.fim(n.princ(cor=c, rug=.42, sss=.3, sr=(1, .6, .2), se=.004, nor=n.bump(n.mat('ADD', b, n.ruido(400., 3., .6, o)), .5, .0008), spec=.5))
