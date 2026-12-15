import { supabase } from "./supabase.js";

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
 const {data:{session}}=await supabase.auth.getSession();
 if(!session){ renderLogin(root); return; }
 await renderSession(root);
}

function renderLogin(root){
 root.innerHTML=`<div class="app-panel portal-login"><h2>Entrar no Portal</h2><p>Use o e-mail e a senha fornecidos pelo administrador do BLAST DESIGN.</p><form id="portal-login-form">
 <label class="app-field">E-mail<input name="email" type="email" autocomplete="username" required></label>
 <label class="app-field">Senha<input name="password" type="password" autocomplete="current-password" required></label>
 <div class="app-actions"><button class="app-btn" type="submit">Entrar</button></div></form><div id="portal-msg" class="portal-msg"></div></div>`;
 document.getElementById("portal-login-form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const {error}=await supabase.auth.signInWithPassword({email:f.get("email"),password:f.get("password")});if(error){msg(error.message,true);return;}await renderSession(root);};
}

async function renderSession(root){
 const {data:{user}}=await supabase.auth.getUser();
 const {data:profile,error}=await supabase.from("bd_profiles").select("user_id,full_name,role,company_id,active").eq("user_id",user.id).maybeSingle();
 if(error||!profile||!profile.active){await supabase.auth.signOut();renderLogin(root);msg("Perfil não configurado ou desativado. Solicite acesso ao administrador.",true);return;}
 if(profile.role==="admin"){await renderAdmin(root,user,profile);return;}
 await renderClient(root,user,profile);
}

async function sair(root){await supabase.auth.signOut();renderLogin(root);}

async function renderAdmin(root,user,profile){
 const [{data:companies,error:ce},{data:projects,error:pe},{data:profiles,error:ue},{data:operationalProjects,error:oe}] = await Promise.all([
  supabase.from("bd_companies").select("*").order("name"),
  supabase.from("bd_portal_projects").select("*,bd_companies(name)").order("created_at",{ascending:false}),
  supabase.from("bd_profiles").select("user_id,full_name,role,company_id,active").order("created_at",{ascending:false}),
  supabase.from("bd_operational_records").select("id,payload").eq("module","Projetos").order("created_at",{ascending:false})
 ]);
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
 <small>Ao vincular, os registros operacionais desse projeto poderão ser exibidos ao cliente autorizado.</small>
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
 document.getElementById("company-form").onsubmit=async e=>{e.preventDefault();const name=new FormData(e.currentTarget).get("name").trim();const {error}=await supabase.from("bd_companies").insert({name});if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);msg("Empresa cadastrada.");};
 document.getElementById("profile-form").onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget));const {error}=await supabase.from("bd_profiles").upsert({user_id:d.user_id,full_name:d.full_name,role:"client",company_id:d.company_id,active:true});if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);msg("Perfil de cliente vinculado.");};
 document.getElementById("project-form").onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget));const {error}=await supabase.from("bd_portal_projects").insert({company_id:d.company_id,operational_project_id:d.operational_project_id||null,title:d.title,description:d.description||"",payload:{summary:d.payload||""},allow_downloads:e.currentTarget.allow_downloads.checked,published:e.currentTarget.published.checked});if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);msg("Projeto salvo.");};
 root.querySelectorAll("[data-publish]").forEach(b=>b.onclick=async()=>{const {error}=await supabase.from("bd_portal_projects").update({published:b.dataset.value==="true"}).eq("id",b.dataset.publish);if(error){msg(error.message,true);return;}await renderAdmin(root,user,profile);});
 root.querySelectorAll("[data-assign]").forEach(b=>b.onclick=async()=>{const box=document.getElementById("assign-"+b.dataset.assign);box.hidden=!box.hidden;if(!box.hidden){const p=projects.find(x=>x.id===b.dataset.assign);const candidates=profiles.filter(x=>x.role==="client"&&x.company_id===p.company_id);const {data:access}=await supabase.from("bd_project_access").select("user_id,can_view,can_download").eq("project_id",p.id);box.innerHTML=candidates.map(c=>{const a=access?.find(x=>x.user_id===c.user_id);return `<label class="portal-check"><input type="checkbox" data-user="${c.user_id}" ${a?.can_view?"checked":""}> ${esc(c.full_name||c.user_id)} <input type="checkbox" data-download="${c.user_id}" ${a?.can_download?"checked":""}> Download</label>`}).join("")||"Não há usuários desta empresa vinculados.";const save=document.createElement("button");save.className="app-btn";save.textContent="Salvar permissões";save.onclick=async()=>{for(const c of candidates){const view=box.querySelector(`[data-user="${c.user_id}"]`).checked;const dl=box.querySelector(`[data-download="${c.user_id}"]`).checked;if(view){const {error}=await supabase.from("bd_project_access").upsert({project_id:p.id,user_id:c.user_id,can_view:true,can_download:dl});if(error){msg(error.message,true);return;}}else{const {error}=await supabase.from("bd_project_access").delete().eq("project_id",p.id).eq("user_id",c.user_id);if(error){msg(error.message,true);return;}}}msg("Permissões atualizadas.");};box.append(save);}});
 root.querySelectorAll("[data-link-project]").forEach(b=>b.onclick=async()=>{const select=document.getElementById("link-"+b.dataset.linkProject);const {error}=await supabase.from("bd_portal_projects").update({operational_project_id:select.value||null}).eq("id",b.dataset.linkProject);if(error){msg(error.message,true);return;}msg("Vínculo operacional atualizado.");});
 root.querySelectorAll("[data-upload]").forEach(b=>b.onclick=()=>uploadArquivo(b.dataset.upload,root,user,profile));
}

