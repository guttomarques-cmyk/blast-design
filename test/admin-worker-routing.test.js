import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import worker from "../worker.js";

const BASE="https://blast-design-br.pages.dev";
const env={ASSETS:{fetch:async()=>new Response("static asset")}};
const routes=["diagnostico-financeiro","faturamento-administrativo"];
test("financial worker sends unauthenticated requests to protected handlers, not assets",async()=>{
 for(const name of routes){
  const response=await worker.fetch(new Request(BASE+"/api/comercial/"+name),env);
  assert.equal(response.status,401);assert.match(response.headers.get("content-type"),/application\/json/);
  assert.match(response.headers.get("cache-control"),/no-store/);
 }
});
test("financial routes reject writes and alternative hosts",async()=>{
 for(const name of routes){
  const path="/api/comercial/"+name;
  const write=await worker.fetch(new Request(BASE+path,{method:"POST"}),env);
  assert.equal(write.status,405);assert.equal(write.headers.get("allow"),"GET");
  assert.equal((await worker.fetch(new Request("https://preview.example"+path),env)).status,404);
 }
});
test("unrecognized commercial routes fail closed and ordinary assets remain reachable",async()=>{
 for(const path of ["/api/comercial","/api/comercial/unknown"]){
  const result=await worker.fetch(new Request(BASE+path),env);
  assert.equal(result.status,404);assert.match(result.headers.get("cache-control"),/no-store/);
 }
 assert.equal(await (await worker.fetch(new Request(BASE+"/planos"),env)).text(),"static asset");
});
test("worker-first patterns include the protected commercial namespace",()=>{
 const config=JSON.parse(readFileSync(new URL("../wrangler.jsonc",import.meta.url),"utf8"));
 assert.ok(config.assets.run_worker_first.includes("/api/comercial"));
 assert.ok(config.assets.run_worker_first.includes("/api/comercial/*"));
});

test("production payment routes remain dormant under the standalone worker",async()=>{
 const env={BD_COMMERCIAL_PRODUCTION_CHECKOUT_ENABLED:"1",BD_COMMERCIAL_PRODUCTION_RECONCILIATION_ENABLED:"1",BD_COMMERCIAL_PRODUCTION_WEBHOOK_ENABLED:"1",ASSETS:{fetch:()=>{throw Error("must not serve assets");}}};
 for(const path of ["checkout-producao","reconciliar-producao","webhook-producao"]){
  const response=await worker.fetch(new Request("https://blast-design-br.pages.dev/api/comercial/"+path,{method:"POST"}),env);
  assert.equal(response.status,404);assert.notEqual((await response.json()).accessGranted,true);
 }
});
