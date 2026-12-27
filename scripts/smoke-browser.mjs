import {chromium} from "playwright";
import {createServer} from "node:http";
import {createReadStream,existsSync,statSync} from "node:fs";
import {resolve,join,sep,extname} from "node:path";
import assert from "node:assert/strict";
import {PREVIEW_ORIGIN} from "../src/commercial-sandbox-origin.js";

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
  // Simula um host que protege a página estática contra navegação em iframe.
  if(pathname==="/fragmentacao.html")res.setHeader("X-Frame-Options","DENY");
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
 assert(inventory.includes("/fragmentacao-embed.js"));
 await context.setOffline(true);
 await page.reload({waitUntil:"load"});
 assert.match(await page.title(),/BLAST DESIGN/i);
 await page.goto(origin+"/fragmentacao.html",{waitUntil:"load"});
 assert.match(await page.title(),/Fragmenta/i);
 const api=await page.evaluate(async()=>{try{return (await fetch("/api/private")).status;}catch{return "offline";}});
 assert.equal(api,"offline");
 console.log("Browser smoke: instalação, migração isolada, recarga offline, página adicional e API sem cache aprovados.");
 // Informational commercial release: no account, API, payment, or checkout.
 const commercial=await browser.newContext({viewport:{width:390,height:844}});
 let unexpectedRequests=0;
 await commercial.route("**/*",route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin||u.pathname.startsWith("/api/")){unexpectedRequests++;return route.abort();}
  return route.continue();
 });
 const cp=await commercial.newPage();
 await cp.goto(origin+"/planos.html",{waitUntil:"load"});
 await cp.locator(".plan").first().waitFor();
 assert.equal(await cp.locator(".plan").count(),3);
 assert(await cp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await cp.locator('[name="period"][value="annual"]').check();
 await cp.locator('[data-plan="profissional"]').click();
 assert.match(await cp.locator("#proposal-amount").innerText(),/2\.038,98/);
 assert.match(await cp.locator("#proposal").innerText(),/Nenhum pagamento ou assinatura/);
 assert.equal(await cp.locator("#checkout-controls,#admin-panel,#checkout-history").count(),0);
 await cp.locator("#reset-proposal").click();
 assert.equal(await cp.locator("#proposal").isVisible(),false);
 await cp.setViewportSize({width:1280,height:900});
 assert(await cp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal(unexpectedRequests,0);
 const labBuilt=existsSync(join(root,"homologacao-comercial.html"));
 const labExpected=process.env.CF_PAGES_BRANCH==="fix/comercial-homologacao-isolada"||process.env.BD_BUILD_SANDBOX_LAB==="1";
 assert.equal(labBuilt,labExpected,"Laboratório deve estar ausente do build padrão");
 if(labBuilt){
  await cp.goto(origin+"/homologacao-comercial.html",{waitUntil:"load"});
  assert.equal(await cp.locator("#lab-content").isVisible(),false);
  assert.match(await cp.locator("#lab-unavailable").innerText(),/indisponível/);
  assert.equal(unexpectedRequests,0);
  // Serve the allowlisted origin entirely from local build fixtures, with all
  // external requests blocked. No real Supabase session, provider or checkout.
  const lab=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
  let external=0;
  await lab.route("**/*",async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==PREVIEW_ORIGIN||u.pathname.startsWith("/api/")){external++;return route.abort();}
   const file=join(root,u.pathname);
   if(!file.startsWith(root+sep)||!existsSync(file)||!statSync(file).isFile())return route.fulfill({status:404,body:"not found"});
   return route.fulfill({path:file,contentType:types[extname(file)]||"application/octet-stream"});
  });
  const lp=await lab.newPage();
  await lp.goto(PREVIEW_ORIGIN+"/homologacao-comercial.html",{waitUntil:"load"});
  await lp.locator("#lab-content").waitFor();
  assert.equal(await lp.locator(".plan").count(),3);
  assert.equal(await lp.locator("#lab-auth-status").isVisible(),true);
  await lp.locator('[data-plan="profissional"]').click();
  assert.equal(await lp.locator("#checkout-controls").isVisible(),false);
  assert.equal(await lp.locator("#admin-panel").isVisible(),false);
  assert.equal(await lp.locator("#checkout-history").isVisible(),false);
  assert.equal(external,0,"anonymous preview must not contact real services");
  await lab.close();
  // Exercise the actual login-to-account entry with a synthetic Auth session.
  // All requests, including the pinned official Auth origin, are intercepted;
  // this test never logs into the real project or enables its commercial flag.
  if(process.env.VITE_BD_COMMERCIAL_ACCOUNT_PREVIEW==="1"){
   const account=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
   const fixtureOrigin="https://biqsdwzdkxdyqkzvaalr.supabase.co";
   const actor="33333333-3333-4333-8333-333333333333";
   const fixtureUser={id:actor,aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{},created_at:"2026-01-01T00:00:00Z"};
   const epoch=Math.floor(Date.now()/1000);
   const jwt=[{alg:"HS256",typ:"JWT"},{sub:actor,aud:"authenticated",role:"authenticated",exp:epoch+3600,iat:epoch}].map(v=>Buffer.from(JSON.stringify(v)).toString("base64url")).join(".")+".synthetic-signature";
   let statusCalls=0;const unexpected=[];let projectCalls=0;let projectFixture=null;
   const headers={"access-control-allow-origin":PREVIEW_ORIGIN,"access-control-allow-credentials":"true","access-control-allow-headers":"*","access-control-allow-methods":"GET, POST, OPTIONS"};
   await account.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===fixtureOrigin){
     if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
     const respond=(body,status=200)=>route.fulfill({status,headers,contentType:"application/json",body:JSON.stringify(body)});
     if(u.pathname==="/auth/v1/token"&&req.method()==="POST"&&u.searchParams.get("grant_type")==="password")return respond({access_token:jwt,refresh_token:"fixture-refresh",expires_in:3600,expires_at:epoch+3600,token_type:"bearer",user:fixtureUser});
     if(u.pathname==="/auth/v1/user"&&req.method()==="GET")return respond(fixtureUser);
     if(u.pathname==="/auth/v1/logout"&&req.method()==="POST")return route.fulfill({status:204,headers});
     if(u.pathname==="/rest/v1/bd_profiles"&&req.method()==="GET")return respond([]);
     if(u.pathname==="/rest/v1/rpc/bd_commercial_my_account_status"&&req.method()==="POST"){
      statusCalls++;assert.deepEqual(req.postDataJSON()??{},{});
      return respond({status:"account_only",operationalAccessGranted:false,memberships:[{accountId:"10000000-0000-4000-8000-000000000001",planId:"profissional",role:"owner",billingState:"verified",limits:{seats:1,projects:10,analyses:20},usage:{seats:1,projects:2,analyses:3}}]});
     }
     if(u.pathname==="/rest/v1/rpc/bd_commercial_project_request"&&req.method()==="POST"){
      projectCalls++;const params=req.postDataJSON();
      assert.equal(params.p_account,"10000000-0000-4000-8000-000000000001");
      assert.deepEqual(Object.keys(params).sort(),["p_account","p_action","p_after","p_limit","p_project","p_revision","p_title"].sort());
      if(params.p_action==="list")return respond({status:"ok",projects:projectFixture?[projectFixture]:[],nextCursor:null,canWrite:true,canArchive:true,operationalAccessGranted:false});
      if(params.p_action==="create"){
       assert.match(params.p_project,/^[0-9a-f-]{36}$/i);assert.equal(params.p_title,"Projeto comercial fixture");
       projectFixture={projectId:params.p_project,title:params.p_title,archived:false,revision:1};
       return respond({status:"created",project:projectFixture,operationalAccessGranted:false});
      }
      if(params.p_action==="rename"){
       assert.equal(params.p_project,projectFixture.projectId);assert.equal(params.p_revision,1);
       projectFixture={...projectFixture,title:params.p_title,revision:2};
       return respond({status:"renamed",project:projectFixture,operationalAccessGranted:false});
      }
      if(params.p_action==="archive"){
       assert.equal(params.p_project,projectFixture.projectId);assert.equal(params.p_revision,2);
       projectFixture={...projectFixture,archived:true,revision:3};
       return respond({status:"archived",project:projectFixture,operationalAccessGranted:false});
      }
     }
     unexpected.push(req.method()+" "+u.origin+u.pathname);return route.abort();
    }
    // The existing dashboard contains a static external hero image. Block it,
    // and distinguish it from any unexpected API or operational-data request.
    if(req.resourceType()==="image"&&(
     (u.origin==="https://www.diariousach.cl"&&u.pathname.endsWith("/Axinntus-camion-minero-mineria-1024x640.jpg"))||
     (u.origin==="https://images.pexels.com"&&u.pathname==="/photos/41335348/pexels-photo-41335348.jpeg")))return route.abort();
    if(u.origin!==PREVIEW_ORIGIN||u.pathname.startsWith("/api/")){unexpected.push(req.method()+" "+u.origin+u.pathname);return route.abort();}
    const file=join(root,u.pathname==="/"?"index.html":u.pathname);
    if(!file.startsWith(root+sep)||!existsSync(file)||!statSync(file).isFile())return route.fulfill({status:404,body:"not found"});
    return route.fulfill({path:file,contentType:types[extname(file)]||"application/octet-stream"});
   });
   const ap=await account.newPage();
   await ap.goto(PREVIEW_ORIGIN+"/",{waitUntil:"load"});
   await ap.locator("#bd-auth-form").waitFor();
   await ap.locator('#bd-auth-form [name="email"]').fill("fixture@example.invalid");
   await ap.locator('#bd-auth-form [name="password"]').fill("synthetic-password");
   await ap.locator('#bd-auth-form button[type="submit"]').click();
   await ap.locator("#bd-commercial-account").waitFor();
   assert.match(await ap.locator("#bd-commercial-account").innerText(),/Profissional/);
   assert.match(await ap.locator("#bd-commercial-account").innerText(),/Usuários ativos: 1 \/ 1/);
   assert.match(await ap.locator("#bd-commercial-account").innerText(),/Projetos reservados: 2 \/ 10/);
   assert.match(await ap.locator("#bd-commercial-account").innerText(),/Análises reservadas no mês: 3 \/ 20/);
   assert.match(await ap.locator("#bd-commercial-account").innerText(),/não libera acesso aos módulos/i);
   assert.equal(await ap.locator("#bd-auth-gate").isVisible(),false);
   assert.equal(await ap.locator("#open-projects").isVisible(),false);
   assert.equal(await ap.locator("#open-client-portal").isVisible(),false);
   assert.equal(statusCalls,1);assert.deepEqual(unexpected,[],"unexpected account entry requests");
   assert.equal(projectCalls,0,"project management should open only by explicit user action");
   await ap.getByRole("button",{name:"Gerenciar projetos comerciais"}).click();
   const registry=ap.getByRole("region",{name:"Projetos comerciais"});
   await registry.getByText("Nenhum projeto cadastrado.",{exact:true}).waitFor();
   await registry.getByLabel("Nome do projeto").fill("Projeto comercial fixture");
   await registry.getByRole("button",{name:"Criar projeto",exact:true}).click();
   await registry.getByText("Projeto comercial fixture",{exact:true}).waitFor();
   await registry.getByLabel("Alterar nome").fill("Projeto renomeado fixture");
   await registry.getByRole("button",{name:"Salvar nome",exact:true}).click();
   await registry.getByText("Projeto renomeado fixture",{exact:true}).waitFor();
   await registry.getByRole("button",{name:"Arquivar projeto",exact:true}).click();
   await registry.getByText("Arquivado",{exact:true}).waitFor();
   assert.equal(projectCalls,7);
   assert.equal(await ap.locator("#open-projects").isVisible(),false);
   assert.deepEqual(unexpected,[],"commercial registry never accesses legacy records or operational APIs");
   await ap.getByRole("button",{name:"Sair",exact:true}).click();
   await ap.locator("#bd-auth-form").waitFor();
   await ap.locator("#bd-commercial-account").waitFor({state:"detached"});
   assert.equal(await ap.locator("#bd-commercial-account").count(),0);
   assert.deepEqual(unexpected,[],"unexpected requests on sign-out");
   await account.close();
   console.log("Browser smoke: identidade comercial autenticada por fixture sem acesso operacional.");
  }
 }
 await commercial.close();
 console.log("Browser smoke: propostas responsivas e ausência de cobrança aprovadas.");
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

 // Real Chromium PDF rendering using two purely synthetic image fixtures.
 // The mobile-size demonstration has no access to any production service.
 await dp.locator("#ei-back").click();
 // A página estática está protegida contra navegação em iframe. Mesmo assim,
 // a composição local do módulo deve carregar no projeto e inicializar a ponte.
 await dp.locator('[data-workspace-module="Engenharia de Fragmentação"]').click();
 const frag=dp.frameLocator("#fragmentation-frame");
 await frag.locator("#runAI").waitFor({timeout:25000});
 await frag.locator("#project[readonly]").waitFor({timeout:10000});
 assert.equal(await frag.locator("#project").inputValue(),"Projeto sintético");
 assert.equal(await dp.locator("#fragmentation-loading").isVisible(),false);
 await frag.locator("#runAI").click();
 assert.match(await frag.locator("#aiStatus").innerText(),/Selecione uma fotografia/);
 await dp.locator("#fragmentation-back").click();
 console.log("Browser smoke: módulo de fragmentação carrega com contexto do projeto mesmo com navegação em iframe bloqueada.");
 const fixtureFiles=await dp.evaluate(()=>{
  return ["#24547a","#a15a22"].map((color,i)=>{
   const canvas=document.createElement("canvas");canvas.width=128;canvas.height=96;
   const c=canvas.getContext("2d");c.fillStyle=color;c.fillRect(0,0,128,96);
   c.fillStyle="#fff";c.fillRect(8+i*12,10,48,24);
   c.fillStyle="#131313";c.fillRect(20,54+i*5,80,20);
   return canvas.toDataURL("image/png").split(",")[1];
  });
 });
 await dp.locator('#project-photo-form input[name="fotos"]').setInputFiles(fixtureFiles.map((data,i)=>({name:`anexo-sintetico-${i+1}.png`,mimeType:"image/png",buffer:Buffer.from(data,"base64")})));
 await dp.locator("#project-photo-form [data-photo-list] img").nth(1).waitFor();
 await dp.locator('#project-photo-form button[type="submit"]').click();
 await dp.locator("#project-photo-gallery img").nth(1).waitFor();
 await dp.waitForFunction(()=>Array.from(document.querySelectorAll("#project-photo-gallery img")).every(img=>img.complete&&img.naturalWidth>0));
 await dp.locator('[data-workspace-module="Relatórios"]').click();
 await dp.locator('#form-pdf [name="titulo"]').fill("RELATORIO HOMOLOGACAO SINTETICA");
 await dp.locator('#form-pdf [name="conclusao"]').fill("Teste documental com dois anexos fictícios, sem dados reais.");
 const [reportPage]=await Promise.all([dp.waitForEvent("popup"),dp.locator('#form-pdf button[type="submit"]').click()]);
 await reportPage.locator("#report-print-action").waitFor({timeout:25000});
 await reportPage.waitForFunction(()=>!document.querySelector("#report-print-action")?.disabled&&document.querySelector("#report-print-status")?.textContent.includes("Documento preparado"));
 await reportPage.getByText("RELATORIO HOMOLOGACAO SINTETICA",{exact:true}).waitFor();
 const reportImages=await reportPage.locator(".photos img").evaluateAll(images=>images.map(img=>({ready:img.complete&&img.naturalWidth>0,src:img.getAttribute("src")?.startsWith("data:image/jpeg;base64,")})));
 assert.equal(reportImages.length,2);
 assert(reportImages.every(img=>img.ready&&img.src));
 assert.equal(await reportPage.getByText("anexo-sintetico-1.png",{exact:true}).count(),1);
 assert.equal(await reportPage.getByText("anexo-sintetico-2.png",{exact:true}).count(),1);
 assert.equal(await reportPage.getByText("Fotografia indisponível para impressão",{exact:false}).count(),0);
 await reportPage.emulateMedia({media:"print"});
 assert.equal(await reportPage.locator(".report-print-toolbar").isVisible(),false);
 const pdf=await reportPage.pdf({preferCSSPageSize:true,printBackground:true});
 assert.equal(pdf.subarray(0,5).toString(),"%PDF-");
 assert((pdf.toString("latin1").match(/\/Subtype\s*\/Image\b/g)||[]).length>=2,"PDF must contain two embedded image objects");
 assert(pdf.length>5000,"PDF should not be an empty or placeholder file");
 await reportPage.close();
 console.log("Browser smoke: PDF real A4 com dois anexos sintéticos incorporados, controles ocultos na impressão e escopo documental aprovados.");
 await demo.close();
 console.log("Browser smoke: fluxo de projeto, pesquisa, navegação, subtotal e exportação CSV com dados sintéticos aprovados.");

}finally{
 if(browser)await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
