const CATEGORIAS = {
  normal: { nome: "Normal", cor: "#f2c400" },
  conferido: { nome: "Conferido", cor: "#22c55e" },
  pendente: { nome: "Pendente", cor: "#f97316" },
  especial: { nome: "Atenção", cor: "#ef4444" }
};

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
let desenho = [];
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
  furos=[];
  const largura=1200, altura=760, margemX=90, margemY=100;
  const maxCol=Math.max(1,...linhasConfiguradas);
  const dx=(largura-2*margemX)/Math.max(1,maxCol-1);
  const dy=(altura-2*margemY)/Math.max(1,linhasConfiguradas.length-1);
  linhasConfiguradas.forEach((q,l)=>{
    const larguraLinha=(q-1)*dx;
    const inicio=(largura-larguraLinha)/2;
    for(let c=0;c<q;c++){
      furos.push({id:furos.length+1,x:inicio+c*dx,y:margemY+l*dy,linha:l+1,posicao:c+1,prevista:numero("profundidade")||10,executada:"",categoria:"normal",observacao:"",status:"Pendente",tempoLigacao:""});
    }
  });
  selecionado=null;renderizar();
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
  const largura=1200, altura=760, margem=90;
  if (!furos.length) {
    const linhas=Math.max(1,Math.min(200,Number(valor("linhas"))||4));
    const colunas=Math.max(1,Math.min(200,Number(valor("colunas"))||8));
    const dx=(largura-2*margem)/Math.max(1,colunas-1);
    const dy=(altura-2*margem)/Math.max(1,linhas-1);
    for(let l=0;l<linhas;l++) for(let c=0;c<colunas;c++) {
      furos.push({id:furos.length+1,x:margem+c*dx,y:margem+l*dy,prevista:numero("profundidade")||10,executada:"",categoria:"normal",observacao:"",status:"Pendente"});
    }
  }
  const xs=furos.map(f=>f.x), ys=furos.map(f=>f.y);
  const minX=Math.min(0,...xs), maxX=Math.max(largura,...xs), minY=Math.min(0,...ys), maxY=Math.max(altura,...ys);
  const vbW=Math.max(300,maxX-minX+120), vbH=Math.max(240,maxY-minY+120);
  const offsetX=60-minX, offsetY=60-minY;
  svg.setAttribute("viewBox",`${minX-60+panX} ${minY-60+panY} ${vbW} ${vbH}`);
  svg.setAttribute("preserveAspectRatio","xMidYMid meet");
  svg.style.transform=`scale(${zoom})`;
  svg.innerHTML=`
    <defs><pattern id="grade" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#30383e" stroke-width="1"/></pattern></defs>
    <rect x="${minX-60}" y="${minY-60}" width="${vbW}" height="${vbH}" fill="#171c20"/>
    <rect x="${minX-60}" y="${minY-60}" width="${vbW}" height="${vbH}" fill="url(#grade)"/>
    <rect x="0" y="0" width="${largura}" height="${altura}" rx="8" fill="none" stroke="#68737b" stroke-dasharray="9 7" stroke-width="2"/>
    <text x="20" y="-22" fill="#9aa6ad" font-size="18">PLANTA DE PERFURAÇÃO · ${furos.length} FUROS</text>
    ${furos.map(f=>`<g data-hole="${f.id}" style="cursor:pointer"><circle cx="${f.x}" cy="${f.y}" r="${f.id===selecionado?17:12}" fill="${f.tempoLigacao?TEMPOS_LIGACAO[f.tempoLigacao]?.cor:(CATEGORIAS[f.categoria]?.cor||"#f2c400")}" stroke="${f.id===selecionado?"#fff":"#111"}" stroke-width="${f.id===selecionado?4:2}"/><text x="${f.x}" y="${f.y-22}" fill="#f4f4f4" font-size="17" font-weight="700" text-anchor="middle" paint-order="stroke" stroke="#171c20" stroke-width="4">${f.id}</text></g>`).join("")}
    ${desenho.length>1?`<path d="${desenho.length===2?"M "+desenho[0].x+" "+desenho[0].y+" L "+desenho[1].x+" "+desenho[1].y:desenho.slice(1).reduce((d,p,i)=>{const a=desenho[i],mx=(a.x+p.x)/2,my=(a.y+p.y)/2;return d+" Q "+a.x+" "+a.y+" "+mx+" "+my;},"M "+desenho[0].x+" "+desenho[0].y)+" L "+desenho[desenho.length-1].x+" "+desenho[desenho.length-1].y}" fill="none" stroke="#38bdf8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`:""}
  `;
  document.getElementById("total-furos").textContent=furos.length;
  document.getElementById("total-selecionados").textContent=selecionado?1:0;
  document.getElementById("metros-previstos").textContent=furos.reduce((a,f)=>a+(Number(f.prevista)||0),0).toFixed(1)+" m";
  document.getElementById("metros-executados").textContent=furos.reduce((a,f)=>a+(Number(f.executada)||0),0).toFixed(1)+" m";
  document.getElementById("furos-conferidos").textContent=furos.filter(f=>f.status==="Conferido").length;
  document.getElementById("furos-pendentes").textContent=furos.filter(f=>f.status!=="Conferido").length;
  const legenda=Object.entries(CATEGORIAS).map(([k,v])=>`<span><i style="background:${v.cor}"></i>${v.nome}: ${furos.filter(f=>f.categoria===k).length}</span>`).join("");
  document.getElementById("legenda-categorias").innerHTML=legenda;
  const leg2=document.getElementById("legenda-categorias-2");if(leg2)leg2.innerHTML=legenda;
  const totalCat=document.getElementById("quantitativo-categorias");if(totalCat)totalCat.innerHTML=Object.entries(CATEGORIAS).map(([k,v])=>`<div><i style="background:${v.cor}"></i><span>${esc(v.nome)}</span><b>${furos.filter(f=>f.categoria===k).length}</b></div>`).join("");
  renderizar3D();
}

function renderizar3D() {
  const svg=document.getElementById("modelo-3d"); if(!svg)return;
  const h=Math.max(4,Number(valor("altura-bancada"))||12);
  const rot=rotacao*Math.PI/180, tilt=tilt3d*Math.PI/180, scale=zoom3d;
  const project=(x,y,z)=>{
    const xr=x*Math.cos(rot)-y*Math.sin(rot), yr=x*Math.sin(rot)+y*Math.cos(rot);
    const yy=yr*Math.cos(tilt)-z*Math.sin(tilt);
    return [400+xr*scale,285+yy*scale-z*Math.cos(tilt)*scale*.65];
  };
  const top=[],front=[],side=[];
  for(let i=0;i<=12;i++){
    const x=-250+i*42;
    const z=12*Math.sin(i*1.7)+7*Math.sin(i*.73)+((i*17)%9)-4;
    top.push([x,-105,z]);
    front.push([x,105,z*.55]);
    side.push([x,105,z*.55-h*9]);
  }
  const p=pts=>pts.map(v=>project(v[0],v[1],v[2]).map(n=>n.toFixed(1)).join(",")).join(" ");
  const topPts=top.map((v,i)=>project(v[0],v[1],v[2]));
  const faceTop=top.map(v=>project(v[0],105,v[2]*.55));
  const base=front.map(v=>project(v[0],v[1],v[2]-h*9));
  let mesh="";
  for(let i=0;i<12;i++){
    const a=faceTop[i],b=faceTop[i+1],c=base[i+1],d=base[i];
    const shade=65+(i*13)%35;
    mesh+=`<polygon points="${[a,b,c,d].map(q=>q.join(",")).join(" ")}" fill="rgb(${shade},${shade+4},${shade+7})" stroke="#343b40" stroke-width="1.5"/>`;
  }
  let strata="";
  for(let k=1;k<=5;k++){
    const line=front.map((v,i)=>project(v[0],v[1],v[2]-h*9*k/6));
    strata+=`<polyline points="${line.map(q=>q.join(",")).join(" ")}" fill="none" stroke="#252c30" stroke-width="2" opacity=".75"/>`;
  }
  const holes=furos.map(f=>{
    const x=((f.x/1200)-.5)*470, y=((f.y/760)-.5)*150;
    const q=project(x,-108,y*.12+7);
    return `<ellipse cx="${q[0]}" cy="${q[1]}" rx="5" ry="3" fill="#171b1e" stroke="${f.tempoLigacao?TEMPOS_LIGACAO[f.tempoLigacao]?.cor:"#f2c400"}" stroke-width="1.5"/>`;
  }).join("");
  const topPoly=topPts.map(q=>q.join(",")).join(" ")+ " "+faceTop.slice().reverse().map(q=>q.join(",")).join(" ");
  svg.setAttribute("viewBox","0 0 800 560");
  svg.innerHTML=`
    <defs>
      <linearGradient id="rockTop" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#aeb3b5"/><stop offset=".45" stop-color="#777f83"/><stop offset="1" stop-color="#4b5358"/></linearGradient>
      <linearGradient id="rockFace" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#858d91"/><stop offset="1" stop-color="#343b40"/></linearGradient>
      <filter id="rockTexture"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="8"/><feColorMatrix values=".45 0 0 0 .25 .45 0 0 0 .27 .45 0 0 0 .29 0 0 0 .22 0"/></filter>
    </defs>
    <rect width="800" height="560" fill="#171c20"/>
    <polygon points="${topPoly}" fill="url(#rockTop)" stroke="#c1c6c8" stroke-width="2"/>
    <polygon points="${p(front)} ${base.slice().reverse().map(q=>q.join(",")).join(" ")}" fill="url(#rockFace)" stroke="#a1a8ac" stroke-width="2"/>
    ${mesh}${strata}
    <polygon points="${topPoly}" filter="url(#rockTexture)" opacity=".28"/>
    <polyline points="${topPts.map(q=>q.join(",")).join(" ")}" fill="none" stroke="#d1d5d7" stroke-width="2"/>
    ${holes}
    <text x="24" y="32" fill="#f2c400" font-size="15" font-weight="700">MODELO 3D · MACIÇO ROCHOSO ESQUEMÁTICO</text>
    <text x="24" y="54" fill="#c0c7cb" font-size="12">Altura informada: ${h} m · ${furos.length} furos representados</text>
  `;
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
  const dados={identificacao:Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","observacoes","conferente"].map(id=>[id,valor(id)])), linhasConfiguradas, furos};
  const blob=new Blob([JSON.stringify(dados,null,2)],{type:"application/json"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="croqui-blast-design.json"; a.click(); URL.revokeObjectURL(a.href);
}


function salvarCroquiSilencioso(){
  const campos=Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","observacoes","conferente"].map(id=>[id,valor(id)]));
  localStorage.setItem("blast-design-croqui",JSON.stringify({furos,linhasConfiguradas,campos,categorias:CATEGORIAS,desenho,atualizado:new Date().toISOString()}));
}
function registrarRevisao(acao){
  const chave="blast-design-croqui-historico";
  let hist=[];try{hist=JSON.parse(localStorage.getItem(chave)||"[]")}catch{}
  const campos=Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","observacoes","conferente"].map(id=>[id,valor(id)]));
  hist.unshift({id:Date.now(),data:new Date().toISOString(),responsavel:valor("responsavel")||"Não informado",acao,furos:JSON.parse(JSON.stringify(furos)),campos});
  localStorage.setItem(chave,JSON.stringify(hist.slice(0,100)));
  renderizarHistorico();
}
function renderizarHistorico(){
  const alvo=document.getElementById("historico-revisoes");if(!alvo)return;
  let hist=[];try{hist=JSON.parse(localStorage.getItem("blast-design-croqui-historico")||"[]")}catch{}
  alvo.innerHTML=hist.length?hist.map((h,i)=>`<div class="bd-history-row"><span><b>Rev. ${hist.length-i}</b> · ${esc(new Date(h.data).toLocaleString("pt-BR"))}<small>${esc(h.responsavel)} — ${esc(h.acao)}</small></span><button type="button" class="bd-btn bd-muted" data-revision="${h.id}">Consultar / restaurar</button></div>`).join(""):"<p class='bd-hint'>Nenhuma revisão registrada ainda.</p>";
  alvo.querySelectorAll("[data-revision]").forEach(b=>b.onclick=()=>{const h=hist.find(x=>String(x.id)===b.dataset.revision);if(!h)return;if(!confirm("Carregar esta versão anterior? Os dados atuais serão substituídos. Salve uma revisão antes, se necessário."))return;furos=JSON.parse(JSON.stringify(h.furos||[]));Object.entries(h.campos||{}).forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.value=v;});selecionado=null;registrarRevisao("Restauração da revisão "+new Date(h.data).toLocaleString("pt-BR"));salvarCroquiSilencioso();renderizar();});
}
function gerarRelatorioPDF(){
  const campos=Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","conferente","observacoes"].map(id=>[id,valor(id)]));
  const clone=document.getElementById("planta-furos").cloneNode(true);
  const paginas=[];for(let i=0;i<furos.length;i+=24)paginas.push(furos.slice(i,i+24));
  const escHtml=s=>esc(s).replace(/\n/g,"<br>");
  const cabecalho=`<header><div style="font-size:11px;letter-spacing:2px;font-weight:bold;color:#9b7900">BLAST DESIGN</div><h1>CROQUI DE PERFURAÇÃO</h1><b>${escHtml(campos.unidade||"UNIDADE NÃO INFORMADA")}</b><p>${escHtml(campos.bancada)} · Frente: ${escHtml(campos.frente)} · Data: ${escHtml(campos.data)}</p><p>Código: ${escHtml(campos.codigo)} · Material: ${escHtml(campos.material)} · Responsável: ${escHtml(campos.responsavel)}</p></header>`;
  const legenda=Object.entries(CATEGORIAS).map(([k,v])=>`<span><i style="background:${v.cor}"></i>${esc(v.nome)}: ${furos.filter(f=>f.categoria===k).length}</span>`).join("");
  const primeira=`<section class="page cover">${cabecalho}<h2>Representação gráfica — vista superior</h2><div class="drawing">${clone.outerHTML}</div><div class="legend">${legenda}</div><div class="summary"><b>Total: ${furos.length}</b><b>Conferidos: ${furos.filter(f=>f.status==="Conferido").length}</b><b>Pendentes: ${furos.filter(f=>f.status!=="Conferido").length}</b><b>Previsto: ${furos.reduce((a,f)=>a+(Number(f.prevista)||0),0).toFixed(1)} m</b><b>Executado: ${furos.reduce((a,f)=>a+(Number(f.executada)||0),0).toFixed(1)} m</b></div><p><b>Conferente:</b> ${escHtml(campos.conferente)}　<b>Observações:</b> ${escHtml(campos.observacoes)}</p><p class="sign">Responsável: __________________________________　Conferência: __________________________________</p></section>`;
  const tabelas=paginas.map((grupo,i)=>`<section class="page"><h2>Conferência individual dos furos — página ${i+1} de ${paginas.length}</h2><table><thead><tr><th>Furo</th><th>Prevista (m)</th><th>Executada (m)</th><th>Diferença (m)</th><th>Categoria</th><th>Situação</th><th>Observações</th></tr></thead><tbody>${grupo.map(f=>`<tr><td>${f.id}</td><td>${esc(f.prevista)}</td><td>${esc(f.executada)}</td><td>${f.executada!==""?(Number(f.executada)-Number(f.prevista)).toFixed(2):"—"}</td><td>${esc(CATEGORIAS[f.categoria]?.nome||f.categoria)}</td><td>${esc(f.status)}</td><td>${esc(f.observacao)}</td></tr>`).join("")}</tbody></table></section>`).join("");
  const extensas=furos.filter(f=>(f.observacao||"").length>90);
  const complemento=extensas.length?`<section class="page"><h2>Observações complementares</h2>${extensas.map(f=>`<article><b>Furo ${f.id}</b><p>${escHtml(f.observacao)}</p></article>`).join("")}</section>`:"";
  const nome=`CROQUI - ${(campos.unidade||"UNIDADE").replace(/[^a-z0-9]+/gi,"-")} - ${campos.data||new Date().toISOString().slice(0,10)} - REV ${(JSON.parse(localStorage.getItem("blast-design-croqui-historico")||"[]").length+1)}.pdf`;
  const w=window.open("","_blank");if(!w){alert("Permita a abertura de janelas para gerar o PDF.");return;}
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(nome)}</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:10px Arial;color:#182027;margin:0}.page{page-break-after:always;min-height:180mm;position:relative}.page:last-child{page-break-after:auto}h1{font-size:22px;margin:0 0 5px}h2{font-size:15px;margin:8px 0}header{border-bottom:2px solid #d1a900;padding-bottom:8px;margin-bottom:10px}header p{margin:3px 0}.drawing{height:105mm;border:1px solid #bbc2c7;background:#171c20;display:flex;align-items:center;justify-content:center}.drawing svg{width:100%;height:100%;max-height:105mm}.legend,.summary{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0}.legend span{display:flex;align-items:center;gap:5px}.legend i{width:9px;height:9px;border-radius:50%;display:inline-block}.summary{font-size:11px;background:#eef1f2;padding:8px}table{border-collapse:collapse;width:100%;font-size:9px}th,td{border:1px solid #9da7ad;padding:5px;text-align:left;vertical-align:top}th{background:#e8ecee}td:nth-child(1),td:nth-child(2),td:nth-child(3),td:nth-child(4){text-align:center}article{border-bottom:1px solid #bbb;padding:5px 0}.sign{margin-top:18px}.no-break{break-inside:avoid}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>${primeira}${tabelas}${complemento}<script>window.onload=()=>{document.title=${JSON.stringify(nome)};window.print()}<\/script></body></html>`);
  w.document.close();
}

