// Quiz v4 (08/12/2026, frente odd-mini): formato SiS GAMING -- 3 rodadas rapidas com itens GRANDES, circulo vermelho na
// resposta e corte seco com troca de tema; molde B "board" de 7 s. Roda o motor num canvas falso (sem navegador).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fonte = fs.readFileSync(path.join(raiz, 'estilos/quiz.js'), 'utf8');

function contexto(log) {
  const grad = () => ({ addColorStop() {} });
  const alvo = { measureText: (t) => ({ width: String(t).length * 30 }), createRadialGradient: grad, createLinearGradient: grad,
    fillText: (t) => log.push(String(t)), strokeText() {} };
  return new Proxy(alvo, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
}
function carregar(log, fontes) {
  const tela = () => ({ width: 0, height: 0, getContext: () => contexto(log) });
  const janela = { MOTORES: {} };
  const doc = { createElement: tela };
  if (fontes) doc.fonts = { load: async () => [], check: () => true };
  const sb = { window: janela, MOTORES: janela.MOTORES, document: doc, Math, console, setTimeout, Promise };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(raiz, 'comum.js'), 'utf8'), sb);
  vm.runInContext(fonte, sb);
  return { U: janela.U, MOTORES: janela.MOTORES, tela };
}
const TEMPOS = [3.5, 4.0, 4.5];
function linha(cenas, fim) {
  let t = 0;
  cenas.forEach((c, i) => { const d = TEMPOS[Math.min(i, 2)] + (i === cenas.length - 1 ? fim : 0); c.ini = t; c.fim = +(t + d).toFixed(3); t = c.fim; });
  return t;
}
/* spec que o n8n manda HOJE (4 niveis, tipo/base/diferente/colunas/linhas/texto) */
function specAntigo(extra) {
  const cenas = [
    { acao: 'nivel', tipo: 'cores', base: 'coracao', colunas: 6, linhas: 9, dificuldade: 2, texto: 'Rookie', dur_s: 5 },
    { acao: 'nivel', tipo: 'icones', base: 'peixe', diferente: 'menor', colunas: 7, linhas: 11, dificuldade: 3, texto: 'Sharp eyes', dur_s: 6 },
    { acao: 'nivel', tipo: 'formas', base: 'estrela', diferente: 'sem_pedaco', colunas: 9, linhas: 14, dificuldade: 4, texto: 'Expert', dur_s: 7 },
  ];
  const t = linha(cenas, 0.6);
  return { w: 1080, h: 1920, fps: 30, dur_s: t, estilo: 'quiz', idioma: 'en-US', semente: 'teste-v4', titulo: 'I CAUGHT ONE', revela_s: 0.8, fim_s: 0.6, cenas, ...extra };
}
async function rodar(sp, fontes) {
  const log = []; const k = carregar(log, fontes);
  const m = k.MOTORES.quiz.criar(k.tela(), sp, k.U);
  if (m.pronto) await m.pronto;
  for (let t = 0; t < sp.dur_s; t += 1 / 8) m.quadro(t);
  return { m, txt: log.join(' | '), log };
}

test('v4: sem selo ONLY 1%, sem CTA/placar final, sem cartaz preto; comentarios // so em linha propria', async () => {
  const codigo = fonte.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/ONLY 1%|SUBSCRIBE|HOW MANY DID YOU GET|COMMENT YOUR SCORE/.test(codigo));
  assert.ok(!/U\.cartaz\(|U\.ctaFinal\(/.test(fonte));
  for (const l of fonte.split('\n')) { const s = l.trim(); if (!s.startsWith('//')) assert.ok(!/[;{}),]\s*\/\/\s/.test(s), 'comentario // no meio da linha: ' + s); }
  const { txt } = await rodar(specAntigo(), false);
  assert.ok(!/ONLY 1%|SUBSCRIBE|HOW MANY/.test(txt));
});

test('v4: spec antigo renderiza (com e sem fonte de emoji); itens grandes (celula >= 150 px) e grade 3x4/4x5/4x6', async () => {
  for (const fontes of [false, true]) {
    const { m } = await rodar(specAntigo(), fontes);
    const inf = m.info();
    assert.equal(inf.molde, 'rodadas'); assert.equal(inf.emoji, fontes);
    assert.equal(JSON.stringify(inf.rodadas.map((r) => r.grade)), '[[3,4],[4,5],[4,6]]');
    for (const r of inf.rodadas) assert.ok(r.cel >= 150, 'celula ' + r.cel);
  }
});

