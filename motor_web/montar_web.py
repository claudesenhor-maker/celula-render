# -*- coding: utf-8 -*-
"""montar_web.py -- spec do motor web -> MP4 com som (13/10, HISTORICO §109).

A ORDEM E' A DO MOTOR DO RECORTE (lei do ritmo: VOZ PRIMEIRO, CENA DEPOIS)
    1. narrado: cada cena tem `texto`, que vira voz (`palito_v5.sintetizar`,
       a mesma escada ElevenLabs -> Azure -> Edge) e a DURACAO REAL do audio
       vira a duracao da cena; as marcas de palavra viram a legenda.
       mudo: a duracao vem de `dur_s` da cena, com piso pelo texto que a cena
       mostra (cartela, caixa de dialogo) -- ninguem le mais rapido que 14
       caracteres por segundo.
    2. `render_web.mjs` desenha os quadros (Chrome headless) -> video mudo.
    3. efeitos: os pedidos pela cena (`sfx`) e os que a ACAO implica
       (`EFEITO_DA_ACAO`, por estilo) -> `sfx.mixar` com a trilha do genero
       do estilo (`config.json > formatos.<estilo>.trilha`).
    4. ffmpeg junta video e som.

USO
    python work/motor_web/montar_web.py --spec spec_web.json --saida video.mp4 [--modo-tts demo]

`--modo-tts demo` (ou PRODUCAO != 1) nunca usa voz paga: ensaio e teste usam a
voz sintetica local ou o Edge (`palito_v5`).
"""
import argparse
import hashlib
import json
import re
import os
import subprocess
import sys
import tempfile
import wave
import shutil

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(AQUI))          # work/

import sfx as SFX                                   # noqa: E402

# O som que a acao implica, por estilo: (efeito do sfx.py, fracao da cena, ganho)
EFEITO_DA_ACAO = {
    "mangueira": {
        "escorrega": [("boing", 0.34, 1.0), ("thud", 0.64, 1.0)],
        "tropeca": [("whoosh", 0.36, 0.8), ("thud", 0.72, 1.0)],
        "pula_de_susto": [("susto", 0.14, 1.0), ("boing", 0.2, 0.9)],
        "foge": [("whoosh", 0.05, 1.0)],
        "estica_braco": [("whoosh", 0.05, 0.7), ("pop", 0.45, 0.8)],
        "objeto_cai_na_cabeca": [("whoosh", 0.1, 0.7), ("thud", 0.45, 1.2), ("plim", 0.55, 0.8)],
        "ri_apontando": [("rimshot", 0.6, 0.8)],
        "pensa_ideia": [("plim", 0.55, 1.0)],
        "come_rapido": [("pop", 0.2, 0.6), ("pop", 0.45, 0.6), ("pop", 0.7, 0.6)],
        "briga_nuvem": [("thud", 0.1, 0.8), ("thud", 0.35, 0.8), ("thud", 0.6, 0.8)],
        "conversa": [("pop", 0.05, 0.6)],
    },
    "pixel": {
        "acorda": [("notificacao", 0.0, 1.0), ("notificacao", 0.2, 1.0)],
        "batalha": [("susto", 0.0, 0.8), ("thud", 0.46, 1.1), ("erro", 0.5, 0.9)],
        "level_up": [("plim", 0.05, 1.0), ("plim", 0.15, 1.0)],
        "game_over": [("erro", 0.05, 1.0)],
        "compra": [("caixa", 0.2, 1.0)],
        "recebe": [("caixa", 0.2, 1.0)],
        "missao": [("plim", 0.05, 1.0)],
    },
    "silhueta": {"cai": [("thud", 0.6, 0.7)]},
    # 22/10: os eventos da v2 do lowpoly (estilos/lowpoly.js). O tempo casa com
    # o desenho: impacto e explosao batem em 0,6 da cena, quando o clarao sobe.
    "lowpoly": {"chuva_meteoros": [("whoosh", 0.1, 0.8), ("thud", 0.5, 0.8)], "tremor": [("tremido", 0.05, 1.0)],
                "para_de_girar": [("tremido", 0.35, 1.0)], "inunda": [("whoosh", 0.1, 0.6)], "cresce": [("boing", 0.2, 0.8)],
                "encolhe": [("pop", 0.3, 0.8)], "impacto": [("whoosh", 0.25, 1.0), ("explosao", 0.6, 1.2), ("tremido", 0.62, 0.8)],
                "explode": [("explosao", 0.55, 1.2), ("tremido", 0.57, 0.7)], "erupcao": [("tremido", 0.1, 1.0), ("explosao", 0.3, 0.6)],
                "vento": [("whoosh", 0.05, 0.8), ("whoosh", 0.5, 0.7)], "congela": [("plim", 0.55, 0.8)],
                "seca": [("whoosh", 0.1, 0.5)], "brota": [("pop", 0.25, 0.6), ("pop", 0.45, 0.6), ("pop", 0.65, 0.6)],
                "gravidade_zero": [("whoosh", 0.1, 0.6)], "aurora": [("plim", 0.3, 0.6)], "amanhece": [("plim", 0.4, 0.6)],
                "derrete": [("gole", 0.5, 0.5)], "compara": [("pop", 0.3, 0.7)], "mostra": [("pop", 0.08, 0.5)]},
    # 22/10: "como funciona" (estilos/mecanismo.js)
    "mecanismo": {"explode": [("whoosh", 0.05, 0.8), ("tecido", 0.1, 0.5)], "monta": [("metal", 0.4, 0.7), ("clique", 0.55, 0.8)],
                  "corte": [("whoosh", 0.05, 0.6)], "destaque": [("plim", 0.15, 0.6)], "gira": [("motor", 0.05, 0.45)],
                  "move": [("metal", 0.3, 0.7), ("clique", 0.8, 0.8)], "fluxo": [("whoosh", 0.1, 0.5)]},
    # 22/10: comparacao de escala (estilos/escala.js): a camera recua a cada cena
    "escala": {"compara": [("whoosh", 0.02, 0.7), ("plim", 0.4, 0.5)]},
    # 22/10: quiz "ache o diferente" (estilos/quiz.js); o tique por segundo vem
    # de `eventos_sonoros`, a resposta (1,3 s antes do fim do nivel) aqui
    "quiz": {},
    # 23/10: historia em mapa (estilos/mapa.js): a camera viaja, paises acendem,
    # rotas e setas andam, alfinetes caem, o ano conta
    "mapa": {"mostra": [("whoosh", 0.02, 0.5)], "destaca": [("pop", 0.18, 0.6), ("pop", 0.32, 0.5)],
             "rota": [("whoosh", 0.12, 0.6), ("clique", 0.82, 0.6)], "avanca": [("whoosh", 0.08, 0.9), ("thud", 0.62, 0.7)],
             "marca": [("pop", 0.22, 0.7), ("pop", 0.5, 0.6)], "ano": [("clique", 0.02, 0.8), ("plim", 0.9, 0.5)]},
    # 23/10: ficha de animal (estilos/animal.js) e linha do tempo (estilos/linha_tempo.js)
    "animal": {"mostra": [("whoosh", 0.03, 0.4)], "stat": [("pop", 0.08, 0.6), ("plim", 0.62, 0.6)], "compara": [("pop", 0.2, 0.6)],
               "corre": [("whoosh", 0.05, 0.9), ("whoosh", 0.45, 0.7)], "ataca": [("whoosh", 0.2, 0.9), ("thud", 0.42, 1.2), ("tremido", 0.44, 0.7)]},
    "linha_tempo": {"marco": [("whoosh", 0.05, 0.5), ("pop", 0.36, 0.7)], "salto": [("whoosh", 0.02, 0.9), ("pop", 0.36, 0.7)],
                    "zoom": [("whoosh", 0.05, 0.5), ("plim", 0.4, 0.8)]},
    # 23/10: Sistema Solar com dados reais (estilos/orbita.js, ORBIT DAILY)
    "orbita": {"sistema": [("whoosh", 0.03, 0.5)], "foco": [("whoosh", 0.03, 0.5), ("plim", 0.2, 0.6)], "dia": [("whoosh", 0.03, 0.4), ("plim", 0.92, 0.7)],
               "compara": [("pop", 0.12, 0.6), ("thud", 0.42, 0.6)], "orbita": [("whoosh", 0.05, 0.6), ("plim", 0.95, 0.6)],
               "viagem": [("whoosh", 0.06, 0.9), ("whoosh", 0.4, 0.7), ("pop", 0.58, 0.7)]},
    # 24/10: a pele por dentro (estilos/micro.js, SKIN DECODED): a gota cai em
    # ~0,35 da cena, as moleculas entram, o efeito acende em ~0,3
    "micro": {"corte": [("whoosh", 0.03, 0.5)], "aplica": [("gole", 0.33, 0.8), ("pop", 0.5, 0.5)], "molecula": [("pop", 0.02, 0.7), ("plim", 0.3, 0.5)],
              "entra": [("whoosh", 0.08, 0.6)], "efeito": [("plim", 0.3, 0.7)], "dado": [("pop", 0.08, 0.6), ("plim", 0.3, 0.5)]},
    # 30/11: MERGULHO (Size Dive, mudo): whoosh na saida de cada objeto (o zoom-out acelera em 0..0,6 da cena),
    # "pop" leve no pouso (contador fica laranja) e impacto no texto final
    "mergulho": {"item": [("whoosh", 0.0, 1.0), ("pop", 0.6, 0.35)], "final": [("thud", 0.02, 1.2), ("whoosh", 0.0, 0.6), ("plim", 0.4, 0.5)]},
}
# 01/12 (motores-fieis): o `realce` tem som por PRESET, nao por acao (a "acao" dele e' o tipo do plano).
# "_troca": no corte para um plano NOVO (subplano = mesma imagem reenquadrada fica mudo), tempo relativo ao ini
# em SEGUNDOS (negativo = antes do corte); os demais por tipo/camera do plano, em fracao da cena como acima.
EFEITO_REALCE = {
    # Just In Case 3D: whoosh curto e baixo em cada corte, nada mais (a cama musical faz o resto)
    "zack": {"_inicio": [("whoosh", 0.0, 0.5)], "_troca": [("whoosh", -0.06, 0.42)]},
    # Cuerpo x Dentro: sem musica; sons organicos suaves -- o "mergulho" pela pele (liquido + passagem), um
    # gole/tecido discreto na entrada de cada plano por dentro
    "pordentro": {"_inicio": [("tecido", 0.0, 0.35)], "_troca": [],
                  "mergulho": [("tecido", 0.35, 0.45), ("gole", 0.62, 0.55), ("whoosh", 0.8, 0.3)],
                  "_entra_dentro": [("gole", 0.0, 0.4)], "_sai": [("tecido", 0.0, 0.4), ("whoosh", 0.02, 0.25)]},
}
# O PERFIL DE EFEITOS de cada estilo (sfx.PERFIL, 22/10): o acervo gravado
# que o canal usa. Pixel soa 8-bit; quiz, relogio; o resto, o mundo real.
PERFIL_SFX = {"pixel": "pixel", "quiz": "quiz"}


