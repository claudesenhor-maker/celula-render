"""Personagem original do MINI em 3D: malha continua com esqueleto, 5 dedos, 52 unidades faciais.
Base: MPFB2 (codigo GPL, usado como ferramenta; malhas/alvos CC0). A funcao `deforma` leva o corpo realista
para as proporcoes estilizadas SEM perder esqueleto, pesos nem expressoes."""
import bpy, os, math, numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.faceservice import FaceService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
import materiais as M, registro

MH = os.environ.get('MINI3D_MH', '/home/orq-servico/mini-3d/mh')

def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def coords(me, sk=None):
    src = sk.data if sk else me.vertices
    c = np.empty(len(src) * 3, np.float64); src.foreach_get('co', c.astype(np.float32) if False else (c32 := np.empty(len(src) * 3, np.float32)))
    return c32.reshape(-1, 3).astype(np.float64)

def congela(ob, manter):
    """Aplica as chaves de forma do modelo e devolve (base, {unidade: delta})."""
    me = ob.data
    if not me.shape_keys: return coords(me), {}
    kb = me.shape_keys.key_blocks; b = coords(me, kb[0]); tot = b.copy(); un = {}
    for k in kb[1:]:
        c = coords(me, k) - b
        if k.name in manter: un[k.name] = c
        elif abs(k.value) > 1e-5: tot += c * k.value
    ob.shape_key_clear(); return tot, un

def grava(ob, base, un):
    me = ob.data; me.vertices.foreach_set('co', base.astype(np.float32).ravel()); me.update()
    if un:
        ob.shape_key_add(name='Basis', from_mix=False)
        for n, d in un.items():
            if np.abs(d).max() < 1e-5: continue
            k = ob.shape_key_add(name=n, from_mix=False); k.value = 0; k.slider_min = -1; k.slider_max = 2
            k.data.foreach_set('co', (base + d).astype(np.float32).ravel())

class Deforma:
    """Campo suave de deformacao (estilizacao). p em metros, pose de descanso."""
    def __init__(s, L, c, reg=None): s.L, s.c, s.reg = L, c, reg
    def __call__(s, P):
        L, c = s.L, s.c; P = np.array(P, np.float64); Q = P.copy()
        if not c: return Q
        Q = s.reg(Q)
        # maos e pes maiores
        for sx in (1, -1):
            for o, dr, k in ((L['punho'], L['dir_mao'], c['mao']), (L['tornozelo'], np.array([0, -.75, -.65]), c['pe'])):
                O = o * [sx, 1, 1]; D = dr * [sx, 1, 1]; d = P - O
                w = ss(-.03, .05, d @ D) * (1 - ss(.16, .30, np.linalg.norm(d, axis=1)))
                w = w * (np.sign(P[:, 0]) == sx); Q += d * ((k - 1) * w)[:, None]
        # corpo mais curto: pernas e tronco (so' desloca a altura)
        zh = L['quadril'][2]; zt = L['nuca'][2]
        z = Q[:, 2].copy(); kp, kt = c['pernas'], c['tronco']
        nz = np.where(z < zh, z * kp, zh * kp + (np.minimum(z, zt) - zh) * kt + np.maximum(z - zt, 0))
        # abaixo do pescoco o encurtamento dos bracos deve ser rigido na mao: usa a altura do punho
        m = (np.abs(P[:, 0]) > L['punho'][0] - .06) & (P[:, 2] > zh - .15)
        zw = L['punho'][2]; nzw = zh * kp + (zw - zh) * kt if zw > zh else zw * kp
        nz = np.where(m, nzw + (z - zw), nz)
        Q[:, 2] = nz; return Q

