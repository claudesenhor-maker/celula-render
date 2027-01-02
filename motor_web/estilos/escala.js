// ESCALA -- comparacao de tamanhos em 3D (22/10, ordem do dono: um nicho e um
// motor por canal). "Qual o tamanho de...", "e se X fosse do tamanho de Y".
//
// `spec.itens`: os objetos do video em ordem, cada um com a ALTURA REAL em
// metros. Eles ficam lado a lado no mesmo chao, na mesma escala, e cada cena
// enquadra ate' o item `alvo` -- a camera recua (ou avanca) o quanto precisa, de
// 1 cm a milhares de km. O objeto vem de uma peca pronta (`modelo`) ou e'
// DESCRITO pela IA em formas (`partes`, o mesmo formato do motor mecanismo);
// nada e' executado como codigo.
//   item: { nome, tamanho_m (a MAIOR dimensao; altura_m tambem vale), cor, modelo?: "pessoa|arvore|predio|torre|montanha|esfera|cubo|cilindro|cone",
//           partes?: [{forma, cor, pos, tam, giro}] (unidade: a altura do item = 1) }
//   cena: { texto, alvo: indice|nome, hud? }
//
// CONTRATO (comum.js): `quadro(t)` sem estado entre quadros.
(function () {
  'use strict';
  function criar(tela, spec, U) {
    const T = window.THREE, c = tela.getContext('2d'), W = spec.w, H = spec.h;
    const gl = document.createElement('canvas'); gl.width = W; gl.height = H;
    const R = new T.WebGLRenderer({ canvas: gl, antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true }); R.setSize(W, H, false);
    const cam = new T.PerspectiveCamera(36, W / H, 0.001, 1e8);
    const sc = new T.Scene();
    const nevoa=new T.Fog('#DDEFFF',10,100);sc.fog=nevoa;
    const num = (v, a, b, p) => { const x = Number(v); return Number.isFinite(x) ? U.clamp(x, a, b) : p; };
    const vet = (v, a, b, p) => [0, 1, 2].map((i) => num(Array.isArray(v) ? v[i] : undefined, a, b, p[i]));
    const corOk = (x, p) => (/^#[0-9a-fA-F]{3,6}$/.test(String(x || '')) ? x : p);
    // 23/10 (pedido do dono: 3D "mais detalhista e com fundo"): luz realista,
    // formas lisas e materiais de comum3d.js; ceu com nuvens; modelos prontos
    // com o detalhe que faz cada coisa ser reconhecida de longe.
    const T3 = !!window.U3;
    if (T3) U3.estudio(R, sc, T, { exposicao: 0.86 });
    const FB = { caixa: () => new T.BoxGeometry(1, 1, 1), esfera: () => new T.IcosahedronGeometry(0.5, 2), cone: () => new T.ConeGeometry(0.5, 1, 9),
      cilindro: () => new T.CylinderGeometry(0.5, 0.5, 1, 14), icosa: () => new T.IcosahedronGeometry(0.5, 0), toro: () => new T.TorusGeometry(0.4, 0.12, 8, 20),
      piramide: () => new T.ConeGeometry(0.6, 1, 4) };
    const F = Object.assign(FB, T3 ? U3.formas(T) : {});
    // v9 (14/11 noite, dono: "ja foi solicitado melhorar os detalhes dos objetos e ainda nao foi feito"). TRES causas no motor,
    // nao nos modelos: (1) o material 'vidro' e' 68% transparente -- janela escura sobre a lataria SUMIA (onibus liso, casa
    // sem janela, Empire State branco); aqui vidro e' OPACO e brilhante. (2) 'metal' (metalness 0,9) refletia a sala branca e
    // lavava a cor da pintura; lataria agora e' tinta. (3) exposicao 1,1 + sol 1,5 estouravam o claro (tudo pastel).
    const M0 = (cor, tipo) => (T3 ? U3.material(T, cor, tipo || 'plastico') : new T.MeshStandardMaterial({ color: cor, roughness: 0.75, metalness: 0.05, flatShading: true }));
    const M = (cor, tipo) => {
      if (!T3) return M0(cor, tipo);
      if (tipo === 'vidro') { const m = new T.MeshStandardMaterial({ color: cor, roughness: 0.12, metalness: 0.35, envMap: U3._env, envMapIntensity: 0.55 }); m.color.convertSRGBToLinear(); return m; }
      if (tipo === 'metal') { const m = U3.material(T, cor, 'plastico'); m.roughness = 0.4; m.metalness = 0.18; m.envMap = U3._env; m.envMapIntensity = 0.35; return m; }
      return M0(cor, tipo);
    };
    // FACHADA: textura de parede com grade de janelas (algumas acesas), para predio que antes era bloco liso
    const _fach = new Map();
    function fachada(parede, cols, lins, opc) {
      const o = opc || {}, key = [parede, cols, lins, o.vidro || '', o.faixa ? 1 : 0].join('|'); if (_fach.has(key)) return _fach.get(key);
      const cw = 22, ch = 26, cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = lins * ch; const g = cv.getContext('2d'), r = U.rng('fach' + key);
      g.fillStyle = parede; g.fillRect(0, 0, cv.width, cv.height);
      for (let y = 0; y < lins; y++) for (let x = 0; x < cols; x++) {
        const q = r(); g.fillStyle = o.vidro ? (q > 0.8 ? '#CFE6F5' : q > 0.4 ? o.vidro : '#4E7391') : (q > 0.72 ? '#FFE9A8' : q > 0.3 ? '#31465C' : '#47627C');
        if (o.faixa) g.fillRect(x * cw, y * ch + 5, cw, ch - 9); else g.fillRect(x * cw + 5, y * ch + 5, cw - 9, ch - 9);
      }
      g.fillStyle = 'rgba(0,0,0,0.16)'; for (let y = 0; y < lins; y++) g.fillRect(0, y * ch, cv.width, 2);
      const t = new T.CanvasTexture(cv); if (T3) t.encoding = T.sRGBEncoding; t.anisotropy = 4; _fach.set(key, t); return t;
    }
    const comFachada = (m, parede, cols, lins, opc) => { const mt = new T.MeshStandardMaterial({ map: fachada(parede, cols, lins, opc), roughness: opc && opc.vidro ? 0.2 : 0.7, metalness: opc && opc.vidro ? 0.3 : 0, envMap: opc && opc.vidro ? U3._env : null, envMapIntensity: 0.5 }); m.material = mt; return m; };
    // ceu e chao
    sc.background = T3 ? U3.ceu(T, 11) : new T.Color('#9CCBF2');
    sc.add(new T.HemisphereLight('#ffffff', '#6b7a5a', T3 ? 0.5 : 0.75));
    const sol = new T.DirectionalLight('#FFF6E8', T3 ? 1.25 : 0.8); sol.position.set(0.5, 1, 0.8); sc.add(sol); sc.add(sol.target);
    if (T3) { sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.02; }
    // janelas acesas do predio (textura)
    function janelas(cor) {
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256; const g = cv.getContext('2d'); const r = U.rng(9);
      g.fillStyle = cor; g.fillRect(0, 0, 64, 256);
      for (let y = 6; y < 250; y += 14) for (let x = 5; x < 60; x += 12) { g.fillStyle = r() > 0.35 ? '#FFE9A8' : '#3C5068'; g.fillRect(x, y, 8, 9); }
      const t = new T.CanvasTexture(cv); if (T3) t.encoding = T.sRGBEncoding; return t;
    }
    // MODELOS PRONTOS, na unidade "altura (ou comprimento) = 1"
    function pecaPronta(nome, cor, tamM) {
      const g = new T.Group();
      const add = (forma, c2, p, sz, giro, mat) => { const m = new T.Mesh((F[forma] || F.caixa)(), M(c2, mat)); m.position.set(...p); m.scale.set(...sz);
        if (giro) m.rotation.set(...giro.map((a) => (a * Math.PI) / 180)); g.add(m); return m; };
      switch (nome) {
        case 'pessoa': {
          // v4 (14/11, dono: "personagens 3D desfigurados e de baixa qualidade"): era cilindro + caixa de sapato + bola de
          // cabeca com 2 pontinhos. Agora proporcao de boneco simpatico (cabeca ~1/5), maos, sapato arredondado, olho com
          // branco e pupila, sorriso, cabelo com franja, manga e cinto. Unidade: altura = 1.
          // v12 (26/11, dono: "os bonecos fazem movimento sem sentido"): o corpo ganhou ARTICULACOES (tronco na cintura,
          // cabeca no pescoco, ombro e cotovelo) para ATUAR -- olhar para cima, recuar, apontar, mao na testa (atuaPessoa).
          const pele = '#E8B996', roupa = '#3E7CB1', calca = '#2F3C55', cab = '#3A2618';
          const em = (pai, forma, c2, p, sz, giro, mat, piv) => { const m = new T.Mesh((F[forma] || F.caixa)(), M(c2, mat)); m.position.set(p[0] - piv[0], p[1] - piv[1], p[2] - piv[2]); m.scale.set(...sz);
            if (giro) m.rotation.set(...giro.map((a) => (a * Math.PI) / 180)); pai.add(m); return m; };
          const grupo = (pai, piv, pivPai) => { const q = new T.Group(); q.position.set(piv[0] - pivPai[0], piv[1] - pivPai[1], piv[2] - pivPai[2]); pai.add(q); return q; };
          const O = [0, 0, 0], PT = [0, 0.45, 0], PC = [0, 0.77, 0];
          for (const l of [-1, 1]) {
            add('capsula', calca, [l * 0.05, 0.25, 0], [0.085, 0.42, 0.09], null, 'tecido');
            add('esfera', '#1E1E22', [l * 0.05, 0.03, 0.025], [0.085, 0.06, 0.15], null, 'borracha');
          }
          const tronco = grupo(g, PT, O);
          em(tronco, 'capsula', roupa, [0, 0.6, 0], [0.27, 0.34, 0.19], null, 'tecido', PT);
          em(tronco, 'cilindro', '#22283A', [0, 0.45, 0], [0.25, 0.03, 0.18], null, 'borracha', PT);
          em(tronco, 'cilindro', pele, [0, 0.765, 0], [0.06, 0.05, 0.06], null, null, PT);
          const bracos = {};
          for (const l of [-1, 1]) {
            const PO = [l * 0.14, 0.69, 0], PE = [l * 0.163, 0.535, 0.003];
            const ombro = grupo(tronco, PO, PT);
            em(ombro, 'capsula', roupa, [l * 0.15, 0.6, 0], [0.075, 0.2, 0.075], [0, 0, l * 8], 'tecido', PO);
            const cot = grupo(ombro, PE, PO);
            em(cot, 'capsula', pele, [l * 0.168, 0.47, 0.005], [0.058, 0.18, 0.058], [0, 0, l * 5], null, PE);
            em(cot, 'esfera', pele, [l * 0.175, 0.385, 0.01], [0.06, 0.068, 0.05], null, null, PE);
            bracos[l] = { ombro, cot, S: new T.Vector3(PO[0], PO[1] - PT[1], PO[2]), E: new T.Vector3(PE[0], PE[1] - PT[1], PE[2]), H: new T.Vector3(l * 0.175, 0.37 - PT[1], 0.01) };   /* no espaco do tronco */
          }
          const cabeca = grupo(tronco, PC, PT); cabeca.rotation.order = 'YXZ';
          const ec = (forma, c2, p, sz, giro, mat) => em(cabeca, forma, c2, p, sz, giro, mat, PC);
          ec('esfera', pele, [0, 0.88, 0], [0.2, 0.21, 0.19]);
          for (const l of [-1, 1]) {
            ec('esfera', pele, [l * 0.098, 0.875, 0], [0.03, 0.045, 0.03]);
            ec('esfera', '#FFFFFF', [l * 0.04, 0.9, 0.085], [0.032, 0.038, 0.016], null, 'ceramica');
            ec('esfera', '#1A1410', [l * 0.04, 0.898, 0.093], [0.018, 0.022, 0.01]);
            ec('capsula', cab, [l * 0.042, 0.94, 0.086], [0.012, 0.03, 0.01], [0, 0, 90 + l * 10]);
          }
          ec('esfera', '#D9A07E', [0, 0.873, 0.097], [0.022, 0.02, 0.018]);
          const boca = ec('capsula', '#8A2E2E', [0, 0.848, 0.09], [0.011, 0.045, 0.01], [0, 0, 90]);
          ec('meia_esfera', cab, [0, 0.905, -0.012], [0.205, 0.16, 0.2], [-22, 0, 0], 'tecido');
          ec('capsula', cab, [0.015, 0.968, 0.07], [0.03, 0.13, 0.03], [0, 0, 80], 'tecido');
          g.userData.rig = { tronco, cabeca, bracos, boca };
          break; }
        case 'roda_gigante': {
          // v4 (14/11): a IA descrevia a London Eye como um anel DEITADO num tripe. Modelo pronto: aro em pe, raios,
          // 16 cabines, cubo, cavalete em A e base. Unidade: altura = 1.
          const aco = '#E9EEF3', R0 = 0.44, cy = 0.53;
          const aro = new T.Mesh(new T.TorusGeometry(R0, 0.012, 8, 72), M(aco, 'metal')); aro.position.y = cy; g.add(aro);
          const aro2 = new T.Mesh(new T.TorusGeometry(R0 * 0.97, 0.006, 6, 72), M(aco, 'metal')); aro2.position.set(0, cy, 0.03); g.add(aro2);
          for (let k = 0; k < 16; k++) { const an = (k / 16) * Math.PI * 2;
            const r = new T.Mesh(new T.CylinderGeometry(0.0035, 0.0035, R0, 4), M(aco, 'metal')); r.position.set(Math.cos(an) * R0 / 2, cy + Math.sin(an) * R0 / 2, 0.015); r.rotation.z = an - Math.PI / 2; g.add(r);
            const cab = new T.Mesh(new T.SphereGeometry(0.028, 12, 8), M(k % 4 ? '#BFE3F2' : (cor || '#E8473C'), 'vidro')); cab.scale.set(1, 0.75, 1.3); cab.position.set(Math.cos(an) * (R0 + 0.02), cy + Math.sin(an) * (R0 + 0.02), 0.02); g.add(cab); }
          const cubo = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.08, 16), M('#9AA5B1', 'metal')); cubo.rotation.x = Math.PI / 2; cubo.position.set(0, cy, 0.02); g.add(cubo);
          for (const l of [-1, 1]) for (const zz of [-0.09, 0.12]) { const p = new T.Mesh(new T.CylinderGeometry(0.008, 0.012, cy * 1.08, 8), M('#C9D2DB', 'metal')); p.position.set(l * 0.13, cy / 2, zz); p.rotation.z = l * 0.24; g.add(p); }
          const base = new T.Mesh(new T.BoxGeometry(0.42, 0.02, 0.32), M('#8E8E8E', 'concreto')); base.position.y = 0.01; g.add(base);
          break; }
        case 'arvore':
          add('cilindro', '#6E4A2C', [0, 0.22, 0], [0.07, 0.44, 0.07], null, 'madeira');
          add('esfera', cor || '#4E9A5C', [0, 0.55, 0], [0.5, 0.4, 0.5]); add('esfera', cor || '#5DAA66', [-0.1, 0.72, 0.05], [0.4, 0.34, 0.4]);
          add('esfera', cor || '#6BBA70', [0.08, 0.86, -0.03], [0.3, 0.26, 0.3]); break;
        case 'predio': {
          const m = new T.Mesh(F.caixa_viva ? F.caixa_viva() : F.caixa(), T3 ? U3.material(T, '#ffffff', 'ceramica') : M('#A8B8C8'));
          comFachada(m, cor || '#B9C3CE', 7, 22); m.position.set(0, 0.5, 0); m.scale.set(0.3, 1, 0.3); g.add(m);
          add('caixa', '#6F7C8A', [0, 1.01, 0], [0.32, 0.02, 0.32], null, 'metal'); add('caixa', '#9AA7B4', [0.05, 1.04, 0.04], [0.08, 0.05, 0.08], null, 'metal');
          add('cilindro', '#C8CED4', [-0.06, 1.08, -0.05], [0.006, 0.14, 0.006], null, 'aco'); break; }
        case 'torre':
          // pernas que se juntam no alto (topo de cada uma inclina para o centro)
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => add('cilindro', cor || '#8A6A55', [sx * 0.105, 0.3, sz * 0.105], [0.028, 0.62, 0.028], [-sz * 9, 0, sx * 9], 'aco'));
          add('caixa', cor || '#8A6A55', [0, 0.32, 0], [0.2, 0.02, 0.2], null, 'aco'); add('caixa', cor || '#8A6A55', [0, 0.6, 0], [0.12, 0.02, 0.12], null, 'aco');
          add('piramide', cor || '#8A6A55', [0, 0.78, 0], [0.12, 0.36, 0.12], null, 'aco'); add('cilindro', '#C8CED4', [0, 0.98, 0], [0.008, 0.06, 0.008], null, 'aco'); break;
        case 'montanha':
          add('cone', cor || '#7C7466', [0, 0.5, 0], [2.4, 1, 2.4], null, 'pedra'); add('cone', '#8A8274', [0.9, 0.3, 0.3], [1.3, 0.6, 1.3], null, 'pedra');
          if (!(tamM < 3000)) add('cone', '#F4F7FA', [0, 0.87, 0], [0.62, 0.27, 0.62], null, 'ceramica');   /* 24/12: Corcovado (710 m) saia com neve */
          add('cone', '#6E8F5E', [-0.6, 0.12, 0.5], [1.6, 0.24, 1.6], null, 'pedra'); break;
        case 'casa':
          add('caixa', cor || '#E9D8B4', [0, 0.32, 0], [0.9, 0.64, 0.7], null, 'ceramica'); add('piramide', '#A2412F', [0, 0.82, 0], [0.88, 0.38, 0.72], [0, 45, 0], 'ceramica');
          add('caixa', '#6B4226', [0, 0.17, 0.355], [0.16, 0.34, 0.02], null, 'madeira');
          add('caixa', '#8FC2E6', [-0.28, 0.4, 0.355], [0.16, 0.14, 0.02], null, 'vidro'); add('caixa', '#8FC2E6', [0.28, 0.4, 0.355], [0.16, 0.14, 0.02], null, 'vidro'); break;
        case 'carro':
          add('caixa', cor || '#D23A3A', [0, 0.16, 0], [1, 0.18, 0.42], null, 'metal'); add('caixa', cor || '#D23A3A', [-0.05, 0.3, 0], [0.55, 0.16, 0.38], null, 'metal');
          add('caixa', '#24313E', [-0.05, 0.31, 0], [0.5, 0.12, 0.39], null, 'vidro');
          [[-0.32, 0.21], [0.32, 0.21], [-0.32, -0.21], [0.32, -0.21]].forEach(([x, z]) => { add('cilindro', '#1B1B1E', [x, 0.08, z], [0.16, 0.06, 0.16], [90, 0, 0], 'borracha'); add('cilindro', '#B9C0C7', [x, 0.08, z * 1.08], [0.08, 0.02, 0.08], [90, 0, 0], 'cromado'); }); break;
        case 'onibus': {   // v3 (13/11): era uma caixa amarela com 2 rodas; agora janelas, porta, para-brisa, faixa, 6 rodas
          const cb = cor || '#F2B705';
          add('caixa', cb, [0, 0.19, 0], [1, 0.27, 0.22], null, 'metal'); add('caixa', '#FFFFFF', [0, 0.335, 0], [0.98, 0.02, 0.21], null, 'metal');
          for (let k = 0; k < 7; k++) add('caixa', '#2C3A48', [-0.36 + k * 0.105, 0.24, 0.111], [0.085, 0.085, 0.004], null, 'vidro');
          add('caixa', '#2C3A48', [0.497, 0.22, 0], [0.006, 0.13, 0.19], null, 'vidro');
          add('caixa', '#2C3A48', [0.42, 0.17, 0.111], [0.06, 0.17, 0.004], null, 'vidro');
          add('caixa', '#1B1B1E', [0, 0.11, 0.111], [1, 0.012, 0.003], null, 'metal');
          add('caixa', '#FFE9A8', [0.5, 0.1, 0.07], [0.006, 0.025, 0.04], null, 'vidro'); add('caixa', '#FFE9A8', [0.5, 0.1, -0.07], [0.006, 0.025, 0.04], null, 'vidro');
          [-0.38, -0.26, 0.34].forEach((x) => [0.112, -0.112].forEach((z) => { add('cilindro', '#1B1B1E', [x, 0.05, z], [0.1, 0.035, 0.1], [90, 0, 0], 'borracha'); add('cilindro', '#B9C0C7', [x, 0.05, z * 1.06], [0.05, 0.01, 0.05], [90, 0, 0], 'cromado'); }));
          break; }
        case 'aviao':
          add('capsula', cor || '#F2F4F7', [0, 0.12, 0], [0.14, 1.6, 0.14], [0, 0, 90], 'metal'); add('lamina', cor || '#E1E5EA', [0.02, 0.1, 0], [0.18, 1, 1], null, 'metal');
          add('lamina', cor || '#E1E5EA', [0.44, 0.12, 0], [0.08, 0.5, 0.36], null, 'metal'); add('lamina', '#2F6FC4', [0.45, 0.2, 0], [0.14, 1, 0.18], [90, 0, 0], 'metal');
          add('cilindro', '#9AA3AD', [-0.05, 0.05, 0.2], [0.06, 0.12, 0.06], [0, 0, 90], 'metal'); add('cilindro', '#9AA3AD', [-0.05, 0.05, -0.2], [0.06, 0.12, 0.06], [0, 0, 90], 'metal'); break;
        case 'navio':
          add('caixa', cor || '#24313E', [0, 0.06, 0], [1, 0.12, 0.16], null, 'metal'); add('caixa', '#B33A2F', [0, 0.01, 0], [1, 0.02, 0.165], null, 'metal');
          add('caixa', '#F2F4F7', [0.3, 0.17, 0], [0.18, 0.1, 0.13], null, 'metal'); add('caixa', '#D88A3A', [-0.3, 0.16, 0], [0.4, 0.08, 0.12], null, 'metal');
          add('cilindro', '#2B2B2B', [0.34, 0.25, 0], [0.04, 0.08, 0.04], null, 'metal'); break;
        case 'foguete':
          add('cilindro', cor || '#F2F4F7', [0, 0.45, 0], [0.12, 0.7, 0.12], null, 'metal'); add('cone', cor || '#F2F4F7', [0, 0.88, 0], [0.12, 0.18, 0.12], null, 'metal');
          add('cilindro', '#2B2B2B', [0, 0.32, 0], [0.122, 0.02, 0.122], null, 'metal');
          [0, 120, 240].forEach((a) => add('lamina', '#B33A2F', [Math.sin((a * Math.PI) / 180) * 0.07, 0.12, Math.cos((a * Math.PI) / 180) * 0.07], [0.12, 0.18, 0.03], [0, a, 0], 'metal'));
          add('cone', '#5A5F66', [0, 0.06, 0], [0.09, 0.08, 0.09], [180, 0, 0], 'aco'); break;
        case 'disco': {   // v3: espelho de telescopio, prato, moeda, roda -- disco EM PE de frente para a camera
          add('cilindro', '#DCE6F0', [0, 0.5, 0], [1, 0.05, 1], [90, 0, 0], 'cromado');
          add('toro', '#AAB4BF', [0, 0.5, 0.0], [1.22, 1.22, 0.25], null, 'aco');
          add('cilindro', '#59616B', [0, 0.5, 0.03], [0.1, 0.06, 0.1], [90, 0, 0], 'metal');
          add('caixa', '#3A4250', [0, 0.02, 0], [0.5, 0.04, 0.2], null, 'metal'); break; }
        case 'esfera': add('esfera', cor || '#5DAA5A', [0, 0.5, 0], [1, 1, 1], null, 'pedra'); break;
        case 'cubo': add('caixa', cor || '#E2574C', [0, 0.5, 0], [1, 1, 1]); break;
        case 'cone': add('cone', cor || '#F2B705', [0, 0.5, 0], [0.8, 1, 0.8]); break;
        default: add('cilindro', cor || '#B8C4D0', [0, 0.5, 0], [0.4, 1, 0.4]);
      }
      return g;
    }
    // ---------- MODELOS DETALHADOS v7 (14/11, dono: "nos objetos grandes trabalhe mais nos detalhes de cada objeto, o maximo
    // possivel"). Os itens mais usados pelo canal (Burj Khalifa, Torre Eiffel, planetas, 747, Everest, baleia, Titanic,
    // Empire State, Saturno V, casa, estatuas) ganham modelo proprio, escolhido pelo NOME (antes `modelo: esfera/torre`
    // do roteiro ganhava: a Terra era uma bola lisa, a Eiffel um palito). Unidade: altura (ou comprimento) = 1.
    function texturaPlaneta(tipo) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const g = cv.getContext('2d'), r = U.rng('pl:' + tipo);
      const ruido = (n, f) => { for (let k = 0; k < n; k++) f(r() * 512, r() * 256, r()); };
      if (tipo === 'terra') {
        g.fillStyle = '#1E5FA8'; g.fillRect(0, 0, 512, 256);
        ruido(46, (x, y, q) => { const gr = g.createRadialGradient(x, y, 0, x, y, 18 + q * 46); gr.addColorStop(0, q > 0.6 ? '#C9A85C' : '#4E9A3E'); gr.addColorStop(0.7, '#3E8A36'); gr.addColorStop(1, 'rgba(62,138,54,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, 20 + q * 50, 12 + q * 26, q * 3, 0, Math.PI * 2); g.fill(); });
        g.fillStyle = '#F4F8FB'; g.fillRect(0, 0, 512, 16); g.fillRect(0, 240, 512, 16);
        g.globalAlpha = 0.55; ruido(70, (x, y, q) => { g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(x, y, 14 + q * 30, 3 + q * 5, 0, 0, Math.PI * 2); g.fill(); });
      } else if (tipo === 'sol') {
        const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#FFB43A'); gr.addColorStop(0.5, '#FFD86A'); gr.addColorStop(1, '#FF9A2A'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
        g.globalAlpha = 0.35; ruido(500, (x, y, q) => { g.fillStyle = q > 0.5 ? '#FFF2B0' : '#E8741C'; g.beginPath(); g.arc(x, y, 2 + q * 6, 0, Math.PI * 2); g.fill(); });
      } else if (tipo === 'jupiter' || tipo === 'saturno' || tipo === 'netuno') {
        const cores = { jupiter: ['#D9B48A', '#B07A52', '#EAD7B8', '#9C6A48', '#E8C9A0'], saturno: ['#E8D3A2', '#CDB27A', '#F2E3BC', '#BFA068'], netuno: ['#3B6FD8', '#2E58B8', '#5B8AE8', '#2A4C9E'] }[tipo];
        let y = 0; while (y < 256) { const h = 8 + r() * 22; g.fillStyle = cores[Math.floor(r() * cores.length)]; g.fillRect(0, y, 512, h + 1); y += h; }
        g.globalAlpha = 0.25; for (let k = 0; k < 60; k++) { g.fillStyle = '#FFFFFF'; g.fillRect(r() * 512, r() * 256, 30 + r() * 80, 2); }
        if (tipo === 'jupiter') { g.globalAlpha = 1; g.fillStyle = '#B5523A'; g.beginPath(); g.ellipse(330, 165, 30, 14, 0, 0, Math.PI * 2); g.fill(); }
      } else {   // rochosos com cratera: lua, mercurio, marte, asteroide
        const base = { lua: '#B9B5AC', mercurio: '#9D958A', marte: '#C1643C', asteroide: '#7E756A' }[tipo] || '#A8A29A';
        g.fillStyle = base; g.fillRect(0, 0, 512, 256);
        g.globalAlpha = 0.5; ruido(300, (x, y, q) => { g.fillStyle = q > 0.5 ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(x, y, 3 + q * 12, 0, Math.PI * 2); g.fill(); });
        g.globalAlpha = 0.6; ruido(40, (x, y, q) => { const rr2 = 5 + q * 16; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, rr2, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(0,0,0,0.15)'; g.fill(); });
        if (tipo === 'marte') { g.globalAlpha = 1; g.fillStyle = '#F2EEE8'; g.fillRect(0, 0, 512, 10); }
      }
      const t = new T.CanvasTexture(cv); if (T3) t.encoding = T.sRGBEncoding; return t;
    }
    function modeloV7(nome, cor) {
      const g = new T.Group();
      const add = (forma, c2, p, sz, giro, mat) => { const m = new T.Mesh((F[forma] || F.caixa)(), M(c2, mat)); m.position.set(...p); m.scale.set(...sz);
        if (giro) m.rotation.set(...giro.map((a) => (a * Math.PI) / 180)); g.add(m); return m; };
      const viga = (a, b, esp, c2) => { const d = new T.Vector3().subVectors(b, a), L = d.length(), m = new T.Mesh(F.caixa(), M(c2, 'metal')); m.scale.set(esp, L, esp);
        m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); g.add(m); return m; };
      const P = (x, y, z) => new T.Vector3(x, y, z);
      switch (nome) {
        case 'p_terra': case 'p_sol': case 'p_jupiter': case 'p_netuno': case 'p_lua': case 'p_mercurio': case 'p_marte': case 'p_saturno': {
          const tipo = nome.slice(2), map = texturaPlaneta(tipo);
          const mat = tipo === 'sol' ? new T.MeshBasicMaterial({ map, toneMapped: false }) : new T.MeshStandardMaterial({ map, roughness: 0.85, metalness: 0 });
          const esf = new T.Mesh(new T.SphereGeometry(0.5, 64, 40), mat); esf.position.y = 0.5; esf.rotation.z = 0.41; g.add(esf); g.userData.gira = esf;
          if (tipo === 'terra') { const atm = new T.Mesh(new T.SphereGeometry(0.515, 48, 32), new T.MeshBasicMaterial({ color: '#7FC8FF', transparent: true, opacity: 0.22, side: T.BackSide })); atm.position.y = 0.5; g.add(atm); }
          if (tipo === 'sol') { const halo = new T.Mesh(new T.SphereGeometry(0.58, 48, 32), new T.MeshBasicMaterial({ color: '#FFC24A', transparent: true, opacity: 0.25, toneMapped: false })); halo.position.y = 0.5; g.add(halo); }
          if (tipo === 'saturno') { const an = new T.Mesh(new T.RingGeometry(0.62, 1.0, 96), new T.MeshStandardMaterial({ color: '#D9C49A', side: T.DoubleSide, transparent: true, opacity: 0.85 })); an.rotation.x = Math.PI / 2 - 0.45; an.position.y = 0.5; g.add(an); }
          break; }
        case 'burj': {   // planta em Y que afina em degraus, faixas de vidro e agulha
          const aco = '#C9D3DC', vidro = '#7FA8C8';
          for (let k = 0; k < 14; k++) { const h0 = k * 0.055, f = 1 - k / 15, w = 0.16 * f + 0.02;
            [0, 120, 240].forEach((ang, j) => { if (k > 9 && j !== k % 3) return; const a = (ang * Math.PI) / 180;
              comFachada(add('caixa_viva', vidro, [Math.sin(a) * w * 0.55, h0 + 0.028, Math.cos(a) * w * 0.55], [w * 0.55, 0.056, w * 1.1], [0, ang, 0], 'vidro'), '#9FB4C6', 6, 5, { vidro: k % 2 ? '#6E9CC0' : '#86AFD0', faixa: true }); }); }
          add('cilindro', aco, [0, 0.4, 0], [0.05, 0.8, 0.05], null, 'metal');
          add('cilindro', aco, [0, 0.86, 0], [0.018, 0.28, 0.018], null, 'metal'); add('cone', aco, [0, 1.0, 0], [0.012, 0.02, 0.012], null, 'metal');
          add('cilindro', '#8C8C8C', [0, 0.005, 0], [0.4, 0.01, 0.4], null, 'concreto'); break; }
        case 'eiffel': {   // 4 pernas curvas em trelica, 3 plataformas, arcos, antena
          const bronze = '#7A5A3C', alturas = [0, 0.18, 0.38, 0.62, 0.9];
          const larg = (y) => 0.22 * Math.pow(1 - y, 1.9) + 0.012;
          for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            for (let k = 0; k < 12; k++) { const y0 = k / 12 * 0.9, y1 = (k + 1) / 12 * 0.9, a = P(sx * larg(y0), y0, sz * larg(y0)), b = P(sx * larg(y1), y1, sz * larg(y1));
              viga(a, b, 0.012 * (1 - y0 * 0.7), bronze);
              if (k % 2 === 0) { viga(a, P(-sx * larg(y1), y1, sz * larg(y1)), 0.004, bronze); viga(a, P(sx * larg(y1), y1, -sz * larg(y1)), 0.004, bronze); } } }
          [0.18, 0.38, 0.62].forEach((y, j) => add('caixa', bronze, [0, y, 0], [larg(y) * 2.3, 0.012, larg(y) * 2.3], null, 'metal'));
          add('caixa', '#9A7A5A', [0, 0.92, 0], [0.04, 0.03, 0.04], null, 'metal'); add('cilindro', bronze, [0, 0.97, 0], [0.006, 0.07, 0.006], null, 'metal');
          /* 23/12: MEIO arco em cada face, entre os pes (o toro inteiro no centro parecia uma roda pendurada na torre) */
          { const yb = 0.03, ra = larg(0.1) * 0.86, z = larg(0.09), n = 12, q = (k) => { const g = Math.PI * k / n; return [Math.cos(g) * ra, yb + Math.sin(g) * 0.125]; };
            for (const s of [1, -1]) for (let k = 0; k < n; k++) { const [u0, v0] = q(k), [u1, v1] = q(k + 1);
              viga(P(u0, v0, s * z), P(u1, v1, s * z), 0.009, bronze); viga(P(s * z, v0, u0), P(s * z, v1, u1), 0.009, bronze); } }
          break; }
        case 'empire': {   // recuos art deco, faixas de janela e mastro
          const pedra = '#CFC6B4';
          [[0, 0.32, 0.36], [0.32, 0.18, 0.26], [0.5, 0.18, 0.2], [0.68, 0.08, 0.14], [0.76, 0.06, 0.1]].forEach(([y, h, w]) => {
            comFachada(add('caixa_viva', pedra, [0, y + h / 2, 0], [w, h, w * 0.8], null, 'ceramica'), pedra, Math.max(4, Math.round(w * 40)), Math.max(3, Math.round(h * 90)));
            add('caixa', '#A89F8C', [0, y + h + 0.003, 0], [w * 1.03, 0.006, w * 0.83], null, 'pedra'); });
          add('cilindro', '#B8B8B8', [0, 0.88, 0], [0.03, 0.08, 0.03], null, 'metal'); add('cilindro', '#B8B8B8', [0, 0.96, 0], [0.008, 0.1, 0.008], null, 'metal'); break; }
        case 'baleia': {   // comprimento = 1 (eixo x): corpo, cabeca, nadadeiras, cauda, sulcos, olho
          const azul = cor || '#5B7A99', ventre = '#C9D3DA';
          add('capsula', azul, [0, 0.12, 0], [0.24, 0.98, 0.2], [0, 0, 90]); add('capsula', ventre, [0.05, 0.075, 0], [0.18, 0.7, 0.16], [0, 0, 90]);
          for (let k = 0; k < 7; k++) add('caixa', '#A8B6C2', [0.18 - k * 0.04, 0.035, 0], [0.012, 0.004, 0.12], null);
          add('cone', azul, [-0.48, 0.13, 0], [0.08, 0.16, 0.06], [0, 0, 90]);
          [-1, 1].forEach((s) => { add('esfera', azul, [-0.56, 0.13, s * 0.09], [0.08, 0.02, 0.12], [0, s * 25, 0]); add('esfera', azul, [0.18, 0.06, s * 0.13], [0.12, 0.015, 0.05], [0, s * 30, -20]); });
          add('esfera', '#1A1A1A', [0.36, 0.11, 0.095], [0.012, 0.012, 0.006]); add('cone', azul, [-0.2, 0.235, 0], [0.025, 0.04, 0.012]); break; }
        case 'titanic': {   // casco preto/vermelho, superestrutura branca, 4 chamines, conves, botes
          add('caixa', '#1C1C1C', [0, 0.11, 0], [1, 0.12, 0.11], null, 'metal'); add('caixa', '#A3302A', [0, 0.04, 0], [0.98, 0.05, 0.105], null, 'metal');
          add('cone', '#1C1C1C', [0.52, 0.11, 0], [0.055, 0.04, 0.12], [0, 0, -90], 'metal');
          add('caixa', '#F2F2F2', [-0.02, 0.2, 0], [0.62, 0.06, 0.1], null, 'ceramica'); add('caixa', '#F2F2F2', [-0.02, 0.245, 0], [0.42, 0.03, 0.085], null, 'ceramica');
          for (let k = 0; k < 4; k++) { add('cilindro', '#E8B83A', [-0.22 + k * 0.13, 0.33, 0], [0.032, 0.14, 0.032], [0, 0, 6], 'metal'); add('cilindro', '#1C1C1C', [-0.22 + k * 0.13 + 0.004, 0.395, 0], [0.033, 0.03, 0.033], [0, 0, 6], 'metal'); }
          for (let k = 0; k < 16; k++) add('caixa', '#DDE4EA', [-0.3 + k * 0.04, 0.16, 0.056], [0.02, 0.008, 0.004], null, 'vidro');
          for (let k = 0; k < 8; k++) [-1, 1].forEach((s) => add('capsula', '#FFFFFF', [-0.25 + k * 0.07, 0.235, s * 0.052], [0.012, 0.035, 0.012], [0, 0, 90]));
          add('cilindro', '#8A6A4A', [0.3, 0.38, 0], [0.004, 0.36, 0.004]); add('cilindro', '#8A6A4A', [-0.38, 0.38, 0], [0.004, 0.36, 0.004]); break; }
        case 'b747': {   // comprimento = 1: fuselagem com corcova, asas enflechadas, 4 motores, deriva, janelas
          add('capsula', '#F4F6F8', [0, 0.09, 0], [0.085, 1, 0.085], [0, 0, 90], 'metal'); add('capsula', '#F4F6F8', [0.25, 0.125, 0], [0.065, 0.3, 0.06], [0, 0, 90], 'metal');
          add('caixa', '#2E5EA8', [0, 0.072, 0.043], [0.92, 0.012, 0.002]); add('caixa', '#2E5EA8', [0, 0.072, -0.043], [0.92, 0.012, 0.002]);
          for (let k = 0; k < 24; k++) [-1, 1].forEach((s) => add('caixa', '#2A3A4A', [-0.36 + k * 0.03, 0.105, s * 0.043], [0.01, 0.01, 0.002], null, 'vidro'));
          [-1, 1].forEach((s) => { add('caixa', '#DDE2E6', [0, 0.07, s * 0.24], [0.2, 0.012, 0.42], [0, s * 28, 0], 'metal');
            [0.14, 0.3].forEach((d, j) => add('cilindro', '#B9C0C6', [0.06 - j * 0.04, 0.05, s * d], [0.028, 0.08, 0.028], [0, 0, 90], 'metal'));
            add('caixa', '#DDE2E6', [-0.44, 0.1, s * 0.08], [0.08, 0.008, 0.16], [0, s * 30, 0], 'metal'); });
          add('caixa', '#2E5EA8', [-0.44, 0.19, 0], [0.12, 0.17, 0.008], [0, 0, -20], 'metal'); add('esfera', '#2A3A4A', [0.47, 0.11, 0], [0.03, 0.02, 0.05], null, 'vidro'); break; }
        case 'saturno5': {   // pilha branca com faixas pretas, 5 motores, aletas, torre de escape
          [[0, 0.42, 0.1], [0.42, 0.25, 0.1], [0.67, 0.12, 0.068], [0.79, 0.07, 0.068]].forEach(([y, h, r2], j) => {
            add('cilindro', '#F2F2F2', [0, y + h / 2, 0], [r2 * 2, h, r2 * 2], null, 'ceramica');
            for (let k = 0; k < 4; k++) add('caixa', '#1C1C1C', [Math.cos(k * Math.PI / 2) * r2 * 0.98, y + h * (j ? 0.5 : 0.15), Math.sin(k * Math.PI / 2) * r2 * 0.98], [0.02, h * (j ? 0.25 : 0.2), 0.02], [0, -k * 90, 0]); });
          add('caixa', '#1C1C1C', [0, 0.41, 0], [0.205, 0.02, 0.205]); add('cone', '#F2F2F2', [0, 0.9, 0], [0.13, 0.1, 0.13], null, 'ceramica');
          add('cilindro', '#C0392B', [0, 0.975, 0], [0.012, 0.06, 0.012]);
          for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; add('caixa', '#1C1C1C', [Math.cos(a) * 0.11, 0.04, Math.sin(a) * 0.11], [0.05, 0.08, 0.008], [0, -k * 90 - 45, 0]); add('cone', '#3A3A3A', [Math.cos(a) * 0.05, -0.015, Math.sin(a) * 0.05], [0.04, 0.04, 0.04], [180, 0, 0], 'metal'); }
          add('cone', '#3A3A3A', [0, -0.015, 0], [0.04, 0.04, 0.04], [180, 0, 0], 'metal'); break; }
        case 'everest': {   // macico com varios picos, rocha + neve por altura (cor por vertice)
          const geo = new T.ConeGeometry(0.62, 1, 48, 24), pos = geo.attributes.position, cols = [], rg = U.rng('everest');
          for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i) + 0.5, z = pos.getZ(i), a = Math.atan2(z, x);
            const bump = 1 + 0.18 * Math.sin(a * 5 + y * 7) + 0.1 * Math.sin(a * 13) + (rg() - 0.5) * 0.06; pos.setX(i, x * bump); pos.setZ(i, z * bump);
            const neve = y > 0.62 + 0.08 * Math.sin(a * 7), c2 = new T.Color(neve ? '#F4F7FA' : y > 0.35 ? '#7D736A' : '#5E7A4A').convertSRGBToLinear(); cols.push(c2.r, c2.g, c2.b); }
          geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); geo.computeVertexNormals();
          const m = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true })); m.position.y = 0.5; g.add(m);
          [[0.38, 0.12, 0.62, 0.55], [-0.36, -0.1, 0.5, 0.48]].forEach(([x, z, h, r2]) => { const c3 = m.clone(); c3.scale.set(r2, h, r2); c3.position.set(x, h / 2, z); g.add(c3); });
          break; }
        case 'montanha_russa': {   // comprimento = 1: trilho com loop e subida, pilares, 3 carrinhos com assentos
          const vermelho = cor || '#E8473C', aco = '#C9D3DC';
          const pts = []; for (let k = 0; k <= 80; k++) { const u = k / 80, x = -0.5 + u, y = 0.12 + 0.55 * Math.exp(-Math.pow((u - 0.25) / 0.12, 2)) + 0.28 * Math.exp(-Math.pow((u - 0.7) / 0.08, 2)); pts.push(new T.Vector3(x, y, 0)); }
          const curva = new T.CatmullRomCurve3(pts); [-0.03, 0.03].forEach((z) => { const tr = new T.Mesh(new T.TubeGeometry(curva, 160, 0.006, 6), M(vermelho, 'metal')); tr.position.z = z; g.add(tr); });
          const lp = new T.Mesh(new T.TorusGeometry(0.11, 0.007, 6, 48), M(vermelho, 'metal')); lp.position.set(0.48 - 0.5 + 0.0, 0.25, 0); lp.position.x = 0.0; lp.position.set(-0.02, 0.24, 0); g.add(lp);
          for (let k = 0; k <= 16; k++) { const v = curva.getPoint(k / 16); add('cilindro', aco, [v.x, v.y / 2, 0], [0.01, v.y, 0.01], null, 'metal'); }
          for (let k = 0; k < 3; k++) { const v = curva.getPoint(0.08 + k * 0.035), carro = new T.Group();
            const cx2 = new T.Mesh(F.caixa(), M(['#FFD23F', '#3E7CB1', '#5DAA5A'][k], 'plastico')); cx2.scale.set(0.03, 0.016, 0.07); carro.add(cx2);
            [-0.017, 0.017].forEach((z) => { const as = new T.Mesh(F.caixa(), M('#1B1B1B', 'borracha')); as.scale.set(0.012, 0.02, 0.022); as.position.set(0, 0.016, z); carro.add(as); });
            carro.position.set(v.x, v.y + 0.012, 0); g.add(carro); }
          break; }
        case 'vitoria_regia': {   // folha redonda gigante com borda virada, nervuras radiais e flor
          const verde = '#3E8A3A';
          add('disco', verde, [0, 0.02, 0], [1, 0.02, 1]); add('toro', '#A23A3A', [0, 0.045, 0], [0.98, 0.98, 0.15], [90, 0, 0]);
          for (let k = 0; k < 18; k++) { const a = (k / 18) * 360; add('caixa', '#2E6E2C', [Math.cos(a * Math.PI / 180) * 0.24, 0.032, Math.sin(a * Math.PI / 180) * 0.24], [0.48, 0.004, 0.012], [0, -a, 0]); }
          for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; add('esfera', k % 2 ? '#F4F4F4' : '#F2A7C3', [0.3 + Math.cos(a) * 0.04, 0.07, 0.25 + Math.sin(a) * 0.04], [0.04, 0.02, 0.07], [0, -k * 45, 20]); }
          add('esfera', '#FFD23F', [0.3, 0.08, 0.25], [0.025, 0.02, 0.025]); break; }
        case 'folha': {   // comprimento = 1: peciolo, lamina com nervura central e laterais
          const v2 = cor || '#4E9A3E';
          add('cilindro', '#6E8A3A', [-0.42, 0.01, 0], [0.012, 0.18, 0.012], [0, 0, 90]);
          for (let k = 0; k < 14; k++) { const u = k / 13, w = Math.sin(Math.PI * Math.min(1, u * 1.05)) * 0.16 + 0.01; add('esfera', v2, [-0.32 + u * 0.8, 0.01, 0], [0.06, 0.006, w]); }
          add('cilindro', '#B9D88A', [0.08, 0.016, 0], [0.006, 0.8, 0.006], [0, 0, 90]);
          for (let k = 0; k < 10; k++) { const x = -0.26 + k * 0.07; [-1, 1].forEach((sg) => add('caixa', '#B9D88A', [x + 0.03, 0.016, sg * 0.05], [0.004, 0.003, 0.12], [0, sg * 35, 0])); }
          break; }
        case 'tubarao': {   // comprimento = 1
          const az = cor || '#6E8394';
          add('capsula', az, [0, 0.12, 0], [0.18, 0.95, 0.17], [0, 0, 90]); add('capsula', '#E6E9EC', [0.04, 0.085, 0], [0.13, 0.7, 0.13], [0, 0, 90]);
          add('cone', az, [-0.04, 0.27, 0], [0.12, 0.16, 0.03], [0, 0, -15]); add('cone', az, [-0.56, 0.2, 0], [0.08, 0.2, 0.025], [0, 0, 55]); add('cone', az, [-0.54, 0.06, 0], [0.06, 0.14, 0.025], [0, 0, 130]);
          [-1, 1].forEach((sg) => { add('cone', az, [0.12, 0.05, sg * 0.1], [0.05, 0.16, 0.02], [sg * 60, 0, 120]); for (let k = 0; k < 5; k++) add('caixa', '#3E4A55', [0.26 - k * 0.025, 0.12, sg * 0.082], [0.004, 0.06, 0.003]); });
          add('esfera', '#111111', [0.38, 0.14, 0.07], [0.015, 0.015, 0.008]); add('esfera', '#111111', [0.38, 0.14, -0.07], [0.015, 0.015, 0.008]);
          add('caixa', '#F4F4F4', [0.41, 0.085, 0], [0.05, 0.008, 0.08]); break; }
        case 'dinossauro': {   // v9 (refeito olhando): T-rex, comprimento = 1 (eixo x): corpo horizontal, cauda afinando, cabecao com mandibula e dentes, pernas fortes, bracinhos
          const vd = cor || '#6B8F3F', es = '#4F6F2C', ba = '#C9CF9A';
          add('esfera', vd, [0, 0.38, 0], [0.42, 0.26, 0.2], [0, 0, 8]); add('esfera', ba, [0.02, 0.32, 0], [0.34, 0.16, 0.17], [0, 0, 8]);
          [[-0.2, 0.37, 0.2], [-0.32, 0.35, 0.15], [-0.42, 0.33, 0.11], [-0.5, 0.31, 0.075], [-0.57, 0.3, 0.045]].forEach(([x, y, w]) => add('esfera', vd, [x, y, 0], [0.16, w, w * 0.8]));
          add('esfera', vd, [0.2, 0.46, 0], [0.2, 0.2, 0.15], [0, 0, 40]);
          add('esfera', vd, [0.33, 0.55, 0], [0.24, 0.15, 0.14]); add('caixa', vd, [0.4, 0.56, 0], [0.16, 0.085, 0.11]); add('caixa', es, [0.39, 0.495, 0], [0.15, 0.035, 0.1], [0, 0, -8]);
          for (let k = 0; k < 6; k++) [-1, 1].forEach((l) => add('cone', '#FFFFFF', [0.335 + k * 0.025, 0.515, l * 0.045], [0.012, 0.028, 0.012], [180, 0, 0], 'ceramica'));
          [-1, 1].forEach((l) => { add('esfera', '#FFD23F', [0.33, 0.6, l * 0.06], [0.03, 0.03, 0.02]); add('esfera', '#111111', [0.337, 0.6, l * 0.068], [0.015, 0.02, 0.012]); add('caixa', es, [0.33, 0.625, l * 0.055], [0.05, 0.012, 0.03], [0, 0, -14]);
            add('esfera', vd, [-0.02, 0.3, l * 0.1], [0.17, 0.26, 0.11], [0, 0, 12]); add('cilindro', vd, [0.02, 0.12, l * 0.1], [0.085, 0.22, 0.085], [0, 0, -14]);
            add('caixa', es, [0.07, 0.018, l * 0.1], [0.13, 0.036, 0.075]); [-1, 0, 1].forEach((u) => add('cone', '#F4EFE2', [0.14, 0.015, l * 0.1 + u * 0.024], [0.012, 0.03, 0.012], [0, 0, -90]));
            add('cilindro', vd, [0.21, 0.36, l * 0.085], [0.025, 0.08, 0.025], [0, 0, -50]); add('esfera', es, [0.245, 0.33, l * 0.085], [0.025, 0.02, 0.02]); });
          for (let k = 0; k < 9; k++) add('cone', es, [0.24 - k * 0.085, 0.565 - Math.abs(k - 1.2) * 0.03 - (k > 5 ? (k - 5) * 0.035 : 0), 0], [0.035, 0.05, 0.018]); break; }
        case 'sauropode': {   /* 29/12: Braquiosaurio saia como T-rex e Sauroposeidon como pessoa -- pescoco erguido, altura = 1, cabeca para a direita (eixo x) */
          const vd = cor || '#6F7D5A', es = '#4A553B', ba = '#C4C8A6';
          const fila = (n, pts, w0, w1) => { for (let k = 0; k < n; k++) { const u = k / (n - 1), v = 1 - u, w = w0 + (w1 - w0) * u;
            const [x, y] = [0, 1].map((q) => v * v * pts[0][q] + 2 * u * v * pts[1][q] + u * u * pts[2][q]); add('esfera', vd, [x, y, 0], [w, w, w * 0.85]); } };
          add('esfera', vd, [0, 0.41, 0], [0.56, 0.32, 0.27], [0, 0, 14]); add('esfera', ba, [0.01, 0.37, 0], [0.48, 0.26, 0.23], [0, 0, 14]);
          fila(18, [[0.18, 0.47], [0.36, 0.55], [0.44, 0.92]], 0.22, 0.075); fila(26, [[-0.2, 0.38], [-0.45, 0.33], [-0.76, 0.12]], 0.2, 0.04);
          add('esfera', vd, [0.47, 0.945, 0], [0.13, 0.095, 0.085]); add('esfera', vd, [0.535, 0.925, 0], [0.11, 0.055, 0.075]); add('esfera', es, [0.465, 0.985, 0], [0.06, 0.03, 0.05]);
          add('caixa', es, [0.545, 0.912, 0], [0.085, 0.005, 0.072]);
          [-1, 1].forEach((l) => { add('esfera', '#FFFFFF', [0.485, 0.957, l * 0.037], [0.024, 0.024, 0.014]); add('esfera', '#111111', [0.489, 0.957, l * 0.043], [0.013, 0.015, 0.008]);
            [[0.17, 0.42, 0.5], [-0.17, 0.36, 0.42]].forEach(([x, y, h]) => { add('esfera', vd, [x, y - 0.03, l * 0.085], [0.17, 0.24, 0.11]); add('cilindro', vd, [x, h * 0.36, l * 0.09], [0.088, h * 0.72, 0.088]);
              add('cilindro', es, [x, 0.02, l * 0.09], [0.1, 0.04, 0.1]); [-1, 0, 1].forEach((q) => add('esfera', '#EDE6D6', [x + 0.048, 0.018, l * 0.09 + q * 0.026], [0.018, 0.024, 0.018])); }); });
          break; }
        case 'trem': {   // comprimento = 1: locomotiva + 2 vagoes com janelas e rodas
          [[0.33, '#E8473C'], [0, '#3E7CB1'], [-0.33, '#3E7CB1']].forEach(([x, c2], j) => {
            add('caixa', c2, [x, 0.07, 0], [0.31, 0.09, 0.08], null, 'metal'); add('caixa', '#DDE2E6', [x, 0.12, 0], [0.31, 0.012, 0.082], null, 'metal');
            for (let k = 0; k < 6; k++) [-1, 1].forEach((sg) => add('caixa', '#2A3A4A', [x - 0.12 + k * 0.048, 0.085, sg * 0.041], [0.03, 0.03, 0.002], null, 'vidro'));
            for (let k = 0; k < 4; k++) [-1, 1].forEach((sg) => add('cilindro', '#1B1B1B', [x - 0.11 + k * 0.073, 0.02, sg * 0.04], [0.03, 0.01, 0.03], [90, 0, 0], 'borracha')); });
          add('caixa', '#2A3A4A', [0.48, 0.09, 0], [0.01, 0.05, 0.07], null, 'vidro'); add('caixa', '#8A8A8A', [0, 0.004, 0], [1.05, 0.008, 0.12]); break; }
        case 'piramide': {
          const pedra = cor || '#D9B26F';
          for (let k = 0; k < 12; k++) { const f = 1 - k / 12; add('caixa', k % 2 ? pedra : '#CBA463', [0, k / 12 + 1 / 24, 0], [1.55 * f, 1 / 12, 1.55 * f]); }
          add('caixa', '#1B1B1B', [0, 0.12, 0.78], [0.08, 0.1, 0.01]); break; }
        case 'obelisco': {   /* 27/12: o Obelisco de Buenos Aires saia como 4 pernas (torre) */
          const pd = cor || '#EFEDE4';
          for (let k = 0; k < 16; k++) { const f = 0.115 - 0.04 * (k / 15); add('caixa', pd, [0, 0.03 + (k + 0.5) * 0.055, 0], [f, 0.0552, f], null, 'pedra'); }
          add('caixa', '#D8D4C6', [0, 0.015, 0], [0.16, 0.03, 0.16], null, 'pedra'); add('piramide', pd, [0, 0.955, 0], [0.0884, 0.09, 0.0884], [0, 45, 0], 'pedra');
          add('caixa', '#4A4A48', [0, 0.06, 0.058], [0.03, 0.06, 0.004]); [-0.012, 0.012].forEach((x) => add('caixa', '#3A3A3A', [x, 0.885, 0.039], [0.009, 0.018, 0.004])); break; }
        case 'latino': {   /* 27/12: Torre Latinoamericana -- base larga, torre com recuo, mirante e antena */
          const vd = '#7E9DB2', pn = '#C9D4DA';
          comFachada(add('caixa_viva', vd, [0, 0.1, 0], [0.3, 0.2, 0.26], null, 'vidro'), pn, 10, 8, { vidro: vd, faixa: true });
          comFachada(add('caixa_viva', vd, [0, 0.42, 0], [0.19, 0.46, 0.17], null, 'vidro'), pn, 7, 22, { vidro: vd, faixa: true });
          comFachada(add('caixa_viva', vd, [0, 0.695, 0], [0.13, 0.09, 0.12], null, 'vidro'), pn, 5, 4, { vidro: vd, faixa: true });
          add('caixa', '#DDE3E6', [0, 0.655, 0], [0.2, 0.01, 0.18], null, 'metal'); add('caixa', '#DDE3E6', [0, 0.745, 0], [0.145, 0.012, 0.135], null, 'metal');
          add('caixa', '#8FA0AA', [0, 0.77, 0], [0.07, 0.04, 0.07], null, 'metal'); add('cilindro', '#D0564A', [0, 0.85, 0], [0.022, 0.12, 0.022], null, 'metal'); add('cilindro', '#E8ECEE', [0, 0.95, 0], [0.01, 0.1, 0.01], null, 'metal'); break; }
        case 'angel_indep': {   /* 30/12: Angel de la Independencia saia como torre de 4 pernas. Pedestal, coluna de pedra e a figura dourada com asas */
          const pd = '#D3CAB6', ou = '#E8B83A';
          add('caixa', '#BDB39D', [0, 0.03, 0], [0.36, 0.06, 0.36], null, 'pedra'); add('caixa', pd, [0, 0.12, 0], [0.22, 0.12, 0.22], null, 'pedra'); add('caixa', '#BDB39D', [0, 0.19, 0], [0.25, 0.02, 0.25], null, 'pedra');
          add('cilindro', pd, [0, 0.48, 0], [0.085, 0.57, 0.085], null, 'pedra'); add('cilindro', '#BDB39D', [0, 0.36, 0], [0.095, 0.02, 0.095], null, 'pedra'); add('cilindro', '#BDB39D', [0, 0.56, 0], [0.095, 0.02, 0.095], null, 'pedra');
          add('caixa', '#BDB39D', [0, 0.78, 0], [0.14, 0.04, 0.14], null, 'pedra'); add('cilindro', pd, [0, 0.82, 0], [0.06, 0.04, 0.06], null, 'pedra');
          add('cone', ou, [0, 0.89, 0], [0.055, 0.1, 0.055], null, 'metal'); add('esfera', ou, [0, 0.955, 0], [0.028, 0.032, 0.028], null, 'metal'); add('cilindro', ou, [0.022, 0.968, 0.01], [0.01, 0.064, 0.01], [0, 0, -18], 'metal');
          [-1, 1].forEach((l) => add('caixa', ou, [l * 0.055, 0.93, -0.015], [0.09, 0.035, 0.008], [0, 0, l * 32], 'metal')); break; }
        case 'crucero': {   /* 30/12: Symphony of the Seas saia como cargueiro. Casco branco, conveses com sacadas, toboagua, chamine */
          add('caixa', '#F4F7FA', [0, 0.05, 0], [0.96, 0.08, 0.13], null, 'metal'); add('caixa', '#2F6FC4', [0, 0.018, 0], [0.95, 0.03, 0.132], null, 'metal');
          add('cone', '#F4F7FA', [0.505, 0.055, 0], [0.07, 0.06, 0.13], [0, 0, -90], 'metal');
          for (let k = 0; k < 6; k++) { const w = 0.86 - k * 0.03; add('caixa', k % 2 ? '#E3EAF0' : '#FFFFFF', [-0.03, 0.1 + k * 0.02, 0], [w, 0.02, 0.12], null, 'ceramica'); add('caixa', '#3C6E96', [-0.03, 0.1 + k * 0.02, 0.0605], [w - 0.03, 0.009, 0.002], null, 'vidro'); }
          add('caixa', '#2C3A48', [0.385, 0.16, 0], [0.03, 0.02, 0.125], null, 'vidro'); add('caixa', '#38B6E0', [0.08, 0.212, 0], [0.2, 0.004, 0.06], null, 'vidro');
          add('cilindro', '#2F6FC4', [-0.24, 0.245, 0], [0.05, 0.07, 0.05], [0, 0, 10], 'metal'); add('toro', '#F2B705', [-0.36, 0.235, 0], [0.06, 0.06, 0.06], [70, 0, 0]); add('esfera', '#DDE4EA', [0.3, 0.225, 0], [0.03, 0.03, 0.03], null, 'metal');
          for (let k = 0; k < 9; k++) add('capsula', '#F28A2E', [-0.36 + k * 0.08, 0.085, 0.067], [0.012, 0.04, 0.012], [0, 0, 90]); break; }
        case 'petrolero': {   /* 30/12: Seawise Giant saia como o Titanic. Casco baixo e comprido, conves com tubos, ponte na popa */
          add('caixa', '#7A2E22', [0, 0.025, 0], [0.97, 0.05, 0.145], null, 'metal'); add('caixa', cor || '#2B3640', [0, 0.065, 0], [0.98, 0.035, 0.147], null, 'metal');
          add('cone', cor || '#2B3640', [0.51, 0.06, 0], [0.045, 0.05, 0.145], [0, 0, -90], 'metal'); add('caixa', '#A4513F', [0.04, 0.085, 0], [0.86, 0.006, 0.135], null, 'metal');
          [-0.02, 0, 0.02].forEach((z) => add('cilindro', '#D8DDE2', [0.08, 0.095, z], [0.008, 0.74, 0.008], [0, 0, 90], 'aco')); for (let k = 0; k < 7; k++) add('caixa', '#D8DDE2', [-0.24 + k * 0.105, 0.093, 0], [0.008, 0.012, 0.13], null, 'aco');
          add('cilindro', '#E8B83A', [0.09, 0.13, 0.03], [0.008, 0.08, 0.008], null, 'metal'); add('cilindro', '#E8B83A', [0.09, 0.13, -0.03], [0.008, 0.08, 0.008], null, 'metal');
          add('caixa', '#F4F7FA', [-0.4, 0.13, 0], [0.075, 0.09, 0.12], null, 'ceramica'); add('caixa', '#F4F7FA', [-0.39, 0.18, 0], [0.05, 0.02, 0.147], null, 'ceramica'); add('caixa', '#2C3A48', [-0.364, 0.18, 0], [0.003, 0.012, 0.14], null, 'vidro');
          for (let k = 0; k < 3; k++) add('caixa', '#2C3A48', [-0.4, 0.105 + k * 0.022, 0.0605], [0.06, 0.007, 0.002], null, 'vidro'); add('cilindro', '#1C1C1C', [-0.455, 0.15, 0], [0.03, 0.11, 0.03], null, 'metal'); break; }
        case 'locomotora': {   /* 30/12: 'Locomotora' saia como um trem inteiro de passageiros. Uma maquina so', comprimento = 1 */
          const lc = cor || '#C0392B';
          add('caixa', '#2A2D31', [0, 0.075, 0], [1, 0.035, 0.14], null, 'metal'); add('caixa', lc, [-0.09, 0.165, 0], [0.74, 0.145, 0.1], null, 'metal'); add('caixa', lc, [0.33, 0.185, 0], [0.14, 0.19, 0.138], null, 'metal'); add('caixa', lc, [0.445, 0.14, 0], [0.09, 0.1, 0.11], null, 'metal');
          add('caixa', '#F2C230', [-0.09, 0.12, 0.0505], [0.74, 0.018, 0.002], null, 'metal'); add('caixa', '#24313E', [0.402, 0.23, 0], [0.004, 0.05, 0.11], null, 'vidro'); add('caixa', '#24313E', [0.33, 0.23, 0.0695], [0.09, 0.05, 0.003], null, 'vidro');
          for (let k = 0; k < 9; k++) add('caixa', '#5E2019', [-0.41 + k * 0.075, 0.18, 0.0508], [0.045, 0.06, 0.002], null, 'metal'); for (let k = 0; k < 3; k++) add('cilindro', '#3A3F45', [-0.35 + k * 0.12, 0.245, 0], [0.07, 0.015, 0.07], null, 'metal');
          add('caixa', '#3A3F45', [0.02, 0.045, 0], [0.22, 0.04, 0.1], null, 'metal'); add('esfera', '#FFF6C8', [0.492, 0.17, 0], [0.018, 0.018, 0.018]);
          [-0.4, -0.31, -0.22, 0.22, 0.31, 0.4].forEach((x) => [-1, 1].forEach((sg) => { add('cilindro', '#1B1B1B', [x, 0.03, sg * 0.055], [0.06, 0.02, 0.06], [90, 0, 0], 'borracha'); add('cilindro', '#8A8F96', [x, 0.03, sg * 0.067], [0.03, 0.006, 0.03], [90, 0, 0], 'metal'); }));
          add('caixa', '#8A8A8A', [0, 0.003, 0], [1.04, 0.006, 0.16]); break; }
        case 'tren_carga': {   /* 30/12: trem de carga saia com vagoes de passageiros e janelas. Locomotiva + 9 vagoes (conteiner, minerio, tanque) */
          const pal = ['#C0392B', '#2F6FC4', '#3E8A3A', '#E08A2E'], W = 0.094;
          for (let j = 0; j < 10; j++) { const x = 0.45 - j * 0.1, tp = j % 3;
            add('caixa', '#2A2D31', [x, 0.02, 0], [W, 0.007, 0.034], null, 'metal'); [-0.03, 0.03].forEach((d) => add('cilindro', '#1B1B1B', [x + d, 0.01, 0.015], [0.017, 0.006, 0.017], [90, 0, 0], 'borracha'));
            if (j === 0) { add('caixa', '#F2B705', [x - 0.012, 0.043, 0], [0.066, 0.036, 0.028], null, 'metal'); add('caixa', '#F2B705', [x + 0.03, 0.047, 0], [0.022, 0.046, 0.034], null, 'metal'); add('caixa', '#24313E', [x + 0.0415, 0.058, 0], [0.002, 0.014, 0.028], null, 'vidro'); }
            else if (tp === 1) [0, 1].forEach((q) => add('caixa', pal[(j + q) % 4], [x, 0.036 + q * 0.025, 0], [0.086, 0.024, 0.033], null, 'metal'));
            else if (tp === 2) { add('caixa', '#7A5238', [x, 0.04, 0], [0.088, 0.033, 0.034], null, 'metal'); add('esfera', '#3A2A22', [x, 0.055, 0], [0.076, 0.022, 0.028], null, 'pedra'); }
            else add('cilindro', '#C9D0D6', [x, 0.043, 0], [0.036, 0.088, 0.036], [0, 0, 90], 'metal'); }
          add('caixa', '#8A8A8A', [0, 0.002, 0], [1.02, 0.004, 0.042]); break; }
        /* 31/12: as igrejas (Catedral de Mexico, Lujan, Manizales, Voto Nacional, Maringa) saiam como torre de 4 pernas. Altura = 1, frente em +z */
        case 'iglesia': case 'igl_domo': case 'igl_gemelas': case 'igl_agujas': {
          const pd = cor || '#CFC4AE', pe = '#8C8272', te = '#7A4A3A', vi = '#3A5C86';
          const cruz = (x, y, z, h) => { add('caixa', '#E8C25A', [x, y + h / 2, z], [h * 0.14, h, h * 0.14], null, 'metal'); add('caixa', '#E8C25A', [x, y + h * 0.68, z], [h * 0.6, h * 0.14, h * 0.14], null, 'metal'); };
          const torreI = (x, z, l, hc, hp) => { add('caixa', pd, [x, hc / 2, z], [l, hc, l], null, 'pedra'); [0.36, 0.68, 0.995].forEach((f) => add('caixa', pe, [x, hc * f, z], [l * 1.1, 0.012, l * 1.1], null, 'pedra'));
            [0.52, 0.84].forEach((f) => [[0, 1], [1, 0], [-1, 0]].forEach(([a, b]) => add('caixa', '#2B2F36', [x + a * l * 0.5, hc * f, z + b * l * 0.5], [a ? 0.004 : l * 0.34, hc * 0.17, b ? 0.004 : l * 0.34])));
            if (hp) { add('piramide', pe, [x, hc + hp / 2, z], [l * 0.84, hp, l * 0.84], [0, 45, 0], 'pedra'); [-1, 1].forEach((a) => add('cone', pe, [x + a * l * 0.42, hc + hp * 0.13, z + l * 0.42], [l * 0.2, hp * 0.26, l * 0.2], null, 'pedra')); } };
          const nave = (w, h, tel, d) => { add('caixa', pd, [0, h / 2, -d / 2], [w, h, d], null, 'pedra'); add('caixa', te, [0, h, -d / 2], [w * 0.72, w * 0.72, d * 0.99], [0, 0, 45]); if (tel) for (let k = 0; k < 4; k++) [-1, 1].forEach((l) => add('caixa', vi, [l * w * 0.502, h * 0.55, -d * (0.2 + k * 0.2)], [0.004, h * 0.45, d * 0.08], null, 'vidro')); };
          const porta = (x, z, w, h) => { add('caixa', '#4A2E1E', [x, h / 2, z], [w, h, 0.008], null, 'madeira'); add('cilindro', '#4A2E1E', [x, h, z], [w, 0.008, w], [90, 0, 0], 'madeira'); };
          if (nome === 'igl_domo') {   /* baixa e larga: duas torres com sino e a cupula */
            nave(0.62, 0.5, false, 0.85); add('caixa', pd, [0, 0.31, 0.02], [0.5, 0.62, 0.08], null, 'pedra'); [-0.45, 0.45].forEach((x) => { torreI(x, 0, 0.27, 0.8, 0); add('meia_esfera', pe, [x, 0.8, 0], [0.24, 0.26, 0.24], null, 'pedra'); cruz(x, 0.92, 0, 0.08); });
            add('cilindro', pd, [0, 0.66, -0.5], [0.26, 0.16, 0.26], null, 'pedra'); add('meia_esfera', '#C9A24A', [0, 0.73, -0.5], [0.28, 0.28, 0.28], null, 'ceramica'); [-0.16, 0, 0.16].forEach((x) => porta(x, 0.063, 0.085, x ? 0.16 : 0.22)); add('cilindro', '#F4F1E6', [0, 0.5, 0.064], [0.1, 0.008, 0.1], [90, 0, 0]);
          } else if (nome === 'igl_gemelas') {   /* neogotica: duas agulhas iguais, rosacea e arcos */
            nave(0.25, 0.34, true, 0.6); add('caixa', pd, [0, 0.24, 0.0], [0.2, 0.48, 0.1], null, 'pedra'); add('piramide', pe, [0, 0.53, 0], [0.17, 0.12, 0.07], [0, 45, 0], 'pedra');
            [-0.155, 0.155].forEach((x) => { torreI(x, 0, 0.13, 0.6, 0.36); cruz(x, 0.945, 0, 0.055); }); [-0.062, 0, 0.062].forEach((x) => porta(x, 0.054, 0.042, x ? 0.08 : 0.115)); add('cilindro', vi, [0, 0.31, 0.052], [0.12, 0.008, 0.12], [90, 0, 0], 'vidro'); add('toro', pe, [0, 0.31, 0.054], [0.14, 0.14, 0.05], null, 'pedra');
          } else if (nome === 'igl_agujas') {   /* uma agulha central muito alta e quatro menores nos cantos */
            nave(0.34, 0.27, true, 0.6); [[-0.17, 0.02], [0.17, 0.02], [-0.17, -0.58], [0.17, -0.58]].forEach(([x, z]) => { torreI(x, z, 0.085, 0.4, 0.2); }); torreI(0, -0.26, 0.17, 0.62, 0.33); cruz(0, 0.94, -0.26, 0.06);
            add('caixa', pd, [0, 0.17, 0.03], [0.26, 0.34, 0.06], null, 'pedra'); [-0.08, 0, 0.08].forEach((x) => porta(x, 0.063, 0.05, x ? 0.1 : 0.14)); add('cilindro', vi, [0, 0.25, 0.062], [0.08, 0.008, 0.08], [90, 0, 0], 'vidro');
          } else {   /* igreja comum: nave e uma torre com sino */
            nave(0.34, 0.32, true, 0.6); torreI(0, 0.04, 0.19, 0.62, 0.3); cruz(0, 0.915, 0.04, 0.085); porta(0, 0.137, 0.08, 0.13); add('cilindro', '#F4F1E6', [0, 0.27, 0.137], [0.09, 0.008, 0.09], [90, 0, 0]);
          } break; }
        case 'igl_cono': {   /* catedral de Maringa: cone liso de concreto, janelas estreitas e a cruz no topo */
          const pd = cor || '#E6E6E0';
          add('cone', pd, [0, 0.46, 0], [0.42, 0.92, 0.42], null, 'pedra'); add('cilindro', '#BDBDB6', [0, 0.012, 0], [0.5, 0.024, 0.5], null, 'pedra');
          for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; add('caixa', '#3A5C86', [Math.sin(a) * 0.176, 0.14, Math.cos(a) * 0.176], [0.02, 0.17, 0.008], [0, (a * 180) / Math.PI, 0], 'vidro'); }
          for (let k = 0; k < 3; k++) add('cone', '#D2D2CA', [Math.sin(k * 2.09) * 0.2, 0.06, Math.cos(k * 2.09) * 0.2], [0.12, 0.12, 0.12], null, 'pedra');
          add('caixa', '#3A3A3A', [0, 0.045, 0.205], [0.06, 0.09, 0.02]); add('caixa', '#8A8F96', [0, 0.95, 0], [0.01, 0.1, 0.01], null, 'metal'); add('caixa', '#8A8F96', [0, 0.968, 0], [0.05, 0.01, 0.01], null, 'metal'); break; }
        case 'costanera': {   /* 27/12: Gran Torre Costanera -- vidro que afina e coroa em grade */
          const vd = '#6FA6C8', pn = '#A9CBDD';
          for (let k = 0; k < 9; k++) { const f = 0.2 - 0.05 * Math.pow(k / 8, 1.6); comFachada(add('caixa_viva', vd, [0, (k + 0.5) * 0.1, 0], [f, 0.1, f], null, 'vidro'), pn, 7, 5, { vidro: vd, faixa: true }); }
          for (let k = 0; k < 6; k++) [-1, 1].forEach((l) => { const u = -0.066 + k * 0.0264; add('caixa', '#E6EEF2', [u, 0.95, l * 0.068], [0.007, 0.1, 0.007], null, 'metal'); add('caixa', '#E6EEF2', [l * 0.068, 0.95, u], [0.007, 0.1, 0.007], null, 'metal'); });
          add('caixa', '#E6EEF2', [0, 0.996, 0], [0.145, 0.008, 0.145], null, 'metal'); add('caixa', '#9FC4D8', [0, 0.93, 0], [0.11, 0.06, 0.11], null, 'vidro'); break; }
        case 'estadio': {   // comprimento = 1: gramado com linhas, arquibancadas, refletores
          add('caixa', '#3E8A3A', [0, 0.005, 0], [0.7, 0.01, 0.45]);
          for (let k = 0; k < 8; k++) add('caixa', k % 2 ? '#4E9A4A' : '#3E8A3A', [-0.35 + 0.04375 + k * 0.0875, 0.011, 0], [0.0875, 0.002, 0.45]);
          add('caixa', '#FFFFFF', [0, 0.013, 0], [0.004, 0.002, 0.45]); add('toro', '#FFFFFF', [0, 0.013, 0], [0.06, 0.06, 0.02], [90, 0, 0]);
          [[0, 0.3, 0.86, 0.12], [0, -0.3, 0.86, 0.12]].forEach(([x, z, w, d]) => { for (let k = 0; k < 5; k++) add('caixa', k % 2 ? '#C0392B' : '#9AA5B1', [x, 0.02 + k * 0.02, z + Math.sign(z) * k * 0.02], [w, 0.02, d * 0.3]); });
          [[-0.45, 0.32], [0.45, 0.32], [-0.45, -0.32], [0.45, -0.32]].forEach(([x, z]) => { add('cilindro', '#B9C0C6', [x, 0.12, z], [0.008, 0.24, 0.008], null, 'metal'); add('caixa', '#FFF6C8', [x, 0.25, z], [0.06, 0.03, 0.02]); }); break; }
        case 'caminhao': {   // comprimento = 1: cabine, cacamba, rodas enormes, escada
          const am = cor || '#F2B705';
          add('caixa', am, [-0.1, 0.42, 0], [0.75, 0.22, 0.55], [0, 0, 6], 'metal'); add('caixa', am, [0.35, 0.36, 0.12], [0.22, 0.2, 0.25], null, 'metal');
          add('caixa', '#2A3A4A', [0.46, 0.38, 0.12], [0.005, 0.1, 0.2], null, 'vidro'); add('caixa', '#1B1B1B', [0.2, 0.25, 0], [0.9, 0.06, 0.5], null, 'metal');
          [[-0.3, 1], [-0.3, -1], [0.3, 1], [0.3, -1]].forEach(([x, sg]) => { add('cilindro', '#1B1B1B', [x, 0.16, sg * 0.25], [0.32, 0.12, 0.32], [90, 0, 0], 'borracha'); add('cilindro', '#8A8A8A', [x, 0.16, sg * 0.31], [0.12, 0.01, 0.12], [90, 0, 0], 'metal'); });
          for (let k = 0; k < 5; k++) add('caixa', '#C9D3DC', [0.42, 0.06 + k * 0.05, 0.27], [0.06, 0.006, 0.006], null, 'metal'); break; }
        case 'arvore_gigante': {
          add('cilindro', '#7A4E2E', [0, 0.35, 0], [0.06, 0.7, 0.06], null, 'madeira');
          for (let k = 0; k < 7; k++) add('cone', k % 2 ? '#2E6E3A' : '#3E7E44', [0, 0.45 + k * 0.08, 0], [0.22 - k * 0.025, 0.16, 0.22 - k * 0.025]); break; }
        /* 01/01/2027: arvores com nome proprio saiam como cilindro verde ('sequoia' sem desenho) ou copa redonda (palma de cera) */
        case 'palmera': {
          add('cilindro', '#CFC6B0', [0, 0.44, 0], [0.032, 0.88, 0.032], null, 'madeira');
          for (let k = 1; k < 12; k++) add('cilindro', '#9A8F78', [0, k * 0.072, 0], [0.035, 0.006, 0.035], null, 'madeira');
          const f9 = [cor || '#4E9A3C', '#3B7D33'];
          for (let k = 0; k < 11; k++) { const a = k * 360 / 11, ar = (a * Math.PI) / 180;
            add('esfera', f9[k % 2], [Math.cos(ar) * 0.085, 0.915, -Math.sin(ar) * 0.085], [0.19, 0.016, 0.05], [0, a, 22]);
            add('esfera', f9[(k + 1) % 2], [Math.cos(ar) * 0.19, 0.9, -Math.sin(ar) * 0.19], [0.13, 0.014, 0.04], [0, a, -48]); }
          add('esfera', '#6B8E3A', [0, 0.9, 0], [0.06, 0.07, 0.06]); add('cone', f9[0], [0, 0.955, 0], [0.025, 0.09, 0.025]); break; }
        case 'alerce': {
          add('cilindro', '#8A4B2E', [0, 0.3, 0], [0.085, 0.6, 0.085], null, 'madeira'); add('cone', '#7A4028', [0, 0.06, 0], [0.16, 0.12, 0.16], null, 'madeira');
          for (let k = 0; k < 9; k++) { const d9 = 0.3 - k * 0.029; add('cone', k % 2 ? '#2F5D3A' : '#3F7A4A', [(k % 2 ? 1 : -1) * 0.012, 0.36 + k * 0.07, 0], [d9, 0.13, d9]); } break; }
        case 'ceiba': case 'angelim': {
          const an = nome === 'angelim', tr = an ? '#A98B6B' : '#B3A893', c9 = cor || '#3F7F55', t9 = an ? 0.055 : 0.07;
          add('cilindro', tr, [0, 0.4, 0], [t9, 0.8, t9], null, 'madeira');
          for (let k = 0; k < 6; k++) { const a = k * 60 + 15, ar = (a * Math.PI) / 180; add('cone', tr, [Math.cos(ar) * 0.035, 0.07, -Math.sin(ar) * 0.035], [an ? 0.05 : 0.07, 0.15, 0.03], [0, a, 0], 'madeira'); }
          [[-0.1, 35], [0.1, -35]].forEach(([x9, z9]) => add('cilindro', tr, [x9 * 0.62, 0.77, 0], [0.025, 0.17, 0.025], [0, 0, z9], 'madeira'));
          const copa = an ? [[0, 0.9, 0, 0.3, 0.2], [-0.13, 0.84, 0.03, 0.22, 0.14], [0.14, 0.85, -0.02, 0.22, 0.14], [0.04, 0.82, 0.1, 0.2, 0.12]] : [[0, 0.92, 0, 0.4, 0.16], [-0.19, 0.87, 0.03, 0.28, 0.12], [0.2, 0.88, -0.02, 0.28, 0.12], [0.05, 0.85, 0.13, 0.28, 0.11], [-0.03, 0.86, -0.13, 0.28, 0.11]];
          copa.forEach(([x9, y9, z9, l9, h9], k) => add('esfera', k ? c9 : (an ? '#4E8F4A' : '#5DAA66'), [x9, y9, z9], [l9, h9, l9 * 0.85])); break; }
        case 'tule': {   /* o Arbol del Tule e' conhecido pelo tronco mais largo do mundo */
          add('cilindro', '#8B6B4C', [0, 0.17, 0], [0.34, 0.34, 0.28], null, 'madeira');
          for (let k = 0; k < 9; k++) { const a = k * 40, ar = (a * Math.PI) / 180; add('cilindro', k % 2 ? '#7A5B3E' : '#9A7957', [Math.cos(ar) * 0.15, 0.17, -Math.sin(ar) * 0.125], [0.08, 0.36, 0.08], [0, a, 8], 'madeira'); }
          [[0, 0.84, 0, 0.42, 0.32], [-0.22, 0.6, 0.05, 0.42, 0.42], [0.22, 0.6, 0, 0.42, 0.42], [0, 0.55, 0.14, 0.44, 0.36], [-0.12, 0.76, -0.04, 0.4, 0.34], [0.14, 0.76, 0.03, 0.4, 0.32]].forEach(([x9, y9, z9, l9, h9], k) => add('esfera', k % 2 ? (cor || '#4F7A3A') : '#5F8E46', [x9, y9, z9], [l9, h9, l9 * 0.8])); break; }
        case 'sino': {
          add('cilindro', cor || '#B08D57', [0, 0.45, 0], [0.62, 0.62, 0.62], null, 'metal'); add('meia_esfera', cor || '#B08D57', [0, 0.76, 0], [0.62, 0.3, 0.62], null, 'metal');
          add('toro', '#8E6E3F', [0, 0.16, 0], [0.66, 0.66, 0.1], [90, 0, 0], 'metal'); add('caixa', '#8E6E3F', [0.2, 0.05, 0.3], [0.3, 0.1, 0.2], [0, 30, 20], 'metal');
          add('toro', '#8E6E3F', [0, 0.92, 0], [0.1, 0.1, 0.03], null, 'metal'); break; }
        case 'casa': {
          add('caixa', '#F2E3C6', [0, 0.3, 0], [0.9, 0.6, 0.7], null, 'ceramica');
          add('piramide', '#B5523A', [0, 0.78, 0], [1.1, 0.36, 0.95], [0, 45, 0]);
          add('caixa', '#7A4E2E', [0, 0.17, 0.351], [0.16, 0.34, 0.01], null, 'madeira'); add('esfera', '#C9A64A', [0.05, 0.17, 0.36], [0.015, 0.015, 0.015], null, 'metal');
          [-0.28, 0.28].forEach((x) => { add('caixa', '#9CC8E8', [x, 0.36, 0.351], [0.18, 0.16, 0.01], null, 'vidro'); add('caixa', '#FFFFFF', [x, 0.36, 0.355], [0.2, 0.02, 0.012]); add('caixa', '#FFFFFF', [x, 0.36, 0.355], [0.02, 0.18, 0.012]); });
          add('caixa', '#8A5A44', [0.28, 0.9, -0.1], [0.1, 0.25, 0.1], null, 'ceramica'); add('caixa', '#6E9E5A', [0, 0.01, 0.55], [1.3, 0.02, 0.35]); break; }
        case 'estatua': {   // v9 (refeito olhando): Cristo de bracos abertos -- pedestal, manto com pregas, bracos horizontais com mangas, maos, cabeca com cabelo
          const pedra = cor || '#D8D2C4', so = '#BDB6A6';
          add('caixa', '#9F9889', [0, 0.05, 0], [0.26, 0.1, 0.26], null, 'pedra'); add('caixa', '#B8B0A0', [0, 0.15, 0], [0.2, 0.1, 0.2], null, 'pedra'); add('caixa', '#C8C0B0', [0, 0.215, 0], [0.16, 0.03, 0.16], null, 'pedra');
          add('cone', pedra, [0, 0.47, 0], [0.19, 0.5, 0.14], null, 'pedra'); add('cilindro', pedra, [0, 0.66, 0], [0.12, 0.2, 0.09], null, 'pedra');
          for (let k = 0; k < 7; k++) add('caixa', so, [-0.06 + k * 0.02, 0.4, 0.062 - Math.abs(k - 3) * 0.004], [0.005, 0.34, 0.012], [0, 0, (k - 3) * 2.5], 'pedra');
          [-1, 1].forEach((l) => { add('cilindro', pedra, [l * 0.19, 0.735, 0], [0.055, 0.3, 0.05], [0, 0, 90], 'pedra'); add('cone', pedra, [l * 0.2, 0.7, 0], [0.24, 0.1, 0.05], [0, 0, 180], 'pedra');
            add('esfera', pedra, [l * 0.355, 0.735, 0], [0.05, 0.04, 0.03], null, 'pedra'); });
          add('cilindro', pedra, [0, 0.775, 0], [0.04, 0.04, 0.04], null, 'pedra'); add('esfera', pedra, [0, 0.83, 0], [0.075, 0.09, 0.075], null, 'pedra');
          add('esfera', so, [0, 0.845, -0.012], [0.085, 0.085, 0.08], null, 'pedra'); add('esfera', so, [0, 0.8, 0.022], [0.05, 0.05, 0.03], null, 'pedra'); break; }
        case 'estatua_rota': {   // 26/12: o Cristo Roto (Aguascalientes) saia inteiro; ele nao tem o braco direito nem a perna direita, e tem a cruz atras
          const pedra = cor || '#D8D2C4', so = '#A79F8E';
          add('caixa', '#9F9889', [0, 0.05, 0], [0.34, 0.1, 0.28], null, 'pedra'); add('caixa', '#B8B0A0', [0, 0.125, 0], [0.26, 0.05, 0.22], null, 'pedra');
          add('caixa', '#7E7466', [0, 0.57, -0.075], [0.05, 0.86, 0.035], null, 'pedra'); add('caixa', '#7E7466', [0, 0.79, -0.075], [0.62, 0.05, 0.035], null, 'pedra');
          add('cilindro', pedra, [0.035, 0.27, 0], [0.055, 0.24, 0.055], null, 'pedra'); add('caixa', pedra, [0.035, 0.16, 0.02], [0.055, 0.025, 0.09], null, 'pedra');   /* so' a perna esquerda */
          add('cilindro', pedra, [-0.035, 0.35, 0], [0.058, 0.08, 0.058], null, 'pedra'); add('cilindro', so, [-0.035, 0.307, 0], [0.05, 0.008, 0.05], null, 'pedra');   /* coto da direita */
          add('caixa', so, [0, 0.42, 0], [0.145, 0.09, 0.1], null, 'tecido'); add('cone', so, [0.07, 0.38, 0.02], [0.05, 0.12, 0.05], [0, 0, 180], 'tecido');
          add('cilindro', pedra, [0, 0.56, 0], [0.13, 0.22, 0.09], null, 'pedra'); add('caixa', pedra, [0, 0.69, 0], [0.17, 0.07, 0.085], null, 'pedra');
          add('cilindro', pedra, [0.19, 0.735, 0], [0.05, 0.25, 0.05], [0, 0, 100], 'pedra'); add('esfera', pedra, [0.32, 0.758, 0], [0.05, 0.045, 0.035], null, 'pedra');
          add('esfera', so, [-0.092, 0.7, 0], [0.045, 0.05, 0.05], null, 'pedra');   /* ombro partido */
          add('cilindro', pedra, [0, 0.755, 0], [0.04, 0.05, 0.04], null, 'pedra'); add('esfera', pedra, [0, 0.82, 0.005], [0.075, 0.095, 0.075], [0, 0, 8], 'pedra');
          add('esfera', so, [0, 0.84, -0.012], [0.086, 0.085, 0.08], null, 'pedra'); add('esfera', so, [0, 0.788, 0.028], [0.05, 0.05, 0.03], null, 'pedra'); break; }
        case 'estatua_libertad': case 'estatua_espada': case 'estatua_pie': {   // 23/12: toda estatua saia como o Cristo ou como o boneco de camisa azul
          const pedra = cor || '#CFC9BB', so = '#A9A294', lib = nome === 'estatua_libertad', esp = nome === 'estatua_espada';
          const k = lib ? 0.8 : esp ? 0.7 : 1, b0 = lib ? 0.3 : 0.14, py = (y) => b0 + (y - 0.14) * (lib ? 0.62 : esp ? 0.72 : 1), e = lib ? 0.72 : esp ? 0.8 : 1;   // altura total = 1 contando o braco erguido
          if (lib) { add('caixa', '#9C9484', [0, 0.04, 0], [0.34, 0.08, 0.34], null, 'pedra'); add('caixa', '#B9AF9C', [0, 0.18, 0], [0.2, 0.22, 0.2], null, 'pedra'); add('caixa', '#A89F8D', [0, 0.29, 0], [0.24, 0.02, 0.24], null, 'pedra'); }
          else { add('caixa', '#9F9889', [0, 0.05, 0], [0.3, 0.1, 0.3], null, 'pedra'); add('caixa', '#B8B0A0', [0, 0.12, 0], [0.24, 0.04, 0.24], null, 'pedra'); }
          add('cone', pedra, [0, py(0.42), 0], [0.27 * e, 0.62 * e, 0.22 * e], null, 'pedra'); add('cilindro', pedra, [0, py(0.42), 0], [0.17 * e, 0.56 * e, 0.14 * e], null, 'pedra');
          for (let q = 0; q < 7; q++) add('caixa', so, [(-0.066 + q * 0.022) * e, py(0.36), (0.085 - Math.abs(q - 3) * 0.006) * e], [0.007 * e, 0.36 * e, 0.014 * e], [0, 0, (q - 3) * 2], 'pedra');
          add('esfera', pedra, [0, py(0.72), 0], [0.23 * e, 0.16 * e, 0.15 * e], null, 'pedra');
          add('cilindro', pedra, [0, py(0.8), 0], [0.05 * e, 0.07 * e, 0.05 * e], null, 'pedra'); add('esfera', pedra, [0, py(0.88), 0], [0.105 * e, 0.13 * e, 0.105 * e], null, 'pedra');
          add('esfera', so, [0, py(0.905), -0.016 * e], [0.12 * e, 0.12 * e, 0.11 * e], null, 'pedra');
          if (lib || esp) {
            add('cilindro', pedra, [0.115 * e, py(0.84), 0], [0.05 * e, 0.24 * e, 0.05 * e], [0, 0, -14], 'pedra');
            if (lib) { add('cilindro', '#C9A227', [0.15 * e, py(1.0), 0], [0.035 * e, 0.09 * e, 0.035 * e], null, 'metal'); add('esfera', '#FFB52E', [0.15 * e, 0.965, 0], [0.05, 0.07, 0.05]);
              for (let q = -3; q <= 3; q++) add('cone', pedra, [q * 0.016 * e, py(0.965) - Math.abs(q) * 0.004, 0.01], [0.012 * e, 0.075 * e, 0.012 * e], [0, 0, -q * 16], 'pedra');
              add('caixa', so, [-0.105 * e, py(0.62), 0.06 * e], [0.07 * e, 0.12 * e, 0.025 * e], [0, 0, 10], 'pedra'); add('cilindro', pedra, [-0.115 * e, py(0.66), 0.02 * e], [0.05 * e, 0.18 * e, 0.05 * e], [0, 0, -8], 'pedra'); }
            else { add('caixa', '#D6DADF', [0.165 * e, 0.88, 0], [0.018, 0.24, 0.008], [0, 0, -8], 'metal'); add('caixa', so, [0.148 * e, 0.765, 0], [0.06, 0.012, 0.016], [0, 0, -8], 'metal'); add('cilindro', pedra, [-0.16 * e, py(0.74), 0], [0.05 * e, 0.22 * e, 0.05 * e], [0, 0, 70], 'pedra'); }
          } else {
            [-1, 1].forEach((l) => { add('cilindro', pedra, [l * 0.115, py(0.62), 0.01], [0.055, 0.24, 0.06], [0, 0, l * 9], 'pedra'); add('cilindro', so, [l * 0.07, py(0.5), 0.075], [0.04, 0.12, 0.04], [40, 0, l * -48], 'pedra'); });
            add('esfera', pedra, [0, py(0.505), 0.1], [0.07, 0.06, 0.05], null, 'pedra');
          }
          break; }
        case 'elefante': {   // v9: altura = 1; corpo, cabeca, tromba em gomos, orelhas, presas, 4 patas com unhas, rabo, olhos
          const cz = cor || '#8E8E93', esc = '#77777C', cl = '#A2A2A8';
          add('esfera', cz, [0, 0.6, 0], [0.98, 0.62, 0.6]); add('esfera', cz, [-0.3, 0.56, 0], [0.5, 0.56, 0.56]); add('esfera', cl, [0.05, 0.42, 0], [0.7, 0.3, 0.5]);
          add('esfera', cz, [0.5, 0.76, 0], [0.42, 0.44, 0.4]); add('esfera', cz, [0.56, 0.9, 0], [0.26, 0.2, 0.3]);
          [[0.68, 0.64, 0.16, 28], [0.76, 0.51, 0.14, 16], [0.8, 0.38, 0.12, 6], [0.81, 0.26, 0.105, -4], [0.79, 0.15, 0.09, -20], [0.75, 0.08, 0.08, -50]].forEach(([x, y, w, gz]) => add('cilindro', cz, [x, y, 0], [w, 0.16, w], [0, 0, gz]));
          [-1, 1].forEach((l) => { add('esfera', esc, [0.36, 0.76, l * 0.23], [0.1, 0.46, 0.36], [l * 12, l * 24, 0]); add('esfera', '#C9A8A0', [0.37, 0.75, l * 0.262], [0.05, 0.34, 0.25], [l * 12, l * 24, 0]);
            add('cone', '#F4EFE2', [0.72, 0.52, l * 0.12], [0.055, 0.3, 0.055], [0, 0, -125], 'ceramica');
            add('esfera', '#FFFFFF', [0.66, 0.82, l * 0.165], [0.05, 0.05, 0.03]); add('esfera', '#1A1A1A', [0.675, 0.82, l * 0.178], [0.03, 0.03, 0.02]);
            [0.3, -0.34].forEach((x) => { add('cilindro', cz, [x, 0.22, l * 0.17], [0.19, 0.46, 0.19]); add('cilindro', esc, [x, 0.025, l * 0.17], [0.21, 0.05, 0.21]);
              [-1, 0, 1].forEach((u) => add('esfera', '#EDE6D6', [x + 0.095, 0.03, l * 0.17 + u * 0.055], [0.035, 0.04, 0.035])); }); });
          add('cilindro', esc, [-0.52, 0.5, 0], [0.03, 0.32, 0.03], [0, 0, -16]); add('esfera', '#3A3A3D', [-0.57, 0.33, 0], [0.055, 0.08, 0.055]); break; }
        default: return null;
      }
      return g;
    }
    const PELO_NOME_V7 = [[/maring[a\u00e1]/i, 'igl_cono'], [/manizales|(catedral|cathedral) (de )?(colonia|ulm|cologne)|sagrada familia/i, 'igl_agujas'], [/(bas[i\u00ed]lica|iglesia|catedral)[^|]*(luj[a\u00e1]n|la plata|zamora|quito)|^argentina: luj[a\u00e1]n|voto nacional|notre[- ]dame/i, 'igl_gemelas'],
      [/m[e\u00e9]xico: catedral|catedral (metropolitana|de m[e\u00e9]xico)|bas[i\u00ed]lica de san pedro/i, 'igl_domo'], [/\biglesia\b|\bigreja\b|\bchurch\b|catedral|cathedral|bas[i\u00ed]lica\b|santuario/i, 'iglesia'],
      [/monta[nñ]a\s*rusa|montanha[- ]russa|roller\s*coaster|kingda\s*ka|falcon'?s?\s*flight|red\s*force/i, 'montanha_russa'], [/victoria\s+(boliviana|amaz)|vit[oó]ria[- ]r[eé]gia|water\s*lily|nen[uú]far/i, 'vitoria_regia'],
      [/\bhoja\b|\bfolha\b|\bleaf\b/i, 'folha'], [/tibur[oó]n|tubar[aã]o|shark|megalod/i, 'tubarao'], [/braqui|brachio|sauropos|sauropod|giraffatit|jirafatit|argentinosau|patagotit|diplodo|titanosau|apatosau|brontosau|dreadnough|supersau|mamenchi/i, 'sauropode'], [/dinosaur|dinossauro|t-?rex|tyrannosaur|tiranosaur/i, 'dinossauro'],
      [/locomotora|locomotiva|locomotive/i, 'locomotora'], [/(tren|trem) (de carga|carguero|minero|m[a\u00e1]s largo|mais longo)|freight train/i, 'tren_carga'], [/\btren\b|\btrem\b|\btrain\b|\bmetr[oô]\b/i, 'trem'], [/pir[aá]mide|pyramid|kukulk|chich[eé]n|keops|\bgiza\b|\bguiza\b/i, 'piramide'], [/obelisco|obelisk|washington monument/i, 'obelisco'], [/[a\u00e1]ngel de la independencia|columna de la independencia|^\s*(?!l[oa]s\s)(\S+\s+)?[a\u00e1]ngeles\b/i, 'angel_indep'], [/latinoamericana/i, 'latino'], [/costanera/i, 'costanera'], [/estadio|est[aá]dio|stadium|cancha|campo de f[uú]tbol|football field|soccer field/i, 'estadio'],
      [/cami[oó]n|caminh[aã]o|\btruck\b/i, 'caminhao'], [/redwood|sequoia|secuoya|hyperion/i, 'arvore_gigante'], [/\btule\b|ahuehuete/i, 'tule'], [/palma de cera|palmera|palmeira|\bpalm tree|wax palm|cocotero|coqueiro/i, 'palmera'], [/\balerces?\b|araucaria|\bpino\b|pinheiro|\bpine tree/i, 'alerce'], [/\bceibas?\b|sumauma|samauma|kapok/i, 'ceiba'], [/angelim|dinizia/i, 'angelim'], [/campana|\bsino\b|\bbell\b/i, 'sino'],
[/saturno\s*v\b|saturn\s*v\b/i, 'saturno5'], [/burj/i, 'burj'], [/eiffel/i, 'eiffel'], [/empire state/i, 'empire'],
      [/\b(tierra|terra|earth|planeta tierra)\b/i, 'p_terra'], [/\b(sol|sun|el sol)\b/i, 'p_sol'], [/j[uú]piter/i, 'p_jupiter'], [/netuno|neptuno|neptune/i, 'p_netuno'],
      [/\b(luna|lua|moon)\b/i, 'p_lua'], [/merc[uú]rio|mercury/i, 'p_mercurio'], [/\bmarte\b|\bmars\b/i, 'p_marte'], [/\bsaturno\b|\bsaturn\b/i, 'p_saturno'],
      [/elefante|elephant|mamut|mammoth/i, 'elefante'], [/ballena|baleia|whale/i, 'baleia'], [/seawise|petrolero|petroleiro|superpetr|\boil tanker|supertanker/i, 'petrolero'], [/crucero|cruise ship|cruzeiro|(symphony|icon|wonder|oasis|harmony|allure) of the seas/i, 'crucero'], [/titanic|transatl|ocean liner/i, 'titanic'], [/boeing|\b747\b|stratolaunch|avi[oó]n de pasajeros|jumbo/i, 'b747'],
      [/everest|olympus mons|ojos del salado|popocat|\bmonte\b|\bmount\b|kilimanjaro|aconcagua/i, 'everest'], [/(estatua|statue|est[aá]tua) (de la|of|da) (libertad|liberty|liberdade)/i, 'estatua_libertad'], [/madre patria|motherland|m[aã]e p[aá]tria/i, 'estatua_espada'], [/cristo roto/i, 'estatua_rota'], [/cristo/i, 'estatua'],
      [/\bvirgen\b|\bvirgem\b|\bvirgin\b|\bbuda\b|buddha|guan ?yin|estatua|statue|est[aá]tua|\bcoloso\b|colossus|moai|ushiku/i, 'estatua_pie'], [/\bcasa\b|\bhouse\b|\bhome\b/i, 'casa']];
    /* 23/12: no JS o \b trata letra com acento como separador -- 'Pan de Azucar' (com acento) casava com \bcar\b e virava carro. Compara o nome com e sem acento, sempre com a palavra inteira. */
    const casaNome = (re, n) => { const s = String(n || '').normalize('NFC'), sa = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); const m = re.exec(sa) ; if (m) return true; const m2 = re.exec(s); return !!m2 && !/[\u00c0-\u024f]/.test((s[m2.index - 1] || '') + (s[m2.index + m2[0].length] || '')); };
    const modeloV7PeloNome = (n) => { for (const [re, m] of PELO_NOME_V7) if (casaNome(re, n)) return m; return null; };
    // v3 (13/11): o roteiro descreve o onibus em 2 caixas e o motor tem um modelo pronto bem melhor -- o NOME decide.
    const PELO_NOME = [[/autob[uú]s|\bbus(es)?\b|[oô]nibus/i, 'onibus'], [/\bpersona|\bperson\b|pessoa|humano|human\b/i, 'pessoa'],
      [/\bcoche|\bcarro|\bcar\b|\bauto\b/i, 'carro'], [/avi[oó]n|avi[aã]o|airplane|\bplane\b|jet\b/i, 'aviao'], [/\bbarco|navio|\bship\b|buque|crucero/i, 'navio'],
      [/cohete|foguete|rocket/i, 'foguete'], [/espejo|espelho|mirror|\bdisco\b|\bdisc\b|\bplato\b|\bprato\b|moneda|moeda|\bcoin\b/i, 'disco'], [/edificio|pr[eé]dio|building|rascacielos|skyscraper/i, 'predio'], [/noria|ferris|roda[- ]gigante|london eye|high roller|ain d[uú]b[aá]i|ain dubai|observation wheel|\brueda\b/i, 'roda_gigante'], [/[aá]rbol|[aá]rvore|\btree\b/i, 'arvore'], [/\bcasa\b|\bhouse\b/i, 'casa']];
    const modeloPeloNome = (n) => { for (const [re, m] of PELO_NOME) if (casaNome(re, n)) return m; return null; };
    let _txS = null;
    const texSombra = () => { if (_txS) return _txS; const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g2 = cv.getContext('2d'), gr = g2.createRadialGradient(64, 64, 6, 64, 64, 64);
      gr.addColorStop(0, 'rgba(20,40,10,0.85)'); gr.addColorStop(0.55, 'rgba(20,40,10,0.45)'); gr.addColorStop(1, 'rgba(20,40,10,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128); _txS = new T.CanvasTexture(cv); return _txS; };
    const itens = (Array.isArray(spec.itens) ? spec.itens.slice(0, 12) : []).map((it, i) => {
      const tam = num(it.tamanho_m != null ? it.tamanho_m : it.altura_m, 0.001, 2e12, 1), cor = corOk(it.cor, null);   // 14/11: teto ate' o Sol (era 2e7 = 20.000 km)
      let g;
      const v7 = modeloV7PeloNome(it.nome), v7g = v7 ? modeloV7(v7, cor) : null;
      const pronto = v7g ? null : modeloPeloNome(it.nome);   // 14/11: o nome manda sobre o `modelo` do roteiro
      /* 28/12: '3 Piramides del Sol' saia como UMA piramide gigante. Nome com numero + item de base no roteiro, com a conta fechada, vira torre de copias. */
      /* 30/12: vale tambem para numero por extenso ('Cuatro Angeles') e para a Costanera e o Angel */
      const NUM_PAL = /^\s*(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci\w+|veint\w+|treinta)\s/i, semAc = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const mPil = /^\s*(\d{1,3})\s+\S/.exec(String(it.nome || '')), porPal = NUM_PAL.test(semAc(it.nome)), podePil = v7 === 'piramide' || v7 === 'costanera' || v7 === 'angel_indep';
      const ehBase = (q) => q && q !== it && !/^\s*(?!1\s)\d/.test(String(q.nome || '')) && !NUM_PAL.test(semAc(q.nome)) && modeloV7PeloNome(q.nome) === v7, baseQ = podePil && (mPil || porPal) ? spec.itens.find(ehBase) : null;
      const nPil = !baseQ ? 0 : mPil ? Number(mPil[1]) : Math.round(tam / Math.max(1e-6, Number(baseQ.tamanho_m)));
      const baseP = nPil >= 2 && nPil <= 120 && Math.abs(Number(baseQ.tamanho_m) * nPil / tam - 1) < 0.03 ? baseQ : null;
      if (baseP) {
        g = new T.Group();
        for (let k = 0; k < nPil; k++) {
          if (v7 === 'costanera' && nPil > 4) {   /* 30/12: '8 Costaneras' saia como UMA torre gigante; cada copia vira 2 blocos de vidro e a coroa clara */
            [[0.225, 0.45, 0.19, k % 2 ? '#5E97BC' : '#7FB4D2'], [0.675, 0.45, 0.165, k % 2 ? '#6FA6C8' : '#8FC0DA'], [0.95, 0.1, 0.14, '#F2F6F8']].forEach(([yy, hh, ll, c9]) => { const u = new T.Mesh(F.caixa(), M(c9)); u.position.set(0, k + yy, 0); u.scale.set(ll, hh, ll); g.add(u); }); }
          else if (nPil <= 13 || v7 === 'angel_indep') { const u = modeloV7(v7, cor); u.position.y = k; g.add(u); }
          else for (let q = 0; q < 3; q++) { const f = 1 - q / 3, u = new T.Mesh(F.caixa(), M(q % 2 ? '#CBA463' : corOk(it.cor, '#D9B26F'))); u.position.set(0, k + (q + 0.5) / 3, 0); u.scale.set(1.55 * f, 1 / 3, 1.55 * f); g.add(u); }
        }
      } else if (v7g) g = v7g;
      else if (pronto) g = pecaPronta(pronto, cor, tam);
      else if (Array.isArray(it.partes) && it.partes.length) {
        g = new T.Group();
        it.partes.slice(0, 48).forEach((p) => { const m = new T.Mesh((F[p.forma] || F.caixa)(), M(corOk(p.cor, cor || '#B8C4D0'), p.material));
          m.position.set(...vet(p.pos, -5, 5, [0, 0.5, 0])); m.scale.set(...vet(p.tam, 0.001, 5, [1, 1, 1])); m.rotation.set(...vet(p.giro, -360, 360, [0, 0, 0]).map((a) => (a * Math.PI) / 180)); g.add(m); });
      } else g = modeloV7(/^(sequoia|secuoya|redwood)$/i.test(String(it.modelo || '')) ? 'arvore_gigante' : String(it.modelo || ''), cor) || pecaPronta(String(it.modelo || 'cilindro'), cor, tam);   /* 26/12: 'piramide' e 'dinossauro' no modelo, com nome proprio (Kukulkan), saiam como cilindro */
      if (!v7g && !pronto && Array.isArray(it.partes) && it.partes.length) g.traverse((m) => { if (m.isMesh && m.geometry) { const ln = new T.LineSegments(new T.EdgesGeometry(m.geometry, 32), new T.LineBasicMaterial({ color: '#1B1B1B', transparent: true, opacity: 0.45 })); m.add(ln); } });
      // normaliza: a MAIOR dimensao vira `tamanho_m` (a baleia mede 30 m de
      // comprimento, nao de altura; a torre, 330 m de altura)
      // v3 (13/11): item CHATO (folha, espelho, pista, pegada) deitado no chao vira uma linha invisivel -- a comparacao
      // do titulo some. Ele fica EM PE, inclinado para a camera, como uma placa: a area aparece.
      const deitado = it.deitado === true || /acostad|deitad|lying down/i.test(String(it.nome || ''));   /* 27/12: "Tu acostado" e "el Cristo acostado" apareciam em pe */
      if (v7 === 'baleia' && /parad[ao] (de|sobre|en) (la |su )?(cola|cauda)|\bvertical\b|standing on (its )?tail/i.test(String(it.nome || ''))) { const pe = new T.Group(); pe.add(g); g.rotation.z = Math.PI / 2; g = pe; }   /* 29/12: "Ballena azul parada de cola" aparecia deitada */
      if (deitado) {   /* de costas no chao: a altura vira comprimento (cabeca a esquerda), a frente olha para cima, centrado no lugar do item */
        const dg = new T.Group(), dg2 = new T.Group(); if (g.userData.rig) delete g.userData.rig; dg2.add(g); g.rotation.set(-Math.PI / 2, 0, 0); dg2.rotation.y = Math.PI / 2; dg.add(dg2);
        const bd = new T.Box3().setFromObject(dg); dg2.position.x -= (bd.min.x + bd.max.x) / 2; dg2.position.z -= (bd.min.z + bd.max.z) / 2; g = dg; }
      const b0 = new T.Box3().setFromObject(g), dx0 = b0.max.x - b0.min.x, dy0 = b0.max.y - b0.min.y, dz0 = b0.max.z - b0.min.z;
      if (!deitado && dy0 < 0.2 * Math.max(dx0, dz0) && dz0 > 0.12 * dx0) {   /* v11 (26/11): 0.3 deixava folha de palmeira (25 x 4 m) deitada -- linha sob a etiqueta */ const pe = new T.Group(); pe.add(g); g.rotation.x = Math.PI / 2 * 0.88; g = pe; g.userData.emPe = true; }
      /* 30/12: o numero da montanha e' a altura; medida pela base larga ela saia mais baixa que o predio menor, e dois vulcoes parecidos com alturas trocadas */
      const MONTANHA = v7 === 'everest' || (!v7g && !pronto && String(it.modelo || '') === 'montanha');
      const b = new T.Box3().setFromObject(g), maior = (v7 === 'piramide' || /^igl/.test(v7 || '') || MONTANHA || (v7 === 'sauropode' && tam <= 20)) && !deitado ? Math.max(1e-6, b.max.y - b.min.y) : Math.max(1e-6, b.max.y - b.min.y, b.max.x - b.min.x);   /* 28/12: o numero dito da piramide e' a altura; medida pela base ela saia mais baixa */
      g.scale.multiplyScalar(tam / maior); g.position.y = -b.min.y * (tam / maior);
      const b2 = new T.Box3().setFromObject(g), alt = Math.max(1e-6, b2.max.y - b2.min.y), larg = Math.max(alt * 0.2, b2.max.x - b2.min.x);
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const rig = g.userData.rig || null; delete g.userData.rig;   /* v12: articulacoes da pessoa (fora do userData: o clone da pilha nao as copia) */
      sc.add(g);
      const dzS = Math.max(alt * 0.12, Math.min(b2.max.z - b2.min.z, larg) * 0.75), sm = new T.Mesh(new T.CircleGeometry(0.5, 40), new T.MeshBasicMaterial({ map: texSombra(), transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false, fog: false }));
      sm.rotation.x = -Math.PI / 2; sm.scale.set(larg * 1.35, dzS * 2.2, 1); sm.renderOrder = 3; sm.userData.sombra = true; sc.add(sm);
      return { empilhado: !!baseP, nome: String(it.nome || 'item ' + (i + 1)).slice(0, 28), tam, alt, larg, prof: Math.max(1e-6, b2.max.z - b2.min.z), g, sm, s0: g.scale.clone(), y0: g.position.y, vivo: !deitado && !v7g && (pronto || it.modelo) === 'pessoa', rig };
    });
    // lado a lado, do menor para a direita, com um respiro proporcional
    let x = 0; itens.forEach((it, i) => { if (i) x += (itens[i - 1].larg + it.larg) * 0.5 + Math.max(itens[i - 1].larg, it.larg) * 0.12; it.x = x;   /* v11 (26/11): respiro 0.25->0.12 -- no quadro em pe a fileira larga encolhia os itens */ it.g.position.x = x; it.sm.position.set(x + it.larg * 0.08, it.alt * 0.002, 0); });
    const chaoTam = Math.max(10, x * 4 + (itens.length ? itens[itens.length - 1].alt * 20 : 10));
    // CHAO QUE ACOMPANHA O ZOOM (23/10): o disco tem 60x a distancia da camera
    // e a grama repete na mesma proporcao -- de perto parece grama, de longe campo
    // v3: a grama texturizada virava um borrao verde em metade do quadro; chao liso + GRADE DE MEDIDA (a grade
    // acompanha o zoom: as linhas mantem o espacamento na tela e dao a escala ao olho)
    // v4: o renderer usa tom ACES + saida sRGB; cor 'Basic' em hex passava pelo tom e saia LAVADA (o chao claro do v3).
    // Cor convertida para linear e fora do tone mapping = a cor que se pediu.
    const corPura = (hex, extra) => Object.assign({ color: new T.Color(hex).convertSRGBToLinear(), fog: false, toneMapped: false }, extra || {});
    const chao = new T.Mesh(new T.CircleGeometry(1, 64), new T.MeshBasicMaterial(corPura('#79B256')));
    chao.rotation.x = -Math.PI / 2; chao.position.x = x / 2; chao.scale.setScalar(chaoTam); sc.add(chao); chao.material.transparent = true;
    const grade = new T.GridHelper(1, 40, new T.Color('#4F8A35').convertSRGBToLinear(), new T.Color('#5E9741').convertSRGBToLinear()); grade.material.toneMapped = false; grade.position.y = 0.0005; grade.material.transparent = true; grade.material.opacity = 0.9; sc.add(grade);

    // v10 (15/11): o chao era um verde LISO em 60-70% do quadro. Agora um TERRENO pintado (manchas de campo claro/escuro,
    // faixas de corte, luz mais clara perto dos itens) num disco que acompanha o zoom e some nas bordas -- nao e' a grama
    // repetida do v2 (virava borrao): sao manchas grandes e suaves, na mesma proporcao de tela em qualquer escala.
    const terreno = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const g = cv.getContext('2d'), rr = U.rng('terreno');
      for (let k = 0; k < 9; k++) { g.fillStyle = k % 2 ? 'rgba(140,200,100,0.26)' : 'rgba(84,140,58,0.24)'; g.save(); g.translate(512, 512); g.rotate(-0.5); g.fillRect(-800, -720 + k * 160, 1600, 80); g.restore(); }
      for (let k = 0; k < 70; k++) { const x = rr() * 1024, y = rr() * 1024, r0 = 50 + rr() * 150, cl = rr() < 0.5;
        const gr = g.createRadialGradient(x, y, 0, x, y, r0); gr.addColorStop(0, cl ? 'rgba(150,208,108,0.7)' : 'rgba(78,134,54,0.62)'); gr.addColorStop(1, cl ? 'rgba(150,208,108,0)' : 'rgba(78,134,54,0)');
        g.fillStyle = gr; g.save(); g.translate(x, y); g.scale(1.7, 0.75); g.translate(-x, -y); g.beginPath(); g.arc(x, y, r0, 0, Math.PI * 2); g.fill(); g.restore(); }
      const luz = g.createRadialGradient(512, 512, 0, 512, 512, 300); luz.addColorStop(0, 'rgba(190,232,140,0.42)'); luz.addColorStop(1, 'rgba(190,232,140,0)'); g.fillStyle = luz; g.fillRect(0, 0, 1024, 1024);
      g.globalCompositeOperation = 'destination-in'; const mk = g.createRadialGradient(512, 512, 250, 512, 512, 512); mk.addColorStop(0, 'rgba(0,0,0,1)'); mk.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = mk; g.fillRect(0, 0, 1024, 1024);
      const tx = new T.CanvasTexture(cv); tx.encoding = T.sRGBEncoding;
      const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, fog: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 1; sc.add(m); return m; })();

    // v4 (14/11, dono: "na comparacao de tamanhos tente ser mais criativo, algo que prenda, mais dinamico, mais movimento
    // e mais detalhes"): HORIZONTE com morros e nuvens em unidade "distancia da camera" -- em qualquer zoom (1 cm ou
    // 1000 km) o fundo tem detalhe e paralaxe, em vez de ceu liso + chao liso.
    const horizonte = new T.Group(); sc.add(horizonte);
    { const rh = U.rng('horizonte'), mMorro = [new T.MeshBasicMaterial(corPura('#8FB8C8')), new T.MeshBasicMaterial(corPura('#A9C9D8'))];   // azulados: longe
      for (let k = 0; k < 34; k++) { const a = (k / 34) * Math.PI * 2 + rh() * 0.1, r0 = 150 + (k % 2) * 25, h = 1.2 + rh() * 2.6;
        const m = new T.Mesh(new T.SphereGeometry(10 + rh() * 12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mMorro[k % 2]); m.position.set(Math.cos(a) * r0, -0.3, Math.sin(a) * r0); m.scale.y = h / 6; horizonte.add(m); }
      const mNuv = new T.MeshBasicMaterial(corPura('#FFFFFF', { transparent: true, opacity: 0.95 }));
      for (let k = 0; k < 14; k++) { const n = new T.Group(), a = rh() * Math.PI * 2, r0 = 38 + rh() * 30, y = 9 + rh() * 9;
        for (let j = 0; j < 4; j++) { const b = new T.Mesh(new T.SphereGeometry(1, 12, 8), mNuv); b.position.set((j - 1.5) * 1.6, (j % 2) * 0.5, 0); b.scale.set(1.6 + rh(), 1 + rh() * 0.5, 1); n.add(b); }
        n.position.set(Math.cos(a) * r0, y, Math.sin(a) * r0); n.lookAt(0, y, 0); n.scale.setScalar(1.4 + rh() * 1.2); n.userData.v = 0.4 + rh() * 0.6; horizonte.add(n); } }
    // chao com vida: tufos de grama e flores em unidade de distancia (acompanham o zoom como a grade)
    const tufos = new T.Group(); sc.add(tufos);
    { const rt = U.rng('tufos'), mT = [new T.MeshBasicMaterial(corPura('#5E9A3E')), new T.MeshBasicMaterial(corPura('#4C8A33'))], mF = ['#FFFFFF', '#FFD23F', '#F27DA3'].map((h) => new T.MeshBasicMaterial(corPura(h)));
      for (let k = 0; k < 160; k++) { const a = rt() * Math.PI * 2, r0 = 0.9 + Math.pow(rt(), 0.7) * 30, x = Math.cos(a) * r0, z = Math.sin(a) * r0 * 0.9 + 0.3;
        if (Math.abs(z) < 0.5 && Math.abs(x) < 1.5) continue;
        const tf = new T.Group(); tf.position.set(x, 0, z);
        for (let j = 0; j < 3; j++) { const f = new T.Mesh(new T.ConeGeometry(0.035, 0.16 + rt() * 0.1, 4), mT[j % 2]); f.position.set((j - 1) * 0.04, 0.08, 0); f.rotation.z = (j - 1) * 0.35; tf.add(f); }
        if (rt() < 0.3) { const fl = new T.Mesh(new T.SphereGeometry(0.035, 8, 6), mF[k % 3]); fl.position.y = 0.2; tf.add(fl); }
        tufos.add(tf); } }
    // v5 (14/11, dono: "tente fazer alguma coisa interessante no cenario do fundo"): o FUNDO CONTA A ESCALA.
    //   ~1 m a 30 m: morros e nuvens; 30 m a 5 km: SKYLINE de cidade no horizonte (predios com janelas);
    //   > 20 km: o ceu escurece ate' o ESPACO, com estrelas e a curva azul da atmosfera no horizonte.
    const cidade = new T.Group(); horizonte.add(cidade);
    { const rc = U.rng('cidade'), cores = ['#7F95AD', '#8DA2B8', '#6F86A0', '#9AAEC2'];
      const mats = cores.map((h) => new T.MeshBasicMaterial(corPura(h, { transparent: true, opacity: 0 })));
      const tj = janelas('#7F95AD'); const mJan = new T.MeshBasicMaterial(Object.assign(corPura('#FFFFFF', { transparent: true, opacity: 0 }), { map: tj }));
      for (let k = 0; k < 90; k++) { const a = (k / 90) * Math.PI * 2 + rc() * 0.03, r0 = 118 + rc() * 10, h = 3 + Math.pow(rc(), 2) * 16, w = 2.5 + rc() * 3.5;
        const m = new T.Mesh(new T.BoxGeometry(w, h, w), k % 5 === 0 ? mJan : mats[k % mats.length]); m.position.set(Math.cos(a) * r0, h / 2 - 0.3, Math.sin(a) * r0); m.lookAt(0, h / 2, 0); cidade.add(m);
        if (rc() < 0.18) { const an = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, h * 0.35, 4), mats[0]); an.position.set(m.position.x, h + h * 0.17, m.position.z); cidade.add(an); } }
      cidade.userData.mats = mats.concat([mJan]); }
    const espaco = new T.Mesh(new T.SphereGeometry(900, 32, 16), new T.MeshBasicMaterial(corPura('#050B1E', { transparent: true, opacity: 0, side: T.BackSide, depthWrite: false })));
    espaco.renderOrder = -2; horizonte.add(espaco);
    const estrelas = (() => { const rs = U.rng('estrelas'), n = 700, pos = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { const a = rs() * Math.PI * 2, b = Math.acos(rs() * 0.95), R0 = 850; pos[k * 3] = Math.sin(b) * Math.cos(a) * R0; pos[k * 3 + 1] = Math.cos(b) * R0; pos[k * 3 + 2] = Math.sin(b) * Math.sin(a) * R0; }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
      const m = new T.Points(g, new T.PointsMaterial({ color: '#FFFFFF', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, toneMapped: false, depthWrite: false })); m.renderOrder = -1; return m; })();
    horizonte.add(estrelas);
    const brilhoAtm = new T.Mesh(new T.TorusGeometry(300, 18, 8, 96), new T.MeshBasicMaterial(corPura('#7FC8FF', { transparent: true, opacity: 0, depthWrite: false })));
    brilhoAtm.rotation.x = Math.PI / 2; brilhoAtm.position.y = -6; horizonte.add(brilhoAtm);
    const fundoDaEscala = (d) => {
      const L = Math.log10(Math.max(1e-3, d));
      const cid = U.clamp((L - 1.2) / 0.5, 0, 1) * (1 - U.clamp((L - 3.4) / 0.5, 0, 1));
      cidade.userData.mats.forEach((m) => { m.opacity = cid; }); cidade.visible = cid > 0.01;
      const esp = Math.min(U.clamp((L - 4.0) / 1.2, 0, 1), itens.every((q) => q.tam < 20000) ? 0.2 : 1);   /* 30/12: fileira so' de montanhas e torres (< 20 km) ficava com o chao preto */
      espaco.material.opacity = esp * 0.97; estrelas.material.opacity = U.clamp((esp - 0.3) / 0.5, 0, 1); brilhoAtm.material.opacity = 0;   /* v12: abaixo */
      espaco.visible = esp > 0.01; estrelas.visible = esp > 0.3; brilhoAtm.visible = esp > 0.01;
      // nuvens somem no espaco
      horizonte.children.forEach((n) => { if (n.userData.v) n.visible = esp < 0.6; });
      // v9: no espaco nao existe gramado -- o chao, a grade e os tufos somem e os planetas ficam soltos no escuro
      const terra = 1 - U.clamp((esp - 0.25) / 0.45, 0, 1);
      chao.material.opacity = terra; chao.visible = terra > 0.01; terreno.material.opacity = terra; terreno.visible = terra > 0.01; grade.material.opacity = 0.9 * terra; grade.visible = terra > 0.01; tufos.visible = terra > 0.5;
      horizonte.children.forEach((n) => { if (n.isMesh && n.geometry && n.geometry.type === 'SphereGeometry' && !n.userData.v && n !== espaco) n.visible = terra > 0.3; });
      /* v12 (26/11): o anel da atmosfera (toro 300x a distancia, 6x abaixo) visto de lado virava uma FAIXA AZUL-CLARA reta atras dos
         planetas (qp1, Luna/Tierra ~28-33 s). Ele so' faz sentido como brilho na linha do horizonte enquanto ainda ha' chao: some com o chao. */
      brilhoAtm.material.opacity = esp * 0.6 * terra * terra; brilhoAtm.visible = brilhoAtm.material.opacity > 0.01;
    };
    const poeira = new T.Mesh(new T.RingGeometry(0.62, 1, 48), new T.MeshBasicMaterial({ color: '#E9DFC8', transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
    poeira.rotation.x = -Math.PI / 2; sc.add(poeira);
    const idxAlvo = (cn, i) => {
      if (typeof cn.alvo === 'number') return U.clamp(Math.round(cn.alvo), 0, Math.max(0, itens.length - 1));
      const k = itens.findIndex((it) => it.nome.toLowerCase() === String(cn.alvo || '').toLowerCase());
      return k >= 0 ? k : Math.min(i, itens.length - 1);
    };
    // o enquadramento que mostra os itens 0..a inteiros: centro e distancia
    function quadroDe(a) {
      if (!itens.length) return { cx: 0, cy: 1, d: 6 };
      const it = itens[a]; let x0 = Math.max(itens[0].x - itens[0].larg, it.x - Math.max(it.alt * 1.2, it.larg * 0.65)); const x1 = it.x + it.larg * 0.6;
      // v3: a comparacao do titulo precisa dos DOIS no quadro -- o item anterior entra sempre
      if (a > 0) x0 = Math.min(x0, itens[a - 1].x - itens[a - 1].larg * 0.65 - it.larg * 0.06);   /* v12: + respiro -- o anterior (e a pessoa) nao fica cortado na borda */   // v11: 0.95 deixava meia largura de folga
      const hfov = 2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect), vfov = (cam.fov * Math.PI) / 180;
      // v2 05/11: margens mais justas -- o item da vez ocupa o quadro (antes ~25% da altura)
      // v3: o item ocupa ~55% da altura util (antes 1,3x de folga + metade de baixo do quadro vazia)
      const h = it.alt * (a === 0 ? 1.36 : 1.15), w = x1 - x0,   /* v12: o 1o item sozinho (a pessoa) tinha a cabeca cortada -- a mira baixa (0,82) pede mais folga em cima */ d = Math.max((w / 2) / Math.tan(hfov / 2) * 0.95, (h / 2) / Math.tan(vfov / 2) * 0.98);
      return { cx: (x0 + x1) / 2, cy: it.alt * 0.5, d };
    }
    // interpola em LOG (a distancia muda por ordens de grandeza)
    const lerpLog = (a, b, k) => Math.exp(U.lerp(Math.log(a), Math.log(b), k));

    // ---------- v12 (26/11, dono: "os bonecos fazem movimento sem sentido, explicacoes com pouca interacao") ----------
    // (1) PILHA xN: o item anterior se REPETE ao lado do novo ate' a altura dele (ou em fila, se o novo e' comprido), uma copia
    //     por vez, com a contagem no topo; quando termina, o selo "xN MAS GRANDE" assenta. E' o "casi cinco personas, una sobre
    //     otra" do roteiro na imagem. So' quando a conta fecha com a medida real (1,5 a 40 copias, eixo certo).
    // (2) A PESSOA ATUA: olha para cima para o que esta' caindo, recua quando cai ao lado, aponta o item da vez e poe a mao na
    //     testa quando o item e' enorme; no resto fica parada (respira), sem girar a toa.
    const clonar = (g0) => { const ud = []; g0.traverse((o) => { ud.push([o, o.userData]); o.userData = {}; }); const c2 = g0.clone(true); ud.forEach(([o, u]) => { o.userData = u; }); return c2; };
    const pIdx = itens.findIndex((it) => it.rig);
    const pilhas = itens.map((it, a) => {
      if (a === 0 || !spec.cenas.some((cn, i) => idxAlvo(cn, i) === a)) return null;
      const pv = itens[a - 1], N = it.tam / pv.tam;
      if (it.empilhado || pv.empilhado) return null;   /* 28/12: a torre de copias ja' mostra a conta */
      if (!(N >= 1.5 && N <= 40)) return null;
      const alto = it.alt >= 0.9 * it.tam, vert = alto && pv.alt >= 0.9 * pv.tam, horiz = !alto && it.larg >= 0.9 * it.tam && pv.larg >= 0.9 * pv.tam;   /* a conta da pilha tem de fechar com a medida do selo */
      if (!vert && !horiz) return null;
      const base = vert && !pv.rig;   /* empilha em cima do original (ele conta como 1); a pessoa ganha uma coluna ao lado */
      const inteiros = Math.floor(N + 1e-6), fant = N - inteiros >= 0.15, nCop = (base ? inteiros - 1 : inteiros) + (fant ? 1 : 0);
      let xc = pv.x, zc = 0;
      if (vert && !base) { xc = Math.max(pv.x + pv.larg * 1.05, it.x - it.larg * 0.5 - pv.larg * 0.75);   /* coluna encostada no item novo: a medida fica lado a lado */ if (xc + pv.larg * 0.5 > it.x - it.larg * 0.5) zc = it.prof * 0.5 + pv.prof * 0.8; }
      if (horiz) zc = it.prof * 0.5 + pv.prof * 0.6;
      const copias = [];
      for (let k = 0; k < nCop; k++) {
        const cg = clonar(pv.g), fantasma = fant && k === nCop - 1; cg.rotation.set(0, 0, 0); cg.scale.copy(pv.s0);
        if (fantasma) cg.traverse((o) => { if (o.isMesh || o.isLineSegments) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.4; o.material.depthWrite = false; o.castShadow = false; } });
        const pos = vert ? new T.Vector3(xc, pv.y0 + (base ? k + 1 : k) * pv.alt, zc) : new T.Vector3(it.x - it.larg * 0.5 + pv.larg * (k + 0.5), pv.y0, zc);
        cg.position.copy(pos); cg.visible = false; sc.add(cg); copias.push({ g: cg, pos, fantasma });
      }
      return { a, N, vert, base, copias, pv, it, inteiros };
    });
    // quando cada copia aparece (s, dentro da cena) -- a mesma conta serve ao 3D e a contagem/selo
    const tempoPilha = (P) => { const n = P.copias.length, passo = U.clamp(1.3 / n, 0.07, 0.3); return { s0: 0.85, passo, fim: 0.85 + n * passo + 0.15 }; };
    function posePilhas(i, a, ant, local, teaser) {
      pilhas.forEach((P) => P && P.copias.forEach((c) => { c.g.visible = false; }));
      let ativa = null;
      const P = pilhas[a];
      if (P && !teaser) {
        const novo = a !== ant || i === 0, tp = tempoPilha(P); let vis = 0;
        P.copias.forEach((cp, k) => {
          const e = novo ? U.clamp((local - (tp.s0 + k * tp.passo)) / 0.3, 0, 1) : 1; if (e <= 0) return;
          const s1 = Math.max(0.001, Math.min(1.12, U.mola(e * 1.1, 11)));
          cp.g.visible = true; cp.g.scale.copy(P.pv.s0).multiplyScalar(s1);
          cp.g.position.set(cp.pos.x, cp.pos.y + (P.vert ? P.pv.alt * 0.9 * Math.pow(1 - e, 2) : 0), cp.pos.z); vis = k + 1;
        });
        const und = (P.base ? 1 : 0) + vis, ultimo = vis > 0 ? P.copias[vis - 1] : null;
        ativa = { P, vis, conta: Math.min(und, P.inteiros), completa: !novo || local >= tp.fim, topo: ultimo ? ultimo.pos : null, tp, novo };
      }
      const Q = pilhas[ant];   /* a pilha da cena anterior encolhe na troca */
      if (Q && a !== ant && local < 0.35) Q.copias.forEach((cp) => { const s1 = 1 - U.suave(local / 0.35); if (s1 <= 0.01) return; cp.g.visible = true; cp.g.scale.copy(Q.pv.s0).multiplyScalar(s1); cp.g.position.copy(cp.pos); });
      return ativa;
    }
    // ---- a pessoa atua (sem estado: a pose sai so' da cena e do tempo local) ----
    const env = (x, t0, sobe, fica, desce) => U.suave((x - t0) / Math.max(1e-3, sobe)) * (1 - U.suave((x - t0 - sobe - fica) / Math.max(1e-3, desce)));
    function posePessoa(it, i, local) {
      const cn = spec.cenas[i], a = idxAlvo(cn, i), ant = i > 0 ? idxAlvo(spec.cenas[i - 1], i - 1) : a, novo = a !== ant || i === 0;
      const dur = Math.max(1, cn.fim - cn.ini), alvo = itens[a] || it, sx = alvo.x >= it.x ? 1 : -1;
      const o = { sx, a, yaw: 0, pitch: 0, corpo: 0, inclina: 0, recuo: 0, pulo: 0, susto: 0, aponta: 0, testa: 0, acena: 0, boca: 0 };
      if (alvo === it) {   /* a cena e' dela ("empieza por ti"): acena para a camera */
        const t0 = (i === 0 && itens.length > 2) ? 1.45 : 0.6;
        o.acena = novo ? env(local, t0, 0.25, Math.min(1.6, dur * 0.4), 0.35) : 0; o.pitch = -0.05; return o;
      }
      const dx = Math.abs(alvo.x - it.x), cabY = it.alt * 0.88, olhaP = -U.clamp(Math.atan2(alvo.alt * 0.75 - cabY, Math.max(1e-6, dx - alvo.larg * 0.3)), 0, 0.75);
      const tL = 0.12 + 0.55 * 0.45, aoLado = (dx - alvo.larg * 0.5) / Math.max(alvo.alt, 1e-6) < 0.6 ? 1 : 0.45, enorme = alvo.tam / it.tam >= 6;
      const segura = U.clamp(dur * 0.3, 0.7, 1.4), tA = novo ? tL + 0.75 : 0.25, tS = tA + 0.25 + segura;
      o.yaw = sx * 0.55; o.corpo = sx * 0.28; o.pitch = olhaP;
      if (novo) {
        const antes = 1 - U.suave((local - tL) / 0.2);   /* enquanto cai, acompanha com o olhar la' de cima */
        o.pitch = U.lerp(olhaP, -0.7, antes * U.suave(local / 0.15));
        o.susto = aoLado * env(local, tL, 0.08, 0.45, 0.45); o.recuo = o.susto; o.pulo = env(local, tL, 0.12, 0, 0.2) * aoLado; o.boca = o.susto;
      }
      o.aponta = env(local, tA, 0.25, segura, 0.3);
      /* item ENORME: quando a camera recua, ela poe a mao na testa e olha longe (antes de apontar) e volta a fazer isso no fim */
      if (enorme) { o.testa = Math.max(novo ? env(local, 0.02, 0.22, tL + 0.35, 0.25) : 0, U.suave((local - tS + 0.15) / 0.35)); o.susto *= 0.5; o.recuo = o.susto; }
      o.pitch = U.lerp(o.pitch, Math.min(o.pitch, -0.35), o.testa); o.inclina = -0.05 * o.testa;
      return o;
    }
    const mistura = (p, q, k) => { const r = {}; for (const c in q) r[c] = typeof q[c] === 'number' ? U.lerp(p[c], q[c], k) : q[c]; return r; };
    const _V = (x, y, z) => new T.Vector3(x, y, z);
    function ikBraco(br, alvo, dica) {
      const S = br.S, la = br.E.distanceTo(S), lb = br.H.distanceTo(br.E), D = alvo.clone().sub(S), u = D.clone().normalize();
      const d = U.clamp(D.length(), Math.abs(la - lb) + 1e-4, la + lb - 1e-4), ca = U.clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
      const v = dica.clone().sub(u.clone().multiplyScalar(dica.dot(u))); if (v.lengthSq() < 1e-8) v.set(0, 0, 1); v.normalize();
      const E = S.clone().addScaledVector(u, la * ca).addScaledVector(v, la * sa), P = S.clone().addScaledVector(u, d);
      br.ombro.quaternion.setFromUnitVectors(br.E.clone().sub(S).normalize(), E.clone().sub(S).normalize());
      br.cot.quaternion.setFromUnitVectors(br.H.clone().sub(br.E).normalize(), P.sub(E).normalize().applyQuaternion(br.ombro.quaternion.clone().invert()));
    }
    function atuaPessoa(it, i, local, t) {
      const rg = it.rig; let o = posePessoa(it, i, local);
      if (i > 0 && local < 0.35) { const cA = spec.cenas[i - 1]; o = mistura(posePessoa(it, i - 1, cA.fim - cA.ini), o, U.suave(local / 0.35)); }   /* sem pulo na troca de cena */
      const sx = o.sx, h = it.alt;
      it.g.position.x = it.x - sx * h * 0.32 * o.recuo; it.g.position.y += h * 0.07 * o.pulo;
      it.g.rotation.set(0, o.corpo * (1 - 0.6 * o.acena), 0);
      rg.tronco.rotation.set(-0.12 * o.susto + o.inclina, 0, sx * 0.2 * o.susto); rg.tronco.scale.set(1, 1 + 0.008 * Math.sin(t * 2.3), 1);
      rg.cabeca.rotation.set(o.pitch + 0.1 * o.susto, o.yaw * (1 - o.acena), 0);
      rg.boca.scale.set(U.lerp(0.011, 0.03, o.boca), U.lerp(0.045, 0.03, o.boca), 0.012);
      // braco do lado do item: repouso / aponta / mao na testa / susto / aceno; o outro: repouso / susto
      /* 16/12 (intervencao QTG r6): na troca de cena `mistura` interpola tambem o indice `a` (ex.: 2,5) e itens[2,5] nao existe -- com cena curta (ritmo v2) o braco ainda apontava no fim da anterior e o render caia (run 49912845758). Indice inteiro: igual ao de antes quando ja' era inteiro. */
      it.g.updateMatrixWorld(true);
      [1, -1].forEach((l) => {
        const br = rg.bracos[l], doLado = l === sx; const pesos = [], alvos = [], dicas = [];
        const pA = doLado ? o.aponta : 0, pT = doLado ? o.testa * (1 - pA) : 0, pW = l === 1 ? o.acena : 0, pS = o.susto * (1 - pW);
        const pR = Math.max(0, 1 - pA - pT - pW - pS);
        pesos.push(pR); alvos.push(br.H.clone()); dicas.push(_V(l, -0.3, -0.4));
        if (pA > 0) { const it2 = itens[Math.round(o.a)] || itens[o.a | 0], w = rg.tronco.localToWorld(br.S.clone()), alvoW = _V(it2.x - sx * it2.larg * 0.25, Math.max(it2.alt * 0.55, w.y), 0);
          const dl = rg.tronco.worldToLocal(alvoW).sub(br.S); dl.z = Math.max(dl.z, dl.length() * 0.15); dl.normalize(); dl.y = Math.min(dl.y, 0.8); dl.normalize();
          pesos.push(pA); alvos.push(br.S.clone().addScaledVector(dl, 0.33)); dicas.push(_V(0, -1, -0.3)); }
        if (pT > 0) { pesos.push(pT); alvos.push(_V(l * 0.02, 0.475, 0.125)); dicas.push(_V(l, 0.4, 0.1)); }
        if (pW > 0) { pesos.push(pW); alvos.push(_V(l * (0.27 + 0.06 * Math.sin(t * 11)), 0.46, 0.06)); dicas.push(_V(l, -1, 0)); }
        if (pS > 0) { pesos.push(pS); alvos.push(_V(l * 0.24, 0.42, 0.13)); dicas.push(_V(l, -1, 0)); }
        const tot = pesos.reduce((s1, x1) => s1 + x1, 0) || 1, alvo = _V(0, 0, 0), dica = _V(0, 0, 0);
        pesos.forEach((pw, k) => { alvo.addScaledVector(alvos[k], pw / tot); dica.addScaledVector(dicas[k], pw / tot); });
        ikBraco(br, alvo, dica);
      });
    }
    const fmtM = (v) => (v >= 1000 ? (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' km' : v >= 1 ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' m' : (v * 100).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' cm');
    /* 16/12 (intervencao QTG, braco ee2-qtg-001 -- so' com spec.ritmo_v2): 2o e 3o PLANO na cena longa. Depois que o voo da
       troca assenta, um corte seco para outro enquadramento do MESMO item (do outro lado e mais alto; depois mais perto do
       lado de ca'), e a camera segue andando devagar. r4: 1o corte em 40% da cena (>=1 s), depois a cada 1,5 s; cena >=2,4 s (r3: ivc ficou em 19-19,6 trocas/min). As refs trocam a imagem 21-27 vezes por minuto; o QTG fazia ~14.
       Nada muda sem a flag. Nao corta nos ultimos 3 s (cartao do CTA). */
    function planoRitmo(cn, local, teaser, lado) {
      if (!spec.ritmo_v2 || teaser) return null;
      const D = cn.fim - cn.ini, t0 = Math.max(1.0, 0.4 * D), passo = 1.5, fimV = Number(spec.dur_s) || 1e9;
      if (D < 2.4) return null;
      let n = 0, tc = t0;
      for (let x = t0; x < D - 0.8 && cn.ini + x < fimV - 3.0; x += passo) { if (local >= x) { n++; tc = x; } }
      if (!n) return null;
      const u = U.clamp((local - tc) / passo, 0, 1);
      return n % 2 ? { ang: -lado * 0.5, dElev: 0.18, kd: 1.05 - 0.06 * u } : { ang: lado * 0.62, dElev: -0.04, kd: 0.95 - 0.05 * u };
    }
    /* r7 (16/12, so' com spec.ritmo_v2): folga do item na tela (cantos da base, cantos do topo e topo central projetados):
       o menor entre borda esquerda/direita, topo abaixo do HUD (20%) e base acima da legenda (68%); negativo = sai do quadro. */
    function folgaItem(it, cx, cy, miraY, d_, ang_, el_) {
      const my = el_ > 0.01 ? U.lerp(miraY, 0, U.clamp(el_ / 0.4, 0, 1)) : miraY;
      cam.position.set(cx + Math.sin(ang_) * d_ * Math.cos(el_), cy * 0.55 + d_ * Math.sin(el_), Math.cos(ang_) * d_ * Math.cos(el_));
      cam.lookAt(cx, my, 0); cam.updateMatrixWorld(true);
      let f = 1;
      for (const [x3, y3] of [[it.x - it.larg * 0.5, 0], [it.x + it.larg * 0.5, 0], [it.x - it.larg * 0.5, it.alt], [it.x + it.larg * 0.5, it.alt], [it.x, it.alt]]) {
        const v = new T.Vector3(x3, y3, 0).project(cam), sx = v.x * 0.5 + 0.5, sy = -v.y * 0.5 + 0.5;
        f = Math.min(f, sx, 1 - sx, sy - 0.27, 0.68 - sy, v.z < 1 ? 1 : -1);   /* 23/12: era 0.2; a etiqueta (ate y 590) cobria o rosto do item */
      }
      return f;
    }
    /* r7b (16/12, so' com spec.ritmo_v2): o enquadramento de sempre (quadroDe) deixa o item alto e estreito com o topo na borda
       de cima -- a etiqueta dele fica fora do quadro a cena toda (ive r5: Torre Latinoamericana; igual sem a flag). Por item,
       uma vez: o menor recuo (x1 a x1,9) que deixa o item com folga >= 6% (cabe a etiqueta acima do topo) no balanco normal
       da camera. Interpolado em log na troca, como a distancia -- sem pulo. */
    const kdFit = [];
    function recuoItem(j) {
      if (!itens[j]) return 1;   /* 23/12: vale sempre (sem ritmo_v2 a cabeca da pessoa e o topo do Cristo saiam do quadro) */
      if (kdFit[j] != null) return kdFit[j];
      const B = quadroDe(j), r = itens[j].larg / Math.max(1e-6, itens[j].alt), el = U.clamp(0.17 + U.clamp((Math.log(r) - 1.2) / 2.4, 0, 0.75), 0, 0.9);
      let melhor = 1, fm = -1e9;
      for (const kd of [1, 1.1, 1.2, 1.35, 1.5, 1.7, 1.9]) {
        const f = Math.min(...[-0.21, 0, 0.21].map((an) => folgaItem(itens[j], B.cx, B.cy, B.cy * 0.82, B.d * kd, an, el)));
        if (f >= 0.06) { melhor = kd; fm = f; break; }
        if (f > fm + 0.01) { fm = f; melhor = kd; }
      }
      kdFit[j] = melhor; return melhor;
    }
    function quadro(t) {
      const { c: cn, i, k, local } = U.cenaEm(spec, t), a = idxAlvo(cn, i), ant = i > 0 ? idxAlvo(spec.cenas[i - 1], i - 1) : a;
      // 14/11 (dados: perde gente no comeco): GANCHO -- o video abre 0,6 s no MAIOR item, escondido atras de um "?" gigante,
      // e voa ate' o primeiro. Abre a pergunta que so' o fim responde.
      const teaser = i === 0 && itens.length > 2 && t < 1.3, ultimo = itens.length - 1;
      /* 23/12 (curvas de retencao): o voo do maior item ate' o 1o passava ~0,7 s so' sobre grama vazia. Agora CORTA no fim do "?"
         e assenta de perto no 1o item: nunca ha quadro sem objeto. */
      const corta = teaser && t >= 0.6;
      const A = corta ? { ...quadroDe(a), d: quadroDe(a).d * 0.72 } : teaser ? quadroDe(ultimo) : quadroDe(ant), B = quadroDe(a), q = teaser ? U.saida(U.clamp((t - 0.6) / 0.7, 0, 1)) : U.suave(U.clamp(k * 2.4, 0, 1));
      const dA = A.d * (corta ? recuoItem(a) : teaser ? 1 : recuoItem(ant)), dB = B.d * recuoItem(a);
      let d = lerpLog(dA, dB, q);
      /* 23/12 (curvas de retencao: maior tombo do QTG entre 5 e 7 s): cx/cy andavam em linha reta no TEMPO enquanto a distancia anda em
         log, e no meio da passagem a camera, ainda baixa e perto, olhava so' grama. Agora o centro anda junto com a DISTANCIA
         (afastar a partir de um ponto fixo): o item anterior encolhe a vista de todos ate' o novo aparecer. */
      const qd = Math.abs(dA - dB) > 0.05 * Math.max(dA, dB) ? U.clamp((d - dA) / (dB - dA), 0, 1) : q;
      let cx = U.lerp(A.cx, B.cx, qd), cy = U.lerp(A.cy, B.cy, qd);
      // 24/10: enquanto o cartaz do titulo esta' no alto (y 170 a ~430), o item cabe
      // na faixa livre entre ele e a legenda -- antes o cartaz cobria a cabeca da
      // pessoa e a etiqueta "PERSON 1.7 m". Depois a camera volta ao normal.
      const wT = spec.titulo ? 1 - U.suave(U.clamp((t - 3.0) / 0.8, 0, 1)) : 0;
      let miraY = cy * 0.82;   // v3: mira mais perto do centro do item -- ele desce para o meio do quadro
      if (wT > 0 && itens[a]) {
        const vt = Math.tan((cam.fov * Math.PI) / 360), faixa = 640 / H;
        const dT = Math.max(d, itens[a].alt / (2 * vt * faixa));
        d = lerpLog(d, dT, wT);
        // a faixa livre (y 640 a 1280) tem o centro no meio da tela: mira no meio do item
        miraY = U.lerp(miraY, itens[a].alt * 0.5, wT);
      }
      // camera quase ao rés do chao, de frente: o ceu domina e o chao fica numa
      // faixa embaixo; mirar abaixo do centro do objeto o SOBE no quadro (a
      // legenda mora em 70% da altura)
      // v4: na TROCA a camera voa em arco (gira para um lado e sobe) e assenta; parada, gira devagar em volta
      const lado = i % 2 ? -1 : 1, salto = Math.abs(Math.log(B.d / Math.max(1e-9, A.d)));
      const voo = a !== ant ? Math.sin(Math.PI * q) : 0;
      let ang = lado * (0.42 * voo + 0.16 * Math.sin(local * 0.9)) + Math.sin(t * 0.35) * 0.05;
      // entrada do item da vez: cai do alto e quica (mola); os outros ficam no tamanho normal
      const entra = a !== ant || i === 0 ? U.clamp((local - 0.12) / 0.55, 0, 1) : 1;
      itens.forEach((it, j) => { const sEnt = j === a && entra < 1 ? Math.max(0.001, U.mola(entra * 1.4, 9)) : 1;
        it.g.scale.copy(it.s0).multiplyScalar(sEnt); it.g.position.y = it.y0 * sEnt + (j === a && entra < 1 ? it.alt * 1.6 * Math.pow(1 - U.clamp(entra * 2.2, 0, 1), 2) : 0); });
      // 14/11 (dono: "bonecos estaticos"): a pessoa de referencia respira, troca o peso e gira o corpo devagar
      itens.forEach((it) => { const gi = it.g.userData.gira || (it.g.children[0] && it.g.children[0].userData && it.g.children[0].userData.gira); if (gi) gi.rotation.y = t * 0.35; });   // planeta gira
      /* v12 (26/11, dono: "movimento sem sentido"): o giro/balanco a toa saiu -- a pessoa ATUA conforme a cena (atuaPessoa) */
      itens.forEach((it) => { if (it.rig) atuaPessoa(it, i, local, t); else if (it.vivo) { it.g.rotation.set(0, 0, 0); } });
      const pilhaQ = posePilhas(i, a, ant, local, teaser);
      const pouso = U.clamp((entra - 0.45) / 0.4, 0, 1), treme = a !== ant && pouso > 0 && pouso < 1 ? (1 - pouso) * 0.012 : 0;
      // v2 05/11: item chato e largo (avião, pista, zona) visto do chão vira uma linha;
      // a câmera sobe em ângulo proporcional a largura/altura e mostra a ÁREA.
      const elevDe = (j) => { const it = itens[j]; if (!it) return 0; const r = it.larg / Math.max(1e-6, it.alt); return U.clamp((Math.log(r) - 1.2) / 2.4, 0, 0.75); };
      let elev = U.clamp(0.17 + U.lerp(elevDe(ant), elevDe(a), q) + 0.32 * voo * U.clamp(salto / 1.5, 0.35, 1), 0, 0.9);
      const pv2 = planoRitmo(cn, local, teaser, lado);
      if (pv2 && itens[a]) {
        /* r7 (16/12): o 2o/3o plano nao pode perder o item da vez -- antes (amostras ive/ivc r5) o giro tirava o topo ou o
           item inteiro do quadro e a etiqueta sumia. Mede a folga do item (cantos e topo projetados) no plano normal e no
           novo; aceita o novo so' se ele nao piorar (ou ficar com folga >= 3%); senao tenta meio giro sem aproximar; senao fica no normal. */
        const folga = (d_, ang_, el_) => folgaItem(itens[a], cx, cy, miraY, d_, ang_, el_);
        const f0 = folga(d, ang, elev), op = [[pv2.kd, pv2.ang, pv2.dElev], [1, pv2.ang * 0.5, pv2.dElev * 0.5]];
        for (const [kd, an, de] of op) {
          const d2 = d * kd, a2 = an + 0.05 * Math.sin(local * 0.9), e2 = U.clamp(elev + de, 0.1, 0.9);
          if (folga(d2, a2, e2) >= Math.min(f0, 0.03)) { d = d2; ang = a2; elev = e2; break; }
        }
      }
      if (elev > 0.01) { miraY = U.lerp(miraY, 0, U.clamp(elev / 0.4, 0, 1)); }
      cam.position.set(cx + Math.sin(ang) * d * Math.cos(elev) + Math.sin(t * 61) * treme * d, cy * 0.55 + d * Math.sin(elev) + Math.cos(t * 53) * treme * d, Math.cos(ang) * d * Math.cos(elev));
      horizonte.position.set(cam.position.x, 0, cam.position.z); horizonte.scale.setScalar(d);
      horizonte.children.forEach((n) => { if (n.userData.v) n.rotation.z = 0; });
      horizonte.rotation.y = t * 0.012; fundoDaEscala(d);
      itens.forEach((it, j) => { const e2 = j === a && entra < 1 ? U.clamp(entra * 1.6, 0, 1) : 1; it.sm.material.opacity = 0.55 * e2 * (chao.material.opacity != null ? chao.material.opacity : 1); it.sm.visible = it.sm.material.opacity > 0.01; }); tufos.position.set(cx, 0, 0); tufos.scale.setScalar(d * 0.5);
      if (itens[a]) { const it = itens[a], qp = U.clamp((entra - 0.5) / 0.5, 0, 1);
        poeira.visible = a !== ant && qp > 0 && qp < 1; poeira.position.set(it.x, Math.max(1e-4, d * 0.0006), 0);
        poeira.scale.setScalar(Math.max(it.larg * 0.6, it.alt * 0.3) * (0.55 + qp * 0.8)); poeira.material.opacity = 0.45 * (1 - qp) * (1 - qp); } cam.near = d / 5000; cam.far = d * 2000; cam.updateProjectionMatrix();
      if (T3) {
        chao.position.set(cx, 0, 0); chao.scale.setScalar(d * 600);   // v4: com o voo em arco a borda do disco (60x) aparecia como cupula
        grade.position.set(cx, d * 0.0004, 0); grade.scale.setScalar(d * 6); terreno.position.set(cx, d * 0.0004, 0); terreno.scale.setScalar(d * 9);
        nevoa.near=d*25;nevoa.far=d*160;   // v3: a nevoa a 6x lavava o chao de branco
        sol.position.set(cx - d * 1.25, d * 1.45, d * 0.5); sol.target.position.set(cx, 0, 0); sol.target.updateMatrixWorld();
        const sh = sol.shadow.camera; sh.left = sh.bottom = -d * 1.2; sh.right = sh.top = d * 1.2; sh.near = d * 0.05; sh.far = d * 5; sh.updateProjectionMatrix();
      }
      cam.lookAt(cx, miraY, 0);
      U3.render(R, sc, cam, spec, t); c.drawImage(gl, 0, 0, W, H);
      // v9 (14/11 noite, dono: "comecaram a aparecer umas bolas estranhas quando o objeto fica muito pequeno, estragando o video"):
      // a LUPA redonda saiu. O anterior continua no quadro em escala real; a etiqueta dele ganha uma seta ate' o ponto (abaixo).
      // v4: LINHAS DE VELOCIDADE quando o salto de tamanho e' grande (a camera recua por ordens de grandeza)
      if (a !== ant && salto > 0.7 && voo > 0.05) {
        const rv = U.rng('vel' + i), forca = voo * U.clamp(salto / 3, 0.3, 1);
        c.save(); c.translate(W / 2, H * 0.48); c.strokeStyle = 'rgba(255,255,255,' + (0.55 * forca).toFixed(3) + ')'; c.lineCap = 'round';
        for (let k = 0; k < 46; k++) { const an = rv() * Math.PI * 2, r0 = 300 + rv() * 260 + ((t * 2400 + rv() * 900) % 700), len = 90 + rv() * 220 * forca;
          c.lineWidth = 3 + rv() * 6; c.beginPath(); c.moveTo(Math.cos(an) * r0, Math.sin(an) * r0); c.lineTo(Math.cos(an) * (r0 + len), Math.sin(an) * (r0 + len)); c.stroke(); }
        c.restore();
      }
      // etiquetas: nome e altura de cada item visivel, ancoradas no topo dele.
      // 23/10: o destaque e' posto primeiro; etiqueta secundaria que bateria
      // numa ja posta some (antes "1 BARCO" cobria "KHALIFA"); nunca sai pela
      // borda (conta a largura real) nem sobe para baixo do selo do alto.
      const comHud = !!(cn.hud && typeof cn.hud !== 'object');
      const yMin = spec.titulo && t < 3.4 ? 620 : comHud ? 590 : 330, postas = [];   // v4: o titulo vem antes do HUD
      // v5 (14/11, dono: "muitos detalhes um em cima do outro"): so' a etiqueta do item da vez e a do anterior
      let caixaA = null;   /* r8: caixa da etiqueta do item da vez (a cota para embaixo dela, so' com ritmo_v2) */
      const ordem = teaser ? [] : [a, a - 1].filter((j) => j >= 0 && j < itens.length && !(j === a - 1 && pilhaQ && pilhaQ.vis > 0));   /* v12: com a pilha no quadro a contagem faz o papel da etiqueta do anterior */
      ordem.forEach((j) => {
        const it = itens[j];
        const p = new T.Vector3(it.x, it.alt, 0).project(cam); if (p.z > 1) return;
        const px = (p.x * 0.5 + 0.5) * W, py = (-p.y * 0.5 + 0.5) * H; if (px < -50 || px > W + 50 || py < 0) return;
        const tamPx = Math.abs(py - (-new T.Vector3(it.x, 0, 0).project(cam).y * 0.5 + 0.5) * H); const mini = tamPx < 26 && j !== a;
        const conta = j === a && (a !== ant || i === 0) ? U.saida(U.clamp((local - 0.2) / 0.7, 0, 1)) : 1;   // v4: o numero CONTA ate' a medida
        const v = it.tam * conta, real = v >= 1000 ? (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' km' : v >= 1 ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' m' : (v * 100).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' cm';
        const destaque = j === a, ent = destaque ? U.mola(local - 0.15, 10) : 1;
        c.save();
        c.font = (destaque ? '64px' : '42px') + ' "Lilita One", sans-serif';
        // v3: "AUTOBÚS DE 12 METROS / 12 m" repetia a medida -- se o nome ja traz numero, fica so o nome
        const l1 = it.nome.toUpperCase(), soNome = /\d/.test(it.nome), w1 = Math.min(W - 40, Math.max(c.measureText(l1).width, soNome ? 0 : c.measureText(real).width) + 40), hh = soNome ? (destaque ? 92 : 66) : destaque ? 150 : 104;
        const meia = Math.min(w1 * 0.58 + 20, W / 2); /* 01/01: nome longo passava do limite e a etiqueta saia cortada na borda */ let bx = U.clamp(px, meia, W - meia), by = Math.max(yMin, py - (mini ? 78 : 40));
        /* 23/12: com o cartaz do titulo no alto a etiqueta descia sobre o ROSTO da pessoa; quando isso acontece ela vai para o lado (a cota fica a direita) */
        if (destaque && it.rig && by > py - 8) { const lx = px - tamPx * 0.17 - w1 / 2 - 24; if (lx - w1 / 2 > 24) { bx = lx; by = Math.max(yMin, py + hh * 0.75); } }
        if (mini) { c.save(); c.fillStyle = 'rgba(255,255,255,0.92)'; c.beginPath(); c.moveTo(px - 16, by - 2); c.lineTo(px + 16, by - 2); c.lineTo(px, by + 30); c.closePath(); c.fill(); c.restore(); }
        const caixa = [bx - w1 / 2, by - hh, bx + w1 / 2, by];
        if (!destaque && postas.some((r) => caixa[0] < r[2] + 12 && caixa[2] > r[0] - 12 && caixa[1] < r[3] + 12 && caixa[3] > r[1] - 12)) { c.restore(); return; }
        postas.push(caixa); if (destaque) caixaA = caixa;
        c.translate(bx, by); c.scale(ent, ent);
        c.textAlign = 'center'; c.textBaseline = 'bottom';
        U.rr(c, -w1 / 2, -hh, w1, hh, 22); c.fillStyle = destaque ? '#FFD23F' : 'rgba(255,255,255,0.85)'; c.fill();
        c.fillStyle = '#1B1B1B';
        if (soNome) c.fillText(l1, 0, -hh * 0.18, w1 - 30);
        else { c.fillText(l1, 0, -hh / 2 + 4, w1 - 30); c.font = (destaque ? '54px' : '36px') + ' "Lilita One", sans-serif'; c.fillText(real, 0, -12, w1 - 30); }
        c.restore();
      });
      if (teaser && t < 0.6) {
        const sp = U.mola(t, 10), fora = U.clamp((t - 0.6) / 0.35, 0, 1);
        const iu = itens[ultimo], pc = new T.Vector3(iu.x, iu.alt * 0.5, 0).project(cam), pt = new T.Vector3(iu.x, iu.alt, 0).project(cam), pb = new T.Vector3(iu.x, 0, 0).project(cam);
        const qx = U.clamp((pc.x * 0.5 + 0.5) * W, 200, W - 200), qy = U.clamp((-pc.y * 0.5 + 0.5) * H, 500, 1250), hpx = Math.abs(pt.y - pb.y) * 0.5 * H, esc = U.clamp(hpx / 380, 0.55, 1.2);
        c.save(); c.globalAlpha = 1 - fora; c.translate(qx, qy); c.scale(sp * esc, sp * esc); c.rotate(Math.sin(t * 9) * 0.06);   // o ? fica SOBRE o maior item
        c.font = '420px "Lilita One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 26; c.strokeStyle = '#1B1B1B'; c.strokeText('?', 0, 0); c.fillStyle = '#FFD23F'; c.fillText('?', 0, 0); c.restore();
      }
      // A COTA (23/10, pedido do dono: o canal "dimensiona as coisas"): uma linha
      // de medida ao lado do item em destaque, que cresce do chao ate o topo com
      // setas nas pontas -- o olho le o tamanho antes de ler o numero.
      if (itens[a]) {
        const it = itens[a], xl = it.x + it.larg * 0.62;
        const p0 = new T.Vector3(xl, 0, 0).project(cam), p1 = new T.Vector3(xl, it.alt, 0).project(cam);
        const x0 = (p0.x * 0.5 + 0.5) * W, y0 = (-p0.y * 0.5 + 0.5) * H, y1 = (-p1.y * 0.5 + 0.5) * H, x1 = (p1.x * 0.5 + 0.5) * W;
        const cresce = U.saida(U.clamp((local - 0.35) / 0.7, 0, 1)), alto = y0 - y1;
        if (cresce > 0 && alto > 40 && x0 > 20 && x0 < W - 20 && p0.z < 1) {
          let yt = y0 - alto * cresce, xt = x0 + (x1 - x0) * cresce, topoOk = true;
          /* r8 (16/12, intervencao QTG, so' com spec.ritmo_v2): com o recuo do r7 o item fica mais estreito que a etiqueta dele e a
             regua subia POR CIMA do nome (revisor: ivc HYPERION, ive FLATIRON/KHALIFA). A regua para 14 px abaixo da etiqueta. */
          if (spec.ritmo_v2 && caixaA && x0 > caixaA[0] - 16 && x0 < caixaA[2] + 16 && yt < caixaA[3] + 14) {
            const yl = caixaA[3] + 14; xt = x0 + (x1 - x0) * U.clamp((y0 - yl) / Math.max(1, alto), 0, 1); yt = yl; topoOk = false; }
          if (!spec.ritmo_v2 || y0 - yt >= 30) { c.save(); c.strokeStyle = '#FFFFFF'; c.fillStyle = '#FFFFFF'; c.lineWidth = 6; c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 8;
          c.setLineDash([]); c.beginPath(); c.moveTo(x0, y0); c.lineTo(xt, yt); c.stroke();
          c.beginPath(); c.moveTo(x0 - 22, y0); c.lineTo(x0 + 22, y0); c.stroke();
          // marcas a cada 10% da altura
          for (let k = 1; k < 10; k++) { const yy = y0 - alto * k / 10; if (yy < yt) break; c.lineWidth = 3; c.beginPath(); c.moveTo(x0 - (k % 5 ? 8 : 16), yy); c.lineTo(x0 + (k % 5 ? 8 : 16), yy); c.stroke(); }
          if (cresce > 0.98 && topoOk) { c.lineWidth = 6; c.beginPath(); c.moveTo(x1 - 22, y1); c.lineTo(x1 + 22, y1); c.stroke();
            c.beginPath(); c.moveTo(x1, y1 - 2); c.lineTo(x1 - 14, y1 + 24); c.lineTo(x1 + 14, y1 + 24); c.closePath(); c.fill(); }
          c.restore(); }
        }
      }
      // v4: SELO "xN" -- quantas vezes o item da vez e' maior (ou menor) que o anterior; gira e assenta com mola
      const tSelo = pilhaQ && pilhaQ.novo ? pilhaQ.tp.fim : 0.55;   /* v12: com pilha, o selo assenta quando a contagem fecha */
      if (a > 0 && itens[a] && itens[a - 1] && local > tSelo && !(spec.titulo && t < 3.3) && t < (Number(spec.dur_s) || 1e9) - 2.8) {
        const rz = itens[a].tam / itens[a - 1].tam, maior = rz >= 1, x = maior ? rz : 1 / rz;
        if (x >= 1.5) {
          const fmt = x >= 1e6 ? (x / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'M' : x >= 1e4 ? Math.round(x / 1e3) + 'K' : x >= 10 ? Math.round(x).toLocaleString('en-US') : x.toFixed(1).replace(/\.0$/, '');
          const lg = /^es/i.test(spec.idioma || '') ? (maior ? 'MÁS GRANDE' : 'MÁS PEQUEÑO') : /^pt/i.test(spec.idioma || '') ? (maior ? 'MAIOR' : 'MENOR') : (maior ? 'BIGGER' : 'SMALLER');
          const sp = U.mola(local - tSelo, 9), gira = (1 - U.clamp((local - tSelo) / 0.35, 0, 1)) * -0.5;
          c.save(); c.translate(W / 2, H * 0.785); c.rotate(gira); c.scale(sp * 0.8, sp * 0.8); c.textAlign = 'center'; c.textBaseline = 'middle';   // faixa livre abaixo da legenda
          c.font = '118px "Lilita One", sans-serif'; const t1 = '×' + fmt; const w1 = c.measureText(t1).width; c.font = '50px "Lilita One", sans-serif'; const w2 = c.measureText(lg).width;
          const ww = Math.max(w1, w2) + 80; U.rr(c, -ww / 2, -100, ww, 200, 40); c.fillStyle = '#E8473C'; c.fill(); c.lineWidth = 8; c.strokeStyle = '#1B1B1B'; c.stroke();
          c.fillStyle = '#FFFFFF'; c.font = '118px "Lilita One", sans-serif'; c.fillText(t1, 0, -18); c.font = '50px "Lilita One", sans-serif'; c.fillText(lg, 0, 58); c.restore();
        }
      }
      // v12: CONTAGEM da pilha -- um numero no topo da coluna acompanha cada copia que chega (1, 2, 3...)
      if (pilhaQ && pilhaQ.vis > 0 && pilhaQ.novo && !pilhaQ.completa && pilhaQ.topo) {
        const P = pilhaQ.P, tp0 = pilhaQ.topo, pt = new T.Vector3(tp0.x + (P.vert ? 0 : P.pv.larg * 0.5), P.vert ? tp0.y - P.pv.y0 + P.pv.alt : P.pv.alt, tp0.z).project(cam);
        const px = (pt.x * 0.5 + 0.5) * W, py = (-pt.y * 0.5 + 0.5) * H, kk = pilhaQ.P.base ? pilhaQ.vis + 1 : pilhaQ.vis;
        const tk = pilhaQ.tp.s0 + (pilhaQ.vis - 1) * pilhaQ.tp.passo, pop = U.mola(local - pilhaQ.tp.s0 + 0.02, 12) * (1 + 0.18 * (1 - U.clamp((local - tk) / 0.12, 0, 1)));   /* entra uma vez e pulsa a cada copia */
        if (pt.z < 1 && px > -40 && px < W + 40) {
          const txt = kk > P.inteiros ? P.N.toFixed(1).replace(/\.0$/, '') : String(kk), bx = U.clamp(px, 90, W - 90), by = U.clamp(py - 70, cn.hud ? 440 : 360, H * 0.62);
          c.save(); c.translate(bx, by); c.scale(pop, pop); c.font = '86px "Lilita One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          const w = Math.max(110, c.measureText(txt).width + 50); U.rr(c, -w / 2, -56, w, 112, 30); c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 6; c.strokeStyle = '#1B1B1B'; c.stroke();
          c.beginPath(); c.moveTo(-16, 54); c.lineTo(16, 54); c.lineTo(0, 78); c.closePath(); c.fillStyle = '#FFFFFF'; c.fill();
          c.fillStyle = '#E8473C'; c.fillText(txt, 0, 4); c.restore();
        }
      }
      // v12: tamanhos PARECIDOS (menos de 1,5x): uma linha tracejada na altura do anterior atravessa ate' o novo e a sobra
      // (ou a falta) fica marcada na cota com o numero -- "sobran 33 m" vira imagem.
      if (a > 0 && itens[a] && itens[a - 1] && !teaser && local > 0.9 && !(spec.titulo && t < 3.3)) {
        const it = itens[a], pv = itens[a - 1], rz = it.tam / pv.tam;
        if ((rz >= 1.04 && rz < 1.5 || rz <= 1 / 1.04 && rz > 1 / 1.5) && it.alt >= 0.9 * it.tam && pv.alt >= 0.9 * pv.tam) {   /* 27/12: a cota e' vertical; com item comprido ou deitado o +N m nao batia com a altura */
          const pr = (x3, y3) => { const v = new T.Vector3(x3, y3, 0).project(cam); return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H, v.z]; };
          const xl = it.x + it.larg * 0.62, [xa, ya] = pr(pv.x - pv.larg * 0.45, pv.alt), [xb, yb, zb] = pr(xl, pv.alt), [, yt] = pr(xl, it.alt);
          const e = U.saida(U.clamp((local - 0.9) / 0.5, 0, 1));
          if (zb < 1 && Math.abs(yb - yt) > 18) {
            c.save(); c.strokeStyle = '#FFD23F'; c.lineWidth = 7; c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 8; c.setLineDash([22, 14]);
            c.beginPath(); c.moveTo(xa, ya); c.lineTo(xa + (xb - xa) * e, ya + (yb - ya) * e); c.stroke(); c.setLineDash([]);
            if (e > 0.95) {
              const k2 = U.saida(U.clamp((local - 1.4) / 0.4, 0, 1)), ytB = spec.ritmo_v2 && caixaA && xb > caixaA[0] - 16 && xb < caixaA[2] + 16 ? Math.min(yb, Math.max(yt, caixaA[3] + 14)) : yt; c.lineWidth = 14; c.beginPath(); c.moveTo(xb, yb); c.lineTo(xb, yb + (ytB - yb) * k2); c.stroke();   /* r8: idem, para embaixo da etiqueta */
              const dif = Math.abs(it.tam - pv.tam), txt = (rz > 1 ? '+' : '−') + fmtM(dif);
              c.font = '64px "Lilita One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(txt).width + 44, pop = U.mola(local - 1.5, 11);
              const bx = U.clamp(xb - w / 2 - 26, w / 2 + 16, W - w / 2 - 16);
              let by = U.clamp(Math.max(yb, yt) + 62, 400, H * 0.62);   /* abaixo da linha: em cima batia na etiqueta do item */
              if (spec.ritmo_v2) {   /* 16/12 (intervencao QTG r5, so' com a flag): com a camera mais perto a cota ainda cobria a etiqueta do item (amostra ivc4, HYPERION) -- desce para baixo da etiqueta */
                for (const r of postas) { if (bx - w / 2 < r[2] + 10 && bx + w / 2 > r[0] - 10 && by - 44 < r[3] + 10 && by + 44 > r[1] - 10) by = Math.min(H * 0.64, r[3] + 58); }
              }
              c.translate(bx, by); c.scale(pop, pop); c.shadowBlur = 0; U.rr(c, -w / 2, -44, w, 88, 24); c.fillStyle = '#FFD23F'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#1B1B1B'; c.stroke(); c.fillStyle = '#1B1B1B'; c.fillText(txt, 0, 3);
            }
            c.restore();
          }
        }
      }
      // v3: o HUD aparecia atras do cartaz do titulo -- so' entra depois dele
      if (cn.hud && typeof cn.hud !== 'object' && local > 0.3 && !(spec.titulo && t < 3.3)) { const s = U.mola(local - 0.3, 10); c.save(); c.translate(W / 2, 300); c.scale(s, s); c.font = '120px "Lilita One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        const txt = U.hud(c, cn.hud, c.canvas.width * 0.84 - 70, 44), w = c.measureText(txt).width + 70; U.rr(c, -w / 2, -78, w, 156, 34); c.fillStyle = '#1B1B1B'; c.fill(); c.fillStyle = '#FFD23F'; c.fillText(txt, 0, 6); c.restore(); }
      U.cartaz(c, spec, t, { fonte: '84px "Lilita One", sans-serif', y: 170, fundo: '#FFD23F', borda: '#1B1B1B', cor: '#1B1B1B', altura_linha: 100, dur: 3.0 });
      U.ctaFinal(c, spec, t);
      U.legenda(c, spec, t, { fonte: '100px "Lilita One", sans-serif', y: H * 0.70, cor: '#FFFFFF', cor_ativa: '#FFD23F', contorno: 18, caixa: true, por_vez: 3 });
    }
    return { quadro, dispose: () => U3.liberar(R, sc) };
  }
  MOTORES.escala = { criar };
})();
