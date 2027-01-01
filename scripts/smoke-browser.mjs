import {chromium} from "playwright";
import {createServer} from "node:http";
import {createReadStream,existsSync,statSync,readFileSync} from "node:fs";
import {resolve,join,sep,extname} from "node:path";
import assert from "node:assert/strict";
import {croquiReportHtml} from "../src/croqui-report.js";

// Exercise the actual static build without credentials, customer data or any
// connection to backend services. The test uses only a synthetic storage key.
const root=resolve("dist");
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".webmanifest":"application/manifest+json"};
let workerRevision=1;
const server=createServer((req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  if(pathname==="/sw.js"&&workerRevision>1){
   res.setHeader("Content-Type","text/javascript");res.setHeader("Cache-Control","no-store");
   res.end(readFileSync(join(root,"sw.js"),"utf8").replace(/const CACHE_NAME = "([^"]+)";/,'const CACHE_NAME = "$1-test-'+workerRevision+'";'));return;
  }
  if(pathname==="/biblioteca.html"||pathname==="/planos.html"||pathname==="/fragmentacao.html"){res.writeHead(302,{Location:pathname.slice(0,-5)});res.end();return;}
  const file=join(root,pathname==="/"?"index.html":pathname==="/planos"?"planos.html":pathname==="/biblioteca"?"biblioteca.html":pathname==="/fragmentacao"?"fragmentacao.html":pathname);
  if(!file.startsWith(root+sep)||!existsSync(file)||!statSync(file).isFile()){
    res.writeHead(404);res.end("not found");return;
  }
  res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream");
  // Simula um host que protege a página estática contra navegação em iframe.
  if(pathname==="/fragmentacao")res.setHeader("X-Frame-Options","DENY");
  createReadStream(file).pipe(res);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 const origin="http://127.0.0.1:"+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.BD_CHROMIUM_PATH?{executablePath:process.env.BD_CHROMIUM_PATH}:{})});
 // Before JavaScript or authentication, even the empty administrative shell is hidden.
 const coldContext=await browser.newContext({javaScriptEnabled:false,serviceWorkers:"block",viewport:{width:390,height:844}});
 await coldContext.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const cold=await coldContext.newPage();await cold.goto(origin,{waitUntil:"load"});
 assert.equal(await cold.locator(".bd-layout").isVisible(),false);
 assert.equal(await cold.locator("#bd-boot-status").isVisible(),true);
 await coldContext.close();
 // Print-only fixture: verify the professional report layout and all 415 IDs
 // with generic records, independent of the user's real project data.
 const proof=await browser.newPage({viewport:{width:1047,height:718}});
 const proofRows=Array.from({length:415},(_,i)=>({id:i+1,linha:"L",posicao:i+1,categoria:"normal",status:"Pendente",observacao:i===414?"Nota de teste. ".repeat(20):""}));
 const proofSvg='<svg viewBox="0 0 800 400" xmlns="http://www.w3.org/2000/svg"><rect width="800" height="400" fill="#171c20"/></svg>';
 await proof.setContent(croquiReportHtml({campos:{unidade:"Unidade exemplo",bancada:"Bancada exemplo",frente:"Frente exemplo",codigo:"DOC-FIXTURE",data:"2026-12-30",responsavel:"Responsável exemplo",conferente:"Conferente exemplo",material:"Material exemplo",observacoes:"Observação sintética para validar a quebra de página."},furos:proofRows,categorias:{normal:{nome:"Normal",cor:"#f2c400"},conferido:{nome:"Conferido",cor:"#22c55e"},pendente:{nome:"Pendente",cor:"#f97316"},especial:{nome:"Atenção",cor:"#ef4444"}},produtos:Array.from({length:4},(_,i)=>({nome:"Produto de teste "+(i+1),quantidade:i+1,unidade:"un."})),svg2d:proofSvg,svg3d:proofSvg,title:"Relatório de validação"}));
 await proof.emulateMedia({media:"print"});
 // Verify the actual recorded drawing image decodes without using active markup.
 assert.equal(await proof.locator(".report-drawing-image").count(),2);
 assert(await proof.locator(".report-drawing-image").evaluateAll(images=>images.every(img=>img.complete&&img.naturalWidth>0)));
 const hostile=await browser.newPage();
 await hostile.setContent(croquiReportHtml({svg2d:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="parent.document.body.dataset.executed=1"><rect width="10" height="10" fill="red"/></svg>'}));
 assert.equal(await hostile.locator("body").getAttribute("data-executed"),null);
 assert.equal(await hostile.locator(".report-drawing-image").evaluate(img=>img.naturalWidth>0),true);
 await hostile.close();
 assert.equal(await proof.locator("[data-report-hole]").count(),415);
 assert.equal(await proof.locator("[data-products-table] tbody tr").count(),4);
 assert.equal(await proof.locator("[data-report-page=overview] .report-card").count(),13);
 assert.equal(await proof.locator("[data-observation-hole=\"415\"]").count(),1);
 const dimensions=await proof.locator("[data-report-page=overview], [data-report-page=technical]").evaluateAll(els=>els.map(e=>({page:e.dataset.reportPage,height:e.getBoundingClientRect().height,overflow:e.scrollWidth>e.clientWidth+2})));
 console.log("Croqui print proof dimensions:",JSON.stringify(dimensions));
 assert(dimensions.every(d=>!d.overflow),"report cards and tables fit page width");
 assert(dimensions[0].height<=718,"overview fits one A4 landscape body");
 assert(dimensions[1].height<=718,"technical cards, four product rows and signatures fit one A4 landscape body");
 // Validate generated PDF without hard-coded data or a screenshot-only check.
 const proofPdf=await proof.pdf({preferCSSPageSize:true,printBackground:true});
 assert.equal(proofPdf.subarray(0,5).toString(),"%PDF-");
 assert(proofPdf.length>10000);
 const proofPages=(proofPdf.toString("latin1").match(/\/Type\s*\/Page\b/g)||[]).length;
 console.log("Croqui print proof pages:",proofPages);
 assert(proofPages>3&&proofPages<24,"pagination must avoid the prior fixed-break overflow");
 await proof.close();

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
 assert(inventory.includes("/fragmentacao"));
 assert(inventory.includes("/fragmentacao-embed.js"));
 assert(inventory.includes("/biblioteca.html"));
 assert(inventory.includes("/biblioteca"));
 assert(inventory.includes("/planos"));
 assert(inventory.includes("/images/blast360-cover.webp"),"capa disponível no cache offline");
 await context.setOffline(true);
 await page.reload({waitUntil:"load"});
 assert.match(await page.title(),/BLAST 360/i);
 await page.goto(origin+"/fragmentacao.html",{waitUntil:"load"});
 assert.match(await page.title(),/Fragmenta/i);
 await page.goto(origin+"/fragmentacao",{waitUntil:"load"});
 assert.match(await page.title(),/Fragmenta/i);
 const api=await page.evaluate(async()=>{try{return (await fetch("/api/private")).status;}catch{return "offline";}});
 assert.equal(api,"offline");
 console.log("Browser smoke: instalação, migração isolada, recarga offline, página adicional e API sem cache aprovados.");
 await page.goto(origin+"/planos",{waitUntil:"load"});
 await page.locator("#plan-list article").first().waitFor();
 assert.equal(await page.locator("#plan-list article").count(),3);
 await page.goto(origin+"/biblioteca",{waitUntil:"load"});
 await page.locator('[data-document="nr-22"]').waitFor({timeout:10000});
 await page.locator("#search").fill("NR 22");
 const nr22=page.locator('[data-document="nr-22"]');
 await nr22.getByRole("button",{name:"Favoritar NR-22"}).click();
 await nr22.locator('input[type=file]').setInputFiles({name:"nr22-teste.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4\n%%EOF")});
 await nr22.getByText("PDF importado disponível offline",{exact:false}).waitFor();
 await page.reload({waitUntil:"load"});
 await page.locator("#favorite-filter").check();
 await page.locator("#offline-filter").check();
 await nr22.getByRole("button",{name:"Baixar PDF salvo"}).waitFor();
 assert.equal(await page.locator("#documents article").count(),1);
 const [legalDownload]=await Promise.all([page.waitForEvent("download"),nr22.getByRole("button",{name:"Baixar PDF salvo"}).click()]);
 assert.equal(legalDownload.suggestedFilename(),"nr-22.pdf");
 await page.setViewportSize({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.locator("#favorite-filter").uncheck();await page.locator("#offline-filter").uncheck();await page.locator("#search").fill("ABNT");
 await page.locator('[data-document="abnt-9653"]').waitFor();
 assert.equal(await page.locator('[data-document="abnt-9653"] input[type=file]').count(),0);
 console.log("Browser smoke: biblioteca, pesquisa, favorito, PDF local, recarga offline e proteção ABNT aprovados.");
 // Fragmentation: ten real uploaded images, synthetic model and isolated parent bridge.
 const batchContext=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
 let healthCalls=0,segmentCalls=0;
 await batchContext.route("**/*",async route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin)return route.abort();
  if(u.pathname==="/batch-fixture"){
   const html=readFileSync(join(root,"fragmentacao.html"),"utf8");
   const body='<iframe id="batch-frame" style="width:100%;height:100vh"></iframe><script>const frame=document.getElementById("batch-frame");window.addEventListener("message",e=>{if(e.source!==frame.contentWindow)return;const m=e.data;const reply=p=>frame.contentWindow.postMessage({type:"fragmentation:response",requestId:m.requestId,...p},location.origin);if(m.type==="fragmentation:ready")reply({type:"fragmentation:init",projectName:"Projeto teste",records:[]});if(m.type==="fragmentation:auth")reply({ok:true,accessToken:"fixture"});if(m.type==="fragmentation:save"){window.savedBatch=m.record;reply({ok:true,record:m.record});}});frame.srcdoc='+JSON.stringify(html).replace(/<\/script/gi,"<\\/script")+';</script>';
   return route.fulfill({contentType:"text/html",body});
  }
  if(u.pathname==="/api/fragmentacao/health"){
   healthCalls++;return route.fulfill({json:{available:true,configured:true,modelName:"fixture-segmentation"}});
  }
  if(u.pathname==="/api/fragmentacao/segment"){
   segmentCalls++;
   const form=route.request().postDataBuffer().toString("latin1");
   assert.ok(form.includes("filename=\"foto-"+(segmentCalls===11?3:segmentCalls)+".png\""));
   if(segmentCalls===3)return route.fulfill({status:500,json:{error:"Falha simulada"}});
   return route.fulfill({json:{imageWidth:640,imageHeight:640,modelName:"fixture-segmentation",modelVersion:"test",instances:[{polygon:[{x:10,y:10},{x:100+segmentCalls,y:10},{x:10,y:100}],confidence:.9}],imageQuality:{flags:[]}}});
  }
  return route.continue();
 });
 const batchPage=await batchContext.newPage();
 await batchContext.addInitScript(()=>{window.print=()=>{window.printInvoked=true;};});
 await batchPage.goto(origin+"/batch-fixture",{waitUntil:"load"});
 const batchFrame=batchPage.frameLocator("#batch-frame");
 const png=await batchPage.evaluate(()=>{
  const c=document.createElement("canvas");c.width=c.height=640;
  const ctx=c.getContext("2d"),d=ctx.createImageData(640,640);
  let n=1;for(let i=0;i<d.data.length;i+=4){n=(Math.imul(n,1664525)+1013904223)>>>0;d.data[i]=n>>>24;d.data[i+1]=n>>>16&255;d.data[i+2]=n>>>8&255;d.data[i+3]=255;}
  ctx.putImageData(d,0,0);return c.toDataURL("image/png").split(",")[1];
 });
 await batchFrame.locator("#image").setInputFiles(Array.from({length:10},(_,i)=>({name:"foto-"+(i+1)+".png",mimeType:"image/png",buffer:Buffer.from(png,"base64")})));
 await batchFrame.locator("#photoSelect option").last().waitFor({state:"attached"});
 await batchFrame.getByText("10 de 10 fotografias nesta operação.",{exact:false}).waitFor({timeout:20000});
 await batchFrame.locator("#spherePx").fill("50");
 await batchFrame.locator("#runAI").click();
 await batchFrame.getByText("Lote finalizado: 9 de 10",{exact:false}).waitFor({timeout:30000});
 assert.equal(healthCalls,1);assert.equal(segmentCalls,10);
 assert.match(await batchFrame.locator("#batchOverview").innerText(),/Falha na IA/);
 await batchFrame.locator("#photoSelect").selectOption("2");
 assert.match(await batchFrame.locator("#aiStatus").innerText(),/Falha simulada/);
 await batchFrame.locator("#runSingleAI").click();
 await batchFrame.getByText("Lote finalizado: 1 de 1",{exact:false}).waitFor({timeout:15000});
 assert.equal(segmentCalls,11);assert.equal(healthCalls,2);
 assert.equal(await batchFrame.locator("#spherePx").inputValue(),"");
 assert.match(await batchFrame.locator("#annotations").innerText(),/Aguardando escala/);
 await batchFrame.locator("#saveAnalysis").click();
 await batchPage.waitForFunction(()=>window.savedBatch?.photos?.length===10);
 const batchRecord=await batchPage.evaluate(()=>window.savedBatch);
 assert.equal(batchRecord.photos.filter(p=>p.annotations.length===1).length,10);
 assert.equal(batchRecord.photos.filter(p=>p.analysis?.count).length,1);
 assert.equal(batchRecord.batchSummary.measured,1);
 await batchFrame.locator("#print").click();
 await batchFrame.locator("#multiPhotoReport article").last().waitFor({state:"attached",timeout:15000});
 assert.equal(await batchFrame.locator("#multiPhotoReport article").count(),10);
 await batchFrame.locator("#multiPhotoReport img").nth(19).waitFor({state:"attached",timeout:15000});
 assert.equal(await batchFrame.locator("#multiPhotoReport img").count(),20);
 await batchContext.close();
 console.log("Browser smoke: lote de 10 fotografias, falha parcial, nova tentativa individual, escalas independentes, gravação e PDF.");
 // Real service worker upgrade: no forced refresh, no activation with another window.
 const upgrading=await browser.newContext({serviceWorkers:"allow"});
 await upgrading.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const upgradePage=await upgrading.newPage();await upgradePage.goto(origin,{waitUntil:"load"});
 await upgradePage.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:25000});
 await upgradePage.evaluate(()=>localStorage.setItem("sb-update-test-token","preserved"));
 const another=await upgrading.newPage();await another.goto(origin,{waitUntil:"load"});
 await another.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),null,{timeout:25000});
 workerRevision=2;
 await upgradePage.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();await reg.update();});
 await upgradePage.locator("#bd-update-notice").waitFor({timeout:25000});
 assert.equal(await upgradePage.evaluate(()=>localStorage.getItem("sb-update-test-token")),"preserved");
 upgradePage.once("dialog",d=>d.accept());
 await upgradePage.locator("#bd-update-now").click();
 await upgradePage.getByText("Ainda há outra janela do BLAST 360 aberta.",{exact:false}).waitFor({timeout:15000});
 await another.close();
 upgradePage.once("dialog",d=>d.accept());
 await upgradePage.locator("#bd-update-now").click();
 await upgradePage.waitForFunction(async()=> (await caches.keys()).some(k=>k.endsWith("-test-2"))&&(await navigator.serviceWorker.getRegistration())?.waiting===null,null,{timeout:25000});
 await upgradePage.waitForFunction(()=>localStorage.getItem("sb-update-test-token")==="preserved",null,{timeout:10000});
 await upgrading.close();
 workerRevision=1;
 console.log("Browser smoke: atualização explícita, proteção de outra janela e sessão preservada.");
 // Informational commercial release: no account, API, payment, or checkout.
 const commercial=await browser.newContext({viewport:{width:390,height:844}});
 let unexpectedRequests=0;
 await commercial.route("**/*",route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin||u.pathname.startsWith("/api/")){unexpectedRequests++;return route.abort();}
  return route.continue();
 });
 const cp=await commercial.newPage();
 await cp.goto(origin+"/planos",{waitUntil:"load"});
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
 await commercial.close();
 console.log("Browser smoke: propostas responsivas e ausência de cobrança aprovadas.");
 // Commercial identity and project-scoped operational forms: synthetic Auth and API only.
 const online=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
 const fixtureOrigin="https://biqsdwzdkxdyqkzvaalr.supabase.co";
 const actor="33333333-3333-4333-8333-333333333333",accountId="10000000-0000-4000-8000-000000000001";
 const fixtureUser={id:actor,aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{full_name:"Técnico fixture"},email_confirmed_at:"2026-01-01T00:00:00Z",created_at:"2026-01-01T00:00:00Z"};
 const epoch=Math.floor(Date.now()/1000);
 const jwt=[{alg:"HS256",typ:"JWT"},{sub:actor,aud:"authenticated",role:"authenticated",exp:epoch+3600,iat:epoch}].map(v=>Buffer.from(JSON.stringify(v)).toString("base64url")).join(".")+".synthetic-signature";
 let projectFixture=null,recordFixture=null,recordSaves=0,portalFixture=null,fixtureRole="owner",draftFixture=null,projectSheetFixture=null;
 let signupRequests=0,recoveryRequests=0,passwordChanges=0,recoveryUserReads=0,fixtureActivated=false,fixtureEmailConfirmed=true,profileReads=0;
 const unexpected=[];
 const cors={"access-control-allow-origin":origin,"access-control-allow-credentials":"true","access-control-allow-headers":"*","access-control-allow-methods":"GET, POST, PUT, OPTIONS"};
 const routeCommercialFixture=async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin===fixtureOrigin){
   if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
   const respond=(body,status=200)=>route.fulfill({status,headers:cors,contentType:"application/json",body:JSON.stringify(body)});
   if(u.pathname==="/auth/v1/signup"&&req.method()==="POST"){
    const data=req.postDataJSON();signupRequests++;
    assert.equal(data.email,"fixture@example.invalid");assert.equal(data.data.full_name,"Cliente fixture");assert.equal(data.data.role,undefined);
    return respond({...fixtureUser,email:"fixture@example.invalid",email_confirmed_at:null,identities:[]});
   }
   if(u.pathname==="/auth/v1/recover"&&req.method()==="POST"){
    recoveryRequests++;assert.equal(req.postDataJSON().email,"fixture@example.invalid");assert.equal(u.searchParams.get("redirect_to"),origin+"/");return respond({});
   }
   if(u.pathname==="/auth/v1/user"&&req.method()==="PUT"){
    passwordChanges++;assert.equal(req.postDataJSON().password,"new-fixture-password");return respond(fixtureUser);
   }
   if(u.pathname==="/auth/v1/token"&&req.method()==="POST"&&u.searchParams.get("grant_type")==="password")return respond({access_token:jwt,refresh_token:"fixture-refresh",expires_in:3600,expires_at:epoch+3600,token_type:"bearer",user:fixtureEmailConfirmed?fixtureUser:{...fixtureUser,email_confirmed_at:null}});
   if(u.pathname==="/auth/v1/user"&&req.method()==="GET"){recoveryUserReads++;return respond(fixtureEmailConfirmed?fixtureUser:{...fixtureUser,email_confirmed_at:null});}
   if(u.pathname==="/auth/v1/logout"&&req.method()==="POST")return route.fulfill({status:204,headers:cors});
   if(u.pathname==="/rest/v1/bd_profiles"&&req.method()==="GET"){profileReads++;return respond([]);}
   if(u.pathname==="/rest/v1/rpc/bd_commercial_my_account_status"&&req.method()==="POST")return respond({status:"account_only",operationalAccessGranted:false,memberships:fixtureActivated?[{accountId,planId:"empresarial",role:fixtureRole,billingState:"verified",limits:{seats:10,projects:50,analyses:100},usage:{seats:1,projects:0,analyses:0}}]:[]});
   if(u.pathname==="/rest/v1/rpc/bd_commercial_team_request"&&req.method()==="POST"){
    const p=req.postDataJSON();assert.equal(p.p_account,accountId);assert.equal(fixtureRole,"owner");
    if(p.p_action==="list")return respond({status:"ok",members:[{id:actor,email:"fixture@example.invalid",role:"owner",active:true}],invites:[]});
    if(p.p_action==="invite"){assert.equal(p.p_role,"portal");assert.equal(p.p_project,projectFixture.projectId);return respond({status:"invited",code:"a".repeat(64)});}
   }
   if(u.pathname==="/rest/v1/rpc/bd_commercial_portal_request"&&req.method()==="POST"){
    const p=req.postDataJSON();assert.equal(p.p_account,accountId);
    if(p.p_action==="projects")return respond({status:"ok",projects:[{id:projectFixture.projectId,title:projectFixture.title}]});
    assert.equal(p.p_project,projectFixture.projectId);
    if(p.p_action==="list")return respond({status:"ok",documents:portalFixture?[portalFixture]:[]});
    if(p.p_action==="publish"){assert.equal(fixtureRole,"owner");portalFixture={id:p.p_doc,title:p.p_title,summary:p.p_summary,hasPdf:false,createdAt:"2026-01-01T00:00:00Z"};return respond({status:"published"});}
   }
   if(u.pathname==="/rest/v1/rpc/bd_commercial_project_request"&&req.method()==="POST"){
    const p=req.postDataJSON();assert.equal(p.p_account,accountId);
    if(p.p_action==="list")return respond({status:"ok",projects:projectFixture?[projectFixture]:[],nextCursor:null,canWrite:true,canArchive:true,operationalAccessGranted:false});
    if(p.p_action==="create"){
     projectFixture={projectId:p.p_project,title:p.p_title,archived:false,revision:1};
     return respond({status:"created",project:projectFixture,operationalAccessGranted:false});
    }
   }
    if(u.pathname==="/rest/v1/rpc/bd_commercial_service_request"&&req.method()==="POST")assert.fail("Removed service request endpoint called");
   if(u.pathname==="/rest/v1/rpc/bd_commercial_module_request"&&req.method()==="POST"){
    const p=req.postDataJSON();assert.equal(p.p_account,accountId);assert.equal(p.p_project,projectFixture.projectId);
    if(p.p_module==="Ficha do Projeto"){
     if(p.p_action==="list")return respond({status:"ok",records:projectSheetFixture?[projectSheetFixture]:[],nextCursor:null,canWrite:true,canArchive:true});
     if(p.p_action==="create"||p.p_action==="update"){
      assert.equal(p.p_payload.nome,projectFixture.title);assert.equal(p.p_payload._projectId,projectFixture.projectId);
      const revision=p.p_action==="update"?projectSheetFixture.revision+1:1;
      if(p.p_action==="update"){assert.equal(p.p_record,projectSheetFixture.id);assert.equal(p.p_revision,projectSheetFixture.revision);}
      projectSheetFixture={id:p.p_record,payload:p.p_payload,revision,createdAt:"2026-01-01T00:00:00Z"};
      return respond({status:p.p_action==="create"?"created":"updated",record:projectSheetFixture});
     }
    }
     assert.notEqual(p.p_module,"Pedidos de Serviço","removed module must not be requested");
    if(p.p_module!=="Sismografia"){
     if(p.p_action==="list")return respond({status:"ok",records:p.p_module==="Rascunho de Engenharia"&&draftFixture?[draftFixture]:[],nextCursor:null,canWrite:true,canArchive:true});
     if(p.p_module==="Rascunho de Engenharia"&&p.p_action==="create"){draftFixture={id:p.p_record,payload:p.p_payload,revision:1,createdAt:"2026-01-01T00:00:00Z"};return respond({status:"created",record:draftFixture});}
     assert.fail("Unexpected specialized action "+p.p_module+" "+p.p_action);
    }
    if(p.p_action==="list")return respond({status:"ok",records:recordFixture?[recordFixture]:[],nextCursor:null,canWrite:true,canArchive:true});
    if(p.p_action==="create"||p.p_action==="update"){
     assert.equal(p.p_payload.bancada,"Bancada fixture");
     assert.equal(p.p_payload.fotos.length,1);
     assert.match(p.p_payload.fotos[0].data,/^data:image\/jpeg;base64,/);
     if(p.p_action==="update")assert.equal(p.p_revision,1);
     recordSaves++;
     recordFixture={id:p.p_record,payload:p.p_payload,revision:recordSaves,createdAt:"2026-01-01T00:00:00Z"};
     return respond({status:p.p_action==="create"?"created":"updated",record:recordFixture});
    }
   }
   unexpected.push(req.method()+" "+u.pathname);return route.abort();
  }
  if(req.resourceType()==="image"&&u.origin!==origin)return route.abort();
  if(u.origin!==origin||u.pathname.startsWith("/api/")){unexpected.push(req.method()+" "+u.origin+u.pathname);return route.abort();}
  return route.continue();
 };
 await online.route("**/*",routeCommercialFixture);
 const op=await online.newPage();await op.goto(origin,{waitUntil:"load"});
 await op.locator("#bd-auth-form").waitFor();
 assert.equal(await op.locator("#bd-boot-status").isVisible(),false);
 assert.equal(await op.locator(".bd-layout").isVisible(),false);
 await op.getByRole("link",{name:"Conheça as propostas de planos"}).click();
 await op.waitForURL(origin+"/planos");
 await op.locator(".plan").first().waitFor();
 assert.equal(await op.locator(".plan").count(),3);
 await op.getByRole("link",{name:"Entrar no aplicativo"}).click();
 await op.locator("#bd-auth-form").waitFor();
 await op.locator("#bd-create-invite-account").click();
 const signup=op.locator("#bd-registration-form");
 await signup.waitFor();
 await signup.locator('[name="fullName"]').fill("Cliente fixture");
 await signup.locator('[name="email"]').fill("fixture@example.invalid");
 await signup.locator('[name="password"]').fill("synthetic-password");
 await signup.locator('[name="confirmation"]').fill("different-password");
 await signup.getByRole("button",{name:"Solicitar cadastro"}).click();
 await op.getByRole("status").filter({hasText:"As senhas não conferem"}).waitFor();
 assert.equal(signupRequests,0);
 await signup.locator('[name="confirmation"]').fill("synthetic-password");
 await signup.getByRole("button",{name:"Solicitar cadastro"}).click();
 await op.locator("#bd-auth-message").getByText("Confira seu e-mail",{exact:false}).waitFor();
 assert.equal(signupRequests,1);
 assert.equal(await op.locator("#bd-commercial-workspace").count(),0);
 await op.getByRole("button",{name:"Esqueci minha senha"}).click();
 const requestRecovery=op.locator("#bd-recovery-request");
 await requestRecovery.locator('[name="email"]').fill("fixture@example.invalid");
 await requestRecovery.getByRole("button",{name:"Enviar link de recuperação"}).click();
 await op.locator("#bd-auth-message").getByText("Se o endereço estiver cadastrado",{exact:false}).waitFor();
 assert.equal(recoveryRequests,1);
 await op.goto(origin+"?recuperar=1",{waitUntil:"load"});
 await op.getByRole("heading",{name:"Redefinir senha"}).waitFor();
 assert.equal(await op.locator("#bd-recovery-reset").isVisible(),false);
 assert.equal(await op.locator("#bd-commercial-workspace").count(),0);
 await op.locator("#bd-recovery-cancel").click();
 await op.locator("#bd-auth-form").waitFor();
 // Synthetic recovery redirect. No real provider message or customer account.
 const recoveryHash=new URLSearchParams({access_token:jwt,refresh_token:"fixture-refresh",expires_in:"3600",expires_at:String(epoch+3600),token_type:"bearer",type:"recovery"});
 await op.goto(origin+"?recuperar=1&fixture=recovery#"+recoveryHash.toString(),{waitUntil:"load"});
 const reset=op.locator("#bd-recovery-reset");
 try{await reset.waitFor({timeout:15000});}catch(err){console.log("Recovery debug: user reads",recoveryUserReads,"unexpected requests",unexpected,"heading",await op.locator("#bd-auth-heading").textContent(),"hash cleared",await op.evaluate(()=>!location.hash));throw err;}
 assert.equal(await op.locator("#bd-commercial-workspace").count(),0);
 await reset.locator('[name="password"]').fill("new-fixture-password");
 await reset.locator('[name="confirmation"]').fill("different-password");
 await reset.getByRole("button",{name:"Alterar senha"}).click();
 await op.getByRole("status").filter({hasText:"As senhas não conferem"}).waitFor();
 assert.equal(passwordChanges,0);
 await reset.locator('[name="confirmation"]').fill("new-fixture-password");
 await reset.getByRole("button",{name:"Alterar senha"}).click();
 await op.locator("#bd-auth-form").waitFor();
 await op.getByRole("status").filter({hasText:"Senha alterada com sucesso"}).waitFor();
 assert.equal(passwordChanges,1);
 assert.equal(await op.locator("#bd-commercial-workspace").count(),0);
 console.log("Browser smoke: recovery request, invalid link, valid SDK recovery, password change and return to login approved.");
 await op.locator('#bd-auth-form [name="email"]').fill("fixture@example.invalid");
 await op.locator('#bd-auth-form [name="password"]').fill("synthetic-password");
 await op.locator('#bd-auth-form button[type="submit"]').click();
 const panel=op.locator("#bd-commercial-workspace");
 await panel.getByText("Aguardando liberação de acesso").waitFor();
 assert.equal(await panel.getByRole("button",{name:"Acessar projetos"}).count(),0);
 assert.equal(await op.locator("#open-projects").isVisible(),false);
 // Only the server's membership changes authorization; sign-up did not create a plan.
 fixtureActivated=true;
 await panel.getByRole("button",{name:"Verificar meu acesso"}).click();
 await panel.getByText("Escolha sua conta comercial").waitFor();
 console.log("Browser smoke: cadastro, confirmação pendente, ausência de acesso pago e atualização de autorização aprovados.");
 assert.equal(await op.locator("#open-projects").isVisible(),false);
 await panel.getByRole("button",{name:"Biblioteca de Normas"}).click();
 await panel.locator("#bd-legal-library").getByRole("heading",{name:"Normas e legislação"}).waitFor();
 assert.equal(new URL(op.url()).pathname,"/");
 await panel.getByRole("searchbox",{name:"Pesquisar normas"}).fill("NR 22");
 await panel.locator('[data-document="nr-22"]').waitFor();
 await panel.getByRole("link",{name:"Voltar ao BLAST 360"}).click();
 await panel.getByText("Escolha sua conta comercial").waitFor();
  assert.equal(await panel.getByRole("button",{name:"Pedidos de Serviço",exact:true}).count(),0);
 await panel.getByRole("button",{name:"Acessar projetos"}).click();
 await panel.getByLabel("Nome do projeto").fill("Projeto online fixture");
 await panel.getByRole("button",{name:"Criar projeto",exact:true}).click();
 await panel.getByText("Projeto online fixture",{exact:true}).waitFor();
  assert.equal(await panel.locator("[data-open-requests]").count(),0);
  assert.equal(await panel.getByRole("button",{name:"Pedidos de Serviço",exact:true}).count(),0);
 await panel.locator("[data-open-project]").click();
 await panel.getByRole("button",{name:"Ficha do Projeto",exact:true}).click();
 const sheet=panel.locator("#commercial-project-form");
 await sheet.locator('[name="cliente"]').fill("Cliente ficha online");
 assert.equal(await sheet.locator('[name="nome"]').getAttribute("readonly"),"");
 await sheet.getByRole("button",{name:"Salvar ficha na nuvem"}).click();
 await panel.getByText("Ficha do projeto confirmada na nuvem.",{exact:true}).waitFor();
 const sheetId=projectSheetFixture.id;assert.equal(projectSheetFixture.payload.cliente,"Cliente ficha online");
 await sheet.locator('[name="unidade"]').fill("Unidade ficha online");
 await sheet.getByRole("button",{name:"Salvar ficha na nuvem"}).click();
 await op.waitForFunction(()=>document.querySelector("#bd-commercial-workspace")?.textContent.includes("Unidade ficha online"));
 assert.equal(projectSheetFixture.id,sheetId);assert.equal(projectSheetFixture.revision,2);
 await panel.getByRole("button",{name:"← Projeto",exact:true}).click();
 await panel.getByRole("button",{name:"Bancadas",exact:true}).click();
 await panel.locator('input[name="codigo"]').waitFor();
 assert.match(await panel.locator('input[name="codigo"]').inputValue(),/^BANC-\d{8}-[A-F0-9]{12}$/);
 assert.equal(await panel.locator('input[name="projeto"]').inputValue(),"Projeto online fixture");
 assert.equal(await panel.locator('input[name="projeto"]').getAttribute("readonly"),"");
 assert.equal(await panel.locator('input[name="responsavel"]').inputValue(),"Técnico fixture");
 assert.equal(await panel.locator('select[name="material"]').inputValue(),"");
 await panel.getByRole("button",{name:"← Projeto",exact:true}).click();
 await panel.getByRole("button",{name:"Sismografia",exact:true}).click();
 await panel.locator('input[name="bancada"]').waitFor();
 await panel.locator('input[name="bancada"]').fill("Bancada fixture");
 await panel.locator('input[name="ppv"]').fill("1.5");
 const imageFixture=await op.evaluate(()=>{const c=document.createElement("canvas");c.width=128;c.height=96;const x=c.getContext("2d");x.fillStyle="#456";x.fillRect(0,0,128,96);return c.toDataURL("image/png").split(",")[1]});
 await panel.locator('input[name="fotos"]').setInputFiles({name:"fixture.png",mimeType:"image/png",buffer:Buffer.from(imageFixture,"base64")});
 await panel.locator("[data-photo-list] img").waitFor();
 await panel.getByRole("button",{name:"Salvar na nuvem",exact:true}).click();
 await panel.getByText("Registro confirmado na nuvem.",{exact:true}).waitFor();
 assert.equal(recordSaves,1);assert.equal(recordFixture.payload.ppv,"1.5");
 await panel.getByRole("button",{name:"Editar",exact:true}).click();
 await panel.locator('input[name="ppv"]').fill("2.0");
 await panel.getByRole("button",{name:"Salvar na nuvem",exact:true}).click();
 await op.waitForFunction(()=>document.querySelector("#bd-commercial-workspace")?.textContent.includes("rev. 2"));
 assert.equal(recordSaves,2);assert.equal(recordFixture.payload.ppv,"2.0");assert.equal(recordFixture.payload.fotos.length,1);
 const [commercialPDF]=await Promise.all([op.waitForEvent("popup"),panel.getByRole("button",{name:"Gerar relatório / salvar PDF"}).click()]);
 await commercialPDF.getByText("Sismografia",{exact:true}).waitFor();
 await commercialPDF.locator("figure img").waitFor();
 assert.equal(await commercialPDF.locator("figure img").count(),1);
 assert.equal(await commercialPDF.locator("[data-report-module]").count(),1);
 await commercialPDF.close();
 // Separate desktop context: independently authenticate and read the same
 // synthetic remote record, without inheriting mobile storage or credentials.
 const desktop=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900}});
 await desktop.route("**/*",routeCommercialFixture);
 try{
  const desk=await desktop.newPage();await desk.goto(origin,{waitUntil:"load"});
  await desk.locator("#bd-auth-form").waitFor();
  await desk.locator('#bd-auth-form [name="email"]').fill("fixture@example.invalid");
  await desk.locator('#bd-auth-form [name="password"]').fill("synthetic-password");
  await desk.locator('#bd-auth-form button[type="submit"]').click();
  const dp=desk.locator("#bd-commercial-workspace");
  await dp.getByRole("button",{name:"Acessar projetos"}).click();
  await dp.getByText("Projeto online fixture",{exact:true}).waitFor();
  await dp.locator("[data-open-project]").click();
  await dp.getByRole("button",{name:"Sismografia",exact:true}).click();
  await dp.getByText("Bancada fixture",{exact:false}).first().waitFor();
  await dp.getByText("rev. 2",{exact:false}).waitFor();
  const persistedPhoto=dp.getByAltText("Fotografia do registro", {exact:true});
  await persistedPhoto.waitFor();
  assert.equal(await persistedPhoto.getAttribute("src"), recordFixture.payload.fotos[0].data);
  await dp.getByRole("button",{name:"Editar",exact:true}).click();
  assert.equal(await dp.locator('input[name="ppv"]').inputValue(),"2.0");
  await dp.getByRole("button",{name:"Sair",exact:true}).click();
  await desk.locator("#bd-auth-form").waitFor();
  assert.equal(await dp.count(),0);
  assert.equal(recordSaves,2);
  console.log("Browser smoke: registro salvo no celular, relido em desktop independente com revisão e foto, logout sem dados remanescentes aprovados.");
 }finally{await desktop.close();}
 await panel.getByRole("button",{name:"← Projeto",exact:true}).click();
  assert.equal(await panel.getByRole("button",{name:"Pedidos de Serviço",exact:true}).count(),0);
  assert.equal(await panel.getByRole("button",{name:"Pedidos vinculados anteriormente",exact:true}).count(),0);
 await panel.getByRole("button",{name:"Relatório técnico final",exact:true}).click();
 await panel.getByLabel("Conclusão e parecer técnico").fill("Conclusão sintética de homologação.");
 const [consolidated]=await Promise.all([op.waitForEvent("popup"),panel.getByRole("button",{name:"Gerar relatório técnico final / PDF"}).click()]);
 await consolidated.getByRole("heading",{name:"RELATÓRIO TÉCNICO",exact:true}).waitFor();
 await consolidated.getByText("Conclusão sintética de homologação.",{exact:true}).waitFor();
 assert.equal(await consolidated.locator('[data-report-module="Sismografia"] figure img').count(),1);
 assert.equal(await consolidated.locator('[data-report-module="Bancadas"]').count(),1);
 assert.equal(await consolidated.locator('[data-report-module="Pedidos de Serviço"]').count(),0);
 await consolidated.close();
 await panel.getByRole("button",{name:"← Projeto",exact:true}).click();
 await panel.getByRole("button",{name:"Engenharia Inteligente",exact:true}).click();
 await panel.locator("#ei-form").waitFor();
 await panel.locator('#ei-form input[name="responsavel"]').fill("Bancada especializada");
 const geoPanel=panel.locator("details:has(#ei-geotechnical-extras)");
 if(!await geoPanel.evaluate(el=>el.open))await geoPanel.locator(":scope > summary").click();
 await geoPanel.getByText("Glossário da caracterização — termos e unidades",{exact:true}).click();
 await geoPanel.locator(".ei-geo-block dl").getByText("RQD observado (%)",{exact:true}).waitFor();
 await geoPanel.getByText("Glossário da caracterização — termos e unidades",{exact:true}).click();
 await geoPanel.locator('[name="rqdObservado"]').fill("72");
 await geoPanel.locator('[data-geo-origin="rqdObservado"]').selectOption("estimado");
 await geoPanel.getByText("Classe descritiva: Regular · Estimado / observação visual").waitFor();
 await geoPanel.getByRole("button",{name:"Ajuda: RQD observado",exact:true}).click();
 await geoPanel.getByAltText("Testemunhos de rocha — USGS Core Research Center.").waitFor();
 await geoPanel.locator('[data-geo-method]').nth(1).check();
 await geoPanel.locator('[data-geo-method]').nth(2).check();
 await geoPanel.locator('[data-geo-confidence]').selectOption("media");
 for(let i=0;i<2;i++){
  await geoPanel.locator('[data-geo-add]').click();
  const family=geoPanel.locator('.ei-geo-family').nth(i);
  await family.locator('[data-family-name]').fill("F"+(i+1));
  await family.locator('[data-family-type]').selectOption("Juntas");
  await family.locator('[data-family-value="mergulhoDescontinuidades"]').fill(i?"70":"0");
  await family.locator('[data-family-origin="mergulhoDescontinuidades"]').selectOption(i?"estimado":"medido");
 }
 const savedGeo=JSON.parse(await panel.locator('[name="geotecniaDetalhes"]').inputValue());
 assert.equal(savedGeo.families.length,2);assert.equal(savedGeo.families[0].values.mergulhoDescontinuidades,"0");
 assert.equal(savedGeo.methods.length,2);assert.equal(savedGeo.confidence,"media");

 await panel.locator("#ei-draft-save").click();
 await panel.getByText("Rascunho salvo na nuvem.",{exact:false}).waitFor();
 assert.equal(draftFixture.payload.fields.responsavel,"Bancada especializada");
 assert.deepEqual(JSON.parse(draftFixture.payload.fields.geotecniaDetalhes),savedGeo);
 op.once("dialog",d=>d.accept());await panel.getByRole("button",{name:"← Projeto",exact:true}).click();
 await panel.getByRole("button",{name:"Engenharia de Fragmentação",exact:true}).click();
 const specializedFrame=op.frameLocator('iframe[title="Engenharia de Fragmentação"]');
 await specializedFrame.locator("#project").waitFor();
 await specializedFrame.getByText("Nenhuma análise salva neste escopo.",{exact:true}).waitFor();
 assert.equal(await specializedFrame.locator("#project").inputValue(),"Projeto online fixture");
 op.once("dialog",d=>d.accept());await panel.getByRole("button",{name:"← Projeto",exact:true}).click();
 await panel.getByRole("button",{name:"Portal do Cliente",exact:true}).click();
 await panel.getByLabel("E-mail confirmado do convidado").fill("customer@example.invalid");
 await panel.getByRole("button",{name:"Gerar código para cliente"}).click();
 await panel.getByText("Código válido por 48 horas",{exact:false}).waitFor();
 await panel.getByLabel("Título",{exact:true}).fill("Relatório do cliente");
 await panel.getByLabel("Resumo",{exact:true}).fill("Resumo publicado");
 op.once("dialog",d=>d.accept());
 await panel.getByRole("button",{name:"Publicar para clientes deste projeto"}).click();
 await panel.getByText("Relatório do cliente",{exact:true}).waitFor();
 await online.setOffline(true);
 await panel.getByText("Sem internet.",{exact:false}).waitFor();
 assert.equal(await panel.getByText("Bancada fixture",{exact:true}).count(),0);
 await online.setOffline(false);
 await panel.getByText("Escolha sua conta comercial").waitFor();
 await panel.getByRole("button",{name:"Sair",exact:true}).click();
 await op.locator("#bd-auth-form").waitFor();assert.equal(await panel.count(),0);
 fixtureRole="portal";
 await op.locator('#bd-auth-form [name="email"]').fill("fixture@example.invalid");
 await op.locator('#bd-auth-form [name="password"]').fill("synthetic-password");
 await op.locator('#bd-auth-form button[type="submit"]').click();
 await panel.getByRole("button",{name:"Acessar Portal do Cliente"}).click();
 await panel.getByRole("button",{name:"Projeto online fixture",exact:true}).click();
 await panel.getByText("Resumo publicado",{exact:true}).waitFor();
 assert.equal(await panel.getByRole("button",{name:"Publicar para clientes deste projeto"}).count(),0);
 assert.equal(await panel.getByRole("button",{name:"Sismografia",exact:true}).count(),0);
 await panel.getByRole("button",{name:"Sair",exact:true}).click();
 await op.locator("#bd-auth-form").waitFor();
 // An SDK notification from a second same-origin tab must immediately remove
 // the previous identity's mounted workspace without changing any real account.
 await op.locator('#bd-auth-form [name="email"]').fill("fixture@example.invalid");
 await op.locator('#bd-auth-form [name="password"]').fill("synthetic-password");
 await op.locator('#bd-auth-form button[type="submit"]').click();
 await panel.getByRole("button",{name:"Acessar Portal do Cliente"}).waitFor();
 const otherTab=await online.newPage();
 await otherTab.goto(origin+"/planos",{waitUntil:"load"});
 await otherTab.evaluate(()=>{
  const key=Object.keys(localStorage).find(k=>k.startsWith("sb-")&&k.endsWith("-auth-token"));
  if(!key)throw Error("Synthetic Auth storage key not found");
  const previous=JSON.parse(localStorage.getItem(key));
  const channel=new BroadcastChannel(key);
  channel.postMessage({event:"SIGNED_IN",session:{...previous,user:{...previous.user,id:"44444444-4444-4444-8444-444444444444"}}});
  setTimeout(()=>channel.close(),1000);
 });
 await op.locator("#bd-auth-form").waitFor();
 await op.getByRole("status").filter({hasText:"A conta mudou em outra aba"}).waitFor();
 assert.equal(await panel.count(),0);
 assert.equal(await op.locator(".bd-layout").isVisible(),false);
 await otherTab.close();
 console.log("Browser smoke: troca de identidade entre abas remove o workspace anterior.");
 // Complete the previous, multi-tab context before counting profile reads.
 await online.close();
 console.log("Browser smoke: login comercial, projeto, registro, fotografia, edição, impressão, perda de conexão e logout sem APIs legadas aprovados.");
 // Use a clean context so no earlier tab/session can initiate a profile request.
 // Simulate a provider returning an authenticated but unconfirmed identity.
 fixtureEmailConfirmed=false;
 const unconfirmed=await browser.newContext({serviceWorkers:"block",viewport:{width:390,height:844}});
 const unconfirmedAccountReads=[];
 await unconfirmed.route("**/*",async route=>{
  const url=new URL(route.request().url());
  if(url.origin===fixtureOrigin&&(url.pathname==="/rest/v1/bd_profiles"||url.pathname==="/rest/v1/rpc/bd_commercial_my_account_status")){
   unconfirmedAccountReads.push({path:url.pathname,select:url.searchParams.get("select")});
  }
  return routeCommercialFixture(route);
 });
 const up=await unconfirmed.newPage();
 await up.goto(origin,{waitUntil:"load"});
 await up.locator("#bd-auth-form").waitFor();
 await up.locator('#bd-auth-form [name="email"]').fill("fixture@example.invalid");
 await up.locator('#bd-auth-form [name="password"]').fill("synthetic-password");
 await up.locator('#bd-auth-form button[type="submit"]').click();
 await up.getByRole("status").filter({hasText:"Confirme o e-mail antes de entrar"}).waitFor();
 assert.equal(await up.locator("#bd-commercial-workspace").count(),0);
 assert.deepEqual(unconfirmedAccountReads,[],"Unconfirmed identity must not query account data");
 await up.reload({waitUntil:"load"});
 await up.getByRole("status").filter({hasText:"Confirme o e-mail antes de entrar"}).waitFor();
 assert.equal(await up.locator("#bd-commercial-workspace").count(),0);
 assert.equal(await up.locator(".bd-layout").isVisible(),false);
 assert.deepEqual(unconfirmedAccountReads,[],"Unconfirmed identity must not query account data");
 await unconfirmed.close();
 assert.deepEqual(unexpected,[],"commercial login never accesses legacy records, queues, or external services");
 console.log("Browser smoke: identidade sem e-mail confirmado permanece bloqueada após login e reload.");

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
 assert.equal(await dp.locator("#open-projects").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(212, 175, 55)","primary action uses industrial gold");
 const mobileNav=dp.locator("#bd-mobile-menu");
 assert.equal(await mobileNav.getAttribute("aria-expanded"),"false");
 assert.equal(await dp.locator("#open-legal-library").isVisible(),false);
  // Removed service request routes must fall back to the dashboard.
  assert.equal(await dp.locator('[data-module="Pedidos de Serviço"]').count(),0);
  await dp.goto(origin+"/?demo=synthetic-browser-test#modulo="+encodeURIComponent("Pedidos de Serviço"),{waitUntil:"load"});
  await dp.locator("#open-projects").waitFor();
  assert.equal(new URL(dp.url()).hash,"");
  assert.equal(await dp.locator("#sr-form").count(),0);
 // An empty project portfolio still opens the planning page, not a dead-end.
 await mobileNav.click();
 await dp.locator('.bd-nav [data-module="Comparativo Planejado × Executado"]').click();
 await dp.locator("#cmp-plan-title").waitFor();
 assert.equal(await dp.locator("#comparison-project").isDisabled(),true);
 assert.equal(await dp.locator("#comparativo-salvar").isDisabled(),true);
 assert.equal(await dp.locator("#cmp-execution-step").isVisible(),false);
 await dp.locator("#back").click();
 await dp.locator("#open-projects").waitFor();
 // New users must be able to start a volume project without any existing project.
 await mobileNav.click();
 await dp.locator('.bd-nav [data-module="Topografia e Volumetria 3D"]').click();
 await dp.locator("#volume-project-create").waitFor();
 assert.equal(await dp.locator('#volume-project-create [name="nome"]').inputValue(),"");
 assert.equal(await dp.locator("#volume-existing-projects").isVisible(),false);
 assert.equal(await dp.locator("#volume-project-submit").isVisible(),true);
 assert(await dp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"new-project screen fits mobile viewport");
 await dp.locator("#volume-back").click();
 await dp.locator("#open-projects").waitFor();
 await mobileNav.click();
 assert.equal(await mobileNav.getAttribute("aria-expanded"),"true");
 await dp.locator("#open-legal-library").click();
 assert.equal(await mobileNav.getAttribute("aria-expanded"),"false");
 await dp.locator("#bd-legal-library").getByRole("heading",{name:"Normas e legislação"}).waitFor();
 assert(new URL(dp.url()).hash.includes("modulo="));
 assert.equal(new URL(dp.url()).pathname,"/");
 await dp.getByRole("searchbox",{name:"Pesquisar normas"}).fill("NR 22");
 await dp.locator('[data-document="nr-22"]').waitFor();
 await dp.getByRole("link",{name:"Voltar ao BLAST 360"}).click();
 await dp.locator("#open-projects").click();
 await dp.locator("#form-registro").waitFor();
 assert.equal(await dp.locator(".app-panel h2").first().evaluate(el=>getComputedStyle(el).color),"rgb(232, 237, 240)","panel headings use neutral white");
 // Check actual shared badges and their titles, without touching project data.
 const checkSectionHeaders=async(page)=>{
  const result=await page.locator(".app-form-section-head").evaluateAll(headers=>headers.filter(el=>el.getClientRects().length).map(el=>{
   const badge=el.querySelector(":scope > span"),title=el.querySelector(":scope > div");
   if(!badge||!title)return {ok:true};
   const b=badge.getBoundingClientRect(),t=title.getBoundingClientRect(),p=el.getBoundingClientRect(),range=document.createRange();
   range.selectNodeContents(badge);
   const text=range.getBoundingClientRect();
   const overlap=b.left<t.right-1&&b.right>t.left+1&&b.top<t.bottom-1&&b.bottom>t.top+1;
   return {label:badge.textContent,ok:!overlap&&b.left>=p.left-1&&b.right<=p.right+1&&text.left>=b.left-1&&text.right<=b.right+1&&text.top>=b.top-1&&text.bottom<=b.bottom+1};
  }));
  assert(result.length>0,"section headings present");
  assert(result.every(item=>item.ok),JSON.stringify(result));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"page fits viewport");
 };
 for(const viewport of [{width:360,height:800},{width:768,height:1024},{width:1280,height:900}]){
  await dp.setViewportSize(viewport);
  await checkSectionHeaders(dp);
  assert(await dp.locator(".app-form-section-head > span").filter({hasText:"BIBLIOTECA TÉCNICA"}).isVisible());
 }
 await dp.setViewportSize({width:412,height:915});
 await mobileNav.click();
 await mobileNav.press("Escape");
 assert.equal(await mobileNav.getAttribute("aria-expanded"),"false");
 assert(await dp.locator(".bd-topbar").evaluate(el=>getComputedStyle(el).position==="relative"),"mobile bar does not obscure content");
 console.log("Browser smoke: etiquetas e títulos de Projetos sem cortes ou sobreposição em celular, tablet e desktop.");
 await dp.locator('#form-registro [name="nome"]').fill("Projeto sintético");
 await dp.locator('#form-registro [name="cliente"]').fill("Cliente teste");
 await dp.locator('#form-registro button[type="submit"]').click();
 await dp.locator("#registros").getByText("Projeto sintético",{exact:false}).waitFor();
 const initialProjectId=await dp.locator("[data-open-project]").getAttribute("data-open-project");
 await dp.getByRole("button",{name:"Editar ficha",exact:true}).click();
 await dp.locator('#form-registro [name="unidade"]').fill("Unidade sintética");
 await dp.locator('#form-registro [name="situacaoProjeto"]').selectOption("andamento");
 await dp.locator('#form-registro [name="inicioPrevisto"]').fill("2026-12-20");
 await dp.locator('#form-registro [name="fimPrevisto"]').fill("2026-12-10");
 await dp.locator('#form-registro button[type="submit"]').click();
 await dp.waitForFunction(()=>document.querySelector("#registro-feedback")?.textContent.includes("não pode ser anterior"));
 await dp.locator('#form-registro [name="fimPrevisto"]').fill("2026-12-30");
 await dp.locator('#form-registro button[type="submit"]').click();
 await dp.waitForFunction(()=>document.querySelector("#registro-feedback")?.textContent.includes("Registro salvo"));
 assert.equal(await dp.locator("[data-open-project]").getAttribute("data-open-project"),initialProjectId);
 await dp.locator("#registros article").getByText("Em andamento",{exact:true}).waitFor();
 dp.once("dialog",d=>d.accept());
 await dp.getByRole("button",{name:"Arquivar",exact:true}).click();
 await dp.getByText("Nenhum registro encontrado",{exact:true}).waitFor();
 await dp.locator("[data-project-filter]").selectOption("archived");
 await dp.getByRole("button",{name:"Reativar ficha",exact:true}).waitFor();
 dp.once("dialog",d=>d.accept());
 await dp.getByRole("button",{name:"Reativar ficha",exact:true}).click();
 await dp.getByText("Nenhum registro encontrado",{exact:true}).waitFor();
 await dp.locator("[data-project-filter]").selectOption("active");
 await dp.getByRole("button",{name:"Arquivar",exact:true}).waitFor();
 assert.equal(await dp.locator("[data-open-project]").getAttribute("data-open-project"),initialProjectId);
  assert.equal(await dp.locator("[data-open-requests]").count(),0);
  console.log("Browser smoke: carteira de projetos, edição, datas, arquivamento e reativação preservam identidade; área de pedidos removida.");
 await dp.locator('#form-registro [name="nome"]').fill("Projeto descartável fixture");
 await dp.locator('#form-registro button[type="submit"]').click();
 const disposable=dp.locator("#registros article").filter({hasText:"Projeto descartável fixture"});
 await disposable.waitFor();
 dp.once("dialog",d=>d.dismiss());
 await disposable.getByRole("button",{name:"Excluir definitivamente",exact:true}).click();
 assert.equal(await disposable.count(),1);
 dp.once("dialog",d=>d.accept());
 await disposable.getByRole("button",{name:"Excluir definitivamente",exact:true}).click();
 await dp.getByText("Projeto excluído definitivamente: Projeto descartável fixture.",{exact:true}).waitFor();
 assert.equal(await disposable.count(),0);
 assert.equal(await dp.locator("[data-open-project]").getAttribute("data-open-project"),initialProjectId);
 console.log("Browser smoke: cancelamento preserva ficha; exclusão confirmada remove somente o projeto vazio.");

 await dp.locator("[data-record-query]").fill("inexistente");
 await dp.getByText("Nenhum registro encontrado",{exact:true}).waitFor();
 await dp.locator("[data-record-query]").fill("sintetico");
 // Global registration selects a stored project by ID, not name.
 await mobileNav.click();
 await dp.locator('.bd-nav [data-module="Bancadas"]').click();
 const bench=dp.locator("#form-registro");
 const initialCode=await bench.locator('[name="codigo"]').inputValue();
 assert.match(initialCode,/^BANC-\d{8}-[A-F0-9]{12}$/);
 assert.equal(await bench.locator('select[name="projeto"] option:checked').textContent(),"Projeto sintético · Cliente teste · Unidade sintética");
 const localToday=await dp.evaluate(()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")});
 assert.equal(await bench.locator('[name="data"]').inputValue(),localToday);
 assert.equal(await bench.locator('[name="responsavel"]').inputValue(),"");
 await bench.locator('summary[aria-label="Ajuda: Frente / setor / praça de trabalho"]').click();
 await bench.getByText("Localização da frente de trabalho dentro do empreendimento.",{exact:false}).waitFor();
 await bench.locator('[name="codigo"]').fill("BANC-OFICIAL");
 await bench.locator('[name="responsavel"]').fill("Inspetor fixture");
 await bench.locator('[name="frente"]').fill("Frente fixture");
 await bench.locator('button[type="submit"]').click();
 await dp.getByText("Registro salvo neste aparelho (demonstração).",{exact:false}).waitFor();
 await dp.waitForFunction(()=>/^BANC-\d{8}-[A-F0-9]{12}$/.test(document.querySelector('#form-registro [name="codigo"]').value));
 assert.notEqual(await bench.locator('[name="codigo"]').inputValue(),initialCode);
 await dp.goBack();
 await dp.getByRole("button",{name:"Excluir definitivamente",exact:true}).click();
 await dp.getByText("Não é possível excluir: existem vínculos em Bancadas (1).",{exact:false}).waitFor();
 assert.equal(await dp.locator("[data-open-project]").getAttribute("data-open-project"),initialProjectId);
 await dp.locator("[data-open-project]").click();
 await dp.locator('[data-workspace-module="Bancadas"]').click();
 assert.equal(await dp.locator('#form-registro [name="projeto"]').inputValue(),"Projeto sintético");
 assert.equal(await dp.locator('#form-registro [name="projeto"]').getAttribute("readonly"),"");
 await dp.locator("#registros").getByText("BANC-OFICIAL",{exact:false}).waitFor();
 const [benchPDF]=await Promise.all([dp.waitForEvent("popup"),dp.locator('[data-module-report="Bancadas"] [data-module-pdf]').click()]);
 await benchPDF.getByRole("heading",{name:"Relatório · Bancadas",exact:true}).waitFor();
 assert.equal(await benchPDF.locator("[data-report-module]").count(),1);
 assert.equal(await benchPDF.locator('[data-report-module="Bancadas"]').count(),1);
 assert.match(await benchPDF.locator("body").innerText(),/BANC-OFICIAL/);
 assert.equal(await benchPDF.locator('[data-report-module="Projetos"]').count(),0);
 await benchPDF.close();
 await dp.goBack();
 // Actual compressed GeoTIFF, generated from independent synthetic 2x2 test raster.
 await dp.locator('[data-workspace-module="Topografia e Volumetria 3D"]').click();
 const vol=dp.locator("#volume-form");
 const captureGuide=dp.locator("#volume-capture-guide");
 await captureGuide.getByText("Guia de campo — como tirar as fotos",{exact:true}).click();
 assert.match(await captureGuide.innerText(),/80% de sobreposição frontal e 70% lateral/);
 assert.match(await captureGuide.innerText(),/Sem RTK/);
 assert.match(await captureGuide.innerText(),/100 fotos\/100 MB/);
 assert.equal(await captureGuide.locator("[data-capture-check]").count(),5);
 await captureGuide.locator("[data-capture-check]").first().check();
 await captureGuide.getByText("1 de 5 itens conferidos.",{exact:true}).waitFor();
 assert.equal(await vol.locator('[name="nome"]').inputValue(),"");
 await captureGuide.locator("[data-capture-check]").first().uncheck();
 await captureGuide.getByText("0 de 5 itens conferidos.",{exact:true}).waitFor();
 await captureGuide.locator("[data-capture-check]").first().check();
 await captureGuide.getByText("Guia de campo — como tirar as fotos",{exact:true}).click();
 await vol.getByText("Importar fotos de drones e câmeras",{exact:true}).click();
 assert.doesNotMatch(await dp.locator("#volume-processor").innerText(),/DJI Mini 3/i);
 const accept=await dp.locator("#odm-photos").getAttribute("accept");
 for(const ext of [".jpg",".jpeg",".tif",".tiff",".dng"])assert(accept.split(",").includes(ext));
 assert.equal(await dp.locator("#odm-geo").isVisible(),true);
 assert.equal(await dp.locator("#odm-gcp").isVisible(),true);
 await dp.locator("#odm-photos").setInputFiles(Array.from({length:5},(_,i)=>({name:"foto"+i+".JPG",mimeType:"application/octet-stream",buffer:Buffer.from([255,216,255,224,1,i])})));
 await dp.locator("#odm-photo-info").getByText("5 JPEG",{exact:false}).waitFor();
 await dp.locator("#odm-photos").setInputFiles([]);
 await vol.getByText("Importar fotos de drones e câmeras",{exact:true}).click();
 await vol.locator('[name="nome"]').fill("Levantamento sintético");
 await vol.locator('[name="estoque"]').fill("EST-01");
 await vol.locator('[name="material"]').fill("Brita fixture");
 await vol.locator('[name="responsavel"]').fill("Topógrafo fixture");
 await dp.locator("#volume-survey summary").click();
 await vol.locator('[name="surveyMethod"]').selectOption("gnss");
 await vol.locator('[name="surveyEquipment"]').fill("Instrumento sintético");
 await vol.locator('[name="surveyVerticalType"]').selectOption("local");
 await vol.locator('[name="surveyVerticalNote"]').fill("Referência local fixture");
 await vol.locator('[name="surveyControlCount"]').fill("4");
 await dp.locator("#volume-survey summary").click();
 await dp.locator("#volume-surface").setInputFiles({name:"fixture-dsm.tif",mimeType:"image/tiff",buffer:Buffer.from("SUkqAAgAAAARAAABAwABAAAAAgAAAAEBAwABAAAAAgAAAAIBAwABAAAAIAAAAAMBAwABAAAACAAAAAYBAwABAAAAAQAAABEBBAABAAAAkAEAABUBAwABAAAAAQAAABYBAwABAAAAAgAAABcBBAABAAAAGwAAABwBAwABAAAAAQAAAD0BAwABAAAAAQAAAFMBAwABAAAAAgAAAA6DDAADAAAA4AAAAIKEDAAGAAAA+AAAAK+HAwAgAAAAKAEAALGHAgAoAAAAaAEAAIGkAgAGAAAA2gAAAAAAAAAtOTk5OQAAAAAAAADwPwAAAAAAAPA/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgIQeQQAAAIAwwV1BAAAAAAAAAAABAAEAAAAHAAAEAAABAAEAAQQAAAEAAQACBLGHGwAAAAEIsYcMABsABggAAAEAjiMADAAAAQDufAQMAAABACkjU0lSR0FTIDIwMDAgLyBVVE0gem9uZSAyMlN8U0lSR0FTIDIwMDB8AHicARAA7/8CAAAAAgAAAAIAAAACAAAAAGAACQ==","base64")});
 await dp.getByText("2 × 2 células",{exact:false}).waitFor();
 await vol.locator('[name="units"]').check();
 await vol.locator('[name="base"]').selectOption("flat");
 await vol.locator('[name="elevation"]').fill("0");
 await vol.locator('[name="baseNote"]').fill("Base plana sintética conhecida");
 await vol.locator('[name="baseConfirmed"]').check();
 await dp.locator("#volume-full").click();
 await vol.locator('[name="calibration"]').selectOption("native");
 await vol.locator('[name="density"]').fill("1.6");
 await vol.locator('[name="surveyDensityNote"]').fill("Ensaio fixture");
 await dp.locator("#volume-independent-checks summary").click();
 await vol.locator('[name="surveyResiduals"]').fill("P1;0,03;0,04;0,10\nP2;;;-0,10");
 await vol.locator('[name="surveyCheckRef"]').fill("Relatório sintético");
 await vol.locator('[name="surveyIndependent"]').check();
 await vol.locator('[name="surveyHorizontalTarget"]').fill("0.06");
 await vol.locator('[name="surveyVerticalTarget"]').fill("0.09");
 await dp.locator("#volume-independent-checks summary").click();
 await dp.locator("#volume-calc").click();
 await dp.locator("#volume-results").waitFor();
 await dp.locator(".volume-total strong").getByText("8,00 m³",{exact:true}).waitFor();
 assert.match(await dp.locator("#volume-metrics").innerText(),/12,80 t/);
 assert.match(await dp.locator("#volume-metrics").innerText(),/Perímetro/);
 await dp.locator("#volume-quality-details summary").click();
 assert.match(await dp.locator("#volume-quality-summary").innerText(),/RMSE vertical/);
 assert.match(await dp.locator("#volume-quality-summary").innerText(),/Acima da meta informada/);
 // Unapplied edits can never leave an old result available for saving.
 await dp.getByText("Editar coordenadas do contorno",{exact:true}).click();
 await dp.locator("#volume-coordinates").fill("500000 7800002\n500001 7800002\n500000 7800001");
 assert.equal(await dp.locator("#volume-results").isVisible(),false);
 await dp.locator("#volume-calc").click();
 await dp.locator("#volume-feedback").getByText("Aplique as coordenadas editadas",{exact:false}).waitFor();
 await dp.locator("#volume-full").click();
 await dp.locator("#volume-calc").click();
 await dp.locator(".volume-total strong").getByText("8,00 m³",{exact:true}).waitFor();
 assert.equal(await dp.locator("#volume-save").isEnabled(),true);
 await dp.locator("#volume-save").click();
 await dp.locator("#volume-history").getByText("Levantamento sintético",{exact:true}).waitFor();
 const [volumePDF]=await Promise.all([dp.waitForEvent("popup"),dp.locator("#volume-print").click()]);
 await volumePDF.getByRole("heading",{name:"Relatório · Topografia e Volumetria 3D",exact:true}).waitFor();
 await volumePDF.waitForFunction(()=>[...document.querySelectorAll("figure img")].some(i=>i.complete&&i.naturalWidth>0));
 assert.match(await volumePDF.locator("body").innerText(),/VOLUME TOTAL ACIMA DA BASE/);
 assert.match(await volumePDF.locator("body").innerText(),/8,00 m³/);
 assert.match(await volumePDF.locator("body").innerText(),/VERIFICAÇÃO AMOSTRAL/);
 assert.match(await volumePDF.locator("body").innerText(),/Qualidade topográfica e aquisição/);
 assert.match(await volumePDF.locator("body").innerText(),/P1/);
 await volumePDF.close();
 const [historyCsv]=await Promise.all([dp.waitForEvent("download"),dp.locator("#volume-history-csv").click()]);
 assert.equal(historyCsv.suggestedFilename(),"historico-topografia.csv");
 // Demonstration sessions intentionally get a new isolated namespace on a real reload.
 // Verify durable IndexedDB contents, then reopen the module within this same session.
 const persistedVolume=await dp.evaluate(()=>new Promise((resolve,reject)=>{
  const namespace=sessionStorage.getItem("bd-demo-storage-session");
  const request=indexedDB.open("blast-design-storage",1);
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction("kv","readonly");
   const read=tx.objectStore("kv").get("bd-demo:"+namespace+":blast-design-registros-local-Topografia e Volumetria 3D");
   read.onerror=()=>reject(read.error);
   read.onsuccess=()=>resolve(JSON.parse(read.result?.value||"[]"));
   tx.oncomplete=()=>db.close();
  };
 }));
 assert.equal(persistedVolume.length,1,"The result was committed to IndexedDB");
 assert.equal(persistedVolume[0].nome,"Levantamento sintético");
 assert.equal(persistedVolume[0].surveyQuality.stats.count,2);
 assert.equal(persistedVolume[0].surveyQuality.captureChecks[0],true);
 await dp.locator("#volume-back").click();
 await dp.locator('[data-workspace-module="Topografia e Volumetria 3D"]').click();
 await dp.locator("#volume-history").getByText("Levantamento sintético",{exact:true}).waitFor();
 await dp.locator("#volume-history").getByRole("button",{name:"Visualizar 3D",exact:true}).click();
 await dp.locator(".volume-total strong").getByText("8,00 m³",{exact:true}).waitFor();
 console.log("Browser smoke: GeoTIFF real, volume exato da fixture, massa, PDF 3D e persistência do histórico.");
 await dp.locator("#volume-back").click();
 await dp.locator('[data-workspace-module="Gestão de Custos"]').click();
 await checkSectionHeaders(dp);
 assert(new URL(dp.url()).hash.includes("projeto="));
 await dp.locator('#form-registro [name="bancada"]').fill("BANC-OFICIAL");
 await dp.locator('#form-registro [name="custoPerfuracao"]').fill("100");
 await dp.locator('#form-registro [name="producaoToneladas"]').fill("10");
 await dp.locator("#custos-resultados").getByText("Subtotal informado",{exact:true}).waitFor();
 assert((await dp.locator("#custos-resultados").innerText()).includes("Preencha todas"));
 await dp.locator('#form-registro button[type="submit"]').click();
 await dp.getByText("Registro salvo neste aparelho (demonstração).",{exact:false}).waitFor();
 const [download]=await Promise.all([dp.waitForEvent("download"),dp.locator("[data-cost-export]").click()]);
 assert.equal(download.suggestedFilename(),"blast-360-custos.csv");
 // A complete ledger with explicit zeros in every unused category.
 await dp.locator('#form-registro [name="bancada"]').fill("BANC-OFICIAL");
 await dp.locator('#form-registro [name="periodo"]').fill("Dezembro sintético");
 await dp.locator('#form-registro [name="criterioApuracao"]').fill("Apuração sintética");
 for(const key of ["custoPerfuracao","custoExplosivos","custoAcessorios","custoCarregamento","custoEquipamentos","custoTransporte","outrosCustos"])
  await dp.locator('#form-registro [name="'+key+'"]').fill(key==="custoPerfuracao"?"100":"0");
 await dp.locator('#form-registro [name="producaoToneladas"]').fill("10");
 await dp.locator('#form-registro button[type="submit"]').click();
 await dp.getByText("Registro salvo neste aparelho (demonstração).",{exact:false}).waitFor();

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
 const acceptRestoreDialog=dialog=>dialog.accept();
 dp.once("dialog",acceptRestoreDialog);
 await dp.locator("#ei-draft-restore").click();
 await dp.waitForFunction(()=>document.querySelector('#ei-form [name="responsavel"]')?.value==="Responsável sintético");
 dp.off("dialog",acceptRestoreDialog);

 // Real Chromium PDF rendering using two purely synthetic image fixtures.
 // The mobile-size demonstration has no access to any production service.
 assert(await dp.locator("#ei-print-current").isVisible());
 assert(await dp.locator("#ei-print-history").isVisible());
 // Engineering must not invent totals for partial ledgers and may not print a stale report.
 await dp.locator("#ei-link-shortcut").click();
 const sourceOptions=await dp.locator("#ei-source-custos option").evaluateAll(options=>options.filter(o=>o.value!=="").map(o=>o.value));
 assert(sourceOptions.length>=2);
 let matchedPartial=false,matchedComplete=false;
 for(const value of sourceOptions){
  await dp.locator("#ei-source-custos").selectOption(value);
  const text=await dp.locator("#ei-live-summary").innerText();
  if(text.includes("Custo/t indisponível"))matchedPartial=true;
  if(text.includes("Custo/t apurado"))matchedComplete=true;
 }
 assert(matchedPartial&&matchedComplete,"both partial and complete cost ledgers must be distinguished");
 await dp.locator("#ei-source-bancada").selectOption({index:1});
 await dp.locator('#ei-form button[type="submit"]').first().click();
 await dp.locator("#ei-output.ei-report").waitFor();
 assert.equal(await dp.locator("#ei-print-current").isDisabled(),false);
 await responsible.fill("Responsável alterado");
 assert.equal(await dp.locator("#ei-print-current").isDisabled(),true);
 assert.equal(await dp.locator("#ei-output").isVisible(),false);
 console.log("Browser smoke: Engenharia distingue apuração parcial/completa e invalida relatório alterado.");

 await dp.locator("#ei-back").click();
 await dp.locator('[data-workspace-module="Pós-Detonação"]').click();
 const post=dp.locator("#post-form");
 await post.locator('[name="bancada"]').fill("BANC-OFICIAL");
 await post.locator('[name="data"]').fill(localToday);
 await post.locator('[name="dataInspecao"]').fill(localToday);
 await post.locator('[name="responsavel"]').fill("Inspetor pós fixture");
 await post.locator('[name="abrangencia"]').fill("Trecho sintético documentado");
 await post.locator('[name="state-fragmentacao"]').selectOption("observed");
 await post.locator('[name="value-fragmentacao"]').selectOption("Intermediária");
 await post.locator('[name="state-piso"]').selectOption("issue");
 await post.locator('[name="value-piso"]').selectOption("Irregular");
 await post.locator('[name="detail-piso"]').fill("Observação sintética");
 await post.locator("#post-source").selectOption({index:1});
 await post.getByRole("button",{name:"Vincular registro",exact:true}).click();
 await post.locator("#post-sources").getByText("BANC-OFICIAL",{exact:false}).waitFor();
 await post.getByRole("button",{name:"Adicionar ocorrência",exact:true}).click();
 await post.locator('[name="post-issue-category"]').selectOption("piso");
 await post.locator('[name="post-issue-description"]').fill("Ocorrência pós fixture");
 await post.locator('[name="post-issue-priority"]').selectOption("medium");
 await post.getByRole("button",{name:"Salvar avaliação",exact:true}).click();
 await dp.waitForFunction(()=>document.querySelector("#post-feedback")?.textContent.includes("Avaliação salva."));
 const [postPDF]=await Promise.all([dp.waitForEvent("popup"),dp.getByRole("button",{name:"PDF desta inspeção"}).click()]);
 await postPDF.getByRole("heading",{name:"Relatório · Pós-Detonação",exact:true}).waitFor();
 for(const word of ["Ocorrência pós fixture","Irregular","Não avaliado","Histórico de revisões","BANC-OFICIAL"])assert.match(await postPDF.locator("body").innerText(),new RegExp(word));
 await postPDF.close();
 await post.locator('[name="observacoes"]').fill("Revisão sintética");
 assert.equal(await dp.getByRole("button",{name:"PDF desta inspeção"}).isDisabled(),true);
 await post.getByRole("button",{name:"Salvar revisão",exact:true}).click();
 await dp.waitForFunction(()=>document.querySelector("#post-feedback")?.textContent.includes("Avaliação salva."));
 await post.getByText("Revisão 2",{exact:true}).waitFor();
 await dp.locator("#post-back").click();
 console.log("Browser smoke: Pós-Detonação salva observações, vínculo, ocorrência, PDF e revisão.");
 // Presentation-only regression: no drilling data entered or changed.
 await dp.locator('[data-workspace-module="Croqui de Perfuração"]').click();
 await dp.locator('[data-view="3d"]').click();
 const view3d=dp.locator("#vista-3d");
 await view3d.waitFor();
 for(const viewport of [{width:412,height:915},{width:1280,height:900}]){
  await dp.setViewportSize(viewport);
  assert(await view3d.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1),"3D panel fits viewport");
  await dp.locator("#alternar-rotulos-3d").click();
  assert.equal(await dp.locator("#alternar-rotulos-3d").getAttribute("aria-pressed"),"true");
  await dp.locator("#alternar-rotulos-3d").click();
  assert.equal(await dp.locator("#alternar-rotulos-3d").getAttribute("aria-pressed"),"false");
  const before=await dp.locator("#modelo-3d").evaluate(el=>({box:el.getAttribute("viewBox"),width:el.getBoundingClientRect().width}));
  await dp.locator("#zoom3d-mais").click();
  const after=await dp.locator("#modelo-3d").evaluate(el=>({box:el.getAttribute("viewBox"),width:el.getBoundingClientRect().width}));
  assert.equal(after.box,before.box,"zoom only changes presentation");
  assert(after.width>before.width,"zoom enlarges SVG surface");
  await dp.locator("#resetar-3d").click();
  await dp.locator("#tela-cheia-3d").click();
  assert(await view3d.evaluate(el=>Math.abs(el.getBoundingClientRect().width-innerWidth)<=1&&Math.abs(el.getBoundingClientRect().height-innerHeight)<=1),"3D expanded panel fills viewport");
  await dp.locator("#bd-demo-banner").waitFor({state:"visible"});
  assert(await dp.locator("#sair-tela-cheia-3d").evaluate(el=>el.getBoundingClientRect().top>=document.getElementById("bd-demo-banner").getBoundingClientRect().bottom),"fullscreen exit is below the visible demo banner");
  await dp.locator("#sair-tela-cheia-3d").click();
  assert.equal(await dp.locator("#tela-cheia-3d").getAttribute("aria-pressed"),"false");
 }
 // Isolated synthetic 415-marker presentation regression. Restore the demo
 // configuration afterwards, before the existing archival/report tests.
 await dp.setViewportSize({width:1280,height:900});
 const initialRows=await dp.locator("#config-linhas input").evaluateAll(inputs=>inputs.map(i=>i.value));
 await dp.locator('[data-view="2d"]').click();
 await dp.locator("#config-linhas").evaluate(el=>{
  while(el.querySelectorAll("input").length<14)document.getElementById("adicionar-linha").click();
  [...el.querySelectorAll("input")].forEach((input,i)=>{input.value=i<13?"30":i===13?"25":"0";input.dispatchEvent(new Event("change",{bubbles:true}));});
 });
 await dp.locator("#gerar-furos").click();
 await dp.locator('[data-view="3d"]').click();
 const model=dp.locator("#modelo-3d");
 assert.equal(await model.locator("[data-marker-3d]").count(),415);
 const positions=await model.locator("[data-marker-3d]").evaluateAll(els=>els.map(x=>[x.getAttribute("data-marker-3d"),x.getAttribute("cx"),x.getAttribute("cy")]));
 const verifyLabels=async()=>{
  const data=await model.locator("[data-label-box]").evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
  for(let i=0;i<data.length;i++)for(let j=i+1;j<data.length;j++){
   const a=data[i],b=data[j];
   assert(a.x+a.w+3<=b.x||b.x+b.w+3<=a.x||a.y+a.h+3<=b.y||b.y+b.h+3<=a.y,"3D labels overlap");
  }
  return data.length;
 };
 assert(await verifyLabels()<415,"overview suppresses crowded labels");
 await dp.locator("#buscar-furo-3d").fill("415");
 await dp.locator("#localizar-furo-3d").click();
 assert.equal(await model.locator('[data-focused-3d="415"]').count(),1);
 assert.match(await dp.locator("#furo-destaque-3d").innerText(),/Furo 415/);
 assert.equal(await model.locator('[data-label-3d="415"]').count(),1);
 await dp.locator("#todos-rotulos-3d").click();
 assert.equal(await verifyLabels(),415,"all 415 labels are readable when enlarged");
 assert.deepEqual(await model.locator("[data-marker-3d]").evaluateAll(els=>els.map(x=>[x.getAttribute("data-marker-3d"),x.getAttribute("cx"),x.getAttribute("cy")])),positions,"zoom and search preserve every position and ID");
 await dp.locator("#resetar-3d").click();
 await dp.locator("#limpar-foco-3d").click();
 await dp.setViewportSize({width:412,height:915});
 await dp.locator("#girar-direita").click();
 await verifyLabels();
 await dp.locator("#buscar-furo-3d").fill("217");
 await dp.locator("#localizar-furo-3d").click();
 assert.equal(await model.locator('[data-focused-3d="217"]').count(),1);
 assert.equal(await model.locator("[data-marker-3d]").count(),415);
 assert(await view3d.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
 await dp.locator("#resetar-3d").click();
 await dp.locator("#limpar-foco-3d").click();
 await dp.locator('[data-view="2d"]').click();
 await dp.locator("#config-linhas").evaluate((el,counts)=>{
  [...el.querySelectorAll("input")].forEach((input,i)=>{input.value=counts[i]??"0";input.dispatchEvent(new Event("change",{bubbles:true}));});
 },initialRows);
 await dp.locator("#gerar-furos").click();
 await dp.locator('[data-view="3d"]').click();
 console.log("Browser smoke: 415 synthetic IDs, collision-free overview and complete numbering, individual search and intact coordinates.");
 await dp.setViewportSize({width:412,height:915});
 const [croquiPDF]=await Promise.all([dp.waitForEvent("popup"),dp.locator("#imprimir").click()]);
 await croquiPDF.getByRole("heading",{name:"CROQUI DE PERFURAÇÃO",exact:true}).waitFor();
 assert.equal(await croquiPDF.locator("[data-report-page=overview] .report-card").count(),13);
 assert.equal(await croquiPDF.locator("[data-report-page=technical]").count(),1);
 assert.equal(await croquiPDF.locator("[data-report-hole]").count(),Number(await dp.locator("#total-furos").innerText()));
 assert.equal(await croquiPDF.locator(".summary").count(),0);

 assert.equal(await croquiPDF.locator(".module-data").count(),0);
 assert.equal(await croquiPDF.getByText("BANC-OFICIAL",{exact:false}).count(),0);
 await croquiPDF.close();
 // Full reset must retain the old document and photographs, and remain empty after reopening.
 const executedCount=await dp.locator("#total-furos").innerText();
 await dp.locator("#codigo").fill("CROQUI-ARQUIVO-FIXTURE");
 await dp.locator("#unidade").fill("Unidade sintética");
 await dp.locator("#observacoes").fill("Registro documental de teste");
 const photo={name:"croqui-sintetico.png",mimeType:"image/png",buffer:Buffer.from(imageFixture,"base64")};
 await dp.locator("#foto-bancada").setInputFiles(photo);
 await dp.locator("#foto-bancada-preview img").waitFor();
 await dp.locator("#fotos-carregamento").setInputFiles(photo);
 await dp.locator("#fotos-carregamento-preview img").waitFor();
 // Saving must report success only after a real transaction, even without network.
 await demo.setOffline(true);
 await dp.locator("#salvar-local").click();
 await dp.waitForFunction(()=>document.querySelector("#croqui-action-status")?.dataset.state==="success");
 assert.match(await dp.locator("#croqui-action-status").innerText(),/Rascunho salvo neste aparelho/);
 const persistedCroqui=await dp.evaluate(()=>new Promise((resolve,reject)=>{
  const namespace=sessionStorage.getItem("bd-demo-storage-session");
  const request=indexedDB.open("blast-design-storage",1);
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction("kv","readonly"),store=tx.objectStore("kv");
   const read=store.getAll();
   read.onerror=()=>reject(read.error);
   read.onsuccess=()=>{
    const prefix="bd-demo:"+namespace+":";
    const records=read.result.filter(r=>r.key.startsWith(prefix));
    const draft=records.map(r=>{try{return JSON.parse(r.value);}catch{return null;}}).find(r=>r?.campos?.codigo==="CROQUI-ARQUIVO-FIXTURE");
    const history=records.filter(r=>r.key.includes("croqui-historico")).flatMap(r=>JSON.parse(r.value||"[]"));
    resolve({draft,history});
   };
   tx.oncomplete=()=>db.close();
  };
 }));
 assert.equal(persistedCroqui.draft.campos.observacoes,"Registro documental de teste");
 assert.equal(persistedCroqui.draft.furos.length,Number(executedCount));
 assert(persistedCroqui.draft.fotoBancada.startsWith("data:image/"));
 assert.equal(persistedCroqui.draft.fotosCarregamento.length,1);
 assert(persistedCroqui.history.some(h=>h.acao==="Croqui salvo manualmente"&&h.campos.codigo==="CROQUI-ARQUIVO-FIXTURE"));
 // Exercise the actual JSON download from an unsaved edit, then the manual link.
 await dp.locator("#observacoes").fill("Edição ainda não salva");
 const [croquiDownload]=await Promise.all([dp.waitForEvent("download"),dp.locator("#exportar-json").click()]);
 assert.equal(croquiDownload.suggestedFilename(),"croqui-blast-360-CROQUI-ARQUIVO-FIXTURE.json");
 const exported=JSON.parse(readFileSync(await croquiDownload.path(),"utf8"));
 assert.equal(exported.identificacao.observacoes,"Edição ainda não salva");
 assert.equal(exported.identificacao.codigo,"CROQUI-ARQUIVO-FIXTURE");
 assert.equal(exported.furos.length,Number(executedCount));
 assert.equal(exported.fotosCarregamento.length,1);
 assert(exported.fotoBancada.startsWith("data:image/"));
 const [retryDownload]=await Promise.all([dp.waitForEvent("download"),dp.locator("#croqui-download-link").click()]);
 assert.equal(readFileSync(await retryDownload.path(),"utf8"),readFileSync(await croquiDownload.path(),"utf8"));
 // Simulate a local write failure without changing any existing stored record.
 await dp.evaluate(()=>{
  const original=IDBDatabase.prototype.transaction;
  window.__restoreCroquiTx=()=>{IDBDatabase.prototype.transaction=original;};
  IDBDatabase.prototype.transaction=function(stores,mode,...args){
   if(mode==="readwrite")throw new DOMException("Falha de gravação simulada","QuotaExceededError");
   return original.call(this,stores,mode,...args);
  };
 });
 try{
  await dp.locator("#salvar-local").click();
  await dp.waitForFunction(()=>document.querySelector("#croqui-action-status")?.dataset.state==="error");
  assert.match(await dp.locator("#croqui-action-status").innerText(),/Rascunho não salvo/);
  assert.equal(await dp.locator("#observacoes").inputValue(),"Edição ainda não salva");
 }finally{await dp.evaluate(()=>{window.__restoreCroquiTx();delete window.__restoreCroquiTx;});}
 await dp.locator("#observacoes").fill("Registro documental de teste");
 await dp.locator("#salvar-local").click();
 await dp.waitForFunction(()=>document.querySelector("#croqui-action-status")?.dataset.state==="success");
 await dp.locator("#voltar-painel").click();
 await dp.locator('[data-workspace-module="Croqui de Perfuração"]').click();
 await dp.waitForFunction(()=>document.querySelector("#salvar-local")?.disabled===false);
 assert.equal(await dp.locator("#codigo").inputValue(),"CROQUI-ARQUIVO-FIXTURE");
 assert.equal(await dp.locator("#observacoes").inputValue(),"Registro documental de teste");
 assert.equal(await dp.locator("#foto-bancada-preview img,#fotos-carregamento-preview img").count(),2);
 await demo.setOffline(false);
 console.log("Browser smoke: rascunho confirmado no IndexedDB, falha de gravação sinalizada, exportação JSON real com edição atual, link de download e reabertura offline.");
 dp.once("dialog",d=>d.dismiss());
 await dp.locator("#limpar-tudo").click();
 assert.equal(await dp.locator("#codigo").inputValue(),"CROQUI-ARQUIVO-FIXTURE");
 dp.once("dialog",d=>d.accept());
 await dp.locator("#limpar-tudo").click();
 await dp.locator("#croquis-arquivados [data-abrir-croqui]").waitFor();
 assert.equal(await dp.locator("#total-furos").innerText(),"0");
 for(const id of ["unidade","bancada","frente","codigo","responsavel","data","altura-bancada","profundidade","afastamento","espacamento","massa-explosivo","observacoes","furos-carregados","tipo-explosivo","quantidade-explosivo"]){assert.equal(await dp.locator("#"+id).inputValue(),"",id);}
 assert.equal(await dp.locator("#foto-bancada-preview img,#fotos-carregamento-preview img,#lista-itens-explosivos [data-remover-explosivo],#planta-furos [data-hole],#planta-furos [data-stroke]").count(),0);
 await dp.locator("#voltar-painel").click();
 await dp.locator('[data-workspace-module="Croqui de Perfuração"]').click();
 await dp.locator("#croquis-arquivados [data-abrir-croqui]").waitFor();
 assert.equal(await dp.locator("#total-furos").innerText(),"0");
 assert.equal(await dp.locator("#codigo").inputValue(),"");
 dp.once("dialog",d=>d.accept());
 await dp.locator("#croquis-arquivados [data-abrir-croqui]").click();
 await dp.waitForFunction(()=>document.querySelector("#codigo")?.value==="CROQUI-ARQUIVO-FIXTURE");
 assert.equal(await dp.locator("#foto-bancada-preview img,#fotos-carregamento-preview img").count(),2);
 dp.once("dialog",d=>d.accept());
 await dp.locator("#limpar-tudo").click();
 await dp.locator("#croquis-arquivados [data-abrir-croqui]").waitFor();
 assert.equal(await dp.locator("#total-furos").innerText(),"0");
 await dp.locator("#voltar-painel").click();
 await dp.locator('[data-workspace-module="Engenharia de Fragmentação"]').waitFor();
 console.log("Browser smoke: apresentação 3D, rótulos e tela cheia no celular e desktop aprovados.");
 // The archived execution document remains available after clearing the editor.
 const comparisonProjectId=new URLSearchParams(new URL(dp.url()).hash.slice(1)).get("projeto");
 // Opening via the main menu from a project must preserve that project.
 await mobileNav.click();
 await dp.locator('.bd-nav [data-module="Comparativo Planejado × Executado"]').click();
 const comparison=dp.locator("#form-registro");
 await comparison.locator("#cmp-plan-title").waitFor();
 assert.equal(new URLSearchParams(new URL(dp.url()).hash.slice(1)).get("projeto"),comparisonProjectId);
 assert.equal(await comparison.locator("#comparison-project").count(),0);
 // Demo reload intentionally creates an isolated, empty data namespace.
 // Same-document back/forward tests the real route restore without recreating demo data.
 await dp.evaluate(()=>history.back());
 await dp.locator('[data-workspace-module="Comparativo Planejado × Executado"]').waitFor();
 await dp.evaluate(()=>history.forward());
 await comparison.locator("#cmp-plan-title").waitFor();
 assert.equal(new URLSearchParams(new URL(dp.url()).hash.slice(1)).get("projeto"),comparisonProjectId);
 await comparison.locator("#cmp-execution-step").waitFor({state:"attached"});
 assert.equal(await comparison.locator("#cmp-execution-step").isVisible(),false);
 assert.equal(await comparison.locator("#cmp-results-step").isVisible(),false);
 assert.equal(await comparison.locator("#comparativo-croqui-select").inputValue(),"");
 assert.equal(await comparison.locator('[name="quantidadeExecutada"],[name="profundidadeMediaExecutada"],[name="afastamentoExecutado"]').count(),0);
 await comparison.locator('[name="quantidadePlanejada"]').fill(String(Number(executedCount)+1));
 await comparison.locator('[name="afastamentoPlanejado"]').fill("1");
 await comparison.getByRole("button",{name:"Salvar planejamento",exact:true}).click();
 await dp.getByText("Registro salvo neste aparelho (demonstração).",{exact:false}).waitFor();
 assert.equal(await comparison.locator("#cmp-execution-step").isVisible(),false);
 assert.equal(await comparison.locator("#cmp-results-step").isVisible(),false);
 await comparison.getByRole("button",{name:"Registrar executado após a operação",exact:true}).waitFor();
 assert(await comparison.locator('[name="quantidadePlanejada"]').evaluate(el=>el.readOnly));
 // Reopen after the plan is saved; the initial page must be planning only.
 await dp.locator("#back").click();
 await dp.locator('[data-workspace-module="Comparativo Planejado × Executado"]').click();
 assert.equal(await comparison.locator("#cmp-execution-step").isVisible(),false);
 await dp.getByRole("button",{name:"Retomar planejamento",exact:true}).click();
 assert.equal(await comparison.locator("#cmp-execution-step").isVisible(),false);
 await comparison.getByRole("button",{name:"Registrar executado após a operação",exact:true}).click();
 await comparison.locator("#cmp-execution-step").waitFor({state:"visible"});
 await comparison.locator("#comparativo-croqui-select option").filter({hasText:"CROQUI-ARQUIVO-FIXTURE"}).waitFor({state:"attached"});
 assert(await comparison.locator('[name="quantidadePlanejada"]').evaluate(el=>el.readOnly));
 assert.equal(await comparison.locator('[name="quantidadePlanejada"]').inputValue(),String(Number(executedCount)+1));
 const archivedChoice=await comparison.locator("#comparativo-croqui-select option").evaluateAll(options=>options.find(option=>option.textContent.includes("CROQUI-ARQUIVO-FIXTURE"))?.value);
 assert(archivedChoice);
 await comparison.locator("#comparativo-croqui-select").selectOption(archivedChoice);
 assert.equal(await comparison.locator("#cmp-results-step").isVisible(),false);
 await comparison.getByRole("button",{name:"Importar croqui executado",exact:true}).click();
 await comparison.locator("#cmp-results-step").waitFor({state:"visible"});
 assert((await comparison.locator("#comparativo-croqui-origem").innerText()).includes("CROQUI-ARQUIVO-FIXTURE"));
 assert.equal(await comparison.locator('[name="quantidadePlanejada"]').inputValue(),String(Number(executedCount)+1));
 assert.match(await comparison.locator('[data-actual="profundidadeMediaExecutada"]').innerText(),/Não informado/);
 assert((await comparison.locator("#comparativo-resultados").innerText()).includes("-1,00 furos"));
 await comparison.getByRole("button",{name:"Salvar comparação",exact:true}).click();
 await dp.getByText("Registro salvo neste aparelho (demonstração).",{exact:false}).waitFor();
 assert.equal(await dp.locator(".cmp-history-card").count(),1);
 const [comparisonPDF]=await Promise.all([dp.waitForEvent("popup"),dp.locator('[data-module-report="Comparativo Planejado × Executado"] [data-module-pdf]').click()]);
 await comparisonPDF.getByText("Planejado × Executado — desvios documentados",{exact:true}).waitFor();
 assert((await comparisonPDF.locator("body").innerText()).includes("CROQUI-ARQUIVO-FIXTURE"));
 await comparisonPDF.close();
 await dp.locator("#back").click();
 await dp.locator('[data-workspace-module="Engenharia de Fragmentação"]').waitFor();
 console.log("Browser smoke: planejado manual, executado do croqui arquivado, ausência de profundidade medida e PDF comparativo aprovados.");
 // Quality workflow: reference only, distinct uninspected items, documented closure and PDF.
 await dp.locator('[data-workspace-module="Controle de Qualidade da Perfuração"]').click();
 const quality=dp.locator("[data-quality-workspace]");
 await quality.locator("#quality-source").waitFor();
 assert.equal(await quality.locator('[name="quantidadePlanejada"],[name="profundidadeExecutada"],[name="afastamentoPlanejado"]').count(),0);
 const sourceId=await quality.locator("#quality-source option").filter({hasText:"CROQUI-ARQUIVO-FIXTURE"}).first().getAttribute("value");
 assert(sourceId);
 await quality.locator("#quality-source").selectOption(sourceId);
 if(!await quality.locator('[name="bancada"]').inputValue())await quality.locator('[name="bancada"]').fill("Bancada sintética QA");
 await quality.locator('[name="responsavel"]').fill("Inspetor fixture QA");
 assert.equal(await quality.locator("[data-quality-unit]").count(),Number(executedCount));
 const unit=quality.locator("[data-quality-unit]").first();
 assert.equal(await unit.inputValue(),"unknown");
 const key=await unit.getAttribute("data-quality-unit");
 await unit.selectOption("issue");
 await quality.locator('[data-quality-check="evidencias"]').selectOption("issue");
 await quality.getByRole("button",{name:"Adicionar ocorrência",exact:true}).click();
 const finding=quality.locator("[data-quality-issue]").first();
 await finding.locator('[data-issue-field="unidade"]').selectOption(key);
 await finding.locator('[data-issue-field="categoria"]').selectOption("Documentação");
 await finding.locator('[data-issue-field="descricao"]').fill("QA-FIXTURE-EVIDENCIA-PENDENTE");
 await finding.locator('[data-issue-field="prioridade"]').selectOption("medium");
 await quality.getByRole("button",{name:"Salvar inspeção",exact:true}).click();
 await quality.getByText("Inspeção salva. O PDF utiliza os registros confirmados.",{exact:true}).waitFor();
 const qualityId=await quality.locator("#quality-history").inputValue();
 assert(qualityId);
 await quality.locator("#quality-history").selectOption("");
 await quality.locator("#quality-history").selectOption(qualityId);
 assert.equal(await quality.locator("[data-quality-unit]").first().inputValue(),"issue");
 const reopened=quality.locator("[data-quality-issue]").first();
 await reopened.locator('[data-issue-field="state"]').selectOption("closed");
 await quality.getByRole("button",{name:"Salvar revisão da inspeção",exact:true}).click();
 await quality.getByText("Para encerrar uma ocorrência",{exact:false}).waitFor();
 await reopened.locator('[data-issue-field="acao"]').fill("Documento localizado.");
 await reopened.locator('[data-issue-field="verificacao"]').fill("Conferência documental registrada.");
 await reopened.locator('[data-issue-field="reinspector"]').fill("Revisor fixture");
 await reopened.locator('[data-issue-field="dataReinspecao"]').fill("2026-12-28");
 await quality.getByRole("button",{name:"Salvar revisão da inspeção",exact:true}).click();
 await quality.getByText("Inspeção salva. O PDF utiliza os registros confirmados.",{exact:true}).waitFor();
 const [qualityPDF]=await Promise.all([dp.waitForEvent("popup"),quality.getByRole("button",{name:"PDF desta inspeção",exact:true}).click()]);
 await qualityPDF.getByText("QA-FIXTURE-EVIDENCIA-PENDENTE",{exact:true}).waitFor();
 assert.match(await qualityPDF.locator("body").innerText(),/Encerrada/);
 assert.match(await qualityPDF.locator("body").innerText(),/Não inspecionado/);
 await qualityPDF.close();
 await dp.locator("#quality-back").click();
 await dp.locator('[data-workspace-module="Controle de Qualidade da Perfuração"]').click();
 await dp.locator("#quality-history").selectOption(qualityId);
 assert.equal(await dp.locator('[data-issue-field="state"]').inputValue(),"closed");
 await dp.locator("#quality-back").click();
 console.log("Browser smoke: inspeção vinculada ao croqui, indicação individual, ocorrência, reinspeção, recuperação e PDF.");
 // Staff directory and operation attendance must not be conflated in either PDF.
 await dp.locator('[data-workspace-module="Equipe"]').click();
 const teamForm=dp.locator("#form-registro"),presence=dp.locator("[data-team-attendance]");
 const crew=[["FIXTURE-PRESENTE-ALFA","Técnico"],["FIXTURE-AUSENTE-BETA","Auxiliar"],["FIXTURE-PRESENTE-GAMA","Operador"]];
 for(const [name,role] of crew){
  await teamForm.locator('[name="nome"]').fill(name);
  await teamForm.locator('[name="funcao"]').fill(role);
  await teamForm.locator('button[type="submit"]').click();
  await presence.locator("label").filter({hasText:name}).locator('input[type="checkbox"]').waitFor();
 }
 const staffCheck=name=>presence.locator("label").filter({hasText:name}).locator('input[type="checkbox"]');
 assert.equal(await presence.locator("[data-team-person]").count(),3);
 assert.equal(await presence.locator("[data-team-person]:checked").count(),0);
 await presence.locator("#team-attendance-date").fill("2026-12-28");
 await presence.locator("#team-attendance-name").fill("OP-FIXTURE-ATUAL");
 await staffCheck(crew[0][0]).check();
 await staffCheck(crew[2][0]).check();
 await presence.getByRole("button",{name:"Salvar presença",exact:true}).click();
 await presence.getByText("Presença salva: 2 funcionário(s).",{exact:true}).waitFor();
 const attendanceId=await presence.locator("#team-attendance-operation").inputValue();
 assert(attendanceId);
 await presence.locator("#team-attendance-operation").selectOption("");
 assert.equal(await presence.locator("[data-team-person]:checked").count(),0);
 await presence.locator("#team-attendance-date").fill("2026-12-27");
 await presence.locator("#team-attendance-name").fill("OP-FIXTURE-ANTERIOR");
 await staffCheck(crew[1][0]).check();
 await presence.getByRole("button",{name:"Salvar presença",exact:true}).click();
 await presence.getByText("Presença salva: 1 funcionário(s).",{exact:true}).waitFor();
 await presence.locator("#team-attendance-operation").selectOption(attendanceId);
 assert.equal(await presence.locator("[data-team-person]:checked").count(),2);
 assert(await staffCheck(crew[0][0]).isChecked());
 assert(!(await staffCheck(crew[1][0]).isChecked()));
 const teamReport=dp.locator('[data-module-report="Equipe"]');
 await teamReport.locator("[data-team-report-select]").selectOption(attendanceId);
 const [teamPDF]=await Promise.all([dp.waitForEvent("popup"),teamReport.locator("[data-module-pdf]").click()]);
 await teamPDF.getByText(crew[0][0],{exact:true}).waitFor();
 assert.equal(await teamPDF.getByText(crew[2][0],{exact:true}).count(),1);
 assert.equal(await teamPDF.getByText(crew[1][0],{exact:true}).count(),0);
 assert.equal(await teamPDF.getByText("OP-FIXTURE-ANTERIOR",{exact:true}).count(),0);
 await teamPDF.close();
 await dp.locator("#back").click();
 await dp.locator('[data-workspace-module="Equipe"]').click();
 await dp.locator("#team-attendance-operation").selectOption(attendanceId);
 assert.equal(await dp.locator("[data-team-person]:checked").count(),2);
 await dp.locator("#back").click();
 await dp.locator('[data-workspace-module="Engenharia de Fragmentação"]').waitFor();
 console.log("Browser smoke: cadastro geral, presença por operação, recuperação e PDF sem ausentes aprovados.");


 // A página estática está protegida contra navegação em iframe. Mesmo assim,
 // a composição local do módulo deve carregar no projeto e inicializar a ponte.
 await dp.locator('[data-workspace-module="Engenharia de Fragmentação"]').click();
 const frag=dp.frameLocator("#fragmentation-frame");
 await frag.locator("#runAI").waitFor({timeout:25000});
 await frag.locator("#project[readonly]").waitFor({timeout:10000});
 assert.equal(await frag.locator("#project").inputValue(),"Projeto sintético");
 assert(await frag.getByRole("button",{name:"Gerar relatório de fragmentação / salvar PDF"}).isVisible());
 assert.equal(await dp.locator("#fragmentation-loading").isVisible(),false);
 assert.equal(await frag.locator("#runAI").isEnabled(),false);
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
 const [projectPDF]=await Promise.all([dp.waitForEvent("popup"),dp.locator('[data-module-report="Projetos"] [data-module-pdf]').click()]);
 await projectPDF.getByRole("heading",{name:"Relatório · Projetos",exact:true}).waitFor();
 await projectPDF.waitForFunction(()=>Array.from(document.images).length===2&&Array.from(document.images).every(img=>img.complete&&img.naturalWidth>0));
 assert.equal(await projectPDF.locator("[data-report-module]").count(),1);
 assert.equal(await projectPDF.getByText("BANC-OFICIAL",{exact:false}).count(),0);
 await projectPDF.close();
 await dp.locator('[data-workspace-module="Relatórios"]').click();
 assert.equal(await dp.locator('[name="tipoRelatorio"],#pdf-modules-picker,#export').count(),0);
 await dp.getByRole("heading",{name:"Relatório técnico final",exact:true}).waitFor();
 await dp.locator('#form-pdf [name="titulo"]').fill("RELATORIO HOMOLOGACAO SINTETICA");
 assert.equal(await dp.locator('#form-pdf button[type="submit"]').isEnabled(),false);
 await dp.locator("[data-select-saved]").click();
 const selectedPresence=JSON.stringify(["record","Equipe",attendanceId]);
 for(const checkbox of await dp.locator('input[name="selectedRecord"]').all()){
   const key=JSON.parse(await checkbox.getAttribute("value"));
   if(key[0]==="record"&&key[1]==="Equipe")await checkbox.setChecked(JSON.stringify(key)===selectedPresence);
 }
 assert.equal(await dp.locator('input[data-choice-kind="draft"]:checked, input[data-choice-kind="archive"]:checked').count(),0);
 assert.equal(await dp.locator('input[name="selectedRecord"]:checked').count()>0,true);
 await dp.locator('#form-pdf [name="conclusao"]').fill("Teste documental com dois anexos fictícios, sem dados reais.");
 // Bulk selection must omit archived drawings and their photos.
 const [bulkReport]=await Promise.all([dp.waitForEvent("popup"),dp.locator('#form-pdf button[type="submit"]').click()]);
 await bulkReport.locator("#report-print-action").waitFor({timeout:25000});
 await bulkReport.waitForFunction(()=>!document.querySelector("#report-print-action")?.disabled&&document.querySelector("#report-print-status")?.textContent.includes("Documento preparado"));
 assert.equal(await bulkReport.locator(".photos img").count(),2,"bulk report includes project attachments, not archived drawing photos");
 await bulkReport.close();
 // Explicitly select the archived document and confirm that individual inclusion still works.
 await dp.getByText("Croquis disponíveis — seleção individual",{exact:true}).click();
 const archiveCheckbox=dp.locator('label:has(input[data-choice-kind="archive"])').filter({hasText:"CROQUI-ARQUIVO-FIXTURE"}).locator("input");
 assert.equal(await archiveCheckbox.count(),1);
 await archiveCheckbox.check();
 assert.equal(await dp.locator('input[data-choice-kind="archive"]:checked').count(),1);
 assert.equal(await dp.locator('input[data-choice-kind="draft"]:checked').count(),0);
 const [reportPage]=await Promise.all([dp.waitForEvent("popup"),dp.locator('#form-pdf button[type="submit"]').click()]);
 await reportPage.locator("#report-print-action").waitFor({timeout:25000});
 await reportPage.waitForFunction(()=>!document.querySelector("#report-print-action")?.disabled&&document.querySelector("#report-print-status")?.textContent.includes("Documento preparado"));
 await reportPage.getByText("RELATORIO HOMOLOGACAO SINTETICA",{exact:true}).waitFor();
 const reportImages=await reportPage.locator(".photos img").evaluateAll(images=>images.map(img=>({ready:img.complete&&img.naturalWidth>0,src:img.getAttribute("src")?.startsWith("data:image/jpeg;base64,")})));
 assert.equal(reportImages.length,4);
 assert.equal(await reportPage.getByText("FIXTURE-PRESENTE-ALFA",{exact:true}).count(),1);
 assert.equal(await reportPage.getByText("FIXTURE-PRESENTE-GAMA",{exact:true}).count(),1);
 assert.equal(await reportPage.getByText("FIXTURE-AUSENTE-BETA",{exact:true}).count(),0);
 assert.equal(await reportPage.getByText("CROQUI-ARQUIVO-FIXTURE",{exact:true}).count(),1);
 assert.equal(await reportPage.getByText("QA-FIXTURE-EVIDENCIA-PENDENTE",{exact:true}).count(),1);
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
 // The global volumetry menu creates a real project and enters the survey
 // directly. Existing projects remain optional and retain separate records.
 await mobileNav.click();
 await dp.locator('.bd-nav [data-module="Topografia e Volumetria 3D"]').click();
 const newVolumeProject=dp.locator("#volume-project-create");
 await newVolumeProject.waitFor();
 assert.equal(await dp.locator("#volume-existing-projects").isVisible(),true);
 await newVolumeProject.locator('[name="nome"]').fill("Projeto sintético");
 await dp.locator("#volume-project-submit").click();
 await dp.locator("#volume-project-feedback").getByText("Já existe um projeto com esse nome",{exact:false}).waitFor();
 await newVolumeProject.locator('[name="nome"]').fill("Levantamento direto fixture");
 await newVolumeProject.locator('[name="cliente"]').fill("Cliente volumetria fixture");
 await newVolumeProject.locator('[name="unidade"]').fill("Estoque fixture");
 await dp.locator("#volume-project-submit").click();
 await dp.locator("#volume-form").waitFor();
 assert.equal(await dp.locator(".volume-project").innerText(),"Levantamento direto fixture");
 const volumeProjectId=new URLSearchParams(new URL(dp.url()).hash.slice(1)).get("projeto");
 assert(volumeProjectId&&volumeProjectId!==initialProjectId);
 assert.match(await dp.locator("#volume-history").innerText(),/Nenhum levantamento/);
 await mobileNav.click();
 await dp.locator('.bd-nav [data-module="Topografia e Volumetria 3D"]').click();
 await dp.locator("#volume-existing-projects summary").click();
 await dp.locator("#volume-project-select").selectOption(volumeProjectId);
 await dp.locator("#volume-project-open").click();
 await dp.locator("#volume-form").waitFor();
 assert.equal(await dp.locator(".volume-project").innerText(),"Levantamento direto fixture");
 await mobileNav.click();
 await dp.locator('.bd-nav [data-module="Topografia e Volumetria 3D"]').click();
 await dp.locator("#volume-existing-projects summary").click();
 await dp.locator("#volume-project-select").selectOption(initialProjectId);
 await dp.locator("#volume-project-open").click();
 await dp.locator("#volume-history").getByText("Levantamento sintético",{exact:true}).waitFor();
 console.log("Browser smoke: novo projeto criado diretamente na volumetria, nome duplicado bloqueado e histórico separado por projeto.");
 // Opening with multiple projects from the dashboard displays planning directly,
 // keeps data inaccessible until selection, and binds the chosen project in one step.
 await dp.evaluate(()=>{location.hash="modulo="+encodeURIComponent("Comparativo Planejado × Executado");});
 await dp.locator("#cmp-plan-title").waitFor();
 assert.equal(await dp.locator("#comparison-project").isVisible(),true);
 assert.equal(await dp.locator("#comparativo-salvar").isDisabled(),true);
 assert.equal(await dp.locator(".cmp-history-card").count(),0);
 await dp.locator("#comparison-project").selectOption(initialProjectId);
 await dp.locator("#cmp-plan-title").waitFor();
 assert.equal(await dp.locator("#comparison-project").count(),0);
 assert.equal(new URLSearchParams(new URL(dp.url()).hash.slice(1)).get("projeto"),initialProjectId);
 assert.equal(await dp.locator("#cmp-execution-step").isVisible(),false);
 // Confirm the exact cover is displayed without cropping and the existing CTA remains usable.
 await dp.setViewportSize({width:1440,height:915});
 await dp.locator(".bd-nav [data-home]").click();
 for(const width of [1440,360,412]){
  await dp.setViewportSize({width,height:915});
  const cover=dp.locator("#painel-original .bd-home-cover");
  await cover.waitFor({state:"visible"});
  await dp.waitForFunction(()=>{const img=document.querySelector(".bd-home-cover");return img?.complete&&img.naturalWidth>0});
  const geometry=await cover.evaluate(img=>({w:img.clientWidth,h:img.clientHeight,nw:img.naturalWidth,nh:img.naturalHeight,fit:getComputedStyle(img).objectFit}));
  assert.equal(geometry.nw,1536);
  assert.equal(geometry.nh,864);
  assert.equal(geometry.fit,"contain");
  assert(Math.abs(geometry.w/geometry.h-16/9)<.03,"capa não deve ser recortada");
  const brand=dp.locator(".bd-sidebar .bd-brand-cover");
  await brand.waitFor({state:"visible"});
  await dp.waitForFunction(()=>{const img=document.querySelector(".bd-brand-cover");return img?.complete&&img.naturalWidth>0});
  const header=await brand.evaluate(img=>({src:img.getAttribute("src"),w:img.clientWidth,h:img.clientHeight,fit:getComputedStyle(img).objectFit}));
  assert.equal(header.src,await cover.getAttribute("src"),"cabeçalho usa a mesma capa local");
  assert.equal(header.fit,"contain");
  assert(Math.abs(header.w/header.h-16/9)<.03,"cabeçalho sem recorte");
  assert.equal(await dp.locator(".bd-brand .bd-logo").count(),0,"sem texto duplicado sobre a arte");
  if(width<=760){
   const menu=await mobileNav.boundingBox(),image=await brand.boundingBox();
   assert(menu&&image&&menu.x>=image.x+image.width,"menu permanece ao lado da capa");
   assert(menu.height>=44,"menu mantém tamanho de toque");
  }
  assert(await dp.locator("#painel-original .bd-hero-primary").isVisible(),"acesso aos projetos preservado");
  assert((await dp.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=2,"capa sem overflow");
 }
 console.log("Browser smoke: capa local completa, responsiva e disponível offline; acesso aos projetos preservado.");
 // Visit every currently enabled workspace tab on a narrow mobile layout.
 const visibleModules=await dp.locator(".bd-nav button[data-module]").evaluateAll(buttons=>buttons.map(button=>button.dataset.module));
 for(const width of [360,412]){
  await dp.setViewportSize({width,height:915});
  for(const name of visibleModules){
   await dp.evaluate(name=>{location.hash=new URLSearchParams({modulo:name}).toString();},name);
   await dp.waitForFunction(name=>document.querySelector(".bd-nav button[aria-current=page]")?.dataset.module===name&&document.querySelector("#app")?.childElementCount>0,name);
   const overflow=await dp.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert(overflow<=2,"Aba "+name+" em "+width+"px excedeu a largura em "+overflow+"px");
  }
 }
 console.log("Browser smoke: varredura responsiva de "+visibleModules.length+" abas em 360 e 412 px.");
 await demo.close();
 console.log("Browser smoke: fluxo de projeto, pesquisa, navegação, subtotal e exportação CSV com dados sintéticos aprovados.");

}finally{
 if(browser)await browser.close();
 await new Promise(resolve=>server.close(resolve));
}







