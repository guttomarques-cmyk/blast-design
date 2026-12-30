import {requireFragmentationAdmin} from "../../_lib/fragmentation-auth.js";

const ORIGIN="https://blast-design-br.pages.dev", ASAAS="https://api.asaas.com/v3";
const GROUP="BLAST DESIGN - Administrativo", LIMIT=25, MAX_OFFSET=10000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUB=/^sub_[a-zA-Z0-9_-]{3,80}$/;
const PAY=/^pay_[a-zA-Z0-9_-]{3,80}$/;
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store, max-age=0","x-content-type-options":"nosniff","vary":"Authorization"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...HEADERS,...(status===405?{Allow:"GET"}:{})}});
const fail=(status,message)=>json({message,accessGranted:false},status);
const oneOf=(value,values)=>values.includes(value)?value:"UNKNOWN";
const date=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null;
const cents=value=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1e8?Math.round(value*100):null;
const cycles=["WEEKLY","BIWEEKLY","MONTHLY","BIMONTHLY","QUARTERLY","SEMIANNUALLY","YEARLY"];
const subs=["ACTIVE","EXPIRED","INACTIVE"];
const pays=["PENDING","RECEIVED","CONFIRMED","OVERDUE","REFUNDED","RECEIVED_IN_CASH","REFUND_REQUESTED","REFUND_IN_PROGRESS","CHARGEBACK_REQUESTED","CHARGEBACK_DISPUTE","AWAITING_CHARGEBACK_REVERSAL","DUNNING_REQUESTED","DUNNING_RECEIVED","AWAITING_RISK_ANALYSIS"];
function subscription(row){
 if(!row||!SUB.test(row.id||""))return null;
 return {id:row.id,status:row.deleted===true?"DELETED":oneOf(row.status,subs),cycle:oneOf(row.cycle,cycles),valueCents:cents(row.value),nextDueDate:date(row.nextDueDate),created:date(row.dateCreated)};
}
function payment(row,id){
 if(!row||!PAY.test(row.id||"")||(row.subscription!=null&&row.subscription!==id))return null;
 return {id:row.id,status:oneOf(row.status,pays),valueCents:cents(row.value),dueDate:date(row.dueDate),paymentDate:date(row.paymentDate)};
}
async function getList(fetchImpl,key,path){
 const response=await fetchImpl(ASAAS+path,{method:"GET",redirect:"manual",headers:{accept:"application/json",access_token:key,"User-Agent":"BLAST-DESIGN-Admin-Billing"},signal:AbortSignal.timeout(8000)});
 if(!response.ok){if(response.body)await response.body.cancel().catch(()=>{});return {error:response.status};}
 const body=await response.json();
 if(body?.object!=="list"||!Array.isArray(body.data)||body.data.length>100)return {error:502};
 return {data:body.data,hasMore:body.hasMore===true,total:Number.isSafeInteger(body.totalCount)&&body.totalCount>=0?body.totalCount:null};
}
const providerError=code=>code===401||code===403?fail(502,"A credencial financeira está vencida ou sem permissão de consulta."):code===429?fail(503,"Limite de consultas do Asaas atingido."):fail(502,"O Asaas não confirmou a consulta. Nenhum registro foi alterado.");

// This API is an administrative read-only view. It does not create, modify or
// cancel charges, does not mutate Supabase and cannot grant any technical access.
// Native Asaas is the only place where the owner approves real financial changes.
export async function adminBilling({request,env={},fetchImpl=fetch}){
 const url=new URL(request.url);
 if(url.origin!==ORIGIN)return fail(404,"Disponível somente no domínio oficial.");
 if(request.method!=="GET")return fail(405,"Consulta somente leitura.");
 const auth=await requireFragmentationAdmin(request,fetchImpl);
 if(!auth.ok)return fail(auth.response.status,"Acesso reservado ao administrador financeiro.");
 const owner=typeof env.BD_BILLING_ADMIN_ID==="string"?env.BD_BILLING_ADMIN_ID.trim():"";
 if(!UUID.test(owner)||auth.userId!==owner)return fail(403,"Acesso reservado ao responsável financeiro autorizado.");
 const key=(typeof env.BD_ASAAS_BILLING_READ_KEY==="string"?env.BD_ASAAS_BILLING_READ_KEY.trim():"")||(typeof env.BD_ASAAS_PRODUCTION_READ_KEY==="string"?env.BD_ASAAS_PRODUCTION_READ_KEY.trim():"");
 if(!key.startsWith("$aact_prod_"))return fail(503,"Credencial de produção para consulta não configurada.");
const offsetRaw=url.searchParams.get("offset")||"0",requested=url.searchParams.get("subscription");
 if(!/^\d{1,5}$/.test(offsetRaw)||Number(offsetRaw)>MAX_OFFSET||Number(offsetRaw)%LIMIT!==0||(requested!==null&&!SUB.test(requested)))return fail(400,"Consulta inválida.");
 const offset=Number(offsetRaw),params=new URLSearchParams({customerGroupName:GROUP,includeDeleted:"true",limit:String(LIMIT),offset:String(offset)});
 try{
  const result=await getList(fetchImpl,key,"/subscriptions?"+params.toString());
  if(result.error)return providerError(result.error);
  if(result.data.length>LIMIT)return fail(502,"A paginação do Asaas não foi confirmada.");
  const rows=result.data.map(subscription);
  if(rows.some(row=>!row)||new Set(rows.map(row=>row.id)).size!==rows.length)return fail(502,"Resposta de assinaturas não reconhecida.");
  let history=null;
  if(requested){
   // No arbitrary provider ID is accepted: membership in the freshly returned,
   // provider-filtered group page is required before querying its payments.
   if(!rows.some(row=>row.id===requested))return fail(404,"Assinatura não está na página do grupo administrativo.");
   const payments=await getList(fetchImpl,key,"/subscriptions/"+requested+"/payments");
   if(payments.error)return providerError(payments.error);
   const historyRows=payments.data.map(row=>payment(row,requested));
   if(historyRows.some(row=>!row))return fail(502,"Histórico de pagamentos não reconhecido.");
   history={subscription:requested,rows:historyRows,hasMore:payments.hasMore};
  }
  return json({group:GROUP,rows,offset,limit:LIMIT,total:result.total,hasMore:result.hasMore,history,accessGranted:false});
 }catch{return fail(502,"Não foi possível consultar o Asaas. Nenhum registro foi alterado.");}
}
export function onRequest({request,env}){return adminBilling({request,env});}