async function uploadArquivo(projectId,root,user,profile){
 const fileInput=document.createElement("input");fileInput.type="file";fileInput.accept=".pdf,image/*";fileInput.onchange=async()=>{const file=fileInput.files[0];if(!file)return;const path=`${projectId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;const {error:upErr}=await supabase.storage.from("bd-client-files").upload(path,file,{contentType:file.type||"application/octet-stream",upsert:false});if(upErr){msg(upErr.message,true);return;}const {error:dbErr}=await supabase.from("bd_project_files").insert({project_id:projectId,label:file.name,storage_path:path,mime_type:file.type||"application/octet-stream",downloadable:true});if(dbErr){msg("Arquivo enviado, mas o registro falhou: "+dbErr.message,true);return;}msg("Arquivo enviado com sucesso.");};fileInput.click();
}

async function renderClient(root,user,profile){
 if(!profile.company_id){
  root.innerHTML=`<div class="app-panel portal-msg error">Sua conta não está vinculada a uma empresa. Solicite a regularização ao administrador.</div>`;
  return;
 }
 // O portal do cliente é sempre limitado à empresa vinculada ao perfil autenticado.
 const {data:projects,error}=await supabase.from("bd_portal_projects").select("*,bd_companies(name),bd_project_files(*)").eq("company_id",profile.company_id).eq("published",true).order("created_at",{ascending:false});
 if(error){root.innerHTML=`<div class="app-panel portal-msg error">${esc(error.message)}</div>`;return;}
 root.innerHTML=`<div class="portal-toolbar"><div><strong>${esc(profile.full_name||user.email)}</strong><span>Empresa: carregando...</span></div><button class="app-btn secondary" id="portal-logout">Sair</button></div><div id="portal-msg" class="portal-msg"></div><div class="portal-projects">${projects?.length?projects.map(p=>`<article class="app-panel"><div class="portal-project-title"><div><h2>${esc(p.title)}</h2><small>${esc(p.bd_companies?.name||"")}</small></div><span class="portal-status">Publicado</span></div><p>${esc(p.description)}</p>${p.payload?.summary?`<div class="portal-summary">${esc(p.payload.summary)}</div>`:""}<div class="portal-operational" id="operational-${p.id}"><small>Carregando acompanhamento operacional...</small></div><div class="portal-files" id="files-${p.id}"></div></article>`).join(""):"<div class='app-panel'>Nenhum projeto foi liberado para sua conta ainda.</div>"}</div>`;
 document.getElementById("portal-logout").onclick=()=>sair(root);
 for(const p of projects||[]){
  const operationalBox=document.getElementById("operational-"+p.id);
  if(operationalBox){
   if(!p.operational_project_id){operationalBox.innerHTML="<div class='portal-summary'><strong>Acompanhamento operacional</strong><br><small>Este projeto ainda não foi vinculado a um projeto operacional.</small></div>";}
   else{
    const [{data:baseRecords,error:baseError},{data:childRecords,error:childError}]=await Promise.all([
     supabase.from("bd_operational_records").select("id,module,payload,created_at").eq("id",p.operational_project_id),
     supabase.from("bd_operational_records").select("id,module,payload,created_at").eq("project_id",p.operational_project_id).order("created_at",{ascending:false})
    ]);
    if(baseError||childError){operationalBox.innerHTML="<small>Não foi possível carregar os registros operacionais.</small>";}
    else{
     const records=[...(baseRecords||[]),...(childRecords||[])].filter(r=>r.module!=="Projetos"&&r.module!=="Configurações");
     const groups=["Bancadas","Perfuração","Carregamento","Equipe","Projeto Visual 2D e 3D"].map(module=>({module,items:records.filter(r=>r.module===module)})).filter(g=>g.items.length);
     const fieldLabels={codigo:"Código",bancada:"Bancada",data:"Data",material:"Material",frente:"Frente",altura:"Altura",largura:"Largura",comprimento:"Comprimento",diametro:"Diâmetro",profundidade:"Profundidade",quantidade:"Quantidade",equipamento:"Equipamento",responsavel:"Responsável",produto:"Produto",nome:"Nome",funcao:"Função",observacoes:"Observações"};
     operationalBox.innerHTML=`<div class="portal-operational-head"><strong>Acompanhamento operacional</strong><span>${records.length} registro(s)</span></div>${groups.length?groups.map(g=>`<section class="portal-operational-group"><h3>${esc(g.module)}</h3>${g.items.map(r=>{const entries=Object.entries(r.payload||{}).filter(([k,v])=>!["_id","_projectId","fotos"].includes(k)&&v!==""&&v!==null&&typeof v!=="object");const photos=Array.isArray(r.payload?.fotos)?r.payload.fotos.length:0;return `<div class="portal-operational-record"><div class="portal-operational-fields">${entries.map(([k,v])=>`<span><small>${esc(fieldLabels[k]||k)}</small><strong>${esc(v)}</strong></span>`).join("")}${photos?`<span><small>Fotos anexadas</small><strong>${photos}</strong></span>`:""}</div></div>`;}).join("")}</section>`).join(""):"<small>Nenhum registro operacional liberado para este projeto ainda.</small>"}`;
    }
   }
  }
  const {data:files}=await supabase.from("bd_project_files").select("*").eq("project_id",p.id);const box=document.getElementById("files-"+p.id);if(!box)continue;if(!files?.length){box.innerHTML="<small>Nenhum documento anexado.</small>";continue;}for(const f of files){const canDownload=!!p.allow_downloads&&!!f.downloadable;if(!canDownload){const item=document.createElement("span");item.className="portal-file-link";item.textContent=f.label+" · download não autorizado";box.append(item);continue;}const {data:link,error:linkErr}=await supabase.storage.from("bd-client-files").createSignedUrl(f.storage_path,600);if(linkErr)continue;const a=document.createElement("a");a.href=link.signedUrl;a.target="_blank";a.rel="noopener";a.textContent=(f.mime_type==="application/pdf"?"PDF · ":"Arquivo · ")+f.label+" · abrir/baixar";a.className="portal-file-link";box.append(a);}}
 const {data:company}=await supabase.from("bd_companies").select("name").eq("id",profile.company_id).maybeSingle();root.querySelector(".portal-toolbar span").textContent="Empresa: "+(company?.name||"");
}
