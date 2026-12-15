import { telaCroqui, iniciarCroqui } from "./croqui.js";
import { abrirPortal } from "./portal.js";

const app = document.getElementById("app");
const painel = document.getElementById("painel-original");
const CAMPOS = {
  "Projetos": [["nome","Nome do projeto"],["cliente","Cliente"],["unidade","Unidade/pedreira"],["responsavel","Responsável técnico"],["data","Data","date"],["descricao","Descrição","textarea"],["fotos","Fotos e anexos","photos"]],
  "Bancadas": [["codigo","Código da bancada"],["projeto","Projeto relacionado"],["altura","Altura (m)","number"],["material","Material rochoso"],["frente","Identificação da frente"],["observacoes","Observações","textarea"],["fotos","Fotos da bancada","photos"]],
  "Perfuração": [["bancada","Bancada"],["data","Data","date"],["equipamento","Equipamento/perfuratriz"],["diametro","Diâmetro (pol.)"],["profundidade","Profundidade (m)","number"],["quantidade","Quantidade de furos","number"],["responsavel","Responsável"],["observacoes","Observações","textarea"],["fotos","Fotos da perfuração","photos"]],
  "Carregamento": [["bancada","Bancada"],["data","Data","date"],["responsavel","Responsável"],["produto","Produto/material"],["quantidade","Quantidade de furos","number"],["observacoes","Registro técnico / observações","textarea"],["fotos","Fotos do carregamento","photos"]],
  "Equipe": [["nome","Nome do colaborador"],["funcao","Função"],["contato","Contato"],["permissao","Perfil/permissão"]],
  "Projeto Visual 2D e 3D": [["bancada","Bancada relacionada"],["altura","Altura da bancada (m)","number"],["largura","Largura da frente (m)","number"],["comprimento","Comprimento (m)","number"],["observacoes","Características e observações","textarea"],["fotos","Fotos e referências visuais","photos"]],
  "Configurações": [["empresa","Empresa/unidade padrão"],["responsavel","Responsável padrão"],["unidade","Unidade de medida"],["observacoes","Observações","textarea"]]
};

