// QUIZ -- "ache o diferente" (ODD ONE OUT, @oddoneout_m).
// Historico: v1 22/10, v2 23/10, v3 13-14/11 (T503), v4 08/12/2026 (frente odd-mini).
//
// POR QUE A v4 (diag/DIAG_ODD.md e fichas/ESCOLHA_ODD.md da frente odd-mini, 08/12):
// o canal parou de ser distribuido em 04/12 -- 4 videos/dia com o MESMO molde (mesmas cores, frases, tempos,
// selo "ONLY 1%" e cartao final); video de 42,6 s com rodadas de 7-10 s paradas; grade de ate' 16x11 com icones
// de ~40 px ocupando metade da tela. A referencia escolhida (SiS GAMING, 2,7 M views medianas) faz ~12 s:
// 3 grades GRANDES de emojis, ~3 s de procura, circulo vermelho desenhado na resposta e corte seco com troca de fundo.
//
// MOLDE A "rodadas" (padrao): N cenas = N rodadas (o n8n manda 3). Grade R1 3x4, R2 4x5, R3 4x6 (R4+ 5x7), celula
// >= 170 px, cartao em x 5-95% e y 13-86%. Quadro 0 ja' mostra a R1 e o titulo-tarefa. Barra fina de tempo sob o
// titulo. Revelacao (spec.revela_s, 0,8 s): os outros escurecem 40% e um circulo vermelho "a mao" se desenha em
// 0,35 s (+ rotulo "ROW r . COL c" opcional). Corte SECO para a rodada seguinte, com outro tema. Sem selo, sem
// CTA, sem cartao final, sem zoom, sem lampejo. A ultima rodada segura spec.fim_s (0,6 s) com o circulo.
// MOLDE B "board" (spec.molde = "board"): 1 cena de ~7 s, cabecalho "FIND -> a b c <-", 3 faixas de 3x10 com um
// alvo por faixa, anel 6..1 no canto; no fim (spec.revela_s, 1,0 s) os 3 alvos sao circulados juntos
// (spec.revelar_final=false desliga: puro loop).
// VARIACAO por semente (fila_id): 16 temas (fundo + padrao + cor do titulo), 1 por rodada sem repetir, 8 padroes
// de fundo, 3 fontes, 3 layouts de cartao (branco/escuro/sem cartao), titulo, rotulos, mecanica por rodada, emoji.
//
// SPEC (o que o motor le)
//   spec: { w, h, semente|fila_id, idioma, molde?: "rodadas"|"board", revela_s?, fim_s?, revelar_final?,
//           visual?: { tema0, padrao, fonte, layout, timer, rotulos, linha_col, titulo }, emoji?: false }
//   cena (molde A): { ini, fim, mecanica?: cor|espelhado|expressao|primo|sem_pedaco|numero|letra,
//           base?, diferente?, grade?: [col, lin], titulo?, rotulo? }
//   cena (molde B): { ini, fim, variante?: primo|espelhado|cor }
//   Spec antigo (tipo/base/diferente/colunas/linhas/texto/cta_s) continua valendo: colunas/linhas e texto sao
//   ignorados, tipo "letras" com base/diferente vira mecanica "letra", o resto e' sorteado; cta_s vira respiro final.
//   Sem a fonte Noto Color Emoji (offline, teste em node) tudo cai em desenho vetorial/letras/numeros.
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  // furos dos desenhos: so' dentro do sprite do item (camada propria) -- nunca na tela principal
  const furo = (c, pintar) => { c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.strokeStyle = '#000'; pintar(); c.restore(); };
  // desenhos vetoriais (fallback sem fonte de emoji) num quadrado -1..1, com a cor atual
  const FORMAS = {
    circulo: (c) => { c.beginPath(); c.arc(0, 0, 0.85, 0, TAU); c.fill(); },
    quadrado: (c) => { c.fillRect(-0.78, -0.78, 1.56, 1.56); },
    triangulo: (c) => { c.beginPath(); c.moveTo(0, -0.9); c.lineTo(0.85, 0.75); c.lineTo(-0.85, 0.75); c.closePath(); c.fill(); },
    estrela: (c) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.4 : 0.92; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); },
    coracao: (c) => { c.beginPath(); c.moveTo(0, 0.85); c.bezierCurveTo(-1.2, 0, -0.75, -1, 0, -0.4); c.bezierCurveTo(0.75, -1, 1.2, 0, 0, 0.85); c.fill(); },
    hexagono: (c) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; c.lineTo(Math.cos(a) * 0.88, Math.sin(a) * 0.88); } c.closePath(); c.fill(); },
  };
  const ICONES = {
    chave: (c) => { c.beginPath(); c.arc(-0.45, 0, 0.38, 0, TAU); c.fill(); c.fillRect(-0.1, -0.12, 0.95, 0.24); c.fillRect(0.55, 0.1, 0.14, 0.3); c.fillRect(0.3, 0.1, 0.14, 0.22);
      furo(c, () => { c.beginPath(); c.arc(-0.45, 0, 0.15, 0, TAU); c.fill(); }); },
    peixe: (c) => { c.beginPath(); c.ellipse(-0.1, 0, 0.62, 0.38, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(0.4, 0); c.lineTo(0.9, -0.38); c.lineTo(0.9, 0.38); c.closePath(); c.fill();
      furo(c, () => { c.beginPath(); c.arc(-0.42, -0.08, 0.08, 0, TAU); c.fill(); }); },
    lua: (c) => { c.beginPath(); c.arc(0, 0, 0.85, Math.PI * 0.3, Math.PI * 1.7); c.arc(0.35, 0, 0.62, Math.PI * 1.55, Math.PI * 0.45, true); c.closePath(); c.fill(); },
    seta: (c) => { c.beginPath(); c.moveTo(0.9, 0); c.lineTo(0.1, -0.75); c.lineTo(0.1, -0.3); c.lineTo(-0.85, -0.3); c.lineTo(-0.85, 0.3); c.lineTo(0.1, 0.3); c.lineTo(0.1, 0.75); c.closePath(); c.fill(); },
    raio: (c) => { c.beginPath(); c.moveTo(0.2, -0.95); c.lineTo(-0.55, 0.1); c.lineTo(-0.05, 0.1); c.lineTo(-0.25, 0.95); c.lineTo(0.6, -0.15); c.lineTo(0.08, -0.15); c.closePath(); c.fill(); },
    nota_musical: (c) => { c.beginPath(); c.ellipse(-0.3, 0.55, 0.32, 0.24, -0.4, 0, TAU); c.fill(); c.fillRect(-0.02, -0.85, 0.12, 1.4); c.beginPath(); c.moveTo(0.1, -0.85); c.quadraticCurveTo(0.7, -0.6, 0.55, -0.1); c.quadraticCurveTo(0.5, -0.45, 0.1, -0.5); c.fill(); },
  };
  const ASSIMETRICOS = ['peixe', 'chave', 'lua', 'seta', 'raio', 'nota_musical'];

  // ---------- EMOJIS por mecanica (Noto Color Emoji, OFL). Criterio: no celular, item de 150-250 px, a diferenca
  // se ve em 1-3 s. Nada de girado < 25 graus, tom < 25% ou "tremor".
  const E_COR = ['🍎', '🍓', '🐸', '🦋', '🌵', '🎈', '🚗', '💎', '🍇', '🐙', '🦄', '🌷', '🐳', '🦀', '🍄', '🎁', '🧁', '🐠', '🦜', '🍭', '🧢', '🐞'];
  const E_ESPELHO = ['🦒', '🐌', '🦕', '🐘', '🐊', '🦆', '🐎', '🐕', '🐈', '🦔', '🚗', '🚚', '🛵', '🐓', '🐋', '🦖', '🐢', '🦩', '🚲', '🐇', '🦘', '🐄', '🐖', '🦓', '🐁', '🦨'];
  const E_EXPR = [
    [['😀', '😎'], ['😄', '😭'], ['🙂', '😉'], ['😐', '😮'], ['😺', '😾'], ['🐵', '🙈'], ['😃', '😡'], ['🙂', '🙃'], ['😊', '😴'], ['😀', '😜']],
    [['😀', '😃'], ['😐', '😑'], ['🙈', '🙊'], ['😺', '😸'], ['😗', '😙'], ['😮', '😯'], ['🐥', '🐤'], ['😄', '😁'], ['🙂', '😐'], ['😉', '😜']],
  ];
  const E_PRIMO = [
    [['🐼', '🐨'], ['🍅', '🍎'], ['🏀', '🍊'], ['⚽', '🏐'], ['🐯', '🦁'], ['🦊', '🐶'], ['🍩', '🍪'], ['🐸', '🐢'], ['🌻', '🌼'], ['🐮', '🐷'], ['🍋', '🍌'], ['🐝', '🐞'], ['🐧', '🐦']],
    [['🐭', '🐹'], ['🌕', '🌝'], ['🦝', '🐺'], ['🍩', '🥯'], ['🐳', '🐋'], ['🐟', '🐠'], ['🐔', '🐓'], ['🌲', '🌳'], ['🍦', '🍧'], ['🧁', '🍰'], ['🐑', '🐐'], ['🐶', '🐕'], ['🐥', '🐣']],
  ];
  const E_PEDACO = ['🍪', '🍩', '🍕', '🧀', '🍎', '🍊', '🍉', '🍔', '🌕', '🍋', '🥝', '🍰', '⚽', '🥯', '🍑', '🎂', '🍞', '🥨'];
  const LETRAS = [['O', 'Q'], ['E', 'F'], ['8', 'B'], ['P', 'R'], ['C', 'G'], ['M', 'N'], ['b', 'd'], ['p', 'q'], ['U', 'V'], ['5', 'S'], ['2', 'Z'], ['W', 'M']];
  // ---------- v5 "variado" (13/12/2026, frente estudo-canais/odd): mecanicas novas, so' quando o spec pede
  // (o sorteio do molde fica FORA do motor, no sorteador do roteiro). diferencas = 2 quadros (ToonyGo);
  // contagem = "quantos X?"; memoria = memorize -> o que mudou?; alvos > 1 em qualquer grade = "ache os N".
  const MEC_V5 = ['diferencas', 'contagem', 'memoria'];
  const CENARIOS = [
    { n: 'fazenda', a: '#9ED8FF', b: '#7CC36B', itens: ['🐄', '🐖', '🐑', '🐓', '🌳', '🌻', '🚜', '🏠', '☀️', '🐴', '🌽', '🐶'] },
    { n: 'mar', a: '#7FD3F7', b: '#1F6FB5', itens: ['🐠', '🐙', '🦀', '🐚', '🐳', '⛵', '🐬', '🦈', '🪸', '🐢', '⚓', '🦑'] },
    { n: 'espaco', a: '#1B1446', b: '#3A1F72', itens: ['🚀', '🪐', '🌙', '⭐', '👽', '🛸', '☄️', '🌍', '👨‍🚀', '🛰️', '🌟', '🔭'] },
    { n: 'cozinha', a: '#FFF1D6', b: '#F2C38B', itens: ['🍎', '🍌', '🍇', '🧀', '🍞', '🥕', '🍳', '☕', '🥐', '🍉', '🧁', '🥑'] },
    { n: 'festa', a: '#FFD6EC', b: '#C79BFF', itens: ['🎈', '🎁', '🎂', '🎉', '🧁', '🍭', '🎀', '🕯️', '🍕', '🥤', '🎊', '🎵'] },
    { n: 'neve', a: '#E8F6FF', b: '#A9CFF0', itens: ['⛄', '🎄', '❄️', '🦌', '🧣', '🧤', '🛷', '🏔️', '🐧', '☕', '🎿', '🌲'] },
  ];
  /* troca da diferenca: emoji "irmao" que se ve num relance */
  const TROCA = { '🐄': '🐂', '🐖': '🐗', '🐑': '🐐', '🐓': '🦃', '🌳': '🌲', '🌻': '🌷', '🚜': '🚗', '🏠': '🏡', '☀️': '🌙', '🐴': '🦄', '🌽': '🥕', '🐶': '🐱',
    '🐠': '🐟', '🐙': '🦑', '🦀': '🦞', '🐚': '🦪', '🐳': '🐋', '⛵': '🚤', '🐬': '🦭', '🦈': '🐊', '🪸': '🌿', '🐢': '🐸', '⚓': '🔱', '🦑': '🐙',
    '🚀': '✈️', '🪐': '🌕', '🌙': '☀️', '⭐': '❤️', '👽': '🤖', '🛸': '🥏', '☄️': '🔥', '🌍': '🌕', '👨‍🚀': '🧑‍🚒', '🛰️': '📡', '🌟': '💎', '🔭': '🔦',
    '🍎': '🍏', '🍌': '🌭', '🍇': '🫐', '🧀': '🍰', '🍞': '🥖', '🥕': '🌶️', '🍳': '🥞', '☕': '🍵', '🥐': '🥨', '🍉': '🍊', '🧁': '🍩', '🥑': '🥝',
    '🎈': '🪁', '🎁': '📦', '🎂': '🍰', '🎉': '🎊', '🍭': '🍬', '🎀': '👑', '🕯️': '🔦', '🍕': '🍔', '🥤': '🧃', '🎊': '🎉', '🎵': '🎶',
    '⛄': '🧸', '🎄': '🌴', '❄️': '💧', '🦌': '🐎', '🧣': '👔', '🧤': '🧦', '🛷': '🛹', '🏔️': '🌋', '🐧': '🦉', '🎿': '🏒', '🌲': '🌳' };
  /* contagem: alvo, nome no plural (titulo) e vizinhos parecidos (distracao) */
  const E_CONTA = [
    ['🐸', 'FROGS', ['🐢', '🦎', '🍀', '🥒']], ['🍓', 'STRAWBERRIES', ['🍒', '🍎', '🌶️']], ['🐝', 'BEES', ['🐞', '🦋', '🌼']],
    ['⭐', 'STARS', ['🌟', '✨', '🌙']], ['🐧', 'PENGUINS', ['🐦', '🐼', '🦭']], ['🍩', 'DONUTS', ['🥯', '🍪', '🧁']],
    ['🐱', 'CATS', ['🐶', '🐯', '🦊']], ['🎈', 'BALLOONS', ['🎁', '🪀', '🍭']], ['🦆', 'DUCKS', ['🐥', '🐔', '🦢']], ['🍋', 'LEMONS', ['🍌', '🧀', '🌽']],
  ];
  /* emojis quase sem cor: girar o matiz nao muda nada (a diferenca vira tamanho) */
  const POUCA_COR = ['🐑', '🐄', '🐼', '☁️', '🐧', '⛄', '❄️', '🦭', '🐚', '👨‍🚀', '🛰️', '⚓', '🧀', '🍳', '🐬', '🦈', '🌙', '🦌'];
  const SEQ_S = 0.3, SEQ_CONTA_S = 0.12, MEMO_S = 2.5;
  const NOME = { '🍎': 'APPLE', '🍓': 'STRAWBERRY', '🐸': 'FROG', '🦋': 'BUTTERFLY', '🌵': 'CACTUS', '🎈': 'BALLOON', '🚗': 'CAR', '💎': 'GEM',
    '🍇': 'GRAPES', '🐙': 'OCTOPUS', '🦄': 'UNICORN', '🌷': 'TULIP', '🐳': 'WHALE', '🦀': 'CRAB', '🍄': 'MUSHROOM', '🎁': 'GIFT', '🧁': 'CUPCAKE',
    '🐠': 'FISH', '🦜': 'PARROT', '🍭': 'LOLLIPOP', '🧢': 'CAP', '🐞': 'LADYBUG', '🦒': 'GIRAFFE', '🐌': 'SNAIL', '🦕': 'DINO', '🐘': 'ELEPHANT',
    '🐊': 'CROCODILE', '🦆': 'DUCK', '🐎': 'HORSE', '🐕': 'DOG', '🐈': 'CAT', '🦔': 'HEDGEHOG', '🚚': 'TRUCK', '🛵': 'SCOOTER', '🐓': 'ROOSTER',
    '🐋': 'WHALE', '🦖': 'T-REX', '🐢': 'TURTLE', '🦩': 'FLAMINGO', '🚲': 'BIKE', '🐇': 'BUNNY', '🦘': 'KANGAROO', '🐄': 'COW', '🐖': 'PIG',
    '🦓': 'ZEBRA', '🐁': 'MOUSE', '🦨': 'SKUNK', '🍪': 'COOKIE', '🍩': 'DONUT', '🍕': 'PIZZA', '🧀': 'CHEESE', '🍊': 'ORANGE', '🍉': 'WATERMELON',
    '🍔': 'BURGER', '🌕': 'MOON', '🍋': 'LEMON', '🥝': 'KIWI', '🍰': 'CAKE', '⚽': 'BALL', '🥯': 'BAGEL', '🍑': 'PEACH', '🎂': 'CAKE', '🍞': 'BREAD',
    '🥨': 'PRETZEL', '🐼': 'PANDA', '🐨': 'KOALA', '🍅': 'TOMATO', '🏀': 'BALL', '🐯': 'TIGER', '🦁': 'LION', '🦊': 'FOX', '🐶': 'PUPPY', '🐮': 'COW',
    '🐝': 'BEE', '🐧': 'PENGUIN', '🐭': 'MOUSE', '🦝': 'RACCOON', '🐟': 'FISH', '🐔': 'CHICKEN', '🌲': 'TREE', '🌳': 'TREE', '🍦': 'ICE CREAM',
    '🐑': 'SHEEP', '🐥': 'CHICK', '🌻': 'FLOWER', '🌼': 'FLOWER', '🍋': 'LEMON', '🐹': 'HAMSTER', '🌝': 'MOON', '🐺': 'WOLF', '😀': 'FACE',
    '😄': 'FACE', '🙂': 'FACE', '😐': 'FACE', '😺': 'CAT', '🐵': 'MONKEY', '😃': 'FACE', '😊': 'FACE', '🙈': 'MONKEY', '😗': 'FACE', '😮': 'FACE',
    '😉': 'FACE', '🐸 ': 'FROG' };

  // ---------- cores
  function rgb(hex) {
    let h = String(hex).replace('#', ''); if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const luz = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  function alfa(hex, a) { const [r, g, b] = rgb(hex); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; }
  function girarMatiz(hex, graus) {
    const [r, g, b] = rgb(hex).map((v) => v / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = 0;
    if (d > 0) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    h = (((h + graus) % 360) + 360) % 360;
    return 'hsl(' + Math.round(h) + ',' + Math.round(s * 100) + '%,' + Math.round(l * 100) + '%)';
  }

  // ---------- TEMAS (fundo a -> b, cor do titulo, contorno do titulo). 16 temas; 1 por rodada, sem repetir no video
  const TEMAS = [
    { n: 'roxo_lima', a: '#7B2FF7', b: '#4B10B0', t: '#9BE22D', k: '#111111' },
    { n: 'azul_amarelo', a: '#2F6FE0', b: '#173C9A', t: '#FFD23F', k: '#111111' },
    { n: 'vinho_rosa', a: '#8E1F3A', b: '#52101F', t: '#FF9EC4', k: '#111111' },
    { n: 'indigo_laranja', a: '#3B3F9F', b: '#1F225C', t: '#FF8A1F', k: '#111111' },
    { n: 'garrafa_amarelo', a: '#0F3B2E', b: '#05201A', t: '#FFE14D', k: '#111111' },
    { n: 'preto_neon', a: '#1C1C2A', b: '#050507', t: '#39FF14', k: '#000000' },
    { n: 'turquesa_coral', a: '#13A8A8', b: '#08605F', t: '#FF7A6B', k: '#111111' },
    { n: 'laranja_noite', a: '#FF8C1A', b: '#C8430B', t: '#FFFFFF', k: '#14213D' },
    { n: 'chiclete_ciano', a: '#FF4FA3', b: '#B8155A', t: '#7DF9FF', k: '#111111' },
    { n: 'ceu_branco', a: '#4FC3F7', b: '#0277BD', t: '#FFFFFF', k: '#0D2B45' },
    { n: 'menta_roxo', a: '#3DDC97', b: '#0B8F61', t: '#FFFFFF', k: '#3C1053' },
    { n: 'vermelho_amarelo', a: '#E63946', b: '#8E0208', t: '#FFD60A', k: '#111111' },
    { n: 'mostarda_preto', a: '#FFB703', b: '#F07800', t: '#111111', k: '#FFFFFF' },
    { n: 'lavanda_amarelo', a: '#B79CED', b: '#6F52BD', t: '#FFF35C', k: '#2A1458' },
    { n: 'petroleo_laranja', a: '#006D80', b: '#002B36', t: '#FFA62B', k: '#111111' },
    { n: 'cereja_branco', a: '#C9184A', b: '#760C2B', t: '#FFFFFF', k: '#111111' },
  ];
  const PADROES = ['liso', 'losangos', 'raios', 'bokeh', 'glitter', 'synthwave', 'bolinhas', 'listras'];
  const FONTES = { anton: (px) => px + 'px Anton', montserrat: (px) => '800 ' + Math.round(px * 0.86) + 'px Montserrat', lilita: (px) => px + 'px "Lilita One"' };
  const LAYOUTS = ['branco', 'branco', 'escuro', 'nenhum'];
  const FONTE_EMOJI = '"Noto Color Emoji"';

  // ---------- TEXTOS por idioma
  const TXT = {
    en: { titulos: ['FIND THE ODD ONE', 'SPOT THE DIFFERENT ONE', 'WHICH ONE IS DIFFERENT?', 'FIND THE ODD EMOJI', 'SPOT THE ODD ONE OUT', 'ONE IS DIFFERENT', 'FIND THE DIFFERENT ONE', 'CAN YOU SPOT IT?'],
      oddDe: (x) => 'FIND THE ODD ' + x, rotulos: [['EASY', 'MEDIUM', 'SNEAKY', 'EXPERT', 'BOSS'], ['WARM UP', 'FOCUS', 'BOSS', 'LEGEND', 'GOD MODE'], ['EASY', 'MEDIUM', 'HARD', 'EXPERT', 'IMPOSSIBLE'], 'LEVEL', 'ROUND', '#/N'],
      linha: 'ROW', coluna: 'COL', board: 'FIND', virados: 'FIND THE 3 FLIPPED', cores3: 'FIND THE 3 ODD COLORS', numero: 'NUMBER', letra: 'LETTER', face: 'FACE',
      todos: (n) => 'FIND ALL ' + n + ' ODD ONES', difs: (n) => 'SPOT ' + n + ' DIFFERENCES', quantos: (x) => 'HOW MANY ' + x + '?', memorize: 'MEMORIZE!', mudou: 'WHAT CHANGED?' },
    es: { titulos: ['ENCUENTRA EL DIFERENTE', '¿CUÁL ES DIFERENTE?', 'BUSCA EL INTRUSO', 'ENCUENTRA EL EMOJI DIFERENTE', '¿LO PUEDES VER?', 'UNO ES DIFERENTE'],
      oddDe: null, rotulos: [['FÁCIL', 'MEDIO', 'TRAMPOSO', 'EXPERTO', 'JEFE'], 'NIVEL', 'RONDA', '#/N'],
      linha: 'FILA', coluna: 'COL', board: 'ENCUENTRA', virados: 'ENCUENTRA LOS 3 VOLTEADOS', cores3: 'ENCUENTRA LOS 3 COLORES', numero: '', letra: '', face: '',
      todos: (n) => 'ENCUENTRA LOS ' + n + ' DIFERENTES', difs: (n) => 'ENCUENTRA ' + n + ' DIFERENCIAS', quantos: () => '¿CUÁNTOS HAY?', memorize: '¡MEMORIZA!', mudou: '¿QUÉ CAMBIÓ?' },
    pt: { titulos: ['ACHE O DIFERENTE', 'QUAL É DIFERENTE?', 'ENCONTRE O INTRUSO', 'ACHE O EMOJI DIFERENTE', 'CONSEGUE ACHAR?', 'UM É DIFERENTE'],
      oddDe: null, rotulos: [['FÁCIL', 'MÉDIO', 'TRAIÇOEIRO', 'EXPERT', 'CHEFÃO'], 'NÍVEL', 'RODADA', '#/N'],
      linha: 'LINHA', coluna: 'COL', board: 'ACHE', virados: 'ACHE OS 3 VIRADOS', cores3: 'ACHE AS 3 CORES', numero: '', letra: '', face: '',
      todos: (n) => 'ACHE OS ' + n + ' DIFERENTES', difs: (n) => 'ACHE ' + n + ' DIFERENÇAS', quantos: () => 'QUANTOS TEM?', memorize: 'MEMORIZE!', mudou: 'O QUE MUDOU?' },
  };

  // grade por rodada (colunas x linhas)
  const GRADES = [[3, 4], [4, 5], [4, 6], [5, 7]];
  // mecanicas por rodada: facil -> medio -> "sneaky"; nunca repete no video
  const POOL = [['cor', 'primo', 'cor'], ['espelhado', 'expressao', 'letra', 'primo'], ['sem_pedaco', 'numero', 'expressao', 'espelhado']];
  const MECANICAS = ['cor', 'espelhado', 'expressao', 'primo', 'sem_pedaco', 'numero', 'letra'];

  function criar(tela, spec, U) {
    const c = tela.getContext('2d'); const W = spec.w || 1080, H = spec.h || 1920, CX = W / 2;
    const BOARD = /^board/i.test(String(spec.molde || ''));
    const cenas = BOARD ? spec.cenas.slice(0, 1) : spec.cenas;
    const N = cenas.length;
    const semente = String(spec.semente || spec.fila_id || 'quiz');
    const R = (k) => U.rng(semente + ':' + k);
    const escolher = (lista, r) => lista[Math.floor(r() * lista.length) % lista.length];
    const embaralhar = (lista, r) => { const a = lista.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const V = (spec.visual && typeof spec.visual === 'object') ? spec.visual : {};
    const lingua = /^es/i.test(spec.idioma || '') ? 'es' : /^pt/i.test(spec.idioma || '') ? 'pt' : 'en';
    const T = TXT[lingua];
    const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
    const REVELA = U.clamp(num(spec.revela_s, BOARD ? 1.0 : 0.8), 0.3, 2.5);
    /* spec antigo: cta_s (encerramento) vira respiro final com o circulo; spec novo: fim_s */
    const FIM = U.clamp(num(spec.fim_s, num(spec.cta_s, 0)), 0, 3);
    const REVELAR_FINAL = spec.revelar_final !== false;
    /* v5: final em LOOP (os ultimos loop_s mostram a R1 como no quadro 0: o replay emenda sem costura) e CTA de
       comentario opcional no lugar do titulo durante o respiro final (spec.cta_comentario, texto curto) */
    const LOOP = BOARD ? 0 : U.clamp(num(spec.loop_s, 0), 0, 1.5);
    const CTA = typeof spec.cta_comentario === 'string' ? spec.cta_comentario.toUpperCase().slice(0, 34) : '';
    const FIM_TOTAL = FIM + LOOP;

    // ---- VARIACAO por semente
    const rv = R('visual');
    const ordemTemas = embaralhar(TEMAS.map((_, i) => i), rv);
    const i0 = TEMAS.findIndex((x) => x.n === V.tema0);
    if (i0 >= 0) { ordemTemas.splice(ordemTemas.indexOf(i0), 1); ordemTemas.unshift(i0); }
    /* corte seco precisa TROCAR o tema de verdade: rodada seguinte com matiz >= 60 graus ou luz >= 0,3 de distancia
       (antes saiam cereja -> vinho, dois fundos vermelhos seguidos) */
    {
      const hl = (hex) => { const [r, g, b] = rgb(hex).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        let h = 0; if (d > 0) h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
        return [((h % 360) + 360) % 360, (mx + mn) / 2]; };
      const longe = (x, y) => { const [ha, la] = hl(TEMAS[x].a), [hb, lb] = hl(TEMAS[y].a), dh = Math.abs(ha - hb);
        return Math.min(dh, 360 - dh) >= 60 || Math.abs(la - lb) >= 0.3; };
      const resto = ordemTemas.splice(1);
      while (resto.length) { const k = resto.findIndex((x) => longe(ordemTemas[ordemTemas.length - 1], x)); ordemTemas.push(resto.splice(k >= 0 ? k : 0, 1)[0]); }
    }
    const ordemPadroes = embaralhar(PADROES, rv);
    if (PADROES.includes(V.padrao)) { ordemPadroes.splice(ordemPadroes.indexOf(V.padrao), 1); ordemPadroes.unshift(V.padrao); }
    const nomeFonte = FONTES[V.fonte] ? V.fonte : escolher(Object.keys(FONTES), rv);
    const fonte = FONTES[nomeFonte];
    const layout = ['branco', 'escuro', 'nenhum'].includes(V.layout) ? V.layout : escolher(LAYOUTS, rv);
    const timerTipo = ['barra', 'anel', 'anel_num', 'nenhum'].includes(V.timer) ? V.timer : (rv() < 0.65 ? 'barra' : 'anel');
    const rotIdx = Math.floor(rv() * (T.rotulos.length + 1));
    const rotulosDe = V.rotulos === false ? null : rotIdx >= T.rotulos.length ? null : T.rotulos[rotIdx];
    const linhaCol = V.linha_col != null ? !!V.linha_col : rv() < 0.5;
    const modoTitulo = T.oddDe && rv() < 0.45 ? 'item' : 'fixo';
    const tituloFixo = typeof V.titulo === 'string' && V.titulo ? V.titulo.toUpperCase() : escolher(T.titulos, rv);
    const ang = rv() < 0.5 ? -1 : 1, vel = 18 + rv() * 18;
    const temaDe = (i) => TEMAS[ordemTemas[i % ordemTemas.length]];
    const padraoDe = (i) => ordemPadroes[i % ordemPadroes.length];

    // ---- EMOJI: so' com a fonte carregada (palco.html espera `pronto`); sem ela, desenho vetorial/texto
    const temFontes = !!(typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function');
    let EMOJI = spec.emoji !== false && temFontes;

    // ---- geometria (fracoes da tela: cartao em x 5-95%, y 13-86%)
    const GX0 = W * 0.05, GX1 = W * 0.95, GY0 = H * 0.13, GY1 = H * 0.86, PAD = Math.round(W * 0.022);
    const CEL_MIN = Math.round(W * 0.139);
    const zonaProibida = (x, y) => x > W * 0.8 && y > H * 0.7;

    function rotuloDe(i, cn) {
      if (cn && cn.rotulo) return String(cn.rotulo).toUpperCase().slice(0, 16);
      if (!rotulosDe) return '';
      if (Array.isArray(rotulosDe)) return N <= rotulosDe.length ? rotulosDe[Math.min(i, rotulosDe.length - 1)] : (i + 1) + '/' + N;
      if (rotulosDe === '#/N') return (i + 1) + '/' + N;
      return rotulosDe + ' ' + (i + 1);
    }

    // ---- v5: tempo de revelacao da cena (montar_web.py::_revela_quiz faz a MESMA conta para os sons)
    function revelaDe(cn, nseq, seq) {
      const d = cn && cn.mecanica === 'contagem' ? 1.0 + SEQ_CONTA_S * nseq : nseq > 1 ? 0.5 + seq * nseq : REVELA;
      return U.clamp(num(cn && cn.revela_s, d), 0.3, 4);
    }
    /* pontos espalhados sem sobrepor (fracoes 0..1 da area), deterministico pela semente */
    function espalhar(n, larg, alt, raio, r, proibido) {
      const pts = []; let d = raio * 2.05, tent = 0;
      while (pts.length < n && tent < 9000) {
        tent++; if (tent % 1500 === 0) d *= 0.92;
        const x = raio + r() * (larg - 2 * raio), y = raio + r() * (alt - 2 * raio);
        if (proibido && proibido(x, y)) continue;
        if (pts.every((p) => Math.hypot(p.x - x, p.y - y) >= d)) pts.push({ x, y });
      }
      return pts;
    }
    function montarV5(cn, i, mec, r) {
      const nv = { i, mec, tema: temaDe(i), padrao: padraoDe(i), rotulo: rotuloDe(i, cn) };
      if (mec === 'diferencas') {
        /* 2 quadros iguais (em cima / embaixo); o de baixo tem K diferencas: troca, some, cor, tamanho */
        nv.modo = 'duas';
        nv.cen = CENARIOS.find((x) => x.n === cn.cenario) || escolher(CENARIOS, r);
        const K = U.clamp(Math.round(num(cn.alvos, 3)), 1, 5), M = 12;
        const pw = GX1 - GX0, ph = Math.round((GY1 - GY0 - H * 0.012) / 2);
        nv.paineis = [{ x: GX0, y: GY0, w: pw, h: ph }, { x: GX0, y: GY1 - ph, w: pw, h: ph }];
        nv.tam = Math.round(W * 0.125);
        const pts = espalhar(M, pw, ph, nv.tam * 0.62, r);
        const chs = embaralhar(nv.cen.itens, r);
        nv.objs = pts.map((p, k) => ({ fx: p.x / pw, fy: p.y / ph, s: 0.85 + r() * 0.3, ch: chs[k % chs.length], v: null }));
        const p1 = nv.paineis[1];
        const cand = embaralhar(nv.objs.map((o, k) => k).filter((k) => !zonaProibida(p1.x + nv.objs[k].fx * pw, p1.y + nv.objs[k].fy * ph)), r);
        const tipos = embaralhar(['troca', 'some', 'cor', 'tamanho'], r).concat(['troca']);
        nv.alvos = cand.slice(0, K).sort((x, y) => nv.objs[x].fy - nv.objs[y].fy);
        nv.alvos.forEach((k, j) => { const o = nv.objs[k]; o.v = tipos[j % tipos.length]; if (o.v === 'troca' && !TROCA[o.ch]) o.v = 'some'; if (o.v === 'cor' && POUCA_COR.includes(o.ch)) o.v = 'tamanho'; });
        nv.titulo = cn.titulo ? String(cn.titulo).toUpperCase().slice(0, 40) : T.difs(nv.alvos.length);
        nv.base = nv.cen.n; nv.dif = nv.alvos.map((k) => nv.objs[k].v).join(',');
        nv.revela = revelaDe(cn, nv.alvos.length, SEQ_S);
        nv.cel = nv.tam; nv.pos = nv.alvos.map((k) => ({ x: p1.x + nv.objs[k].fx * pw, y: p1.y + nv.objs[k].fy * ph }));
        nv.alvo = 0;
        return nv;
      }
      /* contagem: "HOW MANY FROGS?" -- N alvos entre vizinhos parecidos, revelacao conta 1..N */
      nv.modo = 'espalhado';
      const grupo = E_CONTA.find((g) => g[0] === cn.base) || escolher(E_CONTA, r);
      nv.base = grupo[0]; nv.plural = grupo[1];
      const Nn = U.clamp(Math.round(num(cn.alvos, 6 + Math.floor(r() * 7))), 3, 14), TOT = 24;
      nv.tam = Math.round(W * 0.15);
      const cw = GX1 - GX0, ch = GY1 - GY0;
      nv.cx0 = GX0; nv.cy0 = GY0; nv.cw = cw; nv.ch = ch;
      const pts = espalhar(TOT, cw - 2 * PAD, ch - 2 * PAD, nv.tam * 0.6, r, (x, y) => zonaProibida(GX0 + PAD + x, GY0 + PAD + y));
      const idx = embaralhar(pts.map((p, k) => k), r), eh = new Set(idx.slice(0, Nn));
      nv.objs = pts.map((p, k) => ({ x: GX0 + PAD + p.x, y: GY0 + PAD + p.y, s: 0.85 + r() * 0.3, alvo: eh.has(k), ch: eh.has(k) ? grupo[0] : grupo[2][k % grupo[2].length], giro: (r() - 0.5) * 0.5 }));
      nv.ordem = nv.objs.map((o, k) => k).filter((k) => nv.objs[k].alvo).sort((a, b) => (Math.round(nv.objs[a].y / 150) - Math.round(nv.objs[b].y / 150)) || (nv.objs[a].x - nv.objs[b].x));
      nv.alvos = nv.ordem.slice();
      nv.dif = String(nv.ordem.length);
      nv.titulo = cn.titulo ? String(cn.titulo).toUpperCase().slice(0, 40) : T.quantos(nv.plural);
      nv.revela = revelaDe(Object.assign({ mecanica: 'contagem' }, cn), nv.ordem.length, SEQ_CONTA_S);
      nv.cel = nv.tam; nv.pos = nv.objs; nv.alvo = nv.ordem[0];
      return nv;
    }

    // ---- MOLDE A: rodadas
    function mecanicasDoVideo(emoji) {
      const r = R('mec'), usadas = new Set();
      return cenas.map((cn, i) => {
        let m = MECANICAS.includes(cn.mecanica) || MEC_V5.includes(cn.mecanica) ? cn.mecanica : null;
        if (!m && cn.tipo === 'letras' && cn.base && cn.diferente && String(cn.base).length <= 3 && String(cn.diferente).length <= 3 && cn.base !== cn.diferente) m = 'letra';
        if (!m) {
          const pool = embaralhar(POOL[Math.min(i, POOL.length - 1)], r).concat(embaralhar(MECANICAS, r));
          m = pool.find((x) => !usadas.has(x)) || 'cor';
        }
        if (!emoji) m = { expressao: 'letra', primo: 'cor', diferencas: 'cor', contagem: 'cor', memoria: 'letra' }[m] || m;
        if (usadas.has(m)) {
          /* 18/12 reteste 1 (D2): mecanica repetida -> substituta do tier dificil (o BOSS/ultima rodada usa o mais dificil), nunca 'cor' depois da R1, sem repetir */
          const tier = i > 0 && i === cenas.length - 1 ? POOL.length - 1 : Math.min(i, POOL.length - 1);
          const r2 = R('mec_troca' + i), troca = (x) => (emoji ? x : ({ expressao: 'letra', primo: 'cor' }[x] || x));
          const cands = embaralhar(POOL[tier], r2).concat(embaralhar(POOL[Math.max(tier - 1, 0)], r2), embaralhar(MECANICAS, r2)).map(troca);
          m = cands.find((x) => !usadas.has(x) && (i === 0 || x !== 'cor')) || cands.find((x) => !usadas.has(x)) || m;
        }
        usadas.add(m);
        return m;
      });
    }
    function montarRodadas(emoji) {
      const mecs = mecanicasDoVideo(emoji), usadosChar = new Set();
      let quadAnt = -1;
      return cenas.map((cn, i) => {
        const r = R('n' + i), dific = N > 1 ? i / (N - 1) : 0, faixa = dific < 0.5 ? 0 : 1;
        if (mecs[i] === 'diferencas' || mecs[i] === 'contagem') return montarV5(cn, i, mecs[i], r);
        let [col, lin] = GRADES[Math.min(i, GRADES.length - 1)];
        if (Array.isArray(cn.grade) && cn.grade.length === 2 && Number.isFinite(Number(cn.grade[0])) && Number.isFinite(Number(cn.grade[1]))) {
          col = U.clamp(Math.round(Number(cn.grade[0])), 2, 5); lin = U.clamp(Math.round(Number(cn.grade[1])), 2, 7);
        }
        const celDe = () => Math.floor(Math.min((GX1 - GX0 - 2 * PAD) / col, (GY1 - GY0 - 2 * PAD) / lin));
        /* trava: celula nunca abaixo de ~150 px (item ilegivel no celular) */
        while (celDe() < CEL_MIN && (col > 2 || lin > 2)) { if (lin * celDe() > col * celDe() && lin > col) lin--; else col--; }
        const nv = { i, dific, col, lin, mec: mecs[i], tema: temaDe(i), padrao: padraoDe(i), rotulo: rotuloDe(i, cn) };
        const naoUsado = (lista, f) => { const l = lista.filter((x) => !usadosChar.has(f ? f(x) : x)); return l.length ? l : lista; };
        const base = cn.base ? String(cn.base).slice(0, 8) : '', dife = cn.diferente ? String(cn.diferente).slice(0, 8) : '';
        const ehEmoji = (s) => s && !/^[\x20-\x7E]+$/.test(s);
        nv.kind = 'emoji';
        if (nv.mec === 'cor') {
          if (emoji) { nv.base = ehEmoji(base) ? base : escolher(naoUsado(E_COR), r); }
          else { nv.kind = 'vetor'; nv.desenho = FORMAS[base] || FORMAS[escolher(Object.keys(FORMAS), r)]; nv.corBase = escolher(['#E63946', '#2F6FE0', '#11823B', '#7B2CBF', '#FF8A1F'], r); }
          nv.giro = Math.round([115, 90, 75, 70][Math.min(i, 3)] * (r() < 0.5 ? -1 : 1));
        } else if (nv.mec === 'espelhado') {
          if (emoji) nv.base = ehEmoji(base) ? base : escolher(naoUsado(E_ESPELHO), r);
          else { nv.kind = 'vetor'; nv.desenho = ICONES[escolher(ASSIMETRICOS, r)]; nv.corBase = escolher(['#1B1B2F', '#C0392B', '#1F6FEB', '#7B2CBF'], r); }
        } else if (nv.mec === 'expressao' || nv.mec === 'primo') {
          const lista = (nv.mec === 'expressao' ? E_EXPR : E_PRIMO)[faixa];
          let par = ehEmoji(base) && ehEmoji(dife) ? [base, dife] : escolher(naoUsado(lista, (p) => p[0]), r);
          if (!(ehEmoji(base) && ehEmoji(dife)) && r() < 0.5 && nv.mec === 'primo') par = [par[1], par[0]];
          nv.base = par[0]; nv.dif = par[1];
        } else if (nv.mec === 'sem_pedaco') {
          if (emoji) nv.base = ehEmoji(base) ? base : escolher(naoUsado(E_PEDACO), r);
          else { nv.kind = 'vetor'; nv.desenho = FORMAS[escolher(['circulo', 'quadrado', 'hexagono', 'coracao'], r)]; nv.corBase = escolher(['#E63946', '#2F6FE0', '#11823B', '#FF8A1F'], r); }
          nv.mordida = r() * TAU;
        } else if (nv.mec === 'numero') {
          nv.kind = 'texto';
          if (/^\d{2,4}$/.test(base) && /^\d{2,4}$/.test(dife) && base !== dife) { nv.base = base; nv.dif = dife; }
          else {
            const ds = embaralhar(['1', '2', '3', '4', '5', '6', '7', '8', '9'], r).slice(0, i >= 2 ? 3 : 2);
            nv.base = ds.join(''); const k = ds.length === 3 ? 1 + Math.floor(r() * 2) - 1 : 0; const o = ds.slice(); [o[k], o[k + 1]] = [o[k + 1], o[k]]; nv.dif = o.join('');
          }
        } else {
          nv.kind = 'texto';
          if (base && dife && base.length <= 3 && dife.length <= 3 && base !== dife) { nv.base = base; nv.dif = dife; }
          else { const par = escolher(LETRAS, r); const inv = r() < 0.5; nv.base = inv ? par[1] : par[0]; nv.dif = inv ? par[0] : par[1]; }
        }
        usadosChar.add(nv.base);
        // titulo da rodada: cena.titulo > visual.titulo > "FIND THE ODD <ITEM>" (en) > titulo sorteado do video
        let nome = nv.kind === 'emoji' ? NOME[nv.base] : nv.mec === 'numero' ? T.numero : nv.mec === 'letra' ? T.letra : '';
        if (nv.mec === 'expressao' && nome) nome = NOME[nv.base] === 'FACE' ? T.face : nome;
        if (nv.mec === 'primo') nome = '';
        nv.titulo = cn.titulo ? String(cn.titulo).toUpperCase().slice(0, 40) : (modoTitulo === 'item' && nome ? T.oddDe(nome) : tituloFixo);
        // geometria: o cartao abraca a grade (sem cartao vazio), centrado na area
        const cel = celDe();
        nv.cel = cel; nv.tam = Math.floor(cel * 0.8);
        const gw = col * cel, gh = lin * cel, cy = (GY0 + GY1) / 2;
        nv.cx0 = CX - gw / 2 - PAD; nv.cy0 = cy - gh / 2 - PAD; nv.cw = gw + 2 * PAD; nv.ch = gh + 2 * PAD;
        nv.pos = [];
        for (let k = 0; k < col * lin; k++) {
          const a = k % col, b = Math.floor(k / col);
          nv.pos.push({ x: CX - gw / 2 + (a + 0.5) * cel, y: cy - gh / 2 + (b + 0.5) * cel, a, b, fase: (a * 0.9 + b * 1.3) % TAU });
        }
        // o diferente: fora do canto inferior direito (botoes do Shorts) e em outro quadrante que a rodada anterior
        const quad = (q) => (q.a < col / 2 ? 0 : 1) + (q.b < lin / 2 ? 0 : 2);
        let cand = nv.pos.map((q, k) => k).filter((k) => !zonaProibida(nv.pos[k].x, nv.pos[k].y) && quad(nv.pos[k]) !== quadAnt);
        if (!cand.length) cand = nv.pos.map((q, k) => k).filter((k) => !zonaProibida(nv.pos[k].x, nv.pos[k].y));
        nv.alvo = cand[Math.floor(r() * cand.length) % cand.length];
        quadAnt = quad(nv.pos[nv.alvo]);
        nv.modo = 'grade';
        /* v5 "ache os N": alvos extras espalhados (o mais longe possivel dos ja' escolhidos) */
        const nAlvos = nv.mec === 'memoria' ? 1 : U.clamp(Math.round(num(cn.alvos, 1)), 1, 6);
        nv.alvos = [nv.alvo];
        const livres = nv.pos.map((q, k) => k).filter((k) => !zonaProibida(nv.pos[k].x, nv.pos[k].y) && k !== nv.alvo);
        while (nv.alvos.length < nAlvos && livres.length) {
          let melhor = -1, dm = -1;
          for (const k of embaralhar(livres, r)) { const d = Math.min(...nv.alvos.map((j) => Math.hypot(nv.pos[k].a - nv.pos[j].a, nv.pos[k].b - nv.pos[j].b))); if (d > dm) { dm = d; melhor = k; } }
          nv.alvos.push(melhor); livres.splice(livres.indexOf(melhor), 1);
        }
        nv.alvoSet = new Set(nv.alvos);
        if (nv.alvos.length > 1 && !cn.titulo) nv.titulo = T.todos(nv.alvos.length);
        if (nv.mec === 'memoria') {
          /* memoria: cada celula com um emoji DIFERENTE; na fase 2 a celula-alvo troca pelo "irmao" */
          nv.modo = 'memoria'; nv.memo = U.clamp(num(cn.memo_s, MEMO_S), 1, 6);
          const pool = embaralhar(Object.keys(TROCA), r).slice(0, col * lin);
          nv.cels = pool.map((ch, k) => ({ kind: 'emoji', mec: 'primo', base: ch, dif: TROCA[ch] }));
          nv.base = nv.cels[nv.alvo].base; nv.dif = nv.cels[nv.alvo].dif;
          nv.titulo = cn.titulo ? String(cn.titulo).toUpperCase().slice(0, 40) : T.mudou;
        }
        nv.revela = revelaDe(cn, nv.alvos.length, SEQ_S);
        return nv;
      });
    }

    // ---- MOLDE B: board unico (3 faixas de 3x10, um alvo por faixa)
    function montarBoard(emoji) {
      const cn = cenas[0] || {}, r = R('board');
      let variante = ['primo', 'espelhado', 'cor'].includes(cn.variante) ? cn.variante : (r() < 0.6 ? 'primo' : 'espelhado');
      if (!emoji && variante === 'primo') variante = 'cor';
      const COLS = 3, LINS = 10, FX = 3, GAP = Math.round(W * 0.014);
      const x0 = W * 0.035, x1 = W * 0.965, y0 = H * 0.165, y1 = H * 0.86;
      const cw = Math.floor((x1 - x0 - 2 * PAD - (FX - 1) * GAP) / (COLS * FX)), chh = Math.floor((y1 - y0 - 2 * PAD) / LINS);
      const tam = Math.floor(Math.min(cw, chh) * 0.95);
      const gw = cw * COLS * FX + (FX - 1) * GAP, gh = chh * LINS;
      const bx = CX - gw / 2, by = (y0 + y1) / 2 - gh / 2;
      const faixas = [];
      const usados = new Set();
      for (let f = 0; f < FX; f++) {
        const fx = { f, kind: emoji ? 'emoji' : 'vetor', mec: variante, x0: bx + f * (cw * COLS + GAP), y0: by, w: cw * COLS, h: gh };
        if (variante === 'primo') {
          const lista = E_PRIMO[0].concat(E_PRIMO[1]).filter((p) => !usados.has(p[0]) && !usados.has(p[1]));
          let par = escolher(lista, r); if (r() < 0.5) par = [par[1], par[0]];
          usados.add(par[0]); usados.add(par[1]); fx.base = par[0]; fx.dif = par[1];
        } else if (emoji) {
          const lista = (variante === 'espelhado' ? E_ESPELHO : E_COR).filter((e) => !usados.has(e));
          fx.base = escolher(lista, r); usados.add(fx.base); fx.giro = 120 * (r() < 0.5 ? -1 : 1);
        } else {
          const nomes = variante === 'espelhado' ? ASSIMETRICOS : Object.keys(FORMAS);
          const nm = escolher(nomes.filter((x) => !usados.has(x)), r); usados.add(nm);
          fx.desenho = variante === 'espelhado' ? ICONES[nm] : FORMAS[nm]; fx.corBase = ['#E63946', '#2F6FE0', '#11823B'][f]; fx.giro = 120;
        }
        fx.pos = [];
        for (let k = 0; k < COLS * LINS; k++) { const a = k % COLS, b = Math.floor(k / COLS); fx.pos.push({ x: fx.x0 + (a + 0.5) * cw, y: by + (b + 0.5) * chh, a, b, fase: (a * 0.9 + b * 1.3 + f) % TAU }); }
        const cand = fx.pos.map((q, k) => k).filter((k) => !zonaProibida(fx.pos[k].x, fx.pos[k].y) && fx.pos[k].b > 0 && fx.pos[k].b < LINS - 1);
        fx.alvo = cand[Math.floor(r() * cand.length) % cand.length];
        faixas.push(fx);
      }
      return { variante, faixas, cw, chh, tam, cel: Math.min(cw, chh), cx0: bx - PAD, cy0: by - PAD, cw0: gw + 2 * PAD, ch0: gh + 2 * PAD, tema: temaDe(0), padrao: padraoDe(0) };
    }

    let rodadas = null, board = null;
    function montar(emoji) { if (BOARD) board = montarBoard(emoji); else rodadas = montarRodadas(emoji); }
    montar(EMOJI);

    // ---- SPRITES dos itens (normal e diferente), feitos uma vez
    const sprites = new Map();
    const tintaTexto = layout === 'escuro' ? '#FFFFFF' : layout === 'nenhum' ? '#FFFFFF' : '#1B1B2F';
    function pintarEmoji(g, ch, tam, filtro) {
      g.font = '100px ' + FONTE_EMOJI; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      const w0 = (g.measureText(ch) || {}).width || 100;
      const px = Math.max(10, Math.round((100 * tam) / Math.max(40, w0)));
      g.font = px + 'px ' + FONTE_EMOJI;
      const mm = g.measureText(ch) || {}, asc = mm.actualBoundingBoxAscent || px * 0.8, desc = mm.actualBoundingBoxDescent || px * 0.15;
      if (filtro) g.filter = filtro;
      g.fillText(ch, 0, (asc - desc) / 2);
      g.filter = 'none';
    }
    function pintarItem(g, it, tam, odd) {
      g.save();
      const m = it.mec;
      if (odd && m === 'espelhado') g.scale(-1, 1);
      if (it.kind === 'emoji') {
        const ch = odd && it.dif ? it.dif : it.base;
        pintarEmoji(g, ch, tam, odd && m === 'cor' ? 'hue-rotate(' + it.giro + 'deg) saturate(1.3)' : null);
      } else if (it.kind === 'texto') {
        const txt = odd ? it.dif : it.base;
        g.font = fonte(100); const w0 = (g.measureText(txt) || {}).width || 100;
        const px = Math.round(Math.min(tam * 0.95, (100 * tam * 0.92) / Math.max(40, w0)));
        g.font = fonte(px); g.textAlign = 'center'; g.textBaseline = 'middle';
        if (layout === 'nenhum') { g.lineJoin = 'round'; g.lineWidth = Math.max(6, px * 0.12); g.strokeStyle = '#111'; g.strokeText(txt, 0, px * 0.04); }
        g.fillStyle = tintaTexto; g.fillText(txt, 0, px * 0.04);
      } else {
        const e = tam / 2;
        g.fillStyle = g.strokeStyle = odd && m === 'cor' ? girarMatiz(it.corBase, it.giro) : it.corBase;
        g.scale(e, e);
        if (layout === 'nenhum') { g.save(); g.scale(1.1, 1.1); g.fillStyle = '#FFFFFF'; it.desenho(g); g.restore(); g.fillStyle = odd && m === 'cor' ? girarMatiz(it.corBase, it.giro) : it.corBase; }
        it.desenho(g);
      }
      g.restore();
      if (odd && m === 'sem_pedaco') {
        /* mordida: ~25-30% do item, com 2 dentinhos -- dentro do sprite (camada propria) */
        const a = it.mordida || 0.7, d = tam * 0.42, rb = tam * 0.27;
        const bx = Math.cos(a) * d, by = Math.sin(a) * d;
        furo(g, () => {
          g.beginPath(); g.arc(bx, by, rb, 0, TAU); g.fill();
          const pa = a + Math.PI / 2;
          for (const s of [-1, 1]) { g.beginPath(); g.arc(bx - Math.cos(a) * rb * 0.85 + Math.cos(pa) * s * rb * 0.62, by - Math.sin(a) * rb * 0.85 + Math.sin(pa) * s * rb * 0.62, rb * 0.36, 0, TAU); g.fill(); }
        });
      }
    }
    function spritesDe(chave, it, tam) {
      const k = chave + ':' + (EMOJI ? 'e' : 'v');
      if (!sprites.has(k)) {
        const S = Math.ceil(tam * 1.3);
        const fazer = (odd) => U.camada(S, S, (g) => { g.translate(S / 2, S / 2); pintarItem(g, it, tam, odd); });
        sprites.set(k, { S, n: fazer(false), o: fazer(true) });
      }
      return sprites.get(k);
    }

    // ---- FUNDO por rodada: gradiente a->b + padrao (camada maior que a tela, desliza devagar)
    const P = Math.round(W * 0.15);
    const fundosCache = new Map();
    function fundoDe(tema, padrao, chave) {
      if (fundosCache.has(chave)) return fundosCache.get(chave);
      const LW = padrao === 'raios' ? Math.ceil(Math.hypot(W, H)) + 40 : W + 2 * P, LH = padrao === 'raios' ? LW : H + 2 * P;
      const claro = luz(tema.a) > 0.6, tinta = claro ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.10)';
      const rr = U.rng(semente + ':f:' + chave);
      const img = U.camada(LW, LH, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, LH); gr.addColorStop(0, tema.a); gr.addColorStop(1, tema.b);
        g.fillStyle = gr; g.fillRect(0, 0, LW, LH); g.fillStyle = tinta;
        if (padrao === 'listras') { const s = P / 2; g.save(); g.translate(LW / 2, LH / 2); g.rotate((Math.PI / 4) * ang); for (let x = -LH; x < LH; x += s) g.fillRect(x, -LH, s * 0.42, 2 * LH); g.restore(); }
        else if (padrao === 'bolinhas') { for (let y = 0; y < LH + P; y += P / 2) for (let x = (y / (P / 2)) % 2 ? P / 4 : 0; x < LW + P; x += P / 2) { g.beginPath(); g.arc(x, y, P / 10, 0, TAU); g.fill(); } }
        else if (padrao === 'raios') { const n = 28; g.save(); g.translate(LW / 2, LH / 2); for (let k = 0; k < n; k += 2) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, LW, (k * TAU) / n, ((k + 1) * TAU) / n); g.closePath(); g.fill(); } g.restore(); }
        else if (padrao === 'losangos') {
          const q = P * 0.75;
          for (let y = -q; y < LH + q; y += q / 2) for (let x = ((Math.round(y / (q / 2)) % 2) ? q / 2 : 0) - q; x < LW + q; x += q) {
            g.beginPath(); g.moveTo(x, y - q / 2 + 3); g.lineTo(x + q / 2 - 3, y); g.lineTo(x, y + q / 2 - 3); g.lineTo(x - q / 2 + 3, y); g.closePath();
            const lg = g.createLinearGradient(x - q / 2, y - q / 2, x + q / 2, y + q / 2); lg.addColorStop(0, 'rgba(255,255,255,0.16)'); lg.addColorStop(1, 'rgba(0,0,0,0.16)');
            g.fillStyle = lg; g.fill();
          }
        } else if (padrao === 'bokeh') {
          for (let k = 0; k < 38; k++) {
            const x = rr() * LW, y = rr() * LH, r0 = P * (0.25 + rr() * 0.9), rg = g.createRadialGradient(x, y, 0, x, y, r0);
            rg.addColorStop(0, 'rgba(255,255,255,' + (0.10 + rr() * 0.16) + ')'); rg.addColorStop(0.7, 'rgba(255,255,255,0.06)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = rg; g.beginPath(); g.arc(x, y, r0, 0, TAU); g.fill();
          }
        } else if (padrao === 'glitter') {
          const lg = g.createLinearGradient(0, 0, LW, LH); lg.addColorStop(0, 'rgba(255,255,255,0.18)'); lg.addColorStop(0.5, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.18)');
          g.fillStyle = lg; g.fillRect(0, 0, LW, LH);
          for (let k = 0; k < 900; k++) { g.fillStyle = 'rgba(255,255,255,' + (0.15 + rr() * 0.6) + ')'; const s = 1 + rr() * 3.5; g.fillRect(rr() * LW, rr() * LH, s, s); }
        } else if (padrao === 'synthwave') {
          const hz = LH * 0.5, sol = g.createLinearGradient(0, hz - P * 2.2, 0, hz); sol.addColorStop(0, tema.t); sol.addColorStop(1, 'rgba(255,255,255,0)');
          g.globalAlpha = 0.35; g.fillStyle = sol; g.beginPath(); g.arc(LW / 2, hz, P * 2.2, Math.PI, 0); g.fill(); g.globalAlpha = 1;
          g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 3;
          for (let k = -14; k <= 14; k++) { g.beginPath(); g.moveTo(LW / 2 + k * P * 0.18, hz); g.lineTo(LW / 2 + k * P * 2.4, LH); g.stroke(); }
        }
        const v = g.createRadialGradient(LW / 2, LH * 0.48, H * 0.25, LW / 2, LH * 0.5, H * 0.8); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.32)');
        g.fillStyle = v; g.fillRect(0, 0, LW, LH);
      });
      const out = { img, LW, LH, padrao };
      if (fundosCache.size > 3) fundosCache.delete(fundosCache.keys().next().value);
      fundosCache.set(chave, out);
      return out;
    }
    function desenharFundo(tema, padrao, chave, t) {
      const f = fundoDe(tema, padrao, chave);
      if (f.padrao === 'raios') { c.save(); c.translate(CX, H * 0.5); c.rotate(t * 0.08 * ang); c.drawImage(f.img, -f.LW / 2, -f.LH / 2); c.restore(); return; }
      if (f.padrao === 'synthwave') {
        c.drawImage(f.img, -P, -P);
        const hz = H * 0.5, fase = (t * 0.9) % 1;
        c.save(); c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 3;
        for (let k = 0; k < 12; k++) { const z = (k + fase) / 12, y = hz + (H + P - hz) * z * z; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
        c.restore(); return;
      }
      const periodico = f.padrao === 'listras' || f.padrao === 'bolinhas' || f.padrao === 'losangos';
      const d = periodico ? (t * vel) % (P / 2) : (P / 2) * Math.sin(t * 0.5);
      c.drawImage(f.img, -P + (periodico ? 0 : d * 0.4), -P + (ang > 0 ? d : -d) + (periodico ? 0 : P / 2));
    }

    // ---- TITULO (y 3-11%), rotulo pequeno acima, barra de tempo (y ~11,8%)
    function contornado(txt, x, y, px, maxW, cor, borda) {
      c.font = fonte(px); c.lineJoin = 'round'; c.lineWidth = Math.max(8, px * 0.2); c.strokeStyle = borda || '#111';
      c.strokeText(txt, x, y, maxW); c.fillStyle = cor || '#FFF'; c.fillText(txt, x, y, maxW);
    }
    function titulo(txt, tema, rot, maxW) {
      if (!txt) return;
      c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
      const temRot = !!rot;
      const yC = temRot ? H * 0.087 : H * 0.068, alt = temRot ? H * 0.062 : H * 0.085;
      c.font = fonte(Math.round(W * 0.09));
      const lay = U.textoAjustado(c, String(txt).toUpperCase(), maxW || W * 0.9, alt * 1.35, 40);
      const lh = lay.px * 1.02, y0 = yC - ((lay.linhas.length - 1) * lh) / 2 + lay.px * 0.04;
      lay.linhas.forEach((l, k) => contornado(l, CX, y0 + k * lh, lay.px, maxW || W * 0.9, tema.t, tema.k));
      if (temRot) {
        c.font = fonte(Math.round(W * 0.034)); const w = c.measureText(rot).width + W * 0.05, h = W * 0.05, yR = H * 0.034;
        U.rr(c, CX - w / 2, yR - h / 2, w, h, h / 2); c.fillStyle = tema.k; c.fill();
        c.fillStyle = tema.t; c.fillText(rot, CX, yR + 2);
      }
      c.restore();
    }
    function barraTempo(frac, urg, tema) {
      const x0 = W * 0.1, bw = W * 0.8, y = H * 0.118, h = Math.round(H * 0.008);
      c.save();
      U.rr(c, x0, y - h / 2, bw, h, h / 2); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fill();
      if (frac > 0) { U.rr(c, x0, y - h / 2, Math.max(h, bw * frac), h, h / 2); c.fillStyle = urg ? '#FF2D2D' : tema.t; c.fill(); }
      c.restore();
    }
    function anelTempo(frac, urg, tema, numero) {
      const r = W * 0.04, x = W - W * 0.035 - r, y = H * 0.04 + r * 0.2;
      c.save(); c.translate(x, y);
      c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = 'rgba(0,0,0,0.55)'; c.fill();
      c.lineWidth = r * 0.2; c.lineCap = 'round'; c.strokeStyle = urg ? '#FF2D2D' : tema.t;
      c.beginPath(); c.arc(0, 0, r * 0.78, -Math.PI / 2, -Math.PI / 2 + TAU * frac); c.stroke();
      if (numero != null) { c.font = fonte(Math.round(r * 1.05)); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#FFF'; c.fillText(String(numero), 0, r * 0.06); }
      c.restore();
    }

    // ---- CARTAO + ITENS + REVELACAO
    function fundoCartao(x, y, w, h, tema) {
      if (layout === 'nenhum') return;
      c.save(); c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = 36; c.shadowOffsetY = 14;
      U.rr(c, x, y, w, h, W * 0.035); c.fillStyle = layout === 'escuro' ? '#1D1E2C' : '#FFFFFF'; c.fill(); c.restore();
      c.save(); c.lineWidth = Math.round(W * 0.007); c.strokeStyle = layout === 'escuro' ? tema.t : '#111111';
      U.rr(c, x, y, w, h, W * 0.035); c.stroke(); c.restore();
    }
    function itens(lista, sp, alvo, tam, t) {
      for (let k = 0; k < lista.length; k++) {
        const q = lista[k], odd = alvo && typeof alvo === 'object' ? alvo.has(k) : k === alvo;
        /* respiracao leve e igual para todos (o diferente nao se entrega pelo movimento) */
        const s = 1 + 0.022 * Math.sin(TAU * (t / 1.7) + q.fase);
        const S = sp.S * s;
        if (layout === 'nenhum') { c.save(); c.globalAlpha = 0.22; c.fillStyle = '#000'; c.beginPath(); c.ellipse(q.x, q.y + tam * 0.46, tam * 0.34, tam * 0.07, 0, 0, TAU); c.fill(); c.restore(); }
        c.drawImage(odd ? sp.o : sp.n, q.x - S / 2, q.y - S / 2, S, S);
      }
    }
    function escurecer(x, y, w, h, furos, raio, k) {
      if (k <= 0) return;
      c.save(); c.beginPath();
      if (layout === 'nenhum') c.rect(0, 0, W, H); else U.rr(c, x, y, w, h, W * 0.035);
      for (const f of furos) { c.moveTo(f.x + raio, f.y); c.arc(f.x, f.y, raio, 0, TAU, true); }
      c.fillStyle = 'rgba(0,0,0,' + (0.4 * k) + ')'; c.fill('evenodd'); c.restore();
    }
    function circuloMao(x, y, raio, k, semK, lw) {
      if (k <= 0) return;
      const rr = U.rng(semente + ':c:' + semK), a0 = -Math.PI * (0.5 + rr() * 0.4), wob = [rr() * TAU, rr() * TAU];
      const traco = () => {
        c.beginPath(); const n = 64, fim = k * 1.12;
        for (let j = 0; j <= n * fim; j++) {
          const u = j / n, a = a0 + u * TAU, w = 1 + 0.05 * Math.sin(u * 7 + wob[0]) + 0.04 * Math.sin(u * 3 + wob[1]) + 0.06 * u;
          c.lineTo(x + Math.cos(a) * raio * w, y + Math.sin(a) * raio * 0.95 * w);
        }
        c.stroke();
      };
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = lw + 7; traco();
      c.strokeStyle = '#E8141B'; c.lineWidth = lw; traco();
      c.restore();
    }
    function etiquetaLinhaCol(nv, k) {
      if (k <= 0) return;
      const q = nv.pos[nv.alvo], txt = T.linha + ' ' + (q.b + 1) + ' · ' + T.coluna + ' ' + (q.a + 1);
      c.save(); c.globalAlpha = U.clamp(k, 0, 1); c.font = fonte(Math.round(W * 0.042)); c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = c.measureText(txt).width + W * 0.06, h = W * 0.07, y = Math.max(GY0 + h / 2, nv.cy0) ;
      U.rr(c, CX - w / 2, y - h / 2, w, h, h / 2); c.fillStyle = '#E8141B'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#FFF'; c.stroke();
      c.fillStyle = '#FFF'; c.fillText(txt, CX, y + 2);
      c.restore();
    }

    function quadroRodada(t) {
      /* v5: final em loop -- os ultimos LOOP s repetem o quadro 0 (R1 sem circulo) para o replay emendar */
      if (LOOP > 0 && t >= cenas[N - 1].fim - LOOP - 1e-6) { desenharRodada(0, 0, 0); return; }
      const fase = U.cenaEm({ cenas }, t);
      desenharRodada(fase.i, fase.local, t);
    }
    function circulos(lista, rev, raio, semK) {
      lista.forEach((q, k) => circuloMao(q.x, q.y, raio, U.clamp((rev - 0.04 - k * SEQ_S) / 0.3, 0, 1), semK + ':' + k, Math.max(10, Math.round(W * 0.01))));
    }
    function desenharRodada(i, local, t) {
      const cn = cenas[i], nv = rodadas[i];
      const ultimo = i === N - 1;
      const dur = Math.max(1.2, cn.fim - cn.ini - (ultimo ? FIM_TOTAL : 0));
      const REV = nv.revela || REVELA;
      const busca = Math.max(0.6, dur - REV), rev = local - busca;
      let resta = busca - local, total = busca, txt = nv.titulo;
      desenharFundo(nv.tema, nv.padrao, 'r' + i, t);
      if (nv.modo === 'duas') desenharDuas(nv, rev, i, t);
      else if (nv.modo === 'espalhado') { const r2 = desenharContagem(nv, rev, t); if (r2) txt = r2; }
      else if (nv.modo === 'memoria') {
        const memo = Math.min(nv.memo, busca - 0.8), virada = 0.25;
        fundoCartao(nv.cx0, nv.cy0, nv.cw, nv.ch, nv.tema);
        if (local < memo) { txt = T.memorize; resta = memo - local; total = memo; }
        else { resta = busca - local; total = Math.max(0.5, busca - memo - virada); }
        nv.pos.forEach((q, k) => {
          if (local >= memo && local < memo + virada) {
            /* virada: as cartas mostram o verso ("?") por 0,25 s -- o olho perde a referencia */
            c.save(); U.rr(c, q.x - nv.tam / 2, q.y - nv.tam / 2, nv.tam, nv.tam, nv.tam * 0.18); c.fillStyle = nv.tema.a; c.fill();
            c.font = fonte(Math.round(nv.tam * 0.6)); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = nv.tema.t; c.fillText('?', q.x, q.y + 4); c.restore();
            return;
          }
          const sp = spritesDe('m' + i + ':' + k, nv.cels[k], nv.tam), odd = local >= memo && k === nv.alvo;
          const S = sp.S * (1 + 0.022 * Math.sin(TAU * (t / 1.7) + q.fase));
          c.drawImage(odd ? sp.o : sp.n, q.x - S / 2, q.y - S / 2, S, S);
        });
        if (rev >= 0) { const q = nv.pos[nv.alvo]; escurecer(nv.cx0, nv.cy0, nv.cw, nv.ch, [q], nv.cel * 0.5, U.clamp(rev / 0.12, 0, 1)); circulos([q], rev, nv.cel * 0.56, i); }
      } else {
        fundoCartao(nv.cx0, nv.cy0, nv.cw, nv.ch, nv.tema);
        itens(nv.pos, spritesDe('r' + i, nv, nv.tam), nv.alvoSet || nv.alvo, nv.tam, t);
        if (rev >= 0) {
          const qs = (nv.alvos || [nv.alvo]).map((k) => nv.pos[k]);
          escurecer(nv.cx0, nv.cy0, nv.cw, nv.ch, qs, nv.cel * 0.5, U.clamp(rev / 0.12, 0, 1));
          circulos(qs, rev, nv.cel * 0.56, i);
          if (linhaCol && qs.length === 1) etiquetaLinhaCol(nv, U.clamp((rev - 0.2) / 0.12, 0, 1));
        }
      }
      /* CTA de comentario: so' no respiro final (depois da ultima revelacao), no lugar do titulo -- nunca sobre a grade */
      if (ultimo && CTA && local >= dur + FIM * 0.45) txt = CTA;
      const timerLado = timerTipo === 'anel' || timerTipo === 'anel_num';
      titulo(txt, nv.tema, nv.rotulo, timerLado ? W * 0.78 : W * 0.9);
      const frac = U.clamp(resta / total, 0, 1), urg = resta > 0 && resta <= 1.0;
      if (timerTipo === 'barra') barraTempo(frac, urg, nv.tema);
      else if (timerTipo === 'anel') anelTempo(frac, urg, nv.tema, null);
      else if (timerTipo === 'anel_num' && resta > 0) anelTempo(frac, urg, nv.tema, Math.max(1, Math.ceil(resta)));
    }
    /* diferencas: 2 quadros do mesmo cenario; circulos nos dois, um por diferenca, em sequencia */
    function desenharDuas(nv, rev, i, t) {
      nv.paineis.forEach((p, pi) => {
        c.save(); c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = 30; c.shadowOffsetY = 10;
        U.rr(c, p.x, p.y, p.w, p.h, W * 0.03);
        const g = c.createLinearGradient(0, p.y, 0, p.y + p.h); g.addColorStop(0, nv.cen.a); g.addColorStop(1, nv.cen.b); c.fillStyle = g; c.fill(); c.restore();
        c.save(); c.lineWidth = Math.round(W * 0.007); c.strokeStyle = '#111'; U.rr(c, p.x, p.y, p.w, p.h, W * 0.03); c.stroke(); c.restore();
        c.save(); U.rr(c, p.x, p.y, p.w, p.h, W * 0.03); c.clip();
        nv.objs.forEach((o, k) => {
          const x = p.x + o.fx * p.w, y = p.y + o.fy * p.h, emB = pi === 1 && o.v;
          if (emB && o.v === 'some') return;
          const it = { kind: 'emoji', base: o.ch, dif: TROCA[o.ch], mec: o.v === 'cor' ? 'cor' : 'primo', giro: 150 };
          const sp = spritesDe('d' + i + ':' + k, it, nv.tam);
          const S = sp.S * o.s * (emB && o.v === 'tamanho' ? 1.45 : 1);
          c.drawImage(emB && (o.v === 'troca' || o.v === 'cor') ? sp.o : sp.n, x - S / 2, y - S / 2, S, S);
        });
        c.restore();
        if (rev >= 0) circulos(nv.alvos.map((k) => ({ x: p.x + nv.objs[k].fx * p.w, y: p.y + nv.objs[k].fy * p.h })), rev, nv.tam * 0.62, i + ':' + pi);
      });
    }
    /* contagem: na revelacao os vizinhos apagam e cada alvo ganha o seu numero (1..N); no fim o titulo vira "= N" */
    function desenharContagem(nv, rev, t) {
      fundoCartao(nv.cx0, nv.cy0, nv.cw, nv.ch, nv.tema);
      const apaga = rev >= 0 ? U.clamp(rev / 0.15, 0, 1) : 0;
      nv.objs.forEach((o, k) => {
        const it = { kind: 'emoji', base: o.ch, mec: 'primo' };
        const sp = spritesDe('c:' + o.ch, it, nv.tam), S = sp.S * o.s * (1 + 0.02 * Math.sin(TAU * (t / 1.7) + k));
        c.save(); c.globalAlpha = o.alvo ? 1 : 1 - 0.7 * apaga; c.translate(o.x, o.y); c.rotate(o.giro); c.drawImage(sp.n, -S / 2, -S / 2, S, S); c.restore();
      });
      if (rev < 0) return null;
      let n = 0;
      nv.ordem.forEach((k, j) => {
        if (rev < 0.12 + j * SEQ_CONTA_S) return;
        n = j + 1;
        const o = nv.objs[k], r = nv.tam * 0.24, x = o.x + nv.tam * 0.34, y = o.y - nv.tam * 0.34;
        c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = '#E8141B'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#FFF'; c.stroke();
        c.font = fonte(Math.round(r * 1.25)); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#FFF'; c.fillText(String(j + 1), x, y + 2); c.restore();
      });
      return n === nv.ordem.length ? '= ' + n + ' ' + nv.plural : null;
    }

    function quadroBoard(t) {
      const cn = cenas[0], local = t - cn.ini, dur = Math.max(1.5, cn.fim - cn.ini);
      const busca = REVELAR_FINAL ? Math.max(1, dur - REVELA) : dur, resta = busca - local, rev = local - busca;
      const b = board;
      desenharFundo(b.tema, b.padrao, 'b', t);
      fundoCartao(b.cx0, b.cy0, b.cw0, b.ch0, b.tema);
      b.faixas.forEach((fx) => {
        if (layout !== 'nenhum' && fx.f % 2 === 1) { c.save(); c.fillStyle = layout === 'escuro' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)'; c.fillRect(fx.x0, fx.y0, fx.w, fx.h); c.restore(); }
        itens(fx.pos, spritesDe('b' + fx.f, fx, b.tam), fx.alvo, b.tam, t);
      });
      if (REVELAR_FINAL && rev >= 0) {
        const qs = b.faixas.map((fx) => fx.pos[fx.alvo]);
        escurecer(b.cx0, b.cy0, b.cw0, b.ch0, qs, b.cel * 0.55, U.clamp(rev / 0.12, 0, 1));
        qs.forEach((q, f) => circuloMao(q.x, q.y, b.cel * 0.62, U.clamp((rev - 0.04 - f * 0.06) / 0.3, 0, 1), 'b' + f, Math.max(9, Math.round(W * 0.009))));
      }
      cabecalhoBoard(b);
      const frac = U.clamp(resta / busca, 0, 1);
      if (resta > 0) anelTempo(frac, resta <= 1.0, b.tema, Math.max(1, Math.ceil(resta)));
      else anelTempo(0, false, b.tema, null);
    }
    function cabecalhoBoard(b) {
      c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
      const yC = H * 0.085, maxW = W * 0.78, xC = CX - W * 0.05;
      if (b.variante === 'primo') {
        const px = Math.round(W * 0.085), em = Math.round(W * 0.085);
        c.font = fonte(px); const wTxt = c.measureText(T.board).width;
        const alvos = b.faixas.map((fx) => fx.dif), wEm = em * 1.12;
        const total = wTxt + W * 0.03 + wEm * (alvos.length + 2);
        const esc = Math.min(1, maxW / total);
        c.translate(xC, yC); c.scale(esc, esc);
        let x = -total / 2;
        c.textAlign = 'left'; contornado(T.board, x, 0, px, wTxt + 4, b.tema.t, b.tema.k); x += wTxt + W * 0.03;
        const seq = ['👉'].concat(alvos, ['👈']);
        seq.forEach((ch) => {
          c.save(); c.translate(x + wEm / 2, 0);
          if (EMOJI) pintarEmoji(c, ch, em, null);
          c.restore(); x += wEm;
        });
      } else {
        contornado(b.variante === 'espelhado' ? T.virados : T.cores3, xC, yC, Math.round(W * 0.075), maxW, b.tema.t, b.tema.k);
      }
      c.restore();
    }

    function quadro(t) {
      if (BOARD) quadroBoard(t); else quadroRodada(t);
    }

    // palco.html espera `pronto`: carrega a fonte de emoji SO' com os caracteres usados; sem ela, desenho vetorial
    let pronto = null;
    if (EMOJI) {
      const usados = BOARD ? board.faixas.map((f) => (f.kind === 'emoji' ? (f.base || '') + (f.dif || '') : '')).join('') + '👉👈'
        : rodadas.map((n) => {
          if (n.modo === 'duas') return n.objs.map((o) => o.ch + (TROCA[o.ch] || '')).join('');
          if (n.modo === 'espalhado') return n.objs.map((o) => o.ch).join('');
          if (n.modo === 'memoria') return n.cels.map((x) => x.base + x.dif).join('');
          return n.kind === 'emoji' ? n.base + (n.dif || '') : '';
        }).join('');
      if (usados) {
        pronto = Promise.race([document.fonts.load('100px ' + FONTE_EMOJI, usados), new Promise((r) => setTimeout(r, 20000))])
          .then(() => { if (!document.fonts.check('100px ' + FONTE_EMOJI, usados)) throw new Error('sem fonte de emoji'); })
          .catch((e) => { console.log('[quiz] ' + e + ' -- desenho vetorial'); EMOJI = false; montar(false); sprites.clear(); });
      }
    }
    const info = () => ({ molde: BOARD ? 'board' : 'rodadas', emoji: EMOJI, fonte: nomeFonte, layout, timer: timerTipo, linha_col: linhaCol,
      rotulos: rotulosDe ? String(rotulosDe) : null,
      rodadas: BOARD ? null : rodadas.map((n) => ({ mec: n.mec, modo: n.modo, n_alvos: (n.alvos || [n.alvo]).length, revela: n.revela, tema: n.tema.n, padrao: n.padrao, grade: [n.col, n.lin], cel: n.cel, base: n.base, dif: n.dif, alvo: n.alvo, x: Math.round(n.pos[n.alvo].x), y: Math.round(n.pos[n.alvo].y), titulo: n.titulo, rotulo: n.rotulo })),
      board: BOARD ? { variante: board.variante, tema: board.tema.n, padrao: board.padrao, tam: board.tam, alvos: board.faixas.map((f) => ({ base: f.base, dif: f.dif, x: Math.round(f.pos[f.alvo].x), y: Math.round(f.pos[f.alvo].y) })) } : null });
    return { quadro, pronto, info };
  }
  MOTORES.quiz = { criar, fontes: ['40px Anton', '800 40px Montserrat', '40px "Lilita One"'] };
  window.QUIZ_ITENS = { formas: Object.keys(FORMAS), icones: Object.keys(ICONES), mecanicas: MECANICAS, temas: TEMAS.map((t) => t.n), padroes: PADROES };
})();
