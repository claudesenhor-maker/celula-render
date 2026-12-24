#!/usr/bin/env python3
"""Voz clonada com o Qwen3-TTS 1.7B (Apache-2.0), em qualidade maxima. Mesmo contrato do voz_clone_sint.py.

  python voz_qwen_sint.py pedido.json pasta_saida
pedido: {"lingua": "es", "trechos": [{"id", "falado", "ref", "ref_texto"?}], "tentativas": 3}
saida:  <id>.wav (24 kHz mono) e resultado.json {id: {palavras, wer, wpm, sem, tentativa, dur_s}, "_med": {...}}

Uma gravacao de referencia por voz serve para sempre. Cada trecho e' lido `tentativas` vezes, com sementes diferentes, e
fica a leitura com menos erro de palavra e mais parecida com a referencia. `ref_texto` (o que a referencia diz) melhora
muito a copia; sem ele, procura <ref sem extensao>.txt.
"""
import ctypes, gc, json, os, re, subprocess, sys, tempfile, time, urllib.request

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voz_clone_sint as V  # noqa: E402  (alinhamento, limpeza e gravacao sao os mesmos)

SR = 24000
MODELO = 'Qwen/Qwen3-TTS-12Hz-1.7B-Base'
REVISAO = os.environ.get('QWEN_REVISAO') or 'fd4b254389122332181a7c3db7f27e918eec64e3'
LINGUA = {'es': 'Spanish', 'pt': 'Portuguese', 'en': 'English'}
WER_MAX = 0.12          # acima disto a leitura esta' errada: repete com sementes novas, ate' EXTRAS vezes
EXTRAS = 2
CURTA = 45              # letras: ate' aqui vale tentar a frase dita duas vezes
_M = {}


def _abrir(ref, tmp):
    if not ref.startswith('http'):
        return ref
    dst = os.path.join(tmp, re.sub(r'\W', '_', ref)[-70:])
    if not os.path.exists(dst):
        import time
        for i in range(6):   # 23/12: um tempo esgotado na rede derrubou um video inteiro
            try:
                with urllib.request.urlopen(ref, timeout=60) as r:
                    b = r.read()
                break
            except Exception as e:
                if i == 5:
                    raise
                print(f'[qwen] referencia: {e}; nova tentativa', flush=True); time.sleep(10 * (i + 1))
        with open(dst + '.p', 'wb') as f:
            f.write(b)
        os.replace(dst + '.p', dst)
    return dst


def ref_texto(ref, tmp):
    with open(_abrir(re.sub(r'\.\w+$', '.txt', ref), tmp), encoding='utf-8') as fh:
        return fh.read().strip()


def _wav(ref, tmp):
    dst = os.path.join(tmp, 'r_' + re.sub(r'\W', '_', ref)[-70:] + '.wav')
    if not os.path.exists(dst):
        subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', '-i', _abrir(ref, tmp), '-ac', '1', '-ar', str(SR), dst], check=True)
    return dst


def _reserva():
    """fp32 passa de 13 GB numa maquina de 16: sem folga o GitHub derruba o render. Cria 8 GB de memoria em disco (so' no Actions)."""
    if os.environ.get('GITHUB_ACTIONS') != 'true' or os.path.exists('/voz_swap'):
        return
    r = subprocess.run('sudo -n sh -c "fallocate -l 8G /voz_swap && chmod 600 /voz_swap && mkswap /voz_swap && swapon /voz_swap"',
                       shell=True, capture_output=True, text=True)
    print('[qwen] reserva de memoria: ' + ('8 GB' if r.returncode == 0 else 'nao deu: ' + r.stderr.strip()[-120:]), flush=True)


def _solta():
    """devolve ao sistema a memoria que sobrou da leitura (sem isto cresce ~1 GB por leitura)."""
    gc.collect()
    try:
        ctypes.CDLL('libc.so.6').malloc_trim(0)
    except (OSError, AttributeError):
        pass


def _formato(info=None):
    """bf16 so' em processador que tem a instrucao; nos outros ele e' emulado e uma leitura de 8 s levou 50 min (23/12)."""
    if info is None:
        try:
            with open('/proc/cpuinfo') as fh:
                info = fh.read()
        except OSError:
            info = ''
    f = 'bf16' if re.search(r'\b(avx512_bf16|amx_bf16)\b', info) else 'fp32'
    nome = re.search(r'model name\s*:\s*(.+)', info)
    print(f'[qwen] processador {nome.group(1).strip() if nome else "?"}: {f}', flush=True)
    return f


