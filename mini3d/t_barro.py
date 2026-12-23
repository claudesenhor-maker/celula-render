import sys,os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np, cena as C, materiais as M, elenco as E, registro
from mathutils import Vector
C.limpa(); p=E.nico(); m=M.simples('c',(.6,.5,.45),.5); p.corpo.data.materials.clear(); p.corpo.data.materials.append(m)
p.corpo.modifiers['sub'].render_levels=1
O,ex,h=E.olho_ref(p); print('>>',O,p.raio_olho,h, p.L2['nariz'],p.L2['queixo'])
C.fundo((.35,.35,.35)); C.luz('AREA',O+Vector((-.9,-1.2,.8)) if 0 else Vector(O)+Vector((-.9,-1.2,.8)),O,18,.4); bpy.context.scene.cycles.samples=8
a=Vector((0,O[1]+.05,O[2]))
def olhos(v):
    for o in p.olhos:
        o.hide_render=not v
        for c in o.children: c.hide_render=not v
i=0
for v,u in ((0,{}),(1,{}),(1,dict(jawOpen=.6,eyeWide=1,browInnerUp=1)),(1,dict(eyeBlink=1,mouthSmile=1))):
    olhos(v); p.expressao(**u)
    for d in ((0,-1.2,0),(1.1,-.5,.05)):
        C.camera(a+Vector(d),a,85); C.render(f'out/b{i}.png',420,480); i+=1
