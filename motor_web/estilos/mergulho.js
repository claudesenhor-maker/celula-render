/* MERGULHO -- comparacao de escala muda, 2D flat (30/11/2026, frente motores-fieis).
 *
 * O formato: UMA unidade-mascote com carinha (formiga, pedrinha, Terra, Sol,
 * voce...) e' a regua. No alto, um contador "≈ N <icone>" sobe sem parar
 * (quantas unidades cabem de ponta a ponta -- modo `across` -- ou dentro --
 * modo `inside`, ao cubo). Cada objeto novo cresce de baixo e engole o
 * anterior num zoom-out continuo e logaritmico; o anterior fica com um
 * rotulo-ponteiro. Fundo por camada: ceu e grama -> espaco com estrelas ->
 * linhas de velocidade nos saltos. Fecho com texto grande.
 *
 * SPEC (alem do contrato comum):
 *   unidade {nome, tamanho_m, icone, plural?, rotulo?, linha?, cor?}
 *   modo 'across' | 'inside'
 *   itens [{nome, tamanho_m, tipo, cor?}]   do menor ao maior
 *   final {pergunta, resposta?, aqui?}
 *   cenas: montadas pelo montar_web (acao unidade | item | final); sem elas o
 *   motor monta a mesma linha do tempo sozinho (MERGULHO.linhaDoTempo).
 *
 * quadro(t) nao guarda estado: tudo sai de t e dos dados (sementes por nome).
 */