def modelo():
    if 'tts' not in _M:
        import torch
        from huggingface_hub import snapshot_download
        from qwen_tts import Qwen3TTSModel
        torch.set_num_threads(int(os.environ.get('CLONE_THREADS') or os.cpu_count() or 2))
        dt = {'bf16': torch.bfloat16, 'fp32': torch.float32}[os.environ.get('QWEN_DTYPE') or _formato()]
        if dt == torch.float32:
            _reserva()
        _M['tts'] = Qwen3TTSModel.from_pretrained(snapshot_download(MODELO, revision=REVISAO), device_map='cpu', dtype=dt)
        _solta()
    return _M['tts']


def _ouvinte(nome='small'):
    if 'wh' not in _M:
        from faster_whisper import WhisperModel
        _M['wh'] = WhisperModel(nome, device='cpu', compute_type='int8')
    return _M['wh']


def _timbre(caminho_ou_x):
    from resemblyzer import VoiceEncoder, preprocess_wav
    if 've' not in _M:
        _M['ve'] = VoiceEncoder('cpu', verbose=False)
    if isinstance(caminho_ou_x, str):
        return _M['ve'].embed_utterance(preprocess_wav(caminho_ou_x))
    return _M['ve'].embed_utterance(preprocess_wav(caminho_ou_x, source_sr=SR))


def _voz(ref, texto, tmp):
    k = ('voz', ref)
    if k not in _M:
        w = _wav(ref, tmp)
        _M[k] = (modelo().create_voice_clone_prompt(ref_audio=w, ref_text=texto or ref_texto(ref, tmp)), _timbre(w))
    return _M[k]


def conferir(x, falado, lingua):
    x16 = np.interp(np.arange(0, len(x), SR / 16000), np.arange(len(x)), x).astype('float32')
    seg, _ = _ouvinte().transcribe(x16, language=lingua, word_timestamps=True, beam_size=3, condition_on_previous_text=False)
    ouv = [(q.word.strip(), q.start, q.end) for s in seg for q in s.words]
    t, wer = V.alinhar(falado, ouv, lingua, len(x) / SR)
    pausa = max([b[0] - a[1] for a, b in zip(t, t[1:])] or [0])
    return {'palavras': t, 'wer': round(wer, 3), 'wpm': round(len(t) / max(0.3, t[-1][1] - t[0][0]) * 60, 1),
            'pausa_max': round(pausa, 2), 'dur_s': round(len(x) / SR, 2), 'ouvido': ' '.join(o[0] for o in ouv)}


def erro_letras(falado, ouvido, lingua):
    """Erro por letra, sem espacos: 'mija' ouvido como 'mi hija' conta 2 erros em 5 palavras, mas so' 2 letras em 17."""
    ouvido = ' '.join(f for _, f in V.NV.pares(ouvido, lingua)) if ouvido.strip() else ''
    a, b = ''.join(V._norm(w) for w in falado.split()), ''.join(V._norm(w) for w in ouvido.replace('-', ' ').split())
    ant = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        at = [i]
        for j, y in enumerate(b, 1):
            at.append(min(ant[j] + 1, at[-1] + 1, ant[j - 1] + (x != y)))
        ant = at
    return ant[-1] / max(1, len(a))


def metades(x, falado, lingua):
    """Som com a frase dita duas vezes -> os dois pedacos, cortados no ponto mais silencioso entre elas."""
    r = conferir(x, falado + ' ' + falado, lingua)
    n = len(falado.split())
    a, b = r['palavras'][n - 1][1], r['palavras'][n][0]
    if r['wer'] > 0.35 or b - a < 0.08:
        return []
    i, j, q = int(a * SR), int(b * SR), int(0.02 * SR)
    e = [float(np.square(x[k:k + q]).mean()) for k in range(i, max(i + 1, j - q), q)]
    c = i + int(np.argmin(e)) * q + q // 2
    return [x[:c], x[c:]]


def nota(r):
    """Erro de palavra pesa mais que tudo; depois a semelhanca; pausa longa demais (o modelo se perdeu) desconta."""
    return r['sem'] - 2.0 * r['wer'] - 0.15 * max(0.0, r['pausa_max'] - 1.2)


