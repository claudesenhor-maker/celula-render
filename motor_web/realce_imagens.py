# -*- coding: utf-8 -*-
"""realce_imagens.py -- a imagem de cada plano do estilo `realce` (30/11/2026, frente motores-fieis).

Roda no `montar_web.py` ANTES do node: para cada cena (= plano) do spec monta o prompt
(prefixo do preset + `visual` do plano + personagem fixo do canal), gera a imagem,
recorta em 9:16 e grava o caminho em `cena.imagem`. O `estilos/realce.js` anima.

DE ONDE VEM A IMAGEM (nesta ordem, por plano)
  1. `cena.imagem_url` (http/https/file/data) ou `cena.imagem` (caminho local) ja' pronta -> baixa/copia
  2. cache: local (`REALCE_CACHE`, padrao /tmp/realce_cache) e bucket
     `realce_cache/<hash>.jpg` (Supabase do job, se houver chave)               -> reusa
  3. Workers AI da Cloudflare com `CF_API_TOKEN` (render.yml), escada de modelos
     `MODELOS` (ou `spec.realce_modelos`): 2 tentativas por modelo; modelo que
     recusa o pedido (4xx que nao e' 429) sai da escada para o resto do video.
  4. FALLBACK que nunca derruba o video: o plano sem imagem reusa uma imagem propria
     (escolher_vizinha: mesmo personagem/tipo, nunca a do plano ao lado, pouco reuso)
     com OUTRO enquadramento (`cena.enq`: espelho + zoom + foco).
  Se menos de `MIN_PROPRIAS` dos planos tiverem imagem propria, levanta erro: um
  video feito de uma imagem so' nao deve ir ao ar (o n8n repete o item depois).

PERSONAGEM: o canal tem UMA pessoa generica fixa (nunca a da referencia). O roteiro marca
`personagem: true` e chama de "the man"; aqui entra a descricao fixa + semente fixa.

Politica: o negativo e o prefixo pedem nada de sangue/gore, texto ou logo.
"""
import base64
import concurrent.futures as cf
import hashlib
import io
import json
import os
import time

PRESETS = {
    "zack": {
        "estilo": ("photorealistic 3D CGI render, Blender Cycles, ultra detailed realistic skin pores and fine hair, "
                   "soft studio lighting, soft shadows, shallow depth of field, cinematic close-up framing, "
                   "vertical 9:16 composition, subject fills the frame"),
        "fundo": {"close": "plain seamless light-blue studio background (#8CCBE0)",
                  "corte_anatomico": ("anatomical cutaway, semi-transparent skin revealing realistic bones, muscles and "
                                      "organs, clean medical visualization, plain seamless light-blue studio background (#8CCBE0)"),
                  "macro": "macro close-up, extreme detail, plain soft light-blue background",
                  "cena": "realistic environment, natural cinematic lighting"},
        "personagem": ("the man is the same recurring character: a man in his late 20s with short dark-brown wavy hair, "
                       "light stubble, hazel eyes, wearing a plain mustard-yellow crew-neck t-shirt with no logo and no print"),
        "semente_personagem": 271828,
    },
    "pordentro": {
        "estilo": ("photorealistic 3D medical animation render, realistic human anatomy, high detail, soft even studio light, "
                   "shallow depth of field, vertical 9:16 composition"),
        "fundo": {"close": ("close-up of realistic human skin with pores and fine hairs, isolated on a plain seamless "
                            "cyan background (#4FD8DC)"),
                  "cena": "close-up of the object, plain seamless cyan background (#4FD8DC)",
                  "macro": ("macro view inside the human body, glossy wet pink tissue, translucent vessels, cells, "
                            "cinematic depth of field, soft volumetric light"),
                  "corte_anatomico": ("cross-section cutaway of the body part showing skin, fat, muscle and bone layers, "
                                      "glossy medical 3D animation, plain cyan background (#4FD8DC)")},
        "personagem": "",
        "semente_personagem": 314159,
    },
}
NEGATIVO = ("cartoon, anime, illustration, drawing, low poly, plastic toy, doll, text, letters, words, caption, "
            "watermark, logo, brand, signature, deformed, extra fingers, mutated hands, blood splatter, gore, open wound")
