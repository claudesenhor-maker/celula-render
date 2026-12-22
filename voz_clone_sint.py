#!/usr/bin/env python3
"""Sintetiza um lote de trechos com o Chatterbox e devolve WAV + tempo de cada palavra. Mesmo arquivo na VM e nas Actions.

  python voz_clone_sint.py pedido.json pasta_saida
pedido: {"lingua": "es", "trechos": [{"id": "t00", "falado": "...", "ref": "caminho ou https", "params": {...}}], "tentativas": 2}
saída:  <id>.wav (24 kHz mono) e resultado.json {id: {palavras: [[ini, fim]...], wer, wpm, tentativa, dur_s}, "_med": {...}}

MEMÓRIA: os modelos entram um de cada vez (referência -> T3 -> vocoder -> whisper), e o T3 fica em bfloat16. O pacote
original carrega tudo junto em float32. Cada trecho é conferido pelo whisper; erro acima de `wer_max` repete só o trecho.
"""
import ctypes, gc, json, os, re, resource, subprocess, sys, tempfile, time, unicodedata, urllib.request, wave
from difflib import SequenceMatcher

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numeros_voz as NV  # noqa: E402

PADRAO = {'exaggeration': 0.55, 'cfg_weight': 0.35, 'temperature': 0.75}
SR = 24000
T0 = time.time()


def log(*a):
    print(f'[clone {time.time() - T0:6.1f}s {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024} MB]', *a, file=sys.stderr, flush=True)


def _pasta_modelo():
    from huggingface_hub import snapshot_download
    return snapshot_download('ResembleAI/chatterbox', allow_patterns=['ve.pt', 't3_mtl23ls_v2.safetensors', 's3gen.pt',
                             'grapheme_mtl_merged_expanded_v1.json', 'Cangjie5_TC.json'])


def _s3gen(d):
    import torch
    from chatterbox.models.s3gen import S3Gen
    m = S3Gen()
    m.load_state_dict(torch.load(os.path.join(d, 's3gen.pt'), map_location='cpu', weights_only=True, mmap=True))
    return m.eval()


def _cache_fixo():
    """O cache do transformers refaz os tensores inteiros a cada passo (cópia e fragmentação: estourava 3 GB). Aqui o espaço já nasce reservado."""
    import torch
    try:
        from transformers.cache_utils import DynamicLayer
    except ImportError:                                      # versão antiga: segue com o cache normal, só mais lento
        return

    def update(self, k, v, cache_kwargs=None):
        n = k.shape[-2]
        if getattr(self, '_kb', None) is None:
            self._n, forma = 0, (*k.shape[:-2], n + 256, k.shape[-1])
            self._kb, self._vb = k.new_empty(forma), v.new_empty(forma)
            self.is_initialized, self.dtype, self.device = True, k.dtype, k.device
        if self._n + n > self._kb.shape[-2]:
            for nome in ('_kb', '_vb'):
                velho = getattr(self, nome)
                novo = velho.new_empty((*velho.shape[:-2], self._n + n + 256, velho.shape[-1]))
                novo[..., :self._n, :] = velho[..., :self._n, :]
                setattr(self, nome, novo)
        self._kb[..., self._n:self._n + n, :] = k
        self._vb[..., self._n:self._n + n, :] = v
        self._n += n
        self.keys, self.values = self._kb[..., :self._n, :], self._vb[..., :self._n, :]
        return self.keys, self.values
    DynamicLayer.update = update


def _t3(d):
    import torch
    from safetensors.torch import load_file
    from chatterbox.models.t3 import T3
    from chatterbox.models.t3.modules.t3_config import T3Config
    _cache_fixo()
    with torch.device('meta'):                               # só o esqueleto; os pesos vêm mapeados do arquivo, sem cópia
        casca = T3(T3Config.multilingual())
    est = load_file(os.path.join(d, 't3_mtl23ls_v2.safetensors'))
    est = est['model'][0] if 'model' in est else est
    casca.load_state_dict(est, assign=True)
    rot = type(casca.tfmr.rotary_emb)(config=casca.cfg)       # tabelas calculadas (não vêm no arquivo)
    casca.tfmr.rotary_emb = rot
    vazios = [n for n, x in list(casca.named_parameters()) + list(casca.named_buffers()) if x.is_meta]
    if vazios:
        raise RuntimeError(f'pesos sem valor: {vazios[:5]}')
    t = casca.eval()
    t.to(torch.bfloat16)                                     # int8 foi reprovado: mudava o som escolhido em metade dos passos
    del est
    gc.collect()
    ctypes.CDLL('libc.so.6').malloc_trim(0)
    t.speech_head.register_forward_hook(lambda m, i, o: o.float())      # a amostragem fica em float32
    return t


