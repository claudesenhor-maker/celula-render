import bpy, math, os, numpy as np
from mathutils import Vector
def limpa():
    import addon_utils
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles; c.device = 'CPU'; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.use_adaptive_sampling = True; c.adaptive_threshold = .02
    c.max_bounces = 8; c.diffuse_bounces = 3; c.glossy_bounces = 3; c.transmission_bounces = 6; c.transparent_max_bounces = 16; c.sample_clamp_indirect = 6; c.caustics_reflective = False; c.caustics_refractive = False
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.render.image_settings.file_format = 'PNG'
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
def fundo(cor, f=1.):
    b = bpy.context.scene.world.node_tree.nodes['Background']; b.inputs[0].default_value = (*cor, 1); b.inputs[1].default_value = f
def hdri(arq, f=1., rot=0., cam_f=None, satur=1.):
    w = bpy.context.scene.world; t = w.node_tree; t.nodes.clear(); o = t.nodes.new('ShaderNodeOutputWorld'); b = t.nodes.new('ShaderNodeBackground'); e = t.nodes.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(arq)
    m = t.nodes.new('ShaderNodeMapping'); m.inputs['Rotation'].default_value[2] = math.radians(rot); c = t.nodes.new('ShaderNodeTexCoord'); t.links.new(c.outputs['Generated'], m.inputs[0]); t.links.new(m.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], b.inputs[0]); b.inputs[1].default_value = f
    if cam_f:
        b2 = t.nodes.new('ShaderNodeBackground'); t.links.new(e.outputs[0], b2.inputs[0]); b2.inputs[1].default_value = cam_f; x = t.nodes.new('ShaderNodeMixShader'); lp = t.nodes.new('ShaderNodeLightPath'); t.links.new(lp.outputs[0], x.inputs[0]); t.links.new(b.outputs[0], x.inputs[1]); t.links.new(b2.outputs[0], x.inputs[2]); t.links.new(x.outputs[0], o.inputs[0])
    else: t.links.new(b.outputs[0], o.inputs[0])
def luz(tipo, pos, alvo, pot, tam=1., cor=(1, 1, 1), nome='luz', **k):
    l = bpy.data.lights.new(nome, tipo); l.energy = pot; l.color = cor
    if tipo == 'AREA': l.size = tam
    elif tipo == 'SUN': l.angle = tam
    else: l.shadow_soft_size = tam
    for a, v in k.items(): setattr(l, a, v)
    o = bpy.data.objects.new(nome, l); bpy.context.scene.collection.objects.link(o); o.location = pos; o.rotation_euler = (Vector(alvo) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); return o
def estudio(alvo, k=1.):
    a = Vector(alvo); q = k * k
    fundo((.05, .06, .08), 1.); luz('AREA', a + Vector((-.9, -1.1, .9)) * k, a, 28 * q, .7 * k, (1, .93, .85)); luz('AREA', a + Vector((1.2, -.9, .1)) * k, a, 7 * q, 1.2 * k, (.8, .9, 1)); luz('AREA', a + Vector((.7, 1.1, .9)) * k, a, 36 * q, .5 * k, (.75, .88, 1))
def camera(pos, alvo, lente=50, foco=None, f=None, rola=0.):
    s = bpy.context.scene; o = s.camera
    if not o: o = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(o); s.camera = o
    o.location = pos; o.rotation_euler = (Vector(alvo) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); o.rotation_euler.rotate_axis('Z', math.radians(rola)); c = o.data; c.lens = lente; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; c.clip_start = .01; c.clip_end = 3000
    c.dof.use_dof = f is not None
    if f: c.dof.focus_distance = (Vector(foco or alvo) - Vector(pos)).length; c.dof.aperture_fstop = f
    return o
def render(arq, w=1080, h=1920):
    r = bpy.context.scene.render; r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100; r.filepath = arq; bpy.ops.render.render(write_still=True)
