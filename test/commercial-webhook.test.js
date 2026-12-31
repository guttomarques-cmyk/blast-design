import test from "node:test";
import assert from "node:assert/strict";
import {onRequestPost,eventPointer,processEvent,processClaimedEvent} from "../functions/api/comercial/webhook.js";
import {createHmac,hkdfSync} from "node:crypto";
import {PREVIEW_ORIGIN} from "../src/commercial-sandbox-origin.js";
const env={BD_SANDBOX_LIFECYCLE_ENABLED:"1",BD_SANDBOX_WEBHOOK_TOKEN:"fixture-webhook-token-not-real-12345678",ASAAS_API_KEY:"fixture-provider-key",ASAAS_API_URL:"https://api-sandbox.asaas.com/v3",BD_SANDBOX_LEDGER_SECRET:"sb_secret_existing_ledger_fixture",BD_SANDBOX_LIFECYCLE_DB_SECRET:"sb_secret_fixture_only",BD_SANDBOX_LIFECYCLE_PROJECT_REF:"mzoxzumlpdvekeqqihov"};
const e={id:"evt_a&123",kind:"payment",resource:"pay_a",event:"PAYMENT_CONFIRMED"};
const payload={id:e.id,event:e.event,payment:{id:e.resource,status:"CONFIRMED",customer:"PRIVATE-CUSTOMER",value:199.90}};
const req=(origin=PREVIEW_ORIGIN,token=env.BD_SANDBOX_WEBHOOK_TOKEN,body=payload)=>new Request(origin+"/api/comercial/webhook",{method:"POST",headers:{"asaas-access-token":token},body:JSON.stringify(body)});
const ctx={key:env.ASAAS_API_KEY,ledger:env.BD_SANDBOX_LIFECYCLE_DB_SECRET,db:"https://mzoxzumlpdvekeqqihov.supabase.co/rest/v1/"};
const json=x=>Response.json(x);
test("pointer is minimal and only permits known events and resource ids",()=>{
 assert.deepEqual(eventPointer(payload),e);
 assert.equal(eventPointer({...payload,payment:{id:"../subscriptions"}}),null);
 assert.equal(eventPointer({...payload,event:"UNKNOWN"}),null);
});
test("production, missing flag, wrong token, reused secret and oversized payload never call provider or database",async()=>{
 const old=globalThis.fetch;globalThis.fetch=()=>{throw Error("unexpected fetch")};
 try{
  assert.equal((await onRequestPost({request:req("https://blast-design-br.pages.dev"),env})).status,404);
  assert.equal((await onRequestPost({request:req(),env:{...env,BD_SANDBOX_LIFECYCLE_ENABLED:"0"}})).status,404);
  assert.equal((await onRequestPost({request:req(),env:{...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"biqsdwzdkxdyqkzvaalr"}})).status,404);
  assert.equal((await onRequestPost({request:req(),env:{...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"unreviewedprojectabc"}})).status,404);
  assert.equal((await onRequestPost({request:req(),env:{...env,BD_SANDBOX_LIFECYCLE_DB_SECRET:env.BD_SANDBOX_LEDGER_SECRET}})).status,404);
  assert.equal((await onRequestPost({request:req(PREVIEW_ORIGIN,"bad-token"),env})).status,403);
  assert.equal((await onRequestPost({request:req(),env:{...env,BD_SANDBOX_WEBHOOK_TOKEN:env.ASAAS_API_KEY}})).status,404);
  assert.equal((await onRequestPost({request:req(PREVIEW_ORIGIN,env.BD_SANDBOX_WEBHOOK_TOKEN,{...payload,x:"X".repeat(70000)}),env})).status,400);
 }finally{globalThis.fetch=old;}
});
test("acknowledges only persisted event pointers; duplicates do not schedule completed events",async()=>{
 const old=globalThis.fetch;let calls=0;let scheduled=0;
 try{
  globalThis.fetch=async(url,opts)=>{calls++;assert.match(url,/rpc\/bd_sb_enqueue$/);assert.equal(opts.headers.apikey,ctx.ledger);assert.deepEqual(JSON.parse(opts.body),{p_id:e.id,p_kind:e.kind,p_resource:e.resource,p_event:e.event});return json("done");};
  const response=await onRequestPost({request:req(),env,waitUntil(){scheduled++;}});
  assert.equal(response.status,200);assert.equal((await response.json()).accessGranted,false);assert.equal(calls,1);assert.equal(scheduled,0);
  globalThis.fetch=async()=>new Response("",{status:503});
  assert.equal((await onRequestPost({request:req(),env})).status,503);
  globalThis.fetch=async()=>json("conflict");
  assert.equal((await onRequestPost({request:req(),env})).status,409);
 }finally{globalThis.fetch=old;}
});
test("reads authoritative payment and subscription, never trusts webhook status or amount",async()=>{
 const old=globalThis.fetch;let mutation;
 try{
  globalThis.fetch=async(raw,opt)=>{
   const url=new URL(raw);
   if(url.hostname==="api-sandbox.asaas.com"){
    assert.equal(opt.method,"GET");assert.equal(opt.headers.access_token,ctx.key);assert.equal(opt.headers.apikey,undefined);
    if(url.pathname.endsWith("/payments/pay_a"))return json({id:"pay_a",subscription:"sub_a",status:"OVERDUE",value:199.90,dueDate:"2026-12-26"});
    if(url.pathname.endsWith("/subscriptions/sub_a"))return json({id:"sub_a",status:"ACTIVE",value:199.90,cycle:"MONTHLY"});
   }
   assert.equal(opt.headers.apikey,ctx.ledger);assert.equal(opt.headers.access_token,undefined);
   if(url.pathname.endsWith("/bd_sb_tenants"))return json([{id:"tenant",subscription_id:"sub_a"}]);
   if(url.pathname.endsWith("/rpc/bd_sb_apply_payment")){mutation=JSON.parse(opt.body);return json("applied");}
   throw Error("unexpected");
  };
  assert.equal(await processEvent(ctx,e),"applied");
  assert.equal(mutation.p_paid,false);assert.equal(mutation.p_amount,19990);assert.equal(mutation.p_subscription,"sub_a");assert.equal(mutation.p_attempt,null);
 }finally{globalThis.fetch=old;}
});
test("unbound payment cannot invent a tenant, even if confirmed",async()=>{
 const old=globalThis.fetch;
 try{
  globalThis.fetch=async(raw)=>{
   const url=new URL(raw);
   if(url.pathname.endsWith("/payments/pay_a"))return json({id:"pay_a",subscription:"sub_a",status:"CONFIRMED",value:199.9,dueDate:"2026-12-26"});
   if(url.pathname.endsWith("/subscriptions/sub_a"))return json({id:"sub_a",status:"ACTIVE",value:199.9,cycle:"MONTHLY"});
   if(url.pathname.endsWith("/bd_sb_tenants"))return json([]);
   throw Error("unexpected mutation");
  };
  assert.equal(await processEvent(ctx,e),"unmatched");
 }finally{globalThis.fetch=old;}
});
test("deleted subscription is read back and blocks only its bound subscription",async()=>{
 const old=globalThis.fetch;
 try{
  globalThis.fetch=async(raw,opt)=>{
   const url=new URL(raw);
   if(url.pathname.endsWith("/subscriptions/sub_a"))return new Response("",{status:404});
   if(url.pathname.endsWith("/rpc/bd_sb_apply_subscription")){
    const body=JSON.parse(opt.body);assert.equal(body.p_subscription,"sub_a");assert.equal(body.p_active,false);assert.equal(body.p_amount,null);return json("applied");
   }
   throw Error("unexpected");
  };
  assert.equal(await processEvent(ctx,{id:"e",kind:"subscription",resource:"sub_a",event:"SUBSCRIPTION_DELETED"}),"applied");
 }finally{globalThis.fetch=old;}
});
test("pending receipt schedules a background read only after persistent queue insertion",async()=>{
 const old=globalThis.fetch;let enqueued=false;let work;
 try{
  globalThis.fetch=async(raw)=>{
   const url=new URL(raw);
   if(url.pathname.endsWith("/rpc/bd_sb_enqueue")){enqueued=true;return json("pending");}
   assert.equal(enqueued,true);
   return new Response("",{status:503});
  };
  const response=await onRequestPost({request:req(),env,waitUntil(p){work=p;}});
  assert.equal(response.status,200);assert.ok(work);await work;
 }finally{globalThis.fetch=old;}
});

