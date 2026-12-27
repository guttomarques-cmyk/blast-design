import test from "node:test";
import assert from "node:assert/strict";
import {onRequestGet} from "../functions/api/comercial/health.js";
import {PREVIEW_ORIGIN} from "../src/commercial-sandbox-origin.js";
import {LIFECYCLE_PROJECT_REF} from "../functions/api/comercial/webhook.js";
const env={ASAAS_API_KEY:"fixture-provider",ASAAS_API_URL:"https://api-sandbox.asaas.com/v3",BD_SANDBOX_LIFECYCLE_PROJECT_REF:LIFECYCLE_PROJECT_REF,BD_SANDBOX_LIFECYCLE_DB_SECRET:"sb_secret_isolated_fixture",BD_SANDBOX_LEDGER_SECRET:"sb_secret_other_fixture",BD_SANDBOX_LIFECYCLE_ENABLED:"0"};
const request=new Request(PREVIEW_ORIGIN+"/api/comercial/health",{headers:{authorization:"Bearer fixture-session"}});
test("preflight validates only the pinned isolated project without enabling the lifecycle or exposing counts",async t=>{
 let dbCalls=0;
 t.mock.method(globalThis,"fetch",async(raw,opt)=>{
  const url=new URL(raw);
  if(url.pathname.endsWith("/auth/v1/user"))return Response.json({id:"admin"});
  if(url.pathname.endsWith("/bd_profiles"))return Response.json([{role:"admin",active:true}]);
  if(url.hostname==="api-sandbox.asaas.com")return Response.json({object:"list",data:[]});
  dbCalls++;
  assert.equal(url.hostname,LIFECYCLE_PROJECT_REF+".supabase.co");
  assert.equal(url.pathname,"/rest/v1/rpc/bd_sb_reconciliation_health");
  assert.equal(opt.headers.apikey,env.BD_SANDBOX_LIFECYCLE_DB_SECRET);
  assert.equal(opt.headers.authorization,undefined);
  assert.equal(opt.headers.access_token,undefined);
  return Response.json({pending_events:3,retry_events:1,stale_tenants:0,refresh_due:0,private:"not returned"});
 });
 const r=await onRequestGet({request,env});const b=await r.json();
 assert.equal(r.status,200);assert.equal(b.isolatedDatabaseStatus,"verified");assert.equal(b.checkoutEnabled,false);
 assert.equal(dbCalls,1);assert.equal(env.BD_SANDBOX_LIFECYCLE_ENABLED,"0");assert.doesNotMatch(JSON.stringify(b),/fixture|pending_events|private/);
 for(const project of ["biqsdwzdkxdyqkzvaalr","unreviewedprojectabc",null]){
  const a=await onRequestGet({request,env:{...env,BD_SANDBOX_LIFECYCLE_PROJECT_REF:project}});
  assert.equal((await a.json()).isolatedDatabaseStatus,"not_configured");
 }
 assert.equal(dbCalls,1);
});