test('v4: o diferente nunca no canto inferior direito (botoes do Shorts) e a mecanica nao repete no video', async () => {
  for (let s = 0; s < 40; s++) {
    const sp = specAntigo({ semente: 'sem-' + s });
    sp.cenas.forEach((c) => { delete c.tipo; delete c.base; delete c.diferente; });
    const { m } = await rodar(sp, s % 2 === 0);
    const inf = m.info();
    for (const r of inf.rodadas) assert.ok(!(r.x > 1080 * 0.8 && r.y > 1920 * 0.7), 'alvo em ' + r.x + ',' + r.y);
    assert.equal(new Set(inf.rodadas.map((r) => r.mec)).size, 3, JSON.stringify(inf.rodadas.map((r) => r.mec)));
    assert.equal(new Set(inf.rodadas.map((r) => r.tema)).size, 3, 'tema troca a cada rodada');
    for (const r of inf.rodadas) if (r.dif !== undefined) assert.ok(typeof r.dif === 'string' && r.dif !== r.base, 'diferente valido: ' + r.dif);
  }
});

test('v4: variacao entre videos -- >= 12 temas e 6 padroes de fundo aparecem em 30 sementes', async () => {
  const temas = new Set(), padroes = new Set(), fontesU = new Set(), layouts = new Set(), titulos = new Set();
  for (let s = 0; s < 30; s++) {
    const { m } = await rodar(specAntigo({ semente: 'var-' + s }), true);
    const inf = m.info();
    inf.rodadas.forEach((r) => { temas.add(r.tema); padroes.add(r.padrao); titulos.add(r.titulo); });
    fontesU.add(inf.fonte); layouts.add(inf.layout);
  }
  assert.ok(temas.size >= 12, 'temas ' + temas.size);
  assert.ok(padroes.size >= 6, 'padroes ' + padroes.size);
  assert.equal(fontesU.size, 3); assert.equal(layouts.size, 3);
  assert.ok(titulos.size >= 8, 'titulos ' + titulos.size);
});

test('v4: revelacao desenha "ROW r . COL c" quando sorteado e titulo-tarefa no quadro 0', async () => {
  const sp = specAntigo({ visual: { linha_col: true, titulo: 'Find the odd one' } });
  const log = []; const k = carregar(log, false);
  const m = k.MOTORES.quiz.criar(k.tela(), sp, k.U);
  m.quadro(0);
  assert.ok(log.join('|').includes('FIND THE ODD ONE'), 'titulo no quadro 0');
  log.length = 0; m.quadro(sp.cenas[0].fim - 0.2);
  assert.ok(/ROW \d · COL \d/.test(log.join('|')), log.join('|'));
});

test('v4: espanhol e portugues', async () => {
  for (const [idioma, re] of [['es-MX', /ENCUENTRA|DIFERENTE|INTRUSO|PUEDES/], ['pt-BR', /ACHE|DIFERENTE|INTRUSO|CONSEGUE/]]) {
    const { txt } = await rodar(specAntigo({ idioma, visual: { rotulos: false } }), false);
    assert.match(txt, re, idioma);
  }
});

test('v4: molde B board -- 3 faixas, 3 alvos, anel 6..1', async () => {
  const sp = { w: 1080, h: 1920, estilo: 'quiz', idioma: 'en-US', semente: 'board-1', molde: 'board', revela_s: 1.0, cenas: [{ ini: 0, fim: 7 }], dur_s: 7 };
  for (const fontes of [false, true]) {
    const { m, txt } = await rodar(sp, fontes);
    const inf = m.info();
    assert.equal(inf.molde, 'board'); assert.equal(inf.board.alvos.length, 3);
    assert.ok(inf.board.tam >= 90, 'item do board ' + inf.board.tam);
    for (const n of ['6', '5', '1']) assert.ok(txt.split(' | ').includes(n), 'anel ' + n);
  }
});