EVITAR = "no text, no letters, no logo, no watermark, no blood, no gore"

# 30/11: o token do Actions estava VAZIO no teste (sem o secret CF_API_TOKEN) -- a escada nao foi provada ao vivo.
# FLUX.2 klein 4b: realista, aceita retrato, ~US$0,001/imagem 768x1344; lucid-origin: realista e caro (~US$0,03);
# flux-1-schnell: so' quadrado (recorte central), barato.
MODELOS = ["@cf/black-forest-labs/flux-2-klein-4b", "@cf/leonardo/lucid-origin", "@cf/black-forest-labs/flux-1-schnell"]
LARG, ALT = 768, 1344
SAIDA_W, SAIDA_H = 1080, 1920
MIN_PROPRIAS = 0.4
PARALELO = 3


def tipo_de(cena):
    t = str(cena.get("tipo") or cena.get("acao") or "close").lower()
    return t if t in ("close", "corte_anatomico", "macro", "cena") else "close"


def prompt_do_plano(preset, cena):
    P = PRESETS.get(preset) or PRESETS["zack"]
    visual = " ".join(str(cena.get("visual") or cena.get("texto") or "").split())
    partes = [visual, P["fundo"][tipo_de(cena)], P["estilo"]]
    if cena.get("personagem") and P["personagem"]:
        partes.insert(1, P["personagem"])
    partes.append(EVITAR)
    return ". ".join(p.strip().rstrip(".") for p in partes if p.strip())[:2000]


def _semente(spec, i, cena, preset):
    if cena.get("personagem"):
        return (PRESETS.get(preset) or PRESETS["zack"])["semente_personagem"] + i % 3
    h = hashlib.sha1(f"{spec.get('semente') or spec.get('fila_id') or 'realce'}|{i}".encode()).hexdigest()
    return int(h[:8], 16) % 2147483647


def _chave(modelo, prompt, w, h, semente):
    return hashlib.sha1(json.dumps([modelo, prompt, w, h, semente]).encode()).hexdigest()[:24]


# ----------------------------------------------------------------------------- cache
def _cache_dir():
    d = os.environ.get("REALCE_CACHE") or "/tmp/realce_cache"
    os.makedirs(d, exist_ok=True)
    return d


def _sb():
    sb = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_KEY") or ""
    bucket = os.environ.get("SUPABASE_BUCKET") or "toonzueira"
    return sb, key, bucket


def _cache_ler(chave):
    loc = os.path.join(_cache_dir(), chave + ".jpg")
    if os.path.exists(loc) and os.path.getsize(loc) > 2000:
        return open(loc, "rb").read()
    sb, key, bucket = _sb()
    if not sb:
        return None
    try:
        import requests
        r = requests.get(f"{sb}/storage/v1/object/public/{bucket}/realce_cache/{chave}.jpg", timeout=20)
        if r.status_code == 200 and len(r.content) > 2000:
            open(loc, "wb").write(r.content)
            return r.content
    except Exception:                                               # noqa: BLE001 -- cache e' bonus
        pass
    return None


def _cache_gravar(chave, dados):
    try:
        open(os.path.join(_cache_dir(), chave + ".jpg"), "wb").write(dados)
    except OSError:
        pass
    sb, key, bucket = _sb()
    if not (sb and key):
        return
    try:
        import requests
        requests.put(f"{sb}/storage/v1/object/{bucket}/realce_cache/{chave}.jpg", data=dados, timeout=30,
                     headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "image/jpeg", "x-upsert": "true"})
    except Exception:                                               # noqa: BLE001
        pass


