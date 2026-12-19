/* MINI-V reteste 2 (19/12, portao 2: D1, N1/D2, N2/D3, D4), tudo so' com spec.mini_tela_v2. Falham no f92a8cda. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const fonte = fs.readFileSync(process.env.LOWPOLY_FONTE || new URL('../estilos/lowpoly.js', import.meta.url), 'utf8');
const bloco = fonte.slice(fonte.indexOf('  const PISTAS_BASE = {'), fonte.indexOf('  /* <<< MINI_V2 */'));
const op = (n) => `${n}: typeof ${n} === "function" ? ${n} : null`;
const R = new Function('console', bloco + '\nreturn { acaoCoerenteV2, ' + ['alvoEscalaV2', 'sujeitoPessoaV2', 'pedeVeiculoV2', 'maoAltaV2', 'distCloseV2'].map(op).join(', ') + ' };')({ log() {} });
const bolsa = [{ partes: [{ forma: 'caixa', pos: [0, 1.3, 0], tam: [0.38, 0.5, 0.22] }] }];
const trecho = (a, b) => fonte.slice(fonte.indexOf(a), fonte.indexOf(b, fonte.indexOf(a) + 1));

test('reteste 2 D1: parte do corpo depois de preposicao nao e sujeito (frases exatas v5c c2 e v3c c2)', () => {
  const v5c2 = 'La abres y en un segundo se encoge en tu mano, con un pop seco.';
  const v3c2 = 'La sueltas, se encoge, y ahora ese mismo hule te enfr\u00eda el mismo labio. Raro, pero es real.';
  const v5c5 = 'Bajas de regreso y la bolsa se encoge sola, mientras tus o\u00eddos truenan por dentro.';
  assert.equal(R.alvoEscalaV2({ texto: v5c2, criar: bolsa }, 'encolhe'), 'objeto', 'v5c c2 encolhia o boneco');
  assert.equal(R.alvoEscalaV2({ texto: v3c2, criar: bolsa }, 'encolhe'), 'objeto');
  assert.equal(R.alvoEscalaV2({ texto: v5c5, criar: bolsa }, 'encolhe'), 'objeto');
  assert.equal(R.acaoCoerenteV2({ texto: v5c2, acao: 'encolhe', criar: bolsa }, 2), 'encolhe');
  assert.equal(R.sujeitoPessoaV2(v5c2), false);
  assert.equal(R.alvoEscalaV2({ texto: 'La ch\u00eda se est\u00e1 hinchando en tu est\u00f3mago.', criar: bolsa }, 'cresce'), 'objeto');
  assert.equal(R.alvoEscalaV2({ texto: 'Pones la bolsa sobre tu cabeza y se infla.', criar: bolsa }, 'cresce'), 'objeto');
  /* a pessoa continua sendo sujeito quando e' */
  assert.equal(R.alvoEscalaV2({ texto: 'Tu mano se hincha en segundos.', criar: bolsa }, 'cresce'), 'pessoa');
  assert.equal(R.alvoEscalaV2({ texto: 'Se te hincha la lengua.', criar: bolsa }, 'cresce'), 'pessoa');
  assert.equal(R.alvoEscalaV2({ texto: 'Te encoges hasta medir un cent\u00edmetro.', criar: bolsa }, 'encolhe'), 'pessoa');
  assert.equal(R.alvoEscalaV2({ texto: 'Tus pies se encogen con el fr\u00edo.' }, 'encolhe'), 'pessoa');
  assert.equal(R.alvoEscalaV2({ texto: 'Tu cuerpo crece sin parar.' }, 'cresce'), 'pessoa');
});

