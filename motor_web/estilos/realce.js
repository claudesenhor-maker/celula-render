// REALCE -- imagem 3D realista (gerada por IA no render) animada em close (30/11/2026, frente motores-fieis).
//
// Formato copiado (nunca personagem/marca) de dois canais-referencia:
//   preset "zack"      (Just In Case 3D, en):   close CGI realista em estudio azul-claro, troca de plano ~1,9 s,
//                       transicao rapida (zoom/whip + flash leve), legenda branca 2-3 palavras em frase normal a 78%.
//   preset "pordentro" (Cuerpo x Dentro, es):   pele em fundo ciano -> macro dentro do corpo -> fora, troca ~2,3 s,
//                       dissolve/zoom-through 0,25 s, legenda UMA palavra em CAIXA ALTA a 67%.
// Sem cartaz, sem HUD, sem CTA, sem @.
//
// O SPEC (montar_web.py + realce_imagens.py preenchem):
//   spec.preset: "zack" | "pordentro"
//   spec.cenas[i]: { ini, fim, texto, visual, camera: push|pull|pan_e|pan_d|mergulho, tipo: close|corte_anatomico|macro|cena,
//                    imagem: caminho/URL da imagem do plano (file:// ou absoluto ou data:),
//                    enq?: { espelho: bool, zoom: n, foco: [fx, fy] }  -- reenquadramento (plano que reusa imagem) }
//   spec.palavras: [{ palavra, ini, fim }]
//
// quadro(t) sem estado: tudo deriva de t, das cenas e da semente. As imagens sao carregadas UMA vez em criar();
// o palco espera `pronto` antes do primeiro quadro.
(function () {
  'use strict';
  const PRESETS = {
    zack: {
      trans: 0.12, tipos_trans: ['zoom', 'whip', 'zoom', 'flash'], flash: 0.22,
      fundo: ['#9DD3E6', '#6FB6D0'], push: 0.05,
      leg: { px: 70, y: 0.78, por_vez: 3, max_chars: 20, caixa: false }
    },
    pordentro: {
      trans: 0.25, tipos_trans: ['dissolve', 'atraves', 'dissolve'], flash: 0,
      fundo: ['#6FE3E6', '#3CC8CD'], push: 0.045,
      leg: { px: 68, y: 0.67, por_vez: 1, max_chars: 99, caixa: true }
    }
  };

  function urlDe(s) {
    s = String(s || '');
    if (!s) return '';
    if (/^(data:|https?:|file:)/.test(s)) return s;
    if (s[0] === '/') return 'file:' + '/'.repeat(2) + encodeURI(s);
    return s;
  }

  function criar(tela, spec, U) {
    const c = tela.getContext('2d'), W = spec.w, H = spec.h;
    const P = PRESETS[spec.preset] || PRESETS.zack;
    const cenas = spec.cenas, N = cenas.length;
    const rnd = U.rng(String(spec.semente || spec.fila_id || 'realce') + '|realce');
    /* sorteios fixos por cena (antes de qualquer quadro: o quadro nao consome o rng) */
    const sorte = cenas.map(() => ({ a: rnd(), b: rnd(), c: rnd(), d: rnd() }));

    /* imagens: uma por caminho distinto */
    const imgs = new Map();
    const cargas = [];
    cenas.forEach((cn) => {
      const u = urlDe(cn.imagem);
      if (!u || imgs.has(u)) return;
      const im = new Image();
      /* URL remota: pede CORS para o canvas nao ficar "sujo" (toDataURL falharia); o montar_web ja' baixa tudo */
      if (/^https?:/.test(u)) im.crossOrigin = 'anonymous';
      const reg = { im, ok: false };
      imgs.set(u, reg);
      cargas.push(new Promise((res) => {
        im.onload = () => { reg.ok = im.naturalWidth > 0; res(); };
        im.onerror = () => { console.log('[realce] imagem nao carregou: ' + u.slice(0, 120)); res(); };
        im.src = u;
      }));
    });
    /* tamanho da legenda em px de um quadro 1080x1920, proporcional a altura real (previa 540x960 saia o dobro) */
    const FONTE_LEG = '800 ' + Math.round(P.leg.px * H / 1920) + 'px Montserrat';
    const fontes = [FONTE_LEG];
    const pronto = Promise.all([
      Promise.all(cargas),
      Promise.all(fontes.map((f) => (document.fonts && document.fonts.load ? document.fonts.load(f).catch(() => null) : null)))
    ]).then(() => {
      const falhas = [...imgs.values()].filter((r) => !r.ok).length;
      if (falhas) console.log('[realce] ' + falhas + ' imagem(ns) sem carga; plano usa a vizinha ou o fundo de estudio');
    });

    function imagemDa(i) {
      /* a do plano; se falhou, a do plano anterior mais proximo que carregou (reenquadrada); senao a seguinte */
      const r0 = imgs.get(urlDe(cenas[i].imagem));
      if (r0 && r0.ok) return { im: r0.im, reuso: false };
      for (let d = 1; d < N; d++) {
        for (const j of [i - d, i + d]) {
          if (j < 0 || j >= N) continue;
          const r = imgs.get(urlDe(cenas[j].imagem));
          if (r && r.ok) return { im: r.im, reuso: true };
        }
      }
      return null;
    }

    function fundoEstudio(g) {
      const gr = g.createRadialGradient(W * 0.5, H * 0.42, H * 0.05, W * 0.5, H * 0.5, H * 0.75);
      gr.addColorStop(0, P.fundo[0]); gr.addColorStop(1, P.fundo[1]);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
    }

    /* camera do plano i no tempo local `l` (s) de um plano de duracao `d`: escala, deslocamento (px), espelho */
    function camera(i, l, d) {
      const cn = cenas[i], s = sorte[i], enq = cn.enq || {};
      const cam = String(cn.camera || ['push', 'pan_e', 'push', 'pan_d', 'pull'][i % 5]);
      const k = U.clamp(l / Math.max(0.3, d), -0.5, 1.6);
      const base = 1.06 * (Number(enq.zoom) || 1);
      const r = P.push;
      let esc = base, dx = 0, dy = 0;
      /* foco levemente acima do centro: rosto/objeto costuma estar no terco superior */
      const fx = Array.isArray(enq.foco) ? Number(enq.foco[0]) || 0 : (s.a - 0.5) * 0.06;
      const fy = Array.isArray(enq.foco) ? Number(enq.foco[1]) || 0 : -0.02 + (s.b - 0.5) * 0.04;
      if (cam === 'pull') {
        esc = base * (1 + r * Math.max(0, d - l) + 0.02);
      } else if (cam === 'pan_e' || cam === 'pan_d') {
        esc = base * 1.10 * (1 + r * 0.35 * l);
        const dir = cam === 'pan_e' ? 1 : -1;
        const amp = W * 0.045;
        const e = k * 0.85 + 0.15 * U.suave(k);
        dx = dir * U.lerp(amp, -amp, e);
      } else if (cam === 'mergulho') {
        /* entra pela pele: acelera no fim do plano */
        esc = base * (1 + r * 0.6 * l + 0.55 * Math.pow(U.clamp(k, 0, 1.6), 2.2));
      } else {
        /* push: dolly-in continuo (exponencial = velocidade constante percebida) */
        esc = base * Math.exp(r * l);
      }
      /* respiracao de camera na mao, minima */
      dx += Math.sin(l * 1.3 + s.c * 6) * 3; dy += Math.cos(l * 1.1 + s.d * 6) * 3;
      return { esc, dx, dy, fx, fy, espelho: !!enq.espelho };
    }

    function desenhaPlano(g, i, l, d, extra) {
      const fonte = imagemDa(i);
      const cam = camera(i, l, d);
      const ex = extra || {};
      g.save();
      g.globalAlpha = ex.alfa == null ? 1 : ex.alfa;
      if (!fonte) { fundoEstudio(g); g.restore(); return; }
      const im = fonte.im, iw = im.naturalWidth, ih = im.naturalHeight;
      const cobre = Math.max(W / iw, H / ih);
      let esc = cobre * cam.esc * (ex.zoom || 1);
      if (fonte.reuso && !(cenas[i].enq)) esc *= 1.35;   /* reuso sem enquadramento pedido: outro recorte */
      esc = Math.max(esc, cobre * 1.002);
      const dw = iw * esc, dh = ih * esc;
      /* o foco (fx, fy em fracao da imagem a partir do centro) vai ao centro da tela, sem mostrar borda */
      let x = W / 2 - dw / 2 - cam.fx * dw + cam.dx;
      let y = H / 2 - dh / 2 - cam.fy * dh + cam.dy;
      x = U.clamp(x, W - dw, 0) + (ex.dx || 0); y = U.clamp(y, H - dh, 0) + (ex.dy || 0);
      const espelho = cam.espelho || (fonte.reuso && !(cenas[i].enq));
      if (espelho) { g.translate(W, 0); g.scale(-1, 1); }
      if (ex.borrao && ex.borrao > 0.5) {
        /* whip: rastro horizontal barato (copias deslocadas) */
        const n = 5;
        for (let j = 0; j < n; j++) {
          g.globalAlpha = (ex.alfa == null ? 1 : ex.alfa) * (j === 0 ? 1 : 0.28);
          g.drawImage(im, x + (j - (n - 1) / 2) * ex.borrao, y, dw, dh);
        }
      } else {
        g.drawImage(im, x, y, dw, dh);
      }
      g.restore();
    }

    function tipoTransicao(i) {
      const a = cenas[i - 1] || {}, b = cenas[i] || {};
      if (spec.preset === 'pordentro') {
        /* o roteiro manda o tipo do plano em `acao` (close|macro|corte_anatomico|cena); `tipo` tambem vale */
        const dentro = (x) => ['macro', 'corte_anatomico'].includes(String(x.tipo || x.acao || ''));
        if (!dentro(a) && dentro(b)) return 'atraves';
        if (dentro(a) && !dentro(b)) return 'sai';
      }
      return P.tipos_trans[Math.floor(sorte[i].c * P.tipos_trans.length) % P.tipos_trans.length];
    }

    function quadro(t) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
      const { i } = U.cenaEm(spec, t);
      const cn = cenas[i], d = cn.fim - cn.ini, l = t - cn.ini;
      const T = P.trans;
      const p = i > 0 ? U.clamp(l / T, 0, 1) : 1;
      if (p < 1) {
        const tipo = tipoTransicao(i), ant = cenas[i - 1], da = ant.fim - ant.ini, la = t - ant.ini;
        const e = U.suave(p);
        if (tipo === 'whip') {
          const dir = sorte[i].d < 0.5 ? 1 : -1;
          desenhaPlano(c, i - 1, la, da, { dx: -dir * W * 0.6 * e, borrao: 40 * Math.sin(Math.PI * p) + 1 });
          desenhaPlano(c, i, l, d, { dx: dir * W * 0.6 * (1 - e), borrao: 40 * Math.sin(Math.PI * p) + 1, alfa: U.clamp(p * 1.6, 0, 1) });
        } else if (tipo === 'atraves' || tipo === 'zoom') {
          /* zoom-through: o plano que sai cresce e some; o que entra chega de perto */
          const forte = tipo === 'atraves' ? 0.9 : 0.35;
          desenhaPlano(c, i - 1, la, da, { zoom: 1 + forte * e });
          desenhaPlano(c, i, l, d, { zoom: 1 + forte * 0.45 * (1 - e), alfa: e });
        } else if (tipo === 'sai') {
          desenhaPlano(c, i - 1, la, da, { zoom: 1 - 0.12 * e });
          desenhaPlano(c, i, l, d, { zoom: 1.25 - 0.25 * e, alfa: e });
        } else {
          desenhaPlano(c, i - 1, la, da, {});
          desenhaPlano(c, i, l, d, { alfa: e });
        }
        /* flash leve no meio do corte (zack) */
        const fl = P.flash * (tipo === 'flash' ? 2.2 : 1) * Math.max(0, 1 - Math.abs(2 * p - 1));
        if (fl > 0.01) { c.globalAlpha = Math.min(0.6, fl); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
      } else {
        desenhaPlano(c, i, l, d, {});
      }
      legenda(t);
    }

    /* LEGENDA: grupos fixos de palavras (nao reflui por quadro), quebrando em pontuacao e na troca de plano */
    const grupos = (() => {
      const pw = (spec.palavras || []).filter((p) => p && String(p.palavra || '').trim());
      const out = [];
      let atual = [];
      const fecha = () => { if (atual.length) out.push(atual); atual = []; };
      pw.forEach((p, k) => {
        const txt = String(p.palavra).trim();
        const chars = atual.map((q) => q.palavra).join(' ').length + txt.length + 1;
        const cenaDe = (x) => cenas.findIndex((cn) => x.ini >= cn.ini - 0.05 && x.ini < cn.fim);
        if (atual.length && (atual.length >= P.leg.por_vez || chars > P.leg.max_chars || cenaDe(p) !== cenaDe(atual[0]))) fecha();
        atual.push(p);
        if (/[.,;:!?…]$/.test(txt) && P.leg.por_vez > 1 && atual.length >= 2) fecha();
        if (k === pw.length - 1) fecha();
      });
      return out.map((g, j) => ({ txt: g.map((q) => q.palavra).join(' '), ini: g[0].ini, fim: g[g.length - 1].fim, prox: null, j }));
    })();
    grupos.forEach((g, j) => { g.prox = grupos[j + 1] ? grupos[j + 1].ini : g.fim + 0.4; });

    function limpa(s) {
      /* emoji nao tem fonte no Chrome do render; aspas/travessao de borda saem */
      return String(s).replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/^[«"“(\-—]+|[»"”)\-—]+$/g, '').trim();
    }

    function legenda(t) {
      let g = null;
      for (const x of grupos) { if (t >= x.ini - 0.03 && t < Math.min(x.prox, x.fim + 0.5)) { g = x; break; } }
      if (!g) return;
      let txt = limpa(g.txt);
      if (P.leg.caixa) txt = txt.toLocaleUpperCase(spec.idioma || 'es');
      txt = txt.replace(/[.,;:]+$/, '');
      if (!txt) return;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.font = FONTE_LEG; c.textAlign = 'center'; c.textBaseline = 'middle';
      const maxW = W * 0.84, w = c.measureText(txt).width;
      const esc = w > maxW ? maxW / w : 1;
      const y = H * P.leg.y;
      const ent = U.clamp((t - g.ini + 0.03) / 0.06, 0, 1);
      c.translate(W / 2, y); c.scale(esc, esc);
      c.globalAlpha = ent;
      c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 14 * H / 1920; c.shadowOffsetX = 0; c.shadowOffsetY = 3 * H / 1920;
      c.fillStyle = '#FFFFFF';
      c.fillText(txt, 0, 0);
      /* segunda passada sem sombra: branco limpo por cima */
      c.shadowColor = 'transparent'; c.fillText(txt, 0, 0);
      c.restore();
    }

    return { quadro, pronto, _grupos: grupos, _camera: camera };
  }

  window.MOTORES = window.MOTORES || {};
  window.MOTORES.realce = { criar, PRESETS };
})();