test("isolated receipt-only preview persists minimal event without processing or granting access",async()=>{
 const old=globalThis.fetch;let count=0;
 try{
  globalThis.fetch=async(raw,opts)=>{
   count++;assert.match(raw,/^https:\/\/mzoxzumlpdvekeqqihov\.supabase\.co\/rest\/v1\/rpc\/bd_sb_enqueue$/);
   assert.deepEqual(JSON.parse(opts.body),{p_id:e.id,p_kind:e.kind,p_resource:e.resource,p_event:e.event});
   return json("pending");
  };
  const receiptEnv={...env,BD_SANDBOX_LIFECYCLE_ENABLED:"0",BD_SANDBOX_WEBHOOK_RECEIPT_ONLY:"1"};
  const response=await onRequestPost({request:req(),env:receiptEnv,waitUntil(){throw Error("must not schedule");}});
  assert.equal(response.status,200);assert.equal((await response.json()).accessGranted,false);assert.equal(count,1);
  assert.equal((await onRequestPost({request:req("https://blast-design-br.pages.dev"),env:receiptEnv})).status,404);
  assert.equal((await onRequestPost({request:req(PREVIEW_ORIGIN,"wrong"),env:receiptEnv})).status,403);
  assert.equal((await onRequestPost({request:req(),env:{...receiptEnv,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"biqsdwzdkxdyqkzvaalr"}})).status,404);
  assert.equal(count,1);
 }finally{globalThis.fetch=old;}
});

