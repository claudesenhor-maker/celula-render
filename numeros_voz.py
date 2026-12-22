"""numeros_voz: números, unidades e símbolos por extenso, SÓ para o texto que vai ao motor de voz.

A tela e a legenda continuam com o texto original. O contrato é por palavra:
    pares(texto, lingua) -> [(palavra_original, "como se fala")]
uma entrada por palavra de `texto.split()`, na ordem. A fala pode ter várias palavras ("84" -> "ochenta y cuatro") ou
ser vazia (o "R$" de "R$ 50" é dito depois do número). `recolher` devolve os tempos às palavras originais.
Línguas: es, pt, en. Outra língua: o texto passa intacto. Sem dependências.
"""
import re
import unicodedata

LINGUAS = ('es', 'pt', 'en')

# ---------------------------------------------------------------- inteiros
_ES_U = ('cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete '
         'dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete '
         'veintiocho veintinueve').split()
_ES_D = 'x x x treinta cuarenta cincuenta sesenta setenta ochenta noventa'.split()
_ES_C = 'x ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos'.split()
_PT_U = ('zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete '
         'dezoito dezenove').split()
_PT_D = 'x x vinte trinta quarenta cinquenta sessenta setenta oitenta noventa'.split()
_PT_C = 'x cento duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos'.split()
_EN_U = ('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen '
         'seventeen eighteen nineteen').split()
_EN_D = 'x x twenty thirty forty fifty sixty seventy eighty ninety'.split()