def camas_de_ambiente(spec, fmt=None):
    """[(ini, fim, tipo)]: o som do LUGAR de cada cena (sfx.ambiente).

    So' os estilos com lugar: o low-poly (pela acao e pelo cenario), a
    silhueta (clima, hora e lugar) e os estudios 3D (um tom de sala, para nao
    haver silencio digital entre as falas). Pixel, quiz, fisica e mangueira
    tem som proprio e ficam sem cama."""
    est, out = spec.get("estilo"), []
    for c in spec["cenas"]:
        a, cen, obj, hora = c.get("acao_desenhada") or c.get("acao"), c.get("cenario"), c.get("objeto"), c.get("hora")
        tipo = None
        if est == "lowpoly":
            tipo = ({"chove": "chuva", "vento": "vento", "incendio": "fogo", "erupcao": "fogo", "inunda": "mar", "seca": "vento",
                     "noite_eterna": "grilos", "aurora": "grilos", "derrete": "mar", "estiagem": "vento", "sem_ar": "vento"}.get(a)
                    or {"oceano": "mar", "praia": "mar", "cidade": "cidade", "espaco": "espaco", "planeta": "espaco", "polo": "vento",
                        "deserto": "vento", "montanha": "vento", "vulcao": "fogo", "floresta": "vento", "campo": "vento"}.get(cen))
            if hora == "noite" and tipo not in ("chuva", "fogo", "espaco"):
                tipo = "grilos"
        elif est == "silhueta":
            tipo = ({"chuva": "chuva", "raio": "chuva", "neve": "vento", "fogueira": "fogo", "vagalumes": "grilos", "nevoa": "vento"}.get(obj)
                    or ("grilos" if hora == "noite" else None)
                    or {"mar": "mar", "farol": "mar", "cidade": "cidade", "vila": "cidade", "estrada": "vento"}.get(cen) or "vento")
        elif est in ("mecanismo", "micro"):
            tipo = "sala"
        elif est == "escala":
            tipo = "vento"
        elif est == "realce":
            tipo = (fmt or {}).get("ambiente")       # pordentro: tom de sala bem baixo; zack: a musica
        if tipo and c.get("fim") is not None:
            out.append((c["ini"], c["fim"] + 0.4, tipo))
    return out


# T503 (13/11, ordem do dono): o quiz (ODD ONE OUT) tem a maior retencao da casa e poucos likes, comentarios e
# inscritos. A ultima cena ganha CTA_QUIZ_S segundos de ENCERRAMENTO (placar nos comentarios, like, inscrever);
# o motor desenha (`spec.cta_s`) e o cronometro/"plim" do ultimo nivel recuam o mesmo tanto.
# 08/12/2026 (frente odd-mini, quiz v4): o piso de 14/11 (8,5/9,5/10,5/11,5 s por nivel + 2,6 s de CTA) deixava TODO
# video com 42,6 s e derrubou o % assistido (82% nos <=25 s x 62% nos de 42,6 s). Formato novo (SiS GAMING):
# 3 rodadas de 3,5/4,0/4,5 s (busca + REVELA_QUIZ_S), FIM_QUIZ_S de respiro com o ultimo circulo, SEM encerramento.
# Molde "board" (spec.molde): 1 cena de BOARD_QUIZ_S. O `dur_s` do roteiro (4-9 s) e' ignorado; spec.tempos_s
# (lista) troca os tempos por rodada. Mais de RODADAS_QUIZ_MAX cenas (spec antigo com 4-5) sao cortadas.
CTA_QUIZ_S = 0.0
PISO_QUIZ_S = (3.5, 4.0, 4.5)
REVELA_QUIZ_S = 0.8
FIM_QUIZ_S = 0.6
RODADAS_QUIZ_MAX = 3
BOARD_QUIZ_S = 7.0
TRILHAS_QUIZ = ("comedia_leve", "chiptune", "funk", "ragtime", "lofi", "trap", "circo")
CPS_LEITURA = 14.0      # caracteres por segundo que alguem le no celular
PAUSA_NARRADO = 0.22
MIN_TROCA_S = {"escala": 3.8, "lowpoly": 3.0}    # respiro entre cenas narradas (a voz nao emenda)
# 16/12 (intervencao QTG, braco ee2-qtg-001): RITMO V2 -- so' no estilo escala com `spec.ritmo_v2` (a Regua liga no braco
# teste). A queda do seg 5 vinha do piso de 3,8 s (cena 2 curta + silencio) e das pausas da voz ("Pero..."). Aqui: piso de
# troca 1,6 s, respiro 0,12 s, pausa interna da voz no maximo 0,2 s e UM fator de atempo para o video (alvo 168 palavras/min,
# 1,00..1,18 -- nunca desacelera; r2/r3 16/12: 172 e 1,32 -- com 1,18 as amostras ficaram em 136-153 e com 1,25 em 158-159, sempre no teto). Sem a flag (e nos outros estilos) nada muda.
# 22/12 (dono: parar de acelerar para bater meta): atempo no maximo 1,05 (era 1,32). Video longo = roteiro mais curto.
RITMO_V2 = {"min_troca_s": 1.6, "respiro_s": 0.12, "pausa_max_s": 0.2, "wpm_alvo": 172, "atempo_min": 1.0, "atempo_max": 1.05}
# 16/12 (intervencao QTG, estudo de audio P1 "teste B"): estilos com a masterizacao ganho linear + limitador a 192 kHz,
# conferida no MP4 depois do AAC. Os outros estilos seguem no `_masterizar` de sempre.
MASTER_AAC_ESTILOS = ("escala", "lowpoly", "quiz")
# 17/12 (intervencao ODD ONE OUT, A-P1): o quiz (so' o ODD) entra na masterizacao AAC (100%).
# 17/12 (intervencao MINI QUE PASARIA): o lowpoly (so' o MINI esta ativo com ele) entra na masterizacao AAC acima (100%).
# CENA 2 VIVA (braco ee2-mini-001; a Regua liga `spec.cena2_viva`): sem o piso de troca de 3,0 s (que virava silencio no
# seg 4-6), respiro 0,12 s, pausa interna da voz no maximo 0,2 s (sem atempo: a voz do MINI ja' fala ~189 palavras/min
# no trecho falado) e, na cena 2 com `esquema`, o infografico so' entra depois da consequencia (`esq_atraso`, no fim da
# 1a oracao da fala); o som de cada item acompanha. AUDIO P4 (`spec.audio_p4`, os dois bracos do MINI): cama real 6 dB
# mais baixa nas pausas e ducking de 9 -> 6 dB (voz/musica de +12 para ~+15, sem bombear) e -7 dB na cama no 0-0,6 s.
CENA2_VIVA = {"min_troca_s": 1.6, "respiro_s": 0.12, "pausa_max_s": 0.2, "atraso_min_s": 0.8, "atraso_max_s": 1.8}
AUDIO_P4 = {"ganho_faixa_db": -15.0, "duck_faixa_db": -6.0, "ganho_db": -24.0, "duck_db": -8.0, "gancho_db": -7.0, "gancho_s": 0.6}


def _ritmo_v2(spec):
    return spec.get("estilo") == "escala" and bool(spec.get("ritmo_v2"))


def _cena2_viva(spec):
    return spec.get("estilo") == "lowpoly" and bool(spec.get("cena2_viva"))


_ORACAO_LIGA = {"porque", "pues", "ya", "cuando", "because", "since", "porque,"}


