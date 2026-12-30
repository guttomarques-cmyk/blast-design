import {REQUEST_MODULE,REQUEST_FIELDS} from "./service-request.js";
import {mountServiceRequests} from "./service-request-ui.js";
import {mountProjectForm,mountProjectList,projectOverview} from "./project-profile-ui.js";
import {searchable} from "./project-profile.js";
import {POST_MODULE,POST_SOURCES,isPostInspection,postSources} from "./post-blast-inspection.js";
import {mountPostBlast} from "./post-blast-ui.js";
import {QUALITY_MODULE,isQualityInspection,qualitySources} from "./quality-inspection.js";
import {mountQualityInspection} from "./quality-inspection-ui.js";
import {COMPARISON_MODULE,COMPARISON_MANUAL_VERSION,comparisonNotice} from "./comparison-record.js";
import {openModuleReport} from "./module-report.js";
// Commercial workspaces are deliberately online-only. They never use bdStorage,
// legacy ownership keys, offline queues, or a global administrative workspace.
import {bindBenchForm} from "./bench-registration.js";
import {mountLegalLibrary} from "./legal-library.js";
import {bindPhotoPicker,appendPhotoAttachments} from "./photo-attachments.js";
import {mountSharing,inviteRedemption} from "./commercial-sharing.js";
import {COST_FIELDS,summarizeCosts} from "./cost-record-summary.js";