test("trusted direct payment checkout binding permits subscription-specific independent corroboration, not guessed amount",async()=>{
 const old=globalThis.fetch;const row={id:"11111111-1111-4111-8111-111111111111",owner_id:"22222222-2222-4222-8222-222222222222",plan_id:"profissional",period:"monthly",amount_cents:19990,state:"ready",checkout_id:"33333333-3333-4333-8333-333333333333",checkout_link:"https://sandbox.asaas.com/checkoutSession/show?id=33333333-3333-4333-8333-333333333333"};
 const key=hkdfSync("sha256",ctx.key,"BLAST-DESIGN:ASAAS:SANDBOX","checkout-record-v1",32);
 row.proof=createHmac("sha256",Buffer.from(key)).update(JSON.stringify([row.owner_id,row.id,row.plan_id,row.period,row.amount_cents,row.checkout_id,row.checkout_link])).digest("hex");
 let direct={id:e.resource,subscription:"sub_a",checkoutSession:row.checkout_id,status:"RECEIVED",value:199.9,dueDate:"2026-12-28",deleted:false};
 let list=[{id:e.resource,subscription:"sub_a",value:199.9,status:"RECEIVED"}],applied=0;
 try{
  globalThis.fetch=async(raw,opt)=>{
   const url=new URL(raw);
   if(url.pathname.endsWith("/payments/pay_a"))return json(direct);
   if(url.pathname.endsWith("/subscriptions/sub_a"))return json({id:"sub_a",status:"ACTIVE",value:199.9,cycle:"MONTHLY"});
   if(url.pathname.endsWith("/bd_sb_tenants"))return json([]);
   if(url.pathname.endsWith("/bd_commercial_sandbox_checkouts"))return json([row]);
   if(url.pathname.endsWith("/payments")&&url.searchParams.has("checkoutSession"))return json({object:"list",hasMore:false,data:[]});
   if(url.pathname.endsWith("/payments")&&url.searchParams.has("subscription"))return json({object:"list",hasMore:false,data:list});
   if(url.pathname.endsWith("/rpc/bd_sb_apply_payment")){applied++;const body=JSON.parse(opt.body);assert.equal(body.p_attempt,row.id);assert.equal(body.p_checkout,row.checkout_id);assert.equal(body.p_paid,true);return json("applied");}
   throw Error("unexpected");
  };
  assert.equal(await processEvent(ctx,e),"applied");assert.equal(applied,1);
  list.push({...list[0],id:"pay_other"});assert.equal(await processEvent(ctx,e),"unmatched");assert.equal(applied,1);
  list=[{...list[0],checkoutSession:"44444444-4444-4444-8444-444444444444"}];assert.equal(await processEvent(ctx,e),"unmatched");
  list=[{id:e.resource,subscription:"sub_a",value:199.9}];direct={...direct,checkoutSession:null};assert.equal(await processEvent(ctx,e),"unmatched");
  assert.equal(applied,1);
 }finally{globalThis.fetch=old;}
});

