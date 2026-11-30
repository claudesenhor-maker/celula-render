# -*- coding: utf-8 -*-
"""DIAGNOSTICO (branch teste/mf-realce-diag, nunca main): catalogo text-to-image da
Workers AI + uma amostra por (modelo, prompt), para escolher o modelo do estilo realce."""
import base64, json, os, time
import requests

CONTA = os.environ.get("CF_ACCOUNT_ID") or "04483caa8b5f9674b84399fcdd1ef9d5"
TOKEN = os.environ.get("CF_API_TOKEN", "").strip()
BASE = f"https://api.cloudflare.com/client/v4/accounts/{CONTA}/ai"


def _chamar(modelo, prompt, w, h, passos, multipart):
    url = f"{BASE}/run/{modelo}"
    hd = {"Authorization": f"Bearer {TOKEN}"}
    if multipart:
        campos = {"prompt": (None, prompt), "width": (None, str(w)), "height": (None, str(h))}
        if passos:
            campos["steps"] = (None, str(passos))
        r = requests.post(url, files=campos, headers=hd, timeout=240)
    else:
        corpo = {"prompt": prompt, "width": w, "height": h}
        if "schnell" in modelo:
            corpo = {"prompt": prompt, "steps": passos or 4}
        elif passos:
            corpo["num_steps"] = passos; corpo["steps"] = passos
        r = requests.post(url, json=corpo, headers=hd, timeout=240)
    return r


def rodar(spec, subir):

    fid = spec.get("fila_id", "diag")
    rel = {"catalogo": None, "amostras": []}
    rel["token_len"] = len(TOKEN); rel["token_ws"] = TOKEN != TOKEN.strip(); rel["conta"] = CONTA
    try:
        v = requests.get("https://api.cloudflare.com/client/v4/user/tokens/verify", headers={"Authorization": f"Bearer {TOKEN.strip()}"}, timeout=30)
        rel["verify"] = v.text[:600]
        v = requests.get("https://api.cloudflare.com/client/v4/accounts", headers={"Authorization": f"Bearer {TOKEN.strip()}"}, timeout=30)
        rel["contas"] = [(x.get("id"), x.get("name")) for x in (v.json().get("result") or [])] if v.ok else v.text[:400]
    except Exception as e:  # noqa: BLE001
        rel["verify"] = str(e)
    print("[diag] token", rel)
    try:
        r = requests.get(f"{BASE}/models/search", params={"task": "Text-to-Image", "per_page": 100},
                         headers={"Authorization": f"Bearer {TOKEN}"}, timeout=60)
        rel["catalogo"] = [{"nome": m.get("name"), "desc": (m.get("description") or "")[:200],
                            "props": m.get("properties")} for m in (r.json().get("result") or [])]
    except Exception as e:  # noqa: BLE001
        rel["catalogo"] = f"erro {e}"
    os.makedirs("/tmp/diag", exist_ok=True)
    for cand in spec["modelos"]:
        modelo, w, h, passos = cand["modelo"], cand.get("w", 768), cand.get("h", 1344), cand.get("passos")
        for k, prompt in enumerate(spec["prompts"]):
            t0 = time.time(); reg = {"modelo": modelo, "k": k, "w": w, "h": h}
            try:
                r = _chamar(modelo, prompt, w, h, passos, cand.get("multipart", False))
                if r.status_code >= 400 and not cand.get("multipart") and "multipart" in r.text.lower():
                    r = _chamar(modelo, prompt, w, h, passos, True); reg["multipart"] = True
                reg["status"] = r.status_code; reg["s"] = round(time.time() - t0, 1)
                ct = r.headers.get("content-type", "")
                dados = None
                if ct.startswith("image/"):
                    dados = r.content
                else:
                    j = r.json(); res = j.get("result") if isinstance(j, dict) else None
                    b64 = (res or {}).get("image") if isinstance(res, dict) else None
                    dados = base64.b64decode(b64) if b64 else None
                    if not dados:
                        reg["erro"] = r.text[:500]
                if dados:
                    from PIL import Image
                    import io
                    im = Image.open(io.BytesIO(dados)).convert("RGB")
                    reg["tam"] = im.size
                    loc = f"/tmp/diag/{modelo.split('/')[-1]}_{w}x{h}_{k}.jpg"
                    im.save(loc, quality=88)
                    reg["url"] = subir(loc, f"testes/realce_diag/{fid}/{os.path.basename(loc)}", "image/jpeg")
            except Exception as e:  # noqa: BLE001
                reg["erro"] = f"{type(e).__name__}: {e}"[:400]
            print("[diag]", json.dumps(reg)[:600])
            rel["amostras"].append(reg)
    loc = "/tmp/diag/relatorio.json"
    json.dump(rel, open(loc, "w"), indent=1)
    print("[diag] relatorio", subir(loc, f"testes/realce_diag/{fid}/relatorio.json", "application/json"))
