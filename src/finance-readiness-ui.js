import "./commercial.css";
import {supabase} from "./supabase.js";
import {createAdminSessionGuard} from "./admin-session-guard.js";
const btn=document.querySelector("#verify-finance"),status=document.querySelector("#connection-status");
const official="https://blast-design-br.pages.dev";
if(location.origin!==official){btn.disabled=true;status.textContent="Verificação disponível apenas na versão oficial.";}
const guard=createAdminSessionGuard(()=>{
 btn.disabled=location.origin!==official;
 status.textContent="Entre novamente ou verifique a conexão.";
});
supabase.auth.onAuthStateChange((event,session)=>guard.authChange(event,session));
window.addEventListener("pagehide",guard.invalidate);
btn.addEventListener("click",async()=>{
 if(location.origin!==official)return;
 const ticket=guard.begin();if(!ticket)return;
 btn.disabled=true;status.textContent="Verificando conexão de leitura…";
 try {
  const {data,error}=await supabase.auth.getSession();
  const token=data?.session?.access_token;
  if(!guard.current(ticket))return;
  if(error||!guard.bind(ticket,data?.session)){status.textContent="Entre no aplicativo com a conta administrativa e volte a esta página.";return;}
  const res=await fetch("/api/comercial/diagnostico-financeiro",{headers:{authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal:ticket.controller.signal});
  const result=await res.json();
  if(!guard.current(ticket))return;
  status.textContent=typeof result?.message==="string"?result.message:"Não foi possível confirmar o diagnóstico.";
 }catch{if(guard.current(ticket))status.textContent="Conexão indisponível. Tente novamente com internet.";}
 finally{if(guard.finish(ticket))btn.disabled=location.origin!==official;}
});
