import {SANDBOX_API,verifiedCheckout} from "./checkout.js";
import {isSandboxOrigin,LIFECYCLE_PROJECT_REF} from "../../../src/commercial-sandbox-origin.js";
export {LIFECYCLE_PROJECT_REF};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const resource=(kind,id)=>typeof id==="string"&&(kind==="payment"?/^pay_[A-Za-z0-9_-]{1,100}$/:/^sub_[A-Za-z0-9_-]{1,100}$/).test(id);
const events=new Set(["PAYMENT_CREATED","PAYMENT_UPDATED","PAYMENT_CONFIRMED","PAYMENT_RECEIVED","PAYMENT_OVERDUE","PAYMENT_DELETED","PAYMENT_RESTORED","PAYMENT_REFUNDED","PAYMENT_PARTIALLY_REFUNDED","PAYMENT_REFUND_IN_PROGRESS","PAYMENT_CHARGEBACK_REQUESTED","PAYMENT_CHARGEBACK_DISPUTE","PAYMENT_AWAITING_CHARGEBACK_REVERSAL","PAYMENT_RECEIVED_IN_CASH_UNDONE","PAYMENT_ANTICIPATED","PAYMENT_DUNNING_RECEIVED","PAYMENT_DUNNING_REQUESTED","SUBSCRIPTION_CREATED","SUBSCRIPTION_UPDATED","SUBSCRIPTION_INACTIVATED","SUBSCRIPTION_DELETED"]);
const reply=(status,code)=>new Response(JSON.stringify({status:code,environment:"sandbox",accessGranted:false}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const utf8=new TextEncoder();
async function equal(a,b){
 if(typeof a!=="string"||a.length>512||typeof b!=="string")return false;
 const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest("SHA-256",utf8.encode(v))));
 let diff=0;for(let i=0;i<32;i++)diff|=new Uint8Array(x)[i]^new Uint8Array(y)[i];
 return diff===0;
}
async function readBounded(request){
 const reader=request.body?.getReader();if(!reader)throw Error("body");
 let total=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>65536)throw Error("size");chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const all=new Uint8Array(total);let pos=0;for(const c of chunks){all.set(c,pos);pos+=c.length;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
}
export function eventPointer(body){
 if(!body||typeof body.id!=="string"||!/^[A-Za-z0-9_&-]{1,200}$/.test(body.id)||!events.has(body.event))return null;
 const kind=body.event.startsWith("PAYMENT_")?"payment":"subscription";
 const id=body[kind]?.id;if(!resource(kind,id))return null;
 // Never retain customer, card or other webhook payload fields.
 return {id:body.id,kind,resource:id,event:body.event};
}
function isolatedProviderSettings(env){
 const key=env.ASAAS_API_KEY?.trim(), ledger=env.BD_SANDBOX_LIFECYCLE_DB_SECRET?.trim();
 const project=env.BD_SANDBOX_LIFECYCLE_PROJECT_REF?.trim();
 if(project!==LIFECYCLE_PROJECT_REF||ledger===env.BD_SANDBOX_LEDGER_SECRET?.trim())return null;
 if(env.ASAAS_API_URL?.trim().replace(/\/$/,"")!==SANDBOX_API||!key||!/^sb_secret_[A-Za-z0-9_-]+$/.test(ledger||""))return null;
 return {key,ledger,db:"https://"+project+".supabase.co/rest/v1/"};
}
export function sandboxLifecycleSettings(env){
 return env.BD_SANDBOX_LIFECYCLE_ENABLED==="1"?isolatedProviderSettings(env):null;
}
function settings(request,env){
 if(!isSandboxOrigin(new URL(request.url).origin))return null;
 const receiptOnly=env.BD_SANDBOX_WEBHOOK_RECEIPT_ONLY==="1"&&env.BD_SANDBOX_LIFECYCLE_ENABLED==="0";
 const ctx=receiptOnly?isolatedProviderSettings(env):sandboxLifecycleSettings(env),token=env.BD_SANDBOX_WEBHOOK_TOKEN?.trim();
 if(!ctx||typeof token!=="string"||token.length<32||token.length>256||token===ctx.key||token===ctx.ledger)return null;
 return {...ctx,token,receiptOnly};
}
async function db(ctx,path,body){
 const r=await fetch(ctx.db+path,{method:body?"POST":"GET",headers:{apikey:ctx.ledger,accept:"application/json","content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),redirect:"manual",signal:AbortSignal.timeout(8000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("db");}
 return r.json();
}
export const rpc=(ctx,name,body)=>db(ctx,"rpc/"+name,body);
export async function provider(ctx,path){
 const r=await fetch(SANDBOX_API+path,{method:"GET",headers:{access_token:ctx.key,accept:"application/json","User-Agent":"BLAST-DESIGN-Sandbox"},redirect:"manual",signal:AbortSignal.timeout(8000)});
 if(r.status===404){await r.body?.cancel().catch(()=>{});return null;}
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("provider");}
 return r.json();
}
export const cents=v=>typeof v==="number"&&Number.isFinite(v)&&v>0&&Number.isSafeInteger(Math.round(v*100))?Math.round(v*100):null;
export const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function subSnapshot(sub,id){
 if(sub===null)return {active:false,amount:null,cycle:null};
 if(sub.id!==id||typeof sub.status!=="string")throw Error("subscription mismatch");
 return {active:sub.status==="ACTIVE"&&sub.deleted!==true,amount:cents(sub.value),cycle:typeof sub.cycle==="string"?sub.cycle:null};
}
export async function processEvent(ctx,e){
 // Start time is used to reject an older concurrent read that finishes after a newer one.
 const checked=new Date().toISOString();
 if(e.kind==="subscription"){
  const s=subSnapshot(await provider(ctx,"/subscriptions/"+e.resource),e.resource);
  return rpc(ctx,"bd_sb_apply_subscription",{p_event:e.id,p_subscription:e.resource,p_active:s.active,p_amount:s.amount,p_cycle:s.cycle,p_checked:checked});
 }
 let p=await provider(ctx,"/payments/"+e.resource);
 if(p===null){
  // Deleted provider resource: only a previously bound payment can be invalidated.
  const rows=await db(ctx,"bd_sb_payments?"+new URLSearchParams({id:"eq."+e.resource,select:"id,tenant_id,due_date",limit:"2"}));
  if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==e.resource)return "unmatched";
  const tenant=await db(ctx,"bd_sb_tenants?"+new URLSearchParams({id:"eq."+rows[0].tenant_id,select:"id,subscription_id,amount_cents",limit:"2"}));
  if(!Array.isArray(tenant)||tenant.length!==1||tenant[0].id!==rows[0].tenant_id||!resource("subscription",tenant[0].subscription_id))return "unmatched";
  p={id:e.resource,subscription:tenant[0].subscription_id,dueDate:rows[0].due_date,value:tenant[0].amount_cents/100,status:"DELETED"};
 }
 // Only a current authenticated Asaas read can classify an unrelated standalone
 // payment. The database also requires a prior terminal standalone creation for
 // overdue events, no bound ledger payment, and the current claim lease.
 const standaloneState=(e.event==="PAYMENT_CREATED"&&p.status==="PENDING")||
   (e.event==="PAYMENT_OVERDUE"&&p.status==="OVERDUE");
 if(standaloneState&&p.object==="payment"&&p.id===e.resource&&
    p.subscription==null&&p.checkoutSession===null&&p.paymentLink===null&&p.externalReference===null&&
    p.deleted===false&&date(p.dueDate)&&cents(p.value)!==null)
  return "ignored_non_recurring";
 if(p.id!==e.resource||!resource("subscription",p.subscription)||!date(p.dueDate)||cents(p.value)===null||typeof p.status!=="string")return "unmatched";
 const s=subSnapshot(await provider(ctx,"/subscriptions/"+p.subscription),p.subscription);
 const tenants=await db(ctx,"bd_sb_tenants?"+new URLSearchParams({subscription_id:"eq."+p.subscription,select:"id,subscription_id",limit:"2"}));
 if(!Array.isArray(tenants)||tenants.length>1||tenants.some(t=>t.subscription_id!==p.subscription))throw Error("binding");
 let attempt=null,checkout=null;
 if(tenants.length===0){
  if(!uuid.test(p.checkoutSession||""))return "unmatched";
  const rows=await db(ctx,"bd_commercial_sandbox_checkouts?"+new URLSearchParams({checkout_id:"eq."+p.checkoutSession,select:"id,owner_id,plan_id,period,amount_cents,state,checkout_id,checkout_link,proof",limit:"2"}));
  if(!Array.isArray(rows)||rows.length!==1)return "unmatched";
  const row=rows[0];
  if(row.checkout_id!==p.checkoutSession||!uuid.test(row.id)||!uuid.test(row.owner_id)||!await verifiedCheckout({owner:row.owner_id,key:ctx.key},row))return "unmatched";
  const listed=await provider(ctx,"/payments?"+new URLSearchParams({checkoutSession:row.checkout_id,limit:"20",offset:"0"}));
  if(listed?.object!=="list"||listed.hasMore!==false||!Array.isArray(listed.data))return "unmatched";
  let linked=listed.data.filter(x=>x?.checkoutSession===row.checkout_id);
  // Asaas recurring checkout can provide checkoutSession on the direct payment
  // resource while its checkoutSession list filter returns no linked payment.
  // Retain the independently verified direct payment → signed checkout binding,
  // and corroborate using the documented subscription-specific list. Never
  // infer a binding merely from amount, client details or a webhook field.
  if(linked.length===0){
   const bySubscription=await provider(ctx,"/payments?"+new URLSearchParams({subscription:p.subscription,limit:"20",offset:"0"}));
   if(bySubscription?.object!=="list"||bySubscription.hasMore!==false||!Array.isArray(bySubscription.data)||bySubscription.data.length!==1)return "unmatched";
   const candidate=bySubscription.data[0];
   if(!candidate||candidate.subscription!==p.subscription||(candidate.checkoutSession&&candidate.checkoutSession!==row.checkout_id))return "unmatched";
   linked=[candidate];
  }
  if(linked.length!==1||linked[0].id!==p.id||linked[0].subscription!==p.subscription||cents(linked[0].value)!==row.amount_cents)return "unmatched";
  attempt=row.id;checkout=row.checkout_id;
 }
 return rpc(ctx,"bd_sb_apply_payment",{p_event:e.id,p_payment:p.id,p_subscription:p.subscription,p_attempt:attempt,p_checkout:checkout,p_amount:cents(p.value),p_subscription_amount:s.amount,p_cycle:s.cycle,p_sub_active:s.active,p_paid:["CONFIRMED","RECEIVED"].includes(p.status)&&p.deleted!==true,p_due:p.dueDate,p_checked:checked});
}
export async function retryEventById(ctx,id){
 const jobs=await rpc(ctx,"bd_sb_claim_events",{p_limit:1,p_event_id:id});
 if(!Array.isArray(jobs)||jobs.length>1||jobs.some(j=>j.id!==id))throw Error("claim");
 if(jobs.length===0)return "not_due";
 return processClaimedEvent(ctx,jobs[0]);
}
export async function processClaimedEvent(ctx,job){
 if(!job||!uuid.test(job.lease_id)||typeof job.id!=="string"||
   !resource(job.kind,job.resource_id)||!events.has(job.event_name)||
   job.kind!==(job.event_name.startsWith("PAYMENT_")?"payment":"subscription"))throw Error("invalid claim");
 let outcome="retry";
 try{
  const result=await processEvent(ctx,{id:job.id,kind:job.kind,resource:job.resource_id,event:job.event_name});
  if(["applied","done","unmatched","ignored_non_recurring"].includes(result))outcome=result;
 }catch{/* Retry outcome is deliberately generic; no PII or provider response logged. */}
 const acknowledged=await rpc(ctx,"bd_sb_finish_event",{p_id:job.id,p_lease:job.lease_id,p_outcome:outcome});
 // A rejected or expired lease is not proof that the disposition was persisted.
 return acknowledged===true?outcome:"retry";
}
export async function onRequestPost({request,env,waitUntil}){
 const ctx=settings(request,env);if(!ctx)return reply(404,"disabled");
 if(!await equal(request.headers.get("asaas-access-token"),ctx.token))return reply(403,"forbidden");
 let e;
 try{e=eventPointer(await readBounded(request));}catch{return reply(400,"invalid_body");}
 if(!e)return reply(400,"invalid_event");
 try{
  const state=await rpc(ctx,"bd_sb_enqueue",{p_id:e.id,p_kind:e.kind,p_resource:e.resource,p_event:e.event});
  if(state==="conflict")return reply(409,"conflict");
  if(state!=="pending"&&state!=="done")return reply(503,"unavailable");
  if(state==="pending"&&!ctx.receiptOnly){
   if(typeof waitUntil!=="function")return reply(503,"worker_unavailable");
   // Any worker failure leaves the durable pointer pending for a subsequent delivery/replay.
   waitUntil(retryEventById(ctx,e.id).catch(()=>{}));
  }
  return reply(200,"accepted");
 }catch{return reply(503,"unavailable");}
}