def ler(falado, ref, lingua, tmp, texto_ref=None, tentativas=3, semente=7):
    """(som float32 24 kHz, medidas) da melhor leitura."""
    import torch
    prompt, alvo = _voz(ref, texto_ref, tmp)
    melhor, feitas = None, 0
    limite = int(12 * max(8.0, len(falado) / 7.0))            # 12 passos por segundo; leitura que dispara para aqui
    while feitas < tentativas or (melhor[1]['wer'] > WER_MAX and feitas < tentativas + EXTRAS):
        torch.manual_seed(semente + 1000 * feitas)
        w, sr = modelo().generate_voice_clone(text=falado, language=LINGUA[lingua], voice_clone_prompt=prompt, max_new_tokens=limite)
        feitas += 1
        x = np.asarray(w[0], dtype='float32')
        _solta()
        if sr != SR:
            raise RuntimeError(f'taxa inesperada {sr}')
        if len(x) < 0.2 * SR or float(np.abs(x).max()) < 0.01:
            V.log(f'  leitura {feitas}: vazia')
            if melhor is None and feitas >= tentativas + EXTRAS:
                raise RuntimeError('o Qwen devolveu audio vazio')
            melhor = melhor or (x, {'wer': 9.0, 'sem': 0.0, 'pausa_max': 0.0})
            continue
        r = conferir(x, falado, lingua)
        r['sem'] = round(float(_timbre(x) @ alvo), 3)
        r['tentativa'] = feitas
        V.log(f'  leitura {feitas}: erro {r["wer"]} semelhanca {r["sem"]} {r["wpm"]:.0f} ppm {r["dur_s"]}s')
        if melhor is None or nota(r) > nota(melhor[1]):
            melhor = (x, r)
    # 24/12: em frase muito curta o modelo costuma devolver som vazio ou errado; dita duas vezes seguidas ele acerta
    dupla = 0
    while melhor[1]['wer'] > WER_MAX and len(falado) <= CURTA and dupla < 3:
        dupla += 1
        torch.manual_seed(semente + 500 + 1000 * dupla)
        w, _ = modelo().generate_voice_clone(text=falado + ' ' + falado, language=LINGUA[lingua], voice_clone_prompt=prompt, max_new_tokens=2 * limite)
        x = np.asarray(w[0], dtype='float32')
        _solta()
        if len(x) < 0.4 * SR or float(np.abs(x).max()) < 0.01:
            V.log(f'  dupla {dupla}: vazia')
            continue
        for y in metades(x, falado, lingua):
            if len(y) < 0.2 * SR or float(np.abs(y).max()) < 0.01:
                continue
            r = conferir(y, falado, lingua)
            r['sem'] = round(float(_timbre(y) @ alvo), 3)
            r['tentativa'] = feitas + dupla
            V.log(f'  dupla {dupla}: erro {r["wer"]} semelhanca {r["sem"]} {r["wpm"]:.0f} ppm {r["dur_s"]}s')
            if nota(r) > nota(melhor[1]):
                melhor = (y, r)
    if melhor[1]['wer'] > 0.35 and erro_letras(falado, melhor[1].get('ouvido', ''), lingua) > 0.2:
        V.log('  ouvido:', melhor[1].get('ouvido'))
        raise RuntimeError(f'leitura ruim mesmo apos {feitas} vezes (erro {melhor[1]["wer"]}): {falado[:60]!r}')
    return melhor


def rodar(pedido, saida):
    os.makedirs(saida, exist_ok=True)
    res, lg = {}, pedido['lingua']
    with tempfile.TemporaryDirectory() as tmp:
        for i, t in enumerate(pedido['trechos']):
            V.log(t['id'], len(t['falado']), 'letras')
            x, r = ler(t['falado'], t['ref'], lg, tmp, t.get('ref_texto'), int(pedido.get('tentativas', 3)), int(t.get('semente', 7 + i)))
            V.grava(os.path.join(saida, t['id'] + '.wav'), V.limpar(x))
            res[t['id']] = r
    res['_med'] = {'seg': round(time.time() - V.T0, 1), 'audio_s': round(sum(v['dur_s'] for v in res.values()), 1), 'motor': 'qwen3-tts-1.7b'}
    with open(os.path.join(saida, 'resultado.json'), 'w') as fh:
        json.dump(res, fh, ensure_ascii=False, indent=1)
    V.log('fim', res['_med'])


if __name__ == '__main__':
    with open(sys.argv[1]) as fh:
        rodar(json.load(fh), sys.argv[2])
