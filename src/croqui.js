import { supabase } from "./supabase.js";
import { bdStorage } from "./storage.js";
import {preparePrintableWindow} from "./module-report.js";
import {hasCroquiEvidence} from "./report-presentation.js";
import {CROQUI_FIELDS, archiveCurrent, restoreArchive} from "./croqui-drafts.js";
import {layoutCroquiLabels,zoomForCroquiLabels} from "./croqui-labels.js";

const CATEGORIAS_PADRAO = {
  normal: { nome: "Normal", cor: "#f2c400" },
  conferido: { nome: "Conferido", cor: "#22c55e" },
  pendente: { nome: "Pendente", cor: "#f97316" },
  especial: { nome: "Atenção", cor: "#ef4444" }
};

const CATEGORIAS = structuredClone(CATEGORIAS_PADRAO);
let croquisArquivados=[];
let croquiEmTransicao=false;
let croquiGeracao=0;
let filaSincronizacao=Promise.resolve();

let chaveCroquiAtiva = "blast-design-croqui";
let chaveHistoricoCroquiAtiva = "blast-design-croqui-historico";
let usuarioCroquiId = null;
let projetoCroquiId = null;
let sincronizacaoCroquiTimer = null;
let listenerReconexaoCroqui = false;
let furos = [];
let selecionado = null;
let modo = "selecionar";
let zoom = 1;
let panX = 0, panY = 0;
let rotacao = 0;
let tilt3d = 0;
let zoom3d = 1;
let arrastando3d = false;
let ultimo3d = null;
let cena3d = null, foco3d = null, observador3d = null;
const MAX_ZOOM_3D = 16;
let desenho = [];
let desenhoAtual = [];
let furoInicialLinha = null;
let arrastando = false;
let inicioArrasto = null;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const valor = id => document.getElementById(id)?.value ?? "";
const numero = id => Number(valor(id)) || 0;

const TEMPOS_LIGACAO = {
  "17": { nome:"17 ms", cor:"#f2c400" },
  "25": { nome:"25 ms", cor:"#ef4444" },
  "42": { nome:"42 ms", cor:"#f8fafc" },
  "65": { nome:"65 ms", cor:"#2563eb" }
};
let tempoAtivo = "17";
let pintandoTempo = false;
let linhasConfiguradas = [8,8,8,8];
let fotoBancada = "";
let fotosCarregamento = [];
let itensExplosivos = [];
const CATALOGO_EXPLOSIVOS = [
 {nome:"Anfo Granel",unidade:"kg"},
 {nome:"Encartuchado 1\" x 24\"",unidade:"kg"},
 {nome:"Encartuchado 2\" x 24\"",unidade:"kg"},
 {nome:"Encartuchado 2 1/4\" x 24\"",unidade:"kg"},
 {nome:"Encartuchado 2 1/2\" x 24\"",unidade:"kg"},
 {nome:"Booster 150g",unidade:"Pç"},
 {nome:"Booster 300g",unidade:"Pç"},
 {nome:"Booster 225g",unidade:"Pç"},
 {nome:"Não elétrico",unidade:"Pç"},
 {nome:"Cordel det NP/10",unidade:"m"},
 {nome:"Cordel det NP/05",unidade:"m"},
 {nome:"Retardo",unidade:"Pç"},
 {nome:"Estopim 1.20",unidade:"Pç"},
 {nome:"Estopim 1.50",unidade:"Pç"},
 {nome:"Retardo 17ms",unidade:"Pç"},
 {nome:"Retardo 25ms",unidade:"Pç"}
];
let croquiLimpo = false;

function renderizarLinhas() {
  const alvo=document.getElementById("config-linhas");
  if(!alvo)return;
  alvo.innerHTML=linhasConfiguradas.map((q,i)=>`<label class="bd-row-count">Linha ${i+1}<input type="number" min="0" max="200" step="1" data-row-count="${i}" value="${q}"></label>`).join("");
  alvo.querySelectorAll("[data-row-count]").forEach(el=>el.onchange=()=>{
    const i=Number(el.dataset.rowCount), n=Math.max(0,Math.min(200,Math.floor(Number(el.value)||0)));
    linhasConfiguradas[i]=n;el.value=n;
  });
}

function renderizarEditorCategorias(){
  const alvo=document.getElementById("editor-categorias");if(!alvo)return;
  alvo.innerHTML=Object.entries(CATEGORIAS).map(([k,v])=>`<label class="bd-color-item">${esc(v.nome)}<input type="color" data-category-color="${k}" value="${v.cor}"></label>`).join("");
  alvo.querySelectorAll("[data-category-color]").forEach(el=>el.oninput=()=>{CATEGORIAS[el.dataset.categoryColor].cor=el.value;renderizar();salvarCroquiSilencioso();});
}
function renderizarTempos() {
  const alvo=document.getElementById("legenda-tempos");
  if(!alvo)return;
  alvo.innerHTML=Object.entries(TEMPOS_LIGACAO).map(([ms,t])=>`<button type="button" class="bd-time-choice ${tempoAtivo===ms?"active":""}" data-time="${ms}"><i style="background:${t.cor}"></i>${t.nome}</button>`).join("")+`<button type="button" class="bd-time-choice bd-time-clear" data-time="limpar">Limpar tempo</button>`;
  alvo.querySelectorAll("[data-time]").forEach(b=>b.onclick=()=>{
    tempoAtivo=b.dataset.time;
    pintandoTempo=true;modo="pintar";
    document.querySelectorAll("[data-time]").forEach(x=>x.classList.toggle("active",x===b));
    document.getElementById("modo-pintura").classList.toggle("active",pintandoTempo);
  });
}
function pintarFuro(id) {
  const f=furos.find(x=>x.id===id);if(!f)return;
  f.tempoLigacao=tempoAtivo==="limpar"?"":tempoAtivo;
  salvarCroquiSilencioso();renderizar();
}
function gerarPorLinha() {
  // Mantém cada quantidade configurada em sua própria fileira, formando a malha da bancada.
  furos=[];
  croquiLimpo=false;
  const margemX=90, margemY=110, passoX=48, passoY=48;
  linhasConfiguradas.forEach((q,r)=>{
    const quantidade=Math.max(0,Math.min(200,Math.floor(Number(q)||0)));
    for(let c=0;c<quantidade;c++){
      const id=furos.length+1;
      furos.push({id,x:margemX+c*passoX,y:margemY+r*passoY,linha:r+1,posicao:c+1,prevista:numero("profundidade")||10,executada:"",categoria:"normal",observacao:"",status:"Pendente",tempoLigacao:""});
    }
  });
  selecionado=null;foco3d=null;panX=0;panY=0;zoom=1;renderizar();
}
function novoFuro(x, y) {
  const id = furos.length ? Math.max(...furos.map(f => f.id)) + 1 : 1;
  furos.push({ id, x, y, prevista: numero("profundidade") || 10, executada: "", categoria: "normal", observacao: "", status: "Pendente" });
  selecionado = id;
  renderizar();
  abrirInspecao(id);
}

