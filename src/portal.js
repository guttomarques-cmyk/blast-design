import { supabase } from "./supabase.js";
import { beginPortalView, singlePortalAction } from "./portal-view-state.js";
import { clientProjectPermission, canDownloadProjectFile, normalizeOperationalSummary, hasConflictingOperationalLink } from "./portal-access.js";

const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = d => d ? new Date(d).toLocaleString("pt-BR") : "";
const msg = (s, bad=false) => { const el=document.getElementById("portal-msg"); if(el){el.textContent=s;el.className="portal-msg"+(bad?" error":"");} };
const btn = (label, action, cls="") => `<button class="app-btn ${cls}" data-action="${action}">${label}</button>`;

export async function abrirPortal(container) {
 container.innerHTML = `<section class="app-page portal-page">
  <div class="portal-head"><div><div class="bd-eyebrow">AMBIENTE EXTERNO</div><h1>Portal do Cliente</h1><p>Acesso seguro aos projetos e documentos autorizados.</p></div><button class="app-btn secondary" id="portal-voltar">← Voltar ao sistema</button></div>
  <div id="portal-root"><div class="app-panel">Verificando sessão...</div></div>
 </section>`;
 document.getElementById("portal-voltar").onclick=()=>{location.hash="";location.reload();};
 const root=document.getElementById("portal-root");
 const current=beginPortalView(root);
 const {data:{session}}=await supabase.auth.getSession();
 if(!current())return;
 if(!session){ renderLogin(root); return; }
 await renderSession(root);
}

function renderLogin(root){
 if(!root.isConnected)return;
 const current=beginPortalView(root);
 root.innerHTML=`<div class="app-panel portal-login"><h2>Entrar no Portal</h2><p>Use o e-mail e a senha fornecidos pelo administrador do BLAST DESIGN.</p><form id="portal-login-form">
 <label class="app-field">E-mail<input name="email" type="email" autocomplete="username" required></label>
 <label class="app-field">Senha<input name="password" type="password" autocomplete="current-password" required></label>
 <div class="app-actions"><button class="app-btn" type="submit">Entrar</button></div></form><div id="portal-msg" class="portal-msg"></div></div>`;
 const form=root.querySelector("#portal-login-form");
 form.onsubmit=singlePortalAction(form.querySelector("button"),async()=>{const f=new FormData(form);const {error}=await supabase.auth.signInWithPassword({email:f.get("email"),password:f.get("password")});if(!current())return;if(error){msg(error.message,true);return;}await renderSession(root);},()=>msg("Não foi possível conectar. Tente novamente.",true),current);
}

async function renderSession(root){
 if(!root.isConnected)return;
 const current=beginPortalView(root);
 const {data:{user},error:userError}=await supabase.auth.getUser();
 if(!current())return;
 if(userError||!user){renderLogin(root);msg("Não foi possível validar a sessão. Entre novamente.",true);return;}
 const {data:profile,error}=await supabase.from("bd_profiles").select("user_id,full_name,role,company_id,active").eq("user_id",user.id).maybeSingle();
 if(!current())return;
 if(error||!profile||!profile.active){await supabase.auth.signOut();renderLogin(root);msg("Perfil não configurado ou desativado. Solicite acesso ao administrador.",true);return;}
 if(profile.role==="admin"){await renderAdmin(root,user,profile);return;}
 if(profile.role!=="client"){await supabase.auth.signOut();renderLogin(root);msg("Perfil sem autorização para o portal.",true);return;}
 await renderClient(root,user,profile);
}

async function sair(root){
 const current=beginPortalView(root);
 root.replaceChildren();
 try {
  const {error}=await supabase.auth.signOut();
  if(error)throw error;
  if(current())renderLogin(root);
 }catch{
  if(!current())return;
  const status=document.createElement("p");status.setAttribute("role","alert");status.textContent="Não foi possível confirmar a saída. Tente novamente.";
  const retry=document.createElement("button");retry.type="button";retry.className="app-btn";retry.textContent="Tentar sair novamente";retry.onclick=()=>sair(root);
  root.append(status,retry);
 }
}

