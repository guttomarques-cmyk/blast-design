// Commercial project registry client. This manages isolated project metadata only;
// it never starts the operational workspace or confers a technical-module permission.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId=v=>typeof v==="string"&&uuid.test(v);
const validTitle=v=>typeof v==="string"&&v.trim().length>=1&&v.trim().length<=160;
const revision=v=>Number.isSafeInteger(v)&&v>0;
const outcomes={create:["created","existing"],rename:["renamed","existing"],archive:["archived","existing"]};
const failures=new Set(["denied","invalid","limit","conflict"]);
function project(value){
 if(!value||!validId(value.projectId)||!validTitle(value.title)||typeof value.archived!=="boolean"||!revision(value.revision))throw Error("Resposta de projeto inválida.");
 return {projectId:value.projectId,title:value.title,archived:value.archived,revision:value.revision};
}
export async function requestCommercialProjects(client,{accountId,action,projectId=null,title=null,expectedRevision=null,after=null,limit=50}){
 if(!validId(accountId)||!["list","create","rename","archive"].includes(action)||!Number.isSafeInteger(limit)||limit<1||limit>100||
   (after!==null&&!validId(after)))throw Error("Requisição comercial inválida.");
 if(action==="list"){
  if(projectId!==null||title!==null||expectedRevision!==null)throw Error("Requisição comercial inválida.");
 }else if(!validId(projectId)||after!==null||
  (action==="create"&&(expectedRevision!==null||!validTitle(title)))||
  (action==="rename"&&(!revision(expectedRevision)||!validTitle(title)))||
  (action==="archive"&&(!revision(expectedRevision)||title!==null)))throw Error("Requisição comercial inválida.");
 const {data,error}=await client.rpc("bd_commercial_project_request",{p_account:accountId,p_action:action,p_project:projectId,
  p_title:title===null?null:title.trim(),p_revision:expectedRevision,p_after:after,p_limit:limit});
 if(error||!data||data.operationalAccessGranted!==false)throw Error("Não foi possível consultar os projetos comerciais.");
 if(failures.has(data.status))return {status:data.status};
 if(action==="list"){
  if(data.status!=="ok"||!Array.isArray(data.projects)||data.projects.length>limit||
   typeof data.canWrite!=="boolean"||typeof data.canArchive!=="boolean"||(data.canArchive&&!data.canWrite)||
   (data.nextCursor!==null&&!validId(data.nextCursor)))throw Error("Lista de projetos inválida.");
  const projects=data.projects.map(project),ids=projects.map(p=>p.projectId.toLowerCase());
  if(new Set(ids).size!==ids.length||ids.some((id,i)=>i>0&&id<=ids[i-1])||
     (after!==null&&ids.some(id=>id<=after.toLowerCase()))||
     (data.nextCursor!==null&&(ids.length!==limit||data.nextCursor.toLowerCase()!==ids.at(-1))))throw Error("Paginação inválida.");
  return {status:"ok",projects,nextCursor:data.nextCursor,canWrite:data.canWrite,canArchive:data.canArchive};
 }
 if(!outcomes[action].includes(data.status))throw Error("Resultado de projeto inválido.");
 const item=project(data.project);
 if(item.projectId.toLowerCase()!==projectId.toLowerCase()||
   (action==="archive"&&!item.archived)||(action!=="archive"&&item.archived))throw Error("Resultado de projeto inválido.");
 return {status:data.status,project:item};
}