export function telaCroqui() {
 return `
 <section class="croqui-page">
  <div class="croqui-top"><button class="bd-btn bd-muted" id="voltar-painel">← Painel principal</button><div><div class="bd-kicker">MÓDULO ÚNICO DE CROQUI</div><h1>Croqui de Perfuração</h1><p>Cadastro, representação 2D/3D e conferência da bancada.</p></div></div>
  <div class="bd-panel"><h2>1. Identificação da bancada e do croqui</h2><div class="bd-form-grid">
   <label>Unidade<input id="unidade" placeholder="Nome da unidade"></label><label>Local ou bancada<input id="bancada" placeholder="Ex.: Bancada 04"></label><label>Frente de serviço<input id="frente" placeholder="Identificação da frente"></label><label>Data<input id="data" type="date"></label>
   <label>Responsável<input id="responsavel"></label><label>Material rochoso<input id="material" placeholder="Ex.: Basalto"></label><label>Código do croqui<input id="codigo"></label><label>Responsável pela conferência<input id="conferente"></label>
   <label>Altura da bancada (m)<input id="altura-bancada" type="number" min="0" step=".1" value="12"></label><label>Profundidade prevista (m)<input id="profundidade" type="number" min="0" step=".1" value="10"></label><label>Afastamento (m)<input id="afastamento" type="number" min="0" step=".1" value="3"></label><label>Espaçamento (m)<input id="espacamento" type="number" min="0" step=".1" value="3"></label><div class="bd-wide"><div class="bd-row-head"><strong>Quantidade de furos por linha</strong><button type="button" class="bd-btn bd-muted" id="adicionar-linha">＋ Adicionar linha</button></div><div id="config-linhas" class="bd-row-config"></div><p class="bd-hint">Informe separadamente quantos furos existem em cada linha. Linhas podem ter quantidades diferentes.</p></div>
   <label class="bd-wide">Observações gerais<textarea id="observacoes" rows="2"></textarea></label>
  </div><div class="bd-actions"><button class="bd-btn" id="gerar-furos">Gerar/atualizar furos</button><button class="bd-btn bd-muted" id="salvar-local">Salvar rascunho neste aparelho</button><button class="bd-btn bd-muted" id="exportar-json">Exportar dados</button></div><p class="bd-hint">A geração cria uma representação inicial a partir das linhas e colunas informadas. Confira e ajuste a posição dos furos no desenho.</p></div>
  <div class="bd-stats"><div><small>Total de furos</small><strong id="total-furos">0</strong></div><div><small>Selecionados</small><strong id="total-selecionados">0</strong></div><div><small>Metros previstos</small><strong id="metros-previstos">0 m</strong></div><div><small>Metros executados</small><strong id="metros-executados">0 m</strong></div><div><small>Conferidos</small><strong id="furos-conferidos">0</strong></div><div><small>Pendentes</small><strong id="furos-pendentes">0</strong></div></div>
  <div class="bd-panel"><div class="bd-panel-head"><div><h2>2. Visualização da bancada</h2><p>Um único croqui com alternância entre vista superior 2D e modelo 3D.</p></div><div class="bd-tabs"><button class="bd-tab active" data-view="2d">2D</button><button class="bd-tab" data-view="3d">3D</button></div></div>
   <div id="vista-2d"><div class="bd-tools"><button class="bd-btn" data-mode="selecionar">Selecionar / mover</button><button class="bd-btn bd-muted" data-mode="adicionar">+ Adicionar furo</button><button class="bd-btn bd-muted" data-mode="desenhar">Desenho livre</button><button class="bd-btn bd-muted" data-mode="linha">Linha</button><button class="bd-btn bd-muted" data-mode="pan">Mover área</button><button class="bd-btn bd-muted" id="modo-pintura">Pintar tempos</button><button class="bd-btn bd-muted" id="zoom-menos">−</button><button class="bd-btn bd-muted" id="zoom-mais">+</button><button class="bd-btn bd-danger" id="excluir-furo">Excluir selecionado</button></div><div class="bd-canvas-wrap"><svg id="planta-furos" viewBox="0 0 800 460" role="img" aria-label="Croqui superior da perfuração"></svg></div><div class="bd-time-panel"><strong>Tempos de ligação · selecione uma cor e pinte os furos</strong><div id="legenda-tempos" class="bd-time-legend"></div></div><div class="bd-legend" id="legenda-categorias"></div><p class="bd-hint">Escolha um tempo e passe o dedo sobre os furos para colorir. Toque em um furo para conferir. No modo adicionar, toque no desenho. No modo desenho livre, arraste o dedo ou mouse.</p></div>
   <div id="vista-3d" hidden><div class="bd-canvas-wrap bd-3d-wrap"><svg id="modelo-3d" viewBox="0 0 600 390" role="img" aria-label="Modelo tridimensional esquemático da bancada"></svg></div><div class="bd-actions"><button class="bd-btn bd-muted" id="girar-esquerda">Girar à esquerda</button><button class="bd-btn bd-muted" id="girar-direita">Girar à direita</button><button class="bd-btn bd-muted" id="zoom3d-menos">− Aproximar</button><button class="bd-btn bd-muted" id="zoom3d-mais">＋ Afastar</button><button class="bd-btn bd-muted" id="resetar-3d">Vista inicial</button></div><p class="bd-hint">Modelo geométrico esquemático gerado com altura da bancada e distribuição dos furos cadastrados. Não substitui levantamento topográfico ou modelo geológico medido.</p></div>
  </div>
  <div class="bd-panel"><h2>3. Categorias e conferência</h2><p>Selecione um furo no desenho para abrir sua ficha individual, registrar profundidade executada, categoria, observações e status.</p><div class="bd-legend" id="legenda-categorias-2"></div><div id="editor-categorias" class="bd-category-editor"></div><div id="quantitativo-categorias" class="bd-category-counts"></div><button class="bd-btn bd-muted" id="imprimir">Gerar relatório A4 paisagem / salvar em PDF</button></div>
  <div class="bd-panel"><h2>4. Histórico de revisões</h2><p>As revisões registram data, responsável e alterações realizadas neste aparelho.</p><div id="historico-revisoes"></div></div>
  <div class="bd-disclaimer">Ferramenta de registro, documentação e conferência. A representação é esquemática e não substitui análise, validação ou aprovação por profissional legalmente habilitado.</div>
 </section>
 <div class="bd-modal" id="modal-furo" hidden><div class="bd-modal-card"><div class="bd-modal-head"><h2>Ficha individual do furo</h2><button class="bd-close" id="fechar-modal">×</button></div><label>Número do furo<input id="campo-furo" disabled></label><div class="bd-form-grid"><label>Profundidade prevista (m)<input id="campo-prevista" type="number" step=".1"></label><label>Profundidade executada (m)<input id="campo-executada" type="number" step=".1"></label><label>Categoria<select id="campo-categoria"><option value="normal">Normal</option><option value="conferido">Conferido</option><option value="pendente">Pendente</option><option value="especial">Atenção</option></select></label><label>Status<select id="campo-status"><option>Pendente</option><option>Conferido</option></select></label><label class="bd-wide">Observações individuais<textarea id="campo-observacao" rows="3"></textarea></label></div><p id="diferenca-furo" class="bd-hint">Diferença entre profundidades: —</p><div class="bd-actions"><button class="bd-btn" id="salvar-ficha">Salvar conferência</button><button class="bd-btn bd-muted" id="cancelar-ficha">Cancelar</button></div></div></div>
 `;
}