async function renderAdmin(root,user,profile){
 if(!root.isConnected)return;
 const current=beginPortalView(root);
 const [{data:companies,error:ce},{data:projects,error:pe},{data:profiles,error:ue},{data:operationalProjects,error:oe}] = await Promise.all([
  supabase.from("bd_companies").select("*").order("name"),
  supabase.from("bd_portal_projects").select("*,bd_companies(name)").order("created_at",{ascending:false}),
  supabase.from("bd_profiles").select("user_id,full_name,role,company_id,active").order("created_at",{ascending:false}),
  supabase.from("bd_operational_records").select("id,payload").eq("module","Projetos").order("created_at",{ascending:false})
 ]);
 if(!current())return;
 if(ce||pe||ue||oe){root.innerHTML=`<div class="app-panel portal-msg error">${esc(ce?.message||pe?.message||ue?.message||oe?.message)}</div>`;return;}
 root.innerHTML=`<div class="portal-toolbar"><div><strong>Administrador</strong><span>${esc(profile.full_name||user.email)}</span></div><button class="app-btn secondary" id="portal-logout">Sair</button></div><div id="portal-msg" class="portal-msg"></div>
 <div class="portal-grid">
 <div class="app-panel"><h2>1. Empresas</h2><form id="company-form"><label class="app-field">Nome da empresa<input name="name" placeholder="Ex.: COPLAN" required></label><div class="app-actions"><button class="app-btn">Cadastrar empresa</button></div></form>
 <div class="portal-list">${companies.map(c=>`<div class="portal-item"><strong>${esc(c.name)}</strong><small>${c.active?"Ativa":"Inativa"}</small></div>`).join("")||"Nenhuma empresa cadastrada."}</div></div>
 <div class="app-panel"><h2>2. Vincular usuário cliente</h2><p>Primeiro crie o usuário em Authentication → Users no Supabase. Depois informe o UUID exibido lá.</p><form id="profile-form">
 <label class="app-field">UUID do usuário<input name="user_id" placeholder="UUID do Authentication" required></label>
 <label class="app-field">Nome do cliente<input name="full_name" required></label>
 <label class="app-field">Empresa<select name="company_id" required><option value="">Selecione</option>${companies.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
 <div class="app-actions"><button class="app-btn">Vincular cliente</button></div></form></div>
 <div class="app-panel portal-wide"><h2>3. Publicar projeto</h2><form id="project-form">
 <label class="app-field">Empresa<select name="company_id" required><option value="">Selecione</option>${companies.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
 <label class="app-field">Vincular projeto operacional<select name="operational_project_id"><option value="">Não vincular agora</option>${(operationalProjects||[]).map(p=>`<option value="${esc(p.id)}">${esc(p.payload?.nome||"Projeto sem nome")} · ${esc(p.payload?.cliente||"Sem cliente")}</option>`).join("")}</select></label>
 <small>Ao vincular, somente indicadores resumidos serão apresentados ao cliente autorizado. Use o resumo e os arquivos publicados para compartilhar informações revisadas.</small>
 <label class="app-field">Nome do projeto<input name="title" required placeholder="Ex.: Desmonte — Bancada 04"></label>
 <label class="app-field">Descrição<textarea name="description" rows="2"></textarea></label>
 <label class="app-field">Informações técnicas / resumo<textarea name="payload" rows="4" placeholder="Cole aqui os dados ou resumo técnico que o cliente poderá consultar."></textarea></label>
 <label class="portal-check"><input type="checkbox" name="allow_downloads"> Permitir downloads dos arquivos deste projeto</label>
 <label class="portal-check"><input type="checkbox" name="published"> Publicar imediatamente para usuários autorizados</label>
 <div class="app-actions"><button class="app-btn">Salvar projeto</button></div></form></div>
 <div class="app-panel portal-wide"><h2>4. Usuários e permissões</h2><div class="portal-table-wrap"><table class="app-table"><thead><tr><th>Usuário</th><th>Empresa / perfil</th><th>Status</th></tr></thead><tbody>${profiles.map(p=>{const co=companies.find(c=>c.id===p.company_id);return `<tr><td>${esc(p.full_name||p.user_id)}<small class="portal-sub">${esc(p.user_id)}</small></td><td>${p.role==="admin"?"Administrador":esc(co?.name||"Sem empresa")}</td><td>${p.active?"Ativo":"Inativo"}</td></tr>`}).join("")}</tbody></table></div></div>
 <div class="app-panel portal-wide"><h2>5. Projetos, acessos e arquivos</h2>${projects.map(p=>`<article class="portal-project"><div><strong>${esc(p.title)}</strong><small>${esc(p.bd_companies?.name||"")}${p.published?" · Publicado":" · Rascunho"} · Downloads ${p.allow_downloads?"permitidos":"bloqueados"}</small><p>${esc(p.description)}</p></div>
 <div class="portal-project-actions"><button class="app-btn secondary" data-publish="${p.id}" data-value="${!p.published}">${p.published?"Retirar publicação":"Publicar"}</button><button class="app-btn secondary" data-assign="${p.id}">Atribuir acesso</button><button class="app-btn secondary" data-upload="${p.id}">Enviar arquivo</button></div><div class="app-field"><label for="link-${p.id}">Projeto operacional vinculado</label><select id="link-${p.id}" data-operational-link><option value="">Não vinculado</option>${(operationalProjects||[]).map(op=>`<option value="${esc(op.id)}" ${p.operational_project_id===op.id?"selected":""}>${esc(op.payload?.nome||"Projeto sem nome")} · ${esc(op.payload?.cliente||"Sem cliente")}</option>`).join("")}</select><button class="app-btn secondary" data-link-project="${p.id}">Salvar vínculo</button></div><div class="portal-assignment" id="assign-${p.id}" hidden></div></article>`).join("")||"Nenhum projeto criado."}</div></div>`;
 document.getElementById("portal-logout").onclick=()=>sair(root);
 root.querySelector("#company-form").onsubmit=singlePortalAction(root.querySelector("#company-form button"),async e=>{const name=new FormData(e.currentTarget).get("name").trim();const {error}=await supabase.from("bd_companies").insert({name});if(!current())return;if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);msg("Empresa cadastrada.");},()=>msg("Não foi possível confirmar a operação. Confira os dados antes de tentar novamente.",true),current);
 root.querySelector("#profile-form").onsubmit=singlePortalAction(root.querySelector("#profile-form button"),async e=>{const d=Object.fromEntries(new FormData(e.currentTarget));if(profiles.some(p=>p.user_id===d.user_id&&p.role==="admin")){msg("Não é permitido converter um administrador em cliente neste formulário.",true);return;}if(!companies.some(c=>c.id===d.company_id&&c.active===true)){msg("Selecione uma empresa ativa.",true);return;}const {error}=await supabase.from("bd_profiles").upsert({user_id:d.user_id,full_name:d.full_name,role:"client",company_id:d.company_id,active:true});if(!current())return;if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);msg("Perfil de cliente vinculado.");},()=>msg("Não foi possível confirmar a operação. Confira os dados antes de tentar novamente.",true),current);
 root.querySelector("#project-form").onsubmit=singlePortalAction(root.querySelector("#project-form button"),async e=>{const d=Object.fromEntries(new FormData(e.currentTarget));if(!companies.some(c=>c.id===d.company_id&&c.active===true)){msg("Selecione uma empresa ativa.",true);return;}if(d.operational_project_id&&(!(operationalProjects||[]).some(p=>p.id===d.operational_project_id)||hasConflictingOperationalLink(projects,d.operational_project_id,d.company_id))){msg("O projeto operacional não está disponível ou já está vinculado a outra empresa.",true);return;}const {error}=await supabase.from("bd_portal_projects").insert({company_id:d.company_id,operational_project_id:d.operational_project_id||null,title:d.title,description:d.description||"",payload:{summary:d.payload||""},allow_downloads:e.currentTarget.allow_downloads.checked,published:e.currentTarget.published.checked});if(!current())return;if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);msg("Projeto salvo.");},()=>msg("Não foi possível confirmar a operação. Confira os dados antes de tentar novamente.",true),current);
 root.querySelectorAll("[data-publish]").forEach(b=>b.onclick=async()=>{if(!current())return;const {error}=await supabase.from("bd_portal_projects").update({published:b.dataset.value==="true"}).eq("id",b.dataset.publish);if(!current())return;if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);});
 root.querySelectorAll("[data-assign]").forEach(b=>b.onclick=async()=>{if(!current())return;const box=document.getElementById("assign-"+b.dataset.assign);box.hidden=!box.hidden;if(!box.hidden){const p=projects.find(x=>x.id===b.dataset.assign);const candidates=profiles.filter(x=>x.role==="client"&&x.company_id===p.company_id);const {data:access,error:accessError}=await supabase.from("bd_project_access").select("user_id,can_view,can_download").eq("project_id",p.id);if(!current()||!box.isConnected||box.hidden)return;if(accessError){box.textContent="Não foi possível consultar as permissões. Feche e abra novamente.";msg("Permissões não modificadas.",true);return;}box.innerHTML=candidates.map(c=>{const a=access?.find(x=>x.user_id===c.user_id);return `<label class="portal-check"><input type="checkbox" data-user="${c.user_id}" ${a?.can_view?"checked":""}> ${esc(c.full_name||c.user_id)} <input type="checkbox" data-download="${c.user_id}" ${a?.can_download?"checked":""}> Download</label>`}).join("")||"Não há usuários desta empresa vinculados.";const save=document.createElement("button");save.className="app-btn";save.textContent="Salvar permissões";save.onclick=singlePortalAction(save,async()=>{for(const c of candidates){if(!current()||!box.isConnected)return;const view=box.querySelector(`[data-user="${c.user_id}"]`).checked;const dl=view&&box.querySelector(`[data-download="${c.user_id}"]`).checked;if(view){const {error}=await supabase.from("bd_project_access").upsert({project_id:p.id,user_id:c.user_id,can_view:true,can_download:dl});if(error){msg(error.message,true);return;}}else{const {error}=await supabase.from("bd_project_access").delete().eq("project_id",p.id).eq("user_id",c.user_id);if(error){msg(error.message,true);return;}}}if(current())msg("Permissões atualizadas.");},()=>msg("Permissões não confirmadas. Consulte os vínculos antes de repetir.",true),current);box.append(save);}});
 root.querySelectorAll("[data-link-project]").forEach(b=>b.onclick=async()=>{if(!current())return;const select=document.getElementById("link-"+b.dataset.linkProject);const project=projects.find(p=>p.id===b.dataset.linkProject);if(!project||select.value&&(!(operationalProjects||[]).some(p=>p.id===select.value)||hasConflictingOperationalLink(projects,select.value,project.company_id,project.id))){msg("O projeto operacional não está disponível ou já está vinculado a outra empresa.",true);return;}const {error}=await supabase.from("bd_portal_projects").update({operational_project_id:select.value||null}).eq("id",b.dataset.linkProject);if(!current())return;if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);msg("Vínculo operacional atualizado.");});
 root.querySelectorAll("[data-upload]").forEach(b=>b.onclick=()=>{if(current())uploadArquivo(b.dataset.upload,root,user,profile);});
}

