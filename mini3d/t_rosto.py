import bpy, sys, os, math, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, materiais as M, elenco as E, cena as C
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]; quem, saida, esc, spp = a[0], a[1], int(a[2]), int(a[3])
C.limpa(); t = time.time()
p = E.nico() if quem == 'nico' else E.bruno()
mc = M.cabelo('cab', *( (1.6, .30) if quem == 'nico' else (.95, .2)))
if quem == 'nico':
    E.sobrancelha(p, mc, n=1100, raio=.00016); E.cabelo_curto(p, mc, comp=.115, raio=.00012, lado=.9)
else:
    E.sobrancelha(p, mc, n=700, raio=.00007, esp=.075); E.cabelo_curto(p, mc, comp=.05, raio=.00005, n=50000)
print('montou', time.time() - t); bpy.context.scene.cycles.samples = spp
O, ex, h = E.olho_ref(p); alvo = Vector((0, 0, O[2] - .1 * h))
C.estudio(alvo, h / .11)
exps = {'neutro': {}, 'susto': dict(jawOpen=.55, eyeWide=1., browInnerUp=.9, browOuterUp=.8, mouthStretch=.3), 'alivio': dict(eyeBlink=.92, mouthSmile=.7, browInnerUp=.4, cheekSquint=.4), 'nojo': dict(noseSneer=1., mouthUpperUp=.6, browDown=.7, eyeSquint=.6, tongueOut=.5, jawOpen=.25, mouthFrown=.6), 'dor': dict(eyeSquint=.8, eyeBlink=.35, browDown=.9, browInnerUp=.5, noseSneer=.8, mouthStretch=.7, mouthUpperUp=.5, mouthLowerDown=.5, jawOpen=.12, cheekSquint=.8)}
for i, (n, u) in enumerate(exps.items()):
    lk = p.olhar(*((0, 0) if n != 'dor' else (12, 4)), converge=2.); p.expressao(**{**lk, **u}); p.up(); E.atualiza_sobr(p)
    C.camera(alvo + Vector(((.45, -.95) if i != 1 else (0, -1.)) + (.05,)) * (h / .11) * .95, alvo, 65)
    C.render(f'{saida}_{n}.png', 540 * esc // 100, 640 * esc // 100); print(n, time.time() - t)

