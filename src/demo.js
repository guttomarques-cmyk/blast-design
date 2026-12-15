import { supabase } from "./supabase.js";

const $ = (s,root=document) => root.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const DEMO_FLAG="bd-demo-active";
const DEMO_STORAGE_SESSION_KEY="bd-demo-storage-session";

function addStyles(){
 if($("#bd-demo-styles"))return;
 const link=document.createElement("link");link.id="bd-demo-styles";link.rel="stylesheet";link.href="/src/demo.css?v=20261215-4";document.head.append(link);
}
function lockPage(message){
 document.body.innerHTML=`<main class="bd-demo-expired"><div class="bd-demo-expired-card"><div class="bd-demo-mark">BLAST DESIGN</div><h1>Acesso demonstrativo encerrado</h1><p>${esc(message||"Este convite não está mais disponível.")}</p><a href="/" class="bd-demo-button">Voltar ao início</a></div></main>`;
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
 addStyles();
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
  <div class="bd-demo-kicker">GESTÃO DE ACESSOS</div><h2 id="bd-demo-title">Criar acesso provisório</h2>
  <p>Gere um login e uma senha para o cliente entrar pela tela normal do BLAST DESIGN. O acesso expira automaticamente.</p>
  <div class="bd-temp-access">
   <form id="bd-visitor-create">
    <label>Nome do cliente<input name="full_name" maxlength="100" placeholder="Ex.: Pedreira Exemplo" required></label>
    <label>Validade<select name="duration"><option value="15">15 minutos</option><option value="30">30 minutos</option><option value="60" selected>1 hora</option><option value="240">4 horas</option><option value="1440">1 dia</option><option value="4320">3 dias</option></select></label>
    <button class="bd-demo-button" type="submit">＋ Criar login e senha</button>
   </form>
   <div id="bd-visitor-created" hidden></div>
  </div>
  <small class="bd-demo-note">O visitante acessa os módulos em ambiente isolado. Os registros de demonstração ficam somente no aparelho e não alteram os dados reais.</small>
 </section>`;
 document.body.append(modal);
 $(".bd-demo-close",modal).onclick=()=>modal.remove();
 modal.addEventListener("click",e=>{if(e.target===modal)modal.remove();});
 const visitorForm=$("#bd-visitor-create",modal),visitorCreated=$("#bd-visitor-created",modal);
 visitorForm.onsubmit=async e=>{
  e.preventDefault();
  const button=visitorForm.querySelector('button[type="submit"]');
  const values=new FormData(visitorForm);
  button.disabled=true;button.textContent="Criando acesso...";
  visitorCreated.hidden=true;
  const {data,error}=await supabase.functions.invoke("create-temporary-visitor",{body:{full_name:String(values.get("full_name")||"").trim(),duration_minutes:Number(values.get("duration"))}});
  button.disabled=false;button.textContent="＋ Criar login e senha";
  if(error||data?.error){
   visitorCreated.hidden=false;
   visitorCreated.innerHTML='<p class="error">'+esc(data?.error||error?.message||"Não foi possível criar o acesso.")+'</p>';
   return;
  }
  const expires=new Date(data.expires_at).toLocaleString("pt-BR");
  const credentials="BLAST DESIGN · Acesso visitante\nCliente: "+data.full_name+"\nLogin: "+data.email+"\nSenha: "+data.password+"\nVálido até: "+expires;
  visitorCreated.hidden=false;
  visitorCreated.innerHTML='<div class="bd-demo-created-card"><b>Login provisório criado</b><label>Login<input readonly value="'+esc(data.email)+'"></label><label>Senha<input readonly value="'+esc(data.password)+'"></label><small>Válido até '+esc(expires)+'</small><div><button type="button" class="bd-demo-button" id="bd-visitor-copy">Copiar login e senha</button></div></div>';
  $("#bd-visitor-copy",visitorCreated).onclick=async()=>{
   try{await navigator.clipboard.writeText(credentials);$("#bd-visitor-copy",visitorCreated).textContent="Credenciais copiadas!";}
   catch{$("#bd-visitor-copy",visitorCreated).textContent="Selecione e copie os campos acima.";}
  };
 };
}
async function init(){
 const params=new URLSearchParams(location.search),token=params.get("demo");
 if(token){await startDemo(token);return;}
 addStyles();
 const button=document.createElement("button");button.type="button";button.id="open-demo-invites";button.className="app-btn secondary";button.textContent="Acessos temporários";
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
  try{openAdminPanel();}
  catch(error){console.error("Falha ao abrir Convites demo:",error);alert("Erro ao abrir Convites demo. Consulte o console para detalhes.");}
 },true);

 // O login principal acontece em main.js. A versão anterior verificava a sessão
 // antes desse login e, por isso, deixava o botão oculto após a autenticação.
 let checkInProgress=false;
 async function syncAdminButton(userId){
  if(checkInProgress)return;
  if(!userId){button.hidden=true;return;}
  checkInProgress=true;
  try{
   const {data:profile,error}=await supabase.from("bd_profiles").select("role,active").eq("user_id",userId).maybeSingle();
   button.hidden=!!error||profile?.role!=="admin"||profile?.active!==true;
  }catch{
   button.hidden=true;
  }finally{
   checkInProgress=false;
  }
 }
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
  if(event==="SIGNED_OUT"){button.hidden=true;return;}
  if(event==="SIGNED_IN"||event==="TOKEN_REFRESHED"||event==="INITIAL_SESSION"){
   const userId=session?.user?.id;
   Promise.resolve().then(()=>syncAdminButton(userId));
  }
 });
 const {data:{session}}=await supabase.auth.getSession();
 await syncAdminButton(session?.user?.id);
 await import("./main.js");
 window.addEventListener("pagehide",()=>subscription.unsubscribe(),{once:true});
}
init();
