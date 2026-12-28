import test from "node:test";
import assert from "node:assert/strict";
import {adminBilling} from "../functions/api/comercial/faturamento-administrativo.js";
const base="https://blast-design-br.pages.dev/api/comercial/faturamento-administrativo";
const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const key="$aact_prod_TEST_FIXTURE_NOT_A_REAL_KEY",env={BD_ASAAS_PRODUCTION_READ_KEY:key,BD_BILLING_ADMIN_ID:owner};
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{"content-type":"application/json"}});
const req=(q="",method="GET",auth=true)=>new Request(base+q,{method,headers:auth?{authorization:"Bearer test"}:{}});
const fixture={id:"sub_TEST_1",status:"ACTIVE",cycle:"MONTHLY",value:140.5,nextDueDate:"2027-01-01",dateCreated:"2026-12-28",customer:"private-customer",description:"private name",creditCard:{creditCardNumber:"sensitive"}};
function mock({user=owner,role="admin",active=true,rows=[fixture],payments=[{id:"pay_TEST_1",subscription:"sub_TEST_1",value:140.5,status:"CONFIRMED",dueDate:"2027-01-01",invoiceUrl:"https://private.invalid"}],status=200}={}){
 const calls=[];const fetchImpl=async(u,o)=>{calls.push({url:String(u),opts:o});if(String(u).includes("/auth/v1/user"))return json({id:user});if(String(u).includes("/rest/v1/bd_profiles"))return json([{role,active}]);return String(u).endsWith("/payments")?json({object:"list",data:payments,hasMore:false},status):json({object:"list",data:rows,hasMore:false,totalCount:rows.length},status);};return {calls,fetchImpl};
}
test("origin, method, owner and admin membership fail closed",async()=>{
 for(const input of [new Request("https://preview.pages.dev/"),req("","POST"),req("","GET",false)]){
  const m=mock();const r=await adminBilling({request:input,env,fetchImpl:m.fetchImpl});assert.ok(r.status>=400);assert.ok(m.calls.every(c=>c.url.includes("supabase.co")));
 }
 for(const options of [{user:other},{role:"client"},{active:false}]){
  const m=mock(options);const r=await adminBilling({request:req(),env,fetchImpl:m.fetchImpl});assert.equal(r.status,403);assert.ok(m.calls.every(c=>c.url.includes("supabase.co")));
 }
});
test("dedicated owner and production key required; Sandbox never reused",async()=>{
 for(const e of [{BD_ASAAS_PRODUCTION_READ_KEY:key},{BD_BILLING_ADMIN_ID:owner,ASAAS_API_KEY:key},{BD_BILLING_ADMIN_ID:owner,BD_ASAAS_PRODUCTION_READ_KEY:"$aact_hmlg_TEST"}]){
 const m=mock(),r=await adminBilling({request:req(),env:e,fetchImpl:m.fetchImpl});assert.ok(r.status>=400);assert.equal(m.calls.length,2);
 }
});
test("fixed customer group, read only, fixed host, no private customer data",async()=>{
 const m=mock(),r=await adminBilling({request:req("?customerGroupName=ATTACKER&url=https://invalid.example"),env,fetchImpl:m.fetchImpl});
 assert.equal(r.status,200);const c=m.calls[2];const u=new URL(c.url);assert.equal(u.origin,"https://api.asaas.com");assert.equal(u.searchParams.get("customerGroupName"),"BLAST DESIGN - Administrativo");assert.equal(c.opts.method,"GET");assert.equal(c.opts.redirect,"manual");assert.match(r.headers.get("cache-control"),/no-store/);
 const raw=await r.text(),b=JSON.parse(raw);assert.equal(b.rows[0].valueCents,14050);assert.equal(b.accessGranted,false);for(const s of ["private-customer","private name","sensitive",key])assert.ok(!raw.includes(s));
});
test("empty group returns a genuine empty state",async()=>{const m=mock({rows:[]}),r=await adminBilling({request:req(),env,fetchImpl:m.fetchImpl});assert.equal(r.status,200);assert.deepEqual((await r.json()).rows,[]);});
test("only IDs in filtered page may enumerate payment history",async()=>{
 for(const query of ["?subscription=sub_OUTSIDE","?subscription=../secret","?offset=3"]){
  const m=mock(),r=await adminBilling({request:req(query),env,fetchImpl:m.fetchImpl});assert.ok(r.status>=400);assert.ok(m.calls.every(x=>!x.url.endsWith("/payments")));
 }
 const eligible=mock(),r=await adminBilling({request:req("?subscription=sub_TEST_1"),env,fetchImpl:eligible.fetchImpl});assert.equal(r.status,200);assert.equal(eligible.calls[3].url,"https://api.asaas.com/v3/subscriptions/sub_TEST_1/payments");assert.equal(eligible.calls[3].opts.method,"GET");const raw=await r.text();assert.equal(JSON.parse(raw).history.rows[0].status,"CONFIRMED");assert.ok(!raw.includes("private.invalid"));
});
test("mismatched payment records, provider errors and invalid responses cannot appear as subscriptions",async()=>{
 const m=mock({payments:[{id:"pay_TEST_1",subscription:"sub_OTHER"}]});assert.equal((await adminBilling({request:req("?subscription=sub_TEST_1"),env,fetchImpl:m.fetchImpl})).status,502);
 const n=mock({status:403});assert.equal((await adminBilling({request:req(),env,fetchImpl:n.fetchImpl})).status,502);
 const z=mock({rows:[{id:"bad-id"}]});assert.equal((await adminBilling({request:req(),env,fetchImpl:z.fetchImpl})).status,502);
});
