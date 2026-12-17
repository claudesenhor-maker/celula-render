#!/usr/bin/env python3
"""
sfx — efeitos sonoros e trilha, SINTETIZADOS AQUI.

POR QUE ISTO EXISTE
    O vídeo de 28/08 tinha uma faixa de áudio só: a voz. Um Short de humor
    com voz seca soa como recado de secretária eletrônica -- a piada chega
    sem sublinhado nenhum, e o silêncio entre as falas (o respiro de 0,45s
    que o motor insere) vira buraco em vez de virar tempo cômico. Foi a
    queixa do usuário em 29/08, junto com "voz sem emoção".

    Efeito sonoro em desenho animado não é enfeite: é o que diz ao
    espectador ONDE está a piada. A batida seca quando o boneco leva as
    mãos à cabeça é o que transforma um gesto em reação.

POR QUE SINTETIZADO, E NÃO BAIXADO
    Uma biblioteca de SFX seria melhor de ouvir e pior de manter: são
    dezenas de arquivos com licenças diferentes, que precisam viver no
    bucket, ser baixados no runner e conferidos um a um. A regra do
    projeto (§1 do HANDOFF) é que o que roda automático prioriza o
    GRÁTIS -- e um efeito de desenho animado é, acusticamente, uma coisa
    simples: um envelope rápido sobre um oscilador que varre frequência.
    Isso cabe em numpy, roda offline, é determinístico e não tem licença.

    O spec continua podendo apontar `musica_url` para uma faixa de
    verdade no dia em que houver uma; a trilha sintética é o padrão, não
    a única opção.

COMO SE LIGA AO VÍDEO
    Duas fontes de evento, na mesma lógica das expressões faciais:

      1. AUTOMÁTICA -- cada ação do vocabulário (acoes.py) tem um som que
         lhe é próprio: `susto` estala, `cair` bate, `pular` faz boing. O
         roteirista não precisa saber que áudio existe.
      2. EXPLÍCITA -- `sfx: [{"nome": "rimshot", "em": 0.95}]` no trecho,
         com `em` em fração do trecho, igual a `de`/`ate` das ações.

    A mixagem final devolve UM wav: voz + efeitos + trilha, com a trilha
    abaixando sozinha embaixo da fala (ducking). O ffmpeg do render
    continua recebendo um arquivo de áudio só, como antes.
"""
import math
import os
import wave

import numpy as np

SR = 24000                     # o mesmo do palito_v5; misturar exige igualdade

# Ganhos de mixagem, em dB relativos à voz. A voz manda: efeito que compete
# com a fala faz o espectador perder a piada, que é o oposto do objetivo.
GANHO_SFX_DB = -7.0
# -18 dB, não -21: com bateria e baixo a trilha tem que ser OUVIDA nas
# pausas -- é ali que ela segura quem está prestes a rolar o feed. O que a
# mantém fora do caminho da fala é o ducking, não o volume geral.
GANHO_MUSICA_DB = -18.0
# ...e por isso o ducking fundo mais: -11 dB sobre -18 dá -29 dB por baixo
# da voz, mais silencioso do que os -30 que a trilha antiga tinha ali. Mais
# alta na pausa, mais baixa embaixo da fala: é o contraste que prende, não
# o volume médio.
DUCK_DB = -11.0                # o quanto a trilha abaixa quando há voz


def _db(x):
    return 10.0 ** (x / 20.0)


# =====================================================================
# Blocos de síntese
# =====================================================================
def _t(dur, sr=SR):
    return np.arange(int(max(1, dur * sr))) / float(sr)


def _fade(x, ms=6.0, sr=SR):
    """Rampa nas duas pontas. Sem ela todo efeito começa e termina com um
    clique -- o degrau de amplitude é um impulso, e impulso se ouve."""
    n = int(sr * ms / 1000.0)
    if n < 2 or len(x) < 2 * n:
        return x
    r = np.linspace(0.0, 1.0, n)
    x = x.copy()
    x[:n] *= r
    x[-n:] *= r[::-1]
    return x


def _exp(t, tau):
    return np.exp(-t / max(tau, 1e-4))


def _ruido(n, semente=0):
    return np.random.default_rng(semente).uniform(-1.0, 1.0, n)


def _passa_baixa(x, corte, sr=SR):
    """One-pole. Vetorizar isto exigiria scipy; o laço roda sobre alguns
    milhares de amostras por efeito, uma vez por processo (tudo é cacheado),
    e some no tempo de render de um único frame."""
    a = math.exp(-2.0 * math.pi * corte / sr)
    y = np.empty_like(x)
    z = 0.0
    for i in range(len(x)):
        z = (1.0 - a) * x[i] + a * z
        y[i] = z
    return y


def _passa_alta(x, corte, sr=SR):
    return x - _passa_baixa(x, corte, sr)


def _varredura(f0, f1, dur, curva=3.0, sr=SR):
    """Seno que varre de f0 a f1. A varredura é EXPONENCIAL porque altura
    percebida é logarítmica: uma varredura linear de 400 a 100 Hz passa
    quase todo o tempo dela na parte aguda e o ouvido lê como buzina, não
    como queda."""
    t = _t(dur, sr)
    k = np.exp(-curva * t / max(t[-1], 1e-6))
    f = f1 + (f0 - f1) * k
    fase = 2.0 * np.pi * np.cumsum(f) / sr
    return np.sin(fase)


# =====================================================================
# O catálogo
# =====================================================================
def _thud():
    """Batida seca: corpo caindo, mão batendo na testa, objeto no chão."""
    t = _t(0.30)
    corpo = _varredura(150, 42, 0.30, curva=5.0) * _exp(t, 0.055)
    estalo = _passa_baixa(_ruido(len(t), 1), 900) * _exp(t, 0.018) * 0.7
    return _fade(corpo * 0.9 + estalo)


def _boing():
    """Mola de desenho animado. O vibrato é o que faz ler como MOLA e não
    como assobio: é a oscilação em torno da frequência que dá a elasticidade."""
    t = _t(0.45)
    f = 420 * np.exp(-2.6 * t) + 110
    f = f * (1.0 + 0.42 * np.sin(2 * np.pi * 11.0 * t) * np.exp(-3.0 * t))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR)
    return _fade(x * _exp(t, 0.13) * 0.85)


def _whoosh():
    """Passagem rápida: alguém entra correndo, um braço cruza o quadro.
    Ruído com o corte do filtro subindo e descendo -- é o Doppler de
    banda larga que o ouvido reconhece como algo passando."""
    n = int(0.38 * SR)
    t = _t(0.38)
    env = np.sin(np.pi * np.linspace(0, 1, n)) ** 1.6
    base = _ruido(n, 7)
    grave = _passa_baixa(base, 700)
    agudo = _passa_alta(base, 2200)
    k = np.sin(np.pi * np.linspace(0, 1, n))
    return _fade(_fade(grave * (1 - k) + agudo * k) * env * 0.8)


def _sting_susto():
    """O susto. Três notas juntas a meio tom de distância batem entre si e
    produzem a aspereza que se lê como alarme; a varredura para cima e o
    tremolo são a parte 'desenho animado' -- sem eles vira trilha de terror,
    que não é o tom do canal."""
    t = _t(0.55)
    x = np.zeros_like(t)
    for k, f0 in enumerate((523.0, 554.0, 587.0)):
        f = f0 * (1.0 + 0.55 * (1.0 - np.exp(-6.0 * t)))
        x += np.sin(2 * np.pi * np.cumsum(f) / SR + k) / 3.0
    tremolo = 1.0 + 0.35 * np.sin(2 * np.pi * 17.0 * t)
    return _fade(x * tremolo * _exp(t, 0.16) * 0.9)


def _pop():
    """Pontuação curtinha: dedo que aponta, olho que arregala."""
    t = _t(0.12)
    x = _varredura(180, 900, 0.12, curva=-4.0) * _exp(t, 0.030)
    return _fade(x * 0.7, ms=3)


def _plim():
    """Sino: a ideia que acende. Parciais inarmônicos, que é o que
    diferencia sino de flauta."""
    t = _t(0.9)
    x = sum(a * np.sin(2 * np.pi * f * t) * _exp(t, d)
            for f, a, d in ((1046.5, 0.6, 0.35), (2093.0, 0.25, 0.22),
                            (2960.0, 0.15, 0.14)))
    return _fade(x * 0.8)


def _erro():
    """O 'errou'. Duas quadradas desafinadas em terça menor: o intervalo é o
    mesmo do interfone de prédio, e o cérebro brasileiro já sabe que
    significa negativa."""
    t = _t(0.42)
    q = lambda f: np.sign(np.sin(2 * np.pi * f * t))
    x = (q(196.0) + q(233.0)) * 0.5
    env = np.where(t < 0.18, 1.0, np.where(t < 0.22, 0.0, 1.0)) * _exp(t, 0.5)
    return _fade(_passa_baixa(x, 1800) * env * 0.5)


def _assinatura():
    """A ASSINATURA SONORA DO CANAL (11/09, T4 do PLANO-TRILHA): duas notas
    de marimba, sol e dó, uma quarta acima -- meio segundo que é o mesmo em
    todo vídeo. É o que faz alguém reconhecer o canal no feed antes de ler o
    nome, e é o único som deste catálogo que existe para ser REPETIDO.

    Ela vale meio segundo e nunca mais que isso: repetição é o que a política
    do YouTube chama de "mass-produced" (PLANO-RETENCAO §3.1), e a assinatura
    é um carimbo, não a trilha."""
    total = int(0.62 * SR)
    x = np.zeros(total)
    for f, em, g in ((783.99, 0.0, 0.9), (1046.5, 0.21, 1.0)):
        nota = _nota(f, 0.42, brilho=0.36) * g
        i = int(em * SR)
        n = min(len(nota), total - i)
        x[i:i + n] += nota[:n]
    return _fade(x * 0.75)


def _rimshot():
    """Ba-dum-tss. O carimbo de piada -- e o motivo pelo qual ele existe
    aqui: o punchline precisa de uma marca sonora, senão a última fala soa
    igual às outras três e ninguém sabe que acabou."""
    total = int(1.5 * SR)
    x = np.zeros(total)

    def por(sinal, em):
        i = int(em * SR)
        n = min(len(sinal), total - i)
        x[i:i + n] += sinal[:n]

    t1 = _t(0.25)
    tom = _varredura(300, 150, 0.25, curva=6.0) * _exp(t1, 0.07)
    tom2 = _varredura(260, 130, 0.25, curva=6.0) * _exp(t1, 0.07)
    # a caixa é mais curta que o tom, então cada uma entra por conta
    # própria em vez de serem somadas antes (arrays de tamanhos diferentes)
    caixa = lambda: _passa_alta(_ruido(int(0.18 * SR), 3), 1200) * _exp(_t(0.18), 0.05)
    por(tom * 0.8, 0.00); por(caixa() * 0.5, 0.00)          # ba
    por(tom2 * 0.8, 0.17); por(caixa() * 0.5, 0.17)         # dum
    t3 = _t(1.1)
    prato = _passa_alta(_ruido(len(t3), 11), 5000) * _exp(t3, 0.34)
    por(prato * 0.42, 0.34)                                 # tss
    return _fade(x * 0.9)


def _passo():
    t = _t(0.09)
    return _fade(_passa_baixa(_ruido(len(t), 5), 1400) * _exp(t, 0.02) * 0.45, ms=3)


def _tremido():
    """Tremor de indecisão/coceira: útil em `cocar_cabeca` e `duvida`."""
    t = _t(0.5)
    f = 230 + 40 * np.sin(2 * np.pi * 9.0 * t)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR)
    return _fade(x * _exp(t, 0.22) * 0.35)


# =====================================================================
# SOM DE COISA (27/08 à noite)
# =====================================================================
# Os dez efeitos acima são de DESENHO: baque, mola, susto, rimshot. Eles
# pontuam o corpo. O que faltava era o som do MUNDO -- "fui cancelar no
# celular" e não se ouve o clique, "andei" e não se ouve o passo. Sem isso
# a faixa continua sabendo o que o personagem SENTE e não sabendo o que ele
# FAZ, e o objeto na mão vira adereço mudo.
#
# Todos continuam sintetizados: uma biblioteca de samples seria melhor de
# ouvir e pior de manter (dezenas de arquivos com licenças diferentes, no
# bucket, baixados no runner), e o que se pede aqui é o som ESQUEMÁTICO que
# o desenho animado usa -- ninguém precisa do clique verdadeiro de um
# iPhone, precisa do clique que se lê como "ele mexeu no telefone".
def _clique():
    """O toque na tela do celular. Curtíssimo: um estalo agudo e um blip.

    Um toque de dedo em vidro não faz som nenhum no mundo real; o que se
    reconhece como "mexeu no celular" é o clique da interface. É o mesmo
    tipo de convenção do rimshot."""
    t = _t(0.06)
    estalo = _passa_alta(_ruido(len(t), 21), 2800) * _exp(t, 0.005)
    blip = np.sin(2 * np.pi * 1900 * t) * _exp(t, 0.012)
    return _fade(estalo * 0.8 + blip * 0.45, ms=2)



def _tique():
    """14/11 (dono: "o timbre do toque esta muito alto, pode fazer gente pular o video"): o cronometro do quiz usava o
    clique de interface (estalo acima de 2,8 kHz + blip de 1,9 kHz) uma vez por segundo. Este e' um "toc" de bloco de
    madeira: grave (620/980 Hz), curto e macio, sem agudo."""
    t = _t(0.09)
    corpo = np.sin(2 * np.pi * 620 * t) * _exp(t, 0.018) + 0.35 * np.sin(2 * np.pi * 980 * t) * _exp(t, 0.01)
    ataque = _passa_baixa(_ruido(len(t), 7), 1800) * _exp(t, 0.003) * 0.25
    return _fade((corpo + ataque) * 0.8, ms=3)


def _tique_tenso():
    """Os 3 ultimos segundos do nivel: o mesmo toc, um pouco mais grave e com um baque leve (coracao), sem ficar agudo."""
    t = _t(0.14)
    corpo = np.sin(2 * np.pi * 520 * t) * _exp(t, 0.022) + 0.3 * np.sin(2 * np.pi * 85 * t) * _exp(t, 0.05)
    return _fade(corpo * 0.9, ms=3)

def _digitar():
    """Rajada de toques: mexendo no aplicativo, digitando a senha. Um
    clique solto lê como defeito de áudio; a rajada lê como alguém
    operando a coisa."""
    total = int(0.62 * SR)
    x = np.zeros(total)
    c = _clique()
    for k, em in enumerate((0.0, 0.11, 0.19, 0.31, 0.44)):
        i = int(em * SR)
        m = min(len(c), total - i)
        x[i:i + m] += c[:m] * (0.7 + 0.3 * ((k * 7) % 5) / 4.0)
    return _fade(x * 0.85)


def _notificacao():
    """O 'blim' do telefone: duas notas subindo, curtas e limpas."""
    x = np.zeros(int(0.55 * SR))
    for em, f in ((0.0, 1318.5), (0.11, 1760.0)):
        t = _t(0.30)
        nota = (np.sin(2 * np.pi * f * t)
                + 0.3 * np.sin(2 * np.pi * 2 * f * t)) * _exp(t, 0.09)
        i = int(em * SR)
        m = min(len(nota), len(x) - i)
        x[i:i + m] += nota[:m] * 0.55
    return _fade(x)


