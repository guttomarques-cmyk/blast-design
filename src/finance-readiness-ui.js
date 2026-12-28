import "./commercial.css";
import {supabase} from "./supabase.js";
const btn=document.querySelector("#verify-finance"),status=document.querySelector("#connection-status");
const official="https://blast-design-br.pages.dev";
if(location.origin!==official){btn.disabled=true;status.textContent="Verificação disponível apenas na versão oficial.";}
btn.addEventListener("click",async()=>{
 if(location.origin!==official)return;
 btn.disabled=true;status.textContent="Verificando conexão de leitura…";
 try {
  const {data,error}=await supabase.auth.getSession();
  const token=data?.session?.access_token;
  if(error||!token){status.textContent="Entre no aplicativo com a conta administrativa e volte a esta página.";return;}
  const res=await fetch("/api/comercial/diagnostico-financeiro",{headers:{authorization:"Bearer "+token},cache:"no-store",redirect:"error"});
  const result=await res.json();
  status.textContent=typeof result?.message==="string"?result.message:"Não foi possível confirmar o diagnóstico.";
 }catch{status.textContent="Conexão indisponível. Tente novamente com internet.";}
 finally{btn.disabled=false;}
});
