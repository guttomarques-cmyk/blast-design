import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {planLegacyMigration} from "../src/storage.js";

const source = readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
function setup(windows=[{id:"a"}],workerSource=source,network=async()=>{throw new Error("offline");}) {
  const handlers = {}, deleted = [], puts = [], messages=[];let skipped=0;
  const entries = new Map();
  const cache = {addAll:async paths=>{for(const path of paths)entries.set(path,new Response("cached"));},
    match:async request=>entries.get(new URL(typeof request==="string"?request:request.url,"https://example.test").pathname)?.clone(),
    put:async (request,response)=>{puts.push(request.url);entries.set(new URL(request.url).pathname,response);}};
  const self={location:{origin:"https://example.test"},addEventListener:(name,listener)=>{handlers[name]=listener;},clients:{claim:async()=>{},matchAll:async()=>windows},skipWaiting:async()=>{skipped++;}};
  const caches={open:async()=>cache,keys:async()=>["blast-design-pwa-v3","other-app","blast-design-pwa-dev"],delete:async key=>deleted.push(key)};
  vm.runInNewContext(workerSource,{self,caches,URL,Response,fetch:network});
  const lifecycle=async event=>{let pending;handlers[event]({waitUntil:p=>{pending=p;}});await pending;};
  function request(path,{method="GET",headers={},mode="navigate"}={}) {
    let result; handlers.fetch({request:{url:new URL(path,self.location.origin).href,method,headers:new Headers(headers),mode},respondWith:p=>{result=p;}});
    return result;
  }
  return {lifecycle,request,deleted,puts,messages,skipped:()=>skipped,apply:async(data)=>{let pending;handlers.message({data,source:{type:"window",id:"a",postMessage:m=>messages.push(m.type)},waitUntil:p=>pending=p});await pending;}};
}
test("both service worker sources stay identical",()=>{
  assert.equal(source,readFileSync(new URL("../sw.js",import.meta.url),"utf8"));
});
test("offline shell loads after installation; unknown routes and API bypass cache",async()=>{
  const sw=setup();await sw.lifecycle("install");
  assert.equal(await (await sw.request("/")).text(),"cached");
  assert.equal(sw.request("/api/private"),undefined);
  assert.equal(sw.request("/unknown.html"),undefined);
  assert.equal(sw.request("/?invite=example"),undefined);
  assert.equal(sw.request("/",{headers:{Authorization:"test"}}),undefined);
  assert.equal(sw.request("/",{headers:{Range:"bytes=0-5"}}),undefined);
  assert.equal(sw.request("/",{method:"POST"}),undefined);
  assert.equal(sw.request("https://other.test/"),undefined);
});
test("activation removes only prior application caches",async()=>{
  const sw=setup();await sw.lifecycle("activate");assert.deepEqual(sw.deleted,["blast-design-pwa-v3"]);
});
test("legacy migration excludes session tokens, unrelated storage and conflicting record copies",()=>{
  const map=new Map([["sb-project-auth-token","session"],["other-app","other"],["blast-design-new","new"],["blast-design-same","same"],["blast-design-conflict","local"]]);
  const local={length:map.size,key:i=>[...map.keys()][i],getItem:key=>map.get(key)??null};
  assert.deepEqual(planLegacyMigration(local,new Map([["blast-design-same","same"],["blast-design-conflict","server"]])),{
    records:[{key:"blast-design-new",value:"new"}],redundant:[{key:"blast-design-same",value:"same"}]
  });
  assert.equal(map.get("sb-project-auth-token"),"session");
  assert.equal(map.get("blast-design-conflict"),"local");
});

test("service worker update requires explicit request and a single open client",async()=>{
 const single=setup();await single.lifecycle("install");assert.equal(single.skipped(),0);
 await single.apply({type:"unexpected"});assert.equal(single.skipped(),0);
 await single.apply({type:"BD_APPLY_UPDATE"});assert.equal(single.skipped(),1);
 const several=setup([{id:"a"},{id:"b"}]);await several.apply({type:"BD_APPLY_UPDATE"});assert.equal(several.skipped(),0);assert.deepEqual(several.messages,["BD_UPDATE_BLOCKED"]);
});

test("rota pública canônica e link legado funcionam offline sem capturar APIs",async()=>{
 const built=source.replace(/const CORE_ASSETS = \[[^\n]*\];/,'const CORE_ASSETS = ["/","/fragmentacao","/fragmentacao.html"];');
 const sw=setup(undefined,built);await sw.lifecycle("install");
 assert.equal(await (await sw.request("/fragmentacao")).text(),"cached");
 assert.equal(await (await sw.request("/fragmentacao.html")).text(),"cached");
 assert.equal(sw.request("/fragmentacao?token=example"),undefined);
 assert.equal(sw.request("/api/fragmentacao/health"),undefined);
});

test("Android installation metadata uses exactly BLAST 360 and preserves its identity",()=>{
  const raw=readFileSync(new URL("../public/manifest.webmanifest",import.meta.url),"utf8");
  assert.equal(raw,readFileSync(new URL("../manifest.webmanifest",import.meta.url),"utf8"));
  const manifest=JSON.parse(raw);
  assert.equal(manifest.name,"BLAST 360");
  assert.equal(manifest.short_name,"BLAST 360");
  assert.equal(manifest.id,"/");
  assert.equal(manifest.start_url,"/");
  assert.equal(manifest.scope,"/");
  assert.equal(manifest.display,"standalone");
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/<meta name="application-name" content="BLAST 360">/);
  assert.match(html,/<link rel="manifest" href="\/manifest\.webmanifest">/);
  const headers=readFileSync(new URL("../public/_headers",import.meta.url),"utf8");
  assert.match(headers,/\/manifest\.webmanifest\n[^]*?Cache-Control: no-cache, must-revalidate/);
});
test("manifest revalidates over the network even with a cached copy and falls back offline",async()=>{
  const calls=[];let online=true;
  const sw=setup(undefined,source,async(request,options)=>{
    calls.push({url:request.url,cache:options?.cache});
    if(!online)throw new Error("offline");
    return new Response(JSON.stringify({name:"BLAST 360"}),{headers:{"Cache-Control":"no-cache, must-revalidate"}});
  });
  await sw.lifecycle("install");
  assert.equal(await (await sw.request("/")).text(),"cached");
  assert.equal(calls.length,0);
  assert.equal((await (await sw.request("/manifest.webmanifest")).json()).name,"BLAST 360");
  assert.deepEqual(calls,[{url:"https://example.test/manifest.webmanifest",cache:"no-store"}]);
  assert.deepEqual(sw.puts,["https://example.test/manifest.webmanifest"]);
  online=false;
  assert.equal((await (await sw.request("/manifest.webmanifest")).json()).name,"BLAST 360");
  assert.equal(sw.request("/manifest.webmanifest?token=example"),undefined);
  assert.equal(sw.request("/manifest.webmanifest",{headers:{Authorization:"test"}}),undefined);
});
test("private or no-store manifest responses never overwrite the public offline copy",async()=>{
  const sw=setup(undefined,source,async()=>new Response("private",{headers:{"Cache-Control":"private, no-store"}}));
  await sw.lifecycle("install");
  assert.equal(await (await sw.request("/manifest.webmanifest")).text(),"private");
  assert.deepEqual(sw.puts,[]);
});
