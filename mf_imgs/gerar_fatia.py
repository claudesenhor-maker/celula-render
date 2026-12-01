"""gerar_fatia.py <k> <n> -- gera a fatia k (de n) dos planos listados em faltam.json, com o MESMO prompt/semente
de amostras/realce/gerar_space.py (Space publico black-forest-labs/FLUX.1-schnell, cota ZeroGPU por IP)."""
import os, sys, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realce_imagens as R
from gradio_client import Client
from PIL import Image
base = os.path.dirname(os.path.abspath(__file__))
k, n = int(sys.argv[1]), int(sys.argv[2])
faltam = json.load(open(f"{base}/faltam.json"))
minha = [x for j, x in enumerate(faltam) if j % n == k]
resto = [x for x in faltam if x not in minha]
os.makedirs("saida", exist_ok=True)
c = Client("black-forest-labs/FLUX.1-schnell")
seguidas = 0
for rid, i in minha + resto[k::n]:
    d = json.load(open(f"{base}/roteiros/{rid}.json"))
    preset = 'zack' if rid.startswith('zack') else 'pordentro'
    spec = {"preset": preset, "semente": rid}
    cena = d['cenas'][i]
    dst = f"saida/{rid}_plano{i:02d}.jpg"
    p = R.prompt_do_plano(preset, cena); sem = R._semente(spec, i, cena, preset)
    trocas = json.load(open(f"{base}/trocas.json")) if os.path.exists(f"{base}/trocas.json") else {}
    filtro = False
    for t in range(3):
        if t > 0 and f"{rid}/{i}" in trocas and filtro:
            p = R.prompt_do_plano(preset, dict(cena, visual=trocas[f"{rid}/{i}"])); print(rid, i, 'troca de visual (filtro)', flush=True)
        try:
            r = c.predict(prompt=p, seed=sem, randomize_seed=False, width=768, height=1344, num_inference_steps=4, api_name="/infer")
            Image.open(r[0]).convert('RGB').save(dst, quality=92); print(rid, i, 'ok', flush=True); seguidas = 0; break
        except Exception as e:
            print(rid, i, 'erro', str(e)[:300], flush=True)
            filtro = 'content filter' in str(e)
            if 'runs limit' in str(e) or 'quota' in str(e): seguidas += 1; break
            time.sleep(15 * (t + 1))
    if seguidas >= 2: print('cota esgotada neste IP, parando', flush=True); break