def _ref_wav(ref, tmp):
    dst = os.path.join(tmp, 'ref_' + re.sub(r'\W', '_', ref)[-60:] + '.wav')
    if not os.path.exists(dst):
        src = ref
        if ref.startswith('http'):
            src = dst + '.bruto'
            urllib.request.urlretrieve(ref, src)
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-ac', '1', '-ar', str(SR), '-t', '15', dst], check=True)
    return dst


def _condicionar(d, refs, tmp):
    import torch
    from chatterbox.models.voice_encoder import VoiceEncoder
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS as CB
    ve = VoiceEncoder()
    ve.load_state_dict(torch.load(os.path.join(d, 've.pt'), map_location='cpu', weights_only=True))
    ve.eval()
    gen = _s3gen(d)

    class HP:
        speech_cond_prompt_len = 150
    class T:                                                 # prepare_conditionals só lê hp.speech_cond_prompt_len
        hp = HP
    from chatterbox.models.t3.modules.t3_config import T3Config
    HP.speech_cond_prompt_len = T3Config.multilingual().speech_cond_prompt_len
    cb = CB.__new__(CB)
    cb.t3, cb.s3gen, cb.ve, cb.device = T, gen, ve, 'cpu'
    out = {}
    with torch.inference_mode():
        for r in refs:
            cb.prepare_conditionals(_ref_wav(r, tmp), exaggeration=0.5)
            out[r] = cb.conds
    return out


def _guarda(p, x):
    if p.get('_arq'):                                        # grava na hora: queda no meio do lote não perde o que ficou pronto
        import torch
        torch.save(x, p['_arq'] + '.tmp')
        os.replace(p['_arq'] + '.tmp', p['_arq'])


def _tokens(d, pedidos, conds, lingua):
    import torch
    import torch.nn.functional as F
    from chatterbox.models.s3tokenizer import drop_invalid_tokens
    from chatterbox.models.t3.modules.cond_enc import T3Cond
    from chatterbox.models.tokenizers import MTLTokenizer
    from chatterbox.mtl_tts import punc_norm
    tk = MTLTokenizer(os.path.join(d, 'grapheme_mtl_merged_expanded_v1.json'))
    t3 = _t3(d)
    dt = t3.speech_emb.weight.dtype
    log('T3 pronto', dt)
    out = {}
    for p in pedidos:
        q = dict(PADRAO, **(p.get('params') or {}))
        c = conds[p['ref']].t3
        cond = T3Cond(speaker_emb=c.speaker_emb.to(dt), cond_prompt_speech_tokens=c.cond_prompt_speech_tokens,
                      emotion_adv=torch.full((1, 1, 1), float(q['exaggeration']), dtype=dt))
        x = tk.text_to_tokens(punc_norm(p['falado']), language_id=lingua)
        x = torch.cat([x, x], dim=0)
        x = F.pad(F.pad(x, (1, 0), value=t3.hp.start_text_token), (0, 1), value=t3.hp.stop_text_token)
        torch.manual_seed(int(p['semente']))
        with torch.inference_mode():
            s = t3.inference(t3_cond=cond, text_tokens=x, max_new_tokens=1000, temperature=float(q['temperature']),
                             cfg_weight=float(q['cfg_weight']), repetition_penalty=2.0, min_p=0.05, top_p=1.0)[0]
        out[p['id']] = drop_invalid_tokens(s).cpu()
        _guarda(p, out[p['id']])
        log(p['id'], len(out[p['id']]), 'tokens')
        t3.patched_model = None                              # solta o cache deste trecho antes do próximo (acumulava até estourar)
        for m in t3.tfmr.modules():
            m._forward_hooks.clear()
        del s
        gc.collect()
        ctypes.CDLL('libc.so.6').malloc_trim(0)
    return out


def _vocoder(d, pedidos, toks, conds):
    import perth
    import torch
    gen, wm, out = _s3gen(d), perth.PerthImplicitWatermarker(), {}
    if os.environ.get('CLONE_FLOW_BF16', '0') == '1':        # VM: a difusão do mel em bf16 (a parte cara); o resto fica em float32
        est = gen.flow.decoder.estimator
        orig = est.forward

        def rapido(*a, **k):
            with torch.autocast('cpu', dtype=torch.bfloat16):
                return orig(*a, **k).float()
        est.forward = rapido
    with torch.inference_mode():
        for p in pedidos:
            w, _ = gen.inference(speech_tokens=toks[p['id']], ref_dict=conds[p['ref']].gen)
            out[p['id']] = np.asarray(wm.apply_watermark(w.squeeze(0).numpy(), sample_rate=SR), dtype='float32')
            _guarda(p, out[p['id']])
    log('vocoder pronto')
    return out


