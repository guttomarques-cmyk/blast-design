import {productionPaymentPointer,verifyProductionSubscription} from '../../_lib/commercial-production-finance.js';
const ORIGIN='https://blast-design-br.pages.dev';
const BASE='https://biqsdwzdkxdyqkzvaalr.supabase.co/rest/v1/rpc/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, PAY=/^pay_[A-Za-z0-9_-]{1,100}$/,SUB=/^sub_[A-Za-z0-9_-]{1,100}$/;
const enc=new TextEncoder();
const out=(status,message,extra={})=>new Response(JSON.stringify({status:message,accessGranted:false,...extra}),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
async function same(a,b){if(typeof a!=='string'||a.length>256)return false;const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));let z=0;const u=new Uint8Array(x),v=new Uint8Array(y);for(let i=0;i<u.length;i++)z|=u[i]^v[i];return z===0;}
async function rpc(db,name,body,fetchImpl){const r=await fetchImpl(BASE+name,{method:'POST',redirect:'error',headers:{apikey:db,accept:'application/json','content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error('db');}return r.json();}
// Activation has two distinct release gates, in addition to the existing
// reconciliation gate. The deployed onRequest supplies neither readiness flag.
export async function reconcileProduction({request,env={},fetchImpl=fetch,pilotReady=false,activationReady=false,clock=()=>new Date()}){
 if(!pilotReady||new URL(request.url).origin!==ORIGIN||env.BD_COMMERCIAL_PRODUCTION_RECONCILIATION_ENABLED!=='1')return out(404,'disabled');
 if(request.method!=='POST')return out(405,'method_not_allowed');
 const db=env.BD_COMMERCIAL_PRODUCTION_DB_SECRET?.trim(),key=env.BD_ASAAS_PRODUCTION_READ_KEY?.trim(),token=env.BD_COMMERCIAL_PRODUCTION_RECONCILE_TOKEN?.trim();
 if(!/^sb_secret_[A-Za-z0-9_-]+$/.test(db||'')||!key?.startsWith('$aact_prod_')||!/^Bearer [A-Za-z0-9_-]{32,128}$/.test('Bearer '+token)||[db,key,env.BD_ASAAS_PRODUCTION_WEBHOOK_TOKEN?.trim()].includes(token)||db===env.BD_SANDBOX_LEDGER_SECRET?.trim()||db===env.BD_SANDBOX_LIFECYCLE_DB_SECRET?.trim())return out(503,'unavailable');
 if(!await same(request.headers.get('authorization'),'Bearer '+token))return out(403,'forbidden');
 const activate=activationReady===true&&env.BD_COMMERCIAL_PRODUCTION_ACTIVATION_ENABLED==="1";
 const call=(name,body)=>rpc(db,name,body,fetchImpl);
 let jobs;try{await call('bd_billing_enqueue_refresh',{p_limit:50});jobs=await call('bd_billing_claim_events',{p_limit:5});}catch{return out(503,'unavailable');}
 if(!Array.isArray(jobs)||jobs.length>5)return out(503,'unavailable');
 const counts={recorded:0,applied:0,retry:0,review:0,ignored:0,errors:0};
 for(const j of jobs){
  if(!j||typeof j.id!=='string'||!/^[A-Za-z0-9_&-]{1,200}$/.test(j.id)||!UUID.test(j.leaseId||'')){counts.errors++;continue;}
  const ids={p_event:j.id,p_lease:j.leaseId};
  const finish=async disposition=>{const s=await call('bd_billing_finish_event',{...ids,p_disposition:disposition});if(s!=='finished')throw Error('lease');};
  try{
   // Checkout journey events are only informational. Payment and subscription
   // provider reads are the sole basis for financial state.
   if(j.kind==='checkout'&&UUID.test(j.resourceId||'')){await finish('processed');counts.ignored++;continue;}
   let pointer=null,subId,order;
   if(j.kind==='payment'&&PAY.test(j.resourceId||'')){
    pointer=await productionPaymentPointer(j.resourceId,key,fetchImpl);if(!pointer){await finish('review');counts.review++;continue;}
    subId=pointer.subscriptionId;
    order=await call('bd_billing_lookup_order',{p_checkout:null,p_subscription:subId});
    if(!order&&pointer.checkoutId)order=await call('bd_billing_lookup_order',{p_checkout:pointer.checkoutId,p_subscription:null});
   }else if(j.kind==='subscription'&&SUB.test(j.resourceId||'')){
    subId=j.resourceId;order=await call('bd_billing_lookup_order',{p_checkout:null,p_subscription:subId});
   }else{await finish('review');counts.review++;continue;}
   if(!order||!UUID.test(order.id||'')||!UUID.test(order.checkoutId||'')||order.state!=='ready'){await finish('retry');counts.retry++;continue;}
   if((order.subscriptionId&&order.subscriptionId!==subId)||(pointer?.checkoutId&&pointer.checkoutId!==order.checkoutId)||(order.customerId&&pointer&&order.customerId!==pointer.customerId)){await finish('review');counts.review++;continue;}
   const checked=clock(),snapshot=await verifyProductionSubscription(order,subId,key,fetchImpl,checked);
   if(snapshot.state==='review_required'){await finish('retry');counts.retry++;continue;}
   if(!order.subscriptionId&&(snapshot.state!=='verified_candidate'||!pointer||snapshot.paymentId!==pointer.paymentId||snapshot.customerId!==pointer.customerId)){await finish('retry');counts.retry++;continue;}
   const payment=snapshot.paymentId||pointer?.paymentId||order.paymentId,customer=snapshot.customerId||pointer?.customerId||order.customerId;
   if(!PAY.test(payment||'')||!customer||(snapshot.customerId&&order.customerId&&snapshot.customerId!==order.customerId)){await finish('review');counts.review++;continue;}
   const r=await call('bd_billing_apply_snapshot',{...ids,p_order:order.id,p_checkout:order.checkoutId,p_subscription:subId,p_customer:customer,p_payment:payment,p_state:snapshot.state,p_coverage:snapshot.coverageUntil,p_checked:checked.toISOString(),p_activate:activate});
   if(r==='applied'&&activate){counts.applied++;continue;}
   if(r==='recorded'){counts.recorded++;continue;}
   if(r==='stale_snapshot'){await finish('processed');counts.ignored++;continue;}
   await finish('review');counts.review++;
  }catch{try{await finish('retry');counts.retry++;}catch{counts.errors++;}}
 }
 return out(counts.errors?503:200,counts.errors?'partial':'ok',counts);
}
export function onRequest({request,env}){return reconcileProduction({request,env});}
