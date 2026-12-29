import {projectArchived,projectSummary} from "./project-profile.js";

// Start a survey without requiring a previous project. Both routes use the
// same authoritative Projects records; never create a parallel project store.
export function mountVolumeProjectStart({host,getProjects,technician="",create,open}){
 const panel=document.createElement("section");panel.className="app-panel project-form-panel volume-project-start";
 panel.innerHTML=`<div class="app-section-heading"><div><h2>Novo projeto</h2><p>Cadastre o empreendimento para começar a medição. Apenas o nome é obrigatório.</p></div></div>
 <form id="volume-project-create" class="project-form">
  <div class="app-grid">
   <label class="app-field app-field-wide"><span>Nome do projeto *</span><input name="nome" required maxlength="160" placeholder="Ex.: Levantamento de estoque · Pedreira A"></label>
   <label class="app-field"><span>Cliente / contratante</span><input name="cliente" maxlength="160" placeholder="Opcional"></label>
   <label class="app-field"><span>Unidade / empreendimento</span><input name="unidade" maxlength="160" placeholder="Opcional"></label>
   <label class="app-field app-field-wide"><span>Responsável técnico</span><input name="responsavel" maxlength="160" placeholder="Opcional"></label>
  </div>
  <div class="app-actions"><button type="submit" id="volume-project-submit" class="app-btn">Criar projeto e iniciar levantamento</button></div>
  <p id="volume-project-feedback" class="app-feedback" role="status"></p>
 </form>
 <details id="volume-existing-projects" class="project-details" hidden>
  <summary>Já tem um projeto? Abrir existente</summary>
  <div class="project-form">
   <label class="app-field"><span>Projeto cadastrado</span><select id="volume-project-select"><option value="">Escolha um projeto</option></select></label>
   <div class="app-actions"><button type="button" id="volume-project-open" class="app-btn secondary" disabled>Abrir projeto selecionado</button></div>
  </div>
 </details>`;
 host.append(panel);
 const $=s=>panel.querySelector(s),form=$("#volume-project-create"),submit=$("#volume-project-submit"),select=$("#volume-project-select"),openButton=$("#volume-project-open"),feedback=$("#volume-project-feedback");
 form.elements.namedItem("responsavel").value=technician;
 const active=getProjects().filter(p=>p?._id&&!projectArchived(p)).sort((a,b)=>String(a.nome||"").localeCompare(String(b.nome||""),"pt-BR",{sensitivity:"base"}));
 if(active.length){
  $("#volume-existing-projects").hidden=false;
  for(const p of active){const summary=projectSummary(p);select.append(new Option([summary.name||"Projeto sem nome",summary.client,summary.unit,summary.code].filter(Boolean).join(" · "),p._id));}
 }
 let busy=false,dirty=false;
 const setBusy=value=>{busy=value;submit.disabled=value;select.disabled=value;openButton.disabled=value||!select.value;};
 form.addEventListener("input",()=>{dirty=true;});
 select.onchange=()=>{openButton.disabled=busy||!select.value;};
 openButton.onclick=()=>{
  if(busy||!select.value)return;
  if(dirty&&!confirm("Descartar os dados não salvos do novo projeto e abrir o projeto existente?"))return;
  try{open(select.value);}catch(e){feedback.textContent=e.message||"Não foi possível abrir o projeto.";}
 };
 form.onsubmit=async event=>{
  event.preventDefault();if(busy)return;setBusy(true);feedback.textContent="Criando projeto…";
  try{
   const fields=Object.fromEntries(new FormData(form));
   const record=await create(fields);
   if(!panel.isConnected)return;
   dirty=false;open(record._id);
  }catch(e){if(panel.isConnected)feedback.textContent=e.message||"Não foi possível criar o projeto.";}
  finally{if(panel.isConnected)setBusy(false);}
 };
}
