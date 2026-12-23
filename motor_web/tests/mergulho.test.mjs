/* MERGULHO (Size Dive, mudo): numeros, linha do tempo igual a do montar_web, quadro sem estado. */
import fs from 'node:fs'; import vm from 'node:vm'; import test from 'node:test'; import assert from 'node:assert/strict';
import path from 'node:path'; import {execFileSync} from 'node:child_process'; import {fileURLToPath, pathToFileURL} from 'node:url';
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function carregar() {
 const calls = [], texts = [], window = {}, MOTORES = {};
 const ctx = new Proxy({globalAlpha: 1, measureText: s => ({width: String(s).length * 20}), createLinearGradient: () => ({addColorStop() {}}), createRadialGradient: () => ({addColorStop() {}})},
  {get(o, k) { if (k in o) return o[k]; return (...args) => { calls.push(k + ':' + JSON.stringify(args)); if (k === 'fillText') texts.push(String(args[0])); }; }, set(o, k, v) { o[k] = v; return true; }});
 const document = {createElement: () => ({width: 0, height: 0, getContext: () => ctx})};
 vm.runInNewContext(fs.readFileSync(path.join(raiz, 'comum.js'), 'utf8'), {window, document});
 vm.runInNewContext(fs.readFileSync(path.join(raiz, 'estilos/mergulho.js'), 'utf8'), {window, document, MOTORES});
 return {M: MOTORES.mergulho, U: window.U, ctx, calls, texts};
}
const SPEC = {motor: 'web', estilo: 'mergulho', w: 1080, h: 1920, fps: 30, semente: 't', titulo: 'Ant vs the Universe',
 unidade: {nome: 'Ant', plural: 'Ants', rotulo: 'An Ant', tamanho_m: 0.005, icone: 'formiga'}, modo: 'across',
 itens: [{nome: 'You', tamanho_m: 1.75, tipo: 'pessoa'}, {nome: 'Mount Everest', tamanho_m: 8849, tipo: 'montanha'}, {nome: 'Earth', tamanho_m: 12742000, tipo: 'terra'},
  {nome: 'Tiny', tamanho_m: 1000, tipo: 'objeto'}, {nome: 'The Sun', tamanho_m: 1392700000, tipo: 'estrela'}, {nome: 'TON 618', tamanho_m: 2.4e14, tipo: 'buraco_negro'},
  {nome: 'The Milky Way', tamanho_m: 9.46e20, tipo: 'galaxia'}, {nome: 'The Observable Universe', tamanho_m: 8.8e26, tipo: 'universo'}],
 final: {pergunta: 'Where does it end?', resposta: 'And this is only what we can see.', aqui: 'The ant is here'}};

test('mergulho: numeros por extenso curto, como a referencia', () => {
 const {M} = carregar();
 assert.equal(M.formatar(1), '1'); assert.equal(M.formatar(8.04), '8'); assert.equal(M.formatar(350), '350');
 assert.equal(M.formatar(5440), '5,440'); assert.equal(M.formatar(406123), '406,000');
 assert.equal(M.formatar(1.7698e6), '1.77 MILLION'); assert.equal(M.formatar(20.61e6), '20.6 MILLION'); assert.equal(M.formatar(870e6), '870 MILLION');
 assert.equal(M.formatar(999.7e6), '1 BILLION'); assert.equal(M.formatar(176e27), '176 OCTILLION'); assert.equal(M.formatar(2.6e43), '26 TREDECILLION');
 assert.equal(M.formatar(4.4e28), '44 OCTILLION'); assert.match(M.formatar(1e70), /×10\^/);
});

test('mergulho: contagem across e inside (ao cubo) e itens que nao crescem saem', () => {
 const {M} = carregar();
 assert.equal(M.objetos(SPEC).length, 8, 'o item menor que o anterior (Tiny) sai');
 assert.equal(Math.round(M.contagem(SPEC, 1)), 350);
 assert(Math.abs(M.contagem(SPEC, 7) / 1.76e29 - 1) < 0.01);
 const inside = {...SPEC, modo: 'inside', unidade: {nome: 'Earth', tamanho_m: 12742000, icone: 'terra'}, itens: [{nome: 'The Sun', tamanho_m: 1392700000, tipo: 'estrela'}]};
 assert(Math.abs(M.contagem(inside, 1) / 1.3e6 - 1) < 0.01);
});

test('mergulho: linha do tempo 2,0-2,6 s por objeto, igual ao montar_web', () => {
 const {M} = carregar();
 const cs = M.linhaDoTempo(SPEC);
 assert.equal(cs[0].acao, 'unidade'); assert.equal(cs.at(-1).acao, 'final');
 const itens = cs.filter(c => c.acao === 'item');
 assert.equal(itens.length, 7);
 for (const c of itens) { const d = c.fim - c.ini; assert(d >= 1.999 && d <= 2.601, String(d)); }
 assert(cs.at(-1).fim - cs.at(-1).ini >= 3);
 let py;
 try { py = JSON.parse(execFileSync('python3', ['-c', 'import json,sys;sys.path.insert(0,sys.argv[1]);from montar_web import _cenas_mergulho;print(json.dumps(_cenas_mergulho(json.loads(sys.argv[2]))))', raiz, JSON.stringify(SPEC)], {encoding: 'utf8', cwd: raiz, stdio: ['ignore', 'pipe', 'ignore']})); } catch (e) { py = null; }
 if (py) {
  assert.equal(py.length, cs.length);
  py.forEach((c, i) => { assert.equal(c.acao, cs[i].acao); assert(Math.abs(c.dur_s - (cs[i].fim - cs[i].ini)) < 0.002, 'cena ' + i); });
 }
});

