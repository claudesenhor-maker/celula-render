import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const fonte=fs.readFileSync(process.env.LOWPOLY_FONTE || new URL('../estilos/lowpoly.js',import.meta.url),'utf8');
const inicio=fonte.indexOf('      if (o.terreno &&');
assert.ok(inicio>=0,'bloco de animação do terreno ausente');
const animar=new Function('o','acao','k','U',fonte.slice(inicio,fonte.indexOf('      o.carros.forEach',inicio)));
const U={suave:x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);}};
const acoes=['congela','estiagem','esquenta','incendio','brota'];
test('piso da cozinha sem topo permite ações térmicas',()=>{
 for(const acao of acoes){
  const piso={userData:{interior:true,bocas:[]}}, antes=structuredClone(piso);
  animar({terreno:piso},acao,.7,U);
  assert.deepEqual(piso,antes,acao);
 }
 animar({terreno:null},'esquenta',.7,U);
});
test('terreno externo conserva a mistura de cores prescrita',()=>{
 const alvos={congela:[.92,.96,1],estiagem:[.78,.6,.38],esquenta:[.85,.62,.36],incendio:[.25,.2,.18],brota:[.36,.72,.35]};
 for(const acao of acoes)for(const k of [0,.4,1]){
  const cores=[.3,.5,.7,.2,.6,.8], atributo={array:cores.slice()};
  const topo={userData:{},geometry:{attributes:{color:atributo}}};
  animar({terreno:{userData:{topo}}},acao,k,U);
  const q=U.suave(acao==='brota'?k:k*1.2);
  assert.deepEqual(atributo.array,cores.map((c,i)=>c+(alvos[acao][i%3]-c)*q*.85));
  assert.equal(atributo.needsUpdate,true);
 }
});
