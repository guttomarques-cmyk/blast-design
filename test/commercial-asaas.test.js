import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import {PLANS, quotePlan, ANNUAL_DISCOUNT_PERCENT} from "../src/commercial-plans.js";

import {PREVIEW_ORIGIN} from "../src/commercial-sandbox-origin.js";
const health=PREVIEW_ORIGIN+"/api/comercial/health";
const config={ASAAS_API_KEY:"fixture-private",ASAAS_API_URL:"https://api-sandbox.asaas.com/v3"};
const request=(method="GET",authenticated=true)=>new Request(health,{method,headers:authenticated?{authorization:"Bearer fixture-session"}:{}});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
function mock(t,provider,role="admin",active=true){
 const calls=[];
 t.mock.method(globalThis,"fetch",async (url,options)=>{
   calls.push({url:String(url),options});
   if(String(url).includes("/auth/v1/user"))return json({id:"test-admin"});
   if(String(url).includes("/rest/v1/bd_profiles"))return json([{role,active}]);
   return provider(url,options);
 });
 return calls;
}
test("three proposed plans use integer-cent server-independent display quotes",()=>{
 assert.deepEqual(PLANS.map(p=>p.monthlyCents),[19990,79990,249990]);
 assert.deepEqual(PLANS.map(p=>p.seats),[1,10,50]);
 assert.equal(ANNUAL_DISCOUNT_PERCENT,15);
 assert.equal(quotePlan("profissional","annual").totalCents,203898);
 assert.equal(quotePlan("empresarial","annual").totalCents,815898);
 assert.equal(quotePlan("corporativo","annual").totalCents,2549898);
 assert.throws(()=>quotePlan("unknown"),RangeError);
 assert.throws(()=>quotePlan("profissional","weekly"),RangeError);
});
test("anonymous caller, non-GET and unknown billing API cannot contact provider",async t=>{
 const calls=mock(t,()=>{throw Error("unexpected provider call")});
 assert.equal((await worker.fetch(request("GET",false),config)).status,401);
 assert.equal((await worker.fetch(request("POST"),config)).status,405);
 assert.equal((await worker.fetch(new Request("https://example.test/api/comercial/checkout"),config)).status,404);
 for(const host of ["https://blast-design-br.pages.dev","https://example.test","https://blast-design.pages.dev"]){
  assert.equal((await worker.fetch(new Request(host+"/api/comercial/health",{headers:{authorization:"Bearer fixture-session"}}),config)).status,404);
 }
 assert.equal(calls.length,0);
});
test("active but non-admin profile is denied before provider",async t=>{
 const calls=mock(t,()=>{throw Error("unexpected provider call")},"client");
 assert.equal((await worker.fetch(request(),config)).status,403);
 assert.equal(calls.length,2);
});
test("inactive administrator is denied",async t=>{
 const calls=mock(t,()=>{throw Error("unexpected provider call")},"admin",false);
 assert.equal((await worker.fetch(request(),config)).status,403);
 assert.equal(calls.length,2);
});
test("missing secret or non-sandbox URL are fail-closed",async t=>{
 const calls=mock(t,()=>{throw Error("unexpected provider call")});
 assert.equal((await (await worker.fetch(request(),{})).json()).status,"missing_secret");
 for(const base of ["https://api.asaas.com/v3","https://attacker.test/v3","https://api-sandbox.asaas.com/v3?redirect=1",""]){
   const result=await (await worker.fetch(request(),{...config,ASAAS_API_URL:base})).json();
   assert.equal(result.status,"sandbox_required");
   assert.equal(result.connected,false);
 }
 assert.equal(calls.length,10);
});
test("real connection criterion is authenticated list response at pinned sandbox URL; no data or key leaks",async t=>{
 const calls=mock(t,()=>json({object:"list",data:[{customer:"private-fixture",id:"subscription-fixture"}]}));
 const response=await worker.fetch(request(),config);
 assert.equal(response.status,200);
 assert.equal(response.headers.get("cache-control"),"no-store");
 const result=await response.json();
 assert.equal(result.connected,true);
 assert.equal(result.checkoutEnabled,false);
 assert.equal(result.environment,"sandbox");
 assert.doesNotMatch(JSON.stringify(result),/fixture/);
 assert.equal(calls[2].url,"https://api-sandbox.asaas.com/v3/subscriptions?limit=1&offset=0");
 assert.equal(calls[2].options.headers.access_token,"fixture-private");
 assert.equal(calls[2].options.method,"GET");
 assert.equal(calls[2].options.redirect,"manual");
 assert(!calls[2].options.headers.authorization);
 assert(!calls[0].options.headers.access_token);
});
test("rejected key, provider limits, invalid response and redirect never report connected",async t=>{
 let response;
 const calls=mock(t,()=>response);
 for(const [upstream,expected] of [[json({error:"fixture-private"},401),"credential_rejected"],[json({error:"fixture-private"},429),"rate_limited"],[json({object:"error"}),"invalid_response"],[new Response(null,{status:307,headers:{location:"https://attacker.test/fixture-private"}}),"provider_error"]]){
   response=upstream;
   const result=await (await worker.fetch(request(),config)).json();
   assert.equal(result.status,expected);
   assert.equal(result.connected,false);
   assert.doesNotMatch(JSON.stringify(result),/fixture-private|attacker/);
 }
 assert.equal(calls.length,12);
});
test("network and timeout errors are sanitized",async t=>{
 let error=new Error("fixture-private");
 mock(t,()=>{throw error;});
 assert.equal((await(await worker.fetch(request(),config)).json()).status,"unavailable");
 error=new DOMException("fixture-private","TimeoutError");
 const result=await(await worker.fetch(request(),config)).json();
 assert.equal(result.status,"timeout");
 assert.doesNotMatch(JSON.stringify(result),/fixture-private/);
});