function renderizar() {
  const svg = document.getElementById("planta-furos");
  if (!svg) return;
  const larguraBase=1200, alturaBase=760, margem=90;
  if (!furos.length && !croquiLimpo) {
    const quantidades=linhasConfiguradas.some(q=>Number(q)>0)?linhasConfiguradas:[8,8,8,8];
    const dx=48, dy=48, inicio=90, topo=110;
    quantidades.forEach((q,r)=>{
      const totalLinha=Math.max(0,Math.min(200,Math.floor(Number(q)||0)));
      for(let c=0;c<totalLinha;c++) {
        furos.push({id:furos.length+1,x:inicio+c*dx,y:topo+r*dy,prevista:numero("profundidade")||10,executada:"",categoria:"normal",observacao:"",status:"Pendente",linha:r+1,posicao:c+1});
      }
    });
  }
  const xs=furos.map(f=>Number(f.x)||0), ys=furos.map(f=>Number(f.y)||0);
  // Enquadra os limites reais de todos os furos, sem impor uma área fixa que corte a fileira.
  const minX=xs.length?Math.min(...xs)-80:0, maxX=xs.length?Math.max(...xs)+80:300;
  const minY=ys.length?Math.min(...ys)-80:0, maxY=ys.length?Math.max(...ys)+80:220;
  const vbW=Math.max(300,maxX-minX), vbH=Math.max(220,maxY-minY);
  // Enquadramento automático: todos os furos cabem na largura disponível do celular.
  const zoomW=vbW/zoom, zoomH=vbH/zoom;
  const zoomX=minX+(vbW-zoomW)/2+panX, zoomY=minY+(vbH-zoomH)/2+panY;
  svg.setAttribute("viewBox",`${zoomX} ${zoomY} ${zoomW} ${zoomH}`);
  svg.setAttribute("preserveAspectRatio","xMidYMid meet");
  svg.style.width="100%";
  svg.style.height="260px";
  svg.style.minWidth="0";
  svg.style.maxWidth="100%";
  svg.style.maxHeight="none";
  svg.style.transform="none";
  svg.innerHTML=`
    <defs><pattern id="grade" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#30383e" stroke-width="1"/></pattern></defs>
    <rect x="${minX}" y="${minY}" width="${vbW}" height="${vbH}" fill="#171c20"/>
    <rect x="${minX}" y="${minY}" width="${vbW}" height="${vbH}" fill="url(#grade)"/>
    <rect x="0" y="0" width="${Math.max(larguraBase,maxX-70)}" height="${Math.max(alturaBase,maxY-70)}" rx="8" fill="none" stroke="#68737b" stroke-dasharray="9 7" stroke-width="2"/>
    <text x="${minX+20}" y="${minY+24}" fill="#9aa6ad" font-size="18">PLANTA DE PERFURAÇÃO · ${furos.length} FUROS</text>
    ${furos.map(f=>{const cor=f.tempoLigacao?TEMPOS_LIGACAO[f.tempoLigacao]?.cor:(CATEGORIAS[f.categoria]?.cor||"#f2c400");return `<g data-hole="${f.id}" style="cursor:pointer"><circle cx="${f.x}" cy="${f.y}" r="${f.id===selecionado?12:8}" fill="${cor}" stroke="${f.id===selecionado?"#fff":"#111"}" stroke-width="${f.id===selecionado?3:1.5}"/><text x="${f.x}" y="${f.y-13}" fill="#f4f4f4" font-size="12" font-weight="700" text-anchor="middle" paint-order="stroke" stroke="#171c20" stroke-width="3">${f.id}</text></g>`}).join("")}
    ${[...desenho,...(desenhoAtual.length>1?[desenhoAtual]:[])].filter(traco=>traco.length>1).map((traco,i)=>`<path data-stroke="${i}" style="pointer-events:stroke;cursor:pointer" d="${traco.length===2?"M "+traco[0].x+" "+traco[0].y+" L "+traco[1].x+" "+traco[1].y:traco.slice(1).reduce((d,p,i)=>{const a=traco[i],mx=(a.x+p.x)/2,my=(a.y+p.y)/2;return d+" Q "+a.x+" "+a.y+" "+mx+" "+my;},"M "+traco[0].x+" "+traco[0].y)+" L "+traco[traco.length-1].x+" "+traco[traco.length-1].y}" fill="none" stroke="#38bdf8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`).join("")}
  `;
  document.getElementById("total-furos").textContent=furos.length;
  document.getElementById("total-selecionados").textContent=selecionado?1:0;
  document.getElementById("metros-previstos").textContent=furos.reduce((a,f)=>a+(Number(f.prevista)||0),0).toFixed(1)+" m";
  document.getElementById("metros-executados").textContent=furos.reduce((a,f)=>a+(Number(f.executada)||0),0).toFixed(1)+" m";
  document.getElementById("furos-conferidos").textContent=furos.filter(f=>f.status==="Conferido").length;
  document.getElementById("furos-pendentes").textContent=furos.filter(f=>f.status!=="Conferido").length;
  calcularMaterial();
  const legenda=Object.entries(CATEGORIAS).map(([k,v])=>`<span><i style="background:${v.cor}"></i>${v.nome}: ${furos.filter(f=>f.categoria===k).length}</span>`).join("");
  document.getElementById("legenda-categorias").innerHTML=legenda;
  const leg2=document.getElementById("legenda-categorias-2");if(leg2)leg2.innerHTML=legenda;
  const totalCat=document.getElementById("quantitativo-categorias");if(totalCat)totalCat.innerHTML=Object.entries(CATEGORIAS).map(([k,v])=>`<div><i style="background:${v.cor}"></i><span>${esc(v.nome)}</span><b>${furos.filter(f=>f.categoria===k).length}</b></div>`).join("");
  renderizar3D();
}

function renderizar3D() {
 // Atualização de publicação: mantém a bancada 3D procedural e suas funções existentes.
 const svg=document.getElementById("modelo-3d");if(!svg)return;
 if(croquiLimpo&&!furos.length){cena3d=null;foco3d=null;zoom3d=1;delete svg.dataset.labelCount;svg.dataset.zoomed="false";svg.dataset.detail="false";atualizarEstado3D(0);svg.setAttribute("viewBox","0 0 600 390");svg.style.setProperty("--bd-view-width", "100%");svg.innerHTML='<text x="300" y="195" text-anchor="middle" fill="#a5b0b7" font-size="18">Nenhum furo cadastrado</text>';return;}
 const h=Math.max(.1,Number(valor("altura-bancada"))||12),rot=rotacao*Math.PI/180,tilt=tilt3d*Math.PI/180;
 // A câmera mantém a projeção original de escala 1; o zoom é apenas da área SVG.
 let left=Infinity,right=-Infinity,topEdge=Infinity,bottomEdge=-Infinity;
 const project=(x,y,z)=>{const xr=x*Math.cos(rot)-y*Math.sin(rot),yr=x*Math.sin(rot)+y*Math.cos(rot),yy=yr*Math.cos(tilt)-z*Math.sin(tilt);const q=[400+xr,300+yy-z*Math.cos(tilt)*.65];if(q.every(Number.isFinite)){left=Math.min(left,q[0]);right=Math.max(right,q[0]);topEdge=Math.min(topEdge,q[1]);bottomEdge=Math.max(bottomEdge,q[1]);}return q;};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const noise=(x,y)=>Math.sin(x*.031+y*.019)*.42+Math.sin(x*.071-y*.047)*.23+Math.cos(x*.013+y*.061)*.2+Math.sin((x+y)*.11)*.1;
 const surfaceZ=(x,y)=>noise(x,y)*15+Math.sin(x*.018)*3+Math.cos(y*.025)*2;
 const poly=pts=>pts.map(q=>q.map(n=>Number(n).toFixed(1)).join(",")).join(" ");
 const facet=seed=>((Math.sin(seed*127.1+311.7)*43758.5453)%1+1)%1;
 const nx=30,ny=14,xMin=-250,xMax=250,yMin=-120,yMax=120;
 const top=Array.from({length:ny+1},(_,j)=>Array.from({length:nx+1},(_,i)=>{
  const u=i/nx,v=j/ny,jitter=noise(i*19,j*23)*5,x=xMin+u*(xMax-xMin)+jitter,y=yMin+v*(yMax-yMin)+jitter*.7;
  const rim=(i===0||i===nx||j===0||j===ny)?noise(i*37+9,j*29+5)*9:0;
  return {x,y,z:surfaceZ(x,y)+rim};
 }));
 let topMesh="";
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const pts=[top[j][i],top[j][i+1],top[j+1][i+1],top[j+1][i]],shade=Math.round(76+facet(i*71+j*113)*38);
  topMesh+=`<polygon points="${poly(pts.map(p=>project(p.x,p.y,p.z)))}" fill="rgb(${shade},${shade+4},${shade+6})" stroke="#30373b" stroke-width=".75"/>`;
 }
 const faceCols=36,faceRows=15,face=[];
 for(let j=0;j<=faceRows;j++){
  const row=[];
  for(let i=0;i<=faceCols;i++){
   const u=i/faceCols,t=j/faceRows,x=xMin+u*(xMax-xMin),crestY=120+noise(x,91)*9+Math.sin(x*.043)*3;
   const crestZ=surfaceZ(x,120)+noise(x,131)*4,baseZ=crestZ-h*10+noise(x,211)*7,bulge=Math.sin(u*Math.PI)*Math.sin(t*Math.PI)*noise(x*1.4,j*17)*10;
   row.push({x:x+noise(x,j*13)*2,y:crestY+noise(x,j*31)*5+bulge*.35,z:crestZ+(baseZ-crestZ)*t+noise(x+31,j*23)*4+bulge});
  }
  face.push(row);
 }
 let faceMesh="";
 for(let j=0;j<faceRows;j++)for(let i=0;i<faceCols;i++){
  const pts=[face[j][i],face[j][i+1],face[j+1][i+1],face[j+1][i]],shade=Math.round(67+facet(i*31+j*83)*43);
  faceMesh+=`<polygon points="${poly(pts.map(p=>project(p.x,p.y,p.z)))}" fill="rgb(${shade},${shade+3},${shade+5})" stroke="#242a2e" stroke-width=".8"/>`;
 }
 const faceOutline=poly([...face[0],...face[faceRows].slice().reverse()].map(p=>project(p.x,p.y,p.z)));
 const sideCols=16,sideRows=15,side=[];
 for(let j=0;j<=sideRows;j++){
  const row=[];
  for(let i=0;i<=sideCols;i++){
   const v=i/sideCols,t=j/sideRows,y=yMin+v*(yMax-yMin),x=250+noise(250,y)*7,crest=surfaceZ(250,y)+noise(271,y)*4;
   row.push({x:x+noise(y,j*11)*3,y,z:crest-h*10*t+noise(y,j*19)*5});
  }
  side.push(row);
 }
 let sideMesh="";
 for(let j=0;j<sideRows;j++)for(let i=0;i<sideCols;i++){
  const pts=[side[j][i],side[j][i+1],side[j+1][i+1],side[j+1][i]],shade=Math.round(55+facet(i*47+j*97)*36);
  sideMesh+=`<polygon points="${poly(pts.map(p=>project(p.x,p.y,p.z)))}" fill="rgb(${shade},${shade+4},${shade+6})" stroke="#202629" stroke-width=".8"/>`;
 }
 let strata="",fissures="",blocks="";
 for(let k=1;k<=7;k++){
  const pts=[];
  for(let i=0;i<=faceCols;i++){const p=face[Math.min(faceRows-1,Math.floor(k*faceRows/8))][i];pts.push(project(p.x,p.y-1.8,p.z+noise(p.x,k*19)*3));}
  strata+=`<polyline points="${poly(pts)}" fill="none" stroke="#171d20" stroke-width="${k%2?2.2:1.3}" opacity=".66"/>`;
 }
 for(let k=0;k<19;k++){
  const u=.035+facet(k+8)*.93,t0=.08+facet(k+31)*.48,pts=[];
  for(let n=0;n<=7;n++){
   const t=t0+n*.065,x=xMin+u*(xMax-xMin)+Math.sin(n*1.7+k)*3,col=clamp(Math.round(u*faceCols),0,faceCols),row=clamp(Math.round(t*faceRows),0,faceRows),p=face[row][col];
   pts.push(project(x,p.y-2,p.z+noise(x,k*13)*2));
  }
  fissures+=`<polyline points="${poly(pts)}" fill="none" stroke="${k%3===0?"#171c1f":"#343b3f"}" stroke-width="${k%3===0?2.5:1.2}" opacity=".78"/>`;
 }
 for(let k=0;k<34;k++){
  const u=.04+facet(k+101)*.92,t=.22+facet(k+203)*.68,col=clamp(Math.round(u*faceCols),0,faceCols),row=clamp(Math.round(t*faceRows),0,faceRows),p=face[row][col],size=3+facet(k+307)*7;
  const pts=[project(p.x-size,p.y-2,p.z-size*.45),project(p.x+size*.8,p.y-2,p.z-size*.25),project(p.x+size*.2,p.y-2,p.z+size*.65)];
  blocks+=`<polygon points="${poly(pts)}" fill="#a0a6a7" opacity=".10" stroke="#111719" stroke-width=".8"/>`;
 }
 const toePts=[];for(let i=0;i<=faceCols;i++){const p=face[faceRows][i];toePts.push(project(p.x,p.y-5,p.z-2));}
 const toe=`<polyline points="${poly(toePts)}" fill="none" stroke="#151a1d" stroke-width="5" opacity=".85"/>`;
 let rubble="";
 for(let k=0;k<62;k++){
  const x=-270+facet(k+401)*540,y=139+facet(k+503)*48,z=-h*10+noise(x,y)*8+facet(k+607)*5,r=2+facet(k+709)*6;
  const pts=[project(x-r,y,z),project(x+r*1.4,y+2,z-r*.3),project(x+r*.2,y-3,z+r*.7)];
  rubble+=`<polygon points="${poly(pts)}" fill="${k%3===0?"#697176":"#454d51"}" stroke="#202629" stroke-width=".7" opacity=".88"/>`;
 }
 const xs=furos.map(f=>Number(f.x)||0),ys=furos.map(f=>Number(f.y)||0),minX=xs.length?Math.min(...xs):0,maxX=xs.length?Math.max(...xs):1,minY=ys.length?Math.min(...ys):0,maxY=ys.length?Math.max(...ys):1,faixaX=Math.max(1,maxX-minX),faixaY=Math.max(1,maxY-minY);
 const tracos3d=[...desenho,...(desenhoAtual.length>1?[desenhoAtual]:[])].filter(traco=>traco.length>1).map(traco=>{
  const pts=traco.map(p=>{const x=-220+((Number(p.x)-minX)/faixaX)*440,y=-92+((Number(p.y)-minY)/faixaY)*184;return project(x,y,surfaceZ(x,y)+4);});
  return `<polyline points="${poly(pts)}" fill="none" stroke="#38bdf8" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" opacity=".95"/>`;
 }).join("");
 const anchors=[];
  const holes=furos.map(f=>{
  const x=-220+((Number(f.x)-minX)/faixaX)*440,y=-92+((Number(f.y)-minY)/faixaY)*184,z=surfaceZ(x,y)+3,q=project(x,y,z),depth=Math.min(Math.max(Number(f.executada)||Number(f.prevista)||h,h*.35),h)*7,bottom=project(x,y,z-depth),cor=f.tempoLigacao?TEMPOS_LIGACAO[f.tempoLigacao]?.cor:(CATEGORIAS[f.categoria]?.cor||"#f2c400");
   anchors.push({id:String(f.id),x:q[0],y:q[1],cor:cor||"#f2c400"});
   return `<g data-hole-3d="${esc(f.id)}"><line x1="${q[0]}" y1="${q[1]}" x2="${bottom[0]}" y2="${bottom[1]}" stroke="#111719" stroke-width="1.5" vector-effect="non-scaling-stroke" opacity=".7" pointer-events="none"/><ellipse data-marker-3d="${esc(f.id)}" cx="${q[0]}" cy="${q[1]}" rx="4" ry="3" fill="#101416" stroke="${esc(cor||"#f2c400")}" stroke-width="1.5" vector-effect="non-scaling-stroke"><title>Furo ${esc(f.id)}</title></ellipse></g>`;
 }).join("");
 // Margens para traços e título; inclui toda a extensão projetada sem recorte.
 const vx=Math.min(0,Math.floor(left-32)),vy=Math.min(0,Math.floor(topEdge-78)),vw=Math.max(800,Math.ceil(right+32))-vx,vh=Math.max(600,Math.ceil(bottomEdge+32))-vy;
 svg.setAttribute("viewBox",`${vx} ${vy} ${vw} ${vh}`);
 svg.style.setProperty("--bd-view-width",`${Math.round(zoom3d*100)}%`);
 svg.dataset.zoomed=String(zoom3d>1);
  svg.dataset.detail=String(zoom3d>3);
 svg.innerHTML=`<defs>
  <linearGradient id="rockAtmosphere" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#222a2e"/><stop offset="1" stop-color="#111619"/></linearGradient>
  <filter id="rockGrain" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency=".055" numOctaves="4" seed="18" result="grain"/><feColorMatrix in="grain" type="saturate" values="0" result="gray"/><feComponentTransfer><feFuncA type="table" tableValues="0 .24"/></feComponentTransfer><feBlend in="SourceGraphic" in2="gray" mode="soft-light"/></filter>
 </defs>
 <rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="url(#rockAtmosphere)"/><ellipse cx="405" cy="478" rx="330" ry="42" fill="#090d0f" opacity=".48"/>
 ${sideMesh}${faceMesh}${topMesh}<polygon points="${faceOutline}" fill="#92999b" opacity=".12" data-rock-grain="" filter="url(#rockGrain)"/>
  ${strata}${fissures}${blocks}${toe}${rubble}${tracos3d}${holes}
  <g data-focus-layer-3d pointer-events="none"></g><g data-label-layer-3d></g>
 <text x="${vx+22}" y="${vy+28}" fill="#f2c400" font-size="14" font-weight="800" letter-spacing="1">MACIÇO ROCHOSO · VISUALIZAÇÃO 3D</text>
 <text x="${vx+22}" y="${vy+49}" fill="#d0d6d9" font-size="11">Altura informada: ${h} m · ${furos.length} furos posicionados conforme o croqui</text>`;
  cena3d={svg,anchors,box:{x:vx,y:vy,w:vw,h:vh}};
  if(foco3d!==null&&!anchors.some(a=>a.id===foco3d)){foco3d=null;document.getElementById("buscar-furo-3d").value="";}
  atualizarRotulos3D();
 }
