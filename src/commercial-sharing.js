const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const invitePattern=/^[0-9a-f]{64}$/;
const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
const roles={owner:"Titular",manager:"Gestor",member:"Membro",viewer:"Leitor",portal:"Cliente externo"};
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
const button=(text,fn)=>{const b=el("button",text);b.className="app-btn secondary";b.type="button";b.onclick=fn;return b;};
const field=(label,input)=>{const l=el("label");l.className="app-field";l.append(el("span",label),input);return l;};
const panel=()=>{const x=el("section");x.className="app-panel";return x;};
function checkList(v,key){if(!Array.isArray(v?.[key])||v[key].some(x=>!obj(x)||!idPattern.test(x.id)))throw Error("Resposta inválida.");return v[key];}
export function sharingApi(client,check){
 const call=async(name,args,status)=>{
  check();const {data,error}=await client.rpc(name,args);check();
  if(error||!obj(data))throw Error("Não foi possível confirmar a operação.");
  if(data.status!==status)throw Error(({denied:"Acesso negado, código expirado ou cobertura pendente.",invalid:"Confira os dados e o formato do arquivo.",limit:"Limite do plano ou de documentos atingido.",conflict:"Já existe um vínculo ou uma alteração conflitante."})[data.status]||"Operação não confirmada.");
  return data;
 };
 return {
  team:(args,status="ok")=>call("bd_commercial_team_request",args,status),
  portal:(args,status="ok")=>call("bd_commercial_portal_request",args,status)
 };
}
export function inviteRedemption({host,client,check,onRedeemed,notify}){
 const form=el("form");form.className="app-panel";
 const code=el("input");code.required=true;code.maxLength=64;code.autocomplete="off";code.placeholder="Código de 64 caracteres";code.setAttribute("aria-label","Código de convite");
 const submit=el("button","Resgatar convite");submit.className="app-btn";submit.type="submit";
 form.append(el("h3","Recebeu um convite?"),el("p","Entre com o e-mail confirmado que recebeu o código."),field("Código de convite",code),submit);
 form.onsubmit=async e=>{e.preventDefault();if(submit.disabled)return;const value=code.value.trim().toLowerCase();if(!invitePattern.test(value)){notify("Código de convite inválido.");return;}
  submit.disabled=true;try{await sharingApi(client,check).team({p_action:"redeem",p_code:value},"redeemed");code.value="";await onRedeemed();}catch(err){if(form.isConnected)notify(err.message);}finally{submit.disabled=false;}};
 host.append(form);
}
export function mountSharing({host,client,account,project=null,mode,check,onBack,notify}){
 let live=true,busy=false;const scoped=()=>{if(!live||!host.isConnected)throw Error("Tela encerrada.");check();};const api=sharingApi(client,scoped);
 const base={p_account:account.accountId};
 const team=(p,status)=>api.team({...base,...p},status);
 const portal=(p,status)=>api.portal({...base,...p},status);
 const run=async(fn)=>{if(busy)return;busy=true;try{scoped();await fn();}catch(e){if(live&&host.isConnected)notify(e.message);}finally{busy=false;}};
 const start=(title)=>host.replaceChildren(button("← Voltar",()=>{if(!busy)onBack();}),el("h2",title));
 function teamForm(parent,projectId=null){
  const form=el("form");form.className="app-panel";const email=el("input");email.type="email";email.required=true;email.maxLength=254;
  const role=el("select");for(const key of projectId?["portal"]:account.role==="owner"?["manager","member","viewer"]:["member","viewer"]){const opt=el("option",roles[key]);opt.value=key;role.append(opt);}
  const submit=el("button",projectId?"Gerar código para cliente":"Gerar convite");submit.className="app-btn";submit.type="submit";
  const output=el("p");output.style.overflowWrap="anywhere";output.setAttribute("role","status");
  form.append(el("h3",projectId?"Acesso do cliente a este projeto":"Convidar para a equipe"),field("E-mail confirmado do convidado",email),field("Permissão",role),submit,output);
  form.onsubmit=e=>{e.preventDefault();void run(async()=>{submit.disabled=true;try{
   const r=await team({p_action:"invite",p_email:email.value.trim(),p_role:role.value,...(projectId?{p_project:projectId}:{})},"invited");
   if(!invitePattern.test(r.code))throw Error("Código não confirmado.");
   output.textContent="Código válido por 48 horas (entregue apenas ao destinatário): "+r.code;
   email.value="";notify("Convite criado. O acesso depende do resgate e da vaga no plano.");
  }finally{submit.disabled=false;}});};parent.append(form);
 }
 async function showTeam(){
  start("Equipe e convites");const data=await team({p_action:"list"});scoped();
  teamForm(host);
  const members=panel();members.append(el("h3","Usuários"));
  for(const m of checkList(data,"members")){
   const row=el("div");row.append(el("strong",String(m.email||"E-mail indisponível")),el("p",(roles[m.role]||"Perfil")+" · "+(m.active?"Ativo":"Desativado")));
   if(m.active&&m.role!=="owner"&&(m.role!=="manager"||account.role==="owner"))row.append(button("Revogar acesso",()=>{if(confirm("Revogar a participação deste usuário nesta conta?"))void run(async()=>{await team({p_action:"deactivate",p_subject:m.id},"revoked");await showTeam();notify("Acesso revogado.");});}));
   members.append(row);
  }
  host.append(members);const invites=panel();invites.append(el("h3","Convites pendentes"));
  for(const i of checkList(data,"invites")){
   const row=el("div");row.append(el("p",String(i.email)+" · "+(roles[i.role]||"Perfil")+" · "+new Date(i.expiresAt).toLocaleString("pt-BR")));
   if(i.role!=="manager"||account.role==="owner")row.append(button("Revogar convite",()=>void run(async()=>{await team({p_action:"revoke_invite",p_subject:i.id},"revoked");await showTeam();notify("Convite revogado.");})));
   invites.append(row);
  }host.append(invites,button("Atualizar equipe",()=>void run(showTeam)));
 }
 async function showProjects(){
  start("Portal do Cliente");const r=await portal({p_action:"projects"});scoped();
  const items=checkList(r,"projects");if(!items.length)host.append(el("p","Nenhum projeto compartilhado com você."));
  for(const p of items)host.append(button(String(p.title),()=>void run(()=>showDocuments(p.id,p.title))));
 }
 async function showDocuments(projectId,title){
  start("Portal do Cliente · "+title);
  if(account.role==="portal")host.firstElementChild.onclick=()=>void run(showProjects);
  const data=await portal({p_action:"list",p_project:projectId});scoped();
  const manager=account.role==="owner"||account.role==="manager";
  if(manager){
   teamForm(host,projectId);
   const form=el("form");form.className="app-panel";const name=el("input");name.maxLength=160;name.required=true;
   const summary=el("textarea");summary.maxLength=3000;summary.rows=4;
   const file=el("input");file.type="file";file.accept="application/pdf,.pdf";
   const submit=el("button","Publicar para clientes deste projeto");submit.className="app-btn";submit.type="submit";
   form.append(el("h3","Publicar documento"),el("p","Todos os clientes autorizados neste projeto poderão consultar esta publicação. Os registros internos não são compartilhados automaticamente."),field("Título",name),field("Resumo",summary),field("PDF opcional (até 2 MB)",file),submit);
   let id=null;form.onsubmit=e=>{e.preventDefault();if(!confirm("Publicar este documento para todos os clientes autorizados no projeto?"))return;void run(async()=>{
    submit.disabled=true;try{let encoded=null;const f=file.files[0];if(f){if(f.size>2097152)throw Error("O PDF excede 2 MB.");const bytes=new Uint8Array(await f.arrayBuffer());scoped();if(new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")throw Error("Selecione um PDF válido.");let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));encoded=btoa(binary);}
     id??=crypto.randomUUID();await portal({p_action:"publish",p_project:projectId,p_doc:id,p_title:name.value,p_summary:summary.value,p_pdf:encoded},"published");await showDocuments(projectId,title);notify("Publicação confirmada.");
    }finally{submit.disabled=false;}
   });};host.append(form);
  }
  const items=checkList(data,"documents");if(!items.length)host.append(el("p","Nenhum documento publicado."));
  for(const d of items){const card=panel();card.append(el("h3",String(d.title)),el("p",String(d.summary||"")),el("small",new Date(d.createdAt).toLocaleString("pt-BR")));
   if(d.hasPdf===true)card.append(button("Baixar PDF",()=>void run(async()=>{
    const r=await portal({p_action:"download",p_project:projectId,p_doc:d.id});scoped();
    if(typeof r.pdf!=="string"||r.pdf.length>2796204||!/^JVBERi0/.test(r.pdf))throw Error("Arquivo não confirmado.");
    const bytes=Uint8Array.from(atob(r.pdf),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));const a=el("a");a.href=url;a.download="BLAST-DESIGN-"+d.id+".pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   })));
   if(manager)card.append(button("Retirar publicação",()=>{if(confirm("Retirar o acesso dos clientes a este documento?"))void run(async()=>{await portal({p_action:"revoke",p_project:projectId,p_doc:d.id},"revoked");await showDocuments(projectId,title);notify("Publicação retirada.");});}));
   host.append(card);
  }
 }
 void run(()=>mode==="team"?showTeam():project?showDocuments(project.projectId,project.title):showProjects());
 return ()=>{live=false;host.replaceChildren();};
}