def _atraso_esquema(spec, palavras):
    """17/12 (cena 2 viva): em que segundo da cena 2 o infografico entra -- no fim da 1a oracao (virgula, dois-pontos,
    ponto ou conectivo de causa), com a consequencia ja' dita e mostrada no 3D. Limitado a [atraso_min, atraso_max] e a
    deixar tempo para os itens (0,35 + n*0,55 + 0,3 s). 0 = sem atraso (cena curta demais)."""
    cenas = spec.get("cenas") or []
    if len(cenas) < 2 or not isinstance(cenas[1].get("esquema"), dict):
        return 0.0
    c = cenas[1]
    ini, fim = float(c["ini"]), float(c["fim"])
    ws = [w for w in palavras if ini - 0.02 <= float(w["ini"]) < fim]
    corte = None
    for k, w in enumerate(ws):
        txt = str(w.get("palavra") or "")
        prox = re.sub(r"[^\w]", "", str(ws[k + 1].get("palavra") or "")).lower() if k + 1 < len(ws) else ""
        if k >= 2 and (re.search(r"[,;:.!?]$", txt) or prox in _ORACAO_LIGA):
            corte = float(w["fim"]) - ini
            break
    D = fim - ini
    alvo = corte if corte is not None else 0.4 * D
    alvo = min(max(alvo, CENA2_VIVA["atraso_min_s"]), CENA2_VIVA["atraso_max_s"])
    esq = c["esquema"]
    n = 1 if esq.get("tipo") == "medidor" else max(1, min(4, len(esq.get("itens") or []) if isinstance(esq.get("itens"), list) else 1))
    precisa = 0.35 + n * 0.55 + 0.3
    alvo = min(alvo, D - precisa)
    return round(alvo, 3) if alvo >= 0.6 else 0.0


def _formato(estilo, preset=None):
    """A regra do estilo (`config.json > motor_web.estilos.<estilo>`). Estilo com `presets` (realce, 01/12):
    o bloco `presets.<spec.preset>` sobrepoe a base, chave a chave (trilha, loudnorm, sem_trilha...)."""
    try:
        from config_gerado import MOTOR_WEB
        f = dict((MOTOR_WEB.get("estilos") or {}).get(estilo) or {})
    except Exception as e:                           # noqa: BLE001
        print(f"[web] config_gerado sem motor_web ({e}); padroes do codigo")
        return {}
    presets = f.pop("presets", None) or {}
    if preset and preset in presets:
        f.update(presets[preset] or {})
        if f.get("sem_trilha"):
            f.pop("trilha", None)
    return f


def _masterizar(mix, alvo, tp=None):
    """O filtro de audio final, em DUAS passadas (26/10).

    O loudnorm de uma passada so' (modo dinamico) errava o alvo para os dois
    lados: os MP4 saiam entre -14,4 e -16,1 LUFS e com pico -1,3..-0,9 dBTP
    depois do AAC, e a sonda T260 (-16..-12 LUFS, pico <= -1) reprovava video
    bom ("pico -0.9 dBTP > -1"). A primeira passada MEDE o mix; a segunda
    aplica o ganho linear exato, com TP -2 e um limitador a -2,5 dBFS de folga
    para o overshoot do encoder (medido: ~0,7 dB). `alvo` e' o loudnorm do
    estilo; dele valem I e LRA. Sem medida legivel, cai no filtro antigo.
    `tp` (01/12, realce): o teto de pico do estilo (ex. -1 para chegar a -11 LUFS sem esmagar); o limitador
    fica 1 dB abaixo dele (folga do AAC). Sem `tp`, o comportamento de sempre (TP -2, limitador 0,75)."""
    import re
    par = dict(re.findall(r"(\w+)=(-?[\d.]+)", alvo))
    i, lra = par.get("I", "-14"), par.get("LRA", "11")
    if tp is not None:
        try:
            return _masterizar_limitado(mix, float(i), float(tp))
        except Exception as e:                       # noqa: BLE001 -- cai no loudnorm de sempre
            print(f"[web] master limitado falhou ({e}); loudnorm")
    base = f"loudnorm=I={i}:LRA={lra}:TP={-2 if tp is None else tp}"
    teto = 0.75 if tp is None else round(10 ** ((float(tp) - 1.0) / 20.0), 3)
    try:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", mix, "-af", base + ":print_format=json",
                            "-f", "null", "-"], capture_output=True, text=True, check=True)
        m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
        medido = (f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
                  f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    except Exception as e:                           # noqa: BLE001
        print(f"[web] loudnorm 1a passada falhou ({e}); passada unica")
        medido = ""
    return base + medido + f",aresample=48000,alimiter=limit={teto}:level=0"


def _medir_i(mix, filtro):
    """LUFS integrado do `mix` depois do `filtro` (ffmpeg loudnorm so' medindo)."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", mix, "-af", filtro + ",loudnorm=print_format=json",
                        "-f", "null", "-"], capture_output=True, text=True, check=True)
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    return float(m["input_i"])


def _masterizar_limitado(mix, alvo_i, tp, voltas=5):
    """01/12 r2 (realce): ganho + limitador, sem loudnorm na saida. Com a voz rapida e a cama musical, o
    loudnorm linear nao chega a -11 LUFS sem passar do teto de pico e cai no modo dinamico, que errava por
    4-5 LU (zack1 r1: -15,6). Aqui: ganho -> limitador com o teto 1 dB abaixo de `tp` (folga do AAC); mede
    o resultado e corrige o ganho (o limitador come parte dele) ate' ficar a 0,3 LU do alvo."""
    teto = round(10 ** ((float(tp) - 1.0) / 20.0), 4)
    g, filtro = 0.0, ""
    for _ in range(voltas):
        filtro = f"volume={g:.2f}dB,aresample=48000,alimiter=limit={teto}:attack=3:release=60:level=0"
        erro = alvo_i - _medir_i(mix, filtro)
        if abs(erro) <= 0.3:
            break
        g += erro * (1.15 if erro > 0 else 1.0)
    print(f"[web] master limitado: ganho {g:+.1f} dB, teto {teto} (alvo {alvo_i} LUFS)")
    return filtro


def _medir_lufs(arq):
    """(I, LRA, TP) do arquivo pelo ebur128 do ffmpeg."""
    import re
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", arq, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True, check=True)
    resumo = r.stderr[r.stderr.rindex("Summary"):]
    num = lambda k: float(re.search(k + r":\s*(-?[\d.]+|-inf)", resumo).group(1).replace("-inf", "-99"))
    return num("I"), num("LRA"), num("Peak")


def _masterizar_linear(mix, tmp, alvo):
    """01/12 (MERGULHO r2): ganho LINEAR ate' o alvo + limitador de pico, sem loudnorm dinamico.

    O loudnorm (linear=true) cai no modo dinamico quando o ganho estouraria o pico, e no r1 os
    mudos sairam a -14,8/-15,4 LUFS com LRA 1,8-3,6 (o crescendo da trilha achatado). Aqui: mede,
    aplica o ganho, limita a TP-1,2 dBFS (folga do AAC) e corrige o ganho pelo que o limitador comeu
    (ate' 6 passadas). Devolve o WAV 48 kHz pronto, ou None se algo falhar (cai no _masterizar)."""
    import re
    par = dict(re.findall(r"(\w+)=(-?[\d.]+)", alvo))
    alvo_i, tp = float(par.get("I", -13.5)), float(par.get("TP", -1.5))
    lim = 10 ** ((tp - 1.2) / 20.0)
    try:
        i0, _, _ = _medir_lufs(mix)
        g, dst = alvo_i - i0, os.path.join(tmp, "mix-master.wav")
        for _ in range(6):
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mix, "-af",
                            f"aresample=48000,volume={g:.2f}dB,alimiter=limit={lim:.4f}:level=0:attack=3:release=60",
                            "-ar", "48000", "-c:a", "pcm_s16le", dst], check=True)
            i, lra, pk = _medir_lufs(dst)
            if abs(i - alvo_i) <= 0.08:
                break
            g += 1.4 * (alvo_i - i)
        print(f"[web] master linear: {i:.1f} LUFS, LRA {lra:.1f}, pico {pk:.1f} dBFS (ganho {g:+.1f} dB)")
        return dst
    except Exception as e:                           # noqa: BLE001
        print(f"[web] master linear falhou ({e}); loudnorm")
        return None


def _masterizar_aac(mudo, mix, saida, alvo_i=-14.0, tp_max=-1.5, voltas=5):
    """16/12 (intervencao QTG; estudo de audio P1, "teste B"). O `_masterizar` (loudnorm linear=true, TP -2) cai sozinho
    no modo DINAMICO quando o ganho estouraria o pico e o QTG saia a -15,8 LUFS; o alimiter a 48 kHz nao via os picos
    entre amostras, que o AAC devolve. Aqui: ganho LINEAR ate' o alvo -> limitador a 192 kHz com teto -2,5 dBFS ->
    AAC -> mede o MP4 (I e true peak). Pico acima de `tp_max`: baixa so' o teto; I fora de 0,3 LU: corrige o ganho.
    Ate' `voltas` passadas. Grava `saida` e devolve (I, TP, voltas)."""
    i0, _, _ = _medir_lufs(mix)
    g, teto, i, tp = alvo_i - i0, tp_max - 0.6, None, None   # r2: teto -2,1 (com -2,5 o limitador comia o ganho: -14,4 em 4 voltas)
    for volta in range(1, voltas + 1):
        filtro = (f"volume={g:.2f}dB,aresample=192000,alimiter=limit={10 ** (teto / 20.0):.4f}:attack=1:release=50:level=0,"
                  "aresample=48000")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mudo, "-i", mix, "-c:v", "copy", "-af", filtro,
                        "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-shortest", saida], check=True)
        i, _, tp = _medir_lufs(saida)
        print(f"[web] master aac volta {volta}: {i:.1f} LUFS, pico {tp:.1f} dBTP (ganho {g:+.1f} dB, teto {teto:.1f})")
        ok_tp, ok_i = tp <= tp_max, abs(i - alvo_i) <= 0.3
        if ok_tp and ok_i:
            break
        if not ok_tp:
            teto -= (tp - tp_max) + 0.2
        elif tp < tp_max - 0.4:
            teto = min(tp_max - 0.3, teto + (tp_max - 0.3 - tp))
        if not ok_i:
            g += 1.5 * (alvo_i - i)                          # o limitador devolve ~2/3 do ganho pedido
    return i, tp, volta


