import {chromium} from "playwright";
import {createServer} from "node:http";
import {createReadStream,existsSync,statSync} from "node:fs";
import {resolve,join,sep,extname} from "node:path";
import assert from "node:assert/strict";

// Exercise the actual static build without credentials, customer data or any
// connection to backend services. The test uses only a synthetic storage key.
const root=resolve("dist");
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json"};
const server=createServer((req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  const file=join(root,pathname==="/"?"index.html":pathname);
  if(!file.startsWith(root+sep)||!existsSync(file)||!statSync(file).isFile()){
    res.writeHead(404);res.end("not found");return;
  }
  res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream");
  createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:"allow"});
 await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 await context.addInitScript(()=>{
  if(!localStorage.getItem("synthetic-test-marker")){
    localStorage.setItem("synthetic-test-marker","1");
    localStorage.setItem("sb-synthetic-auth-token","synthetic");
    localStorage.setItem("blast-design-smoke","synthetic record");
  }
 });
 const page=await context.newPage();
 await page.goto(origin,{waitUntil:"load"});
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:25000});
 await page.waitForFunction(()=>localStorage.getItem("blast-design-smoke")===null,null,{timeout:10000});
 assert.equal(await page.evaluate(()=>localStorage.getItem("sb-synthetic-auth-token")),"synthetic");
 const inventory=await page.evaluate(async()=>{
  const name=(await caches.keys()).find(k=>k.startsWith("blast-design-pwa-"));
  return (await (await caches.open(name)).keys()).map(r=>new URL(r.url).pathname);
 });
 assert(inventory.some(p=>p.startsWith("/assets/")&&p.endsWith(".js")));
 assert(inventory.includes("/fragmentacao.html"));
 await context.setOffline(true);
 await page.reload({waitUntil:"load"});
 assert.match(await page.title(),/BLAST DESIGN/i);
 await page.goto(origin+"/fragmentacao.html",{waitUntil:"load"});
 assert.match(await page.title(),/Fragmenta/i);
 const api=await page.evaluate(async()=>{try{return (await fetch("/api/private")).status;}catch{return "offline";}});
 assert.equal(api,"offline");
 console.log("Browser smoke: instalação, migração isolada, recarga offline, página adicional e API sem cache aprovados.");
}finally{
 if(browser)await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
