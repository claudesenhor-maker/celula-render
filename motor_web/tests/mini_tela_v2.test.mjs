// MINI-V (19/12): pistas em espanhol com fronteira de palavra, antonimo de calor e cenario pela pista (spec.mini_tela_v2).
// Os 4 casos de ERRO (texto x tela) do MINI QUE PASARIA, com as cenas reais de producao: sem a chave reproduzem o erro,
// com a chave a acao e o cenario saem certos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const fonte = fs.readFileSync(process.env.LOWPOLY_FONTE || new URL('../estilos/lowpoly.js', import.meta.url), 'utf8');
const bloco = fonte.slice(fonte.indexOf('  const PISTAS_BASE = {'), fonte.indexOf('  /* <<< MINI_V2 */'));
assert.ok(bloco.length > 1000, 'bloco MINI_V2 ausente');
const R = new Function('console', bloco + '\nreturn { acaoCoerente, acaoCoerenteV2, cenarioDaCenaV2, PISTAS_MINI, contaV2, xCriadoV2, alvoEscalaV2: typeof alvoEscalaV2 === "function" ? alvoEscalaV2 : null, classeCriadoV2: typeof classeCriadoV2 === "function" ? classeCriadoV2 : null, fatorEscalaV2: typeof fatorEscalaV2 === "function" ? fatorEscalaV2 : null, dentroVeiculoV2: typeof dentroVeiculoV2 === "function" ? dentroVeiculoV2 : null, vestivelV2: typeof vestivelV2 === "function" ? vestivelV2 : null, cotaCenarioV2: typeof cotaCenarioV2 === "function" ? cotaCenarioV2 : null };')({ log() {} });
const CASOS = {"435ab8a0": {"titulo": "¿Qué pasa al tragar chía seca?", "metadados": {"premissa": "¿Qué pasa al tragar chía seca?"}, "cenas": [{"texto": "Tragaste chía seca y ahora se está hinchando.", "acao": "cresce", "cenario": "cidade", "criar": [{"modelo": "objeto"}]}, {"texto": "Su fibra absorbe agua y forma un gel. Sí, ahí mismo.", "acao": "mostra", "cenario": "cidade", "esquema": {"tipo": "passos", "itens": [{"icone": "gota", "texto": "La fibra absorbe agua"}, {"icone": "graos", "texto": "Se forma un gel"}]}}, {"texto": "Si tienes dificultad para tragar, puede bloquearte el esófago. Hasta tu saliva queda atrapada.", "acao": "mostra", "cenario": "cidade", "criar": [{"modelo": "objeto"}]}]}, "82044410": {"titulo": "El agua oxigenada cae en tu raspón", "metadados": {"premissa": "¿Qué le hace el agua oxigenada a tu raspón de la rodilla?"}, "cenas": [{"texto": "Te echas agua oxigenada en el raspón de la rodilla.", "acao": "inunda", "cenario": "cidade", "criar": [{"modelo": "objeto"}]}, {"texto": "Tu rodilla se llena de espuma blanca, porque la catalasa de tu sangre rompe el peróxido.", "acao": "inunda", "cenario": "cidade", "esquema": {"tipo": "passos", "itens": [{"icone": "gota", "texto": "Agua oxigenada al 3%"}, {"icone": "pessoa", "texto": "Catalasa de tu sangre"}, {"icone": "onda", "texto": "Oxígeno en burbujas"}]}}, {"texto": "En el primer segundo sientes ardor y ves burbujas de oxígeno que levantan tierra del raspón.", "acao": "esquenta", "cenario": "cidade", "criar": [{"modelo": "objeto"}]}, {"texto": "Al minuto la espuma se apaga, el peróxido ya se gastó y deja de desinfectar ahí.", "acao": "seca", "cenario": "cidade"}, {"texto": "A veces el borde se te pone blanco: es oxígeno atrapado en capilares muy pequeños de la piel.", "acao": "mostra", "cenario": "cidade"}, {"texto": "Una hora después sigue sensible, porque el peróxido también daña células nuevas. Y sí, cicatriza más lento.", "acao": "esquenta", "cenario": "cidade", "criar": [{"modelo": "objeto"}]}]}, "789dd73d": {"titulo": "¿Qué suelta tu jabón al encogerse?", "metadados": {"premissa": "¿Qué suelta tu jabón al encogerse?"}, "cenas": [{"texto": "Tu jabón se encoge mientras te lavas la cara.", "acao": "encolhe", "cenario": "cidade", "criar": [{"modelo": "objeto"}]}, {"texto": "Uy. Al disolverse, libera detergentes que pueden irritar la superficie del ojo.", "acao": "mostra", "cenario": "cidade", "esquema": {"tipo": "passos", "itens": [{"icone": "gota", "texto": "El jabón se disuelve"}, {"icone": "onda", "texto": "Libera detergentes"}, {"icone": "alerta", "texto": "Pueden irritar el ojo"}]}, "criar": [{"modelo": "objeto"}]}, {"texto": "Si la espuma te entra, puedes sentir ardor aunque el agua esté fría.", "acao": "mostra", "cenario": "cidade", "criar": [{"modelo": "objeto"}]}]}, "1017372e": {"titulo": "Bajas al fondo de la alberca", "metadados": {"premissa": "¿Qué le pasa a tu tímpano en el fondo de la alberca?"}, "cenas": [{"texto": "En el fondo de la alberca te duelen los oídos.", "acao": "inunda", "cenario": "oceano"}, {"texto": "El tímpano se te hunde, porque dos metros de agua ya empujan como un abrazo fuerte.", "acao": "inunda", "cenario": "oceano", "esquema": {"tipo": "passos", "itens": [{"icone": "seta_baixo", "texto": "Bajas 2 metros"}, {"icone": "gota", "texto": "El agua encima pesa"}, {"icone": "alerta", "texto": "Empuja tu tímpano"}]}}, {"texto": "Con el oído tapado, el tímpano puede rasgarse y entra agua fría: te mareas ahí mismo. Sí, asusta un poco.", "acao": "inunda", "cenario": "oceano"}]}};
const v1 = (id) => CASOS[id].cenas.map((c, i) => R.acaoCoerente(c, i, R.PISTAS_MINI));
const v2 = (id) => CASOS[id].cenas.map((c, i) => R.acaoCoerenteV2(c, i));
const cen = (id) => CASOS[id].cenas.map((c) => R.cenarioDaCenaV2(c, CASOS[id]));