def _chaves():
    """Molho de chaves. O parcial inarmônico agudo é o que faz ler como
    METAL; a irregularidade dos tempos é o que faz ler como MOLHO -- em
    tempos regulares soaria como sino."""
    n = int(0.75 * SR)
    x = np.zeros(n)
    rng = np.random.default_rng(17)
    for em in rng.uniform(0.0, 0.42, 9):
        t = _t(0.30)
        f = rng.uniform(2400.0, 5200.0)
        tin = (np.sin(2 * np.pi * f * t)
               + 0.6 * np.sin(2 * np.pi * f * 2.73 * t)) * _exp(t, 0.045)
        i = int(em * SR)
        m = min(len(tin), n - i)
        x[i:i + m] += tin[:m] * rng.uniform(0.35, 0.8)
    return _fade(x * 0.55)


def _gole():
    """Gole: duas deglutições. Ruído grave com o corte do filtro caindo --
    é a queda de altura que se lê como líquido descendo."""
    n = int(0.62 * SR)
    x = np.zeros(n)
    for em, dur in ((0.0, 0.22), (0.26, 0.18)):
        t = _t(dur)
        env = np.sin(np.pi * np.linspace(0, 1, len(t))) ** 1.4
        base = _passa_baixa(_ruido(len(t), 31), 520) * 1.2
        f = 180.0 * np.exp(-3.0 * t) + 70.0
        tom = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.5
        i = int(em * SR)
        m = min(len(t), n - i)
        x[i:i + m] += ((base + tom) * env)[:m]
    return _fade(x * 0.7)


def _papel():
    """Sacola / papel amassado: rajadas curtas de ruído agudo em tempos
    irregulares. A irregularidade é o que separa 'papel' de 'chuveiro'."""
    n = int(0.55 * SR)
    rng = np.random.default_rng(5)
    base = _passa_alta(_ruido(n, 13), 1800)
    env = np.zeros(n)
    for em in rng.uniform(0.0, 0.45, 14):
        i = int(em * SR)
        d = max(3, int(rng.uniform(0.010, 0.045) * SR))
        janela = np.hanning(d) * rng.uniform(0.4, 1.0)
        m = min(d, n - i)
        if m > 0:
            env[i:i + m] += janela[:m]
    return _fade(base * np.minimum(env, 1.4) * 0.5)


def _louca():
    """Xícara pousada: batida curta com ressonância de cerâmica."""
    t = _t(0.35)
    x = sum(a * np.sin(2 * np.pi * f * t) * _exp(t, d)
            for f, a, d in ((760.0, 0.6, 0.10), (1930.0, 0.3, 0.06),
                            (3410.0, 0.15, 0.04)))
    estalo = _passa_alta(_ruido(len(t), 9), 2000) * _exp(t, 0.006)
    return _fade(x * 0.7 + estalo * 0.4)


def _rangido():
    """Dobradiça emperrada, guarda-chuva que não abre. Onda quadrada com
    a altura tremendo devagar: é assim que soa atrito de coisa presa."""
    t = _t(0.7)
    f = 320.0 + 180.0 * np.sin(2 * np.pi * 2.3 * t) + 60.0 * np.sin(2 * np.pi * 13.0 * t)
    x = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR))
    env = np.sin(np.pi * np.linspace(0, 1, len(t))) ** 1.2
    return _fade(_passa_baixa(x, 2200) * env * 0.35)


def _caixa():
    """Caixa registradora: o sino e a gaveta. É o som de dinheiro saindo, e
    metade das esquetes deste canal é sobre dinheiro saindo."""
    n = int(1.0 * SR)
    x = np.zeros(n)
    t = _t(0.8)
    sino = sum(a * np.sin(2 * np.pi * f * t) * _exp(t, d)
               for f, a, d in ((1568.0, 0.5, 0.30), (2349.0, 0.3, 0.20),
                               (3136.0, 0.2, 0.12)))
    x[:len(sino)] += sino * 0.6
    gaveta = _varredura(220, 90, 0.30, curva=4.0) * _exp(_t(0.30), 0.08)
    i = int(0.22 * SR)
    m = min(len(gaveta), n - i)
    x[i:i + m] += gaveta[:m] * 0.7
    return _fade(x * 0.85)


CATALOGO = {
    "thud": _thud, "batida": _thud,
    "boing": _boing, "mola": _boing,
    "whoosh": _whoosh, "passagem": _whoosh,
    "susto": _sting_susto, "sting": _sting_susto, "surpresa": _sting_susto,
    "pop": _pop,
    "plim": _plim, "ideia": _plim, "ding": _plim,
    "erro": _erro, "errou": _erro,
    "rimshot": _rimshot, "piada": _rimshot,
    "passo": _passo,
    "tremido": _tremido,
    # som de coisa
    "clique": _clique, "toque": _clique, "tique": _tique, "tique_tenso": _tique_tenso,
    "digitar": _digitar, "teclado": _digitar,
    "notificacao": _notificacao, "blim": _notificacao,
    "chaves": _chaves, "tilintar": _chaves,
    "gole": _gole, "sorver": _gole,
    "papel": _papel, "sacola": _papel,
    "louca": _louca, "xicara": _louca,
    "rangido": _rangido, "porta": _rangido,
    "caixa": _caixa, "dinheiro": _caixa, "registradora": _caixa,
    # a marca do canal (T4): só o motor a dispara, nunca o roteirista
    "assinatura": _assinatura,
}

# Peso de cada efeito na mistura, depois de todos serem levados ao mesmo
# pico. É aqui que se decide o que é PONTUAÇÃO e o que é ACONTECIMENTO: o
# baque de uma queda tem que assustar, o pop de um dedo apontando não pode
# tirar o ouvido da fala. Um lugar só para calibrar.
GANHO_BASE = {
    "tique": 0.30, "tique_tenso": 0.42,
    "susto": 1.00, "thud": 1.00, "boing": 0.85, "whoosh": 0.70,
    "rimshot": 0.95, "erro": 0.80, "plim": 0.70,
    "pop": 0.40, "tremido": 0.35, "passo": 0.30,
    # SOM DE COISA fica ABAIXO do som de desenho, de propósito: ele existe
    # para dar textura ao que está acontecendo, não para pontuar. Clique
    # alto demais rouba a fala que está por cima dele.
    "caixa": 0.85, "notificacao": 0.62, "chaves": 0.55, "louca": 0.55,
    "gole": 0.50, "digitar": 0.45, "papel": 0.45, "rangido": 0.45,
    "clique": 0.42,
    "assinatura": 0.62,
}

_CACHE = {}


def efeito(nome):
    """A onda do efeito, sintetizada uma vez por processo.

    Nunca levanta: efeito faltando é vídeo sem um som, efeito que derruba o
    render é vídeo nenhum -- a mesma regra de expressao.normalizar."""
    n = str(nome or "").strip().lower()
    if n not in CATALOGO:
        return None
    if n not in _CACHE:
        x = CATALOGO[n]().astype(np.float32)
        # PICO IGUAL PARA TODOS. Sem isto o ganho de cada efeito dependeria
        # de quantos osciladores a receita dele soma, e equilibrar a mistura
        # viraria adivinhação: o rimshot saía em 1,05 e o passo em 0,22.
        p = float(np.max(np.abs(x))) or 1.0
        _CACHE[n] = x * (0.9 / p)
    return _CACHE[n]


# =====================================================================
# EFEITO GRAVADO (22/10, ordem do dono: "efeitos sonoros e trilha mais
# naturais e condizentes com cada canal")
# =====================================================================
# O sintetizado acima e' um oscilador com envelope: serve de rede, mas o
# ouvido reconhece na hora que nao e' um passo nem uma porta de verdade.
# `sfx_lib.zip` (ao lado deste arquivo) traz GRAVACOES reais, licenca CC0
# (Kenney), varias versoes de cada som. Cada evento sorteia uma versao pela
# sua chave (nome + instante) e varia de leve o tom (+-4%) e o volume
# (+-1,5 dB): dois passos seguidos nunca sao o mesmo arquivo. PERFIL troca o
# acervo por canal (pixel = 8-bit; quiz = tique de relogio); o que o perfil
# nao tem cai no `padrao`, e o que nenhum tem cai no sintetizado.
PERFIL = os.environ.get("SFX_PERFIL", "padrao")
_LIB = {"zip": None, "indice": None, "cache": {}}
ALIAS = {"batida": "thud", "ideia": "plim", "ding": "plim", "errou": "erro", "piada": "rimshot", "toque": "clique",
         "teclado": "digitar", "blim": "notificacao", "tilintar": "chaves", "sacola": "papel", "xicara": "louca",
         "porta": "rangido", "dinheiro": "caixa", "registradora": "caixa", "sting": "susto", "surpresa": "susto"}


def _lib():
    if _LIB["indice"] is None:
        _LIB["indice"] = {}
        try:
            import json as _json
            import zipfile
            z = zipfile.ZipFile(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sfx_lib.zip"))
            _LIB["zip"], _LIB["indice"] = z, _json.loads(z.read("indice.json"))
        except Exception as e:                                    # noqa: BLE001
            print(f"[sfx] sem biblioteca gravada ({e}); so' sintetizado")
    return _LIB["indice"]


def _decodificar(arc, sr):
    k = (arc, sr)
    if k not in _LIB["cache"]:
        import subprocess
        bruto = _LIB["zip"].read(arc)
        r = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-f", "s16le", "-ac", "1", "-ar", str(sr), "pipe:1"],
                           input=bruto, capture_output=True, check=True)
        x = np.frombuffer(r.stdout, dtype="<i2").astype(np.float32) / 32768.0
        p = float(np.max(np.abs(x))) or 1.0
        _LIB["cache"][k] = x * (0.9 / p)
    return _LIB["cache"][k]


def efeito_gravado(nome, sr=SR, chave="", perfil=None):
    """A gravacao do efeito (uma das versoes), ou None se nao houver."""
    n = ALIAS.get(str(nome or "").strip().lower(), str(nome or "").strip().lower())
    ind = _lib()
    if not ind:
        return None
    for pf in (perfil or PERFIL, "padrao"):
        lst = (ind.get(pf) or {}).get(n)
        if lst:
            break
    else:
        return None
    import hashlib
    h = int(hashlib.md5(f"{n}|{chave}".encode()).hexdigest()[:8], 16)
    try:
        x = _decodificar(lst[h % len(lst)], sr)
    except Exception as e:                                        # noqa: BLE001
        print(f"[sfx] {n}: gravacao ilegivel ({e}); sintetizado")
        return None
    tom = 1.0 + (((h >> 8) % 1000) / 1000.0 - 0.5) * 0.08          # +-4%
    vol = 10 ** ((((h >> 18) % 1000) / 1000.0 - 0.5) * 3.0 / 20)   # +-1,5 dB
    if abs(tom - 1.0) > 0.002 and len(x) > 4:
        m = int(len(x) / tom)
        x = np.interp(np.arange(m) * tom, np.arange(len(x)), x).astype(np.float32)
    return x * vol


# =====================================================================
# CAMAS DE AMBIENTE (22/10): o lugar tambem soa
# =====================================================================
# Chuva, vento, mar, grilos, cidade, fogo, espaco: ruido filtrado com
# movimento lento (nunca um loop que se repete), deterministico pela semente.
# Entra baixo (-27 dB) e abaixa mais embaixo da fala.
def _rosa(n, rng):
    b = np.fft.rfft(rng.standard_normal(n))
    f = np.arange(len(b), dtype=np.float32); f[0] = 1
    return np.fft.irfft(b / np.sqrt(f), n).astype(np.float32)


def ambiente(tipo, dur_s, sr=SR, semente=0):
    n = max(1, int(dur_s * sr)); t = np.arange(n) / sr
    rng = np.random.default_rng(abs(hash((tipo, semente))) % (2 ** 32))
    lfo = lambda hz, fase=0.0: 0.5 + 0.5 * np.sin(2 * np.pi * hz * t + fase)      # noqa: E731
    if tipo == "chuva":
        x = _passa_alta(_ruido(n, int(rng.integers(1e6))), 900, sr) * 0.5
        gotas = np.zeros(n, np.float32)
        for i in rng.integers(0, n, int(dur_s * 40)):
            m = min(n - i, int(0.012 * sr)); gotas[i:i + m] += np.exp(-np.arange(m) / (0.002 * sr)) * rng.uniform(0.2, 0.7)
        x = x * (0.8 + 0.2 * lfo(0.07)) + _passa_alta(gotas, 2500, sr)
    elif tipo == "vento":
        x = _passa_baixa(_rosa(n, rng), 700, sr) * (0.25 + 0.75 * lfo(0.11) * lfo(0.043, 1.3))
    elif tipo == "mar":
        x = _passa_baixa(_rosa(n, rng), 1200, sr) * (0.15 + 0.85 * lfo(0.09) ** 2)
    elif tipo == "grilos":
        x = np.zeros(n, np.float32)
        for k in range(3):
            f0 = 4200 + 600 * k; per = 0.5 + 0.17 * k
            env = ((t + k * 0.13) % per < 0.12) * (np.sin(2 * np.pi * 28 * t) > 0)
            x += (np.sin(2 * np.pi * f0 * t) * env * 0.3).astype(np.float32)
        x += _passa_baixa(_rosa(n, rng), 400, sr) * 0.15
    elif tipo == "cidade":
        x = _passa_baixa(_rosa(n, rng), 500, sr) * (0.7 + 0.3 * lfo(0.05))
        for i in rng.integers(0, n, max(1, int(dur_s / 7))):     # buzina/carro passando ao longe
            m = min(n - i, int(1.8 * sr)); e = np.sin(np.pi * np.arange(m) / m) ** 2
            x[i:i + m] += (_passa_baixa(_ruido(m, int(rng.integers(1e6))), 900, sr) * e * 0.6).astype(np.float32)
    elif tipo == "fogo":
        x = _passa_baixa(_rosa(n, rng), 900, sr) * 0.6
        for i in rng.integers(0, n, int(dur_s * 14)):
            m = min(n - i, int(0.006 * sr)); x[i:i + m] += rng.uniform(0.3, 1.0) * np.exp(-np.arange(m) / (0.001 * sr))
    elif tipo == "espaco":
        x = (np.sin(2 * np.pi * 55 * t) * 0.3 + np.sin(2 * np.pi * 82.4 * t) * 0.2) * (0.6 + 0.4 * lfo(0.05)) + _passa_baixa(_rosa(n, rng), 200, sr) * 0.3
    elif tipo == "sala":     # tom de ambiente de estudio: quase nada, mas nao e' silencio digital
        x = _passa_baixa(_rosa(n, rng), 300, sr) * 0.2
    else:
        return np.zeros(n, np.float32)
    x = x.astype(np.float32); p = float(np.max(np.abs(x))) or 1.0
    f = min(n, int(0.6 * sr)); x = x * (0.9 / p)
    if f > 1:
        x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    return x


GANHO_AMBIENTE_DB = -27.0


