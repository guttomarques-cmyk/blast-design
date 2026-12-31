import test from "node:test";
import assert from "node:assert/strict";
import {labBilling} from "../functions/api/comercial/homologar-ciclo-v2.js";
const ORIGIN="https://lab-billing-v2.blast-design-br.pages.dev";
const ACTOR="11111111-2222-4333-8444-555555555555";
const ENV={ASAAS_API_URL:"https://api-sandbox.asaas.com/v3",BD_SANDBOX_LIFECYCLE_PROJECT_REF:"mzoxzumlpdvekeqqihov",BD_SANDBOX_ISOLATED_CHECKOUT_ENABLED:"1",ASAAS_API_KEY:"$aact_hmlg_fake",BD_SANDBOX_LIFECYCLE_DB_SECRET:"sb_secret_fake",BD_SANDBOX_CHECKOUT_ACTOR_ID:ACTOR};
const endpoint=ORIGIN+"/api/comercial/homologar-ciclo-v2";
const req=(method="GET",body,headers={})=>new Request(endpoint,{method,headers:{Authorization:"Bearer fictitious",Origin:ORIGIN,...headers},...(body?{body:JSON.stringify(body)}:{})});
const json=value=>new Response(JSON.stringify(value),{headers:{"content-type":"application/json"}});
const forbidden=()=>{assert.fail("Unexpected network request");};
test("production hostname is rejected before even checking credentials",async()=>{
 const r=await labBilling({request:new Request("https://blast-design-br.pages.dev/api/comercial/homologar-ciclo-v2"),env:ENV,fetchImpl:forbidden});
 assert.equal(r.status,404);
});
test("production provider key or database cannot be used",async()=>{
 for(const env of [{...ENV,ASAAS_API_KEY:"$aact_prod_fake"},{...ENV,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"biqsdwzdkxdyqkzvaalr"},{...ENV,ASAAS_API_URL:"https://api.asaas.com/v3"}]){
  assert.equal((await labBilling({request:req(),env,fetchImpl:forbidden})).status,503);
 }
});
test("non-origin mutation is rejected",async()=>assert.equal((await labBilling({request:req("POST",{action:"create"},{Origin:"https://other.example"}),env:ENV,fetchImpl:forbidden})).status,403));
test("anonymous access is rejected",async()=>assert.equal((await labBilling({request:new Request(endpoint),env:ENV,fetchImpl:forbidden})).status,401));
function fake(dbResult,{actor=ACTOR,admin=true}={}){
 const calls=[];
 const fetchImpl=async(url,init={})=>{
  calls.push([url,init.method||"GET"]);
  if(url.includes("/auth/v1/user"))return json({id:actor});
  if(url.includes("/rest/v1/bd_profiles"))return json([{role:admin?"admin":"client",active:true}]);
  if(url.endsWith("/bd_billing_reserve_order"))return json("existing");
  if(url.endsWith("/bd_billing_order_status"))return json(dbResult);
  if(url.startsWith(ENV.ASAAS_API_URL+"/subscriptions?"))return json({object:"list",data:[]});
  assert.fail("Unexpected remote operation: "+url);
 };
 return {fetchImpl,calls};
}
test("admin who is not designated test actor cannot use laboratory",async()=>{
 const f=fake(null,{actor:"b2222222-2222-4222-8222-222222222222"});
 assert.equal((await labBilling({request:req(),env:ENV,fetchImpl:f.fetchImpl})).status,403);
 assert.equal(f.calls.length,2);
});
test("GET only queries isolated database and provider",async()=>{
 const f=fake({state:"none"});
 const r=await labBilling({request:req(),env:ENV,fetchImpl:f.fetchImpl});
 assert.equal(r.status,200);assert.equal((await r.json()).status,"sandbox_connected");
 assert.equal(f.calls.filter(([url])=>url.startsWith(ENV.ASAAS_API_URL)).length,1);
});
test("repeated checkout returns stored official Sandbox URL without new provider mutation",async()=>{
 const checkoutId="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
 const f=fake({state:"ready",checkoutId});
 const r=await labBilling({request:req("POST",{action:"create"}),env:ENV,fetchImpl:f.fetchImpl});
 assert.equal(r.status,200);assert.equal((await r.json()).checkoutUrl,"https://sandbox.asaas.com/checkoutSession/show?id="+checkoutId);
 assert.equal(f.calls.filter(([u])=>u.startsWith(ENV.ASAAS_API_URL)).length,0);
});
test("uncertain reservation cannot produce duplicate checkout",async()=>{
 const f=fake({state:"unknown"});
 const r=await labBilling({request:req("POST",{action:"create"}),env:ENV,fetchImpl:f.fetchImpl});
 assert.equal(r.status,409);assert.equal(f.calls.filter(([u])=>u.startsWith(ENV.ASAAS_API_URL)).length,0);
});