def _norm(p):
    p = unicodedata.normalize('NFKD', p.lower())
    return re.sub(r'[^\w]', '', ''.join(c for c in p if not unicodedata.combining(c)))


def juntar(ouvidas):
    """O whisper às vezes parte "1,70" em "1" + ",70"."""
    r = []
    for w, a, b in ouvidas:
        if r and re.match(r'[.,]\d', w) and re.search(r'\d$', r[-1][0]):
            r[-1] = (r[-1][0] + w, r[-1][1], b)
        else:
            r.append((w, a, b))
    return r


def alinhar(falado, ouvidas, lingua, dur):
    """(tempos por palavra falada, wer). `ouvidas` = [(palavra, ini, fim)] do whisper; algarismos ouvidos são expandidos."""
    ped, ouvidas = falado.split(), juntar(ouvidas)
    exp = []
    for (_, f), (p, a, b) in zip(NV.pares(' '.join(o[0] for o in ouvidas), lingua), ouvidas):
        ws = f.replace('-', ' ').split() or []
        for k, w in enumerate(ws):
            exp.append((w, a + (b - a) * k / len(ws), a + (b - a) * (k + 1) / len(ws)))
    a, b = [_norm(x) for x in ped], [_norm(x[0]) for x in exp]
    tempos, erros = [None] * len(ped), 0
    for op, i1, i2, j1, j2 in SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == 'equal':
            for k in range(i2 - i1):
                tempos[i1 + k] = exp[j1 + k][1:]
        elif ''.join(a[i1:i2]) == ''.join(b[j1:j2]):         # "twenty-two" x "twenty two": mesma fala, outra separação
            tempos[i1:i2] = _reparte(ped[i1:i2], exp[j1][1], exp[j2 - 1][2])
        else:
            erros += max(i2 - i1, j2 - j1)
    i = 0
    while i < len(ped):
        if tempos[i] is not None:
            i += 1
            continue
        j = i
        while j < len(ped) and tempos[j] is None:
            j += 1
        ini = tempos[i - 1][1] if i else (exp[0][1] if exp else 0.0)
        fim = tempos[j][0] if j < len(ped) else (max(ini, exp[-1][2]) if exp else dur)
        tempos[i:j] = _reparte(ped[i:j], ini, max(fim, ini + 0.05 * (j - i)))
        i = j
    return [(round(x, 3), round(max(y, x + 0.03), 3)) for x, y in tempos], erros / max(1, len(ped))


def _reparte(ws, a, b):
    pesos = [max(1, len(_norm(w))) for w in ws]
    out, t = [], a
    for q in pesos:
        d = (b - a) * q / sum(pesos)
        out.append((t, t + d))
        t += d
    return out


def _conferir(pedidos, sons, lingua, tmp, modelo):
    from faster_whisper import WhisperModel
    w = WhisperModel(modelo, device='cpu', compute_type='int8', cpu_threads=2)
    out = {}
    for p in pedidos:
        x = sons[p['id']]
        x16 = np.interp(np.arange(0, len(x), SR / 16000), np.arange(len(x)), x).astype('float32')
        seg, _ = w.transcribe(x16, language=lingua, word_timestamps=True, beam_size=3, condition_on_previous_text=False)
        ouv = [(q.word.strip(), q.start, q.end) for s in seg for q in s.words]
        t, wer = alinhar(p['falado'], ouv, lingua, len(x) / SR)
        falado_s = max(0.3, t[-1][1] - t[0][0])
        out[p['id']] = {'palavras': t, 'wer': round(wer, 3), 'wpm': round(len(t) / falado_s * 60, 1), 'dur_s': round(len(x) / SR, 2),
                        'ouvido': ' '.join(o[0] for o in ouv)}
    return out


def _filho(q, nome, args):
    try:
        import torch
        torch.set_num_threads(int((os.environ.get('CLONE_THREADS_VOC') if nome == '_vocoder' else None) or os.environ.get('CLONE_THREADS', '2')))
        r = globals()[nome](*args)
        torch.save(r, q)
    except BaseException:                                    # noqa: BLE001
        import traceback
        traceback.print_exc()
        os._exit(1)
    log(f'{nome} ok')
    os._exit(0)


def etapa(tmp, nome, *args):
    """Cada modelo num processo próprio: ao sair, a memória volta de verdade (o malloc do torch não devolve no mesmo processo)."""
    import multiprocessing as mp
    import torch
    q = os.path.join(tmp, f'{nome}.pt')
    if os.path.exists(q):
        os.remove(q)
    p = mp.get_context('spawn').Process(target=_filho, args=(q, nome, args))
    p.start()
    p.join()
    if p.exitcode or not os.path.exists(q):
        raise RuntimeError(f'{nome} saiu com {p.exitcode} (-9 = memória)')
    return torch.load(q, weights_only=False)