const DESCRICOES_MODULO = {
 "Projetos":"Identificação do empreendimento, cliente e responsabilidade técnica.",
 "Bancadas":"Caracterização da frente de lavra e das condições da bancada.",
 "Perfuração":"Registro da execução e dos parâmetros de perfuração.",
 "Carregamento":"Registro operacional vinculado à bancada e à equipe responsável.",
 "Equipe":"Cadastro e organização dos profissionais envolvidos.",
 "Projeto Visual 2D e 3D":"Dimensões e referências para representação visual da bancada.",
 "Configurações":"Preferências gerais e identificação da unidade de trabalho."
};
const GRUPOS_FORMULARIO = {
 "Projetos":[
  {titulo:"Identificação do projeto",ajuda:"Dados principais do empreendimento.",ids:["nome","cliente","unidade"]},
  {titulo:"Responsabilidade e planejamento",ajuda:"Responsável técnico e data de referência.",ids:["responsavel","data"]},
  {titulo:"Descrição e anexos",ajuda:"Contexto e referências visuais, quando necessário.",ids:["descricao","fotos"]}
 ],
 "Bancadas":[
  {titulo:"Identificação da bancada",ajuda:"Projeto relacionado e identificação da frente.",ids:["codigo","projeto","frente"]},
  {titulo:"Características geológicas e geométricas",ajuda:"Altura e material rochoso informado.",ids:["altura","material"]},
  {titulo:"Observações e referências",ajuda:"Notas e fotos de campo, se disponíveis.",ids:["observacoes","fotos"]}
 ],
 "Perfuração":[
  {titulo:"Identificação da operação",ajuda:"Bancada, data, equipamento e responsável.",ids:["bancada","data","equipamento","responsavel"]},
  {titulo:"Parâmetros registrados",ajuda:"Dados medidos ou registrados em campo.",ids:["diametro","profundidade","quantidade"]},
  {titulo:"Observações e anexos",ajuda:"Notas e registros fotográficos da execução.",ids:["observacoes","fotos"]}
 ],
 "Carregamento":[
  {titulo:"Identificação da operação",ajuda:"Bancada, data e responsável pelo registro.",ids:["bancada","data","responsavel"]},
  {titulo:"Dados do registro",ajuda:"Produto/material e quantidade informada.",ids:["produto","quantidade"]},
  {titulo:"Observações e anexos",ajuda:"Documentação complementar do acompanhamento.",ids:["observacoes","fotos"]}
 ],
 "Equipe":[{titulo:"Dados do colaborador",ajuda:"Identificação, função e contato profissional.",ids:["nome","funcao","contato","permissao"]}],
 "Projeto Visual 2D e 3D":[
  {titulo:"Referência da bancada",ajuda:"Bancada relacionada à representação.",ids:["bancada"]},
  {titulo:"Dimensões de referência",ajuda:"Dimensões disponíveis para a visualização.",ids:["altura","largura","comprimento"]},
  {titulo:"Características e referências visuais",ajuda:"Particularidades e imagens de referência.",ids:["observacoes","fotos"]}
 ],
 "Configurações":[{titulo:"Preferências gerais",ajuda:"Dados padrão do ambiente de trabalho.",ids:["empresa","responsavel","unidade","observacoes"]}]
};
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const key = name => "blast-design-registros-"+name;
let projetoAtivoId=null;
function registrosDoProjeto(name){const p=ler("Projetos").find(x=>x._id===projetoAtivoId);if(!p)return ler(name);return ler(name).filter(x=>x._projectId===p._id||(name==="Bancadas"&&x.projeto===p.nome));}
function atualizarDashboard(){
 const valores={"metric-projetos":"Projetos","metric-bancadas":"Bancadas","metric-furos":"Perfuração","metric-relatorios":"Carregamento"};
 Object.entries(valores).forEach(([id,nome])=>{const el=document.getElementById(id);if(el)el.textContent=ler(nome).length;});
}
function marcarNavegacao(name){
 document.querySelectorAll(".bd-nav [data-module],.bd-nav [data-home]").forEach(b=>b.classList.toggle("active",name?(b.dataset.module===name):b.hasAttribute("data-home")));
 const crumb=document.getElementById("breadcrumb-current");if(crumb)crumb.textContent=name||"Dashboard";
}
function mostrarPainel(){app.innerHTML="";painel.hidden=false;marcarNavegacao(null);atualizarDashboard();window.scrollTo(0,0);}
function voltar(){if(projetoAtivoId){abrirAreaProjeto(projetoAtivoId);return;}if(location.hash.startsWith("#modulo=")){history.back();}else{mostrarPainel();}}
function campo([id,label,type="text"]){
 if(type==="photos")return `<label class="app-field app-field-upload"><span>${label}</span><input name="fotos" type="file" accept="image/*" multiple><small>Até 4 fotos por cadastro. As imagens são reduzidas antes de serem armazenadas.</small></label>`;
 if(type==="textarea")return `<label class="app-field app-field-wide"><span>${label}</span><textarea name="${id}" rows="3" placeholder="Escreva aqui..."></textarea></label>`;
 const step=type==="number"?' step="any" inputmode="decimal"':"";
 return `<label class="app-field"><span>${label}</span><input name="${id}" type="${type}"${step}></label>`;
}
function renderCampos(name,fields){
 const grupos=GRUPOS_FORMULARIO[name]||[{titulo:"Dados do registro",ajuda:"Preencha as informações disponíveis.",ids:fields.map(([id])=>id)}];
 return grupos.map((grupo,index)=>{
  const itens=fields.filter(([id])=>grupo.ids.includes(id));
  if(!itens.length)return "";
  return `<section class="app-form-section"><div class="app-form-section-head"><span>ETAPA ${String(index+1).padStart(2,"0")}</span><div><h3>${esc(grupo.titulo)}</h3><p>${esc(grupo.ajuda)}</p></div></div><div class="app-grid">${itens.map(campo).join("")}</div></section>`;
 }).join("");
}
function ler(name){
 try{
  const items=JSON.parse(localStorage.getItem(key(name))||"[]");
  let changed=false;items.forEach(p=>{if(!p._id){p._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);changed=true;}});if(changed)localStorage.setItem(key(name),JSON.stringify(items));
  return items;
 }catch{return []}
}
function renderLista(name,items){
 const target=document.getElementById("registros");if(!target)return;
 target.innerHTML=items.length?`<div class="app-table-wrap"><table class="app-table app-record-table" aria-label="Registros de ${esc(name)}"><thead><tr><th>Registro</th><th>Resumo</th><th>Ação</th></tr></thead><tbody>${items.map((x,i)=>{const fields=Object.entries(x).filter(([k])=>k!=="_id"&&k!=="_projectId");return `<tr ${name==="Projetos"?`data-open-project="${esc(x._id)}" class="bd-project-row"`:""}><td data-label="Registro"><span class="app-record-index">${String(i+1).padStart(2,"0")}</span></td><td data-label="Resumo"><strong>${esc(fields.slice(0,3).map(([k,v])=>typeof v==="object"?"":v).filter(Boolean).join(" • ")||"Registro sem resumo")}</strong></td><td data-label="Ação"><button class="app-btn secondary" data-delete="${esc(x._id||i)}">Excluir</button></td></tr>`}).join("")}</tbody></table></div>`:`<div class="app-empty"><strong>Nenhum registro cadastrado</strong><span>Os itens adicionados neste módulo aparecerão aqui.</span></div>`;
 if(name==="Projetos")target.querySelectorAll("[data-open-project]").forEach(row=>{row.style.cursor="pointer";row.title="Clique para abrir este projeto";row.onclick=e=>{if(e.target.closest("button"))return;abrirAreaProjeto(row.dataset.openProject);};});
 target.querySelectorAll("[data-delete]").forEach(b=>{b.onclick=()=>{const data=ler(name);const idx=data.findIndex(x=>x._id===b.dataset.delete);if(idx>=0)data.splice(idx,1);localStorage.setItem(key(name),JSON.stringify(data));renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):data);atualizarDashboard();};});
}
function abrirAreaProjeto(id,atualizarHistorico=true){
 const p=ler("Projetos").find(x=>x._id===id);if(!p){alert("Projeto não encontrado.");return;}
 projetoAtivoId=id;
 if(atualizarHistorico)history.pushState({projeto:id},"","#projeto="+encodeURIComponent(id));
 painel.hidden=true;marcarNavegacao(null);
 const modulos=[["Bancadas","▤"],["Perfuração","⌁"],["Carregamento","◈"],["Croqui de Perfuração","▧"],["Projeto Visual 2D e 3D","◇"],["Equipe","♙"],["Relatórios","▥"]];
 app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">AMBIENTE DO PROJETO</span><h1>${esc(p.nome||"Projeto sem nome")}</h1><p>${esc(p.cliente||"Cliente não informado")} · ${esc(p.unidade||"Unidade não informada")}</p></div><button class="app-btn secondary" id="voltar-projetos">← Meus Projetos</button></div><div class="app-panel app-project-summary"><div><span class="app-meta-label">RESPONSÁVEL TÉCNICO</span><strong>${esc(p.responsavel||"Não informado")}</strong></div><div><span class="app-meta-label">DATA DE REFERÊNCIA</span><strong>${esc(p.data||"Não informada")}</strong></div><div class="app-project-description">${esc(p.descricao||"Sem descrição adicional.")}</div></div><div class="app-section-heading"><div><span class="app-eyebrow">GESTÃO OPERACIONAL</span><h2>Módulos do projeto</h2><p>Acesse os registros vinculados a este empreendimento.</p></div></div><div class="app-panel"><div class="bd-workspace-modules">${modulos.map(([n,ic])=>`<button class="app-btn secondary" data-workspace-module="${esc(n)}"><span class="app-module-symbol">${ic}</span><span>${esc(n)}</span><span class="app-module-arrow">›</span></button>`).join("")}</div></div></section>`;
 document.getElementById("voltar-projetos").onclick=()=>abrirModulo("Projetos");
 app.querySelectorAll("[data-workspace-module]").forEach(b=>b.onclick=()=>abrirModulo(b.dataset.workspaceModule));window.scrollTo(0,0);
}
function abrirModulo(name, atualizarHistorico=true){
 if(name==="Projetos")projetoAtivoId=null;
 if(atualizarHistorico){history.pushState({modulo:name},"","#modulo="+encodeURIComponent(name));} 
  marcarNavegacao(name);
 if(name==="Croqui de Perfuração"){painel.hidden=true;app.innerHTML=telaCroqui();iniciarCroqui(voltar,projetoAtivoId);window.scrollTo(0,0);return;}
 if(name==="Relatórios"){
  painel.hidden=true;
  const names=projetoAtivoId?Object.keys(CAMPOS).filter(n=>!["Projetos","Configurações"].includes(n)):Object.keys(CAMPOS);
  app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">DOCUMENTAÇÃO TÉCNICA</span><h1>Relatórios</h1><p>Visão consolidada dos registros disponíveis neste aparelho.</p></div><button class="app-btn secondary" id="back">${projetoAtivoId?"← Voltar ao projeto":"← Painel principal"}</button></div><div class="app-report-grid">${names.map(n=>{const total=projetoAtivoId?registrosDoProjeto(n).length:ler(n).length;return `<article class="app-report-card"><span>${esc(n)}</span><strong>${String(total).padStart(2,"0")}</strong><small>${total===1?"registro":"registros"} disponíveis</small></article>`;}).join("")}</div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">SAÍDA DE DADOS</span><h2>Exportação e impressão</h2><p>Gere uma cópia dos dados registrados ou prepare a impressão.</p></div></div><div class="app-actions"><button class="app-btn" id="print">Imprimir / salvar PDF</button><button class="app-btn secondary" id="export">Exportar backup completo (JSON)</button></div></div></section>`;
  document.getElementById("back").onclick=voltar;
  document.getElementById("print").onclick=()=>window.print();
  document.getElementById("export").onclick=()=>{const all=Object.fromEntries(names.map(n=>[n,projetoAtivoId?registrosDoProjeto(n):ler(n)]));const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(all,null,2)],{type:"application/json"}));a.download="backup-blast-design.json";a.click();URL.revokeObjectURL(a.href);};
  window.scrollTo(0,0);return;
 }
 const fields=CAMPOS[name]||[];painel.hidden=true;const projetoAtual=projetoAtivoId?ler("Projetos").find(p=>p._id===projetoAtivoId):null;
 app.innerHTML=`<section class="app-page"><div class="app-page-head"><div><span class="app-eyebrow">MÓDULO OPERACIONAL</span><h1>${esc(name)}</h1><p>${esc(DESCRICOES_MODULO[name]||"Cadastro e acompanhamento técnico.")}${projetoAtivoId&&projetoAtual?` · Projeto: <strong>${esc(projetoAtual.nome)}</strong>`:""}</p></div><button class="app-btn secondary" id="back">${projetoAtivoId?"← Voltar ao projeto":"← Painel principal"}</button></div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">CADASTRO</span><h2>Novo registro</h2><p>Preencha as etapas abaixo. Os campos existentes foram preservados.</p></div></div><form id="form-registro">${renderCampos(name,fields)}<div class="app-actions"><button class="app-btn" type="submit">Salvar registro</button><button class="app-btn secondary" type="reset">Limpar campos</button></div><div id="registro-feedback" class="app-feedback" role="status" aria-live="polite"></div></form></div><div class="app-panel"><div class="app-section-heading"><div><span class="app-eyebrow">HISTÓRICO</span><h2>Registros cadastrados</h2><p>Consulte os itens já registrados neste módulo.</p></div></div><div id="registros"></div></div></section>`;
 document.getElementById("back").onclick=voltar;if(projetoAtual&&name==="Bancadas"){const campoProjeto=document.querySelector('#form-registro [name="projeto"]');if(campoProjeto){campoProjeto.value=projetoAtual.nome||"";campoProjeto.readOnly=true;}}document.getElementById("form-registro").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form).entries());delete data.fotos;data._id=(name==="Projetos"?"proj-":"reg-")+Date.now()+"-"+Math.random().toString(36).slice(2);if(name!=="Projetos"&&projetoAtivoId)data._projectId=projetoAtivoId;const arquivos=Array.from(form.querySelector('input[name="fotos"]')?.files||[]).slice(0,4);try{data.fotos=await Promise.all(arquivos.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>{const img=new Image();img.onerror=reject;img.onload=()=>{const ratio=Math.min(1,1300/img.width,1000/img.height),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);resolve({nome:file.name,data:canvas.toDataURL("image/jpeg",.7)});};img.src=reader.result;};reader.readAsDataURL(file);})));if(!Object.values(data).some(v=>String(v??"").trim())&&!data.fotos.length){alert("Preencha pelo menos um campo.");return;}const items=ler(name);items.push(data);localStorage.setItem(key(name),JSON.stringify(items));form.reset();const feedback=document.getElementById("registro-feedback");if(feedback)feedback.textContent="Registro salvo com sucesso.";renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):items);atualizarDashboard();}catch(err){alert("Não foi possível salvar as fotos. Tente anexar menos imagens ou reduzir o tamanho dos arquivos.");}};renderLista(name,projetoAtivoId&&name!=="Projetos"?registrosDoProjeto(name):ler(name));atualizarDashboard();window.scrollTo(0,0);
}
if(!app||!painel){console.error("BLAST DESIGN: estrutura principal não encontrada.");}
else{
 document.querySelectorAll("[data-home]").forEach(btn=>btn.onclick=()=>{history.pushState({},"",location.pathname);mostrarPainel();});
 document.addEventListener("click",event=>{
  const projectsBtn=event.target.closest("#open-projects");
  if(!projectsBtn)return;
  event.preventDefault();
  event.stopPropagation();
  abrirModulo("Projetos");
 },true);
 const portalBtn=document.getElementById("open-client-portal");
 const abrirPortalTela=()=>{history.pushState({portal:true},"","#portal");painel.hidden=true;abrirPortal(app);window.scrollTo(0,0);};
 if(portalBtn)portalBtn.onclick=abrirPortalTela; 
  document.querySelectorAll("[data-module]").forEach(card=>{
  card.setAttribute("role","button");card.setAttribute("tabindex","0");
  card.onclick=()=>{projetoAtivoId=null;abrirModulo(card.dataset.module);};
  card.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();abrirModulo(card.dataset.module);}};
 });
 window.addEventListener("popstate",()=>{
  const modulo=new URLSearchParams(location.hash.replace(/^#/,"")).get("modulo");
  if(location.hash==="#portal"){painel.hidden=true;abrirPortal(app);}
  else if(location.hash.startsWith("#projeto=")) abrirAreaProjeto(decodeURIComponent(location.hash.slice(9)),false);
  else if(modulo && (CAMPOS[modulo] || modulo==="Croqui de Perfuração" || modulo==="Relatórios")) abrirModulo(modulo,false);
  else {projetoAtivoId=null;mostrarPainel();}
 });
 const moduloInicial=new URLSearchParams(location.hash.replace(/^#/,"")).get("modulo");
 if(location.hash==="#portal"){painel.hidden=true;abrirPortal(app);}
 else if(location.hash.startsWith("#projeto=")) abrirAreaProjeto(decodeURIComponent(location.hash.slice(9)));
 else if(moduloInicial && (CAMPOS[moduloInicial] || moduloInicial==="Croqui de Perfuração" || moduloInicial==="Relatórios")) abrirModulo(moduloInicial,false);
}