export const COMMERCIAL_MODULES=Object.freeze([
 "Ficha do Projeto","Bancadas","Perfuração","Controle de Qualidade da Perfuração",
 "Comparativo Planejado × Executado","Carregamento","Pós-Detonação",
 "Sismografia","Gestão de Custos",REQUEST_MODULE
]);
const SPECIALIZED_MODULES=["Engenharia Inteligente","Engenharia de Fragmentação","Biblioteca Técnica","Rascunho de Engenharia"];
const validModule=name=>COMMERCIAL_MODULES.includes(name)||SPECIALIZED_MODULES.includes(name);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const limitText=(v,n=160)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
const validRevision=n=>Number.isInteger(n)&&n>0;
const statusError={
 denied:"Acesso não autorizado ou cobertura financeira indisponível. Atualize sua sessão.",
 invalid:"Dados inválidos ou arquivo acima do limite de 2 MB por registro.",
 conflict:"O registro mudou em outra sessão. Recarregue antes de salvar.",
 limit:"Limite de projetos ativos do plano atingido."
};
export const isPhoto=p=>isObject(p)&&typeof p.nome==="string"&&typeof p.data==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/i.test(p.data);
export function decodeMemberships(value) {
 if(!isObject(value)||value.operationalAccessGranted!==false||!Array.isArray(value.memberships))throw Error("Resposta de autorização inválida.");
 if(value.status==="not_enrolled"||value.status==="existing_profile")return [];
 if(value.status!=="account_only")throw Error("Conta comercial indisponível.");
 const seen=new Set();
 return value.memberships.map(m=>{
  if(!isObject(m)||!UUID.test(m.accountId)||seen.has(m.accountId)||!["profissional","empresarial","corporativo"].includes(m.planId)||
   !["owner","manager","member","viewer","portal"].includes(m.role)||!["verified","pending","past_due","canceled","refunded","suspended","review_required"].includes(m.billingState))throw Error("Vínculo comercial inválido.");
  seen.add(m.accountId);
  const entry={accountId:m.accountId,planId:m.planId,role:m.role,billingState:m.billingState};
  if(isObject(m.limits)&&isObject(m.usage)){
   const validCount=n=>Number.isSafeInteger(n)&&n>=0;
   if(validCount(m.limits.seats)&&(m.limits.projects===null||validCount(m.limits.projects))&&validCount(m.limits.analyses)&&
      ["seats","projects","analyses"].every(k=>validCount(m.usage[k]))){
     entry.limits={seats:m.limits.seats,projects:m.limits.projects,analyses:m.limits.analyses};
     entry.usage={seats:m.usage.seats,projects:m.usage.projects,analyses:m.usage.analyses};
   }
  }
  return entry;
 });
}
export function decodeProject(value) {
 if(!isObject(value)||!UUID.test(value.projectId)||!limitText(value.title)||typeof value.archived!=="boolean"||!validRevision(value.revision))throw Error("Projeto inválido.");
 return {projectId:value.projectId,title:value.title,archived:value.archived,revision:value.revision};
}
export function decodeRecord(value) {
 if(!isObject(value)||!UUID.test(value.id)||!isObject(value.payload)||!validRevision(value.revision)||typeof value.createdAt!=="string")throw Error("Registro inválido.");
 return {id:value.id,payload:value.payload,revision:value.revision,createdAt:value.createdAt};
}
function checkCursor(v){if(v!==null&&!UUID.test(v))throw Error("Paginação inválida.");return v;}
export function createCommercialApi(client,assertCurrent) {
 const call=async(name,args)=>{
  assertCurrent();
  const {data,error}=await client.rpc(name,args);
  assertCurrent();
  if(error)throw Error("Não foi possível confirmar a operação na nuvem. Nenhum sucesso foi presumido.");
  if(!isObject(data)||typeof data.status!=="string")throw Error("Resposta do servidor inválida.");
  if(statusError[data.status])throw Error(statusError[data.status]);
  return data;
 };
 return {
  async projects(account,after=null){
   if(!UUID.test(account))throw Error("Conta inválida.");
   const r=await call("bd_commercial_project_request",{p_account:account,p_action:"list",p_after:after,p_limit:50});
   if(r.status!=="ok"||r.operationalAccessGranted!==false||!Array.isArray(r.projects)||typeof r.canWrite!=="boolean"||typeof r.canArchive!=="boolean")throw Error("Lista inválida.");
   return {rows:r.projects.map(decodeProject),next:checkCursor(r.nextCursor),canWrite:r.canWrite,canArchive:r.canArchive};
  },
  async project(account,action,project,title=null,revision=null){
   if(!UUID.test(account)||!UUID.test(project)||!["create","rename","archive"].includes(action))throw Error("Solicitação inválida.");
   const r=await call("bd_commercial_project_request",{p_account:account,p_action:action,p_project:project,p_title:title,p_revision:revision});
   if(!["created","renamed","archived","existing"].includes(r.status)||r.operationalAccessGranted!==false)throw Error("Alteração não confirmada.");
   const item=decodeProject(r.project);if(item.projectId!==project)throw Error("Identificação do projeto não confere.");return item;
  },
  async records(account,project,module,after=null){
   if(!UUID.test(account)||!UUID.test(project)||!validModule(module))throw Error("Escopo inválido.");
   const r=await call("bd_commercial_module_request",{p_account:account,p_project:project,p_module:module,p_action:"list",p_after:after,p_limit:5});
   if(r.status!=="ok"||!Array.isArray(r.records)||typeof r.canWrite!=="boolean"||typeof r.canArchive!=="boolean")throw Error("Resposta de registros inválida.");
   return {rows:r.records.map(decodeRecord),next:checkCursor(r.nextCursor),canWrite:r.canWrite,canArchive:r.canArchive};
  },
  async record(account,project,module,action,id,payload=null,revision=null){
   if(!UUID.test(account)||!UUID.test(project)||!UUID.test(id)||!validModule(module)||!["create","update","archive"].includes(action))throw Error("Escopo inválido.");
   if(payload!==null&&(!isObject(payload)||new TextEncoder().encode(JSON.stringify(payload)).length>2*1024*1024))throw Error(statusError.invalid);
   const r=await call("bd_commercial_module_request",{p_account:account,p_project:project,p_module:module,p_action:action,p_record:id,p_payload:payload,p_revision:revision});
   if(!["created","existing","updated","archived"].includes(r.status))throw Error("Alteração não confirmada.");
   const item=decodeRecord(r.record);if(item.id!==id)throw Error("Identificação do registro não confere.");return item;
  },
  async serviceRequests(account,after=null){
   if(!UUID.test(account))throw Error("Conta inválida.");
   const r=await call("bd_commercial_service_request",{p_account:account,p_action:"list",p_after:after,p_limit:10});
   if(r.status!=="ok"||!Array.isArray(r.records)||typeof r.canWrite!=="boolean"||typeof r.canArchive!=="boolean")throw Error("Resposta de pedidos inválida.");
   return {rows:r.records.map(decodeRecord),next:checkCursor(r.nextCursor),canWrite:r.canWrite,canArchive:r.canArchive};
  },
  async serviceRequest(account,action,id,payload=null,revision=null){
   if(!UUID.test(account)||!UUID.test(id)||!["get","create","update","archive"].includes(action))throw Error("Escopo inválido.");
   if(payload!==null&&(!isObject(payload)||payload._projectId!=null||new TextEncoder().encode(JSON.stringify(payload)).length>65536))throw Error(statusError.invalid);
   const r=await call("bd_commercial_service_request",{p_account:account,p_action:action,p_record:id,p_payload:payload,p_revision:revision});
   if(!["ok","created","existing","updated","archived"].includes(r.status))throw Error("Pedido não confirmado.");
   const item=decodeRecord(r.record);if(item.id!==id||item.payload._projectId!=null)throw Error("Identificação do pedido não confere.");return item;
  }
 };
}
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const button=(text,fn,cls="app-btn secondary")=>{const b=el("button",text,cls);b.type="button";b.addEventListener("click",fn);return b;};
const planLabel={profissional:"Profissional",empresarial:"Empresarial",corporativo:"Corporativo"};
const roleLabel={owner:"Titular",manager:"Gestor",member:"Membro",viewer:"Leitor",portal:"Cliente externo"};
const billingLabel={verified:"Cobertura verificada",pending:"Pagamento pendente",past_due:"Pagamento em atraso",canceled:"Cancelado",refunded:"Estornado",suspended:"Suspenso",review_required:"Verificação necessária"};
function printableValue(v){return typeof v==="string"||typeof v==="number"||typeof v==="boolean"?String(v):"";}
function recordCard(item,fields) {
 const card=el("article",undefined,"app-panel");
 card.append(el("strong",new Date(item.createdAt).toLocaleString("pt-BR")+" · rev. "+item.revision));
 const list=el("dl");
 for(const [id,label] of fields){
  const value=printableValue(item.payload[id]);
  if(value.trim()){list.append(el("dt",label),el("dd",value));}
 }
 card.append(list);
 if(Array.isArray(item.payload.fotos))for(const photo of item.payload.fotos.filter(isPhoto).slice(0,4)){
  const fig=el("figure");const img=el("img");img.src=photo.data;img.alt="Fotografia do registro";img.style.cssText="max-width:100%;max-height:240px;object-fit:contain";fig.append(img,el("figcaption",photo.nome));card.append(fig);
 }
 return card;
}
export function mountCommercialWorkspace({host,client,actor,memberships,fields,renderFields,technician="",onLogout,isCurrent,onMembershipChanged}) {
 let disposed=false,version=0,busy=false,disposeSharing=null;
 let account=null,project=null,mode="accounts",moduleName=null;
 let projectRows=[],projectNext=null,moduleRows=[],moduleNext=null,access={canWrite:false,canArchive:false};
 let draftId=null,editItem=null,formDirty=false,qualityBenches=[],postSourceRows=[],postSourceCursors={},postSourceNotice="";
 const assertCurrent=()=>{if(disposed||!host.isConnected||!isCurrent(actor)||!navigator.onLine)throw Error("A sessão mudou ou a conexão foi interrompida. Reconecte para acessar os dados comerciais.");};
 const api=createCommercialApi(client,assertCurrent);
 const check=(v)=>{assertCurrent();if(v!==version)throw Error("A tela mudou.");};
 const status=el("p",undefined,"app-feedback");status.setAttribute("role","status");
 const body=el("div",undefined,"app-page"); const head=el("div",undefined,"app-page-head");
 host.className="app-page";host.style.cssText="max-width:1120px;margin:0 auto;padding:1rem;min-height:100vh";
 const title=el("h1","BLAST 360"); const info=el("p","Ambiente comercial · conexão obrigatória");
 const left=el("div");left.append(title,info);
 const logout=button("Sair",onLogout);
 const legalLibrary=button("Biblioteca de Normas",()=>{if(!busy&&confirmLeave())showLegal();});
 const headActions=el("div",undefined,"app-actions");headActions.append(legalLibrary,logout);head.append(left,headActions);host.replaceChildren(head,status,body);
 function setStatus(msg){status.textContent=msg;}
 function clearData(){postSourceRows=[];postSourceCursors={};postSourceNotice="";qualityBenches=[];projectRows=[];projectNext=null;moduleRows=[];moduleNext=null;editItem=null;draftId=null;formDirty=false;access={canWrite:false,canArchive:false};}
 function clearView(){version++;if(disposeSharing){disposeSharing();disposeSharing=null;}clearData();body.replaceChildren();}
 function confirmLeave(){return !formDirty||window.confirm("Há dados não confirmados no formulário. Sair sem salvar?");}
 function showLegal(){clearView();account=null;project=null;moduleName=null;mode="legal";setStatus("Biblioteca pública · consulta independente da conexão.");const library=el("div");library.id="bd-legal-library";body.append(library);mountLegalLibrary(library,{onBack:showAccounts});}
 function offline(){if(mode==="legal"){setStatus("Sem internet · biblioteca pública disponível.");return;}clearView();mode="offline";setStatus("Sem internet. Os dados comerciais não são armazenados no aparelho. Reconecte para consultar ou salvar.");}
 function online(){if(!disposed){if(mode==="legal"){setStatus("Conexão restabelecida · biblioteca pública.");return;}showAccounts();setStatus("Conexão restabelecida. Escolha a conta novamente.");}}
 window.addEventListener("offline",offline);window.addEventListener("online",online);
 const safe=async(fn)=>{if(busy)return;busy=true;const v=version;try{await fn();}catch(e){if(v===version&&!disposed)setStatus(e.message||"Não foi possível concluir.");}finally{busy=false;}};
 function showAccounts(){
  clearView();account=null;project=null;moduleName=null;mode="accounts";
  if(!navigator.onLine){offline();return;}
  if(!memberships.length){
   body.append(el("h2","Aguardando liberação de acesso"));
   const pending=el("section",undefined,"app-panel");
   pending.id="bd-customer-pending";
   pending.append(el("h3","Cadastro sem plano ativo"),el("p","Você está autenticado, mas ainda não possui uma assinatura ativa nem vínculo autorizado. Nenhuma funcionalidade técnica foi liberada."));
   const plans=el("a","Conhecer as propostas de planos","app-btn secondary");plans.href="/planos";
   const refresh=button("Verificar meu acesso",()=>void safe(async()=>{setStatus("Consultando autorização atual…");await onMembershipChanged();}),"app-btn");
   pending.append(plans,refresh);body.append(pending);
   body.append(el("p","Se uma empresa convidou você, resgate o código abaixo."));
  }else body.append(el("h2","Escolha sua conta comercial"));
  inviteRedemption({host:body,client,check:assertCurrent,onRedeemed:onMembershipChanged,notify:setStatus});
  for(const m of memberships){
   const card=el("section",undefined,"app-panel");
   card.append(el("h3",planLabel[m.planId]),el("p",roleLabel[m.role]+" · "+billingLabel[m.billingState]),el("small","Conta "+m.accountId.slice(0,8)));
   if(m.limits&&m.usage)card.append(el("p","Cotas na entrada · Usuários: "+m.usage.seats+" / "+m.limits.seats+" · Projetos: "+m.usage.projects+" / "+(m.limits.projects??"ilimitados")+" · Análises reservadas: "+m.usage.analyses+" / "+m.limits.analyses));
   card.append(button(m.role==="portal"?"Acessar Portal do Cliente":"Acessar projetos",()=>m.role==="portal"?openSharing(m,"portal"):void openAccount(m),"app-btn"));if(m.role!=="portal")card.append(button(REQUEST_MODULE,()=>void openAccountRequests(m),"app-btn secondary"));body.append(card);
  }
 }
 function openSharing(m,kind,p=null){
  if(busy||!confirmLeave())return;clearView();account=m;mode="sharing";const v=version;
  disposeSharing=mountSharing({host:body,client,account:m,project:p,mode:kind,check:()=>check(v),notify:setStatus,onBack:()=>p?openProject(p):m.role==="portal"?showAccounts():void openAccount(m)});
 }
 async function openAccount(m){
  if(busy)return;clearView();account=m;project=null;mode="projects";setStatus("Consultando projetos…");
  const v=version;await safe(async()=>{const r=await api.projects(m.accountId);check(v);projectRows=r.rows;projectNext=r.next;access=r;renderProjects();setStatus("Projetos consultados na nuvem.");});
  if(v===version&&body.childElementCount===0)body.append(button("← Contas",showAccounts));
 }
 function renderProjects(){
  body.replaceChildren(button("← Contas",()=>{if(!busy&&confirmLeave())showAccounts();}),el("h2","Projetos · "+planLabel[account.planId]),button(REQUEST_MODULE,()=>void openAccountRequests(account),"app-btn"));
  if(["owner","manager"].includes(account.role)&&account.planId!=="profissional")body.append(button("Equipe e convites",()=>openSharing(account,"team")));
  const editor=el("div");body.append(editor);
  function renderNameForm(p=null){
   if(!access.canWrite)return;editor.replaceChildren();const form=el("form",undefined,"app-panel project-form-panel");
   form.append(el("h3",p?"Renomear projeto":"Criar projeto"),el("p",p?"O nome oficial será atualizado sem alterar o ID nem os registros vinculados.":"Crie a identificação oficial. A ficha completa pode ser preenchida ao abrir o projeto."));
   const input=el("input");input.name="nome";input.required=true;input.maxLength=160;input.placeholder="Nome do projeto";input.setAttribute("aria-label","Nome do projeto");input.value=p?.title||"";
   const wrapper=el("label",undefined,"app-field");wrapper.append(el("span","Nome do projeto"),input);
   const submit=el("button",p?"Salvar nome":"Criar projeto","app-btn");submit.type="submit";const actions=el("div",undefined,"app-actions");actions.append(submit);if(p)actions.append(button("Cancelar",()=>{if(!busy&&confirmLeave()){formDirty=false;renderNameForm();}}));form.append(wrapper,actions);
   let id=p?.projectId||null;input.oninput=()=>{formDirty=true;};
   form.onsubmit=e=>{e.preventDefault();if(busy||!input.value.trim())return;id??=crypto.randomUUID();const a=account,desired=input.value.trim(),v=version;
    if(projectRows.some(x=>x.projectId!==id&&searchable(x.title)===searchable(desired))){setStatus("Já existe um projeto consultado com esse nome. Use outra identificação.");return;}
    submit.disabled=true;void safe(async()=>{try{const saved=await api.project(a.accountId,p?"rename":"create",id,desired,p?.revision||null);check(v);projectRows=[...projectRows.filter(x=>x.projectId!==saved.projectId),saved];formDirty=false;renderProjects();setStatus(p?"Nome atualizado.":"Projeto criado e vaga confirmada.");}finally{if(form.isConnected)submit.disabled=false;}});
   };editor.append(form);
  }
  if(access.canWrite)renderNameForm();else editor.append(el("p","Somente consulta dos metadados. Alterações exigem cobertura verificada e permissão de edição."));
  const list=el("div");body.append(list);
  mountProjectList({host:list,getProjects:()=>projectRows,commercial:true,canWrite:access.canWrite,canArchive:access.canArchive,open:p=>openProject(p),openRequests:()=>void openAccountRequests(account),
   edit:p=>{if(!busy&&confirmLeave()){formDirty=false;renderNameForm(p);editor.scrollIntoView({block:"start"});}},
   archive:(p)=>{if(busy||!confirmLeave()||!window.confirm("Arquivar o projeto e liberar sua vaga? Os registros serão preservados. A reativação não está disponível nesta tela."))return;void safe(async()=>{const v=version,saved=await api.project(account.accountId,"archive",p.projectId,null,p.revision);check(v);projectRows=projectRows.map(x=>x.projectId===p.projectId?saved:x);formDirty=false;renderProjects();setStatus("Projeto arquivado.");});},
   onLoadMore:projectNext?()=>{if(busy||!confirmLeave())return;void safe(async()=>{const v=version,r=await api.projects(account.accountId,projectNext);check(v);projectRows.push(...r.rows.filter(x=>!projectRows.some(y=>y.projectId===x.projectId)));projectNext=r.next;access=r;formDirty=false;renderProjects();});}:null
  });
 }
 function openProject(p){
  if(busy||!confirmLeave())return;clearView();project=p;mode="modules";moduleName=null;setStatus(p.archived?"Projeto arquivado. Consulta sujeita à cobertura vigente.":"Selecione um módulo. Os dados ficam na conta e no projeto indicados.");
  body.append(button("← Projetos",()=>void openAccount(account)),el("h2",p.title),button(REQUEST_MODULE,()=>void openAccountRequests(account),"app-btn"),button("Pedidos vinculados anteriormente",()=>void openModule(REQUEST_MODULE),"app-btn secondary"));
  const profile=el("div",undefined,"app-panel");profile.append(el("h3","Ficha do projeto"),el("p","Consultando a ficha autorizada…"));body.append(profile);
  const a=account,v=version;
  void (async()=>{try{const r=await api.records(a.accountId,p.projectId,"Ficha do Projeto");check(v);if(!profile.isConnected)return;
   if(r.rows.length===1&&!r.next)profile.replaceWith(projectOverview({...r.rows[0].payload,nome:p.title,archived:p.archived},{commercial:true}));
   else profile.replaceChildren(el("h3","Ficha do projeto"),el("p",r.rows.length?"Há mais de uma ficha ou páginas adicionais. Abra Ficha do Projeto para conferir os registros.":"Nenhuma ficha complementar cadastrada. Abra Ficha do Projeto para completar a identificação."));
  }catch{if(profile.isConnected)profile.replaceChildren(el("h3","Ficha do projeto"),el("p","Não foi possível consultar a ficha agora. Abra o módulo para tentar novamente."));}})();
  const grid=el("div",undefined,"app-report-grid");
  for(const name of COMMERCIAL_MODULES)if(name!==REQUEST_MODULE&&Array.isArray(fields[name==="Ficha do Projeto"?"Projetos":name]))grid.append(button(name,()=>void openModule(name),"app-btn secondary"));
  body.append(grid);
  for(const name of SPECIALIZED_MODULES.slice(0,2))body.append(button(name,()=>void openSpecialized(name),"app-btn secondary"));
  body.append(button("Relatório técnico final",()=>openFinalReport(),"app-btn"));
  if(!p.archived&&["owner","manager"].includes(account.role)&&account.planId!=="profissional")body.append(button("Portal do Cliente",()=>openSharing(account,"portal",p)));
  body.append(el("p","Croqui de Perfuração e execução offline ainda não estão disponibilizados neste ambiente comercial."));
 }
 async function openAccountRequests(m){
  if(busy||!confirmLeave()||m.role==="portal")return;
  clearView();account=m;project=null;moduleName=REQUEST_MODULE;mode="account-requests";const v=version;
  body.append(button("← Conta",()=>{if(!busy&&confirmLeave())showAccounts();}),el("h2","Pedidos de Serviço"),el("p","Solicitações independentes, antes de existir projeto ou croqui."));
  const requestHost=el("div");body.append(requestHost);setStatus("Consultando pedidos da conta…");
  const assertScope=()=>{check(v);if(account?.accountId!==m.accountId||project!==null||mode!=="account-requests")throw Error("Conta ou contexto mudou.");};
  const asRecord=row=>({...row.payload,_id:row.id,_projectId:null});
  const records=()=>{assertScope();return moduleRows.map(asRecord);};
  const mount=()=>{assertScope();mountServiceRequests({host:requestHost,technician,getRecords:records,canWrite:access.canWrite,canArchive:access.canArchive,onDirty:x=>{formDirty=x;},
   save:async(record,previous)=>{assertScope();if(busy||!access.canWrite||record._projectId!==null)throw Error("Pedido indisponível para edição.");const current=previous?moduleRows.find(r=>r.id===previous._id):null;if(previous&&(!current||JSON.stringify(asRecord(current))!==JSON.stringify(previous)))throw Error("O pedido mudou. Reabra o módulo.");busy=true;try{const saved=await api.serviceRequest(m.accountId,current?"update":"create",record._id,record,current?.revision||null);assertScope();moduleRows=[saved,...moduleRows.filter(r=>r.id!==saved.id)];setStatus("Pedido confirmado na nuvem.");return saved;}finally{busy=false;}},
   archive:async record=>{assertScope();if(busy||!access.canArchive)throw Error("Sem permissão para arquivar.");const current=moduleRows.find(r=>r.id===record._id);if(!current)throw Error("Pedido indisponível.");busy=true;try{await api.serviceRequest(m.accountId,"archive",current.id,null,current.revision);assertScope();moduleRows=moduleRows.filter(r=>r.id!==current.id);setStatus("Pedido arquivado.");}finally{busy=false;}},
   print:record=>{assertScope();withReportWindow(async(win,rv)=>{check(rv);const row=await api.serviceRequest(m.accountId,"get",record._id);assertScope();const saved=asRecord(row);openModuleReport({title:"Solicitação de Serviço · "+saved.codigo,scopeLabel:"Solicitação prévia de serviço",responsible:saved.responsavel,sections:[{name:REQUEST_MODULE,records:[saved],fields:REQUEST_FIELDS}]},{windowRef:win});});},
   loadMore:moduleNext?async()=>{assertScope();if(busy)throw Error("Aguarde a consulta.");busy=true;try{const result=await api.serviceRequests(m.accountId,moduleNext);assertScope();moduleRows.push(...result.rows.filter(r=>!moduleRows.some(x=>x.id===r.id)));moduleNext=result.next;access=result;formDirty=false;mount();}finally{busy=false;}}:null
  });};
  await safe(async()=>{const result=await api.serviceRequests(m.accountId);assertScope();moduleRows=result.rows;moduleNext=result.next;access=result;mount();setStatus("Pedidos da conta consultados na nuvem.");});
 }
 async function openSpecialized(name){
  if(busy||!confirmLeave())return;const a=account,p=project;clearView();mode="specialized";const v=version;setStatus("Consultando dados especializados do projeto…");
  body.append(button("← Projeto",()=>openProject(p)));
  try{const {mountSpecialized}=await import("./commercial-specialized.js");check(v);disposeSharing=mountSpecialized({host:body,client,api,account:a,project:p,name,check:()=>check(v),onBack:()=>openProject(p),notify:setStatus});}
  catch(e){if(v===version)setStatus(e.message);}
 }
 async function loadPostSourcePages(a,p,v,initial=false){
  const modules=initial?POST_SOURCES:POST_SOURCES.filter(n=>postSourceCursors[n]!==null);
  if(!modules.length)return "Todos os registros de origem disponíveis foram consultados.";
  const results=await Promise.allSettled(modules.map(async n=>{
   const cursor=initial?null:postSourceCursors[n]||null;
   const result=await api.records(a.accountId,p.projectId,n,cursor);check(v);
   if(result.next&&result.next===cursor)throw Error("Paginação inválida.");
   return {name:n,next:result.next,sources:postSources({[n]:result.rows.map(row=>({...row.payload,_id:row.id,_projectId:p.projectId,_sourceRevision:String(row.revision)}))},p.projectId)};
  }));
  check(v);
  let failures=0;
  for(let i=0;i<results.length;i++){
   const result=results[i];if(result.status!=="fulfilled"){failures++;continue;}
   const {name,next,sources}=result.value;postSourceCursors[name]=next;
   const map=new Map(postSourceRows.map(s=>[s.key,s]));for(const s of sources)map.set(s.key,s);postSourceRows=[...map.values()];
  }
  return postSourceRows.length+" registros de origem disponíveis."+(failures?" "+failures+" módulo(s) não consultado(s); tente carregar novamente.":"")+(POST_SOURCES.some(n=>postSourceCursors[n]!==null)?" Há fontes adicionais; use Carregar mais.":" Todas as páginas consultadas.");
 }
 async function openModule(name){
  if(busy||!confirmLeave())return;const a=account,p=project;clearView();moduleName=name;mode="records";setStatus("Validando cobertura e permissões…");
  const v=version;await safe(async()=>{const r=await api.records(a.accountId,p.projectId,name);check(v);moduleRows=r.rows;moduleNext=r.next;access=r;
   if(name===POST_MODULE)postSourceNotice=await loadPostSourcePages(a,p,v,true);
   if(name===QUALITY_MODULE){try{const b=await api.records(a.accountId,p.projectId,"Bancadas");check(v);qualityBenches=b.rows.map(row=>({...row.payload,_id:row.id,_projectId:p.projectId}));}catch{check(v);qualityBenches=[];}}
   renderModule();setStatus("Dados consultados na nuvem.");});
  if(v===version&&body.childElementCount===0)body.append(button("← Projeto",()=>openProject(p)));
 }
 function renderModule(){
  const name=moduleName,sourceName=name==="Ficha do Projeto"?"Projetos":name,fs=fields[sourceName];body.replaceChildren(button("← Projeto",()=>openProject(project)),el("h2",name),el("p",project.title));
  if(name===REQUEST_MODULE){
   const a=account,p=project,v=version,requestHost=el("div");
   body.append(el("p","Histórico de pedidos vinculados em versões anteriores. Novas solicitações são independentes."),button("Abrir Pedidos de Serviço",()=>void openAccountRequests(a),"app-btn"),requestHost);
   const asRecord=row=>({...row.payload,_id:row.id,_projectId:p.projectId});
   const records=()=>{check(v);return moduleRows.map(asRecord);};
   mountServiceRequests({host:requestHost,project:{id:p.projectId,name:p.title},getRecords:records,canWrite:false,canArchive:false,
    print:record=>{check(v);withReportWindow(async(win,rv)=>{check(rv);const latest=await readReportRecords(a,p,REQUEST_MODULE,rv);const saved=latest.find(r=>r._id===record._id);if(!saved)throw Error("Pedido não encontrado.");openModuleReport({title:"Solicitação de Serviço · "+saved.codigo,project:{nome:p.title},scopeLabel:p.title,sections:[{name:REQUEST_MODULE,records:[saved],fields:REQUEST_FIELDS}]},{windowRef:win});});},
    loadMore:moduleNext?async()=>{check(v);if(busy)throw Error("Aguarde a consulta.");busy=true;try{const result=await api.records(a.accountId,p.projectId,REQUEST_MODULE,moduleNext);check(v);moduleRows.push(...result.rows.filter(r=>!moduleRows.some(x=>x.id===r.id)));moduleNext=result.next;access=result;renderModule();}finally{busy=false;}}:null
   });return;
  }
  if(name==="Ficha do Projeto"){
   const a=account,p=project,v=version;
   const current=editItem||(!moduleNext&&moduleRows.length===1?moduleRows[0]:null);
   const asRecord=row=>({...row.payload,_id:row.id,_projectId:p.projectId});
   if(current)body.append(projectOverview({...asRecord(current),nome:p.title,archived:p.archived},{commercial:true}));
   if(access.canWrite&&(current||(!moduleRows.length&&!moduleNext))){
    mountProjectForm({host:body,record:current?asRecord(current):null,officialTitle:p.title,technician,formId:"commercial-project-form",submitLabel:"Salvar ficha na nuvem",makeId:()=>crypto.randomUUID(),externalBusy:()=>busy,onDirty:x=>{formDirty=x;},
     save:async(updated,previous)=>{check(v);if(busy||!access.canWrite||updated._projectId&&updated._projectId!==p.projectId)throw Error("Ficha indisponível para edição.");
      busy=true;try{const confirmed=await api.record(a.accountId,p.projectId,name,current?"update":"create",updated._id,{...updated,_projectId:p.projectId},current?.revision||null);check(v);moduleRows=[confirmed,...moduleRows.filter(x=>x.id!==confirmed.id)];editItem=null;formDirty=false;return confirmed;}finally{busy=false;}},
     onSaved:()=>{renderModule();setStatus("Ficha do projeto confirmada na nuvem.");},
     onCancel:()=>{editItem=null;formDirty=false;renderModule();}
    });
   }else if(!access.canWrite)body.append(el("p","Consulta somente. Não há permissão para editar."));
   if(!current&&moduleRows.length)body.append(el("p","Há fichas anteriores ou páginas adicionais. Selecione o registro correto antes de editar; nenhuma ficha foi substituída automaticamente.","app-feedback"));
   for(const row of moduleRows){
    const card=recordCard(row,fs);if(access.canWrite&&row.id!==current?.id)card.append(button("Editar ficha",()=>{if(busy||!confirmLeave())return;editItem=row;formDirty=false;renderModule();}));body.append(card);
   }
   if(moduleNext)body.append(button("Carregar mais fichas",()=>{if(busy||!confirmLeave())return;void safe(async()=>{const result=await api.records(a.accountId,p.projectId,name,moduleNext);check(v);moduleRows.push(...result.rows.filter(x=>!moduleRows.some(y=>y.id===x.id)));moduleNext=result.next;access=result;formDirty=false;editItem=null;renderModule();});}));
   body.append(button("Gerar relatório / salvar PDF",()=>printModule(name,fs),"app-btn"));
   return;
  }
  if(name===POST_MODULE){
   const a=account,p=project,v=version;
   const rows=()=>moduleRows.map(row=>({...row.payload,_id:row.id,_projectId:p.projectId}));
   mountPostBlast({host:body,scopes:[{id:p.projectId,label:p.title}],initialScope:p.projectId,fixedScope:true,canWrite:access.canWrite,technician,
    getRecords:()=>rows(),getSources:()=>postSourceRows.slice(),sourceNotice:postSourceNotice+" As fontes são consultadas em páginas autorizadas no projeto.",
    loadMoreSources:async()=>{check(v);if(busy)throw Error("Aguarde a consulta atual.");busy=true;try{return await loadPostSourcePages(a,p,v);}finally{busy=false;}},
    onDirty:value=>{formDirty=value;},
    save:async(record,previous)=>{check(v);if(busy||!access.canWrite||record._projectId!==p.projectId)throw Error("Avaliação indisponível para edição.");
     const prior=moduleRows.find(x=>x.id===record._id);
     if(previous&&(!prior||!isPostInspection(prior.payload)||prior.payload.atualizado!==previous.atualizado))throw Error("A avaliação mudou. Reabra o projeto.");
     if(!previous&&prior)throw Error("Identificação já utilizada.");
     busy=true;
     try{const saved=await api.record(a.accountId,p.projectId,name,prior?"update":"create",record._id,record,prior?.revision||null);check(v);moduleRows=[saved,...moduleRows.filter(x=>x.id!==saved.id)];setStatus("Avaliação pós-detonação confirmada na nuvem.");return {...saved.payload,_id:saved.id,_projectId:p.projectId};}finally{busy=false;}
    },
    onPrint:(selected,_,whole)=>{if(whole){printModule(name,fs);return;}withReportWindow(async(win,rv)=>{check(rv);const saved=rows().filter(r=>selected.some(x=>x._id===r._id));if(!saved.length)throw Error("Avaliação não encontrada.");openModuleReport({title:"Relatório · Pós-Detonação",project:{nome:p.title},sections:[{name,records:saved,fields:fs}]},{windowRef:win});});}
   });
   if(moduleNext)body.append(button("Carregar mais avaliações salvas",()=>{if(!confirmLeave())return;void safe(async()=>{const r=await api.records(a.accountId,p.projectId,name,moduleNext);check(v);moduleRows.push(...r.rows.filter(x=>!moduleRows.some(y=>y.id===x.id)));moduleNext=r.next;access=r;formDirty=false;renderModule();});}));
   return;
  }
  if(name===QUALITY_MODULE){
   const a=account,p=project,v=version;
   const rows=()=>moduleRows.map(row=>({...row.payload,_id:row.id,_projectId:p.projectId}));
   mountQualityInspection({host:body,scopes:[{id:p.projectId,label:p.title}],initialScope:p.projectId,fixedScope:true,canWrite:access.canWrite,technician,
    getRecords:()=>rows(),getSources:()=>qualitySources({benches:qualityBenches}),
    onDirty:value=>{formDirty=value;},
    save:async(record,previous)=>{check(v);if(busy||!access.canWrite||record._projectId!==p.projectId)throw Error("Inspeção indisponível para edição.");
     const prior=moduleRows.find(x=>x.id===record._id);
     if(previous&&(!prior||!isQualityInspection(prior.payload)||prior.payload.atualizado!==previous.atualizado))throw Error("A inspeção mudou. Recarregue o projeto.");
     if(!previous&&prior)throw Error("Identificação já utilizada.");
     busy=true;
     try{const saved=await api.record(a.accountId,p.projectId,name,prior?"update":"create",record._id,record,prior?.revision||null);check(v);moduleRows=[saved,...moduleRows.filter(x=>x.id!==saved.id)];setStatus("Inspeção confirmada na nuvem.");return {...saved.payload,_id:saved.id,_projectId:p.projectId};}
     finally{busy=false;}
    },
    onPrint:(selected,_,whole)=>{if(whole){printModule(name,fs);return;}withReportWindow(async(win,rv)=>{check(rv);const saved=rows().filter(r=>selected.some(x=>x._id===r._id));if(!saved.length)throw Error("Inspeção não encontrada.");openModuleReport({title:"Relatório · Gestão da Qualidade da Perfuração",project:{nome:p.title},sections:[{name,records:saved,fields:fs}]},{windowRef:win});});}
   });
   if(moduleNext)body.append(button("Carregar mais inspeções",()=>{if(!confirmLeave())return;void safe(async()=>{const r=await api.records(a.accountId,p.projectId,name,moduleNext);check(v);moduleRows.push(...r.rows.filter(x=>!moduleRows.some(y=>y.id===x.id)));moduleNext=r.next;access=r;formDirty=false;renderModule();});}));
   return;
  }
  if(access.canWrite){
   const form=el("form",undefined,"app-panel");const heading=el("h3",editItem?"Editar registro":"Novo registro");
   const formFields=el("div");
   // HTML is exclusively produced from the application's predefined field schema.
   formFields.innerHTML=renderFields(sourceName,fs,{manualExecution:true});
   const actions=el("div",undefined,"app-actions");const submit=el("button","Salvar na nuvem","app-btn");submit.type="submit";
   actions.append(submit,button("Cancelar edição",()=>{if(!busy&&confirmLeave()){editItem=null;draftId=null;formDirty=false;renderModule();}}));
   form.append(heading,formFields,actions);body.append(form);
   const photos=bindPhotoPicker(form.querySelector('[name="fotos"]'));
   if(editItem)for(const [id] of fs){const input=form.elements.namedItem(id),value=printableValue(editItem.payload[id]);if(input&&id!=="fotos")input.value=value;}
   const benchForm=name==="Bancadas"?bindBenchForm(form,{activeProject:{id:project.projectId,name:project.title},technician,editing:Boolean(editItem)}):null;
   form.addEventListener("input",()=>{formDirty=true;});form.addEventListener("change",()=>{formDirty=true;});
   form.onsubmit=e=>{
    e.preventDefault();if(busy)return;const a=account,p=project,n=moduleName,v=version,existing=editItem;
    draftId??=crypto.randomUUID();const id=existing?.id||draftId;submit.disabled=true;
    void safe(async()=>{
     try{
      const values=Object.fromEntries(new FormData(form).entries());delete values.fotos;
      const payload={};for(const [field,,type] of fs)if(type!=="photos"&&typeof values[field]==="string")payload[field]=values[field];
      const nextPhotos=await photos.photos();check(v);
      if(nextPhotos.length||existing?.payload.fotos)payload.fotos=appendPhotoAttachments((existing?.payload.fotos||[]).filter(isPhoto),nextPhotos);
      if(benchForm&&!existing&&!benchForm.hasInput(payload))throw Error("Informe a frente, algum dado observado ou adicione uma fotografia antes de salvar.");
      if(!Object.values(payload).some(x=>Array.isArray(x)?x.length:typeof x==="string"&&x.trim()))throw Error("Preencha os dados ou adicione uma fotografia.");
      if(n===COMPARISON_MODULE){payload.versaoComparativo=existing&&!existing.payload.versaoComparativo?"":COMPARISON_MANUAL_VERSION;payload.origemExecutado="Valores informados manualmente — croqui automático indisponível neste ambiente.";}
      if(n==="Gestão de Custos"){
       const totals=summarizeCosts(Object.fromEntries([...COST_FIELDS,"producaoToneladas"].map(k=>[k,payload[k]])));
       if(totals.invalid.length)throw Error("Confira os valores de custos e produção.");
       payload.custoTotalApurado=totals.total;payload.custoSubtotalInformado=totals.partial;payload.custoPorToneladaApurado=totals.perTon;
      }
      const saved=await api.record(a.accountId,p.projectId,n,existing?"update":"create",id,payload,existing?.revision||null);check(v);
      moduleRows=[saved,...moduleRows.filter(x=>x.id!==saved.id)];draftId=null;editItem=null;formDirty=false;renderModule();setStatus("Registro confirmado na nuvem.");
     }finally{if(form.isConnected)submit.disabled=false;}
    });
   };
  }else body.append(el("p","Consulta somente. Não há permissão para editar."));
  const heading=el("h3","Registros de "+name);body.append(heading);
  if(!moduleRows.length)body.append(el("p","Nenhum registro."));
  for(const item of moduleRows){
   const card=recordCard(item,fs);
   if(name===COMPARISON_MODULE&&comparisonNotice(item.payload))card.append(el("p",comparisonNotice(item.payload),"app-feedback"));
   if(access.canWrite)card.append(button("Editar",()=>{if(!busy&&confirmLeave()){editItem=item;draftId=null;formDirty=false;renderModule();body.scrollIntoView();}}));
   if(access.canArchive)card.append(button("Arquivar registro",()=>{if(!window.confirm("Arquivar este registro?"))return;void safe(async()=>{await api.record(account.accountId,project.projectId,moduleName,"archive",item.id,null,item.revision);moduleRows=moduleRows.filter(x=>x.id!==item.id);renderModule();setStatus("Registro arquivado.");});}));
   body.append(card);
  }
  if(moduleNext)body.append(button("Carregar mais registros",()=>{if(!confirmLeave())return;void safe(async()=>{const r=await api.records(account.accountId,project.projectId,name,moduleNext);moduleRows.push(...r.rows.filter(x=>!moduleRows.some(y=>y.id===x.id)));moduleNext=r.next;access=r;formDirty=false;editItem=null;draftId=null;renderModule();});}));
  const reports=el("section",undefined,"app-panel");
  reports.append(el("h3","Emitir relatório"),el("p","PDF somente dos registros salvos deste módulo e projeto."),button("Gerar relatório / salvar PDF",()=>printModule(name,fs),"app-btn"));
  body.append(reports);
 }
 async function readReportRecords(a,p,name,v){
  const rows=[],seen=new Set(),cursors=new Set();
  let cursor=null;
  do{
   check(v);const result=await api.records(a.accountId,p.projectId,name,cursor);check(v);
   for(const row of result.rows)if(!seen.has(row.id)){seen.add(row.id);rows.push({...row.payload,_projectId:p.projectId});}
   cursor=result.next;
   if(cursor){if(cursors.has(cursor)||cursors.size>=1000)throw Error("Não foi possível concluir a listagem completa dos registros. Nenhum PDF parcial foi emitido.");cursors.add(cursor);}
  }while(cursor);
  return rows;
 }
 function withReportWindow(task){
  if(busy)return;
  try{assertCurrent();}catch(error){setStatus(error.message);return;}
  const win=window.open("","_blank");
  if(!win){setStatus("Permita a abertura do documento para gerar o PDF.");return;}
  win.document.body.textContent="Consultando registros autorizados para preparar o documento…";
  const v=version;
  void safe(async()=>{
   try{await task(win,v);}
   catch(error){if(!win.closed)win.close();throw error;}
  });
 }
 function printModule(name,fs){
  const a=account,p=project;
  withReportWindow(async(win,v)=>{
   const records=await readReportRecords(a,p,name,v);check(v);
   if(!records.length){win.close();setStatus("Salve pelo menos um registro deste módulo antes de emitir o PDF.");return;}
   openModuleReport({title:"Relatório · "+name,project:{nome:p.title},scopeLabel:p.title,sections:[{name,records,fields:fs}]},{windowRef:win});
   setStatus("Relatório do módulo preparado para conferência.");
  });
 }
 function openFinalReport(){
  if(busy||!confirmLeave())return;
  clearView();mode="final-report";
  const a=account,p=project;
  body.append(button("← Projeto",()=>openProject(p)),el("h2","Relatório técnico final"),el("p","Documento consolidado dos módulos disponíveis neste projeto."));
  const form=el("form",undefined,"app-panel"),addField=(label,name,tag,value,required)=>{
   const wrapper=el("label",undefined,"app-field"),input=el(tag);wrapper.append(el("span",label),input);input.name=name;input.value=value||"";input.required=required;if(tag==="textarea")input.rows=5;form.append(wrapper);return input;
  };
  addField("Título do documento","titulo","input","RELATÓRIO TÉCNICO",true);
  addField("Responsável técnico","responsavel","input",technician,false);
  addField("Conclusão e parecer técnico","conclusao","textarea","",true);
  const submit=el("button","Gerar relatório técnico final / PDF","app-btn");submit.type="submit";form.append(submit);body.append(form);
  form.onsubmit=e=>{
   e.preventDefault();if(busy)return;
   const values=Object.fromEntries(new FormData(form));
   withReportWindow(async(win,v)=>{
    submit.disabled=true;
    try{
     const sections=[];
     for(const name of [...COMMERCIAL_MODULES.filter(n=>n!==REQUEST_MODULE),...SPECIALIZED_MODULES.slice(0,2)]){
      check(v);setStatus("Consultando "+name+"…");
      const records=await readReportRecords(a,p,name,v);check(v);
      sections.push({name,records,fields:fields[name==="Ficha do Projeto"?"Projetos":name]||[]});
     }
     openModuleReport({title:values.titulo||"RELATÓRIO TÉCNICO",project:{nome:p.title},scopeLabel:p.title,responsible:values.responsavel,conclusion:values.conclusao,sections,note:"Inclui os registros salvos nos módulos disponíveis neste ambiente comercial. O Croqui de Perfuração ainda não está disponível neste ambiente."},{windowRef:win});
     setStatus("Relatório técnico final preparado para conferência.");
    }finally{if(form.isConnected)submit.disabled=false;}
   });
  };
 }

 showAccounts();
 return ()=>{disposed=true;version++;if(disposeSharing)disposeSharing();clearData();window.removeEventListener("offline",offline);window.removeEventListener("online",online);host.replaceChildren();};
}