def _espera_memoria():
    """Na VM dividida com outros renders: só começa um lote com folga (CLONE_MEM_LIVRE em MB; 0 = não confere)."""
    alvo = int(os.environ.get('CLONE_MEM_LIVRE', '0'))
    for _ in range(360 if alvo else 0):
        with open('/proc/meminfo') as fh:
            livre = int(re.search(r'MemAvailable:\s+(\d+)', fh.read()).group(1)) // 1024
        if livre >= alvo:
            return
        log(f'esperando memória: {livre} de {alvo} MB')
        time.sleep(20)
    if alvo:
        raise RuntimeError('sem memória livre por 2 h')


def _retoma(saida, tipo, falta, tent, fazer, lote):
    import hashlib
    import torch
    def arq(t):
        h = hashlib.sha1(json.dumps([t['falado'], t['ref'], t.get('params'), t['semente']], sort_keys=True).encode()).hexdigest()[:10]
        return os.path.join(saida, f'{tipo}_{t["id"]}_{tent}_{h}.pt')
    novos = [t for t in falta if not os.path.exists(arq(t))]
    for i in range(0, len(novos), lote):
        _espera_memoria()
        fazer([dict(t, _arq=arq(t)) for t in novos[i:i + lote]])
    return {t['id']: torch.load(arq(t), weights_only=False) for t in falta}


def limpar(x):
    """Só grave fora da voz e nível; nada de atempo. As pontas ganham 5 ms de rampa."""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    x = np.fft.irfft(X * np.clip((f - 45) / 25, 0, 1), len(x))
    alto = np.abs(x) > 0.02
    x = x * (0.1 / max(1e-4, float(np.sqrt(np.mean(x[alto] ** 2))) if alto.any() else 0.1))
    k = int(0.005 * SR)
    x[:k] *= np.linspace(0, 1, k)
    x[-k:] *= np.linspace(1, 0, k)
    return np.clip(x, -0.98, 0.98).astype('float32')


def grava(caminho, x):
    with wave.open(caminho, 'w') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype('<i2').tobytes())


def rodar(pedido, saida):
    os.makedirs(saida, exist_ok=True)
    lg, d = pedido['lingua'], _pasta_modelo()
    trechos = [dict(t, semente=int(t.get('semente', 7 + i))) for i, t in enumerate(pedido['trechos'])]
    melhor, wer_max = {}, float(pedido.get('wer_max', 0.08))
    with tempfile.TemporaryDirectory() as tmp:
        conds = etapa(tmp, '_condicionar', d, sorted({t['ref'] for t in trechos}), tmp)
        log('referências prontas')
        falta = trechos
        for tent in range(1, int(pedido.get('tentativas', 2)) + 1):
            if tent > 1:
                falta = [dict(t, semente=t['semente'] + 1000 * tent) for t in falta]
            # tokens e sons ficam em disco: uma queda (memória, reinício) retoma de onde parou
            toks = _retoma(saida, 'tok', falta, tent, lambda f: etapa(tmp, '_tokens', d, f, conds, lg), int(os.environ.get('CLONE_LOTE_T3', '4')))
            sons = _retoma(saida, 'som', falta, tent, lambda f: etapa(tmp, '_vocoder', d, f, {t['id']: toks[t['id']] for t in f}, conds),
                           int(os.environ.get('CLONE_LOTE_VOC', '2')))
            r = etapa(tmp, '_conferir', falta, sons, lg, tmp, pedido.get('whisper', 'small'))
            for t in falta:
                k = t['id']
                if k not in melhor or r[k]['wer'] < melhor[k]['wer']:
                    melhor[k] = dict(r[k], tentativa=tent)
                    grava(os.path.join(saida, k + '.wav'), limpar(sons[k]))
            falta = [t for t in falta if melhor[t['id']]['wer'] > wer_max]
            log(f'tentativa {tent}: {len(falta)} trecho(s) acima de {wer_max}')
            if not falta:
                break
    melhor['_med'] = {'seg': round(time.time() - T0, 1), 'pico_mb': resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss // 1024,
                      'audio_s': round(sum(v['dur_s'] for v in melhor.values()), 1)}
    with open(os.path.join(saida, 'resultado.json'), 'w') as fh:
        json.dump(melhor, fh, ensure_ascii=False, indent=1)
    for n in os.listdir(saida):
        if n.endswith('.pt'):
            os.remove(os.path.join(saida, n))
    log('fim', melhor['_med'])


if __name__ == '__main__':
    with open(sys.argv[1]) as fh:
        rodar(json.load(fh), sys.argv[2])