# =====================================================================
# De AÇÃO para SOM
# =====================================================================
# Cada entrada: (efeito, onde na janela da ação, ganho).
# `onde` é fração da janela `de`..`ate`: o baque de `cair` toca no fim da
# queda, o boing de `pular` no impulso, o whoosh de quem entra correndo
# junto com a entrada.
#
# SÓ EVENTO FÍSICO ENTRA AQUI (revisto em 27/08). A tabela anterior dava som
# a gesto: `apontar` fazia pop, `acenar` fazia pop, `encolher_ombros` fazia
# pop, `cocar_cabeca` fazia tremido. Nada disso produz barulho no mundo, e o
# resultado era um vídeo de 20 segundos com oito efeitos, metade deles
# decorativos, disparando em cima de gente parada falando -- que é
# exatamente a queixa de "efeito sonoro sem sentido". Som que não tem causa
# na tela não vira ênfase: vira ruído, e ainda gasta o impacto do som que
# TEM causa.
#
# A régua para entrar: alguém, vendo o quadro no mudo, entenderia de onde
# veio o som? Corpo batendo no chão, sim. Mão apontando, não.
DA_ACAO = {
    "susto":           ("susto", 0.05, 1.0),
    "pular":           ("boing", 0.12, 0.9),
    "cair":            ("thud", 0.75, 1.0),
    "tropecar":        ("thud", 0.45, 0.7),
    "entrar_correndo": ("whoosh", 0.05, 0.8),
    "maos_na_cabeca":  ("thud", 0.25, 0.6),
    # objeto que encosta em alguma coisa: aqui há contato de verdade.
    # Estas linhas são o GENÉRICO -- o objeto que tem som próprio manda
    # sobre elas (ver DO_OBJETO).
    "pegar_objeto":    ("pop", 0.55, 0.5),
    "largar_objeto":   ("thud", 0.60, 0.5),
    "entregar_objeto": ("pop", 0.70, 0.4),
    "usar_objeto":     ("pop", 0.35, 0.4),
    # O GESTO QUE FAZ BARULHO (19/09). Dos seis movimentos novos, este é o
    # único que passa na régua deste dicionário -- alguém vendo o quadro no
    # mudo entende de onde veio o som, porque é o pé no chão. Os outros
    # cinco (recuar, inclinar, olhar de lado, estufar o peito, virar de
    # ombros) são silenciosos de propósito: som em gesto que não bate em
    # nada é o ba-dum-tss da lei 102 com outro nome.
    "bater_pe":        ("passo", 0.22, 0.55),
}

# Expressões que merecem marca sonora própria, quando entram como JANELA de
# reação no meio da fala (`expressoes: []`). Cara que muda sem som muda
# menos: é o mesmo motivo pelo qual o susto tem sting.
#
# Encolhida em 27/08 pela mesma razão da tabela acima: `duvida` e `pensando`
# disparavam um `tremido` toda vez que o roteirista pedia uma cara pensativa,
# e cara pensativa é o que mais aparece numa esquete de alguém confuso. Ficam
# só as reações de CHOQUE, que são as que um público espera ouvir sublinhadas.
DA_EXPRESSAO = {
    "chocado": ("susto", 0.9),
    "surpreso": ("susto", 0.6),
}

# =====================================================================
# O OBJETO MANDA NO SOM DA AÇÃO (27/08 à noite)
# =====================================================================
# `usar_objeto` não tem som próprio: usar um CELULAR é um clique, usar uma
# XÍCARA é um gole, usar uma CHAVE é o tilintar. A tabela acima só sabia da
# ação, então a esquete inteira sobre cancelar assinatura pelo aplicativo
# passava sem um único toque de tela -- que é exatamente a queixa de "som
# que não tem a ver com o que está acontecendo".
#
# O vocabulário de objeto é fechado (LEI 11), então esta tabela é fechada
# junto: objeto novo entra aqui no mesmo dia em que entra no bucket. Objeto
# sem linha aqui cai no som genérico de contato de `DA_ACAO`.
DO_OBJETO = {
    "celular": {
        "usar_objeto":     ("digitar", 0.30, 0.9),
        "pegar_objeto":    ("clique", 0.60, 0.6),
        "mostrar_objeto":  ("notificacao", 0.45, 0.7),
        "entregar_objeto": ("clique", 0.70, 0.5),
    },
    "xicara_de_cafe": {
        "usar_objeto":     ("gole", 0.35, 1.0),
        "pegar_objeto":    ("louca", 0.55, 0.7),
        "largar_objeto":   ("louca", 0.60, 0.9),
        "entregar_objeto": ("louca", 0.70, 0.6),
    },
    "chave": {
        "usar_objeto":     ("chaves", 0.35, 1.0),
        "pegar_objeto":    ("chaves", 0.55, 0.8),
        "mostrar_objeto":  ("chaves", 0.40, 0.7),
        "entregar_objeto": ("chaves", 0.65, 0.8),
        "largar_objeto":   ("chaves", 0.60, 0.9),
    },
    "sacola_de_compras": {
        "usar_objeto":     ("papel", 0.35, 0.9),
        "pegar_objeto":    ("papel", 0.55, 0.7),
        "largar_objeto":   ("papel", 0.60, 0.8),
        "entregar_objeto": ("papel", 0.65, 0.6),
    },
    "guarda_chuva_quebrado": {
        "usar_objeto":     ("rangido", 0.30, 1.0),
        "pegar_objeto":    ("rangido", 0.55, 0.6),
        "mostrar_objeto":  ("rangido", 0.40, 0.7),
    },
}

# Locomoção: som em CADÊNCIA, não um som só. Ver `_cadencia_de_passos`.
ANDANDO = {
    "andar":           (1.7, 1.00),
    "entrar_andando":  (1.7, 1.00),
    "sair_andando":    (1.7, 1.00),
    "entrar_correndo": (3.2, 1.25),
}


def _cadencia_de_passos(a, t0, dur):
    """Um som por PISADA, na fase em que o pé encosta no chão.

    POR QUE ISTO É DIFERENTE DO RESTO DA TABELA
        Todo o resto aqui é pontuação: um evento, um som. Andar não é um
        evento, é um estado -- e um baque solto no meio de uma caminhada de
        três segundos soa como tropeço, não como passo. Foi por isso que
        `passo` existia no catálogo desde 29/08 e nunca tocou: não havia
        como pendurá-lo em `DA_ACAO`, que só sabe disparar uma vez.

    ONDE CAI CADA PISADA
        `acoes._ciclo_passo_lateral` recebe `fase = 2*pi*passos*u*dur` e os
        dois pés estão juntos no chão quando `sin(fase) = 0`, ou seja a cada
        meia volta. As pisadas são, então, em `k / (2*passos)` segundos
        depois do início da ação -- medido no mesmo ciclo que desenha a
        perna, e não estimado. Som de passo fora da pisada é pior que
        silêncio: denuncia que o áudio e o vídeo não se conhecem.
    """
    nome = str(a.get("nome", "")).strip().lower()
    padrao = ANDANDO.get(nome)
    if not padrao:
        return []
    passos = float(a.get("passos_por_s", padrao[0]))
    de, ate = float(a.get("de", 0.0)), float(a.get("ate", 1.0))
    janela = max(0.0, (ate - de) * dur)
    if passos <= 0 or janela < 0.25:
        return []
    intervalo = 1.0 / (2.0 * passos)
    base = t0 + de * dur
    fora = []
    k = 1
    while k * intervalo < janela and len(fora) < 40:
        fora.append({"nome": "passo", "t": base + k * intervalo,
                     # pé alternado soa mais pesado que o outro; sem essa
                     # variação a cadência vira metrônomo
                     "ganho": padrao[1] * (1.0 if k % 2 else 0.75),
                     "cadencia": True})
        k += 1
    return fora


def eventos_do_spec(spec):
    """Percorre os trechos e devolve [{nome, t, ganho}] em tempo GLOBAL.

    Depende de `_inicio_s` e `_dur_voz`, que `palito_cutout.render` grava em
    cada trecho quando sintetiza a voz -- ou seja, roda depois da voz e
    antes do vídeo, que é exatamente onde a timeline real já existe.
    """
    fora = []
    trechos = spec.get("trechos") or []
    for i, tr in enumerate(trechos):
        t0 = float(tr.get("_inicio_s", 0.0))
        dur = float(tr.get("_dur_voz", 0.0))
        if dur <= 0.0:
            continue

        for a in (tr.get("acoes") or []):
            acao = str(a.get("nome", "")).strip().lower()
            # PISADAS primeiro: locomoção rende uma cadência, não um evento
            fora.extend(_cadencia_de_passos(a, t0, dur))
            # o objeto na mão manda sobre a tabela da ação: usar um celular
            # é um clique, usar uma xícara é um gole
            obj = str(a.get("objeto") or "").strip().lower()
            reg = (DO_OBJETO.get(obj) or {}).get(acao) or DA_ACAO.get(acao)
            if not reg:
                continue
            nome, onde, g = reg
            de, ate = float(a.get("de", 0.0)), float(a.get("ate", 1.0))
            fora.append({"nome": nome, "t": t0 + (de + (ate - de) * onde) * dur,
                         "ganho": g * float(a.get("forca", 1.0)), "auto": True})

        for j in (tr.get("expressoes") or []):
            reg = DA_EXPRESSAO.get(str(j.get("nome") or j.get("valor") or "").strip().lower())
            if not reg:
                continue
            nome, g = reg
            fora.append({"nome": nome, "t": t0 + float(j.get("de", 0.0)) * dur,
                         "ganho": g, "auto": True})

        # explícitos: sempre por último, para o roteirista poder pôr um som
        # exatamente onde quiser sem lutar contra o automático
        for s in (tr.get("sfx") or []):
            nome = s.get("nome") if isinstance(s, dict) else s
            em = float(s.get("em", 0.0)) if isinstance(s, dict) else 0.0
            g = float(s.get("ganho", 1.0)) if isinstance(s, dict) else 1.0
            # O SOM DO GANCHO ATRAVESSA AS GUARDAS (18/09, §59.3).
            #
            # `work/gancho.py` marca o efeito do trecho 0 com `gancho: true`, e
            # a marca precisa VIAJAR: sem ela o som do gancho entra aqui como
            # um efeito qualquer e pode ser cortado pelo teto de densidade --
            # que corta por ganho, e por isso na pratica nao o corta hoje. "Na
            # pratica" nao e' garantia: basta um video com tres efeitos mais
            # altos para o gancho sair calado, e o defeito seria invisivel (o
            # spec teria o som, o MP4 nao). E' o mesmo motivo pelo qual o
            # `corte` tem passe livre desde 04/09.
            e = {"nome": nome, "t": t0 + em * dur, "ganho": g}
            if isinstance(s, dict) and s.get("gancho"):
                e["gancho"] = True
            fora.append(e)

    # DOIS SONS QUASE JUNTOS viram barulho, não ênfase. Fica o de maior
    # ganho. A janela é de 250ms porque o caso real não é empate exato: o
    # `susto` que o motor injeta como gancho e o `susto` que o roteirista
    # escreveu caíram a 200ms um do outro no teste de 29/08, e o resultado
    # foi um estalo duplo que soa como defeito de áudio.
    # A CADÊNCIA NÃO PASSA POR AQUI. Passo é um som de textura, contínuo por
    # construção: fundir passos a 250ms um do outro apagaria a caminhada
    # inteira, e cortá-los por densidade apagaria a única coisa que dá peso
    # a quem anda. Eles têm teto próprio (40 por ação) e ganho baixo.
    passos = [e for e in fora if e.get("cadencia")]
    fora = [e for e in fora if not e.get("cadencia")]

    fora.sort(key=lambda e: e["t"])
    limpos = []
    for e in fora:
        if limpos and e["t"] - limpos[-1]["t"] < 0.6:
            if e["ganho"] > limpos[-1]["ganho"]:
                limpos[-1] = e
            continue
        limpos.append(e)

    # DENSIDADE. Efeito demais é a mesma doença do efeito sem causa: quando
    # tudo é sublinhado, nada é. Num Short de 20 segundos, mais de oito
    # sons transformam a faixa em desenho dos anos 40 -- e o punchline, que
    # é o único que PRECISA ser ouvido, some no meio dos outros.
    #
    # O corte é por ganho, não por ordem: fica o que o roteiro marcou de
    # propósito e o impacto forte, sai o pop de encosto.
    # O SOM DO CORTE (04/09, item 6 do dono do projeto: *"mudança de áudio
    # rápida entre cenas quebra o padrão estático"*).
    #
    # O vídeo já corta de plano entre trechos e o corte é MUDO -- só a imagem
    # muda. Um `whoosh` curto no instante do corte é o que faz o ouvido
    # perceber que houve corte, e é por isso que toda vinheta de canal tem
    # um: o áudio marca a transição que a imagem sozinha não anuncia.
    #
    # NOS MESMOS TRECHOS DO PUNCH-IN (um a cada três, nunca no 0), pela mesma
    # razão que o punch não é em todos: interrupção que acontece sempre vira
    # ritmo, e ritmo previsível é o que se está quebrando. Casar os dois faz
    # o corte ter imagem E som -- separados, cada um seria metade do efeito.
    #
    # Ganho baixo (0,35): ele marca, não anuncia. Whoosh alto por cima da
    # primeira sílaba da fala nova come a fala.
    # Entra em `limpos` e nao em `fora`: `fora` ja foi consumido pelo
    # anticolisao acima, e um evento acrescentado la depois simplesmente
    # sumiria. E marcado com `corte` para o teto de densidade nao o cortar --
    # ele nao e' um efeito de cena disputando espaco, e' a pontuacao do
    # proprio corte.
    cortes_sonoros = []
    for i, tr in enumerate(trechos):
        if i > 0 and i % 3 == 0:
            cortes_sonoros.append({"nome": "whoosh",
                                   "t": float(tr.get("_inicio_s", 0.0)) - 0.06,
                                   "ganho": 0.35, "corte": True})

    # O SILÊNCIO ANTES DO REMATE (03/09, item 4 do dono do projeto).
    #
    # A trilha já corta antes da última fala (o `breque` de
    # `segmentos_do_spec`) porque o silêncio antes da tirada é o instrumento
    # mais barato da comédia. Os EFEITOS não obedeciam a isso: qualquer ação
    # no fim do penúltimo trecho podia disparar um thud em cima da respiração
    # que prepara a piada, e o rimshot -- o único som que PRECISA ser ouvido
    # ali -- chegava depois de um estalo.
    #
    # Um segundo e meio antes do remate fica limpo. O que estiver marcado
    # explicitamente pelo roteirista no ÚLTIMO trecho continua passando: ali a
    # intenção é do texto, e o remate pode ser justamente um som.
    if len(trechos) > 1:
        t_remate = float(trechos[-1].get("_inicio_s", 0.0))
        antes = [e for e in limpos
                 if t_remate - 1.5 <= e["t"] < t_remate]
        if antes:
            limpos = [e for e in limpos if e not in antes]
            print(f"[sfx] {len(antes)} efeito(s) tirado(s) do 1,5s que "
                  f"antecede o remate: o silencio ali e' o setup da piada")

    # E O SILENCIO DENTRO DO REMATE (13/09, ordem do dono: *"no canal en
    # tivemos novamente no final do video um efeito sonoro sem sentido"*).
    #
    # A guarda acima limpa o 1,5 s ANTES da ultima fala e para ali. Dentro
    # dela nao havia guarda nenhuma -- e e' exatamente ali que o `Montar Spec`
    # injeta a reacao da virada: *"a virada cai aqui: o corpo reage junto com
    # a tirada"*, uma acao de `REACAO` em `de: 0.62, ate: 1`. Duas das cinco
    # dessa lista tem som automatico (`maos_na_cabeca` -> thud, `susto` ->
    # sting), entao o punchline levava um baque em cima da propria tirada,
    # vindo de um gesto que o roteiro nao pediu e que ninguem ve acontecer.
    # Somado ao stinger que entra 0,8 s depois, sao dois sons em um segundo e
    # meio, nenhum dos dois com causa na tela.
    #
    # SO' O AUTOMATICO SAI. O que o roteirista escreveu em `sfx` continua
    # passando -- ali a intencao e' do texto, e o remate pode ser um som.
    # E' a mesma politica que o `rimshot descartado do remate` do `Montar
    # Spec` ja aplica do outro lado do pipeline (GUIA §47).
    if trechos:
        _ult = trechos[-1]
        _t0_ult = float(_ult.get("_inicio_s", 0.0))
        dentro = [e for e in limpos if e.get("auto") and e["t"] >= _t0_ult]
        if dentro:
            limpos = [e for e in limpos if e not in dentro]
            print(f"[sfx] {len(dentro)} efeito(s) automatico(s) tirado(s) de "
                  f"dentro do remate: som sem causa na tela em cima da tirada "
                  f"({', '.join(sorted({e['nome'] for e in dentro}))})")

    # A DENSIDADE, e por que ela afrouxou (03/09, item 4).
    #
    # Era um efeito a cada 2,5 s -- dezoito num vídeo de 45 s. Comédia de
    # DIÁLOGO se sonoriza com efeito pontual e escasso: o efeito existe para
    # marcar o que aconteceu, e quando ele acontece a cada dois segundos ele
    # deixa de marcar coisa nenhuma e vira textura de desenho antigo. Um a
    # cada 4 s dá onze num vídeo de 45 s, que ainda é generoso e deixa cada
    # um ser ouvido.
    #
    # O corte continua sendo por GANHO: fica o que o roteiro marcou de
    # propósito e o impacto forte; sai o pop de encosto.
    teto = max(4, int(_duracao_total(trechos) / 4.0))
    if len(limpos) > teto:
        # o gancho nao disputa vaga: ele e' o som que decide se alguem fica
        # para ouvir os outros (ver o comentario em `gancho: true`, acima)
        ganchos = [e for e in limpos if e.get("gancho")]
        resto = [e for e in limpos if not e.get("gancho")]
        fortes = ganchos + sorted(resto, key=lambda e: -e["ganho"])[
            :max(0, teto - len(ganchos))]
        cortados = len(limpos) - len(fortes)
        limpos = sorted(fortes, key=lambda e: e["t"])
        print(f"[sfx] {cortados} efeito(s) cortado(s) por densidade "
              f"(teto de {teto} num video de {_duracao_total(trechos):.0f}s)")
    # O STINGER DO REMATE -- o "segundo punchline" (11/09, T1 do PLANO-TRILHA).
    #
    # O canal já cria o silêncio antes da tirada (o breque) e não punha NADA
    # dentro dele: o `rimshot` está no catálogo com ganho 0,95 e nunca foi
    # disparado por ninguém, porque `DA_ACAO` só dá som a evento físico (e
    # está certo) e nada dizia "a tirada acabou de acontecer". Silêncio sem
    # resolução lê como falha de áudio, não como piada.
    #
    # O TEMPO É O QUE IMPORTA, e ele veio de medida (SFX Engine, "Perfecting
    # Sound Effects Timing in Comedy Videos"): a ficha caindo é +20 a +40
    # quadros DEPOIS do beat -- 0,8 a 1,7 s. Junto com a fala vira pontuação
    # de locutor de rádio. Por isso `RESPIRO_FINAL` subiu para 1,9 s
    # (`expressao.py`): o quadro segura o rosto da virada enquanto o som cai.
    #
    # QUAL som sai do TEXTO do remate, que já está no spec: dinheiro é a
    # registradora, derrota é o "errou", e o resto é o ba-dum-tss. Nenhum som
    # novo -- os três já existiam, sem uso.
    stingers = []
    # DEPOIS DA ULTIMA FALA NAO ENTRA SOM NENHUM QUE O ROTEIRO NAO TENHA
    # PEDIDO (13/09, terceira vez que o dono cobra a mesma coisa: *"no canal
    # en tivemos NOVAMENTE no final do video um efeito sonoro sem sentido"*,
    # e depois *"o erro do audio continuou"*).
    #
    # O QUE EU TINHA FEITO, E POR QUE NAO BASTOU. Na volta anterior tirei o
    # som AUTOMATICO de dentro do remate (o thud do gesto injetado) e a
    # assinatura, e MANTIVE o stinger de 11/09 (T1), porque ele tinha um
    # racional escrito: *"silencio sem resolucao le como falha de audio"*. O
    # video `317c0b76` saiu com um `rimshot` a 17,1 s, pico 0,665 -- o unico
    # som forte depois da tirada, e exatamente o que o dono ouviu e chamou de
    # sem sentido. De novo.
    #
    # O RACIONAL DE T1 ESTAVA ERRADO PARA ESTE CANAL, e o proprio projeto ja
    # tinha decidido isso: o `Montar Spec` descarta `rimshot` do remate desde
    # 12/09 porque *"o punch cai no silencio"* (GUIA §47) -- a mesma sessao
    # que T1 contradisse por outra porta. Ba-dum-tss em TODO video nao e'
    # pontuacao, e' carimbo: ele toca igual quando a piada funcionou e quando
    # nao funcionou, e um som que nao depende de nada na tela e' a definicao
    # do que o dono vem reclamando desde 27/08.
    #
    # Fica UMA regra, e ela vale para o fim do video inteiro: som depois da
    # ultima fala so' existe se o ROTEIRO o escreveu. `stinger_para` continua
    # aqui -- ela e' quem escolhe o som quando o roteiro pede um sem dizer
    # qual -- e `ASSINATURA_DEPOIS_S` sobrevive para o A/B, como o
    # `FECHO_DO_VAO` de 04/09.
    if trechos:
        ult = trechos[-1]
        t_fim = float(ult.get("_inicio_s", 0.0)) + float(ult.get("_dur_voz", 0.0))
        _pedido = [s for s in (ult.get("sfx") or [])
                   if float(s.get("em", 0.0) if isinstance(s, dict) else 0.0) >= 0.5]
        if _pedido:
            print(f"[sfx] o remate tem {len(_pedido)} som(ns) do roteiro; "
                  f"nenhum automatico entra depois dele")
        else:
            print(f"[sfx] nada depois da tirada ({t_fim:.1f}s): o punch cai no "
                  f"silencio (o stinger automatico saiu em 13/09)")
    # E ELA MARCA O CORTE DE VOLTA DA ABERTURA FRIA (T4): o `whoosh` que o
    # roteirista já põe ali diz "outro momento"; a assinatura em cima dele diz
    # "este canal". Ganho baixo: é carimbo, não anúncio.
    if len(trechos) > 1 and trechos[0].get("flash"):
        stingers.append({"nome": "assinatura",
                         "t": float(trechos[1].get("_inicio_s", 0.0)) + 0.05,
                         "ganho": 0.55, "corte": True})

    if passos:
        print(f"[sfx] {len(passos)} pisada(s) em cadencia")
    if cortes_sonoros:
        print(f"[sfx] {len(cortes_sonoros)} whoosh(es) marcando corte de plano")
    return sorted(limpos + passos + cortes_sonoros + stingers, key=lambda e: e["t"])


