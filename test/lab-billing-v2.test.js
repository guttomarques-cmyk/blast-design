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