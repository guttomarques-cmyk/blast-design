import {requireFragmentationAdmin} from "../../_lib/fragmentation-auth.js";
import {checkoutPayload,hostedCheckout,evaluateSubscription} from "../../_lib/commercial-production-finance.js";
const ORIGIN="https://lab-billing-v2.blast-design-br.pages.dev";
const SANDBOX="https://api-sandbox.asaas.com/v3";
const PROJECT="mzoxzumlpdvekeqqihov";
const DB="https://"+PROJECT+".supabase.co/rest/v1/rpc/";
const OWNER="7573df59-7b14-425b-915a-338bfa370094",ORDER="9e71d414-39c1-482e-9f57-3a980693d6e4",TERMS="lab-v2-test-only";
const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const PAY=/^pay_[A-Za-z0-9_-]{1,100}$/, SUB=/^sub_[A-Za-z0-9_-]{1,100}$/, CUSTOMER=/^cus_[A-Za-z0-9_-]{1,100}$/;
const out=(status,code,extra={})=>new Response(JSON.stringify({environment:"sandbox",status:code,productionAccessGranted:false,...extra}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"private, no-store","x-content-type-options":"nosniff","vary":"Authorization"}});
function settings(env){
 const key=env.ASAAS_API_KEY?.trim(),db=env.BD_SANDBOX_LIFECYCLE_DB_SECRET?.trim(),actor=env.BD_SANDBOX_CHECKOUT_ACTOR_ID?.trim();
 if(env.ASAAS_API_URL?.trim()!==SANDBOX||env.BD_SANDBOX_LIFECYCLE_PROJECT_REF?.trim()!==PROJECT||env.BD_SANDBOX_ISOLATED_CHECKOUT_ENABLED!=="1"||!key?.startsWith("$aact_hmlg_")||!db?.startsWith("sb_secret_")||!UUID.test(actor||"")||actor===OWNER||db===env.BD_SANDBOX_LEDGER_SECRET?.trim())return null;
 return {key,db,actor};
}
async function rpc(ctx,name,body,fetchImpl){
 const r=await fetchImpl(DB+name,{method:"POST",redirect:"error",headers:{apikey:ctx.db,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("db");}
 return r.json();
}
async function provider(ctx,path,fetchImpl,payload){
 return fetchImpl(SANDBOX+path,{method:payload?"POST":"GET",redirect:"error",headers:{access_token:ctx.key,accept:"application/json","content-type":"application/json","User-Agent":"Blast-360-Sandbox-Lab-v2"},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(20000)});
}
async function get(ctx,path,fetchImpl){
 const r=await provider(ctx,path,fetchImpl);
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("provider");}
 return r.json();
}
function checkoutLink(id){return "https://sandbox.asaas.com/checkoutSession/show?id="+id;}
export async function labBilling({request,env={},fetchImpl=fetch,clock=()=>new Date()}){
 if(new URL(request.url).origin!==ORIGIN)return out(404,"sandbox_preview_only");
 if(!["GET","POST"].includes(request.method))return out(405,"method_not_allowed");
 if(request.method==="POST"&&request.headers.get("origin")!==ORIGIN)return out(403,"origin_denied");
 const ctx=settings(env);if(!ctx)return out(503,"sandbox_configuration_missing");
 const auth=await requireFragmentationAdmin(request,fetchImpl);
 if(!auth.ok||auth.userId!==ctx.actor)return out(auth.ok?403:auth.response.status,"unauthorized");
 const call=(name,body)=>rpc(ctx,name,body,fetchImpl);
 const orderStatus=()=>call("bd_billing_order_status",{p_id:ORDER,p_owner:OWNER});
 try{
  if(request.method==="GET"){
   const o=await orderStatus();
   const health=await get(ctx,"/subscriptions?limit=1&offset=0",fetchImpl);
   if(health?.object!=="list"||!Array.isArray(health.data))return out(503,"provider_unavailable");
   return out(200,"sandbox_connected",{orderState:o?.state||"none",checkoutUrl:o?.state==="ready"&&UUID.test(o.checkoutId||"")?checkoutLink(o.checkoutId):null});
  }
  const raw=await request.text();
  if(raw.length>96)return out(400,"invalid");
  let input;try{input=JSON.parse(raw);}catch{return out(400,"invalid");}
  if(!input||Object.keys(input).length!==1||!["create","reconcile"].includes(input.action))return out(400,"invalid");
  if(input.action==="create"){
   const res=await call("bd_billing_reserve_order",{p_id:ORDER,p_owner:OWNER,p_plan:"profissional",p_period:"monthly",p_terms:TERMS});
   const order=await orderStatus();
   if(res==="existing"&&order?.state==="ready"&&UUID.test(order.checkoutId||""))return out(200,"existing",{checkoutUrl:checkoutLink(order.checkoutId)});
   if(res!=="reserved"||!order||order.state!=="creating"||order.ownerId!==OWNER||order.id!==ORDER)return out(409,"order_in_review");
   const unknown=async(reason,detail={})=>{await call("bd_billing_record_checkout",{p_id:ORDER,p_owner:OWNER,p_checkout:null});return out(502,reason,detail);};
   let payload;try{
    payload=checkoutPayload(order,clock());
    payload.externalReference="bd-sandbox-v2-"+ORDER;
    payload.callback={successUrl:ORIGIN+"/billing-lab-v2?retorno=sucesso",cancelUrl:ORIGIN+"/billing-lab-v2?retorno=cancelado",expiredUrl:ORIGIN+"/billing-lab-v2?retorno=expirado"};
   }catch{return unknown("order_invalid");}
   let body;try{
    const r=await provider(ctx,"/checkouts",fetchImpl,payload);
    if(!r.ok){await r.body?.cancel().catch(()=>{});return unknown("provider_rejected",{providerHttp:r.status});}
    body=await r.json();
   }catch{return unknown("provider_unconfirmed");}
   try{
    // Preserve the production verifier on the normalized, exact sandbox reference.
    if(body.externalReference!==payload.externalReference)throw Error("reference");
    const result=hostedCheckout(order,{...body,externalReference:"bd-prod-"+ORDER});
    const saved=await call("bd_billing_record_checkout",{p_id:ORDER,p_owner:OWNER,p_checkout:result.checkoutId});
    if(!["ready","existing"].includes(saved))return out(503,"order_in_review");
    return out(200,"ready",{checkoutUrl:checkoutLink(result.checkoutId),amountCents:order.amountCents});
   }catch{return unknown("provider_response_unverified",{hasId:UUID.test(body?.id||""),referenceMatches:body?.externalReference===payload.externalReference,statusActive:body?.status==="ACTIVE"});}
  }
  const o=await orderStatus();
  if(o?.state!=="ready"||o.ownerId!==OWNER||!UUID.test(o.checkoutId||""))return out(409,"order_in_review");
  const rows=await get(ctx,"/payments?"+new URLSearchParams({checkoutSession:o.checkoutId,limit:"100",offset:"0"}),fetchImpl);
  if(rows?.object!=="list"||rows.hasMore!==false||!Array.isArray(rows.data)||rows.data.length>100||!Number.isSafeInteger(rows.totalCount)||rows.totalCount<0||rows.data.length!==rows.totalCount)return out(503,"provider_unconfirmed");
  const linked=rows.data;
  if(linked.some(p=>p?.checkoutSession!==o.checkoutId||!SUB.test(p.subscription||"")||!PAY.test(p.id||"")||!CUSTOMER.test(p.customer||"")))return out(503,"provider_unconfirmed");
  if(linked.length!==1)return out(200,linked.length===0?"pending_checkout_payment":"ambiguous_payment",{linkedPayments:linked.length});
  const pointer=linked[0];
  const sub=await get(ctx,"/subscriptions/"+pointer.subscription,fetchImpl);
  if(sub?.id!==pointer.subscription||sub?.customer!==pointer.customer)return out(503,"provider_unconfirmed");
  const all=[];let count=null;
  for(let page=0;page<10;page++){
   const data=await get(ctx,"/subscriptions/"+pointer.subscription+"/payments?"+new URLSearchParams({limit:"100",offset:String(page*100)}),fetchImpl);
   if(data?.object!=="list"||!Array.isArray(data.data)||data.data.length>100||typeof data.hasMore!=="boolean"||!Number.isSafeInteger(data.totalCount)||data.totalCount<0||(count!==null&&count!==data.totalCount))return out(503,"provider_unconfirmed");
   count=data.totalCount;all.push(...data.data);
   if(!data.hasMore)break;
   if(data.data.length!==100)return out(503,"provider_unconfirmed");
  }
  if(all.length!==count)return out(503,"provider_unconfirmed");
  // Independently observed checkout payment must be the same resource in the
  // subscription ledger. Do not provision from inconsistent provider snapshots.
  const ledgerLinks=all.filter(p=>p?.checkoutSession===o.checkoutId);
  if(ledgerLinks.length!==1||ledgerLinks[0].id!==pointer.id||ledgerLinks[0].subscription!==pointer.subscription||ledgerLinks[0].customer!==pointer.customer)return out(503,"provider_unconfirmed");
  const order=await call("bd_billing_lookup_order",{p_checkout:o.checkoutId,p_subscription:null});
  if(order?.id!==ORDER||order?.ownerId!==OWNER||order?.checkoutId!==o.checkoutId)return out(409,"order_in_review");
  const checked=clock(),snapshot=evaluateSubscription(order,sub,all,checked);
  if(snapshot.state==="review_required")return out(200,"review_required",{reason:snapshot.reason});
  if(snapshot.state==="pending"&&!order.subscriptionId)return out(200,"pending_payment");
  if(snapshot.state!=="verified_candidate"&&!order.subscriptionId)return out(200,snapshot.state);
  const pay=snapshot.paymentId||order.paymentId||pointer.id;
  if(!PAY.test(pay||"")||typeof sub.customer!=="string")return out(503,"provider_unconfirmed");
  // This is a fresh server-side Asaas observation, never a browser-declared payment.
  // Repeated observations of the same payment state are idempotent.
  const event="labv2_"+pay+"_"+snapshot.state;
  const receipt=await call("bd_billing_receive_event",{p_id:event,p_kind:"payment",p_resource:pay,p_event:"PAYMENT_UPDATED"});
  if(!["received","duplicate"].includes(receipt))return out(503,"event_unavailable");
  const jobs=await call("bd_billing_claim_events",{p_limit:5});
  const j=jobs.find(x=>x.id===event);
  if(!j)return out(202,"event_not_claimed",{financialState:snapshot.state});
  const applied=await call("bd_billing_apply_snapshot",{p_event:event,p_lease:j.leaseId,p_order:ORDER,p_checkout:o.checkoutId,p_subscription:sub.id,p_customer:sub.customer,p_payment:pay,p_state:snapshot.state,p_coverage:snapshot.coverageUntil,p_checked:checked.toISOString(),p_activate:true});
  return out(applied==="applied"?200:503,applied==="applied"?(snapshot.state==="verified_candidate"?"sandbox_entitlement_applied":"sandbox_access_state_applied"):"snapshot_not_applied",{financialState:snapshot.state});
 }catch{return out(503,"sandbox_unavailable");}
}
export function onRequest({request,env}){return labBilling({request,env});}