# O stinger entra 0,8 s depois da última sílaba (a faixa medida é 0,8-1,7);
# a assinatura vem em cima da cauda dele. Ver `eventos_do_spec`.
STINGER_DEPOIS_S = 0.80
ASSINATURA_DEPOIS_S = 1.25

# O que o TEXTO do remate diz que ele é. Dinheiro no remate é a registradora
# (metade das esquetes deste canal é sobre dinheiro saindo); derrota dita em
# voz alta é o "errou"; o resto é piada, e piada leva o ba-dum-tss.
_REMATE_DINHEIRO = ("real", "reais", "conto", "pila", "centavo", "r$",
                    "pix", "boleto", "parcela", "juros", "multa", "taxa")
_REMATE_DERROTA = ("bloque", "cancel", "reprov", "negativ", "acabou",
                   "perdeu", "perdi", "nao pode", "nao da", "fechad", "proibid",
                   "errad", "expir", "venceu", "vencid", "recus", "indefer",
                   "suspens", "sem sinal", "morreu", "quebrou")

# AS LISTAS SAO DO IDIOMA (13/09) -- e ate hoje so' existiam em portugues.
#
# Foi assim que o canal EN ganhou um `rimshot` em TODO video: nenhuma palavra
# de `_REMATE_DINHEIRO` nem de `_REMATE_DERROTA` aparece em ingles, entao
# `stinger_para` caia sempre no `return "rimshot"` -- o ba-dum-tss de piada
# pronta, em cima de um remate que muitas vezes nao e' piada de tirada. E' a
# mesma familia de defeito que a `LICENCA` do gesto teve em 12/09: uma tabela
# de palavras escrita para uma lingua servindo dois canais.
_REMATE_DINHEIRO_EN = ("buck", "dollar", "$", "cent", "rent", "bill", "fee",
                       "fine", "interest", "payment", "installment", "charge",
                       "deposit", "refund", "invoice", "tax", "owes", "owe")
_REMATE_DERROTA_EN = ("banned", "blocked", "cancel", "denied", "rejected",
                      "expired", "broken", "broke it", "it's over", "its over",
                      "gone", "lost", "failed", "shut down", "locked",
                      "no longer", "can't", "cant ", "not allowed", "dead",
                      "sold out", "closed", "suspended", "declined")


def stinger_para(fala, idioma=None):
    """Qual stinger o remate pede, lendo o texto dele.

    `idioma` escolhe o jogo de palavras (prefixo basta: 'en' -> en-US); sem
    ele, pt-BR -- ver `_REMATE_DINHEIRO_EN`.
    """
    s = str(fala or "").lower()
    for a, b in (("á", "a"), ("ã", "a"), ("â", "a"), ("é", "e"), ("ê", "e"),
                 ("í", "i"), ("ó", "o"), ("ô", "o"), ("õ", "o"), ("ú", "u"),
                 ("ç", "c")):
        s = s.replace(a, b)
    ingles = str(idioma or "").lower().startswith("en")
    dinheiro = _REMATE_DINHEIRO_EN if ingles else _REMATE_DINHEIRO
    derrota = _REMATE_DERROTA_EN if ingles else _REMATE_DERROTA
    import re as _re
    if any(p in s for p in dinheiro) or _re.search(r"\b\d{2,}\b", s):
        return "caixa"
    if any(p in s for p in derrota):
        return "erro"
    return "rimshot"


def _duracao_total(trechos):
    if not trechos:
        return 20.0
    ult = trechos[-1]
    return float(ult.get("_inicio_s", 0.0)) + float(ult.get("dur", 0.0)) or 20.0


# =====================================================================
# TRILHA
# =====================================================================
# Progressão I-V-vi-IV: a mesma de metade da música pop do século, e por um
# motivo -- ela não resolve em lugar nenhum, então dá para cortar em
# qualquer compasso sem soar interrompida. Um Short dura 20 segundos e
# termina no meio de tudo.
_GRAUS = {
    # maior, aberta: o mundo está bem e nada foi revelado ainda
    "leve":     [(0, 4, 7), (7, 11, 14), (9, 12, 16), (5, 9, 12)],
    # menor com o VI napolitano: não resolve e não relaxa
    "tenso":    [(0, 3, 7), (8, 12, 15), (5, 8, 12), (7, 11, 14)],
    # menor plagal, lenta: derrota, o personagem perdeu
    "triste":   [(0, 3, 7), (5, 8, 12), (0, 3, 7), (7, 10, 14)],
    # dois acordes a um semitom: a coisa mais próxima de "algo vem aí"
    "suspense": [(0, 3, 6), (1, 4, 7), (0, 3, 6), (11, 2, 5)],
    # maior com sétima e trítono: o soar de quem se acha, deslizando
    "deboche":  [(0, 4, 10), (5, 9, 15), (0, 4, 10), (6, 10, 16)],
    # cadência autêntica: só para quando a piada FECHA em vitória
    "triunfo":  [(0, 4, 7), (5, 9, 12), (7, 11, 14), (0, 4, 7)],
}
_TONICA = 261.63          # dó central

# A EMOÇÃO DO TRECHO ESCOLHE A TRILHA. O roteirista já rotula cada trecho com
# uma expressão (é ela que move a cara e a prosódia da voz); a trilha passa a
# ler o MESMO rótulo. Sem isto ela tocava a mesma progressão alegre do começo
# ao fim, inclusive por baixo do desespero -- e era isso que a fazia soar
# colada por cima do vídeo em vez de dentro dele.
ESTILO_DA_EMOCAO = {
    "neutro": "leve", "sorrindo": "leve", "confiante": "triunfo",
    "surpreso": "suspense", "duvida": "suspense", "pensando": "suspense",
    "bravo": "tenso", "irritado": "tenso", "chocado": "tenso",
    "desesperado": "tenso", "triste": "triste", "desdem": "deboche",
}

# Quanto a trilha "aperta" em cada emoção: andamento e volume relativos.
INTENSIDADE_DA_EMOCAO = {
    "neutro": 1.00, "sorrindo": 1.00, "confiante": 1.05,
    "surpreso": 1.06, "duvida": 0.92, "pensando": 0.88,
    "bravo": 1.16, "irritado": 1.12, "chocado": 1.18,
    "desesperado": 1.22, "triste": 0.80, "desdem": 0.95,
}


def segmentos_do_spec(spec):
    """A trilha, trecho a trecho: [{inicio, dur, estilo, intensidade}].

    O ARCO. Uma esquete de 20 segundos tem começo, escalada e virada, e a
    trilha precisa acompanhar isso -- é o que separa música de fundo de
    música em cima. Cada trecho vira um segmento com o estilo que a emoção
    dele pede.

    O BREQUE DO PUNCHLINE. O último trecho entra com a música cortada: o
    silêncio antes da tirada é o instrumento mais barato da comédia, e é
    o mesmo motivo pelo qual `expressao.respiro_sugerido` dá 0,85 s de
    pausa ali. A trilha volta junto com o rimshot.
    """
    trechos = spec.get("trechos") or []
    fora = []
    for i, tr in enumerate(trechos):
        dur = float(tr.get("_dur_voz", 0.0))
        if dur <= 0:
            continue
        emo = str(tr.get("expressao", "neutro")).strip().lower()
        seg = {"inicio": float(tr.get("_inicio_s", 0.0)),
               "dur": float(tr.get("dur", dur)),
               "estilo": ESTILO_DA_EMOCAO.get(emo, "leve"),
               "intensidade": INTENSIDADE_DA_EMOCAO.get(emo, 1.0),
               "_flash": bool(tr.get("flash"))}
        if i == len(trechos) - 1 and len(trechos) > 1:
            seg["breque"] = True
        fora.append(seg)
    return _arco(fora)


# A TRILHA CONHECE A ESTRUTURA, E NÃO SÓ A EMOÇÃO (11/09, T2 do PLANO-TRILHA).
#
# Até aqui cada trecho virava um segmento com o estilo da EMOÇÃO declarada
# da fala, e só. A esquete tem quatro partes -- gancho, escalada, virada,
# remate -- e a trilha não recebia nenhuma delas: recebia seis adjetivos
# soltos. No vídeo do ônibus (10/09) o arco saiu `triunfo -> deboche -> tenso
# -> tenso -> triunfo -> leve`: a esquete escala de um jeito e a música de
# outro, e às vezes ela DESCE no degrau mais alto porque a emoção declarada
# ali era `neutro`.
#
# O arco é fixo de propósito -- é a forma da esquete deste canal:
#
#     gancho     entra no meio do compasso, já andando, com peso alto
#     escalada   sobe 1 semitom por degrau e +8% de andamento, e a
#                intensidade nunca cai de um degrau para o seguinte
#     virada     o breque (já existia)
#     remate     volta no tom e no andamento do degrau mais alto
#
# A emoção continua decidindo a PROGRESSÃO (harmonia); a estrutura decide o
# tom, o andamento e o peso. Música que sobe junto com a escalada é o que
# faz o espectador sentir que a coisa está piorando -- e "a coisa piora" é
# o motor cômico inteiro deste canal.
SEMITONS_POR_DEGRAU = 1
SEMITONS_MAX = 3
ANDAMENTO_POR_DEGRAU = 0.08
ANDAMENTO_MAX = 1.24