# ----------------------------------------------------------------------------- Workers AI
class Recusa(Exception):
    """O modelo recusou o pedido (schema, permissao, modelo inexistente): nao adianta repetir."""


def _workers_ai(modelo, prompt, w, h, semente, timeout=150):
    """Bytes da imagem. Levanta Recusa (4xx fixo) ou outra excecao (transitoria)."""
    import requests
    token = (os.environ.get("CF_API_TOKEN") or "").strip()
    if not token:
        raise Recusa("sem CF_API_TOKEN no ambiente")
    conta = os.environ.get("CF_ACCOUNT_ID") or "04483caa8b5f9674b84399fcdd1ef9d5"
    url = f"https://api.cloudflare.com/client/v4/accounts/{conta}/ai/run/{modelo}"
    hd = {"Authorization": f"Bearer {token}"}
    if "flux-2" in modelo:
        # FLUX.2 so' aceita multipart/form-data
        campos = {"prompt": (None, prompt), "width": (None, str(w)), "height": (None, str(h)), "seed": (None, str(semente))}
        r = requests.post(url, files=campos, headers=hd, timeout=timeout)
    elif "flux-1-schnell" in modelo:
        r = requests.post(url, json={"prompt": prompt, "steps": 8, "seed": semente}, headers=hd, timeout=timeout)
    else:
        corpo = {"prompt": prompt, "width": w, "height": h, "seed": semente, "negative_prompt": NEGATIVO}
        if "lucid" in modelo:
            corpo.pop("negative_prompt"); corpo["steps"] = 20; corpo["guidance"] = 4.5
        r = requests.post(url, json=corpo, headers=hd, timeout=timeout)
    if r.status_code == 429 or r.status_code >= 500:
        raise RuntimeError(f"{modelo}: {r.status_code} {r.text[:160]}")
    if r.status_code >= 400:
        raise Recusa(f"{modelo}: {r.status_code} {r.text[:200]}")
    if r.headers.get("content-type", "").startswith("image/"):
        return r.content
    j = r.json()
    b64 = (j.get("result") or {}).get("image") if isinstance(j, dict) else None
    if not b64:
        raise RuntimeError(f"{modelo}: resposta sem imagem {r.text[:160]}")
    return base64.b64decode(b64)


def _baixar(url, timeout=60):
    """Bytes da imagem: http(s) baixa; `file://` ou caminho local le' do disco (render local, testes)."""
    if url.startswith("file://") or url.startswith("/"):
        caminho = url[len("file://"):] if url.startswith("file://") else url
        with open(caminho, "rb") as f:
            dados = f.read()
        if len(dados) < 200:
            raise RuntimeError(f"imagem pequena demais ({len(dados)} B)")
        return dados
    if url.startswith("data:"):
        return base64.b64decode(url.split(",", 1)[1])
    import requests
    r = requests.get(url, timeout=timeout)
    r.raise_for_status()
    if len(r.content) < 2000:
        raise RuntimeError(f"imagem pequena demais ({len(r.content)} B)")
    return r.content


# ----------------------------------------------------------------------------- imagem
def _sem_tarja(im, limiar=18, minimo=0.6):
    """01/12 r2: tira a tarja preta (letterbox/pillarbox) que o modelo as vezes desenha na imagem (pd1 plano08:
    faixas pretas em cima e embaixo, que o recorte 9:16 mantinha na tela). Corta so' linhas/colunas de BORDA
    inteiras quase pretas, e so' se sobrar >= `minimo` de cada lado (imagem escura de verdade fica inteira)."""
    w, h = im.size
    caixa = im.convert("L").point(lambda v: 255 if v > limiar else 0).getbbox()
    if not caixa:
        return im
    x0, y0, x1, y1 = caixa
    if (x1 - x0) < minimo * w or (y1 - y0) < minimo * h or (x1 - x0, y1 - y0) == (w, h):
        return im
    if max(x0, w - x1, y0, h - y1) < 0.02 * max(w, h):
        return im
    return im.crop(caixa)