const messages=Object.freeze({denied:"Acesso negado. Confira sua assinatura e permissão.",invalid:"Dados inválidos.",limit:"Limite de projetos do plano atingido.",conflict:"O projeto mudou ou já existe. Atualize a lista antes de tentar novamente."});
export function renderCommercialProjectWorkspace(container,{client,accountId,sessionCurrent=()=>false,doc=document}){
 const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const root=el("section");root.setAttribute("aria-label","Projetos comerciais");
 const title=el("h2","Projetos comerciais");const note=el("p","Cadastro isolado de projetos em homologação. Os módulos técnicos e a cobrança real continuam bloqueados.");
 const status=el("p");status.setAttribute("role","status");
 const list=el("div");const form=el("form");const label=el("label","Nome do projeto");const input=el("input");
 input.type="text";input.maxLength=160;input.required=true;label.append(input);
 const create=el("button","Criar projeto");create.type="submit";create.className="app-btn";
 form.append(label,create);form.hidden=true;
 const refresh=el("button","Atualizar projetos");refresh.type="button";refresh.className="app-btn secondary";
 const more=el("button","Carregar mais");more.type="button";more.className="app-btn secondary";more.hidden=true;
 root.append(title,note,status,form,refresh,list,more);container.append(root);
 let busy=false,canWrite=false,canArchive=false,items=[],cursor=null,pendingCreateId=null;
 function current(){return root.isConnected&&sessionCurrent()===true;}
 function availability(){refresh.disabled=busy;more.disabled=busy;create.disabled=busy;input.disabled=busy;form.hidden=!canWrite;more.hidden=cursor===null;}
 function draw(){
  list.replaceChildren();
  if(!items.length){list.append(el("p","Nenhum projeto cadastrado."));return;}
  for(const p of items){
   const row=el("div");row.className="app-panel";
   const name=el("strong",p.title);const state=el("p",p.archived?"Arquivado":"Ativo");
   row.append(name,state);
   if(canWrite&&!p.archived){
    const editor=el("form");const tag=el("label","Alterar nome");const value=el("input");
    value.type="text";value.required=true;value.maxLength=160;value.value=p.title;tag.append(value);
    const rename=el("button","Salvar nome");rename.type="submit";rename.className="app-btn secondary";
    editor.append(tag,rename);
    editor.addEventListener("submit",event=>{event.preventDefault();void mutate({action:"rename",projectId:p.projectId,title:value.value,expectedRevision:p.revision});});
    row.append(editor);
   }
   if(canArchive&&!p.archived){
    const archive=el("button","Arquivar projeto");archive.type="button";archive.className="app-btn secondary";
    archive.addEventListener("click",()=>{void mutate({action:"archive",projectId:p.projectId,expectedRevision:p.revision});});row.append(archive);
   }
   list.append(row);
  }
 }
 async function loadPage(append=false){
  if(!current()||busy)return;
  busy=true;availability();status.textContent="Consultando projetos…";
  try{
   const r=await requestCommercialProjects(client,{accountId,action:"list",after:append?cursor:null});
   if(!current())return;
   if(r.status!=="ok"){items=[];cursor=null;canWrite=false;canArchive=false;draw();status.textContent=messages[r.status];return;}
   items=append?[...items,...r.projects.filter(p=>!items.some(q=>q.projectId===p.projectId))]:r.projects;
   cursor=r.nextCursor;canWrite=r.canWrite;canArchive=r.canArchive;draw();
   status.textContent=canWrite?"Projetos atualizados.":"Consulta disponível · edição bloqueada.";
  }catch{if(current()){items=[];cursor=null;canWrite=false;canArchive=false;draw();status.textContent="Não foi possível consultar os projetos. Tente novamente conectado à internet.";}}
  finally{busy=false;if(current())availability();}
 }
 async function mutate(args){
  if(!current()||busy||!canWrite)return;
  busy=true;availability();status.textContent="Confirmando com o servidor…";
  let confirmed=false;
  try{
   const r=await requestCommercialProjects(client,{accountId,...args});
   if(!current())return;
   if(failures.has(r.status)){status.textContent=messages[r.status];return;}
   if(args.action==="create"){input.value="";pendingCreateId=null;}
   confirmed=true;
  }catch{if(current())status.textContent="Não foi possível confirmar a alteração. O rascunho foi mantido; atualize a lista ou tente novamente.";}
  finally{busy=false;if(current())availability();}
  if(confirmed&&current())await loadPage();
 }
 form.addEventListener("submit",event=>{event.preventDefault();if(!validTitle(input.value)||busy||!current())return;
  pendingCreateId??=crypto.randomUUID();void mutate({action:"create",projectId:pendingCreateId,title:input.value});
 });
 refresh.addEventListener("click",()=>{void loadPage();});more.addEventListener("click",()=>{if(cursor!==null)void loadPage(true);});
 void loadPage();
 return root;
}