(function (G) {
  'use strict';
  const TAU = Math.PI * 2;
  const NOMES = ['', 'THOUSAND', 'MILLION', 'BILLION', 'TRILLION', 'QUADRILLION', 'QUINTILLION', 'SEXTILLION',
    'SEPTILLION', 'OCTILLION', 'NONILLION', 'DECILLION', 'UNDECILLION', 'DUODECILLION', 'TREDECILLION',
    'QUATTUORDECILLION', 'QUINDECILLION', 'SEXDECILLION', 'SEPTENDECILLION', 'OCTODECILLION', 'NOVEMDECILLION',
    'VIGINTILLION'];
  const FONTE = '"Anton", "Bebas Neue", "Oswald", Impact, sans-serif';
  const FONTE_FINA = '"Oswald", "Anton", sans-serif';
  const TROCA_NOME = 0.14;
  const LARANJA = '#FF9F1C', CIANO = '#4FE3F0', OURO = '#FFC94B';

  /* ---------- numeros ---------- */
  function sig3(x) {
    if (!(x > 0)) return 0;
    const e = Math.floor(Math.log10(x)), f = Math.pow(10, e - 2);
    return Math.round(x / f) * f;
  }
  function mant(x) {
    if (x >= 100) return String(Math.round(x));
    if (x >= 10) return String(Math.round(x * 10) / 10);
    return String(Math.round(x * 100) / 100);
  }
  function virgulas(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  /* 23/12 (teste ee3-qtg-mergulho, Que Tan Grande): espanhol, escala longa -- 1e9 e' "mil millones", 1e12 e' "billon". */
  const NOMES_ES = ['MILL', 'BILL', 'TRILL', 'CUATRILL', 'QUINTILL', 'SEXTILL', 'SEPTILL', 'OCTILL', 'NONILL', 'DECILL'];
  function formatarEs(n) {
    if (!(n > 0) || !Number.isFinite(n)) return '0';
    if (n < 10) return String(Math.round(n * 10) / 10);
    if (n < 1e6) return virgulas(sig3(n));
    let g = Math.floor(Math.log10(n) / 3), m = sig3(n / Math.pow(10, 3 * g));
    if (m >= 1000) { g += 1; m = sig3(m / 1000); }
    const par = Math.floor(g / 2) - 1, mil = g % 2 === 1;
    if (par >= NOMES_ES.length) return mant(m) + ' ×10^' + (3 * g);
    if (mil) return (m === 1 ? 'MIL ' : mant(m) + ' MIL ') + NOMES_ES[par] + 'ONES';
    return mant(m) + ' ' + NOMES_ES[par] + (m === 1 ? 'ÓN' : 'ONES');
  }
  const espanhol = (spec) => /^es/i.test(String((spec && spec.idioma) || ''));
  function formatar(n) {
    if (!(n > 0) || !Number.isFinite(n)) return '0';
    if (n < 10) return String(Math.round(n * 10) / 10);
    if (n < 1e6) return virgulas(sig3(n));
    let g = Math.floor(Math.log10(n) / 3), m = sig3(n / Math.pow(10, 3 * g));
    if (m >= 1000) { g += 1; m = sig3(m / 1000); }
    if (g < NOMES.length) return mant(m) + ' ' + NOMES[g];
    return mant(m) + ' ×10^' + (3 * g);
  }
  function medida(m, es) {
    const ly = 9.4607e15;
    if (es && m >= 1000) return m < ly * 0.1 ? formatarEs(m / 1000) + ' KM' : formatarEs(m / ly) + ' AÑOS LUZ';
    if (m < 0.01) return virgulas(m * 1000 * 10) / 10 + ' MM';
    if (m < 1) return (Math.round(m * 1000) / 10) + ' CM';
    if (m < 1000) return (m < 10 ? Math.round(m * 100) / 100 : virgulas(m)) + ' M';
    if (m < ly * 0.1) return formatar(m / 1000) + ' KM';
    return formatar(m / ly) + ' LIGHT-YEARS';
  }
  function plural(nome) {
    const s = String(nome || '').trim().toUpperCase();
    if (/(S|X|CH|SH)$/.test(s)) return s + 'ES';
    if (/[^AEIOU]Y$/.test(s)) return s.slice(0, -1) + 'IES';
    return s + 'S';
  }

  /* ---------- tipos ---------- */
  /* 23/12: objeto conhecido tem desenho PROPRIO, pelo nome -- o roteiro so' tinha tipos genericos e o Size Dive mostrava abelha como
     formiga, tijolo e xicara como pedra, girafa como arvore, hidrante e Estatua da Liberdade como torre. */
  const POR_NOME = [[/honey ?bee|bumble ?bee|\bbee\b|abeja|abelha/i, 'abelha'], [/\bbrick\b|ladrillo|tijolo/i, 'tijolo'], [/giraffe|jirafa|girafa/i, 'girafa'],
    [/hydrant|hidrante/i, 'hidrante'], [/statue of liberty|estatua de la libertad/i, 'liberdade'], [/\b(coffee|tea) ?(cup|mug)|\bmug\b|\btaza\b/i, 'xicara'],
    [/\bwhale\b|ballena/i, 'baleia'], [/\bhand\b|\bmano\b/i, 'mao'], [/bowling ball|bola de boliche/i, 'boliche'], [/tennis ball|(pelotas?|bolas?|bolinhas?) de tenis\b(?! de mesa)/i, 'tenis'],
    [/soccer ball|\bbalon(es)?\b(?! de (basquet|baloncesto|rugby|voley))|pelota de futbol|bola de futebol/i, 'balon'], [/salto (del )?angel|angel falls|waterfall|cascada|catarata|cachoeira/i, 'cachoeira'], [/\bdoor\b|\bpuerta\b/i, 'porta'],
    [/\bmonedas?\b|\bmoedas?\b|\bcoins?\b/i, 'moneda'], [/eiffel/i, 'eiffel'], [/^(el )?angel( de la independencia)?$|angel de la independencia|monumento a la independencia/i, 'anjo'], [/obelisco|obelisk/i, 'obelisco'], [/colpatria/i, 'colpatria'], [/costanera/i, 'costanera'], [/torre latino/i, 'latino'], [/burj khalifa/i, 'burj'], [/sequoia|secuoya|redwood/i, 'sequoia'], [/grain of (salt|sugar)|salt grain|grano de (sal|azucar)/i, 'cubo'], [/giant arc|arco gigante/i, 'arco']];
  function tipoDe(nome, tipo) {
    const n = String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''), a = POR_NOME.find(([re]) => re.test(n));
    return a ? a[1] : normTipo(tipo);
  }
  const PROPRIOS = { abelha: [1, 0.66], tijolo: [1, 0.42], girafa: [0.52, 1], hidrante: [0.52, 1], liberdade: [0.34, 1], xicara: [1, 0.86], baleia: [1, 0.34],
    mao: [0.62, 1], boliche: [1, 1], balon: [1, 1], tenis: [1, 1], moneda: [1, 1], cachoeira: [0.95, 1], porta: [0.46, 1], eiffel: [0.44, 1], anjo: [0.34, 1], obelisco: [0.13, 1], colpatria: [0.27, 1], costanera: [0.2, 1], latino: [0.3, 1], burj: [0.24, 1], sequoia: [0.3, 1], cubo: [0.92, 0.92] };
  const COR_PROPRIA = { abelha: '#F6B81C', tijolo: '#B5482E', girafa: '#F0BE5A', hidrante: '#D8322C', liberdade: '#CDBE9C', xicara: '#F4F6FB', baleia: '#4E7FA8', mao: '#E9B48A', boliche: '#3B2A86', balon: '#F7F8FB', tenis: '#CFE234', moneda: '#D9A92B', cachoeira: '#7A6A55', porta: '#A9683A', eiffel: '#8A6240', anjo: '#D9A92B', obelisco: '#EFEDE6', colpatria: '#4A5C6A', costanera: '#7FB2D6', latino: '#7E9DB2', burj: '#A9BBCB', sequoia: '#9A5230', cubo: '#EEF4FC' };
  const CHAO = { abelha: 1, tijolo: 1, girafa: 1, hidrante: 1, liberdade: 1, xicara: 1, baleia: 1, mao: 1, boliche: 1, balon: 1, tenis: 1, moneda: 1, cachoeira: 1, porta: 1, eiffel: 1, anjo: 1, obelisco: 1, colpatria: 1, costanera: 1, latino: 1, burj: 1, sequoia: 1, cubo: 1, inseto: 1, formiga: 1, pessoa: 1, voce: 1, predio: 1, torre: 1, montanha: 1, arvore: 1, pedra: 1, animal: 1, veiculo: 1 };
  const ICONE_TIPO = { formiga: 'inseto', inseto: 'inseto', terra: 'terra', sol: 'estrela', voce: 'pessoa', pessoa: 'pessoa',
    lua: 'lua', pedra: 'pedra', planeta: 'planeta', estrela: 'estrela', bola: 'objeto' };
  function normTipo(t) {
    t = String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    const alias = { ant: 'inseto', formiga: 'inseto', bug: 'inseto', person: 'pessoa', you: 'pessoa', voce: 'pessoa', human: 'pessoa',
      building: 'predio', tower: 'torre', mountain: 'montanha', moon: 'lua', planet: 'planeta', earth: 'terra', star: 'estrela', sun: 'estrela', sol: 'estrela',
      black_hole: 'buraco_negro', blackhole: 'buraco_negro', nebula: 'nebulosa', galaxy: 'galaxia', cluster: 'aglomerado', supercluster: 'aglomerado',
      universe: 'universo', solar_system: 'sistema', sistema_solar: 'sistema', rock: 'pedra', pebble: 'pedra', tree: 'arvore',
      gas_giant: 'gasoso', planeta_gasoso: 'gasoso', ringed: 'aneis', planeta_aneis: 'aneis', gigante_vermelha: 'estrela', hipergigante: 'estrela', ana: 'estrela' };
    return alias[t] || t || 'objeto';
  }
  /* largura e altura do desenho em funcao do tamanho real (a maior medida) */
  function caixa(tipo, s) {
    if (PROPRIOS[tipo]) return [s * PROPRIOS[tipo][0], s * PROPRIOS[tipo][1]];
    switch (tipo) {
      case 'inseto': return [s, s * 0.55];
      case 'pessoa': return [s * 0.3, s];
      case 'torre': return [s * 0.16, s];
      case 'predio': return [s * 0.34, s];
      case 'montanha': return [s * 2.1, s];
      case 'arvore': return [s * 0.62, s];
      case 'pedra': return [s, s * 0.68];
      case 'aneis': return [s * 2.0, s];
      case 'nebulosa': return [s, s * 0.92];
      case 'buraco_negro': return [s * 1.5, s];
      default: return [s, s];
    }
  }

  /* ---------- linha do tempo (igual ao montar_web._cenas_mergulho) ---------- */
  const DUR_UNIDADE = 2.0, DUR_FINAL = 3.6;
  /* 18/12 (Size Dive SD-2, ee2-sd-002): spec.mergulho_unidade_s encurta so a cena da unidade (1,2-2,0 s); sem a chave = 2,0 */
  function durUnidade(spec) {
    const v = Number(spec && spec.mergulho_unidade_s);
    if (!(v > 0)) return DUR_UNIDADE;
    return Math.round(Math.max(1.2, Math.min(DUR_UNIDADE, v)) * 1000) / 1000;
  }
  function durItem(ratio) { return Math.max(2.0, Math.min(2.6, 2.0 + 0.1 * Math.log10(Math.max(1, ratio)))); }
  function objetos(spec) {
    const un = spec.unidade || {};
    const icone = String(un.icone || 'formiga').toLowerCase();
    const base = { nome: String(un.rotulo || un.nome || 'ANT'), tamanho_m: Number(un.tamanho_m) || 0.005,
      tipo: tipoDe(un.nome || un.rotulo, ICONE_TIPO[icone] || un.tipo || icone), cor: un.cor, mascote: true };   /* 23/12: a unidade tambem usa o desenho proprio (abelha saia como formiga) */
    const out = [base];
    for (const it of (Array.isArray(spec.itens) ? spec.itens : [])) {
      const s = Number(it && it.tamanho_m);
      if (!(s > out[out.length - 1].tamanho_m * 1.05)) continue;
      out.push({ nome: String(it.nome || ''), tamanho_m: s, tipo: tipoDe(it.nome, it.tipo), cor: it.cor });
    }
    return out;
  }
  function linhaDoTempo(spec) {
    const obs = objetos(spec), cenas = [];
    let t = 0;
    const du = durUnidade(spec);
    cenas.push({ ini: 0, fim: du, acao: 'unidade', item: 0 }); t = du;
    for (let j = 1; j < obs.length; j++) {
      const d = Math.round(durItem(obs[j].tamanho_m / obs[j - 1].tamanho_m) * 1000) / 1000;
      cenas.push({ ini: Math.round(t * 1000) / 1000, fim: Math.round((t + d) * 1000) / 1000, acao: 'item', item: j }); t += d;
    }
    cenas.push({ ini: Math.round(t * 1000) / 1000, fim: Math.round((t + DUR_FINAL) * 1000) / 1000, acao: 'final' });
    return cenas;
  }
  function contagem(spec, j) {
    const obs = objetos(spec), u = obs[0].tamanho_m, r = obs[Math.min(j, obs.length - 1)].tamanho_m / u;
    return spec.modo === 'inside' ? r * r * r : r;
  }

  /* ---------- utilidades de desenho ---------- */
  function rng(seed) {
    let s = [...String(seed)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s % 100000) / 100000; };
  }
  function hex(c, padrao) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '').trim());
    if (!m) return padrao;
    let h = m[1]; if (h.length === 3) h = h.split('').map(x => x + x).join('');
    return '#' + h.toUpperCase();
  }
  function rgb(h) { h = hex(h, '#888888'); return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function tom(h, f) {
    const [r, g, b] = rgb(h);
    const m = (v) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))));
    return '#' + [m(r), m(g), m(b)].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function rgba(h, a) { const [r, g, b] = rgb(h); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; }
  function mistura(a, b, k) {
    const A = rgb(a), B = rgb(b);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  const DIFUSO = { nebulosa: 1, galaxia: 1, aglomerado: 1, universo: 1, arco: 1, sistema: 1 };
  const suave = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * k * (k * (k * 6 - 15) + 10); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function criar(canvas, spec, U) {
    const c = canvas.getContext('2d');
    const W = spec.w || 1080, H = spec.h || 1920, S = W / 1080;
    const OBS = objetos(spec);
    const N = OBS.length;
    const MODO = spec.modo === 'inside' ? 'inside' : 'across';
    const un = spec.unidade || {};
    const ICONE = String(un.icone || 'formiga').toLowerCase();
    const ES = espanhol(spec), num2txt = ES ? formatarEs : formatar;
    const pluralEs = String(un.plural || un.nome || 'HORMIGAS').toUpperCase();
    const LINHA = ES ? String(un.linha || pluralEs + (MODO === 'inside' ? ' CABEN ADENTRO' : ' EN FILA')).toUpperCase() : String(un.linha || (plural(un.plural ? un.plural : (un.nome || 'ANT')).replace(/SS$/, 'S') + (MODO === 'inside' ? ' FIT INSIDE' : ' ACROSS'))).toUpperCase();
    const LINHA_U = (un.plural && !un.linha && !ES) ? String(un.plural).toUpperCase() + (MODO === 'inside' ? ' FIT INSIDE' : ' ACROSS') : LINHA;
    const FINAL = spec.final || {};
    const HC = 0.575 * H;

    /* cenas: as do montar_web, ou as do proprio motor */
    let CENAS = Array.isArray(spec.cenas) && spec.cenas.some(x => x && x.acao === 'item') ? spec.cenas : null;
    if (!CENAS) {
      CENAS = linhaDoTempo(spec);
      const tot = CENAS[CENAS.length - 1].fim, alvo = Number(spec.dur_s) || tot;
      if (Math.abs(alvo - tot) > 0.05) { const f = alvo / tot; CENAS.forEach(x => { x.ini *= f; x.fim *= f; }); }
    }
    const T0 = new Array(N).fill(0);
    CENAS.forEach(x => { if (x.acao === 'item' && x.item < N) T0[x.item] = x.ini; });
    const cfin = CENAS.find(x => x.acao === 'final') || { ini: CENAS[CENAS.length - 1].fim, fim: CENAS[CENAS.length - 1].fim };
    const TF = cfin.ini, TEND = Math.max(cfin.fim, Number(spec.dur_s) || 0);
    for (let j = 1; j < N; j++) if (!(T0[j] > T0[j - 1])) T0[j] = T0[j - 1] + 2.2;

    /* geometria do mundo (metros, y para cima, chao em y=0) */
    let ultimoChao = -1;
    /* 23/12: a unidade redonda (balon, moneda) tirava TODOS os objetos do chao -- pessoa, torre e montanha viravam bolas
       (6 de 20 no Size Dive). Vale para todos (dono, 23/12: video com problema nao sai; arrumar e depois postar). */
    const NO_CHAO = N > 1 && !CHAO[OBS[0].tipo] && OBS[0].tipo === 'objeto' && !!CHAO[OBS[1].tipo];
    for (let j = 0; j < N; j++) { if ((CHAO[OBS[j].tipo] || (j === 0 && NO_CHAO)) && ultimoChao === j - 1) ultimoChao = j; }
    OBS.forEach((o, j) => {
      const [w, h] = caixa(o.tipo, o.tamanho_m);
      o.w = w; o.h = h; o.chao = j <= ultimoChao;
      /* no chao, o novo fica COLADO a' esquerda do anterior (r2: com o deslocamento proporcional ao proprio
         tamanho, o novo nascia fora da tela e a camera arrastava o anterior para fora -- quadro vazio) */
      const ant = j > 0 ? OBS[j - 1] : null;
      o.x = (o.chao && ant) ? ant.x - 0.5 * ant.w - 0.1 * ant.w - 0.5 * w : 0;
      o.cy = h / 2;
      /* metros por pixel no pouso: cabe em 62% da largura e 34% da altura */
      const fitW = (o.tipo === 'montanha' ? 0.86 : 0.62) * W, fitH = (o.chao ? 0.34 : 0.40) * H;
      o.L = Math.log(Math.max(w / fitW, h / fitH));
      o.N = MODO === 'inside' ? Math.pow(o.tamanho_m / OBS[0].tamanho_m, 3) : o.tamanho_m / OBS[0].tamanho_m;
      o.rnd = rng((o.nome || 'x') + '|' + j + '|' + (spec.semente || ''));
      o.sem = (o.nome || 'x') + '|' + j;
    });
    const LOGN_FIM = Math.log10(Math.max(10, OBS[N - 1].N));
    const PRIMEIRO_ESPACO = ultimoChao + 1;

    /* estado da camera no instante t (sem estado: funcao pura de t) */
    function estado(t) {
      let j = 0;
      for (let i = 1; i < N; i++) if (t >= T0[i]) j = i;
      const fimJ = j + 1 < N ? T0[j + 1] : TF;
      const D = Math.max(0.1, fimJ - T0[j]);
      const k = clamp((t - T0[j]) / D, 0, 1);
      const o = OBS[j];
      let L, e = 1, Lm, Ncont, landed = 1, kz = 1;
      if (t >= TF) {
        const kf = clamp((t - TF) / Math.max(0.1, TEND - TF), 0, 1);
        L = OBS[N - 1].L + 0.12 * suave(kf);
        return { j: N - 1, k: 1, L, e: 1, N: OBS[N - 1].N, kz: 1, final: kf, tf: t - TF, cx: OBS[N - 1].x, cy: OBS[N - 1].cy };
      }
      if (j === 0) {
        L = o.L - 0.16 * (1 - k);
        return { j, k, L, e: 1, N: 1, kz: 1, final: -1, cx: o.x, cy: o.cy, landT: T0[0] };
      }
      const p = OBS[j - 1];
      kz = suave(Math.min(1, k / 0.6));
      Lm = p.L + (o.L - p.L) * kz;
      L = Lm + 0.5 * (k - kz);
      const V = Math.exp(Lm), V0 = Math.exp(p.L), V1 = Math.exp(o.L);
      e = clamp((V - V0) / Math.max(1e-300, V1 - V0), 0, 1);
      Ncont = Math.exp(Math.log(p.N) + (Math.log(o.N) - Math.log(p.N)) * kz);
      landed = k >= 0.6 ? 1 : 0;
      return { j, k, L, e, N: Ncont, kz, final: -1, cx: p.x + (o.x - p.x) * e, cy: p.cy + (o.cy - p.cy) * e, landT: T0[j] + 0.6 * D, D };
    }

    /* posicao do objeto i no instante (o atual sobe de baixo enquanto pousa) */
    function posObj(i, st) {
      const o = OBS[i];
      let cy = o.cy;
      if (i === st.j && i > 0 && !o.chao && st.final < 0) cy = o.cy - o.h * (1 - st.e);
      return { x: o.x, y: cy };
    }

    /* ---------- fundo ---------- */
    const ESTRELAS = [0, 1, 2].map(l => { const r = rng('estrelas' + l + (spec.semente || '')); return Array.from({ length: 70 }, () => [r() - 0.5, r() - 0.5, 0.6 + r() * 1.8, r()]); });
    const RAIOS = (() => { const r = rng('raios'); return Array.from({ length: 64 }, () => [r() * TAU, r(), 0.4 + r() * 0.8]); })();
    function fundo(st, t, velocidade) {
      let mix = 1;
      if (ultimoChao >= 0) {
        if (st.j < PRIMEIRO_ESPACO) mix = 0;
        else if (st.j === PRIMEIRO_ESPACO && st.final < 0) mix = suave(st.e * 1.15);
      }
      const prog = clamp(st.j / Math.max(1, N - 1), 0, 1);
      if (mix < 1) {
        const g = c.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#3E8EE8'); g.addColorStop(0.55, '#8CC6F5'); g.addColorStop(1, '#CDEBFF');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }
      if (mix > 0) {
        c.save(); c.globalAlpha = mix;
        const topo = mistura('#1A2160', '#2B1666', prog), baixo = mistura('#0C0E33', '#160A3A', prog);
        const g = c.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, topo); g.addColorStop(1, baixo);
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        const rg = c.createRadialGradient(W / 2, HC, 0, W / 2, HC, H * 0.55);
        rg.addColorStop(0, rgba(prog > 0.6 ? '#5B3FB5' : '#3B4FB0', 0.45)); rg.addColorStop(1, 'rgba(40,40,120,0)');
        c.fillStyle = rg; c.fillRect(0, 0, W, H);
        /* estrelas em 3 camadas que convergem para o centro no zoom-out */
        const u = st.L / Math.log(3) * 0.35;
        for (let l = 0; l < 3; l++) {
          const fr = ((u + l / 3) % 1 + 1) % 1, z = Math.pow(3, 1 - fr) * 1.0, a = Math.sin(Math.PI * fr);
          for (const [x, y, r, b] of ESTRELAS[l]) {
            const X = W / 2 + x * W * 1.1 * z, Y = HC + y * H * 1.1 * z;
            if (X < -4 || X > W + 4 || Y < -4 || Y > H + 4) continue;
            c.globalAlpha = mix * a * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.2 + b * 40)));
            c.fillStyle = b > 0.85 ? '#FFE6A8' : '#FFFFFF';
            c.beginPath(); c.arc(X, Y, r * S * Math.min(1.6, z * 0.8), 0, TAU); c.fill();
          }
        }
        c.restore();
      }
      if (mix < 1 && ultimoChao >= 0) {
        /* chao de grama: a linha y=0 do mundo */
        const V = Math.exp(st.L), Y0 = HC - (0 - st.cy) / V;
        if (Y0 < H) {
          c.save(); c.globalAlpha = 1 - mix;
          const g = c.createLinearGradient(0, Y0, 0, H);
          g.addColorStop(0, '#5DBB4C'); g.addColorStop(1, '#2F8A3A');
          c.fillStyle = g; c.fillRect(0, Math.max(0, Y0), W, H - Math.max(0, Y0));
          c.fillStyle = '#7ED35F'; c.fillRect(0, Y0, W, Math.max(2, 9 * S));
          c.restore();
        }
      }
      /* linhas de velocidade nos saltos grandes */
      const av = clamp((velocidade - 2.2) / 4, 0, 0.75);
      if (av > 0.01) {
        c.save(); c.strokeStyle = '#FFFFFF'; c.lineCap = 'round';
        for (const [ang, fase, len] of RAIOS) {
          const fr = ((t * 1.6 + fase) % 1);
          const r0 = (1 - fr) * H * 0.75 + 40 * S, r1 = r0 + len * Math.min(320, velocidade * 26) * S;
          c.globalAlpha = av * Math.sin(Math.PI * fr) * (0.6 + 0.4 * mix);
          c.lineWidth = (1.5 + 2.5 * len) * S;
          c.beginPath(); c.moveTo(W / 2 + Math.cos(ang) * r0, HC + Math.sin(ang) * r0);
          c.lineTo(W / 2 + Math.cos(ang) * r1, HC + Math.sin(ang) * r1); c.stroke();
        }
        c.restore();
      }
    }

    /* ---------- carinha ---------- */
    function expressao(n) {
      const x = Math.log10(Math.max(1, n)) / LOGN_FIM;
      return x < 0.16 ? 0 : x < 0.45 ? 1 : x < 0.78 ? 2 : 3;
    }
    function carinha(X, Y, r, ex, t) {
      c.save();
      const ex2 = ex;
      const ox = 0.3 * r, oy = -0.12 * r;
      const er = (ex2 === 0 ? 0.19 : ex2 === 1 ? 0.22 : 0.25) * r;
      const pisca = ((t * 0.37) % 1) > 0.965 && ex2 < 2;
      for (const sx of [-1, 1]) {
        c.fillStyle = '#FFFFFF'; c.strokeStyle = '#1A1A2A'; c.lineWidth = Math.max(1, 0.05 * r);
        c.beginPath();
        if (pisca) c.ellipse(X + sx * ox, Y + oy, er, er * 0.18, 0, 0, TAU);
        else c.ellipse(X + sx * ox, Y + oy, er * 0.92, er * (ex2 >= 2 ? 1.15 : 1.0), 0, 0, TAU);
        c.fill(); c.stroke();
        if (!pisca) {
          const pr = er * (ex2 === 3 ? 0.28 : ex2 === 2 ? 0.38 : 0.52);
          c.fillStyle = '#16131F';
          c.beginPath(); c.arc(X + sx * ox + (ex2 === 0 ? 0.04 * r * sx * -1 : 0), Y + oy + (ex2 === 0 ? 0.03 * r : 0), pr, 0, TAU); c.fill();
          c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(X + sx * ox - pr * 0.35, Y + oy - pr * 0.4, pr * 0.35, 0, TAU); c.fill();
        }
        if (ex2 >= 1) {
          c.strokeStyle = '#1A1A2A'; c.lineWidth = Math.max(1, 0.06 * r); c.lineCap = 'round';
          c.beginPath();
          const by = Y + oy - er * (ex2 === 1 ? 1.45 : 1.6);
          c.moveTo(X + sx * ox - sx * er * 0.7, by + (ex2 === 3 ? -0.04 * r : 0.02 * r));
          c.lineTo(X + sx * ox + sx * er * 0.6, by + (ex2 === 3 ? 0.05 * r : -0.03 * r)); c.stroke();
        }
      }
      c.fillStyle = '#3A1020'; c.strokeStyle = '#1A1A2A'; c.lineWidth = Math.max(1, 0.05 * r); c.lineCap = 'round';
      const my = Y + 0.3 * r;
      c.beginPath();
      if (ex2 === 0) { c.arc(X, my - 0.12 * r, 0.24 * r, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); }
      else if (ex2 === 1) { c.ellipse(X, my, 0.08 * r, 0.1 * r, 0, 0, TAU); c.fill(); c.stroke(); }
      else if (ex2 === 2) { c.ellipse(X, my + 0.02 * r, 0.15 * r, 0.17 * r, 0, 0, TAU); c.fill(); c.stroke(); }
      else {
        c.ellipse(X, my + 0.06 * r, 0.17 * r, 0.27 * r, 0, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = '#FF6B81'; c.beginPath(); c.ellipse(X, my + 0.22 * r, 0.1 * r, 0.07 * r, 0, 0, TAU); c.fill();
        c.fillStyle = 'rgba(120,200,255,0.85)';
        c.beginPath(); c.moveTo(X + 0.62 * r, Y - 0.5 * r); c.quadraticCurveTo(X + 0.72 * r, Y - 0.3 * r, X + 0.62 * r, Y - 0.25 * r);
        c.quadraticCurveTo(X + 0.52 * r, Y - 0.3 * r, X + 0.62 * r, Y - 0.5 * r); c.fill();
      }
      c.restore();
    }

    /* ---------- desenhos dos objetos ---------- */
    function brilho(X, Y, r, cor, a, alcance) {
      const g = c.createRadialGradient(X, Y, r * 0.6, X, Y, r * (alcance || 1.9));
      g.addColorStop(0, rgba(cor, a)); g.addColorStop(1, rgba(cor, 0));
      c.fillStyle = g; c.beginPath(); c.arc(X, Y, r * (alcance || 1.9), 0, TAU); c.fill();
    }
    function circulo(X, Y, r) { c.beginPath(); c.arc(X, Y, Math.max(0.3, r), 0, TAU); }
    function sombraLua(X, Y, r, a) {
      c.save(); circulo(X, Y, r); c.clip();
      c.fillStyle = 'rgba(10,10,40,' + a + ')';
      c.beginPath(); c.arc(X + r * 0.42, Y + r * 0.42, r * 1.25, 0, TAU); c.arc(X - r * 0.15, Y - r * 0.15, r * 1.2, 0, TAU, true); c.fill('evenodd');
      c.restore();
    }
    function borda(X, Y, r, cor, lw) { c.strokeStyle = cor; c.lineWidth = clamp(lw, 1, 7 * S); circulo(X, Y, r); c.stroke(); }
    function manchas(o, X, Y, r, cor, n, tam) {
      const R = rng(o.sem + 'm');
      c.save(); circulo(X, Y, r); c.clip(); c.fillStyle = cor;
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, d = Math.sqrt(R()) * r * 0.85, rr = r * tam * (0.4 + R());
        c.beginPath(); c.ellipse(X + Math.cos(a) * d, Y + Math.sin(a) * d, rr, rr * (0.6 + 0.4 * R()), R() * 3, 0, TAU); c.fill();
      }
      c.restore();
    }
    function blob(X, Y, r, R, pontos, amp) {
      const ps = Array.from({ length: pontos }, (_, i) => { const a = i / pontos * TAU; const rr = r * (1 - amp + amp * 2 * R()); return [X + Math.cos(a) * rr, Y + Math.sin(a) * rr]; });
      c.beginPath();
      for (let i = 0; i < pontos; i++) {
        const p0 = ps[i], p1 = ps[(i + 1) % pontos], mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
        if (i === 0) { const pl = ps[pontos - 1]; c.moveTo((pl[0] + p0[0]) / 2, (pl[1] + p0[1]) / 2); }
        c.quadraticCurveTo(p0[0], p0[1], mx, my);
      }
      c.closePath();
    }

    function desenharRedondo(o, X, Y, r, t, ex) {
      const tipo = o.tipo;
      if (tipo === 'terra') {
        brilho(X, Y, r, '#5FB4FF', 0.35, 1.25);
        c.fillStyle = '#2E86E6'; circulo(X, Y, r); c.fill();
        const R = rng(o.sem + 'c');
        c.save(); circulo(X, Y, r); c.clip();
        c.fillStyle = '#46B85A';
        for (let i = 0; i < 6; i++) { const a = R() * TAU, d = r * (0.2 + 0.6 * R()); blob(X + Math.cos(a) * d, Y + Math.sin(a) * d, r * (0.22 + 0.2 * R()), R, 9, 0.35); c.fill(); }
        c.fillStyle = '#F4FBFF'; c.beginPath(); c.ellipse(X, Y - r * 0.98, r * 0.55, r * 0.16, 0, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(X, Y + r * 0.98, r * 0.6, r * 0.17, 0, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineCap = 'round'; c.lineWidth = Math.max(1, r * 0.05);
        for (let i = 0; i < 4; i++) { const yy = Y + (R() - 0.5) * r * 1.4, xx = X + (R() - 0.5) * r; c.beginPath(); c.moveTo(xx - r * 0.25, yy); c.lineTo(xx + r * 0.2, yy); c.stroke(); }
        c.restore();
        sombraLua(X, Y, r, 0.22);
        borda(X, Y, r, '#174A93', r * 0.045);
      } else if (tipo === 'lua' || tipo === 'pedra_r') {
        brilho(X, Y, r, '#DDE2F0', 0.22, 1.3);
        c.fillStyle = hex(o.cor, '#C9CCD8'); circulo(X, Y, r); c.fill();
        const R = rng(o.sem + 'cr');
        c.save(); circulo(X, Y, r); c.clip();
        for (let i = 0; i < 9; i++) {
          const a = R() * TAU, d = Math.sqrt(R()) * r * 0.85, rr = r * (0.06 + 0.12 * R());
          c.fillStyle = tom(hex(o.cor, '#C9CCD8'), -0.2); circulo(X + Math.cos(a) * d, Y + Math.sin(a) * d, rr); c.fill();
          c.fillStyle = tom(hex(o.cor, '#C9CCD8'), 0.25); circulo(X + Math.cos(a) * d - rr * 0.15, Y + Math.sin(a) * d - rr * 0.15, rr * 0.7); c.fill();
          c.fillStyle = tom(hex(o.cor, '#C9CCD8'), -0.12); circulo(X + Math.cos(a) * d + rr * 0.1, Y + Math.sin(a) * d + rr * 0.1, rr * 0.62); c.fill();
        }
        c.restore();
        sombraLua(X, Y, r, 0.28);
        borda(X, Y, r, tom(hex(o.cor, '#C9CCD8'), -0.45), r * 0.04);
      } else if (tipo === 'planeta' || tipo === 'gasoso' || tipo === 'aneis') {
        const base = hex(o.cor, tipo === 'planeta' ? '#C8693A' : '#D9A066');
        if (tipo === 'aneis') desenharAnel(X, Y, r, base, true);
        brilho(X, Y, r, base, 0.25, 1.22);
        c.fillStyle = base; circulo(X, Y, r); c.fill();
        if (tipo === 'planeta') manchas(o, X, Y, r, tom(base, -0.22), 8, 0.14);
        else {
          const R = rng(o.sem + 'b');
          c.save(); circulo(X, Y, r); c.clip();
          let yy = Y - r;
          while (yy < Y + r) { const hh = r * (0.08 + 0.16 * R()); c.fillStyle = tom(base, (R() - 0.5) * 0.5); c.fillRect(X - r, yy, 2 * r, hh); yy += hh; }
          if (tipo === 'gasoso') { c.fillStyle = tom(base, -0.35); c.beginPath(); c.ellipse(X + r * 0.3, Y + r * 0.3, r * 0.2, r * 0.11, 0, 0, TAU); c.fill(); }
          c.restore();
        }
        sombraLua(X, Y, r, 0.25);
        borda(X, Y, r, tom(base, -0.5), r * 0.04);
        if (tipo === 'aneis') desenharAnel(X, Y, r, base, false);
      } else if (tipo === 'estrela') {
        const base = hex(o.cor, '#FFC23C');
        const quente = tom(base, 0.55), escuro = tom(base, -0.35);
        brilho(X, Y, r, base, 0.55, 1.6);
        brilho(X, Y, r, base, 0.25, 2.4);
        /* coroa: dentes suaves que pulsam */
        const R = rng(o.sem + 'co');
        c.fillStyle = tom(base, -0.12);
        c.beginPath();
        const nd = 36;
        for (let i = 0; i <= nd; i++) { const a = i / nd * TAU; const rr = r * (1.04 + 0.035 * Math.sin(a * 7 + t * 2.5 + R() * 0.2)); if (i) c.lineTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr); else c.moveTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr); }
        c.fill();
        const g = c.createRadialGradient(X - r * 0.25, Y - r * 0.3, r * 0.1, X, Y, r);
        g.addColorStop(0, quente); g.addColorStop(0.7, base); g.addColorStop(1, escuro);
        c.fillStyle = g; circulo(X, Y, r); c.fill();
        manchas(o, X, Y, r, rgba(tom(base, -0.45), 0.16), 10, 0.1);
        borda(X, Y, r, tom(base, -0.4), r * 0.025);
      } else if (tipo === 'buraco_negro') {
        brilho(X, Y, r, '#FF8A2A', 0.5, 2.3);
        c.save();
        c.translate(X, Y); c.rotate(-0.18);
        /* disco: metade de tras */
        c.lineCap = 'butt'; c.lineWidth = r * 0.22; c.strokeStyle = 'rgba(255,170,70,0.9)';
        c.beginPath(); c.ellipse(0, 0, r * 1.9, r * 0.36, 0, Math.PI, TAU); c.stroke();
        c.restore();
        const g = c.createRadialGradient(X, Y, r * 0.9, X, Y, r * 1.45);
        g.addColorStop(0, '#FFF4D6'); g.addColorStop(0.35, '#FFB040'); g.addColorStop(1, 'rgba(255,120,30,0)');
        c.fillStyle = g; circulo(X, Y, r * 1.45); c.fill();
        c.fillStyle = '#000000'; circulo(X, Y, r); c.fill();
        c.save(); c.translate(X, Y); c.rotate(-0.18);
        c.lineCap = 'butt'; c.lineWidth = r * 0.24; const gd = c.createLinearGradient(-r * 2, 0, r * 2, 0);
        gd.addColorStop(0, 'rgba(255,150,60,0.2)'); gd.addColorStop(0.5, '#FFF0C8'); gd.addColorStop(1, 'rgba(255,150,60,0.2)');
        c.strokeStyle = gd; c.beginPath(); c.ellipse(0, 0, r * 1.9, r * 0.36, 0, 0, Math.PI); c.stroke();
        c.restore();
      } else if (tipo === 'nebulosa' && /ring nebula|nebulosa (del|do) (anillo|anel)|\bM ?57\b/i.test(String(o.nome || ''))) {   /* 01/01: a Nebulosa do Anel saia como mancha igual as outras; e' um anel oval com uma estrela no centro */
        brilho(X, Y, r, '#E8553A', 0.3, 1.35);
        c.save(); c.translate(X, Y); c.rotate(-0.5); c.scale(1, 0.8);
        const ga = c.createRadialGradient(0, 0, 0, 0, 0, r);
        ga.addColorStop(0, 'rgba(70,150,215,0.5)'); ga.addColorStop(0.42, 'rgba(95,205,215,0.6)'); ga.addColorStop(0.58, 'rgba(165,232,170,0.95)');
        ga.addColorStop(0.7, 'rgba(255,214,92,1)'); ga.addColorStop(0.84, 'rgba(240,112,52,0.98)'); ga.addColorStop(0.94, 'rgba(198,44,62,0.85)'); ga.addColorStop(1, 'rgba(198,44,62,0)');
        c.fillStyle = ga; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
        c.restore();
        c.fillStyle = '#FFFFFF'; circulo(X, Y, Math.max(1, r * 0.035)); c.fill();
      } else if (tipo === 'nebulosa') {
        const base = hex(o.cor, '#E2479E');
        const R = rng(o.sem + 'n');
        const rot = t * 0.04;
        brilho(X, Y, r, base, 0.35, 1.5);
        c.save(); c.translate(X, Y); c.rotate(rot); c.translate(-X, -Y);
        c.fillStyle = tom(base, -0.25); blob(X, Y, r * 1.0, R, 11, 0.16); c.fill();
        c.strokeStyle = tom(base, -0.55); c.lineWidth = Math.max(1, r * 0.025); c.stroke();
        c.fillStyle = base; blob(X + r * 0.05, Y - r * 0.04, r * 0.8, R, 10, 0.22); c.fill();
        c.fillStyle = tom(base, 0.3); blob(X - r * 0.08, Y + r * 0.05, r * 0.55, R, 9, 0.25); c.fill();
        c.fillStyle = '#8FD8FF'; blob(X + r * 0.25, Y - r * 0.3, r * 0.22, R, 8, 0.3); c.fill();
        const g = c.createRadialGradient(X, Y, 0, X, Y, r * 0.38);
        g.addColorStop(0, 'rgba(220,250,255,0.95)'); g.addColorStop(1, 'rgba(180,230,255,0)');
        c.fillStyle = g; circulo(X, Y, r * 0.38); c.fill();
        c.restore();
        c.fillStyle = '#FFFFFF';
        for (let i = 0; i < 7; i++) { const a = R() * TAU, d = R() * r * 0.6; circulo(X + Math.cos(a) * d, Y + Math.sin(a) * d, Math.max(0.6, r * 0.012)); c.fill(); }
      } else if (tipo === 'galaxia') {
        const base = hex(o.cor, '#7DB8FF');
        brilho(X, Y, r, base, 0.3, 1.25);
        c.fillStyle = rgba('#1B2A6B', 0.55); circulo(X, Y, r); c.fill();
        c.save(); c.translate(X, Y); c.rotate(-t * 0.25);
        c.lineCap = 'round';
        for (let braco = 0; braco < 2; braco++) {
          for (const [lw, cor, a] of [[0.2, base, 0.35], [0.08, tom(base, 0.55), 0.9]]) {
            c.strokeStyle = rgba(cor, a); c.lineWidth = Math.max(1, r * lw);
            c.beginPath();
            for (let s = 0; s <= 60; s++) { const th = s / 60 * 3.4 * Math.PI; const rr = r * 0.12 * Math.exp(0.2 * th); if (rr > r * 0.98) break; const ang = th + braco * Math.PI; const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr; if (s) c.lineTo(px, py); else c.moveTo(px, py); }
            c.stroke();
          }
        }
        c.restore();
        const g = c.createRadialGradient(X, Y, 0, X, Y, r * 0.3);
        g.addColorStop(0, '#FFF6D0'); g.addColorStop(0.5, 'rgba(255,200,90,0.8)'); g.addColorStop(1, 'rgba(255,180,60,0)');
        c.fillStyle = g; circulo(X, Y, r * 0.3); c.fill();
      } else if (tipo === 'arco') {   /* 28/12: o Giant Arc saia como esfera; e' uma faixa curva de galaxias, com a ponta a ponta = tamanho */
        const R = rng(o.sem + 'arc'), a0 = 0.02 * Math.PI, a1 = 0.98 * Math.PI, esp = (u) => 0.03 + 0.1 * Math.sin(Math.PI * u);
        const pt = (u, d) => { const a = a0 + (a1 - a0) * u, k = r * (0.93 + d * esp(u)); return [X + Math.cos(a) * k, Y + Math.sin(a) * k]; };
        c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
        for (const [lw, cor, al] of [[0.3, '#F7931E', 0.1], [0.2, '#F7931E', 0.14], [0.1, '#FFC46B', 0.2]]) { c.strokeStyle = rgba(cor, al); c.lineWidth = r * lw; c.beginPath(); c.arc(X, Y, r * 0.93, a0, a1); c.stroke(); }
        const nos = Array.from({ length: 120 }, (_, i) => pt((i + R()) / 120, R() * 2 - 1));
        c.strokeStyle = rgba('#B7A6FF', 0.55); c.lineWidth = Math.max(0.6, r * 0.006); c.beginPath();
        nos.forEach((p, i) => { for (const k of [1, 2, 4]) { const q = nos[i + k]; if (q) { c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); } } });
        c.stroke();
        nos.forEach((p, i) => { c.fillStyle = i % 4 ? '#F3ECFF' : '#FFD58A'; circulo(p[0], p[1], Math.max(0.8, r * (0.009 + 0.012 * R()))); c.fill(); });
        c.restore();
      } else if (tipo === 'aglomerado' || tipo === 'universo') {
        const uni = tipo === 'universo';
        const R = rng(o.sem + 'w');
        if (uni) brilho(X, Y, r, '#F7931E', 0.3, 1.14);
        c.fillStyle = uni ? 'rgba(30,18,90,0.96)' : 'rgba(20,16,60,0.75)'; circulo(X, Y, r); c.fill();
        const nos = Array.from({ length: uni ? 90 : 30 }, () => { const a = R() * TAU, d = Math.sqrt(R()) * r * 0.92; return [X + Math.cos(a) * d, Y + Math.sin(a) * d]; });
        c.strokeStyle = rgba(uni ? '#9C8CFF' : hex(o.cor, '#B7A6FF'), 0.5); c.lineWidth = Math.max(0.6, r * 0.007);
        c.beginPath();
        nos.forEach((p, i) => {
          const viz = nos.map((q, k) => [k, (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2]).filter(v => v[0] !== i).sort((a, b) => a[1] - b[1]).slice(0, 3);
          for (const [k] of viz) { c.moveTo(p[0], p[1]); c.lineTo(nos[k][0], nos[k][1]); }
        });
        /* raios ao centro so' com o aglomerado inteiro na tela (r2: gigante, viravam riscos soltos) */
        if (!uni && r < 0.6 * H) nos.forEach(p => { c.moveTo(X, Y); c.lineTo(p[0], p[1]); });
        c.stroke();
        c.fillStyle = '#EDE6FF';
        nos.forEach(p => { circulo(p[0], p[1], Math.max(0.7, r * 0.012)); c.fill(); });
        if (uni) {
          /* borda do universo: brilho laranja macio + tracejado fino (espessura limitada: nada de faixas gigantes no zoom) */
          c.save(); c.setLineDash([10 * S, 7 * S]); c.lineDashOffset = -t * 12 * S;
          borda(X, Y, r * 0.985, '#F7A13A', Math.min(r * 0.012, 4 * S)); c.restore();
        } else borda(X, Y, r, OURO, r * 0.012);
      } else if (tipo === 'sistema') {
        c.fillStyle = 'rgba(25,40,110,0.65)'; circulo(X, Y, r); c.fill();
        const R = rng(o.sem + 's');
        c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = Math.max(0.6, r * 0.006);
        for (let i = 1; i <= 8; i++) { const rr = r * (0.06 + 0.11 * i) * 0.95; circulo(X, Y, rr); c.stroke(); const a = R() * TAU + t * 0.3 / i; c.fillStyle = '#FFFFFF'; circulo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr, Math.max(1, r * 0.015)); c.fill(); }
        brilho(X, Y, r * 0.04, '#FFC23C', 0.9, 3); c.fillStyle = '#FFD86B'; circulo(X, Y, Math.max(1.2, r * 0.03)); c.fill();
        c.save(); c.setLineDash([r * 0.06, r * 0.04]); borda(X, Y, r, CIANO, r * 0.012); c.restore();
      } else {
        const base = hex(o.cor, '#9AA6C8');
        brilho(X, Y, r, base, 0.25, 1.25);
        c.fillStyle = base; circulo(X, Y, r); c.fill();
        sombraLua(X, Y, r, 0.22); borda(X, Y, r, tom(base, -0.45), r * 0.04);
      }
      if (o.mascote) carinha(X, Y + r * 0.08, r * 0.62, ex, t);
    }
    function desenharAnel(X, Y, r, base, tras) {
      c.save(); c.translate(X, Y); c.rotate(-0.22);
      c.strokeStyle = rgba(tom(base, 0.35), 0.85);
      c.lineWidth = r * 0.22;
      c.beginPath(); c.ellipse(0, 0, r * 1.75, r * 0.42, 0, tras ? Math.PI : 0, tras ? TAU : Math.PI); c.stroke();
      c.restore();
    }

    /* 23/12: desenhos proprios. Coordenadas: x de -0,5 a 0,5 da largura, y de 0 (chao) a 1 (topo). */
    function desenharProprio(o, X, Yb, w, h, t) {
      const px = (x) => X + x * w, py = (y) => Yb - y * h, m = Math.min(w, h);
      const lw = (k) => { c.lineWidth = Math.max(1, m * (k || 0.022)); };
      const pol = (pts, cor, linha) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(px(x), py(y)) : c.moveTo(px(x), py(y)))); c.closePath(); c.fillStyle = cor; c.fill(); if (linha) { c.strokeStyle = linha; c.stroke(); } };
      const eli = (x, y, rx, ry, cor, linha, g) => { c.beginPath(); c.ellipse(px(x), py(y), rx * w, ry * h, g || 0, 0, TAU); c.fillStyle = cor; c.fill(); if (linha) { c.strokeStyle = linha; c.stroke(); } };
      const cx = (x0, y0, x1, y1, r, cor, linha) => { U.rr(c, px(x0), py(y1), (x1 - x0) * w, (y1 - y0) * h, r * m); c.fillStyle = cor; c.fill(); if (linha) { c.strokeStyle = linha; c.stroke(); } };
      const lin = (pts, cor, k) => { lw(k); c.strokeStyle = cor; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(px(x), py(y)) : c.moveTo(px(x), py(y)))); c.stroke(); };
      lw();
      switch (o.tipo) {
        case 'abelha': {
          const L = '#3A2608', bate = Math.sin(t * 38) * 0.05;
          for (const x of [-0.12, 0.02, 0.15]) lin([[x, 0.3], [x + 0.03, 0.12], [x - 0.02, 0]], L, 0.03);
          lw(); pol([[-0.42, 0.42], [-0.5, 0.38], [-0.42, 0.34]], L);
          eli(-0.14, 0.42, 0.3, 0.25, '#F6B81C', L);
          c.save(); c.beginPath(); c.ellipse(px(-0.14), py(0.42), 0.3 * w, 0.25 * h, 0, 0, TAU); c.clip();
          c.fillStyle = L; for (const x of [-0.36, -0.23, -0.1]) c.fillRect(px(x), py(0.7), 0.06 * w, 0.56 * h); c.restore();
          eli(0.14, 0.45, 0.15, 0.22, '#D9921A', L); eli(0.34, 0.45, 0.13, 0.19, '#3A2608', L); eli(0.39, 0.5, 0.045, 0.07, '#FFF'); eli(0.4, 0.5, 0.022, 0.04, '#111');
          lin([[0.36, 0.62], [0.4, 0.78], [0.47, 0.8]], L, 0.025); lin([[0.31, 0.63], [0.32, 0.8], [0.38, 0.86]], L, 0.025); lw();
          eli(-0.08, 0.78 + bate, 0.2, 0.17, 'rgba(226,240,255,0.88)', '#8FA6C4', 0.5); eli(0.08, 0.8 - bate, 0.16, 0.16, 'rgba(226,240,255,0.88)', '#8FA6C4', -0.35); break; }
        case 'tijolo': {
          const b = '#B5482E', L = '#5E2012'; pol([[-0.5, 0], [0.34, 0], [0.34, 0.68], [-0.5, 0.68]], b, L); pol([[-0.5, 0.68], [-0.34, 1], [0.5, 1], [0.34, 0.68]], '#D0674A', L); pol([[0.34, 0], [0.5, 0.32], [0.5, 1], [0.34, 0.68]], '#8C3420', L);
          for (const x of [-0.2, 0.0, 0.2]) eli(x, 0.84, 0.055, 0.075, '#6E2616', L);
          c.fillStyle = 'rgba(90,30,16,0.35)'; for (const [x, y] of [[-0.4, 0.2], [-0.22, 0.5], [0.05, 0.15], [0.2, 0.45], [-0.05, 0.4]]) c.fillRect(px(x), py(y), 0.03 * w, 0.03 * h); break; }
        case 'girafa': {
          const b = '#F0BE5A', L = '#7A4A18', q = '#A9682A';
          for (const [x, k] of [[-0.3, 0.88], [0.1, 0.88], [-0.22, 1], [0.18, 1]]) { cx(x - 0.04, 0, x + 0.04, 0.42, 0.03, k < 1 ? '#D9A545' : b, L); cx(x - 0.045, 0, x + 0.045, 0.025, 0.01, '#4A2E12'); }
          lin([[-0.38, 0.5], [-0.46, 0.34]], L, 0.03); lw();
          pol([[0.05, 0.42], [0.24, 0.42], [0.4, 0.88], [0.28, 0.9]], b, L); cx(-0.38, 0.38, 0.24, 0.56, 0.16, b, L);
          pol([[0.24, 0.94], [0.36, 0.955], [0.5, 0.9], [0.49, 0.865], [0.3, 0.855]], b, L); pol([[0.25, 0.93], [0.14, 0.95], [0.23, 0.905]], b, L);
          for (const x of [0.28, 0.33]) { lin([[x, 0.94], [x, 0.98]], L, 0.03); eli(x, 0.985, 0.03, 0.012, L); } lw();
          eli(0.35, 0.92, 0.022, 0.011, '#1B1208');
          for (const [x, y, r] of [[-0.28, 0.5, 0.06], [-0.13, 0.46, 0.07], [0.02, 0.51, 0.06], [-0.2, 0.42, 0.045], [0.12, 0.45, 0.05], [0.17, 0.56, 0.045], [0.2, 0.64, 0.04], [0.25, 0.71, 0.038], [0.27, 0.78, 0.034], [0.31, 0.84, 0.028]]) eli(x, y, r, r * 0.5, q); break; }
        case 'hidrante': {
          const b = '#D8322C', L = '#6E120F', e = '#A82420';
          cx(-0.42, 0, 0.42, 0.07, 0.05, e, L); cx(-0.28, 0.07, 0.28, 0.72, 0.06, b, L); cx(-0.48, 0.44, 0.48, 0.58, 0.05, e, L); cx(-0.5, 0.41, -0.4, 0.61, 0.03, b, L); cx(0.4, 0.41, 0.5, 0.61, 0.03, b, L);
          cx(-0.35, 0.7, 0.35, 0.77, 0.04, e, L); c.beginPath(); c.ellipse(px(0), py(0.77), 0.28 * w, 0.15 * h, 0, Math.PI, TAU); c.closePath(); c.fillStyle = b; c.fill(); c.stroke(); cx(-0.07, 0.9, 0.07, 1, 0.03, e, L);
          eli(0, 0.45, 0.17, 0.09, '#E8E2D2', L); eli(0, 0.45, 0.07, 0.038, e, L); c.fillStyle = 'rgba(255,255,255,0.28)'; c.fillRect(px(-0.21), py(0.7), 0.05 * w, 0.2 * h); break; }
        case 'liberdade': {
          const v = '#7FB8A0', L = '#2F6A58', e = '#5E9A83', p = '#CDBE9C', lp = '#7A6C4C';
          pol([[-0.5, 0], [0.5, 0], [0.42, 0.1], [-0.42, 0.1]], p, lp); pol([[-0.34, 0.1], [0.34, 0.1], [0.26, 0.46], [-0.26, 0.46]], p, lp); cx(-0.32, 0.45, 0.32, 0.49, 0.01, '#E0D3B4', lp);
          pol([[-0.24, 0.49], [0.24, 0.49], [0.16, 0.76], [0.1, 0.8], [-0.1, 0.8], [-0.17, 0.76]], v, L);
          for (const x of [-0.12, -0.02, 0.09]) lin([[x, 0.5], [x * 0.7, 0.72]], e, 0.03); lw();
          pol([[0.1, 0.79], [0.19, 0.77], [0.33, 0.93], [0.26, 0.94]], v, L); cx(0.25, 0.93, 0.35, 0.955, 0.02, e, L); pol([[0.25, 0.955], [0.35, 0.955], [0.3, 1]], '#FFC53D', '#B57B12');
          pol([[-0.22, 0.6], [-0.06, 0.63], [-0.1, 0.72], [-0.26, 0.69]], e, L); eli(0, 0.835, 0.085, 0.034, v, L);
          for (const g of [-0.13, -0.08, -0.03, 0.03, 0.08, 0.13]) pol([[g * 0.55 - 0.012, 0.86], [g * 0.55 + 0.012, 0.86], [g * 1.35, 0.905]], v, L); cx(-0.085, 0.85, 0.085, 0.866, 0.01, e, L);
          eli(-0.032, 0.838, 0.01, 0.004, L); eli(0.032, 0.838, 0.01, 0.004, L); break; }
        case 'xicara': {
          const L = '#5A6478'; lw(0.09); c.strokeStyle = '#E9EDF5'; c.beginPath(); c.ellipse(px(0.29), py(0.43), 0.17 * w, 0.24 * h, 0, -1.6, 1.6); c.stroke(); lw(0.018); c.strokeStyle = L; c.beginPath(); c.ellipse(px(0.29), py(0.43), 0.215 * w, 0.29 * h, 0, -1.5, 1.5); c.stroke(); lw();
          pol([[-0.46, 0.8], [0.3, 0.8], [0.27, 0.12], [0.2, 0], [-0.36, 0], [-0.43, 0.12]], '#F4F6FB', L); eli(-0.08, 0.8, 0.38, 0.1, '#FFFFFF', L); eli(-0.08, 0.79, 0.33, 0.075, '#5B3218');
          c.fillStyle = 'rgba(90,100,125,0.16)'; c.beginPath(); c.moveTo(px(0.05), py(0.7)); c.lineTo(px(0.29), py(0.75)); c.lineTo(px(0.26), py(0.12)); c.lineTo(px(0.19), py(0.01)); c.lineTo(px(0.02), py(0.01)); c.closePath(); c.fill();
          lw(0.03); c.strokeStyle = 'rgba(255,255,255,0.75)'; for (const x of [-0.2, 0.02]) { c.beginPath(); c.moveTo(px(x), py(0.9)); c.quadraticCurveTo(px(x + 0.06 + 0.02 * Math.sin(t * 3)), py(1), px(x), py(1.1)); c.quadraticCurveTo(px(x - 0.06), py(1.2), px(x), py(1.3)); c.stroke(); } break; }
        case 'baleia': {
          const b = '#4E7FA8', L = '#234561';
          c.beginPath(); c.moveTo(px(0.5), py(0.42)); c.bezierCurveTo(px(0.48), py(0.95), px(0.15), py(1), px(-0.05), py(0.86)); c.bezierCurveTo(px(-0.22), py(0.74), px(-0.33), py(0.62), px(-0.4), py(0.66));
          c.bezierCurveTo(px(-0.42), py(0.9), px(-0.47), py(1), px(-0.5), py(0.98)); c.bezierCurveTo(px(-0.5), py(0.75), px(-0.48), py(0.6), px(-0.44), py(0.54)); c.bezierCurveTo(px(-0.3), py(0.2), px(-0.05), py(0), px(0.2), py(0.02)); c.bezierCurveTo(px(0.4), py(0.04), px(0.5), py(0.18), px(0.5), py(0.42)); c.closePath();
          c.fillStyle = b; c.fill(); c.strokeStyle = L; c.stroke(); c.save(); c.clip(); eli(0.2, 0.02, 0.36, 0.3, '#C9DCE8'); for (let k = 0; k < 6; k++) lin([[0.46 - k * 0.055, 0.3], [0.4 - k * 0.07, 0]], '#8FB0C6', 0.02); c.restore(); lw();
          pol([[0.18, 0.28], [0.06, 0.0], [0.0, 0.03], [0.1, 0.32]], '#3F6C92', L); eli(0.36, 0.46, 0.014, 0.045, '#0D1B26'); eli(0.364, 0.475, 0.005, 0.015, '#FFF'); lin([[0.49, 0.36], [0.3, 0.33]], L, 0.03); break; }
        case 'mao': {
          const b = '#E9B48A', L = '#8A5A3A'; cx(-0.26, 0, 0.22, 0.14, 0.05, '#2CB5A0', '#17695D');
          c.save(); c.translate(px(0.24), py(0.36)); c.rotate(0.6); U.rr(c, -0.08 * w, -0.34 * h, 0.16 * w, 0.36 * h, 0.08 * w); c.fillStyle = b; c.fill(); c.strokeStyle = L; c.stroke(); c.restore();
          for (const [x, y] of [[-0.3, 0.84], [-0.14, 0.96], [0.02, 1], [0.18, 0.93]]) cx(x - 0.075, 0.42, x + 0.075, y, 0.075, b, L);
          cx(-0.385, 0.12, 0.27, 0.56, 0.14, b, L); cx(-0.36, 0.44, 0.245, 0.6, 0.02, b); lin([[-0.24, 0.42], [0.02, 0.36], [0.16, 0.42]], '#C98D62', 0.022); lin([[-0.26, 0.32], [-0.02, 0.28]], '#C98D62', 0.022); break; }
        case 'boliche': { const L = '#120C2A'; eli(0, 0.5, 0.5, 0.5, '#3B2A86', L); eli(-0.18, 0.72, 0.14, 0.09, 'rgba(255,255,255,0.35)', null, -0.6); eli(0.08, 0.72, 0.045, 0.05, L); eli(0.22, 0.68, 0.045, 0.05, L); eli(0.14, 0.56, 0.052, 0.058, L); break; }
        case 'balon': {   /* 24/12: a bola de futebol saia como esfera cinza com carinha */
          const L = '#1B1D26', pent = (x, y, r, g) => pol([0, 1, 2, 3, 4].map((k) => [x + r * Math.sin(g + k * TAU / 5), y + r * Math.cos(g + k * TAU / 5)]), L);
          eli(0, 0.5, 0.5, 0.5, '#F7F8FB', L); c.save(); c.beginPath(); c.ellipse(px(0), py(0.5), 0.5 * w, 0.5 * h, 0, 0, TAU); c.clip();
          pent(0, 0.5, 0.16, 0);
          for (let k = 0; k < 5; k++) { const a = k * TAU / 5, m1 = a + TAU / 10, q = (r, g) => [r * Math.sin(g), 0.5 + r * Math.cos(g)];
            lin([q(0.16, a), q(0.3, a)], L, 0.02); lin([q(0.3, a), q(0.36, m1), q(0.3, a + TAU / 5)], L, 0.02); lin([q(0.36, m1), q(0.5, m1)], L, 0.02); pent(...q(0.44, a), 0.13, a + Math.PI); }
          eli(0.3, 0.2, 0.42, 0.36, 'rgba(20,30,60,0.10)'); c.restore(); lw(); eli(0, 0.5, 0.5, 0.5, 'rgba(0,0,0,0)', L); break; }
        case 'tenis': {   /* 31/12: a pelota de tenis do titulo saia como bola cinza com carinha */
          const L = '#5F6B12', arco = (s) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((k) => { const a = -1.15 + k * 2.3 / 12; return [s * (-0.72 + 0.46 * Math.cos(a)), 0.5 + 0.46 * Math.sin(a)]; });
          eli(0, 0.5, 0.5, 0.5, '#CFE234', L); c.save(); c.beginPath(); c.ellipse(px(0), py(0.5), 0.5 * w, 0.5 * h, 0, 0, TAU); c.clip();
          eli(0.12, 0.3, 0.46, 0.34, 'rgba(90,110,10,0.16)'); for (const s of [-1, 1]) { lin(arco(s), '#A9B92A', 0.075); lin(arco(s), '#FFFFFF', 0.05); }
          eli(-0.08, 0.8, 0.15, 0.07, 'rgba(255,255,255,0.4)', null, -0.3); c.restore(); lw(); eli(0, 0.5, 0.5, 0.5, 'rgba(0,0,0,0)', L); break; }
        case 'moneda': {   /* 26/12: a moeda saia como bola cinza com carinha */
          const L = '#6E4E0E';
          eli(0, 0.5, 0.5, 0.5, '#D9A92B', L); eli(0, 0.5, 0.43, 0.43, '#C7CCD4', '#8A6A1A');
          for (let k = 0; k < 40; k++) { const a = k * TAU / 40; lin([[0.455 * Math.sin(a), 0.5 + 0.455 * Math.cos(a)], [0.49 * Math.sin(a), 0.5 + 0.49 * Math.cos(a)]], '#9A7418', 0.008); }
          eli(0, 0.5, 0.36, 0.36, 'rgba(0,0,0,0)', '#9AA1AC');
          pol([[-0.13, 0.66], [0.02, 0.76], [0.07, 0.76], [0.07, 0.32], [0.16, 0.32], [0.16, 0.25], [-0.14, 0.25], [-0.14, 0.32], [-0.05, 0.32], [-0.05, 0.62], [-0.11, 0.58]], '#7D8694', '#59616E');
          eli(-0.24, 0.76, 0.13, 0.05, 'rgba(255,255,255,0.45)', null, -0.7); lw(); break; }
        case 'cachoeira': {   /* 24/12: o Salto Angel saia como montanha com neve */
          const L = '#3E3326', b = '#8A7458', e = '#6E5B43', v = '#4E8A45';
          pol([[-0.5, 0], [-0.46, 0.86], [-0.38, 0.95], [-0.2, 0.94], [-0.1, 0.97], [0.12, 0.96], [0.24, 0.93], [0.4, 0.95], [0.47, 0.84], [0.5, 0]], b, L);
          for (const [x, y0, y1] of [[-0.36, 0.2, 0.84], [-0.24, 0.1, 0.7], [0.2, 0.16, 0.86], [0.33, 0.1, 0.74], [0.42, 0.3, 0.8]]) lin([[x, y0], [x + 0.015, (y0 + y1) / 2], [x - 0.01, y1]], e, 0.02);
          lw(); pol([[-0.46, 0.86], [-0.38, 0.95], [-0.2, 0.94], [-0.1, 0.97], [0.12, 0.96], [0.24, 0.93], [0.4, 0.95], [0.47, 0.84], [0.36, 0.89], [0.2, 0.87], [0.05, 0.91], [-0.12, 0.9], [-0.28, 0.88]], v, L);
          pol([[-0.05, 0.95], [0.05, 0.95], [0.065, 0.5], [0.1, 0.05], [-0.1, 0.05], [-0.06, 0.5]], '#DCEFFF');
          for (let k = 0; k < 7; k++) { const y = 0.92 - ((t * 0.5 + k / 7) % 1) * 0.84, x = -0.035 + (k % 3) * 0.032; lin([[x, y], [x, Math.max(0.05, y - 0.07)]], '#FFFFFF', 0.014); }
          for (const [x, r] of [[-0.12, 0.07], [0, 0.09], [0.12, 0.07]]) eli(x, 0.05, r, 0.045 + 0.006 * Math.sin(t * 5 + x * 20), 'rgba(255,255,255,0.85)');
          for (const x of [-0.44, -0.34, -0.25, 0.24, 0.33, 0.43]) eli(x, 0.03, 0.065, 0.045, v, '#2E5A2A'); break; }
        case 'porta': { const b = '#A9683A', L = '#4E2C14'; cx(-0.5, 0, 0.5, 1, 0.02, '#F2EADB', L); cx(-0.42, 0, 0.42, 0.96, 0.01, b, L); for (const [y0, y1] of [[0.08, 0.42], [0.52, 0.88]]) for (const [x0, x1] of [[-0.33, -0.04], [0.04, 0.33]]) cx(x0, y0, x1, y1, 0.02, '#8E5329', L); eli(0.34, 0.47, 0.045, 0.02, '#F2C53D', L); break; }
        case 'eiffel': {
          const b = '#8A6240', L = '#4B3019', lar = (y) => 0.5 * Math.pow(1 - y, 2.1) + 0.012, N = 22;
          for (const k of [-1, 1]) { const f = [], d = []; for (let i = 0; i <= N; i++) { const y = i / N * 0.93; f.push([k * lar(y), y]); d.unshift([k * Math.max(0, lar(y) - 0.15 * (1 - y) - 0.004), y]); } pol(f.concat(d), b, L); }
          for (let i = 1; i < N; i++) { const y = i / N * 0.93, y2 = (i + 1) / N * 0.93; if (y > 0.36) { lin([[-lar(y), y], [lar(y2), y2]], L, 0.008); lin([[lar(y), y], [-lar(y2), y2]], L, 0.008); } } lw();
          for (const y of [0.2, 0.4, 0.88]) cx(-lar(y) - 0.03, y - 0.012, lar(y) + 0.03, y + 0.012, 0.004, b, L);
          lw(0.03); c.strokeStyle = b; c.beginPath(); c.ellipse(px(0), py(0.03), 0.3 * w, 0.13 * h, 0, Math.PI, TAU); c.stroke(); lw(); cx(-0.014, 0.92, 0.014, 1, 0.002, L); break; }
        /* 25/12: monumentos e torres da America Latina que saiam como torre ou caixa generica */
        case 'anjo': {
          const P = '#EDE4D0', S = '#CDBE9E', L = '#6B5B3C', O = '#E2AE2C', D = '#8A6410';
          cx(-0.5, 0, 0.5, 0.045, 0.004, S, L); cx(-0.4, 0.045, 0.4, 0.09, 0.004, P, L); cx(-0.26, 0.09, 0.26, 0.2, 0.004, P, L); cx(-0.3, 0.2, 0.3, 0.22, 0.004, S, L);
          for (const x of [-0.35, 0.35]) { eli(x, 0.115, 0.05, 0.026, D, L); }
          pol([[-0.105, 0.22], [0.105, 0.22], [0.08, 0.74], [-0.08, 0.74]], P, L); pol([[0.02, 0.22], [0.105, 0.22], [0.08, 0.74], [0.015, 0.74]], S);
          for (const y of [0.3, 0.42, 0.54, 0.66]) cx(-0.1, y, 0.1, y + 0.012, 0.002, O);
          cx(-0.15, 0.74, 0.15, 0.775, 0.004, O, D); cx(-0.09, 0.775, 0.09, 0.8, 0.004, S, L);
          pol([[-0.03, 0.9], [-0.2, 0.975], [-0.42, 0.965], [-0.33, 0.915], [-0.2, 0.88], [-0.04, 0.865]], O, D); pol([[0.03, 0.9], [0.2, 0.975], [0.42, 0.965], [0.33, 0.915], [0.2, 0.88], [0.04, 0.865]], O, D);
          pol([[-0.09, 0.8], [0.09, 0.8], [0.055, 0.915], [-0.055, 0.915]], '#F2C64A', D); lin([[0.04, 0.905], [0.12, 0.985]], O, 0.05); lw(); eli(0.13, 0.99, 0.055, 0.01, O, D); eli(0, 0.935, 0.05, 0.02, '#F2C64A', D); break; }
        case 'obelisco': {
          const B = '#F3F1EA', S = '#C9C5B8', L = '#77725F';
          pol([[-0.5, 0], [0.5, 0], [0.36, 0.93], [0, 1], [-0.36, 0.93]], B, L); pol([[0.1, 0], [0.5, 0], [0.36, 0.93], [0, 1], [0.07, 0.93]], S);
          lin([[-0.36, 0.93], [0.07, 0.93], [0.36, 0.93]], L, 0.03); for (const x of [-0.2, -0.05]) cx(x - 0.04, 0.895, x + 0.04, 0.915, 0.01, '#4B4A44'); cx(-0.3, 0, -0.06, 0.035, 0.01, '#5B5648', L); break; }
        case 'colpatria': {
          const B = '#52616E', S = '#36424D', L = '#1E262D', V = '#DDE4E8';
          cx(-0.5, 0, 0.5, 0.05, 0.004, '#8C969E', L); cx(-0.44, 0.05, 0.44, 0.93, 0.004, B, L); cx(0.14, 0.05, 0.44, 0.93, 0.004, S);
          for (const x of [-0.42, -0.28, -0.14, 0, 0.14, 0.28, 0.42]) cx(x - 0.018, 0.05, x + 0.018, 0.93, 0.002, V);
          cx(-0.46, 0.86, 0.46, 0.93, 0.004, V, L); cx(-0.2, 0.93, 0.2, 0.965, 0.004, S, L); lin([[0, 0.965], [0, 1]], L, 0.03); break; }
        case 'costanera': {
          const B = '#8CC0E2', S = '#5F93BA', L = '#2F5673', V = 'rgba(255,255,255,0.55)';
          cx(-0.5, 0, 0.5, 0.03, 0.004, '#9AA6AE', L);
          pol([[-0.44, 0.03], [0.44, 0.03], [0.38, 0.6], [0.29, 0.88], [-0.29, 0.88], [-0.38, 0.6]], B, L); pol([[0.12, 0.03], [0.44, 0.03], [0.38, 0.6], [0.29, 0.88], [0.09, 0.88]], S);
          for (let i = 1; i < 17; i++) { const y = 0.03 + i * 0.05, a = y < 0.6 ? 0.42 - 0.07 * y : 0.38 - 0.32 * (y - 0.6); lin([[-a, y], [a, y]], V, 0.012); }
          pol([[-0.29, 0.88], [0.29, 0.88], [0.2, 0.985], [0.08, 1], [-0.08, 1], [-0.2, 0.985]], '#D7E8F3', L); for (const x of [-0.18, -0.06, 0.06, 0.18]) lin([[x * 1.4, 0.88], [x, 0.985]], L, 0.02); lw(); break; }
        case 'latino': {   /* 01/01: Torre Latinoamericana saia como um bloco liso; base larga, torre com recuo, mirante e antena */
          const B = '#86A6BC', S = '#587A92', L = '#2B4254', V = 'rgba(235,243,248,0.7)';
          const bl = (a, y0, y1, n) => { cx(-a, y0, a, y1, 0.004, B, L); cx(a * 0.3, y0, a, y1, 0.004, S); for (let i = 1; i < n; i++) { const y = y0 + (y1 - y0) * i / n; lin([[-a, y], [a, y]], V, 0.012); } lw(); };
          bl(0.5, 0, 0.17, 5); bl(0.33, 0.17, 0.62, 15); bl(0.24, 0.62, 0.74, 4);
          cx(-0.37, 0.61, 0.37, 0.63, 0.002, '#DDE6EC', L); cx(-0.28, 0.73, 0.28, 0.75, 0.002, '#DDE6EC', L); cx(-0.13, 0.75, 0.13, 0.79, 0.002, S, L);
          pol([[-0.07, 0.79], [0.07, 0.79], [0.025, 0.92], [-0.025, 0.92]], '#D0564A', L); lin([[0, 0.92], [0, 1]], L, 0.03); lw(); break; }
        case 'burj': {   /* 27/12: saia como um predio retangular; aqui os degraus em espiral e a agulha */
          const B = '#B4C5D4', S = '#7F95A8', L = '#34485A', V = 'rgba(255,255,255,0.5)';
          cx(-0.5, 0, 0.5, 0.012, 0.004, '#8C969E', L);
          const deg = [[-0.46, -0.3, 0.2], [0.3, 0.46, 0.27], [-0.3, -0.19, 0.36], [0.19, 0.3, 0.45], [-0.19, -0.1, 0.54], [0.1, 0.19, 0.62], [-0.1, 0.1, 0.72]];
          for (const [a, b, y] of deg) { cx(a, 0.012, b, y, 0.004, a >= 0.1 ? S : B, L); for (let k = 0.04; k < y - 0.01; k += 0.03) lin([[a + 0.015, k], [b - 0.015, k]], V, 0.01); }
          lw(); cx(-0.06, 0.72, 0.06, 0.79, 0.004, B, L); cx(-0.035, 0.79, 0.035, 0.86, 0.004, S, L); pol([[-0.02, 0.86], [0.02, 0.86], [0, 1]], '#DCE6EE', L); break; }
        case 'sequoia': {   /* 27/12: saia como uma arvore redonda comum; tronco alto avermelhado e copa estreita so' no alto */
          const T1 = '#A65A34', T2 = '#7C3E22', L = '#43200F', F1 = '#3F8F47', F2 = '#2E6E38', LF = '#1C4A25';
          pol([[-0.34, 0], [-0.2, 0.05], [-0.15, 0.5], [-0.07, 0.92], [0.07, 0.92], [0.15, 0.5], [0.2, 0.05], [0.34, 0]], T1, L); pol([[0.05, 0.02], [0.2, 0.05], [0.15, 0.5], [0.07, 0.92], [0.02, 0.92]], T2);
          for (const x of [-0.12, -0.05, 0.02]) lin([[x * 1.3, 0.03], [x, 0.45]], L, 0.012);
          lw(); for (const [a, b, y] of [[-0.42, -0.02, 0.5], [0.02, 0.44, 0.56], [-0.44, 0.02, 0.63], [0, 0.42, 0.7], [-0.36, 0.06, 0.77], [-0.06, 0.32, 0.83], [-0.24, 0.2, 0.9]]) { const mx = (a + b) / 2;
            pol([[a, y], [a + (b - a) * 0.12, y + 0.045], [mx, y + 0.085], [b - (b - a) * 0.12, y + 0.045], [b, y], [mx, y - 0.02]], mx > 0.05 ? F2 : F1, LF); }
          pol([[-0.15, 0.93], [0, 1], [0.15, 0.93], [0, 0.915]], F1, LF); break; }
        case 'cubo': { const L = '#8FA3BE'; pol([[-0.5, 0], [0.3, 0], [0.3, 0.76], [-0.5, 0.76]], '#EEF4FC', L); pol([[-0.5, 0.76], [-0.3, 1], [0.5, 1], [0.3, 0.76]], '#FFFFFF', L); pol([[0.3, 0], [0.5, 0.24], [0.5, 1], [0.3, 0.76]], '#C9D6E8', L); pol([[-0.42, 0.6], [-0.3, 0.7], [-0.36, 0.45]], '#FFFFFF'); break; }
      }
    }

    /* objetos que ficam de pe no chao: (X, Yb) = centro da base */
    function desenharChao(o, X, Yb, w, h, t, ex) {
      const tipo = o.tipo;
      if (tipo === 'objeto' && o.mascote) { desenharRedondo(o, X, Yb - h / 2, h / 2, t, ex); return; }
      c.lineJoin = 'round'; c.lineCap = 'round';
      if (PROPRIOS[tipo]) { desenharProprio(o, X, Yb, w, h, t); return; }
      if (tipo === 'inseto') {
        const base = hex(o.cor, '#B8452A'), esc = tom(base, -0.5), u = w;
        c.strokeStyle = esc; c.lineWidth = Math.max(1, 0.028 * u);
        const ondinha = Math.sin(t * 9) * 0.015 * u;
        for (const [ax, kx, fx] of [[0.06, 0.16, 0.25], [0.0, 0.03, -0.02], [-0.06, -0.16, -0.3]]) {
          c.beginPath(); c.moveTo(X + ax * u, Yb - 0.22 * u); c.lineTo(X + kx * u + ondinha, Yb - 0.15 * u); c.lineTo(X + fx * u, Yb); c.stroke();
        }
        c.fillStyle = base; c.lineWidth = Math.max(1, 0.014 * u);
        c.beginPath(); c.ellipse(X - 0.27 * u, Yb - 0.25 * u, 0.22 * u, 0.16 * u, -0.15, 0, TAU); c.fill(); c.stroke();
        c.beginPath(); c.ellipse(X + 0.0 * u, Yb - 0.23 * u, 0.12 * u, 0.075 * u, 0, 0, TAU); c.fill(); c.stroke();
        c.strokeStyle = esc; c.lineWidth = Math.max(1, 0.02 * u);
        c.beginPath(); c.moveTo(X + 0.3 * u, Yb - 0.4 * u); c.lineTo(X + 0.27 * u, Yb - 0.53 * u); c.lineTo(X + 0.38 * u, Yb - 0.55 * u); c.stroke();
        c.beginPath(); c.moveTo(X + 0.36 * u, Yb - 0.38 * u); c.lineTo(X + 0.4 * u, Yb - 0.5 * u); c.lineTo(X + 0.5 * u, Yb - 0.49 * u); c.stroke();
        c.fillStyle = base; c.lineWidth = Math.max(1, 0.014 * u);
        c.beginPath(); c.arc(X + 0.3 * u, Yb - 0.29 * u, 0.13 * u, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.ellipse(X - 0.32 * u, Yb - 0.33 * u, 0.08 * u, 0.04 * u, -0.3, 0, TAU); c.fill();
        if (o.mascote) carinha(X + 0.31 * u, Yb - 0.3 * u, 0.12 * u, ex, t);
      } else if (tipo === 'pessoa') {
        const casaco = hex(o.cor, '#2CB5A0'), cal = '#2E3A63', pele = '#E9B48A';
        const lw = Math.max(1, 0.006 * h);
        c.strokeStyle = 'rgba(20,20,40,0.85)'; c.lineWidth = lw;
        c.fillStyle = '#1F2230';
        U.rr(c, X - 0.14 * h, Yb - 0.035 * h, 0.12 * h, 0.035 * h, 0.012 * h); c.fill();
        U.rr(c, X + 0.02 * h, Yb - 0.035 * h, 0.12 * h, 0.035 * h, 0.012 * h); c.fill();
        c.fillStyle = cal;
        U.rr(c, X - 0.115 * h, Yb - 0.5 * h, 0.105 * h, 0.47 * h, 0.02 * h); c.fill(); c.stroke();
        U.rr(c, X + 0.01 * h, Yb - 0.5 * h, 0.105 * h, 0.47 * h, 0.02 * h); c.fill(); c.stroke();
        c.fillStyle = tom(casaco, -0.15);
        U.rr(c, X - 0.19 * h, Yb - 0.8 * h, 0.07 * h, 0.33 * h, 0.035 * h); c.fill(); c.stroke();
        U.rr(c, X + 0.12 * h, Yb - 0.8 * h, 0.07 * h, 0.33 * h, 0.035 * h); c.fill(); c.stroke();
        c.fillStyle = casaco;
        U.rr(c, X - 0.15 * h, Yb - 0.83 * h, 0.3 * h, 0.38 * h, 0.06 * h); c.fill(); c.stroke();
        c.strokeStyle = tom(casaco, -0.35); c.lineWidth = Math.max(1, 0.008 * h);
        c.beginPath(); c.moveTo(X - 0.08 * h, Yb - 0.58 * h); c.lineTo(X + 0.08 * h, Yb - 0.58 * h); c.stroke();
        c.fillStyle = pele;
        circulo(X - 0.155 * h, Yb - 0.455 * h, 0.03 * h); c.fill(); circulo(X + 0.155 * h, Yb - 0.455 * h, 0.03 * h); c.fill();
        c.strokeStyle = 'rgba(20,20,40,0.85)'; c.lineWidth = lw;
        c.fillStyle = pele; circulo(X, Yb - 0.9 * h, 0.075 * h); c.fill(); c.stroke();
        c.fillStyle = '#3B2416';
        c.beginPath(); c.arc(X, Yb - 0.905 * h, 0.079 * h, Math.PI * 1.05, Math.PI * 1.95); c.quadraticCurveTo(X, Yb - 0.93 * h, X - 0.078 * h, Yb - 0.91 * h); c.fill();
        if (o.mascote) carinha(X, Yb - 0.885 * h, 0.06 * h, ex, t);
        else { c.fillStyle = '#1A1A2A'; circulo(X - 0.025 * h, Yb - 0.895 * h, 0.008 * h); c.fill(); circulo(X + 0.025 * h, Yb - 0.895 * h, 0.008 * h); c.fill(); }
      } else if (tipo === 'torre' || tipo === 'predio') {
        const base = hex(o.cor, tipo === 'torre' ? '#9DB4E0' : '#7F93B8'), esc = tom(base, -0.35);
        c.fillStyle = base; c.strokeStyle = tom(base, -0.55); c.lineWidth = Math.max(1, 0.004 * h);
        c.beginPath();
        if (tipo === 'torre') {
          c.moveTo(X - w / 2, Yb); c.lineTo(X - w * 0.18, Yb - 0.82 * h); c.lineTo(X - w * 0.04, Yb - 0.9 * h); c.lineTo(X, Yb - h);
          c.lineTo(X + w * 0.04, Yb - 0.9 * h); c.lineTo(X + w * 0.18, Yb - 0.82 * h); c.lineTo(X + w / 2, Yb);
        } else { c.rect(X - w / 2, Yb - h, w, h); }
        c.closePath(); c.fill(); c.stroke();
        c.save(); c.clip();
        c.fillStyle = esc; c.fillRect(X, Yb - h, w, h);
        c.fillStyle = 'rgba(255,255,255,0.35)';
        const n = 26; for (let i = 1; i < n; i++) c.fillRect(X - w / 2, Yb - i * h / n * 0.85, w, Math.max(0.5, h * 0.004));
        c.restore();
      } else if (tipo === 'montanha') {
        const base = hex(o.cor, '#6E6A86');
        c.fillStyle = tom(base, -0.2);
        c.beginPath(); c.moveTo(X - w * 0.62, Yb); c.lineTo(X - w * 0.28, Yb - h * 0.62); c.lineTo(X + w * 0.02, Yb); c.closePath(); c.fill();
        c.fillStyle = base; c.strokeStyle = tom(base, -0.5); c.lineWidth = Math.max(1, 0.006 * h);
        c.beginPath(); c.moveTo(X - w / 2, Yb); c.lineTo(X, Yb - h); c.lineTo(X + w / 2, Yb); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = tom(base, -0.3); c.beginPath(); c.moveTo(X, Yb - h); c.lineTo(X + w / 2, Yb); c.lineTo(X + w * 0.08, Yb); c.closePath(); c.fill();
        if (o.tamanho_m >= 3000) {   /* neve so' em montanha alta */
        c.fillStyle = '#F5F8FF';
        c.beginPath(); c.moveTo(X, Yb - h); c.lineTo(X - w * 0.12, Yb - h * 0.76); c.lineTo(X - w * 0.05, Yb - h * 0.8); c.lineTo(X, Yb - h * 0.73);
        c.lineTo(X + w * 0.05, Yb - h * 0.8); c.lineTo(X + w * 0.12, Yb - h * 0.76); c.closePath(); c.fill();
        }
      } else if (tipo === 'arvore') {
        /* sequoia: tronco largo avermelhado e copa em tufos empilhados (r2) */
        const folha = hex(o.cor, '#3FA34D'), lw = Math.max(1, 0.005 * h);
        c.fillStyle = '#8A4B2C'; c.strokeStyle = '#4A2614'; c.lineWidth = lw;
        c.beginPath(); c.moveTo(X - w * 0.13, Yb); c.lineTo(X - w * 0.06, Yb - h * 0.62); c.lineTo(X + w * 0.06, Yb - h * 0.62); c.lineTo(X + w * 0.13, Yb); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = 'rgba(40,15,5,0.25)'; c.fillRect(X + w * 0.02, Yb - h * 0.6, w * 0.05, h * 0.6);
        const tufos = [[0, 0.93, 0.2], [-0.12, 0.8, 0.26], [0.13, 0.74, 0.25], [-0.16, 0.6, 0.27], [0.17, 0.55, 0.26], [0, 0.68, 0.3], [-0.05, 0.45, 0.22], [0.08, 0.42, 0.2]];
        for (const [dx, dy, rr] of tufos) { c.fillStyle = tom(folha, -0.12); circulo(X + dx * w, Yb - dy * h, rr * w); c.fill(); }
        for (const [dx, dy, rr] of tufos) { c.fillStyle = folha; circulo(X + dx * w - rr * w * 0.12, Yb - dy * h - rr * w * 0.12, rr * w * 0.82); c.fill(); }
      } else if (tipo === 'pedra') {
        const base = hex(o.cor, '#9A9AA8');
        const R = rng(o.sem + 'p');
        c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(X, Yb, w * 0.48, h * 0.08, 0, 0, TAU); c.fill();
        c.fillStyle = base; c.strokeStyle = tom(base, -0.5); c.lineWidth = Math.max(1, 0.03 * h);
        c.beginPath(); c.moveTo(X - w * 0.46, Yb - h * 0.12);
        c.bezierCurveTo(X - w * 0.55, Yb - h * 0.75, X - w * 0.1, Yb - h * 1.05, X + w * 0.18, Yb - h * 0.95);
        c.bezierCurveTo(X + w * 0.52, Yb - h * 0.85, X + w * 0.56, Yb - h * 0.3, X + w * 0.44, Yb - h * 0.06);
        c.quadraticCurveTo(X, Yb + h * 0.03, X - w * 0.46, Yb - h * 0.12); c.closePath(); c.fill(); c.stroke();
        c.save(); c.clip();
        c.fillStyle = tom(base, -0.18); c.beginPath(); c.ellipse(X + w * 0.25, Yb - h * 0.15, w * 0.45, h * 0.35, -0.3, 0, TAU); c.fill();
        c.fillStyle = tom(base, 0.35); c.beginPath(); c.ellipse(X - w * 0.2, Yb - h * 0.75, w * 0.16, h * 0.08, -0.4, 0, TAU); c.fill();
        for (let i = 0; i < 5; i++) { c.fillStyle = tom(base, -0.3); circulo(X + (R() - 0.5) * w * 0.7, Yb - h * (0.2 + R() * 0.6), w * 0.02); c.fill(); }
        c.restore();
        if (o.mascote) carinha(X, Yb - h * 0.5, h * 0.36, ex, t);
      } else {
        const base = hex(o.cor, '#C98A4B');
        c.fillStyle = base; c.strokeStyle = tom(base, -0.5); c.lineWidth = Math.max(1, 0.02 * h);
        U.rr(c, X - w / 2, Yb - h, w, h, Math.min(w, h) * 0.2); c.fill(); c.stroke();
        if (o.mascote) carinha(X, Yb - h * 0.5, Math.min(w, h) * 0.4, ex, t);
      }
    }

    /* objeto de chao grande demais para o desenho inteiro: so' a parte de baixo, em retangulos recortados
       (r2: antes nao desenhava nada e o quadro do novo objeto ficava so' ceu e grama) */
    function paredeChao(o, X, Yb, w, h) {
      const ret = (x0, x1, y0, y1, cor) => {
        const a = Math.max(-10, x0), b = Math.min(W + 10, x1), cA = Math.max(-10, y0), d = Math.min(H + 10, y1);
        if (b > a && d > cA) { c.fillStyle = cor; c.fillRect(a, cA, b - a, d - cA); }
      };
      if (o.tipo === 'pessoa') {
        ret(X - 0.115 * h, X - 0.01 * h, Yb - 0.5 * h, Yb, '#2E3A63'); ret(X + 0.01 * h, X + 0.115 * h, Yb - 0.5 * h, Yb, '#2E3A63');
        ret(X - 0.14 * h, X - 0.02 * h, Yb - 0.035 * h, Yb, '#1F2230'); ret(X + 0.02 * h, X + 0.14 * h, Yb - 0.035 * h, Yb, '#1F2230');
      } else if (o.tipo === 'arvore') {
        ret(X - 0.12 * w, X + 0.12 * w, Yb - 0.6 * h, Yb, '#8A4B2C'); ret(X + 0.02 * w, X + 0.07 * w, Yb - 0.6 * h, Yb, '#6E3820');
      } else {
        ret(X - 0.5 * w, X + 0.5 * w, Yb - h, Yb, PROPRIOS[o.tipo] ? COR_PROPRIA[o.tipo] : hex(o.cor, o.tipo === 'montanha' ? '#6E6A86' : '#7F93B8'));
      }
    }

    /* um objeto na tela. Grande demais vira "horizonte" (a superficie que sobe) */
    function desenharObjeto(i, st, V, t, ex) {
      const o = OBS[i], p = posObj(i, st);
      const X = W / 2 + (p.x - st.cx) / V, Y = HC - (p.y - st.cy) / V;
      const w = o.w / V, h = o.h / V;
      if (Math.max(w, h) < 0.8) return null;
      if (X + w < -W || X - w > 2 * W || Y + h < -H || Y - h > 2 * H) return { X, Y, w, h, fora: true };
      if (o.chao) {
        const Yb = Y + h / 2;
        if (h > H * 40) { paredeChao(o, X, Yb, w, h); return { X, Y, w, h }; }
        desenharChao(o, X, Yb, w, h, t, ex);
        return { X, Y, w, h };
      }
      const r = o.h / 2 / V;
      if (r > 12000) {
        /* superficie quase plana: preenche do topo ate o fim da tela */
        const topo = Y - r, cor = superficieHex(o);
        const difuso = DIFUSO[o.tipo];
        if (topo < H) {
          const y0 = Math.max(0, topo);
          if (difuso) {
            const g = c.createLinearGradient(0, topo - 420 * S, 0, topo + 900 * S);
            g.addColorStop(0, rgba(cor, 0)); g.addColorStop(0.45, rgba(cor, 0.22)); g.addColorStop(1, rgba(cor, 0.36));
            c.fillStyle = g; c.fillRect(0, Math.max(0, topo - 420 * S), W, H);
          } else {
            const g = c.createLinearGradient(0, topo, 0, topo + H);
            g.addColorStop(0, tom(cor, 0.12)); g.addColorStop(1, tom(cor, -0.3));
            c.fillStyle = g; c.fillRect(0, y0, W, H - y0);
            if (o.tipo === 'estrela' || o.tipo === 'buraco_negro') {
              const gl = c.createLinearGradient(0, topo - 300 * S, 0, topo);
              gl.addColorStop(0, rgba(o.tipo === 'estrela' ? cor : '#FF9A3C', 0)); gl.addColorStop(1, rgba(o.tipo === 'estrela' ? cor : '#FF9A3C', 0.55));
              c.fillStyle = gl; c.fillRect(0, topo - 300 * S, W, 300 * S);
            }
            c.fillStyle = rgba(o.tipo === 'buraco_negro' ? '#FFD08A' : '#FFFFFF', o.tipo === 'buraco_negro' ? 0.8 : 0.22); c.fillRect(0, topo, W, Math.max(3, 7 * S));
          }
        }
        return { X, Y, w, h };
      }
      if (o.tipo === 'nebulosa' && r > 0.5 * H) {
        /* nebulosa maior que a tela: nuvem macia (sem borda dura), cruzando com o desenho */
        const kn = clamp((r - 0.5 * H) / (0.5 * H), 0, 1), cor = superficieHex(o);
        const g = c.createRadialGradient(X, Y, 0, X, Y, r * 1.08);
        g.addColorStop(0, rgba(tom(cor, 0.35), 0.62)); g.addColorStop(0.6, rgba(cor, 0.5));
        g.addColorStop(0.92, rgba(cor, 0.36)); g.addColorStop(1, rgba(cor, 0));
        c.save(); c.globalAlpha = kn; c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
        if (kn < 1) { c.save(); c.globalAlpha = 1 - kn; desenharRedondo(o, X, Y, r, t, ex); c.restore(); }
        return { X, Y, w, h };
      }
      desenharRedondo(o, X, Y, r, t, ex);
      return { X, Y, w, h };
    }
    function superficieHex(o) {
      const pad = { terra: '#3F9E55', lua: '#C9CCD8', estrela: '#FFB52E', buraco_negro: '#050505', nebulosa: '#C93F8F', galaxia: '#2C4FA8',
        aglomerado: '#241C5E', universo: '#170F45', arco: '#2A1A66', sistema: '#1D2C7A', planeta: '#C8693A', gasoso: '#D9A066', aneis: '#D9A066' };
      return hex(o.tipo === 'terra' ? null : o.cor, pad[o.tipo] || '#8A90B0');
    }

    /* ---------- textos ---------- */
    function texto(s, x, y, px, cor, fonte, alinhar, maxW) {
      c.font = px + 'px ' + (fonte || FONTE);
      let sz = px;
      if (maxW) { while (c.measureText(s).width > maxW && sz > 18) { sz -= 2; c.font = sz + 'px ' + (fonte || FONTE); } }
      c.textAlign = alinhar || 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(10,8,30,0.55)'; c.fillText(s, x + 3 * S, y + 5 * S);
      c.fillStyle = cor; c.fillText(s, x, y);
      return c.measureText(s).width;
    }
    function espacado(s, x, y, px, cor, esp) {
      c.font = '600 ' + px + 'px ' + FONTE_FINA; c.textBaseline = 'middle'; c.textAlign = 'left';
      const ls = [...s], ws = ls.map(ch => c.measureText(ch).width), tot = ws.reduce((a, b) => a + b, 0) + esp * (ls.length - 1);
      let xx = x - tot / 2;
      ls.forEach((ch, i) => { c.fillStyle = 'rgba(10,8,30,0.5)'; c.fillText(ch, xx + 2 * S, y + 2 * S); c.fillStyle = cor; c.fillText(ch, xx, y); xx += ws[i] + esp; });
    }
    function icone(X, Y, r, ex, t) {
      const tipo = OBS[0].tipo;
      c.save();
      if (tipo === 'inseto') {
        const base = hex(OBS[0].cor, '#B8452A');
        c.strokeStyle = tom(base, -0.5); c.lineWidth = Math.max(1, r * 0.12); c.lineCap = 'round';
        c.beginPath(); c.moveTo(X - r * 0.35, Y - r * 0.8); c.lineTo(X - r * 0.55, Y - r * 1.35); c.moveTo(X + r * 0.35, Y - r * 0.8); c.lineTo(X + r * 0.55, Y - r * 1.35); c.stroke();
        c.fillStyle = base; circulo(X, Y, r); c.fill(); c.lineWidth = Math.max(1, r * 0.08); c.stroke();
        carinha(X, Y + r * 0.05, r * 0.85, ex, t);
      } else if (tipo === 'abelha') {
        const base = COR_PROPRIA.abelha;
        c.fillStyle = 'rgba(232,244,255,0.92)'; c.strokeStyle = '#5A4A1A'; c.lineWidth = Math.max(1, r * 0.08);
        for (const l of [-1, 1]) { c.beginPath(); c.ellipse(X + l * r * 0.5, Y - r * 0.98, r * 0.44, r * 0.3, l * -0.7, 0, TAU); c.fill(); c.stroke(); }
        c.fillStyle = base; circulo(X, Y, r); c.fill();
        c.save(); circulo(X, Y, r); c.clip(); c.fillStyle = '#2A2118'; c.fillRect(X - r, Y - r * 0.98, r * 2, r * 0.3); c.fillRect(X - r, Y + r * 0.62, r * 2, r * 0.26); c.restore();
        circulo(X, Y, r); c.stroke();
        carinha(X, Y + r * 0.05, r * 0.8, ex, t);
      } else if (tipo === 'balon') {
        c.fillStyle = COR_PROPRIA.balon; c.strokeStyle = '#1B1D26'; c.lineWidth = Math.max(1, r * 0.08); circulo(X, Y, r); c.fill();
        c.save(); circulo(X, Y, r); c.clip(); c.fillStyle = '#1B1D26';
        for (let k = 0; k < 5; k++) { const a = k * TAU / 5; circulo(X + r * 1.0 * Math.sin(a), Y - r * 1.0 * Math.cos(a), r * 0.3); c.fill(); } c.restore();
        circulo(X, Y, r); c.stroke(); carinha(X, Y + r * 0.05, r * 0.72, ex, t);
      } else if (tipo === 'tenis') {
        c.fillStyle = COR_PROPRIA.tenis; circulo(X, Y, r); c.fill(); c.save(); circulo(X, Y, r); c.clip(); c.strokeStyle = '#FFFFFF'; c.lineWidth = Math.max(1, r * 0.14);
        for (const l of [-1, 1]) { circulo(X + l * r * 1.45, Y, r * 0.8); c.stroke(); } c.restore();
        c.strokeStyle = '#5F6B12'; c.lineWidth = Math.max(1, r * 0.08); circulo(X, Y, r); c.stroke(); carinha(X, Y + r * 0.05, r * 0.7, ex, t);
      } else if (COR_PROPRIA[tipo]) {
        c.fillStyle = COR_PROPRIA[tipo]; c.strokeStyle = tom(COR_PROPRIA[tipo], -0.5); c.lineWidth = Math.max(1, r * 0.08);
        circulo(X, Y, r); c.fill(); c.stroke(); carinha(X, Y + r * 0.05, r * 0.8, ex, t);
      } else if (tipo === 'pessoa') {
        c.fillStyle = '#E9B48A'; circulo(X, Y, r); c.fill();
        c.fillStyle = '#3B2416'; c.beginPath(); c.arc(X, Y - r * 0.05, r * 1.04, Math.PI * 1.05, Math.PI * 1.95); c.fill();
        carinha(X, Y + r * 0.18, r * 0.75, ex, t);
      } else if (tipo === 'pedra') {
        const base = hex(OBS[0].cor, '#9A9AA8');
        c.fillStyle = base; c.strokeStyle = tom(base, -0.5); c.lineWidth = Math.max(1, r * 0.08);
        c.beginPath(); c.ellipse(X, Y, r * 1.1, r * 0.88, -0.15, 0, TAU); c.fill(); c.stroke();
        carinha(X, Y + r * 0.05, r * 0.8, ex, t);
      } else {
        desenharRedondo(Object.assign({}, OBS[0], { mascote: false }), X, Y, r, t, ex);
        carinha(X, Y + r * 0.06, r * 0.66, ex, t);
      }
      c.restore();
    }

    function velocidade(t) {
      const a = estado(Math.max(0, t - 1 / 30)).L, b = estado(t + 1 / 30).L;
      return Math.abs(b - a) * 15;
    }

    function quadro(t) {
      const st = estado(t), V = Math.exp(st.L);
      const ex = expressao(st.N);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      fundo(st, t, velocidade(t));
      /* do maior visivel ao menor: o menor fica por cima */
      const ate = st.j;
      const pos = [];
      for (let i = ate; i >= 0; i--) {
        /* so' o atual e o anterior; o de antes some enquanto o novo sobe */
        if (i < ate - 2) continue;
        if (i === ate - 2) {
          const a = st.final >= 0 ? 0 : 1 - st.e;
          if (a <= 0.02) continue;
          c.save(); c.globalAlpha = a; pos[i] = desenharObjeto(i, st, V, t, ex); c.restore();
          continue;
        }
        pos[i] = desenharObjeto(i, st, V, t, ex);
      }
      /* rotulo-ponteiro no anterior */
      const alvoRot = st.final >= 0 ? (FINAL.aqui ? -1 : N - 2) : st.j - 1;
      if (alvoRot >= 0 && pos[alvoRot] && !pos[alvoRot].fora) {
        const q = pos[alvoRot], tam = Math.max(q.w, q.h);
        const ap = st.final >= 0 ? 1 : clamp((st.e - 0.85) / 0.15, 0, 1);
        if (tam < 0.22 * W && ap > 0) {
          const p = posObj(alvoRot, st), o = OBS[alvoRot];
          const yc = o.chao ? q.Y : q.Y;
          const rr = Math.max(13 * S, tam * 0.62);
          c.save(); c.globalAlpha = ap;
          c.strokeStyle = OURO; c.lineWidth = 3 * S; circulo(q.X, yc, rr); c.stroke();
          const lado = q.X > W * 0.62 ? -1 : 1;
          c.beginPath(); c.moveTo(q.X + lado * rr, yc); c.lineTo(q.X + lado * (rr + 16 * S), yc); c.stroke();
          c.font = Math.round(34 * S) + 'px ' + FONTE; c.textAlign = lado > 0 ? 'left' : 'right'; c.textBaseline = 'middle';
          c.fillStyle = 'rgba(10,8,30,0.6)'; c.fillText(o.nome.toUpperCase(), q.X + lado * (rr + 22 * S) + 2 * S, yc + 3 * S);
          c.fillStyle = OURO; c.fillText(o.nome.toUpperCase(), q.X + lado * (rr + 22 * S), yc);
          c.restore();
          void p;
        }
      }
      /* flash no pouso dos saltos grandes */
      if (st.final < 0 && st.j > 0) {
        const D = st.D || 2.2, dk = (st.k - 0.6) * D;
        const salto = OBS[st.j].L - OBS[st.j - 1].L;
        if (dk > -0.02 && dk < 0.25 && salto > 4) { c.fillStyle = 'rgba(255,255,255,' + (0.16 * (1 - dk / 0.25)) + ')'; c.fillRect(0, 0, W, H); }
      }
      /* contador, nome e linha ciano */
      const fadeTopo = st.final >= 0 ? clamp(1 - st.tf / 0.3, 0, 1) : 1;
      if (fadeTopo > 0) {
        c.save(); c.globalAlpha = fadeTopo;
        const n = st.N;
        const num = n < 1.5 && st.final < 0 ? '1' : '≈ ' + num2txt(n);
        let laranja = 0;
        if (st.final < 0 && st.j > 0) { const dk = t - st.landT; laranja = dk >= 0 && dk < 1.1 ? (dk < 0.8 ? 1 : 1 - (dk - 0.8) / 0.3) : 0; }
        if (st.final >= 0) laranja = 1;
        const pop = st.final < 0 && st.j > 0 ? 1 + 0.08 * Math.max(0, Math.sin(clamp((t - st.landT) / 0.25, 0, 1) * Math.PI)) : 1;
        let px = Math.round(138 * S * pop);
        c.font = px + 'px ' + FONTE;
        let tw = c.measureText(num).width, ir = 0.42 * px, gap = 14 * S;
        while (tw + gap + 2 * ir > 0.92 * W && px > 60) { px -= 4; c.font = px + 'px ' + FONTE; tw = c.measureText(num).width; ir = 0.42 * px; }
        const total = tw + gap + 2 * ir, x0 = W / 2 - total / 2, yN = 0.112 * H;
        texto(num, x0 + tw / 2, yN, px, laranja > 0.5 ? LARANJA : '#FFFFFF');
        icone(x0 + tw + gap + ir, yN - 4 * S, ir, ex, t);
        /* nome: o do objeto atual depois que ele aparece; antes, o anterior */
        let nomeIdx = st.j, ap = 1;
        /* como a referencia: o nome do anterior fica ate o novo aparecer, troca rapida (sem buraco sem nome) */
        /* r2: troca cedo, quando a superficie do novo sobe (como a referencia: "THE SUN" com a Terra sobre o sol);
           antes o nome do anterior ficava ate' 0,46 da cena e rotulava um quadro em que ele ja' era um ponto */
        if (st.final < 0 && st.j > 0 && st.k < TROCA_NOME) { nomeIdx = st.j - 1; ap = clamp((TROCA_NOME - st.k) / 0.03, 0, 1); }
        else if (st.final < 0 && st.j > 0) ap = clamp((st.k - TROCA_NOME) / 0.04, 0, 1);
        if (ap > 0) {
          c.globalAlpha = fadeTopo * ap;
          const nome = OBS[nomeIdx].nome.toUpperCase();
          texto(nome, W / 2, 0.172 * H, Math.round(84 * S), '#FFFFFF', FONTE, 'center', W * 0.9);
          const linha = nomeIdx === 0 ? '≈ ' + medida(OBS[0].tamanho_m, ES) + (ES ? (OBS[0].tipo === 'pessoa' ? ' DE ALTO' : ' DE LARGO') : MODO === 'inside' ? ' WIDE' : ' LONG') : LINHA_U;
          espacado(linha, W / 2, 0.205 * H, Math.round(32 * S), CIANO, 3 * S);
        }
        c.restore();
      }
      /* fecho */
      if (st.final >= 0) {
        const tf = st.tf, perg = String(FINAL.pergunta || (ES ? '¿DÓNDE TERMINA?' : 'WHERE DOES IT END?')).toUpperCase(), resp = String(FINAL.resposta || '').toUpperCase();
        const t1 = resp ? 1.35 : 1e9;
        const aP = clamp((tf - 0.12) / 0.25, 0, 1) * (tf < t1 ? 1 : clamp(1 - (tf - t1) / 0.2, 0, 1));
        const linhasDe = (s, px) => {
          c.font = px + 'px ' + FONTE;
          const ws = s.split(/\s+/).filter(Boolean);
          if (ws.length >= 3 && c.measureText(s).width > W * 0.5) {
            let melhor = null;
            for (let i = 1; i < ws.length; i++) { const a = ws.slice(0, i).join(' '), b = ws.slice(i).join(' '); const d = Math.max(c.measureText(a).width, c.measureText(b).width); if (!melhor || d < melhor[0]) melhor = [d, [a, b]]; }
            if (melhor[0] <= W * 0.9) return melhor[1];
          }
          return U.linhas(c, s, W * 0.86).slice(0, 3);
        };
        if (aP > 0) {
          const px = Math.round(124 * S), ls = linhasDe(perg, px);
          c.save(); c.globalAlpha = aP;
          const dy = (1 - suave(clamp((tf - 0.12) / 0.3, 0, 1))) * -30 * S;
          ls.forEach((l, i) => texto(l, W / 2, 0.112 * H + i * px * 1.02 + dy, px, i === ls.length - 1 && ls.length > 1 ? LARANJA : '#FFFFFF', FONTE, 'center', W * 0.9));
          c.restore();
        }
        if (resp && tf >= t1 + 0.18) {
          const a = clamp((tf - t1 - 0.18) / 0.25, 0, 1), px = Math.round(112 * S), ls = linhasDe(resp, px);
          const esc = 1 + 0.12 * (1 - suave(clamp((tf - t1 - 0.18) / 0.3, 0, 1)));
          c.save(); c.globalAlpha = a;
          c.translate(W / 2, 0.15 * H); c.scale(esc, esc); c.translate(-W / 2, -0.15 * H);
          ls.forEach((l, i) => texto(l, W / 2, 0.112 * H + i * px * 1.02, px, i === 0 && ls.length > 1 ? '#FFFFFF' : LARANJA, FONTE, 'center', W * 0.9));
          c.restore();
        }
        if (FINAL.aqui) {
          const p = posObj(0, st), X = W / 2 + (p.x - st.cx) / V, Y = HC - (p.y - st.cy) / V;
          const a = clamp((tf - 0.5) / 0.3, 0, 1);
          if (a > 0 && Y > 0 && Y < H) {
            c.save(); c.globalAlpha = a; c.strokeStyle = OURO; c.lineWidth = 3 * S;
            circulo(X, Y, 12 * S); c.stroke(); c.fillStyle = OURO; circulo(X, Y, 3 * S); c.fill();
            c.font = Math.round(34 * S) + 'px ' + FONTE; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillStyle = 'rgba(10,8,30,0.6)'; c.fillText(String(FINAL.aqui).toUpperCase(), X + 2 * S, Y - 34 * S + 3 * S);
            c.fillStyle = OURO; c.fillText(String(FINAL.aqui).toUpperCase(), X, Y - 34 * S);
            c.restore();
          }
        }
      }
    }

    return { quadro, estado, objetos: OBS };
  }

  const M = typeof MOTORES !== 'undefined' ? MOTORES : (G.MOTORES = G.MOTORES || {});
  M.mergulho = { criar, formatar, formatarEs, linhaDoTempo, durUnidade, contagem, objetos, fontes: ['80px Anton', '600 40px Oswald'] };
})(typeof window !== 'undefined' ? window : globalThis);