function escala3D(){
 if(!cena3d)return 1;
 const {svg,box}=cena3d;
 return svg.getBoundingClientRect().width/box.w||800/box.w;
}
function atualizarEstado3D(visiveis){
 const count=document.getElementById("contagem-rotulos-3d"),detail=document.getElementById("furo-destaque-3d");
 const hidden=document.getElementById("vista-3d")?.classList.contains("bd-3d-hide-labels");
 if(count)count.textContent=hidden?`Numeração oculta · ${furos.length} furos`:`${visiveis} de ${furos.length} números visíveis · Zoom ${Math.round(zoom3d*100)}%`+(visiveis<furos.length?" · Aproxime ou localize pelo número.":"");
 const found=furos.find(f=>String(f.id)===foco3d);
 if(detail)detail.textContent=found?`Furo ${found.id}`+(found.linha!=null?` · Linha ${found.linha}`:"")+(found.posicao!=null?` · Posição ${found.posicao}`:""):"Nenhum furo destacado.";
 const clear=document.getElementById("limpar-foco-3d");if(clear)clear.disabled=!found;
 const all=document.getElementById("todos-rotulos-3d");if(all)all.disabled=!furos.length;
}
function desenharRotulos3D(svg,anchors,box,scale,focus=null){
 const u=1/scale;
 const labels=layoutCroquiLabels(anchors,box,scale,focus);
 const labelsLayer=svg.querySelector("[data-label-layer-3d]"),focusLayer=svg.querySelector("[data-focus-layer-3d]");
 if(!labelsLayer||!focusLayer)return;
 // Radius, lettering and gaps are scaled inversely to the SVG surface.
 for(const marker of svg.querySelectorAll("[data-marker-3d]")){
  marker.setAttribute("rx",String(3.4*u));marker.setAttribute("ry",String(2.7*u));
 }
 const coordX=x=>box.x+x*u,coordY=y=>box.y+y*u;
 labelsLayer.innerHTML=labels.map(l=>{
  const r=l.rect,x=coordX(r.x),y=coordY(r.y),w=r.w*u,h=r.h*u;
  return `<g data-label-3d="${esc(l.id)}" role="img" aria-label="Furo ${esc(l.id)}"><line x1="${coordX(l.anchorX)}" y1="${coordY(l.anchorY)}" x2="${coordX(l.endX)}" y2="${coordY(l.endY)}" stroke="${l.selected?"#f2c400":"#dbe4e9"}" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"/><rect data-label-box="" x="${x}" y="${y}" width="${w}" height="${h}" rx="${4*u}" fill="${l.selected?"#f2c400":"#10171c"}" stroke="${l.selected?"#fff":"#53616a"}" stroke-width="1" vector-effect="non-scaling-stroke"/><text x="${x+w/2}" y="${y+h/2}" text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif" font-size="${l.font*u}" font-weight="700" fill="${l.selected?"#111518":"#f8fafc"}">${esc(l.id)}</text></g>`;
 }).join("");
 const chosen=anchors.find(a=>a.id===focus);
 focusLayer.innerHTML=chosen?`<g data-focused-3d="${esc(chosen.id)}"><circle cx="${chosen.x}" cy="${chosen.y}" r="${9*u}" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/><circle cx="${chosen.x}" cy="${chosen.y}" r="${5*u}" stroke="#f2c400" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/></g>`:"";
 svg.dataset.labelCount=String(labels.length);
 return labels.length;
}
function atualizarRotulos3D(){
 if(!cena3d||!cena3d.svg.isConnected)return;
 const {svg,anchors,box}=cena3d,scale=escala3D();
 atualizarEstado3D(desenharRotulos3D(svg,anchors,box,scale,foco3d));
}
function modelo3DParaRelatorio(){
 const model=document.getElementById("modelo-3d")?.cloneNode(true);
 if(!model)return null;
 model.style.removeProperty("--bd-view-width");
 model.dataset.zoomed="false";model.dataset.detail="false";
 // A4 output uses its own overview scale, independent of screen zoom and focus.
 if(cena3d)desenharRotulos3D(model,cena3d.anchors,cena3d.box,800/cena3d.box.w);
 return model;
}
function exibirRotulos3D(){
 const view=document.getElementById("vista-3d"),button=document.getElementById("alternar-rotulos-3d");
 view.classList.remove("bd-3d-hide-labels");button.setAttribute("aria-pressed","false");button.textContent="Ocultar rótulos";
}
function centralizarFoco3D(){
 const found=cena3d?.anchors.find(a=>a.id===foco3d);
 if(!found)return;
 const {svg,box}=cena3d,wrap=svg.parentElement,scale=escala3D();
 // Scroll the presentation only, retaining the original geometric coordinates.
 wrap.scrollLeft=(found.x-box.x)*scale-wrap.clientWidth/2;
 wrap.scrollTop=(found.y-box.y)*scale-wrap.clientHeight/2;
}
function ajustarZoom3D(next,centerFocus=false){
 if(!cena3d)return;
 const {svg}=cena3d,wrap=svg.parentElement,oldWidth=svg.getBoundingClientRect().width,oldHeight=svg.getBoundingClientRect().height;
 const cx=(wrap.scrollLeft+wrap.clientWidth/2)/Math.max(1,oldWidth),cy=(wrap.scrollTop+wrap.clientHeight/2)/Math.max(1,oldHeight);
 zoom3d=Math.round(Math.max(.65,Math.min(MAX_ZOOM_3D,next))*100)/100;
 svg.style.setProperty("--bd-view-width",`${Math.round(zoom3d*100)}%`);
 svg.dataset.zoomed=String(zoom3d>1);svg.dataset.detail=String(zoom3d>3);
 atualizarRotulos3D();
 if(centerFocus&&foco3d!==null)centralizarFoco3D();
 else {wrap.scrollLeft=cx*svg.getBoundingClientRect().width-wrap.clientWidth/2;wrap.scrollTop=cy*svg.getBoundingClientRect().height-wrap.clientHeight/2;}
}
function destacarFuro3D(id,center=false){
 const field=document.getElementById("buscar-furo-3d"),detail=document.getElementById("furo-destaque-3d");
 const f=furos.find(f=>String(f.id)===String(id).trim());
 if(!f){field.setAttribute("aria-invalid","true");detail.textContent="Número não encontrado neste croqui.";return;}
 foco3d=String(f.id);field.value=foco3d;field.removeAttribute("aria-invalid");exibirRotulos3D();
 atualizarRotulos3D();
 if(center)centralizarFoco3D();
}
function abrirInspecao(id) {
  const f = furos.find(x=>x.id===id);
  if (!f) return;
  selecionado=id;
  document.getElementById("campo-furo").value=f.id;
  document.getElementById("campo-prevista").value=f.prevista;
  document.getElementById("campo-executada").value=f.executada;
  document.getElementById("campo-categoria").value=f.categoria;
  document.getElementById("campo-status").value=f.status;
  document.getElementById("campo-observacao").value=f.observacao;
  document.getElementById("diferenca-furo").textContent="Diferença entre profundidades: "+(f.executada!==""?(Number(f.executada)-Number(f.prevista)).toFixed(2)+" m":"—");
  document.getElementById("modal-furo").hidden=false;
  renderizar();
}

function salvarInspecao() {
  const f=furos.find(x=>x.id===selecionado);
  if (!f) return;
  f.prevista=numero("campo-prevista"); f.executada=valor("campo-executada");
  f.categoria=valor("campo-categoria"); f.status=valor("campo-status"); f.observacao=valor("campo-observacao");
  if(f.executada!=="" && Number(f.executada)>=0) f.diferenca=Number(f.executada)-Number(f.prevista);
  registrarRevisao("Conferência do furo "+f.id+" atualizada");
  document.getElementById("modal-furo").hidden=true; salvarCroquiSilencioso(); renderizar();
}

