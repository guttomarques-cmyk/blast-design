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
let rotacao = 0;
let desenho = [];
let arrastando = false;
let inicioArrasto = null;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const valor = id => document.getElementById(id)?.value ?? "";
const numero = id => Number(valor(id)) || 0;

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
  const largura = 800, altura = 460;
  const espacamento = Math.max(28, Math.min(75, 800 / (Number(valor("colunas")) || 10)));
  const linhas = Math.max(1, Number(valor("linhas")) || 4);
  const colunas = Math.max(1, Number(valor("colunas")) || 8);
  if (!furos.length) {
    for (let l=0; l<linhas; l++) for (let c=0; c<colunas; c++) {
      furos.push({ id: furos.length+1, x: 100+c*espacamento, y: 100+l*espacamento, prevista: numero("profundidade") || 10, executada:"", categoria:"normal", observacao:"", status:"Pendente" });
    }
  }
  svg.innerHTML = `
    <defs><pattern id="grade" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#30383e" stroke-width="1"/></pattern></defs>
    <rect width="800" height="460" fill="#171c20"/><rect width="800" height="460" fill="url(#grade)"/>
    <path d="M30 35 L770 35 L770 425 L30 425 Z" fill="none" stroke="#68737b" stroke-dasharray="7 6" stroke-width="2"/>
    ${furos.map(f => `<g data-hole="${f.id}" style="cursor:pointer"><circle cx="${f.x}" cy="${f.y}" r="${f.id===selecionado?13:10}" fill="${CATEGORIAS[f.categoria]?.cor || "#f2c400"}" stroke="${f.id===selecionado?"#fff":"#111"}" stroke-width="${f.id===selecionado?3:2}"/><text x="${f.x}" y="${f.y-17}" fill="#f4f4f4" font-size="12" text-anchor="middle">${f.id}</text></g>`).join("")}
    ${desenho.length>1 ? `<polyline points="${desenho.map(p=>p.x+","+p.y).join(" ")}" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
  `;
  svg.setAttribute("viewBox", "0 0 800 460");
  svg.style.transform = `scale(${zoom})`;
  document.getElementById("total-furos").textContent = furos.length;
  document.getElementById("total-selecionados").textContent = selecionado ? 1 : 0;
  document.getElementById("metros-previstos").textContent = furos.reduce((s,f)=>s+(Number(f.prevista)||0),0).toFixed(1)+" m";
  document.getElementById("metros-executados").textContent = furos.reduce((s,f)=>s+(Number(f.executada)||0),0).toFixed(1)+" m";
  document.getElementById("furos-conferidos").textContent = furos.filter(f=>f.status==="Conferido").length;
  document.getElementById("furos-pendentes").textContent = furos.filter(f=>f.status!=="Conferido").length;
  document.getElementById("legenda-categorias").innerHTML = Object.entries(CATEGORIAS).map(([k,v])=>`<span><i style="background:${v.cor}"></i>${v.nome}: ${furos.filter(f=>f.categoria===k).length}</span>`).join("");
  renderizar3D();
}

function renderizar3D() {
  const svg = document.getElementById("modelo-3d");
  if (!svg) return;
  const h = Math.max(4, Number(valor("altura-bancada")) || 12);
  const largura = 520, profundidade = 190, altura = Math.min(180, h*9);
  const dx = Math.sin(rotacao*Math.PI/180)*65;
  svg.innerHTML = `
    <defs><linearGradient id="face" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a0a5a8"/><stop offset="1" stop-color="#555e64"/></linearGradient><linearGradient id="topo" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#c0c4c6"/><stop offset="1" stop-color="#737c82"/></linearGradient></defs>
    <polygon points="90,100 430,100 500,150 160,150" fill="url(#topo)" stroke="#d5dadd"/>
    <polygon points="160,150 500,150 500,${150+altura} 160,${150+altura}" fill="url(#face)" stroke="#d5dadd"/>
    <polygon points="90,100 160,150 160,${150+altura} 90,${100+altura}" fill="#626b71" stroke="#d5dadd"/>
    ${furos.slice(0,100).map(f=>{const x=110+(f.x/800)*330+dx; const y=112+(f.y/460)*28; return `<ellipse cx="${x}" cy="${y}" rx="4" ry="2.5" fill="#202428" stroke="#f2c400" stroke-width="1"/>`;}).join("")}
    <text x="90" y="70" fill="#f2c400" font-size="14">BANCADA — VISTA 3D ESQUEMÁTICA</text>
    <text x="510" y="${165+altura}" fill="#d6dadd" font-size="12" text-anchor="end">Altura: ${h} m</text>
  `;
  svg.style.transform = `perspective(900px) rotateY(${rotacao}deg)`;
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
  document.getElementById("modal-furo").hidden=false;
  renderizar();
}