class Personagem:
    def __init__(s, nome, macro, alvos, estilo, pele, olhos, roupas=(), cabelo=None, cilios='eyelashes01', subdiv=2):
        s.nome = nome; s.estilo = estilo
        m = TargetService.get_default_macro_info_dict(); m.update(macro)
        b = HumanService.create_human(macro_detail_dict=m); b.name = nome
        for t, v in alvos.items():
            for tt in ((t,) if not t.startswith('*') else ('l' + t[1:], 'r' + t[1:])):
                p = TargetService.target_full_path(tt)
                if not p: print('ALVO?', tt); continue
                TargetService.load_target(b, p, weight=v)
        FaceService.load_targets(b, load_microsoft_visemes=False, load_arkit_faceunits=True)
        rig = HumanService.add_builtin_rig(b, 'default'); s.rig = rig; s.corpo = b
        peca = lambda f, tipo: HumanService.add_mhclo_asset(os.path.join(MH, f), b, asset_type=tipo, subdiv_levels=0, material_type='NONE')
        s.dentes = peca('teeth/teeth_base/teeth_base.mhclo', 'Teeth'); s.lingua = peca('tongue/tongue01/tongue01.mhclo', 'Tongue')
        s.cilios = peca(f'eyelashes/{cilios}/{cilios}.mhclo', 'Eyelashes')
        s.roupas = {}
        for n, f in roupas: s.roupas[n] = peca(f, 'Clothes')
        FaceService.interpolate_targets(b)
        un = {k.name for k in b.data.shape_keys.key_blocks if k.name[:3] in ('bro', 'che', 'eye', 'jaw', 'mou', 'nos', 'ton')}
        base, du = congela(b, un); s.repouso = estilo.get('repouso', {}) if estilo else {}
        for k, d in du.items():
            n_ = k.replace('Left', '').replace('Right', ''); base = base + d * s.repouso.get(n_, 0)
        gi = {g.index: g.name for g in b.vertex_groups}; s.g = {}
        for v in b.data.vertices:
            for e in v.groups:
                if e.weight > .01: s.g.setdefault(gi[e.group], []).append(v.index)
        s.g = {k: np.array(v) for k, v in s.g.items()}
        B = {x.name: (np.array(x.head_local), np.array(x.tail_local)) for x in rig.data.bones}
        corpo_ix = s.g['body']; cb = base[corpo_ix]; meio = np.abs(cb[:, 0]) < .012
        olho = base[s.g['helper-l-eye']]; oc = (olho.min(0) + olho.max(0)) / 2
        f = cb[meio & (cb[:, 2] > oc[2] - .07) & (cb[:, 2] < oc[2] - .01)]; nariz = f[f[:, 1].argmin()]
        lab = base[s.g['lips']].mean(0)
        f = cb[meio & (cb[:, 2] < lab[2] - .01) & (cb[:, 2] > lab[2] - .07) & (cb[:, 1] < lab[1] + .03)]; queixo = f[f[:, 2].argmin()]
        dm = B['finger3-1.L'][0] - B['wrist.L'][0]; dm = dm / np.linalg.norm(dm)
        s.L = dict(olho=oc, nariz=nariz + [0, .012, 0], boca=lab, queixo=queixo, nuca=np.array([0, B['neck03'][0][1] + .01, queixo[2] - .005]),
                   punho=B['wrist.L'][0], dir_mao=dm, tornozelo=B['foot.L'][0], quadril=B['upperleg01.L'][0])
        reg = None
        if estilo:
            ci = set(corpo_ix.tolist()); fc = [p.vertices[:] for p in b.data.polygons if all(i in ci for i in p.vertices)]
            inv = -np.ones(len(base), int); inv[corpo_ix] = np.arange(len(corpo_ix)); fc = [tuple(inv[i] for i in f) for f in fc]
            reg, s.oc_reg, s.re_reg = registro.cabeca(cb, fc, s.L, labio_ix=inv[s.g['lips']], **estilo.get('registro', {}))
        W = Deforma(s.L, estilo, reg); s.W = W
        for ob in [b, s.dentes, s.lingua, s.cilios, *s.roupas.values()]:
            if ob is b: bb, dd = base, du
            else:
                bb, dd = congela(ob, un)
                for k, d in dd.items(): bb = bb + d * s.repouso.get(k.replace('Left', '').replace('Right', ''), 0)
            nb = W(bb); dn = {}
            for k, d in dd.items():
                m = np.abs(d).max(1) > 2e-6; e = np.zeros_like(nb)
                if m.any(): e[m] = W((bb + d)[m]) - nb[m]
                dn[k] = e
            grava(ob, nb, dn)
            if ob is b: s.base = nb
        # esqueleto acompanha
        vl = bpy.context.view_layer; vl.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
        for e in rig.data.edit_bones: e.use_connect = False
        for e in rig.data.edit_bones:
            r = e.roll; h, t = W(np.array([B[e.name][0], B[e.name][1]])); e.head = h; e.tail = t; e.roll = r
        bpy.ops.object.mode_set(mode='OBJECT')
        s.L2 = {k: W(v[None])[0] for k, v in s.L.items() if k != 'dir_mao'}
        rig.hide_render = True
        # some com os ajudantes: apaga da malha final o que nao e' corpo
        o2 = W(olho); s.raio_olho = float((o2[:, 2].max() - o2[:, 2].min()) / 2); s.centro_olho = (o2.min(0) + o2.max(0)) / 2
        if estilo: s.raio_olho = s.re_reg; s.centro_olho = s.oc_reg + [0, 0, W(np.array([[0, 0., 1.75]]))[0, 2] - reg(np.array([[0, 0., 1.75]]))[0, 2]]; s.L2['olho'] = s.centro_olho
        s.olhos = [M.olho(f'{nome}_olho_{"L" if sx > 0 else "R"}', s.centro_olho * [sx, 1, 1], s.raio_olho, olhos) for sx in (1, -1)]
        for o in s.olhos: s.prende(o, 'head')
        s._limpa(b); s.pinta(b, pele)
        for ob in (b, s.dentes, s.lingua, *s.roupas.values()):
            for md in list(ob.modifiers):
                if md.type in ('SUBSURF', 'MASK'): ob.modifiers.remove(md)
            if ob is b:
                cs = ob.modifiers.new('corr', 'CORRECTIVE_SMOOTH'); cs.iterations = 4; cs.factor = .5; cs.smooth_type = 'LENGTH_WEIGHTED'
            if ob is b:
                P_ = s.base; g_ = b.vertex_groups.new(name='palpebra')
                for q in s.olhos:
                    r_ = np.linalg.norm(P_ - np.array(q.location), axis=1); g_.add([int(i) for i in np.where((r_ < 1.55 * s.raio_olho) & (r_ > .985 * s.raio_olho) & (P_[:, 1] < q.location[1]))[0]], 1., 'REPLACE')
                    sw = b.modifiers.new('lid', 'SHRINKWRAP'); sw.target = q; sw.wrap_mode = 'OUTSIDE'; sw.offset = s.raio_olho * .035; sw.vertex_group = 'palpebra'
            d = ob.modifiers.new('sub', 'SUBSURF'); d.levels = 1; d.render_levels = subdiv
            for p in ob.data.polygons: p.use_smooth = True
        s.dentes.data.materials.clear(); s.dentes.data.materials.append(M.dentes(os.path.join(MH, 'teeth/teeth_base/teeth.png')))
        s.lingua.data.materials.clear(); s.lingua.data.materials.append(M.lingua(os.path.join(MH, 'tongue/tongue01/tongue01_diffuse.png')))
        s.cilios.data.materials.clear(); s.cilios.data.materials.append(M.cilios(os.path.join(MH, f'eyelashes/{cilios}/{cilios}.png')))
        s.unidades = un; s.fios = []

    def _limpa(s, b):
        import bmesh
        fica = set(s.g['body'].tolist()); bm = bmesh.new(); bm.from_mesh(b.data)
        idl = bm.verts.layers.int.new('orig')
        bm.verts.ensure_lookup_table()
        for v in bm.verts: v[idl] = v.index
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in fica], context='VERTS'); bm.to_mesh(b.data); bm.free()
        o = np.empty(len(b.data.vertices), np.int32); b.data.attributes['orig'].data.foreach_get('value', o)
        inv = -np.ones(o.max() + 1, int); inv[o] = np.arange(len(o)); s.orig = o
        s.g = {k: inv[v[v < len(inv)]] for k, v in s.g.items()}; s.g = {k: v[v >= 0] for k, v in s.g.items() if len(v)}
        s.base = s.base[o]

    def pinta(s, b, pele):
        """Atributo de cor: R=rubor, G=labios, B=unhas, usado pelo material de pele."""
        P = s.base; L = s.L2; a = np.zeros((len(P), 4), np.float32); a[:, 3] = 1; hs = np.linalg.norm(L['queixo'] - L['olho'])
        for sx in (1, -1):
            c = np.array([sx * abs(L['olho'][0]) * 1.45, L['boca'][1] + .02, L['olho'][2] * .55 + L['boca'][2] * .45])
            a[:, 0] += np.exp(-(np.linalg.norm(P - c, axis=1) / (hs * .30)) ** 2)
        a[:, 0] += .8 * np.exp(-(np.linalg.norm(P - (L['nariz'] - [0, .008, 0]), axis=1) / (hs * .20)) ** 2)
        a[s.g['ears'], 0] = np.maximum(a[s.g['ears'], 0], .7)
        for k in s.g:
            if k.startswith('finger') and k.split('-')[-1][0] == '3' and k[6:7].isdigit(): a[s.g[k], 0] = np.maximum(a[s.g[k], 0], .5)
        a[s.g['lips'], 1] = 1; a[s.g['fingernails'], 2] = 1
        if 'toenails' in s.g: a[s.g['toenails'], 2] = 1
        # suaviza labios
        ed = np.array([e.vertices[:] for e in b.data.edges])
        for ch, n in ((1, 1), (0, 3)):
            for _ in range(n):
                acc = np.zeros(len(P)); ct = np.zeros(len(P)); np.add.at(acc, ed[:, 0], a[ed[:, 1], ch]); np.add.at(acc, ed[:, 1], a[ed[:, 0], ch])
                np.add.at(ct, ed[:, 0], 1); np.add.at(ct, ed[:, 1], 1); a[:, ch] = .5 * a[:, ch] + .5 * acc / np.maximum(ct, 1)
        at = b.data.color_attributes.new('pinta', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.clip(a, 0, 1).astype(np.float32).ravel())
        b.data.materials.clear(); b.data.materials.append(M.pele(s.nome + '_pele', **pele))
        b.data.polygons.foreach_set('material_index', np.zeros(len(b.data.polygons), np.int32))

    def prende(s, ob, osso):
        ob.parent = s.rig; ob.parent_type = 'BONE'; ob.parent_bone = osso
        bn = s.rig.data.bones[osso]; ob.matrix_parent_inverse = (bn.matrix_local @ Matrix.Translation((0, bn.length, 0))).inverted()

    # ---------- expressao e olhar
    def expressao(s, **u):
        for ob in (s.corpo, s.dentes, s.lingua, s.cilios):
            if not ob.data.shape_keys: continue
            for k in ob.data.shape_keys.key_blocks[1:]:
                n = k.name; base = n[:-4] if n.endswith('Left') else n[:-5] if n.endswith('Right') else n
                k.value = u.get(n, u.get(base, 0.0))
    def olhar(s, x=0., y=0., converge=0.):
        """x,y em graus: + = esquerda do personagem (+X), + = cima."""
        for o, sx in zip(s.olhos, (1, -1)):
            o.rotation_mode = 'XYZ'; o.rotation_euler = (math.radians(-y), 0, math.radians(x - sx * converge))
        lk = {}
        return dict(eyeLookOutLeft=max(x, 0) / 35, eyeLookInLeft=max(-x, 0) / 35, eyeLookInRight=max(x, 0) / 35, eyeLookOutRight=max(-x, 0) / 35,
                    eyeLookUp=max(y, 0) / 30, eyeLookDown=max(-y, 0) / 30)

    # ---------- pose (tudo em coordenadas do mundo)
    def zera(s):
        for p in s.rig.pose.bones: p.matrix_basis = Matrix()
        s.up()
    def up(s): bpy.context.view_layer.update()
    def pb(s, n): return s.rig.pose.bones[n]
    def pos(s, n, cauda=False): p = s.pb(n); return s.rig.matrix_world @ (p.tail if cauda else p.head)
    def gira(s, n, q, up=True):
        """aplica rotacao q (mundo) em torno da cabeca do osso"""
        p = s.pb(n); R = s.rig.matrix_world.to_quaternion(); q = R.inverted() @ q @ R
        T = Matrix.Translation(p.head); p.matrix = T @ q.to_matrix().to_4x4() @ T.inverted() @ p.matrix
        if up: s.up()
    def ang(s, n, x=0, y=0, z=0):
        for a, e in ((x, 'X'), (y, 'Y'), (z, 'Z')):
            if a: s.gira(n, Quaternion(Vector([e == 'X', e == 'Y', e == 'Z']), math.radians(a)))
    def aponta(s, n, de, para, alvo):
        """gira o osso n para que o vetor cabeca(de)->para aponte ao alvo"""
        a = (para - de).normalized(); b = (Vector(alvo) - de).normalized(); s.gira(n, a.rotation_difference(b))
    def braco(s, L, alvo, cotovelo, mao=None, palma=None, junta=('upperarm01', 'lowerarm01', 'wrist')):
        """IK de dois ossos; cotovelo = direcao para onde ele aponta. mao = direcao dos dedos, palma = normal da palma."""
        a, b, c = (f'{j}.{L}' for j in junta); alvo = Vector(alvo)
        A, B, C = s.pos(a), s.pos(b), s.pos(c); l1 = (B - A).length; l2 = (C - B).length
        d = alvo - A; D = min(d.length, (l1 + l2) * .998); u = d.normalized(); x = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
        h = math.sqrt(max(l1 * l1 - x * x, 0)); p = Vector(cotovelo); p = (p - u * p.dot(u)).normalized()
        s.aponta(a, A, B, A + u * x + p * h); s.aponta(b, s.pos(b), s.pos(c), A + u * D)
        if mao is not None: s.mao(L, mao, palma)
    def eixos_mao(s, L):
        w = s.pos(f'wrist.{L}'); f = (s.pos(f'finger3-1.{L}') - w).normalized(); k = s.pos(f'finger2-1.{L}') - s.pos(f'finger5-1.{L}')
        n = f.cross(k).normalized() * (1 if L == 'L' else -1); return f, n
    def mao(s, L, f, n):
        f = Vector(f).normalized(); n = Vector(n); n = (n - f * n.dot(f)).normalized(); f0, n0 = s.eixos_mao(L)
        m = lambda a, b: Matrix((a, b, a.cross(b))).transposed()
        q = (m(f, n) @ m(f0, n0).transposed()).to_quaternion()
        # torcao do antebraco: distribui metade para lowerarm02
        ax = (s.pos(f'wrist.{L}') - s.pos(f'lowerarm01.{L}')).normalized(); pr = Vector((q.x, q.y, q.z)).dot(ax)
        tw = 2 * math.atan2(pr, q.w); tw = (tw + math.pi) % (2 * math.pi) - math.pi
        s.gira(f'lowerarm01.{L}', Quaternion(ax, tw * .25)); s.gira(f'lowerarm02.{L}', Quaternion(ax, tw * .45))
        f0, n0 = s.eixos_mao(L); s.gira(f'wrist.{L}', (m(f, n) @ m(f0, n0).transposed()).to_quaternion())
    def dedos(s, L, curva, polegar=(0, 0, 0), abre=0.):
        """curva: 4 valores (indicador..minimo) ou tuplas (j1,j2,j3) em graus, na direcao da palma"""
        f, n = s.eixos_mao(L); eixo = f.cross(n).normalized()
        for i, c in enumerate(curva):
            c = c if isinstance(c, tuple) else (c, c * 1.1, c * .7)
            if abre:
                s.gira(f'finger{i + 2}-1.{L}', Quaternion(n, math.radians(abre * (i - 1.5) * (-1 if L == 'L' else 1))))
            for j, a in enumerate(c): s.gira(f'finger{i + 2}-{j + 1}.{L}', Quaternion(eixo, math.radians(a)))
        # polegar: (oposicao, dobra1, dobra2)
        o, d1, d2 = polegar
        if o: s.gira(f'finger1-1.{L}', Quaternion(f, math.radians(o * (1 if L == 'L' else -1))))
        t = (s.pos(f'finger1-3.{L}') - s.pos(f'finger1-1.{L}')).normalized(); ex = t.cross(n).normalized()
        for j, a in ((1, d1), (2, d1), (3, d2)):
            if a: s.gira(f'finger1-{j}.{L}', Quaternion(ex, math.radians(a)))
    def chaves(s, quadro):
        for p in s.rig.pose.bones:
            p.rotation_mode = 'QUATERNION'; p.keyframe_insert('rotation_quaternion', frame=quadro); p.keyframe_insert('location', frame=quadro)

    # ---------- roupa feita do proprio corpo
    def veste(s, nome, regiao, folga, material, espessura=.004, suaviza=6, costelas=None, subdiv=2):
        """regiao(P,N)->mascara por vertice. A roupa herda pesos do corpo; folga pode ser funcao."""
        import bmesh
        b = s.corpo; P = s.base; N = np.empty(len(P) * 3, np.float32); b.data.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
        m = regiao(P); ob = b.copy(); ob.data = b.data.copy(); ob.name = f'{s.nome}_{nome}'; bpy.context.scene.collection.objects.link(ob)
        ob.shape_key_clear() if ob.data.shape_keys else None
        f = folga(P) if callable(folga) else np.full(len(P), folga); Q = P + N * f[:, None]
        ed = np.array([e.vertices[:] for e in b.data.edges]); ed = ed[m[ed[:, 0]] & m[ed[:, 1]]]
        ct = np.zeros(len(P)); np.add.at(ct, ed[:, 0], 1); np.add.at(ct, ed[:, 1], 1)
        for _ in range(suaviza):
            acc = np.zeros_like(Q); np.add.at(acc, ed[:, 0], Q[ed[:, 1]]); np.add.at(acc, ed[:, 1], Q[ed[:, 0]])
            av = acc / np.maximum(ct, 1)[:, None]; Q = np.where((ct > 3)[:, None], .5 * Q + .5 * av, .75 * Q + .25 * np.where(ct[:, None] > 0, av, Q))
        d = ((Q - P) * N).sum(1); Q += N * np.maximum(f * .75 - d, 0)[:, None]
        ob.data.vertices.foreach_set('co', Q.astype(np.float32).ravel())
        bm = bmesh.new(); bm.from_mesh(ob.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not m[v.index]], context='VERTS')
        # so' a maior ilha
        bm.to_mesh(ob.data); bm.free(); ob.data.materials.clear(); ob.data.materials.append(material)
        for md in list(ob.modifiers):
            if md.type != 'ARMATURE': ob.modifiers.remove(md)
        cs = ob.modifiers.new('corr', 'CORRECTIVE_SMOOTH'); cs.iterations = 6; cs.smooth_type = 'LENGTH_WEIGHTED'
        so = ob.modifiers.new('esp', 'SOLIDIFY'); so.thickness = espessura; so.offset = 1; so.use_rim = True
        sb = ob.modifiers.new('sub', 'SUBSURF'); sb.levels = 1; sb.render_levels = subdiv
        s.roupas[nome] = ob; return ob

    # ---------- fios
    def cabeleira(s, nome, raizes, normais, fn, mat, n=30000, seg=9, raio=.00006, tufo=.6, sem=1, ponta=.25, arrep=.004, nt=260):
        """fn(raizes,normais,rng)->pontos guia (k,seg,3). Fios interpolam guias proximos + tufos."""
        rng = np.random.default_rng(sem); K = min(nt * 3, len(raizes)); ig = rng.choice(len(raizes), K, replace=False)
        G = fn(raizes[ig], normais[ig], rng, seg); ir = rng.integers(0, len(raizes), n); R = raizes[ir]
        d = ((R[:, None, :] - raizes[ig][None]) ** 2).sum(-1) if n * K < 4e7 else None
        if d is None:
            ix = np.empty((n, 3), int); dd = np.empty((n, 3))
            for a in range(0, n, 4000):
                q = ((R[a:a + 4000, None] - raizes[ig][None]) ** 2).sum(-1); i3 = np.argpartition(q, 3, 1)[:, :3]; ix[a:a + 4000] = i3; dd[a:a + 4000] = np.take_along_axis(q, i3, 1)
        else: ix = np.argpartition(d, 3, 1)[:, :3]; dd = np.take_along_axis(d, ix, 1)
        w = 1 / (dd + 1e-7); w /= w.sum(1, keepdims=True); off = G - G[:, :1]
        F = R[:, None] + (off[ix] * w[:, :, None, None]).sum(1)
        t = np.linspace(0, 1, seg)[None, :, None]; it = ix[np.arange(n), dd.argmin(1)]
        F = F + (G[it] - F) * (tufo * t ** 1.3) * (.6 + .4 * rng.random((n, 1, 1)))
        F += rng.normal(0, 1, (n, 1, 3)) * arrep * t ** 1.5 + np.cumsum(rng.normal(0, 1, (n, seg, 3)), 1) * arrep * .12
        corta = (1 - .35 * rng.random(n) ** 2)[:, None] * (seg - 1); k = np.linspace(0, 1, seg)[None] * corta
        i0 = np.floor(k).astype(int).clip(0, seg - 2); fr = (k - i0)[..., None]; r = np.arange(n)[:, None]
        F = F[r, i0] * (1 - fr) + F[r, i0 + 1] * fr
        ob = fios(nome, F, raio, ponta, mat, rng); s.prende(ob, 'head'); s.fios.append(ob); return ob
    def raiz(s, mascara, n, rng=None):
        """amostra pontos na superficie do corpo (malha base) onde mascara(P) e' verdade"""
        rng = rng or np.random.default_rng(7); me = s.corpo.data; me.calc_loop_triangles()
        T = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); T = T.reshape(-1, 3)
        P = s.base; m = mascara(P); T = T[m[T].all(1)] ; a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; cr = np.cross(b - a, c - a); ar = np.linalg.norm(cr, axis=1)
        i = rng.choice(len(T), n, p=ar / ar.sum()); u = rng.random((n, 2)); f = u.sum(1) > 1; u[f] = 1 - u[f]
        bar = np.stack([1 - u.sum(1), u[:, 0], u[:, 1]], 1); p = (P[T[i]] * bar[..., None]).sum(1); return p, cr[i] / ar[i][:, None], T[i], bar
    def bvh(s):
        me = s.corpo.data; return BVHTree.FromPolygons([tuple(p) for p in s.base], [p.vertices[:] for p in me.polygons])

def fios(nome, F, raio, ponta, mat, rng, ob=None):
    n, seg, _ = F.shape
    if ob is None:
        cu = bpy.data.hair_curves.new(nome); cu.add_curves([seg] * n); ob = bpy.data.objects.new(nome, cu); bpy.context.scene.collection.objects.link(ob)
        cu.materials.append(mat)
        t = np.linspace(0, 1, seg)[None]; r = raio * (1 - (1 - ponta) * t ** 2) * (.7 + .6 * rng.random((n, 1)))
        a = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT'); a.data.foreach_set('value', r.astype(np.float32).ravel())
    cu = ob.data; cu.attributes['position'].data.foreach_set('vector', F.astype(np.float32).ravel()); cu.update_tag(); return ob