function exportarDados() {
  const dados={identificacao:Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","densidade-rocha","fator-empolamento","massa-explosivo","furos-carregados","observacoes","conferente"].map(id=>[id,valor(id)])), linhasConfiguradas, furos, fotoBancada, fotosCarregamento, itensExplosivos};
  const blob=new Blob([JSON.stringify(dados,null,2)],{type:"application/json"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="croqui-blast-design.json"; a.click(); URL.revokeObjectURL(a.href);
}


function renderizarFotoBancada(){
 const alvo=document.getElementById("foto-bancada-preview"),referencia=document.getElementById("foto-bancada-3d");
 if(alvo)alvo.innerHTML=fotoBancada?`<img src="${fotoBancada}" alt="Foto de referência da bancada"><button type="button" class="bd-btn bd-muted" id="remover-foto-bancada">Remover foto</button>`:"<span class='bd-hint'>Nenhuma foto adicionada.</span>";
 if(referencia)referencia.innerHTML=fotoBancada?`<div class="bd-photo-reference-title">FOTO DE REFERÊNCIA · COMPARAÇÃO VISUAL</div><img src="${fotoBancada}" alt="Foto de referência ao lado do modelo 3D">`:"";
 const btn=document.getElementById("remover-foto-bancada");if(btn)btn.onclick=()=>{fotoBancada="";renderizarFotoBancada();salvarCroquiSilencioso();};
}

function calcularTotalExplosivosKg(){return itensExplosivos.reduce((s,item)=>s+(item.unidade==="kg"?(Number(item.quantidade)||0):0),0);}
function atualizarMassaExplosivo(recalcularPelosProdutos=false){const campo=document.getElementById("massa-explosivo");if(campo&&recalcularPelosProdutos)campo.value=calcularTotalExplosivosKg().toFixed(2);calcularMaterial();}
function renderizarItensExplosivos(){
 const alvo=document.getElementById("lista-itens-explosivos");if(!alvo)return;
 alvo.innerHTML=itensExplosivos.length?itensExplosivos.map((item,i)=>`<div class="bd-explosive-row"><span><strong>${esc(item.nome)}</strong><small>${Number(item.quantidade).toLocaleString("pt-BR",{maximumFractionDigits:2})} ${esc(item.unidade)}</small></span><button type="button" class="bd-btn bd-muted" data-remover-explosivo="${i}">Remover</button></div>`).join(""):"<p class=\"bd-hint\">Nenhum produto adicionado ao carregamento.</p>";
 alvo.querySelectorAll("[data-remover-explosivo]").forEach(btn=>btn.onclick=()=>{itensExplosivos.splice(Number(btn.dataset.removerExplosivo),1);renderizarItensExplosivos();atualizarMassaExplosivo(true);salvarCroquiSilencioso();});
}
function adicionarItemExplosivo(){
 const seletor=document.getElementById("tipo-explosivo"),campo=document.getElementById("quantidade-explosivo");
 const indice=Number(seletor?.value),quantidade=Number(campo?.value);
 if(!Number.isInteger(indice)||!CATALOGO_EXPLOSIVOS[indice])return alert("Selecione um tipo de produto.");
 const produto=CATALOGO_EXPLOSIVOS[indice];
 if(!Number.isFinite(quantidade)||quantidade<=0||(produto.unidade==="Pç"&&!Number.isInteger(quantidade)))return alert(produto.unidade==="Pç"?"Informe uma quantidade inteira de peças.":"Informe uma quantidade maior que zero.");
 itensExplosivos.push({nome:produto.nome,unidade:produto.unidade,quantidade});
 campo.value="";renderizarItensExplosivos();atualizarMassaExplosivo(true);salvarCroquiSilencioso();
}
function renderizarFotosCarregamento(){const alvo=document.getElementById("fotos-carregamento-preview");if(!alvo)return;alvo.innerHTML=fotosCarregamento.length?fotosCarregamento.map((f,i)=>`<figure class="bd-photo-item"><img src="${f.data}" alt="Foto do carregamento"><figcaption>${esc(f.nome||"Foto do carregamento")} <button type="button" class="bd-btn bd-muted" data-remover-foto-carregamento="${i}">Remover</button></figcaption></figure>`).join(""):"<span class='bd-hint'>Nenhuma foto de carregamento adicionada.</span>";alvo.querySelectorAll("[data-remover-foto-carregamento]").forEach(b=>b.onclick=()=>{fotosCarregamento.splice(Number(b.dataset.removerFotoCarregamento),1);renderizarFotosCarregamento();salvarCroquiSilencioso();});}

function calcularMaterial(){const n=furos.length,b=numero("afastamento"),e=numero("espacamento"),h=numero("altura-bancada"),dens=numero("densidade-rocha"),emp=numero("fator-empolamento"),explosivo=numero("massa-explosivo"),explosivoInformado=valor("massa-explosivo")!=="",empInformado=valor("fator-empolamento")!=="",volume=n*b*e*h,toneladas=volume*dens,volumeEmpolado=volume*(1+emp/100),pronto=n>0&&b>0&&e>0&&h>0&&dens>0,fmt=v=>Number(v).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}),v=document.getElementById("resultado-volume-insitu"),t=document.getElementById("resultado-toneladas"),ve=document.getElementById("resultado-volume-empolado"),rc=document.getElementById("resultado-razao-carga"),rt=document.getElementById("resultado-razao-carga-tonelada"),re=document.getElementById("resultado-razao-carga-empolado");if(v)v.textContent=pronto?fmt(volume)+" m³":"—";if(t)t.textContent=pronto?fmt(toneladas)+" t":"—";if(ve)ve.textContent=pronto&&empInformado&&emp>=0?fmt(volumeEmpolado)+" m³":"—";if(rc)rc.textContent=pronto&&explosivoInformado&&explosivo>0?fmt(explosivo/volume)+" kg/m³":"—";if(rt)rt.textContent=pronto&&explosivoInformado&&explosivo>0&&toneladas>0?fmt(explosivo/toneladas)+" kg/t":"—";if(re)re.textContent=pronto&&empInformado&&emp>=0&&volumeEmpolado>0&&explosivoInformado&&explosivo>0?fmt(explosivo/volumeEmpolado)+" kg/m³":"—";const aviso=document.getElementById("aviso-calculo-material");if(aviso)aviso.textContent=pronto?(empInformado?"Volumes, toneladas estimadas e razões de carga estimados pela geometria informada; confira os limites reais da bancada.":"Informe o empolamento para calcular o volume empolado e sua razão de carga."):"Preencha quantidade de furos, afastamento, espaçamento, altura e densidade para calcular os volumes.";}

function agendarSincronizacaoCroqui(){
 if(!usuarioCroquiId||usuarioCroquiId==="local")return;
 clearTimeout(sincronizacaoCroquiTimer);
 sincronizacaoCroquiTimer=setTimeout(()=>{sincronizacaoCroquiTimer=null;sincronizarCroquiNuvem();},900);
}
function sincronizarCroquiNuvem(){
 if(!usuarioCroquiId||usuarioCroquiId==="local")return Promise.resolve();
 const owner=usuarioCroquiId,key=chaveCroquiAtiva,project=projetoCroquiId,historyKey=chaveHistoricoCroquiAtiva;
 const status=document.getElementById("croqui-cloud-status");
 if(!navigator.onLine){if(status)status.textContent="Croqui salvo neste aparelho. Aguardando conexão para sincronizar.";return Promise.resolve();}
 // Capture the scope and payload before queueing: switching views cannot redirect an old write.
 const raw=bdStorage.getItem(key);
 if(!raw)return Promise.resolve();
 const payload=JSON.parse(raw);
 payload.historico=JSON.parse(bdStorage.getItem(historyKey)||"[]");
 const job=filaSincronizacao.then(async()=>{
  try{
   const {error}=await supabase.from("bd_croqui_documents").upsert({
    owner_id:owner,croqui_key:key,project_id:project,payload,updated_at:new Date().toISOString()
   },{onConflict:"owner_id,croqui_key"});
   if(error)throw error;
   if(status&&chaveCroquiAtiva===key)status.textContent="Croqui sincronizado com a nuvem.";
  }catch(error){
   if(status&&chaveCroquiAtiva===key)status.textContent="Rascunho salvo neste aparelho. Sincronização na nuvem indisponível: "+error.message;
  }
 });
 filaSincronizacao=job.catch(()=>{});
 return job;
}
async function carregarCroquiNuvem(){
 if(!usuarioCroquiId||usuarioCroquiId==="local")return;
 const status=document.getElementById("croqui-cloud-status"),key=chaveCroquiAtiva,generation=croquiGeracao;
 if(!navigator.onLine){if(status)status.textContent="Croqui e histórico disponíveis neste aparelho. Aguardando conexão.";return;}
 try{
  await filaSincronizacao;
  if(generation!==croquiGeracao||key!==chaveCroquiAtiva||!status?.isConnected)return;
  const {data,error}=await supabase.from("bd_croqui_documents").select("payload,updated_at").eq("owner_id",usuarioCroquiId).eq("croqui_key",chaveCroquiAtiva).maybeSingle();
  if(error)throw error;
  if(generation!==croquiGeracao||key!==chaveCroquiAtiva||!status?.isConnected)return;
  const localRaw=bdStorage.getItem(chaveCroquiAtiva);
  const localData=localRaw?JSON.parse(localRaw):null;
  if(data?.payload){
   const localTime=Date.parse(localData?.atualizado||0)||0;
   const remoteTime=Date.parse(data.payload.atualizado||data.updated_at||0)||0;
   if(!localData||remoteTime>localTime){
    if(localRaw)bdStorage.setItem(chaveCroquiAtiva+"-backup-"+Date.now(),localRaw);
    bdStorage.setItem(chaveCroquiAtiva,JSON.stringify(data.payload));
    if(Array.isArray(data.payload.historico))bdStorage.setItem(chaveHistoricoCroquiAtiva,JSON.stringify(data.payload.historico));
   }else{
    await sincronizarCroquiNuvem();
   }
  }else if(localData){
   await sincronizarCroquiNuvem();
  }
  if(status)status.textContent="Croqui e histórico conectados à nuvem.";
 }catch(error){
  if(status)status.textContent="Nuvem ainda não configurada; seus dados permanecem neste aparelho. "+error.message;
 }
}
function capturarCroqui(){
 const campos=Object.fromEntries(CROQUI_FIELDS.map(id=>[id,valor(id)]));
 const d={furos,linhasConfiguradas,campos,categorias:CATEGORIAS,desenho,fotoBancada,fotosCarregamento,itensExplosivos,croquiLimpo,atualizado:new Date().toISOString()};
 if(hasCroquiEvidence(d)){
  d.svg2d=document.getElementById("planta-furos")?.outerHTML||"";
  d.svg3d=modelo3DParaRelatorio()?.outerHTML||"";
 }
 return structuredClone(d);
}
function salvarCroquiSilencioso(){
 if(croquiEmTransicao)return;
 bdStorage.setItem(chaveCroquiAtiva,JSON.stringify({...capturarCroqui(),arquivados:croquisArquivados}));
 agendarSincronizacaoCroqui();
}
function aplicarCroqui(d){
 croquiGeracao++;
 furos=structuredClone(d.furos||[]);desenho=structuredClone(d.desenho||[]);desenhoAtual=[];
 if(desenho.length&&desenho[0]&&typeof desenho[0].x==="number")desenho=[desenho];
 linhasConfiguradas=structuredClone(d.linhasConfiguradas||[0]);
 fotoBancada=d.fotoBancada||"";fotosCarregamento=structuredClone(d.fotosCarregamento||[]);itensExplosivos=structuredClone(d.itensExplosivos||[]);
 croquiLimpo=d.croquiLimpo===true;
 croquisArquivados=structuredClone(Array.isArray(d.arquivados)?d.arquivados:[]);
 Object.assign(CATEGORIAS,structuredClone(CATEGORIAS_PADRAO),structuredClone(d.categorias||{}));
 selecionado=null;modo="selecionar";furoInicialLinha=null;zoom=1;panX=0;panY=0;rotacao=0;tilt3d=0;zoom3d=1;foco3d=null;cena3d=null;
 arrastando=false;inicioArrasto=null;arrastando3d=false;ultimo3d=null;pintandoTempo=false;tempoAtivo="17";
 for(const id of CROQUI_FIELDS){const el=document.getElementById(id);if(el)el.value=d.campos?.[id]??"";}
 for(const id of ["foto-bancada","fotos-carregamento","tipo-explosivo","quantidade-explosivo","campo-furo","campo-prevista","campo-executada","campo-observacao"]){const el=document.getElementById(id);if(el)el.value="";}
 document.getElementById("quantidade-explosivo").step=".01";
 document.getElementById("campo-categoria").value="normal";
 document.getElementById("campo-status").value="Pendente";
 document.getElementById("diferenca-furo").textContent="Diferença entre profundidades: —";
 document.getElementById("modal-furo").hidden=true;
 document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x.dataset.mode==="selecionar"));
 document.getElementById("modo-pintura").classList.remove("active");
 document.querySelectorAll("[data-view]").forEach(x=>x.classList.toggle("active",x.dataset.view==="2d"));
 document.getElementById("vista-2d").hidden=false;
 const view=document.getElementById("vista-3d");view.hidden=true;document.getElementById("buscar-furo-3d").value="";document.getElementById("buscar-furo-3d").removeAttribute("aria-invalid");view.classList.remove("bd-3d-expanded","bd-3d-hide-labels");
 for(const [id,label] of [["alternar-rotulos-3d","Ocultar rótulos"],["tela-cheia-3d","Tela cheia"]]){const el=document.getElementById(id);el.textContent=label;el.setAttribute("aria-pressed","false");}
 renderizarLinhas();renderizarTempos();renderizarEditorCategorias();renderizarFotoBancada();renderizarFotosCarregamento();renderizarItensExplosivos();renderizar();renderizarArquivados();
}
async function trocarCroqui(id=null){
 if(croquiEmTransicao)return;
 const msg=id?"Abrir este croqui salvo? O croqui atual será guardado para você poder voltar.":"Limpar tudo e começar um croqui em branco? O croqui atual, inclusive fotos e registros, será guardado em Croquis salvos. Os outros projetos não serão alterados.";
 if(!confirm(msg))return;
 const page=document.querySelector(".croqui-page"),key=chaveCroquiAtiva,geracao=croquiGeracao;
 croquiEmTransicao=true;page.inert=true;
 try{
  const atual=capturarCroqui(),agora=new Date().toISOString();
  const next=id?restoreArchive(atual,croquisArquivados,id,agora):archiveCurrent(atual,croquisArquivados,agora);
  // Commit the complete old snapshot and empty draft together; if persistence fails, nothing is cleared.
  await bdStorage.updateItems([key],values=>{
   const stored=JSON.parse(values[key]||"{}");
   if(JSON.stringify(stored.arquivados||[])!==JSON.stringify(croquisArquivados))throw new Error("Há croquis salvos em outra aba. Reabra o módulo e tente novamente.");
   return {[key]:JSON.stringify(next)};
  });
  if(key!==chaveCroquiAtiva||geracao!==croquiGeracao||!page.isConnected)return;
  aplicarCroqui(next);
  clearTimeout(sincronizacaoCroquiTimer);agendarSincronizacaoCroqui();
  const status=document.getElementById("croqui-cloud-status");
  if(status)status.textContent=id?"Croqui salvo aberto.":"Tudo limpo. Croqui anterior guardado neste aparelho.";
 }catch(error){alert("Não foi possível concluir com segurança. O croqui não foi limpo: "+error.message);}
 finally{croquiEmTransicao=false;page.inert=false;}
}
function renderizarArquivados(){
 const alvo=document.getElementById("croquis-arquivados");if(!alvo)return;
 alvo.innerHTML=croquisArquivados.length?croquisArquivados.map(a=>{const c=a.croqui?.campos||{};const titulo=[c.codigo,c.unidade,c.bancada].filter(Boolean).join(" · ")||"Croqui sem identificação";return `<div class="bd-history-row"><span><b>${esc(titulo)}</b><small>${esc(new Date(a.arquivadoEm).toLocaleString("pt-BR"))}</small></span><button type="button" class="bd-btn bd-muted" data-abrir-croqui="${esc(a.id)}">Abrir croqui</button></div>`;}).join(""):"<p class='bd-hint'>Nenhum croqui guardado pela limpeza completa.</p>";
 alvo.querySelectorAll("[data-abrir-croqui]").forEach(b=>b.onclick=()=>trocarCroqui(b.dataset.abrirCroqui));
}
function registrarRevisao(acao){
  const chave=chaveHistoricoCroquiAtiva;
  let hist=[];try{hist=JSON.parse(bdStorage.getItem(chave)||"[]")}catch{}
  const campos=Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","densidade-rocha","fator-empolamento","massa-explosivo","produto-explosivo","furos-carregados","observacoes","conferente"].map(id=>[id,valor(id)]));
  hist.unshift({id:Date.now(),data:new Date().toISOString(),responsavel:valor("responsavel")||"Não informado",acao,furos:JSON.parse(JSON.stringify(furos)),campos,itensExplosivos:JSON.parse(JSON.stringify(itensExplosivos))});
  bdStorage.setItem(chave,JSON.stringify(hist.slice(0,100)));
  renderizarHistorico();
  agendarSincronizacaoCroqui();
}
function renderizarHistorico(){
  const alvo=document.getElementById("historico-revisoes");if(!alvo)return;
  let hist=[];try{hist=JSON.parse(bdStorage.getItem(chaveHistoricoCroquiAtiva)||"[]")}catch{}
  alvo.innerHTML=hist.length?hist.map((h,i)=>`<div class="bd-history-row"><span><b>Rev. ${hist.length-i}</b> · ${esc(new Date(h.data).toLocaleString("pt-BR"))}<small>${esc(h.responsavel)} — ${esc(h.acao)}</small></span><button type="button" class="bd-btn bd-muted" data-revision="${h.id}">Consultar / restaurar</button></div>`).join(""):"<p class='bd-hint'>Nenhuma revisão registrada ainda.</p>";
  alvo.querySelectorAll("[data-revision]").forEach(b=>b.onclick=()=>{const h=hist.find(x=>String(x.id)===b.dataset.revision);if(!h)return;if(!confirm("Carregar esta versão anterior? Os dados atuais serão substituídos. Salve uma revisão antes, se necessário."))return;furos=JSON.parse(JSON.stringify(h.furos||[]));itensExplosivos=JSON.parse(JSON.stringify(h.itensExplosivos||[]));Object.entries(h.campos||{}).forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.value=v;});renderizarItensExplosivos();atualizarMassaExplosivo();selecionado=null;registrarRevisao("Restauração da revisão "+new Date(h.data).toLocaleString("pt-BR"));salvarCroquiSilencioso();renderizar();});
}