def _comprimir_pausas(wav, marcas, dur, maximo=0.16, piso_db=-38.0):
    """16/12 (ritmo v2, QTG): encurta para `maximo` cada pausa INTERNA da voz que passe disso -- o Chatterbox para
    ~0,3-0,8 s em "Pero..." e entre frases, e era isso (mais o piso de troca) que deixava o seg 4-6 mudo.
    r2 (16/12, amostras ivc/ive): as marcas vem do whisper, que estica a palavra por cima da pausa (marcas coladas),
    entao a pausa e' achada no PROPRIO audio: janelas de 5 ms com RMS abaixo do limiar (o menor entre `piso_db` e
    p90 da fala - 28 dB, nunca abaixo de -50 dBFS). So' trecho mudo ENTRE som e som (a ponta final fica para o
    `_acelerar`); o corte e' no meio da pausa e as marcas andam junto. Devolve (marcas, dur). Sem marcas, nao mexe."""
    import numpy as np
    if not marcas or len(marcas) < 2 or not os.path.exists(wav):
        return marcas, dur
    with wave.open(wav) as w:
        p, sr = w.getparams(), w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2")
    if p.nchannels != 1 or p.sampwidth != 2 or not len(x):
        return marcas, dur
    h = max(1, int(sr * 0.005)); nq = len(x) // h
    if nq < 4:
        return marcas, dur
    q = x[:nq * h].astype(np.float32).reshape(nq, h) / 32768.0
    db = 20 * np.log10(np.sqrt(np.mean(q ** 2, axis=1)) + 1e-9)
    limiar = max(-50.0, min(float(piso_db), float(np.percentile(db, 90)) - 28.0))
    mudo = db < limiar
    cortes, i = [], 0
    while i < nq:
        if not mudo[i]:
            i += 1
            continue
        j = i
        while j < nq and mudo[j]:
            j += 1
        a, b = i * h / float(sr), j * h / float(sr)
        if i > 0 and j < nq and b - a > maximo + 0.04:
            cortes.append((a + maximo / 2.0, b - maximo / 2.0))
        i = j
    if not cortes:
        return marcas, dur
    partes, ant = [], 0
    for c0, c1 in cortes:
        partes.append(x[ant:int(round(c0 * sr))]); ant = int(round(c1 * sr))
    partes.append(x[ant:])
    y = np.concatenate(partes)
    with wave.open(wav, "wb") as o:
        o.setparams(p)
        o.writeframes(y.astype("<i2").tobytes())

    def anda(t):
        return t - sum(min(c1, t) - c0 for c0, c1 in cortes if t > c0)
    novas = [dict(m, inicio_s=round(anda(float(m["inicio_s"])), 3), fim_s=round(anda(float(m["fim_s"])), 3)) for m in marcas]
    return novas, len(y) / float(sr)


def _silencio(caminho, dur, sr=SFX.SR):
    with wave.open(caminho, "w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b"\x00\x00" * int(dur * sr))
    return caminho


def _aparar_inicio(wav, marcas, folga=0.03):
    """Corta o silencio que a voz traz ANTES da 1a palavra (23/10, retencao: o
    TTS abre com 0,2-0,5 s de nada, e na cena 1 isso e' o gancho mudo enquanto
    o feed decide). Usa a marca da 1a palavra; sem marcas, nao mexe."""
    if not marcas:
        return marcas, None
    ini = float(marcas[0].get("inicio_s", 0))
    if ini <= folga + 0.06:
        return marcas, None
    corte = ini - folga
    with wave.open(wav) as w:
        p, sr, n = w.getparams(), w.getframerate(), w.getnframes()
        w.setpos(min(n, int(corte * sr)))
        resto = w.readframes(n)
    with wave.open(wav, "wb") as o:
        o.setparams(p)
        o.writeframes(resto)
    novas = [dict(m, inicio_s=max(0.0, float(m["inicio_s"]) - corte), fim_s=max(0.0, float(m["fim_s"]) - corte)) for m in marcas]
    with wave.open(wav) as w:
        return novas, w.getnframes() / float(w.getframerate())


def _acelerar(wav, marcas, dur, wps_alvo, maximo=1.35, fator=None):
    """01/12 (realce): fala no ritmo da referencia (~170 palavras/min). Mede a taxa da cena (palavras pelo
    trecho falado, da 1a a ultima marca), acelera com `atempo` (muda a velocidade, NAO o tom) pelo fator que
    leva a taxa ao alvo, limitado a 1,0..`maximo`, e corta o silencio depois da ultima palavra. As marcas
    acompanham. Devolve (marcas, dur, fator). Sem marcas ou com erro, nao mexe.
    `fator` dado (fator_global, 01/12 r2): usa esse, igual para o video todo -- por cena, a cena que ja' vinha
    rapida ficava rapida e o video passava do alvo (zack1: 194 palavras/min)."""
    if not marcas or not os.path.exists(wav):
        return marcas, dur, 1.0
    a, b = float(marcas[0]["inicio_s"]), float(marcas[-1]["fim_s"])
    falado = max(0.3, b - a)
    if fator is None:
        fator = max(1.0, min(float(maximo), wps_alvo / (len(marcas) / falado)))
    fim = min(dur, b + 0.05)
    saida = wav + ".rapido.wav"
    filtro = f"atrim=0:{fim:.3f}" + (f",atempo={fator:.4f}" if abs(fator - 1.0) > 0.005 else "")
    with wave.open(wav) as w:
        sr = w.getframerate()
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", wav, "-af", filtro, "-ar", str(sr), "-ac", "1", saida], check=True)
    os.replace(saida, wav)
    with wave.open(wav) as w:
        nova = w.getnframes() / float(w.getframerate())
    novas = [dict(m, inicio_s=round(float(m["inicio_s"]) / fator, 3), fim_s=round(min(float(m["fim_s"]) / fator, nova), 3))
             for m in marcas]
    return novas, nova, fator


def fator_global(trechos, respiro, wps_alvo, minimo=0.92, maximo=1.35):
    """01/12 r2 (realce): UM fator de atempo para o video inteiro. `trechos` = [(n_palavras, fala_s)] por cena,
    fala_s = da 0 (inicio ja' aparado) ao fim da ultima palavra + 0,05. Escolhe f tal que
    palavras / (soma(fala_s)/f + respiros) = alvo; limitado a minimo..maximo (abaixo de 1 = desacelera de leve)."""
    n = sum(k for k, _ in trechos)
    fala = sum(d for _, d in trechos)
    if not n or fala <= 0:
        return 1.0
    livre = n / float(wps_alvo) - respiro * len(trechos)
    if livre <= 0.5:
        return float(maximo)
    return round(max(float(minimo), min(float(maximo), fala / livre)), 4)


# 30/11: MERGULHO -- a linha do tempo sai dos ITENS (o roteiro nao tem cenas): unidade 2,0 s, cada objeto
# 2,0-2,6 s (salto maior, cena maior) e o fecho 3,6 s. Igual a `MERGULHO.linhaDoTempo` (estilos/mergulho.js).
MERGULHO_UNIDADE_S, MERGULHO_FINAL_S = 2.0, 3.6
# 18/12 (intervencao Size Dive, SD-2, ee2-sd-002): `spec.mergulho_unidade_s` (opcional) encurta SO' a cena da unidade
# (o 1o salto vem mais cedo), entre 1,2 e 2,0 s. Sem a chave = 2,0 s, o video de sempre. Igual a `durUnidade` do js.
MERGULHO_UNIDADE_MIN_S = 1.2
# Com a mesma chave, o master linear do mergulho mira -14 LUFS (meta geral) em vez dos -13,5 do estilo: so' o ganho
# linear medido muda (-0,5 dB); o limitador de pico e' o mesmo e trabalha menos, o crescendo fica.
MERGULHO_SD_ALVO_I = -14.0


def _unidade_mergulho_s(spec):
    try:
        v = float(spec.get("mergulho_unidade_s") or 0)
    except (TypeError, ValueError):
        v = 0.0
    if not v > 0:
        return MERGULHO_UNIDADE_S
    return round(max(MERGULHO_UNIDADE_MIN_S, min(MERGULHO_UNIDADE_S, v)), 3)


def _alvo_master_mergulho(spec, est, alvo_ln):
    """O loudnorm-alvo do master linear: so' o mergulho COM `mergulho_unidade_s` troca o I para MERGULHO_SD_ALVO_I
    (e anota `spec.master`); qualquer outro caso devolve `alvo_ln` intacto."""
    if est != "mergulho" or not spec.get("mergulho_unidade_s"):
        return alvo_ln
    novo = re.sub(r"\bI=-?[\d.]+", f"I={MERGULHO_SD_ALVO_I:g}", alvo_ln)
    spec["master"] = {"versao": "linear-sd-20261218", "alvo": novo}
    return novo
# r2 (01/12): o limitador do master come ~1/3 da faixa dinamica; -7 dB dava LRA 1,8-3,6 (ref.: 4,8)
MERGULHO_CRESCENDO_DB = 12.0


def _cenas_mergulho(spec):
    import math
    un = spec.get("unidade") or {}
    ant = float(un.get("tamanho_m") or 0.005)
    cenas = [{"acao": "unidade", "item": 0, "dur_s": _unidade_mergulho_s(spec)}]
    j = 0
    for it in spec.get("itens") or []:
        try:
            s = float((it or {}).get("tamanho_m"))
        except (TypeError, ValueError):
            continue
        if not s > ant * 1.05:
            continue
        j += 1
        d = max(2.0, min(2.6, 2.0 + 0.1 * math.log10(max(1.0, s / ant))))
        cenas.append({"acao": "item", "item": j, "dur_s": round(d, 3), "texto": str(it.get("nome") or "")})
        ant = s
    cenas.append({"acao": "final", "dur_s": MERGULHO_FINAL_S, "texto": str((spec.get("final") or {}).get("pergunta") or "")})
    return cenas


def trilha_crescendo(spec, tmp, semente, genero="epico"):
    """30/11 (MERGULHO, mudo): a trilha e' a protagonista e cresce do inicio ao fecho, como na referencia
    (LRA ~5): -7 dB no 1o segundo ate' 0 dB quando o texto final entra, segura ate' o fim. Sem ducking (nao ha voz)."""
    try:
        import numpy as np
        import trilha_biblioteca as TB
        dur = float(spec["dur_s"]) + 0.5
        a, rot = TB.faixa_para(genero, semente, dur, os.path.join(tmp, "m-faixa.wav"))
        if not a:
            return None
        x, sr = SFX._ler_wav(a)
        n = int(dur * sr)
        x = np.resize(x, n).astype(np.float32)
        tt = np.arange(n) / float(sr)
        fim = next((c["ini"] for c in spec["cenas"] if c.get("acao") == "final"), dur - 3.6)
        k = np.clip(tt / max(1.0, fim), 0, 1)
        g = 10 ** ((-MERGULHO_CRESCENDO_DB + MERGULHO_CRESCENDO_DB * k ** 1.3) / 20.0)
        sai = np.clip((dur - 0.3 - tt) / 0.6, 0, 1)
        y = x * g * (0.15 + 0.85 * sai)
        y *= 0.9 / max(1e-6, float(np.max(np.abs(y))))
        dst = os.path.join(tmp, "m-crescendo.wav")
        with wave.open(dst, "wb") as f:
            f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr); f.writeframes((y * 32767).astype("<i2").tobytes())
        print(f"[musica] mergulho: crescendo -{MERGULHO_CRESCENDO_DB:g} -> 0 dB ({rot})")
        return dst
    except Exception as e:                                   # noqa: BLE001 -- trilha e' melhoria
        print(f"[musica] mergulho: sem crescendo ({e})")
        return None


