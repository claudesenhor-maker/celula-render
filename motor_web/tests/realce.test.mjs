/* realce (01/12, motores-fieis): imagem por plano animada + legenda por preset.
   As imagens sao sinteticas (canvas do proprio Chrome), gravadas em arquivo e lidas por file://, como no render. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import puppeteer from 'puppeteer-core';
import {prepararSpec} from '../diretor_visual.mjs';

const RAIZ=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

function specBase(preset,imagens) {
 const textos=preset==='zack'
  ?['If you crack your knuckles,','tiny gas bubbles in the joint','suddenly collapse.','But it does not cause arthritis.']
  :['¿Qué pasa si te muerdes la lengua?','Tus papilas se aplastan','y los vasos se rompen.','Pero eso no es lo peor.'];
 const tipos=preset==='zack'?['close','corte_anatomico','macro','close']:['close','macro','corte_anatomico','close'];
 const cameras=['push','mergulho','pan_e','pull'];
 const cenas=textos.map((texto,i)=>({ini:i*2,fim:i*2+2,texto,visual:'synthetic test image '+i,acao:tipos[i],camera:cameras[i],imagem:imagens[i]}));
 const palavras=[];
 cenas.forEach(c=>{const ws=c.texto.split(' ');ws.forEach((w,k)=>palavras.push({palavra:w,ini:+(c.ini+0.05+k*0.3).toFixed(3),fim:+(c.ini+0.05+k*0.3+0.26).toFixed(3)}));});
 return {motor:'web',estilo:'realce',preset,w:1080,h:1920,fps:30,dur_s:8,narrado:true,semente:'teste-realce',idioma:preset==='zack'?'en-US':'es-419',cenas,palavras};
}

test('realce: diretor exige preset valido e visual por plano',()=>{
 const ok=prepararSpec(specBase('zack',['/x/a.jpg','/x/b.jpg','/x/c.jpg','/x/d.jpg']));
 assert.equal(ok.preset,'zack');
 const sem=specBase('zack',[]);delete sem.preset;assert.throws(()=>prepararSpec(sem),/preset/);
 const outro=specBase('pordentro',[]);outro.preset='scaledive';assert.throws(()=>prepararSpec(outro),/preset/);
 const vazio=specBase('pordentro',[]);vazio.cenas[2].visual='';assert.throws(()=>prepararSpec(vazio),/cena 2: realce sem visual/);
 const comImagem=specBase('pordentro',[]);comImagem.cenas[2].visual='';comImagem.cenas[2].imagem_url='https://exemplo/x.jpg';
 assert.doesNotThrow(()=>prepararSpec(comImagem));
});

test('realce: imagens animadas, quadro sem estado e legenda por preset', {timeout:180000}, async t=>{
 const chrome=process.env.CHROME||['/usr/bin/google-chrome','/usr/bin/chromium'].find(fs.existsSync);
 if(!chrome){t.skip('Chrome ausente');return;}
 const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'realce-teste-'));
 const b=await puppeteer.launch({executablePath:chrome,args:['--no-sandbox','--allow-file-access-from-files','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try {
  const p=await b.newPage();const erros=[];p.on('pageerror',e=>erros.push(e.message));
  await p.goto(pathToFileURL(path.join(RAIZ,'palco.html')).href,{waitUntil:'networkidle0'});
  /* 4 imagens 9:16 de cores bem diferentes (degrade + formas), gravadas como JPEG em disco */
  const cores=[[220,60,60],[60,190,80],[60,90,220],[230,200,40]];
  const urls=await p.evaluate(cores=>cores.map(([r,g,bb],i)=>{
   const c=document.createElement('canvas');c.width=540;c.height=960;const x=c.getContext('2d');
   const gr=x.createLinearGradient(0,0,0,960);gr.addColorStop(0,`rgb(${r},${g},${bb})`);gr.addColorStop(1,`rgb(${r>>1},${g>>1},${bb>>1})`);
   x.fillStyle=gr;x.fillRect(0,0,540,960);x.fillStyle='rgba(255,255,255,.55)';x.beginPath();x.arc(270,420,120+i*20,0,7);x.fill();
   x.fillStyle='rgba(0,0,0,.35)';x.fillRect(60,620,420,80);return c.toDataURL('image/jpeg',.9);
  }),cores);
  const arqs=urls.map((u,i)=>{const a=path.join(pasta,`plano${i}.jpg`);fs.writeFileSync(a,Buffer.from(u.split(',')[1],'base64'));return a;});

  for(const preset of ['zack','pordentro']) {
   const spec=prepararSpec(specBase(preset,arqs));
   const r=await p.evaluate(async(spec,cores)=>{
    await preparar(spec);
    const tela=document.getElementById('tela'),g=tela.getContext('2d');
    const cor=(x,y)=>Array.from(g.getImageData(x,y,1,1).data).slice(0,3);
    const perto=(a,b,tol)=>a.every((v,k)=>Math.abs(v-b[k])<=tol);
    const textos=[],ft=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(s,x,y,...a){
     if(this.canvas.id==='tela'){const m=this.getTransform();textos.push({s:String(s),y:m.f+y*m.d,font:this.font,cor:this.fillStyle,sombra:this.shadowBlur});}
     return ft.call(this,s,x,y,...a);
    };
    const amostras=[];
    for(const tt of [1.0,3.0,5.0,7.0]){textos.length=0;MOTOR.quadro(tt);amostras.push({t:tt,topo:cor(540,120),textos:textos.slice()});}
    /* o plano mostra a SUA imagem (o canto de cima e' o tom do degrade daquela imagem, nao o estudio) */
    const imagemCerta=amostras.map((a,i)=>{const base=cores[i];return a.topo[0]+a.topo[1]+a.topo[2]>60&&perto(a.topo,base,95)&&!cores.some((c,j)=>j!==i&&perto(a.topo,c,25));});
    /* sem estado: o mesmo t desenhado depois de outro t da' o mesmo quadro; transicao no meio do corte nao quebra */
    MOTOR.quadro(5.3);const x1=tela.toDataURL();MOTOR.quadro(2.04);MOTOR.quadro(0.2);MOTOR.quadro(5.3);const x2=tela.toDataURL();
    MOTOR.quadro(4.05);const meioCorte=cor(540,960);
    CanvasRenderingContext2D.prototype.fillText=ft;
    return {imagemCerta,amostras,deterministico:x1===x2,meioCorte,grupos:MOTOR._grupos.map(g=>g.txt)};
   },spec,cores);
   assert.deepEqual(erros,[],preset+': erro na pagina');
   assert(r.deterministico,preset+': quadro depende da ordem');
   assert.deepEqual(r.imagemCerta,[true,true,true,true],preset+': plano nao mostra a propria imagem '+JSON.stringify(r.amostras.map(a=>a.topo)));
   const legendas=r.amostras.flatMap(a=>a.textos).filter(x=>x.s.trim());
   assert(legendas.length>=4,preset+': legenda ausente');
   for(const l of legendas){
    assert.equal(String(l.cor).toLowerCase(),'#ffffff',preset+': legenda branca');
    assert(/Montserrat/.test(l.font)&&/800|bold/.test(l.font),preset+': sans bold '+l.font);
   }
   assert(legendas.some(l=>l.sombra>0),preset+': sombra suave');
   if(preset==='zack'){
    for(const l of legendas){assert(Math.abs(l.y/1920-0.78)<0.01,'zack y≈78%: '+l.y);}
    for(const g of r.grupos){const n=g.split(/\s+/).length;assert(n>=1&&n<=3,'zack: 2-3 palavras por vez: '+g);}
    assert(r.grupos.filter(g=>g.split(/\s+/).length>=2).length>=r.grupos.length*0.7,'zack: maioria com 2-3 palavras');
    assert(legendas.some(l=>/[a-z]/.test(l.s)),'zack: frase normal, nao caixa alta');
   } else {
    for(const l of legendas){
     assert(Math.abs(l.y/1920-0.67)<0.01,'pordentro y≈67%: '+l.y);
     assert(!/\s/.test(l.s.trim()),'pordentro: 1 palavra por vez: '+l.s);
     assert.equal(l.s,l.s.toLocaleUpperCase('es'),'pordentro: CAIXA ALTA');
    }
    assert(r.grupos.every(g=>!/\s/.test(g)),'pordentro: grupos de 1 palavra');
   }
  }

  /* imagem que falta: o plano usa a vizinha (reenquadrada) e o video nao quebra */
  const falha=prepararSpec(specBase('zack',[arqs[0],path.join(pasta,'nao-existe.jpg'),arqs[2],arqs[3]]));
  const f=await p.evaluate(async spec=>{await preparar(spec);MOTOR.quadro(3.0);const d=document.getElementById('tela').getContext('2d').getImageData(0,0,1080,1920).data;
   let min=255,max=0;for(let i=0;i<d.length;i+=4*997){const l=(d[i]+d[i+1]+d[i+2])/3;min=Math.min(min,l);max=Math.max(max,l);}return max-min;},falha);
  assert(f>20,'plano com imagem faltando ficou sem conteudo');
  assert.deepEqual(erros,[]);
 } finally {await b.close();fs.rmSync(pasta,{recursive:true,force:true});}
});
