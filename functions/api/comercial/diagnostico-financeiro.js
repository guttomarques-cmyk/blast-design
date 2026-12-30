import { requireFragmentationAdmin } from "../../_lib/fragmentation-auth.js";

const OFFICIAL_ORIGIN = "https://blast-design-br.pages.dev";
const ENDPOINT = "https://api.asaas.com/v3/subscriptions?limit=1&offset=0";
const CHECKOUT_KEY_PROBE = "https://api.asaas.com/v3/payments?limit=1&offset=0";
const headers = {"content-type":"application/json; charset=utf-8","cache-control":"private, no-store, max-age=0","x-content-type-options":"nosniff","vary":"Authorization"};
function state(status,message,http=200,connected=false,checkoutCredentialStatus="not_checked"){
 return new Response(JSON.stringify({environment:"production",status,connected,checkoutEnabled:false,checkoutCredentialStatus,message}),{status:http,headers:{...headers,...(http===405?{Allow:"GET"}:{})}});
}

// Only probes the separate checkout credential with a fixed GET. A successful
// GET verifies authentication, NOT CHECKOUT:WRITE or a successful sale.
async function checkCheckoutCredential(env,readKey,fetchImpl){
 const checkoutKey=typeof env.BD_ASAAS_PRODUCTION_CHECKOUT_KEY==="string"?env.BD_ASAAS_PRODUCTION_CHECKOUT_KEY.trim():"";
 if(!checkoutKey)return "missing";
 if(!checkoutKey.startsWith("$aact_prod_")||checkoutKey===readKey||checkoutKey===env.ASAAS_API_KEY?.trim())return "invalid";
 try{
  const res=await fetchImpl(CHECKOUT_KEY_PROBE,{method:"GET",redirect:"manual",headers:{accept:"application/json",access_token:checkoutKey,"User-Agent":"BLAST-360-Checkout-Key-Readiness"},signal:AbortSignal.timeout(8000)});
  if(!res.ok){await res.body?.cancel().catch(()=>{});return [401,403].includes(res.status)?"rejected":"unavailable";}
  const body=await res.json();
  return body?.object==="list"&&Array.isArray(body.data)?"authenticated":"unavailable";
 }catch{return "unavailable";}
}
const checkoutMessages=Object.freeze({
 missing:"Falta configurar a credencial separada de contratação.",
 invalid:"A credencial de contratação deve ser distinta e de produção.",
 rejected:"O Asaas recusou a credencial de contratação.",
 unavailable:"Não foi possível autenticar a credencial de contratação.",
 authenticated:"Credencial separada de contratação autenticada por consulta. A escrita e a venda ainda não foram homologadas."
});

// Read-only production connectivity check. Never writes to Asaas or Supabase.
// A dedicated least-privilege key is not shared with the sandbox.
export async function checkProductionFinance({request,env={},fetchImpl=fetch}){
 if(new URL(request.url).origin!==OFFICIAL_ORIGIN)return state("production_only","Diagnóstico restrito à versão oficial.",404);
 if(request.method!=="GET")return state("method_not_allowed","Apenas consulta é permitida.",405);
 const auth=await requireFragmentationAdmin(request,fetchImpl);
 if(!auth.ok)return state("unauthorized","Entre com uma conta administrativa ativa.",auth.response.status);
 const key=typeof env.BD_ASAAS_PRODUCTION_READ_KEY==="string"?env.BD_ASAAS_PRODUCTION_READ_KEY.trim():"";
 if(!key)return state("missing_production_key","Chave de produção dedicada ainda não configurada.",503);
 if(!key.startsWith("$aact_prod_"))return state("invalid_environment","A credencial não pertence ao ambiente de produção.",503);
 try {
  const res=await fetchImpl(ENDPOINT,{method:"GET",redirect:"manual",headers:{accept:"application/json",access_token:key,"User-Agent":"BLAST-DESIGN-Finance-Readiness"},signal:AbortSignal.timeout(8000)});
  if(!res.ok){
   if(res.body)await res.body.cancel().catch(()=>{});
   if(res.status===401||res.status===403)return state("credential_rejected","Chave de produção recusada ou sem permissão de leitura de assinaturas.",502);
   if(res.status===429)return state("rate_limit","Limite de consultas atingido.",503);
   return state("provider_error","Asaas não confirmou a consulta.",502);
  }
  const data=await res.json();
  if(data?.object!=="list"||!Array.isArray(data?.data))return state("invalid_response","Resposta do Asaas não reconhecida.",502);
  // No customer data, identifiers, totals, provider bodies or credentials leave the server.
  const checkoutStatus=await checkCheckoutCredential(env,key,fetchImpl);
  return state("connected","Conexão de leitura com Asaas Produção confirmada. "+checkoutMessages[checkoutStatus]+" Cobrança permanece desativada.",200,true,checkoutStatus);
 }catch{
  return state("unavailable","Não foi possível confirmar a conexão de leitura com o Asaas.",502);
 }
}
export async function onRequest({request,env}){return checkProductionFinance({request,env});}