function gerarRelatorioPDF(){
  const campos=Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","conferente","altura-bancada","profundidade","afastamento","espacamento","densidade-rocha","fator-empolamento","massa-explosivo","furos-carregados","observacoes"].map(id=>[id,valor(id)]));
  const clone=document.getElementById("planta-furos").cloneNode(true);
  const totalFuros=furos.length, volumeInSitu=totalFuros*Number(campos.afastamento||0)*Number(campos.espacamento||0)*Number(campos["altura-bancada"]||0), volumeEmpolado=volumeInSitu*(1+Number(campos["fator-empolamento"]||0)/100), tonelagem=volumeInSitu*Number(campos["densidade-rocha"]||0), massaExplosivo=calcularTotalExplosivosKg(), razaoCarga=volumeInSitu>0&&massaExplosivo>0?massaExplosivo/volumeInSitu:null, razaoCargaTonelada=tonelagem>0&&massaExplosivo>0?massaExplosivo/tonelagem:null, razaoCargaEmpolado=volumeEmpolado>0&&massaExplosivo>0?massaExplosivo/volumeEmpolado:null, fmt=v=>Number(v).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
  const paginas=[];for(let i=0;i<furos.length;i+=24)paginas.push(furos.slice(i,i+24));
  const escHtml=s=>esc(s).replace(/\n/g,"<br>");
  const cabecalho=`<header><div style="font-size:11px;letter-spacing:2px;font-weight:bold;color:#9b7900">BLAST DESIGN</div><h1>CROQUI DE PERFURAÇÃO</h1><b>${escHtml(campos.unidade||"UNIDADE NÃO INFORMADA")}</b><p>${escHtml(campos.bancada)} · Frente: ${escHtml(campos.frente)} · Data: ${escHtml(campos.data)}</p><p>Código: ${escHtml(campos.codigo)} · Material: ${escHtml(campos.material)} · Responsável: ${escHtml(campos.responsavel)}</p></header>`;
  const legenda=Object.entries(CATEGORIAS).map(([k,v])=>`<span><i style="background:${v.cor}"></i>${esc(v.nome)}: ${furos.filter(f=>f.categoria===k).length}</span>`).join("");
  const parametrosHtml=`<div class="summary"><b>Altura: ${esc(campos["altura-bancada"]||"—")} m</b><b>Profundidade prevista: ${esc(campos.profundidade||"—")} m</b><b>Afastamento: ${esc(campos.afastamento||"—")} m</b><b>Espaçamento: ${esc(campos.espacamento||"—")} m</b><b>Densidade: ${esc(campos["densidade-rocha"]||"—")} t/m³</b><b>Empolamento: ${esc(campos["fator-empolamento"]||"—")} %</b><b>Volume in situ: ${volumeInSitu>0?fmt(volumeInSitu)+" m³":"—"}</b><b>Volume empolado: ${volumeInSitu>0&&campos["fator-empolamento"]!==""?fmt(volumeEmpolado)+" m³":"—"}</b><b>Toneladas estimadas: ${tonelagem>0?fmt(tonelagem)+" t":"—"}</b><b>Produtos utilizados: ${itensExplosivos.length?itensExplosivos.map(x=>esc(x.nome)+" — "+Number(x.quantidade).toLocaleString("pt-BR",{maximumFractionDigits:2})+" "+esc(x.unidade)).join("; "):"—"}</b><b>Furos carregados: ${esc(campos["furos-carregados"]||"—")}</b><b>Explosivo aplicado: ${esc(campos["massa-explosivo"]||"—")} kg</b><b>Razão de carga in situ: ${razaoCarga?fmt(razaoCarga)+" kg/m³":"—"}</b><b>Razão de carga por tonelada: ${razaoCargaTonelada?fmt(razaoCargaTonelada)+" kg/t":"—"}</b><b>Razão de carga empolada: ${razaoCargaEmpolado?fmt(razaoCargaEmpolado)+" kg/m³":"—"}</b></div>`;
  const primeira=`<section class="page cover">${cabecalho}<h2>Representação gráfica — vista superior</h2><div class="drawing">${clone.outerHTML}</div><p><b>Configuração da perfuração:</b> ${furos.length} furos cadastrados, distribuídos nas linhas informadas. A tabela de conferência apresenta profundidade prevista e executada, diferença, categoria, situação, tempo de ligação e observações de cada furo.</p><div class="legend">${legenda}</div>${parametrosHtml}<div class="summary"><b>Total: ${furos.length}</b><b>Conferidos: ${furos.filter(f=>f.status==="Conferido").length}</b><b>Pendentes: ${furos.filter(f=>f.status!=="Conferido").length}</b><b>Previsto: ${furos.reduce((a,f)=>a+(Number(f.prevista)||0),0).toFixed(1)} m</b><b>Executado: ${furos.reduce((a,f)=>a+(Number(f.executada)||0),0).toFixed(1)} m</b><b>Volume in situ: ${volumeInSitu>0?fmt(volumeInSitu)+" m³":"—"}</b><b>Volume empolado: ${volumeInSitu>0&&campos["fator-empolamento"]!==""?fmt(volumeEmpolado)+" m³":"—"}</b><b>Toneladas estimadas: ${tonelagem>0?fmt(tonelagem)+" t":"—"}</b><b>Explosivo: ${massaExplosivo>0?fmt(massaExplosivo)+" kg":"—"}</b><b>Razão de carga: ${razaoCarga?fmt(razaoCarga)+" kg/m³":"—"}</b></div><p><b>Conferente:</b> ${escHtml(campos.conferente)}　<b>Observações:</b> ${escHtml(campos.observacoes)}</p><p class="sign">Responsável: __________________________________　Conferência: __________________________________</p></section>`;
  const modelo3d=modelo3DParaRelatorio();
  modelo3d?.style.removeProperty("--bd-view-width");
  const modelo3dHtml=modelo3d?`<section class="page"><h2>Representação tridimensional esquemática da bancada</h2><div class="drawing drawing-3d">${modelo3d.outerHTML}</div><p>Modelo visual esquemático. A numeração da vista geral é filtrada para evitar sobreposição; todos os registros permanecem na tabela de conferência individual.</p></section>`:"";
  const tabelas=paginas.map((grupo,i)=>`<section class="page"><h2>Conferência individual dos furos — página ${i+1} de ${paginas.length}</h2><table><thead><tr><th>Furo</th><th>Linha</th><th>Posição</th><th>Prof. prevista (m)</th><th>Prof. executada (m)</th><th>Diferença (m)</th><th>Categoria</th><th>Situação</th><th>Tempo</th><th>Observações</th></tr></thead><tbody>${grupo.map(f=>`<tr><td>${f.id}</td><td>${f.linha??"—"}</td><td>${f.posicao??"—"}</td><td>${esc(f.prevista)}</td><td>${esc(f.executada)}</td><td>${f.executada!==""?(Number(f.executada)-Number(f.prevista)).toFixed(2):"—"}</td><td>${esc(CATEGORIAS[f.categoria]?.nome||f.categoria)}</td><td>${esc(f.status)}</td><td>${esc(f.tempoLigacao||"—")}</td><td>${esc(f.observacao||"—")}</td></tr>`).join("")}</tbody></table></section>`).join("");
  const extensas=furos.filter(f=>(f.observacao||"").length>90);
  const complemento=extensas.length?`<section class="page"><h2>Observações complementares</h2>${extensas.map(f=>`<article><b>Furo ${f.id}</b><p>${escHtml(f.observacao)}</p></article>`).join("")}</section>`:"";
  const fotoHtml=fotoBancada?`<section class="page"><h2>Fotografia de referência da bancada</h2><img src="${fotoBancada}" style="max-width:100%;max-height:150mm;object-fit:contain;border:1px solid #bbc2c7"><p>Imagem anexada ao cadastro do croqui.</p></section>`:"";
  const fotosCarregamentoHtml=fotosCarregamento.length?`<section class="page"><h2>Registro fotográfico do carregamento</h2><div class="module-photos">${fotosCarregamento.map(f=>`<figure class="module-photo"><img src="${f.data}" alt="Foto do carregamento"><figcaption>${esc(f.nome||"Foto do carregamento")}</figcaption></figure>`).join("")}</div></section>`:"";
  const nome=`CROQUI - ${(campos.unidade||"UNIDADE").replace(/[^a-z0-9]+/gi,"-")} - ${campos.data||new Date().toISOString().slice(0,10)} - REV ${(JSON.parse(bdStorage.getItem(chaveHistoricoCroquiAtiva)||"[]").length+1)}.pdf`;
  const w=window.open("","_blank");if(!w){alert("Permita a abertura de janelas para gerar o PDF.");return;}
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(nome)}</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:10px Arial;color:#182027;margin:0}.page{page-break-after:always;min-height:180mm;position:relative}.page:last-child{page-break-after:auto}h1{font-size:22px;margin:0 0 5px}h2{font-size:15px;margin:8px 0}header{border-bottom:2px solid #d1a900;padding-bottom:8px;margin-bottom:10px}header p{margin:3px 0}.drawing-3d{height:125mm}.drawing-3d svg{width:100%;height:100%;max-height:120mm}.drawing{height:105mm;border:1px solid #bbc2c7;background:#171c20;display:flex;align-items:center;justify-content:center}.drawing svg{width:100%;height:100%;max-height:105mm}.legend,.summary{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0}.legend span{display:flex;align-items:center;gap:5px}.legend i{width:9px;height:9px;border-radius:50%;display:inline-block}.summary{font-size:11px;background:#eef1f2;padding:8px}table{border-collapse:collapse;width:100%;font-size:9px}th,td{border:1px solid #9da7ad;padding:5px;text-align:left;vertical-align:top}th{background:#e8ecee}td:nth-child(1),td:nth-child(2),td:nth-child(3),td:nth-child(4){text-align:center}article{border-bottom:1px solid #bbb;padding:5px 0}.module-record{border:1px solid #cbd1d5;padding:9px;margin:8px 0;break-inside:avoid}.module-photos{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.module-photo{width:46%;margin:0;break-inside:avoid}.module-photo img{width:100%;height:90mm;object-fit:contain;border:1px solid #cbd1d5;background:#f2f4f5}.module-photo figcaption{font-size:8px;color:#657078;margin-top:3px}.module-record h3{margin:0 0 7px;color:#333}.module-record table{width:100%;border-collapse:collapse}.module-record th,.module-record td{border:1px solid #d2d7da;padding:5px;text-align:left;vertical-align:top}.module-record th{width:28%;background:#eef1f2}.sign{margin-top:18px}.no-break{break-inside:avoid}.report-print-toolbar{display:flex;gap:12px;align-items:center;padding:12px;background:#eef1f2;margin-bottom:10px}.report-print-toolbar button{padding:10px;cursor:pointer}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.report-print-toolbar{display:none!important}}</style></head><body>${primeira}${fotoHtml}${fotosCarregamentoHtml}${modelo3dHtml}${tabelas}${complemento}</body></html>`);
  w.document.close();
  preparePrintableWindow(w);
}

