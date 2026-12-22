import json, os, re, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numeros_voz as N

CASOS = {
 'es': [
  ('mide 38 metros.', 'mide treinta y ocho metros.'), ('Tú: 1,70 metros.', 'Tú: uno coma setenta metros.'),
  ('Everest: 8.849 metros,', 'Everest: ocho mil ochocientos cuarenta y nueve metros,'),
  ('Sol: 1.392.000 kilómetros.', 'Sol: un millón trescientos noventa y dos mil kilómetros.'),
  ('unas 21 veces', 'unas veintiuna veces'), ('casi 200 personas', 'casi doscientas personas'), ('21 metros', 'veintiún metros'),
  ('1 vez', 'una vez'), ('1 gramo', 'un gramo'), ('unos 1,700 litros', 'unos mil setecientos litros'), ('0,125 litros', 'cero coma ciento veinticinco litros'),
  ('de 0,1 milímetros', 'de cero coma uno milímetros'), ('esos 12.5 amperios', 'esos doce coma cinco amperios'),
  ('a 16 km/h:', 'a dieciséis kilómetros por hora:'), ('resta 3 m/s.', 'resta tres metros por segundo.'),
  ('los 100 °C de', 'los cien grados Celsius de'), ('de -18 °C a', 'de menos dieciocho grados Celsius a'), ('a 90°C: importa', 'a noventa grados Celsius: importa'),
  ('el 21% del aire', 'el veintiuno por ciento del aire'), ('al 1,5% de', 'al uno coma cinco por ciento de'), ('· 40 %', 'cuarenta por ciento'),
  ('tu CO2 se', 'tu ce o dos se'), ('Llama al 911.', 'Llama al nueve uno uno.'), ('10–15 MIN', 'diez a quince minutos'),
  ('30-60 segundos', 'treinta a sesenta segundos'), ('Stephenson 2-18: dos', 'Stephenson dos dieciocho: dos'),
  ('En 1984 cayó', 'En mil novecientos ochenta y cuatro cayó'), ('el 1er día', 'el primer día'), ('la 3ª puerta', 'la tercera puerta'),
  ('1/2 taza', 'media taza'), ('3/4 partes', 'tres cuartos partes'), ('$1.000', 'mil pesos'), ('$5 millones', 'cinco millones de pesos'),
  ('US$ 20.', 'veinte dólares.'), ('42 m²', 'cuarenta y dos metros cuadrados'), ('+1 m²', 'más un metro cuadrado'), ('10x más', 'diez veces más'),
  ('a las 05:00', 'a las cinco en punto'), ('¿31 días?', '¿treinta y un días?'), ('crece 1700 veces.', 'crece mil setecientas veces.'),
  ('miden 30 y 31.', 'miden treinta y treinta y uno.'), ('120V', 'ciento veinte voltios'), ('101 páginas', 'ciento una páginas'),
  ('Unos 61 tú, 2¾ de', 'Unos sesenta y un tú, dos y tres cuartos de'), ('4½ Cristos:', 'cuatro y medio Cristos:'), ('MANTÉN 10–15 MIN 4', 'MANTÉN diez a quince minutos cuatro'),
  ('100.001 metros', 'cien mil un metros'), ('21.000 metros', 'veintiún mil metros'),
 ],
 'pt': [
  ('R$ 50 por mês', 'cinquenta reais por mês'), ('R$ 1,50.', 'um real e cinquenta centavos.'), ('R$ 2 milhões', 'dois milhões de reais'),
  ('2 pessoas', 'duas pessoas'), ('200 toneladas', 'duzentas toneladas'), ('2 dias', 'dois dias'), ('1.234 metros', 'mil duzentos e trinta e quatro metros'),
  ('1.200 metros', 'mil e duzentos metros'), ('2.005 anos', 'dois mil e cinco anos'), ('1,75 m', 'um vírgula setenta e cinco metros'),
  ('30 °C', 'trinta graus Celsius'), ('50%', 'cinquenta por cento'), ('2ª casa', 'segunda casa'), ('1º lugar', 'primeiro lugar'),
  ('ligue 192.', 'ligue um nove dois.'), ('em 1999', 'em mil novecentos e noventa e nove'), ('1/2 hora', 'meia hora'), ('21 vezes', 'vinte e uma vezes'),
  ('1.000.000 de', 'um milhão de'),
 ],
 'en': [
  ('1½ cups', 'one and a half cups'), ('in 1984, I', 'in nineteen eighty-four, I'), ('2027 was', 'twenty twenty-seven was'), ('1,500 people', 'one thousand five hundred people'),
  ('3.5 miles', 'three point five miles'), ('$20', 'twenty dollars'), ('$1.50', 'one dollar and fifty cents'), ('the 3rd house', 'the third house'),
  ('21st', 'twenty-first'), ('50%', 'fifty percent'), ('3/4 full', 'three quarters full'), ('8 cookies in', 'eight cookies in'),
  ('Day 3.', 'Day three.'), ('at 3:05', 'at three oh five'), ('60 mph', 'sixty miles per hour'), ("the 1980s", 'the nineteen eighties'), ('1 km', 'one kilometer'),
 ],
}


