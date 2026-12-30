import {PROJECT_FIELDS,PROJECT_STATUS,PROJECT_TYPES,BRAZIL_STATES,projectCompleteness,projectSummary,projectDate,projectArchived,filterProjects,portfolioStats,projectRecord} from "./project-profile.js";
import {bindPhotoPicker,appendPhotoAttachments} from "./photo-attachments.js";
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(label,fn,primary=false)=>{const b=el("button",label,"app-btn"+(primary?"":" secondary"));b.type="button";b.onclick=fn;return b;};
const opt=(select,value,label=value)=>{const o=el("option",label);o.value=value;select.append(o);};
const field=(label,input,wide=false)=>{const wrap=el("label",undefined,"app-field"+(wide?" app-field-wide":""));wrap.append(el("span",label),input);return wrap;};
const grid=()=>el("div",undefined,"app-grid");
function head(title,subtitle){const section=el("div",undefined,"app-section-heading"),body=el("div");body.append(el("h2",title));if(subtitle)body.append(el("p",subtitle));section.append(body);return section;}
function metrics(items){const bar=el("div",undefined,"project-metrics");for(const [label,value] of items){const item=el("div",undefined,"project-tile");item.append(el("small",label),el("strong",String(value)));bar.append(item);}return bar;}
const labelOf=key=>PROJECT_FIELDS.find(f=>f[0]===key)?.[1]||key;
function createControl(key,record,defaultValue=""){
 const options=key==="situacaoProjeto"?PROJECT_STATUS:key==="tipoProjeto"?{"":"Selecione se aplicável",...Object.fromEntries(PROJECT_TYPES.map(t=>[t,t]))}:key==="uf"?{"":"Selecione",...Object.fromEntries(BRAZIL_STATES.map(t=>[t,t]))}:null;
 const c=el(options?"select":["descricao","observacoesProjeto"].includes(key)?"textarea":"input");
 c.name=key;if(options){for(const [v,l] of Object.entries(options))opt(c,v,l);}else if(c.tagName==="TEXTAREA"){c.rows=4;c.maxLength=PROJECT_FIELDS.find(f=>f[0]===key)[2];}else{c.type=["data","inicioPrevisto","fimPrevisto"].includes(key)?"date":"text";c.maxLength=PROJECT_FIELDS.find(f=>f[0]===key)[2];}
 const value=record?.[key]??defaultValue;
 // Legacy free text in a known option is displayed without dropping it.
 if(options&&value&&!Object.hasOwn(options,value))opt(c,value,"Registro anterior: "+value);
 c.value=value;c.required=key==="nome";return c;
}
function valuesOf(controls){return Object.fromEntries(Object.entries(controls).map(([key,c])=>[key,c.value]));}
function addDatalist(form,control,key,projects){
 const values=[...new Set(projects.map(p=>p[key]).filter(x=>typeof x==="string"&&x.trim()))].sort((a,b)=>a.localeCompare(b,"pt-BR")).slice(0,300);
 if(!values.length)return;
 const list=el("datalist");list.id="project-suggestions-"+key;for(const v of values)opt(list,v);control.setAttribute("list",list.id);form.append(list);
}
export function mountProjectForm({host,record=null,projects=[],profiles=[],technician="",officialTitle=null,canWrite=true,makeId,save,onSaved=()=>{},onDirty=()=>{},onCancel=null,externalBusy=()=>false,legacyBenches=()=>[],getProjects=()=>projects,formId="form-registro",submitLabel=null}){
 const panel=el("section",undefined,"app-panel project-form-panel");host.append(panel);
 panel.append(head(record?"Editar ficha do projeto":officialTitle!==null?"Completar ficha do projeto":"Novo projeto",record?"A identificação e os vínculos existentes são preservados.":"Informe o nome para começar. Os demais dados podem ser preenchidos depois."));
 if(record?.codigoProjeto)panel.append(el("p",record.codigoProjeto+" · Revisão "+(record.revisaoProjeto||1),"project-reference"));
 const form=el("form",undefined,"project-form");form.id=formId;panel.append(form);
 const controls={};let dirty=false,saving=false,id=record?._id||null,profile=undefined;
 const mark=()=>{if(!dirty){dirty=true;onDirty(true);}refresh();};
 const info=grid();
 for(const key of ["nome","cliente","unidade","responsavel"]){
  let fallback=key==="nome"?officialTitle||"":key==="responsavel"?technician:"";
  const c=createControl(key,record,fallback);if(key==="nome"&&officialTitle!==null){c.value=officialTitle;c.readOnly=true;}controls[key]=c;info.append(field(labelOf(key)+(key==="nome"?" *":""),c,key==="nome"));
 }
 form.append(info);
 for(const key of ["cliente","unidade","responsavel"])addDatalist(form,controls[key],key,projects);
 const completeness=el("div",undefined,"project-completeness");completeness.setAttribute("role","status");form.append(completeness);
 const advanced=el("details",undefined,"project-details");advanced.open=Boolean(record);advanced.append(el("summary","Dados complementares · localização, situação e planejamento"));
 const other=grid();for(const key of ["tipoProjeto","situacaoProjeto","municipio","uf","referenciaContrato","data","inicioPrevisto","fimPrevisto","descricao","observacoesProjeto"]){
  const c=createControl(key,record,key==="data"?projectDate():"");controls[key]=c;other.append(field(labelOf(key),c,["descricao","observacoesProjeto","referenciaContrato"].includes(key)));
 }
 advanced.append(other);form.append(advanced);
 if(officialTitle===null&&!record){
  const library=el("section",undefined,"app-form-section project-library");
  const header=el("div",undefined,"app-form-section-head"),wrap=el("div");
  header.append(el("span","BIBLIOTECA TÉCNICA"));wrap.append(el("h3","Usar perfil existente"));header.append(wrap);library.append(header);
  const source=el("select");source.name="perfilBibliotecaProjeto";opt(source,"","Sem perfil vinculado");
  for(const p of profiles)opt(source,String(p.id),[p.name,p.category,"rev. "+(Number(p.revision)||1)].filter(Boolean).join(" · "));
  source.onchange=()=>{const chosen=profiles.find(p=>String(p.id)===source.value);profile=chosen?{id:chosen.id,name:chosen.name,category:chosen.category,revision:Number(chosen.revision)||1,payload:{...(chosen.payload||{})},description:chosen.description||""}:null;if(chosen&&!controls.nome.value.trim())controls.nome.value=chosen.name||"";if(chosen&&!controls.descricao.value.trim())controls.descricao.value=chosen.description||"";mark();};
  library.append(field("Perfil da biblioteca",source));form.append(library);
 }
 if(officialTitle===null&&!record&&projects.length){
  const copySection=el("details",undefined,"project-details");copySection.append(el("summary","Reutilizar dados de identificação de outro projeto"));
  const source=el("select");opt(source,"","Selecione um projeto");for(const p of projects.filter(x=>!projectArchived(x)))opt(source,p._id,p.nome||"Sem nome");
  copySection.append(field("Projeto de referência",source),button("Preencher campos vazios",()=>{const p=projects.find(x=>x._id===source.value);if(!p)return;for(const key of ["cliente","unidade","responsavel","tipoProjeto","municipio","uf"])if(!controls[key].value&&p[key])controls[key].value=p[key];mark();}));
  form.append(copySection);
 }
 const attachment=el("details",undefined,"project-details");attachment.append(el("summary","Fotografias e evidências"));
 const existing=Array.isArray(record?.fotos)?record.fotos:[];
 if(existing.length)attachment.append(el("p",existing.length+" fotografia(s) preservada(s). Adicione outras sem substituir as anteriores."));
 const pickerHost=el("div");pickerHost.dataset.photoPicker="1";const files=el("input");files.type="file";files.name="fotos";files.accept="image/*";files.multiple=true;files.disabled=existing.length>=4||!canWrite;
 pickerHost.append(field("Adicionar fotografias (até 4 no total)",files));const status=el("p");status.dataset.photoStatus="1";const list=el("div");list.dataset.photoList="1";pickerHost.append(status,list);attachment.append(pickerHost);form.append(attachment);
 const picker=bindPhotoPicker(files,Math.max(0,4-existing.length));
 const actions=el("div",undefined,"app-actions");const submit=el("button",submitLabel||(record?"Salvar alterações":"Salvar projeto"),"app-btn");submit.type="submit";actions.append(submit);
 if(onCancel)actions.append(button(record?"Cancelar edição":"Limpar campos",()=>{if(!saving&&!externalBusy()&&(!dirty||confirm("Descartar alterações não salvas?"))){onDirty(false);onCancel();}}));
 form.append(actions);
 const feedback=el("p",undefined,"app-feedback");feedback.id="registro-feedback";feedback.setAttribute("role","status");form.append(feedback);
 function refresh(){const m=projectCompleteness(valuesOf(controls));completeness.textContent="Ficha: "+m.filled+"/"+m.total+" dados essenciais preenchidos"+(m.missing.length?" · A completar: "+m.missing.join(", "):" · Dados essenciais preenchidos.")+" A ficha não mede a execução do projeto.";}
 form.addEventListener("input",mark);form.addEventListener("change",mark);refresh();
 if(!canWrite){for(const c of form.querySelectorAll("input,select,textarea,button"))c.disabled=true;feedback.textContent="Consulta somente. Alterações exigem autorização.";}
 form.onsubmit=async e=>{
  e.preventDefault();if(saving||externalBusy()||!canWrite)return;saving=true;submit.disabled=true;feedback.textContent="Salvando ficha…";
  try{
   const photos=appendPhotoAttachments(record?.fotos,await picker.photos());
   if(!panel.isConnected)throw Error("A tela mudou; nenhum dado foi confirmado.");
   id??=makeId();
   const input={id,fields:valuesOf(controls),previous:record,photos,profile,officialTitle,all:getProjects(),legacyBenches:legacyBenches()};
   const updated=projectRecord(input);
   const result=await save(updated,record);if(!panel.isConnected)return;dirty=false;onDirty(false);onSaved(result,feedback);
  }catch(e){feedback.textContent=e.message||"Não foi possível salvar.";feedback.scrollIntoView({block:"nearest"});}
  finally{saving=false;if(panel.isConnected)submit.disabled=false;}
 };
 return {panel,form,isDirty:()=>dirty,isSaving:()=>saving};
}
export function mountProjectList({host,getProjects,open,openRequests=null,edit,archive,remove=null,canWrite=true,onLoadMore=null,commercial=false,canArchive=canWrite}){
 const section=el("section",undefined,"app-panel project-portfolio");section.id="registros";host.append(section);section.append(head("Carteira de projetos",commercial?"Os filtros atuam nos projetos já consultados da conta.":"Consulte, organize ou retome seus projetos."));
 const stats=el("div");section.append(stats);
 const tools=grid();
 const query=el("input");query.type="search";query.placeholder="Nome, cliente, código, unidade…";query.dataset.recordQuery="1";
 const filter=el("select");opt(filter,"all","Todos os projetos");opt(filter,"active","Não arquivados");opt(filter,"archived","Arquivados");filter.value="active";filter.dataset.projectFilter="1";
 if(!commercial)for(const [value,label] of Object.entries(PROJECT_STATUS))if(value)opt(filter,value,label);
 const sort=el("select");opt(sort,"recent","Mais recentes");opt(sort,"name","Nome A–Z");
 tools.append(field("Buscar projeto",query),field("Situação",filter),field("Ordenar",sort));section.append(tools);
 const count=el("p",undefined,"app-feedback");count.setAttribute("role","status");section.append(count);
 const results=el("div",undefined,"project-cards");section.append(results);
 const pager=el("div",undefined,"app-actions");const prev=button("Anterior",()=>{page--;draw();});const next=button("Próxima",()=>{page++;draw();});const pageText=el("span");pager.append(prev,pageText,next);section.append(pager);
 if(onLoadMore)section.append(button("Carregar mais projetos",onLoadMore));
 let page=1;
 function draw(){
  const items=getProjects(),total=portfolioStats(items);
  stats.replaceChildren(metrics([["Projetos"+(commercial?" consultados":""),total.total],["Não arquivados",total.active],["Arquivados",total.archived],...(!commercial?[["Fichas a complementar",total.incomplete]]:[])]));
  const matched=filterProjects(items,{query:query.value,filter:filter.value,sort:sort.value});const pages=Math.max(1,Math.ceil(matched.length/12));page=Math.max(1,Math.min(page,pages));prev.disabled=page===1;next.disabled=page>=pages;pager.hidden=pages===1;pageText.textContent="Página "+page+" de "+pages;count.textContent=matched.length+" de "+items.length+" projeto(s)"+(commercial?" consultado(s)":"");results.replaceChildren();
  if(!matched.length){results.append(el("p",items.length?"Nenhum registro encontrado":"Nenhum projeto cadastrado","app-empty"));return;}
  for(const p of matched.slice((page-1)*12,page*12)){
   const s=projectSummary(p),card=el("article",undefined,"project-card");
   const h=el("div",undefined,"project-card-head");h.append(el("h3",s.name||"Projeto sem nome"),el("span",s.archived?"Arquivado":commercial?"Ativo":s.status,"project-status"+(s.archived?" archived":"")));card.append(h);
   if(s.code)card.append(el("p",s.code,"project-reference"));
   if(!commercial){const meta=[s.client,s.unit,s.location].filter(Boolean);if(meta.length)card.append(el("p",meta.join(" · ")));if(s.responsible)card.append(el("p","Responsável: "+s.responsible));card.append(el("p","Ficha "+s.complete.filled+"/"+s.complete.total+" · "+(s.complete.missing.length?"A complementar":"Dados essenciais presentes"),"project-reference"));}
   const actions=el("div",undefined,"app-actions");const openButton=button(commercial?"Abrir projeto":"Abrir",()=>open(p),true);openButton.dataset.openProject=p._id||p.projectId;actions.append(openButton);
   if(openRequests){const requestButton=button("Pedidos de Serviço",()=>openRequests(p));requestButton.dataset.openRequests=p._id||p.projectId;actions.append(requestButton);}
   if(canWrite&&edit&&!p.archived)actions.append(button(commercial?"Renomear":"Editar ficha",()=>edit(p)));
   if(archive&&canArchive&&(!commercial||!s.archived))actions.append(button(s.archived?"Reativar ficha":"Arquivar",()=>archive(p,!s.archived)));
   if(remove&&canWrite&&!commercial){
    const del=button("Excluir definitivamente",()=>remove(p));del.classList.add("project-delete");actions.append(del);
   }
   card.append(actions);results.append(card);
  }
 }
 query.oninput=filter.onchange=sort.onchange=()=>{page=1;draw();};draw();return {refresh:draw};
}
export function projectOverview(record,{commercial=false,counts=null,onEdit=null}={}){
 const s=projectSummary(record),panel=el("section",undefined,"app-panel app-project-summary project-overview");
 const heading=head("Ficha do projeto",s.archived?"Arquivado na carteira. Os registros permanecem preservados.":null);panel.append(heading);
 const meta=el("div",undefined,"project-meta");
 for(const [label,value] of [["Código",s.code],["Situação administrativa",commercial&&record.archived?"Arquivado":s.status],["Cliente",s.client],["Unidade",s.unit],["Localização",s.location],["Responsável",s.responsible],["Data de referência",record.data],["Período previsto",[record.inicioPrevisto,record.fimPrevisto].filter(Boolean).join(" a ")],["Referência contratual",record.referenciaContrato]]){
  const item=el("div");item.append(el("small",label),el("strong",value||"Não informado"));meta.append(item);
 }
 panel.append(meta);
 if(record.descricao)panel.append(el("h3","Escopo"),el("p",record.descricao,"project-notes"));
 if(record.observacoesProjeto)panel.append(el("h3","Pendências administrativas"),el("p",record.observacoesProjeto,"project-notes"));
 panel.append(el("p","Ficha: "+s.complete.filled+"/"+s.complete.total+" dados essenciais"+(s.complete.missing.length?" · A completar: "+s.complete.missing.join(", "):""),"project-reference"));
 if(onEdit)panel.append(button("Editar ficha do projeto",onEdit,true));
 if(counts){const rows=Object.entries(counts).filter(([,n])=>Number.isInteger(n));if(rows.length){panel.append(head("Registros vinculados","Quantidades salvas no escopo do projeto; não representam avanço físico."),metrics(rows));}}
 return panel;
}

