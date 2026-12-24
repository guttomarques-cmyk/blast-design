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
 // Synthetic demonstration only. Intercept the redemption endpoint locally;
 // never connect to the real project, user accounts or client data.
 const demo=await browser.newContext({serviceWorkers:"allow",acceptDownloads:true,viewport:{width:412,height:915},isMobile:true,hasTouch:true});
 await demo.route("**/*",async route=>{
  const u=new URL(route.request().url());
  if(u.origin===origin)return route.continue();
  if(u.pathname==="/rest/v1/rpc/bd_redeem_demo_invite"||u.pathname==="/rest/v1/rpc/bd_check_demo_invite"){
   return route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify({valid:true,expires_at:new Date(Date.now()+20*60*1000).toISOString()})});
  }
  return route.abort();
 });
 const dp=await demo.newPage();
 await dp.goto(origin+"/?demo=synthetic-browser-test",{waitUntil:"load"});
 await dp.locator("#bd-demo-banner").waitFor({timeout:20000});
 await dp.locator("#open-projects").click();
 await dp.locator('#form-registro [name="nome"]').fill("Projeto sintético");
 await dp.locator('#form-registro [name="cliente"]').fill("Cliente teste");
 await dp.locator('#form-registro button[type="submit"]').click();
 await dp.locator("#registros").getByText("Projeto sintético",{exact:false}).waitFor();
 await dp.locator("[data-record-query]").fill("inexistente");
 await dp.getByText("Nenhum registro encontrado",{exact:true}).waitFor();
 await dp.locator("[data-record-query]").fill("sintetico");
 await dp.locator("[data-open-project]").click();
 await dp.locator('[data-workspace-module="Gestão de Custos"]').click();
 assert(new URL(dp.url()).hash.includes("projeto="));
 await dp.locator('#form-registro [name="custoPerfuracao"]').fill("100");
 await dp.locator('#form-registro [name="producaoToneladas"]').fill("10");
 await dp.locator("#custos-resultados").getByText("Subtotal informado",{exact:true}).waitFor();
 assert((await dp.locator("#custos-resultados").innerText()).includes("Preencha todas"));
 await dp.locator('#form-registro button[type="submit"]').click();
 await dp.getByText("Registro salvo neste aparelho (demonstração).",{exact:false}).waitFor();
 const [download]=await Promise.all([dp.waitForEvent("download"),dp.locator("[data-cost-export]").click()]);
 assert.equal(download.suggestedFilename(),"blast-design-custos.csv");
 await dp.goBack();
 await dp.locator('[data-workspace-module="Sismografia"]').waitFor();
 await dp.locator('[data-workspace-module="Engenharia Inteligente"]').click();
 const responsible=dp.locator('#ei-form [name="responsavel"]');
 // The field may belong to a collapsible section in simplified mode.
 await responsible.evaluate(el=>{for(let parent=el.parentElement;parent;parent=parent.parentElement){if(parent.tagName==="DETAILS")parent.open=true;}});
 await responsible.fill("Responsável sintético");
 await dp.locator("#ei-draft-save").click();
 await dp.waitForFunction(()=>document.querySelector("#ei-draft-status")?.textContent.includes("Rascunho salvo neste aparelho."));
 await dp.locator("#ei-back").click();
 await dp.locator('[data-workspace-module="Engenharia Inteligente"]').click();
 await dp.locator("#ei-draft-restore").waitFor();
 dp.once("dialog",dialog=>dialog.accept());
 await dp.locator("#ei-draft-restore").click();
 await dp.waitForFunction(()=>document.querySelector('#ei-form [name="responsavel"]')?.value==="Responsável sintético");
 await demo.close();
 console.log("Browser smoke: fluxo de projeto, pesquisa, navegação, subtotal e exportação CSV com dados sintéticos aprovados.");

}finally{
 if(browser)await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
