import bpy, os, math, numpy as np
CAM_VIS = {}
class N:
    """mini DSL de nos"""
    def __init__(s, nome, disp=False):
        s.m = bpy.data.materials.new(nome); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear()
        s.out = s.t.nodes.new('ShaderNodeOutputMaterial'); s.out.target = 'ALL'
        if disp: s.m.displacement_method = 'BOTH'
    def n(s, tipo, ent=None, **p):
        x = s.t.nodes.new('ShaderNode' + tipo)
        for k, v in p.items(): setattr(x, k, v)
        for k, v in (ent or {}).items(): s.lig(v, x.inputs[k])
        return x
    def lig(s, v, sk):
        if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, sk)
        elif isinstance(v, bpy.types.Node): s.t.links.new(v.outputs[0], sk)
        else:
            if sk.type == 'RGBA' and hasattr(v, '__len__') and len(v) == 3: v = (*v, 1)
            sk.default_value = v
    def mat(s, op, a, b=0., c=0., clamp=False): return s.n('Math', {0: a, 1: b, 2: c}, operation=op, use_clamp=clamp).outputs[0]
    def mix(s, f, a, b, modo='MIX'):
        x = s.n('Mix', data_type='RGBA', blend_type=modo); s.lig(f, x.inputs[0]); s.lig(a, x.inputs[6]); s.lig(b, x.inputs[7]); return x.outputs[2]
    def rampa(s, f, *ps, interp='LINEAR'):
        x = s.n('ValToRGB', {0: f}); e = x.color_ramp.elements; x.color_ramp.interpolation = interp
        while len(e) < len(ps): e.new(.5)
        for i, (p, c) in enumerate(sorted(ps, key=lambda q: q[0])):
            e[i].position = p; e[i].color = (*c, 1) if hasattr(c, '__len__') else (c, c, c, 1)
        return x.outputs[0]
    def ruido(s, esc, det=4., rug=.5, vet=None, dist=0.):
        e = {'Scale': esc, 'Detail': det, 'Roughness': rug, 'Distortion': dist}
        if vet is not None: e['Vector'] = vet
        return s.n('TexNoise', e).outputs[0]
    def obj(s): return s.n('TexCoord').outputs['Object']
    def img(s, f, nc=False, vet=None, caixa=False):
        im = bpy.data.images.load(f, check_existing=True)
        if nc: im.colorspace_settings.name = 'Non-Color'
        x = s.n('TexImage', {'Vector': vet} if vet is not None else None, image=im)
        if caixa: x.projection = 'BOX'; x.projection_blend = .25
        return x
    def bump(s, h, f=.3, d=.001, nrm=None):
        e = {'Height': h, 'Strength': f, 'Distance': d}
        if nrm is not None: e['Normal'] = nrm
        return s.n('Bump', e).outputs[0]
    def fim(s, sh, disp=None):
        s.lig(sh, s.out.inputs['Surface'])
        if disp is not None: s.lig(disp, s.out.inputs['Displacement'])
        return s.m
    def princ(s, **e):
        nm = dict(cor='Base Color', rug='Roughness', metal='Metallic', sss='Subsurface Weight', sr='Subsurface Radius', se='Subsurface Scale', spec='Specular IOR Level',
                  nor='Normal', coat='Coat Weight', crug='Coat Roughness', sheen='Sheen Weight', srug='Sheen Roughness', scor='Sheen Tint', trans='Transmission Weight', ior='IOR', alfa='Alpha', emi='Emission Color', ef='Emission Strength', aniso='Anisotropic')
        return s.n('BsdfPrincipled', {nm[k]: v for k, v in e.items()})

def pele(nome, textura=None, cor=(.8, .5, .38), mistura=1., rubor=(.75, .16, .11), forca_rubor=.35, labio=(.62, .2, .17), forca_labio=.5, poro=.25, rug=.45, sss=.35, escala=.012, satur=1.):
    n = N(nome); at = n.n('Attribute', attribute_name='pinta'); sp = n.n('SeparateColor', {0: at.outputs['Color']})
    c = cor
    if textura:
        tx = n.img(textura).outputs[0]; tx = n.n('HueSaturation', {'Saturation': satur, 'Color': tx}).outputs[0]; c = n.mix(mistura, cor, tx)
    o = n.obj(); mancha = n.ruido(38., 3., .6, o); c = n.mix(n.mat('MULTIPLY', n.rampa(mancha, (.35, 0), (.75, 1)), .14), c, rubor)
    c = n.mix(n.mat('MULTIPLY', sp.outputs[0], forca_rubor, clamp=True), c, rubor)
    c = n.mix(n.mat('MULTIPLY', sp.outputs[1], forca_labio), c, labio)
    c = n.mix(n.mat('MULTIPLY', sp.outputs[2], .45), c, (.9, .62, .55))
    p1 = n.n('TexVoronoi', {'Vector': o, 'Scale': 900.}, feature='F1').outputs[0]; p2 = n.ruido(420., 3., .6, o)
    h = n.mat('ADD', n.mat('MULTIPLY', p1, .6), p2); nor = n.bump(h, poro, .0006)
    r = n.mat('ADD', rug, n.mat('MULTIPLY', n.mat('SUBTRACT', n.ruido(60., 3., .6, o), .5), .22))
    r = n.mat('SUBTRACT', r, n.mat('MULTIPLY', sp.outputs[1], .14)); r = n.mat('SUBTRACT', r, n.mat('MULTIPLY', sp.outputs[2], .2))
    return n.fim(n.princ(cor=c, rug=r, sss=sss, sr=(1., .32, .16), se=escala, nor=nor, spec=.45, coat=.06, crug=.3))