class T(unittest.TestCase):
    def test_casos(self):
        for lg, cs in CASOS.items():
            for a, b in cs:
                with self.subTest(lg=lg, a=a):
                    self.assertEqual(N.por_extenso(a, lg), b)

    def test_uma_entrada_por_palavra_original(self):
        for lg, cs in CASOS.items():
            for a, _ in cs:
                self.assertEqual([p for p, _ in N.pares(a, lg)], a.split())

    def test_sem_numero_fica_igual(self):
        for lg, t in (('es', '¿Qué tan alto crece un árbol? —No lo hagas…'), ('pt', 'Minha mãe já tava "torta".'), ('en', "The baker's cakes: burnt.")):
            self.assertEqual(N.por_extenso(t, lg), t)

    def test_num2words(self):
        try:
            from num2words import num2words
        except ImportError:
            self.skipTest('num2words ausente')
        faixa = list(range(0, 3000)) + list(range(3000, 2000000, 7919)) + [10 ** 6, 2 * 10 ** 6, 384400, 139820]
        limpa = lambda s: re.sub(r'[ ,]+', ' ', s.replace(' and ', ' ')).strip()
        for n in faixa:
            self.assertEqual(N.inteiro(n, 'es').replace('veintiún mil', 'veintiuno mil').replace('un mil ', 'uno mil '),
                             num2words(n, lang='es').replace('veintiún mil', 'veintiuno mil').replace('un mil ', 'uno mil '), n)  # a biblioteca erra 'veintiuno mil'
            self.assertEqual(N.inteiro(n, 'en'), limpa(num2words(n, lang='en')), n)
            a, b = (limpa(x).replace('catorze', 'quatorze') for x in (N.inteiro(n, 'pt'), num2words(n, lang='pt_BR')))
            if n > 10 ** 6:                              # o "e" depois do milhão é opcional
                a, b = a.replace(' e ', ' '), b.replace(' e ', ' ')
            self.assertEqual(a, b, n)

    def test_recolher(self):
        p = N.pares('Mide 84 metros y R$ 50.', 'pt')
        faladas = ' '.join(f for _, f in p).split()
        t = [(i * .5, i * .5 + .4) for i in range(len(faladas))]
        r = N.recolher(p, t)
        self.assertEqual([x[0] for x in r], ['Mide', '84', 'metros', 'y', 'R$', '50.'])
        self.assertEqual((r[1][1], r[1][2]), (.5, 1.9))          # oitenta e quatro
        self.assertEqual(r[4][1], r[5][1])
        self.assertTrue(all(a[1] <= b[1] for a, b in zip(r, r[1:])))
        with self.assertRaises(ValueError):
            N.recolher(p, t[:-1])

    def test_corpus_real(self):
        arq = os.environ.get('CORPUS_VOZ')
        if not arq:
            self.skipTest('CORPUS_VOZ ausente')
        with open(arq) as fh:
            linhas = [json.loads(x) for x in fh]
        for lg, t in linhas:
            p = N.pares(t, lg)
            self.assertEqual([a for a, _ in p], t.split())
            self.assertIsNone(re.search(r'\d', N.por_extenso(t, lg)), t)


if __name__ == '__main__':
    unittest.main()