export function telaCroqui() {
 return `
 <section class="croqui-page">
  <div class="croqui-top"><button class="bd-btn bd-muted" id="voltar-painel">← Painel principal</button><div><div class="bd-kicker">MÓDULO ÚNICO DE CROQUI</div><h1>Croqui de Perfuração</h1><p>Cadastro, representação 2D/3D e conferência da bancada.</p></div></div>
  <div class="bd-panel"><h2>1. Identificação da bancada e do croqui</h2><div class="bd-form-grid">
   <label>Unidade<input id="unidade" placeholder="Nome da unidade"></label><label>Local ou bancada<input id="bancada" placeholder="Ex.: Bancada 04"></label><label>Frente de serviço<input id="frente" placeholder="Identificação da frente"></label><label>Data<input id="data" type="date"></label>
   <label>Responsável<input id="responsavel"></label><label>Material rochoso<input id="material" placeholder="Ex.: Basalto"></label><label>Código do croqui<input id="codigo"></label><label>Responsável pela conferência<input id="conferente"></label>
   <label>Altura da bancada (m)<input id="altura-bancada" type="number" min="0" step=".1" value="12"></label><label>Profundidade prevista (m)<input id="profundidade" type="number" min="0" step=".1" value="10"></label><label>Afastamento (m)<input id="afastamento" type="number" min="0" step=".1" value="3"></label><label>Espaçamento (m)<input id="espacamento" type="number" min="0" step=".1" value="3"></label><label>Densidade da rocha (t/m³)<input id="densidade-rocha" type="number" min="0" step=".01" placeholder="Ex.: 2,70"></label><label>Empolamento estimado (%)<input id="fator-empolamento" type="number" min="0" max="200" step="1" placeholder="Informe o fator"></label><div class="bd-wide"><div class="bd-row-head"><strong>Quantidade de furos por linha</strong><button type="button" class="bd-btn bd-muted" id="adicionar-linha">＋ Adicionar linha</button></div><div id="config-linhas" class="bd-row-config"></div><p class="bd-hint">Informe separadamente quantos furos existem em cada linha. Linhas podem ter quantidades diferentes.</p></div>
   <label class="bd-wide">Foto de referência da bancada<input id="foto-bancada" type="file" accept="image/*"><small class="bd-hint">A foto ajuda na referência visual; não substitui levantamento topográfico.</small><div id="foto-bancada-preview" class="bd-photo-preview"></div></label><label class="bd-wide">Observações gerais<textarea id="observacoes" rows="2"></textarea></label>
  </div><div class="bd-actions"><button class="bd-btn" id="gerar-furos">Gerar/atualizar furos</button><button class="bd-btn bd-muted" id="salvar-local">Salvar rascunho neste aparelho</button><button class="bd-btn bd-muted" id="exportar-json">Exportar dados</button><button class="bd-btn bd-danger" id="limpar-croqui">Limpar desenho</button><button type="button" class="bd-btn bd-danger" id="limpar-tudo">Limpar tudo</button></div><p id="croqui-cloud-status" class="bd-hint">Salvamento local ativo; verificando sincronização na nuvem...</p><p class="bd-hint">A geração cria uma representação inicial a partir das linhas e colunas informadas. Confira e ajuste a posição dos furos no desenho.</p></div>
  <div class="bd-panel"><h2>Estimativa de material desmontado</h2><div class="bd-stats bd-material-stats"><div><small>Volume in situ</small><strong id="resultado-volume-insitu">—</strong></div><div><small>Toneladas estimadas</small><strong id="resultado-toneladas">—</strong></div><div><small>Volume empolado</small><strong id="resultado-volume-empolado">—</strong></div></div><div class="bd-form-grid" style="margin-top:16px"><label class="bd-wide">Total de explosivo aplicado (kg)<input id="massa-explosivo" type="number" min="0" step="0.01" inputmode="decimal" value="0" placeholder="Digite o total em kg"></label></div><div class="bd-stats bd-material-stats" style="margin-top:12px"><div><small>Razão de carga — in situ</small><strong id="resultado-razao-carga">—</strong></div><div><small>Razão de carga — por tonelada</small><strong id="resultado-razao-carga-tonelada">—</strong></div><div><small>Razão de carga — empolado</small><strong id="resultado-razao-carga-empolado">—</strong></div></div><p class="bd-hint">As razões são calculadas pela massa total de explosivo aplicado dividida, respectivamente, pelo volume in situ (kg/m³), pela massa estimada em toneladas (kg/t) e pelo volume empolado (kg/m³).</p><p id="aviso-calculo-material" class="bd-hint">Preencha a malha, altura e densidade para calcular.</p></div><div class="bd-panel"><h2>Registro do carregamento</h2><p class="bd-hint">Os dados de bancada, data, responsável e observações são aproveitados do cadastro acima, sem repetição.</p><div class="bd-form-grid"><label>Tipo de explosivo<select id="tipo-explosivo"><option value="">Selecione o produto</option>${CATALOGO_EXPLOSIVOS.map((p,i)=>`<option value="${i}">${esc(p.nome)} · ${esc(p.unidade)}</option>`).join("")}</select></label><label>Quantidade<input id="quantidade-explosivo" type="number" min="0" step=".01" placeholder="Informe a quantidade"></label><div class="bd-wide"><button type="button" class="bd-btn" id="adicionar-explosivo">＋ Adicionar produto</button><div id="lista-itens-explosivos" class="bd-explosive-list"></div><p class="bd-hint">Cada produto adicionado aparece em uma linha. As quantidades em kg alimentam automaticamente o cálculo das razões de carga; peças e metros ficam registrados separadamente.</p></div><label>Quantidade de furos carregados<input id="furos-carregados" type="number" min="0" step="1" placeholder="Quantidade efetivamente carregada"></label><label class="bd-wide">Fotos do carregamento<input id="fotos-carregamento" type="file" accept="image/*" multiple><small class="bd-hint">Até 4 fotos, para documentar a operação.</small><div id="fotos-carregamento-preview" class="bd-photo-preview"></div></label></div></div><div class="bd-stats bd-croqui-summary"><div><small>Total de furos</small><strong id="total-furos">0</strong></div><div><small>Selecionados</small><strong id="total-selecionados">0</strong></div><div><small>Metros previstos</small><strong id="metros-previstos">0 m</strong></div><div><small>Metros executados</small><strong id="metros-executados">0 m</strong></div><div><small>Conferidos</small><strong id="furos-conferidos">0</strong></div><div><small>Pendentes</small><strong id="furos-pendentes">0</strong></div></div>
  <div class="bd-panel"><div class="bd-panel-head"><div><h2>2. Visualização da bancada</h2><p>Um único croqui com alternância entre vista superior 2D e modelo 3D.</p></div><div class="bd-tabs"><button class="bd-tab active" data-view="2d">2D</button><button class="bd-tab" data-view="3d">3D</button></div></div>
   <div id="vista-2d"><div class="bd-tools"><button class="bd-btn" data-mode="selecionar">Selecionar / mover</button><button class="bd-btn bd-muted" data-mode="adicionar">+ Adicionar furo</button><button class="bd-btn bd-muted" data-mode="desenhar">Desenho livre</button><button class="bd-btn bd-muted" data-mode="linha">Linha furo a furo</button><button class="bd-btn bd-muted" id="desfazer-linha">↶ Desfazer última linha</button><button class="bd-btn bd-muted" data-mode="pan">Mover área</button><button class="bd-btn bd-muted" id="modo-pintura">Pintar tempos</button><button class="bd-btn bd-muted" id="zoom-menos">−</button><button class="bd-btn bd-muted" id="zoom-mais">+</button><button class="bd-btn bd-danger" id="excluir-furo">Excluir selecionado</button></div><div class="bd-canvas-wrap"><svg id="planta-furos" viewBox="0 0 800 460" role="img" aria-label="Croqui superior da perfuração"></svg></div><div class="bd-time-panel"><strong>Tempos de ligação · selecione uma cor e pinte os furos</strong><div id="legenda-tempos" class="bd-time-legend"></div></div><div class="bd-legend" id="legenda-categorias"></div><p class="bd-hint">Escolha um tempo e passe o dedo sobre os furos para colorir. Toque em um furo para conferir. No modo adicionar, toque no desenho. No modo Linha furo a furo, toque no furo inicial e depois no final. Se errar, toque em Desfazer última linha para retirar o último traço. No desenho livre, arraste o dedo ou mouse.</p></div>
   <div id="vista-3d" hidden><div class="bd-3d-identificar"><label for="buscar-furo-3d">Localizar furo pelo número</label><div class="bd-3d-search"><input id="buscar-furo-3d" type="search" inputmode="numeric" placeholder="Ex.: 415" autocomplete="off"><button type="button" class="bd-btn" id="localizar-furo-3d">Localizar</button><button type="button" class="bd-btn bd-muted" id="limpar-foco-3d" disabled>Limpar destaque</button></div><output id="furo-destaque-3d" aria-live="polite">Nenhum furo destacado.</output><div id="contagem-rotulos-3d" aria-live="polite"></div></div><div class="bd-canvas-wrap bd-3d-wrap"><svg id="modelo-3d" viewBox="0 0 600 390" role="img" aria-label="Modelo tridimensional esquemático da bancada"></svg></div><div class="bd-actions"><button class="bd-btn bd-muted" id="girar-esquerda">Girar à esquerda</button><button class="bd-btn bd-muted" id="girar-direita">Girar à direita</button><button class="bd-btn bd-muted" id="zoom3d-menos">− Afastar</button><button class="bd-btn bd-muted" id="zoom3d-mais">＋ Aproximar</button><button class="bd-btn bd-muted" id="resetar-3d">Vista inicial</button><button type="button" class="bd-btn bd-muted" id="todos-rotulos-3d">Ampliar numeração completa</button><button type="button" class="bd-btn bd-muted" id="alternar-rotulos-3d" aria-pressed="false">Ocultar rótulos</button><button type="button" class="bd-btn bd-muted" id="tela-cheia-3d" aria-pressed="false">Tela cheia</button></div><p class="bd-hint">Os números aparecem sem sobreposição conforme a ampliação. Toque num círculo ou número para destacá-lo; use Localizar para consultar qualquer furo. Modelo geométrico esquemático gerado com altura da bancada e distribuição dos furos cadastrados. Não substitui levantamento topográfico ou modelo geológico medido.</p><div id="foto-bancada-3d" class="bd-photo-reference"></div></div>
  </div>
  <div class="bd-panel"><h2>3. Categorias e conferência</h2><p>Selecione um furo no desenho para abrir sua ficha individual, registrar profundidade executada, categoria, observações e status.</p><div class="bd-legend" id="legenda-categorias-2"></div><div id="editor-categorias" class="bd-category-editor"></div><div id="quantitativo-categorias" class="bd-category-counts"></div></div>
  <div class="bd-panel"><h2>Emitir relatório do croqui</h2><p>Documento independente em A4 paisagem, com as representações 2D e 3D, conferências e fotografias deste croqui.</p><div class="bd-actions"><button type="button" class="bd-btn" id="imprimir">Gerar relatório do croqui / salvar PDF</button><button type="button" class="bd-btn bd-danger" id="limpar-tudo-final">Limpar tudo</button></div></div>
  <div class="bd-panel"><h2>Croquis salvos</h2><p>Recupere os croquis guardados ao usar Limpar tudo neste projeto.</p><div id="croquis-arquivados"></div></div>
  <div class="bd-disclaimer">Ferramenta de registro, documentação e conferência. A representação é esquemática e não substitui análise, validação ou aprovação por profissional legalmente habilitado.</div>
 </section>
 <div class="bd-modal" id="modal-furo" hidden><div class="bd-modal-card"><div class="bd-modal-head"><h2>Ficha individual do furo</h2><button class="bd-close" id="fechar-modal">×</button></div><label>Número do furo<input id="campo-furo" disabled></label><div class="bd-form-grid"><label>Profundidade prevista (m)<input id="campo-prevista" type="number" step=".1"></label><label>Profundidade executada (m)<input id="campo-executada" type="number" step=".1"></label><label>Categoria<select id="campo-categoria"><option value="normal">Normal</option><option value="conferido">Conferido</option><option value="pendente">Pendente</option><option value="especial">Atenção</option></select></label><label>Status<select id="campo-status"><option>Pendente</option><option>Conferido</option></select></label><label class="bd-wide">Observações individuais<textarea id="campo-observacao" rows="3"></textarea></label></div><p id="diferenca-furo" class="bd-hint">Diferença entre profundidades: —</p><div class="bd-actions"><button class="bd-btn" id="salvar-ficha">Salvar conferência</button><button class="bd-btn bd-muted" id="cancelar-ficha">Cancelar</button></div></div></div>
 `;
}

