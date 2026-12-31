import { supabase } from "./supabase.js";
import { isConfirmedEmailIdentity } from "./workspace-session.js";
import "./demo.css";
import { bindDemoInviteCreate } from "./demo-invite-create.js";

const $ = (s,root=document) => root.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const DEMO_FLAG="bd-demo-active";
const DEMO_STORAGE_SESSION_KEY="bd-demo-storage-session";


function lockPage(message){
 document.body.innerHTML=`<main class="bd-demo-expired"><div class="bd-demo-expired-card"><div class="bd-demo-mark">BLAST 360</div><h1>Acesso demonstrativo encerrado</h1><p>${esc(message||"Este convite não está mais disponível.")}</p><a href="/" class="bd-demo-button">Voltar ao início</a></div></main>`;
}
function isolateLocalData(){
 // Não limpa o LocalStorage: ele também pode conter a sessão do Supabase.
 // O isolamento dos dados operacionais é feito pelo namespace exclusivo do IndexedDB.
 sessionStorage.setItem(DEMO_FLAG,"1");
 sessionStorage.setItem(DEMO_STORAGE_SESSION_KEY,crypto.randomUUID?.()||("demo-"+Date.now()+"-"+Math.random().toString(36).slice(2)));
}
function restoreLocalData(){
 if(sessionStorage.getItem(DEMO_FLAG)!=="1")return;
 sessionStorage.removeItem(DEMO_FLAG);
 sessionStorage.removeItem(DEMO_STORAGE_SESSION_KEY);
}
async function startDemo(token){
 let result=await supabase.rpc("bd_redeem_demo_invite",{p_token:token});
 if(result.error||!result.data?.valid){restoreLocalData();lockPage("O convite é inválido, já foi cancelado ou expirou.");return;}
 isolateLocalData();
 await import("./main.js");
 const expiry=new Date(result.data.expires_at).getTime();
 document.body.classList.add("bd-demo-mode");
 const banner=document.createElement("div");banner.className="bd-demo-banner";banner.id="bd-demo-banner";
 banner.innerHTML='<span><b>ACESSO DEMONSTRATIVO</b> · Dados isolados deste navegador</span><strong id="bd-demo-clock">--:--</strong>';
 document.body.prepend(banner);
 const portal=$("#open-client-portal");if(portal)portal.remove();
 let stopped=false;
 const finish=()=>{if(stopped)return;stopped=true;restoreLocalData();lockPage("O tempo desta demonstração terminou. Para continuar, solicite um novo convite ao administrador.");};
 const tick=async()=>{
  if(stopped)return;
  const remaining=expiry-Date.now();
  if(remaining<=0){finish();return;}
  const minutes=Math.floor(remaining/60000),seconds=Math.floor((remaining%60000)/1000);
  const clock=$("#bd-demo-clock");if(clock)clock.textContent=String(minutes).padStart(2,"0")+":"+String(seconds).padStart(2,"0");
  if(remaining<60000)banner.classList.add("warning");
  if(Math.floor(remaining/1000)%15===0){
   const check=await supabase.rpc("bd_check_demo_invite",{p_token:token});
   if(check.error||!check.data?.valid){finish();return;}
  }
 };
 await tick();const timer=setInterval(tick,1000);
 window.addEventListener("pagehide",()=>{clearInterval(timer);restoreLocalData();},{once:true});
}
function openAdminPanel(){
 const old=$("#bd-demo-modal");if(old){old.remove();return;}
 const modal=document.createElement("div");modal.id="bd-demo-modal";modal.className="bd-demo-modal";
 modal.innerHTML=`<section class="bd-demo-dialog" role="dialog" aria-modal="true" aria-labelledby="bd-demo-title">
  <button class="bd-demo-close" type="button" aria-label="Fechar">×</button>
  <div class="bd-demo-kicker">GESTÃO DE ACESSOS</div><h2 id="bd-demo-title">Convites de demonstração</h2>
  <p>Crie um link temporário para apresentar o BLAST 360 sem cadastrar um cliente.</p>
  <form id="bd-demo-create"><label>Duração do acesso<select name="duration"><option value="10">10 minutos</option><option value="15" selected>15 minutos</option><option value="30">30 minutos</option></select></label><button id="bd-demo-generate" class="bd-demo-button" type="button">＋ Gerar convite</button></form>
  <div id="bd-demo-created" role="status" aria-live="polite" hidden></div>
  <div class="bd-demo-list-head"><strong>Convites recentes</strong><button type="button" id="bd-demo-refresh">Atualizar</button></div>
  <div id="bd-demo-list"><p class="muted">Carregando convites...</p></div>
  <small class="bd-demo-note">O tempo começa no primeiro acesso. Cada convite pode ser usado em uma demonstração por vez; o link é individual e pode ser cancelado.</small>
 </section>`;
 document.body.append(modal);
 $(".bd-demo-close",modal).onclick=()=>modal.remove();
 modal.addEventListener("click",e=>{if(e.target===modal)modal.remove();});
 const list=$("#bd-demo-list",modal),created=$("#bd-demo-created",modal);
 async function refresh(){
  const {data,error}=await supabase.rpc("bd_list_demo_invites");
  if(error){list.innerHTML='<p class="error">Não foi possível carregar. Execute a migração de convites no Supabase.</p>';return;}
  list.innerHTML=data?.length?data.map(i=>{
   const status=i.revoked_at?"Cancelado":!i.first_used_at?"Aguardando primeiro acesso":new Date(i.expires_at)<=new Date()?"Expirado":"Em demonstração";
   return `<article class="bd-demo-invite"><div><b>${i.duration_minutes} min</b><small>${new Date(i.created_at).toLocaleString("pt-BR")}</small><span>${status}</span></div>${!i.revoked_at&&(!i.expires_at||new Date(i.expires_at)>new Date())?`<button type="button" data-revoke="${i.id}">Cancelar</button>`:""}</article>`;
  }).join(""):'<p class="muted">Nenhum convite criado ainda.</p>';
  list.querySelectorAll("[data-revoke]").forEach(b=>b.onclick=async()=>{b.disabled=true;const {error}=await supabase.rpc("bd_revoke_demo_invite",{p_invite_id:b.dataset.revoke});if(error){b.disabled=false;alert(error.message);return;}await refresh();});
 }
 $("#bd-demo-refresh",modal).onclick=refresh;
 const form=$("#bd-demo-create",modal),generate=$("#bd-demo-generate",modal);
 bindDemoInviteCreate({
  form,button:generate,
  requestInvite:(duration,signal)=>supabase.rpc("bd_create_demo_invite",{p_duration_minutes:duration}).abortSignal(signal),
  onPending:()=>{
   generate.textContent="Gerando...";
   created.hidden=false;
   created.textContent="Gerando convite. Aguarde a confirmação do servidor...";
  },
  onSuccess:(data,duration)=>{
   const url=new URL(location.pathname,location.origin);url.searchParams.set("demo",data.token);
   created.hidden=false;
   created.innerHTML=`<div class="bd-demo-created-card"><b>Convite criado · ${duration} minutos</b><input readonly value="${esc(url.href)}" aria-label="Link do convite"><div><button type="button" id="bd-demo-copy" class="bd-demo-button">Copiar link</button><a target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent("Conheça o BLAST 360 por este acesso demonstrativo: "+url.href)}">Enviar pelo WhatsApp ↗</a></div></div>`;
   generate.textContent="＋ Gerar convite";
   $("#bd-demo-copy",created).onclick=async()=>{try{await navigator.clipboard.writeText(url.href);$("#bd-demo-copy",created).textContent="Link copiado!";}catch{$("input",created).select();document.execCommand("copy");$("#bd-demo-copy",created).textContent="Link copiado!";}};
   refresh().catch(()=>{list.textContent="Convite criado, mas a lista não pôde ser atualizada. Use Atualizar.";});
  },
  onFailure:error=>{
   generate.textContent="＋ Gerar convite";
   created.hidden=false;
   const message=document.createElement("p");message.className="error";
   const code=String(error?.code||"").replace(/[^a-zA-Z0-9_]/g,"").slice(0,40);
   message.textContent=code==="demo_timeout"
    ?"O servidor não confirmou a criação a tempo. Atualize os convites recentes antes de tentar novamente."
    :code==="42501"||code==="PGRST301"
    ?"Não foi possível autorizar a criação. Entre novamente com o perfil administrador."
    :code==="invalid_duration"?"Selecione 10, 15 ou 30 minutos."
    :code==="invalid_response"?"O servidor não retornou um link válido. Confira os convites recentes."
    :"Não foi possível criar o convite. Verifique a conexão e tente novamente."+(code?" (Código "+code+")":"");
   created.replaceChildren(message);
  }
 });
 refresh();
}
async function init(){
 const params=new URLSearchParams(location.search),token=params.get("demo");
 if(token){await startDemo(token);return;}
 const button=document.createElement("button");button.type="button";button.id="open-demo-invites";button.className="app-btn secondary";button.textContent="Convites demo";
 const actions=$(".bd-top-actions");if(actions)actions.insertBefore(button,$("#open-client-portal",actions));
 button.hidden=true;
 // Captura no documento antes dos handlers globais da aplicação.
 // O botão é criado dinamicamente; este listener delegado permanece válido após atualizações da interface.
 document.addEventListener("click",event=>{
  const target=event.target;
  const trigger=target instanceof Element?target.closest("#open-demo-invites"):null;
  if(!trigger)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if(button.hidden)return;
  try{openAdminPanel();}
  catch(error){console.error("Falha ao abrir Convites demo:",error);alert("Erro ao abrir Convites demo. Consulte o console para detalhes.");}
 },true);

 // O login principal acontece em main.js. A versão anterior verificava a sessão
 // antes desse login e, por isso, deixava o botão oculto após a autenticação.
 let checkVersion=0;
 function syncAdminButton(user){
  const version=++checkVersion;
  button.hidden=true;
  if(!isConfirmedEmailIdentity(user))return Promise.resolve();
  // Defer database reads until the Auth callback has released the SDK lock.
  // Older responses must not show an admin control for a different identity.
  return Promise.resolve().then(async()=>{
   if(version!==checkVersion)return;
   try{
    const {data:profile,error}=await supabase.from("bd_profiles").select("role,active").eq("user_id",user.id).maybeSingle();
    if(version===checkVersion)button.hidden=!!error||profile?.role!=="admin"||profile?.active!==true;
   }catch{
    if(version===checkVersion)button.hidden=true;
   }
  });
 }
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
  if(event==="SIGNED_OUT"){syncAdminButton(null);return;}
  if(["SIGNED_IN","TOKEN_REFRESHED","INITIAL_SESSION","USER_UPDATED","PASSWORD_RECOVERY"].includes(event)){
   syncAdminButton(event==="PASSWORD_RECOVERY"?null:session?.user);
  }
 });
 const {data:{session}}=await supabase.auth.getSession();
 await syncAdminButton(session?.user);
 await import("./main.js");
 window.addEventListener("pagehide",()=>subscription.unsubscribe(),{once:true});
}
init();

