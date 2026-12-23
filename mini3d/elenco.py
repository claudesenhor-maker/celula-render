import os, numpy as np, math
from mathutils import Vector
import materiais as M
from personagem import Personagem, MH, ss, fios

A_EST = dict(repouso=dict(), registro=dict(), mao=1.22, pe=1.18, pernas=.80, tronco=.88)

def nico():
    """Direcao A: jovem estilizado"""
    p = Personagem('nico', dict(gender=.9, age=.5, muscle=.45, weight=.5, proportions=.6, height=.45, race=dict(asian=.1, caucasian=.7, african=.2)),
        {'head-round': .5, 'head-fat-incr': .25, '*-eye-height2-incr': .5, 'nose-point-up': .35, 'nose-hump-decr': .5, 'nose-width1-decr': .3, 'mouth-lowerlip-volume-incr': .2, 'chin-width-decr': .2}, A_EST,
        dict(textura=f'{MH}/skins/young_caucasian_male/young_lightskinned_male_diffuse.png', cor=(.60, .30, .185), mistura=.22, forca_rubor=.42, poro=.10, rug=.42, sss=.45, escala=.016),
        dict(cor=(.23, .095, .03), borda=(.03, .012, .006), centro=(.45, .22, .06), iris=35., pupila=16., irrita=.15), cilios='eyelashes01')
    return p

def bruno():
    """Direcao B: adulto semirrealista"""
    p = Personagem('bruno', dict(gender=1., age=.52, muscle=.58, weight=.46, proportions=.75, height=.55, race=dict(asian=.05, caucasian=.8, african=.15)),
        {'head-rectangular': .25, 'chin-prominent-incr': .1}, None,
        dict(textura=f'{MH}/skins/young_caucasian_male/young_lightskinned_male_diffuse.png', cor=(.5, .27, .18), mistura=.92, forca_rubor=.22, poro=.42, rug=.46, sss=.30, escala=.009, forca_labio=.2, satur=.95),
        dict(cor=(.16, .075, .03), borda=(.02, .01, .006), centro=(.30, .16, .06), iris=24., pupila=8., irrita=.3), cilios='eyelashes03')
    return p

def olho_ref(p): return p.L2['olho'], abs(p.L2['olho'][0]), np.linalg.norm(p.L2['queixo'] - p.L2['olho'])

def sobrancelha(p, mat, n=900, comp=.30, esp=.055, alt=.30, raio=.00011, arco=.07):
    """fios presos a superficie: acompanham as unidades faciais (atualiza a cada quadro)"""
    O, ex, h = olho_ref(p); R = p.raio_olho; p.sobr = []
    P = p.base
    def cen(x):  # altura da sobrancelha em funcao de x (0=interno..1=externo)
        return O[2] + R * 1.0 + alt * h * .35 + arco * h * np.sin(np.pi * np.clip(x * .85, 0, 1)) - .02 * h * x
    x0, x1 = ex - R * 1.0, ex + R * 1.55
    for sx in (1, -1):
        def m(Q):
            t = (sx * Q[:, 0] - x0) / (x1 - x0); return (t > -.25) & (t < 1.25) & (np.abs(Q[:, 2] - cen(t)) < esp * h * 3.5) & (Q[:, 1] < O[1] + .02)
        rng = np.random.default_rng(3); r, nn, ti, bar = p.raiz(m, n * 14, rng)
        t = (sx * r[:, 0] - x0) / (x1 - x0); d = np.abs(r[:, 2] - cen(t)) / (esp * h * (1.0 - .62 * np.clip(t, 0, 1) ** 1.6)); ok = (t > 0) & (t < 1) & (d < 1) & (rng.random(len(t)) < 1.25 - d)
        i = np.where(ok)[0][:n]; p.sobr.append((sx, ti[i], bar[i], t[i], (r[i, 2] - cen(t[i])) / (esp * h), rng.random((len(i), 3))))
    p.sobr_h = h; p.sobr_mat = mat; p.sobr_raio = raio; p.sobr_ob = [None, None]; atualiza_sobr(p)

def malha_avaliada(p):
    """posicoes do corpo base (sem subdiv) deformadas: chaves + esqueleto"""
    import bpy
    sub = p.corpo.modifiers['sub']; a = sub.show_viewport; sub.show_viewport = False; dg = bpy.context.evaluated_depsgraph_get(); ev = p.corpo.evaluated_get(dg); me = ev.to_mesh()
    c = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', c); ev.to_mesh_clear(); sub.show_viewport = a; return c.reshape(-1, 3).astype(float)