def _board_quiz(spec):
    return str(spec.get("molde") or "").lower().startswith("board")


def _num(v, d):
    try:
        return float(v) if v is not None and v != "" else d
    except (TypeError, ValueError):
        return d


SEQ_QUIZ_S, SEQ_CONTA_S, MEMO_QUIZ_S = 0.3, 0.12, 2.5   # v5: iguais aos do quiz.js (SEQ_S, SEQ_CONTA_S, MEMO_S)


def _h_quiz(spec, k):
    return int(hashlib.sha1(f"{spec.get('semente') or spec.get('fila_id') or 'quiz'}:{k}".encode("utf-8")).hexdigest()[:8], 16)


def _revela_quiz(spec, c):
    """v5 (13/12/2026): revelacao por cena -- 'ache os N' e diferencas circulam um alvo a cada SEQ_QUIZ_S; a contagem
    numera um a um. O quiz.js le c['revela_s'] (fixado aqui) para o desenho bater com o som."""
    if c.get("revela_s") is not None:
        return max(0.3, min(4.0, _num(c.get("revela_s"), REVELA_QUIZ_S)))
    n = int(_num(c.get("alvos"), 1))
    mec = c.get("mecanica")
    if mec == "contagem":
        d = 1.0 + SEQ_CONTA_S * n
    elif mec != "memoria" and n > 1:
        d = 0.5 + SEQ_QUIZ_S * n
    else:
        d = _num(spec.get("revela_s"), REVELA_QUIZ_S)
    return max(0.3, min(4.0, d))


def _preparar_quiz(spec):
    """quiz v4: corta as cenas (3 rodadas ou 1 board), fixa revela_s/fim_s no spec (o quiz.js le os mesmos) e tira o
    encerramento antigo (cta_s). Devolve a lista de cenas que vale."""
    board = _board_quiz(spec)
    lim = 1 if board else max(1, int(_num(spec.get("rodadas_max"), RODADAS_QUIZ_MAX)))
    spec["cenas"] = (spec.get("cenas") or [{}])[:lim]
    spec["revela_s"] = max(0.3, min(2.5, _num(spec.get("revela_s"), 1.0 if board else REVELA_QUIZ_S)))
    spec["fim_s"] = max(0.0, min(3.0, _num(spec.get("fim_s"), 0.0 if board else FIM_QUIZ_S)))
    spec.pop("cta_s", None)
    if not board:
        for k, c in enumerate(spec["cenas"]):
            mec = c.get("mecanica")
            if mec == "contagem":
                c["alvos"] = max(3, min(14, int(_num(c.get("alvos"), 6 + _h_quiz(spec, f"conta{k}") % 7))))
            elif mec == "diferencas":
                c["alvos"] = max(1, min(5, int(_num(c.get("alvos"), 3))))
            elif mec == "memoria":
                c["alvos"] = 1
                c["memo_s"] = max(1.0, min(6.0, _num(c.get("memo_s"), MEMO_QUIZ_S)))
            elif c.get("alvos") is not None:
                c["alvos"] = max(1, min(6, int(_num(c.get("alvos"), 1))))
            c["revela_s"] = round(_revela_quiz(spec, c), 3)
        spec["loop_s"] = max(0.0, min(1.5, _num(spec.get("loop_s"), 0.0)))
    return spec["cenas"]


def _tempo_quiz(spec, k):
    if _board_quiz(spec):
        return max(3.0, min(12.0, _num(spec.get("board_s"), BOARD_QUIZ_S)))
    c = (spec.get("cenas") or [{}])[min(k, len(spec.get("cenas") or [{}]) - 1)]
    if c.get("tempo_s") is not None:
        return max(2.0, min(20.0, _num(c.get("tempo_s"), PISO_QUIZ_S[-1])))
    tempos = spec.get("tempos_s")
    if isinstance(tempos, list) and tempos:
        return max(2.0, min(20.0, _num(tempos[min(k, len(tempos) - 1)], PISO_QUIZ_S[-1])))
    return PISO_QUIZ_S[min(k, len(PISO_QUIZ_S) - 1)]


def _fim_quiz(spec):
    """Respiro final do quiz: fim_s (v4) ou, em spec que ainda traga, cta_s (o quiz.js faz o mesmo)."""
    return _num(spec.get("fim_s"), _num(spec.get("cta_s"), 0.0)) + (0.0 if _board_quiz(spec) else _num(spec.get("loop_s"), 0.0))


def _relogio_quiz(spec, c):
    """Instante em que a busca da cena acaba e a revelacao comeca (igual ao quiz.js)."""
    ultima = c is spec["cenas"][-1]
    if _board_quiz(spec) and spec.get("revelar_final") is False:
        return c["fim"]
    rev = _num(spec.get("revela_s"), 1.3) if _board_quiz(spec) else _revela_quiz(spec, c)
    return c["fim"] - rev - (_fim_quiz(spec) if ultima else 0.0)


CANAL_MINI = "1b4f4574-77e2-5c30-8245-93f3b00e0407"


def _teste_abertura_mini(spec):
    """23/12 (dono: "4 sim"): teste ee3-mini-abertura. Metade dos videos do MINI sai SEM o insert T524 (1,2 s de objeto
    solto em fundo liso) e ja' comeca na cena 1. O sorteio e' pelo fila_id (sha1 par = sem), entao da' para saber o braco
    de qualquer video depois. `sem_feed524` ja' no spec manda no sorteio."""
    if spec.get("cell_id") != CANAL_MINI or spec.get("estilo") != "lowpoly":
        return
    if "sem_feed524" not in spec:
        import hashlib
        spec["sem_feed524"] = int(hashlib.sha1(str(spec.get("fila_id") or "").encode()).hexdigest(), 16) % 2 == 0
    print(f"[web] teste ee3-mini-abertura: {'B sem' if spec['sem_feed524'] else 'A com'} a abertura T524")