def _para_quadro(dados, destino):
    """Qualquer imagem -> JPEG 9:16 (recorte central que cobre) ate' 1080x1920."""
    from PIL import Image
    im = _sem_tarja(Image.open(io.BytesIO(dados)).convert("RGB"))
    w, h = im.size
    alvo = SAIDA_W / SAIDA_H
    if w / h > alvo:
        nw = int(h * alvo); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    elif w / h < alvo - 0.01:
        nh = int(w / alvo); im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    if im.size[1] > SAIDA_H:
        im = im.resize((SAIDA_W, SAIDA_H), Image.LANCZOS)
    im.save(destino, "JPEG", quality=90)
    return destino


def escolher_vizinha(cenas, i, proprias, fonte, usos):
    """FALLBACK (01/12): a imagem propria que melhor substitui o plano i sem imagem. Antes era sempre a mais
    proxima -- no zack1 com 10/14 imagens os 4 ultimos planos (+ subplanos) viraram 9 s da MESMA boca.
    Agora pesa: mesmo `personagem` (o homem continua sendo o homem), mesmo tipo de plano, nunca a imagem do
    plano vizinho (i-1 / i+1, que ja' esta na tela), poucos reusos e, por ultimo, a distancia."""
    viz = {fonte.get(i - 1), fonte.get(i + 1)}
    c = cenas[i]

    def custo(k):
        o = cenas[k]
        return (10 * (k in viz)
                + 3 * (bool(o.get("personagem")) != bool(c.get("personagem")))
                + 2 * (tipo_de(o) != tipo_de(c))
                + 4 * usos.get(k, 0)
                + 0.05 * abs(k - i), k)
    return min(proprias, key=custo)


def preparar(spec, pasta, gerador=None, log=print):
    """Preenche `cena.imagem` (caminho local) em todas as cenas. Devolve o relatorio.
    `gerador(modelo, prompt, w, h, semente) -> bytes` substitui a Workers AI (testes)."""
    preset = spec.get("preset") if spec.get("preset") in PRESETS else "zack"
    cenas = spec.get("cenas") or []
    os.makedirs(pasta, exist_ok=True)
    modelos = list(spec.get("realce_modelos") or MODELOS)
    recusados = set()
    gerar = gerador or _workers_ai
    rel = {"preset": preset, "planos": [], "modelos_recusados": []}

    def um(i):
        c = cenas[i]
        prompt = prompt_do_plano(preset, c)
        sem = _semente(spec, i, c, preset)
        destino = os.path.join(pasta, f"plano{i:02d}.jpg")
        reg = {"i": i, "prompt": prompt[:300]}
        pronta = c.get("imagem_url") or c.get("imagem")
        if pronta:
            for tent in range(2):
                try:
                    _para_quadro(_baixar(str(pronta)), destino)
                    reg["fonte"] = "url"
                    return destino, reg
                except Exception as e:                                  # noqa: BLE001
                    reg["erro_url"] = str(e)[:160]
                    if tent == 0:
                        time.sleep(2)
        for modelo in modelos:
            if modelo in recusados:
                continue
            w, h = (1024, 1024) if "flux-1-schnell" in modelo else (LARG, ALT)
            chave = _chave(modelo, prompt, w, h, sem)
            dados = _cache_ler(chave)
            if dados:
                _para_quadro(dados, destino); reg.update(fonte="cache", modelo=modelo)
                return destino, reg
            for tent in range(2):
                try:
                    t0 = time.time()
                    dados = gerar(modelo, prompt, w, h, sem)
                    _para_quadro(dados, destino)
                    reg.update(fonte="gerada", modelo=modelo, s=round(time.time() - t0, 1), tentativa=tent + 1)
                    _cache_gravar(chave, open(destino, "rb").read())
                    return destino, reg
                except Recusa as e:
                    recusados.add(modelo)
                    reg.setdefault("erros", []).append(str(e)[:200])
                    break
                except Exception as e:                                  # noqa: BLE001
                    reg.setdefault("erros", []).append(f"{type(e).__name__}: {str(e)[:160]}")
                    time.sleep(4 + 6 * tent)
        return None, reg

    with cf.ThreadPoolExecutor(max_workers=PARALELO) as ex:
        resultados = list(ex.map(um, range(len(cenas))))
    proprias = [k for k, (arq, _) in enumerate(resultados) if arq]
    fonte = {k: k for k in proprias}
    usos = {k: 0 for k in proprias}
    for i, (arq, reg) in enumerate(resultados):
        c = cenas[i]
        if arq:
            c["imagem"] = os.path.abspath(arq)
        elif proprias:
            j = escolher_vizinha(cenas, i, proprias, fonte, usos)
            fonte[i] = j
            usos[j] += 1
            c["imagem"] = os.path.abspath(resultados[j][0])
            lado = 1 if i % 2 else -1
            c["enq"] = {"espelho": True, "zoom": 1.4, "foco": [0.08 * lado, -0.06]}
            reg["fallback_de"] = j
        rel["planos"].append(reg)
    rel["modelos_recusados"] = sorted(recusados)
    rel["proprias"] = len(proprias)
    log(f"[realce] imagens: {len(proprias)}/{len(cenas)} proprias"
        + (f"; recusados: {', '.join(sorted(recusados))}" if recusados else "")
        + "; " + ", ".join(sorted({r.get('fonte', 'fallback') + ('/' + r['modelo'].split('/')[-1] if r.get('modelo') else '')
                                     for r in rel['planos']})))
    for r in rel["planos"]:
        if r.get("erros"):
            log(f"[realce] plano {r['i']}: {r['erros'][-1]}")
    if cenas and len(proprias) < MIN_PROPRIAS * len(cenas):
        raise RuntimeError(f"[realce] so' {len(proprias)}/{len(cenas)} planos com imagem propria: video nao sai "
                           "(confira CF_API_TOKEN/cota da Workers AI)")
    return rel