def _arco(segs):
    if not segs:
        return segs
    n = len(segs)
    i_gancho = next((i for i, s in enumerate(segs) if not s.get("_flash")), 0)
    i_remate = n - 1
    degrau = 0
    piso_int = 0.0
    for i, s in enumerate(segs):
        if s.get("_flash"):
            s["papel"] = "flash"
            s["intensidade"] = max(s["intensidade"], 1.15)
            s["transpor"], s["andamento"] = 0, 1.0
        elif i == i_gancho:
            s["papel"] = "gancho"
            s["intensidade"] = max(s["intensidade"], 1.10)
            s["transpor"], s["andamento"] = 0, 1.0
            s["entrada_quente"] = True
        elif i == i_remate and n > 1:
            s["papel"] = "remate"
            # o remate volta no tom e no andamento do degrau mais alto: voltar
            # ao tom do começo depois do breque leria como "não aconteceu nada"
            s["transpor"] = min(SEMITONS_MAX, max(0, degrau - 1) * SEMITONS_POR_DEGRAU)
            s["andamento"] = min(ANDAMENTO_MAX, 1.0 + max(0, degrau - 1) * ANDAMENTO_POR_DEGRAU)
        else:
            s["papel"] = "escalada"
            s["degrau"] = degrau
            s["transpor"] = min(SEMITONS_MAX, degrau * SEMITONS_POR_DEGRAU)
            s["andamento"] = min(ANDAMENTO_MAX, 1.0 + degrau * ANDAMENTO_POR_DEGRAU)
            # a intensidade nunca cai dentro da escalada, e `leve` no meio da
            # escalada vira `tenso`: o degrau mais alto não pode soar como o
            # começo só porque a fala ali foi declarada `neutro`
            s["intensidade"] = max(s["intensidade"], piso_int, 1.0 + 0.04 * degrau)
            if degrau >= 1 and s["estilo"] == "leve":
                s["estilo"] = "tenso"
            piso_int = s["intensidade"]
            degrau += 1
        s.pop("_flash", None)
    return segs


# Quanto de BATERIA cada estilo aguenta. Groove por baixo de derrota soa
# como deboche do personagem, e a trilha triste é a única que precisa
# respirar; o resto do arco pede pulso.
PESO_RITMO = {"leve": 1.00, "tenso": 1.05, "triste": 0.30,
              "suspense": 0.55, "deboche": 0.95, "triunfo": 1.10}

BPM_PADRAO = 122.0


def _nota(f, dur, sr=SR, brilho=0.30):
    """Uma nota de marimba: fundamental, oitava e uma quinta acima, com
    envelope percussivo. Instrumento de barra é quase só fundamental --
    é por isso que ele não briga com a voz, que vive nos harmônicos."""
    t = _t(dur, sr)
    x = (np.sin(2 * np.pi * f * t)
         + brilho * np.sin(2 * np.pi * 2 * f * t)
         + brilho * 0.35 * np.sin(2 * np.pi * 3 * f * t))
    ataque = np.minimum(1.0, t / 0.006)
    return x * ataque * _exp(t, 0.16 + 0.4 * (200.0 / max(f, 60.0)))


# ---------------------------------------------------------------------
# OS OUTROS INSTRUMENTOS (28/08)
# ---------------------------------------------------------------------
# Até aqui existia UM timbre -- a marimba -- e ele tocava em todo vídeo do
# canal, qualquer que fosse a história. O que mudava era a progressão, o
# que é diferença de HARMONIA: quem assiste ouve o mesmo som de sempre e
# não relaciona a música com nada do que está vendo. Foi a queixa de 28/08
# ("trilha sem nexo com o contexto").
#
# Cada função abaixo é um timbre inteiro em cinco linhas, porque timbre é
# só isto: quais harmônicos existem, como o volume nasce e como ele morre.
# Nenhuma delas baixa arquivo nem depende de licença.
def _corda(f, dur, sr=SR, brilho=0.30):
    """Naipe de cordas: dente de serra suave, ataque lento, vibrato. É o
    som que sustenta -- o contrário de uma barra percutida."""
    t = _t(dur, sr)
    vib = 1.0 + 0.004 * np.sin(2 * np.pi * 5.2 * t)
    x = np.zeros(len(t))
    for h, g in ((1, 1.0), (2, 0.5), (3, 0.32), (4, 0.18), (5, 0.10)):
        x += g * np.sin(2 * np.pi * f * h * t * vib)
    ataque = np.minimum(1.0, t / 0.09)
    solta = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.12))
    return x * 0.45 * ataque * solta


def _pluck(f, dur, sr=SR, brilho=0.30):
    """Corda dedilhada (cavaquinho, ukulele): harmônicos ímpares fortes e
    decaimento rápido. É o que dá o staccato de samba e de circo."""
    t = _t(dur, sr)
    x = (np.sin(2 * np.pi * f * t)
         + 0.55 * np.sin(2 * np.pi * 3 * f * t)
         + 0.28 * np.sin(2 * np.pi * 5 * f * t))
    ataque = np.minimum(1.0, t / 0.003)
    return x * 0.6 * ataque * _exp(t, 0.085)


def _eletrico(f, dur, sr=SR, brilho=0.30):
    """Piano elétrico: uma senoide modulada por outra (FM curta), decaindo.
    É o timbre redondo de lo-fi, e o que menos ocupa espaço da voz."""
    t = _t(dur, sr)
    mod = np.sin(2 * np.pi * f * 2 * t) * _exp(t, 0.05) * 2.2
    x = np.sin(2 * np.pi * f * t + mod)
    ataque = np.minimum(1.0, t / 0.008)
    return x * 0.7 * ataque * _exp(t, 0.30)


def _guitarra(f, dur, sr=SR, brilho=0.30):
    """Guitarra distorcida: onda quadrada arredondada pela tangente.
    Sustenta e é grossa -- por isso toca poucas notas, e curtas."""
    t = _t(dur, sr)
    x = np.tanh(3.2 * np.sin(2 * np.pi * f * t))
    x = _passa_baixa(x, 3400, sr)
    ataque = np.minimum(1.0, t / 0.004)
    solta = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.02))
    return x * 0.5 * ataque * solta


def _sino(f, dur, sr=SR, brilho=0.30):
    """Sino/celesta: parciais INARMÔNICOS e cauda longa. O timbre que soa
    errado de propósito -- é a base do terror e do suspense de brinquedo."""
    t = _t(dur, sr)
    x = (np.sin(2 * np.pi * f * t)
         + 0.6 * np.sin(2 * np.pi * f * 2.76 * t)
         + 0.35 * np.sin(2 * np.pi * f * 5.4 * t))
    return x * 0.45 * np.minimum(1.0, t / 0.002) * _exp(t, 0.55)


def _orgao(f, dur, sr=SR, brilho=0.30):
    """Órgão/sopro: harmônicos inteiros e volume plano do começo ao fim.
    Não tem ataque nem morte -- é o que faz uma nota parecer suspensa."""
    t = _t(dur, sr)
    x = (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * 2 * f * t)
         + 0.3 * np.sin(2 * np.pi * 3 * f * t) + 0.2 * np.sin(2 * np.pi * 4 * f * t))
    env = np.minimum(np.minimum(1.0, t / 0.05),
                     np.maximum(0.0, (dur - t) / 0.05))
    return x * 0.4 * np.minimum(env, 1.0)


def _quadrada(f, dur, sr=SR, brilho=0.30):
    """Onda quadrada de console de 8 bits (13/10, HISTORICO §109 -- canal de
    pixel art). Pulso de 25% e queda curta: o som de chip que o estilo pede."""
    t = _t(dur, sr)
    x = np.where((f * t) % 1.0 < 0.25, 1.0, -1.0)
    env = np.minimum(1.0, t / 0.004) * np.maximum(0.25, _exp(t, 0.35))
    solta = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.01))
    return x * 0.22 * env * solta


def _piano_velho(f, dur, sr=SR, brilho=0.30):
    """Piano de bar desafinado (13/10, §109 -- canal de mangueira anos 30):
    duas cordas levemente fora de afinacao batem entre si (o 'honky-tonk')."""
    t = _t(dur, sr)
    x = (np.sin(2 * np.pi * f * t) + np.sin(2 * np.pi * f * 1.006 * t)
         + 0.35 * np.sin(2 * np.pi * 2 * f * t) + 0.15 * np.sin(2 * np.pi * 3 * f * t))
    return x * 0.28 * np.minimum(1.0, t / 0.003) * _exp(t, 0.45)


TIMBRES = {"marimba": _nota, "cordas": _corda, "pluck": _pluck,
           "eletrico": _eletrico, "guitarra": _guitarra, "sino": _sino,
           "orgao": _orgao, "quadrada": _quadrada, "piano_velho": _piano_velho}


# ---------------------------------------------------------------------
# A SEÇÃO RÍTMICA (27/08 à noite)
# ---------------------------------------------------------------------
# A trilha antiga era só marimba: harmonia bonita, andamento de sala de
# espera e nada abaixo de 130 Hz. Ela cumpria o que se pediu dela em 29/08
# -- "tirar o silêncio de estúdio de trás da voz" -- e não cumpre o que se
# pede agora, que é PRENDER. O que segura alguém que está rolando o feed é
# pulso: bumbo, chimbal e um baixo andando.
#
# E é a maneira de encher a faixa sem estourar nada: a voz mora entre 200 e
# 4000 Hz, o baixo mora abaixo de 130 e o chimbal acima de 6 kHz. As três
# coisas ocupam sentidos diferentes do mesmo ouvido, e nenhuma delas
# disputa espectro com a fala -- que é o que faz "mais música" virar "menos
# inteligível" quando se erra a faixa.
def _bumbo():
    """Bumbo: varredura grave rápida, mais um estalo de pele."""
    t = _t(0.24)
    corpo = _varredura(115, 44, 0.24, curva=6.5) * _exp(t, 0.055)
    pele = _passa_baixa(_ruido(len(t), 41), 2400) * _exp(t, 0.004) * 0.30
    return _fade(corpo + pele, ms=3)


def _chimbal(aberto=False):
    dur = 0.17 if aberto else 0.045
    t = _t(dur)
    x = _passa_alta(_ruido(len(t), 43 if aberto else 47), 6500)
    return _fade(x * _exp(t, 0.055 if aberto else 0.012) * 0.5, ms=2)


def _palma():
    """Palma no 2 e no 4. As três cópias muito juntas são o que faz soar
    como VÁRIAS mãos em vez de um estalo só -- é assim que a palma de
    música gravada é feita."""
    n = int(0.24 * SR)
    x = np.zeros(n)
    for em, g in ((0.0, 1.0), (0.008, 0.7), (0.017, 0.5)):
        t = _t(0.20)
        c = _passa_alta(_passa_baixa(_ruido(len(t), 53), 5200), 1100) * _exp(t, 0.035)
        i = int(em * SR)
        m = min(len(c), n - i)
        x[i:i + m] += c[:m] * g
    return _fade(x * 0.45)


def bipe(dur, sr=SR):
    """O "piiii" da TV: onda de 1 kHz, que é a frequência padronizada para
    censura em transmissão e que o ouvido reconhece na hora.

    Senoide pura com 8ms de rampa nas pontas -- sem elas o corte estala, e
    o estalo soa como defeito de áudio em vez de censura."""
    t = _t(max(dur, 0.08), sr)
    x = np.sin(2 * np.pi * 1000.0 * t)
    r = max(8, int(0.008 * sr))
    x[:r] *= np.linspace(0, 1, r)
    x[-r:] *= np.linspace(1, 0, r)
    return x.astype(np.float32) * 0.55


def _censurar_voz(voz, janelas, sr=SR):
    """Apaga a voz nas janelas de palavrão e põe o bipe no lugar.

    A voz é apagada de VERDADE, não abaixada: o que sobrasse por baixo do
    tom seria justamente a sílaba que se quer esconder. As rampas de 15ms
    nas bordas evitam o clique do corte seco.

    O LIPSYNC NÃO MUDA. O envelope da boca é medido antes desta função
    (ver palito_cutout.render): o personagem continua articulando enquanto
    o bipe toca, que é exatamente o que a TV mostra."""
    if not janelas:
        return voz
    x = np.array(voz, dtype=np.float32, copy=True)
    r = max(8, int(0.015 * sr))
    for t0, t1 in janelas:
        i0, i1 = int(max(0.0, t0) * sr), int(max(0.0, t1) * sr)
        i1 = min(i1, len(x))
        if i1 <= i0:
            continue
        janela = np.zeros(i1 - i0, dtype=np.float32)
        m = min(r, len(janela) // 2)
        if m:
            janela[:m] = np.linspace(1, 0, m)
            janela[-m:] = np.linspace(0, 1, m)
        x[i0:i1] *= janela
        tom = bipe((i1 - i0) / float(sr), sr)
        cabe = min(len(tom), len(x) - i0)
        x[i0:i0 + cabe] += tom[:cabe]
    return x


def _caixa():
    """Caixa: ruído de esteira em cima de um corpo curto. É o que separa
    rock e funk de "marimba com palma" -- a palma é festa, a caixa é
    batida."""
    t = _t(0.16)
    corpo = np.sin(2 * np.pi * 190 * t) * _exp(t, 0.02) * 0.5
    esteira = _passa_alta(_ruido(len(t), 59), 1800) * _exp(t, 0.055)
    return _fade(corpo + esteira, ms=2)


def _baixo(f, dur, sr=SR):
    """Nota de baixo: quase só fundamental. Ele vive abaixo de 130 Hz, que
    é a faixa que o vídeo inteiro tinha vazia -- e é a faixa que dá a
    sensação física de "tem música tocando" sem tapar uma sílaba."""
    t = _t(dur, sr)
    x = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)
    ataque = np.minimum(1.0, t / 0.008)
    corte = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.03))
    return x * ataque * corte * _exp(t, 0.5)


def _808(f, dur, sr=SR):
    """O grave do trap: senoide que CAI de afinação nos primeiros 40ms e
    depois sustenta. É uma nota e um bumbo na mesma coisa."""
    t = _t(dur, sr)
    fase = 2 * np.pi * (f * t + (f * 1.9) * 0.04 * (1 - np.exp(-t / 0.04)))
    x = np.sin(fase)
    corte = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.04))
    return np.tanh(x * 1.4) * corte * _exp(t, 0.42)


def _pedal(f, dur, sr=SR):
    """Nota grave longa e imóvel: o baixo do suspense, que não anda a
    lugar nenhum de propósito."""
    t = _t(dur, sr)
    x = np.sin(2 * np.pi * f * t) * (1.0 + 0.03 * np.sin(2 * np.pi * 4.5 * t))
    env = np.minimum(np.minimum(1.0, t / 0.15), np.maximum(0.0, (dur - t) / 0.2))
    return x * np.minimum(env, 1.0)


BAIXOS = {"colcheias": _baixo, "808": _808, "pedal": _pedal}