def linha_do_tempo(spec, tmp, modo_tts, fmt=None):
    """Duracao de cada cena e, nos narrados, a voz e as palavras."""
    _teste_abertura_mini(spec)
    if spec.get("estilo") == "mergulho":
        spec["cenas"] = _cenas_mergulho(spec)
        spec["narrado"] = False
    cenas, t, palavras, faixas, respiros = spec["cenas"], 0.0, [], [], []
    narrado = bool(spec.get("narrado"))
    fmt = fmt or {}
    rapido = spec.get("estilo") == "realce"
    rv2 = _ritmo_v2(spec)
    viva = _cena2_viva(spec)
    fatores = []
    if narrado:
        from palito_v5 import sintetizar, juntar_com_respiro
        voz_cfg = dict(spec.get("voz") or {})
        sintese = []
        for i, c in enumerate(cenas):
            texto = str(c.get("texto") or "").strip()
            wav = os.path.join(tmp, f"n{i}.wav")
            if texto:
                marcas, dur = sintetizar(texto, voz_cfg, wav, modo_tts)
                try:
                    if wav.endswith(".wav") and os.path.exists(wav):
                        marcas, d2 = _aparar_inicio(wav, marcas)
                        if d2:
                            print(f"[voz] cena {i}: {dur - d2:.2f} s de silencio cortados antes da 1a palavra")
                            dur = d2
                except Exception as e:                       # noqa: BLE001 -- aparar e' bonus, nunca derruba
                    print(f"[voz] cena {i}: nao aparei o inicio ({e})")
                if rv2 or viva:
                    try:
                        marcas, d3 = _comprimir_pausas(wav, marcas, dur, (RITMO_V2 if rv2 else CENA2_VIVA)["pausa_max_s"])
                        if d3 < dur - 0.01:
                            print(f"[voz] cena {i}: ritmo v2, {dur - d3:.2f} s de pausa interna cortados")
                        dur = d3
                    except Exception as e:                   # noqa: BLE001 -- compressao e' bonus, nunca derruba
                        print(f"[voz] cena {i}: nao comprimi as pausas ({e})")
            else:
                marcas, dur = [], float(c.get("dur_s") or 1.5)
                _silencio(wav, dur)
            sintese.append((wav, marcas, dur, bool(texto)))
        f_video = None
        wps = float(fmt.get("wpm_alvo") or 170) / 60.0
        if rapido:
            resp0 = min(0.08, max(0.0, float(fmt.get("respiro_s", 0.06))))
            trechos = [(len(m), min(d, float(m[-1]["fim_s"]) + 0.05)) for _, m, d, tem in sintese if tem and m]
            f_video = fator_global(trechos, resp0, wps, float(fmt.get("atempo_min") or 0.92),
                                   float(fmt.get("atempo_max") or 1.35))
        if rv2:
            wps = RITMO_V2["wpm_alvo"] / 60.0
            trechos = [(len(m), min(d, float(m[-1]["fim_s"]) + 0.05)) for _, m, d, tem in sintese if tem and m]
            f_video = fator_global(trechos, RITMO_V2["respiro_s"], wps, RITMO_V2["atempo_min"], RITMO_V2["atempo_max"])
        for i, c in enumerate(cenas):
            wav, marcas, dur, tem = sintese[i]
            if (rapido or rv2) and tem:
                try:
                    marcas, dur, f = _acelerar(wav, marcas, dur, wps, float(fmt.get("atempo_max") or 1.35), fator=f_video)
                    fatores.append(f)
                except Exception as e:                   # noqa: BLE001 -- voz no ritmo original, nunca derruba
                    print(f"[voz] cena {i}: sem atempo ({e})")
            elif viva and tem:
                try:   # cena 2 viva (r3): sem atempo, so' corta a cauda muda depois da ultima palavra (virava 0,3 s na troca)
                    marcas, dur, _ = _acelerar(wav, marcas, dur, 1.0, 1.0, fator=1.0)
                except Exception as e:                   # noqa: BLE001 -- cauda e' bonus, nunca derruba
                    print(f"[voz] cena {i}: nao cortei a cauda ({e})")
            for m in marcas or []:
                palavras.append({"palavra": m.get("palavra", ""), "ini": round(t + float(m["inicio_s"]), 3), "fim": round(t + float(m["fim_s"]), 3)})
            # 14/11 (dono: "temos que ter um limite minimo de tempo de troca -- no video de Jupiter as trocas foram tao
            # rapidas que nao deu para compreender"): cena curta ganha respiro ate' o minimo do estilo (silencio de verdade)
            resp = max(PAUSA_NARRADO, MIN_TROCA_S.get(spec.get("estilo"), 0) - dur)
            if rapido:
                # realce (01/12): a referencia emenda os planos -- respiro <= 0,08 s e sem piso de troca
                resp = min(0.08, max(0.0, float(fmt.get("respiro_s", 0.06))))
            if rv2:
                resp = max(RITMO_V2["respiro_s"], RITMO_V2["min_troca_s"] - dur)
            if viva:
                resp = max(CENA2_VIVA["respiro_s"], CENA2_VIVA["min_troca_s"] - dur)
            c["ini"], c["fim"] = round(t, 3), round(t + dur + resp, 3)
            t = c["fim"]; faixas.append(wav); respiros.append(resp)
        voz = juntar_com_respiro(faixas, respiros, os.path.join(tmp, "voz.wav"), tmp)
        if fatores:
            n_pal = len(palavras)
            print(f"[voz] {'ritmo v2' if rv2 else 'realce'}: atempo {min(fatores):.2f}..{max(fatores):.2f}; "
                  f"{n_pal} palavras em {t:.1f} s = {60.0 * n_pal / max(t, 0.1):.0f} palavras/min")
    else:
        quiz = spec.get("estilo") == "quiz" and bool(cenas)
        if quiz:
            cenas = _preparar_quiz(spec)
        for k, c in enumerate(cenas):
            dur = float(c.get("dur_s") or 2.5)
            texto = str(c.get("texto") or "")
            if texto and (c.get("acao") == "cartela" or spec.get("estilo") == "pixel"):
                dur = max(dur, len(texto) / CPS_LEITURA + 1.0)
            if quiz:
                dur = _tempo_quiz(spec, k)
                if k == len(cenas) - 1:
                    dur += _fim_quiz(spec)
            elif k == len(cenas) - 1 and spec.get("cta_s"):
                dur += float(spec["cta_s"])
            c["ini"], c["fim"] = round(t, 3), round(t + dur, 3)
            t = c["fim"]
        voz = _silencio(os.path.join(tmp, "voz.wav"), t)
    spec["dur_s"] = round(t, 3)
    spec["palavras"] = palavras
    if viva and narrado:
        a = _atraso_esquema(spec, palavras)
        if a > 0:
            cenas[1]["esq_atraso"] = a
            print(f"[web] cena 2 viva: infografico entra {a:.2f} s depois da abertura da cena 2")
    return voz


def _notas(eventos, dur_s, destino, sr=SFX.SR):
    """As batidas da simulacao (estilos/fisica.js) viram MUSICA: uma nota de
    timbre de marimba/sino por batida, na altura que a simulacao mandou (a
    melodia do spec, em ciclo). E' a trilha desses videos -- o nicho vive disso."""
    import numpy as np
    n = int((dur_s + 1.0) * sr)
    x = np.zeros(n, dtype=np.float32)
    tt = np.arange(int(0.9 * sr)) / sr
    for e in eventos:
        i = int(float(e.get("t", 0)) * sr)
        if i >= n:
            continue
        f0 = 440.0 * 2 ** ((float(e.get("nota", 72)) - 69) / 12.0)
        env = np.exp(-tt * (5.5 if not e.get("forte") else 2.5))
        tom = (np.sin(2 * np.pi * f0 * tt) + 0.35 * np.sin(2 * np.pi * f0 * 2.01 * tt) + 0.12 * np.sin(2 * np.pi * f0 * 3.98 * tt)) * env
        g = 0.32 if e.get("forte") else 0.22
        m = min(len(tom), n - i)
        x[i:i + m] += (tom[:m] * g).astype(np.float32)
    pico = float(np.max(np.abs(x))) if len(x) else 0.0
    if pico > 0.95:
        x = np.tanh(x * 1.2) / np.tanh(1.2) * 0.95
    with wave.open(destino, "w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((np.clip(x, -1, 1) * 32000).astype("<i2").tobytes())
    return destino


def trilha_quiz(spec, tmp, semente):
    """14/11 (dono: "comece com musica calma e conforme o tempo acabar deixe mais serio, para atiçar a agonia"):
    duas faixas da biblioteca -- uma CALMA (lofi) e uma de SUSPENSE -- e uma curva de tensao por nivel: comeca calma,
    a tensao sobe conforme o cronometro acaba (e cada nivel comeca um pouco mais tenso que o anterior), cai na
    revelacao e no encerramento. Devolve o WAV pronto ou None (ai o mixador usa a trilha normal)."""
    try:
        import numpy as np
        import wave
        import trilha_biblioteca as TB
        dur = float(spec["dur_s"]) + 0.5
        if spec.get("revela_s") is not None:
            return _trilha_quiz_v4(spec, tmp, semente, dur, np, wave, TB)
        a, _ = TB.faixa_para("lofi", semente, dur, os.path.join(tmp, "q-calma.wav"))
        b, _ = TB.faixa_para("suspense", semente, dur, os.path.join(tmp, "q-tensa.wav"))
        if not a or not b:
            return None
        ca, sra = SFX._ler_wav(a)
        cb, srb = SFX._ler_wav(b)
        if srb != sra:
            cb = np.interp(np.arange(int(len(cb) * sra / srb)) * (srb / sra), np.arange(len(cb)), cb).astype(np.float32)
        n = int(dur * sra)
        ca = np.resize(ca, n).astype(np.float32); cb = np.resize(cb, n).astype(np.float32)
        tt = np.arange(n) / float(sra)
        w = np.zeros(n, dtype=np.float32)
        cenas = spec["cenas"]; N = max(1, len(cenas))
        for k, c in enumerate(cenas):
            ultima = k == N - 1
            fim_rel = c["fim"] - 1.3 - (float(spec.get("cta_s") or 0) if ultima else 0)
            m = (tt >= c["ini"]) & (tt < fim_rel)
            x = (tt[m] - c["ini"]) / max(0.5, fim_rel - c["ini"])
            base = 0.12 * k / max(1, N - 1)
            w[m] = np.clip(base + (1 - base) * x ** 1.6, 0, 1)
            r = (tt >= fim_rel) & (tt < c["fim"])          # revelacao: alivio rapido
            w[r] = np.clip(1 - (tt[r] - fim_rel) / 0.6, 0.1, 1)
        # suaviza (sem degrau audivel)
        k = max(1, int(0.25 * sra)); w = np.convolve(w, np.ones(k) / k, mode="same").astype(np.float32)
        rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-9)
        cb *= rms(ca) / rms(cb)                             # mesmo volume percebido nas duas
        out = ca * (1 - 0.9 * w) + cb * (0.25 + 0.9 * w) * w
        out *= 0.9 / max(1e-6, float(np.max(np.abs(out))))
        dst = os.path.join(tmp, "q-trilha.wav")
        with wave.open(dst, "wb") as f:
            f.setnchannels(1); f.setsampwidth(2); f.setframerate(sra); f.writeframes((out * 32767).astype("<i2").tobytes())
        print(f"[musica] quiz: calma -> tensa por nivel ({N} niveis)")
        return dst
    except Exception as e:                                   # noqa: BLE001 -- trilha e' melhoria
        print(f"[musica] quiz: sem curva de tensao ({e})")
        return None