def _es(n, fem=False, apoc=False):
    """apoc: antes de substantivo masculino ou de 'mil' (un, veintiún)."""
    def ate99(k, ap):
        if k < 30:
            s = _ES_U[k]
        else:
            s = _ES_D[k // 10] + (' y ' + _ES_U[k % 10] if k % 10 else '')
        if k % 10 == 1 and k != 11:
            if fem:
                s = s[:-3] + 'una'
            elif ap:
                s = s[:-10] + 'veintiún' if k == 21 else s[:-3] + 'un'
        return s

    def ate999(k, ap):
        if k == 100:
            return 'cien'
        c, r = divmod(k, 100)
        p = []
        if c:
            s = _ES_C[c]
            p.append(s[:-2] + 'as' if fem and c > 1 else s)
        if r:
            p.append(ate99(r, ap))
        return ' '.join(p)
    if n == 0:
        return 'cero'
    p = []
    if n >= 10 ** 6:
        m, n = divmod(n, 10 ** 6)
        p.append('un millón' if m == 1 else _es(m, apoc=True) + ' millones')
    mil, r = divmod(n, 1000)
    if mil:
        p.append('mil' if mil == 1 else ate999(mil, True) + ' mil')
    if r:
        p.append(ate999(r, apoc))
    return ' '.join(p)


def _pt(n, fem=False):
    def ate999(k):
        if k == 100:
            return 'cem'
        c, r = divmod(k, 100)
        p = []
        if c:
            s = _PT_C[c]
            p.append(s[:-2] + 'as' if fem and c > 1 else s)
        if r >= 20:
            p.append(_PT_D[r // 10])
            r %= 10
        if r:
            p.append({1: 'uma', 2: 'duas'}.get(r, _PT_U[r]) if fem else _PT_U[r])
        return ' e '.join(p)
    if n == 0:
        return 'zero'
    grupos = []                       # (valor do grupo, texto)
    for div, um, varios in ((10 ** 9, 'um bilhão', ' bilhões'), (10 ** 6, 'um milhão', ' milhões')):
        g, n = divmod(n, div)
        if g:
            grupos.append((g, um if g == 1 else _pt(g) + varios))
    mil, r = divmod(n, 1000)
    if mil:
        grupos.append((mil, 'mil' if mil == 1 else ate999(mil) + ' mil'))
    if r:
        grupos.append((r, ate999(r)))
    s = grupos[0][1]
    for i, (v, t) in enumerate(grupos[1:], 1):
        ult = i == len(grupos) - 1
        s += (' e ' if ult and (v < 100 or v % 100 == 0) else ' ') + t
    return s


def _en(n):
    def ate999(k):
        c, r = divmod(k, 100)
        p = [_EN_U[c] + ' hundred'] if c else []
        if r >= 20:
            p.append(_EN_D[r // 10] + ('-' + _EN_U[r % 10] if r % 10 else ''))
        elif r:
            p.append(_EN_U[r])
        return ' '.join(p)
    if n == 0:
        return 'zero'
    p = []
    for div, nome in ((10 ** 12, 'trillion'), (10 ** 9, 'billion'), (10 ** 6, 'million'), (1000, 'thousand')):
        g, n = divmod(n, div)
        if g:
            p.append(ate999(g) + ' ' + nome)
    if n:
        p.append(ate999(n))
    return ' '.join(p)


def inteiro(n, lg, fem=False, apoc=False):
    if n < 0:
        return ('minus ' if lg == 'en' else 'menos ') + inteiro(-n, lg, fem, apoc)
    if lg == 'es':
        return _es(n, fem, apoc)
    return _pt(n, fem) if lg == 'pt' else _en(n)


def _digitos(s, lg):
    return ' '.join(inteiro(int(c), lg) for c in s)


def ano_en(n):
    a, b = divmod(n, 100)
    if 2000 <= n < 2010 or b == 0 and a % 10 == 0:
        return _en(n)
    if b == 0:
        return _en(a) + ' hundred'
    return _en(a) + ' ' + ('oh ' + _en(b) if b < 10 else _en(b))


_ORD = {
    'es': ('x primer segund tercer cuart quint sext séptim octav noven', 'x décim vigésim trigésim cuadragésim quincuagésim '
           'sexagésim septuagésim octogésim nonagésim'),
    'pt': ('x primeir segund terceir quart quint sext sétim oitav non', 'x décim vigésim trigésim quadragésim quinquagésim '
           'sexagésim septuagésim octogésim nonagésim'),
}
_ORD_EN = {'one': 'first', 'two': 'second', 'three': 'third', 'five': 'fifth', 'eight': 'eighth', 'nine': 'ninth',
           'twelve': 'twelfth'}


def ordinal(n, lg, fem=False, apoc=False):
    if lg == 'en':
        s = _en(n)
        m = re.search(r'[a-z]+$', s)
        u = m.group(0)
        u = _ORD_EN.get(u) or (u[:-1] + 'ieth' if u.endswith('y') else u + 'th')
        return s[:m.start()] + u
    if not 0 < n < 100:
        return inteiro(n, lg, fem)
    us, ds = (x.split() for x in _ORD[lg])
    v = 'a' if fem else 'o'
    if apoc and lg == 'es' and n in (1, 3):
        return us[n]
    if lg == 'es' and n in (11, 12):
        return ('undécim' if n == 11 else 'duodécim') + v
    return ' '.join(([ds[n // 10] + v] if n >= 10 else []) + ([us[n % 10] + v] if n % 10 else []))


# ---------------------------------------------------------------- leitura do algarismo
_NUM = r'\d+(?:[.,]\d+)*'


def ler_numero(s, lg):
    """'8.849' -> (8849, ''); '1,70' -> (1, '70'). Três algarismos por grupo = milhar (nos roteiros em espanhol aparecem
    tanto 1.700 quanto 1,700), menos depois de zero ('0,125') e, em inglês, depois de ponto ('1.025')."""
    seps = re.findall(r'[.,]', s)
    if not seps:
        return int(s), ''
    partes = re.split(r'[.,]', s)
    grupos = len(partes[0]) <= 3 and partes[0] != '0' and all(len(p) == 3 for p in partes[1:])
    if len(set(seps)) == 1:
        milhar = grupos and (len(seps) > 1 or lg == 'es' or seps[0] == (',' if lg == 'en' else '.'))
        if milhar:
            return int(''.join(partes)), ''
        if len(seps) == 1:
            return int(partes[0]), partes[1]
        return None
    if len(set(seps[:-1])) == 1 and seps[-1] != seps[0] and all(len(p) == 3 for p in partes[1:-1]):
        return int(''.join(partes[:-1])), partes[-1]
    return None


def dizer(s, lg, fem=False, apoc=False):
    v = ler_numero(s, lg)
    if v is None:
        return ' '.join(_digitos(p, lg) for p in re.split(r'[.,]', s))
    n, dec = v
    if not dec:
        if len(s) > 1 and s[0] == '0' and s.isdigit():
            return _digitos(s, lg)
        return inteiro(n, lg, fem, apoc)
    if lg == 'en':
        return _en(n) + ' point ' + _digitos(dec, lg)
    sep = ' coma ' if lg == 'es' else ' vírgula '
    if len(dec) > 3 or dec[0] == '0' and len(dec) > 2:
        d = _digitos(dec, lg)
    else:
        d = ' '.join(['cero' if lg == 'es' else 'zero'] * (len(dec) - len(dec.lstrip('0')))
                     + ([inteiro(int(dec), lg)] if int(dec) else []))
    return inteiro(n, lg) + sep + d


# ---------------------------------------------------------------- unidades: (singular, plural, feminino)
def _u(s, p=None, f=False):
    return s, p or s + 's', f


UNID = {
    'es': {'mm': _u('milímetro'), 'cm': _u('centímetro'), 'm': _u('metro'), 'mts': _u('metro'), 'km': _u('kilómetro'),
           'm²': ('metro cuadrado', 'metros cuadrados', False), 'm2': ('metro cuadrado', 'metros cuadrados', False),
           'km²': ('kilómetro cuadrado', 'kilómetros cuadrados', False), 'km2': ('kilómetro cuadrado', 'kilómetros cuadrados', False),
           'm³': ('metro cúbico', 'metros cúbicos', False), 'm3': ('metro cúbico', 'metros cúbicos', False),
           'km/h': ('kilómetro por hora', 'kilómetros por hora', False), 'm/s': ('metro por segundo', 'metros por segundo', False),
           'mg': _u('miligramo'), 'g': _u('gramo'), 'kg': _u('kilo'), 't': _u('tonelada', f=True), 'ml': _u('mililitro'),
           'l': _u('litro'), 'min': _u('minuto'), 's': _u('segundo'), 'seg': _u('segundo'), 'ms': _u('milisegundo'),
           'h': _u('hora', f=True), 'hs': _u('hora', f=True), 'v': _u('voltio'), 'w': _u('vatio'), 'kw': _u('kilovatio'),
           'kwh': ('kilovatio hora', 'kilovatios hora', False), 'hz': ('hercio', 'hercios', False), 'atm': _u('atmósfera', f=True),
           '°c': ('grado Celsius', 'grados Celsius', False), 'ºc': ('grado Celsius', 'grados Celsius', False),
           '°f': ('grado Fahrenheit', 'grados Fahrenheit', False), '°': _u('grado'), '%': ('por ciento', 'por ciento', False)},
    'pt': {'mm': _u('milímetro'), 'cm': _u('centímetro'), 'm': _u('metro'), 'km': _u('quilômetro'),
           'm²': ('metro quadrado', 'metros quadrados', False), 'm2': ('metro quadrado', 'metros quadrados', False),
           'km²': ('quilômetro quadrado', 'quilômetros quadrados', False), 'km2': ('quilômetro quadrado', 'quilômetros quadrados', False),
           'm³': ('metro cúbico', 'metros cúbicos', False), 'm3': ('metro cúbico', 'metros cúbicos', False),
           'km/h': ('quilômetro por hora', 'quilômetros por hora', False), 'm/s': ('metro por segundo', 'metros por segundo', False),
           'mg': _u('miligrama'), 'g': _u('grama'), 'kg': _u('quilo'), 't': _u('tonelada', f=True), 'ml': ('mililitro', 'mililitros', False),
           'l': _u('litro'), 'min': _u('minuto'), 's': _u('segundo'), 'seg': _u('segundo'), 'ms': _u('milissegundo'),
           'h': _u('hora', f=True), 'v': ('volt', 'volts', False), 'w': ('watt', 'watts', False), 'kw': ('quilowatt', 'quilowatts', False),
           'kwh': ('quilowatt-hora', 'quilowatts-hora', False), 'hz': ('hertz', 'hertz', False), 'atm': _u('atmosfera', f=True),
           '°c': ('grau Celsius', 'graus Celsius', False), 'ºc': ('grau Celsius', 'graus Celsius', False),
           '°f': ('grau Fahrenheit', 'graus Fahrenheit', False), '°': ('grau', 'graus', False), '%': ('por cento', 'por cento', False)},
    'en': {'mm': _u('millimeter'), 'cm': _u('centimeter'), 'm': _u('meter'), 'km': _u('kilometer'), 'ft': ('foot', 'feet', False),
           'in': ('inch', 'inches', False), 'mi': _u('mile'), 'lb': _u('pound'), 'lbs': _u('pound'), 'oz': _u('ounce'),
           'm²': ('square meter', 'square meters', False), 'm2': ('square meter', 'square meters', False),
           'm³': ('cubic meter', 'cubic meters', False), 'km/h': ('kilometer per hour', 'kilometers per hour', False),
           'mph': ('mile per hour', 'miles per hour', False), 'm/s': ('meter per second', 'meters per second', False),
           'mg': _u('milligram'), 'g': _u('gram'), 'kg': _u('kilogram'), 't': _u('ton'), 'ml': _u('milliliter'), 'l': _u('liter'),
           'min': _u('minute'), 's': _u('second'), 'sec': _u('second'), 'ms': _u('millisecond'), 'h': _u('hour'), 'hr': _u('hour'),
           'v': _u('volt'), 'w': _u('watt'), 'kw': _u('kilowatt'), 'kwh': _u('kilowatt hour'), 'hz': ('hertz', 'hertz', False),
           '°c': ('degree Celsius', 'degrees Celsius', False), '°f': ('degree Fahrenheit', 'degrees Fahrenheit', False),
           '°': _u('degree'), '%': ('percent', 'percent', False)},
}
MOEDA = {
    'es': {'$': ('peso', 'pesos', 'centavos', False), 'US$': ('dólar', 'dólares', 'centavos', False), '€': ('euro', 'euros', 'céntimos', False),
           'R$': ('real', 'reales', 'centavos', False), '£': ('libra', 'libras', 'peniques', True)},
    'pt': {'R$': ('real', 'reais', 'centavos', False), '$': ('dólar', 'dólares', 'centavos', False), 'US$': ('dólar', 'dólares', 'centavos', False),
           '€': ('euro', 'euros', 'centavos', False), '£': ('libra', 'libras', 'pence', True)},
    'en': {'$': ('dollar', 'dollars', 'cents', False), 'US$': ('dollar', 'dollars', 'cents', False), '€': ('euro', 'euros', 'cents', False),
           '£': ('pound', 'pounds', 'pence', False), 'R$': ('real', 'reais', 'cents', False)},
}
GRANDEZA = {'es': ('millón', 'millones', 'billón', 'billones'), 'pt': ('milhão', 'milhões', 'bilhão', 'bilhões', 'trilhão', 'trilhões'),
            'en': ('million', 'billion', 'trillion')}
# termina em -a/-as e é masculino; e o contrário
_MASC_A = {'dia', 'dias', 'mapa', 'mapas', 'planeta', 'planetas', 'problema', 'problemas', 'grama', 'gramas', 'quilograma',
           'quilogramas', 'miligramas', 'sistemas', 'temas', 'programas', 'cometas', 'idiomas', 'atletas', 'astronautas', 'turistas', 'kilogramas'}
_FEM = {'veces', 'vezes', 'vez', 'noches', 'noites', 'noche', 'noite', 'mujeres', 'mulheres', 'calles', 'paredes', 'torres', 'naves',
        'manos', 'maos', 'mao', 'mano', 'partes', 'parte', 'luces', 'luzes', 'flores', 'llaves', 'chaves', 'especies', 'imagenes',
        'imagens', 'viagens', 'nubes', 'nuvens', 'clases', 'classes', 'fotos', 'motos', 'sales', 'pieles', 'peles', 'redes', 'mitades'}
_ADJ = {'grandes', 'pequenos', 'mil', 'de', 'y', 'e', 'a', 'o', 'para', 'da', 'na', 'ha', 'mas', 'era', 'cada', 'hasta', 'contra', 'sobra',
        'as', 'una', 'uma', 'fora', 'fuera', 'nada', 'ja', 'ya', 'ahora', 'agora', 'hora_'}


def _sem_acento(p):
    p = unicodedata.normalize('NFKD', p.lower())
    return re.sub(r'[^\w]+', '', ''.join(c for c in p if not unicodedata.combining(c)))


def _feminino(prox):
    p = _sem_acento(prox)
    if not p or p in _MASC_A or p in _ADJ:
        return False
    return p in _FEM or bool(re.search(r'(as?|cion|ciones|sion|siones|cao|coes|sao|soes|dad|dades|dade|tud|tudes)$', p)) and len(p) > 2


_SIGLA = {('es', 'co2'): 'ce o dos', ('pt', 'co2'): 'cê ó dois', ('en', 'co2'): 'C O two',
          ('es', 'h2o'): 'hache dos o', ('pt', 'h2o'): 'agá dois ó', ('en', 'h2o'): 'H two O',
          ('es', 'o2'): 'oxígeno', ('pt', 'o2'): 'oxigênio', ('en', 'o2'): 'oxygen', ('es', '3d'): 'tres de', ('pt', '3d'): 'três dê',
          ('en', '3d'): 'three D'}
_EMERG = {'es': {'911', '112', '066'}, 'pt': {'190', '192', '193', '199', '188', '180'}, 'en': {'911', '999', '988'}}
_FRAC = {'½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3'}
_FRACAO = {'es': {2: ('medio', 'medios'), 3: ('tercio', 'tercios'), 4: ('cuarto', 'cuartos'), 5: ('quinto', 'quintos'), 8: ('octavo', 'octavos'), 10: ('décimo', 'décimos')},
           'pt': {2: ('meio', 'meios'), 3: ('terço', 'terços'), 4: ('quarto', 'quartos'), 5: ('quinto', 'quintos'), 8: ('oitavo', 'oitavos'), 10: ('décimo', 'décimos')},
           'en': {2: ('half', 'halves'), 3: ('third', 'thirds'), 4: ('quarter', 'quarters'), 5: ('fifth', 'fifths'), 8: ('eighth', 'eighths'), 10: ('tenth', 'tenths')}}
_POR = {'es': 'por', 'pt': 'por', 'en': 'by'}
_ATE = {'es': 'a', 'pt': 'a', 'en': 'to'}
_PONTA_I = r'^[\s"\'“”«»¿¡(\[…—–]*'
_PONTA_F = r'["\'“”«»)\],;:!?….—–]*$'
_MEDIDA = r'(?:°[CcFf]|º[Cc]|[a-zA-Z]+/[a-zA-Z]+|[a-zA-Z]+[²³23]|[a-zA-Z]+|%|°)'


def _um(s, lg):
    v = ler_numero(s, lg)
    return bool(v) and v[0] == 1 and not v[1]


def _falar_token(nu, prox, ant, lg, prox2=''):
    """(fala, usou_prox). `nu` sem pontuação de ponta; `prox`/`ant` = vizinhos sem pontuação."""
    sinal = ''
    m = re.match(r'^([−\-+±~≈])(?=[\d$R€£U])', nu)
    if m:
        sinal = {'+': {'es': 'más ', 'pt': 'mais ', 'en': 'plus '}[lg], '~': '', '≈': '',
                 '±': {'es': 'más o menos ', 'pt': 'mais ou menos ', 'en': 'plus or minus '}[lg]}.get(m.group(1), 'minus ' if lg == 'en' else 'menos ')
        nu = nu[1:]
    baixo = nu.lower()
    if (lg, baixo) in _SIGLA:
        return sinal + _SIGLA[lg, baixo], 0
    m = re.fullmatch('(' + _NUM + ')([½¼¾⅓⅔])', nu)
    if m:                                               # 4½ -> cuatro y medio
        a, b = map(int, _FRAC[m.group(2)].split('/'))
        fr = _FRACAO[lg][b][a > 1] if lg != 'en' and (a, b) == (1, 2) else ('a ' if lg == 'en' and a == 1 else inteiro(a, lg, apoc=True) + ' ') + _FRACAO[lg][b][a > 1]
        return sinal + dizer(m.group(1), lg) + {'es': ' y ', 'pt': ' e ', 'en': ' and '}[lg] + fr, 0
    nu = re.sub('[½¼¾⅓⅔]', lambda x: _FRAC[x.group(0)], nu)
    # moeda
    m = re.fullmatch(r'(US\$|R\$|\$|€|£)(' + _NUM + r')([kKM])?|(' + _NUM + r')(€|£|\$)', nu)
    if m:
        simb, num = m.group(1) or m.group(5), m.group(2) or m.group(4)
        sg, pl, cent, fem = MOEDA[lg][simb]
        if m.group(3):
            suf = {'k': 'thousand' if lg == 'en' else 'mil', 'M': {'es': 'millones de', 'pt': 'milhões de', 'en': 'million'}[lg]}[m.group(3).replace('K', 'k')]
            return f'{sinal}{dizer(num, lg)} {suf} {pl}', 0
        if prox.lower() in GRANDEZA[lg] or prox.lower() in ('mil', 'thousand'):
            de = '' if lg == 'en' or prox.lower() == 'mil' else ' de'
            return f'{sinal}{dizer(num, lg, apoc=True)} {prox}{de} {pl}', 1
        v = ler_numero(num, lg)
        if v and len(v[1]) == 2:
            e = {'es': ' con ', 'pt': ' e ', 'en': ' and '}[lg]
            s = f'{inteiro(v[0], lg, fem, True)} {sg if v[0] == 1 else pl}'
            return sinal + s + (e + inteiro(int(v[1]), lg) + (' ' + cent if lg != 'es' else '') if int(v[1]) else ''), 0
        redondo = v and not v[1] and v[0] >= 10 ** 6 and v[0] % 10 ** 6 == 0 and lg != 'en'
        return f'{sinal}{dizer(num, lg, fem, True)} {"de " if redondo else ""}{sg if _um(num, lg) else pl}', 0
    # hora
    m = re.fullmatch(r'(\d{1,2}):(\d{2})', nu)
    if m:
        h, mi = int(m.group(1)), int(m.group(2))
        if lg == 'en':
            pos = " o'clock" if mi == 0 and not re.match(r'^[ap]\.?m', prox.lower()) else ''
            return _en(h) + (pos if mi == 0 else ' ' + ('oh ' if mi < 10 else '') + _en(mi)), 0
        s = inteiro(h, lg, True)
        if mi:
            return s + (' y ' if lg == 'es' else ' e ') + inteiro(mi, lg), 0
        return s + (' en punto' if lg == 'es' else ' em ponto'), 0
    if nu == '24/7':
        return {'es': 'veinticuatro siete', 'pt': 'vinte e quatro por sete', 'en': 'twenty-four seven'}[lg], 0
    # fração
    m = re.fullmatch(r'(\d{1,2})/(\d{1,2})', nu)
    if m:
        a, b = int(m.group(1)), int(m.group(2))
        if b in _FRACAO[lg] and a < b:
            if b == 2 and lg != 'en' and prox and _feminino(prox):
                return ('media' if lg == 'es' else 'meia'), 0
            ab = {(1, 2, 'en'): 'half', (1, 2, 'es'): 'medio', (1, 2, 'pt'): 'meio'}.get((a, b, lg))
            return ab or f'{inteiro(a, lg, apoc=True)}{"-" if False else " "}{_FRACAO[lg][b][a > 1]}', 0
        return inteiro(a, lg) + {'es': ' de ', 'pt': ' de ', 'en': ' out of '}[lg] + inteiro(b, lg), 0
    # ordinal
    m = re.fullmatch(r'(\d+)\.?(º|ª|°(?![CcFf])|er|ro|ra|do|da|to|ta|mo|ma)', nu)
    if m and lg != 'en' and int(m.group(1)) < 100 and (m.group(2) != '°' or lg == 'pt' and int(m.group(1)) < 10):
        return ordinal(int(m.group(1)), lg, m.group(2) in ('ª', 'ra', 'da', 'ta', 'ma'), m.group(2) == 'er' or m.group(2) in 'º°' and bool(prox)), 0
    m = re.fullmatch(r'(\d+)(st|nd|rd|th)', nu)
    if m and lg == 'en':
        return ordinal(int(m.group(1)), lg), 0
    m = re.fullmatch(r"(\d{3}0)'?s", nu)
    if m and lg == 'en':
        s = ano_en(int(m.group(1)))
        return (s[:-1] + 'ies' if s.endswith('y') else s + 's'), 0
    # vezes / dimensões
    m = re.fullmatch(r'(' + _NUM + r')[xX×]', nu)
    if m:
        fem = lg != 'en'
        return dizer(m.group(1), lg, fem) + {'es': ' veces', 'pt': ' vezes', 'en': ' times'}[lg], 0
    m = re.fullmatch(r'(' + _NUM + r')[xX×](' + _NUM + ')', nu)
    if m:
        return f'{dizer(m.group(1), lg)} {_POR[lg]} {dizer(m.group(2), lg)}', 0

    def com_unidade(num, un):
        t = UNID[lg].get(un) or UNID[lg].get(un.lower())
        if not t or un in ('S', 'L', 'T', 'H') and len(un) == 1 and un != 'L' and un != 'H':
            return None
        sg, pl, fem = t
        v = ler_numero(num, lg)
        return f'{dizer(num, lg, fem, un != "%")} {sg if (_um(num, lg) and un != "%") else pl}' if v else None
    # intervalo: 10–15, 30-60
    m = re.fullmatch(r'(' + _NUM + r')\s*[-–—−]\s*(' + _NUM + r')(' + _MEDIDA + ')?', nu)
    if m:
        a, b, un = m.groups()
        va, vb = ler_numero(a, lg), ler_numero(b, lg)
        if re.match(r'^[A-ZÁÉÍÓÚ][a-záéíóúñ]', ant) and not un and '-' in nu and not _e_unidade(prox, lg):                    # Stephenson 2-18
            return f'{dizer(a, lg)} {dizer(b, lg)}', 0
        usou, u2 = 0, None
        if not un and _e_unidade(prox, lg):
            un, usou = prox, 1
        if un:
            u2 = com_unidade(b, un)
        fem = _feminino(prox) if not un and lg != 'en' else bool(un and u2 and UNID[lg].get(un, UNID[lg].get(un.lower()))[2])
        meio = f' {_ATE[lg]} ' if va and vb and va < vb else ' '
        return f'{sinal}{dizer(a, lg, fem)}{meio}{u2 or dizer(b, lg, fem, bool(prox))}', usou if u2 else 0
    # número colado na unidade
    m = re.fullmatch(r'(' + _NUM + r')(' + _MEDIDA + ')', nu)
    if m:
        s = com_unidade(m.group(1), m.group(2))
        if s:
            return sinal + s, 0
        if re.fullmatch(r'[A-Za-z]', m.group(2)):
            return f'{sinal}{dizer(m.group(1), lg)} {m.group(2)}', 0
    if re.fullmatch(_NUM, nu):
        if nu in _EMERG[lg] and (nu == '911' or re.search(r'(al?|ao|o|el|llama|marca|ligue|liga|call|dial|to)$', _sem_acento(ant))):
            return _digitos(nu, lg), 0
        if _e_unidade(prox, lg):
            s = com_unidade(nu, prox)
            if s:
                return sinal + s, 1
        v = ler_numero(nu, lg)
        if lg == 'en':
            if v and nu.isdigit() and len(nu) == 4 and 1100 <= v[0] <= 2099 and v[0] % 1000 \
                    and (not prox or prox.lower() in ('was', 'is', 'has', 'this') or not re.search(r's$', prox.lower())) and (v[0] >= 1800 or ant.lower() in ('in', 'since', 'by', 'from', 'until', 'year', 'of')):
                return ano_en(v[0]), 0
            return sinal + dizer(nu, lg), 0
        ano = lg == 'es' and False
        fem = _feminino(prox)
        apoc = bool(prox) and not ano and not (_sem_acento(prox) in _ADJ and _sem_acento(prox) != 'mil') and not prox[:1].isdigit() and prox[:1] not in '=·•/+→'
        if prox.lower() in GRANDEZA[lg]:
            fem, apoc = False, True
        return sinal + dizer(nu, lg, fem, apoc), 0
    # sigla com número no fim (COVID-19, Jinping-1, G7): o número é dito, o resto fica
    if re.search(r'\d', nu):
        s = re.sub(_NUM, lambda x: ' ' + dizer(x.group(0), lg) + ' ', nu)
        return sinal + re.sub(r'\s+', ' ', re.sub(r'\s*-\s*', ' ', s)).strip(), 0
    return sinal + nu, 0


def _e_unidade(p, lg):
    """O vizinho é uma ABREVIAÇÃO de unidade ("m", "km/h", "°C", "%"), escrita do jeito dela."""
    if not p:
        return False
    if p in UNID[lg] or p.lower() in UNID[lg] and (p in ('L', 'V', 'W', 'MIN', 'CM', 'KM', 'KG', 'KM/H', 'mL', 'Hz', 'kW', 'kWh', 'H') or '°' in p or 'º' in p):
        return not (lg == 'en' and p == 'in')           # "in" quase sempre é a preposição
    return False


def _nucleo(tok):
    a = re.match(_PONTA_I, tok).end()
    b = re.search(_PONTA_F, tok).start()
    return (tok[:a], tok[a:b], tok[b:]) if b > a else (tok, '', '')


def pares(texto, lingua):
    lg = str(lingua or '')[:2].lower()
    toks = str(texto).split()
    if lg not in LINGUAS:
        return [(t, t) for t in toks]
    nuc = [_nucleo(t) for t in toks]
    out, i = [], 0
    while i < len(toks):
        pre, nu, pos = nuc[i]
        if not re.search(r'[\d½¼¾⅓⅔]', nu):
            junto = i + 1 < len(toks) and nu in MOEDA[lg] and re.match(r'^' + _NUM + '$', nuc[i + 1][1])
            if junto:                                   # "R$ 50": o símbolo não é dito; o valor vem inteiro no número
                viz = nuc[i + 2][1] if i + 2 < len(toks) and not nuc[i + 1][2] else ''
                fala, usou = _falar_token(nu + nuc[i + 1][1], viz, nuc[i - 1][1] if i else '', lg)
                out += [(toks[i], pre), (toks[i + 1], fala + ('' if usou else nuc[i + 1][2]))]
                i += 2
                if usou:
                    out.append((toks[i], nuc[i][2]))
                    i += 1
                continue
            if toks[i] in ('+', '=', '→', '·', '•', '|', '×') or nu in ('+', '=', '→', '·', '•', '|'):
                out.append((toks[i], ''))
            else:
                out.append((toks[i], toks[i]))
            i += 1
            continue
        prox = nuc[i + 1][1] if i + 1 < len(toks) and not pos and not nuc[i + 1][0] else ''
        ant = nuc[i - 1][1] if i else ''
        fala, usou = _falar_token(nu, prox, ant, lg)
        if usou:                                        # a unidade foi dita junto: a palavra seguinte fica com a pontuação
            un = nuc[i + 1]
            partes = fala.split()
            nome = {'grado', 'grados', 'grau', 'graus', 'degree', 'degrees', 'por', 'percent'}
            corte = next((k for k in range(1, len(partes)) if partes[k] in nome or partes[k] in _NOMES[lg]), len(partes) - 1)
            out.append((toks[i], pre + ' '.join(partes[:corte])))
            out.append((toks[i + 1], ' '.join(partes[corte:]) + un[2]))
            i += 2
            continue
        out.append((toks[i], pre + fala + pos))
        i += 1
    return out


_NOMES = {lg: {x.split()[0] for t in UNID[lg].values() for x in t[:2]} for lg in LINGUAS}
for _lg in LINGUAS:
    _NOMES[_lg] |= set(GRANDEZA[_lg]) | ({'mil'} if _lg != 'en' else {'thousand'})
    _NOMES[_lg] -= {'mil'}                       # "dos mil metros": o corte é na unidade, não no milhar


def por_extenso(texto, lingua):
    """O texto que vai ao motor de voz."""
    s = ' '.join(f for _, f in pares(texto, lingua) if f)
    return re.sub(r'\s+([,.;:!?…])', r'\1', re.sub(r'\s+', ' ', s)).strip()


def recolher(par, tempos):
    """tempos: [(ini, fim)] das palavras FALADAS (uma por palavra de ' '.join(falas).split()), na ordem.
    Devolve [(palavra_original, ini, fim)], uma por palavra original."""
    n = [len(f.split()) for _, f in par]
    if sum(n) != len(tempos):
        raise ValueError(f'{len(tempos)} tempos para {sum(n)} palavras faladas')
    out, k, fim = [], 0, tempos[0][0] if tempos else 0.0
    for (orig, _), q in zip(par, n):
        if q:
            ini, fim = tempos[k][0], tempos[k + q - 1][1]
            k += q
            out.append((orig, ini, fim))
        else:                                           # não falada: instante vazio logo depois da anterior
            out.append((orig, fim, fim))
    # palavra sem fala antes de uma falada aparece junto com ela (o "R$" de "R$ 50")
    for i in range(len(out) - 2, -1, -1):
        if not n[i] and n[i + 1]:
            out[i] = (out[i][0], out[i + 1][1], out[i + 1][1])
    return out