export function iniciarCroqui(voltar) {
 furos=[]; selecionado=null; modo="selecionar"; zoom=1; panX=0; panY=0; rotacao=0; tilt3d=0; zoom3d=1; desenho=[]; pintandoTempo=false; linhasConfiguradas=[8,8,8,8];
 document.getElementById("voltar-painel").onclick=voltar;
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-view]").forEach(x=>x.classList.toggle("active",x===b));document.getElementById("vista-2d").hidden=b.dataset.view!=="2d";document.getElementById("vista-3d").hidden=b.dataset.view!=="3d";});
 document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{modo=b.dataset.mode;document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x===b));});
 document.getElementById("gerar-furos").onclick=()=>{gerarPorLinha();salvarCroquiSilencioso();registrarRevisao("Malha de furos gerada/atualizada");}; 
 renderizarLinhas();renderizarTempos();renderizarEditorCategorias(); 
 document.getElementById("adicionar-linha").onclick=()=>{if(linhasConfiguradas.length>=30)return alert("Limite de 30 linhas por croqui.");linhasConfiguradas.push(8);renderizarLinhas();}; 
 document.getElementById("modo-pintura").onclick=()=>{pintandoTempo=!pintandoTempo;modo=pintandoTempo?"pintar":"selecionar";document.getElementById("modo-pintura").classList.toggle("active",pintandoTempo);};
 document.getElementById("zoom-mais").onclick=()=>{zoom=Math.min(2.5,zoom+.1);renderizar();};
 document.getElementById("zoom-menos").onclick=()=>{zoom=Math.max(.5,zoom-.1);renderizar();};
 document.getElementById("excluir-furo").onclick=()=>{if(!selecionado)return alert("Selecione um furo para excluir.");if(!confirm("Excluir o furo selecionado?"))return;const id=selecionado;furos=furos.filter(f=>f.id!==id);selecionado=null;registrarRevisao("Furo "+id+" excluído");salvarCroquiSilencioso();renderizar();};
 document.getElementById("girar-esquerda").onclick=()=>{rotacao-=15;renderizar3D();};
 document.getElementById("girar-direita").onclick=()=>{rotacao+=15;renderizar3D();};
 document.getElementById("zoom3d-mais").onclick=()=>{zoom3d=Math.min(1.7,zoom3d+.12);renderizar3D();};
 document.getElementById("zoom3d-menos").onclick=()=>{zoom3d=Math.max(.65,zoom3d-.12);renderizar3D();};
 document.getElementById("resetar-3d").onclick=()=>{rotacao=0;tilt3d=0;zoom3d=1;renderizar3D();};
 document.getElementById("fechar-modal").onclick=()=>document.getElementById("modal-furo").hidden=true;
 document.getElementById("cancelar-ficha").onclick=()=>document.getElementById("modal-furo").hidden=true;
 document.getElementById("salvar-ficha").onclick=salvarInspecao;
 document.getElementById("campo-executada").oninput=()=>{const f=furos.find(x=>x.id===selecionado);const v=Number(valor("campo-executada"));document.getElementById("diferenca-furo").textContent="Diferença entre profundidades: "+(valor("campo-executada")!==""?(v-Number(valor("campo-prevista"))).toFixed(2)+" m":"—");};
 document.getElementById("exportar-json").onclick=exportarDados;
 document.getElementById("salvar-local").onclick=()=>{salvarCroquiSilencioso();registrarRevisao("Croqui salvo manualmente");alert("Rascunho salvo neste aparelho.");};
 document.getElementById("imprimir").onclick=gerarRelatorioPDF;
 renderizarHistorico();
 document.getElementById("salvar-local").onclick=()=>{salvarCroquiSilencioso();registrarRevisao("Croqui salvo manualmente");alert("Croqui salvo neste aparelho e revisão registrada.");};
 const svg=document.getElementById("planta-furos");
 const palco3d=document.getElementById("modelo-3d");
 palco3d.onpointerdown=e=>{arrastando3d=true;ultimo3d={x:e.clientX,y:e.clientY};palco3d.setPointerCapture(e.pointerId);};
 palco3d.onpointermove=e=>{if(!arrastando3d||!ultimo3d)return;rotacao+=(e.clientX-ultimo3d.x)*.55;tilt3d=Math.max(-35,Math.min(35,tilt3d+(e.clientY-ultimo3d.y)*.35));ultimo3d={x:e.clientX,y:e.clientY};renderizar3D();};
 palco3d.onpointerup=palco3d.onpointercancel=()=>{arrastando3d=false;ultimo3d=null;};
 palco3d.onwheel=e=>{e.preventDefault();zoom3d=Math.max(.65,Math.min(1.7,zoom3d+(e.deltaY<0?.08:-.08)));renderizar3D();};
 const ponto=e=>{const r=svg.getBoundingClientRect();const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(svg.getScreenCTM().inverse());return {x:q.x,y:q.y};};
 svg.onpointerdown=e=>{const p=ponto(e);const alvo=e.target.closest("[data-hole]");if(modo==="pintar"&&alvo){pintarFuro(Number(alvo.dataset.hole));arrastando=true;svg.setPointerCapture(e.pointerId);return;}if(modo==="adicionar"){novoFuro(p.x,p.y);return;}if(modo==="pan"){arrastando=true;inicioArrasto={clientX:e.clientX,clientY:e.clientY};svg.setPointerCapture(e.pointerId);return;}if(modo==="desenhar"||modo==="linha"){arrastando=true;inicioArrasto=p;desenho=[p];svg.setPointerCapture(e.pointerId);return;}if(alvo){const id=Number(alvo.dataset.hole);selecionado=id;abrirInspecao(id);if(modo==="selecionar"){arrastando=true;inicioArrasto={...p, id};svg.setPointerCapture(e.pointerId);}}};
 svg.onpointermove=e=>{if(modo==="pintar"&&arrastando){const el=document.elementFromPoint(e.clientX,e.clientY)?.closest?.("[data-hole]");if(el)pintarFuro(Number(el.dataset.hole));return;}if(!arrastando)return;if(modo==="pan"&&inicioArrasto){const dx=e.clientX-inicioArrasto.clientX,dy=e.clientY-inicioArrasto.clientY;panX-=dx/Math.max(.1,zoom);panY-=dy/Math.max(.1,zoom);inicioArrasto={clientX:e.clientX,clientY:e.clientY};renderizar();return;}const p=ponto(e);if(modo==="desenhar"){desenho.push(p);renderizar();}else if(modo==="selecionar"&&inicioArrasto?.id){const f=furos.find(x=>x.id===inicioArrasto.id);if(f){f.x=p.x;f.y=p.y;renderizar();salvarCroquiSilencioso();}}else if(modo==="linha"){desenho=[inicioArrasto,p];renderizar();}};
 svg.onpointerup=()=>{if(modo==="desenhar"||modo==="linha"){if(desenho.length>1){salvarCroquiSilencioso();registrarRevisao(modo==="linha"?"Linha adicionada ao croqui":"Desenho livre atualizado");}}else if(modo==="selecionar"&&selecionado){salvarCroquiSilencioso();}arrastando=false;inicioArrasto=null;};
 const salvo=localStorage.getItem("blast-design-croqui");
 if(salvo){try{const d=JSON.parse(salvo);furos=d.furos||[];linhasConfiguradas=d.linhasConfiguradas||[8,8,8,8];if(d.categorias)Object.assign(CATEGORIAS,d.categorias);desenho=d.desenho||[];renderizarLinhas();Object.entries(d.campos||{}).forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.value=v;});}catch{}}
 renderizarHistorico();renderizarEditorCategorias();renderizar();
}
