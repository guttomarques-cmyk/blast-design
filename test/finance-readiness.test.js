import test from "node:test";
import assert from "node:assert/strict";
import {checkProductionFinance} from "../functions/api/comercial/diagnostico-financeiro.js";
const origin="https://blast-design-br.pages.dev",path="/api/comercial/diagnostico-financeiro";
const testKey="$aact_prod_TEST_FIXTURE_NOT_A_REAL_KEY";
function req(url=origin+path,method="GET",bearer=true){return new Request(url,{method,headers:bearer?{authorization:"Bearer fake-user-token"}:{}});}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
function mock({role="admin",active=true,provider=json({object:"list",data:[{private:"must never leak"}]})}={}){
 const calls=[];const fetchImpl=async(url,opts)=>{calls.push({url:String(url),opts});if(String(url).includes("/auth/v1/user"))return json({id:"test-user"});if(String(url).includes("/rest/v1/bd_profiles"))return json([{role,active}]);return provider;};return {calls,fetchImpl};
}
test("non-production host and POST are rejected before any network",async()=>{
 for(const request of [req("https://preview.pages.dev"+path),req(origin+path,"POST")]){
  const m=mock(),res=await checkProductionFinance({request,env:{BD_ASAAS_PRODUCTION_READ_KEY:testKey},fetchImpl:m.fetchImpl});
  assert.ok([404,405].includes(res.status));assert.equal(m.calls.length,0);
 }
});
test("anonymous and non-admin requests never reach Asaas",async()=>{
 for(const [request,role,active] of [[req(origin+path,"GET",false),"admin",true],[req(),"client",true],[req(),"admin",false]]){
  const m=mock({role,active}),res=await checkProductionFinance({request,env:{BD_ASAAS_PRODUCTION_READ_KEY:testKey},fetchImpl:m.fetchImpl});
  assert.ok([401,403].includes(res.status));assert.ok(m.calls.every(x=>x.url.includes("supabase.co")));
 }
});
test("legacy Sandbox key and absent dedicated key do not trigger any provider calls",async()=>{
 for(const env of [{ASAAS_API_KEY:"$aact_hmlg_TEST"},{BD_ASAAS_PRODUCTION_READ_KEY:"$aact_hmlg_TEST"},{}]){
  const m=mock(),res=await checkProductionFinance({request:req(),env,fetchImpl:m.fetchImpl});
  assert.equal(res.status,503);assert.equal(m.calls.length,2);assert.equal((await res.json()).checkoutEnabled,false);
 }
});
test("positive diagnostic uses fixed GET and hides all provider data",async()=>{
 const m=mock(),res=await checkProductionFinance({request:req(origin+path+"?url=https://untrusted.invalid"),env:{BD_ASAAS_PRODUCTION_READ_KEY:testKey,ASAAS_API_URL:"https://untrusted.invalid"},fetchImpl:m.fetchImpl});
 assert.equal(res.status,200);const last=m.calls.at(-1);
 assert.equal(last.url,"https://api.asaas.com/v3/subscriptions?limit=1&offset=0");
 assert.equal(last.opts.method,"GET");assert.equal(last.opts.redirect,"manual");assert.equal(last.opts.headers.access_token,testKey);
 assert.match(res.headers.get("cache-control"),/no-store/);
 const raw=await res.text(),body=JSON.parse(raw);assert.equal(body.connected,true);assert.equal(body.checkoutEnabled,false);
 assert.ok(!raw.includes(testKey));assert.ok(!raw.includes("must never leak"));
});
test("rejected provider and redirects fail closed without leaking response",async()=>{
 for(const code of [302,401,403,429,500]){
  const m=mock({provider:json({private:"secret-response"},code)});
  const res=await checkProductionFinance({request:req(),env:{BD_ASAAS_PRODUCTION_READ_KEY:testKey},fetchImpl:m.fetchImpl});
  assert.ok(res.status>=400);const raw=await res.text();assert.equal(JSON.parse(raw).connected,false);assert.ok(!raw.includes("secret-response"));
 }
});