test("standalone pending payment is ignored only after an authoritative read and accepted durable lease disposition",async()=>{
 const old=globalThis.fetch;
 const job={id:"evt_nonrecurring",kind:"payment",resource_id:"pay_standalone",event_name:"PAYMENT_CREATED",lease_id:"11111111-1111-4111-8111-111111111111"};
 const payment={object:"payment",id:job.resource_id,checkoutSession:null,paymentLink:null,externalReference:null,deleted:false,status:"PENDING",value:250,dueDate:"2026-12-28"};
 let authoritative=payment,ack=true,seen=[];
 try{
  globalThis.fetch=async(raw,opt)=>{
   const url=new URL(raw);
   seen.push(url.pathname);
   if(url.hostname==="api-sandbox.asaas.com"){
    assert.equal(opt.method,"GET");
    assert.equal(opt.headers.access_token,ctx.key);
    assert.equal(url.pathname,"/v3/payments/pay_standalone");
    return json(authoritative);
   }
   assert.equal(url.pathname,"/rest/v1/rpc/bd_sb_finish_event");
   assert.equal(opt.headers.apikey,ctx.ledger);
   const body=JSON.parse(opt.body);
   assert.equal(body.p_id,job.id);assert.equal(body.p_lease,job.lease_id);
   assert.equal(body.p_outcome,authoritative===payment?"ignored_non_recurring":"unmatched");
   return json(ack);
  };
  assert.equal(await processClaimedEvent(ctx,job),"ignored_non_recurring");
  assert.deepEqual(seen,["/v3/payments/pay_standalone","/rest/v1/rpc/bd_sb_finish_event"]);
  ack=false;
  assert.equal(await processClaimedEvent(ctx,job),"retry");
  ack=true;
  for(const changed of [{checkoutSession:"not-null"},{externalReference:"unknown"},{status:"RECEIVED"},{deleted:true},{id:"pay_wrong"},{object:"other"},{checkoutSession:undefined},{paymentLink:"unknown"}]){
   authoritative={...payment,...changed};
   assert.equal(await processClaimedEvent(ctx,job),"unmatched");
  }
 }finally{globalThis.fetch=old;}
});

test("overdue standalone payment uses current provider proof and only the durable ledger may acknowledge it",async()=>{
 const old=globalThis.fetch;
 const job={id:"evt_overdue",kind:"payment",resource_id:"pay_standalone",event_name:"PAYMENT_OVERDUE",lease_id:"11111111-1111-4111-8111-111111111111"};
 const payment={object:"payment",id:job.resource_id,subscription:null,checkoutSession:null,paymentLink:null,externalReference:null,deleted:false,status:"OVERDUE",value:250,dueDate:"2026-12-28"};
 let authoritative=payment,ack=true,seen=[],outcomes=[];
 try{
  globalThis.fetch=async(raw,opt)=>{
   const url=new URL(raw);seen.push(url.pathname);
   if(url.hostname==="api-sandbox.asaas.com"){
    assert.equal(opt.method,"GET");assert.equal(url.pathname,"/v3/payments/pay_standalone");
    return json(authoritative);
   }
   assert.equal(url.pathname,"/rest/v1/rpc/bd_sb_finish_event");
   const body=JSON.parse(opt.body);
   assert.equal(body.p_id,job.id);assert.equal(body.p_lease,job.lease_id);
   outcomes.push(body.p_outcome);
   return json(ack);
  };
  assert.equal(await processClaimedEvent(ctx,job),"ignored_non_recurring");
  assert.deepEqual(seen,["/v3/payments/pay_standalone","/rest/v1/rpc/bd_sb_finish_event"]);
  ack=false;
  assert.equal(await processClaimedEvent(ctx,job),"retry");
  ack=true;
  for(const changed of [{checkoutSession:"known"},{externalReference:"unknown"},{status:"PENDING"},{status:"RECEIVED"},{deleted:true},{id:"pay_wrong"},{object:"other"},{checkoutSession:undefined},{paymentLink:"unknown"}]){
   authoritative={...payment,...changed};
   assert.equal(await processClaimedEvent(ctx,job),"unmatched");
  }
  assert.equal(outcomes[0],"ignored_non_recurring");
  assert.equal(outcomes[1],"ignored_non_recurring");
  assert(outcomes.slice(2).every(x=>x==="unmatched"));
 }finally{globalThis.fetch=old;}
});