function salvarInspecao() {
  const f=furos.find(x=>x.id===selecionado);
  if (!f) return;
  f.prevista=numero("campo-prevista"); f.executada=valor("campo-executada");
  f.categoria=valor("campo-categoria"); f.status=valor("campo-status"); f.observacao=valor("campo-observacao");
  document.getElementById("modal-furo").hidden=true; renderizar();
}

function exportarDados() {
  const dados={identificacao:Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","linhas","colunas","observacoes","conferente"].map(id=>[id,valor(id)])), furos};
  const blob=new Blob([JSON.stringify(dados,null,2)],{type:"application/json"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="croqui-blast-design.json"; a.click(); URL.revokeObjectURL(a.href);
}

export function telaCroqui() {
 return `
 <section class="croqui-page">
  <div class="croqui-top"><button class="bd-btn bd-muted" id="voltar-painel">← Painel principal</button><div><div class="bd-kicker">MÓDULO ÚNICO DE CROQUI</div><h1>Croqui de Perfuração</h1><p>Cadastro, representação 2D/3D e conferência da bancada.</p></div></div>
  <div class="bd-panel"><h2>1. Identificação da bancada e do croqui</h2><div class="bd-form-grid">
   <label>Unidade<input id="unidade" placeholder="Nome da unidade"></label><label>Local ou bancada<input id="bancada" placeholder="Ex.: Bancada 04"></label><label>Frente de serviço<input id="frente" placeholder="Identificação da frente"></label><label>Data<input id="data" type="date"></label>
   <label>Responsável<input id="responsavel"></label><label>Material rochoso<input id="material" placeholder="Ex.: Basalto"></label><label>Código do croqui<input id="codigo"></label><label>Responsável pela conferência<input id="conferente"></label>
   <label>Altura da bancada (m)<input id="altura-bancada" type="number" min="0" step=".1" value="12"></label><label>Profundidade prevista (m)<input id="profundidade" type="number" min="0" step=".1" value="10"></label><label>Afastamento (m)<input id="afastamento" type="number" min="0" step=".1" value="3"></label><label>Espaçamento (m)<input id="espacamento" type="number" min="0" step=".1" value="3"></label><label>Quantidade de linhas<input id="linhas" type="number" min="1" value="4"></label><label>Quantidade de colunas<input id="colunas" type="number" min="1" value="8"></label>
   <label class="bd-wide">Observações gerais<textarea id="observacoes" rows="2"></textarea></label>
  </div><div class="bd-actions"><button class="bd-btn" id="gerar-furos">Gerar/atualizar furos</button><button class="bd-btn bd-muted" id="salvar-local">Salvar rascunho neste aparelho</button><button class="bd-btn bd-muted" id="exportar-json">Exportar dados</button></div><p class="bd-hint">A geração cria uma representação inicial a partir das linhas e colunas informadas. Confira e ajuste a posição dos furos no desenho.</p></div>
  <div class="bd-stats"><div><small>Total de furos</small><strong id="total-furos">0</strong></div><div><small>Selecionados</small><strong id="total-selecionados">0</strong></div><div><small>Metros previstos</small><strong id="metros-previstos">0 m</strong></div><div><small>Metros executados</small><strong id="metros-executados">0 m</strong></div><div><small>Conferidos</small><strong id="furos-conferidos">0</strong></div><div><small>Pendentes</small><strong id="furos-pendentes">0</strong></div></div>
  <div class="bd-panel"><div class="bd-panel-head"><div><h2>2. Visualização da bancada</h2><p>Um único croqui com alternância entre vista superior 2D e modelo 3D.</p></div><div class="bd-tabs"><button class="bd-tab active" data-view="2d">2D</button><button class="bd-tab" data-view="3d">3D</button></div></div>
   <div id="vista-2d"><div class="bd-tools"><button class="bd-btn" data-mode="selecionar">Selecionar / mover</button><button class="bd-btn bd-muted" data-mode="adicionar">+ Adicionar furo</button><button class="bd-btn bd-muted" data-mode="desenhar">Desenho livre</button><button class="bd-btn bd-muted" data-mode="linha">Linha</button><button class="bd-btn bd-muted" id="zoom-menos">−</button><button class="bd-btn bd-muted" id="zoom-mais">+</button><button class="bd-btn bd-danger" id="excluir-furo">Excluir selecionado</button></div><div class="bd-canvas-wrap"><svg id="planta-furos" viewBox="0 0 800 460" role="img" aria-label="Croqui superior da perfuração"></svg></div><div class="bd-legend" id="legenda-categorias"></div><p class="bd-hint">Toque em um furo para conferir. No modo adicionar, toque no desenho. No modo desenho livre, arraste o dedo ou mouse.</p></div>
   <div id="vista-3d" hidden><div class="bd-canvas-wrap bd-3d-wrap"><svg id="modelo-3d" viewBox="0 0 600 390" role="img" aria-label="Modelo tridimensional esquemático da bancada"></svg></div><div class="bd-actions"><button class="bd-btn bd-muted" id="girar-esquerda">Girar à esquerda</button><button class="bd-btn bd-muted" id="girar-direita">Girar à direita</button><button class="bd-btn bd-muted" id="resetar-3d">Vista inicial</button></div><p class="bd-hint">Modelo geométrico esquemático gerado com altura da bancada e distribuição dos furos cadastrados. Não substitui levantamento topográfico ou modelo geológico medido.</p></div>
  </div>
  <div class="bd-panel"><h2>3. Categorias e conferência</h2><p>Selecione um furo no desenho para abrir sua ficha individual, registrar profundidade executada, categoria, observações e status.</p><div class="bd-legend" id="legenda-categorias-2"></div><button class="bd-btn bd-muted" id="imprimir">Imprimir / salvar em PDF</button></div>
  <div class="bd-disclaimer">Ferramenta de registro, documentação e conferência. A representação é esquemática e não substitui análise, validação ou aprovação por profissional legalmente habilitado.</div>
 </section>
 <div class="bd-modal" id="modal-furo" hidden><div class="bd-modal-card"><div class="bd-modal-head"><h2>Ficha individual do furo</h2><button class="bd-close" id="fechar-modal">×</button></div><label>Número do furo<input id="campo-furo" disabled></label><div class="bd-form-grid"><label>Profundidade prevista (m)<input id="campo-prevista" type="number" step=".1"></label><label>Profundidade executada (m)<input id="campo-executada" type="number" step=".1"></label><label>Categoria<select id="campo-categoria"><option value="normal">Normal</option><option value="conferido">Conferido</option><option value="pendente">Pendente</option><option value="especial">Atenção</option></select></label><label>Status<select id="campo-status"><option>Pendente</option><option>Conferido</option></select></label><label class="bd-wide">Observações<textarea id="campo-observacao" rows="3"></textarea></label></div><p id="diferenca-furo" class="bd-hint">Diferença entre profundidades: —</p><div class="bd-actions"><button class="bd-btn" id="salvar-ficha">Salvar conferência</button><button class="bd-btn bd-muted" id="cancelar-ficha">Cancelar</button></div></div></div>
 `;
}

export function iniciarCroqui(voltar) {
 furos=[]; selecionado=null; modo="selecionar"; zoom=1; rotacao=0; desenho=[];
 document.getElementById("voltar-painel").onclick=voltar;
 document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-view]").forEach(x=>x.classList.toggle("active",x===b));document.getElementById("vista-2d").hidden=b.dataset.view!=="2d";document.getElementById("vista-3d").hidden=b.dataset.view!=="3d";});
 document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{modo=b.dataset.mode;document.querySelectorAll("[data-mode]").forEach(x=>x.classList.toggle("active",x===b));});
 document.getElementById("gerar-furos").onclick=()=>{furos=[];renderizar();};
 document.getElementById("zoom-mais").onclick=()=>{zoom=Math.min(1.8,zoom+.1);renderizar();};
 document.getElementById("zoom-menos").onclick=()=>{zoom=Math.max(.6,zoom-.1);renderizar();};
 document.getElementById("excluir-furo").onclick=()=>{furos=furos.filter(f=>f.id!==selecionado);selecionado=null;renderizar();};
 document.getElementById("girar-esquerda").onclick=()=>{rotacao-=15;renderizar3D();};
 document.getElementById("girar-direita").onclick=()=>{rotacao+=15;renderizar3D();};
 document.getElementById("resetar-3d").onclick=()=>{rotacao=0;renderizar3D();};
 document.getElementById("fechar-modal").onclick=()=>document.getElementById("modal-furo").hidden=true;
 document.getElementById("cancelar-ficha").onclick=()=>document.getElementById("modal-furo").hidden=true;
 document.getElementById("salvar-ficha").onclick=salvarInspecao;
 document.getElementById("campo-executada").oninput=()=>{const f=furos.find(x=>x.id===selecionado);const v=Number(valor("campo-executada"));document.getElementById("diferenca-furo").textContent="Diferença entre profundidades: "+(valor("campo-executada")!==""?(v-Number(valor("campo-prevista"))).toFixed(2)+" m":"—");};
 document.getElementById("exportar-json").onclick=exportarDados;
 document.getElementById("salvar-local").onclick=()=>{localStorage.setItem("blast-design-croqui",JSON.stringify({furos,campos:Object.fromEntries(["unidade","bancada","frente","data","responsavel","material","codigo","altura-bancada","profundidade","afastamento","espacamento","linhas","colunas","observacoes","conferente"].map(id=>[id,valor(id)]))}));alert("Rascunho salvo neste aparelho.");};
 document.getElementById("imprimir").onclick=()=>window.print();
 const svg=document.getElementById("planta-furos");
 const ponto=e=>{const r=svg.getBoundingClientRect();return {x:Math.max(30,Math.min(770,(e.clientX-r.left)/r.width*800)),y:Math.max(35,Math.min(425,(e.clientY-r.top)/r.height*460))};};
 svg.onpointerdown=e=>{const p=ponto(e);const alvo=e.target.closest("[data-hole]");if(modo==="adicionar"){novoFuro(p.x,p.y);return;}if(modo==="desenhar"||modo==="linha"){arrastando=true;inicioArrasto=p;desenho=[p];svg.setPointerCapture(e.pointerId);return;}if(alvo){const id=Number(alvo.dataset.hole);selecionado=id;abrirInspecao(id);if(modo==="selecionar"){arrastando=true;inicioArrasto={...p, id};svg.setPointerCapture(e.pointerId);}}};
 svg.onpointermove=e=>{if(!arrastando)return;const p=ponto(e);if(modo==="desenhar"){desenho.push(p);renderizar();}else if(modo==="selecionar"&&inicioArrasto?.id){const f=furos.find(x=>x.id===inicioArrasto.id);if(f){f.x=p.x;f.y=p.y;renderizar();}}else if(modo==="linha"){desenho=[inicioArrasto,p];renderizar();}};
 svg.onpointerup=()=>{if(modo==="desenhar"||modo==="linha"){desenho=[];}arrastando=false;inicioArrasto=null;};
 const salvo=localStorage.getItem("blast-design-croqui");
 if(salvo){try{const d=JSON.parse(salvo);furos=d.furos||[];Object.entries(d.campos||{}).forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.value=v;});}catch{}}
 renderizar();
}