test('mergulho: quadro sem estado, contador sobe, fecho sem CTA nem @', () => {
 const h = carregar();
 const cenas = h.M.linhaDoTempo(SPEC), dur = cenas.at(-1).fim;
 const motor = h.M.criar({getContext: () => h.ctx}, {...SPEC, cenas, dur_s: dur}, h.U);
 const em = t => { h.calls.length = 0; h.texts.length = 0; motor.quadro(t); return {calls: h.calls.join('|'), texts: [...h.texts]}; };
 const a = em(9.3); em(1); em(30); const b = em(9.3);
 assert.equal(a.calls, b.calls, 'buscar quadros fora de ordem nao muda o desenho');
 let antes = 0;
 for (let t = 0; t < cenas.at(-1).ini; t += 0.25) {
  const n = motor.estado(t).N; assert(n >= antes * 0.999, 'contador nunca desce (t=' + t + ')'); antes = n;
 }
 assert(em(0.5).texts.includes('1'));
 const meio = em(cenas[4].ini + 2.0).texts;
 assert(meio.some(s => s.startsWith('≈ ')), JSON.stringify(meio));
 assert(meio.includes('EARTH'), JSON.stringify(meio));
 const fim = em(dur - 0.05).texts.join(' ');
 assert.match(fim, /ONLY WHAT WE CAN SEE/); assert.doesNotMatch(fim, /@|SUBSCRIBE|LIKE/);
});