test('reteste 2 N1/D2: close do gancho com o objeto inteiro desde 0,00 e sem boneco cortado', () => {
  assert.ok(R.distCloseV2, 'distCloseV2 ausente');
  const fov = 38, asp = 1080 / 1920, tv = Math.tan((fov * Math.PI) / 360), th = tv * asp;
  for (const [hx, hy] of [[0.12, 0.12], [0.3, 0.45], [0.27, 0.6], [2.2, 1.3], [0.54, 1.27]]) {
    const d = R.distCloseV2(hx, hy, fov, asp) * 0.96, perto = d - hx;   /* pior quadro do dolly, face mais proxima */
    assert.ok(hx / perto <= th * 0.95 && hy / perto <= tv * 0.95, `objeto ${hx}x${hy} sai do quadro`);
    assert.ok(hx / (d + hx) >= th * 0.3 || hy / (d + hx) >= tv * 0.3, `objeto ${hx}x${hy} pequeno demais`);
  }
  const cam = trecho('if (o.closeV2) {', 'const sacode');
  assert.ok(/p\.visible = !ativo/.test(cam), 'o boneco sai do quadro no close (nao corta na cintura nem vira mao gigante)');
  assert.ok(/distCloseV2\(cv\.hx, cv\.hy, cam\.fov, cam\.aspect\)/.test(cam));
  const anim = trecho('function animarCriados(', '    /* reteste 1 MINI-V');
  assert.ok(/a\.surgir && !fz/.test(anim) && /a\.mover && !fz/.test(anim), 'objeto do close visivel e parado desde 0,00');
  const aj = trecho('function ajustarCriadosV2(', '// v3 (13/11, T503');
  assert.ok(/rosto: true/.test(aj) && /hy: 0\.52 \* alturaP/.test(aj), 'goggles: boneco inteiro com o objeto no rosto');
});

test('reteste 2 N2/D3: objeto de mao na mao ou no chao; "en el asiento" poe carro com o objeto dentro', () => {
  assert.ok(R.maoAltaV2 && R.pedeVeiculoV2);
  assert.ok(R.maoAltaV2(1.03, 0, 2.45), 'bolsa/chia na altura do peito');
  assert.ok(R.maoAltaV2(1.85, 0, 2.45), 'chia na cabeca (V3)');
  assert.ok(!R.maoAltaV2(0, 0, 2.45) && !R.maoAltaV2(0.9, 0, 2.45));
  assert.ok(R.pedeVeiculoV2('Tu botella arde en el asiento, calentada por el sol.'));
  assert.ok(R.pedeVeiculoV2('El sol atraviesa tu botella del asiento'));
  assert.ok(R.pedeVeiculoV2('dejas una botella de agua dentro del carro al sol'));
  assert.ok(!R.pedeVeiculoV2('Te sientas en una silla de la cocina.'));
  assert.ok(!R.pedeVeiculoV2('Cruzas la calle y pasa un carro'));
  const aj = trecho('function ajustarCriadosV2(', '// v3 (13/11, T503');
  assert.ok(/!veic && maos\.length && pedeVeiculoV2\(txtDentro\)/.test(aj) && /carro\('#E2574C'\)/.test(aj), 'sem carro criado o asiento ficava no chao');
  assert.ok(/if \(maos\.length && pedeVeiculoV2\(txtDentro\)\)/.test(aj), 'asiento = dentro do carro');
  assert.ok(/maoAltaV2\(bm\.min\.y, chao, alturaP\)/.test(aj) && /u\.tetoV2 = /.test(aj));
  assert.ok(/if \(u\.tetoV2 != null && py > u\.tetoV2\) py = u\.tetoV2;/.test(fonte), "o 'mover' levava a chia ao rosto");
});

test('reteste 2 D4: lamina d\'agua legivel (opaca, faixas de onda, linha d\'agua) e pista de agua no close da piscina', () => {
  const pis = trecho('function piscina(r)', 'function enfeitar(');
  assert.ok(/vertexColors: true/.test(pis) && !/opacity: 0\.82/.test(pis), 'lamina clara translucida sumia na parede clara');
  assert.ok(/linhaF/.test(pis), "faixa escura da linha d'agua");
  assert.ok(/supV2\.geometry\.attributes\.color/.test(fonte), 'cor da onda anima');
  const cam = trecho('if (o.closeV2) {', 'const sacode');
  assert.ok(/if \(o\.piscina\) \{ const H = dd \* Math\.tan/.test(cam), 'close da piscina olha para cima (lamina no terco de cima)');
  assert.ok(/o\.bolhas && o\.piscina && o\.closeAtivoV2/.test(fonte), 'bolhas junto do objeto no close');
});
