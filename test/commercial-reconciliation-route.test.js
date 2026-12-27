import test from "node:test";
import assert from "node:assert/strict";
import {onRequestPost} from "../functions/api/comercial/reconciliar.js";
import {PREVIEW_ORIGIN,LIFECYCLE_PROJECT_REF} from "../src/commercial-sandbox-origin.js";
const token="a".repeat(64);
const env={BD_SANDBOX_RECONCILE_TOKEN:token,BD_SANDBOX_RECONCILE_ENABLED:"1",BD_SANDBOX_LIFECYCLE_ENABLED:"1",ASAAS_API_KEY:"test-provider",ASAAS_API_URL:"https://api-sandbox.asaas.com/v3",BD_SANDBOX_LIFECYCLE_DB_SECRET:"sb_secret_fixture",BD_SANDBOX_LIFECYCLE_PROJECT_REF:LIFECYCLE_PROJECT_REF};
const req=(origin=PREVIEW_ORIGIN,auth="Bearer "+token)=>new Request(origin+"/api/comercial/reconciliar",{method:"POST",headers:auth?{authorization:auth}:{}});
test("preview cron route denies production, missing flags, other database, missing and invalid tokens before any fetch",async()=>{
 const old=globalThis.fetch;globalThis.fetch=()=>{throw Error("network forbidden");};
 try{
  for(const [request,e,status] of [
   [req("https://blast-design-br.pages.dev"),env,404],
   [req(),{...env,BD_SANDBOX_RECONCILE_ENABLED:"0"},404],
   [req(),{...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:"biqsdwzdkxdyqkzvaalr"},404],
   [req(),{...env,ASAAS_API_URL:"https://api.asaas.com/v3"},404],
   [req(),{...env,BD_SANDBOX_WEBHOOK_TOKEN:token},404],
   [req(PREVIEW_ORIGIN,""),env,403],
   [req(PREVIEW_ORIGIN,"Bearer "+"b".repeat(64)),env,403]
  ])assert.equal((await onRequestPost({request,env:e})).status,status);
 }finally{globalThis.fetch=old;}
});
test("valid scheduler emits bounded count-only response and never grants use",async()=>{
 const old=globalThis.fetch;const seen=[];
 globalThis.fetch=async(url,opt)=>{assert.equal(new URL(url).hostname,LIFECYCLE_PROJECT_REF+".supabase.co");assert.equal(opt.headers.apikey,"sb_secret_fixture");seen.push(new URL(url).pathname);return Response.json([]);};
 try{
  const r=await onRequestPost({request:req(),env});assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{environment:"sandbox",operationalAccessGranted:false,status:"ok",events:0,tenants:0,applied:0,retry:0,unmatched:0,ignored:0,errors:0});
  assert.deepEqual(seen,["/rest/v1/rpc/bd_sb_claim_events","/rest/v1/rpc/bd_sb_claim_tenants"]);
 }finally{globalThis.fetch=old;}
});
