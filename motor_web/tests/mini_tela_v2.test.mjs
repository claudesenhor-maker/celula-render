// MINI-V (19/12): pistas em espanhol com fronteira de palavra, antonimo de calor e cenario pela pista (spec.mini_tela_v2).
// Os 4 casos de ERRO (texto x tela) do MINI QUE PASARIA, com as cenas reais de producao: sem a chave reproduzem o erro,
// com a chave a acao e o cenario saem certos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const fonte = fs.readFileSync(process.env.LOWPOLY_FONTE || new URL('../estilos/lowpoly.js', import.meta.url), 'utf8');
const bloco = fonte.slice(fonte.indexOf('  const PISTAS_BASE = {'), fonte.indexOf('  /* <<< MINI_V2 */'));
assert.ok(bloco.length > 1000, 'bloco MINI_V2 ausente');
const R = new Function('console', bloco + '\nreturn { acaoCoerente, acaoCoerenteV2, cenarioDaCenaV2, PISTAS_MINI, contaV2, xCriadoV2 };')({ log() {} });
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
