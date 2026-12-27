import { requireFragmentationAdmin } from "../../_lib/fragmentation-auth.js";

import {isSandboxOrigin} from "../../../src/commercial-sandbox-origin.js";
import {sandboxLifecycleSettings,rpc} from "./webhook.js";

const SANDBOX = "https://api-sandbox.asaas.com/v3";
const headers = {"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const state=(status,message,http=200,connected=false,extra={})=>json({environment:"sandbox",status,connected,checkoutEnabled:false,message,...extra},http);

// Read-only preflight can verify a dedicated secret before enabling any writes.
// The override is local to the settings check; it does not enable the webhook or cron.
async function isolatedDatabaseStatus(env){
  const ctx=sandboxLifecycleSettings({...env,BD_SANDBOX_LIFECYCLE_ENABLED:"1"});
  if(!ctx)return "not_configured";
  try{
    const result=await rpc(ctx,"bd_sb_reconciliation_health",{});
    const keys=["pending_events","retry_events","stale_tenants","refresh_due"];
    return keys.every(k=>Number.isSafeInteger(result?.[k])&&result[k]>=0)?"verified":"unavailable";
  }catch{return "unavailable";}
}

// Read-only diagnostic. The browser cannot choose the destination or operation.
// Never forward provider bodies, tokens, balances, or customer information.
export async function onRequestGet({request,env}){
  if(!isSandboxOrigin(new URL(request.url).origin))return state("preview_only","Diagnóstico disponível exclusivamente na prévia de homologação.",404);
  const authorization=await requireFragmentationAdmin(request);
  if(!authorization.ok){
    const status=authorization.response.status;
    return state("unauthorized",status===401?"Entre com sua conta administrativa.":status===403?"Somente administradores ativos podem testar a conexão.":"Não foi possível confirmar a autorização.",status);
  }
  const key=typeof env.ASAAS_API_KEY==="string"?env.ASAAS_API_KEY.trim():"";
  if(!key) return state("missing_secret","Segredo ASAAS_API_KEY não configurado neste ambiente.",503);
  const url=typeof env.ASAAS_API_URL==="string"?env.ASAAS_API_URL.trim().replace(/\/$/,""):"";
  if(url!==SANDBOX) return state("sandbox_required","O diagnóstico exige a URL oficial do Asaas Sandbox. Produção e URLs alternativas são bloqueadas.",503);
  try{
    const response=await fetch(SANDBOX+"/subscriptions?limit=1&offset=0",{
      method:"GET",
      headers:{accept:"application/json","access_token":key,"User-Agent":"BLAST-DESIGN-Sandbox"},
      redirect:"manual",
      signal:AbortSignal.timeout(8000)
    });
    if(!response.ok){
      // Discard the provider body; errors can contain sensitive details.
      if(response.body) await response.body.cancel().catch(()=>{});
      if(response.status===401||response.status===403) return state("credential_rejected","O Asaas recusou a chave ou a permissão de consulta de assinaturas.",502);
      if(response.status===429) return state("rate_limited","Limite de consultas atingido. Tente novamente mais tarde.",503);
      return state("provider_error","O Asaas não confirmou a consulta de teste.",502);
    }
    const result=await response.json();
    if(result?.object!=="list"||!Array.isArray(result.data)) return state("invalid_response","A resposta do Asaas não confirmou uma listagem válida.",502);
    return state("connected","Conexão autenticada com o Asaas Sandbox confirmada. Nenhuma cobrança foi criada.",200,true,{isolatedDatabaseStatus:await isolatedDatabaseStatus(env)});
  }catch(error){
    if(error?.name==="TimeoutError"||error?.name==="AbortError") return state("timeout","Tempo de consulta esgotado. Tente novamente.",504);
    return state("unavailable","Não foi possível concluir a consulta ao Asaas Sandbox.",502);
  }
}
