// Dedicated, scheduled-only worker. Do not import into the application's production worker.
import {sandboxLifecycleSettings,resource,rpc,provider,cents,date,subSnapshot,processClaimedEvent} from "./functions/api/comercial/webhook.js";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function completePaymentSnapshot(ctx,subscription){
 if(!resource("subscription",subscription))throw Error("invalid subscription");
 const items=[],seen=new Set();let expected=null;
 // Bounded full recovery. Never apply an incomplete or inconsistent list.
 for(let page=0;page<3;page++){
  const offset=items.length;
  const q=new URLSearchParams({subscription,limit:"100",offset:String(offset)});
  const result=await provider(ctx,"/payments?"+q);
  if(!result||result.object!=="list"||typeof result.hasMore!=="boolean"||
    !Number.isInteger(result.totalCount)||result.totalCount<0||result.totalCount>300||
    !Array.isArray(result.data)||result.data.length>100||
    (result.offset!==undefined&&result.offset!==offset))throw Error("invalid page");
  if(expected===null)expected=result.totalCount;
  if(result.totalCount!==expected)throw Error("changing total");
  for(const p of result.data){
   const value=cents(p?.value);
   if(!resource("payment",p?.id)||p.subscription!==subscription||!date(p.dueDate)||
     value===null||value>2147483647||typeof p.status!=="string"||seen.has(p.id))throw Error("invalid payment");
   seen.add(p.id);
   items.push({id:p.id,due_date:p.dueDate,amount_cents:value,paid:["CONFIRMED","RECEIVED"].includes(p.status)&&p.deleted!==true});
  }
  if(items.length>expected)throw Error("invalid total");
  if(!result.hasMore){if(items.length!==expected)throw Error("incomplete list");return items;}
  if(!result.data.length||items.length>=expected)throw Error("invalid continuation");
 }
 throw Error("page cap");
}
export async function reconcileTenant(ctx,job){
 if(!uuid.test(job?.id)||!uuid.test(job?.reconcile_lease)||!resource("subscription",job?.subscription_id))throw Error("invalid claim");
 const checked=new Date().toISOString();
 let outcome="retry";
 try{
  const raw=await provider(ctx,"/subscriptions/"+job.subscription_id);
  const s=subSnapshot(raw,job.subscription_id);
  // A missing subscription cannot authorize access. Other provider errors
  // leave existing evidence untouched until retry or expiry.
  // Missing subscription denies access, but is not a refund of historical payments.
  const payments=raw===null?null:await completePaymentSnapshot(ctx,job.subscription_id);
  const r=await rpc(ctx,"bd_sb_apply_reconciliation",{p_tenant:job.id,p_lease:job.reconcile_lease,p_subscription:job.subscription_id,p_active:s.active,p_amount:s.amount,p_cycle:s.cycle,p_payments:payments,p_checked:checked});
  if(r==="applied")return r;
  if(["stale","unmatched"].includes(r))outcome=r;
 }catch{/* No provider response or payment details are logged. */}
 await rpc(ctx,"bd_sb_fail_reconciliation",{p_tenant:job.id,p_lease:job.reconcile_lease,p_outcome:outcome});
 return outcome;
}
export async function reconcileBatch(env){
 if(env.BD_SANDBOX_RECONCILE_ENABLED!=="1")return {status:"disabled"};
 const ctx=sandboxLifecycleSettings(env);if(!ctx)return {status:"disabled"};
 const tally={status:"ok",events:0,tenants:0,applied:0,retry:0,unmatched:0,ignored:0,errors:0};
 // Limit concurrent traffic to the provider, and reserve capacity for both
 // webhook recovery and periodic snapshots. No creation/charge POSTs to Asaas.
 const jobs=await rpc(ctx,"bd_sb_claim_events",{p_limit:3,p_event_id:null});
 if(!Array.isArray(jobs)||jobs.length>3)throw Error("claim");
 tally.events=jobs.length;
 const results=await Promise.allSettled(jobs.map(j=>processClaimedEvent(ctx,j)));
 const tenants=await rpc(ctx,"bd_sb_claim_tenants",{p_limit:2});
 if(!Array.isArray(tenants)||tenants.length>2)throw Error("claim");
 tally.tenants=tenants.length;
 results.push(...await Promise.allSettled(tenants.map(j=>reconcileTenant(ctx,j))));
 for(const r of results){
  if(r.status==="rejected")tally.errors++;
  else if(r.value==="applied"||r.value==="done")tally.applied++;
  else if(r.value==="unmatched")tally.unmatched++;
  else if(r.value==="ignored_non_recurring")tally.ignored++;
  else tally.retry++;
 }
 return tally;
}
export default {
 fetch(){return new Response("Not found",{status:404,headers:{"cache-control":"no-store"}});},
 scheduled(_controller,env,ctx){
  ctx.waitUntil(reconcileBatch(env).then(counts=>console.log("commercial sandbox reconciliation",JSON.stringify(counts)))
   .catch(()=>{console.error("commercial sandbox reconciliation failed");throw Error("commercial sandbox reconciliation failed");}));
 }
};