def _perfil(R, ang, z0, prof, seg=96):
    pass

def olho(nome, c, R, cfg):
    """globo com iris concava + cornea separada (reflexo umido). Eixo do olhar = -Y."""
    ti = cfg.get('iris', 27.); tp = cfg.get('pupila', 11.); ti, tp = math.radians(ti), math.radians(tp); seg = 72
    def rev(prof):
        vs = []; fs = []
        for (r, y) in prof: vs += [(r * math.cos(a), y, r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
        for i in range(len(prof) - 1):
            for j in range(seg): k = (j + 1) % seg; fs.append((i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j))
        return vs, fs
    ri = R * math.sin(ti); yi = -R * math.cos(ti); prof = [(1e-6, yi + R * .10)]
    for k in np.linspace(.04, 1, 26): prof.append((ri * k, yi + R * .10 * (1 - k ** 2.2)))
    for a in np.linspace(ti, math.pi, 60)[1:]: prof.append((max(R * math.sin(a), 1e-6), -R * math.cos(a)))
    me = bpy.data.meshes.new(nome); v, f = rev(prof); me.from_pydata(v, [], f); [setattr(p, 'use_smooth', True) for p in me.polygons]
    ob = bpy.data.objects.new(nome, me); bpy.context.scene.collection.objects.link(ob); ob.location = c
    n = N(nome); o = n.obj(); x = n.n('SeparateXYZ', {0: o}); X, Y, Z = x.outputs
    r = n.mat('DIVIDE', n.mat('SQRT', n.mat('ADD', n.mat('MULTIPLY', X, X), n.mat('MULTIPLY', Z, Z))), ri)
    a = n.mat('ARCTAN2', Z, X); vec = n.n('CombineXYZ', {0: n.mat('MULTIPLY', n.n('Math', {0: a}, operation='COSINE').outputs[0], 9.), 1: n.mat('MULTIPLY', n.n('Math', {0: a}, operation='SINE').outputs[0], 9.), 2: n.mat('MULTIPLY', r, 1.1)})
    fib = n.ruido(3.2, 5., .65, vec); frente = n.mat('LESS_THAN', Y, 0.)
    ci, cb, cc = cfg['cor'], cfg['borda'], cfg['centro']
    iris = n.mix(n.rampa(r, (tp / ti * .9, 1), (.72, 0)), ci, cc); iris = n.mix(n.rampa(fib, (.35, 0), (.7, 1)), n.mix(.55, iris, (0, 0, 0)), iris)
    iris = n.mix(n.rampa(r, (.80, 0), (.97, 1)), iris, cb); iris = n.mix(n.rampa(r, (tp / ti - .03, 1), (tp / ti + .03, 0)), iris, (.004, .004, .005))
    veia = n.n('TexNoise', {'Vector': o, 'Scale': 1.6 / R, 'Detail': 6., 'Roughness': .7, 'Distortion': 2.2}).outputs[0]
    ve = n.rampa(veia, (.478, 0), (.5, 1), (.522, 0)); ve = n.mat('MULTIPLY', ve, n.rampa(n.mat('MULTIPLY', r, .4), (.55, 0), (1., 1)))
    nn = n.n('Value'); nn.name = nn.label = 'irrita'; nn.outputs[0].default_value = cfg.get('irrita', .25)
    esc = n.mix(n.mat('MULTIPLY', ve, nn.outputs[0]), cfg.get('esclera', (.86, .84, .82)), (.65, .08, .06)); esc = n.mix(n.mat('MULTIPLY', n.rampa(n.mat('MULTIPLY', r, .4), (.5, 0), (1., 1)), n.mat('MULTIPLY', nn.outputs[0], .5)), esc, (.8, .3, .25))
    cor = n.mix(n.mat('MULTIPLY', n.rampa(r, (.96, 1), (1.05, 0)), frente), esc, iris)
    me.materials.append(n.fim(n.princ(cor=cor, rug=.35, sss=.12, sr=(1, .5, .4), se=.004, spec=.3)))
    # cornea
    tc = ti * 1.12; rc = R * 1.012; prof = [(1e-6, -R * 1.075)]
    for a in np.linspace(.03, tc, 22): k = a / tc; prof.append((rc * math.sin(a), -(rc * math.cos(a) + R * .063 * (1 - k * k) ** 1.0)))
    for a in np.linspace(tc, math.pi * .62, 26)[1:]: prof.append((rc * math.sin(a), -rc * math.cos(a)))
    me2 = bpy.data.meshes.new(nome + '_c'); v, f = rev(prof); me2.from_pydata(v, [], f); [setattr(p, 'use_smooth', True) for p in me2.polygons]
    co = bpy.data.objects.new(nome + '_cornea', me2); bpy.context.scene.collection.objects.link(co); co.parent = ob; co.visible_shadow = False
    me2.materials.append(pelicula(nome + '_corneam', 1.38, .02)); return ob

def pelicula(nome, ior=1.4, rug=.02, tinta=(1, 1, 1), forca=1.):
    n = N(nome); fr = n.n('Fresnel', {'IOR': ior}); f = n.mat('MULTIPLY', fr.outputs[0], forca)
    g = n.n('NewGeometry').outputs['Backfacing']; f = n.mat('MULTIPLY', f, n.mat('SUBTRACT', 1., g))
    return n.fim(n.n('MixShader', {0: f, 1: n.n('BsdfTransparent', {0: tinta}), 2: n.n('BsdfAnisotropic', {'Roughness': rug})}))

def dentes(tex=None):
    n = N('dentes'); c = n.img(tex).outputs[0]; c = n.n('HueSaturation', {'Saturation': .55, 'Value': 1.9, 'Color': c}).outputs[0]
    return n.fim(n.princ(cor=c, rug=.18, sss=.2, sr=(.8, .5, .4), se=.004, coat=.5, crug=.08))
def lingua(tex):
    n = N('lingua'); c = n.mix(.5, n.img(tex).outputs[0], (.62, .16, .16)); h = n.ruido(900., 2., .5, n.obj())
    return n.fim(n.princ(cor=c, rug=.28, sss=.3, sr=(1, .3, .2), se=.006, coat=.5, crug=.12, nor=n.bump(h, .4, .0008)))
def cilios(tex):
    n = N('cilios'); a = n.img(tex).outputs['Alpha']
    return n.fim(n.n('MixShader', {0: a, 1: n.n('BsdfTransparent'), 2: n.princ(cor=(.012, .008, .006), rug=.5)}))
def cabelo(nome, melanina=.8, ruiva=.35, rug=.28, tinta=(1, 1, 1)):
    n = N(nome); r = n.n('HairInfo'); v = n.mat('ADD', melanina, n.mat('MULTIPLY', n.mat('SUBTRACT', r.outputs['Random'], .5), .10))
    h = n.n('BsdfHairPrincipled', model='CHIANG', parametrization='MELANIN'); 
    for k, x in {'Melanin': v, 'Melanin Redness': ruiva, 'Roughness': rug, 'Radial Roughness': .35, 'Coat': .0, 'Tint': tinta, 'Random Roughness': .1}.items():
        if k in h.inputs: n.lig(x, h.inputs[k])
    return n.fim(h)
def tecido(nome, cor, rug=.75, trama=1500., forca=.35, sheen=.25, ruga=0., cor2=None, fpad=None):
    n = N(nome); o = n.obj(); x = n.n('SeparateXYZ', {0: o}); s = lambda k: n.n('Math', {0: n.mat('MULTIPLY', k, trama)}, operation='SINE').outputs[0]
    h = n.mat('MULTIPLY', n.mat('ADD', s(x.outputs[0]), s(x.outputs[1])), s(x.outputs[2])); nor = n.bump(h, forca, .0005)
    if ruga: nor = n.bump(n.ruido(14., 4., .55, o, 1.2), ruga, .012, nor)
    c = n.mix(n.mat('MULTIPLY', n.ruido(90., 4., .6, o), .25), cor, tuple(k * .55 for k in cor))
    return n.fim(n.princ(cor=c, rug=rug, sheen=sheen, srug=.4, nor=nor, spec=.3))
def simples(nome, cor, rug=.5, metal=0., coat=0., sss=0., se=.01, bump=0., esc=200., spec=.5, emi=None, ef=0., sr=(1., .4, .3)):
    n = N(nome); e = dict(cor=cor, rug=rug, metal=metal, coat=coat, crug=.08, spec=spec)
    if sss: e.update(sss=sss, se=se, sr=sr)
    if bump: e['nor'] = n.bump(n.ruido(esc, 4., .55, n.obj()), bump, .002)
    if emi: e.update(emi=emi, ef=ef)
    return n.fim(n.princ(**e))