test('mergulho: regra do motor -- nada de comentario // no meio de uma linha', () => {
 const src = fs.readFileSync(path.join(raiz, 'estilos/mergulho.js'), 'utf8').split('\n');
 const ruins = src.map((l, i) => [i + 1, l]).filter(([, l]) => /\S.*\s\/\/\s/.test(l.replace(/'[^']*'|"[^"]*"/g, '')));
 assert.deepEqual(ruins, []);
});

test('mergulho no Chrome: fontes, determinismo e contador legivel', {timeout: 120000}, async t => {
 const chrome = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(fs.existsSync);
 if (!chrome) { t.skip('Chrome ausente'); return; }
 const {default: puppeteer} = await import('puppeteer-core');
 const b = await puppeteer.launch({executablePath: chrome, args: ['--no-sandbox', '--allow-file-access-from-files']});
 try {
  const p = await b.newPage(); const erros = []; p.on('pageerror', e => erros.push(e.message));
  await p.goto(pathToFileURL(path.join(raiz, 'palco.html')).href, {waitUntil: 'networkidle0'});
  const r = await p.evaluate(async spec => {
   const cenas = MOTORES.mergulho.linhaDoTempo(spec);
   await preparar({...spec, w: 540, h: 960, cenas, dur_s: cenas.at(-1).fim});
   const tela = document.getElementById('tela'), g = tela.getContext('2d');
   const foto = t => { MOTOR.quadro(t); return tela.toDataURL(); };
   const a = foto(12.4); foto(3); const det = a === foto(12.4);
   MOTOR.quadro(12.4);
   const topo = g.getImageData(0, 20, 540, 60).data; let claros = 0;
   for (let i = 0; i < topo.length; i += 4) if (topo[i] > 230 && topo[i + 1] > 140) claros++;
   return {det, claros, fim: cenas.at(-1).fim};
  }, SPEC);
  assert.deepEqual(erros, []);
  assert(r.det, 'quadro deterministico');
  assert(r.claros > 300, 'contador visivel no topo (' + r.claros + ')');
  assert(r.fim >= 18 && r.fim <= 45);
 } finally { await b.close(); }
});

test('mergulho SD-2: mergulho_unidade_s encurta so a unidade, py == js; sem a chave = linha de hoje', () => {
 const {M} = carregar();
 const hoje = M.linhaDoTempo(SPEC), sd = M.linhaDoTempo({...SPEC, mergulho_unidade_s: 1.4});
 assert.equal(hoje[0].fim, 2.0); assert.equal(sd[0].fim, 1.4);
 assert.equal(sd[1].ini, 1.4, 'o 1o salto comeca em 1,4 s');
 assert.equal(sd.length, hoje.length);
 sd.forEach((c, i) => { if (i) { assert(Math.abs((c.fim - c.ini) - (hoje[i].fim - hoje[i].ini)) < 0.002, 'cena ' + i); assert(Math.abs(c.ini - (hoje[i].ini - 0.6)) < 0.002); } });
 assert.equal(M.durUnidade({}), 2.0); assert.equal(M.durUnidade({mergulho_unidade_s: 'x'}), 2.0); assert.equal(M.durUnidade({mergulho_unidade_s: 0}), 2.0);
 assert.equal(M.durUnidade({mergulho_unidade_s: 0.5}), 1.2); assert.equal(M.durUnidade({mergulho_unidade_s: 3}), 2.0);
 assert.deepEqual(M.linhaDoTempo({...SPEC, mergulho_unidade_s: null}), hoje);
 let py;
 try { py = JSON.parse(execFileSync('python3', ['-c', 'import json,sys;sys.path.insert(0,sys.argv[1]);from montar_web import _cenas_mergulho;s=json.loads(sys.argv[2]);print(json.dumps([_cenas_mergulho(dict(s,mergulho_unidade_s=v)) for v in (1.4,0.5,3,None)]))', raiz, JSON.stringify(SPEC)], {encoding: 'utf8', cwd: raiz, stdio: ['ignore', 'pipe', 'ignore']})); } catch (e) { py = null; }
 if (py) {
  assert.equal(py[0][0].dur_s, 1.4); assert.equal(py[1][0].dur_s, 1.2); assert.equal(py[2][0].dur_s, 2.0); assert.equal(py[3][0].dur_s, 2.0);
  py[0].forEach((c, i) => { assert.equal(c.acao, sd[i].acao); assert(Math.abs(c.dur_s - (sd[i].fim - sd[i].ini)) < 0.002, 'cena ' + i); });
 }
});

test('mergulho em espanhol (QTG): escala longa, textos e unidade redonda no chao', () => {
 const h = carregar(), {M} = h;
 assert.equal(M.formatarEs(5440), '5,440'); assert.equal(M.formatarEs(1e6), '1 MILLÓN'); assert.equal(M.formatarEs(20.61e6), '20.6 MILLONES');
 assert.equal(M.formatarEs(999.7e6), 'MIL MILLONES'); assert.equal(M.formatarEs(45.4e9), '45.4 MIL MILLONES'); assert.equal(M.formatarEs(1e12), '1 BILLÓN');
 assert.equal(M.formatarEs(3e15), '3 MIL BILLONES'); assert.equal(M.formatarEs(2e18), '2 TRILLONES'); assert.match(M.formatarEs(1e90), /×10\^/);
 const es = {...SPEC, idioma: 'es-MX', unidade: {nome: 'Balón', plural: 'Balones', rotulo: 'Un balón', tamanho_m: 0.22, icone: 'bola'},
  itens: [{nome: 'Tú', tamanho_m: 1.7, tipo: 'pessoa'}, {nome: 'Torre Latinoamericana', tamanho_m: 181, tipo: 'torre'}, {nome: 'Aconcagua', tamanho_m: 6961, tipo: 'montanha'}, {nome: 'La Luna', tamanho_m: 3474800, tipo: 'lua'}],
  final: {pergunta: '¿Y tú dónde quedas?', resposta: ''}};
 const cenas = M.linhaDoTempo(es), motor = M.criar({getContext: () => h.ctx}, {...es, cenas, dur_s: cenas.at(-1).fim}, h.U);
 assert.deepEqual(Array.from(motor.objetos, o => o.chao), [true, true, true, true, false], 'balon, pessoa, torre e montanha no chao');
 h.texts.length = 0; for (let t = 0; t < cenas.at(-1).fim; t += 0.25) motor.quadro(t);
 const tudo = h.texts.join(' ');
 assert.doesNotMatch(tudo, /ACROSS|INSIDE|LONG|WIDE|MILLION|LIGHT|THOUSAND/); assert.match(tudo, /TORRE LATINOAMERICANA/);
 const en = M.criar({getContext: () => h.ctx}, {...es, idioma: 'en-US'}, h.U);
 assert.deepEqual(Array.from(en.objetos, o => o.chao), [true, true, true, true, false], 'ingles: mesmo conserto');
});

test('mergulho: objeto conhecido usa o desenho proprio pelo nome, mesmo com tipo generico errado (23/12)', () => {
 const {M} = carregar();
 const o = M.objetos({unidade: {nome: 'Ant', tamanho_m: 0.0001, icone: 'formiga'}, itens: [{nome: 'A Honeybee', tamanho_m: 0.013, tipo: 'inseto'}, {nome: 'A Coffee Mug', tamanho_m: 0.1, tipo: 'objeto'},
  {nome: 'A Brick', tamanho_m: 0.215, tipo: 'pedra'}, {nome: 'A Fire Hydrant', tamanho_m: 0.8, tipo: 'torre'}, {nome: 'A Giraffe', tamanho_m: 5.5, tipo: 'arvore'}, {nome: 'Statue Of Liberty', tamanho_m: 93, tipo: 'torre'}, {nome: 'Mount Everest', tamanho_m: 8849, tipo: 'montanha'}]});
 assert.equal(JSON.stringify(o.map(x => x.tipo)), JSON.stringify(['inseto', 'abelha', 'xicara', 'tijolo', 'hidrante', 'girafa', 'liberdade', 'montanha']));
});