def _trilha_quiz_v4(spec, tmp, semente, dur, np, wave, TB):
    """quiz v4 (08/12/2026): UMA faixa leve e animada, genero sorteado pela semente em TRILHAS_QUIZ (7 generos x 5
    faixas, contra o lofi->suspense igual em todo video); afunda ~5 dB na revelacao para o "plim" sobressair."""
    h = int(hashlib.sha1(str(semente).encode("utf-8")).hexdigest()[:8], 16)
    genero = str(spec.get("trilha_genero") or "") or TRILHAS_QUIZ[h % len(TRILHAS_QUIZ)]
    a, rot = TB.faixa_para(genero, semente, dur, os.path.join(tmp, "q-trilha-v4.wav"))
    if not a:
        return None
    x, sr = SFX._ler_wav(a)
    n = int(dur * sr)
    x = np.resize(x, n).astype(np.float32)
    tt = np.arange(n) / float(sr)
    g = np.ones(n, dtype=np.float32)
    for c in spec["cenas"]:
        r0 = _relogio_quiz(spec, c)
        m = (tt >= r0) & (tt < min(c["fim"], r0 + 0.7))
        g[m] = 0.55
    k = max(1, int(0.06 * sr)); g = np.convolve(g, np.ones(k) / k, mode="same").astype(np.float32)
    out = x * g
    out *= 0.9 / max(1e-6, float(np.max(np.abs(out))))
    dst = os.path.join(tmp, "q-trilha.wav")
    with wave.open(dst, "wb") as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr); f.writeframes((out * 32767).astype("<i2").tobytes())
    print(f"[musica] quiz v4: {rot}")
    return dst


def _sons_realce(spec):
    """Os efeitos do `realce` pelo preset (EFEITO_REALCE): corte, mergulho, entrada/saida do corpo."""
    tab = EFEITO_REALCE.get(spec.get("preset")) or EFEITO_REALCE["zack"]
    dentro = lambda c: str(c.get("tipo") or c.get("acao") or "") in ("macro", "corte_anatomico")
    ev, cenas = [{"nome": n, "t": t, "ganho": g} for n, t, g in tab.get("_inicio", [])], spec["cenas"]
    for i, c in enumerate(cenas):
        d = c["fim"] - c["ini"]
        if i and not c.get("subplano"):
            for nome, dt, g in tab.get("_troca", []):
                ev.append({"nome": nome, "t": round(max(0.0, c["ini"] + dt), 3), "ganho": g})
            if dentro(c) and not dentro(cenas[i - 1]) and str(cenas[i - 1].get("camera")) != "mergulho":
                for nome, fr, g in tab.get("_entra_dentro", []):
                    ev.append({"nome": nome, "t": round(c["ini"] + fr * d, 3), "ganho": g})
            if not dentro(c) and dentro(cenas[i - 1]):
                for nome, fr, g in tab.get("_sai", []):
                    ev.append({"nome": nome, "t": round(c["ini"] + fr * d, 3), "ganho": g})
        if not c.get("subplano"):
            for nome, fr, g in tab.get(str(c.get("camera") or ""), []):
                ev.append({"nome": nome, "t": round(c["ini"] + fr * d, 3), "ganho": g})
        for nome in (c.get("sfx") or []):
            ev.append({"nome": nome, "t": c["ini"] + 0.05, "ganho": 0.6})
    return ev


def eventos_sonoros(spec):
    if spec.get("estilo") == "realce":
        return _sons_realce(spec)
    ev = []
    por_acao = EFEITO_DA_ACAO.get(spec.get("estilo"), {})
    for c in spec["cenas"]:
        d = c["fim"] - c["ini"]
        for nome, frac, ganho in por_acao.get(c.get("acao_desenhada") or c.get("acao"), []):
            ev.append({"nome": nome, "t": c["ini"] + frac * d, "ganho": ganho})
        for nome in (c.get("sfx") or []):
            ev.append({"nome": nome, "t": c["ini"] + 0.05, "ganho": 0.9})
        # 14/11 (dono: "cada entrada de informacao tem efeito sonoro"): o esquema da cena (lowpoly) -- um som por item que
        # entra, no MESMO tempo em que o motor desenha (ini + 0,35 + j*0,55); sem esquema, o cartao do numero (0,25 s)
        esq = c.get("esquema") if isinstance(c.get("esquema"), dict) else None
        if esq:
            itens = esq.get("itens") if isinstance(esq.get("itens"), list) else []
            atr = float(c.get("esq_atraso") or 0)   # 17/12 cena 2 viva: o infografico entra depois da consequencia
            c_orig = c
            if atr > 0:
                c = dict(c, ini=c["ini"] + atr)
            if esq.get("tipo") == "medidor":
                ev.append({"nome": "whoosh", "t": c["ini"] + 0.35, "ganho": 0.5}); ev.append({"nome": "plim", "t": c["ini"] + 1.35, "ganho": 0.6})
            for j, it in enumerate(itens[:4]):
                t_ = c["ini"] + 0.35 + j * 0.55
                fl = (it or {}).get("fluxo") if isinstance(it, dict) else None
                nome = "gole" if fl == "entra" else "whoosh" if (fl == "sai" or esq.get("tipo") == "barras") else "pop"
                if t_ < c["fim"] - 0.2:
                    ev.append({"nome": nome, "t": round(t_, 3), "ganho": 0.65})
                    if esq.get("tipo") == "corpo":
                        ev.append({"nome": "pop", "t": round(t_ + 0.12, 3), "ganho": 0.45})   # a etiqueta que entra
            if esq.get("balanco") and itens:
                ev.append({"nome": "plim", "t": round(c["ini"] + 0.35 + min(4, len(itens)) * 0.55 + 0.4, 3), "ganho": 0.6})
            if esq.get("tipo") == "reacao":   # uma entrada sonora por FASE, no tempo em que o motor desenha
                fases = [f for f in (esq.get("fases") or []) if isinstance(f, dict)][:4]; D = c["fim"] - c["ini"]; n = max(1, len(fases))
                SOM = {"nuvem": [("whoosh", 0, 0.6)], "superficie": [("pop", 0, 0.65)], "oxigenio": [("pop", 0, 0.55), ("pop", 0.25, 0.45)],
                       "ignicao": [("whoosh", 0, 0.7), ("thud", 1.5, 0.8)], "pressao": [("tremido", 0, 0.8), ("thud", 1.25, 1.0)]}
                for j, f in enumerate(fases):
                    t0 = c["ini"] + 0.25 + j * max(0.9, (D - 0.6) / n)
                    for nome, dt, g in SOM.get(f.get("f"), [("pop", 0, 0.6)]):
                        if t0 + dt < c["fim"]:
                            ev.append({"nome": nome, "t": round(t0 + dt, 3), "ganho": g})
            if esq.get("tipo") in ("corpo", "passos", "barras", "medidor"):
                ev.append({"nome": "whoosh", "t": round(c["ini"] + 0.02, 3), "ganho": 0.55})          # a tela de infografico entra
            if esq.get("tipo") == "barras" and itens:
                ev.append({"nome": "plim", "t": round(c["ini"] + 0.35 + (min(3, len(itens)) - 1) * 0.55 + 0.6, 3), "ganho": 0.55})
            c = c_orig
        elif spec.get("estilo") == "lowpoly" and (c.get("hud") or re.search(r"\d", str(c.get("texto") or ""))):
            ev.append({"nome": "pop", "t": c["ini"] + 0.25, "ganho": 0.6})
        # quiz: um tique por segundo do cronometro e o "plim" da resposta
        if spec.get("estilo") == "quiz":
            # quiz v4 (08/12/2026): toc de madeira (14/11) a 2 por segundo que ACELERA para 4/s no ultimo 1 s; no board
            # 1/s (o anel conta 6..1). "plim" forte quando o circulo comeca; whoosh curto no corte seco de rodada.
            fim_relogio = _relogio_quiz(spec, c)
            board = _board_quiz(spec)
            if c is not spec["cenas"][0]:
                ev.append({"nome": "whoosh", "t": round(c["ini"], 3), "ganho": 0.45})
            tt = c["ini"] + (1.0 if board else 0.25)
            som = spec.get("som") if isinstance(spec.get("som"), dict) else {}
            tique = str(som.get("tique") or "tique")
            revela_som = str(som.get("revela") or "plim")
            while tique != "nenhum" and tt < fim_relogio - 0.05:
                tenso = fim_relogio - tt <= 1.0
                nome = ("tique_tenso" if tenso else "tique") if tique == "tique" else tique
                ev.append({"nome": nome, "t": round(tt, 3), "ganho": (0.55 if tenso else 0.5) * (0.6 if tique == "clique" else 1.0), "cadencia": True})
                tt += 1.0 if board else (0.25 if tenso else 0.5)
            if fim_relogio < c["fim"]:
                # o "sino" gravado tem pico alto e cauda longa: no ganho 1,0 o limitador do master segurava o video em -16 LUFS
                ev.append({"nome": revela_som, "t": round(fim_relogio + 0.05, 3), "ganho": {"sino": 0.45, "notificacao": 0.7}.get(revela_som, 1.0)})
                # v5: um som por alvo extra (mesmo passo do circulo no quiz.js); contagem: um "clique" por numero
                n = int(_num(c.get("alvos"), 1)) if not board else 1
                if c.get("mecanica") == "contagem":
                    for j in range(n):
                        ev.append({"nome": "pop", "t": round(fim_relogio + 0.12 + j * SEQ_CONTA_S, 3), "ganho": 0.55, "cadencia": True})
                else:
                    for j in range(1, n):
                        ev.append({"nome": "pop", "t": round(fim_relogio + 0.05 + j * SEQ_QUIZ_S, 3), "ganho": 0.75})
            if c.get("mecanica") == "memoria":
                ev.append({"nome": "whoosh", "t": round(c["ini"] + min(_num(c.get("memo_s"), MEMO_QUIZ_S), max(0.5, fim_relogio - c["ini"] - 0.8)), 3), "ganho": 0.7})
        # o "blip" de maquina de escrever do pixel: 1 a cada 3 letras
        if spec.get("estilo") == "pixel" and c.get("texto") and c.get("acao") != "batalha":
            for j in range(0, len(c["texto"]), 3):
                tt = c["ini"] + j / 32.0
                if tt < c["fim"]:
                    ev.append({"nome": "clique", "t": tt, "ganho": 0.35, "cadencia": True})
    # T272: impacto no quadro 0; o efeito varia com o motor e não dobra o existente.
    inicio = {"pixel": "susto", "quiz": "pop", "mecanismo": "metal", "micro": "pop",
              "escala": "pop", "linha_tempo": "pop"}.get(spec.get("estilo"), "thud")
    if not any(e.get("t") == 0 and e.get("nome") == inicio for e in ev):
        ev.insert(0, {"nome": inicio, "t": 0.0, "ganho": 0.75})
    return ev