def atualiza_sobr(p):
    V = malha_avaliada(p); h = p.sobr_h
    X = np.array((p.rig.matrix_world @ p.pb('head').matrix @ p.rig.data.bones['head'].matrix_local.inverted()).to_3x3())
    for k, (sx, ti, bar, t, v, rd) in enumerate(p.sobr):
        a, b, c = V[ti[:, 0]], V[ti[:, 1]], V[ti[:, 2]]; r = a * bar[:, :1] + b * bar[:, 1:2] + c * bar[:, 2:]; nn = np.cross(b - a, c - a); nn /= np.linalg.norm(nn, axis=1)[:, None]
        up = np.stack([sx * (.25 + .9 * t), 0 * t, 1.05 - 1.35 * t - .5 * v], 1) @ X.T; up += (rd - .5) * .35; up -= nn * (up * nn).sum(1)[:, None]; up /= np.linalg.norm(up, axis=1)[:, None]
        L = h * (.13 + .06 * rd[:, 0])[:, None]; s = np.linspace(0, 1, 6)[None, :, None]
        F = r[:, None] - nn[:, None] * .0003 + up[:, None] * L[:, None] * s + nn[:, None] * L[:, None] * (.22 * s - .20 * s ** 2) + np.array([0, 0, -1.]) @ X.T * L[:, None] * .12 * s ** 2
        p.sobr_ob[k] = fios(f'{p.nome}_sobr{k}', F, p.sobr_raio, .3, p.sobr_mat, np.random.default_rng(1), p.sobr_ob[k])

def mascara_couro(p, testa=.50, costeleta=.0):
    """couro cabeludo: acima de uma linha testa->orelha->nuca"""
    O, ex, h = olho_ref(p); g = p.g['ears']; e = p.base[g]; er = e[e[:, 0] > 0]; oz, oy = er[:, 2].max(), er[:, 1].min(); ob = er[:, 2].min(); oyb = er[:, 1].max()
    S = set(g.tolist())
    def m(P):
        y = P[:, 1]; yf = O[1]; u = np.clip((y - yf) / (oy - yf), 0, 1)
        lin = O[2] + testa * h * 1.55 - (testa * h * 1.55 - (oz - O[2]) * .7) * ss(.45, 1., u) + .10 * h * np.exp(-((np.abs(P[:, 0]) - ex * 1.5) / (ex * .5)) ** 2) * (u < .5)
        tras = ss(oyb - .004, oyb + .015, y); lin = lin * (1 - tras) + (ob - .10 * h) * tras
        a = P[:, 2] > lin
        a[g[g < len(a)]] = False if len(a) == len(p.base) else a[g[g < len(a)]]; return a
    return m

def cabelo_curto(p, mat, comp=.055, dirf=None, n=42000, raio=.00006, sem=2, topete=1., tufo=.62, nt=300, arrep=.004, lado=.5, testa=.50, flutua=0.):
    """corte masculino texturizado: topo volumoso para o lado, laterais curtas"""
    O, ex, h = olho_ref(p); m = mascara_couro(p, testa); r, nn, _, _ = p.raiz(m, 14000); bv = p.bvh(); c = p.base[p.g['scalp']]; topo = c[:, 2].max(); meio = c[:, 1].mean()
    def fn(R, Nn, rng, seg):
        k = len(R); alt = np.clip((R[:, 2] - O[2]) / (topo - O[2]), 0, 1); vol = ss(.35, .85, alt); L = comp * (.28 + .95 * vol) * (.8 + .4 * rng.random(k)); G = np.zeros((k, seg, 3)); G[:, 0] = R - Nn * .0008
        fr = np.clip((meio - R[:, 1]) / (meio - O[1]), -1, 1); lado_ = np.sign(R[:, 0] + ex * .5) * 1.
        comb = np.stack([lado * (1. * vol) + (1 - vol) * lado_ * .10, .25 - .9 * np.clip(fr, 0, 1) * vol * topete + .35 * (1 - vol), -.25 - .9 * (1 - vol)], 1)
        comb += rng.normal(0, .22, (k, 3)); d = Nn * (.55 + .75 * vol)[:, None] + comb * .55; d /= np.linalg.norm(d, axis=1)[:, None]
        cv = rng.normal(0, .10, (k, 3)); st = L / (seg - 1)
        for j in range(1, seg):
            u = j / (seg - 1); g = comb * (.5 + .9 * u) + np.array([0, 0, -1.]) * (.55 * u) * (1 - flutua) + cv + np.array([0, .1, .9]) * flutua * u
            d = d + g * .33; d /= np.linalg.norm(d, axis=1)[:, None]; q = G[:, j - 1] + d * st[:, None]
            for i in range(k):
                lo, no, _, dist = bv.find_nearest(q[i]); lim = (.0035 + .007 * u * vol[i]) * (h / .11)
                s = (Vector(q[i]) - lo).dot(no)
                if s < lim: q[i] = np.array(Vector(q[i]) + no * (lim - s))
            G[:, j] = q
        return G
    return p.cabeleira(p.nome + '_cabelo', r, nn, fn, mat, n=n, raio=raio, tufo=tufo, sem=sem, nt=nt, arrep=arrep)
