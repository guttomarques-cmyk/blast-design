import test from "node:test";
import assert from "node:assert/strict";
import {onRequestGet,onRequestPost} from "../functions/api/comercial/conta.js";
import {PREVIEW_ORIGIN} from "../src/commercial-sandbox-origin.js";
const actor="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",tenant="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",id="33333333-3333-4333-8333-333333333333";
const env={BD_SANDBOX_ENTITLEMENTS_ENABLED:"1",BD_SANDBOX_LIFECYCLE_ENABLED:"1",BD_SANDBOX_LIFECYCLE_PROJECT_REF:"abcdefghijklmnopqrst",BD_SANDBOX_LIFECYCLE_DB_SECRET:"sb_secret_fixture",BD_SANDBOX_LIFECYCLE_PUBLISHABLE_KEY:"sb_publishable_fixture",ASAAS_API_KEY:"provider-fixture",ASAAS_API_URL:"https://api-sandbox.asaas.com/v3"};
const jwt="aaa.bbb.ccc";
const headers={authorization:"Bearer "+jwt,origin:PREVIEW_ORIGIN,"content-type":"application/json"};
const get=(origin=PREVIEW_ORIGIN,head=headers)=>new Request(origin+"/api/comercial/conta?tenant="+tenant,{headers:head});
const post=(b,head=headers)=>new Request(PREVIEW_ORIGIN+"/api/comercial/conta",{method:"POST",headers:head,body:JSON.stringify(b)});
const account={tenantId:tenant,active:true,planId:"profissional",role:"owner",limits:{users:1,projects:10,aiAnalyses:20},usage:{users:1,projects:10,aiAnalyses:20}};
const json=x=>Response.json(x);
const withFetch=async(fn,run)=>{const old=globalThis.fetch;globalThis.fetch=fn;try{return await run();}finally{globalThis.fetch=old;}};
test("quota endpoint denies official host, missing flag, original database and foreign POST origin",async()=>{
 let calls=0;
 await withFetch(()=>{calls++;throw Error("unexpected fetch");},async()=>{
  assert.equal((await onRequestGet({request:get("https://blast-design-br.pages.dev"),env})).status,404);
  assert.equal((await onRequestGet({request:get(),env:{...env,BD_SANDBOX_ENTITLEMENTS_ENABLED:"0"}})).status,404);
  assert.equal((await onRequestGet({request:get(),env:{...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"biqsdwzdkxdyqkzvaalr"}})).status,503);
  assert.equal((await onRequestGet({request:get(),env:{...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"mzoxzumlpdvekeqqihov"}})).status,503);
  assert.equal((await onRequestPost({request:post({tenantId:tenant,id,action:"allocate_ai"},{...headers,origin:"https://example.org"}),env})).status,403);
  assert.equal((await onRequestGet({request:get(PREVIEW_ORIGIN,{}),env})).status,401);
 });
 assert.equal(calls,0,"blocked configuration must not contact Auth or database");
});
test("JWT validated only against isolated Auth; RPC actor comes only from provider identity",async()=>{
 await withFetch(async(raw,opt)=>{
  const u=new URL(raw);assert.equal(u.hostname,"abcdefghijklmnopqrst.supabase.co");
  if(u.pathname==="/auth/v1/user"){assert.equal(opt.headers.apikey,env.BD_SANDBOX_LIFECYCLE_PUBLISHABLE_KEY);assert.equal(opt.headers.authorization,"Bearer "+jwt);return json({id:actor,aud:"authenticated",is_anonymous:false});}
  assert.equal(u.pathname,"/rest/v1/rpc/bd_sb_account_status");assert.equal(opt.headers.apikey,env.BD_SANDBOX_LIFECYCLE_DB_SECRET);assert.equal(opt.headers.authorization,undefined);
  assert.deepEqual(JSON.parse(opt.body),{p_tenant:tenant,p_actor:actor});return json(account);
 },async()=>{
  const r=await onRequestGet({request:get(),env});assert.equal(r.status,200);
  const b=await r.json();assert.equal(b.operationalAccessGranted,false);assert.equal(b.account.usage.projects,10);
 });
});
test("invalid or anonymous authentication cannot access RPC",async()=>{
 for(const answer of [new Response("",{status:401}),json({id:actor,aud:"authenticated",is_anonymous:true})]){
  await withFetch(async(raw)=>{assert.match(raw,/auth\/v1\/user$/);return answer;},async()=>assert.equal((await onRequestGet({request:get(),env})).status,401));
 }
});
test("forged actor/plan/paid flags ignored; server decides quota",async()=>{
 await withFetch(async(raw,opt)=>{
  if(raw.endsWith("/auth/v1/user"))return json({id:actor,aud:"authenticated"});
  assert.match(raw,/bd_sb_allocate$/);
  assert.deepEqual(JSON.parse(opt.body),{p_tenant:tenant,p_actor:actor,p_kind:"project",p_id:id});
  return json("limit");
 },async()=>{
  const r=await onRequestPost({request:post({tenantId:tenant,id,action:"allocate_project",actorId:other,planId:"corporativo",paid:true}),env});
  assert.equal(r.status,409);assert.equal((await r.json()).status,"limit");
 });
});
test("member removal and archive use server-only role decisions; foreign account does not disclose existence",async()=>{
 const seen=[];
 await withFetch(async(raw,opt)=>{
  if(raw.endsWith("/auth/v1/user"))return json({id:actor,aud:"authenticated"});
  seen.push(raw.split("/").at(-1));
  return json(raw.endsWith("bd_sb_account_status")?null:"denied");
 },async()=>{
  assert.equal((await onRequestGet({request:get(),env})).status,404);
  assert.equal((await onRequestPost({request:post({tenantId:tenant,id,action:"remove_member"}),env})).status,404);
  assert.equal((await onRequestPost({request:post({tenantId:tenant,id,action:"archive_project"}),env})).status,404);
  assert.deepEqual(seen,["bd_sb_account_status","bd_sb_remove_member","bd_sb_archive_project"]);
 });
});