export async function iniciarCroqui(voltar, projetoId=null, usuarioId=null) {
 croquiGeracao++;
 if(sincronizacaoCroquiTimer){clearTimeout(sincronizacaoCroquiTimer);sincronizacaoCroquiTimer=null;sincronizarCroquiNuvem();}
 usuarioCroquiId=usuarioId||"local";
 projetoCroquiId=projetoId||null;
 const legadoCroqui=projetoId?"blast-design-croqui-"+projetoId:"blast-design-croqui";
 const legadoHistorico=projetoId?"blast-design-croqui-historico-"+projetoId:"blast-design-croqui-historico";
 chaveCroquiAtiva="blast-design-croqui-"+usuarioCroquiId+"-"+(projetoId||"geral");
 chaveHistoricoCroquiAtiva="blast-design-croqui-historico-"+usuarioCroquiId+"-"+(projetoId||"geral");
 const legacyOwnerKey="blast-design-croqui-legacy-owner";
 const legacyOwner=bdStorage.getItem(legacyOwnerKey);
 if((!legacyOwner||legacyOwner===usuarioCroquiId)&&!bdStorage.getItem(chaveCroquiAtiva)){
  const old=bdStorage.getItem(legadoCroqui);
  if(old){bdStorage.setItem(chaveCroquiAtiva+"-backup-before-cloud",old);bdStorage.setItem(chaveCroquiAtiva,old);}
  const oldHistory=bdStorage.getItem(legadoHistorico);
  if(oldHistory){bdStorage.setItem(chaveHistoricoCroquiAtiva+"-backup-before-cloud",oldHistory);bdStorage.setItem(chaveHistoricoCroquiAtiva,oldHistory);}
  if(!legacyOwner)bdStorage.setItem(legacyOwnerKey,usuarioCroquiId);
 }
 const initGeneration=croquiGeracao,initPage=document.querySelector(".croqui-page");
 await carregarCroquiNuvem();
 if(initGeneration!==croquiGeracao||!initPage?.isConnected)return;
 if(!listenerReconexaoCroqui){window.addEventListener("online",()=>{sincronizarCroquiNuvem();});listenerReconexaoCroqui=true;}
 furos=[]; itensExplosivos=[]; fotoBancada="";fotosCarregamento=[];croquisArquivados=[];croquiLimpo=false;Object.assign(CATEGORIAS,structuredClone(CATEGORIAS_PADRAO));tempoAtivo="17";arrastando=false;inicioArrasto=null;arrastando3d=false;ultimo3d=null; selecionado=null; modo="selecionar"; furoInicialLinha=null; zoom=1; panX=0; panY=0; rotacao=0; tilt3d=0; zoom3d=1; foco3d=null;cena3d=null; desenho=[]; desenhoAtual=[]; pintandoTempo=false; linhasConfiguradas=[8,8,8,8];
 document.getElementById("voltar-painel").onclick=voltar;
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-view]").forEach(x=>x.classList.toggle("active",x===b));document.getElementById("vista-2d").hidden=b.dataset.view!=="2d";document.getElementById("vista-3d").hidden=b.dataset.view!=="3d";if(b.dataset.view==="3d")renderizar3D();});
 document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{modo=b.dataset.mode;furoInicialLinha=null;desenhoAtual=[];document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x===b));});
 document.getElementById("limpar-tudo").onclick=document.getElementById("limpar-tudo-final").onclick=()=>trocarCroqui();
 document.getElementById("gerar-furos").onclick=()=>{gerarPorLinha();salvarCroquiSilencioso();registrarRevisao("Malha de furos gerada/atualizada");};
 document.getElementById("limpar-croqui").onclick=()=>{if(!confirm("Limpar todo o desenho? Todos os furos, linhas de ligação e traços serão apagados. Os dados da bancada, parâmetros, foto e identificação serão mantidos."))return;furos=[];desenho=[];desenhoAtual=[];selecionado=null;furoInicialLinha=null;arrastando=false;inicioArrasto=null;croquiLimpo=true;zoom=1;panX=0;panY=0;modo="selecionar";pintandoTempo=false;document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x.dataset.mode==="selecionar"));document.getElementById("modo-pintura").classList.remove("active");document.getElementById("modal-furo").hidden=true;salvarCroquiSilencioso();registrarRevisao("Croqui limpo: furos e desenhos removidos");renderizar();alert("Croqui limpo. Os dados da bancada e a foto de referência foram mantidos.");}; 
 renderizarLinhas();renderizarTempos();renderizarEditorCategorias(); 
 document.getElementById("adicionar-linha").onclick=()=>{if(linhasConfiguradas.length>=30)return alert("Limite de 30 linhas por croqui.");linhasConfiguradas.push(8);renderizarLinhas();}; 
 document.getElementById("modo-pintura").onclick=()=>{pintandoTempo=!pintandoTempo;modo=pintandoTempo?"pintar":"selecionar";document.getElementById("modo-pintura").classList.toggle("active",pintandoTempo);};
 document.getElementById("zoom-mais").onclick=()=>{zoom=Math.min(2.5,zoom+.1);renderizar();};
 document.getElementById("zoom-menos").onclick=()=>{zoom=Math.max(.5,zoom-.1);renderizar();};
 document.getElementById("desfazer-linha").onclick=()=>{if(!desenho.length){alert("Não há linhas para desfazer.");return;}desenho.pop();furoInicialLinha=null;salvarCroquiSilencioso();registrarRevisao("Última linha desfeita");renderizar();};
 document.getElementById("excluir-furo").onclick=()=>{if(!selecionado)return alert("Selecione um furo para excluir.");if(!confirm("Excluir o furo selecionado?"))return;const id=selecionado;furos=furos.filter(f=>f.id!==id);selecionado=null;registrarRevisao("Furo "+id+" excluído");salvarCroquiSilencioso();renderizar();};
 document.getElementById("girar-esquerda").onclick=()=>{rotacao-=15;renderizar3D();};
 document.getElementById("girar-direita").onclick=()=>{rotacao+=15;renderizar3D();};
 document.getElementById("zoom3d-mais").onclick=()=>ajustarZoom3D(zoom3d*1.35);
 document.getElementById("zoom3d-menos").onclick=()=>ajustarZoom3D(zoom3d/1.35);
 document.getElementById("resetar-3d").onclick=()=>{rotacao=0;tilt3d=0;zoom3d=1;renderizar3D();const w=cena3d?.svg.parentElement;if(w){w.scrollLeft=0;w.scrollTop=0;}};
 const vista3d=document.getElementById("vista-3d"),rotulos3d=document.getElementById("alternar-rotulos-3d"),telaCheia3d=document.getElementById("tela-cheia-3d");
 rotulos3d.onclick=()=>{
  const ocultos=vista3d.classList.toggle("bd-3d-hide-labels");
  rotulos3d.setAttribute("aria-pressed",String(ocultos));
  rotulos3d.textContent=ocultos?"Exibir rótulos":"Ocultar rótulos";atualizarRotulos3D();
 };
 const sairTelaCheia3d=()=>{
  vista3d.classList.remove("bd-3d-expanded");
  telaCheia3d.setAttribute("aria-pressed","false");
  telaCheia3d.textContent="Tela cheia";atualizarRotulos3D();
 };
 telaCheia3d.onclick=()=>{
  if(vista3d.classList.contains("bd-3d-expanded")){sairTelaCheia3d();return;}
  vista3d.classList.add("bd-3d-expanded");
  telaCheia3d.setAttribute("aria-pressed","true");
  telaCheia3d.textContent="Sair da tela cheia";atualizarRotulos3D();
 };
 vista3d.addEventListener("keydown",e=>{if(e.key==="Escape"&&vista3d.classList.contains("bd-3d-expanded")){sairTelaCheia3d();telaCheia3d.focus();}});
 const search3d=document.getElementById("buscar-furo-3d");
 document.getElementById("localizar-furo-3d").onclick=()=>destacarFuro3D(search3d.value,true);
 search3d.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();destacarFuro3D(search3d.value,true);}};
 search3d.oninput=()=>search3d.removeAttribute("aria-invalid");
 document.getElementById("limpar-foco-3d").onclick=()=>{foco3d=null;search3d.value="";search3d.removeAttribute("aria-invalid");atualizarRotulos3D();};
 document.getElementById("todos-rotulos-3d").onclick=()=>{
  if(!cena3d)return;exibirRotulos3D();
  const z=zoomForCroquiLabels(cena3d.anchors,cena3d.box,escala3D()/zoom3d,zoom3d,MAX_ZOOM_3D,foco3d);
  ajustarZoom3D(z,true);
 };
 observador3d?.disconnect();
 if(typeof ResizeObserver!=="undefined"){
  let lastWidth=0;
  const observer=new ResizeObserver(()=>{
   if(!vista3d.isConnected){observer.disconnect();return;}
   if(vista3d.hidden||!cena3d)return;
   const width=cena3d.svg.parentElement.clientWidth;
   if(width!==lastWidth){lastWidth=width;atualizarRotulos3D();}
  });
  observador3d=observer;observer.observe(vista3d.querySelector(".bd-3d-wrap"));
 }

 document.getElementById("fechar-modal").onclick=()=>document.getElementById("modal-furo").hidden=true;
 document.getElementById("cancelar-ficha").onclick=()=>document.getElementById("modal-furo").hidden=true;
 document.getElementById("salvar-ficha").onclick=salvarInspecao;
 document.getElementById("campo-executada").oninput=()=>{const f=furos.find(x=>x.id===selecionado);const v=Number(valor("campo-executada"));document.getElementById("diferenca-furo").textContent="Diferença entre profundidades: "+(valor("campo-executada")!==""?(v-Number(valor("campo-prevista"))).toFixed(2)+" m":"—");};
 document.getElementById("exportar-json").onclick=exportarDados;
 ["altura-bancada","afastamento","espacamento","densidade-rocha","fator-empolamento","massa-explosivo"].forEach(id=>document.getElementById(id).addEventListener("input",()=>{calcularMaterial();renderizar3D();salvarCroquiSilencioso();}));
 document.getElementById("fotos-carregamento").onchange=async e=>{const geracao=croquiGeracao;const files=Array.from(e.target.files||[]).slice(0,Math.max(0,4-fotosCarregamento.length));for(const file of files){if(!file.type.startsWith("image/"))continue;const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>{const img=new Image();img.onerror=reject;img.onload=()=>{const c=document.createElement("canvas"),ratio=Math.min(1,1300/img.width,1000/img.height);c.width=Math.max(1,Math.round(img.width*ratio));c.height=Math.max(1,Math.round(img.height*ratio));c.getContext("2d").drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL("image/jpeg",.7));};img.src=reader.result;};reader.readAsDataURL(file);});if(geracao!==croquiGeracao||croquiEmTransicao)return;fotosCarregamento.push({nome:file.name,data});}e.target.value="";renderizarFotosCarregamento();salvarCroquiSilencioso();};
 document.getElementById("tipo-explosivo").onchange=()=>{const produto=CATALOGO_EXPLOSIVOS[Number(valor("tipo-explosivo"))];const campo=document.getElementById("quantidade-explosivo");if(campo)campo.step=produto?.unidade==="Pç"?"1":".01";};document.getElementById("adicionar-explosivo").onclick=adicionarItemExplosivo;document.getElementById("furos-carregados").addEventListener("input",salvarCroquiSilencioso);
 document.getElementById("foto-bancada").onchange=e=>{const geracao=croquiGeracao;const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/"))return alert("Selecione um arquivo de imagem.");const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{if(geracao!==croquiGeracao||croquiEmTransicao)return;const c=document.createElement("canvas"),ratio=Math.min(1,1400/img.width,1000/img.height);c.width=Math.round(img.width*ratio);c.height=Math.round(img.height*ratio);c.getContext("2d").drawImage(img,0,0,c.width,c.height);fotoBancada=c.toDataURL("image/jpeg",.76);renderizarFotoBancada();salvarCroquiSilencioso();};img.src=reader.result;};reader.readAsDataURL(file);};
 document.getElementById("salvar-local").onclick=()=>{salvarCroquiSilencioso();registrarRevisao("Croqui salvo manualmente");alert("Rascunho salvo neste aparelho.");};
 document.getElementById("imprimir").onclick=()=>{salvarCroquiSilencioso();gerarRelatorioPDF();};
 renderizarHistorico();
 document.getElementById("salvar-local").onclick=()=>{salvarCroquiSilencioso();registrarRevisao("Croqui salvo manualmente");alert("Croqui salvo neste aparelho e revisão registrada.");};
 const svg=document.getElementById("planta-furos");
 const palco3d=document.getElementById("modelo-3d");
 palco3d.onpointerdown=e=>{
  const label=e.target.closest?.("[data-label-3d]"),mark=e.target.closest?.("[data-marker-3d]");
  arrastando3d=!(zoom3d>1&&e.pointerType==="touch");
  ultimo3d={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false,id:label?.getAttribute("data-label-3d")??mark?.getAttribute("data-marker-3d")};
  if(arrastando3d)palco3d.setPointerCapture(e.pointerId);
 };
 palco3d.onpointermove=e=>{
  if(!ultimo3d)return;
  if(Math.hypot(e.clientX-ultimo3d.startX,e.clientY-ultimo3d.startY)>6)ultimo3d.moved=true;
  if(!arrastando3d||!ultimo3d.moved)return;
  rotacao+=(e.clientX-ultimo3d.x)*.55;
  tilt3d=Math.max(-35,Math.min(35,tilt3d+(e.clientY-ultimo3d.y)*.35));
  ultimo3d.x=e.clientX;ultimo3d.y=e.clientY;renderizar3D();
 };
 palco3d.onpointerup=()=>{const picked=ultimo3d;arrastando3d=false;ultimo3d=null;if(picked&&!picked.moved&&picked.id!=null)destacarFuro3D(picked.id);};
 palco3d.onpointercancel=()=>{arrastando3d=false;ultimo3d=null;};
 palco3d.onwheel=e=>{e.preventDefault();ajustarZoom3D(zoom3d*(e.deltaY<0?1.12:1/1.12));};
 const ponto=e=>{const r=svg.getBoundingClientRect();const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(svg.getScreenCTM().inverse());return {x:q.x,y:q.y};};
 svg.onpointerdown=e=>{
  let alvo=e.target.closest?.("[data-hole]");
  // No modo linha, identifica o furo pela posição real do toque na tela.
  // Isso funciona mesmo quando o navegador móvel reporta o SVG como alvo do evento.
  if(modo==="linha"){
    const rect=svg.getBoundingClientRect();
    const p=ponto(e);
    const vb=svg.viewBox.baseVal;
    const tolerancia= Math.max(14, 20*(vb.width/Math.max(1,rect.width)));
    let furoTocado=null,menorDistancia=Infinity;
    for(const candidato of furos){
      const dx=Number(candidato.x)-p.x,dy=Number(candidato.y)-p.y;
      const distancia=Math.hypot(dx,dy);
      if(distancia<menorDistancia){menorDistancia=distancia;furoTocado=candidato;}
    }
    const f=furoTocado && menorDistancia<=tolerancia ? furoTocado : null;
    if(!f){alert("Toque mais perto do círculo ou do número do furo.");return;}
    if(furoInicialLinha===null){
      furoInicialLinha=f.id;
      selecionado=f.id;
      renderizar();
      return;
    }
    if(furoInicialLinha===f.id){
      furoInicialLinha=null;
      renderizar();
      return;
    }
    const inicial=furos.find(x=>x.id===furoInicialLinha);
    if(inicial){
      desenho.push([{x:Number(inicial.x),y:Number(inicial.y)},{x:Number(f.x),y:Number(f.y)}]);
      salvarCroquiSilencioso();
      registrarRevisao("Linha de ligação entre furos "+inicial.id+" e "+f.id+" adicionada");
    }
    furoInicialLinha=null;
    renderizar();
    return;
  }
  const p=ponto(e);
  if(modo==="pintar"&&alvo){pintarFuro(Number(alvo.dataset.hole));arrastando=true;svg.setPointerCapture(e.pointerId);return;}
  if(modo==="adicionar"){novoFuro(p.x,p.y);return;}
  if(modo==="pan"){arrastando=true;inicioArrasto={clientX:e.clientX,clientY:e.clientY};svg.setPointerCapture(e.pointerId);return;}
  if(modo==="desenhar"){arrastando=true;inicioArrasto=p;desenhoAtual=[p];svg.setPointerCapture(e.pointerId);return;}
  if(alvo){
    const id=Number(alvo.dataset.hole);
    selecionado=id;
    abrirInspecao(id);
    if(modo==="selecionar"){arrastando=true;inicioArrasto={...p,id};svg.setPointerCapture(e.pointerId);}
  }
 };
 svg.onpointermove=e=>{if(modo==="pintar"&&arrastando){const el=document.elementFromPoint(e.clientX,e.clientY)?.closest?.("[data-hole]");if(el)pintarFuro(Number(el.dataset.hole));return;}if(!arrastando)return;if(modo==="pan"&&inicioArrasto){const dx=e.clientX-inicioArrasto.clientX,dy=e.clientY-inicioArrasto.clientY;panX-=dx/Math.max(.1,zoom);panY-=dy/Math.max(.1,zoom);inicioArrasto={clientX:e.clientX,clientY:e.clientY};renderizar();return;}const p=ponto(e);if(modo==="desenhar"){desenhoAtual.push(p);renderizar();}else if(modo==="selecionar"&&inicioArrasto?.id){const f=furos.find(x=>x.id===inicioArrasto.id);if(f){f.x=p.x;f.y=p.y;renderizar();salvarCroquiSilencioso();}}};
 svg.onpointerup=()=>{if(modo==="desenhar"){if(desenhoAtual.length>1){desenho.push(desenhoAtual.map(p=>({x:p.x,y:p.y})));salvarCroquiSilencioso();registrarRevisao("Desenho livre atualizado");}desenhoAtual=[];renderizar();}else if(modo==="selecionar"&&selecionado){salvarCroquiSilencioso();}arrastando=false;inicioArrasto=null;};
 const salvo=bdStorage.getItem(chaveCroquiAtiva);
 if(salvo){try{const d=JSON.parse(salvo);croquisArquivados=Array.isArray(d.arquivados)?d.arquivados:[];furos=d.furos||[];croquiLimpo=d.croquiLimpo===true;linhasConfiguradas=d.linhasConfiguradas||[8,8,8,8];if(d.categorias)Object.assign(CATEGORIAS,d.categorias);desenho=d.desenho||[];if(desenho.length&&desenho[0]&&typeof desenho[0].x==="number")desenho=[desenho];desenhoAtual=[];fotoBancada=d.fotoBancada||"";fotosCarregamento=Array.isArray(d.fotosCarregamento)?d.fotosCarregamento:[];itensExplosivos=Array.isArray(d.itensExplosivos)?d.itensExplosivos:[];if(!itensExplosivos.length&&d.campos?.["produto-explosivo"]){itensExplosivos.push({nome:d.campos["produto-explosivo"],unidade:"kg",quantidade:Number(d.campos["massa-explosivo"])||0});}renderizarLinhas();Object.entries(d.campos||{}).forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.value=v;});}catch{}}
 renderizarHistorico();renderizarEditorCategorias();renderizarFotoBancada();renderizarFotosCarregamento();renderizarItensExplosivos();atualizarMassaExplosivo();renderizar();renderizarArquivados();
}