def dividir_planos(spec, max_s, min_s=0.9):
    """Plano narrado longo vira dois planos (mesma imagem, OUTRO enquadramento): o corte a cada ~2 s da
    referencia sem pagar outra imagem. So' corta entre palavras; o pedaco novo herda tudo e ganha `enq`."""
    pw = spec.get("palavras") or []
    novas = []
    for i, c in enumerate(spec.get("cenas") or []):
        d = c["fim"] - c["ini"]
        if d <= max_s or d < 2 * min_s or str(c.get("camera")) == "mergulho":
            novas.append(c); continue
        n = 2 if d <= 2 * max_s else 3
        alvo = [c["ini"] + d * k / n for k in range(1, n)]
        cortes = []
        for a in alvo:
            inicios = [p["ini"] for p in pw if c["ini"] + min_s <= p["ini"] <= c["fim"] - min_s]
            if not inicios:
                continue
            t = min(inicios, key=lambda x: abs(x - a))
            if not cortes or t - cortes[-1] >= min_s:
                cortes.append(round(t - 0.03, 3))
        if not cortes:
            novas.append(c); continue
        bordas = [c["ini"]] + cortes + [c["fim"]]
        for k in range(len(bordas) - 1):
            p = dict(c, ini=bordas[k], fim=bordas[k + 1])
            if k:
                lado = 1 if (i + k) % 2 else -1
                p["enq"] = {"zoom": 1.32 + 0.1 * (k - 1), "foco": [0.07 * lado, -0.05 + 0.04 * (k - 1)],
                            "espelho": bool((c.get("enq") or {}).get("espelho"))}
                p["camera"] = {"push": "pan_e" if lado > 0 else "pan_d", "pull": "push", "mergulho": "push"}.get(
                    str(c.get("camera") or "push"), "push")
                p["subplano"] = k
                p["texto"] = ""
            novas.append(p)
    spec["cenas"] = novas
    return spec