def _tp_do_estilo(est, fmt):
    """Teto de pico do loudnorm do estilo, so' para quem o declara de proposito (realce); os outros seguem TP -2."""
    if est != "realce":
        return None
    m = re.search(r"TP=(-?[\d.]+)", str(fmt.get("loudnorm") or ""))
    return float(m.group(1)) if m else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--saida", required=True)
    ap.add_argument("--modo-tts", default=os.environ.get("MODO_TTS", "real"))
    a = ap.parse_args()
    spec = json.load(open(a.spec, encoding="utf-8-sig"))
    # T269: clima explícito, antes da imagem e da cama sonora (t269-v1).
    from sentido_visual import corrigir
    ajustes_visuais = corrigir(spec.get("estilo"), spec.get("cenas"))
    if ajustes_visuais:
        spec["sentido_visual"] = {"versao": "t269-v1", "ajustes": ajustes_visuais}
        print(f"[web] sentido_visual: {len(ajustes_visuais)} correção(ões)")
    est = spec.get("estilo")
    fmt = _formato(est, spec.get("preset"))
    spec.setdefault("w", 1080); spec.setdefault("h", 1920); spec.setdefault("fps", int(fmt.get("fps") or 30))
    spec.setdefault("narrado", bool(fmt.get("narrado")))
    tmp = tempfile.mkdtemp(prefix="web_")
    voz = linha_do_tempo(spec, tmp, a.modo_tts, fmt)
    print(f"[web] {est}: {len(spec['cenas'])} cenas, {spec['dur_s']:.1f} s, {'narrado' if spec['narrado'] else 'mudo'}")
    if est == "realce":
        # 01/12: a imagem de cada plano (url pronta, cache, Workers AI ou vizinha reenquadrada) vira arquivo
        # local em tmp/realce (o Chrome le file:// com --allow-file-access-from-files); DEPOIS o plano longo
        # vira subplanos (mesma imagem, outro enquadramento): o corte a cada ~2 s sem pagar outra imagem.
        import realce_imagens as RI
        rel = RI.preparar(spec, os.path.join(tmp, "realce"))
        n0 = len(spec["cenas"])
        RI.dividir_planos(spec, float(fmt.get("plano_max_s") or 2.4))
        spec["realce_imagens"] = {k: rel.get(k) for k in ("preset", "proprias", "modelos_recusados")}
        print(f"[web] realce/{spec.get('preset')}: {n0} planos -> {len(spec['cenas'])} com subplanos")
    spec_render = os.path.join(tmp, "spec_render.json")
    json.dump(spec, open(spec_render, "w", encoding="utf-8"), ensure_ascii=False)
    mudo = os.path.join(tmp, "mudo.mp4")
    try:
        subprocess.run(["node", os.path.join(AQUI, "render_web.mjs"), "--spec", spec_render, "--saida", mudo], check=True)
    finally:
        # Inclusive reprovações precisam ficar disponíveis fora da pasta temporária.
        if os.path.isdir(mudo + ".previas"):
            shutil.copytree(mudo + ".previas", a.saida + ".previas", dirs_exist_ok=True)
        if os.path.isfile(mudo + ".direcao.json"):
            relatorio = json.load(open(mudo + ".direcao.json", encoding="utf-8"))
            for rodada in relatorio.get("historico", []):
                for quadro in rodada.get("quadros", []):
                    quadro["arquivo"] = os.path.basename(a.saida) + ".previas/" + os.path.basename(quadro["arquivo"])
            json.dump(relatorio, open(a.saida + ".direcao.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    spec = json.load(open(mudo + ".spec.json", encoding="utf-8"))
    try:
        for c, a_ in zip(spec["cenas"], json.load(open(mudo + ".acoes.json", encoding="utf-8"))):
            if a_:
                c["acao_desenhada"] = a_
    except (OSError, ValueError):
        pass
    # a simulacao fisica entrega as batidas: elas sao a "voz" (o som principal)
    try:
        som = json.load(open(mudo + ".som.json", encoding="utf-8"))
        if som:
            voz = _notas(som, spec["dur_s"], os.path.join(tmp, "notas.wav"))
            print(f"[web] {len(som)} batidas viraram notas")
    except (OSError, ValueError):
        pass
    trilha = dict(fmt.get("trilha") or {})
    musica = dict(spec.get("musica") or {})
    for k, v in trilha.items():
        musica.setdefault(k, v)
    musica.setdefault("semente", spec.get("fila_id") or spec.get("semente") or "web")
    # CANAL SERIO (23/10): a trava de `sfx.genero_permitido` existe para a
    # comedia (trilha dramatica embaixo de piada). Canal de historia, animal ou
    # linha do tempo declara `trilha.registro: "serio"` no estilo e toca o
    # epico/suspense que pediu, sem fingir ironia.
    if str(musica.pop("registro", "") or "").lower() == "serio":
        musica["ironia"] = True
    if not spec["narrado"]:
        musica.setdefault("ganho_db", -9)   # sem voz, a trilha e' a protagonista do som
    if spec.get("audio_p4") and est == "lowpoly" and spec["narrado"]:
        musica.update(AUDIO_P4)             # 17/12 (MINI, estudo de audio P4): cama mais baixa, menos ducking, gancho limpo
    if fmt.get("sem_trilha"):
        musica = None                       # fisica: as notas das batidas SAO a trilha
    SFX.PERFIL = PERFIL_SFX.get(est, "padrao")
    if spec.get("estilo") == "quiz" and musica is not None:
        arq = trilha_quiz(spec, tmp, musica.get("semente", "quiz"))
        if arq:
            musica = dict(musica, arquivo=arq)
    if est == "mergulho" and musica is not None:
        arq = trilha_crescendo(spec, tmp, musica.get("semente", "mergulho"), musica.get("genero") or "epico")
        if arq:
            musica = dict(musica, arquivo=arq)
    mix = SFX.mixar(voz, eventos_sonoros(spec), os.path.join(tmp, "mix.wav"), musica=musica, dur_s=spec["dur_s"],
                    camas=camas_de_ambiente(spec, fmt))
    # LOUDNORM (22/10): o motor web saia sem normalizacao nenhuma -- cada video
    # num volume. -14 LUFS e' o alvo do YouTube (ele abaixa o que passa disso).
    # 48 kHz/192k: a cama de faixa real (`trilha_biblioteca`) tem brilho acima
    # de 12 kHz que a saida a 24 kHz cortava.
    alvo_ln = fmt.get("loudnorm") or "loudnorm=I=-14:LRA=11:TP=-1.5"
    feito = False
    if est in MASTER_AAC_ESTILOS:
        try:
            par = dict(re.findall(r"(\w+)=(-?[\d.]+)", alvo_ln))
            i_, tp_, v_ = _masterizar_aac(mudo, mix, a.saida, float(par.get("I", -14)), float(par.get("TP", -1.5)))
            spec["master"] = {"versao": "aac-b-20261216", "lufs_i": round(i_, 2), "true_peak": round(tp_, 2), "voltas": v_}
            feito = True
        except Exception as e:                       # noqa: BLE001 -- cai na masterizacao de sempre
            print(f"[web] master aac falhou ({e}); loudnorm de sempre")
    if not feito:
        alvo_ln = _alvo_master_mergulho(spec, est, alvo_ln)
        mestre = _masterizar_linear(mix, tmp, alvo_ln) if fmt.get("master") == "linear" else None
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mudo, "-i", mestre or mix, "-c:v", "copy",
                        "-af", "anull" if mestre else _masterizar(mix, alvo_ln, tp=_tp_do_estilo(est, fmt)), "-ar", "48000",
                        "-c:a", "aac", "-b:a", "192k", "-shortest", a.saida], check=True)
    json.dump(spec, open(os.path.splitext(a.saida)[0] + "_spec_render.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"[web] ok {a.saida} ({spec['dur_s']:.1f} s)")


if __name__ == "__main__":
    main()
