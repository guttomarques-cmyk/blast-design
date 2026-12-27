import test from "node:test";
import assert from "node:assert/strict";
import worker,{completePaymentSnapshot,reconcileTenant,reconcileBatch} from "../commercial-sandbox-reconciler.js";
const ctx={key:"test-provider",ledger:"sb_secret_fixture",db:"https://mzoxzumlpdvekeqqihov.supabase.co/rest/v1/"};
const env={BD_SANDBOX_RECONCILE_ENABLED:"1",BD_SANDBOX_LIFECYCLE_ENABLED:"1",ASAAS_API_KEY:ctx.key,ASAAS_API_URL:"https://api-sandbox.asaas.com/v3",BD_SANDBOX_LIFECYCLE_DB_SECRET:ctx.ledger,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"mzoxzumlpdvekeqqihov"};
const job={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",subscription_id:"sub_a",reconcile_lease:"11111111-1111-4111-8111-111111111111"};
const pay=(id,status="CONFIRMED",subscription="sub_a")=>({id,subscription,status,dueDate:"2026-12-26",value:199.90,customer:"PRIVATE"});
const json=x=>Response.json(x);
const page=(data,totalCount,hasMore=false,offset=0)=>({object:"list",data,totalCount,hasMore,offset});
const withFetch=async(fn,run)=>{const old=globalThis.fetch;globalThis.fetch=fn;try{return await run();}finally{globalThis.fetch=old;}};
test("cron is disabled by default, denies active database and production provider, and exposes no route",async()=>{
 await withFetch(()=>{throw Error("network not expected");},async()=>{
  assert.equal((await reconcileBatch({})).status,"disabled");
  assert.equal((await reconcileBatch({...env,BD_SANDBOX_RECONCILE_ENABLED:"0"})).status,"disabled");
  assert.equal((await reconcileBatch({...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"biqsdwzdkxdyqkzvaalr"})).status,"disabled");
  assert.equal((await reconcileBatch({...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"unreviewedprojectabc"})).status,"disabled");
  assert.equal((await reconcileBatch({...env,ASAAS_API_URL:"https://api.asaas.com/v3"})).status,"disabled");
  assert.equal(worker.fetch().status,404);
 });
});
test("full paginated lists, exact subscription binding, no PII or raw provider status",async()=>{
 const seen=[];
 await withFetch(async(raw,opt)=>{
  const url=new URL(raw);assert.equal(url.hostname,"api-sandbox.asaas.com");assert.equal(opt.method,"GET");
  assert.equal(opt.headers.access_token,ctx.key);assert.equal(opt.headers.apikey,undefined);
  assert.equal(url.searchParams.get("subscription"),"sub_a");
  seen.push(url.searchParams.get("offset"));
  return seen.length===1?json(page([pay("pay_1")],2,true,0)):json(page([pay("pay_2","OVERDUE")],2,false,1));
 },async()=>{
  assert.deepEqual(await completePaymentSnapshot(ctx,"sub_a"),[
   {id:"pay_1",due_date:"2026-12-26",amount_cents:19990,paid:true},
   {id:"pay_2",due_date:"2026-12-26",amount_cents:19990,paid:false}]);
  assert.deepEqual(seen,["0","1"]);
 });
});
test("refuses cross-subscription, malformed, incomplete, changing total and duplicates",async()=>{
 const cases=[
  [page([pay("pay_1","CONFIRMED","sub_b")],1)],
  [page([pay("pay_1")],2)],
  [page([pay("pay_1")],2,true),page([pay("pay_2")],3,false,1)],
  [page([pay("pay_1")],2,true),page([pay("pay_1")],2,false,1)],
  [page([],2,true)],
  [page([],301)],
 ];
 for(const responses of cases){
  await withFetch(async()=>json(responses.shift()),async()=>assert.rejects(completePaymentSnapshot(ctx,"sub_a")));
 }
});
test("periodic recovery submits one atomic normalized snapshot; no checkout or provider writes",async()=>{
 const paths=[];
 await withFetch(async(raw,opt)=>{
  const url=new URL(raw);paths.push(url.pathname);
  if(url.hostname==="api-sandbox.asaas.com"){
   assert.equal(opt.method,"GET");
   return url.pathname.endsWith("/subscriptions/sub_a")?json({id:"sub_a",status:"ACTIVE",cycle:"MONTHLY",value:199.90}):json(page([pay("pay_1")],1));
  }
  assert.equal(opt.headers.apikey,ctx.ledger);
  const p=JSON.parse(opt.body);assert.equal(p.p_tenant,job.id);assert.equal(p.p_lease,job.reconcile_lease);
  assert.equal(p.p_active,true);assert.equal(p.p_payments.length,1);assert.equal(p.p_payments[0].paid,true);
  assert.equal(p.p_payments[0].customer,undefined);return json("applied");
 },async()=>assert.equal(await reconcileTenant(ctx,job),"applied"));
 assert.deepEqual(paths,["/v3/subscriptions/sub_a","/v3/payments","/rest/v1/rpc/bd_sb_apply_reconciliation"]);
});
test("incomplete or failed provider recovery does not refresh payment evidence",async()=>{
 await withFetch(async(raw,opt)=>{
  const url=new URL(raw);
  if(url.pathname.endsWith("/subscriptions/sub_a"))return json({id:"sub_a",status:"ACTIVE",cycle:"MONTHLY",value:199.90});
  if(url.pathname.endsWith("/payments"))return json(page([],2));
  assert.match(url.pathname,/bd_sb_fail_reconciliation$/);assert.equal(JSON.parse(opt.body).p_outcome,"retry");
  return json(true);
 },async()=>assert.equal(await reconcileTenant(ctx,job),"retry"));
});
test("missing subscription produces inactive snapshot without rewriting payment history",async()=>{
 await withFetch(async(raw,opt)=>{
  const u=new URL(raw);
  if(u.pathname.endsWith("/subscriptions/sub_a"))return new Response("",{status:404});
  assert.match(u.pathname,/bd_sb_apply_reconciliation$/);
  const p=JSON.parse(opt.body);assert.equal(p.p_active,false);assert.equal(p.p_payments,null);return json("applied");
 },async()=>assert.equal(await reconcileTenant(ctx,job),"applied"));
});
test("scheduled batch takes bounded durable claims and reports counts, not tenant/customer details",async()=>{
 await withFetch(async(raw,opt)=>{
  const u=new URL(raw);
  if(u.pathname.endsWith("/bd_sb_claim_events")){assert.equal(JSON.parse(opt.body).p_limit,3);return json([]);}
  assert.match(u.pathname,/bd_sb_claim_tenants$/);assert.equal(JSON.parse(opt.body).p_limit,2);return json([]);
 },async()=>assert.deepEqual(await reconcileBatch(env),{status:"ok",events:0,tenants:0,applied:0,retry:0,unmatched:0,ignored:0,errors:0}));
});