// Synthetic full-cycle contract. These fixtures do not reach Asaas or a live DB.
const ORDER="9e71d414-39c1-482e-9f57-3a980693d6e4",OWNER="7573df59-7b14-425b-915a-338bfa370094";
const CHECKOUT="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const clock=()=>new Date("2026-12-31T15:00:00Z");
const baseOrder={id:ORDER,ownerId:OWNER,planId:"profissional",period:"monthly",amountCents:19990,firstDueDate:"2026-12-31",state:"ready",checkoutId:CHECKOUT};
const subFixture={id:"sub_fixture",customer:"cus_fixture",status:"ACTIVE",value:199.90,cycle:"MONTHLY"};
const payment={id:"pay_fixture",subscription:subFixture.id,customer:subFixture.customer,checkoutSession:CHECKOUT,dueDate:"2026-12-31",value:199.90,status:"CONFIRMED",deleted:false};
const list=data=>({object:"list",data,totalCount:data.length,hasMore:false});
function cycleFixture({order=baseOrder,checkoutRows=[payment],ledger=[payment],subscription=subFixture,lookup=order,claim=true,receipt="received",apply="applied",reserve="reserved",checkoutResult={id:CHECKOUT,status:"ACTIVE",externalReference:"bd-sandbox-v2-"+ORDER},badList=null}={}){
 const calls=[],mutations=[];
 const fetchImpl=async(url,init={})=>{
  const u=new URL(url), body=init.body?JSON.parse(init.body):null;
  calls.push({url,method:init.method||"GET",body});
  if(u.hostname==="biqsdwzdkxdyqkzvaalr.supabase.co"){
   if(u.pathname==="/auth/v1/user")return json({id:ACTOR});
   if(u.pathname==="/rest/v1/bd_profiles")return json([{role:"admin",active:true}]);
  }
  if(u.hostname==="mzoxzumlpdvekeqqihov.supabase.co"){
   const name=u.pathname.split("/").at(-1);
   if(name==="bd_billing_order_status")return json(order);
   if(name==="bd_billing_lookup_order")return json(lookup);
   mutations.push({name,body});
   if(name==="bd_billing_reserve_order")return json(reserve);
   if(name==="bd_billing_record_checkout")return json("ready");
   if(name==="bd_billing_receive_event")return json(receipt);
   if(name==="bd_billing_claim_events"){
    const event=mutations.find(x=>x.name==="bd_billing_receive_event")?.body.p_id;
    return json(claim?[{id:event,leaseId:"lease-fixture"}]:[]);
   }
   if(name==="bd_billing_apply_snapshot")return json(apply);
  }
  if(u.origin==="https://api-sandbox.asaas.com"){
   if(u.pathname==="/v3/checkouts"){assert.equal(init.method,"POST");return json(checkoutResult);}
   if(u.pathname==="/v3/payments"){assert.equal(u.searchParams.get("checkoutSession"),CHECKOUT);return json(badList||list(checkoutRows));}
   if(u.pathname==="/v3/subscriptions/"+subFixture.id)return json(subscription);
   if(u.pathname==="/v3/subscriptions/"+subFixture.id+"/payments")return json(list(ledger));
  }
  assert.fail("Unexpected fixture request: "+u.origin+u.pathname);
 };
 return {calls,mutations,fetchImpl};
}
async function runCycle(f,action="reconcile"){
 const r=await labBilling({request:req("POST",{action}),env:ENV,fetchImpl:f.fetchImpl,clock});
 return {http:r.status,...await r.json()};
}
test("new test checkout is persisted and may only target the isolated provider",async()=>{
 const f=cycleFixture({order:{...baseOrder,state:"creating",checkoutId:null}});
 const r=await runCycle(f,"create");
 assert.equal(r.status,"ready");assert.equal(r.checkoutUrl,"https://sandbox.asaas.com/checkoutSession/show?id="+CHECKOUT);
 assert.equal(r.productionAccessGranted,false);
 const provider=f.calls.find(x=>x.url==="https://api-sandbox.asaas.com/v3/checkouts");
 assert.equal(provider.body.externalReference,"bd-sandbox-v2-"+ORDER);
 assert.equal(provider.body.items[0].value,199.9);
 assert.ok(Object.values(provider.body.callback).every(x=>x.startsWith(ORIGIN+"/")));
 assert.equal(f.mutations.at(-1).body.p_checkout,CHECKOUT);
});
test("unverified checkout reserves unknown rather than permitting retry",async()=>{
 const f=cycleFixture({order:{...baseOrder,state:"creating",checkoutId:null},checkoutResult:{id:CHECKOUT,status:"ACTIVE",externalReference:"wrong"}});
 const r=await runCycle(f,"create");
 assert.equal(r.http,502);assert.equal(r.status,"provider_response_unverified");assert.equal(f.mutations.at(-1).body.p_checkout,null);
});
test("a confirmed matching subscription and payment may apply only a synthetic entitlement",async()=>{
 const f=cycleFixture(),r=await runCycle(f);
 assert.equal(r.status,"sandbox_entitlement_applied");assert.equal(r.productionAccessGranted,false);assert.equal(r.financialState,"verified_candidate");
 const a=f.mutations.find(x=>x.name==="bd_billing_apply_snapshot").body;
 assert.equal(a.p_order,ORDER);assert.equal(a.p_checkout,CHECKOUT);assert.equal(a.p_subscription,subFixture.id);assert.equal(a.p_customer,subFixture.customer);assert.equal(a.p_payment,payment.id);assert.equal(a.p_activate,true);assert.equal(a.p_coverage,"2027-01-31");
 assert.equal(f.calls.filter(x=>x.url.startsWith("https://api-sandbox.asaas.com")).every(x=>x.method==="GET"),true);
});
test("pending payment without previous binding never creates an entitlement",async()=>{
 const p={...payment,status:"PENDING"},f=cycleFixture({ledger:[p],checkoutRows:[p]});
 const r=await runCycle(f);
 assert.equal(r.status,"pending_payment");assert.deepEqual(f.mutations,[]);
});
test("a refund or cancellation of an existing binding is applied as a non-active state",async()=>{
 const order={...baseOrder,subscriptionId:subFixture.id,customerId:subFixture.customer,paymentId:payment.id};
 for(const [state,subscription,ledger] of [["refunded",subFixture,[{...payment,status:"REFUNDED"}]],["canceled",{...subFixture,status:"INACTIVE"},[payment]]]){
  const f=cycleFixture({order,subscription,ledger}),r=await runCycle(f);
  assert.equal(r.status,"sandbox_access_state_applied");assert.equal(r.financialState,state);assert.equal(r.productionAccessGranted,false);
  assert.equal(f.mutations.at(-1).body.p_state,state);assert.equal(f.mutations.at(-1).body.p_coverage,null);
 }
});
test("inconsistency between checkout list, subscription, ledger or durable order fails closed",async()=>{
 for(const opts of [
  {checkoutRows:[{...payment,customer:"cus_other"}]},
  {checkoutRows:[{...payment,id:"pay_other"}]},
  {checkoutRows:[{...payment,customer:null}]},
  {checkoutRows:[payment,{...payment,checkoutSession:null}]},
  {subscription:{...subFixture,id:"sub_other"}},
  {ledger:[{...payment,id:"pay_other"}]},
  {lookup:{...baseOrder,checkoutId:"bbbbbbbb-cccc-4ddd-8eee-ffffffffffff"}},
  {badList:{...list([payment]),totalCount:3}},
  {checkoutRows:[payment,{...payment,id:"pay_ambiguous"}]}
 ]){
  const f=cycleFixture(opts),r=await runCycle(f);
  assert.ok(["provider_unconfirmed","order_in_review","ambiguous_payment"].includes(r.status),r.status);
  assert.deepEqual(f.mutations,[]);
 }
});
test("a repeated event with no lease is not falsely reported as applied",async()=>{
 const f=cycleFixture({receipt:"duplicate",claim:false}),r=await runCycle(f);
 assert.equal(r.http,202);assert.equal(r.status,"event_not_claimed");assert.equal(r.productionAccessGranted,false);
 assert.equal(f.mutations.some(x=>x.name==="bd_billing_apply_snapshot"),false);
});
