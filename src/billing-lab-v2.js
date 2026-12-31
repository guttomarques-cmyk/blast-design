import {supabase} from "./supabase.js";
const $=id=>document.getElementById(id), status=$("status"), login=$("login"), controls=$("controls"), link=$("checkout");
const ORIGIN="https://lab-billing-v2.blast-design-br.pages.dev";
const checkout=/^https:\/\/sandbox\.asaas\.com\/checkoutSession\/show\?id=[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function clearLink(){link.hidden=true;link.removeAttribute("href");}
function message(value){status.textContent=value;}
function busy(value){document.querySelectorAll("button").forEach(b=>b.disabled=value);}
function showUser(session){login.hidden=!!session;controls.hidden=!session;clearLink();message(session?"Sessão ativa. Verifique a conexão Sandbox.":"Entre com a conta administrativa autorizada.");}
async function execute(action){
 busy(true);message("Consultando ambiente de teste...");
 try{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session){showUser(null);return;}
  const response=await fetch("/api/comercial/homologar-ciclo-v2",{method:action==="health"?"GET":"POST",headers:{Authorization:"Bearer "+data.session.access_token,...(action==="health"?{}:{"content-type":"application/json"})},...(action==="health"?{}:{body:JSON.stringify({action})}),cache:"no-store",redirect:"error"});
  const result=await response.json();
  if(result.environment!=="sandbox"||result.productionAccessGranted!==false)throw Error("unexpected_response");
  message(JSON.stringify({http:response.status,...result},null,2));
  clearLink();if(response.ok&&typeof result.checkoutUrl==="string"&&checkout.test(result.checkoutUrl)){link.href=result.checkoutUrl;link.hidden=false;}
 }catch{message("A solicitação não foi confirmada. Verifique a conexão antes de repetir.");}finally{busy(false);}
}
if(location.origin!==ORIGIN){message("Laboratório disponível somente na prévia autorizada.");}
else{
 supabase.auth.getSession().then(({data})=>showUser(data.session)).catch(()=>message("Não foi possível verificar a sessão."));
 $("login-form").addEventListener("submit",async e=>{e.preventDefault();busy(true);const f=new FormData(e.target);try{const {data,error}=await supabase.auth.signInWithPassword({email:String(f.get("email")).trim(),password:String(f.get("password"))});e.target.reset();if(error||!data.session){message("Não foi possível entrar. Confira as credenciais.");return;}showUser(data.session);}catch{message("Falha na autenticação.");}finally{busy(false);}});
 $("logout").addEventListener("click",async()=>{busy(true);try{await supabase.auth.signOut();showUser(null);}finally{busy(false);}});
 document.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",()=>execute(b.dataset.action)));
}