test('1017372e fundo da alberca: inunda (nao mostra) e piscina (nao oceano com pier)', () => {
  assert.deepEqual(v1('1017372e'), ['mostra', 'mostra', 'mostra']);
  assert.deepEqual(v2('1017372e'), ['inunda', 'inunda', 'inunda']);
  assert.deepEqual(cen('1017372e'), ['piscina', 'piscina', 'piscina']);
});
test('789dd73d "te lavas la cara": encolhe, sem vulcao', () => {
  assert.equal(v1('789dd73d')[0], 'erupcao');
  assert.equal(v2('789dd73d')[0], 'encolhe');
  assert.ok(!v2('789dd73d').includes('erupcao'));
  assert.ok(!cen('789dd73d').includes('vulcao'));
});
test('435ab8a0 "chia seca ... hinchando": cresce, sem seca', () => {
  assert.equal(v1('435ab8a0')[0], 'seca');
  assert.equal(v2('435ab8a0')[0], 'cresce');
  assert.ok(!v2('435ab8a0').includes('seca'));
});
test('82044410 "agua oxigenada": nunca sem_ar; a acao que a frase nao diz vira mostra (a Regua pede correcao)', () => {
  assert.equal(v1('82044410')[0], 'sem_ar');
  const a = v2('82044410');
  assert.ok(!a.includes('sem_ar'), a.join(','));
  assert.equal(a[0], 'mostra');
  assert.notEqual(a[0], CASOS['82044410'].cenas[0].acao);
});
test('fronteira de palavra e verbos espanhois', () => {
  const ac = (texto, acao) => R.acaoCoerenteV2({ texto, acao }, 0);
  assert.equal(ac('La lava baja por el cerro.', 'erupcao'), 'erupcao');
  assert.equal(ac('Se lava la cara con agua.', 'erupcao'), 'mostra');
  assert.equal(ac('El lago se seca en una semana.', 'seca'), 'seca');
  assert.equal(ac('Te quedas sin aire bajo la cobija.', 'sem_ar'), 'sem_ar');
  assert.equal(ac('Respirar ya duele.', 'sem_ar'), 'mostra');
  assert.equal(ac('El globo explota en tu mano.', 'explode'), 'explode');
  assert.equal(ac('La botella estalla en el congelador.', 'explode'), 'explode');
  assert.equal(ac('El agua se enfría de golpe.', 'congela'), 'congela');
  assert.equal(ac('Llueve dentro de la casa.', 'chove'), 'chove');
  assert.equal(ac('El hielo con sal absorbe calor de tu piel.', 'congela'), 'congela');
  assert.notEqual(ac('El hielo con sal absorbe calor de tu piel.', 'derrete'), 'esquenta');
});
test('cenario: cocina so na pergunta/esquema vira cozinha; olla; cidade fica cidade', () => {
  const sp = { titulo: 'Abres el gas', metadados: { premissa: '¿Qué pasa si prendes la luz con gas en la cocina?' },
    cenas: [{ texto: 'Hueles gas y prendes la luz.', cenario: 'cidade' }] };
  assert.equal(R.cenarioDaCenaV2(sp.cenas[0], sp), 'cozinha');
  const sp2 = { titulo: 'x', cenas: [{ texto: 'La olla silba.', cenario: 'cidade' }] };
  assert.equal(R.cenarioDaCenaV2(sp2.cenas[0], sp2), 'cozinha');
  const sp3 = { titulo: 'x', cenas: [{ texto: 'Cruzas la calle.', cenario: 'cidade' }] };
  assert.equal(R.cenarioDaCenaV2(sp3.cenas[0], sp3), 'cidade');
  const sp4 = { titulo: 'x', cenas: [{ texto: 'Subes al volcán.', cenario: 'vulcao' }], metadados: { premissa: 'piscina' } };
  assert.equal(R.cenarioDaCenaV2(sp4.cenas[0], sp4), 'vulcao');
});
test('sem a chave: a cadeia if/else do esqInset e da nevoa fica como no main (N3 v1 reprovou por isso)', () => {
  const lin = fonte.split('\n');
  const iLerp = lin.findIndex((l) => l.includes('if (o.esqInset && o.esqAtr > 0) {'));
  assert.ok(iLerp > 0);
  assert.match(lin[iLerp + 2], /^\s*else if \(o\.esqInset\)/, 'o else-if do esqInset tem que seguir o if da cena 2 viva');
  const iInt = lin.findIndex((l) => l.includes("if (interior) { sc.background"));
  const nev = lin.slice(iInt, iInt + 4).find((l) => l.includes('CEU[hora][1]), 30, 70)'));
  assert.ok(nev && /else if \(!interior\)/.test(nev), 'a nevoa do terreno so' + ' sem interior');
});

