// Quiz v5 "variado" (13/12/2026, frente estudo-canais/odd): mecanicas novas (diferencas, contagem, memoria, ache os N),
// final em loop, CTA de comentario opcional e timer com numero. Roda o motor num canvas falso (sem navegador).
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


function specV5(cenas, extra) {
  let t = 0;
  cenas.forEach((c, i) => { const d = c.tempo_s + (i === cenas.length - 1 ? (extra.fim_s || 0) + (extra.loop_s || 0) : 0); c.ini = t; c.fim = +(t + d).toFixed(3); t = c.fim; });
  return { w: 1080, h: 1920, fps: 30, dur_s: t, estilo: 'quiz', idioma: 'en-US', semente: 'v5', revela_s: 0.8, cenas, ...extra };
}

test('v5: diferencas -- 2 quadros, K alvos fora do canto dos botoes, titulo SPOT K DIFFERENCES', async () => {
  for (let s = 0; s < 12; s++) {
    const sp = specV5([{ mecanica: 'diferencas', alvos: 3, tempo_s: 12, revela_s: 1.4 }], { semente: 'dif-' + s, fim_s: 0.6 });
    const { m, txt } = await rodar(sp, true);
    const r = m.info().rodadas[0];
    assert.equal(r.modo, 'duas'); assert.equal(r.n_alvos, 3);
    assert.match(txt, /SPOT 3 DIFFERENCES/);
  }
});

test('v5: contagem -- numera 1..N e mostra "= N"', async () => {
  const sp = specV5([{ mecanica: 'contagem', base: '🐸', alvos: 9, tempo_s: 8, revela_s: 2.08 }], { semente: 'conta', fim_s: 0.8 });
  const { m, txt } = await rodar(sp, true);
  const r = m.info().rodadas[0];
  assert.equal(r.modo, 'espalhado'); assert.equal(r.n_alvos, 9);
  assert.match(txt, /HOW MANY FROGS\?/); assert.match(txt, /= 9 FROGS/);
  for (const n of ['1', '5', '9']) assert.ok(txt.split(' | ').includes(n), 'numero ' + n);
});

test('v5: memoria -- MEMORIZE! e depois WHAT CHANGED?', async () => {
  const sp = specV5([{ mecanica: 'memoria', grade: [3, 4], memo_s: 2.5, tempo_s: 7 }], { semente: 'memo', fim_s: 0.6 });
  const { m, txt } = await rodar(sp, true);
  assert.equal(m.info().rodadas[0].modo, 'memoria');
  assert.match(txt, /MEMORIZE!/); assert.match(txt, /WHAT CHANGED\?/);
});

test('v5: ache os N, loop no fim (ultimo quadro = quadro 0), CTA so no respiro e timer com numero', async () => {
  const cenas = [{ mecanica: 'cor', tempo_s: 3 }, { mecanica: 'espelhado', alvos: 3, tempo_s: 5, revela_s: 1.4 }];
  const sp = specV5(cenas, { semente: 'loop', fim_s: 0.8, loop_s: 0.4, cta_comentario: 'Comment your score', visual: { timer: 'anel_num', rotulos: false } });
  const log = []; const k = carregar(log, true);
  const m = k.MOTORES.quiz.criar(k.tela(), sp, k.U); if (m.pronto) await m.pronto;
  assert.equal(m.info().rodadas[1].n_alvos, 3); assert.match(m.info().rodadas[1].titulo, /FIND ALL 3/);
  m.quadro(0); log.length = 0; m.quadro(0); const q0 = log.join('|'); log.length = 0;
  m.quadro(sp.dur_s - 0.1); const qf = log.join('|'); log.length = 0;
  assert.equal(qf, q0, 'ultimo quadro repete o quadro 0');
  m.quadro(sp.dur_s - 0.6); assert.match(log.join('|'), /COMMENT YOUR SCORE/); log.length = 0;
  m.quadro(1.0); const a = log.join('|'); assert.ok(!/COMMENT/.test(a)); assert.ok(a.split('|').includes('2') || a.split('|').includes('3'), 'numero do timer: ' + a);
});

test('v5: sem fonte de emoji as mecanicas novas caem nas antigas (nao quebra)', async () => {
  const cenas = [{ mecanica: 'diferencas', tempo_s: 8 }, { mecanica: 'contagem', alvos: 7, tempo_s: 6 }, { mecanica: 'memoria', tempo_s: 6 }];
  const { m } = await rodar(specV5(cenas, { semente: 'sem-fonte', fim_s: 0.6 }), false);
  assert.deepEqual(m.info().rodadas.map((r) => r.modo), ['grade', 'grade', 'grade']);
});

/* 18/12 reteste 1 (D2): spec numero (odd/specs/numero.json) = [letra, numero, letra]; a 3a (BOSS) repetia 'letra' e caia em 'cor' (facil) */
test('v5: mecanica repetida no BOSS vira mecanica dificil (nunca cor) e o video nao repete mecanica -- caso numero', async () => {
  const dificeis = ['sem_pedaco', 'numero', 'expressao', 'espelhado', 'letra', 'primo'];
  for (const semente of ['0dd50000-0000-4000-8000-000000017dec', 'numero-a', 'numero-b', 'numero-c', 'numero-d']) {
    const cenas = [{ acao: 'nivel', mecanica: 'letra', base: 'C', diferente: 'G', tempo_s: 3.5 }, { acao: 'nivel', mecanica: 'numero', base: '891', diferente: '819', tempo_s: 4 },
      { acao: 'nivel', mecanica: 'letra', base: 'm', diferente: 'rn', tempo_s: 4.5 }];
    for (const fontes of [true, false]) {
      const { m } = await rodar(specV5(cenas, { semente, fim_s: 0.6, cta_comentario: 'COMMENT YOUR SCORE: 0/3?' }), fontes);
      const mecs = m.info().rodadas.map((r) => r.mec);
      assert.equal(mecs[0], 'letra'); assert.equal(mecs[1], 'numero');
      assert.notEqual(mecs[2], 'cor', semente + ' ' + fontes + ': BOSS caiu em cor ' + mecs);
      assert.ok(dificeis.includes(mecs[2]), semente + ': ' + mecs);
      assert.equal(new Set(mecs).size, mecs.length, 'repetiu mecanica: ' + mecs);
    }
  }
});