# ---------------------------------------------------------------------
# LEVADAS -- onde cai cada peça da bateria, em fração do compasso
# ---------------------------------------------------------------------
# `bumbo`, `caixa` e `chimbal` são listas de (posição, ganho). A posição é
# fração do compasso, então a mesma levada serve para qualquer andamento.
# `nenhuma` existe porque suspense e terror precisam de AUSÊNCIA de
# bateria: pulso de bateria embaixo de tensão vira desenho animado.
LEVADAS = {
    "pop":    {"bumbo": [(0, 1.0), (0.5, 0.85), (0.75, 0.5)],
               "caixa": [(0.25, 0.75), (0.75, 0.75)],
               "chimbal": [(i / 8.0, 0.55 if i % 2 == 0 else 0.32) for i in range(8)]},
    # tamborzão: o bumbo em três, sincopado, e a caixa no contratempo
    "funk":   {"bumbo": [(0, 1.0), (0.1875, 0.8), (0.375, 0.9), (0.6875, 0.85)],
               "caixa": [(0.25, 0.8), (0.5, 0.6), (0.75, 0.9)],
               "chimbal": [(i / 16.0, 0.30) for i in range(16)]},
    # samba: surdo no 2 e no 4, tamborim miúdo em cima
    "samba":  {"bumbo": [(0.25, 0.7), (0.75, 1.0)],
               "caixa": [(0.375, 0.5), (0.625, 0.6), (0.875, 0.7)],
               "chimbal": [(i / 16.0, 0.34 if i % 2 else 0.20) for i in range(16)]},
    "rock":   {"bumbo": [(0, 1.0), (0.375, 0.7), (0.5, 0.9)],
               "caixa": [(0.25, 1.0), (0.75, 1.0)],
               "chimbal": [(i / 8.0, 0.5) for i in range(8)]},
    # half-time: a caixa só no 3, e o chimbal picotado em tercinas
    "trap":   {"bumbo": [(0, 1.0), (0.4375, 0.7)],
               "caixa": [(0.5, 1.0)],
               "chimbal": [(i / 16.0, 0.34) for i in range(16)]
                          + [(0.75 + i / 48.0, 0.30) for i in range(3)]},
    "lofi":   {"bumbo": [(0, 0.8), (0.5625, 0.6)],
               "caixa": [(0.25, 0.55), (0.75, 0.55)],
               "chimbal": [(i / 8.0, 0.22) for i in range(8)]},
    # marcha de circo: oompah -- grave no tempo, tampa no contratempo
    "marcha": {"bumbo": [(0, 1.0), (0.5, 1.0)],
               "caixa": [(0.25, 0.8), (0.75, 0.8)],
               "chimbal": [(i / 8.0, 0.4) for i in range(8)]},
    "epica":  {"bumbo": [(0, 1.0), (0.25, 0.5), (0.5, 0.9), (0.75, 0.5)],
               "caixa": [(0.5, 0.7)],
               "chimbal": []},
    "nenhuma": {"bumbo": [(0, 0.55)], "caixa": [], "chimbal": []},
}


# ---------------------------------------------------------------------
# GÊNEROS -- a trilha que o ROTEIRO escolhe (28/08)
# ---------------------------------------------------------------------
# O que estava errado até aqui: a trilha era uma só, sempre a mesma
# marimba a 122 bpm, em todo vídeo do canal. A emoção do trecho mudava a
# progressão -- o que é uma diferença real, mas pequena demais para quem
# assiste: som igual em cima de histórias diferentes lê como música
# genérica colada por cima, que foi a queixa de 28/08.
#
# Agora o vídeo tem um GÊNERO, e quem o escolhe é o roteirista, junto com
# a história -- é ele que sabe se a esquete é uma perseguição de boleto
# (funk), uma espera de call center (espera), um drama de novela sobre uma
# cebola (novela) ou um terror de barata na cozinha (terror). A escolha
# entra no spec em `musica.genero`, sai de lista fechada e é validada no
# "Montar Spec do Palito", como todo vocabulário deste projeto.
#
# O que o gênero decide: instrumento, levada de bateria, tipo de baixo,
# andamento e quanto de percussão. O que ele NÃO decide: a progressão de
# acordes, que continua vindo da emoção de cada trecho -- é assim que a
# trilha muda dentro do vídeo sem trocar de música no meio.
GENEROS = {
    "comedia_leve": {"bpm": 120, "timbre": "marimba", "levada": "pop",
                     "baixo": "colcheias", "peso": 1.00, "oitava": 0},
    "funk":         {"bpm": 130, "timbre": "pluck", "levada": "funk",
                     "baixo": "808", "peso": 1.15, "oitava": 0},
    "samba":        {"bpm": 100, "timbre": "pluck", "levada": "samba",
                     "baixo": "colcheias", "peso": 1.00, "oitava": 12},
    "rock":         {"bpm": 148, "timbre": "guitarra", "levada": "rock",
                     "baixo": "colcheias", "peso": 1.10, "oitava": -12},
    "trap":         {"bpm": 140, "timbre": "sino", "levada": "trap",
                     "baixo": "808", "peso": 1.05, "oitava": 12},
    "lofi":         {"bpm": 82, "timbre": "eletrico", "levada": "lofi",
                     "baixo": "colcheias", "peso": 0.75, "oitava": 0},
    "suspense":     {"bpm": 96, "timbre": "sino", "levada": "nenhuma",
                     "baixo": "pedal", "peso": 0.50, "oitava": 0},
    "terror":       {"bpm": 76, "timbre": "sino", "levada": "nenhuma",
                     "baixo": "pedal", "peso": 0.45, "oitava": -12},
    "epico":        {"bpm": 104, "timbre": "cordas", "levada": "epica",
                     "baixo": "colcheias", "peso": 1.10, "oitava": -12},
    "novela":       {"bpm": 88, "timbre": "cordas", "levada": "lofi",
                     "baixo": "colcheias", "peso": 0.60, "oitava": 0},
    "circo":        {"bpm": 136, "timbre": "orgao", "levada": "marcha",
                     "baixo": "colcheias", "peso": 1.05, "oitava": 0},
    # a musiquinha de espera de call center, que é o som de metade das
    # esquetes deste canal acontecendo
    "espera":       {"bpm": 96, "timbre": "orgao", "levada": "lofi",
                     "baixo": "colcheias", "peso": 0.55, "oitava": 0},
    # 13/10 (HISTORICO §109): os canais dos motores web. So' os estilos que os
    # pedem os usam (`formatos.<estilo>.trilha` no config); a dupla nao os ve
    # porque nao estao em GENEROS_CAMA.
    "chiptune":     {"bpm": 132, "timbre": "quadrada", "levada": "pop",
                     "baixo": "colcheias", "peso": 0.95, "oitava": 12},
    "ragtime":      {"bpm": 150, "timbre": "piano_velho", "levada": "marcha",
                     "baixo": "colcheias", "peso": 1.05, "oitava": 0},
}
GENERO_PADRAO = "comedia_leve"

# ============================================================================
# QUAL TRILHA PODE ENTRAR, E QUANDO (03/09, item 3 do dono do projeto:
# *"trilha sonora completamente fora de sentido"*)
# ============================================================================
#
# O DEFEITO, MEDIDO. O v001 é uma esquete sobre uma taxa de R$ 4,90 de conta
# digital e foi trilhado como **`suspense`**. No corpus antigo, `suspense` e
# `terror` somam 5 dos 16 gêneros escolhidos -- um terço dos vídeos deste
# canal de comédia saiu com trilha de filme de terror.
#
# A CAUSA NÃO É O GERADOR DE MÚSICA: é o contrato. `genero` é escolha livre do
# roteirista numa lista PLANA de doze, sem nenhum critério que a ligue ao
# material. Um LLM diante de doze opções equiprováveis sorteia.
#
# O QUE A PRÁTICA DE TRILHA DIZ, e é o que organiza a lista:
#
#   1. **A trilha serve à FUNÇÃO da cena, não ao assunto dela.** Ela não
#      ilustra "banco" nem "conta": ela diz ao espectador em que registro
#      assistir. Por isso não existe "trilha de tema", existe trilha de tom.
#   2. **Comédia com diálogo se trilha com CAMA LEVE, não com dramaticidade.**
#      Música dramática embaixo de uma piada instrui a plateia a levar a sério
#      e mata o riso -- é o erro clássico de scoring cômico. A cama tem de
#      sustentar sem competir com a fala.
#   3. **O silêncio antes do remate vale mais que qualquer nota.** O corte da
#      música imediatamente antes da tirada é o instrumento mais barato da
#      comédia. Isto o motor JÁ faz (`breque` no último segmento, com o
#      rimshot voltando junto) e continua certo.
#   4. **A incongruência deliberada é um recurso real** -- trilhar o trivial
#      como se fosse épico é uma piada de verdade. Mas ela só funciona quando
#      o TEXTO joga a escalada a sério; solta, ela não lê como ironia, lê
#      como erro. É exatamente a diferença entre o que o dono viu e o que se
#      queria.
#
# ENTÃO A LISTA DEIXA DE SER PLANA. Dois grupos:
#
#   · CAMA (padrão): pode entrar sempre. São as trilhas que sustentam
#     diálogo cômico sem instruir o espectador a se assustar.
#   · REGISTRO SÉRIO: só entra quando o roteiro DECLARA a ironia
#     (`musica.ironia: true`). Sem a declaração, cai na cama, com o motivo no
#     log. Prompt é pedido, código é garantia (lei 16): pedir "não use terror
#     sem motivo" a um modelo saturado é o que não funcionou até aqui.
GENEROS_CAMA = ("comedia_leve", "espera", "lofi", "samba", "funk", "circo")
GENEROS_SERIOS = ("suspense", "terror", "epico", "novela", "rock", "trap")

# A CAMA SAI DO ASSUNTO, e só entre as camas (T3 do PLANO-TRILHA, 11/09).
#
# Até aqui a tabela conhecia UM assunto -- call center -> `espera` -- e o
# rodízio de 10/09 passava por cima dela: uma esquete de dinheiro saía em
# `samba` porque era a vez do samba. O rodízio consertou o defeito certo
# (`comedia_leve` em 3 de 3 vídeos) e criou um menor: trilha aleatória com
# boas maneiras.
#
# Agora o ASSUNTO decide primeiro e o rodízio DESEMPATA. A lista é só de
# camas de propósito -- foi casar gênero com assunto que pôs `suspense` numa
# esquete de taxa de R$ 4,90 em 03/09, e a diferença é que nenhuma destas
# pode assustar ninguém. Duas pistas no texto é o piso; abaixo disso a
# esquete não tem assunto sonoro e o rodízio manda, como antes.
CAMA_DO_ASSUNTO = {
    "espera": ("atendente", "suporte", "central", "protocolo", "ligacao",
               "ligar", "liguei", "telefone", "espera", "aguard", "fila",
               "chamado", "sac", "ouvidoria", "call", "senha", "guiche",
               "cartorio", "documento", "carimbo", "etapa", "formulario"),
    "funk":   ("real", "reais", "conto", "pila", "pix", "boleto", "parcela",
               "juros", "multa", "taxa", "cartao", "divida", "troco", "grana",
               "dinheiro", "pagar", "pagou", "cobr", "emprest", "caixa"),
    "lofi":   ("casa", "cozinha", "quarto", "sofa", "geladeira", "marmita",
               "mae", "pai", "filho", "filha", "vo ", "vovo", "irma", "irmao",
               "familia", "jantar", "almoco", "cama", "televisao"),
    "samba":  ("vizinh", "rua", "calcada", "portao", "condominio", "predio",
               "sindico", "festa", "churrasco", "bar ", "boteco", "cerveja",
               "onibus", "ponto", "praca", "esquina"),
    "circo":  ("plano", "regra", "protocolo", "manual", "passo a passo",
               "tecnica", "metodo", "genial", "esperto", "garanto", "confia",
               "so tem uma", "infalivel"),
    "comedia_leve": ("chefe", "reuniao", "escritorio", "trabalho", "email",
                     "e-mail", "planilha", "relatorio", "cracha", "ponto",
                     "colega", "estagi", "rh"),
}
# compatibilidade: quem importava a lista antiga continua achando o nome
PALAVRAS_ESPERA = CAMA_DO_ASSUNTO["espera"]
PISTAS_MIN = 2


def genero_permitido(genero, ironia=False, falas=None, por=""):
    """O gênero que vai tocar de verdade, e por quê.

    Devolve `(genero, motivo)`. O motivo entra no log: quando a trilha sai
    diferente do que o roteiro pediu, isso tem de aparecer -- é a mesma regra
    de `cenarios.resolver`, e ela existe porque troca silenciosa foi o que
    escondeu o fundo verde por duas sessões.

    `por` diz DE ONDE veio o pedido: `"rodizio"` é a escolha cega de
    `roteirista2.trilhaDaVolta`, e ela cede ao assunto quando o texto tem
    um (T3). Um gênero pedido de propósito pelo roteiro continua mandando."""
    g = str(genero or "").strip().lower()
    if g and g not in GENEROS:
        return _cama_para(falas), f"'{g}' nao existe no catalogo"
    if not g:
        return _cama_para(falas), "o roteiro nao pediu trilha"
    if g in GENEROS_SERIOS and not ironia:
        return (_cama_para(falas),
                f"'{g}' e registro serio e o roteiro nao declarou ironia "
                f"(`musica.ironia: true`); trilha dramatica embaixo de piada "
                f"instrui a plateia a levar a serio")
    if str(por or "").lower() == "rodizio":
        do_assunto, pistas = _cama_do_assunto(falas)
        if do_assunto and do_assunto != g:
            return do_assunto, (f"o assunto pede '{do_assunto}' ({pistas} "
                                f"pista(s) nas falas); o rodizio tinha dado '{g}'")
    return g, "pedido"


def _cama_do_assunto(falas):
    """(cama, n_pistas) que o texto das falas pede, ou (None, 0)."""
    texto = " ".join(str(f or "") for f in (falas or [])).lower()
    for a, b in (("á", "a"), ("ã", "a"), ("â", "a"), ("é", "e"), ("ê", "e"),
                 ("í", "i"), ("ó", "o"), ("ô", "o"), ("õ", "o"), ("ú", "u"),
                 ("ç", "c")):
        texto = texto.replace(a, b)
    melhor, pontos = None, 0
    for cama, pistas in CAMA_DO_ASSUNTO.items():
        n = sum(texto.count(p) for p in pistas)
        if n > pontos:
            melhor, pontos = cama, n
    if pontos >= PISTAS_MIN:
        return melhor, pontos
    return None, pontos


def _cama_para(falas):
    """A cama que o assunto pede, entre as camas; sem assunto, a padrão."""
    cama, _ = _cama_do_assunto(falas)
    return cama or GENERO_PADRAO