async function uploadArquivo(projectId,root,user,profile){
 const fileInput=document.createElement("input");fileInput.type="file";fileInput.accept=".pdf,image/*";fileInput.onchange=async()=>{const file=fileInput.files[0];if(!file)return;const path=`${projectId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;const {error:upErr}=await supabase.storage.from("bd-client-files").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});if(upErr){msg(upErr.message,true);return;}const {error:dbErr}=await supabase.from("bd_project_files").insert({project_id:projectId,label:file.name,storage_path:path,mime_type:file.type||"application/octet-stream",downloadable:true});if(dbErr){msg("Arquivo enviado, mas o registro falhou: "+dbErr.message,true);return;}msg("Arquivo enviado com sucesso.");};fileInput.click();
}

async function renderClient(root,user,profile){
 if(!root.isConnected)return;
 const current=beginPortalView(root);
 const unavailable = message => {
  root.innerHTML='<div class="app-panel"><p class="portal-msg error"></p><button class="app-btn secondary" id="portal-logout">Sair</button></div>';
  root.querySelector(".portal-msg").textContent=message;
  root.querySelector("#portal-logout").onclick=()=>sair(root);
 };
 if(!profile.company_id){unavailable("Sua conta não está vinculada a uma empresa. Solicite a regularização ao administrador.");return;}
 const [{data:company,error:companyError},{data:access,error:accessError}]=await Promise.all([
  supabase.from("bd_companies").select("id,name,active").eq("id",profile.company_id).maybeSingle(),
  supabase.from("bd_project_access").select("project_id,user_id,can_view,can_download").eq("user_id",user.id).eq("can_view",true)
 ]);
 if(!current())return;
 if(companyError||accessError||!company||company.active!==true){unavailable("Não foi possível confirmar a empresa e as permissões desta conta. Solicite acesso ao administrador.");return;}
 const permittedIds=(access||[]).filter(a=>a.user_id===user.id&&a.can_view===true).map(a=>a.project_id);
 let projects=[];
 if(permittedIds.length){
  const {data,error}=await supabase.from("bd_portal_projects").select("id,company_id,title,description,payload,published,allow_downloads,created_at").eq("company_id",profile.company_id).eq("published",true).in("id",permittedIds).order("created_at",{ascending:false});
  if(!current())return;
  if(error){unavailable("Não foi possível consultar os projetos autorizados.");return;}
  projects=(data||[]).filter(p=>clientProjectPermission(p,profile,access,company));
 }
 root.innerHTML=`<div class="portal-toolbar"><div><strong>${esc(profile.full_name||user.email)}</strong><span>Empresa: ${esc(company.name)}</span></div><button class="app-btn secondary" id="portal-logout">Sair</button></div><div id="portal-msg" class="portal-msg"></div><div class="portal-projects">${projects.length?projects.map(p=>`<article class="app-panel"><div class="portal-project-title"><div><h2>${esc(p.title)}</h2><small>${esc(company.name)}</small></div><span class="portal-status">Publicado</span></div><p>${esc(p.description)}</p>${p.payload?.summary?`<div class="portal-summary">${esc(p.payload.summary)}</div>`:""}<div class="portal-operational" id="operational-${esc(p.id)}"><small>Carregando acompanhamento operacional...</small></div><div class="portal-files" id="files-${esc(p.id)}"></div></article>`).join(""):"<div class='app-panel'>Nenhum projeto foi liberado para sua conta ainda.</div>"}</div>`;
 root.querySelector("#portal-logout").onclick=()=>sair(root);
 // Client-side filter of already authorized cards only. Never issue a broader query.
 if(projects.length>1){
  const filter=document.createElement("label");filter.className="portal-filter";
  const title=document.createElement("span");title.textContent="Pesquisar projetos publicados";
  const input=document.createElement("input");input.type="search";input.placeholder="Nome do projeto";
  const status=document.createElement("span");status.setAttribute("role","status");
  filter.append(title,input,status);
  const container=root.querySelector(".portal-projects");
  const cards=Array.from(container.querySelectorAll(":scope > article"));
  const norm=value=>String(value||"").normalize("NFD").replace(/\p{Diacritic}/gu,"").toLocaleLowerCase("pt-BR").trim();
  const draw=()=>{let count=0;cards.forEach((card,i)=>{card.hidden=!norm(projects[i]?.title).includes(norm(input.value));if(!card.hidden)count++;});status.textContent=count+" de "+cards.length+" projeto(s)";};
  input.addEventListener("input",draw);container.before(filter);draw();
 }
 for(const p of projects){
  if(!current())return;
  const permission=clientProjectPermission(p,profile,access,company);
  if(!permission)continue;
  const operationalBox=root.querySelector("#operational-"+p.id);
  const box=root.querySelector("#files-"+p.id);
  // Não consultar registros ou payloads operacionais diretamente. Não há
  // fallback para dados brutos se o serviço seguro estiver indisponível.
  const [{data:summary,error:summaryError},{data:files,error:filesError}]=await Promise.all([
   supabase.rpc("bd_client_operational_summary",{project_uuid:p.id}),
   supabase.from("bd_project_files").select("id,project_id,label,storage_path,mime_type,downloadable").eq("project_id",p.id)
  ]);
  if(!current())return;
  if(operationalBox){
   const groups=normalizeOperationalSummary(summary);
   operationalBox.innerHTML=`<div class="portal-operational-head"><strong>Acompanhamento operacional</strong></div>${summaryError?"<small>Resumo indisponível no momento. Consulte os documentos publicados.</small>":groups.length?groups.map(g=>`<section class="portal-operational-group"><h3>${esc(g.module)}</h3><div class="portal-operational-record"><div class="portal-operational-fields"><span><small>Registros cadastrados</small><strong>${g.count}</strong></span>${g.lastRecordedAt?`<span><small>Último registro</small><strong>${esc(fmt(g.lastRecordedAt))}</strong></span>`:""}</div></div></section>`).join(""):"<small>Nenhum indicador operacional disponível para este projeto.</small>"}`;
  }
  if(!box)continue;
  if(filesError){box.textContent="Não foi possível consultar os documentos autorizados.";continue;}
  const projectFiles=(files||[]).filter(f=>f.project_id===p.id);
  if(!projectFiles.length){box.innerHTML="<small>Nenhum documento anexado.</small>";continue;}
  for(const f of projectFiles){
   if(!canDownloadProjectFile(p,permission,f)){
    const item=document.createElement("span");item.className="portal-file-link";item.textContent=f.label+" · download não autorizado";box.append(item);continue;
   }
   const download=document.createElement("button");
   download.type="button";download.className="portal-file-link app-btn secondary";
   download.textContent=(f.mime_type==="application/pdf"?"PDF · ":"Arquivo · ")+f.label+" · baixar";
   download.onclick=async()=>{
    if(download.disabled||!current()||!download.isConnected)return;
    download.disabled=true;
    try{
     // A requisição autenticada revalida a política de Storage a cada download.
     const {data:blob,error}=await supabase.storage.from("bd-client-files").download(f.storage_path);
     if(!current()||!download.isConnected)return;
     if(error||!blob){msg("Download não autorizado ou arquivo indisponível.",true);return;}
     const url=URL.createObjectURL(blob);const a=document.createElement("a");
     a.href=url;a.download=f.label||"documento";a.rel="noopener";
     document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch{if(current())msg("Não foi possível baixar o arquivo.",true);}
    finally{download.disabled=false;}
   };
   box.append(download);
  }
 }
}