test('v3: comparacao nao e lugar ("como un horno" no carro fica cidade); contador sem 0 falso; objeto perto entra no quadro', () => {
  const sp = { titulo: 'Tu botella se calienta dentro del carro', cenas: [
    { texto: 'Tu botella de agua lleva diez minutos en el carro.', cenario: 'cidade' },
    { texto: 'Tras una hora, el aire adentro puede pasar de 50 \u00b0C, como un horno bajito. Da cosa.', cenario: 'cidade' }] };
  assert.deepEqual(sp.cenas.map((c) => R.cenarioDaCenaV2(c, sp)), ['cidade', 'cidade']);
  assert.equal(R.cenarioDaCenaV2({ texto: 'Abres el horno y sale vapor.', cenario: 'cidade' }, { cenas: [] }), 'cozinha');
  assert.equal(R.contaV2(50, '\u00b0C', 0), 50);
  assert.equal(R.contaV2(1, ' HORA', 0), 1);
  assert.equal(R.contaV2(60, 'min', 0.5), 30);
  assert.equal(R.xCriadoV2(1.8, 'perto'), 1);
  assert.equal(R.xCriadoV2(1.8, 'zoom_out'), 1.8);
});
test('v3: as correcoes de quadro so valem com a chave', () => {
  assert.ok(/if \(MINI_V2 && d\.modelo !== 'pessoa'/.test(fonte));
  assert.ok(/MINI_V2 \? contaV2\(alvo, m\[3\], q\) : alvo \* q/.test(fonte));
  assert.ok(/else \{ fonte\(72\); c\.fillStyle = '#FFF'; c\.fillText\(String\(e\.texto \|\| ''\)\.toUpperCase\(\)\.slice\(0, 26\)/.test(fonte));
});

/* reteste 1 (portao 1): D1 sujeito objeto, D3 escala por classe, D2 objeto de rosto, D5 cota generalizada, D4 piscina */
test('reteste 1 D1: encolhe/cresce de objeto escala o objeto, nao o boneco; sem objeto vira mostra', () => {
  assert.ok(R.alvoEscalaV2, 'alvoEscalaV2 ausente');
  const obj = [{ partes: [{ forma: 'caixa' }] }];
  assert.equal(R.alvoEscalaV2({ texto: 'Tu jab\u00f3n se encoge mientras te lavas la cara.', criar: obj }, 'encolhe'), 'objeto');
  assert.equal(R.alvoEscalaV2({ texto: 'La ch\u00eda se est\u00e1 hinchando en tu vaso.', criar: obj }, 'cresce'), 'objeto');
  assert.equal(R.alvoEscalaV2({ texto: 'Al soltarla, la liga se encoge de golpe.', criar: obj }, 'encolhe'), 'objeto');
  assert.equal(R.alvoEscalaV2({ texto: 'El aire atrapado en los goggles se encoge.', criar: obj }, 'encolhe'), 'objeto');
  assert.equal(R.alvoEscalaV2({ texto: 'Te encoges hasta medir un cent\u00edmetro.', criar: obj }, 'encolhe'), 'pessoa');
  assert.equal(R.alvoEscalaV2({ texto: 'Creces tres metros en un d\u00eda.' }, 'cresce'), 'pessoa');
  assert.equal(R.alvoEscalaV2({ texto: 'Se te hincha la lengua.' }, 'cresce'), 'pessoa');
  assert.equal(R.acaoCoerenteV2({ texto: 'La liga se encoge de golpe.', acao: 'encolhe' }, 1), 'mostra');
  assert.equal(R.acaoCoerenteV2({ texto: 'La liga se encoge de golpe.', acao: 'encolhe', criar: obj }, 1), 'encolhe');
  assert.equal(R.acaoCoerenteV2({ texto: 'Te encoges hasta medir un cent\u00edmetro.', acao: 'encolhe' }, 0), 'encolhe');
  assert.ok(/acao === 'encolhe' && j === 0 && !o\.escalaObjV2\) p\.scale/.test(fonte), 'a pessoa nao pode encolher quando o alvo e o objeto');
  assert.ok(/acao === 'cresce' && j === 0 && !o\.escalaObjV2\) p\.scale/.test(fonte));
  assert.ok(/if \(MINI_V2\) ajustarCriadosV2\(o, cn, idx, globo\);/.test(fonte), 'ajuste so com a chave');
});
test('reteste 1 D3: escala por classe (mao <= 0,4 do boneco; veiculo >= 1,5) e "dentro del carro"', () => {
  assert.ok(R.classeCriadoV2 && R.fatorEscalaV2 && R.dentroVeiculoV2);
  assert.equal(R.classeCriadoV2({ modelo: 'carro' }, ''), 'veiculo');
  assert.equal(R.classeCriadoV2({ partes: [{}] }, 'Tu botella de agua dentro del carro'), 'mao');
  assert.equal(R.classeCriadoV2({ partes: [{}] }, 'Tu malvavisco se hincha dentro del microondas'), 'grande');
  assert.equal(R.classeCriadoV2({ modelo: 'pessoa' }, ''), 'pessoa');
  const H = 2.45;
  assert.ok(2.45 * R.fatorEscalaV2('mao', 2.45, H) <= 0.4 * H + 1e-9, 'frasco do tamanho do boneco');
  assert.ok(0.1 * R.fatorEscalaV2('mao', 0.1, H) >= 0.22 * H - 1e-9, 'objeto ilegivel de pequeno');
  assert.equal(R.fatorEscalaV2('mao', 0.7, H), 1);
  assert.ok(0.9 * R.fatorEscalaV2('veiculo', 0.9, H) >= 1.5 * H, 'carro menor que a garrafa');
  assert.equal(R.fatorEscalaV2('grande', 0.3, H), 1);
  assert.ok(R.dentroVeiculoV2('Tu botella se calienta dentro del carro'));
  assert.ok(R.dentroVeiculoV2('La dejaste en el carro al sol'));
  assert.ok(!R.dentroVeiculoV2('Cruzas la calle y pasa un carro'));
});
test('reteste 1 D2: objeto de rosto no gancho e close do objeto (so com a chave)', () => {
  assert.ok(R.vestivelV2);
  assert.ok(R.vestivelV2('Tus goggles aprietan en el fondo'));
  assert.ok(R.vestivelV2('Las gafas se empa\u00f1an'));
  assert.ok(!R.vestivelV2('La liga se rompe'));
  assert.ok(/if \(o\.closeV2\) \{/.test(fonte) && /ativo = !o\.esqInset && local < Tc/.test(fonte), 'camera do gancho no objeto');
  assert.ok(/o\.closeV2 = \{/.test(fonte) && fonte.indexOf('o.closeV2 = {') > fonte.indexOf('function ajustarCriadosV2('), 'closeV2 so nasce no ajuste da chave');
});
test('reteste 1 D5: cota de cenario generalizada (anterior igual / 2 dos ultimos 3; cidade como antes)', () => {
  assert.ok(R.cotaCenarioV2);
  assert.ok(R.cotaCenarioV2('cozinha', ['cozinha', 'piscina', 'cidade']), 'cozinha seguida (v3c->v3d)');
  assert.ok(R.cotaCenarioV2('cozinha', ['piscina', 'cozinha', 'cozinha']));
  assert.equal(R.cotaCenarioV2('cozinha', ['piscina', 'cozinha', 'cidade']), null);
  assert.ok(R.cotaCenarioV2('cidade', ['piscina', 'cidade']));
  assert.equal(R.cotaCenarioV2('cidade', ['piscina', 'cozinha', 'cidade']), null);
  assert.equal(R.cotaCenarioV2('piscina', []), null);
  assert.equal(R.cotaCenarioV2('', ['cozinha']), null);
});
test('reteste 1 D4: piscina com lamina ondulada sem nevoa, bolhas esfericas que sobem, causticas', () => {
  const ini = fonte.indexOf('function piscina(r)'), fim = fonte.indexOf('function enfeitar(');
  const pis = fonte.slice(ini, fim);
  assert.ok(/fog: false/.test(pis), 'a lamina sumia na nevoa');
  assert.ok(/SphereGeometry/.test(pis) && !/IcosahedronGeometry\(0\.05/.test(pis), 'bolhas eram hexagonos');
  assert.ok(/causticas/.test(pis));
  assert.ok(/nivel0 = 2\.75/.test(pis));
  assert.ok(/supV2\.geometry\.attributes\.position/.test(fonte), 'a lamina ondula');
});