def trilha(dur_s, estilo="leve", bpm=None, semente=3, sr=SR, segmentos=None,
           genero=None, laco=False):
    """Bed instrumental do tamanho exato do vídeo, em três camadas.

    `genero` (28/08) é a escolha do ROTEIRO -- funk, suspense, novela,
    circo, espera... Ele decide o INSTRUMENTO, a levada de bateria, o tipo
    de baixo e o andamento; ver GENEROS. `segmentos` continua decidindo a
    PROGRESSÃO e a intensidade trecho a trecho, pela emoção. Os dois eixos
    são independentes de propósito: o vídeo tem uma música só, e ela segue
    a cena por dentro.

    O QUE MUDOU EM 27/08 À NOITE
        A trilha era só marimba, a 104 bpm: calma, relaxante e exatamente o
        contrário do que um Short precisa. "Tirar o silêncio de estúdio",
        que era o pedido de 29/08, ela cumpria; PRENDER quem está rolando o
        feed, não -- para isso é preciso PULSO, e pulso é bumbo, chimbal e
        um baixo andando em colcheias.

        Entraram três camadas separadas, e é a separação que impede o
        estouro:

        HARMONIA  marimba, o arpejo que já existia -- 200 Hz a 2 kHz
        RITMO     bumbo, chimbal e palma -- grave curto e agudo curto
        GRAVE     baixo em colcheias -- abaixo de 130 Hz

        Cada uma é normalizada SOZINHA antes de se somarem, em proporção
        fixa. Sem isso a proporção entre elas dependeria de quantas notas
        por acaso se sobrepuseram, e a mesma esquete sairia com mistura
        diferente a cada render.

        E as três ocupam faixas diferentes do ouvido: a voz mora de 200 Hz
        a 4 kHz, o baixo abaixo de 130 e o chimbal acima de 6k. É por isso
        que dá para encher mais o áudio sem tapar uma sílaba -- "mais
        música" só vira "menos inteligível" quando se põe mais coisa NA
        FAIXA DA VOZ.

    `segmentos` (ver `segmentos_do_spec`) faz a trilha SEGUIR A CENA: cada
    trecho toca no estilo que a emoção dele pede, com o andamento, o volume
    e o PESO DE BATERIA daquela emoção, e o último entra depois de um
    breque."""
    gen = GENEROS.get(str(genero or "").strip().lower()) or GENEROS[GENERO_PADRAO]
    bpm = float(bpm or gen["bpm"])
    instrumento = TIMBRES.get(gen["timbre"], _nota)
    nota_grave = BAIXOS.get(gen["baixo"], _baixo)
    levada = LEVADAS.get(gen["levada"], LEVADAS["pop"])
    oitava = float(gen.get("oitava", 0))

    n = int(dur_s * sr)
    harmonia = np.zeros(n + sr, dtype=np.float32)
    ritmo = np.zeros(n + sr, dtype=np.float32)
    grave = np.zeros(n + sr, dtype=np.float32)
    rng = np.random.default_rng(semente)

    # a percussão é a mesma onda toda vez: sintetizar por batida custaria
    # mais que o resto da trilha inteira num vídeo de 20 segundos
    bumbo, palma, caixa = _bumbo(), _palma(), _caixa()
    chimbal, chimbal_ab = _chimbal(False), _chimbal(True)
    # samba e circo levam PALMA no lugar da caixa: é a diferença entre
    # "banda tocando" e "bateria de estúdio"
    tampa = palma if gen["levada"] in ("samba", "marcha", "pop") else caixa

    def por(bus, sinal, em, g=1.0):
        i = int(em * sr)
        # A ENTRADA QUENTE COMEÇA ANTES DO ZERO (T2): o gancho entra no meio
        # do compasso, e a metade que ficou antes do vídeo simplesmente não
        # toca. Sem este corte um índice negativo escreveria no fim do buffer.
        if i < 0:
            sinal = sinal[-i:]
            i = 0
        if i >= len(bus) or not len(sinal):
            return
        m = min(len(sinal), len(bus) - i)
        bus[i:i + m] += sinal[:m].astype(np.float32) * g

    if not segmentos:
        segmentos = [{"inicio": 0.0, "dur": dur_s, "estilo": estilo,
                      "intensidade": 1.0}]

    c = 0
    entrada_quente = bool(segmentos and segmentos[0].get("entrada_quente"))
    for seg in segmentos:
        est = seg.get("estilo", estilo)
        acordes = _GRAUS.get(est, _GRAUS["leve"])
        k_int = float(seg.get("intensidade", 1.0))
        k_bat = PESO_RITMO.get(est, 1.0) * k_int * float(gen.get("peso", 1.0))
        # A ESTRUTURA MANDA NO TOM E NO ANDAMENTO (T2): cada degrau da
        # escalada sobe um semitom e 8% de andamento -- ver `_arco`.
        transpor = float(seg.get("transpor", 0.0))
        andamento = float(seg.get("andamento", 1.0))
        compasso = 4 * 60.0 / (bpm * (0.85 + 0.15 * k_int) * andamento)
        colcheia = compasso / 8.0
        t = float(seg.get("inicio", 0.0))
        fim = min(t + float(seg.get("dur", 0.0)), dur_s)
        # BREQUE: a música cai antes da tirada e volta com ela. O silêncio
        # antes do punchline é o instrumento mais barato da comédia.
        if seg.get("breque"):
            t += min(0.85, max(0.0, (fim - t) * 0.35))
        # ENTRADA QUENTE (T2): o gancho começa no meio do compasso, já
        # andando -- o primeiro tempo forte ficou antes do vídeo começar.
        if seg.get("entrada_quente"):
            t -= compasso / 2.0
        primeiro = True
        while t < fim:
            grau = acordes[c % len(acordes)]
            # O CORTE CAI NA BATIDA (T6). Cada segmento começa no início do
            # trecho, então o tempo forte já coincide com o corte de plano
            # por construção; o que faltava era o corte ser SENTIDO. O bumbo
            # do primeiro compasso de cada trecho entra 25% mais forte.
            acento = 1.25 if (primeiro and not seg.get("entrada_quente")) else 1.0
            primeiro = False
            # --- RITMO. Onde cai cada peça é a LEVADA do gênero: o mesmo
            # motor toca pop, tamborzão, samba, rock ou half-time só
            # mudando esta tabela (ver LEVADAS).
            for pos, gg in levada["bumbo"]:
                por(ritmo, bumbo, t + pos * compasso,
                    gg * k_bat * (acento if pos == 0 else 1.0))
            for pos, gg in levada["caixa"]:
                por(ritmo, tampa, t + pos * compasso, gg * 0.9 * k_bat)
            ult = len(levada["chimbal"]) - 1
            for j, (pos, gg) in enumerate(levada["chimbal"]):
                # o chimbal aberto no fim do compasso é o que faz a volta do
                # laço soar como decisão e não como emenda
                por(ritmo, chimbal_ab if j == ult else chimbal,
                    t + pos * compasso, gg * k_bat)
            # --- GRAVE. Colcheias andando, ou uma nota longa só, conforme o
            # gênero: baixo que anda embaixo de suspense desmancha a tensão,
            # e nota parada embaixo de funk mata o que ele tem de melhor.
            if gen["baixo"] == "pedal":
                por(grave, nota_grave(_TONICA * 2 ** ((grau[0] + transpor) / 12.0) / 4.0,
                                      compasso, sr), t, 0.9 * k_int)
            elif gen["baixo"] == "808":
                for j, dur_n in ((0.0, compasso * 0.45), (0.5, compasso * 0.30),
                                 (0.75, compasso * 0.22)):
                    semi = grau[0] + transpor + (7 if j >= 0.75 else 0)
                    por(grave, nota_grave(_TONICA * 2 ** (semi / 12.0) / 4.0,
                                          dur_n, sr),
                        t + j * compasso, 0.95 * k_int)
            else:
                for j in range(8):
                    semi = grau[0] + transpor + (7 if j >= 6 else 0)
                    por(grave, nota_grave(_TONICA * 2 ** (semi / 12.0) / 4.0,
                                          colcheia * 0.9, sr),
                        t + j * colcheia, (0.9 if j % 2 == 0 else 0.55) * k_int)
            # --- HARMONIA. Arpejo de colcheias, com uma nota trocada de vez
            # em quando para o laço de 4 compassos não ficar óbvio. Timbre
            # que SUSTENTA (cordas, órgão) toca acorde parado em vez de
            # arpejo: arpejo rápido de naipe de cordas vira confusão.
            if gen["timbre"] in ("cordas", "orgao"):
                for idx in range(3):
                    semi = grau[idx] + oitava + transpor
                    por(harmonia, instrumento(_TONICA * 2 ** (semi / 12.0),
                                              compasso * 0.96, sr),
                        t, 0.30 * k_int)
            else:
                ordem = [0, 1, 2, 1, 2, 1, 0, 1]
                for j, idx in enumerate(ordem):
                    if rng.random() < 0.12:
                        continue
                    semi = (grau[idx] + oitava + transpor
                            + (12 if rng.random() < 0.18 else 0))
                    por(harmonia, instrumento(_TONICA * 2 ** (semi / 12.0),
                                              colcheia * 2.2, sr),
                        t + j * colcheia, (0.30 if j % 2 else 0.42) * k_int)
            t += compasso
            c += 1

    def _nivelar(bus, alvo):
        x = bus[:n]
        p = float(np.max(np.abs(x)))
        return x * (alvo / p) if p > 1e-6 else x

    # proporção fixa entre as camadas: a harmonia continua sendo a que se
    # ouve, o baixo dá o corpo e a bateria dá o pulso sem virar o assunto
    out = (_nivelar(harmonia, 0.60) + _nivelar(grave, 0.52)
           + _nivelar(ritmo, 0.46))
    # LIMITADOR ANTES do nível final. A tangente arredonda os picos em vez
    # de cortá-los, e é o que permite subir a energia média da trilha sem
    # que o pico suba junto -- "prende sem estourar" é exatamente isto.
    out = np.tanh(out * 0.9) / math.tanh(0.9)
    p = float(np.max(np.abs(out))) or 1.0
    out = (out * (0.8 / p)).astype(np.float32)
    # entrada e saída: a trilha nasce e morre fora do quadro. Com ENTRADA
    # QUENTE (T2) a rampa de entrada cai de 0,9 s para 0,12 s: a música já
    # está andando quando o vídeo começa, e é o que "já andando" quer dizer.
    # NO LOOP A TRILHA NAO NASCE NEM MORRE (14/09). O video da manha mediu a
    # cama no fim a 0,14 da mediana: a rampa de saida de 1,4 s abaixava o
    # fim, e `_emendar_bed` o costurava na rampa de ENTRADA de 0,9 s -- duas
    # pontas quase mudas emendadas uma na outra. Com laco a entrada e' quente
    # e nao ha saida: quem fecha o som e' a emenda.
    fi = int((0.12 if (entrada_quente or laco) else 0.9) * sr)
    fo = 0 if laco else int(1.4 * sr)
    if n > fi + fo:
        out[:fi] *= np.linspace(0, 1, fi)
        if fo:
            out[-fo:] *= np.linspace(1, 0, fo)
    return out


# =====================================================================
# MIXAGEM
# =====================================================================
def _ler_wav(caminho):
    with wave.open(caminho) as w:
        sr, n, larg, canais = (w.getframerate(), w.getnframes(),
                               w.getsampwidth(), w.getnchannels())
        raw = w.readframes(n)
    if larg != 2:
        raise RuntimeError(f"{caminho}: esperava 16 bits, veio {larg * 8}")
    x = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    if canais > 1:
        x = x.reshape(-1, canais).mean(axis=1)
    return x, sr


def _escrever_wav(caminho, x, sr=SR):
    x = np.clip(x, -1.0, 1.0)
    with wave.open(caminho, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((x * 32000.0).astype("<i2").tobytes())
    return caminho


def _ajustar(x, n):
    """Exatamente n amostras: corta o que sobra, completa o que falta.

    POR QUE (run #15, 29/08): a trilha morreu com "operands could not be
    broadcast together with shapes (486960,) (486720,)" e o vídeo saiu sem
    música, com a falha registrada só numa linha do log. Três comprimentos
    passam por aqui -- a voz, a trilha e a curva de ducking -- e cada um é
    calculado de um jeito (duração x taxa, blocos inteiros de 20ms,
    arredondamento de float). Bater sozinhos é coincidência; 240 amostras
    de diferença, um centésimo de segundo, custaram a trilha inteira."""
    if len(x) == n:
        return x
    if len(x) > n:
        return x[:n]
    return np.pad(x, (0, n - len(x)), mode="edge" if len(x) else "constant")


def _ducking(voz, sr, ataque=0.05, saida=0.32):
    """Ganho 0..1 para a trilha, a partir de onde há voz.

    Envelope com ATAQUE rápido e SAÍDA lenta: a trilha tem que sumir na
    hora em que a fala começa e voltar devagar depois que ela termina. Se
    subir rápido, ela bombeia dentro das pausas entre palavras e o
    resultado chama mais atenção do que a trilha inteira."""
    jan = max(1, int(0.02 * sr))
    n = len(voz) // jan
    if n < 2:
        return np.ones(len(voz), dtype=np.float32)
    blocos = np.abs(voz[:n * jan]).reshape(n, jan).max(axis=1)
    piso = max(blocos.max() * 0.06, 0.01)
    alvo = np.where(blocos > piso, 1.0, 0.0)
    ka = math.exp(-jan / (ataque * sr))
    ks = math.exp(-jan / (saida * sr))
    suave = np.empty(n, dtype=np.float32)
    z = 0.0
    for i, v in enumerate(alvo):
        k = ka if v > z else ks
        z = v + (z - v) * k
        suave[i] = z
    g = 1.0 + (_db(DUCK_DB) - 1.0) * suave
    # np.repeat devolve blocos inteiros: o resto da divisão fica de fora, e
    # a curva sai mais curta que a voz. _ajustar completa com o último valor
    return _ajustar(np.repeat(g, jan), len(voz))


def _emendar_bed(faixa, cauda_s, sr):
    """A cama fecha o laço: o fim dela vira o começo dela.

    POR QUE (13/09, ordem do dono: *"video en nao ficou em loop"*)
        O vídeo loopa desde 12/09 -- medido no arquivo entregue, o último
        quadro é o primeiro com 95,8% dos pixels idênticos. O que não loopava
        era o SOM, e o envelope do MP4 mostra o tamanho do buraco:

            fim do vídeo (18,50s)   pico 0,039   ~silêncio
            começo (0,00s)          pico 0,853   o susto do gancho

        Silêncio de um lado, estouro do outro. A imagem emendava e o ouvido
        cortava -- e é o ouvido que decide se aquilo foi um loop ou um fim.

        A causa é a GRADE da cama: `trilha` põe as peças de ritmo a cada
        compasso (`while t < fim`), e num gênero de 80 bpm o compasso tem 3 s.
        O último compasso cabe inteiro antes do fim, então o último segundo e
        meio do vídeo só tem a cauda decaindo das notas anteriores. Para um
        vídeo que termina, isso é um fade-out de graça; para um vídeo que
        recomeça, é um buraco.

    O QUE ESTA FUNÇÃO FAZ
        Os últimos `cauda_s` segundos da cama passam a ser um crossfade
        (smoothstep, o mesmo do dissolve da imagem) para os PRIMEIROS
        `cauda_s` segundos dela. É o espelho exato do que o vídeo faz com os
        quadros -- lá o último dissolve no primeiro, aqui a cama faz o mesmo.

    SÓ A CAMA, E ISSO IMPORTA
        Se o crossfade fosse da mistura inteira, o susto do gancho (que mora
        em t=0) tocaria DUAS vezes: uma na emenda e outra no rewatch. A cama
        é a única camada contínua do vídeo -- voz e efeito são eventos, e
        evento repetido na emenda é o defeito que se está consertando.
    """
    n = len(faixa)
    c = int(max(0.0, cauda_s) * sr)
    if c < 2 or n < 2 * c:
        return faixa
    u = np.linspace(0.0, 1.0, c, dtype=np.float32)
    u = u * u * (3.0 - 2.0 * u)
    saida = faixa.copy()
    saida[n - c:] = faixa[n - c:] * (1.0 - u) + faixa[:c] * u
    return saida


class _FaixaReal(Exception):
    """Sinal interno: a cama vem da biblioteca, nao do sintetizador."""


# A FAIXA REAL NA MISTURA (22/10). Numeros de mixagem de narracao com cama:
# a faixa vem com RMS em -14 dBFS (`trilha_biblioteca.normalizar`), entra
# `GANHO_FAIXA_DB` abaixo disso nas pausas e afunda mais `DUCK_FAIXA_DB`
# embaixo da fala. A cama sintetica tinha -18/-11 porque o RMS dela e' baixo;
# a faixa gravada e' densa, e com o mesmo numero cobriria a voz.
GANHO_FAIXA_DB = -9.0
GANHO_FAIXA_SEM_VOZ_DB = -2.0
DUCK_FAIXA_DB = -9.0
SR_SAIDA = 48000


def _curva_gancho(m, sr, db, ate_s, volta_s=0.4):
    """17/12 (MINI P4): a cama entra `db` mais baixa no gancho (0..ate_s) e volta ao nivel em `volta_s`."""
    t = np.arange(m, dtype=np.float32) / float(sr)
    q = np.clip((t - ate_s) / max(volta_s, 1e-3), 0.0, 1.0)
    return (_db(db) + (1.0 - _db(db)) * q).astype(np.float32)


def _mixar_faixa_real(mix, voz, sr, real, destino, n, loop_cauda_s):
    """Voz+efeitos (no sr da voz) + faixa real (48 kHz) -> WAV de 48 kHz.

    A voz e os efeitos sao REAMOSTRADOS pelo ffmpeg (filtro de verdade, nao
    interpolacao linear) e a faixa entra inteira, com o brilho acima de 12 kHz
    que a mistura a 24 kHz cortava."""
    import subprocess
    import trilha_biblioteca as TB
    arq, rot, cfg = real
    tmp24, tmp48 = destino + ".vs24.wav", destino + ".vs48.wav"
    _escrever_wav(tmp24, np.clip(mix, -1.0, 1.0), sr)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", tmp24, "-af", "aresample=resampler=soxr",
                    "-ar", str(SR_SAIDA), tmp48], check=False)
    if not os.path.exists(tmp48):
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", tmp24, "-ar", str(SR_SAIDA), tmp48], check=True)
    vs, _ = _ler_wav(tmp48)
    m = int(round(n * SR_SAIDA / float(sr)))
    vs = _ajustar(vs, m)
    faixa, _ = _ler_wav(arq)
    faixa = _ajustar(TB.normalizar(faixa), m)
    tem_voz = float(np.max(np.abs(voz))) > 0.02 if len(voz) else False
    if tem_voz:
        faixa = TB.cavar_voz(faixa, SR_SAIDA)
    if loop_cauda_s > 0:
        faixa = _emendar_bed(faixa, loop_cauda_s, SR_SAIDA)
    g = _db(float(cfg.get("ganho_faixa_db", GANHO_FAIXA_DB if tem_voz else GANHO_FAIXA_SEM_VOZ_DB)))
    duck = _ducking(_ajustar(voz, n), sr)
    # a curva de ducking foi feita no sr da voz: leva para 48 kHz
    duck_faixa = float(cfg.get("duck_faixa_db", DUCK_FAIXA_DB))   # 17/12 (MINI P4): o estilo pode pedir menos ducking
    duck = 1.0 + (duck - 1.0) * (_db(duck_faixa) - 1.0) / (_db(DUCK_DB) - 1.0)
    duck48 = np.interp(np.arange(m) * (sr / float(SR_SAIDA)), np.arange(len(duck)), duck).astype(np.float32)
    if cfg.get("gancho_db") is not None:
        duck48 = duck48 * _curva_gancho(m, SR_SAIDA, float(cfg["gancho_db"]), float(cfg.get("gancho_s", 0.6)))
    # 1,2 s de fade no fim (o laco, quando ha, ja' emendou a cama no comeco)
    if loop_cauda_s <= 0:
        f = min(m, int(1.2 * SR_SAIDA))
        faixa[m - f:] *= np.linspace(1.0, 0.0, f, dtype=np.float32)
    out = vs + faixa * g * duck48
    pico = float(np.max(np.abs(out))) if len(out) else 0.0
    if pico > 0.98:
        out = np.tanh(out * 0.9) / np.tanh(0.9)
    for t in (tmp24, tmp48, arq):
        try:
            os.remove(t)
        except OSError:
            pass
    print(f"[musica] mistura a {SR_SAIDA} Hz com faixa real ({rot}), "
          f"cama {20 * math.log10(max(g, 1e-6)):.0f} dB, ducking {duck_faixa:.0f} dB"
          + (f", gancho {float(cfg['gancho_db']):.0f} dB ate' {float(cfg.get('gancho_s', 0.6)):.1f} s" if cfg.get("gancho_db") is not None else ""))
    return _escrever_wav(destino, out, SR_SAIDA)


def mixar(voz_wav, eventos, destino, musica=None, dur_s=None, sr=SR, bipes=None,
          loop_cauda_s=0.0, camas=None):
    """Voz + efeitos + trilha -> um WAV só, que é o que o ffmpeg recebe.

    `musica` é o bloco `musica` do spec (ou None/False para desligar):
        {"genero": "funk", "bpm": 130, "ganho_db": -18, "url": "..."}
    `genero` é a escolha do roteirista (ver GENEROS) e decide o som do
    vídeo; `segmentos` (montado no render, a partir da emoção de cada
    trecho) decide como ele se move por dentro. Com `url` a faixa é lida
    do disco (job.py baixa); sem ela, sintetizada.

    Devolve o caminho do mix. Falha em qualquer etapa devolve a voz
    original: o vídeo pode sair sem trilha, não pode sair sem voz."""
    try:
        voz, sr_voz = _ler_wav(voz_wav)
    except Exception as e:
        print(f"[sfx] nao consegui ler a voz ({e}); seguindo sem mixagem")
        return voz_wav
    if sr_voz != sr:
        sr = sr_voz
    # CENSURA ANTES DE TUDO: o bipe entra na voz, não por cima da mistura.
    # Assim ele é abafado pelo mesmo ducking e sai no mesmo nível da fala
    # que ele substitui -- um tom somado no fim soaria colado por cima.
    if bipes:
        voz = _censurar_voz(voz, bipes, sr)
        print(f"[censura] {len(bipes)} bipe(s): "
              + ", ".join(f"{a:.1f}-{b:.1f}s" for a, b in bipes))

    n = len(voz)
    if dur_s:
        n = max(n, int(dur_s * sr))
    mix = np.zeros(n, dtype=np.float32)
    mix[:len(voz)] += voz

    usados = []
    g_sfx = _db(GANHO_SFX_DB)
    for e in (eventos or []):
        onda = efeito_gravado(e.get("nome"), sr, f"{float(e.get('t', 0)):.2f}")
        if onda is None:
            onda = efeito(e.get("nome"))
            if onda is not None and sr != SR:
                onda = np.interp(np.arange(int(len(onda) * sr / SR)) * (SR / sr), np.arange(len(onda)), onda).astype(np.float32)
        if onda is None:
            print(f"[sfx] efeito desconhecido: {e.get('nome')!r}")
            continue
        i = int(max(0.0, float(e.get("t", 0.0))) * sr)
        if i >= n:
            continue
        m = min(len(onda), n - i)
        base = GANHO_BASE.get(str(e.get("nome", "")).strip().lower(), 0.7)
        mix[i:i + m] += onda[:m] * (g_sfx * base * float(e.get("ganho", 1.0)))
        if not e.get("cadencia"):        # a cadência já se anunciou em bloco
            usados.append(f"{e['nome']}@{float(e.get('t', 0)):.1f}s")
    if usados:
        print(f"[sfx] {len(usados)} efeitos: {', '.join(usados)}")

    # CAMAS DE AMBIENTE: [(inicio_s, fim_s, tipo)] -- o lugar de cada cena
    if camas:
        duck_amb = 1.0 + (_ducking(_ajustar(voz, n), sr) - 1.0) * 0.55
        g_amb = _db(GANHO_AMBIENTE_DB)
        tipos = []
        for j, (a, b, tipo) in enumerate(camas):
            i0, i1 = int(max(0.0, a) * sr), min(n, int(max(a, b) * sr))
            if i1 - i0 < int(0.3 * sr):
                continue
            x = ambiente(tipo, (i1 - i0) / sr, sr, semente=j)
            mix[i0:i0 + len(x)] += x[: i1 - i0] * g_amb * duck_amb[i0:i0 + len(x)][: i1 - i0]
            tipos.append(tipo)
        if tipos:
            print(f"[sfx] ambiente: {', '.join(tipos)}")

    real = None
    if musica:
        cfg = musica if isinstance(musica, dict) else {}
        try:
            caminho = cfg.get("arquivo")
            if caminho and os.path.exists(caminho):
                faixa, sr_m = _ler_wav(caminho)
                if sr_m != sr:
                    # reamostragem linear: a trilha é bed, não solo -- o
                    # erro de interpolação some 21 dB abaixo da voz
                    faixa = np.interp(np.arange(n) * sr_m / float(sr),
                                      np.arange(len(faixa)), faixa).astype(np.float32)
                while len(faixa) < n:                    # loop até cobrir
                    faixa = np.concatenate([faixa, faixa])
                faixa = faixa[:n]
                print(f"[musica] faixa do disco: {os.path.basename(caminho)}")
            else:
                segs = cfg.get("segmentos") or None
                # O GÊNERO PASSA PELO PORTÃO (03/09, item 3). Ver
                # `genero_permitido`: registro sério só entra com ironia
                # declarada, e a troca sempre diz o motivo.
                gen, motivo = genero_permitido(cfg.get("genero"),
                                               ironia=bool(cfg.get("ironia")),
                                               falas=cfg.get("falas"),
                                               por=cfg.get("por", ""))
                if motivo != "pedido":
                    print(f"[musica] '{cfg.get('genero')}' -> '{gen}': {motivo}")
                # A FAIXA DE VERDADE PRIMEIRO (22/10, ver trilha_biblioteca):
                # com faixa do genero, a cama sai de la, a 48 kHz, e entra
                # depois (`_mixar_faixa_real`); sem faixa, a sintetica de sempre.
                if not cfg.get("so_sintetica"):
                    try:
                        import trilha_biblioteca as TB
                        arq, rot = TB.faixa_para(gen or GENERO_PADRAO, cfg.get("semente", 3), n / float(sr),
                                                 destino + ".faixa.wav")
                        if arq:
                            real = (arq, rot, cfg)
                            print(f"[musica] faixa real: {rot}")
                        else:
                            print(f"[musica] biblioteca: {rot}; usando a sintetizada")
                    except Exception as e:                    # noqa: BLE001
                        print(f"[musica] biblioteca indisponivel ({e}); usando a sintetizada")
                if real:
                    raise _FaixaReal()
                # SEMENTE POR VÍDEO: duas esquetes do mesmo gênero não podem
                # sair com o arpejo idêntico nota por nota. O fila_id é o que
                # há de único em cada vídeo, e ele já está no spec.
                sem = abs(hash(str(cfg.get("semente", 3)))) % 10000
                faixa = trilha(n / float(sr), cfg.get("estilo", "leve"),
                               cfg.get("bpm"), semente=sem, sr=sr,
                               segmentos=segs, genero=gen,
                               laco=loop_cauda_s > 0)
                g_nome = gen or GENERO_PADRAO
                if segs:
                    def _rot(s):
                        p = s.get("papel", "")
                        extra = ""
                        if p == "escalada":
                            extra = f"+{int(s.get('transpor', 0))}st"
                        elif p == "remate":
                            extra = "volta"
                        elif p == "gancho":
                            extra = "quente"
                        return f"{s.get('estilo', 'leve')}({extra})" if extra \
                            else s.get("estilo", "leve")
                    print(f"[musica] genero {g_nome} "
                          f"({GENEROS[g_nome]['timbre']} + {GENEROS[g_nome]['levada']}, "
                          f"{float(cfg.get('bpm') or GENEROS[g_nome]['bpm']):.0f} bpm); "
                          "arco: " + " -> ".join(_rot(s) for s in segs)
                          + (" (com breque no punchline)"
                             if any(s.get("breque") for s in segs) else ""))
                else:
                    print(f"[musica] genero {g_nome}, "
                          f"{float(cfg.get('bpm') or GENEROS[g_nome]['bpm']):.0f} bpm")
            g = _db(float(cfg.get("ganho_db", GANHO_MUSICA_DB)))
            duck = _ducking(_ajustar(voz, n), sr)
            if cfg.get("duck_db") is not None:   # 17/12 (MINI P4): menos ducking na cama sintetica tambem
                duck = 1.0 + (duck - 1.0) * (_db(float(cfg["duck_db"])) - 1.0) / (_db(DUCK_DB) - 1.0)
            if cfg.get("gancho_db") is not None:
                duck = _ajustar(duck, n) * _curva_gancho(n, sr, float(cfg["gancho_db"]), float(cfg.get("gancho_s", 0.6)))
            # A EMENDA DO LAÇO, antes do ducking: ver `_emendar_bed`. Depois
            # do ducking ela emendaria a cama JÁ abaixada pela fala, e o nível
            # do fim deixaria de casar com o do começo -- que é justamente o
            # que se está consertando.
            bed = _ajustar(faixa, n)
            if loop_cauda_s > 0:
                bed = _emendar_bed(bed, loop_cauda_s, sr)
                print(f"[musica] cama emendada no laco: os ultimos "
                      f"{loop_cauda_s:.2f}s dissolvem no comeco dela")
            mix += bed * g * _ajustar(duck, n)
        except _FaixaReal:
            pass
        except Exception as e:
            print(f"[musica] falhou ({e}); seguindo sem trilha")

    if real:
        try:
            return _mixar_faixa_real(mix, voz, sr, real, destino, n, loop_cauda_s)
        except Exception as e:                                # noqa: BLE001
            print(f"[musica] faixa real falhou na mixagem ({e}); seguindo sem trilha")

    # LIMITADOR, não normalizador. Escalar a mistura inteira para caber
    # abaixaria a voz sempre que houvesse um efeito alto -- e a voz é o que
    # não pode variar. A tangente só dobra os picos que passariam de 1.
    pico = float(np.max(np.abs(mix))) if len(mix) else 0.0
    if pico > 0.98:
        mix = np.tanh(mix * 0.9) / np.tanh(0.9)
    return _escrever_wav(destino, mix, sr)


def demo_generos(saida="generos_demo.wav", segundos=6.0, sr=SR):
    """Um wav com TODOS os gêneros em fila, 6 segundos cada, para ouvir a
    diferença antes de gastar um render. `python sfx.py --generos`."""
    partes = []
    for nome in GENEROS:
        x = trilha(segundos, genero=nome, semente=7, sr=sr)
        partes.append(x)
        partes.append(np.zeros(int(0.6 * sr), dtype=np.float32))
    _escrever_wav(saida, np.concatenate(partes), sr)
    print(f"[ok] {saida}  ordem: {', '.join(GENEROS)}")
    return saida


if __name__ == "__main__":
    # Demonstração: um wav com todos os efeitos em fila, para ouvir de uma
    # vez o que existe. `python sfx.py [saida.wav]`
    import sys
    if "--generos" in sys.argv:
        alvo = [a for a in sys.argv[1:] if not a.startswith("--")]
        demo_generos(alvo[0] if alvo else "generos_demo.wav")
        raise SystemExit(0)
    saida = sys.argv[1] if len(sys.argv) > 1 else "sfx_demo.wav"
    nomes = ["susto", "thud", "boing", "whoosh", "pop", "plim", "erro",
             "tremido", "passo", "rimshot",
             "clique", "digitar", "notificacao", "chaves", "gole",
             "papel", "louca", "rangido", "caixa"]
    dur = len(nomes) * 1.6 + 2.0
    x = trilha(dur, "leve") * _db(GANHO_MUSICA_DB + 8)
    for i, nm in enumerate(nomes):
        onda = efeito(nm)
        j = int((1.0 + i * 1.6) * SR)
        x[j:j + len(onda)] += onda[:max(0, len(x) - j)] * _db(GANHO_SFX_DB + 6)
    _escrever_wav(saida, x)
    print(f"[ok] {saida}  ({dur:.0f}s)  ordem: {', '.join(nomes)}")
